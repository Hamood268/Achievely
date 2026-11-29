const { igdbFetch } = require("../../../Utilities/IGDB/igdbAuth.js")
const { mapCard, mapDetail } = require('../../../Utilities/IGDB/IgdbMapper.js');
const { IGDB } = require('../../../Utilities/constants.js')
const { steamHeroes } = require('../../../Utilities/covers.js');
const { fetchAppDetails, buildPrice, fetchSteamDLCs, DLC_DEFAULT_LIMIT } = require('../../../Utilities/steamStore.js');

const BASE = IGDB.BASE;
const IMG = IGDB.IMAGES;

// main games, standalone expansions, remakes, remasters, expanded games, ports
const MAIN_TYPES = '(0,4,8,9,10,11)';

// IGDB PopScore: 1 = page visits, 2 = want to play, 3 = playing, 4 = played
const TRENDING_POPULARITY_TYPE = 1;

const TRENDING_SIGNALS = [
  { test: /24\s?hr|peak/i, weight: 1.5 },
  { test: /top sellers/i, weight: 1 },
  { test: /^igdb.*playing/i, weight: 1, fallbackId: 3 },
  { test: /^igdb.*visit/i, weight: 0.5, fallbackId: 1 },
];
const TRENDING_POOL = 100;
const TRENDING_RRF_K = 20;
const TRENDING_MIN_RATINGS = 10;
const SIGNAL_TTL_MS = 24 * 60 * 60 * 1000;

const CAL_PER_DAY = 12;
const DISCOVERY_OVERFETCH = 3;

const CARD_FIELDS = [
  'name', 'slug', 'first_release_date', 'total_rating', 'total_rating_count', 'hypes',
  'cover.image_id', 'genres.name', 'platforms.name', 'game_type.type',
  'external_games.uid', 'external_games.external_game_source', 'external_games.url',
].join(',');

const DISCOVERY_FIELDS = [
  CARD_FIELDS,
  'themes.name', 'keywords.name',
  'age_ratings.organization.name', 'age_ratings.rating_category.rating',
].join(',');

const DETAIL_FIELDS = [
  CARD_FIELDS,
  'summary', 'storyline', 'url',
  'screenshots.image_id', 'artworks.image_id',
  'game_modes.name', 'game_engines.name', 'themes.name', 'player_perspectives.name',
  'involved_companies.developer', 'involved_companies.publisher', 'involved_companies.company.name',
  'collections.name', 'franchises.name', 'alternative_names.name',
  'release_dates.date', 'release_dates.platform.name',
  'websites.url',
  'age_ratings.organization.name', 'age_ratings.rating_category.rating',
  'aggregated_rating', 'aggregated_rating_count',
  'game_status.status',
].join(',');

// ---- discovery filters (trending / recent / upcoming / calendar only) ----

const EDITION_RE = new RegExp([
  '\\bedition\\b',
  '\\bdeluxe\\b',
  '\\bgoty\\b',
  '\\bgame of the year\\b',
  "\\b(?:ultimate|premium|gold|platinum|complete|definitive|standard|collector'?s|legendary|anniversary|founder'?s|supporter'?s?|launch|limited|special|day[- ]one)\\s+(?:bundle|pack|version|upgrade)\\b",
  '\\b(?:season|battle) pass\\b',
].join('|'), 'i');

const ADULT_NAME_RE = /\b(?:hentai|futa|futanari|femboy|fap|nsfw|ecchi|lewd|yiff|furry|furries|porn|porno|xxx|nude|nudes|uncensored|sex)\b|\b18\+/i;

const ADULT_KEYWORDS = new Set([
  'furry', 'furries', 'anthro', 'yiff', 'hentai', 'nsfw', 'erotic', 'eroge', 'porn',
  'pornographic', 'adult', 'lewd', 'ecchi', 'futanari', 'futa', 'femboy', 'r18', 'rule 34',
]);

const lower = (list) => (Array.isArray(list) ? list : []).map((x) => String(x?.name || '').toLowerCase());

function isAdult(g) {
  if (ADULT_NAME_RE.test(g.name || '')) return true;
  if (lower(g.themes).includes('erotic')) return true;

  const keywords = lower(g.keywords);
  if (keywords.some((k) => ADULT_KEYWORDS.has(k))) return true;
  if (keywords.includes('nudity') && keywords.includes('sexual content')) return true;

  return (g.age_ratings || []).some((a) =>
    a?.organization?.name === 'ESRB' && a?.rating_category?.rating === 'AO');
}

const isEdition = (g) => EDITION_RE.test(g.name || '');
const discoverable = (rows) => rows.filter((g) => !isEdition(g) && !isAdult(g));

const DISCOVERY_WHERE = `cover != null & game_type = ${MAIN_TYPES} & version_parent = null`;

// ---- throttle: IGDB allows 4 req/s ----
let nextSlot = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function throttle() {
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + 260;
  if (wait) await sleep(wait);
}

class BadRequest extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

class IgdbError extends Error {
  constructor(endpoint, status, body) {
    super(`IGDB ${endpoint} failed: ${status} ${body}`);
    this.status = status;
  }
}

