const { IGDB } = require('../constants')
const IMG = IGDB.IMAGES;

// sizes: t_thumb, t_cover_small, t_cover_big, t_cover_big_2x, t_720p, t_1080p
const img = (imageId, size = 't_cover_big') =>
  imageId ? `${IMG}/${size}/${imageId}.jpg` : null;

const names = (arr) => (Array.isArray(arr) ? arr : []).map((x) => x?.name).filter(Boolean);
const toDate = (ts) => (ts ? new Date(ts * 1000).toISOString().slice(0, 10) : null);

const HOSTS = [
  ['store.steampowered.com', 'steam'], ['steamcommunity.com', 'steam'],
  ['epicgames.com', 'epic'], ['gog.com', 'gog'],
  ['store.playstation.com', 'playstation'], ['xbox.com', 'xbox'],
  ['nintendo.com', 'nintendo'], ['apps.apple.com', 'appstore'],
  ['itunes.apple.com', 'appstore'], ['play.google.com', 'googleplay'], ['youtube.com', 'youtube'], ['youtu.be', 'youtube'],
  ['twitter.com', 'twitter'], ['x.com', 'twitter'], ['facebook.com', 'facebook'],
  ['instagram.com', 'instagram'], ['twitch.tv', 'twitch'], ['reddit.com', 'reddit'],
  ['discord.gg', 'discord'], ['discord.com', 'discord'],
  ['wikipedia.org', 'wikipedia'], ['fandom.com', 'wiki'], ['wikia.com', 'wiki'],
];

function classifyUrl(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    for (const [h, type] of HOSTS) if (host === h || host.endsWith(`.${h}`)) return type;
  } catch { }
  return 'website';
}

// Steam appid from external_games. Primary: source id 1 = Steam
function steamAppIdOf(g) {
  for (const e of g.external_games || []) {
    if (e?.external_game_source === 1 && e.uid) return Number(e.uid);
    const hit = /store\.steampowered\.com\/app\/(\d+)/.exec(e?.url || '');
    if (hit) return Number(hit[1]);
  }
  return null;
}

// Light shape for lists/cards. Keeps RAWG-style keys so the frontend barely changes.
function mapCard(g) {
  const cover = g.cover?.image_id;
  return {
    id: g.id,
    slug: g.slug || null,
    name: g.name || 'Unknown',
    releaseDate: toDate(g.first_release_date),
    releaseTimestamp: g.first_release_date || null,
    rating: g.total_rating ? +(g.total_rating / 20).toFixed(2) : null,
    score: g.total_rating ? Math.round(g.total_rating) : null,
    hypes: g.hypes || 0,
    ratingCount: g.total_rating_count || 0,
    steamAppId: steamAppIdOf(g),
    background_image: img(cover, 't_cover_big'),
    cover: {
      small: img(cover, 't_cover_small'),
      big: img(cover, 't_cover_big'),
      big2x: img(cover, 't_cover_big_2x'),
    },
    genres: names(g.genres).map((name) => ({ name })),
    platforms: names(g.platforms).map((name) => ({ platform: { name } })),
  };
}

// Full shape for the game details page.
function mapDetail(g) {
  const companies = Array.isArray(g.involved_companies) ? g.involved_companies : [];

  const websites = (g.websites || [])
    .filter((w) => w?.url)
    .map((w) => ({ url: w.url, type: classifyUrl(w.url) }));

  return {
    ...mapCard(g),
    description: g.summary || '',
    storyline: g.storyline || '',
    igdbUrl: g.url || null,

    screenshots: (g.screenshots || []).map((s) => ({
      thumb: img(s.image_id, 't_screenshot_med'),
      full: img(s.image_id, 't_1080p'),
    })),
    artworks: (g.artworks || []).map((a) => img(a.image_id, 't_1080p')),
    themes: names(g.themes),
    modes: names(g.game_modes),
    perspectives: names(g.player_perspectives),
    engines: names(g.game_engines),
    developers: companies.filter((c) => c.developer).map((c) => c.company?.name).filter(Boolean),
    publishers: companies.filter((c) => c.publisher).map((c) => c.company?.name).filter(Boolean),
    collection: names(g.collections)[0] || null,
    alternativeNames: names(g.alternative_names),

    ageRatings: (g.age_ratings || [])
      .map((a) => ({ org: a.organization?.name ?? null, rating: a.rating_category?.rating ?? null }))
      .filter((a) => a.org && a.rating),

    releaseDates: (g.release_dates || [])
      .filter((r) => r?.date)
      .map((r) => ({ date: toDate(r.date), platform: r.platform?.name || null })),

    stores: websites.filter((w) =>
      ['steam', 'epic', 'gog', 'playstation', 'xbox', 'nintendo', 'appstore', 'googleplay', 'itch'].includes(w.type)),
    socials: websites.filter((w) =>
      ['youtube', 'twitter', 'facebook', 'instagram', 'twitch', 'reddit', 'discord'].includes(w.type)),

    criticScore: g.aggregated_rating ? Math.round(g.aggregated_rating) : null,
    criticCount: g.aggregated_rating_count || 0,
    franchises: names(g.franchises),
    status: g.game_status?.status || null,
    videos: (g.videos || []).filter((v) => v?.video_id)
      .map((v) => ({ name: v.name || 'Trailer', url: `https://www.youtube.com/watch?v=${v.video_id}`, id: v.video_id })),
    similarGames: (g.similar_games || []).map((s) => ({
      id: s.id, name: s.name, slug: s.slug || null, cover: img(s.cover?.image_id, 't_cover_big'),
    })),
  };
}

module.exports = { mapDetail, mapCard }