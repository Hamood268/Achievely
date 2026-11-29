'use strict';

/* ── State ── */
let gameData        = null;
let allAchievements = [];
let currentFilter   = 'all';
let currentSort     = 'rarity';
let currentSearchQuery = '';   // achievement name/description search, set by the search toggle
let lightboxIndex   = 0;
let lightboxImages  = [];

// ── Platform / Store icons 

/* Global onerror handler — swaps a broken CDN img for an inline SVG fallback.
   Called as: onerror="window._siErr(this,'<svg>...</svg>')"  */
window._siErr = function(el, fallbackHtml) {
  const tmp = document.createElement('span');
  tmp.innerHTML = fallbackHtml;
  el.parentNode && el.parentNode.replaceChild(tmp.firstChild, el);
};

const SI = 'https://cdn.simpleicons.org';
const ICO_STYLE = 'display:inline-block;vertical-align:middle;flex-shrink:0;filter:invert(67%) sepia(89%) saturate(500%) hue-rotate(157deg) brightness(105%);';

const PILL_SVGS = {
  generic: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#00b8d9" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>`
};

/* Returns an <img> HTML string for a SimpleIcons slug, with cyan tint. */
function siIcon(slug) {
  return `<img src="${SI}/${slug}" width="14" height="14" alt="" aria-hidden="true" style="${ICO_STYLE}" loading="lazy" onerror="this.style.display='none'">`;
}

/* Inline SVG helper — cyan-tinted, 14×14, same baseline as siIcon output */
function inlineSvg(path, isStroked) {
  const strokeAttrs = isStroked
    ? `fill="none" stroke="#00b8d9" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"`
    : `fill="#00b8d9"`;
  return `<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" style="display:inline-block;vertical-align:middle;flex-shrink:0;" ${strokeAttrs} xmlns="http://www.w3.org/2000/svg">${path}</svg>`;
}


const XBOX_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" style="display:inline-block;vertical-align:middle;flex-shrink:0;" fill="none" stroke="#00b8d9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">
  <circle cx="12" cy="12" r="10"/>
  <line x1="8" y1="8" x2="16" y2="16"/>
  <line x1="16" y1="8" x2="8" y2="16"/>
</svg>`;

const GENERIC_ICON = inlineSvg(`<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>`, true);

const PlatformIconSVGs = {
  'PC':              siIcon('pcgamingwiki'),
  'Steam':           siIcon('steam'),
  'PlayStation':     siIcon('playstation'),
  'PlayStation 2':   siIcon('playstation2'),
  'PlayStation 3':   siIcon('playstation3'),
  'PlayStation 4':   siIcon('playstation4'),
  'PlayStation 5':   siIcon('playstation5'),
  'Xbox':            XBOX_ICON,
  'Xbox One':        XBOX_ICON,
  'Xbox 360':        XBOX_ICON,
  'Xbox Series S/X': XBOX_ICON,
  'Nintendo Switch': siIcon('nintendo'),
  'Wii':             siIcon('nintendo'),
  'Wii U':           siIcon('nintendo'),
  'GameCube':        GENERIC_ICON,
  'Dreamcast':       GENERIC_ICON,
  'Nintendo DS':     siIcon('nintendo'),
  'Nintendo 3DS':    siIcon('nintendo'),
  'Game Boy Advance':GENERIC_ICON,
  'iOS':             siIcon('apple'),
  'macOS':           siIcon('apple'),
  'Android':         siIcon('android'),
  'Linux':           siIcon('linux'),
};

const StoreIconSVGs = {
  'Steam':             siIcon('steam'),
  'Epic Games':        siIcon('epicgames'),
  'GOG':               siIcon('gog.com'),
  'PlayStation Store': siIcon('playstation'),
  'Xbox Store':        XBOX_ICON,
  'Xbox 360 Store':    XBOX_ICON,
  'Nintendo eShop':    siIcon('nintendo'),
  'App Store':         siIcon('appstore'),
  'Google Play':       siIcon('googleplay'),
  'Riot Games':       siIcon('riotgames'),
  'Rockstar':       siIcon('rockstargames'),
  'Rockstar Games':       siIcon('rockstargames'),
};

/* IGDB platform names ("PC (Microsoft Windows)", "Xbox Series X|S", "Nintendo
   Switch 2", "Mac", ...) rarely match the exact keys above, so fall back to
   a keyword match before giving up and showing the generic icon. */
function platformIconFor(name) {
  const n = String(name || '').toLowerCase();
  if (n.includes('playstation'))                              return PlatformIconSVGs['PlayStation'];
  if (n.includes('xbox'))                                     return XBOX_ICON;
  if (n.includes('nintendo') || n.includes('switch') || /\bwii\b/.test(n)) return PlatformIconSVGs['Nintendo Switch'];
  if (n.includes('windows') || n === 'pc')                    return PlatformIconSVGs['PC'];
  if (n === 'mac' || n.includes('macos') || /\bios\b/.test(n) || n.includes('visionos')) return PlatformIconSVGs['iOS'];
  if (n.includes('android'))                                  return PlatformIconSVGs['Android'];
  if (n.includes('linux'))                                    return PlatformIconSVGs['Linux'];
  return null;
}

const GENERIC_ICON_CLASS  = 'pill-icon--generic';
const PlatformIconClasses = PlatformIconSVGs;
const StoreIconClasses    = StoreIconSVGs;

/* ── Game page inline search bar ── */
function renderGameSearchBar() {
  const wrap = document.getElementById('game-search-wrap');
  if (!wrap) return;

  let dropdownIdx    = -1;
  let results        = [];

  const outerWrap = document.createElement('div');
  outerWrap.style.cssText = 'position:relative;max-width:480px;';

  const form = document.createElement('div');
  form.className = 'game-search-form';

  const icon = document.createElement('label');
  icon.className = 'game-search-icon';
  icon.htmlFor   = 'game-search-input';
  icon.setAttribute('aria-label', 'Search');
  icon.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`;

  const input = document.createElement('input');
  input.id = 'game-search-input';
  input.type = 'text';
  input.className = 'game-search-input';
  input.placeholder = 'Search another game…';
  input.maxLength = 120;
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('spellcheck', 'false');

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'game-search-btn';
  btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`;

  // Dropdown
  const dropdown = document.createElement('div');
  dropdown.style.cssText = 'position:absolute;top:calc(100% + 6px);left:0;right:0;background:rgba(10,20,38,0.97);border:1px solid var(--cyan-border);border-radius:var(--r-lg);backdrop-filter:blur(20px);box-shadow:0 12px 40px rgba(0,0,0,.5);overflow:hidden;display:none;z-index:50;';

  const closeDropdown = () => { dropdown.style.display = 'none'; dropdown.innerHTML = ''; results = []; dropdownIdx = -1; };

  const goToGame = (game) => {
    closeDropdown();
    location.href = GameData.href(game);
  };

  const renderDropdown = (games) => {
    results = games;
    dropdown.innerHTML = '';
    if (!games.length) { closeDropdown(); return; }
    dropdown.style.display = 'block';
    games.slice(0, 8).forEach((game, i) => {
      const item = document.createElement('div');
      item.style.cssText = 'display:flex;align-items:center;gap:12px;padding:9px 14px;cursor:pointer;border-bottom:1px solid rgba(0,212,255,.05);transition:background .15s;';
      item.addEventListener('mouseenter', () => { dropdownIdx = i; highlightItem(); });
      item.addEventListener('click', () => goToGame(game));

      const coverSrc = game.coverSmall || game.cover || game.background_image || '';
      const img = document.createElement('img');
      img.style.cssText = 'width:48px;height:28px;border-radius:4px;object-fit:cover;flex-shrink:0;background:var(--bg-surface);';
      img.alt = '';
      if (coverSrc) img.setAttribute('src', coverSrc);
      img.addEventListener('error', () => { img.style.display = 'none'; });

      const name = document.createElement('span');
      name.style.cssText = 'font-size:13px;font-weight:600;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;';
      name.textContent = game.name || '';

      item.appendChild(img);
      item.appendChild(name);
      dropdown.appendChild(item);
    });
  };

  const highlightItem = () => {
    Array.from(dropdown.children).forEach((el, i) => {
      el.style.background = i === dropdownIdx ? 'rgba(0,212,255,.07)' : '';
    });
  };

  // Debounce + abort + cache live in scripts/search-controller.js
  const search = createSearchController({
    fetcher: async (q, signal) => {
      const data = await apiFetchV2('/search', { q }, { signal });
      return GameData.list(data);
    },
    onResults: (games) => renderDropdown(games),
    onClear:   closeDropdown,
    onError:   closeDropdown,
  });
  search.attach(input);

  // Enter / button: use what's on screen only if it matches the text in the box,
  // otherwise search right now and open the first hit.
  const submit = () => {
    if (dropdownIdx >= 0 && results[dropdownIdx]) { goToGame(results[dropdownIdx]); return; }
    const val = input.value.trim();
    if (!val) return;
    if (results.length && search.isFresh(val)) { goToGame(results[0]); return; }
    search.flush(val).then(games => {
      if (games && games.length && input.value.trim() === val) goToGame(games[0]);
    });
  };

  input.addEventListener('keydown', e => {
    const items = Array.from(dropdown.children);
    if (e.key === 'ArrowDown') { e.preventDefault(); dropdownIdx = Math.min(dropdownIdx+1, items.length-1); highlightItem(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); dropdownIdx = Math.max(dropdownIdx-1, 0); highlightItem(); }
    else if (e.key === 'Enter') { e.preventDefault(); submit(); }
    else if (e.key === 'Escape') closeDropdown();
  });

  btn.addEventListener('click', submit);

  document.addEventListener('click', e => { if (!outerWrap.contains(e.target)) closeDropdown(); });

  form.appendChild(icon);
  form.appendChild(input);
  form.appendChild(btn);
  outerWrap.appendChild(form);
  outerWrap.appendChild(dropdown);
  wrap.appendChild(outerWrap);
}

/* ── Date formatter: YYYY-MM-DD → DD-MM-YYYY ── */
function fmtDate(str) {
  if (!str) return '';
  const p = String(str).split('T')[0].split('-');
  if (p.length === 3) return `${p[2]}-${p[1]}-${p[0]}`;
  return str;
}

/* ── Init ── */
document.addEventListener('DOMContentLoaded', () => {
  renderNavbar('game');
  renderFooter();
  initGame();
  initExportModal();
  initStatsExport();
});

/* ============================================================
   MAIN INIT — parse URL, kick off fetch sequence

   URL forms:
     game.html?name=<slug>                  public / canonical. Ids come from the
                                            local slug lookup (GameData.lookupGame),
                                            otherwise it is resolved via /search
     game.html?igdb=<IGDB id>               still accepted -> v2 /games/:id
     game.html?steam=<appid>                still accepted -> v2 /steam/:appid
   Whatever form is used, the address bar is rewritten to ?name=<slug> once the
   game has loaded, so the ids never stay in the public URL.
   The old ?id= param was a RAWG id; v2 can't use it, so it is ignored.
   ============================================================ */
const isNumeric = (v) => /^\d+$/.test(v || '');

async function resolveBySlug(slug) {
  const results = GameData.list(await apiFetchV2('/search', { q: slug.replace(/-/g, ' ').trim() }, { timeout: 30000 }));
  if (!results.length) throw Object.assign(new Error('Game not found.'), { status: 404 });
  return results.find(g => g.slug === slug)
      || results.find(g => GameData.slugify(g.name) === slug)
      || results[0];
}

async function loadGameDetail({ igdbId, steamAppId, slug }) {
  let raw = null;
  if (igdbId) {
    raw = await apiFetchV2(`/games/${encodeURIComponent(igdbId)}`, {}, { timeout: 30000 });
  } else {
    if (steamAppId) {
      try {
        raw = await apiFetchV2(`/steam/${encodeURIComponent(steamAppId)}`, {}, { timeout: 30000 });
      } catch (err) {
        // Not in IGDB under that app id — fall back to the name if we have one
        if (err.status !== 404 || !slug) throw err;
      }
    }
    if (!raw) {
      const hit = await resolveBySlug(slug);
      raw = await apiFetchV2(`/games/${encodeURIComponent(hit.id)}`, {}, { timeout: 30000 });
    }
  }
  const game = GameData.detail(raw);
  if (!game || !game.name) throw Object.assign(new Error('Game not found.'), { status: 404 });
  // Opened by Steam app id and the API answered -> that id is this game's Steam id
  if (steamAppId && game.steamAppId == null) game.steamAppId = Number(steamAppId);
  return game;
}

// Rewrites the address bar to the public form (name only). The ids are kept
// in the local slug lookup instead, so a reload still skips the search step.
function canonicalizeUrl(game) {
  try {
    const slug = game.slug || GameData.slugify(game.name);
    if (!slug) return;
    GameData.rememberGame(slug, game.id, game.steamAppId);
    history.replaceState(null, '', `${location.pathname}?name=${encodeURIComponent(slug)}${location.hash || ''}`);
  } catch (_) { /* history unavailable — harmless */ }
}

async function initGame() {
  const params     = new URLSearchParams(location.search);
  let igdbId       = isNumeric(params.get('igdb'))  ? params.get('igdb')  : null;
  let steamAppId   = isNumeric(params.get('steam')) ? params.get('steam') : null;
  const slug       = (params.get('name') || '').trim() || null;

  // Name-only URL (the public form): recover the ids remembered for this slug
  if (!igdbId && !steamAppId && slug) {
    const known = GameData.lookupGame(slug);
    if (known) {
      if (known.igdbId != null)     igdbId     = String(known.igdbId);
      else if (known.steamAppId != null) steamAppId = String(known.steamAppId);
    }
  }

  if (!igdbId && !steamAppId && !slug) {
    showPageError('No game specified. Please go back and select a game.');
    return;
  }

  // Show skeleton while loading — a cached cover (from a previous visit to
  // this same game) paints immediately, ahead of the game-data fetch
  const coverKey = slug ? `name:${slug}` : igdbId ? `igdb:${igdbId}` : `steam:${steamAppId}`;
  const cachedCover = getCachedCover(coverKey);
  if (!showFastHeroCover(cachedCover)) showHeroSkeleton();
  showAchievementSkeletons(12);

  try {
    // ── Step 1: game metadata (v2 / IGDB) ──
    gameData = await loadGameDetail({ igdbId, steamAppId, slug });

    cacheCover(gameData);
    canonicalizeUrl(gameData);
    renderHero(gameData);
    renderGameSearchBar();
    renderMeta(gameData);
    renderDescription(gameData);
    renderScreenshots(gameData.screenshots);
    renderVideos(gameData);
    renderSimilar(gameData);
    renderPrice(gameData);
    renderDemo(gameData);

    // Not on Steam = no achievements to show, so tidy the hero straight away
    // (bookmark moves next to the price pill) instead of waiting for the fetch.
    if (!gameData.steamAppId) hideAchievementsSection();

    // DLCs load in the background (own v2 endpoint) — never blocks achievements
    initDLCs(gameData);

    // ── Step 2: achievements (v1, keyed by Steam app id) ──
    // No Steam app id = not on Steam = no achievement data to look up.
    const steamId   = SteamID.get();
    const achParams = steamId ? `?steamId=${encodeURIComponent(steamId)}` : '';
    let achieveRaw  = null;
    let notOnSteam  = !gameData.steamAppId;
    if (!notOnSteam) {
      try {
        achieveRaw = await apiFetch(`/games/steam/${encodeURIComponent(gameData.steamAppId)}/achievements${achParams}`);
      } catch (err) {
        // 404 = Steam app has no achievement data — don't error the whole page
        if (err.status === 404 || (err.message && (err.message.includes('404') || err.message.toLowerCase().includes('not available') || err.message.toLowerCase().includes('not found')))) {
          notOnSteam = true;
          allAchievements = [];
        } else {
          throw err;
        }
      }
    }
    if (achieveRaw !== null) allAchievements = normalizeAchievements(achieveRaw);

    // completed: true/false/null is embedded per achievement in the response.
    // A game with zero achievements is just as much a dead end as one
    // that isn't on Steam at all — hide the whole section (header, filter
    // tabs, sort, search) rather than show empty controls with nothing to control.
    if (notOnSteam || allAchievements.length === 0) {
      hideAchievementsSection();
    } else {
      renderSteamBanner(steamId, gameData);
      renderAchievements();
    }

  } catch (err) {
    const message = err.status === 404 ? 'Game not found.' : err.message;
    Toast.error(`Couldn't load game. ${message}`);
    showPageError(message);
  }
}

