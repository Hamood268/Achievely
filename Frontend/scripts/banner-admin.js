'use strict';

/* Admin dashboard. Sections are plugged in through MODULES — to add one later,
   push { id, label, icon, render(root) } and it appears in the sidebar. */

const KEY_STORE = 'achievely_admin_key';
const HIST_STORE = 'achievely_admin_history';
const PAGES = [['home', 'Home'], ['library', 'Library'], ['game', 'Game detail'], ['calendar', 'Calendar'],
  ['achievements', 'Achievements'], ['profile', 'Profile'], ['faq', 'About / FAQ']];

const S = { key: null, banner: null, health: null };
const $ = (sel, root = document) => root.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const v1 = () => apiBase('v1');
const v2 = () => apiBase('v2');
const ico = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

/* ── Network helper: timing, size, rate-limit info ── */
async function timed(url, opts = {}) {
  const t0 = performance.now();
  try {
    const res = await fetch(url, opts);
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
    const rl = res.headers.get('ratelimit-remaining') || (/remaining=(\d+)/.exec(res.headers.get('ratelimit') || '') || [])[1] || null;
    const lim = res.headers.get('ratelimit-limit') || (/limit=(\d+)/.exec(res.headers.get('ratelimit') || '') || [])[1] || null;
    return { ok: res.ok, status: res.status, ms: Math.round(performance.now() - t0), bytes: text.length, text, json, remaining: rl, limit: lim };
  } catch (err) {
    return { ok: false, status: 0, ms: Math.round(performance.now() - t0), bytes: 0, text: String(err.message || err), json: null, remaining: null, network: true };
  }
}

/* ============================================================
   AUTH GATE
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  $('#key-gate-form').addEventListener('submit', e => {
    e.preventDefault();
    const key = $('#admin-key-input').value.trim();
    if (!key) return gateStatus('Enter the admin key.', true);
    unlockWith(key, false);
  });
  $('#lock-btn').addEventListener('click', lock);
  window.addEventListener('hashchange', route);

  const stored = localStorage.getItem(KEY_STORE);
  if (stored) unlockWith(stored, true);
});

function gateStatus(text, isErr) {
  const el = $('#gate-status'); el.textContent = text; el.classList.toggle('err', !!isErr);
}

async function unlockWith(key, silent) {
  if (!silent) gateStatus('Checking…');
  const r = await timed(`${v1()}/banner/verify`, { headers: { 'x-admin-key': key } });
  if (r.status === 429) return gateStatus('Too many attempts — wait a bit and retry.', true);
  if (r.network) return silent ? null : gateStatus('Network error — could not verify key.', true);
  if (!r.ok) {
    localStorage.removeItem(KEY_STORE);
    return silent ? null : gateStatus('Incorrect admin key.', true);
  }
  S.key = key;
  localStorage.setItem(KEY_STORE, key);
  gateStatus('');
  $('#gate').hidden = true;
  $('#dash').hidden = false;
  buildNav();
  route();
}

function lock() {
  S.key = null; S.health = null;
  localStorage.removeItem(KEY_STORE);
  $('#admin-key-input').value = '';
  $('#dash').hidden = true;
  $('#gate').hidden = false;
}

/* Called when the server rejects the key mid-session */
function sessionExpired() { lock(); gateStatus('Admin key was rejected — unlock again.', true); }

/* ============================================================
   ROUTER / NAV
   ============================================================ */
const MODULES = [];
const registerModule = m => MODULES.push(m);

function buildNav() {
  $('#dash-nav').innerHTML = MODULES.map(m =>
    `<button type="button" class="nav-item" data-id="${m.id}">${m.icon}<span>${m.label}</span></button>`).join('');
  $('#dash-nav').onclick = e => {
    const b = e.target.closest('.nav-item'); if (b) location.hash = b.dataset.id;
  };
}

function route() {
  if (!S.key) return;
  const id = location.hash.slice(1);
  const mod = MODULES.find(m => m.id === id) || MODULES[0];
  document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.id === mod.id));
  const root = $('#view');
  root.innerHTML = '';
  mod.render(root);
  document.title = `${mod.label} | Admin | Achievely`;
}

/* ============================================================
   MODULE: OVERVIEW — service health + banner state
   ============================================================ */
