const express = require("express");
const redis = require('../../../Utilities/redis.js');
const {
  BadRequest, searchGames, getGame, getGameBySteamAppId, getCoversBySteamAppIds,
  recentlyReleased, upcoming, releasesBetween, trending, getDLCs, toId,
} = require('../../Controllers/v2/igdb.js');
const { DLC_DEFAULT_LIMIT, DLC_MAX_LIMIT } = require('../../../Utilities/steamStore.js');

const router = express.Router();
const MIN = 60, HOUR = 3600, DAY = 86400;
const MAX_COVER_APPIDS = 2000;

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
    if (err instanceof BadRequest) return res.status(400).json({ error: err.message });
    console.error('[igdb]', err.message);
    res.status(502).json({ error: 'Game data provider unavailable' });
  }
};

router.get('/search', wrap((req) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  if (!q) return [];
  return searchGames(q);
//   return cached(`igdb:search:${q.toLowerCase()}`, HOUR, () => searchGames(q));
}));

router.get('/recent', wrap(() => recentlyReleased()));
// router.get('/recent', wrap(() => cached('igdb:recent', 30 * MIN, () => recentlyReleased())));
router.get('/upcoming', wrap(() => upcoming()));
// router.get('/upcoming', wrap(() => cached('igdb:upcoming', 30 * MIN, () => upcoming())));

router.get('/trending', wrap(() => trending()));
// router.get('/trending', wrap(() => cached('igdb:trending', 3 * HOUR, () => trending())));

router.get('/calendar', wrap((req) => {
  const year = Number(req.query.year);
  const month = Number(req.query.month);
  if (!Number.isInteger(year) || year < 2000 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new BadRequest('Valid year and month (1-12) required');
  }
  const from = Math.floor(Date.UTC(year, month - 1, 1) / 1000);
  const to = Math.floor(Date.UTC(year, month, 1) / 1000) - 1;
  return cached(`igdb:cal:v3:${year}-${month}`, 6 * HOUR, () => releasesBetween(from, to));
}));

router.post('/steam/covers', wrap(async (req) => {
  const raw = Array.isArray(req.body?.appIds) ? req.body.appIds : [];
  const appIds = [...new Set(raw.map(Number).filter(Number.isInteger).filter((n) => n > 0))].slice(0, MAX_COVER_APPIDS);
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

const dlcPaging = (req) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || DLC_DEFAULT_LIMIT, 1), DLC_MAX_LIMIT);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
  return { limit, offset };
};

router.get('/steam/:appid/dlc', wrap((req) => {
  const steamAppId = Number(req.params.appid);
  if (!Number.isInteger(steamAppId) || steamAppId <= 0) throw new BadRequest('Invalid Steam appid');
  return getDLCs({ steamAppId, ...dlcPaging(req) });
}));

router.get('/steam/:appid', wrap((req) => {
  const appId = Number(req.params.appid);
  if (!Number.isInteger(appId) || appId <= 0) throw new BadRequest('Invalid Steam appid');
  return getGameBySteamAppId(appId);
//   cached(`igdb:steam:${req.params.appid}`, DAY, () => getGameBySteamAppId(req.params.appid))));
}));

router.get('/games/:id/dlc', wrap((req) =>
  getDLCs({ igdbId: toId(req.params.id), ...dlcPaging(req) })));

router.get('/games/:id', wrap((req) =>
  getGame(req.params.id)));
//   cached(`igdb:game:${req.params.id}`, DAY, () => getGame(req.params.id))));

module.exports = router;