/* ── Normalize achievement array ──
   Response shape: { count, hasPlayerData, achievements: [] }
   completed: true = unlocked, false = locked, null/absent = no Steam data ── */
function normalizeAchievements(data) {
  // Store hasPlayerData so renderAchievements can decide whether to show progress bar
  window._achHasPlayerData = !!(data.hasPlayerData);
  const list = Array.isArray(data) ? data : (data.achievements || data.results || []);
  return list.map(a => ({
    name:                 a.name        || 'Unknown Achievement',
    description:          a.description || '',
    isHidden:             a.isHidden    || false,
    icon:                 a.icon        || '',
    iconIncomplete:       a.iconIncomplete || a.icon || '',
    completionPercentage: parseFloat(a.completionPercentage || a.percent || 0),
    apiName:              a.apiName     || a.name || '',
    unlocked:             a.completed === true,
    unlockTime:           a.unlockTime  || a.unlocktime || null,
  }));
}

/* ============================================================
   HERO
   ============================================================ */
function showHeroSkeleton() {
  const wrap = document.getElementById('hero-wrap');
  if (!wrap) return;
  wrap.innerHTML = '';
  const sk = document.createElement('div');
  sk.className = 'hero-skeleton';
  wrap.appendChild(sk);
}

/* Session-cached cover, keyed by the same identifier used in the URL, so a
   repeat visit (back/forward, a bookmark card, revisiting a game) can paint
   the LCP image before the game-data fetch even resolves — the API
   round-trip is the one thing that truly blocks discovering this image on
   a cold first visit, since it isn't in the static HTML. */
function getCachedCover(key) {
  try { return sessionStorage.getItem(`game_cover_${key}`) || ''; }
  catch (_) { return ''; }
}

// Keys match the three ways the page can be opened: igdb:<id>, steam:<appid>, name:<slug>
function cacheCover(game) {
  if (!game || !game.cover) return;
  try {
    if (game.id != null)         sessionStorage.setItem(`game_cover_igdb:${game.id}`, game.cover);
    if (game.steamAppId != null) sessionStorage.setItem(`game_cover_steam:${game.steamAppId}`, game.cover);
    if (game.slug)               sessionStorage.setItem(`game_cover_name:${game.slug}`, game.cover);
  } catch (_) { /* storage unavailable — skip caching */ }
}

function showFastHeroCover(coverSrc) {
  const wrap = document.getElementById('hero-wrap');
  if (!wrap || !coverSrc) return false;

  wrap.innerHTML = '';
  const hero = document.createElement('section');
  hero.className = 'game-hero';
  hero.setAttribute('aria-label', 'Game hero');
  hero.setAttribute('aria-busy', 'true');

  const bg = document.createElement('div');
  bg.className = 'game-hero__bg';
  bg.style.backgroundImage = `url('${coverSrc}')`;

  const overlay = document.createElement('div');
  overlay.className = 'game-hero__overlay';

  const backBar = document.createElement('div');
  backBar.className = 'back-bar';
  backBar.innerHTML = `<a href="library.html" class="btn btn--sm btn--ghost"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>Library</a>`;

  const content = document.createElement('div');
  content.className = 'game-hero__content';

  const coverWrap = document.createElement('div');
  coverWrap.className = 'game-hero__cover-wrap';
  const img = document.createElement('img');
  img.className = 'game-hero__cover';
  img.alt      = '';
  img.width    = 220;
  img.height   = 330;
  img.loading  = 'eager';
  img.setAttribute('fetchpriority', 'high');
  img.setAttribute('src', coverSrc);
  coverWrap.appendChild(img);

  const info = document.createElement('div');
  info.className = 'game-hero__info';
  info.innerHTML = `
    <div class="skeleton" style="width:90px;height:12px;margin-bottom:14px;"></div>
    <div class="skeleton" style="width:65%;height:42px;margin-bottom:16px;"></div>
    <div class="skeleton" style="width:45%;height:16px;"></div>
  `;

  content.appendChild(coverWrap);
  content.appendChild(info);

  hero.appendChild(bg);
  hero.appendChild(overlay);
  hero.appendChild(backBar);
  hero.appendChild(content);
  wrap.appendChild(hero);
  return true;
}

/* Wide hero image: SteamGridDB banner if the API has one, else the first IGDB
   artwork (1080p), else the cover. */
function heroBackground(game) {
  return game.banner
    || (Array.isArray(game.artworks) && game.artworks[0])
    || game.background_image
    || game.cover
    || '';
}

/* Not out yet? Future release date, or no date but a pre-release status / "Coming Soon" price. */
function isComingSoon(game) {
  if (!game) return false;
  const raw = String(game.release_date || '').split('T')[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw > new Date().toISOString().slice(0, 10);
  }
  if (/^\d{4}$/.test(raw)) return Number(raw) > new Date().getFullYear();
  if (game.status && /upcoming|announced|coming soon|not yet|unreleased/i.test(game.status)) return true;
  return typeof game.price === 'string' && /coming soon/i.test(game.price);
}