const CHECKS = [
  { id: 'banner',   label: 'Banner',   ver: 'v1', path: () => `${v1()}/banner` },
  { id: 'trending', label: 'Trending', ver: 'v2', path: () => `${v2()}/trending` },
  { id: 'search',   label: 'Search',   ver: 'v2', path: () => `${v2()}/search?q=zelda` },
  { id: 'calendar', label: 'Calendar', ver: 'v2', path: () => { const d = new Date(); return `${v2()}/calendar?year=${d.getFullYear()}&month=${d.getMonth() + 1}`; } },
];

async function runChecks() {
  const results = await Promise.all(CHECKS.map(async c => ({ ...c, r: await timed(c.path()) })));
  S.health = { at: Date.now(), results };
  const banner = results.find(x => x.id === 'banner').r;
  if (banner.json && banner.json.banner) S.banner = banner.json.banner.updatedAt ? banner.json.banner : null;
}

registerModule({
  id: 'overview', label: 'Overview', icon: ico('<rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/>'),
  render(root) {
    root.innerHTML = `
      <div class="view-head"><h1>Overview</h1><button type="button" id="run-checks" class="btn btn-ghost">Run health checks</button></div>
      <div id="ov-stats" class="grid grid-stats"></div>
      <div class="grid grid-main side-lg">
        <section class="card"><h2>Service health</h2><div id="ov-health" class="tiles"></div>
          <p class="hint" id="ov-when" style="margin-top:var(--sp-lg)"></p></section>
        <section class="card"><h2>Site banner</h2><div id="ov-banner"></div>
          <div class="row end"><a class="btn btn-ghost" href="#banner">Edit banner</a></div></section>
      </div>
      <div class="grid grid-3" style="margin-top:var(--sp-lg)">
        <section class="card"><h2>Rate limit</h2><div id="ov-rate"></div></section>
        <section class="card"><h2>Recent API requests</h2><div id="ov-recent" class="hist"></div>
          <div class="row end"><a class="btn btn-ghost" href="#explorer">Open API explorer</a></div></section>
        <section class="card"><h2>Shortcuts</h2>
          <div class="links"><a href="#banner">Publish or take down a banner</a><a href="#explorer">Test an endpoint</a>
            <a href="./api-docs.html" target="_blank" rel="noopener">API reference (v2)</a><a href="#settings">Connection &amp; local data</a></div></section>
      </div>`;
    const btn = $('#run-checks', root);
    btn.onclick = async () => { btn.disabled = true; btn.textContent = 'Checking…'; await runChecks(); btn.disabled = false; btn.textContent = 'Run health checks'; paintOverview(); };
    paintOverview();
    if (!S.health) btn.click();
  },
});