async function query(endpoint, body) {
  await throttle();
  const res = await igdbFetch((token) =>
    fetch(`${BASE}/${endpoint}`, {
      method: 'POST',
      headers: {
        'Client-ID': process.env.TWITCH_CLIENT_ID,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'text/plain',
      },
      body,
    })
  );
  if (!res.ok) throw new IgdbError(endpoint, res.status, await res.text().catch(() => ''));
  return res.json();
}

const nowSec = () => Math.floor(Date.now() / 1000);
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

function toId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new BadRequest('Invalid game id');
  return id;
}

async function searchGames(term, limit = 20) {
  const rows = await query('games',
    `search "${esc(term)}"; fields ${CARD_FIELDS}; where cover != null & game_type = ${MAIN_TYPES}; limit ${limit};`);
  return rows.map(mapCard);
}

async function recentlyReleased(limit = 20, days = 60) {
  const now = nowSec();
  const rows = await query('games',
    `fields ${DISCOVERY_FIELDS}; where first_release_date > ${now - days * 86400} & first_release_date < ${now} & ${DISCOVERY_WHERE} & (hypes > 3 | total_rating_count > 2); sort first_release_date desc; limit ${limit * DISCOVERY_OVERFETCH};`);
  return discoverable(rows).slice(0, limit).map(mapCard);
}

async function upcoming(limit = 20) {
  const rows = await query('games',
    `fields ${DISCOVERY_FIELDS}; where first_release_date > ${nowSec()} & hypes > 0 & ${DISCOVERY_WHERE}; sort hypes desc; limit ${limit * DISCOVERY_OVERFETCH};`);
  return discoverable(rows).slice(0, limit).map(mapCard);
}

async function releasesBetween(from, to, perDay = CAL_PER_DAY) {
  const base = `fields ${DISCOVERY_FIELDS}; where first_release_date >= ${from} & first_release_date <= ${to} & ${DISCOVERY_WHERE}`;
  const [byHype, byRatings] = await Promise.all([
    query('games', `${base} & hypes > 0; sort hypes desc; limit 500;`),
    query('games', `${base} & total_rating_count > 0; sort total_rating_count desc; limit 500;`),
  ]);

  const merged = new Map();
  for (const g of discoverable([...byHype, ...byRatings])) merged.set(g.id, g);

  const pop = (g) => (g.hypes || 0) + (g.total_rating_count || 0) * 2;
  const days = new Map();
  for (const g of merged.values()) {
    const day = Math.floor(g.first_release_date / 86400);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(g);
  }

  return [...days.values()]
    .flatMap((list) => list.sort((a, b) => pop(b) - pop(a)).slice(0, perDay))
    .sort((a, b) => a.first_release_date - b.first_release_date || pop(b) - pop(a))
    .map(mapCard);
}

let signalCache = null;
let signalCacheAt = 0;

async function trendingSignals() {
  if (signalCache && Date.now() - signalCacheAt < SIGNAL_TTL_MS) return signalCache;

  let types = [];
  try { types = await query('popularity_types', 'fields id,name; limit 50;'); } catch { }

  const signals = TRENDING_SIGNALS.map((s) => {
    const id = types.find((t) => s.test.test(t.name || ''))?.id ?? s.fallbackId;
    return id ? { id, weight: s.weight } : null;
  }).filter(Boolean);

  const resolved = signals.length ? signals : [{ id: TRENDING_POPULARITY_TYPE, weight: 1 }];
  if (types.length) {
    signalCache = resolved;
    signalCacheAt = Date.now();
  }
  return resolved;
}

async function trending(limit = 30) {
  const signals = await trendingSignals();
  const lists = await Promise.all(signals.map((s) =>
    query('popularity_primitives',
      `fields game_id,value; where popularity_type = ${s.id}; sort value desc; limit ${TRENDING_POOL};`)));

  const score = new Map();
  lists.forEach((list, i) => {
    const seen = new Set();
    let rank = 0;
    for (const p of list) {
      if (!p.game_id || seen.has(p.game_id)) continue;
      seen.add(p.game_id);
      score.set(p.game_id, (score.get(p.game_id) || 0) + signals[i].weight / (TRENDING_RRF_K + rank++));
    }
  });

  const ids = [...score.keys()];
  if (!ids.length) return [];

  const rows = await query('games',
    `fields ${DISCOVERY_FIELDS}; where id = (${ids.join(',')}) & ${DISCOVERY_WHERE} & (total_rating_count >= ${TRENDING_MIN_RATINGS} | hypes >= ${TRENDING_MIN_RATINGS}); limit 500;`);

  return discoverable(rows)
    .sort((a, b) => score.get(b.id) - score.get(a.id))
    .slice(0, limit)
    .map(mapCard);
}

async function enrichDetail(detail) {
  const appId = detail.steamAppId;
  const [store, banner, timeToBeat] = await Promise.all([
    fetchAppDetails(appId),
    steamHeroes(appId ? String(appId) : null, detail.name),
    getTimeToBeat(detail.id),
  ]);

  return {
    ...detail,
    timeToBeat,
    banner: banner || detail.artworks?.[0] || null,
    price: buildPrice(store),
    hasDemo: !!store?.demos?.length,
    metacritic: store?.metacritic?.score ?? null,
  };
}