function renderHero(game) {
  const wrap = document.getElementById('hero-wrap');
  if (!wrap) return;

  wrap.innerHTML = '';

  const hero = document.createElement('section');
  hero.className = 'game-hero';
  hero.setAttribute('aria-label', 'Game hero');

  // Background — prefer banner (3840×1240 wide hero image), fall back to background_image
  const bg = document.createElement('div');
  bg.className = 'game-hero__bg';
  const bgSrc = heroBackground(game);
  if (bgSrc) {
    bg.setAttribute('style', `background-image: url('${bgSrc}')`);
  }

  const overlay = document.createElement('div');
  overlay.className = 'game-hero__overlay';

  const scan = document.createElement('div');
  scan.className = 'game-hero__scan';
  scan.setAttribute('aria-hidden', 'true');

  // Content
  const content = document.createElement('div');
  content.className = 'game-hero__content';

  // Back button
  const backBar = document.createElement('div');
  backBar.className = 'back-bar';
  const backBtn = document.createElement('a');
  backBtn.href = 'library.html';
  backBtn.className = 'btn btn--sm btn--ghost';
  backBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`;
  const backText = document.createTextNode('Library');
  backBtn.appendChild(backText);
  backBar.appendChild(backBtn);
  hero.appendChild(backBar);

  // Cover — sits directly beside the title, not off on its own.
  // Native art is 600×900 (a clean 2:3), so it renders crisp scaled down.
  const coverWrap = document.createElement('div');
  coverWrap.className = 'game-hero__cover-wrap';
  const coverSrc = game.cover || game.background_image || '';
  if (coverSrc) {
    const img = document.createElement('img');
    img.className = 'game-hero__cover';
    img.alt       = '';
    img.width     = 220;
    img.height    = 330;
    img.loading   = 'eager';
    img.setAttribute('fetchpriority', 'high');
    img.setAttribute('src', coverSrc);
    img.addEventListener('error', () => { img.replaceWith(buildHeroCoverFallback()); });
    coverWrap.appendChild(img);
  } else {
    coverWrap.appendChild(buildHeroCoverFallback());
  }

  // Info
  const info = document.createElement('div');
  info.className = 'game-hero__info';

  // Eyebrow
  const eyebrow = document.createElement('div');
  eyebrow.className = 'game-hero__eyebrow';
  // Genres are shown once, in the metadata strip below — not repeated here.
  const comingSoon = isComingSoon(game);
  if (comingSoon) {
    const soon = document.createElement('span');
    soon.className = 'game-status-pill game-status-pill--soon';
    soon.textContent = 'Coming Soon';
    if (game.release_date) soon.title = `Releases ${fmtDate(game.release_date)}`;
    eyebrow.appendChild(soon);
  }
  // Anything other than "Released" (Early Access, Beta, Cancelled, Delisted…) gets a flag.
  // A pre-release status would only repeat the Coming Soon pill, so skip it then.
  if (game.status && game.status !== 'Released'
      && !(comingSoon && /upcoming|announced|coming soon|not yet|unreleased/i.test(game.status))) {
    const st = document.createElement('span');
    st.className = 'game-status-pill' + (/cancel|delist|offline/i.test(game.status) ? ' game-status-pill--bad' : '');
    st.textContent = game.status;
    eyebrow.appendChild(st);
  }

  // Title
  const title = document.createElement('h1');
  title.className = 'game-hero__title';
  title.textContent = game.name || 'Unknown Game';

  // Sub row
  const sub = document.createElement('div');
  sub.className = 'game-hero__sub';

  if (game.developers && game.developers.length) {
    const dev = document.createElement('span');
    dev.className = 'game-hero__developer';
    dev.textContent = game.developers[0];
    sub.appendChild(dev);
  }

  if (game.release_date) {
    const rel = document.createElement('span');
    rel.className = 'game-hero__release';
    rel.textContent = fmtDate(game.release_date);
    sub.appendChild(rel);
  }

  // Rating
  const ratingRow = document.createElement('div');
  ratingRow.className = 'game-hero__rating';

  if (game.rating) {
    const stars = buildStars(parseFloat(game.rating));
    ratingRow.appendChild(stars);
    const ratingVal = document.createElement('span');
    ratingVal.className = 'rating-value';
    ratingVal.textContent = parseFloat(game.rating).toFixed(1);
    ratingRow.appendChild(ratingVal);
  }

  if (game.metacritic) {
    const mc = document.createElement('span');
    const score = parseInt(game.metacritic, 10);
    mc.className = 'metacritic-badge ' + (score >= 75 ? 'metacritic-badge--green' : score >= 50 ? 'metacritic-badge--yellow' : 'metacritic-badge--red');
    mc.textContent = score;
    ratingRow.appendChild(mc);
  } else if (game.criticScore) {
    const cs = document.createElement('span');
    cs.className = 'metacritic-badge critic-badge ' + (game.criticScore >= 75 ? 'metacritic-badge--green' : game.criticScore >= 50 ? 'metacritic-badge--yellow' : 'metacritic-badge--red');
    cs.textContent = game.criticScore;
    cs.title = `Critic score${game.criticCount ? ` · ${game.criticCount} review${game.criticCount === 1 ? '' : 's'}` : ''}`;
    ratingRow.appendChild(cs);
  }

  // Price / demo pills — populated by renderPrice() / renderDemo(). Lives
  // in the hero so it's always visible, independent of whether the game
  // has screenshots.
  const priceRow = document.createElement('div');
  priceRow.id = 'price-pill-slot';
  priceRow.className = 'game-hero__price-row';

  // Primary actions: Achievements (prominent) + bookmark (secondary icon)
  const actions = document.createElement('div');
  actions.className = 'game-hero__actions';

  const achBtn = document.createElement('a');
  achBtn.id = 'hero-ach-btn';
  achBtn.href = '#achievements';
  achBtn.className = 'btn';
  achBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="8 21 12 17 16 21"/><path d="M5 3H19"/><path d="M5 3C5 3 5 10 12 10 19 10 19 3 19 3"/><path d="M5 3H3a2 2 0 0 0-2 2v1a4 4 0 0 0 4 4h1"/><path d="M19 3h2a2 2 0 0 1 2 2v1a4 4 0 0 1-4 4h-1"/><line x1="12" y1="17" x2="12" y2="10"/></svg>`;
  achBtn.appendChild(document.createTextNode('Achievements'));
  const achCount = document.createElement('span');
  achCount.id = 'hero-ach-count';
  achCount.className = 'hero-ach-count';
  achBtn.appendChild(achCount);
  actions.appendChild(achBtn);
  actions.appendChild(buildBookmarkButton(game));

  if (eyebrow.children.length) info.appendChild(eyebrow);
  info.appendChild(title);
  info.appendChild(sub);
  if (ratingRow.children.length) info.appendChild(ratingRow);
  info.appendChild(priceRow);
  info.appendChild(actions);

  content.appendChild(coverWrap);
  content.appendChild(info);

  hero.appendChild(bg);
  hero.appendChild(overlay);
  hero.appendChild(scan);
  hero.appendChild(content);

  wrap.appendChild(hero);
}

function buildHeroCoverFallback() {
  const d = document.createElement('div');
  d.className = 'game-hero__cover-fallback';
  d.innerHTML = `<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.3"><line x1="6" y1="12" x2="10" y2="12"/><line x1="8" y1="10" x2="8" y2="14"/><circle cx="15.5" cy="11.5" r="0.5" fill="currentColor"/><circle cx="17.5" cy="13.5" r="0.5" fill="currentColor"/><path d="M21 6H3a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2z"/></svg>`;
  return d;
}

function buildStars(rating) {
  const wrap = document.createElement('div');
  wrap.className = 'rating-stars';
  wrap.setAttribute('aria-label', `Rating: ${rating} out of 5`);
  const max = 5;
  for (let i = 1; i <= max; i++) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('aria-hidden', 'true');
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('points', '12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2');
    poly.setAttribute('fill', 'currentColor');
    svg.appendChild(poly);
    svg.setAttribute('class', 'rating-star ' + (i <= Math.floor(rating) ? '' : i <= rating + 0.5 ? 'rating-star--half' : 'rating-star--empty'));
    wrap.appendChild(svg);
  }
  return wrap;
}

/* ============================================================
   METADATA STRIP — platforms / stores / genres pills, plus an
   icon-led stats row (developer, publisher, released, updated,
   playtime). Full-width, sits right below the hero — not pinned
   in a sticky column competing with the achievements list.
   ============================================================ */
const STAT_ICONS = {
  developer: inlineSvg(`<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>`, true),
  publisher: inlineSvg(`<path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 0 1-5.8-1.6"/>`, true),
  released:  inlineSvg(`<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>`, true),
  updated:   inlineSvg(`<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>`, true),
  franchise: inlineSvg(`<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>`, true),
  engine:    inlineSvg(`<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/>`, true),
  age:       inlineSvg(`<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>`, true),
  playtime:  inlineSvg(`<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>`, true),
};

function renderMeta(game) {
  const wrap = document.getElementById('meta-wrap');
  if (!wrap) return;

  wrap.innerHTML = '';
  const section = document.createElement('div');
  section.className = 'game-meta';

  if (game.platforms && game.platforms.length) {
    section.appendChild(buildMetaGroup('Platforms', game.platforms, PlatformIconClasses, false, platformIconFor));
  }
  if (game.stores && game.stores.length) {
    section.appendChild(buildMetaGroup('Available On', game.stores, StoreIconClasses, false, undefined, game.storeUrls));
  }
  if (game.genres && game.genres.length) {
    section.appendChild(buildMetaGroup('Genres', game.genres, {}, true));
  }
  if (game.modes && game.modes.length) {
    section.appendChild(buildMetaGroup('Game Modes', game.modes, {}, true));
  }
  if (game.perspectives && game.perspectives.length) {
    section.appendChild(buildMetaGroup('Perspective', game.perspectives, {}, true));
  }

  const ttb = buildTimeToBeat(game.timeToBeat);
  if (ttb) section.appendChild(ttb);

  const stats = document.createElement('div');
  stats.className = 'meta-stats';
  if (game.developers && game.developers.length) {
    stats.appendChild(buildMetaStat(STAT_ICONS.developer, 'Developer', game.developers.join(', ')));
  }
  if (game.publishers && game.publishers.length) {
    stats.appendChild(buildMetaStat(STAT_ICONS.publisher, 'Publisher', game.publishers.join(', ')));
  }
  if (game.release_date) {
    stats.appendChild(buildMetaStat(STAT_ICONS.released, 'Released', fmtDate(game.release_date)));
  }
  const franchises = [...new Set([game.collection, ...(game.franchises || [])].filter(Boolean))];
  if (franchises.length) {
    stats.appendChild(buildMetaStat(STAT_ICONS.franchise, franchises.length > 1 ? 'Franchises' : 'Franchise', franchises.join(', ')));
  }
  if (game.engines && game.engines.length) {
    stats.appendChild(buildMetaStat(STAT_ICONS.engine, 'Engine', game.engines.join(', ')));
  }
  const ages = (game.ageRatings || []).map((a) => `${a.org} ${a.rating}`);
  if (ages.length) {
    stats.appendChild(buildMetaStat(STAT_ICONS.age, 'Age Rating', ages.slice(0, 3).join(' · ')));
  }
  if (game.latest_update) {
    stats.appendChild(buildMetaStat(STAT_ICONS.updated, 'Recent Update', fmtDate(game.latest_update)));
  }
  if (stats.children.length) section.appendChild(stats);

  wrap.appendChild(section);

  // Tags live with the description, not here — they're content
  // descriptors, not "where/how to play" facts. See renderDescription().
}