function paintOverview() {
  if (!$('#ov-stats')) return;
  const h = S.health, res = h ? h.results : [];
  const up = res.filter(x => x.r.ok).length;
  const avg = res.length ? Math.round(res.reduce((a, x) => a + x.r.ms, 0) / res.length) : null;
  const rems = res.map(x => x.r).filter(r => r.remaining != null);
  const rem = rems.length ? Math.min(...rems.map(r => Number(r.remaining))) : null;
  const lim = Number((rems.find(r => r.limit) || {}).limit) || 100;
  const live = S.banner && S.banner.enabled && (S.banner.title || S.banner.message);
  const stat = (k, v, sub, cls = '') => `<div class="card stat"><div class="k">${k}</div><div class="v ${cls}">${v}</div><div class="s">${sub}</div></div>`;
  $('#ov-stats').innerHTML =
    stat('Services up', h ? `${up}/${res.length}` : '—', h ? (up === res.length ? 'All responding' : 'Some failing') : 'Not checked yet', h ? (up === res.length ? 'ok' : 'bad') : '') +
    stat('Avg latency', avg != null ? `${avg}ms` : '—', 'Across all checks', avg > 2500 ? 'warn' : '') +
    stat('Rate limit left', rem != null ? rem : '—', 'Per 15 min window') +
    stat('Banner', live ? 'Live' : 'Off', live ? esc(S.banner.title || S.banner.message).slice(0, 40) : 'Nothing showing', live ? 'ok' : '');

  const slowest = Math.max(3000, ...res.map(x => x.r.ms));
  $('#ov-health').innerHTML = res.map(x => {
    const cls = x.r.ok ? (x.r.ms > 2500 ? 'warn' : 'ok') : 'bad';
    return `<div class="tile"><div class="tile-top"><span class="dot ${cls}"></span><span class="tile-name">${x.label}</span><span class="hint mono">${x.ver}</span><span class="tile-code ${cls}">${x.r.status || 'ERR'}</span></div>
      <div class="tile-ms">${x.r.ms}<small>ms</small></div>
      <div class="bar"><i class="${cls}" style="width:${Math.max(4, Math.min(100, x.r.ms / slowest * 100))}%"></i></div>
      <div class="hint">${(x.r.bytes / 1024).toFixed(1)} KB response</div></div>`;
  }).join('') || '<p class="muted">Running checks…</p>';
  $('#ov-when').textContent = h ? `Last run ${new Date(h.at).toLocaleTimeString()} · checks count toward the rate limit.` : '';

  const b = S.banner;
  $('#ov-banner').innerHTML = !b ? '<p class="muted">No banner stored.</p>'
    : `<dl class="kv"><dt>State</dt><dd class="${live ? 'ok' : 'warn'}">${live ? 'Live' : 'Saved, disabled'}</dd><dt>Title</dt><dd>${esc(b.title) || '—'}</dd><dt>Message</dt><dd>${esc(b.message).slice(0, 140) || '—'}</dd><dt>Pages</dt><dd>${esc((b.pages || []).join(', ')) || 'none'}</dd><dt>Expires</dt><dd>${b.expiresAt ? new Date(b.expiresAt).toLocaleString() : 'Never'}</dd></dl>`;

  const pct = rem != null ? Math.max(0, Math.min(100, rem / lim * 100)) : 0;
  $('#ov-rate').innerHTML = rem != null
    ? `<div class="tile-ms">${rem}<small>/ ${lim}</small></div><div class="bar"><i class="${pct < 20 ? 'bad' : pct < 50 ? 'warn' : 'ok'}" style="width:${pct}%"></i></div><p class="hint" style="margin-top:var(--sp-sm)">Requests left in this 15 minute window for your IP. Health checks and explorer calls both use it.</p>`
    : '<p class="muted">Run the health checks to read the limit.</p>';
  const hist = history();
  $('#ov-recent').innerHTML = hist.slice(0, 6).map(x => `<button type="button" data-p="${esc(x.path)}" data-v="${x.ver}" data-m="${x.method}">${x.method} ${x.ver} ${esc(x.path)}</button>`).join('') || '<span class="muted">Nothing sent from the explorer yet.</span>';
  $('#ov-recent').onclick = e => { if (e.target.closest('button')) location.hash = 'explorer'; };
}

/* ============================================================
   MODULE: BANNER
   ============================================================ */
const TEMPLATES = {
  maintenance: { title: 'Scheduled maintenance', message: 'Achievely will be briefly unavailable tonight. Thanks for your patience.', color: 'amber' },
  update:      { title: 'New update', message: 'We just shipped something new.', color: 'cyan', linkUrl: '/faq', linkText: 'Learn more' },
  incident:    { title: 'Service issue', message: 'Some data may be slow or missing while we investigate.', color: 'red' },
};
let preset = 'cyan', custom = false;

