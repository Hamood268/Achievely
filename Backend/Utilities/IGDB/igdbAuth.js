const redis = require("../../Utilities/redis");
const { IGDB } = require('../constants');

const CACHE_KEY = 'igdb:token';
const TOKEN_URL = IGDB.TOKEN;
const BUFFER_SECONDS = 60 * 60 * 24;

async function fetchNewIgdbToken() {
  const params = new URLSearchParams({
    client_id: process.env.TWITCH_CLIENT_ID,
    client_secret: process.env.TWITCH_CLIENT_SECRET,
    grant_type: 'client_credentials',
  });

  const res = await fetch(`${TOKEN_URL}?${params.toString()}`, { method: 'POST' });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Twitch token request failed: ${res.status} ${body}`);
  }

  const data = await res.json();

  await redis.set(CACHE_KEY, data.access_token, {
    ex: data.expires_in - BUFFER_SECONDS,
  });

  return data.access_token;
}

async function getIgdbToken() {
  const cached = await redis.get(CACHE_KEY);
  if (cached) return cached;
  return fetchNewIgdbToken();
}

async function igdbFetch(makeRequest) {
  let token = await getIgdbToken();
  let res = await makeRequest(token);

  if (res.status === 401) {
    await redis.del(CACHE_KEY);
    token = await fetchNewIgdbToken();
    res = await makeRequest(token);
  }

  return res;
}

module.exports = { getIgdbToken, igdbFetch };