/* ── Time to beat (IGDB game_time_to_beats — same idea as HowLongToBeat) ──
   timeToBeat = { rushed, normal, complete } in hours, any may be null */
function fmtHours(h) {
  if (h == null) return null;
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}m`;
  return `${Number.isInteger(h) ? h : h.toFixed(1)}h`;
}

function buildTimeToBeat(t) {
  if (!t) return null;
  const tiles = [
    ['Rushed', t.rushed, 'Main story, skipping everything optional'],
    ['Normal', t.normal, 'Main story plus some side content'],
    ['Completionist', t.complete, '100% — everything'],
  ].filter(([, v]) => v != null);
  if (!tiles.length) return null;

  const group = document.createElement('div');
  group.className = 'meta-group ttb';

  const lbl = document.createElement('div');
  lbl.className = 'meta-group__label';
  lbl.textContent = 'Time to Beat';
  group.appendChild(lbl);

  const grid = document.createElement('div');
  grid.className = 'ttb__grid';
  tiles.forEach(([name, hours, hint]) => {
    const tile = document.createElement('div');
    tile.className = 'ttb__tile';
    tile.title = hint;
    const val = document.createElement('div');
    val.className = 'ttb__value';
    val.textContent = fmtHours(hours);
    const nm = document.createElement('div');
    nm.className = 'ttb__label';
    nm.textContent = name;
    tile.appendChild(val);
    tile.appendChild(nm);
    grid.appendChild(tile);
  });
  group.appendChild(grid);
  return group;
}

function buildMetaGroup(label, items, iconClassMap, isGenre, resolveIcon, linkMap) {
  const group = document.createElement('div');
  group.className = 'meta-group';

  const lbl = document.createElement('div');
  lbl.className = 'meta-group__label';
  lbl.textContent = label;

  const pills = document.createElement('div');
  pills.className = 'meta-pills';

  items.forEach(item => {
    // Store pills become real links when we have the store page URL
    const href = linkMap && linkMap[item];
    const pill = document.createElement(href ? 'a' : 'div');
    pill.className = 'meta-pill' + (isGenre ? ' meta-pill--genre' : '') + (href ? ' meta-pill--link' : '');
    if (href) {
      pill.href = href;
      pill.target = '_blank';
      pill.rel = 'noopener noreferrer';
      pill.setAttribute('aria-label', `Open ${item} store page (opens in a new tab)`);
    }

    if (!isGenre) {
      const svgMarkup = iconClassMap[item] || (resolveIcon && resolveIcon(item)) || PILL_SVGS.generic;
      const iconWrap = document.createElement('span');
      iconWrap.setAttribute('aria-hidden', 'true');
      iconWrap.style.cssText = 'display:inline-flex;align-items:center;flex-shrink:0;';
      iconWrap.innerHTML = svgMarkup;
      pill.appendChild(iconWrap);
    }

    const text = document.createTextNode(item);
    pill.appendChild(text);
    pills.appendChild(pill);
  });

  group.appendChild(lbl);
  group.appendChild(pills);
  return group;
}

function buildMetaStat(iconSvg, label, value) {
  const row = document.createElement('div');
  row.className = 'meta-stat';

  const icon = document.createElement('span');
  icon.className = 'meta-stat__icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = iconSvg;

  const text = document.createElement('div');
  text.className = 'meta-stat__text';
  const lbl = document.createElement('div');
  lbl.className = 'meta-stat__label';
  lbl.textContent = label;
  const val = document.createElement('div');
  val.className = 'meta-stat__value';
  val.textContent = value;
  text.appendChild(lbl);
  text.appendChild(val);

  row.appendChild(icon);
  row.appendChild(text);
  return row;
}

/* ── Clamp-aware "Show more" toggles ──
   Shows `btn` only while `el` is collapsed AND its content really overflows
   the clamp (or while expanded, so "Show less" stays reachable). Re-checks on
   every size change (resize, font load, layout shift), so it never sticks on. */
function watchClamp(el, btn, isCollapsed) {
  const check = () => {
    if (!el.isConnected) return;
    if (!isCollapsed()) { btn.hidden = false; return; }
    btn.hidden = el.scrollHeight <= el.clientHeight + 1;
  };
  if ('ResizeObserver' in window) new ResizeObserver(check).observe(el);
  requestAnimationFrame(check);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(check);
}

/* ── Description ── */
function renderDescription(game) {
  const wrap = document.getElementById('description-wrap');
  const hasDescription = !!game.description;
  const hasTags = !!(game.tags && game.tags.length);
  if (!wrap || (!hasDescription && !hasTags)) { if (wrap) wrap.style.display = 'none'; return; }

  wrap.innerHTML = '';
  const section = document.createElement('div');
  section.className = 'game-description';

  if (hasDescription) {
    const text = document.createElement('p');
    text.className = 'game-description__text truncated';
    // Safe — escaped via sanitizeHTML
    text.innerHTML = sanitizeHTML(game.description);
    text.style.whiteSpace = 'pre-line'; // IGDB summaries use \n\n between paragraphs

    const toggle = document.createElement('button');
    toggle.className = 'game-description__toggle';
    toggle.textContent = 'Show more';
    toggle.hidden = true; // revealed only if the text is really clamped
    toggle.addEventListener('click', () => {
      // classList.toggle returns true when 'truncated' was ADDED (collapsed)
      const collapsed = text.classList.toggle('truncated');
      toggle.textContent = collapsed ? 'Show more' : 'Show less';
    });

    section.appendChild(text);
    section.appendChild(toggle);
    watchClamp(text, toggle, () => text.classList.contains('truncated'));
  }

  if (hasTags) {
    const tagsWrap = document.createElement('div');
    tagsWrap.className = 'meta-pills game-description__tags';
    game.tags.slice(0, 10).forEach(tag => {
      const pill = document.createElement('div');
      pill.className = 'meta-pill meta-pill--genre';
      pill.textContent = tag;
      tagsWrap.appendChild(pill);
    });
    section.appendChild(tagsWrap);
  }
  wrap.appendChild(section);
}

/* ============================================================
   PRICE — compact pill(s) in the sidebar's top card
   ============================================================ */
function renderPrice(game) {
  // Inject into the slot created by renderHero()
  const slot = document.getElementById('price-pill-slot');
  if (!slot) return;

  let price = game.price;
  if (typeof price === 'string') {
    const t = price.trim();
    if (!t || /coming soon/i.test(t)) return;   // the Coming Soon pill covers this
    price = { current: t };
  }
  if (!price) return;

  const current  = (price.current  || '').trim();
  const original = (price.original || '').trim();
  const discount = parseInt(price.discount || 0, 10);
  const onSale   = !!price.onSale;
  const editions = Array.isArray(price.editions) ? price.editions : [];
  const isFree   = !current || current === '$0' || current === '$0.00'
                   || current.toLowerCase() === 'free to play'
                   || current.toLowerCase() === 'free';

  const pill = document.createElement('div');
  pill.className = 'price-pill';

  if (isFree) {
    pill.classList.add('price-pill--free');
    pill.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;
    pill.appendChild(document.createTextNode('Free to Play'));
  } else if (onSale && original && discount > 0) {
    pill.classList.add('price-pill--sale');
    const badge = document.createElement('span');
    badge.className = 'price-pill__discount';
    badge.textContent = `-${discount}%`;
    const orig = document.createElement('span');
    orig.className = 'price-pill__original';
    orig.textContent = original;
    const cur = document.createElement('span');
    cur.className = 'price-pill__current';
    cur.textContent = current;
    pill.appendChild(badge);
    pill.appendChild(orig);
    pill.appendChild(cur);
  } else {
    pill.classList.add('price-pill--regular');
    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.style.cssText = 'display:inline-flex;align-items:center;';
    icon.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.59 13.41 11 3.83A2 2 0 0 0 9.59 3.17L3.17 9.59A2 2 0 0 0 3.83 11l9.58 9.59a2 2 0 0 0 2.83 0l4.35-4.35a2 2 0 0 0 0-2.83Z"/><circle cx="7.5" cy="7.5" r="1.5" fill="currentColor" stroke="none"/></svg>`;
    const cur = document.createElement('span');
    cur.className = 'price-pill__current';
    cur.textContent = current;
    pill.appendChild(icon);
    pill.appendChild(cur);
  }

  // Editions popover chevron — only when multiple editions exist
  if (editions.length > 1) {
    const edBtn = document.createElement('button');
    edBtn.className = 'price-pill__editions-btn';
    edBtn.type = 'button';
    edBtn.setAttribute('aria-label', 'View editions');
    edBtn.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>`;

    const popover = document.createElement('div');
    popover.className = 'price-editions-popover';
    popover.setAttribute('role', 'listbox');
    popover.setAttribute('aria-label', 'Game editions');

    editions.forEach(ed => {
      const item = document.createElement('div');
      item.className = 'price-editions-popover__item';
      const cleanName = (ed.name || '').replace(/\s*[-–]\s*\$[\d.,]+(\s*[-–]?\s*\$[\d.,]+)?$/, '').trim();
      const nameEl = document.createElement('span');
      nameEl.className = 'price-editions-popover__name';
      nameEl.textContent = cleanName;
      const priceEl = document.createElement('span');
      priceEl.className = 'price-editions-popover__price';
      priceEl.textContent = ed.price ? `$${parseFloat(ed.price).toFixed(2)}` : '';
      item.appendChild(nameEl);
      item.appendChild(priceEl);
      popover.appendChild(item);
    });

    let open = false;
    edBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      open = !open;
      popover.classList.toggle('open', open);
      edBtn.classList.toggle('active', open);
    });
    // Clicks inside the list (scrollbar track, tapping a row) shouldn't close it
    popover.addEventListener('click', (e) => e.stopPropagation());
    document.addEventListener('click', () => {
      if (open) { open = false; popover.classList.remove('open'); edBtn.classList.remove('active'); }
    });

    pill.appendChild(edBtn);
    slot.appendChild(pill);
    slot.appendChild(popover);
    return;
  }

  slot.appendChild(pill);
}

/* ============================================================
   DEMO PILL — same slot as price pill, mirrors its pill styling
   ============================================================ */
function renderDemo(game) {
  const slot = document.getElementById('price-pill-slot');
  if (!slot) return;

  if (!game.hasDemo) return;

  const pill = document.createElement('div');
  pill.className = 'price-pill demo-pill';
  pill.innerHTML = `<span class="demo-pill__dot" aria-hidden="true"></span><svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4.5v15a1 1 0 0 0 1.53.85l12-7.5a1 1 0 0 0 0-1.7l-12-7.5A1 1 0 0 0 6 4.5Z"/></svg>`;
  pill.appendChild(document.createTextNode('Demo Available'));

  slot.appendChild(pill);
}