registerModule({
  id: 'banner', label: 'Site banner', icon: ico('<path d="M4 4h16v12H5.2L4 17.2z"/><line x1="8" y1="9" x2="16" y2="9"/>'),
  render(root) {
    root.innerHTML = `
      <div class="view-head"><h1>Site banner</h1><div class="row" id="tpl-row"><span class="hint">Templates:</span>
        ${Object.keys(TEMPLATES).map(k => `<button type="button" class="chip" data-tpl="${k}">${k}</button>`).join('')}</div></div>
      <div class="grid grid-main">
        <form id="banner-form" class="card form-grid">
          <div id="b-state" class="banner-state full"></div>
          <label class="toggle full"><input type="checkbox" id="f-enabled" /><span>Banner enabled</span></label>
          <div class="fld"><label class="label" for="f-title">Title <span class="opt" id="c-title"></span></label>
            <input id="f-title" class="input" maxlength="120" placeholder="e.g. Scheduled maintenance" /></div>
          <div class="fld"><label class="label" for="f-expires">Expires at <span class="opt">optional</span></label>
            <input id="f-expires" class="input" type="datetime-local" />
            <div class="row" style="margin-top:var(--sp-sm)"><span class="hint">Quick:</span>
              ${[['1h', 1], ['6h', 6], ['24h', 24], ['7d', 168]].map(([l, h]) => `<button type="button" class="chip" data-exp="${h}">+${l}</button>`).join('')}
              <button type="button" class="chip" data-exp="0">no expiry</button></div></div>
          <div class="fld full"><label class="label" for="f-message">Message <span class="opt" id="c-message"></span></label>
            <textarea id="f-message" class="input" rows="3" maxlength="300" placeholder="Shown next to the title"></textarea></div>
          <div class="fld"><div class="label">Color</div>
            <div class="row" id="f-swatches">${Object.entries(BANNER_PRESETS).map(([n, hex]) => `<button type="button" class="chip swatch" data-color="${n}" style="--sw:${hex}">${n}</button>`).join('')}
              <input id="f-custom" class="color-input" type="color" value="#00d4ff" title="Custom color" /></div></div>
          <div class="fld"><div class="label">Pages <span class="opt"><button type="button" class="chip" id="pg-all">toggle all</button></span></div>
            <div class="row" id="f-pages">${PAGES.map(([v, l]) => `<label class="check"><input type="checkbox" value="${v}" /> ${l}</label>`).join('')}</div></div>
          <div class="fld"><label class="label" for="f-url">Link URL <span class="opt">optional · / or http(s)://</span></label>
            <input id="f-url" class="input" maxlength="300" placeholder="/patch-notes" /></div>
          <div class="fld"><label class="label" for="f-ltext">Link text</label>
            <input id="f-ltext" class="input" maxlength="40" placeholder="Read patch notes" /></div>
          <div class="row full actions">
            <button type="submit" id="save-btn" class="btn btn-primary">Save banner</button>
            <button type="button" id="takedown-btn" class="btn btn-ghost btn-danger" hidden>Take down</button>
            <button type="button" id="revert-btn" class="btn btn-ghost">Discard edits</button>
            <span id="b-status" class="status" aria-live="polite"></span></div>
        </form>
        <section class="card" style="position:sticky;top:var(--sp-lg)"><h2>Live preview</h2><div id="b-preview"></div><p class="preview-pages" id="b-pages"></p></section>
      </div>`;
    wireBanner(root);
    loadBanner();
  },
});

function wireBanner(root) {
  $('#tpl-row', root).onclick = e => { const k = e.target.dataset.tpl; if (k) { fillBanner({ enabled: true, pages: PAGES.map(p => p[0]), ...TEMPLATES[k] }); preview(); } };
  $('#f-swatches', root).onclick = e => { const c = e.target.dataset.color; if (c) { setPreset(c); preview(); } };
  $('#f-custom', root).oninput = () => { custom = true; document.querySelectorAll('.swatch').forEach(b => b.classList.remove('active')); preview(); };
  $('#pg-all', root).onclick = () => {
    const boxes = [...document.querySelectorAll('#f-pages input')], all = boxes.every(b => b.checked);
    boxes.forEach(b => b.checked = !all); preview();
  };
  root.querySelectorAll('[data-exp]').forEach(b => b.onclick = () => {
    const h = Number(b.dataset.exp);
    $('#f-expires').value = h ? localInput(Date.now() + h * 3600e3) : ''; preview();
  });
  ['f-enabled', 'f-title', 'f-message', 'f-expires', 'f-url', 'f-ltext'].forEach(id => $('#' + id).addEventListener('input', preview));
  $('#f-pages', root).addEventListener('change', preview);
  $('#banner-form', root).onsubmit = submitBanner;
  $('#takedown-btn', root).onclick = () => S.banner && confirm('Take the banner down now? You can re-enable it later.') && saveBanner({ ...S.banner, enabled: false }, 'Banner taken down.');
  $('#revert-btn', root).onclick = loadBanner;
}

async function loadBanner() {
  const r = await timed(`${v1()}/banner`);
  if (!r.ok || !r.json) return bStatus('Could not load the current banner.', true);
  S.banner = r.json.banner && r.json.banner.updatedAt ? r.json.banner : null;
  fillBanner(S.banner || {});
  bState(); preview(); bStatus('');
}