async function getGame(id) {
  const rows = await query('games',
    `fields ${DETAIL_FIELDS}; where id = ${toId(id)}; limit 1;`);
  return rows[0] ? enrichDetail(mapDetail(rows[0])) : null;
}

async function getGameBySteamAppId(appId) {
  const id = await igdbIdForSteamApp(appId);
  return id ? getGame(id) : null;
}

const DLC_SUB = 'name,slug,summary,first_release_date,cover.image_id';
const DLC_FIELDS = ['dlcs', 'expansions', 'standalone_expansions'].map((f) =>
  DLC_SUB.split(',').map((x) => `${f}.${x}`).join(',')).join(',');

const mapIgdbDlc = (type) => (d) => ({
  igdbId: d.id,
  type,
  name: d.name,
  slug: d.slug || null,
  description: d.summary || '',
  image: d.cover?.image_id ? `${IMG}/t_cover_big/${d.cover.image_id}.jpg` : null,
  releaseDate: d.first_release_date ? new Date(d.first_release_date * 1000).toISOString().slice(0, 10) : null,
  price: null,
});

async function getIgdbDLCs(igdbId, { limit, offset }) {
  const rows = await query('games',
    `fields id,${DLC_FIELDS}; where id = ${Number(igdbId)}; limit 1;`);
  const g = rows[0];
  if (!g) return null;

  const all = [
    ...(g.expansions || []).map(mapIgdbDlc('expansion')),
    ...(g.standalone_expansions || []).map(mapIgdbDlc('standalone_expansion')),
    ...(g.dlcs || []).map(mapIgdbDlc('dlc')),
  ];
  return { total: all.length, items: all.slice(offset, offset + limit) };
}

async function steamAppIdForGame(igdbId) {
  const ext = await query('external_games',
    `fields uid; where game = ${Number(igdbId)} & external_game_source = 1; limit 1;`);
  return ext[0]?.uid ? Number(ext[0].uid) : null;
}

async function igdbIdForSteamApp(appId) {
  const ext = await query('external_games',
    `fields game; where external_game_source = 1 & uid = "${Number(appId)}"; limit 1;`);
  return ext[0]?.game || null;
}

async function getDLCs({ igdbId, steamAppId, limit = DLC_DEFAULT_LIMIT, offset = 0 }) {
  if (!steamAppId && igdbId) steamAppId = await steamAppIdForGame(igdbId);

  if (steamAppId) {
    const steam = await fetchSteamDLCs(steamAppId, { limit, offset });
    if (steam) {
      return {
        source: 'steam', igdbId: igdbId || null, steamAppId: Number(steamAppId),
        total: steam.total, offset, limit, count: steam.items.length, DLC: steam.items,
      };
    }
  }

  if (!igdbId && steamAppId) igdbId = await igdbIdForSteamApp(steamAppId);
  if (!igdbId) return null;

  const fallback = await getIgdbDLCs(igdbId, { limit, offset });
  if (!fallback) return null;
  return {
    source: 'igdb', igdbId: Number(igdbId), steamAppId: steamAppId ? Number(steamAppId) : null,
    total: fallback.total, offset, limit, count: fallback.items.length, DLC: fallback.items,
  };
}

async function getCoversBySteamAppIds(appIds) {
  const ids = [...new Set(appIds.map(Number).filter(Boolean))];
  const out = Object.fromEntries(ids.map((id) => [id, null]));

  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const list = chunk.map((id) => `"${id}"`).join(',');
    const rows = await query('external_games',
      `fields uid,game.name,game.slug,game.cover.image_id; where external_game_source = 1 & uid = (${list}); limit 500;`);

    for (const r of rows) {
      if (!r.game) continue;
      const imageId = r.game.cover?.image_id;
      out[Number(r.uid)] = {
        igdbId: r.game.id,
        name: r.game.name,
        slug: r.game.slug,
        cover: imageId
          ? {
              small: `${IMG}/t_cover_small/${imageId}.jpg`,
              big: `${IMG}/t_cover_big/${imageId}.jpg`,
              big2x: `${IMG}/t_cover_big_2x/${imageId}.jpg`,
            }
          : null,
      };
    }
  }
  return out;
}

async function getTimeToBeat(igdbId) {
  try {
    const rows = await query('game_time_to_beats',
      `fields hastily,normally,completely; where game_id = ${Number(igdbId)}; limit 1;`);
    const t = rows[0];
    if (!t) return null;
    const hrs = (s) => (s ? +(s / 3600).toFixed(1) : null);
    return { rushed: hrs(t.hastily) || 0, normal: hrs(t.normally) || 0, complete: hrs(t.completely) || 0};
  } catch { return null; }
}

module.exports = {
  BadRequest, searchGames, recentlyReleased, upcoming, releasesBetween, trending,
  getGame, getGameBySteamAppId, getCoversBySteamAppIds, getDLCs, toId,
}