/* ============================================================
   DLC SECTION — horizontal scroll row (mirrors screenshots layout)
   Own v2 endpoint, paged: /steam/:appid/dlc (Steam first, like prices),
   or /games/:id/dlc for games that aren't on Steam.
   Response: { total, offset, limit, count, DLC: [...] }
   ============================================================ */
async function fetchDlcPage(game, offset) {
  const path = game.steamAppId
    ? `/steam/${encodeURIComponent(game.steamAppId)}/dlc`
    : `/games/${encodeURIComponent(game.id)}/dlc`;
  const data = await apiFetchV2(path, { offset }, { timeout: 30000 });
  const items = Array.isArray(data) ? data : (data.DLC || data.dlc || data.results || []);
  const total = (data && typeof data.total === 'number') ? data.total : items.length;
  return { items, total };
}

async function initDLCs(game) {
  const wrap = document.getElementById('dlc-wrap');
  if (!wrap) return;
  wrap.innerHTML = '';
  if (game.id == null && !game.steamAppId) return;
  try {
    const { items, total } = await fetchDlcPage(game, 0);
    renderDLCs(game, items, total);
  } catch (_) {
    // DLCs are a nice-to-have — a failure just leaves the section hidden
  }
}

// Strip the base game's name so cards read "Hearts of Stone Soundtrack",
// not "The Witcher 3: Wild Hunt - Hearts of Stone Soundtrack".
function cleanDlcName(name, gameName) {
  const full = String(name || '').trim();
  if (!full) return 'DLC';
  const base = String(gameName || '').trim();
  if (base && full.toLowerCase().startsWith(base.toLowerCase())) {
    const rest = full.slice(base.length).replace(/^[\s:–—-]+/, '').trim();
    if (rest) return rest;
  }
  return full;
}

/* ============================================================
   TRAILERS — click-to-play YouTube (no iframe until the user asks)
   SIMILAR GAMES — IGDB similar_games, links to their game pages
   ============================================================ */
function buildRailSection({ id, title, count, labelNoun }) {
  const section = document.createElement('section');
  section.className = 'dlc-section';
  section.setAttribute('aria-labelledby', id);

  const header = document.createElement('div');
  header.className = 'screenshots-header dlc-section__header';

  const titleEl = document.createElement('h2');
  titleEl.className = 'screenshots-title';
  titleEl.id = id;
  titleEl.textContent = title;
  header.appendChild(titleEl);

  if (count != null) {
    const badge = document.createElement('span');
    badge.className = 'dlc-count';
    badge.textContent = count;
    header.appendChild(badge);
  }

  const spacer = document.createElement('div');
  spacer.style.flex = '1';
  header.appendChild(spacer);

  const track = document.createElement('div');
  track.className = 'dlc-track';

  const navRow = document.createElement('div');
  navRow.className = 'screenshots-nav';
  [['left', '15 18 9 12 15 6'], ['right', '9 18 15 12 9 6']].forEach(([dir, pts]) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'screenshots-nav-btn';
    btn.setAttribute('aria-label', `Scroll ${labelNoun} ${dir}`);
    btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="${pts}"/></svg>`;
    btn.addEventListener('click', () => track.scrollBy({ left: dir === 'left' ? -260 : 260, behavior: 'smooth' }));
    navRow.appendChild(btn);
  });
  header.appendChild(navRow);

  section.appendChild(header);
  section.appendChild(track);
  return { section, track };
}

function renderVideos(game) {
  const wrap = document.getElementById('videos-wrap');
  if (!wrap) return;
  wrap.innerHTML = '';

  const videos = (game.videos || []).filter((v) => v && /^[\w-]{6,20}$/.test(v.id || '')).slice(0, 8);
  if (!videos.length) return;

  const { section, track } = buildRailSection({ id: 'videos-heading', title: 'Trailers', count: videos.length, labelNoun: 'trailers' });

  videos.forEach((v) => {
    const card = document.createElement('div');
    card.className = 'video-card';

    const thumb = document.createElement('button');
    thumb.type = 'button';
    thumb.className = 'video-card__thumb';
    thumb.setAttribute('aria-label', `Play ${v.name || 'trailer'}`);

    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.setAttribute('src', `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`);
    img.addEventListener('error', () => { img.style.display = 'none'; });
    thumb.appendChild(img);

    const play = document.createElement('span');
    play.className = 'video-card__play';
    play.setAttribute('aria-hidden', 'true');
    play.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
    thumb.appendChild(play);

    thumb.addEventListener('click', () => {
      const frame = document.createElement('iframe');
      frame.className = 'video-card__frame';
      frame.src = `https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0`;
      frame.title = v.name || 'Trailer';
      frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen = true;
      thumb.replaceWith(frame);
    }, { once: true });

    const name = document.createElement('div');
    name.className = 'dlc-card__name';
    name.textContent = v.name || 'Trailer';
    name.title = v.name || 'Trailer';

    card.appendChild(thumb);
    card.appendChild(name);
    track.appendChild(card);
  });

  wrap.appendChild(section);
}

function renderSimilar(game) {
  const wrap = document.getElementById('similar-wrap');
  if (!wrap) return;
  wrap.innerHTML = '';

  const games = (game.similarGames || []).filter((g) => g && g.id != null && g.name).slice(0, 12);
  if (!games.length) return;

  const { section, track } = buildRailSection({ id: 'similar-heading', title: 'Similar Games', count: null, labelNoun: 'similar games' });

  games.forEach((g) => {
    const card = document.createElement('a');
    card.className = 'similar-card';
    card.href = GameData.href({ igdbId: g.id, slug: g.slug, name: g.name });

    const coverWrap = document.createElement('div');
    coverWrap.className = 'similar-card__cover';
    if (g.cover) {
      const img = document.createElement('img');
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.setAttribute('src', g.cover);
      img.addEventListener('error', () => img.replaceWith(buildHeroCoverFallback()));
      coverWrap.appendChild(img);
    } else {
      coverWrap.appendChild(buildHeroCoverFallback());
    }

    const name = document.createElement('div');
    name.className = 'dlc-card__name';
    name.textContent = g.name;
    name.title = g.name;

    card.appendChild(coverWrap);
    card.appendChild(name);
    track.appendChild(card);
  });

  wrap.appendChild(section);
}

function renderDLCs(game, firstPage, total) {
  const wrap = document.getElementById('dlc-wrap');
  if (!wrap) return;
  wrap.innerHTML = '';

  if (!firstPage.length) return; // hidden when empty

  const section = document.createElement('section');
  section.className = 'dlc-section';
  section.setAttribute('aria-labelledby', 'dlc-heading');

  // ── Header (mirrors screenshots-header) ──
  const header = document.createElement('div');
  header.className = 'screenshots-header dlc-section__header';

  const titleEl = document.createElement('h2');
  titleEl.className = 'screenshots-title';
  titleEl.id = 'dlc-heading';
  titleEl.textContent = 'DLCs';

  const countBadge = document.createElement('span');
  countBadge.className = 'dlc-count';
  countBadge.textContent = Math.max(total, firstPage.length);

  // Space filler so nav buttons push to the right
  const spacer = document.createElement('div');
  spacer.style.flex = '1';

  // Nav buttons (prev / next) — same style as screenshots
  const navRow = document.createElement('div');
  navRow.className = 'screenshots-nav';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'screenshots-nav-btn';
  prevBtn.setAttribute('aria-label', 'Scroll DLCs left');
  prevBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`;

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'screenshots-nav-btn';
  nextBtn.setAttribute('aria-label', 'Scroll DLCs right');
  nextBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>`;

  navRow.appendChild(prevBtn);
  navRow.appendChild(nextBtn);

  header.appendChild(titleEl);
  header.appendChild(countBadge);
  header.appendChild(spacer);
  header.appendChild(navRow);

  // ── Scroll track (mirrors screenshots-track) ──
  const track = document.createElement('div');
  track.className = 'dlc-track';

  prevBtn.addEventListener('click', () => track.scrollBy({ left: -220, behavior: 'smooth' }));
  nextBtn.addEventListener('click', () => track.scrollBy({ left:  220, behavior: 'smooth' }));

  let loaded = 0;

  // Appends a page of cards, plus a trailing "Load more" card while more remain.
  const appendPage = (items) => {
    items.forEach(dlc => track.appendChild(buildDlcCard(dlc, game)));
    loaded += items.length;
    if (loaded < total) track.appendChild(buildMoreCard());
  };

  const buildMoreCard = () => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dlc-card dlc-card--more';
    const label = document.createElement('span');
    label.className = 'dlc-card--more__label';
    label.textContent = `Load more · ${total - loaded} left`;
    btn.appendChild(label);

    btn.addEventListener('click', async () => {
      btn.disabled = true;
      label.textContent = 'Loading…';
      try {
        const next = await fetchDlcPage(game, loaded);
        btn.remove();
        if (!next.items.length) return;      // server has nothing further
        appendPage(next.items);
      } catch (err) {
        Toast.error(`Couldn't load more DLCs. ${err.message}`);
        btn.disabled = false;
        label.textContent = `Load more · ${total - loaded} left`;
      }
    });
    return btn;
  };

  appendPage(firstPage);

  section.appendChild(header);
  section.appendChild(track);
  wrap.appendChild(section);
}

function buildDlcCard(dlc, game) {
  const card = document.createElement('div');
  card.className = 'dlc-card';

  // ── Image (460×215 Steam DLC header art ratio) ──
  const imgWrap = document.createElement('div');
  imgWrap.className = 'dlc-card__img-wrap';

  if (dlc.image) {
    const img = document.createElement('img');
    img.className = 'dlc-card__img';
    img.alt = '';
    img.width = 460;
    img.height = 215;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.setAttribute('src', dlc.image);
    img.addEventListener('error', () => {
      imgWrap.innerHTML = '';
      imgWrap.appendChild(buildDlcPlaceholder());
    });
    imgWrap.appendChild(img);
  } else {
    imgWrap.appendChild(buildDlcPlaceholder());
  }
  card.appendChild(imgWrap);

  // ── Name ──
  const nameEl = document.createElement('div');
  nameEl.className = 'dlc-card__name';
  nameEl.textContent = cleanDlcName(dlc.name, game && game.name);
  nameEl.title = dlc.name || '';
  card.appendChild(nameEl);

  // ── Release (e.g. "Feb 10, 2020" / "Coming soon") ──
  if (dlc.released) {
    const rel = document.createElement('div');
    rel.className = 'dlc-card__released';
    rel.textContent = dlc.released;
    card.appendChild(rel);
  }

  // ── Price (same pill format as the main price pill) ──
  // v2 sends either a price object or a plain string such as "Coming Soon".
  const p = typeof dlc.price === 'string' ? { current: dlc.price } : dlc.price;
  if (p) {
    const dlcCurrent  = (p.current  || '').trim();
    const dlcOriginal = (p.original || '').trim();
    const dlcDiscount = parseInt(p.discount || 0, 10);
    const dlcOnSale   = !!p.onSale;
    const dlcFree     = !dlcCurrent || dlcCurrent === '$0' || dlcCurrent === '$0.00'
                        || dlcCurrent.toLowerCase() === 'free';

    const pill = document.createElement('div');
    pill.className = 'price-pill dlc-price-pill';

    if (dlcFree) {
      pill.classList.add('price-pill--free');
      pill.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;
      pill.appendChild(document.createTextNode('Free'));
    } else if (dlcOnSale && dlcOriginal && dlcDiscount > 0) {
      pill.classList.add('price-pill--sale');
      const badge = document.createElement('span');
      badge.className = 'price-pill__discount';
      badge.textContent = `-${dlcDiscount}%`;
      const orig = document.createElement('span');
      orig.className = 'price-pill__original';
      orig.textContent = dlcOriginal;
      const cur = document.createElement('span');
      cur.className = 'price-pill__current';
      cur.textContent = dlcCurrent;
      pill.appendChild(badge);
      pill.appendChild(orig);
      pill.appendChild(cur);
    } else {
      pill.classList.add('price-pill--regular');
      const cur = document.createElement('span');
      cur.className = 'price-pill__current';
      cur.textContent = dlcCurrent;
      pill.appendChild(cur);
    }

    card.appendChild(pill);
  }

  return card;
}