function setPreset(c) { preset = c; custom = false; document.querySelectorAll('.swatch').forEach(b => b.classList.toggle('active', b.dataset.color === c)); }
const curColor = () => custom ? $('#f-custom').value : preset;
const localInput = ms => { if (!ms) return ''; const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

function fillBanner(b) {
  $('#f-enabled').checked = !!b.enabled;
  $('#f-title').value = b.title || ''; $('#f-message').value = b.message || '';
  $('#f-expires').value = localInput(b.expiresAt);
  $('#f-url').value = b.linkUrl || ''; $('#f-ltext').value = b.linkText || '';
  if (!b.color || BANNER_PRESETS[b.color]) setPreset(b.color || 'cyan');
  else { custom = true; $('#f-custom').value = b.color; document.querySelectorAll('.swatch').forEach(x => x.classList.remove('active')); }
  const pages = b.pages || [];
  document.querySelectorAll('#f-pages input').forEach(cb => cb.checked = pages.includes('all') || pages.includes(cb.value));
}

function bState() {
  const b = S.banner, box = $('#b-state'), td = $('#takedown-btn'), save = $('#save-btn');
  const live = b && b.enabled && (b.title || b.message);
  box.className = 'banner-state' + (b ? (live ? ' live' : ' off') : '');
  box.textContent = !b ? 'No banner stored yet. Saving will create one.'
    : live ? `Live now: “${b.title || b.message}”. ${b.expiresAt ? 'Expires ' + new Date(b.expiresAt).toLocaleString() + '.' : 'No expiry.'}`
    : `Saved but disabled: “${b.title || b.message || 'untitled'}”.`;
  td.hidden = !live;
  save.textContent = live ? 'Update live banner' : b ? 'Save banner' : 'Publish banner';
}

function preview() {
  const wrap = $('#b-preview'); if (!wrap) return;
  const f = id => $('#' + id).value.trim();
  $('#c-title').textContent = `${$('#f-title').value.length}/120`;
  $('#c-message').textContent = `${$('#f-message').value.length}/300`;
  const pages = [...document.querySelectorAll('#f-pages input:checked')].map(c => c.value);
  $('#b-pages').textContent = pages.length ? `Shows on: ${pages.join(', ')}` : 'No pages selected — banner won’t appear anywhere.';
  wrap.innerHTML = '';
  const title = f('f-title'), message = f('f-message');
  if (!$('#f-enabled').checked || (!title && !message)) { wrap.innerHTML = '<div class="preview-empty">Banner is off or empty — nothing will show.</div>'; return; }
  const exp = f('f-expires') ? new Date(f('f-expires')).getTime() : null;
  if (exp && exp < Date.now()) wrap.insertAdjacentHTML('beforeend', '<div class="preview-note">This expiry is in the past, so the banner won’t show until you move it forward.</div>');
  const hex = BANNER_PRESETS[curColor()] || curColor();
  const el = document.createElement('div');
  el.className = 'site-banner admin-preview-banner';
  el.style.setProperty('--banner-bg', hexToRgba(hex, .14));
  el.style.setProperty('--banner-border', hexToRgba(hex, .4));
  el.style.setProperty('--banner-text', hex);
  const c = document.createElement('div'); c.className = 'site-banner__content';
  const add = (tag, cls, text) => { const n = document.createElement(tag); n.className = cls; n.textContent = text; c.appendChild(n); return n; };
  if (title) add('span', 'site-banner__title', title);
  if (message) add('span', 'site-banner__message', message);
  if (f('f-url')) add('a', 'site-banner__link', f('f-ltext') || 'Learn more');
  const x = document.createElement('button'); x.type = 'button'; x.className = 'site-banner__close'; x.innerHTML = Icons.close;
  el.append(c, x); wrap.appendChild(el);
}

function submitBanner(e) {
  e.preventDefault();
  const url = $('#f-url').value.trim();
  if (url && !/^(\/(?!\/)|https?:\/\/)/i.test(url)) return bStatus('Link URL must start with / or http(s)://', true);
  const expVal = $('#f-expires').value, exp = expVal ? new Date(expVal).getTime() : null;
  const enabled = $('#f-enabled').checked;
  if (enabled && exp && exp <= Date.now()) return bStatus('Expiry is in the past — pick a future time or clear it.', true);
  saveBanner({
    enabled, title: $('#f-title').value.trim(), message: $('#f-message').value.trim(), color: curColor(),
    // Backend only accepts concrete page names (no "all"), so "all pages" = every page ticked.
    pages: [...document.querySelectorAll('#f-pages input:checked')].map(c => c.value),
    expiresAt: exp, linkUrl: url, linkText: $('#f-ltext').value.trim(),
  }, S.banner ? 'Banner updated.' : 'Banner saved.');
}

async function saveBanner(payload, okMsg) {
  bStatus('Saving…');
  const r = await timed(`${v1()}/banner`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': S.key }, body: JSON.stringify(payload) });
  if (r.status === 401) return sessionExpired();
  if (r.status === 429) return bStatus('Too many requests — wait before saving again.', true);
  if (!r.ok || !r.json || !r.json.banner) return bStatus((r.json && r.json.message) || `Save failed (HTTP ${r.status || 'network'}).`, true);
  S.banner = r.json.banner;
  fillBanner(S.banner); bState(); preview(); bStatus(okMsg); Toast.success(okMsg);
}

function bStatus(text, isErr) { const el = $('#b-status'); if (el) { el.textContent = text; el.classList.toggle('err', !!isErr); } }

/* ============================================================
   MODULE: API EXPLORER
   ============================================================ */
const ENDPOINTS = [
  ['v2', 'GET', '/search?q=elden ring'], ['v2', 'GET', '/trending'], ['v2', 'GET', '/recent'], ['v2', 'GET', '/upcoming'],
  ['v2', 'GET', `/calendar?year=${new Date().getFullYear()}&month=${new Date().getMonth() + 1}`],
  ['v2', 'GET', '/games/1942'], ['v2', 'GET', '/games/1942/dlc?limit=10'], ['v2', 'GET', '/steam/1245620'], ['v2', 'GET', '/steam/1245620/dlc'],
  ['v2', 'POST', '/steam/covers', '{\n  "appIds": [570, 730]\n}'],
  ['v1', 'GET', '/banner'], ['v1', 'GET', '/users/76561197960287930/profile'], ['v1', 'GET', '/users/76561197960287930/games/owned?limit=5'],
  ['v1', 'GET', '/games/steam/570/achievements'],
];
const history = () => { try { return JSON.parse(localStorage.getItem(HIST_STORE)) || []; } catch { return []; } };

registerModule({
  id: 'explorer', label: 'API explorer', icon: ico('<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>'),
  render(root) {
    root.innerHTML = `
      <div class="view-head"><h1>API explorer</h1></div>
      <section class="card">
        <div class="label">Preset</div>
        <select id="x-preset" class="select"><option value="">Custom request…</option>
          ${ENDPOINTS.map((e, i) => `<option value="${i}">${e[0]} · ${e[1]} ${esc(e[2].split('?')[0])}</option>`).join('')}</select>
        <div class="label">Request</div>
        <div class="req"><select id="x-ver" class="select"><option>v2</option><option>v1</option></select>
          <select id="x-method" class="select"><option>GET</option><option>POST</option></select>
          <input id="x-path" class="input path mono" placeholder="/trending" spellcheck="false" />
          <button type="button" id="x-send" class="btn btn-primary">Send</button></div>
        <div id="x-body-wrap" hidden><div class="label">JSON body</div><textarea id="x-body" class="input mono" rows="4"></textarea></div>
        <p class="hint" style="margin-top:var(--sp-sm)">Sent from this browser, so requests share your IP’s rate limit. The admin key is never attached.</p>
      </section>
      <div class="grid grid-main side-sm" style="margin-top:var(--sp-md)">
        <section class="card"><h2>Response</h2><div id="x-meta" class="resp-meta"><span class="muted">Nothing sent yet.</span></div>
          <div class="row"><button type="button" id="x-copy" class="btn btn-ghost" hidden>Copy</button></div>
          <pre id="x-out" class="out" hidden></pre></section>
        <section class="card"><h2>Recent</h2><div id="x-hist" class="hist"></div></section>
      </div>`;
    const set = (ver, method, path, body) => { $('#x-ver').value = ver; $('#x-method').value = method; $('#x-path').value = path; $('#x-body').value = body || ''; $('#x-body-wrap').hidden = method !== 'POST'; };
    $('#x-preset').onchange = e => { const p = ENDPOINTS[e.target.value]; if (p) set(...p); };
    $('#x-method').onchange = e => { $('#x-body-wrap').hidden = e.target.value !== 'POST'; };
    $('#x-path').onkeydown = e => { if (e.key === 'Enter') $('#x-send').click(); };
    $('#x-send').onclick = sendExplorer;
    $('#x-copy').onclick = () => navigator.clipboard.writeText($('#x-out').textContent).then(() => Toast.success('Copied'));
    $('#x-hist').onclick = e => { const b = e.target.closest('button'); if (b) { const h = history()[b.dataset.i]; set(h.ver, h.method, h.path, h.body); sendExplorer(); } };
    set(...ENDPOINTS[1]); paintHistory();
  },
});

function paintHistory() {
  const el = $('#x-hist'); if (!el) return;
  el.innerHTML = history().map((h, i) => `<button type="button" data-i="${i}" title="${esc(h.path)}">${h.method} ${h.ver} ${esc(h.path)}</button>`).join('') || '<span class="muted">Empty.</span>';
}

async function sendExplorer() {
  const ver = $('#x-ver').value, method = $('#x-method').value;
  let path = $('#x-path').value.trim(); if (!path) return;
  if (!path.startsWith('/')) path = '/' + path;
  const body = method === 'POST' ? $('#x-body').value : undefined;
  if (body) { try { JSON.parse(body); } catch { return Toast.error('Body is not valid JSON'); } }
  const btn = $('#x-send'); btn.disabled = true; btn.textContent = '…';
  let safe = path; try { safe = encodeURI(decodeURI(path)); } catch { /* keep as typed */ }
  const url = (ver === 'v2' ? v2() : v1()) + safe;
  const r = await timed(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body });
  btn.disabled = false; btn.textContent = 'Send';

  const cls = r.ok ? 'ok' : r.status >= 500 || !r.status ? 'bad' : 'warn';
  $('#x-meta').innerHTML = `<span class="pill ${cls}">${r.status || 'Network error'}</span><span class="pill">${r.ms} ms</span><span class="pill">${(r.bytes / 1024).toFixed(1)} KB</span>${r.remaining ? `<span class="pill">${r.remaining} left</span>` : ''}`;
  let out = r.json ? JSON.stringify(r.json, null, 2) : r.text;
  if (out.length > 200000) out = out.slice(0, 200000) + '\n… truncated (200 KB shown)';
  const pre = $('#x-out'); pre.hidden = false; pre.textContent = out; $('#x-copy').hidden = false;

  const h = history().filter(x => !(x.ver === ver && x.method === method && x.path === path));
  h.unshift({ ver, method, path, body }); localStorage.setItem(HIST_STORE, JSON.stringify(h.slice(0, 10)));
  paintHistory();
}

/* ============================================================
   MODULE: SETTINGS
   ============================================================ */
registerModule({
  id: 'settings', label: 'Settings', icon: ico('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  render(root) {
    root.innerHTML = `
      <div class="view-head"><h1>Settings</h1></div>
      <div class="grid grid-2"><section class="card"><h2>Connection</h2>
        <dl class="kv"><dt>v1 API root</dt><dd class="mono">${esc(v1())}</dd><dt>v2 API root</dt><dd class="mono">${esc(v2())}</dd>
          <dt>Admin key</dt><dd class="mono">•••• ${esc((S.key || '').slice(-4))} <span class="hint">(stored in this browser)</span></dd></dl>
        <p class="hint" style="margin-top:var(--sp-md)">Override the roots by setting <span class="mono">window.ACHIEVELY_API</span> / <span class="mono">window.ACHIEVELY_API_V2</span> before shared.js loads.</p></section>
      <section class="card"><h2>Local data</h2>
        <p class="muted">Clears explorer history from this browser. The admin key stays until you lock.</p>
        <div class="row end"><button type="button" id="clr-hist" class="btn btn-ghost">Clear explorer history</button>
          <button type="button" id="set-lock" class="btn btn-ghost btn-danger">Lock &amp; forget key</button></div></section></div>`;
    $('#clr-hist').onclick = () => { localStorage.removeItem(HIST_STORE); Toast.success('History cleared'); };
    $('#set-lock').onclick = lock;
  },
});