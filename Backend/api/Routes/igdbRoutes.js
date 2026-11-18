const express = require("express");
const redis = require('../../Utilities/redis.js');
const {
  searchGames, getGame, getGameBySteamAppId, getCoversBySteamAppIds,
  recentlyReleased, upcoming, releasesBetween, trending, getDLCs,
} = require('../Controllers/igdb.js');
const { DLC_DEFAULT_LIMIT, DLC_MAX_LIMIT } = require('../../Utilities/steamStore.js');

const router = express.Router();
const MIN = 60, HOUR = 3600, DAY = 86400;

async function cached(key, ttl, fn) {
  try {
    const hit = await redis.get(key);
    if (hit) return typeof hit === 'string' ? JSON.parse(hit) : hit;
  } catch { /* cache failure shouldn't break the request */ }
  const data = await fn();
  try { await redis.set(key, JSON.stringify(data), { ex: ttl }); } catch { /* ignore */ }
  return data;
}

const wrap = (fn) => async (req, res) => {
  try {
    const data = await fn(req);
    if (data === null) return res.status(404).json({ error: 'Not found' });
    res.json(data);
  } catch (err) {
    const status = err.status === 400 ? 400 : 502;
    console.error('[igdb]', err.message);
    res.status(status).json({ error: status === 400 ? err.message : 'Game data provider unavailable' });
  }
};

// GET /search?q=elden
router.get('/search', wrap((req) => {
  const q = (req.query.q || '').trim();
  if (!q) return [];
  return searchGames(q);
//   return cached(`igdb:search:${q.toLowerCase()}`, HOUR, () => searchGames(q));
}));

router.get('/recent', wrap(() => recentlyReleased()));
// router.get('/recent', wrap(() => cached('igdb:recent', 30 * MIN, () => recentlyReleased())));
router.get('/upcoming', wrap(() => upcoming()));
// router.get('/upcoming', wrap(() => cached('igdb:upcoming', 30 * MIN, () => upcoming())));

// GET /trending  (IGDB popularity, most popular first)
router.get('/trending', wrap(() => trending()));
// router.get('/trending', wrap(() => cached('igdb:trending', 3 * HOUR, () => trending())));

// GET /calendar?year=2026&month=11
router.get('/calendar', wrap((req) => {
  const year = Number(req.query.year);
  const month = Number(req.query.month); // 1-12
  if (!year || !month) throw Object.assign(new Error('year and month required'), { status: 400 });
  const from = Math.floor(Date.UTC(year, month - 1, 1) / 1000);
  const to = Math.floor(Date.UTC(year, month, 1) / 1000) - 1;
  return cached(`igdb:cal:v2:${year}-${month}`, 6 * HOUR, () => releasesBetween(from, to));
}));

// POST /steam/covers   body: { appIds: [570, 730, ...] }
// -> { "570": { igdbId, name, slug, cover: { small, big, big2x } } | null, ... }
// Per-appId Redis cache; only the misses go to IGDB (in batches of 500).
router.post('/steam/covers', wrap(async (req) => {
  const appIds = [...new Set((req.body?.appIds || []).map(Number).filter(Boolean))];
  if (!appIds.length) return {};

  const result = {};
  let missing = appIds;

  try {
    const hits = await redis.mget(...appIds.map((id) => `igdb:steamcover:${id}`));
    missing = [];
    appIds.forEach((id, i) => {
      const h = hits[i];
      if (h == null) return missing.push(id);
      const v = typeof h === 'string' ? JSON.parse(h) : h;
      result[id] = v.none ? null : v;
    });
  } catch { missing = appIds; }

  if (missing.length) {
    const fresh = await getCoversBySteamAppIds(missing);
    for (const [id, val] of Object.entries(fresh)) {
      result[id] = val;
      try {
        await redis.set(`igdb:steamcover:${id}`, JSON.stringify(val ?? { none: true }),
          { ex: val ? 7 * DAY : 1 * DAY });
      } catch { /* ignore */ }
    }
  }
  return result;
}));

// DLCs + expansions — Steam first (like prices), IGDB fallback if not on Steam.
// ?limit=30&offset=0   (limit capped at DLC_MAX_LIMIT)
const dlcPaging = (req) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || DLC_DEFAULT_LIMIT, 1), DLC_MAX_LIMIT);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
  return { limit, offset };
};

// GET /steam/:appid/dlc  (fast path: frontend already has steamAppId from the details response)
router.get('/steam/:appid/dlc', wrap((req) => {
  const steamAppId = Number(req.params.appid);
  if (!steamAppId) throw Object.assign(new Error('Invalid Steam appid'), { status: 400 });
  return getDLCs({ steamAppId, ...dlcPaging(req) });
}));

// GET /steam/:appid  (full IGDB details for a Steam game)
router.get('/steam/:appid', wrap((req) =>
  getGameBySteamAppId(req.params.appid)));
//   cached(`igdb:steam:${req.params.appid}`, DAY, () => getGameBySteamAppId(req.params.appid))));

// GET /games/:id/dlc
router.get('/games/:id/dlc', wrap((req) => {
  const igdbId = Number(req.params.id);
  if (!igdbId) throw Object.assign(new Error('Invalid game id'), { status: 400 });
  return getDLCs({ igdbId, ...dlcPaging(req) });
}));

// GET /games/:id  (full details) — keep last
router.get('/games/:id', wrap((req) =>
  getGame(req.params.id)));
//   cached(`igdb:game:${req.params.id}`, DAY, () => getGame(req.params.id))));

module.exports = router;