function buildDlcPlaceholder() {
  const ph = document.createElement('div');
  ph.className = 'dlc-card__img-ph';
  ph.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.25"><line x1="6" y1="12" x2="10" y2="12"/><line x1="8" y1="10" x2="8" y2="14"/><circle cx="15.5" cy="11.5" r="0.5" fill="currentColor"/><circle cx="17.5" cy="13.5" r="0.5" fill="currentColor"/><path d="M21 6H3a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2z"/></svg>`;
  return ph;
}

/* ============================================================
   SCREENSHOTS + LIGHTBOX
   ============================================================ */
/* v2 screenshots are { thumb, full } (IGDB t_screenshot_med / t_1080p).
   Plain URL strings are still accepted. */
function normalizeShot(s) {
  if (typeof s === 'string') return { thumb: s, full: s };
  const full = (s && (s.full || s.image || s.url)) || '';
  return { thumb: (s && s.thumb) || full, full };
}

function renderScreenshots(shots) {
  lightboxImages = (Array.isArray(shots) ? shots : []).map(normalizeShot).filter(s => s.full);

  const wrap = document.getElementById('screenshots-wrap');
  if (!wrap) return;
  wrap.innerHTML = '';

  // Price pill now lives in the sidebar — an empty screenshots shell has
  // no reason to exist, so hide the whole section (same pattern as DLCs).
  if (!lightboxImages.length) return;

  const section = document.createElement('section');
  section.className = 'screenshots-section';
  section.setAttribute('aria-label', 'Screenshots');

  const header = document.createElement('div');
  header.className = 'screenshots-header';

  const titleEl = document.createElement('h2');
  titleEl.className = 'screenshots-title';
  titleEl.textContent = 'Screenshots';

  const navRow = document.createElement('div');
  navRow.className = 'screenshots-nav';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'screenshots-nav-btn';
  prevBtn.setAttribute('aria-label', 'Scroll left');
  prevBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`;

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'screenshots-nav-btn';
  nextBtn.setAttribute('aria-label', 'Scroll right');
  nextBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>`;

  navRow.appendChild(prevBtn);
  navRow.appendChild(nextBtn);

  header.appendChild(titleEl);
  header.appendChild(navRow);

  const track = document.createElement('div');
  track.className = 'screenshots-track';

  prevBtn.addEventListener('click', () => { track.scrollBy({ left: -260, behavior: 'smooth' }); });
  nextBtn.addEventListener('click', () => { track.scrollBy({ left:  260, behavior: 'smooth' }); });

  lightboxImages.forEach((shot, i) => {
    const src = shot.full;

    const thumb = document.createElement('button');
    thumb.className = 'screenshot-thumb';
    thumb.setAttribute('aria-label', `Screenshot ${i + 1}`);
    thumb.type = 'button';

    const img = document.createElement('img');
    img.alt     = '';
    img.width   = 240;
    img.height  = 135;
    img.loading = 'lazy';
    img.decoding = 'async';
    // IGDB's t_screenshot_med (569x320) is ~2x the 240px display size, so it
    // stays sharp on retina without pulling the 1080p original
    img.setAttribute('src', shot.thumb || src);
    img.addEventListener('error', () => {
      if (!img.dataset.fallback && img.src !== src) {
        img.dataset.fallback = '1';
        img.src = src;              // full-size URL
      } else {
        thumb.style.display = 'none';
      }
    });
    thumb.appendChild(img);
    thumb.addEventListener('click', () => openLightbox(i));
    track.appendChild(thumb);
  });

  section.appendChild(header);
  section.appendChild(track);
  wrap.appendChild(section);
}

function openLightbox(idx) {
  lightboxIndex = idx;
  const lb = document.getElementById('lightbox');
  if (!lb) return;
  lb.classList.add('open');
  lb.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  updateLightboxImage();
  document.addEventListener('keydown', lightboxKeyHandler);
}

function closeLightbox() {
  const lb = document.getElementById('lightbox');
  if (!lb) return;
  lb.classList.remove('open');
  lb.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  document.removeEventListener('keydown', lightboxKeyHandler);
}

function updateLightboxImage() {
  const src = getLightboxSrc(lightboxIndex);
  if (!src) return;

  const img     = document.getElementById('lightbox-img');
  const counter = document.getElementById('lightbox-counter');
  const dotsWrap = document.getElementById('lightbox-dots');

  if (img) {
    img.style.opacity = '0';
    img.style.transform = 'scale(0.97)';
    img.setAttribute('src', src);
    img.onload = () => {
      img.style.opacity = '1';
      img.style.transform = 'scale(1)';
    };
  }

  if (counter) counter.textContent = `${lightboxIndex + 1} / ${lightboxImages.length}`;

  if (dotsWrap) {
    dotsWrap.querySelectorAll('.lightbox__dot').forEach((dot, i) => {
      dot.classList.toggle('active', i === lightboxIndex);
    });
  }
}

function getLightboxSrc(i) {
  const shot = lightboxImages[i];
  return (shot && shot.full) || '';
}

function lightboxKeyHandler(e) {
  if (e.key === 'Escape')     closeLightbox();
  if (e.key === 'ArrowRight') lightboxNext();
  if (e.key === 'ArrowLeft')  lightboxPrev();
}

function lightboxNext() {
  lightboxIndex = (lightboxIndex + 1) % lightboxImages.length;
  updateLightboxImage();
}

function lightboxPrev() {
  lightboxIndex = (lightboxIndex - 1 + lightboxImages.length) % lightboxImages.length;
  updateLightboxImage();
}

function buildLightbox() {
  const lb = document.createElement('div');
  lb.id = 'lightbox';
  lb.className = 'lightbox';
  lb.setAttribute('role', 'dialog');
  lb.setAttribute('aria-modal', 'true');
  lb.setAttribute('aria-label', 'Screenshot viewer');
  lb.setAttribute('aria-hidden', 'true');

  // Close
  const closeBtn = document.createElement('button');
  closeBtn.className = 'lightbox__close';
  closeBtn.setAttribute('aria-label', 'Close lightbox');
  closeBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
  closeBtn.addEventListener('click', closeLightbox);

  // Image wrap
  const imgWrap = document.createElement('div');
  imgWrap.className = 'lightbox__img-wrap';

  const prevBtn = document.createElement('button');
  prevBtn.className = 'lightbox__arrow lightbox__arrow--prev';
  prevBtn.setAttribute('aria-label', 'Previous screenshot');
  prevBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`;
  prevBtn.addEventListener('click', lightboxPrev);

  const img = document.createElement('img');
  img.id = 'lightbox-img';
  img.className = 'lightbox__img';
  img.alt = 'Screenshot';
  img.style.transition = 'opacity 0.2s ease, transform 0.2s ease';

  const nextBtn = document.createElement('button');
  nextBtn.className = 'lightbox__arrow lightbox__arrow--next';
  nextBtn.setAttribute('aria-label', 'Next screenshot');
  nextBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>`;
  nextBtn.addEventListener('click', lightboxNext);

  imgWrap.appendChild(prevBtn);
  imgWrap.appendChild(img);
  imgWrap.appendChild(nextBtn);

  // Counter
  const counter = document.createElement('div');
  counter.id = 'lightbox-counter';
  counter.className = 'lightbox__counter';

  // Dots (up to 12)
  const dotsWrap = document.createElement('div');
  dotsWrap.id = 'lightbox-dots';
  dotsWrap.className = 'lightbox__dots';
  const dotCount = Math.min(lightboxImages.length, 12);
  for (let i = 0; i < dotCount; i++) {
    const dot = document.createElement('button');
    dot.className = 'lightbox__dot' + (i === 0 ? ' active' : '');
    dot.setAttribute('aria-label', `Go to screenshot ${i + 1}`);
    const idx = i;
    dot.addEventListener('click', () => { lightboxIndex = idx; updateLightboxImage(); });
    dotsWrap.appendChild(dot);
  }

  lb.appendChild(closeBtn);
  lb.appendChild(imgWrap);
  lb.appendChild(counter);
  lb.appendChild(dotsWrap);

  // Click outside image closes
  lb.addEventListener('click', e => { if (e.target === lb) closeLightbox(); });

  document.body.appendChild(lb);
}

/* ============================================================
   STEAM ID BANNER
   ============================================================ */
