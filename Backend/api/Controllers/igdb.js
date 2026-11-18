const { igdbFetch } = require("../../Utilities/IGDB/igdbAuth.js")
const { mapCard, mapDetail } = require('../../Utilities/IGDB/IgdbMapper.js');
const {IGDB} = require('../../Utilities/constants.js')
const { steamHeroes } = require('../../Utilities/covers.js');
const { fetchAppDetails, buildPrice, fetchSteamDLCs, DLC_DEFAULT_LIMIT } = require('../../Utilities/steamStore.js');

const BASE = IGDB.BASE;
const IMG = IGDB.IMAGES;

// main games, standalone expansions, remakes, remasters, expanded games, ports
const MAIN_TYPES = '(0,4,8,9,10,11)';

// IGDB PopScore: 1 = page visits, 2 = want to play, 3 = playing, 4 = played
const TRENDING_POPULARITY_TYPE = 1;

const CAL_PER_DAY = 12;

const CARD_FIELDS = [
  'name', 'slug', 'first_release_date', 'total_rating', 'total_rating_count', 'hypes',
  'cover.image_id', 'genres.name', 'platforms.name',
  'external_games.uid', 'external_games.external_game_source', 'external_games.url',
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
  // new
  'aggregated_rating', 'aggregated_rating_count',   // critic score
  'videos.video_id', 'videos.name',                 // YouTube trailers
  'similar_games.name', 'similar_games.slug', 'similar_games.cover.image_id',
  'game_status.status',                              // released / early access / cancelled...
].join(',');

// ---- throttle: IGDB allows 4 req/s ----
let nextSlot = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function throttle() {
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + 260;
  if (wait) await sleep(wait);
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

// ---------- lists (card shape) ----------

async function searchGames(term, limit = 20) {
  const rows = await query('games',
    `search "${esc(term)}"; fields ${CARD_FIELDS}; where cover != null & game_type = ${MAIN_TYPES}; limit ${limit};`);
  return rows.map(mapCard);
}

// Released in the last N days, newest first, filtered so shovelware doesn't flood it
async function recentlyReleased(limit = 20, days = 60) {
  const now = nowSec();
  const rows = await query('games',
    `fields ${CARD_FIELDS}; where first_release_date > ${now - days * 86400} & first_release_date < ${now} & cover != null & game_type = ${MAIN_TYPES} & (hypes > 3 | total_rating_count > 2); sort first_release_date desc; limit ${limit};`);
  return rows.map(mapCard);
}

// Not released yet, most anticipated first (hypes = follower count on IGDB)
async function upcoming(limit = 20) {
  const rows = await query('games',
    `fields ${CARD_FIELDS}; where first_release_date > ${nowSec()} & cover != null & hypes > 0 & game_type = ${MAIN_TYPES}; sort hypes desc; limit ${limit};`);
  return rows.map(mapCard);
}

async function releasesBetween(from, to, perDay = CAL_PER_DAY) {
  const base = `fields ${CARD_FIELDS}; where first_release_date >= ${from} & first_release_date <= ${to} & cover != null & game_type = ${MAIN_TYPES}`;
  const [byHype, byRatings] = await Promise.all([
    query('games', `${base} & hypes > 0; sort hypes desc; limit 500;`),
    query('games', `${base} & total_rating_count > 0; sort total_rating_count desc; limit 500;`),
  ]);

  const merged = new Map();
  for (const g of [...byHype, ...byRatings]) merged.set(g.id, g);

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

// Trending = top of IGDB's popularity primitives, rehydrated into cards in popularity order
async function trending(limit = 30) {
  const pops = await query('popularity_primitives',
    `fields game_id,value; where popularity_type = ${TRENDING_POPULARITY_TYPE}; sort value desc; limit 100;`);
  const ids = [...new Set(pops.map((p) => p.game_id).filter(Boolean))];
  if (!ids.length) return [];

  const rows = await query('games',
    `fields ${CARD_FIELDS}; where id = (${ids.join(',')}) & cover != null & game_type = ${MAIN_TYPES}; limit 100;`);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter(Boolean).slice(0, limit).map(mapCard);
}

// Batch fetch by IGDB ids in a single request
async function getGamesByIds(ids) {
  const clean = [...new Set(ids.map(Number).filter(Boolean))].slice(0, 500);
  if (!clean.length) return [];
  const rows = await query('games',
    `fields ${CARD_FIELDS}; where id = (${clean.join(',')}); limit 500;`);
  return rows.map(mapCard);
}

// ---------- details ----------

// Steam-sourced + SteamGridDB extras on top of the IGDB detail shape.
// DLCs are NOT here on purpose — see getDLCs (separate endpoint).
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
  const where = `where id = ${Number(id)}; limit 1;`;
  let rows = [];
  try {
    rows = await query('games', `fields ${DETAIL_FIELDS}; ${where}`);
  } catch (err) {
    if (err.status !== 400) throw err;
  }
  return rows[0] ? enrichDetail(mapDetail(rows[0])) : null;
}

async function getGameBySteamAppId(appId) {
  const ext = await query('external_games',
    `fields game; where external_game_source = 1 & uid = "${Number(appId)}"; limit 1;`);
  return ext[0]?.game ? getGame(ext[0].game) : null;
}

// ---------- DLCs & expansions ----------
// Steam is the primary source (same as prices). IGDB is the fallback when the game
// isn't on Steam or the Steam store can't be read.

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

// Pass igdbId and/or steamAppId. Returns null when the IGDB game doesn't exist and Steam had nothing.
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

// ---------- Steam library covers (the 562-games case) ----------
// 500 Steam appids per request instead of one request per game.
// Returns { [appId]: { igdbId, name, slug, cover } | null }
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
      `fields hastily,normally,completely,count; where game_id = ${Number(igdbId)}; limit 1;`);
    const t = rows[0];
    if (!t) return null;
    const hrs = (s) => (s ? +(s / 3600).toFixed(1) : null);
    return { rushed: hrs(t.hastily), normal: hrs(t.normally), complete: hrs(t.completely), submissions: t.count || 0 };
  } catch { return null; }
}

module.exports = { searchGames, recentlyReleased, upcoming, releasesBetween, trending, getGamesByIds, getGame, getGameBySteamAppId, getCoversBySteamAppIds, getDLCs }