function renderSteamBanner(steamId, game) {
  const wrap = document.getElementById('steam-banner-wrap');
  if (!wrap) return;

  wrap.innerHTML = '';

  if (steamId) {
    // User is connected — if the game has no steamAppId we simply hide the
    // banner entirely (no false error). Progress just won't be tracked.
    wrap.innerHTML = '';
    return;
  }

  // No Steam ID — show connect banner
  const banner = document.createElement('div');
  banner.className = 'steam-banner';

  const inner = document.createElement('div');
  inner.className = 'steam-banner__inner';

  const iconWrap = document.createElement('div');
  iconWrap.className = 'steam-banner__icon';
  iconWrap.setAttribute('aria-hidden', 'true');
  iconWrap.innerHTML = `<img src="https://cdn.simpleicons.org/steam" width="28" height="28" alt="" style="display:block;filter:invert(67%) sepia(89%) saturate(500%) hue-rotate(157deg) brightness(105%);">`;

  const textEl = document.createElement('div');
  textEl.className = 'steam-banner__text';
  const t = document.createElement('div');
  t.className = 'steam-banner__title';
  t.textContent = 'Connect your Steam ID to track your progress';
  const s = document.createElement('div');
  s.className = 'steam-banner__sub';
  s.textContent = 'Enter your 17-digit Steam ID to see which achievements you\'ve already unlocked.';
  textEl.appendChild(t);
  textEl.appendChild(s);

  const form = document.createElement('div');
  form.className = 'steam-banner__form';

  const input = document.createElement('input');
  input.type        = 'text';
  input.className   = 'steam-banner__input';
  input.placeholder = 'XXXXXXXXXXXXXXXXX';
  input.maxLength   = 17;
  input.setAttribute('aria-label', 'Steam ID');
  input.setAttribute('inputmode', 'numeric');
  input.setAttribute('pattern', '\\d{17}');

  const saveBtn = document.createElement('button');
  saveBtn.className = 'btn btn--sm';
  saveBtn.type = 'button';
  saveBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;
  saveBtn.appendChild(document.createTextNode('Connect'));

  saveBtn.addEventListener('click', () => {
    const val = input.value.trim();
    if (!SteamID.validate(val)) {
      Toast.error('Invalid Steam ID. Must be exactly 17 digits.');
      input.focus();
      return;
    }
    SteamID.set(val);
    wrap.innerHTML = '';
    // Reload progress
    reloadPersonalProgress(game);
  });

  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') saveBtn.click();
  });

  form.appendChild(input);
  form.appendChild(saveBtn);

  inner.appendChild(iconWrap);
  inner.appendChild(textEl);
  inner.appendChild(form);
  banner.appendChild(inner);
  wrap.appendChild(banner);
}

async function reloadPersonalProgress(game) {
  const steamId  = SteamID.get();
  const appId    = game && game.steamAppId;
  if (!steamId || !appId) return;

  try {
    const achParams = `?steamId=${encodeURIComponent(steamId)}`;
    const data = await apiFetch(`/games/steam/${encodeURIComponent(appId)}/achievements${achParams}`);
    allAchievements = normalizeAchievements(data);
    renderAchievements();
  } catch (err) {
    Toast.error("Couldn't load your progress. Check your Steam ID.");
  }
}

/* ============================================================
   ACHIEVEMENTS
   ============================================================ */
function showAchievementSkeletons(count) {
  const grid = document.getElementById('achievements-grid');
  if (!grid) return;
  grid.innerHTML = '';
  for (let i = 0; i < count; i++) {
    const s = document.createElement('div');
    s.className = 'achievement-card-skeleton';
    grid.appendChild(s);
  }
}

function renderAchievements() {
  const grid     = document.getElementById('achievements-grid');
  const countEl  = document.getElementById('achievements-count');
  const pctEl    = document.getElementById('completion-pct');
  const barFill  = document.getElementById('completion-bar-fill');
  const barLabel = document.getElementById('completion-bar-label');

  if (!grid) return;

  // completed flag already baked into each achievement by normalizeAchievements
  const merged = allAchievements;
  syncSortOptions();

  // Completion stats
  const total    = merged.length;
  const unlocked = merged.filter(a => a.unlocked).length;
  const pct      = total > 0 ? Math.round((unlocked / total) * 100) : 0;

  if (countEl) countEl.textContent = `${total} achievement${total !== 1 ? 's' : ''}`;
  const sidebarCountEl = document.getElementById('hero-ach-count');
  if (sidebarCountEl) sidebarCountEl.textContent = `· ${total}`;
  if (pctEl)   pctEl.textContent   = `${pct}%`;
  if (barFill) barFill.style.width = `${pct}%`;
  if (barLabel) barLabel.textContent = `${unlocked} / ${total} unlocked`;

  // Show progress bar only when server confirmed player data exists
  const progressBar = document.getElementById('completion-bar-wrap');
  if (progressBar) progressBar.style.display = window._achHasPlayerData && total > 0 ? 'flex' : 'none';

  // Filter — All / Normal (non-hidden) / Hidden
  let filtered = merged;
  if (currentFilter === 'normal') filtered = merged.filter(a => !a.isHidden);
  if (currentFilter === 'hidden') filtered = merged.filter(a => a.isHidden);
  // Note: completed achievements show a tick mark on their icon — no separate filter needed

  // Search — match against name and description. Descriptions of
  // hidden+locked achievements are skipped so the search box can't be
  // used to fish out what a hidden achievement secretly requires.
  if (currentSearchQuery) {
    filtered = filtered.filter(a => {
      const nameHit = (a.name || '').toLowerCase().includes(currentSearchQuery);
      if (nameHit) return true;
      if (a.isHidden && !a.unlocked) return false; // description stays secret
      return (a.description || '').toLowerCase().includes(currentSearchQuery);
    });
  }

  // Sort
  filtered = [...filtered].sort((a, b) => {
    if (currentSort === 'rarity') return a.completionPercentage - b.completionPercentage;
    if (currentSort === 'name')   return (a.name || '').localeCompare(b.name || '');
    if (currentSort === 'date') {
      if (a.unlockTime && b.unlockTime) return b.unlockTime - a.unlockTime;
      if (a.unlockTime) return -1;
      if (b.unlockTime) return 1;
      return 0;
    }
    return 0;
  });

  grid.innerHTML = '';

  if (!filtered.length) {
    const searching = !!currentSearchQuery;
    renderEmptyState(
      grid,
      searching ? 'No matching achievements' : currentFilter === 'hidden' ? 'No hidden achievements' : currentFilter === 'normal' ? 'No normal achievements' : 'No achievements found',
      searching ? 'No achievements match your search.' : currentFilter === 'hidden' ? 'This game has no hidden achievements.' : currentFilter === 'normal' ? 'All achievements in this game are hidden.' : 'This game has no achievement data.',
      `<svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"><polyline points="8 21 12 17 16 21"/><path d="M5 3H19"/><path d="M5 3C5 3 5 10 12 10 19 10 19 3 19 3"/><path d="M5 3H3a2 2 0 0 0-2 2v1a4 4 0 0 0 4 4h1"/><path d="M19 3h2a2 2 0 0 1 2 2v1a4 4 0 0 1-4 4h-1"/><line x1="12" y1="17" x2="12" y2="10"/></svg>`
    );
    return;
  }

  filtered.forEach(ach => {
    const card = buildAchievementCard(ach);
    grid.appendChild(card);
  });
}

function buildAchievementCard(ach) {
  const hasSteamId = !!SteamID.get();
  const card = document.createElement('div');
  card.className = 'achievement-card';
  if (ach.unlocked)  card.classList.add('unlocked');
  // Hidden: only blur the description, not the whole card
  if (ach.isHidden && !ach.unlocked) card.classList.add('is-hidden-ach');

  // ── Icon ──
  // Rule: no steamId → always use 'icon' (colour).
  //       steamId present → 'icon' if unlocked, 'iconIncomplete' (greyed) if not.
  const iconWrap = document.createElement('div');
  iconWrap.className = 'achievement-icon-wrap';

  // Hidden+locked always uses iconIncomplete (greyed);
  // No steamId → colour icon for all; steamId → colour if unlocked, grey if not
  const iconSrc = (ach.isHidden && !ach.unlocked)
    ? ( ach.icon || ach.iconIncomplete || '')
    : (!hasSteamId || ach.unlocked)
      ? (ach.icon || ach.iconIncomplete || '')
      : (ach.iconIncomplete || ach.icon || '');

  if (iconSrc) {
    const img = document.createElement('img');
    img.className = 'achievement-icon' + (hasSteamId && !ach.unlocked ? ' achievement-icon--locked' : '');
    img.alt       = '';
    img.width     = 52;
    img.height    = 52;
    img.loading   = 'lazy';
    img.decoding  = 'async';
    img.setAttribute('src', iconSrc);
    img.addEventListener('error', () => img.style.display = 'none');
    iconWrap.appendChild(img);
  } else {
    const placeholder = document.createElement('div');
    placeholder.className = 'achievement-icon-lock';
    placeholder.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="8 21 12 17 16 21"/><path d="M5 3H19"/><path d="M5 3C5 3 5 10 12 10 19 10 19 3 19 3"/></svg>`;
    iconWrap.appendChild(placeholder);
  }

  // Checkmark overlay if unlocked
  if (hasSteamId && ach.unlocked) {
    const check = document.createElement('div');
    check.className = 'achievement-icon-check';
    check.setAttribute('aria-hidden', 'true');
    check.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
    iconWrap.appendChild(check);
  }

  // ── Body ──
  const body = document.createElement('div');
  body.className = 'achievement-body';

  // Name: always shown, even for hidden achievements
  const name = document.createElement('div');
  name.className = 'achievement-name';
  name.textContent = ach.name || 'Unknown Achievement';

  // Description: blurred for hidden+locked; revealed on click
  const desc = document.createElement('div');
  desc.className = 'achievement-desc' + (ach.isHidden && !ach.unlocked ? ' achievement-desc--blurred' : '');
  desc.textContent = ach.description || 'No description available.';

  body.appendChild(name);
  body.appendChild(desc);

  // Expand toggle for non-hidden descriptions — only shown if the text is
  // actually cut off by the 2-line clamp (not just "longer than N characters")
  if (!(ach.isHidden && !ach.unlocked) && (ach.description || '').trim()) {
    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'achievement-desc-toggle';
    toggleBtn.textContent = 'Show more';
    toggleBtn.hidden = true;
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const expanded = desc.classList.toggle('expanded');
      toggleBtn.textContent = expanded ? 'Show less' : 'Show more';
    });
    body.appendChild(toggleBtn);
    watchClamp(desc, toggleBtn, () => !desc.classList.contains('expanded'));
  }

  // Subtle "hidden" label below name (only for hidden+locked)
  if (ach.isHidden && !ach.unlocked) {
    const hiddenTag = document.createElement('div');
    hiddenTag.className = 'achievement-hidden-tag';
    hiddenTag.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg> Hidden — click to reveal description`;
    body.insertBefore(hiddenTag, desc);
  }

  // Unlock date
  if (ach.unlocked && ach.unlockTime) {
    const date = document.createElement('div');
    date.className = 'achievement-unlock-date';
    date.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
    const ts   = parseInt(ach.unlockTime, 10);
    const d    = new Date(ts > 1e10 ? ts : ts * 1000);
    date.appendChild(document.createTextNode(d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })));
    body.appendChild(date);
  }

  // ── Rarity ──
  const rarityWrap = document.createElement('div');
  rarityWrap.className = 'achievement-rarity';

  const pct = ach.completionPercentage;
  const pctEl = document.createElement('div');
  pctEl.className = 'rarity-pct text-mono';
  pctEl.textContent = pct > 0 ? `${pct.toFixed(1)}%` : '—';
  rarityWrap.appendChild(pctEl);

  if (pct > 0) {
    const { cls, label } = getRarityInfo(pct);
    const badge = document.createElement('div');
    badge.className = 'rarity-badge ' + cls;
    badge.textContent = label;
    rarityWrap.appendChild(badge);
  }

  card.appendChild(iconWrap);
  card.appendChild(body);
  card.appendChild(rarityWrap);

  // Click to reveal blurred description
  if (ach.isHidden && !ach.unlocked) {
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.setAttribute('aria-label', `${ach.name} — hidden achievement, click to reveal description`);
    card.style.cursor = 'pointer';

    const toggle = () => {
      const revealed = desc.classList.toggle('achievement-desc--blurred');
      // revealed is now false (unblurred) when class is removed
      card.setAttribute('aria-label', desc.classList.contains('achievement-desc--blurred')
        ? `${ach.name} — hidden achievement, click to reveal description`
        : `${ach.name} — description revealed`);
    };
    card.addEventListener('click', toggle);
    card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  }

  return card;
}

/* Called when a game has no achievement data at all — either it isn't on
   Steam, or it is but has zero achievements. Rather than show an empty
   section shell (title, search, filter tabs, sort — all pointing at
   nothing) or an inline "unavailable" banner, we hide the section and its
   hero entry point outright. The rest of the page (description,
   screenshots, DLC, price) still renders normally. */
/* With no Achievements button the bookmark would sit alone on its own row.
   Tuck it in next to the price pill instead (idempotent). */
function moveBookmarkBesidePrice() {
  const slot    = document.getElementById('price-pill-slot');
  const actions = document.querySelector('.game-hero__actions');
  const btn     = actions && actions.querySelector('.bookmark-btn');
  if (!slot || !btn) return;

  const pill = slot.querySelector('.price-pill');
  if (pill) pill.insertAdjacentElement('afterend', btn);   // before the editions popover, which wraps below
  else slot.appendChild(btn);

  actions.style.display = 'none';
}

function hideAchievementsSection() {
  const section = document.getElementById('achievements');
  if (section) section.style.display = 'none';

  const heroBtn = document.getElementById('hero-ach-btn');
  if (heroBtn) heroBtn.style.display = 'none';

  moveBookmarkBesidePrice();

  // The "connect your Steam ID to track progress" banner is meaningless
  // when there's nothing to track for this specific game.
  const steamWrap = document.getElementById('steam-banner-wrap');
  if (steamWrap) steamWrap.innerHTML = '';
}

function getRarityInfo(pct) {
  if (pct < 5)  return { cls: 'rarity-badge--ultra',    label: 'Ultra Rare' };
  if (pct < 20) return { cls: 'rarity-badge--rare',     label: 'Rare' };
  if (pct < 40) return { cls: 'rarity-badge--uncommon', label: 'Uncommon' };
  return             { cls: 'rarity-badge--common',   label: 'Common' };
}

/* ── Filter tabs ── */
function initFilterTabs() {
  const tabs = document.querySelectorAll('.filter-tab');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      currentFilter = tab.dataset.filter;
      renderAchievements();
    });
  });
}

/* ── Achievement search toggle ── */
function initAchSearchToggle() {
  const toggleBtn = document.getElementById('ach-search-toggle');
  const wrap      = document.getElementById('ach-search-wrap');
  const input     = document.getElementById('ach-search-input');
  const clearBtn  = document.getElementById('ach-search-clear');
  if (!toggleBtn || !wrap || !input || !clearBtn) return;

  function closeSearch() {
    wrap.hidden = true;
    toggleBtn.classList.remove('active');
    toggleBtn.setAttribute('aria-expanded', 'false');
    if (input.value) {
      input.value = '';
      currentSearchQuery = '';
      clearBtn.hidden = true;
      renderAchievements();
    }
  }

  toggleBtn.addEventListener('click', () => {
    if (wrap.hidden) {
      wrap.hidden = false;
      toggleBtn.classList.add('active');
      toggleBtn.setAttribute('aria-expanded', 'true');
      input.focus();
    } else {
      closeSearch();
    }
  });

  input.addEventListener('input', () => {
    currentSearchQuery = input.value.trim().toLowerCase();
    clearBtn.hidden = !input.value;
    renderAchievements();
  });

  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeSearch();
    }
  });

  clearBtn.addEventListener('click', () => {
    input.value = '';
    currentSearchQuery = '';
    clearBtn.hidden = true;
    input.focus();
    renderAchievements();
  });
}

/* "Unlock Date" only makes sense once the player has unlocked something */
function syncSortOptions() {
  const sel = document.getElementById('sort-select');
  if (!sel) return;
  const hasProgress = !!window._achHasPlayerData && allAchievements.some(a => a.unlocked);
  let opt = sel.querySelector('option[value="date"]');
  if (hasProgress && !opt) {
    sel.appendChild(new Option('Sort: Unlock Date', 'date'));
  } else if (!hasProgress && opt) {
    opt.remove();
  }
  if (!hasProgress && currentSort === 'date') currentSort = 'rarity';
  sel.value = currentSort;
}

/* ── Sort select ── */
function initSortSelect() {
  const sel = document.getElementById('sort-select');
  if (!sel) return;
  sel.addEventListener('change', () => {
    currentSort = sel.value;
    renderAchievements();
  });
}

/* ── Page error ── */
function showPageError(message) {
  const wrap = document.getElementById('hero-wrap');
  if (wrap) {
    wrap.style.minHeight = '300px';
    renderErrorState(wrap, message, () => location.reload());
  }
  const achWrap = document.getElementById('achievements-grid');
  if (achWrap) achWrap.innerHTML = '';
}

/* ── Wire up controls after DOM ready (called from DOMContentLoaded) ── */
document.addEventListener('DOMContentLoaded', () => {
  buildLightbox();
  initFilterTabs();
  initSortSelect();
  initAchSearchToggle();
});

/* ============================================================
   BOOKMARK BUTTON
   ============================================================ */
function buildBookmarkButton(game) {
  const btn = document.createElement('button');
  btn.className = 'bookmark-btn' + (Bookmarks.isBookmarked(game) ? ' bookmarked' : '');
  btn.setAttribute('type', 'button');
  btn.setAttribute('aria-label', Bookmarks.isBookmarked(game) ? 'Remove bookmark' : 'Bookmark this game');

const iconOutline = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display: block;"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`;
const iconFilled  = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display: block;"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`;

  function refreshIcon() {
    btn.innerHTML = Bookmarks.isBookmarked(game) ? iconFilled : iconOutline;
    btn.classList.toggle('bookmarked', Bookmarks.isBookmarked(game));
    btn.setAttribute('aria-label', Bookmarks.isBookmarked(game) ? 'Remove bookmark' : 'Bookmark this game');
  }

  refreshIcon();

  btn.addEventListener('click', () => {
    Bookmarks.toggle({
      id:         game.id,
      steamAppId: game.steamAppId,
      name:       game.name  || '',
      slug:       game.slug  || '',
      cover:      game.cover || game.background_image || '',
    });
    refreshIcon();
    // Pulse animation
    btn.classList.remove('pulse');
    void btn.offsetWidth; // reflow to restart animation
    btn.classList.add('pulse');
    btn.addEventListener('animationend', () => btn.classList.remove('pulse'), { once: true });
  });

  window.addEventListener('bookmarks:change', refreshIcon);

  return btn;
}

/* ============================================================
   EXPORT — shared modal (text + image), same options as the
   achievements page. See scripts/export-modal.js
   ============================================================ */
function getFilteredAchievements() {
  let filtered = allAchievements;
  if (currentFilter === 'normal') filtered = filtered.filter(a => !a.isHidden);
  if (currentFilter === 'hidden') filtered = filtered.filter(a => a.isHidden);
  if (currentSearchQuery) {
    filtered = filtered.filter(a => {
      if ((a.name || '').toLowerCase().includes(currentSearchQuery)) return true;
      if (a.isHidden && !a.unlocked) return false;
      return (a.description || '').toLowerCase().includes(currentSearchQuery);
    });
  }
  return [...filtered].sort((a, b) => {
    if (currentSort === 'rarity') return a.completionPercentage - b.completionPercentage;
    if (currentSort === 'name')   return (a.name || '').localeCompare(b.name || '');
    if (currentSort === 'date') {
      if (a.unlockTime && b.unlockTime) return b.unlockTime - a.unlockTime;
      if (a.unlockTime) return -1;
      if (b.unlockTime) return 1;
    }
    return 0;
  });
}

function initExportModal() {
  const btn = document.getElementById('export-btn');
  if (!btn || !window.AchievelyExportModal) return;

  AchievelyExportModal.init({
    openBtn: btn,
    getGame: () => gameData ? {
      name: gameData.name,
      slug: gameData.slug || '',
      cover: gameData.cover || gameData.background_image || '',
      banner: gameData.banner || '',
      background: heroBackground(gameData),
    } : null,
    getAll: () => allAchievements,
    getView: () => getFilteredAchievements(),
    hasPlayerData: () => !!window._achHasPlayerData,
  });
}

/* ============================================================
   GAME STATS IMAGE (your playtime, last played, unlock count)
   - game metadata (name / cover / banner): v2 (IGDB), already in gameData
   - achievements: v1, already loaded into allAchievements
   - profile identity + playtime / last played: v1
   ============================================================ */
let statsProfileCache = null; // { steamId, profile }

function initStatsExport() {
  const btn = document.getElementById('stats-export-btn');
  if (!btn || !window.AchievelyExportModal) return;
  btn.addEventListener('click', () => openGameStatsExport(btn));
}

async function openGameStatsExport(btn) {
  if (!gameData) return;
  const steamId = SteamID.get();
  if (!steamId) { Toast.error('Connect your Steam ID to export your game stats.'); return; }

  const enc = encodeURIComponent;
  btn.disabled = true;
  try {
    const profilePromise = (statsProfileCache && statsProfileCache.steamId === steamId)
      ? Promise.resolve(statsProfileCache.profile)
      : apiFetch(`/users/${enc(steamId)}/profile`)
          .then(r => { statsProfileCache = { steamId, profile: r.profile || null }; return statsProfileCache.profile; })
          .catch(() => null);
    const ownedPromise = gameData.steamAppId
      ? apiFetch(`/users/${enc(steamId)}/games/${enc(gameData.steamAppId)}`).then(r => r.game || null).catch(() => null)
      : Promise.resolve(null);
    const [profile, owned] = await Promise.all([profilePromise, ownedPromise]);

    const username = profile ? (profile.username || '') : '';
    const avatar   = profile && profile.avatar ? (profile.avatar.full || profile.avatar.medium || '') : '';
    const achieved = allAchievements.filter(a => a.unlocked).length;

    AchievelyExportModal.openStats({
      kind: 'game',
      title: 'Export Game Stats',
      subtitle: gameData.name || '',
      filename: `${String(gameData.name || 'game').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-stats`,
      getData: () => ({
        gameName: gameData.name,
        cover: gameData.cover || gameData.background_image || '',
        banner: heroBackground(gameData),
        achieved,
        total: allAchievements.length,
        playtimeMin: owned ? owned.playtime : null,
        lastPlayed: owned ? owned.last_played : null,
        username,
        avatar,
      }),
    }, btn);
  } finally {
    btn.disabled = false;
  }
}
