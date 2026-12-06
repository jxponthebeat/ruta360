/* Ruta360 — El Cejas territory, route and revenue manager.
   Open-source stack: Leaflet + OpenStreetMap data (offline PMTiles + online tiles), leaflet.heat, Nominatim/Photon geocoding,
   optional Supabase (open-source Postgres + realtime) for live team sync. MIT licensed. */
(() => {
'use strict';

/* ---------- constants ---------- */
const BASE = window.RUTA_STORES || [];
const PREGEO = window.RUTA_GEO || {};
const META = window.RUTA_META || {};
const CFG = window.RUTA_CONFIG || {};
const BBOX = { s: 37.05, n: 38.80, w: -121.75, e: -120.35 };   // San Joaquin + Stanislaus + Sacramento
const CENTER = [37.95, -121.15];
const TIER_W = { high: 1, med: .6, low: .3, opp: .5 };
const TIERS = ['high', 'med', 'low', 'opp'];
const COVER_OUTCOMES = new Set(['order', 'noorder', 'followup']);
const TARGET_Q = 10;      // "$$$ state": High-tier pace = 10+ cases per 13 weeks
const TARGET_Y = 25;      // ... or 25+ cases in the year
const ROAD = 1.3, MPH = 28;
const TOP_N = 20;         // $ badge on the top spenders
const LS = 'ruta360.';
const COUNTIES = [{ k: 'sj', n: 'San Joaquin' }, { k: 'stan', n: 'Stanislaus' }, { k: 'sac', n: 'Sacramento' }];
const REGIONS = [
  { k: 'stkn', c: '#4aa3ff', co: 'sj' }, { k: 'stkc', c: '#ff3347', co: 'sj' }, { k: 'stks', c: '#ff9f1a', co: 'sj' },
  { k: 'north', c: '#b07cff', co: 'sj' }, { k: 'south', c: '#22d3a6', co: 'sj' }, { k: 'west', c: '#f5c542', co: 'sj' },
  { k: 'mod', c: '#ff6fb1', co: 'stan' }, { k: 'ctur', c: '#36d1dc', co: 'stan' }, { k: 'seast', c: '#a3e635', co: 'stan' }, { k: 'swest', c: '#e879f9', co: 'stan' },
  { k: 'sacc', c: '#60a5fa', co: 'sac' }, { k: 'sacs', c: '#34d399', co: 'sac' }, { k: 'sacne', c: '#fca5a5', co: 'sac' },
];
const REG_C = Object.fromEntries(REGIONS.map(r => [r.k, r.c]));
const CITY_REG = { 'French Camp': 'stks', Lodi: 'north', Acampo: 'north', Woodbridge: 'north', Lockeford: 'north', Clements: 'north', Victor: 'north', Thornton: 'north', Linden: 'north',
  Manteca: 'south', Lathrop: 'south', Ripon: 'south', Escalon: 'south', Tracy: 'west',
  Modesto: 'mod', Salida: 'mod', Empire: 'mod', Ceres: 'ctur', Turlock: 'ctur', Keyes: 'ctur', Denair: 'ctur', Hughson: 'ctur',
  Oakdale: 'seast', Riverbank: 'seast', Waterford: 'seast', Patterson: 'swest', Newman: 'swest', 'Crows Landing': 'swest', Westley: 'swest', Grayson: 'swest',
  Sacramento: 'sacc', Galt: 'sacs', 'Elk Grove': 'sacs', Herald: 'sacs', 'Walnut Grove': 'sacs', Isleton: 'sacs',
  'Citrus Heights': 'sacne', Folsom: 'sacne', 'Rio Linda': 'sacne', 'North Highlands': 'sacne', Elverta: 'sacne', Carmichael: 'sacne', Antelope: 'sacne', 'Fair Oaks': 'sacne', Orangevale: 'sacne', 'Rancho Cordova': 'sacne' };
const countyOfCity = c => { const r = CITY_REG[c]; return r ? REGIONS.find(x => x.k === r).co : (c === 'Stockton' ? 'sj' : null); };

/* ---------- tiny helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = {
  get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch {} }
};
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c == 'x' ? r : (r & 3 | 8)).toString(16); }));
const debounce = (fn, ms) => { let h; return (...a) => { clearTimeout(h); h = setTimeout(() => fn(...a), ms); }; };
const fmtN = (n, d = 0) => (n == null || isNaN(n)) ? '—' : Number(n).toLocaleString(state.lang === 'es' ? 'es-US' : 'en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const fmtC = n => fmtN(n, Math.abs(n % 1) > 0.001 ? 2 : 0);
const fmtMoney = n => Number(n).toLocaleString(state.lang === 'es' ? 'es-US' : 'en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const DAY = 864e5;
const ICON = {
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  nav: '<svg viewBox="0 0 24 24"><path d="m3 11 18-8-8 18-2-8-8-2Z"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  skip: '<svg viewBox="0 0 24 24"><path d="m5 5 8 7-8 7V5Zm12 0v14"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.6"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
  route2: '<svg viewBox="0 0 24 24"><circle cx="6" cy="18" r="2.4"/><circle cx="18" cy="6" r="2.4"/><path d="M8.4 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.6"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  mail: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2Z"/></svg>',
  store: '<svg viewBox="0 0 24 24"><path d="M4 9.5 5.5 4h13L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 12v8h13v-8M10 20v-5h4v5"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  file: '<svg viewBox="0 0 24 24"><path d="M14 3H6v18h12V7l-4-4Z"/><path d="M14 3v4h4M9 13h6M9 17h6"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M4 4v6h6"/><path d="M4.5 10A8 8 0 1 1 6 16.5"/></svg>',
  bag: '<svg viewBox="0 0 24 24"><path d="M5 8h14l-1.2 12H6.2L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>',
  offline: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18"/><path d="M8.5 5.6A7 7 0 0 1 19 11a4 4 0 0 1 1.7 7.4M16 19H7a5 5 0 0 1-2.2-9.5"/></svg>',
  cloud: '<svg viewBox="0 0 24 24"><path d="M7 19a5 5 0 1 1 1.2-9.9A6.5 6.5 0 0 1 20.5 12 3.5 3.5 0 0 1 18 19H7Z"/><path d="M12 11v5m-2.5-2.5L12 16l2.5-2.5"/></svg>',
  money: '<svg viewBox="0 0 24 24"><path d="M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.6 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3"/></svg>',
};

/* ---------- state ---------- */
const state = {
  lang: ls.get('lang', (navigator.language || 'en').startsWith('es') ? 'es' : 'en'),
  tab: 'map',
  user: ls.get('user', null) || { id: uid(), name: '' },
  geo: {}, meta: {}, visits: [], settings: { prices: {}, cycle: 15 },
  filters: { q: '', city: '', region: '', type: '', pri: new Set(), more: new Set(), sort: 'y' },
  route: ls.get('route', { ids: [], skipped: [], startMode: 'gps', mode: 'eff', tiers: 'all' }),
  gps: null, sel: null, priSeg: 'all', heat: ls.get('heat', true), layer: 'streets',
  sync: 'local', online: 1, zones: ls.get('zones', true), county: ls.get('county', ''), tableSort: { k: 'y', d: -1 },
};
state.prefs = ls.get('prefs', {});
if (!state.user.id) state.user.id = uid();
ls.set('user', state.user);

/* ---------- i18n ---------- */
const t = (k, vars) => {
  let s = (I18N[state.lang] && I18N[state.lang][k]) ?? I18N.en[k] ?? k;
  if (vars) for (const [a, b] of Object.entries(vars)) s = s.split('{' + a + '}').join(b);
  return s;
};
const terrName = n => t('terr_' + n.replace(/[^A-Za-z]+/g, '_').replace(/_$/, ''));
function applyI18n() {
  document.documentElement.lang = state.lang;
  $$('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  $$('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  $$('.lang button').forEach(b => b.classList.toggle('on', b.dataset.lang === state.lang));
}

/* ---------- derived store model ---------- */
let STORES = [], BYID = {}, PRODUCTS = [], TOP_PRODUCTS = [], RANK = {};
function buildStores() {
  const added = Object.entries(state.meta).filter(([, m]) => m && m.added && m.n).map(([id, m]) => ({
    id, n: m.n, a: m.a || '', g: m.a || '', c: m.c || '', t: m.t || terrFor(m.c), k: m.k || countyOfCity(m.c) || 'sj', st: 'verify', r: 0, y: 0, e: 0, p: [], pr: 'opp', f: [], i: [], added: true,
  }));
  STORES = BASE.concat(added);
  BYID = Object.fromEntries(STORES.map(s => [s.id, s]));
  const pt = {};
  for (const s of BASE) for (const [p, , y] of s.p) pt[p] = (pt[p] || 0) + y;
  PRODUCTS = Object.entries(pt).sort((a, b) => b[1] - a[1]);
  TOP_PRODUCTS = PRODUCTS.slice(0, 6).map(x => x[0]);
  rankSpenders();
}
// pins confirmed by the team (exact coordinates); they win over automatic lookups, but a pin someone places by hand later still wins
const CONFIRMED_PINS = {"6f19fb7474": [38.2063419, -121.2645416], "26d6595427": [37.9712191, -121.3331343]};
function applyConfirmedPins() {
  for (const [id, [lat, lng]] of Object.entries(CONFIRMED_PINS)) {
    const cur = state.geo[id];
    if (cur && cur.src === 'manual' && cur.lat != null) continue;   // a pin placed by hand on the map still wins
    state.geo[id] = { lat, lng, q: 'manual', src: 'confirmed' };
  }
}
// push confirmed pins to the shared database once, so every phone (even an old version) gets them
async function syncConfirmedPins() {
  if (!sb || !sbUser) return;
  for (const [id, [lat, lng]] of Object.entries(CONFIRMED_PINS)) {
    const g = state.geo[id];
    if (g && g.src === 'manual') continue;
    await write('ruta_geo', 'upsert', { store_id: id, lat, lng, quality: 'manual', source: 'confirmed', updated_by: myName(), updated_at: new Date().toISOString() });
  }
}
function mergePregeo() {   // locations found ahead of time by the GitHub Action; hand-placed pins always win
  for (const [id, g] of Object.entries(PREGEO)) {
    const cur = state.geo[id], st = BYID[id];
    if (g && st && ((g.addr && g.addr !== (st.g || st.a) + ', ' + st.c) || (!g.addr && ADDR_MOVED.includes(id)))) continue;   // pin was found for an older address
    if (!g || g.q === 'failed') { if (!cur) state.geo[id] = g; continue; }
    if (!cur || cur.q === 'failed' || (cur.src !== 'manual' && cur.q !== 'manual' && cur.q === 'street' && g.q === 'exact')) state.geo[id] = g;
  }
}
function terrFor(c) { const s = BASE.find(x => x.c.toLowerCase() === String(c || '').toLowerCase()); return s ? s.t : 'San Joaquin'; }
function regionOf(s) {
  if (CITY_REG[s.c]) return CITY_REG[s.c];
  if (s.c === 'Stockton') { const c = ll(s.id); if (!c) return 'stkc'; return c[0] >= 37.99 ? 'stkn' : c[0] < 37.94 ? 'stks' : 'stkc'; }
  return ({ stan: 'mod', sac: 'sacc' })[s.k] || 'stkc';
}
/* store type: big grocery chains, gas & convenience chains, independents */
const CHAINS = [
  ['Food 4 Less', /^Food 4 Less/i, 'big'], ['Rancho San Miguel', /^Rancho San Miguel/i, 'big'], ['Save Mart', /^Save Mart (#|Foods)/i, 'big'],
  ['Cost Less', /^Cost Less/i, 'big'], ['La Superior', /^La Superior/i, 'big'], ['Food Maxx', /^Food Maxx/i, 'big'], ['Grocery Outlet', /^Grocery Outlet/i, 'big'],
  ['Maxx Value', /^Maxx Value/i, 'big'], ['Total Wine & More', /^Total Wine/i, 'big'],
  ['ampm', /(^|\s)(am\/pm|ampm)\b|^arco am/i, 'conv'], ['Chevron', /chevron/i, 'conv'], ['7-Eleven', /^7-Eleven/i, 'conv'], ['76', /^76\b|\b76$/i, 'conv'], ['Shell', /\bshell\b/i, 'conv'],
];
const LOGOS = { 'Food 4 Less': 'food4less', 'Rancho San Miguel': 'ranchosanmiguel', 'Save Mart': 'savemart', 'Cost Less': 'costless', 'La Superior': 'lasuperior',
  'Food Maxx': 'foodmaxx', 'Grocery Outlet': 'groceryoutlet', 'Maxx Value': 'maxxvalue', 'Total Wine & More': 'totalwine' };
const logoSrc = n => LOGOS[n] ? `logos/${LOGOS[n]}.png` : '';
const logoImg = (n, cls = '') => LOGOS[n] ? `<img class="logo ${cls}" src="${logoSrc(n)}" alt="${esc(n)}" loading="lazy" decoding="async">` : '';
const CHAIN_CACHE = {};
function chainOf(s) {
  if (s.id in CHAIN_CACHE) return CHAIN_CACHE[s.id];
  const c = CHAINS.find(([, re]) => re.test(s.n));
  return CHAIN_CACHE[s.id] = c ? { name: c[0], type: c[2] } : { name: '', type: 'ind' };
}
const isBig = s => chainOf(s).type === 'big';
const VIEW = () => state.county ? STORES.filter(s => s.k === state.county) : STORES;
const viewRegions = () => state.county ? REGIONS.filter(r => r.co === state.county) : REGIONS;
const regName = k => t('reg_' + k);
function priceOf(p) { const v = parseFloat(state.settings.prices?.[p]); return isNaN(v) ? null : v; }
/* price actually charged on a logged sale: the driver's custom price for that visit, else the price sheet */
function linePrice(m, p) { const c = m && m.px ? parseFloat(m.px[p]) : NaN; return isNaN(c) ? priceOf(p) : c; }
const isCustomPx = (m, p) => !!(m && m.px && m.px[p] != null && !isNaN(parseFloat(m.px[p])));
function revenueOf(s) { let r = 0, any = false; for (const [p, , y] of s.p) { const pr = priceOf(p); if (pr != null) { r += pr * y; any = true; } } return any ? r : null; }
function rankSpenders() {
  const priced = PRODUCTS.some(([p]) => priceOf(p) != null);
  const val = s => priced ? (revenueOf(s) || 0) : s.y;
  RANK = {};   // ranked within each county so every county has its own top spenders
  for (const co of COUNTIES) STORES.filter(s => s.k === co.k && s.y > 0).sort((a, b) => val(b) - val(a)).forEach((s, i) => { RANK[s.id] = i + 1; });
}

/* visits */
/* memo: rebuilt whenever data changes (bump), so 500+ stores stay fast on phones */
let GEN = 0; const MEMO = { vgen: -1, vidx: {}, tgen: -1, tasks: {} };
const bump = () => { GEN++; };
function visitsFor(id) {
  if (MEMO.vgen !== GEN) {
    MEMO.vidx = {};
    for (const v of state.visits) (MEMO.vidx[v.store_id] ||= []).push(v);
    for (const k in MEMO.vidx) MEMO.vidx[k].sort((a, b) => b.created_at.localeCompare(a.created_at));
    MEMO.vgen = GEN;
  }
  return MEMO.vidx[id] || [];
}
const RECHECK = '#recheck';
const isRecheck = v => v.outcome === 'closed' && String(v.note || '').startsWith(RECHECK);
function lastCover(id) {   // newest serviced visit, unless someone marked "not sure" after it
  for (const v of visitsFor(id)) { if (isRecheck(v)) return null; if (COVER_OUTCOMES.has(v.outcome) && gpsCounts(v)) return v; }
  return null;
}
function lastRecheck(id) { const v = visitsFor(id)[0]; return v && isRecheck(v) ? v : null; }
const outcomeLabel = v => { const k = kindOf(v); return ({ sale: t('kSale'), swap: t('kSwap'), checkin: t('kCheckin'), lead: t('kLead'), unsure: t('kUnsure'), nosale: t('kNoSale'), closed: t('kClosed'), followup: t('oFollow'), recheck: t('oRecheck') })[k] || v.outcome; };
const noteText = v => String(v.note || '').replace(/^#(recheck|swap|checkin|lead|unsure)\b\s*/, '');
function cycleDays() { return +state.settings.cycle || +state.prefs.cycle || 15; }
function coverInfo(id) {
  const v = lastCover(id);
  if (!v) return { covered: false, due: false, last: null };
  const age = (Date.now() - new Date(v.created_at).getTime()) / DAY;
  const next = new Date(new Date(v.created_at).getTime() + cycleDays() * DAY);
  return { covered: age < cycleDays(), due: age >= cycleDays(), last: v, next, age };
}

/* pace + "$$$ money-flow" gap */
function pace(s) {
  const er = s.e / 34, rr = s.r / 13;
  return { er, rr, change: er > 0 ? (rr - er) / er : null };
}
function moneyGap(s) {
  const needQ = Math.max(0, TARGET_Q - Math.max(0, s.r));
  const perVisit = needQ / Math.max(1, Math.round(91 / cycleDays()));
  return { needQ: Math.ceil(needQ * 100) / 100, perVisit, great: s.r >= TARGET_Q || s.y >= TARGET_Y && s.r >= TARGET_Q * .6 };
}
function topProducts(s, n = 3) { return [...s.p].sort((a, b) => b[2] - a[2]).filter(p => p[2] > 0).slice(0, n).map(p => p[0]); }

/* tasks: what needs to be done at this store */
function tasksFor(s) {
  if (MEMO.tgen !== GEN) { MEMO.tasks = {}; MEMO.tgen = GEN; }
  return MEMO.tasks[s.id] ||= tasksForRaw(s);
}
function tasksForRaw(s) {
  const out = [], ci = coverInfo(s.id), tp = topProducts(s).join(', ') || 'Original Michelada Mix';
  const pc = pace(s), g = state.geo[s.id];
  if (ci.due) out.push({ k: 'follow', strong: true, txt: t('tFollow') });
  const rc = lastRecheck(s.id);
  if (rc) out.push({ k: 'recheck', strong: true, txt: t('tRecheck', { r: rc.rep_name || '—', w: ago(rc.created_at) }) + (noteText(rc) ? ' “' + noteText(rc) + '”' : '') });
  const us = state.visits.find(v => v.store_id === s.id && kindOf(v) === 'unsure' && afterClear('uq', v) && (!actOf(v)?.status || ['open', 'claimed'].includes(actOf(v).status)));
  if (us) out.push({ k: 'unsure', strong: true, txt: t('tUnsure', { r: us.rep_name || '—', w: ago(us.created_at) }) + (noteText(us) ? ' “' + noteText(us) + '”' : '') });
  if (s.st === 'winback') out.push({ k: 'winback', strong: true, txt: t('tWinback', { p: tp }) });
  if (s.st === 'reorder' && s.e >= 8 && pc.change != null && pc.change <= -.4) out.push({ k: 'decline', strong: true, txt: t('tDecline', { pct: Math.round(-pc.change * 100), p: topProducts(s, 1)[0] || tp }) });
  if (s.pr === 'opp') out.push({ k: 'opp', strong: true, txt: t('tOpp') });
  const neg = s.p.filter(p => p[2] < 0 || p[1] < 0).map(p => p[0]);
  if (neg.length) out.push({ k: 'returns', strong: true, txt: t('tReturns', { p: neg.slice(0, 2).join(', ') }) });
  if (s.f.includes('onhold')) out.push({ k: 'hold', strong: true, txt: t('tHold') });
  if (s.f.includes('collections')) out.push({ k: 'coll', strong: true, txt: t('tCollections') });
  if (s.f.includes('escrow')) out.push({ k: 'escrow', strong: true, txt: t('tEscrow') });
  if (s.f.includes('temp')) out.push({ k: 'temp', strong: false, txt: t('tTemp') });
  if (s.f.includes('prepay')) out.push({ k: 'prepay', strong: false, txt: t('tPrepay') });
  if (g && g.q === 'failed') out.push({ k: 'loc', strong: true, txt: t('tLoc') });
  if (!ci.covered && s.st === 'reorder' && (s.pr === 'high' || s.pr === 'med') && !out.some(o => o.k === 'decline')) out.push({ k: 'reup', strong: false, txt: t('tReup', { p: topProducts(s, 1)[0] || tp }) });
  const miss = missingFamilies(s).slice(0, 2);
  if (miss.length && s.pr !== 'opp') out.push({ k: 'newprod', strong: false, txt: t('tNewProd', { f: miss.map(f => t('fam_' + f)).join(' + ') }) });
  return out;
}
/* El Cejas product families: offer the ones a store has never carried */
const FAMILIES = [['gummy', /Gumm/i], ['rim', /Chamoy Rimmer/i], ['chili', /^Chili /i], ['cup', /Michelada Cup/i], ['mix', /Michelada Mix/i], ['marg', /Margarita/i]];
function familyOf(p) { const f = FAMILIES.find(([, re]) => re.test(p)); return f ? f[0] : null; }
function missingFamilies(s) {
  const have = new Set(s.p.filter(p => p[2] > 0 || p[1] > 0).map(p => familyOf(p[0])));
  return FAMILIES.map(f => f[0]).filter(f => !have.has(f));
}
function pitchLine(s) {
  const miss = s.pr === 'opp' ? ['mix', 'cup', 'gummy'] : missingFamilies(s).slice(0, 3);
  return miss.length ? t('pitch') + ': ' + miss.map(f => t('fam_' + f)).join(', ') : '';
}
function needsCheck(s) { return !coverInfo(s.id).covered && tasksFor(s).some(x => x.strong); }
function improveLine(s) {
  const g = moneyGap(s);
  if (g.great) return t('atGreat');
  return t('needMore', { n: fmtC(g.needQ), v: fmtN(Math.max(.5, g.perVisit), 1), d: cycleDays() });
}
function needScore(s) {
  const ci = coverInfo(s.id);
  if (ci.covered) return 0;
  let w = TIER_W[s.pr];
  if (s.st === 'winback') w += .6 * Math.min(1, s.y / 15 + .3);
  const pc = pace(s);
  if (s.e >= 8 && pc.change != null && pc.change <= -.4) w += .4;
  if (ci.due) w += .5;
  if (s.i.includes('returns')) w += .15;
  if (s.f.includes('onhold') || s.f.includes('collections')) w += .2;
  return Math.min(1, w / 1.6);
}

/* ---------- geometry + routing ---------- */
const toRad = d => d * Math.PI / 180;
function hav(a, b) { // miles
  const R = 3958.8, dLat = toRad(b[0] - a[0]), dLng = toRad(b[1] - a[1]);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const ll = id => { const g = state.geo[id]; return g && g.lat != null ? [g.lat, g.lng] : null; };
function pathLen(pts, origin) { let d = 0, p = origin; for (const q of pts) { if (p) d += hav(p, q); p = q; } return d; }
function optimize(ids, origin) {
  const P = ids.map(id => ({ id, c: ll(id) }));
  if (P.length < 2) return ids.slice();
  const nn = startIdx => {
    const rest = P.slice(), out = [];
    let cur;
    if (startIdx != null) { cur = rest.splice(startIdx, 1)[0]; out.push(cur); } else cur = { c: origin };
    while (rest.length) {
      let bi = 0, bd = Infinity;
      for (let i = 0; i < rest.length; i++) { const d = hav(cur.c, rest[i].c); if (d < bd) { bd = d; bi = i; } }
      cur = rest.splice(bi, 1)[0]; out.push(cur);
    }
    return out;
  };
  const twoOpt = arr => {
    const pts = arr.map(x => x.c), o = origin;
    let improved = true, guard = 0;
    const at = i => i < 0 ? o : pts[i];
    while (improved && guard++ < 40) {
      improved = false;
      for (let i = o ? 0 : 1; i < pts.length - 1; i++) {
        for (let k = i + 1; k < pts.length; k++) {
          const a = at(i - 1), b = pts[i], c = pts[k], d = pts[k + 1];
          if (!a) continue;
          const before = hav(a, b) + (d ? hav(c, d) : 0), after = hav(a, c) + (d ? hav(b, d) : 0);
          if (after + 1e-6 < before) { pts.splice(i, k - i + 1, ...pts.slice(i, k + 1).reverse()); arr.splice(i, k - i + 1, ...arr.slice(i, k + 1).reverse()); improved = true; }
        }
      }
    }
    return arr;
  };
  let best;
  if (origin) best = twoOpt(nn(null));
  else {
    const tries = P.length <= 40 ? P.map((_, i) => i) : [0, ...[...Array(12)].map(() => Math.floor(Math.random() * P.length))];
    let bl = Infinity;
    for (const i of tries) { const r = twoOpt(nn(i)); const l = pathLen(r.map(x => x.c)); if (l < bl) { bl = l; best = r; } }
  }
  return best.map(x => x.id);
}
function currentOrigin() {
  if (state.route.startMode === 'gps' && state.gps && Date.now() - state.gps.t < 10 * 60e3) return { c: [state.gps.lat, state.gps.lng], why: 'gps' };
  const today = new Date().toDateString();
  const mine = state.visits.filter(v => (v.rep_id === state.user.id || v.rep_name === state.user.name) && new Date(v.created_at).toDateString() === today && ll(v.store_id))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (mine) return { c: ll(mine.store_id), why: 'last', id: mine.store_id };
  return null;
}
function tierOk(s) {
  const m = state.route.tiers;
  return m === 'all' || (m === 'big' && isBig(s)) || (m === 'hm' && (s.pr === 'high' || s.pr === 'med')) || (m === 'h' && s.pr === 'high') || (m === 'wb' && (s.st === 'winback' || coverInfo(s.id).due));
}
function computeRoute() {
  const ids = state.route.ids.filter(id => BYID[id]);
  const done = [], pending = [], noGeo = [];
  for (const id of ids) {
    if (coverInfo(id).covered) done.push(id);
    else if (!ll(id)) noGeo.push(id);
    else pending.push(id);
  }
  const skipped = pending.filter(id => state.route.skipped.includes(id));
  const active = pending.filter(id => !state.route.skipped.includes(id));
  const origin = currentOrigin();
  let order;
  if (state.route.mode === 'pri' && active.length > 1) {
    const o = origin ? origin.c : null;
    const score = id => (o ? hav(o, ll(id)) : 1) / (0.35 + needScore(BYID[id]) + TIER_W[BYID[id].pr] * .4);
    const first = active.slice().sort((a, b) => score(a) - score(b))[0];
    order = [first, ...optimize(active.filter(x => x !== first), ll(first))];
  } else order = optimize(active, origin ? origin.c : null);
  order = order.concat(optimize(skipped, order.length ? ll(order[order.length - 1]) : origin?.c));
  done.sort((a, b) => (lastCover(a)?.created_at || '').localeCompare(lastCover(b)?.created_at || ''));
  const coords = order.map(ll);
  const miles = pathLen(coords, origin ? origin.c : null) * ROAD;
  return { done, order, noGeo, origin, miles, mins: miles / MPH * 60 };
}

/* ---------- address + export ---------- */
const navAddr = s => `${s.g || s.a}, ${s.c}, CA`;
const fullAddr = s => `${s.a}, ${s.c}, CA`;
const gUrl = s => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(navAddr(s))}&travelmode=driving`;
const gSearch = s => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(navAddr(s))}`;
const osmUrl = s => { const c = ll(s.id); return c ? `https://www.openstreetmap.org/?mlat=${c[0].toFixed(6)}&mlon=${c[1].toFixed(6)}#map=18/${c[0].toFixed(6)}/${c[1].toFixed(6)}` : `https://www.openstreetmap.org/search?query=${encodeURIComponent(navAddr(s))}`; };
const aUrl = s => `https://maps.apple.com/?daddr=${encodeURIComponent(navAddr(s))}&dirflg=d`;
function legs(order, fromGps) {
  const S = order.map(id => BYID[id]), out = [];
  if (!S.length) return out;
  let i = 0, n = 1;
  if (fromGps) {
    const chunk = S.slice(0, 10);
    out.push({ n: n++, a: 1, b: chunk.length, url: legUrl(null, chunk) });
    i = chunk.length - 1;
    if (i >= S.length - 1) return out;
  }
  while (i < S.length - 1) {
    const chunk = S.slice(i, i + 10);
    out.push({ n: n++, a: i + 1, b: i + chunk.length, url: legUrl(chunk[0], chunk.slice(1)) });
    i += chunk.length - 1;
  }
  return out;
}
function legUrl(origin, stops) {
  const dest = stops[stops.length - 1], way = stops.slice(0, -1);
  let u = 'https://www.google.com/maps/dir/?api=1&travelmode=driving';
  if (origin) u += '&origin=' + encodeURIComponent(navAddr(origin));
  u += '&destination=' + encodeURIComponent(navAddr(dest));
  if (way.length) u += '&waypoints=' + way.map(s => encodeURIComponent(navAddr(s))).join('%7C');
  return u;
}
async function copyText(txt) {
  try { await navigator.clipboard.writeText(txt); toast(t('copied')); return; } catch {}
  try { const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); toast(ok ? t('copied') : t('copyFail')); } catch { toast(t('copyFail')); }
}

/* ---------- toast ---------- */
let toastH;
function toast(msg, action) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>` + (action ? `<button type="button">${esc(action.label)}</button>` : '');
  if (action) el.querySelector('button').onclick = () => { action.fn(); el.classList.remove('show'); };
  el.classList.add('show');
  clearTimeout(toastH); toastH = setTimeout(() => el.classList.remove('show'), action ? 6000 : 2600);
}

/* =========================================================
   DATA BACKEND — local (this device) or Supabase (live team)
   ========================================================= */
const local = {
  load() {
    state.visits = ls.get('visits', []);
    state.geo = ls.get('geo', {});
    state.meta = ls.get('meta', {});
    state.settings = Object.assign({ prices: {}, cycle: 15 }, ls.get('settings', {}));
    mergePregeo(); resetMovedPins(); applyConfirmedPins();
  },
  persist() {   // keep the phone's offline copy small: last 90 days of visits/orders/chat, everything else in full
    const cut = new Date(Date.now() - HIST_DAYS * DAY).toISOString();
    const vis = state.visits.filter(v => v.created_at >= cut).slice(-5000), keep = new Set(vis.map(v => 'order:' + v.id));
    const meta = {}; for (const [k, v] of Object.entries(state.meta)) { if (k.startsWith('order:') ? keep.has(k) : k.startsWith('chat:') ? (v && v.at >= cut) : true) meta[k] = v; }
    ls.set('visits', vis); ls.set('geo', state.geo); ls.set('meta', meta); ls.set('settings', state.settings);
  },
};
let sb = null, sbUser = null, queue = ls.get('queue', []);
function syncCfg() { const o = ls.get('sync', null); return o && o.url ? o : (CFG.supabaseUrl ? { url: CFG.supabaseUrl, key: CFG.supabaseAnonKey } : null); }
function setSync(s) { state.sync = s; renderSyncPill(); }
/* sign-in storage: saved in localStorage and mirrored to IndexedDB, so a cleared localStorage doesn't sign people out */
const AUTH_KEY = 'ruta360-auth';
const idb = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => { try { const r = indexedDB.open('ruta360', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }));
  const tx = (mode, fn) => open().then(db => new Promise((res, rej) => { const t2 = db.transaction('kv', mode), st = t2.objectStore('kv'), r = fn(st); t2.oncomplete = () => res(r && r.result); t2.onerror = () => rej(t2.error); }));
  return { get: k => tx('readonly', st => st.get(k)).catch(() => null), set: (k, v) => tx('readwrite', st => st.put(v, k)).catch(() => {}), del: k => tx('readwrite', st => st.delete(k)).catch(() => {}) };
})();
const authStore = {
  async getItem(k) {
    let v = null; try { v = localStorage.getItem(k); } catch {}
    if (v == null) { v = await idb.get(k); if (v != null) { try { localStorage.setItem(k, v); } catch {} } }
    if (v == null && k === AUTH_KEY) {   // one-time move from Supabase's default key, so nobody is signed out by this update
      try { const c = syncCfg(), ref = c && new URL(c.url).hostname.split('.')[0], old = ref && localStorage.getItem(`sb-${ref}-auth-token`); if (old) { v = old; localStorage.setItem(k, v); await idb.set(k, v); } } catch {}
    }
    return v;
  },
  async setItem(k, v) { try { localStorage.setItem(k, v); } catch {} await idb.set(k, v); },
  async removeItem(k) { try { localStorage.removeItem(k); } catch {} await idb.del(k); },
};
async function initSupabase() {
  const c = syncCfg();
  if (!c || !window.supabase) { setSync('local'); return; }
  try {
    try { navigator.storage?.persist?.(); } catch {}   // ask the browser to keep this app's storage (sign-in, offline data)
    sb = window.supabase.createClient(c.url, c.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: AUTH_KEY, storage: authStore } });
    // use the saved sign-in immediately (works with no signal), then let Supabase refresh it in the background
    let saved = null; try { saved = JSON.parse(await authStore.getItem(AUTH_KEY) || 'null'); } catch {}
    sbUser = saved && saved.user && saved.refresh_token ? saved.user : null;
    const live = await Promise.race([sb.auth.getSession().then(r => r.data?.session || null).catch(() => undefined), new Promise(r => setTimeout(() => r(undefined), 3500))]);
    if (live) sbUser = live.user;
    else if (live === null && navigator.onLine && !saved) sbUser = null;   // genuinely signed out
    sb.auth.onAuthStateChange((ev, session) => {
      const was = sbUser?.id;
      if (session?.user) sbUser = session.user;
      else if (ev === 'SIGNED_OUT') sbUser = null;   // only a real sign-out (button, or the account was removed) signs you out
      else return;                                    // no signal / refresh pending: keep the saved sign-in
      if (sbUser && sbUser.id !== was) startLive();
      if (!sbUser) setSync('signin');
      renderTeam();
    });
    if (sbUser) await startLive(); else setSync('signin');
  } catch (e) { console.warn(e); setSync('local'); }
}
let channels = [];
async function startLive() {
  if (!sb || !sbUser) return;
  setSync('syncing');
  if (!state.user.localId) state.user.localId = state.user.id;
  state.user.id = sbUser.id;
  if (!state.user.name && sbUser.user_metadata?.name) state.user.name = sbUser.user_metadata.name;
  if (!state.user.name) state.user.name = (sbUser.email || '').split('@')[0];
  ls.set('user', state.user);
  try {
    // only the last 90 days of visits, orders and chat load at start; older history loads on demand (loadHistory)
    const since = new Date(Date.now() - HIST_DAYS * DAY).toISOString();
    const [v, g, m, m2, s] = await Promise.all([
      sb.from('ruta_visits').select('*').gte('created_at', since).order('created_at', { ascending: true }).limit(20000),
      sb.from('ruta_geo').select('*'),
      sb.from('ruta_store_meta').select('*').not('store_id', 'like', 'order:%').not('store_id', 'like', 'chat:%').limit(20000),
      sb.from('ruta_store_meta').select('*').or('store_id.like.order:%,store_id.like.chat:%').gte('updated_at', since).limit(30000),
      sb.from('ruta_settings').select('*'),
    ]);
    for (const r of [v, g, m, m2, s]) if (r.error) throw r.error;
    m.data = m.data.concat(m2.data);
    histFrom = since;
    const serverIds = new Set(v.data.map(x => x.id)), oldId = ls.get('user', {}).localId;
    const pendingLocal = state.visits.filter(x => !serverIds.has(x.id) && !queue.some(q => q.row && q.row.id === x.id));
    state.visits = v.data;
    for (const x of pendingLocal) { const row = Object.assign({}, x, { rep_id: sbUser.id }); state.visits.push(row); sb.from('ruta_visits').insert(row).then(r => { if (r.error) console.warn(r.error); }); }
    state.geo = Object.fromEntries(g.data.map(r => [r.store_id, { lat: r.lat, lng: r.lng, q: r.quality, src: r.source }]));
    state.meta = Object.fromEntries(m.data.map(r => [r.store_id, r.data || {}]));
    const st = Object.fromEntries(s.data.map(r => [r.key, r.value]));
    state.settings = Object.assign({ prices: {}, cycle: 15 }, st);
    const serverPin = id => g.data.find(r => r.store_id === id);
    const needPush = Object.keys(CONFIRMED_PINS).some(id => { const r = serverPin(id); return !r || (r.source !== 'confirmed' && r.source !== 'manual'); });
    mergePregeo(); resetMovedPins(); applyConfirmedPins(); bump();
    if (needPush) syncConfirmedPins();
    if (myRole() && (state.settings.roles || {})[sbUser.id] !== myRole()) api.saveSetting('roles', Object.assign({}, state.settings.roles || {}, { [sbUser.id]: myRole() }));
    local.persist();
    channels.forEach(ch => sb.removeChannel(ch)); channels = [];
    const ch = sb.channel('ruta-db')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ruta_visits' }, onVisitChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ruta_geo' }, p => { const r = p.new; if (r?.store_id) { state.geo[r.store_id] = { lat: r.lat, lng: r.lng, q: r.quality, src: r.source }; applyConfirmedPins(); refreshSoon(); } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ruta_store_meta' }, p => { const r = p.new; if (r?.store_id) { const isNew = !state.meta[r.store_id]; state.meta[r.store_id] = r.data || {}; if (isChatId(r.store_id)) { renderChat(); if (isNew && r.data?.rep_id !== state.user.id && !r.data?.deleted) { const rr = roleById(r.data?.rep_id); SFX.play(rr ? 'chat-' + rr : 'chat'); } if (isNew && r.data?.rep_id !== state.user.id && !r.data?.deleted && state.tab !== 'team') toast(t('chatNew', { r: r.data?.rep || '?' }) + ': ' + String(r.data?.body || '').slice(0, 60)); return; } if (String(r.store_id).startsWith('push:')) return;
        if (String(r.store_id).startsWith('presence:')) { if (state.tab === 'admin') renderLive(); return; }
        if (isNew && String(r.store_id).startsWith('order:') && r.data?.rating && r.data.rating <= 3 && r.data?.kind !== 'unsure' && r.data?.rep_id !== state.user.id && canAdmin()) { SFX.play('alert'); toast(t('fbNew', { n: r.data.rating, r: r.data.rep || '?', s: BYID[r.data.store]?.n || '' }), { label: t('uqView'), fn: () => { go('admin'); setTimeout(() => $('#fbCard')?.scrollIntoView({ behavior: 'smooth' }), 150); } }); }
        if (isNew && String(r.store_id).startsWith('order:') && r.data?.kind === 'unsure' && r.data?.rep_id !== state.user.id && canAdmin()) { SFX.play('alert'); toast(t('uqNew', { r: r.data.rep || '?', s: BYID[r.data.store]?.n || '' }), { label: t('uqView'), fn: () => { go('admin'); setTimeout(() => $('#unsureCard')?.scrollIntoView({ behavior: 'smooth' }), 150); } }); } buildStores(); refreshSoon(); } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ruta_settings' }, p => { const r = p.new; if (r?.key) { state.settings[r.key] = r.value; rankSpenders(); refreshSoon(); } })
      .subscribe(st => { if (st === 'SUBSCRIBED') setSync('live'); if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') setSync('offline'); });
    const pres = sb.channel('ruta-presence', { config: { presence: { key: state.user.id } } });
    presCh = pres;
    pres.on('presence', { event: 'sync' }, () => { state.presence = pres.presenceState(); state.online = Object.keys(state.presence).length || 1; renderSyncPill(); if (state.tab === 'admin') renderLive(); const o = $('#onlineTxt'); if (o) o.textContent = t('online', { n: state.online }); })
      .subscribe(async st => { if (st === 'SUBSCRIBED') { await presTrack(); presSave(); } });
    channels = [ch, pres];
    buildStores(); flushQueue(); flushPhotos(); refresh(); renderChat(); geoQueueStart();
  } catch (e) { console.warn('sync load failed', e); setSync('offline'); }
}
function onVisitChange(p) {
  bump();
  if (p.eventType === 'DELETE') { state.visits = state.visits.filter(v => v.id !== p.old.id); refreshSoon(); return; }
  const r = p.new; const i = state.visits.findIndex(v => v.id === r.id);
  if (i >= 0) state.visits[i] = r; else {
    state.visits.push(r);
    actNewest = r.id; setTimeout(() => { actNewest = null; }, 6000);
    if (r.rep_id !== state.user.id && BYID[r.store_id] && COVER_OUTCOMES.has(r.outcome)) SFX.play('team-complete');
    if (r.rep_id !== state.user.id && BYID[r.store_id]) toast(t('teammateVisited', { r: r.rep_name || '?', s: BYID[r.store_id].n }));
  }
  local.persist(); refreshSoon();
}
async function write(table, op, row) {
  bump();
  local.persist();
  if (!sb || !sbUser) return;
  if (!navigator.onLine) { queue.push({ table, op, row }); ls.set('queue', queue); toast(t('offlineQueued')); return; }
  const r = await doWrite(table, op, row);
  if (r && r.error) { console.warn(r.error); queue.push({ table, op, row }); ls.set('queue', queue); setSync('offline'); }
}
function doWrite(table, op, row) {
  const q = sb.from(table);
  if (op === 'insert') return q.insert(row);
  if (op === 'upsert') return q.upsert(row);
  if (op === 'delete') return q.delete().eq('id', row.id);
}
async function flushQueue() {
  if (!sb || !sbUser || !queue.length || !navigator.onLine) return;
  const rest = [];
  for (const it of queue) { try { const r = await doWrite(it.table, it.op, it.row); if (r.error && !/duplicate/i.test(r.error.message)) rest.push(it); } catch { rest.push(it); } }
  queue = rest; ls.set('queue', queue);
  if (!rest.length && state.sync === 'offline') setSync('live');
}
window.addEventListener('online', () => { if (sb) sb.auth.getSession().catch(() => {}); flushQueue(); if (sb && sbUser) setSync('live'); geoQueueStart(); });
window.addEventListener('offline', () => { if (sb) setSync('offline'); });
setInterval(flushQueue, 30000);

const myName = () => state.user.name || (sbUser && sbUser.email ? sbUser.email.split('@')[0] : '') || '—';
const api = {
  async addVisit(storeId, outcome, cases, note) {
    const v = { id: uid(), store_id: storeId, outcome, cases: cases === '' || cases == null ? null : +cases, note: note || null, rep_name: myName(), rep_id: state.user.id, created_at: new Date().toISOString() };
    state.visits.push(v); bump(); actNewest = v.id; setTimeout(() => { actNewest = null; }, 6000);
    state.route.skipped = state.route.skipped.filter(x => x !== storeId); saveRoute();
    await write('ruta_visits', 'insert', v);
    return v;
  },
  async delVisit(v) { state.visits = state.visits.filter(x => x.id !== v.id); bump(); await write('ruta_visits', 'delete', { id: v.id }); },
  async saveGeo(id, g) {
    if (CONFIRMED_PINS[id] && (!g || g.q === 'failed' || (g.src !== 'manual' && g.q !== 'manual'))) { applyConfirmedPins(); return; }
    state.geo[id] = g;
    await write('ruta_geo', 'upsert', { store_id: id, lat: g.lat ?? null, lng: g.lng ?? null, quality: g.q, source: g.src || null, updated_by: state.user.name || null, updated_at: new Date().toISOString() });
  },
  async saveMeta(id, data) {
    state.meta[id] = Object.assign({}, state.meta[id], data);
    await write('ruta_store_meta', 'upsert', { store_id: id, data: state.meta[id], updated_by: state.user.name || null, updated_at: new Date().toISOString() });
  },
  async saveSetting(key, value) {
    state.settings[key] = value;
    await write('ruta_settings', 'upsert', { key, value, updated_by: state.user.name || null, updated_at: new Date().toISOString() });
  },
};

/* =========================================================
   GEOCODING — OpenStreetMap Nominatim, Photon fallback.
   Runs once in the browser; results are shared with the team.
   ========================================================= */
const geo = { running: false, paused: false, done: 0, total: 0 };
const inBox = (lat, lng) => lat > BBOX.s && lat < BBOX.n && lng > BBOX.w && lng < BBOX.e;
const ADDR_FIXED = new Set(["1119755018", "6f19fb7474", "2e99951874", "26d6595427", "268f5f3cb1", "749eda290a"]);   // addresses corrected Dec 2026: look them up again
const ADDR_MOVED = [];   // address changed to a different spot: drop the old automatic pin once
function resetMovedPins() { for (const id of ADDR_MOVED) { const g = state.geo[id]; if (g && g.q !== 'manual' && !String(g.src || '').includes('addr2') && !String(g.src || '').startsWith('visit') && !String(g.src || '').startsWith('admin')) delete state.geo[id]; } }
function geoTodo(retryFailed) { return STORES.filter(s => !state.geo[s.id] || (state.geo[s.id].q === 'failed' && (retryFailed || ADDR_FIXED.has(s.id)))); }
async function nomOne(s) {
  try {
    const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=us&street=${encodeURIComponent(s.g || s.a)}&city=${encodeURIComponent(s.c)}&state=California`;
    const r = await fetch(u, { headers: { 'Accept-Language': 'en' } });
    if (r.ok) { const h = (await r.json())[0]; if (h) { const lat = +h.lat, lng = +h.lon, rank = +h.place_rank || 0; if (inBox(lat, lng) && rank >= 26) return { lat, lng, q: rank >= 30 ? 'exact' : 'street', src: 'nominatim' }; } }
  } catch {}
  return null;
}
async function photonOne(s, houseOnly) {
  try {
    const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(navAddr(s))}&limit=1&bbox=${BBOX.w},${BBOX.s},${BBOX.e},${BBOX.n}`);
    if (r.ok) { const f = (await r.json()).features?.[0]; if (f) { const [lng, lat] = f.geometry.coordinates, ty = f.properties.type; if (inBox(lat, lng) && (ty === 'house' || (!houseOnly && ty === 'street'))) return { lat, lng, q: ty === 'house' ? 'exact' : 'street', src: 'photon' }; } }
  } catch {}
  return null;
}

/* deeper lookup for stores the normal address search can't find: other address spellings, free-text search, then the store's
   name + city (OpenStreetMap places). A name match must be near the other stores of the same city, so it can't land in the wrong town. */
const geoWait = ms => new Promise(r => setTimeout(r, ms));
function cityCenter(s) {
  const pts = STORES.filter(x => x.c === s.c && x.id !== s.id).map(x => state.geo[x.id]).filter(g => g && g.lat != null && g.q !== 'failed');
  if (!pts.length) return null;
  return [pts.reduce((a, g) => a + g.lat, 0) / pts.length, pts.reduce((a, g) => a + g.lng, 0) / pts.length];
}
function addrVariants(a) {
  const v = [a];
  if (/\b(CA|Hwy|Highway|SR|State Route)[- ]?99\b/i.test(a)) { const n = a.match(/^\d+/)?.[0] || ''; v.push(`${n} N Highway 99`, `${n} State Route 99`, `${n} N State Route 99`, `${n} Highway 99`); }
  v.push(a.replace(/\b(Ste|Suite|Unit|#)\s*\w+$/i, '').trim());
  return [...new Set(v.filter(Boolean))];
}
const storeQueryName = n => String(n).replace(/\(.*?\)/g, '').replace(/#\s*\d+/g, '').replace(/\/.*$/, '').replace(/,?\s*(Inc|LLC|Corp)\.?$/i, '').trim();
async function nomFree(q, near, maxKm) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=us&addressdetails=1&viewbox=${BBOX.w},${BBOX.n},${BBOX.e},${BBOX.s}&bounded=1&q=${encodeURIComponent(q)}`, { headers: { 'Accept-Language': 'en' } });
    if (!r.ok) return null;
    for (const h of await r.json()) {
      const lat = +h.lat, lng = +h.lon; if (!inBox(lat, lng)) continue;
      if (near && hav(near, [lat, lng]) * 1.609 > maxKm) continue;
      return { lat, lng, rank: +h.place_rank || 0, cls: h.category || h.class };
    }
  } catch {}
  return null;
}
async function deepFind(s) {
  const near = cityCenter(s);
  for (const a of addrVariants(s.g || s.a)) {   // 1) address spellings, free text
    const h = await nomFree(`${a}, ${s.c}, California`, near, 25); await geoWait(1100);
    if (h && h.rank >= 26) return { lat: h.lat, lng: h.lng, q: h.rank >= 30 ? 'exact' : 'street', src: 'nominatim-free' };
  }
  const g = await photonOne(s, false); if (g) return g;   // 2) Photon, house or street
  const nm = storeQueryName(s.n);   // 3) the store's name in its city
  for (const q of [`${nm}, ${s.c}, California`, `${nm} ${s.c}`]) {
    const h = await nomFree(q, near || null, near ? 12 : 40); await geoWait(1100);
    if (h && h.rank >= 26) return { lat: h.lat, lng: h.lng, q: 'exact', src: 'name-search' };
  }
  try {
    const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(nm + ' ' + s.c)}&limit=5&bbox=${BBOX.w},${BBOX.s},${BBOX.e},${BBOX.n}`);
    if (r.ok) for (const f of (await r.json()).features || []) {
      const [lng, lat] = f.geometry.coordinates, k = f.properties.osm_key;
      if (!inBox(lat, lng) || !['shop', 'amenity', 'building', 'leisure', 'tourism'].includes(k)) continue;
      if (near && hav(near, [lat, lng]) * 1.609 > 12) continue;
      return { lat, lng, q: 'exact', src: 'name-search' };
    }
  } catch {}
  return null;
}

async function geoFindOne(id, btn) {
  const s2 = BYID[id]; if (!s2) return;
  if (btn) { btn.disabled = true; btn.innerHTML = ICON.pin + t('qFinding'); }
  let g = await nomOne(s2); if (!g) { await geoWait(1100); g = await deepFind(s2); }
  if (g) { await api.saveGeo(id, g); updateMarker(id); bump(); refresh(); toast(t('qFound', { s: s2.n }), { label: t('qCheck'), fn: () => openStore(id) }); }
  else { toast(t('qStill', { s: s2.n })); if (btn) { btn.disabled = false; btn.innerHTML = ICON.pin + t('qFind'); } }
}
async function geoQueueStart(retryFailed) {
  if (geo.running || !navigator.onLine) return;
  const lock = ls.get('geolock', 0);
  if (Date.now() - lock < 15000 && !retryFailed) { setTimeout(() => geoQueueStart(), 16000); return; }
  const todo = geoTodo(retryFailed);
  if (!todo.length) return;
  geo.running = true; geo.paused = false; geo.total = STORES.length; geo.done = STORES.length - todo.length;
  renderGeoBar();
  const front = todo.slice(), nomOnly = [], wait = ms => new Promise(r => setTimeout(r, ms));
  const finish = async (s, g) => { if (ADDR_MOVED.includes(s.id)) g = Object.assign({}, g, { src: (g.src || '') + '|addr2' }); await api.saveGeo(s.id, g); geo.done++; ls.set('geolock', Date.now()); renderGeoBar(); updateMarker(s.id); drawHeatSoon(); zonesSoon(); };
  // Lane A: OpenStreetMap Nominatim, 1 request per second (its usage policy). Takes from the front, plus anything Photon couldn't pin exactly.
  const laneA = (async () => {
    while (!geo.paused) {
      const s = nomOnly.shift() || front.shift(); if (!s) break;
      let g = await nomOne(s);
      if (!g) { await wait(1100); g = await deepFind(s); }
      await finish(s, g || { q: 'failed', src: 'none' });
      await wait(1100);
    }
  })();
  // Lane B: Photon (OpenStreetMap) in parallel from the back; keeps only house-exact hits, hands the rest to lane A.
  const laneB = (async () => {
    while (!geo.paused) {
      const s = front.pop(); if (!s) break;
      const g = await photonOne(s, true);
      if (g) await finish(s, g); else nomOnly.push(s);
      await wait(350);
    }
  })();
  await Promise.all([laneA, laneB]);
  if (nomOnly.length && !geo.paused) { geo.running = false; return geoQueueStart(); }
  geo.running = false; ls.set('geolock', 0);
  renderGeoBar();
  const failed = STORES.filter(s => state.geo[s.id]?.q === 'failed').length;
  if (!geo.paused) toast(failed ? t('geoFailed', { n: failed }) : t('geoDone', { n: STORES.length }));
  refresh();
}
function renderGeoBar() {
  const bar = $('#geoBar');
  if (!geo.running && !geo.paused) { bar.hidden = true; return; }
  bar.hidden = false;
  $('#geoTxt').textContent = geo.paused ? t('geoPaused', { d: geo.done, t: geo.total }) : t('geocoding', { d: geo.done, t: geo.total });
  $('#geoProg').style.width = (geo.done / Math.max(1, geo.total) * 100) + '%';
  $('#geoPause').textContent = geo.paused ? t('geoResume') : t('geoPause');
}

/* =========================================================
   MAP — Leaflet, open-source tiles, red need-heat, $ and eye
   ========================================================= */
let map, tiles, heat, markers = {}, routeLayer, meMarker, placing = null;
const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
const IS_FILE = location.protocol === 'file:';     // OSM tile servers need a web address (Referer); opened as a file we use Esri
const TILESETS = {
  streets: { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attr: OSM_ATTR, alt: 'streetsEsri' },
  streetsEsri: { url: ESRI + 'World_Street_Map/MapServer/tile/{z}/{y}/{x}', attr: 'Tiles &copy; Esri' },
  sat: { url: ESRI + 'World_Imagery/MapServer/tile/{z}/{y}/{x}', attr: 'Imagery &copy; Esri', ref: ESRI + 'Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}' },
};
/* Offline backup map, built by the GitHub Action from OpenStreetMap data and saved on each device:
   california.pmtiles = the whole state (cities, highways, main roads), region.pmtiles = our 3 counties at full street detail */
const OFF = { ca: 'map/california.pmtiles', region: 'map/region.pmtiles' };
const REGION_BOUNDS = [[37.05, -121.75], [38.80, -120.35]];
function offlineGroup() {
  const g = L.layerGroup(), z = map ? map.getZoom() : 10, attr = OSM_ATTR + ' &middot; <a href="https://protomaps.com">Protomaps</a>';
  const lang = state.lang === 'es' ? 'es' : 'en';
  const avail = state.offlineMap || {};
  if (avail.ca) { const o = { url: OFF.ca, flavor: 'light', lang, maxDataZoom: 10, maxZoom: 19, attribution: attr }; if (z >= 11 && avail.region) o.labelRules = []; g.addLayer(protomapsL.leafletLayer(o)); }
  if (avail.region && (z >= 11 || !avail.ca)) g.addLayer(protomapsL.leafletLayer({ url: OFF.region, flavor: 'light', lang, maxDataZoom: 14, maxZoom: 19, bounds: REGION_BOUNDS, attribution: avail.ca ? '' : attr }));
  g._offZ = z >= 11; return g;
}
function tileGroup(k, onFail) {
  if (k === 'offline') {
    if (window.protomapsL && state.offlineMap && (state.offlineMap.ca || state.offlineMap.region)) return offlineGroup();
    k = 'streets';   // no saved vector map yet: the streets layer still shows every area viewed before, from the device cache
  }
  if (k !== 'sat') k = 'streets';
  if (IS_FILE && TILESETS[k].alt) k = TILESETS[k].alt;
  const T = TILESETS[k], g = L.layerGroup();
  const base = L.tileLayer(T.url, { attribution: T.attr, maxZoom: 19, maxNativeZoom: T.max || 19, className: T.cls || '' });
  let errs = 0, ok = 0;
  base.on('tileload', () => { ok++; });
  base.on('tileerror', () => { errs++; if (T.alt && onFail && errs >= 6 && ok === 0) { onFail(T.alt); onFail = null; } });
  g.addLayer(base);
  if (T.ref) g.addLayer(L.tileLayer(T.ref, { maxZoom: 19, maxNativeZoom: T.max || 19, opacity: .9 }));
  return g;
}
function initMap() {
  const lv = ls.get('view', null);
  map = L.map('map', { zoomControl: false, attributionControl: true, worldCopyJump: false, minZoom: 5 }).setView(lv ? [lv.lat, lv.lng] : CENTER, lv ? lv.z : 9);
  state.restoredView = !!lv;
  map.on('moveend', debounce(() => { const c = map.getCenter(); ls.set('view', { lat: +c.lat.toFixed(5), lng: +c.lng.toFixed(5), z: map.getZoom() }); }, 400));
  map.on('zoomend', () => { if (state.base === 'offline' && tiles && tiles._offZ !== (map.getZoom() >= 11)) setTiles('offline'); });
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  setTiles(ls.get('layer', 'streets'));
  routeLayer = L.layerGroup().addTo(map);
  const zc = () => { map.getContainer().classList.toggle('zlow', map.getZoom() < 12); };
  map.on('zoomend', () => { zc(); drawZones(); }); zc();
  map.on('click', e => {
    if (!placing) return;
    const id = placing; placing = null; map.getContainer().style.cursor = '';
    api.saveGeo(id, { lat: e.latlng.lat, lng: e.latlng.lng, q: 'manual', src: 'manual' }).then(() => { toast(t('pinSaved')); updateMarker(id); refresh(); });
  });
  map.on('popupopen', e => {
    const el = e.popup.getElement(); if (!el) return;
    el.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', ev => { ev.preventDefault(); action(b.dataset.act, b.dataset.id); }));
  });
}
function setTiles(k) {
  if (k !== 'sat' && k !== 'offline') k = 'streets';
  if (k !== 'offline') state.layer = k;
  state.base = k;
  if (tiles) map.removeLayer(tiles);
  tiles = tileGroup(k, alt => { if (tiles) map.removeLayer(tiles); tiles = tileGroup(alt).addTo(map); tiles.eachLayer(l => l.bringToBack()); }).addTo(map);
  tiles.eachLayer(l => l.bringToBack());
}
/* live close-up map of a store (street or satellite), used in the store card and Next Best Stop */
const minis = {};
function miniMap(elId, id, opts = {}) {
  const el = document.getElementById(elId); if (!el) return;
  if (minis[elId]) { try { minis[elId].remove(); } catch {} delete minis[elId]; }
  const c = ll(id);
  if (!c) { el.innerHTML = `<div class="mini-empty">${ICON.pin}<span>${t('noLocYet')}</span></div>`; return; }
  const mode = opts.mode || ls.get('miniMode', 'street');
  const m = L.map(el, { zoomControl: !opts.static, attributionControl: true, dragging: !opts.static, scrollWheelZoom: false, doubleClickZoom: !opts.static, touchZoom: !opts.static, boxZoom: false, keyboard: false, tap: false, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false }).setView(c, opts.zoom || 18);
  let tg = tileGroup(state.base === 'offline' ? 'offline' : mode === 'sat' ? 'sat' : 'streets', alt => { m.removeLayer(tg); tg = tileGroup(alt).addTo(m); }).addTo(m);
  L.marker(c, { icon: L.divIcon({ className: '', html: `<div class="mini-pin">${ICON.pin}</div>`, iconSize: [34, 40], iconAnchor: [17, 38] }) }).addTo(m);
  m.attributionControl.setPrefix(false);
  minis[elId] = m;
  setTimeout(() => { if (minis[elId] === m && m.getContainer().isConnected) m.invalidateSize(); }, 60);
}
const svUrl = s => { const c = ll(s.id); return c ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${c[0].toFixed(6)},${c[1].toFixed(6)}` : gSearch(s); };
const mlyUrl = s => { const c = ll(s.id); return c ? `https://www.mapillary.com/app/?lat=${c[0].toFixed(6)}&lng=${c[1].toFixed(6)}&z=18` : null; };
function pinHtml(s) {
  const ci = coverInfo(s.id), rk = RANK[s.id], chk = needsCheck(s);
  const tags = (rk && rk <= TOP_N ? '<span class="tg money">$</span>' : '') + (chk ? `<span class="tg eye">${ICON.eye}</span>` : '');
  const bigc = isBig(s);
  return `<div class="pin ${ci.covered ? 'done' : s.pr}${state.sel === s.id ? ' sel' : ''}${rk && rk <= TOP_N ? ' big' : ''}${bigc ? ' chain' : ''}"><span class="c">${bigc && !ci.covered ? ICON.store : ''}</span>${tags ? `<span class="tags">${tags}</span>` : ''}</div>`;
}
function pinKey(s) { const ci = coverInfo(s.id); return [isBig(s), s.pr, ci.covered, needsCheck(s), RANK[s.id] <= TOP_N, state.sel === s.id].join('|'); }
function makeIcon(s) { const big = RANK[s.id] <= TOP_N || isBig(s); return L.divIcon({ className: '', html: pinHtml(s), iconSize: big ? [20, 20] : [16, 16], iconAnchor: big ? [10, 10] : [8, 8], popupAnchor: [0, -14] }); }
function updateMarker(id) {
  const s = BYID[id], c = ll(id);
  let m = markers[id];
  if (!s || !c) { if (m) { map.removeLayer(m); delete markers[id]; } return; }
  if (!m) {
    m = L.marker(c, { icon: makeIcon(s), riseOnHover: true, keyboard: true, title: s.n });
    m._k = pinKey(s);
    m.bindPopup(() => popupHtml(BYID[id]), { maxWidth: 300, autoPanPaddingTopLeft: [20, 80] });
    m.on('dragend', () => { const p = m.getLatLng(); m.dragging.disable(); api.saveGeo(id, { lat: p.lat, lng: p.lng, q: 'manual', src: 'manual' }).then(() => toast(t('pinSaved'))); });
    markers[id] = m;
    if (visibleIds.has(id)) m.addTo(map);
    return;
  }
  m.setLatLng(c);
  const k = pinKey(s);
  if (k !== m._k) { m.setIcon(makeIcon(s)); m._k = k; }
  if (m.isPopupOpen()) m.setPopupContent(popupHtml(s));
}
function popupHtml(s) {
  const ci = coverInfo(s.id), rk = RANK[s.id], tasks = tasksFor(s), strong = tasks.filter(x => x.strong);
  const meta = state.meta[s.id] || {}, inR = state.route.ids.includes(s.id);
  return `<div class="pop">
    ${isBig(s) ? `<div class="pop-logo">${logoImg(chainOf(s).name)}</div>` : ''}
    <h4>${esc(s.n)}</h4>
    <div class="s">${esc(s.a)}, ${esc(s.c)}</div>
    <div class="sd-badges">${isBig(s) ? `<span class="badge chain">${ICON.store}${esc(chainOf(s).name)}</span>` : ''}${tierBadge(s)}${s.st === 'winback' ? `<span class="badge winback">${t('winback')}</span>` : ''}${rk && rk <= TOP_N ? `<span class="badge gold">$ ${t('rank', { n: rk })}</span>` : ''}${ci.covered ? `<span class="badge ok">${ICON.check}${t('confirmed')}</span>` : ''}</div>
    <div class="kv"><div><b>${fmtC(s.y)}</b><span>${t('store2026')}</span></div><div><b>${fmtC(s.r)}</b><span>${t('storeRecent')}</span></div><div><b>${ci.last ? ago(ci.last.created_at) : '—'}</b><span>${t('lastVisit')}</span></div></div>
    ${!ci.covered && strong.length ? `<div class="s" style="color:#fff;font-weight:600">${ICON.eye.replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px;color:#ff3347"')} ${t('tasks')}</div><ul>${strong.slice(0, 3).map(x => `<li>${esc(x.txt)}</li>`).join('')}</ul><div class="s">${esc(improveLine(s))}</div>` : ''}
    ${pitchLine(s) ? `<div class="pitch">${ICON.bag}<span>${esc(pitchLine(s))}</span></div>` : ''}
    ${meta.buyer || meta.phone ? `<div class="s" style="margin-top:6px">${esc(meta.buyer || '')}${meta.phone ? ' · ' + esc(meta.phone) : ''}</div>` : ''}
    <div class="btn-row" style="margin-top:10px">
      <a class="btn sm primary" href="${gUrl(s)}" target="_blank" rel="noopener">${ICON.nav}${t('navigate')}</a>
      <button class="btn sm" type="button" data-act="${inR ? 'unroute' : 'route'}" data-id="${s.id}">${inR ? t('inRoute') : '+ ' + t('addToRoute')}</button>
      <button class="btn sm" type="button" data-act="open" data-id="${s.id}">${t('details')}</button>
      ${ci.covered ? `<button class="btn sm" type="button" data-act="unconfirm" data-id="${s.id}">${ICON.undo}${t('undoShort')}</button>` : ''}
    </div></div>`;
}
let visibleIds = new Set();
function syncMarkers(ids) {
  visibleIds = new Set(ids);
  for (const s of STORES) {
    if (!markers[s.id]) updateMarker(s.id);
    const m = markers[s.id]; if (!m) continue;
    const show = visibleIds.has(s.id);
    if (show && !map.hasLayer(m)) m.addTo(map);
    if (!show && map.hasLayer(m)) map.removeLayer(m);
    if (show) updateMarker(s.id);
  }
  drawHeat();
}
function drawHeat() {
  if (heat) { map.removeLayer(heat); heat = null; }
  if (!state.heat || state.tab === 'route' || !L.heatLayer) return;
  const sz = map.getSize(); if (!sz.x || !sz.y) return;   // map hidden behind another tab
  const pts = [];
  for (const id of visibleIds) { const c = ll(id), s = BYID[id]; if (!c || !s) continue; const w = needScore(s); if (w > 0.05) pts.push([c[0], c[1], w]); }
  heat = L.heatLayer(pts, { radius: 30, blur: 24, maxZoom: 13, max: 1, minOpacity: .25, gradient: { .15: '#3a0006', .35: '#8a000e', .55: '#d4001a', .75: '#ff3b2f', .92: '#ff8a3d', 1: '#ffd36b' } }).addTo(map);
  if (heat && heat._redraw) { const rd = heat._redraw; heat._redraw = function () { const z = this._map && this._map.getSize(); if (z && z.x && z.y) rd.call(this); }; }
}
const drawHeatSoon = debounce(drawHeat, 600);
const zonesSoon = debounce(() => { if (state.tab === 'map') { drawZones(); renderRegions(); } }, 1500);
function fitStores(ids) {
  const pts = (ids || [...visibleIds]).map(ll).filter(Boolean);
  if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(.08), { maxZoom: 15, animate: true });
  else map.setView(CENTER, 10);
}
function moveMap(where) {
  const el = $('#map'), host = where === 'route' ? $('#routeMapHome') : $('#mapHome');
  if (el.parentElement !== host) host.prepend(el);
  setTimeout(() => map.invalidateSize(), 30);
}
function drawRouteLayer(R) {
  routeLayer.clearLayers();
  if (!R) return;
  const pts = [];
  if (R.origin) pts.push(R.origin.c);
  R.order.forEach(id => pts.push(ll(id)));
  if (pts.length > 1) {
    L.polyline(pts, { color: '#000', weight: 8, opacity: .5 }).addTo(routeLayer);
    L.polyline(pts, { color: '#ff3347', weight: 4, opacity: .95, dashArray: '2 9', lineCap: 'round' }).addTo(routeLayer);
  }
  if (state.tab !== 'route') return;
  R.done.forEach(id => { const c = ll(id); if (c) L.marker(c, { icon: L.divIcon({ className: '', html: `<div class="stopnum done">${ICON.check}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] }) }).on('click', () => openStore(id)).addTo(routeLayer); });
  R.order.forEach((id, i) => {
    const c = ll(id); if (!c) return;
    const nx = i === 0;
    L.marker(c, { zIndexOffset: nx ? 1000 : 500 - i, icon: L.divIcon({ className: '', html: `<div class="stopnum${nx ? ' next' : ''}">${i + 1}</div>`, iconSize: nx ? [34, 34] : [28, 28], iconAnchor: nx ? [17, 17] : [14, 14] }) })
      .on('click', () => openStore(id)).addTo(routeLayer);
  });
}
function locate(cb) {
  if (!navigator.geolocation) { toast(t('gpsDenied')); cb && cb(false); return; }
  navigator.geolocation.getCurrentPosition(p => {
    state.gps = { lat: p.coords.latitude, lng: p.coords.longitude, t: Date.now() };
    if (meMarker) meMarker.setLatLng([state.gps.lat, state.gps.lng]);
    else meMarker = L.marker([state.gps.lat, state.gps.lng], { icon: L.divIcon({ className: '', html: '<div class="me-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), zIndexOffset: 2000 }).addTo(map);
    cb && cb(true);
  }, () => { toast(t('gpsDenied')); cb && cb(false); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 });
}

/* =========================================================
   RENDER
   ========================================================= */
const tierBadge = s => `<span class="badge ${s.pr}">${t(s.pr)}</span>`;
function ago(iso) {
  const m = (Date.now() - new Date(iso).getTime()) / 60000;
  if (m < 1) return t('justNow'); if (m < 60) return t('minAgo', { n: Math.round(m) });
  if (m < 1440) return t('hAgo', { n: Math.round(m / 60) }); return t('dAgo', { n: Math.round(m / 1440) });
}
const fmtDate = d => d.toLocaleDateString(state.lang === 'es' ? 'es-US' : 'en-US', { month: 'short', day: 'numeric' });

function filtered() {
  const f = state.filters, q = f.q.trim().toLowerCase();
  let arr = VIEW().filter(s => {
    if (f.city && s.c !== f.city) return false;
    if (f.region && regionOf(s) !== f.region) return false;
    if (f.type) { const ch = chainOf(s); if (f.type.startsWith('chain:') ? ch.name !== f.type.slice(6) : ch.type !== f.type) return false; }
    if (f.pri.size && !f.pri.has(s.pr)) return false;
    if (f.more.has('check') && !needsCheck(s)) return false;
    if (f.more.has('top') && !(RANK[s.id] <= TOP_N)) return false;
    if (f.more.has('big') && !isBig(s)) return false;
    if (f.more.has('winback') && s.st !== 'winback') return false;
    if (f.more.has('pending') && coverInfo(s.id).covered) return false;
    if (f.more.has('done') && !coverInfo(s.id).covered) return false;
    if (q && !(s.n + ' ' + s.a + ' ' + s.c + ' ' + s.p.map(p => p[0]).join(' ')).toLowerCase().includes(q)) return false;
    return true;
  });
  const o = state.gps ? [state.gps.lat, state.gps.lng] : null;
  const k = f.sort;
  arr.sort((a, b) => k === 'name' ? a.n.localeCompare(b.n) : k === 'r' ? b.r - a.r || b.y - a.y : k === 'dist' && o ? (ll(a.id) ? hav(o, ll(a.id)) : 1e9) - (ll(b.id) ? hav(o, ll(b.id)) : 1e9) : b.y - a.y);
  return arr;
}
function rowHtml(s, opts = {}) {
  const ci = coverInfo(s.id), rk = RANK[s.id], inR = state.route.ids.includes(s.id);
  const ic = (isBig(s) ? `<span class="logo-chip" title="${esc(chainOf(s).name)}">${logoImg(chainOf(s).name)}</span>` : '') + (needsCheck(s) ? `<span class="mini-ic eye">${ICON.eye}</span>` : '') + (ci.covered ? `<span class="mini-ic done">${ICON.check}</span>` : '');
  const sub = opts.sub ?? `${esc(s.c)} · ${t(s.st)}${ci.last ? ' · ' + ago(ci.last.created_at) : ''}`;
  return `<div class="row${state.sel === s.id ? ' sel' : ''}" role="listitem" data-open="${s.id}">
    <span class="row-lead"><span class="dot" style="background:var(--${ci.covered ? 'ok' : s.pr})"></span>${rk && rk <= TOP_N ? `<span class="lead-money" title="${t('rank', { n: rk })}">$</span>` : ''}</span>
    <div><div class="t"><span style="overflow:hidden;text-overflow:ellipsis">${esc(s.n)}</span><span class="ic">${ic}</span></div><div class="s">${sub}</div></div>
    <div class="v">${fmtC(opts.val ?? s.y)}<small>${opts.valL ?? t('store2026')}</small></div>
    <span class="row-acts">${opts.noLog ? '' : `<button type="button" class="logbtn${ci.covered ? ' on' : ''}" data-act="visit" data-id="${s.id}" aria-label="${t('logHere')}" title="${t('logHere')}">${ICON.check}</button>`}${opts.noAdd ? '' : `<button type="button" class="addbtn${inR ? ' on' : ''}" data-route="${s.id}" aria-label="${t('addToRoute')}">${inR ? ICON.check : ICON.plus}</button>`}</span>
  </div>`;
}
function renderFilters() {
  const cities = [...new Set(VIEW().map(s => s.c))].sort();
  $('#fCity').innerHTML = `<option value="">${t('allCities')}</option>` + cities.map(c => `<option${c === state.filters.city ? ' selected' : ''}>${esc(c)}</option>`).join('');
  $('#fSort').value = state.filters.sort;
  const V = VIEW(), cnt = fn => V.filter(fn).length, opt = (v, l) => `<option value="${esc(v)}"${state.filters.type === v ? ' selected' : ''}>${esc(l)}</option>`;
  const chains = CHAINS.filter(c => c[2] === 'big').map(c => [c[0], cnt(s => chainOf(s).name === c[0])]).filter(c => c[1]).sort((a, b) => b[1] - a[1]);
  const convs = CHAINS.filter(c => c[2] === 'conv').map(c => [c[0], cnt(s => chainOf(s).name === c[0])]).filter(c => c[1]).sort((a, b) => b[1] - a[1]);
  $('#fType').innerHTML = opt('', t('allTypes')) + `<optgroup label="${esc(t('bigChains'))}">` + opt('big', t('allBig') + ' (' + cnt(isBig) + ')') + chains.map(([n, c]) => opt('chain:' + n, n + ' (' + c + ')')).join('') + '</optgroup>'
    + `<optgroup label="${esc(t('convChains'))}">` + opt('conv', t('allConv') + ' (' + cnt(s => chainOf(s).type === 'conv') + ')') + convs.map(([n, c]) => opt('chain:' + n, n + ' (' + c + ')')).join('') + '</optgroup>'
    + opt('ind', t('independent') + ' (' + cnt(s => chainOf(s).type === 'ind') + ')');
  $('#fPri').innerHTML = TIERS.map(k => `<button type="button" class="chip${state.filters.pri.has(k) ? ' on' : ''}" data-pri="${k}"><span class="d" style="background:var(--${k})"></span>${t(k)} <b>${VIEW().filter(s => s.pr === k).length}</b></button>`).join('');
  const more = [['big', t('bigChains')], ['check', t('needsCheck')], ['top', '$ ' + t('bigSpender')], ['winback', t('winback')], ['pending', t('pending')], ['done', t('confirmed')]];
  $('#fMore').innerHTML = more.map(([k, l]) => `<button type="button" class="chip${state.filters.more.has(k) ? ' on' : ''}" data-more="${k}">${esc(l)}</button>`).join('');
}
function renderList() {
  const arr = filtered();
  $('#listCount').textContent = t('nStores', { n: arr.length }) + ' · ' + t('nCases', { n: fmtC(arr.reduce((a, s) => a + s.y, 0)) });
  $('#storeList').innerHTML = arr.length ? arr.map(s => rowHtml(s)).join('') : `<div class="empty-st">—</div>`;
  if (map) { syncMarkers(arr.map(s => s.id)); drawZones(); }
  renderRegions();
  return arr;
}
function renderCounty() {
  const html = `<button type="button" class="chip${!state.county ? ' on' : ''}" data-county="">${t('allCounties')} <b>${STORES.length}</b></button>` +
    COUNTIES.map(c => `<button type="button" class="chip${state.county === c.k ? ' on' : ''}" data-county="${c.k}">${esc(c.n)} <b>${STORES.filter(s => s.k === c.k).length}</b></button>`).join('');
  $$('.county-chips').forEach(el => { el.innerHTML = html; });
}
function setCounty(k) {
  state.county = k; ls.set('county', k);
  state.filters.city = ''; state.filters.region = '';
  renderCounty(); renderFilters(); refresh(); if (state.tab === 'priority') renderPriority(); if (state.tab === 'chains') renderChains(); if (state.tab === 'revenue') renderRevenue();
  if (state.tab === 'map') fitStores(VIEW().map(s => s.id));
}
function renderRegions() {
  const stats = k => { const arr = VIEW().filter(s => regionOf(s) === k); return { arr, check: arr.filter(needsCheck).length, pend: arr.filter(s => !coverInfo(s.id).covered).length }; };
  $('#regionBar').innerHTML = `<button type="button" class="rchip${!state.filters.region ? ' on' : ''}" data-region=""><i style="--rc:#fff;background:linear-gradient(135deg,#4aa3ff,#ff3347,#22d3a6)"></i>${t('allRegions')}</button>` +
    viewRegions().map(r => { const st = stats(r.k); return `<button type="button" class="rchip${state.filters.region === r.k ? ' on' : ''}" data-region="${r.k}" style="--rc:${r.c}"><i></i>${esc(regName(r.k))}<span class="ct">${st.arr.length}${st.check ? ` · <span class="mini-ic eye">${ICON.eye}</span>${st.check}` : ''}</span></button>`; }).join('');
  const rc = $('#regionCard'), k = state.filters.region;
  if (!k) { rc.hidden = true; return; }
  const st = stats(k), cases = st.arr.reduce((a, s) => a + s.y, 0);
  rc.hidden = false; rc.style.setProperty('--rc', REG_C[k]);
  rc.innerHTML = `<h3>${esc(regName(k))}<button type="button" class="link" data-region="">${t('allRegions')}</button></h3>
    <div class="rs"><div><b class="num">${st.arr.length}</b><span>${t('regStores')}</span></div><div><b class="num">${st.pend}</b><span>${t('regPending')}</span></div><div><b class="num">${st.check}</b><span>${t('regCheck')}</span></div><div><b class="num">${fmtN(cases)}</b><span>${t('regCases')}</span></div></div>
    <button type="button" class="btn primary sm" style="width:100%" data-route-region="${k}">${ICON.nav}${t('routeRegion')}</button>`;
}
let zoneLayer;
function hull(pts) {
  const p = pts.map(c => [c[1], c[0]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return pts;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1)).map(q => [q[1], q[0]]);
}
function padHull(h, mi) {
  const cx = h.reduce((a, c) => a + c[0], 0) / h.length, cy = h.reduce((a, c) => a + c[1], 0) / h.length;
  const out = [];
  for (const c of h) { const dLat = c[0] - cx, dLng = c[1] - cy, len = Math.hypot(dLat, dLng * .79) || 1e-6, k = (mi / 69) / len; out.push([c[0] + dLat * k, c[1] + dLng * k]); }
  // add rounded corners: densify around each vertex
  return out;
}
function drawZones() {
  if (!zoneLayer) zoneLayer = L.layerGroup().addTo(map);
  zoneLayer.clearLayers();
  if (!state.zones || state.tab !== 'map') return;
  for (const r of viewRegions()) {
    const pts = STORES.filter(s => regionOf(s) === r.k).map(s => ll(s.id)).filter(Boolean);
    if (pts.length < 2) continue;
    let h = hull(pts);
    if (h.length < 3) { const c = h[0]; h = [[c[0] + .01, c[1] - .012], [c[0] + .01, c[1] + .012], [c[0] - .01, c[1] + .012], [c[0] - .01, c[1] - .012]]; }
    const ph = padHull(h, 1.1), sel = state.filters.region === r.k, dim = state.filters.region && !sel;
    const poly = L.polygon(ph, { color: r.c, weight: sel ? 3 : 2, opacity: dim ? .25 : .9, dashArray: sel ? null : '6 6', fillColor: r.c, fillOpacity: sel ? .16 : dim ? .03 : .11, smoothFactor: 1.5, interactive: true, bubblingMouseEvents: false })
      .on('click', e => { if (placing) { map.fire('click', e); return; } selectRegion(r.k); }).addTo(zoneLayer);
    const cen = poly.getBounds().getCenter();
    const lowZ = !sel && (map.getZoom() < 10 || (map.getZoom() < 11 && r.k.startsWith('stk')));
    if (!dim && !lowZ) L.tooltip({ permanent: true, direction: 'center', className: 'region-label', interactive: false }).setLatLng([poly.getBounds().getNorth(), cen.lng]).setContent(esc(regName(r.k))).addTo(zoneLayer);
  }
  zoneLayer.eachLayer(l => l.bringToBack && l.bringToBack());
}
function selectRegion(k) {
  state.filters.region = state.filters.region === k ? '' : k;
  renderRegions(); renderList(); drawZones();
  const ids = filtered().map(s => s.id);
  fitStores(ids.length ? ids : null);
}
function renderLegend() {
  const lg = $('#legend');
  if (lg.dataset.init !== '1') { lg.dataset.init = '1'; if (ls.get('legendMin', window.innerWidth < 1024)) lg.classList.add('min'); }
  lg.innerHTML = `<div class="legend-top"><button type="button" class="legend-btn" id="legendBtn" aria-expanded="${!lg.classList.contains('min')}"><span class="heat-sw"></span>${t('legend')}</button><button type="button" class="legend-x" id="legendX" aria-label="${t('hide')}">${ICON.x}</button></div>
    <div class="li"><span class="heat-sw"></span><span>${t('legendHeat')}</span></div>
    <div class="li"><span class="mini-ic store">${ICON.store}</span><span>${t('legendChain')}</span></div>
    <div class="li"><span class="mini-ic money">$</span><span>${t('legendTop')}</span></div>
    <div class="li"><span class="mini-ic eye">${ICON.eye}</span><span>${t('legendEye')}</span></div>
    <div class="li"><span class="mini-ic done">${ICON.check}</span><span>${t('legendDone', { d: cycleDays() })}</span></div>
    <div class="li"><span class="dots">${TIERS.map(k => `<i style="background:var(--${k})"></i>`).join('')}</span><span>${TIERS.map(k => t(k)).join(' · ')}</span></div>`;
}

/* ---------- sound effects: real recorded UI sounds from SND (snd.dev, Dentsu), files in sounds/. No generated tones are played.
   Optional: drop your own sounds/<name>.mp3 files (chat, chat-boss, chat-bossb, chat-dev, complete, team-complete) to replace any of them. */
const SFX = (() => {
  let ctx = null, master = null, verb = null; const files = {};
  const on = () => ls.get('sound', true);
  function init() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);
    // small room reverb from a decaying noise impulse
    const len = ctx.sampleRate * 1.6, buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    verb = ctx.createConvolver(); verb.buffer = buf; const vg = ctx.createGain(); vg.gain.value = 0.22; verb.connect(vg); vg.connect(master);
    return ctx;
  }
  let preloaded = false;
  const unlock = () => { const c = init(); if (c && c.state === 'suspended') c.resume(); if (c && !preloaded) { preloaded = true; ['chat', 'chat-boss', 'chat-bossb', 'chat-dev', 'complete', 'team-complete', 'alert'].forEach(n => file(n)); } };
  ['pointerdown', 'touchstart', 'keydown'].forEach(ev => window.addEventListener(ev, unlock, { passive: true }));
  // one voice: oscillator (+ optional FM bell partial) through an envelope, dry + reverb
  function tone(f, t0, dur, { type = 'sine', gain = 0.3, attack = 0.005, bell = 0, glide = 0, wet = 1, detune = 0 } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t0); o.detune.value = detune;
    if (glide) o.frequency.exponentialRampToValueAtTime(f * glide, t0 + dur * 0.6);
    if (bell) { const m = ctx.createOscillator(), mg = ctx.createGain(); m.frequency.value = f * 3.5; mg.gain.setValueAtTime(f * bell, t0); mg.gain.exponentialRampToValueAtTime(1, t0 + dur); m.connect(mg); mg.connect(o.frequency); m.start(t0); m.stop(t0 + dur + 0.05); }
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master); if (wet) g.connect(verb);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function sparkle(t0, n = 6, base = 2600) { for (let i = 0; i < n; i++) tone(base * (1 + Math.random() * 0.8), t0 + i * 0.045 + Math.random() * 0.02, 0.18, { gain: 0.05, bell: 0.4 }); }
  const N = m => 440 * Math.pow(2, (m - 69) / 12);   // MIDI note to Hz
  const SYN = {
    // teammate message: soft two-note pop
    chat: t => { tone(N(81), t, 0.14, { gain: 0.22, type: 'sine' }); tone(N(88), t + 0.07, 0.2, { gain: 0.2, type: 'sine' }); },
    // Jesse (yellow BOSS): bright golden bell arpeggio with sparkle
    'chat-boss': t => { [76, 80, 83, 88].forEach((m, i) => tone(N(m), t + i * 0.06, 0.55, { gain: 0.16, bell: 1.2, type: 'sine' })); sparkle(t + 0.22, 5, 3200); },
    // Genesis (blue BOSS/JEFA): airy glass chime, major-7th shimmer
    'chat-bossb': t => { [79, 83, 86, 90].forEach((m, i) => tone(N(m), t + i * 0.07, 0.7, { gain: 0.14, bell: 0.7, type: 'triangle', detune: i % 2 ? 6 : -6 })); tone(N(95), t + 0.3, 0.9, { gain: 0.05, type: 'sine' }); },
    // Juan (red DEV): digital double-blip and rising sweep
    'chat-dev': t => { tone(N(84), t, 0.07, { gain: 0.13, type: 'square', wet: 0.4 }); tone(N(91), t + 0.08, 0.07, { gain: 0.13, type: 'square', wet: 0.4 }); tone(N(72), t + 0.17, 0.32, { gain: 0.14, type: 'sawtooth', glide: 3, wet: 0.6 }); tone(N(96), t + 0.38, 0.25, { gain: 0.08, bell: 0.6 }); },
    // you completed a visit: achievement fanfare (arpeggio, chord swell, sparkle)
    complete: t => {
      [60, 64, 67, 72].forEach((m, i) => { tone(N(m), t + i * 0.085, 0.35, { gain: 0.2, type: 'triangle' }); tone(N(m + 12), t + i * 0.085, 0.3, { gain: 0.07, bell: 0.8 }); });
      const c = t + 0.38;[72, 76, 79, 84].forEach((m, i) => tone(N(m), c, 1.3, { gain: 0.11, type: i % 2 ? 'triangle' : 'sine', attack: 0.02, detune: i * 3 - 4 }));
      tone(N(48), c, 1.1, { gain: 0.14, type: 'sine', attack: 0.01 });
      sparkle(c + 0.05, 9, 2400);
    },
    alert: t => { tone(N(88), t, 0.12, { gain: 0.16, type: 'square', wet: 0.4 }); tone(N(83), t + 0.14, 0.18, { gain: 0.16, type: 'square', wet: 0.4 }); },
    // a teammate completed a visit: short bright ding
    'team-complete': t => { tone(N(84), t, 0.45, { gain: 0.12, bell: 1 }); tone(N(91), t + 0.09, 0.55, { gain: 0.1, bell: 1 }); },
  };
  async function file(name) {
    if (name in files) return files[name];
    files[name] = null;
    setTimeout(() => { if (files[name] === null) delete files[name]; }, 30000);
    try { const r = await fetch(`sounds/${name}.mp3`); if (r.ok && /audio/.test(r.headers.get('content-type') || 'audio')) files[name] = await ctx.decodeAudioData(await r.arrayBuffer()); } catch {}
    return files[name];
  }
  async function play(name) {
    if (!on() || !init()) return;
    if (ctx.state === 'suspended') { try { await ctx.resume(); } catch { return; } }
    const buf = await file(name);
    if (buf) { const src = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = 0.9; src.buffer = buf; src.connect(g); g.connect(master); src.start(); return; }
    // only real recorded SND files are played; if a file can't load (rare), stay silent instead of playing a generated tone
  }
  return { play, on };
})();

function celebrate(info) {   // casino "jackpot": canvas particle system (coin fountain + coin rain with 3D flip, confetti ribbons, glitter), shockwave, gold banner
  info = info || {};
  document.querySelector('.jackpot')?.remove();
  try { navigator.vibrate && navigator.vibrate([20, 30, 20, 30, 20, 60, 90]); } catch {}
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const box = document.createElement('div'); box.className = 'jackpot' + (reduce ? ' calm' : '');
  const stars = info.stars ? `<span class="jp-chip jp-stars">${'★'.repeat(info.stars)}<i>${'★'.repeat(5 - info.stars)}</i></span>` : '';
  const cases = info.cases ? `<span class="jp-chip">+<b class="jp-count" data-to="${+info.cases}">0</b> ${t('casesWord')}</span>` : '';
  box.innerHTML = `<div class="jp-flash"></div><div class="jp-rays"></div><div class="jp-rays jp-rays2"></div><canvas class="jp-cv"></canvas>
    <div class="jp-center">
      <div class="jp-ring"></div><div class="jp-ring jp-ring2"></div>
      <div class="jp-badge"><div class="jp-coin-big"><div class="jp-shine"></div><span>${ICON.check}</span></div></div>
      <div class="jp-title" data-text="${esc(t('jpTitle'))}">${esc(t('jpTitle'))}</div>
      ${info.store ? `<div class="jp-store">${esc(info.store)}</div>` : ''}
      ${stars || cases ? `<div class="jp-chips">${cases}${stars}</div>` : ''}
    </div>`;
  document.body.appendChild(box);
  const DUR = reduce ? 1500 : 3200;
  let raf = 0;
  const close = () => { if (box.classList.contains('out')) return; box.classList.add('out'); setTimeout(() => { cancelAnimationFrame(raf); box.remove(); }, 500); };
  box.addEventListener('click', close);
  setTimeout(close, DUR);
  // count-up on the cases number
  const cnt = box.querySelector('.jp-count');
  if (cnt) { const to = +cnt.dataset.to, t0 = performance.now() + 550; const step = now => { const k = Math.min(1, Math.max(0, (now - t0) / 700)); cnt.textContent = fmtC(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1 && box.isConnected) requestAnimationFrame(step); }; requestAnimationFrame(step); }
  if (reduce) return;
  // ---- particles
  const cv = box.querySelector('.jp-cv'), ctx = cv.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let W = 0, H = 0;
  const size = () => { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  size();
  // pre-rendered coin face (metallic gradient, rim, engraved $, highlight)
  const CR = 22, SZ = CR * 2 + 2;
  const drawCoin = (shade) => {   // metallic gradient, rim, engraved $, highlight; shade darkens it as it turns edge-on
    const cvs = document.createElement('canvas'); cvs.width = cvs.height = Math.ceil(SZ * dpr); const g = cvs.getContext('2d'); g.scale(dpr, dpr); const c = CR + 1;
    const mix = (hex) => { const n = parseInt(hex.slice(1), 16), f = shade; return `rgb(${Math.round((n >> 16) * f)},${Math.round(((n >> 8) & 255) * f)},${Math.round((n & 255) * f)})`; };
    const gr = g.createRadialGradient(c - 7, c - 8, 2, c, c, CR); gr.addColorStop(0, mix('#fff8d0')); gr.addColorStop(.35, mix('#ffd447')); gr.addColorStop(.75, mix('#e09e00')); gr.addColorStop(1, mix('#9c6400'));
    g.fillStyle = gr; g.beginPath(); g.arc(c, c, CR, 0, 7); g.fill();
    g.lineWidth = 2.2; g.strokeStyle = mix('#b87800'); g.beginPath(); g.arc(c, c, CR - 4, 0, 7); g.stroke();
    g.lineWidth = 1; g.strokeStyle = `rgba(255,248,210,${.8 * shade})`; g.beginPath(); g.arc(c, c, CR - 1, Math.PI * 1.05, Math.PI * 1.7); g.stroke();
    g.font = `900 ${CR * 1.05}px Inter, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = `rgba(255,240,180,${.55 * shade})`; g.fillText('$', c + .8, c + 1.6); g.fillStyle = mix('#8a5600'); g.fillText('$', c, c + .8);
    return cvs;
  };
  const COINS = [.55, .66, .77, .88, 1].map(drawCoin);
  const R = (a, b) => a + Math.random() * (b - a);
  const cx = () => W / 2, cy = () => Math.min(H * .44, H / 2 - 40);
  const P = [];
  // coin fountain from the badge (payout), then coin rain from the top
  for (let i = 0; i < 26; i++) P.push({ k: 'coin', x: cx() + R(-20, 20), y: cy(), vx: R(-340, 340), vy: R(-980, -560), s: R(.55, 1.05), ph: R(0, 6.28), sp: R(9, 18), rot: R(-.4, .4), t0: R(0, .25) });
  for (let i = 0; i < 34; i++) P.push({ k: 'coin', x: R(0, W), y: R(-260, -40), vx: R(-40, 40), vy: R(60, 220), s: R(.45, .95), ph: R(0, 6.28), sp: R(7, 15), rot: R(-.4, .4), t0: R(.25, 1.3) });
  // confetti ribbons: burst from badge + two side cannons
  const CC = ['#ffd23f', '#ff3347', '#3ddc84', '#ffffff', '#ffb020', '#2fb6ff'];
  for (let i = 0; i < 90; i++) { const a = R(0, 6.28), v = R(320, 820); P.push({ k: 'conf', x: cx(), y: cy(), vx: Math.cos(a) * v, vy: Math.sin(a) * v - 200, w: R(6, 11), h: R(10, 18), c: CC[i % CC.length], rot: R(0, 6.28), vr: R(-10, 10), wob: R(0, 6.28), ws: R(6, 12), t0: R(0, .08) }); }
  for (const side of [0, 1]) for (let i = 0; i < 45; i++) P.push({ k: 'conf', x: side ? W + 10 : -10, y: H * R(.55, .8), vx: (side ? -1 : 1) * R(380, 900), vy: R(-1050, -650), w: R(6, 10), h: R(10, 16), c: CC[i % CC.length], rot: R(0, 6.28), vr: R(-12, 12), wob: R(0, 6.28), ws: R(6, 12), t0: R(.12, .3) });
  // glitter
  for (let i = 0; i < 60; i++) P.push({ k: 'glit', x: cx() + R(-W * .45, W * .45), y: cy() + R(-H * .35, H * .35), r: R(.8, 2.4), ph: R(0, 6.28), sp: R(4, 9), t0: R(.1, 1.6), life: R(.6, 1.4) });
  let last = performance.now(); const T0 = last;
  const frame = now => {
    const dt = Math.min(.033, (now - last) / 1000); last = now; const el = (now - T0) / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    for (const p of P) {
      if (el < p.t0) continue;
      if (p.k === 'coin') {
        p.vy += 1500 * dt; p.vx *= .995; p.x += p.vx * dt; p.y += p.vy * dt; p.ph += p.sp * dt;
        if (p.y > H + 60) continue;
        const sx = Math.abs(Math.cos(p.ph)), img = COINS[Math.min(4, Math.floor(sx * 5))];
        const c = Math.cos(p.rot), sn = Math.sin(p.rot), kx = Math.max(.08, sx) * p.s, ky = p.s;
        ctx.setTransform(dpr * c * kx, dpr * sn * kx, -dpr * sn * ky, dpr * c * ky, dpr * p.x, dpr * p.y);
        ctx.drawImage(img, -CR - 1, -CR - 1, SZ, SZ);
      } else if (p.k === 'conf') {
        p.vy += 900 * dt; p.vx *= Math.pow(.18, dt); p.vy *= Math.pow(.35, dt); p.vy = Math.min(p.vy, 260);
        p.wob += p.ws * dt; p.rot += p.vr * dt; p.x += (p.vx + Math.sin(p.wob) * 40) * dt; p.y += p.vy * dt;
        if (p.y > H + 30) continue;
        const c = Math.cos(p.rot), sn = Math.sin(p.rot), ky = Math.cos(p.wob);
        ctx.setTransform(dpr * c, dpr * sn, -dpr * sn * ky, dpr * c * ky, dpr * p.x, dpr * p.y);
        ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      } else {
        const a = el - p.t0; if (a > p.life) continue;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const k = Math.sin(Math.PI * a / p.life), tw = .5 + .5 * Math.sin(p.ph + a * p.sp * 6);
        ctx.globalAlpha = k * tw; ctx.fillStyle = '#fff6cf';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
        ctx.fillRect(p.x - p.r * 3, p.y - .5, p.r * 6, 1); ctx.fillRect(p.x - .5, p.y - p.r * 3, 1, p.r * 6);
        ctx.globalAlpha = 1;
      }
    }
    if (box.isConnected) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
}

/* ---------- expired product value loss. Cases are valued at the case price; single items at case price / units per case. */
function packOf(p) { const v = +(state.settings.packs || {})[p]; if (v > 0) return v; const m = String(p).match(/\((\d+)\s*x/i); return m ? +m[1] : null; }
function expValue(m) {
  let val = 0, priced = true, units = 0;
  for (const [p, n] of Object.entries(m.expired || {})) {
    units += n; const pr = priceOf(p);
    if (pr == null) { priced = false; continue; }
    if (m.expUnit === 'item') { const pk = packOf(p); if (!pk) { priced = false; continue; } val += n * pr / pk; } else val += n * pr;
  }
  return { val, priced, units };
}
/* ---------- admin tab (bosses and dev) */
const admPeriodStart = () => wkState.per === 'all' ? 0 : wkState.per === 'today' ? new Date(new Date().toDateString()).getTime() : Date.now() - +wkState.per * DAY;
const inPeriod = v => new Date(v.created_at).getTime() >= admPeriodStart();
function placements() {   // first time a product went into a store (from sales or swaps logged in the app)
  const seen = {}, out = [];
  const vis = state.visits.slice().sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const v of vis) {
    const s = BYID[v.store_id], m = actOf(v); if (!s || !m) continue;
    const have = seen[s.id] || (seen[s.id] = new Set(s.p.filter(p => p[1] > 0 || p[2] > 0).map(p => p[0])));
    const brought = Object.assign({}, m.swapIn || {}); for (const [p, n] of Object.entries(m.items || {})) brought[p] = (brought[p] || 0) + n;
    for (const [p, n] of Object.entries(brought)) { if (n > 0 && !have.has(p)) { out.push({ v, s, p, n, swap: !!(m.swapIn && m.swapIn[p]) }); have.add(p); } }
  }
  return out.reverse();
}
function renderAdminNav() {
  const ok = canAdmin(), b = $('#adminTab'); if (b) b.hidden = !ok;
  const n = ok ? unsureOpen().length + fbOpen().length + mkPending().length + gpsPending().length : 0, bd = $('#adminBadge'); if (bd) { bd.hidden = !n; bd.textContent = n; }
  if (!ok && state.tab === 'admin') go('team');
}
function renderAdmin() {
  if (!canAdmin()) return;
  renderAdminNav();
  const per = [['today', t('wkToday')], ['7', t('days', { n: 7 })], ['30', t('days', { n: 30 })], ['all', t('wkAll')]];
  $('#admPer').innerHTML = per.map(([k, l]) => `<button type="button" class="chip${wkState.per === k ? ' on' : ''}" data-admper="${k}">${esc(l)}</button>`).join('') + (histFrom ? `<button type="button" class="chip hist-chip" data-hist="90">${ICON.undo}${t('histMore')}</button>` : '');
  const hn = $('#admHist'); if (hn) hn.textContent = histLabel();
  const V = state.visits.filter(v => inPeriod(v) && BYID[v.store_id]);
  let cases = 0, amt = 0, priced = true, expC = 0, expI = 0, loss = 0, lossPriced = true;
  const byKind = {};
  V.forEach(v => { const k = kindOf(v), m = actOf(v); byKind[k] = (byKind[k] || 0) + 1;
    if (m?.items) for (const [p, n] of Object.entries(m.items)) { cases += n; const pr = linePrice(m, p); if (pr == null) priced = false; else amt += n * pr; }
    if (m?.expired) { const ev = expValue(m); if (m.expUnit === 'item') expI += ev.units; else expC += ev.units; loss += ev.val; if (!ev.priced) lossPriced = false; } });
  const pl = placements().filter(x => inPeriod(x.v)), uq = unsureOpen();
  const K = (v, l, cls = '', sub = '') => `<div class="${cls}"><b class="num">${v}</b><span>${l}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
  $('#admKpis').innerHTML = K(V.length, t('wkVisits')) + K(fmtC(cases), t('wkCases'), '', amt ? fmtMoney2(amt) + (priced ? '' : '+') : cases ? t('admNoPrice') : '')
    + K(fmtC(expC) + (expI ? ` <i>+${fmtC(expI)} ${t('itemsWord')}</i>` : ''), t('admExpired'), expC || expI ? 'hot' : '', loss ? '−' + fmtMoney2(loss) + (lossPriced ? '' : '+') : expC || expI ? t('admNoPrice') : '')
    + K(pl.length, t('admNew'), 'good') + K((byKind.checkin || 0) + (byKind.lead || 0), t('admChecks'), '', `${byKind.checkin || 0} ${t('kCheckin').toLowerCase()} · ${byKind.lead || 0} ${t('kLead').toLowerCase()}`)
    + K(byKind.swap || 0, t('kSwap')) + K(uq.length, t('kUnsureShort'), uq.length ? 'hot' : '')
    + (() => { const r = V.map(v => actOf(v)?.rating).filter(Boolean), a = r.length ? r.reduce((x, y) => x + y, 0) / r.length : 0, lo = fbOpen().length; return K(r.length ? a.toFixed(1) + '★' : '—', t('fbAvgK'), lo ? 'hot' : r.length ? 'good' : '', lo ? t('fbOpenK', { n: lo }) : r.length ? t('fbCount', { n: r.length }) : ''); })();
  renderMistakes(); renderGps(); renderPulse(); renderLive(); renderRecap(); renderBoard(V); renderFeedback(V); renderPhotos(V); renderUnsure(); renderSales(V); renderQb(); renderPrices(); renderAdmSettings(); renderExpired(V); renderPlacements(pl); renderChecks(V); renderWork(); renderPacks();
}
/* ---------- admin live pulse: animated income chart, growth vs previous period, product mix */
let pulseSig = '';
function countUp(el, to, fmt, ms = 900) {
  if (!el) return; const from = +el.dataset.v || 0; el.dataset.v = to;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), ease = x => 1 - Math.pow(1 - x, 3);
  const step = now => { const k = Math.min(1, (now - t0) / ms); el.textContent = fmt(from + (to - from) * ease(k)); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function renderPulse() {
  const el = $('#pulseCard'); if (!el) return;
  const all = salesLines(state.visits.filter(v => BYID[v.store_id]));
  const priced = all.some(x => x.amt != null), val = x => priced ? (x.amt || 0) : x.n;
  const fmtV = n => priced ? fmtMoney2(n).replace(/\.\d\d$/, '') : fmtC(Math.round(n)) + ' ' + t('casesWord');
  const dayMs = DAY, today0 = new Date(new Date().toDateString()).getTime();
  const first = all.length ? Math.min(...all.map(x => new Date(new Date(x.v.created_at).toDateString()).getTime())) : today0;
  const nDays = wkState.per === 'all' ? Math.max(7, Math.round((today0 - first) / dayMs) + 1) : wkState.per === 'today' ? 7 : +wkState.per;
  const start = today0 - (nDays - 1) * dayMs, prevStart = start - nDays * dayMs;
  const days = Array.from({ length: nDays }, (_, i) => ({ t: start + i * dayMs, v: 0, c: 0 }));
  let prev = 0; const prod = {};
  all.forEach(x => { const d = new Date(new Date(x.v.created_at).toDateString()).getTime();
    if (d >= start) { const b = days[Math.round((d - start) / dayMs)]; if (b) { b.v += val(x); b.c += x.n; } prod[x.p] = (prod[x.p] || 0) + val(x); }
    else if (d >= prevStart) prev += val(x); });
  let run = 0; const cum = days.map(d => (run += d.v));
  const total = run, todayV = days[days.length - 1].v, growth = prev ? (total - prev) / prev : null;

  // forecast: month-to-date, projected month and year at the current pace, goal progress
  const now = new Date(), mStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime(), dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(), dayN = now.getDate();
  let mtd = 0, last30 = 0; const stores = {};
  all.forEach(x => { const ts = new Date(x.v.created_at).getTime(); if (ts >= mStart) mtd += val(x); if (ts >= Date.now() - 30 * DAY) last30 += val(x); if (ts >= start) stores[x.s.id] = (stores[x.s.id] || 0) + val(x); });
  const projM = dayN ? mtd / dayN * dim : 0, projY = last30 / 30 * 365, goal = +(state.settings.goal || 0);
  const topStore = Object.entries(stores).sort((a, b) => b[1] - a[1])[0], topProd = Object.entries(prod).sort((a, b) => b[1] - a[1])[0];
  const gp = goal ? Math.min(1, mtd / goal) : 0, gpp = goal ? Math.min(1, projM / goal) : 0;
  const sig = [wkState.per, state.lang, total, prev, todayV, Object.keys(prod).length, goal, el.clientWidth > 0].join('|');
  if (sig === pulseSig && el.dataset.ready) return; pulseSig = sig; el.dataset.ready = '1';
  // chart geometry
  const W = Math.max(300, Math.round((el.clientWidth || 680) - 36)), H = innerWidth < 560 ? 180 : 210, pl = 8, pr = 8, pt = 16, pb = 26, max = Math.max(1, ...cum) * 1.12;
  const X = i => pl + (nDays === 1 ? 0 : i / (nDays - 1)) * (W - pl - pr), Y = v => pt + (1 - v / max) * (H - pt - pb);
  const pts = cum.map((v, i) => [X(i), Y(v)]);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const area = line + ` L${X(nDays - 1).toFixed(1)} ${H - pb} L${X(0).toFixed(1)} ${H - pb} Z`;
  const bw = Math.max(2, (W - pl - pr) / nDays * 0.5), bmax = Math.max(1, ...days.map(d => d.v));
  const loc = state.lang === 'es' ? 'es-US' : 'en-US', dl = ts => new Date(ts).toLocaleDateString(loc, { month: 'short', day: 'numeric' });
  const ticks = [0, Math.floor((nDays - 1) / 2), nDays - 1].filter((v, i, a) => a.indexOf(v) === i);
  const P = Object.entries(prod).sort((a, b) => b[1] - a[1]).slice(0, 6), pmax = Math.max(1, ...P.map(x => x[1]));
  const per = { today: t('wkToday'), all: t('wkAll') }[wkState.per] || t('days', { n: wkState.per });
  el.innerHTML = `<div class="pl-head"><div><span class="pl-live"><i></i>${t('plsLive')}</span><h2>${t('plsTitle')}</h2></div><span class="muted">${esc(per)}</span></div>
    <div class="pl-hero">
      <div class="pl-big"><b class="num" id="plTotal">${fmtV(0)}</b><span>${priced ? t('plsIncome') : t('plsCases')}</span></div>
      <div class="pl-stat ${growth == null ? '' : growth >= 0 ? 'up' : 'down'}"><b class="num">${growth == null ? '—' : (growth >= 0 ? '▲ ' : '▼ ') + Math.abs(Math.round(growth * 100)) + '%'}</b><span>${t('plsVsPrev')}${prev ? ' · ' + fmtV(prev) : ''}</span></div>
      <div class="pl-stat"><b class="num" id="plToday">${fmtV(0)}</b><span>${t('wkToday')}</span></div>
    </div>
    <div class="pl-fc">
      <div class="pl-goal"><div class="pl-goal-h"><span>${t('plsMonth', { m: (m => m[0].toUpperCase() + m.slice(1))(now.toLocaleDateString(state.lang === 'es' ? 'es-US' : 'en-US', { month: 'long' })) })}</span><button type="button" class="pl-goal-btn" id="plGoalBtn">${goal ? t('plsGoalIs', { g: fmtV(goal) }) : t('plsSetGoal')}</button></div>
        <div class="pl-gbar"><i class="pl-gproj" style="--w:${(goal ? gpp : Math.min(1, projM ? mtd / projM : 0)) * 100}%"></i><i class="pl-gnow" style="--w:${(goal ? gp : (projM ? mtd / projM : 0)) * 100}%"></i></div>
        <div class="pl-gnums"><span><b>${fmtV(mtd)}</b> ${t('plsSoFar')}</span><span>${t('plsProjected')} <b>${fmtV(projM)}</b>${goal ? ` · ${Math.round(projM / goal * 100)}% ${t('plsOfGoal')}` : ''}</span></div></div>
      <div class="pl-fgrid">
        <div><span>${t('plsYear')}</span><b class="num">${fmtV(projY)}</b><small>${t('plsYearSub')}</small></div>
        <div><span>${t('plsTopProd')}</span><b>${topProd ? esc(skuName(topProd[0])) : '—'}</b><small>${topProd ? fmtV(topProd[1]) : ''}</small></div>
        <div><span>${t('plsTopStore')}</span><b>${topStore ? esc(BYID[topStore[0]].n) : '—'}</b><small>${topStore ? fmtV(topStore[1]) + ' · ' + esc(BYID[topStore[0]].c) : ''}</small></div>
      </div>
      <p class="hint pl-fnote">${t('plsFcNote')}</p>
    </div>
    ${total ? `<div class="pl-chart"><svg viewBox="0 0 ${W} ${H}" style="height:auto;aspect-ratio:${W}/${H}" role="img" aria-label="${t('plsTitle')}">
      <defs><linearGradient id="plg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f5c542" stop-opacity=".32"/><stop offset="1" stop-color="#f5c542" stop-opacity="0"/></linearGradient></defs>
      ${[.25, .5, .75].map(f => `<line x1="${pl}" x2="${W - pr}" y1="${(pt + f * (H - pt - pb)).toFixed(1)}" y2="${(pt + f * (H - pt - pb)).toFixed(1)}" class="pl-grid"/>`).join('')}
      <line x1="${pl}" x2="${W - pr}" y1="${H - pb}" y2="${H - pb}" class="pl-axis"/>
      ${days.map((d, i) => d.v ? `<rect class="pl-bar" x="${(X(i) - bw / 2).toFixed(1)}" y="${(H - pb - d.v / bmax * (H - pt - pb) * 0.35).toFixed(1)}" width="${bw.toFixed(1)}" height="${(d.v / bmax * (H - pt - pb) * 0.35).toFixed(1)}" rx="2" style="animation-delay:${(i / nDays * 0.8).toFixed(2)}s"/>` : '').join('')}
      <path d="${area}" fill="url(#plg)" class="pl-area"/>
      <path d="${line}" class="pl-line" pathLength="1"/>
      <circle cx="${pts[pts.length - 1][0].toFixed(1)}" cy="${pts[pts.length - 1][1].toFixed(1)}" r="5" class="pl-dot"/>
      <line class="pl-cross" id="plCross" y1="${pt}" y2="${H - pb}" x1="0" x2="0" style="display:none"/>
      ${ticks.map(i => `<text x="${X(i).toFixed(1)}" y="${H - 8}" class="pl-tick" text-anchor="${i === 0 ? 'start' : i === nDays - 1 ? 'end' : 'middle'}">${dl(days[i].t)}</text>`).join('')}
    </svg><div class="pl-tip" id="plTip" hidden></div></div>
    <div class="pl-legend"><span><i class="lg-line"></i>${t('plsRunning')}</span><span><i class="lg-bar"></i>${t('plsDaily')}</span></div>`
    : `<div class="empty-st">${t('slEmpty')}</div>`}
    ${P.length ? `<div class="pl-mix"><div class="sku-group">${t('plsMix')}</div>${P.map(([p, v], i) => `<div class="pl-mrow"><span>${esc(skuName(p))}</span><span class="pl-mbar"><i style="--w:${(v / pmax * 100).toFixed(1)}%;animation-delay:${(0.15 + i * 0.08).toFixed(2)}s"></i></span><b>${fmtV(v)}</b></div>`).join('')}</div>` : ''}
    ${!priced && all.length ? `<p class="hint" style="margin:10px 0 0">${t('plsNoPrice')}</p>` : ''}`;
  countUp($('#plTotal'), total, fmtV, 1100); countUp($('#plToday'), todayV, fmtV, 900);
  $('#plGoalBtn').onclick = () => {
    $('#modalCard').innerHTML = `<h2>${t('plsGoalT')}</h2><p class="hint" style="margin-top:-4px">${t('plsGoalH')}</p><label class="fld">${priced ? t('plsGoalD') : t('plsGoalC')}<input type="number" id="goalIn" min="0" step="100" inputmode="decimal" value="${goal || ''}"></label><div class="btn-row"><button type="button" class="btn ghost" id="gC">${t('cancel')}</button><button type="button" class="btn primary" id="gS" style="flex:1">${t('save')}</button></div>`;
    $('#modal').hidden = false; $('#gC').onclick = () => { $('#modal').hidden = true; };
    $('#gS').onclick = async () => { await api.saveSetting('goal', Math.max(0, +$('#goalIn').value || 0)); $('#modal').hidden = true; pulseSig = ''; renderPulse(); };
  };
  const svg = el.querySelector('svg'); if (!svg) return;
  const tip = $('#plTip'), cross = $('#plCross');
  const move = e => {
    const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * W;
    const i = Math.max(0, Math.min(nDays - 1, Math.round((px - pl) / ((W - pl - pr) / Math.max(1, nDays - 1)))));
    cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.style.display = '';
    tip.hidden = false; tip.innerHTML = `<b>${dl(days[i].t)}</b><div>${t('plsDaily')}: ${fmtV(days[i].v)}${priced && days[i].c ? ` · ${fmtC(days[i].c)} ${t('casesWord')}` : ''}</div><div>${t('plsRunning')}: ${fmtV(cum[i])}</div>`;
    const lx = X(i) / W * r.width; tip.style.left = Math.max(70, Math.min(r.width - 70, lx)) + 'px';
  };
  const out = () => { tip.hidden = true; cross.style.display = 'none'; };
  svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move); svg.addEventListener('pointerleave', out);
}

/* ---------- visit feedback (5 stars). 3 or less = priority (red, pulsing) until a boss acts; every boss step posts to team chat */
const FB_STEPS = ['call', 'visit', 'driver'];
const fbItems = () => state.visits.filter(v => BYID[v.store_id] && actOf(v)?.rating && afterClear('fb', v)).map(v => ({ v, m: actOf(v) })).sort((a, b) => b.v.created_at.localeCompare(a.v.created_at));
const fbOpen = () => fbItems().filter(x => x.m.rating <= 3 && !(x.m.fbSteps || []).length && x.m.fbStatus !== 'done');
async function postChat(body, extra) {
  const at = new Date().toISOString(), id = 'chat:' + at + ':' + uid().slice(0, 6);
  await api.saveMeta(id, Object.assign({ chat: true, body: body.slice(0, 500), rep: state.user.name || '—', rep_id: state.user.id, at }, extra || {}));
  renderChat();
}
async function fbAct(step, vid) {
  const v = state.visits.find(x => x.id === vid); if (!v || !canAdmin()) return;
  const m = actOf(v) || {}, s = BYID[v.store_id];
  if (step === 'done') { await api.saveMeta('order:' + vid, { fbStatus: 'done' }); renderAdmin(); return; }
  if ((m.fbSteps || []).some(x => x.k === step)) return;
  const steps = (m.fbSteps || []).concat([{ k: step, by: state.user.name || '—', id: state.user.id, at: new Date().toISOString() }]);
  await api.saveMeta('order:' + vid, { fbSteps: steps, fbStatus: 'acted' });
  await postChat(t('fbChat_' + step, { s: s.n, c: s.c, r: v.rep_name || '—' }), { fb: true, fbStars: m.rating, fbStore: s.id, fbStep: step, fbFor: v.rep_id || '', fbText: m.fb || '' });
  SFX.play(myRole() ? 'chat-' + myRole() : 'chat');
  toast(t('fbStepSaved')); renderAdmin();
}
function renderFeedback(V) {
  const el = $('#fbCard'); if (!el) return;
  const all = fbItems(), inP = all.filter(x => inPeriod(x.v)), open = fbOpen();
  const avg = inP.length ? inP.reduce((a, x) => a + x.m.rating, 0) / inP.length : 0;
  const dist = [5, 4, 3, 2, 1].map(n => [n, inP.filter(x => x.m.rating === n).length]);
  const openIds = new Set(open.map(x => x.v.id));
  const list = open.concat(inP.filter(x => !openIds.has(x.v.id))).slice(0, 60);
  const stepTxt = st => `${t('fbStep_' + st.k)} · ${nameHtml(st.by, false, st.id)} · ${ago(st.at)}`;
  el.innerHTML = `<div class="card-h"><h2>${ICON.star}<span>${t('fbTitle')}</span>${open.length ? `<span class="badge winback pulse-badge">${open.length} ${t('fbPriority')}</span>` : ''}</h2>${canAdmin() && all.length ? `<button type="button" class="btn sm ghost" data-clr="fb">${ICON.trash}${t('actClear')}</button>` : ''}</div>${clearedAt('fb') ? `<p class="muted clr-note">${t('clrBy', { r: esc(state.settings.fbCleared.by || '—'), w: ago(state.settings.fbCleared.at) })}</p>` : ''}
    <p class="hint" style="margin-top:-4px">${t('fbLede')}</p>
    ${inP.length ? `<div class="fb-sum"><div class="fb-avg"><b class="num">${avg.toFixed(1)}</b><span class="stars-sm ${avg <= 3 ? 'low' : 'high'}">${'★'.repeat(Math.round(avg))}<i>${'★'.repeat(5 - Math.round(avg))}</i></span><small>${t('fbCount', { n: inP.length })}</small></div>
      <div class="fb-dist">${dist.map(([n, c]) => `<div><span>${n}★</span><i><i class="${n <= 3 ? 'low' : 'high'}" style="--w:${inP.length ? c / inP.length * 100 : 0}%"></i></i><b>${c}</b></div>`).join('')}</div></div>` : ''}
    <div class="fb-list">${list.length ? list.map(({ v, m }) => { const s = BYID[v.store_id], low = m.rating <= 3, pri = openIds.has(v.id), done = m.fbSteps || [], mm = state.meta[s.id] || {};
      return `<div class="fb-item ${low ? 'low' : 'high'}${pri ? ' pri' : ''}">
        <div class="fb-top"><span class="stars-sm ${low ? 'low' : 'high'}">${'★'.repeat(m.rating)}<i>${'★'.repeat(5 - m.rating)}</i></span>${pri ? `<span class="badge winback">${t('fbPriorityOne')}</span>` : low && done.length ? `<span class="badge">${t('fbHandled')}</span>` : ''}<span class="muted" style="margin-left:auto">${ago(v.created_at)}</span></div>
        <div class="fb-store" data-open="${s.id}"><b>${esc(s.n)}</b><span class="muted">${esc(fullAddr(s))}</span></div>
        <div class="fb-by"><span class="fb-lbl">${t('fbBy')}</span> ${v.rep_name && v.rep_name !== '—' ? nameHtml(v.rep_name, true, v.rep_id) : `<b>${t('fbNoName')}</b>`} · <span class="kbadge k-${kindOf(v)}">${esc(outcomeLabel(v))}</span>${v.cases ? ' · ' + fmtC(v.cases) + ' ' + t('casesWord') : ''}</div>
        ${photoStrip(v)}
        ${m.fb ? `<div class="fb-quote">“${esc(m.fb)}”</div>` : `<div class="muted" style="font-size:12.5px">${t('fbNoText')}</div>`}
        ${done.length ? `<div class="fb-steps">${done.map(st => `<div>${ICON.check}<span>${stepTxt(st)}</span></div>`).join('')}</div>` : ''}
        ${canAdmin() ? `<button type="button" class="btn sm ghost fb-rm" data-rm="${v.id}">${ICON.trash}${t('rmShort')}</button>` : ''}
        ${low && canAdmin() ? `<div class="btn-row fb-acts">${FB_STEPS.map(k => done.some(x => x.k === k) ? '' : `<button type="button" class="btn sm" data-fb="${k}" data-v="${v.id}">${ICON[{ call: 'phone', visit: 'nav', driver: 'check' }[k]]}${t('fbStep_' + k)}</button>`).join('')}${mm.phone ? `<a class="btn sm ghost" href="${telHref(mm.phone)}">${ICON.phone}${esc(mm.phone)}</a>` : ''}</div>` : ''}
      </div>`; }).join('') : `<div class="empty-st">${t('fbEmpty')}</div>`}</div>`;
}

/* ---------- live users: realtime presence (who has the app open, active or away) + last-seen rows for offline */
let presCh = null, lastAct = Date.now();
['pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, () => { const was = Date.now() - lastAct > 4 * 60000; lastAct = Date.now(); if (was) presTrack(); }, { passive: true }));
async function presTrack() {
  if (!presCh) return;
  try { await presCh.track({ id: state.user.id, name: myName(), role: myRole(), at: Date.now(), act: lastAct, vis: !document.hidden, tab: state.tab }); } catch {}
}
function presSave() { if (sbUser) api.saveMeta('presence:' + state.user.id, { presence: true, id: state.user.id, name: myName(), role: myRole(), seen: new Date().toISOString() }); }
document.addEventListener('visibilitychange', () => { presTrack(); presSave(); });
setInterval(() => { presTrack(); if (!document.hidden) presSave(); }, 3 * 60000);
function liveUsers() {
  const U = {}, now = Date.now(), today0 = new Date(new Date().toDateString()).getTime();
  const get = (id, name) => U[id] || (U[id] = { id, name: name || '—', online: false, active: false, seen: null, today: 0, cases: 0, last: null });
  for (const [k, m] of Object.entries(state.meta)) if (k.startsWith('presence:') && m && m.id && !m.deleted) { const u = get(m.id, m.name); u.seen = m.seen; if (m.name) u.name = m.name; }
  for (const [k, arr] of Object.entries(state.presence || {})) { const p = arr[arr.length - 1] || {}; const u = get(p.id || k, p.name); u.online = true; if (p.name) u.name = p.name; u.active = !!p.vis && now - (p.act || p.at || 0) < 10 * 60000; u.tab = p.tab; u.seen = new Date(Math.max(+new Date(u.seen || 0), p.at || 0)).toISOString(); }
  state.visits.forEach(v => { if (!v.rep_id || isRecheck(v)) return; const u = get(v.rep_id, v.rep_name); const ts = new Date(v.created_at).getTime();
    if (!u.last || v.created_at > u.last.created_at) u.last = v;
    if (ts >= today0) { u.today++; u.cases += Object.values(actOf(v)?.items || {}).reduce((a, n) => a + n, 0); }
    if (!u.seen || v.created_at > u.seen) u.seen = v.created_at; });
  if (U[state.user.id]) { const me = U[state.user.id]; me.online = me.online || state.sync === 'live'; me.active = me.active || !document.hidden; }
  const hid = state.settings.hiddenUsers || {};
  return Object.values(U).filter(u => !hid[u.id]).map(u => { u.st = u.online ? (u.active ? (u.last && now - new Date(u.last.created_at).getTime() < 90 * 60000 ? 'working' : 'online') : 'away') : 'offline'; return u; })
    .sort((a, b) => ['working', 'online', 'away', 'offline'].indexOf(a.st) - ['working', 'online', 'away', 'offline'].indexOf(b.st) || String(b.seen || '').localeCompare(String(a.seen || '')));
}
function renderLive() {
  const el = $('#liveCard'); if (!el) return;
  const U = liveUsers(), on = U.filter(u => u.online).length;
  el.innerHTML = `<div class="card-h"><h2><span class="pl-live"><i></i></span><span>${t('luTitle')}</span></h2><span class="muted">${t('luCount', { n: on, m: U.length })}</span></div>
    <p class="hint" style="margin-top:-4px">${t('luLede')}</p>
    <div class="lu-list">${U.length ? U.map(u => `<div class="lu-row lu-${u.st}">
      <span class="lu-av av${avClass(u.name, u.id)}">${esc((u.name || '?').slice(0, 2).toUpperCase())}<i class="lu-dot"></i></span>
      <div class="lu-main"><b>${nameHtml(u.name, true, u.id)}</b><span class="lu-st">${t('lu_' + u.st)}${u.st === 'offline' || u.st === 'away' ? (u.seen ? ' · ' + t('luSeen', { w: ago(u.seen) }) : '') : ''}</span>
        ${u.last ? `<span class="muted lu-last" data-open="${u.last.store_id}">${t('luLast')}: ${esc(outcomeLabel(u.last))} · ${esc(BYID[u.last.store_id]?.n || '')} · ${ago(u.last.created_at)}${u.last.cases ? ' · ' + fmtC(u.last.cases) + ' ' + t('casesWord') : ''}</span>${actDetail(u.last) ? `<span class="wk-det lu-det">${actDetail(u.last)}</span>` : ''}${gpsBadge(u.last) ? `<span>${gpsBadge(u.last)}</span>` : ''}` : ''}</div>
      <div class="lu-today"><b class="num">${u.today}</b><span>${t('luVisits')}</span>${u.cases ? `<small>${fmtC(u.cases)} ${t('casesWord')}</small>` : ''}${canAdmin() && u.id !== state.user.id ? `<button type="button" class="lu-rm" data-lurm="${esc(u.id)}" data-luname="${esc(u.name)}" aria-label="${t('luRm')}">${ICON.trash}${t('luRmShort')}</button>` : ''}</div></div>`).join('') : `<div class="empty-st">${t('luEmpty')}</div>`}</div>
    ${(() => { const H = Object.entries(state.settings.hiddenUsers || {}).filter(([, h]) => !h.gone); return canAdmin() && H.length ? `<details class="lu-hidden"><summary>${t('luHiddenT', { n: H.length })}</summary>${H.map(([id, h]) => `<div class="adm-line"><span><b>${esc(h.name || '—')}</b><small>${t('luHiddenBy', { r: esc(h.by || '—'), w: ago(h.at) })}</small></span><span class="btn-row" style="margin:0;flex-wrap:nowrap">${state.visits.some(v => (v.rep_id || v.rep_name) === id) ? `<button type="button" class="btn sm ghost" data-luwipe="${esc(id)}" data-luname="${esc(h.name || '')}">${ICON.trash}${t('luWipeBtn')}</button>` : ''}<button type="button" class="btn sm" data-lurestore="${esc(id)}">${t('luRestore')}</button><button type="button" class="btn sm danger" data-lugone="${esc(id)}" data-luname="${esc(h.name || '')}">${ICON.trash}${t('luGone')}</button></span></div>`).join('')}</details>` : ''; })()}`;
}

/* ---------- remove a user from Live users (bosses/dev), two confirmations, logged, can be restored */
function removeUserModal(id, name, wipeOnly) {
  if (!canAdmin() || id === state.user.id) return;
  let wipe = !!wipeOnly;
  const step1 = () => {
    $('#modalCard').innerHTML = `<h2>${t('luRmTitle', { n: esc(name) })}</h2>
      <p class="hint" style="margin-top:-4px">${t('luRmInfo')}</p>
      <label class="chk"><input type="checkbox" id="luSure"> <span>${t('luRmSure', { n: esc(name) })}</span></label>
      <label class="chk" style="margin-top:8px"><input type="checkbox" id="luWipe"${wipe ? ' checked' : ''}> <span>${t('luWipe', { n: state.visits.filter(v => (v.rep_id || v.rep_name) === id).length })}</span></label>
      <div class="btn-row" style="margin-top:12px"><button type="button" class="btn ghost" id="luC">${t('cancel')}</button><button type="button" class="btn primary" id="luNext" style="flex:1" disabled>${t('luRmNext')}</button></div>`;
    $('#luSure').onchange = e => { $('#luNext').disabled = !e.target.checked; };
    $('#luC').onclick = () => { $('#modal').hidden = true; };
    $('#luWipe').onchange = e => { wipe = e.target.checked; };
    $('#luNext').onclick = step2;
  };
  const step2 = () => {
    $('#modalCard').innerHTML = `<div class="lu-final">${ICON.trash}</div><h2 style="text-align:center">${t('luRmFinal')}</h2>
      <p class="hint" style="text-align:center">${t('luRmFinalInfo', { n: esc(name) })}${wipe ? `<br><b class="neg">${t('luWipeWarn', { n: state.visits.filter(v => (v.rep_id || v.rep_name) === id).length })}</b>` : ''}</p>
      <div class="btn-row" style="margin-top:12px"><button type="button" class="btn ghost" id="luBack">${t('luBack')}</button><button type="button" class="btn danger" id="luGo" style="flex:1">${ICON.trash}${t('luRmGo')}</button></div>`;
    $('#luBack').onclick = step1;
    $('#luGo').onclick = async () => {
      const rec = { at: new Date().toISOString(), by: myName(), byId: state.user.id, name };
      await api.saveSetting('hiddenUsers', Object.assign({}, state.settings.hiddenUsers || {}, { [id]: rec }));
      if (wipe) { const mine = state.visits.filter(v => (v.rep_id || v.rep_name) === id); for (const v of mine) { if (state.meta['order:' + v.id]) await api.saveMeta('order:' + v.id, { deleted: true, removed: { by: rec.by, at: rec.at, reason: 'user removed' } }); await api.delVisit(v); } rec.wiped = mine.length; await api.saveSetting('hiddenUsers', Object.assign({}, state.settings.hiddenUsers || {}, { [id]: rec })); bump(); refresh(); }
      await api.saveSetting('actClearLog', (state.settings.actClearLog || []).concat([{ at: rec.at, by: rec.by, id: state.user.id, list: 'user', name }]).slice(-80));
      $('#modal').hidden = true; renderAdmin();
      toast(t('luRmDone', { n: name }), { label: t('undo'), fn: () => restoreUser(id) });
    };
  };
  step1(); $('#modal').hidden = false;
}

function forgetUserModal(id, name) {
  if (!canAdmin()) return;
  $('#modalCard').innerHTML = `<div class="lu-final">${ICON.trash}</div><h2 style="text-align:center">${t('luGoneT', { n: esc(name) })}</h2>
    <p class="hint" style="text-align:center">${t('luGoneInfo', { n: esc(name) })}</p>
    <label class="chk"><input type="checkbox" id="lgSure"> <span>${t('luGoneSure')}</span></label>
    <div class="btn-row" style="margin-top:12px"><button type="button" class="btn ghost" id="lgC">${t('cancel')}</button><button type="button" class="btn danger" id="lgGo" style="flex:1" disabled>${ICON.trash}${t('luGone')}</button></div>`;
  $('#modal').hidden = false;
  $('#lgSure').onchange = e => { $('#lgGo').disabled = !e.target.checked; };
  $('#lgC').onclick = () => { $('#modal').hidden = true; };
  $('#lgGo').onclick = async () => {
    const H = Object.assign({}, state.settings.hiddenUsers || {});
    H[id] = Object.assign({}, H[id] || {}, { gone: true, goneAt: new Date().toISOString(), goneBy: myName() });   // stays hidden everywhere, no longer listed
    await api.saveSetting('hiddenUsers', H);
    if (state.meta['presence:' + id]) await api.saveMeta('presence:' + id, { presence: false, deleted: true });
    $('#modal').hidden = true; renderAdmin(); toast(t('luGoneDone', { n: name }));
  };
}
async function restoreUser(id) {
  const H = Object.assign({}, state.settings.hiddenUsers || {}); delete H[id];
  await api.saveSetting('hiddenUsers', H); renderAdmin(); toast(t('luRestored'));
}

/* ---------- leaderboard: who sold the most, by category or single product, with full analytics */
const lbState = { cat: 'all' };
function lbMatch(p) { const c = lbState.cat; return c === 'all' || (c.startsWith('fam:') && familyOf(p) === c.slice(4)) || (c.startsWith('sku:') && p === c.slice(4)); }
function renderBoard(V) {
  const el = $('#boardCard'); if (!el) return;
  const L = salesLines(V).filter(x => lbMatch(x.p) && !isHiddenRep(x.v)), priced = L.length && L.every(x => x.amt != null), anyPrice = L.some(x => x.amt != null);
  const val = x => anyPrice ? (x.amt || 0) : x.n, fmtV = n => anyPrice ? fmtMoney2(n) : fmtC(Math.round(n)) + ' ' + t('casesWord');
  const R = {}; L.forEach(x => { const k = x.v.rep_id || x.v.rep_name, r = R[k] || (R[k] = { n: x.v.rep_name, id: x.v.rep_id, v: 0, c: 0, o: new Set(), st: new Set(), prods: {} }); r.v += val(x); r.c += x.n; r.o.add(x.v.id); r.st.add(x.s.id); r.prods[x.p] = (r.prods[x.p] || 0) + x.n; });
  const reps = Object.values(R).sort((a, b) => b.v - a.v), tot = reps.reduce((a, r) => a + r.v, 0), max = Math.max(1, ...reps.map(r => r.v));
  const famOpts = FAMILIES.map(([f]) => [`fam:${f}`, t('fam_' + f)]);
  const catName = lbState.cat === 'all' ? t('lbAll') : lbState.cat.startsWith('fam:') ? t('fam_' + lbState.cat.slice(4)) : skuName(lbState.cat.slice(4));
  // detail analytics for the chosen category
  const byP = {}, byS = {}, nDays = wkState.per === 'all' ? 30 : wkState.per === 'today' ? 7 : +wkState.per, today0 = new Date(new Date().toDateString()).getTime(), days = Array(nDays).fill(0);
  L.forEach(x => { byP[x.p] = (byP[x.p] || 0) + val(x); byS[x.s.id] = (byS[x.s.id] || 0) + val(x); const d = Math.round((today0 - new Date(new Date(x.v.created_at).toDateString()).getTime()) / DAY); if (d >= 0 && d < nDays) days[nDays - 1 - d] += val(x); });
  const P = Object.entries(byP).sort((a, b) => b[1] - a[1]), S = Object.entries(byS).sort((a, b) => b[1] - a[1]).slice(0, 8), dmax = Math.max(1, ...days);
  const cases = L.reduce((a, x) => a + x.n, 0), orders = new Set(L.map(x => x.v.id)).size;
  el.innerHTML = `<div class="card-h"><h2>${ICON.star}<span>${t('lbTitle')}</span></h2><span class="muted">${esc(catName)}</span></div>
    <p class="hint" style="margin-top:-4px">${t('lbLede')}</p>
    <div class="lb-cats"><div class="chips scroller" id="lbChips">${[['all', t('lbAll')], ...famOpts].map(([k, l]) => `<button type="button" class="chip${lbState.cat === k ? ' on' : ''}" data-lb="${esc(k)}">${esc(l)}</button>`).join('')}</div>
      <select id="lbSku" aria-label="${t('lbOne')}"><option value="">${t('lbOne')}</option>${PRODUCTS.map(([p]) => `<option value="sku:${esc(p)}"${lbState.cat === 'sku:' + p ? ' selected' : ''}>${esc(skuName(p))}</option>`).join('')}</select></div>
    ${reps.length ? `<div class="lb-list">${reps.map((r, i) => `<div class="lb-row${i === 0 ? ' first' : ''}" style="--d:${(i * 0.07).toFixed(2)}s">
        <span class="lb-rank">${i === 0 ? ICON.star : i + 1}</span>
        <div class="lb-main"><div class="lb-top"><b>${nameHtml(r.n, true, r.id)}</b><span><b>${fmtV(r.v)}</b> · ${Math.round(r.v / (tot || 1) * 100)}%</span></div>
          <span class="lb-bar"><i style="--w:${(r.v / max * 100).toFixed(1)}%"></i></span>
          <small>${fmtC(r.c)} ${t('casesWord')} · ${r.o.size} ${t('slOrdersShort')} · ${r.st.size} ${t('lbStores')} · ${t('lbTop')}: ${esc(skuName(Object.entries(r.prods).sort((a, b) => b[1] - a[1])[0][0]))}</small></div></div>`).join('')}</div>
      <div class="lb-detail">
        <div class="sl-kpis"><div><b class="num">${fmtV(tot)}</b><span>${esc(catName)}${anyPrice && !priced ? ' · ' + t('admNoPrice') : ''}</span></div><div><b class="num">${fmtC(cases)}</b><span>${t('wkCases')}</span></div><div><b class="num">${orders}</b><span>${t('slOrders')}</span></div><div><b class="num">${Object.keys(byS).length}</b><span>${t('slStores')}</span></div></div>
        <div class="sku-group">${t('lbTrend', { n: nDays })}</div>
        <div class="lb-spark">${days.map((d, i) => `<i style="--h:${(d / dmax * 100).toFixed(1)}%;--d:${(i / nDays * 0.6).toFixed(2)}s" title="${dl2(today0 - (nDays - 1 - i) * DAY)}: ${fmtV(d)}"></i>`).join('')}</div>
        <div class="grid2 adm-sub"><div><div class="sku-group">${t('lbByProd')}</div>${P.map(([p, v]) => `<div class="pl-mrow"><span>${esc(skuName(p))}</span><span class="pl-mbar"><i style="--w:${(v / P[0][1] * 100).toFixed(1)}%"></i></span><b>${fmtV(v)}</b></div>`).join('')}</div>
          <div><div class="sku-group">${t('lbByStore')}</div>${S.map(([id, v]) => `<div class="adm-line" data-open="${id}"><span><b>${esc(BYID[id].n)}</b><small>${esc(BYID[id].c)}</small></span><span>${fmtV(v)}</span></div>`).join('')}</div></div>
      </div>` : `<div class="empty-st">${t('lbEmpty')}</div>`}`;
  enhanceScroller($('#lbChips'));
  el.onclick = e => { const c = e.target.closest('[data-lb]'); if (c) { lbState.cat = c.dataset.lb; renderBoard(V); } };
  $('#lbSku').onchange = e => { lbState.cat = e.target.value || 'all'; renderBoard(V); };
}
const dl2 = ts => new Date(ts).toLocaleDateString(state.lang === 'es' ? 'es-US' : 'en-US', { month: 'short', day: 'numeric' });

/* ---------- clear Visit feedback / Not sure lists (bosses + dev). Nothing is deleted: items before the clear time are hidden, and the clear is logged */
const clearedAt = k => (state.settings[k + 'Cleared'] || {}).at || '';
const afterClear = (k, v) => v.created_at > clearedAt(k);
function clearListModal(k) {
  if (!canAdmin()) return;
  const title = k === 'fb' ? t('fbTitle') : t('uqTitle');
  $('#modalCard').innerHTML = `<h2>${t('clrTitle', { l: esc(title) })}</h2>
    <p class="hint" style="margin-top:-4px">${k === 'fb' ? t('clrInfoFb') : t('clrInfoUq')}</p>
    <label class="chk"><input type="checkbox" id="clrSure"> <span>${t('actClearSure')}</span></label>
    <div class="btn-row" style="margin-top:12px"><button type="button" class="btn ghost" id="clrC">${t('cancel')}</button><button type="button" class="btn primary" id="clrGo" style="flex:1" disabled>${t('clrBtn')}</button></div>`;
  $('#modal').hidden = false;
  $('#clrSure').onchange = e => { $('#clrGo').disabled = !e.target.checked; };
  $('#clrC').onclick = () => { $('#modal').hidden = true; };
  $('#clrGo').onclick = async () => {
    const prev = state.settings[k + 'Cleared'] || null, rec = { at: new Date().toISOString(), by: myName(), id: state.user.id, list: k };
    await api.saveSetting(k + 'Cleared', rec);
    await api.saveSetting('actClearLog', (state.settings.actClearLog || []).concat([rec]).slice(-80));
    $('#modal').hidden = true; bump(); renderAdmin(); refreshSoon();
    toast(t('clrDone'), { label: t('undo'), fn: async () => { await api.saveSetting(k + 'Cleared', prev); await api.saveSetting('actClearLog', (state.settings.actClearLog || []).filter(x => x.at !== rec.at)); bump(); renderAdmin(); refreshSoon(); } });
  };
}

/* ---------- mistakes: drivers report a wrong entry, only bosses/dev remove it; every removal is logged and posted to chat */
const mkPending = () => state.visits.filter(v => BYID[v.store_id] && state.meta['order:' + v.id]?.mistake?.status === 'pending').sort((a, b) => b.created_at.localeCompare(a.created_at));
function reportMistake(vid) {
  const v = state.visits.find(x => x.id === vid); if (!v) return;
  $('#modalCard').innerHTML = `<h2>${t('mkTitle')}</h2><p class="hint" style="margin-top:-4px">${esc(outcomeLabel(v))} · ${esc(BYID[v.store_id]?.n || '')} · ${ago(v.created_at)}</p>
    <p class="hint">${t('mkInfo')}</p>
    <label class="fld">${t('mkWhy')}<textarea id="mkWhy" maxlength="300" placeholder="${t('mkPh')}"></textarea></label>
    <div class="btn-row"><button type="button" class="btn ghost" id="mkC">${t('cancel')}</button><button type="button" class="btn warn" id="mkGo" style="flex:1">${t('mkSend')}</button></div>`;
  $('#modal').hidden = false;
  $('#mkC').onclick = () => { $('#modal').hidden = true; };
  $('#mkGo').onclick = async () => {
    const why = $('#mkWhy').value.trim(); if (!why) { toast(t('mkNeed')); return; }
    await api.saveMeta('order:' + vid, { sn: BYID[v.store_id]?.n || '', rep: v.rep_name, rep_id: v.rep_id, mistake: { status: 'pending', by: myName(), id: state.user.id, at: new Date().toISOString(), reason: why } });
    await postChat(t('mkChat', { k: outcomeLabel(v), s: BYID[v.store_id]?.n || '', why }), { mk: true, mkStore: v.store_id });
    $('#modal').hidden = true; toast(t('mkSent')); bump(); refresh(); if (state.sel === v.store_id) openStore(v.store_id);
  };
}
function removeEntryModal(vid) {
  const v = state.visits.find(x => x.id === vid); if (!v || !canAdmin()) return;
  const mk = state.meta['order:' + vid]?.mistake;
  $('#modalCard').innerHTML = `<h2>${t('rmTitle')}</h2><p class="hint" style="margin-top:-4px">${nameHtml(v.rep_name, false, v.rep_id)} · ${esc(outcomeLabel(v))} · ${esc(BYID[v.store_id]?.n || '')} · ${ago(v.created_at)}</p>
    ${actDetail(v) ? `<div class="wk-det" style="margin-bottom:10px">${actDetail(v)}</div>` : ''}${mk ? `<div class="ct-needs"><b>${t('mkDriverSays')}</b><div>${esc(mk.reason)}</div></div>` : ''}
    <p class="hint">${t('rmInfo')}</p>
    <label class="fld">${t('rmWhy')}<input type="text" id="rmWhy" maxlength="200" value="${esc(mk?.reason || '')}"></label>
    <label class="chk"><input type="checkbox" id="rmSure"> <span>${t('rmSure')}</span></label>
    <div class="btn-row" style="margin-top:12px"><button type="button" class="btn ghost" id="rmC">${t('cancel')}</button><button type="button" class="btn primary" id="rmGo" style="flex:1" disabled>${ICON.trash}${t('rmBtn')}</button></div>`;
  $('#modal').hidden = false;
  $('#rmSure').onchange = e => { $('#rmGo').disabled = !e.target.checked; };
  $('#rmC').onclick = () => { $('#modal').hidden = true; };
  $('#rmGo').onclick = async () => {
    const why = $('#rmWhy').value.trim(), s = BYID[v.store_id];
    const rec = { at: new Date().toISOString(), by: myName(), id: state.user.id, reason: why, flagged: mk ? mk.by : '', visit: v, act: state.meta['order:' + vid] || null };
    await api.saveSetting('removedLog', (state.settings.removedLog || []).concat([rec]).slice(-200));
    if (state.meta['order:' + vid]) await api.saveMeta('order:' + vid, { deleted: true, removed: { by: rec.by, at: rec.at, reason: why } });
    await api.delVisit(v);
    await postChat(t('rmChat', { d: v.rep_name || '—', k: outcomeLabel(v), s: s?.n || '', why: why || '—' }), { mk: true, mkStore: v.store_id });
    $('#modal').hidden = true; toast(t('rmDone')); bump(); refresh(); renderAdmin();
  };
}
async function keepEntry(vid) {
  const v = state.visits.find(x => x.id === vid); if (!v || !canAdmin()) return;
  const mk = state.meta['order:' + vid]?.mistake || {};
  await api.saveMeta('order:' + vid, { mistake: Object.assign({}, mk, { status: 'kept', doneBy: myName(), doneAt: new Date().toISOString() }) });
  await postChat(t('mkKeptChat', { d: v.rep_name || '—', k: outcomeLabel(v), s: BYID[v.store_id]?.n || '' }), { mk: true, mkStore: v.store_id });
  toast(t('mkKept')); renderAdmin();
}
function renderMistakes() {
  const el = $('#mkCard'); if (!el) return;
  const list = mkPending(); el.hidden = !list.length;
  if (!list.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="card-h"><h2>${ICON.undo}<span>${t('mkCardT')}</span><span class="badge winback pulse-badge">${list.length}</span></h2></div>
    <p class="hint" style="margin-top:-4px">${t('mkCardL')}</p>
    ${list.map(v => { const mk = state.meta['order:' + v.id].mistake, s = BYID[v.store_id]; return `<div class="mk-row">
      <div class="fb-store" data-open="${s.id}"><b>${esc(s.n)}</b><span class="muted">${esc(s.c)} · <span class="kbadge k-${kindOf(v)}">${esc(outcomeLabel(v))}</span>${v.cases ? ' · ' + fmtC(v.cases) + ' ' + t('casesWord') : ''} · ${ago(v.created_at)}</span></div>
      <div class="fb-by"><span class="fb-lbl">${t('fbBy')}</span> ${nameHtml(v.rep_name, true, v.rep_id)}</div>
      ${actDetail(v) ? `<div class="wk-det">${actDetail(v)}</div>` : ''}
      <div class="ct-needs"><b>${t('mkDriverSays')} · ${ago(mk.at)}</b><div>${esc(mk.reason)}</div></div>
      <div class="btn-row"><button type="button" class="btn sm primary" data-rm="${v.id}">${ICON.trash}${t('rmBtn')}</button><button type="button" class="btn sm" data-keep="${v.id}">${t('mkKeepBtn')}</button></div></div>`; }).join('')}`;
}

/* ---------- day recap (admin): each person's check-ins in order on a map, with miles traveled.
   Location comes only from visits/check-ins (saved when a visit is logged), not continuous tracking.
   Miles: real road distance from the free OSRM router when online; otherwise straight-line × 1.3. */
const rcState = { day: null, who: null };
let rcMap = null, rcLayer = null;
const ROAD_FACTOR = 1.3;
const dayKey = d => new Date(d).toLocaleDateString('en-CA');
function stopsFor(who, day) {
  return state.visits.filter(v => (v.rep_id || v.rep_name) === who && dayKey(v.created_at) === day && BYID[v.store_id] && !isRecheck(v) && !isHiddenRep(v))
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map(v => { const g = gpsOf(v); return g && g.lat != null ? { v, c: [g.lat, g.lng], own: true } : null; })
    .filter(Boolean);
}
// visits that day with no GPS fix: never placed on the map, but listed with what was done
function noGpsFor(who, day) {
  return state.visits.filter(v => (v.rep_id || v.rep_name) === who && dayKey(v.created_at) === day && BYID[v.store_id] && !isRecheck(v) && !isHiddenRep(v) && !(gpsOf(v) && gpsOf(v).lat != null))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}
function straightMiles(stops) { let m = 0; for (let i = 1; i < stops.length; i++) m += hav(stops[i - 1].c, stops[i].c); return m; }
const roadCache = {};
async function roadMiles(stops) {
  if (stops.length < 2) return 0;
  const key = stops.map(x => x.c.map(n => n.toFixed(4)).join(',')).join(';');
  if (key in roadCache) return roadCache[key];
  if (!navigator.onLine || stops.length > 90) return null;
  try {
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${stops.map(x => x.c[1].toFixed(5) + ',' + x.c[0].toFixed(5)).join(';')}?overview=full&geometries=geojson`);
    const j = await r.json(); if (j.code !== 'Ok') return null;
    return (roadCache[key] = { mi: j.routes[0].distance / 1609.34, min: j.routes[0].duration / 60, geo: j.routes[0].geometry.coordinates.map(([x, y]) => [y, x]) });
  } catch { return null; }
}
function peopleOn(day) {
  const P = {}; state.visits.forEach(v => { if (dayKey(v.created_at) !== day || isRecheck(v) || isHiddenRep(v) || !(gpsOf(v) && gpsOf(v).lat != null)) return; const k = v.rep_id || v.rep_name; (P[k] = P[k] || { k, n: v.rep_name, id: v.rep_id, c: 0 }).c++; });
  return Object.values(P).sort((a, b) => b.c - a.c);
}
async function renderRecap() {
  const el = $('#recapCard'); if (!el || !canAdmin()) return;
  const days = [...new Set(state.visits.filter(v => gpsOf(v) && gpsOf(v).lat != null && !isRecheck(v) && !isHiddenRep(v)).map(v => dayKey(v.created_at)))].sort().reverse();
  if (!rcState.day || !days.includes(rcState.day)) rcState.day = days[0] || dayKey(Date.now());
  const ppl = peopleOn(rcState.day);
  if (!ppl.some(p => p.k === rcState.who)) rcState.who = ppl[0]?.k || null;
  const stops = rcState.who ? stopsFor(rcState.who, rcState.day) : [];
  const noGps = [];   // visits without a GPS fix are not part of the recap at all
  const sig = [rcState.day, rcState.who, stops.length, noGps.length, stops[stops.length - 1]?.v.id, ppl.length, wkState.per, state.lang, state.visits.length].join('|');
  if (el.dataset.sig === sig && rcMap) return; el.dataset.sig = sig;
  const sm = straightMiles(stops) * ROAD_FACTOR, loc = state.lang === 'es' ? 'es-US' : 'en-US';
  const tm = d => new Date(d).toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' });
  const first = stops[0]?.v.created_at, last = stops[stops.length - 1]?.v.created_at;
  const cases = stops.reduce((a, x) => a + (+x.v.cases || 0), 0) + noGps.reduce((a, v) => a + (+v.cases || 0), 0);
  // mileage leaderboard for the admin period
  const since = admPeriodStart(), M = {};
  const byPD = {}; state.visits.forEach(v => { if (new Date(v.created_at).getTime() < since || isRecheck(v) || isHiddenRep(v) || !(gpsOf(v) && gpsOf(v).lat != null)) return; const k = (v.rep_id || v.rep_name) + '|' + dayKey(v.created_at); (byPD[k] = byPD[k] || []).push(v); });
  for (const [k, vs] of Object.entries(byPD)) { const [who] = k.split('|'); const st = stopsFor(who, dayKey(vs[0].created_at)); const m = M[who] || (M[who] = { n: vs[0].rep_name, id: vs[0].rep_id, mi: 0, days: 0, stops: 0 }); m.mi += straightMiles(st) * ROAD_FACTOR; m.days++; m.stops += st.length; }
  const ML = Object.values(M).sort((a, b) => b.mi - a.mi);
  el.innerHTML = `<div class="card-h"><h2>${ICON.route2}<span>${t('rcTitle')}</span></h2><span class="muted">${t('rcAdminOnly')}</span></div>
    <p class="hint" style="margin-top:-4px">${t('rcLede')}</p>
    <div class="rc-tools"><select id="rcDay" aria-label="${t('rcDay')}">${(days.length ? days : [rcState.day]).slice(0, 120).map(d => `<option value="${d}"${d === rcState.day ? ' selected' : ''}>${new Date(d + 'T12:00:00').toLocaleDateString(loc, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</option>`).join('')}</select>
      <div class="chips scroller" id="rcWho">${ppl.map(p => `<button type="button" class="chip${p.k === rcState.who ? ' on' : ''}" data-rcwho="${esc(p.k)}">${nameHtml(p.n, false, p.id)} <small>${p.c}</small></button>`).join('') || `<span class="muted">${t('rcNobody')}</span>`}</div></div>
    ${stops.length ? `<div class="rc-kpis"><div><b class="num" id="rcMi">${fmtN(sm, 1)}</b><span id="rcMiL">${t('rcMilesEst')}</span></div><div><b class="num">${stops.length}</b><span>${t('rcStops')}</span></div><div><b class="num">${tm(first)}–${tm(last)}</b><span>${t('rcSpan')}</span></div><div><b class="num">${fmtC(cases)}</b><span>${t('wkCases')}</span></div></div>
      <div class="rc-map" id="recapMap"></div>
      <ol class="rc-tl">${stops.map((x, i) => `<li data-rci="${i}"><span class="rc-n">${i + 1}</span><div><b>${esc(BYID[x.v.store_id].n)}</b><span class="muted">${tm(x.v.created_at)} · <span class="kbadge k-${kindOf(x.v)}">${esc(outcomeLabel(x.v))}</span>${x.v.cases ? ' · ' + fmtC(x.v.cases) + ' ' + t('casesWord') : ''}</span>
        ${actDetail(x.v) ? `<span class="wk-det">${actDetail(x.v)}</span>` : ''}${noteText(x.v) ? `<span class="muted">“${esc(noteText(x.v))}”</span>` : ''}
        <span class="rc-sub">${gpsBadge(x.v)}${i ? ` · ${fmtN(hav(stops[i - 1].c, x.c) * ROAD_FACTOR, 1)} mi ${t('rcFromPrev')}` : ''}</span></div></li>`).join('')}</ol>`
      : `<div class="empty-st">${t('rcEmpty')}</div>`}
    ${noGps.length ? `<div class="rc-nogps"><div class="sku-group">${ICON.pin}${t('rcNoGpsT', { n: noGps.length })}</div><p class="hint" style="margin:-2px 0 8px">${t('rcNoGpsH')}</p>${noGps.map(v => `<div class="adm-line" data-open="${v.store_id}"><span><b>${esc(BYID[v.store_id].n)}</b><small>${tm(v.created_at)} · ${esc(outcomeLabel(v))}${v.cases ? ' · ' + fmtC(v.cases) + ' ' + t('casesWord') : ''}</small>${actDetail(v) ? `<small class="wk-det">${actDetail(v)}</small>` : ''}${noteText(v) ? `<small>“${esc(noteText(v))}”</small>` : ''}</span><span class="gps-b bad">${t('rcNotOnMap')}</span></div>`).join('')}</div>` : ''}
    ${ML.length ? `<div class="sku-group" style="margin-top:14px">${t('rcMileT')}</div><div class="rc-ml">${ML.map(m => `<div class="adm-line"><span>${nameHtml(m.n, true, m.id)}<small>${t('rcMileSub', { d: m.days, s: m.stops })}</small></span><span><b>${fmtN(m.mi, 1)} mi</b></span></div>`).join('')}</div><p class="hint" style="font-size:11.5px">${t('rcMileNote')}</p>` : ''}`;
  enhanceScroller($('#rcWho'));
  $('#rcDay').onchange = e => { rcState.day = e.target.value; rcState.who = null; el.dataset.sig = ''; renderRecap(); };
  el.onclick = e => { const w = e.target.closest('[data-rcwho]'); if (w) { rcState.who = w.dataset.rcwho; el.dataset.sig = ''; renderRecap(); return; } const li = e.target.closest('[data-rci]'); if (li && rcMap) { const x = stops[+li.dataset.rci]; rcMap.setView(x.c, 16); } };
  // map
  if (rcMap) { try { rcMap.remove(); } catch {} rcMap = null; }
  const mel = $('#recapMap'); if (!mel || !stops.length) return;
  rcMap = L.map(mel, { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
  let tg = tileGroup(state.base === 'offline' ? 'offline' : 'streets', alt => { rcMap.removeLayer(tg); tg = tileGroup(alt).addTo(rcMap); }).addTo(rcMap);
  rcMap.attributionControl.setPrefix(false);
  rcLayer = L.layerGroup().addTo(rcMap);
  const line = L.polyline(stops.map(x => x.c), { color: '#ff3347', weight: 3, opacity: .55, dashArray: '6 8' }).addTo(rcLayer);
  stops.forEach((x, i) => L.marker(x.c, { icon: L.divIcon({ className: '', html: `<div class="rc-pin${i === stops.length - 1 ? ' last' : ''}${x.own ? '' : ' nogps'}">${i + 1}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] }) })
    .bindTooltip(`${i + 1}. ${esc(BYID[x.v.store_id].n)} · ${tm(x.v.created_at)}`).on('click', () => openStore(x.v.store_id)).addTo(rcLayer));
  rcMap.fitBounds(L.latLngBounds(stops.map(x => x.c)).pad(0.25), { maxZoom: 15 });
  setTimeout(() => rcMap && rcMap.invalidateSize(), 80);
  const key = rcState.day + rcState.who;
  const rd = await roadMiles(stops);
  if (rd && rcMap && rcState.day + rcState.who === key && $('#rcMi')) {
    rcLayer.removeLayer(line);
    L.polyline(rd.geo, { color: '#ff3347', weight: 4, opacity: .85 }).addTo(rcLayer);
    $('#rcMi').textContent = fmtN(rd.mi, 1); $('#rcMiL').textContent = t('rcMilesRoad', { m: Math.round(rd.min) });
  }
}

/* ---------- admin $$$ sales: every sale logged in the app, by store, product, team member or day */
const slState = { by: 'store', q: '' };
function salesLines(V) {   // one line per product per sale
  const out = [];
  V.forEach(v => { const m = actOf(v); if (!m || !m.items || kindOf(v) !== 'sale') return;
    for (const [p, n] of Object.entries(m.items)) if (n > 0) { const pr = linePrice(m, p); out.push({ v, s: BYID[v.store_id], p, n, pr, cu: isCustomPx(m, p), amt: pr == null ? null : n * pr }); } });
  return out;
}
function renderSales(V) {
  const el = $('#salesCard'); if (!el) return;
  const L = salesLines(V), q = slState.q.toLowerCase();
  const keyOf = { store: x => x.s.id, product: x => x.p, rep: x => x.v.rep_id || x.v.rep_name, day: x => new Date(x.v.created_at).toLocaleDateString('en-CA') }[slState.by];
  const G = {};
  L.forEach(x => { const k = keyOf(x), g = G[k] || (G[k] = { k, x, cases: 0, amt: 0, priced: true, orders: new Set(), prods: {}, pamt: {}, cu: 0, last: x.v.created_at });
    g.cases += x.n; if (x.amt == null) g.priced = false; else g.amt += x.amt; g.orders.add(x.v.id); g.prods[x.p] = (g.prods[x.p] || 0) + x.n; if (x.amt != null) g.pamt[x.p] = (g.pamt[x.p] || 0) + x.amt; if (x.cu) g.cu++; if (x.v.created_at > g.last) g.last = x.v.created_at; });
  let rows = Object.values(G);
  const label = g => slState.by === 'store' ? `<b>${esc(g.x.s.n)}</b><small>${esc(g.x.s.c)} · ${esc((COUNTIES.find(c => c.k === g.x.s.k) || {}).n || '')}${chainOf(g.x.s).name ? ' · ' + esc(chainOf(g.x.s).name) : ''}</small>`
    : slState.by === 'product' ? `<b>${esc(skuName(g.k))}</b><small>${esc(skuPack(g.k))}${priceOf(g.k) != null ? ' · ' + fmtMoney2(priceOf(g.k)) + ' / ' + t('caseWord') : ''}</small>`
    : slState.by === 'rep' ? `<b>${nameHtml(g.x.v.rep_name, true, g.x.v.rep_id)}</b>`
    : `<b>${new Date(g.k + 'T12:00:00').toLocaleDateString(state.lang === 'es' ? 'es-US' : 'en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</b>`;
  const txt = g => slState.by === 'store' ? g.x.s.n + ' ' + g.x.s.c : slState.by === 'product' ? g.k : slState.by === 'rep' ? (g.x.v.rep_name || '') : g.k;
  if (q) rows = rows.filter(g => (txt(g) + ' ' + Object.keys(g.prods).join(' ')).toLowerCase().includes(q));
  rows.sort(slState.by === 'day' ? (a, b) => b.k.localeCompare(a.k) : (a, b) => (b.amt - a.amt) || (b.cases - a.cases));
  const totC = L.reduce((a, x) => a + x.n, 0), totA = L.reduce((a, x) => a + (x.amt || 0), 0), allP = L.every(x => x.amt != null), orders = new Set(L.map(x => x.v.id)).size, stores = new Set(L.map(x => x.s.id)).size;
  const max = Math.max(1, ...rows.map(g => slState.by === 'product' || !totA ? g.cases : g.amt));
  const tabs = [['store', t('slStore')], ['product', t('slProduct')], ['rep', t('wkRep')], ['day', t('slDay')]];
  el.innerHTML = `<div class="card-h"><h2>${ICON.money}<span>${t('slTitle')}</span></h2><div class="btn-row" style="margin:0"><button type="button" class="btn sm" id="slCsv">${ICON.copy}${t('ctExport')}</button></div></div>
    <p class="hint" style="margin-top:-4px">${t('slLede')}</p>
    <div class="sl-kpis"><div><b class="num">${totA ? fmtMoney2(totA) + (allP ? '' : '+') : '—'}</b><span>${t('slTotal')}${!allP && L.length ? ' · ' + t('admNoPrice') : ''}</span></div><div><b class="num">${fmtC(totC)}</b><span>${t('wkCases')}</span></div><div><b class="num">${orders}</b><span>${t('slOrders')}</span></div><div><b class="num">${stores}</b><span>${t('slStores')}</span></div><div><b class="num">${orders ? (totA ? fmtMoney2(totA / orders) : fmtN(totC / orders, 1) + ' ' + t('casesWord')) : '—'}</b><span>${t('slAvg')}</span></div></div>
    <div class="sl-tools"><div class="mini-seg sl-seg">${tabs.map(([k, l]) => `<button type="button" data-slby="${k}" class="${slState.by === k ? 'on' : ''}">${esc(l)}</button>`).join('')}</div><input type="search" id="slSearch" placeholder="${t('slSearch')}" value="${esc(slState.q)}" autocomplete="off"></div>
    ${rows.length ? `<div class="sl-list">${rows.map(g => { const w = (slState.by === 'product' || !totA ? g.cases : g.amt) / max * 100; return `<details class="sl-row"><summary${slState.by === 'store' ? ` data-x="${g.k}"` : ''}><span class="sl-l">${label(g)}<i class="sl-bar"><i style="width:${w}%"></i></i></span><span class="sl-r"><b>${g.amt ? fmtMoney2(g.amt) + (g.priced ? '' : '+') : '—'}</b><small>${fmtC(g.cases)} ${t('casesWord')} · ${g.orders.size} ${t('slOrdersShort')}${g.cu ? ` · <span class="px-tag">${g.cu} ${t('pxCustomShort')}</span>` : ''}</small></span></summary>
      <div class="sl-det">${slState.by === 'product' ? '' : `<div class="pick-chips">${Object.entries(g.prods).sort((a, b) => b[1] - a[1]).map(([p, n]) => `<span class="chip sm"><b>${fmtC(n)}</b>&nbsp;${esc(skuName(p))}${g.pamt[p] != null ? ' · ' + fmtMoney2(g.pamt[p]) : ''}</span>`).join('')}</div>`}
        ${L.filter(x => keyOf(x) === g.k).slice(0, 30).map(x => `<div class="adm-line" data-open="${x.s.id}"><span><b>${slState.by === 'store' ? esc(skuName(x.p)) : esc(x.s.n)}</b><small>${slState.by === 'store' ? '' : esc(skuName(x.p)) + ' · '}${fmtC(x.n)} ${t('casesWord')}${x.amt != null ? ' · ' + fmtMoney2(x.amt) : ''}${x.cu ? ` <span class="px-tag">${t('pxCustom')} ${fmtMoney2(x.pr)}</span>` : ''}</small></span><span class="muted">${nameHtml(x.v.rep_name, false, x.v.rep_id)}<small>${new Date(x.v.created_at).toLocaleDateString(state.lang === 'es' ? 'es-US' : 'en-US', { month: 'short', day: 'numeric' })}</small></span></div>`).join('')}</div></details>`; }).join('')}</div>`
      : `<div class="empty-st">${L.length ? t('ctNoMatch') : t('slEmpty')}</div>`}`;
  $('#slCsv').onclick = () => {
    const head = ['Date', 'Team member', 'Store', 'Chain', 'Address', 'City', 'County', 'Product', 'Pack', 'Cases', 'Price per case', 'Amount', 'Custom price', 'Price sheet'];
    const rws = L.map(x => [new Date(x.v.created_at).toLocaleDateString('en-CA'), x.v.rep_name || '', x.s.n, chainOf(x.s).name || '', x.s.a, x.s.c, (COUNTIES.find(c => c.k === x.s.k) || {}).n || '', skuName(x.p), skuPack(x.p), x.n, x.pr == null ? '' : x.pr.toFixed(2), x.amt == null ? '' : x.amt.toFixed(2), x.cu ? 'Yes' : '', priceOf(x.p) == null ? '' : priceOf(x.p).toFixed(2)]);
    const cell = x => { const v = String(x ?? ''); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    downloadFile(`El Cejas sales ${todayStr()}.csv`, '﻿' + [head, ...rws].map(r => r.map(cell).join(',')).join('\r\n'), 'text/csv');
  };
  $('#slSearch').oninput = e => { slState.q = e.target.value; const pos = e.target.selectionStart; renderSales(V); const n = $('#slSearch'); n.focus(); try { n.setSelectionRange(pos, pos); } catch {} };
  el.onclick = e => { const b = e.target.closest('[data-slby]'); if (b) { slState.by = b.dataset.slby; renderSales(V); } };
}

function renderExpired(V) {
  const rows = V.filter(v => actOf(v)?.expired && Object.keys(actOf(v).expired).length);
  const byP = {}, byS = {}, byR = {};
  rows.forEach(v => { const m = actOf(v), ev = expValue(m), s = BYID[v.store_id];
    for (const [p, n] of Object.entries(m.expired)) { const r = byP[p] || (byP[p] = { c: 0, i: 0, val: 0, priced: true }); m.expUnit === 'item' ? r.i += n : r.c += n;
      const one = expValue({ expired: { [p]: n }, expUnit: m.expUnit }); r.val += one.val; if (!one.priced) r.priced = false; }
    const sr = byS[s.id] || (byS[s.id] = { s, val: 0, u: 0, last: v }); sr.val += ev.val; sr.u += ev.units;
    const rk = v.rep_id || v.rep_name, rr = byR[rk] || (byR[rk] = { n: v.rep_name, id: v.rep_id, val: 0, u: 0, k: 0 }); rr.val += ev.val; rr.u += ev.units; rr.k++; });
  const tot = Object.values(byP).reduce((a, r) => a + r.val, 0);
  $('#expCard').innerHTML = `<div class="card-h"><h2>${ICON.trash}<span>${t('exTitle')}</span></h2>${tot ? `<span class="badge winback">−${fmtMoney2(tot)}</span>` : ''}</div>
    <p class="hint" style="margin-top:-4px">${t('exLede')}</p>
    ${rows.length ? `<div class="adm-table"><div class="at-tr at-th"><span>${t('product')}</span><span>${t('exCases')}</span><span>${t('exItems')}</span><span>${t('exLoss')}</span></div>
      ${Object.entries(byP).sort((a, b) => b[1].val - a[1].val || (b[1].c - a[1].c)).map(([p, r]) => `<div class="at-tr"><span>${esc(skuName(p))}<small>${esc(skuPack(p))}</small></span><span>${r.c ? fmtC(r.c) : '—'}</span><span>${r.i ? fmtC(r.i) : '—'}</span><span class="neg">${r.val ? '−' + fmtMoney2(r.val) : ''}${!r.priced ? `<small>${t('admNoPrice')}</small>` : ''}</span></div>`).join('')}</div>
      <div class="grid2 adm-sub"><div><div class="sku-group">${t('exByStore')}</div>${Object.values(byS).sort((a, b) => b.val - a.val || b.u - a.u).slice(0, 10).map(r => `<div class="adm-line" data-open="${r.s.id}"><span><b>${esc(r.s.n)}</b><small>${esc(r.s.c)} · ${ago(r.last.created_at)}</small></span><span class="neg">${r.val ? '−' + fmtMoney2(r.val) : fmtC(r.u)}</span></div>`).join('')}</div>
        <div><div class="sku-group">${t('exByRep')}</div>${Object.values(byR).sort((a, b) => b.u - a.u).map(r => `<div class="adm-line"><span>${nameHtml(r.n, false, r.id)}<small>${t('exReports', { n: r.k })}</small></span><span class="neg">${r.val ? '−' + fmtMoney2(r.val) : fmtC(r.u)}</span></div>`).join('')}</div></div>
      <div class="sku-group">${t('exLog')}</div>${rows.slice(0, 40).map(v => `<div class="adm-line" data-open="${v.store_id}"><span><b>${esc(BYID[v.store_id].n)}</b><small>${actDetail(v)}</small></span><span class="muted">${nameHtml(v.rep_name, false, v.rep_id)}<small>${ago(v.created_at)}</small></span></div>`).join('')}`
      : `<div class="empty-st">${t('exEmpty')}</div>`}`;
}
function renderPlacements(pl) {
  $('#placeCard').innerHTML = `<div class="card-h"><h2>${ICON.plus}<span>${t('plTitle')}</span></h2><span class="badge ok">${pl.length}</span></div>
    <p class="hint" style="margin-top:-4px">${t('plLede')}</p>
    ${pl.length ? pl.slice(0, 40).map(x => `<div class="adm-line" data-open="${x.s.id}"><span><b>${esc(skuName(x.p))}</b><small>${esc(x.s.n)}, ${esc(x.s.c)} · ${fmtC(x.n)} ${t('casesWord')}${x.swap ? ' · ' + t('kSwap') : ''}</small></span><span class="muted">${nameHtml(x.v.rep_name, false, x.v.rep_id)}<small>${ago(x.v.created_at)}</small></span></div>`).join('') : `<div class="empty-st">${t('plEmpty')}</div>`}`;
}
function renderChecks(V) {
  const rows = V.filter(v => ['checkin', 'lead'].includes(kindOf(v)));
  $('#checkCard').innerHTML = `<div class="card-h"><h2>${ICON.check}<span>${t('chTitle')}</span></h2><span class="badge">${rows.length}</span></div>
    <p class="hint" style="margin-top:-4px">${t('chLede')}</p>
    ${rows.length ? rows.slice(0, 40).map(v => { const m = actOf(v) || {}; return `<div class="adm-line" data-open="${v.store_id}"><span><b>${esc(BYID[v.store_id].n)}</b><small><span class="kbadge k-${kindOf(v)}">${esc(outcomeLabel(v))}</span>${m.stock ? ' · ' + t('wStock') + ': <b class="stk-' + m.stock + '">' + t('stock_' + m.stock) + '</b>' : ''}${noteText(v) ? ' · “' + esc(noteText(v)) + '”' : ''}</small></span><span class="muted">${nameHtml(v.rep_name, false, v.rep_id)}<small>${ago(v.created_at)}</small></span></div>`; }).join('') : `<div class="empty-st">${t('chEmpty')}</div>`}`;
}
function renderPacks() {
  const el = $('#packsCard'); if (!el) return;
  if (document.activeElement && el.contains(document.activeElement)) return;
  el.innerHTML = `<details><summary class="card-h" style="cursor:pointer"><h2>${t('pkTitle')}</h2><span class="muted">${t('pkOpen')}</span></summary>
    <p class="hint">${t('pkLede')}</p>
    <div class="pk-grid">${PRODUCTS.map(([p]) => `<label class="pk-row"><span>${esc(skuName(p))}<small>${esc(skuPack(p))}${priceOf(p) != null ? ' · ' + fmtMoney2(priceOf(p)) + ' / ' + t('caseWord') : ''}</small></span><input type="number" min="1" step="1" inputmode="numeric" data-pack="${esc(p)}" value="${packOf(p) || ''}" placeholder="?"></label>`).join('')}</div></details>`;
}

/* ---------- team workflow log: every visit with its products, filterable by rep, type and period (boss view) */
const wkState = { per: '7', rep: 'all', kind: 'all' };
const KIND_LIST = ['sale', 'swap', 'checkin', 'lead', 'unsure', 'nosale', 'closed'];
function workRows() {
  const since = wkState.per === 'all' ? 0 : wkState.per === 'today' ? new Date(new Date().toDateString()).getTime() : Date.now() - +wkState.per * DAY;
  return state.visits.filter(v => new Date(v.created_at).getTime() >= since && BYID[v.store_id])
    .filter(v => wkState.rep === 'all' || (v.rep_id || v.rep_name) === wkState.rep)
    .filter(v => wkState.kind === 'all' || kindOf(v) === wkState.kind || (wkState.kind === 'closed' && kindOf(v) === 'recheck') || (wkState.kind === 'expired' && actOf(v)?.expired))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}
function renderWork() {
  const card = $('#workCard'); if (!card) return;
  if (card.dataset.ready !== state.lang) {
    card.dataset.ready = state.lang;
    card.innerHTML = `<div class="card-h"><h2>${ICON.route || ICON.nav}<span>${t('wkTitle')}</span></h2><div class="btn-row" style="margin:0"><span class="muted" id="onlineTxt" style="align-self:center"></span><button type="button" class="btn sm" id="wkCsv">${ICON.copy}${t('ctExport')}</button></div></div>
      <p class="hint" style="margin-top:-4px">${t('wkLede')}</p>
      <div class="chips scroller" id="wkRep"></div><div class="chips scroller" id="wkKind" style="margin-top:6px"></div>
      <div class="wk-sum" id="wkSum"></div><div class="wk-prod" id="wkProd"></div><div class="rows" id="feed"></div>`;
    ['#wkRep', '#wkKind'].forEach(x => enhanceScroller($(x)));
    $('#wkCsv').onclick = exportWorkCsv;
    card.onclick = e => { const c = e.target.closest('[data-wk]'); if (c) { wkState[c.dataset.wk] = c.dataset.val; renderWork(); } };
  }
  const reps = {}; state.visits.forEach(v => { if (isHiddenRep(v)) return; const k = v.rep_id || v.rep_name; if (!reps[k]) reps[k] = { n: v.rep_name || '—', id: v.rep_id }; });
  const chip = (g, val, label) => `<button type="button" class="chip${wkState[g] === val ? ' on' : ''}" data-wk="${g}" data-val="${esc(val)}">${label}</button>`;
  $('#wkRep').innerHTML = chip('rep', 'all', t('wkEveryone')) + Object.entries(reps).map(([k, r]) => chip('rep', k, nameHtml(r.n, false, r.id))).join('');
  const KL = { sale: 'kSale', swap: 'kSwap', checkin: 'kCheckin', lead: 'kLead', unsure: 'kUnsureShort', nosale: 'kNoSale', closed: 'kClosed' };
  $('#wkKind').innerHTML = chip('kind', 'all', t('wkAllTypes')) + KIND_LIST.map(k => chip('kind', k, esc(t(KL[k])))).join('') + chip('kind', 'expired', esc(t('exShort')));
  const rows = workRows();
  // per-rep summary
  const sum = {}; const prod = {};
  rows.forEach(v => {
    const k = v.rep_id || v.rep_name, r = sum[k] || (sum[k] = { n: v.rep_name || '—', id: v.rep_id, visits: 0, cases: 0, sale: 0, swap: 0, checkin: 0, lead: 0, unsure: 0 });
    r.visits++; const kd = kindOf(v); if (r[kd] != null) r[kd]++;
    const m = actOf(v); if (m?.items) for (const [p, n] of Object.entries(m.items)) { r.cases += n; prod[p] = (prod[p] || 0) + n; }
    if (m?.swapIn) for (const [p, n] of Object.entries(m.swapIn)) prod[p] = (prod[p] || 0);
  });
  const S = Object.values(sum).sort((a, b) => b.visits - a.visits);
  $('#wkSum').innerHTML = S.length ? `<div class="wk-table"><div class="wk-tr wk-th"><span>${t('wkRep')}</span><span>${t('wkVisits')}</span><span>${t('wkCases')}</span><span>${t('kSale')}</span><span>${t('kSwap')}</span><span>${t('kCheckin')}</span><span>${t('kLead')}</span><span>${t('kUnsureShort')}</span></div>${S.map(r => `<div class="wk-tr"><span>${nameHtml(r.n, false, r.id)}</span><span>${r.visits}</span><span><b>${fmtC(r.cases)}</b></span><span>${r.sale}</span><span>${r.swap}</span><span>${r.checkin}</span><span>${r.lead}</span><span class="${r.unsure ? 'hot' : ''}">${r.unsure}</span></div>`).join('')}</div>` : '';
  const P = Object.entries(prod).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  $('#wkProd').innerHTML = P.length ? `<div class="sku-group">${t('wkBrought')}</div><div class="pick-chips">${P.map(([p, n]) => `<span class="chip sm"><b>${fmtC(n)}</b>&nbsp;${esc(skuName(p))}</span>`).join('')}</div>` : '';
  const clears = wkState.kind === 'all' && wkState.rep === 'all' ? (state.settings.actClearLog || []).map(c => ({ clear: true, created_at: c.at, rep_name: c.by, rep_id: c.id, list: c.list, name: c.name })) : [];
  const removed = wkState.kind === 'all' && wkState.rep === 'all' ? (state.settings.removedLog || []).filter(r => new Date(r.at).getTime() >= admPeriodStart()).map(r => ({ removed: r, created_at: r.at, rep_name: r.by, rep_id: r.id })) : [];
  const feed = rows.concat(clears, removed).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 150);
  $('#feed').innerHTML = feed.length ? feed.map(v => {
    if (v.removed) { const r = v.removed, ov = r.visit || {}; return `<div class="feed-row clear-row rm-row"><span class="av${avClass(r.by, r.id)}">${esc((r.by || '?').slice(0, 2).toUpperCase())}</span><div>${nameHtml(r.by, false, r.id)} · ${r.self ? t('rmLogSelf') : t('rmLog', { d: esc(ov.rep_name || '—') })}<div class="muted">${esc(BYID[ov.store_id]?.n || '')}${ov.outcome ? ' · ' + esc(outcomeLabel(ov)) : ''}${r.reason ? ' · “' + esc(r.reason) + '”' : ''}</div></div><span class="muted">${ago(r.at)}</span></div>`; }
    if (v.clear) return `<div class="feed-row clear-row"><span class="av${avClass(v.rep_name, v.rep_id)}">${esc((v.rep_name || '?').slice(0, 2).toUpperCase())}</span><div>${nameHtml(v.rep_name, false, v.rep_id)} · ${v.list === 'fb' ? t('clrLogFb') : v.list === 'uq' ? t('clrLogUq') : v.list === 'user' ? t('luLog', { n: esc(v.name || '') }) : t('actClearedBy')}<div class="muted">${t('actClearedNote')}</div></div><span class="muted">${ago(v.created_at)}</span></div>`;
    const s = BYID[v.store_id], kd = kindOf(v), det = actDetail(v), m = actOf(v);
    return `<div class="feed-row wk-${kd}" data-open="${s.id}" style="cursor:pointer"><span class="av${avClass(v.rep_name, v.rep_id)}">${esc((v.rep_name || '?').slice(0, 2).toUpperCase())}</span><div><b>${nameHtml(v.rep_name, true, v.rep_id)}</b> <span class="kbadge k-${kd}">${esc(outcomeLabel(v))}</span>${v.cases ? ' · <b>' + fmtC(v.cases) + ' ' + t('casesWord') + '</b>' : ''}${kd === 'unsure' && m?.status && m.status !== 'open' ? ` <span class="badge ${m.status === 'won' ? 'ok' : ''}">${t('uqS_' + m.status)}</span>` : ''}
      <div class="muted">${esc(s.n)}, ${esc(s.c)} ${gpsBadge(v)}</div>${det ? `<div class="wk-det">${det}</div>` : ''}${photoStrip(v)}${noteText(v) ? `<div class="muted">“${esc(noteText(v))}”</div>` : ''}</div><span class="muted">${ago(v.created_at)}</span></div>`;
  }).join('') : `<div class="empty-st">${t('noActivity')}</div>`;
  const ot = $('#onlineTxt'); if (ot) ot.textContent = state.sync === 'live' ? t('online', { n: state.online }) : '';
}
function exportWorkCsv() {
  const L = state.lang; state.lang = 'en';
  const head = ['Date', 'Time', 'Team member', 'Type', 'Store', 'Chain', 'Address', 'City', 'County', 'Cases sold', 'Products brought in', 'Products taken out (swap)', 'Products brought in (swap)', 'Expired', 'Expired unit', 'Value loss', 'Shelf stock', 'Not sure reasons', 'Interested in', 'Contact', 'Sample left', 'Not sure status', 'Handled by', 'Stars', 'Feedback', 'Boss follow-up', 'GPS check-in', 'Distance from store (m)', 'Photos', 'Note'];
  const rows = workRows().map(v => {
    const s = BYID[v.store_id], m = actOf(v) || {}, d = new Date(v.created_at);
    return [d.toLocaleDateString('en-CA'), d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), v.rep_name || '', outcomeLabel(v), s.n, chainOf(s).name || '', s.a, s.c, (COUNTIES.find(c => c.k === s.k) || {}).n || '', v.cases || '',
      itemsTxt(m.items).replace(/×/g, 'x'), itemsTxt(m.swapOut).replace(/×/g, 'x'), itemsTxt(m.swapIn).replace(/×/g, 'x'), itemsTxt(m.expired).replace(/×/g, 'x'), m.expired ? (m.expUnit === 'item' ? 'items' : 'cases') : '', m.expired && expValue(m).val ? expValue(m).val.toFixed(2) : '', m.stock ? t('stock_' + m.stock) : '', (m.reasons || []).map(r => t('why_' + r)).join('; '), (m.interest || []).map(skuName).join('; '),
      m.contact ? [m.contact.name, m.contact.phone].filter(Boolean).join(' ') : '', m.sample ? 'Yes' : '', kindOf(v) === 'unsure' ? t('uqS_' + (m.status || 'open')) : '', m.resolved ? m.resolved.by + (m.resolved.note ? ': ' + m.resolved.note : '') : m.claim ? m.claim.by : '', m.rating || '', m.fb || '', (m.fbSteps || []).map(st => t('fbStep_' + st.k) + ' (' + st.by + ')').join('; '), m.gps ? (m.gps.ok ? 'Verified' : m.gpsOk ? 'Approved by ' + m.gpsOk.by : m.proof === 'photo' ? 'No GPS - shelf photo proof' : 'Not verified (' + m.gps.why + ')') : '', m.gps?.dist ?? '', m.photos ? [...(m.photos.before || []), ...(m.photos.after || [])].map(photoUrl).filter(u => !u.startsWith('data:')).join(' ') : '', noteText(v)];
  });
  state.lang = L;
  const cell = x => { const v = String(x ?? ''); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  downloadFile(`El Cejas team workflow ${todayStr()}.csv`, '﻿' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n'), 'text/csv');
}

/* ---------- store contacts directory (Team tab). Stored on each store's meta row: no schema change. */
const CT_ROLES = ['owner', 'manager', 'buyer', 'other'], CT_TIMES = ['morning', 'midday', 'afternoon', 'evening'];
const ctState = { q: '', f: 'all' };
const hasContact = m => !!(m && (m.buyer || m.phone || m.email));
const todayStr = () => new Date().toLocaleDateString('en-CA');
const telHref = p => 'tel:' + String(p || '').replace(/[^\d+]/g, '');
const smsHref = p => 'sms:' + String(p || '').replace(/[^\d+]/g, '');
function fmtPhone(p) {
  const d = String(p || '').replace(/\D/g, '');
  if (d.length === 10) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length === 11 && d[0] === '1') return `(${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}`;
  return String(p || '').trim();
}
function followState(m) {
  if (!m || !m.follow) return { k: 'none', l: '' };
  const td = todayStr(), dt = new Date(m.follow + 'T12:00:00');
  if (m.follow < td) return { k: 'late', l: t('ctLate', { d: fmtDate(dt) }) };
  if (m.follow === td) return { k: 'due', l: t('ctToday') };
  return { k: 'soon', l: t('ctOn', { d: fmtDate(dt) }) };
}
function lastOrderOf(id) { for (const v of visitsFor(id)) { const o = orderOf(v); if (o) return { v, o }; } return null; }
function swapLine(s) {
  const active = new Set(s.p.filter(p => p[1] > 0).map(p => p[0]));
  const slow = s.p.filter(p => p[2] > 0 && p[1] <= 0).sort((a, b) => b[2] - a[2]).slice(0, 2).map(p => p[0]);
  const best = TOP_PRODUCTS.filter(p => !active.has(p) && !slow.includes(p)).slice(0, 2);
  if (slow.length && best.length) return t('ctSwap', { a: slow.join(', '), b: best.join(', ') });
  if (best.length) return t('ctTry', { b: best.join(', ') });
  return '';
}
function contactInsight(s) {
  const hist = visitsFor(s.id), v = hist[0], lo = lastOrderOf(s.id), out = [];
  out.push(v ? `<b>${t('ctLastVisit')}:</b> ${esc(outcomeLabel(v))} · ${ago(v.created_at)} · ${nameHtml(v.rep_name, false, v.rep_id)}${noteText(v) ? ` · “${esc(noteText(v))}”` : ''}` : `<b>${t('ctLastVisit')}:</b> ${t('never')}`);
  if (lo) out.push(`<b>${t('ctLastOrder')}:</b> ${Object.entries(lo.o.items).map(([k, n]) => esc(n + ' × ' + skuName(k))).join(', ')} · ${ago(lo.v.created_at)}`);
  const top = topProducts(s, 3); if (top.length) out.push(`<b>${t('ctBuys')}:</b> ${esc(top.join(', '))} · ${fmtC(s.y)} ${t('ctCases2026')}`);
  const sw = swapLine(s); if (sw) out.push(`<b>${t('ctSwapT')}:</b> ${esc(sw)}`);
  const pl = pitchLine(s); if (pl) out.push(`<b>${t('ctOffer')}:</b> ${esc(pl.replace(/^[^:]+:\s*/, ''))}`);
  out.push(`<b>${t('ctGoal')}:</b> ${esc(improveLine(s))}`);
  return out.map(x => `<div>${x}</div>`).join('');
}
function contactFormHtml(m) {
  m = m || {};
  return `<div class="ct-form">
    <div class="ct-grid">
      <label class="fld">${t('ctName')}<input type="text" data-c="buyer" maxlength="80" value="${esc(m.buyer || '')}" autocomplete="off"></label>
      <label class="fld">${t('ctRole')}<select data-c="ctRole">${CT_ROLES.map(r => `<option value="${r}"${(m.ctRole || 'buyer') === r ? ' selected' : ''}>${t('ctRole_' + r)}</option>`).join('')}</select></label>
      <label class="fld">${t('phone')}<input type="tel" data-c="phone" maxlength="30" value="${esc(m.phone || '')}" autocomplete="off" inputmode="tel"></label>
      <label class="fld">${t('ctEmail')}<input type="email" data-c="email" maxlength="80" value="${esc(m.email || '')}" autocomplete="off"></label>
      <label class="fld">${t('ctBest')}<select data-c="best"><option value="">—</option>${CT_TIMES.map(r => `<option value="${r}"${m.best === r ? ' selected' : ''}>${t('ctTime_' + r)}</option>`).join('')}</select></label>
      <label class="fld">${t('bestDay')}<input type="text" data-c="day" maxlength="60" value="${esc(m.day || '')}" placeholder="${t('ctDayPh')}"></label>
    </div>
    <label class="fld">${t('ctFollow')}<input type="date" data-c="follow" value="${esc(m.follow || '')}"></label>
    <div class="ct-quick">${[[3, 'ct3d'], [7, 'ct1w'], [14, 'ct2w'], [30, 'ct1m']].map(([d, k]) => `<button type="button" class="chip" data-ctplus="${d}">${t(k)}</button>`).join('')}<button type="button" class="chip" data-ctplus="0">${t('ctNoDate')}</button></div>
    <label class="fld">${t('ctNeeds')}<textarea data-c="needs" maxlength="1000" placeholder="${t('ctNeedsPh')}">${esc(m.needs || '')}</textarea></label>
    <label class="fld">${t('note')}<textarea data-c="note" maxlength="1000">${esc(m.note || '')}</textarea></label>
  </div>`;
}
function bindContactForm(root) {
  root.querySelectorAll('[data-ctplus]').forEach(b => b.onclick = () => {
    const d = +b.dataset.ctplus, inp = root.querySelector('[data-c="follow"]');
    inp.value = d ? new Date(Date.now() + d * DAY).toLocaleDateString('en-CA') : '';
  });
}
async function saveContactFrom(id, root) {
  const v = {}; root.querySelectorAll('[data-c]').forEach(el => { v[el.dataset.c] = el.value.trim(); });
  v.phone = fmtPhone(v.phone);
  if (!v.buyer && !v.phone && !v.email && !v.needs && !v.note) { toast(t('ctNeedOne')); return false; }
  const prev = state.meta[id] || {};
  Object.assign(v, { ctBy: state.user.name || '—', ctById: state.user.id, ctAt: new Date().toISOString() });
  if (!prev.ctFirstAt) Object.assign(v, { ctFirstAt: v.ctAt, ctFirstBy: v.ctBy, ctFirstById: v.ctById });
  await api.saveMeta(id, v);
  bump(); toast(t('ctSaved'));
  return true;
}
function contactModal(id) {
  let sel = id || null;
  const draw = () => {
    const s = sel && BYID[sel];
    $('#modalCard').innerHTML = `<h2>${s ? (hasContact(state.meta[sel]) ? t('ctEdit') : t('ctAdd')) : t('ctAdd')}</h2>
      ${s ? `<div class="ct-store-pick">${isBig(s) ? logoImg(chainOf(s).name, 'ct-logo') : `<span class="ct-ico">${ICON.store}</span>`}<div><b>${esc(s.n)}</b><div class="muted">${esc(fullAddr(s))}</div></div>${id ? '' : `<button type="button" class="btn sm ghost" id="ctChange">${t('ctChange')}</button>`}</div>${contactFormHtml(state.meta[sel])}`
        : `<label class="fld">${t('ctPickStore')}<input type="search" id="ctStoreQ" placeholder="${t('ctPickPh')}" autocomplete="off"></label><div class="ct-results" id="ctResults"></div>`}
      <div class="btn-row" style="margin-top:12px"><button type="button" class="btn ghost" id="ctCancel">${t('cancel')}</button>${s ? `<button type="button" class="btn primary" id="ctSave" style="flex:1">${t('save')}</button>` : ''}</div>`;
    $('#ctCancel').onclick = () => { $('#modal').hidden = true; };
    if (s) {
      bindContactForm($('#modalCard'));
      if ($('#ctChange')) $('#ctChange').onclick = () => { sel = null; draw(); };
      $('#ctSave').onclick = async () => { if (await saveContactFrom(sel, $('#modalCard'))) { $('#modal').hidden = true; renderContacts(); if (state.sel === sel && !$('#sheet').hidden) openStore(sel); } };
    } else {
      const q = $('#ctStoreQ'), res = $('#ctResults');
      const list = () => {
        const w = q.value.trim().toLowerCase();
        const m = (w ? STORES.filter(x => (x.n + ' ' + x.a + ' ' + x.c).toLowerCase().includes(w)) : VIEW().slice().sort((a, b) => b.y - a.y)).slice(0, 12);
        res.innerHTML = m.map(x => `<button type="button" class="ct-res" data-pick="${x.id}"><b>${esc(x.n)}</b><span>${esc(x.a)}, ${esc(x.c)}${hasContact(state.meta[x.id]) ? ' · ' + t('ctHas') : ''}</span></button>`).join('') || `<div class="muted">${t('ctNoMatch')}</div>`;
        res.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { sel = b.dataset.pick; draw(); });
      };
      q.oninput = list; list(); setTimeout(() => q.focus(), 50);
    }
  };
  draw(); $('#modal').hidden = false;
}
function contactRows() {
  const td = todayStr(), w = ctState.q.toLowerCase();
  return STORES.filter(s => hasContact(state.meta[s.id])).filter(s => {
    const m = state.meta[s.id], f = ctState.f;
    if (f === 'due' && !(m.follow && m.follow <= td)) return false;
    if (f === 'week' && !(m.follow && m.follow <= new Date(Date.now() + 7 * DAY).toLocaleDateString('en-CA'))) return false;
    if (f === 'nofollow' && m.follow) return false;
    if (COUNTIES.some(c => c.k === f) && s.k !== f) return false;
    if (w && !([s.n, s.a, s.c, m.buyer, m.phone, m.email, m.needs, m.note, chainOf(s).name].join(' ').toLowerCase().includes(w))) return false;
    return true;
  }).sort((a, b) => {
    const ma = state.meta[a.id], mb = state.meta[b.id];
    if (!!ma.follow !== !!mb.follow) return ma.follow ? -1 : 1;
    if (ma.follow && mb.follow && ma.follow !== mb.follow) return ma.follow.localeCompare(mb.follow);
    return String(mb.ctAt || '').localeCompare(String(ma.ctAt || ''));
  });
}
function renderContacts() {
  const card = $('#contactsCard'); if (!card) return;
  if (card.dataset.ready !== state.lang) {
    card.dataset.ready = state.lang; card.onclick = null;
    card.innerHTML = `<div class="card-h"><h2>${ICON.phone}<span>${t('ctTitle')}</span></h2><div class="btn-row" style="margin:0"><button type="button" class="btn sm" id="ctCsv">${ICON.copy}${t('ctExport')}</button><button type="button" class="btn sm primary" id="ctAddBtn">+ ${t('ctAdd')}</button></div></div>
      <p class="hint" style="margin-top:-4px">${t('ctLede')}</p>
      <div class="ct-kpis" id="ctKpis"></div>
      <div class="ct-tools"><input type="search" id="ctSearch" placeholder="${t('ctSearch')}" autocomplete="off"><div class="chips scroller" id="ctFilters"></div></div>
      <div class="ct-list" id="ctList"></div>`;
    $('#ctSearch').value = ctState.q; enhanceScroller($('#ctFilters'));
    $('#ctAddBtn').onclick = () => contactModal();
    $('#ctCsv').onclick = exportContactsCsv;
    $('#ctSearch').oninput = e => { ctState.q = e.target.value; renderContactList(); };
    card.onclick = e => {
      const f = e.target.closest('[data-ctf]'); if (f) { ctState.f = f.dataset.ctf; renderContacts(); return; }
      const ed = e.target.closest('[data-ctedit]'); if (ed) { contactModal(ed.dataset.ctedit); return; }
      const op = e.target.closest('[data-ctopen]'); if (op) { openStore(op.dataset.ctopen); return; }
      const fu = e.target.closest('[data-ctdone]'); if (fu) { followedUp(fu.dataset.ctdone); return; }
    };
  }
  const all = STORES.filter(s => hasContact(state.meta[s.id])), td = todayStr();
  const due = all.filter(s => state.meta[s.id].follow && state.meta[s.id].follow <= td).length;
  const wk = all.filter(s => { const f = state.meta[s.id].follow; return f && f > td && f <= new Date(Date.now() + 7 * DAY).toLocaleDateString('en-CA'); }).length;
  $('#ctKpis').innerHTML = `<div><b class="num">${all.length}</b><span>${t('ctK1')}</span></div><div class="${due ? 'hot' : ''}"><b class="num">${due}</b><span>${t('ctK2')}</span></div><div><b class="num">${wk}</b><span>${t('ctK3')}</span></div><div><b class="num">${all.length}/${STORES.length}</b><span>${t('ctK4')}</span></div>`;
  const fs = [['all', t('ctAll')], ['due', t('ctFDue') + (due ? ` (${due})` : '')], ['week', t('ctFWeek')], ['nofollow', t('ctFNone')], ...COUNTIES.map(c => [c.k, c.n])];
  $('#ctFilters').innerHTML = fs.map(([k, l]) => `<button type="button" class="chip${ctState.f === k ? ' on' : ''}" data-ctf="${k}">${esc(l)}</button>`).join('');
  renderContactList();
}
function renderContactList() {
  const el = $('#ctList'); if (!el) return;
  const rows = contactRows();
  el.innerHTML = rows.length ? rows.map(s => {
    const m = state.meta[s.id], fs = followState(m), cn = (COUNTIES.find(c => c.k === s.k) || {}).n || '';
    return `<details class="ct-row ${fs.k}">
      <summary>
        ${isBig(s) ? logoImg(chainOf(s).name, 'ct-logo') : `<span class="ct-ico">${ICON.store}</span>`}
        <div class="ct-main"><b>${esc(s.n)}</b><span class="muted">${esc(s.c)} · ${esc(cn)}</span>
          <span class="ct-who">${m.buyer ? esc(m.buyer) : t('ctNoName')} · ${t('ctRole_' + (m.ctRole || 'buyer'))}${m.best ? ' · ' + t('ctTime_' + m.best) : ''}</span></div>
        <div class="ct-side">${fs.l ? `<span class="badge ${fs.k === 'soon' ? '' : 'winback'}">${esc(fs.l)}</span>` : ''}${m.phone ? `<a class="ct-call" href="${telHref(m.phone)}" aria-label="${t('ctCall')}">${ICON.phone}</a>` : ''}</div>
      </summary>
      <div class="ct-body">
        <div class="ct-lines">
          ${m.phone ? `<div>${ICON.phone}<a href="${telHref(m.phone)}">${esc(m.phone)}</a></div>` : ''}
          ${m.email ? `<div>${ICON.mail}<a href="mailto:${esc(m.email)}">${esc(m.email)}</a></div>` : ''}
          <div>${ICON.pin}<span>${esc(fullAddr(s))} · ${esc(regName(regionOf(s)))}</span></div>
          ${m.best || m.day ? `<div>${ICON.clock}<span>${t('ctBest')}: ${[m.best ? t('ctTime_' + m.best) : '', m.day || ''].filter(Boolean).map(esc).join(' · ')}</span></div>` : ''}
        </div>
        ${m.needs ? `<div class="ct-needs"><b>${t('ctNeeds')}</b><div>${esc(m.needs)}</div></div>` : ''}
        ${m.note ? `<div class="ct-note"><b>${t('note')}</b><div>${esc(m.note)}</div></div>` : ''}
        <div class="ct-insight"><b class="ct-ih">${t('ctInsight')}</b>${contactInsight(s)}</div>
        <div class="muted ct-by">${t('ctUpdated')} ${nameHtml(m.ctBy || '—', true, m.ctById)} · ${m.ctAt ? ago(m.ctAt) : '—'}${m.lastFu ? ` · ${t('ctLastFu')} ${nameHtml(m.lastFu.by, false, m.lastFu.id)} ${ago(m.lastFu.at)}` : ''}</div>
        <div class="btn-row">
          ${m.phone ? `<a class="btn sm primary" href="${telHref(m.phone)}">${ICON.phone}${t('ctCall')}</a><a class="btn sm" href="${smsHref(m.phone)}">${t('ctText')}</a>` : ''}
          <a class="btn sm" href="${gUrl(s)}" target="_blank" rel="noopener">${ICON.nav}${t('ctDirections')}</a>
          ${m.follow ? `<button type="button" class="btn sm ok" data-ctdone="${s.id}">${ICON.check}${t('ctDone')}</button>` : ''}
          <button type="button" class="btn sm" data-ctedit="${s.id}">${t('ctEdit')}</button>
          <button type="button" class="btn sm ghost" data-ctopen="${s.id}">${t('ctOpen')}</button>
        </div>
      </div></details>`;
  }).join('') : `<div class="empty-st">${STORES.some(s => hasContact(state.meta[s.id])) ? t('ctNoMatch') : t('ctEmpty')}</div>`;
}
function followedUp(id) {
  const m = state.meta[id] || {}, prev = { follow: m.follow || '', lastFu: m.lastFu || null };
  $('#modalCard').innerHTML = `<h2>${t('ctDoneTitle')}</h2><p class="hint" style="margin-top:-4px">${esc(BYID[id]?.n || '')}</p>
    <label class="fld">${t('ctDoneNote')}<textarea id="fuNote" maxlength="500" placeholder="${t('ctDonePh')}"></textarea></label>
    <label class="fld">${t('ctNext')}<input type="date" id="fuNext"></label>
    <div class="ct-quick">${[[7, 'ct1w'], [14, 'ct2w'], [30, 'ct1m']].map(([d, k]) => `<button type="button" class="chip" data-fu="${d}">${t(k)}</button>`).join('')}</div>
    <div class="btn-row" style="margin-top:12px"><button type="button" class="btn ghost" id="fuCancel">${t('cancel')}</button><button type="button" class="btn ok" id="fuGo" style="flex:1">${ICON.check}${t('ctDone')}</button></div>`;
  $('#modal').hidden = false;
  $$('[data-fu]').forEach(b => b.onclick = () => { $('#fuNext').value = new Date(Date.now() + b.dataset.fu * DAY).toLocaleDateString('en-CA'); });
  $('#fuCancel').onclick = () => { $('#modal').hidden = true; };
  $('#fuGo').onclick = async () => {
    const note = $('#fuNote').value.trim(), at = new Date().toISOString();
    const stamp = new Date().toLocaleDateString(state.lang === 'es' ? 'es-US' : 'en-US', { month: 'short', day: 'numeric' });
    const needs = note ? `${stamp} · ${state.user.name || '—'}: ${note}` + (m.needs ? '\n' + m.needs : '') : (m.needs || '');
    await api.saveMeta(id, { follow: $('#fuNext').value || '', lastFu: { at, by: state.user.name || '—', id: state.user.id }, needs: needs.slice(0, 1000) });
    $('#modal').hidden = true; bump(); renderContacts(); SFX.play('team-complete');
    toast(t('ctDoneSaved'), { label: t('undo'), fn: async () => { await api.saveMeta(id, Object.assign(prev, { needs: m.needs || '' })); bump(); renderContacts(); } });
  };
}
function exportContactsCsv() {
  const td = todayStr();
  const head = ['Store', 'Chain', 'Address', 'City', 'County', 'Region', 'Contact name', 'Role', 'Phone', 'Email', 'Best time', 'Best days', 'Follow-up date', 'Follow-up status', 'What is needed / follow-up', 'Notes', 'Last visit', 'Last visit by', 'Last outcome', 'Last visit note', 'Last order', 'Top products', 'Suggested swap', 'Suggested offer', 'Cases 2026', 'Cases recent', 'Updated by', 'Updated'];
  const rows = STORES.filter(s => hasContact(state.meta[s.id])).sort((a, b) => (a.k + a.c + a.n).localeCompare(b.k + b.c + b.n)).map(s => {
    const m = state.meta[s.id], v = visitsFor(s.id)[0], lo = lastOrderOf(s.id), L = state.lang; state.lang = 'en';
    const r = [s.n, chainOf(s).name || '', s.a, s.c, (COUNTIES.find(c => c.k === s.k) || {}).n || '', regName(regionOf(s)), m.buyer || '', t('ctRole_' + (m.ctRole || 'buyer')), m.phone || '', m.email || '', m.best ? t('ctTime_' + m.best) : '', m.day || '', m.follow || '',
      !m.follow ? '' : m.follow < td ? 'Overdue' : m.follow === td ? 'Today' : 'Upcoming', m.needs || '', m.note || '',
      v ? new Date(v.created_at).toLocaleDateString('en-CA') : '', v ? v.rep_name || '' : '', v ? outcomeLabel(v) : '', v ? noteText(v) : '',
      lo ? Object.entries(lo.o.items).map(([k, n]) => n + ' x ' + skuName(k)).join('; ') : '', topProducts(s, 3).join('; '), swapLine(s), pitchLine(s).replace(/^[^:]+:\s*/, ''), s.y, s.r, m.ctBy || '', m.ctAt ? new Date(m.ctAt).toLocaleString('en-US') : ''];
    state.lang = L; return r;
  });
  const cell = x => { const v = String(x ?? ''); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  downloadFile(`El Cejas store contacts ${td}.csv`, '﻿' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n'), 'text/csv');
}

/* ---------- weather in the header: Open-Meteo (free, no key), device location when allowed, area center otherwise */
const WX_IC = {
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg>',
  part: '<svg viewBox="0 0 24 24"><path d="M8.5 3.5v1.6M3.5 8.5h1.6M4.9 4.9 6 6M12.1 4.9 11 6"/><path d="M5.7 11.2A3.6 3.6 0 1 1 11.6 7"/><path d="M8.5 19.5h9a3.5 3.5 0 0 0 .3-7 5 5 0 0 0-9.6 1.2A2.9 2.9 0 0 0 8.5 19.5Z"/></svg>',
  partn: '<svg viewBox="0 0 24 24"><path d="M11 6.6A4.4 4.4 0 0 1 5.4 11 4.4 4.4 0 1 0 11 6.6Z"/><path d="M8.5 19.5h9a3.5 3.5 0 0 0 .3-7 5 5 0 0 0-9.6 1.2A2.9 2.9 0 0 0 8.5 19.5Z"/></svg>',
  cloud: '<svg viewBox="0 0 24 24"><path d="M7 18.5h10.5a4 4 0 0 0 .4-8 6 6 0 0 0-11.5 1.6A3.3 3.3 0 0 0 7 18.5Z"/></svg>',
  fog: '<svg viewBox="0 0 24 24"><path d="M7 13.5h10.5a4 4 0 0 0 .4-8A6 6 0 0 0 6.4 7.1"/><path d="M4 17h16M6 20.5h12"/></svg>',
  drizzle: '<svg viewBox="0 0 24 24"><path d="M7 15h10.5a4 4 0 0 0 .4-8 6 6 0 0 0-11.5 1.6A3.3 3.3 0 0 0 7 15Z"/><path d="M9 18.5v.5M12.5 18.5v.5M16 18.5v.5"/></svg>',
  rain: '<svg viewBox="0 0 24 24"><path d="M7 14h10.5a4 4 0 0 0 .4-8 6 6 0 0 0-11.5 1.6A3.3 3.3 0 0 0 7 14Z"/><path d="m9 17-1 3M13 17l-1 3M17 17l-1 3"/></svg>',
  snow: '<svg viewBox="0 0 24 24"><path d="M7 14h10.5a4 4 0 0 0 .4-8 6 6 0 0 0-11.5 1.6A3.3 3.3 0 0 0 7 14Z"/><path d="M9 18h.01M12 20h.01M15 18h.01M12 17h.01"/></svg>',
  storm: '<svg viewBox="0 0 24 24"><path d="M7 14h10.5a4 4 0 0 0 .4-8 6 6 0 0 0-11.5 1.6A3.3 3.3 0 0 0 7 14Z"/><path d="m12.5 14-2.5 4h3.5L11 22"/></svg>',
  wind: '<svg viewBox="0 0 24 24"><path d="M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3M3 12h8"/></svg>',
  drop: '<svg viewBox="0 0 24 24"><path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5Z"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s7-6.3 7-11.5a7 7 0 1 0-14 0C5 14.7 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.4"/></svg>',
};
function wxKind(code, day) {
  if (code === 0 || code === 1) return day ? 'sun' : 'moon';
  if (code === 2) return day ? 'part' : 'partn';
  if (code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'cloud';
}
const wx = { data: ls.get('wx', null), busy: false };
async function wxPos(ask) {
  if (state.gps && Date.now() - state.gps.t < 30 * 60000) return { lat: state.gps.lat, lng: state.gps.lng, own: true };
  let granted = false;
  try { granted = (await navigator.permissions?.query({ name: 'geolocation' }))?.state === 'granted'; } catch {}
  if ((granted || ask) && navigator.geolocation) {
    const p = await new Promise(r => navigator.geolocation.getCurrentPosition(x => r(x), () => r(null), { maximumAge: 15 * 60000, timeout: 8000, enableHighAccuracy: false }));
    if (p) { state.gps = { lat: p.coords.latitude, lng: p.coords.longitude, t: Date.now() }; return { lat: state.gps.lat, lng: state.gps.lng, own: true }; }
  }
  return { lat: CENTER[0], lng: CENTER[1], own: false };
}
async function loadWeather(force, ask) {
  if (wx.busy) return;
  if (!force && wx.data && Date.now() - wx.data.at < 15 * 60000) { renderWeather(); return; }
  wx.busy = true;
  try {
    const pos = await wxPos(ask);
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${pos.lat.toFixed(3)}&longitude=${pos.lng.toFixed(3)}&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,relative_humidity_2m&hourly=temperature_2m,weather_code,precipitation_probability,is_day&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunset&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=2`;
    const r = await fetch(u); if (!r.ok) throw new Error('wx ' + r.status);
    const j = await r.json();
    let place = pos.own ? '' : t('wxArea');
    if (pos.own) { try { const g = await (await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=10&lat=${pos.lat}&lon=${pos.lng}`)).json(); place = g.address?.city || g.address?.town || g.address?.village || g.address?.county || ''; } catch {} }
    const now = Date.now(), hrs = [];
    (j.hourly?.time || []).forEach((tm, i) => { const ts = new Date(tm).getTime(); if (ts > now - 30 * 60000 && hrs.length < 6) hrs.push({ ts, t: j.hourly.temperature_2m[i], c: j.hourly.weather_code[i], p: j.hourly.precipitation_probability?.[i], d: j.hourly.is_day?.[i] }); });
    wx.data = { at: now, own: pos.own, place, t: j.current.temperature_2m, f: j.current.apparent_temperature, c: j.current.weather_code, d: j.current.is_day, w: j.current.wind_speed_10m, h: j.current.relative_humidity_2m,
      hi: j.daily.temperature_2m_max[0], lo: j.daily.temperature_2m_min[0], p: j.daily.precipitation_probability_max?.[0], hrs };
    ls.set('wx', wx.data);
  } catch (e) { console.warn('weather', e.message); }
  wx.busy = false; renderWeather();
}
function renderWeather() {
  const d = wx.data, b = $('#wx'); if (!b) return;
  if (!d) { b.hidden = true; return; }
  b.hidden = false;
  $('#wxIc').innerHTML = WX_IC[wxKind(d.c, d.d)]; $('#wxIc').className = 'wx-ic wk-' + wxKind(d.c, d.d);
  $('#wxT').textContent = Math.round(d.t) + '°';
  $('#wxD').textContent = t('wx_' + wxKind(d.c, d.d));
  b.setAttribute('aria-label', `${t('wxTitle')}: ${Math.round(d.t)}°F, ${t('wx_' + wxKind(d.c, d.d))}`);
  b.classList.toggle('stale', Date.now() - d.at > 3 * 3600000);
  if (!$('#wxPop').hidden) renderWxPop();
}
function renderWxPop() {
  const d = wx.data, el = $('#wxPop'); if (!d) return;
  const k = wxKind(d.c, d.d), loc = state.lang === 'es' ? 'es-US' : 'en-US';
  el.innerHTML = `<div class="wxp-head"><span class="wxp-ic wk-${k}">${WX_IC[k]}</span><div><b class="wxp-t">${Math.round(d.t)}°</b><span>${t('wx_' + k)}</span></div><button type="button" class="wxp-x" id="wxX" aria-label="${t('cancel')}">${ICON.x}</button></div>
    <div class="wxp-place">${WX_IC.pin}<span>${esc(d.place || '')}${d.own ? '' : ` · <button type="button" class="wxp-use" id="wxUse">${t('wxUseMine')}</button>`}</span></div>
    <div class="wxp-grid"><div><span>${t('wxHiLo')}</span><b>${Math.round(d.hi)}° / ${Math.round(d.lo)}°</b></div><div><span>${t('wxFeels')}</span><b>${Math.round(d.f)}°</b></div>
      <div><span>${WX_IC.drop}${t('wxRain')}</span><b>${d.p ?? 0}%</b></div><div><span>${WX_IC.wind}${t('wxWind')}</span><b>${Math.round(d.w)} mph</b></div></div>
    <div class="wxp-hrs">${d.hrs.map((h, i) => `<div><span>${i === 0 ? t('wxNow') : new Date(h.ts).toLocaleTimeString(loc, { hour: 'numeric' })}</span><i class="wk-${wxKind(h.c, h.d)}">${WX_IC[wxKind(h.c, h.d)]}</i><b>${Math.round(h.t)}°</b>${h.p ? `<small>${h.p}%</small>` : '<small>&nbsp;</small>'}</div>`).join('')}</div>
    <div class="wxp-foot">${t('wxUpdated', { w: ago(new Date(d.at).toISOString()) })} · Open-Meteo</div>`;
  $('#wxX').onclick = () => { el.hidden = true; };
  if ($('#wxUse')) $('#wxUse').onclick = () => loadWeather(true, true);
}

/* ---------- history paging: 90 days load at start, older chunks load when asked (Admin, QuickBooks) */
const HIST_DAYS = 90;
let histFrom = null, histBusy = false;
async function loadHistory(untilISO) {   // load everything older than what we have, back to untilISO
  if (!sb || !sbUser || !histFrom || histBusy || untilISO >= histFrom) return false;
  histBusy = true; toast(t('histLoading'));
  try {
    const [v, m] = await Promise.all([
      sb.from('ruta_visits').select('*').gte('created_at', untilISO).lt('created_at', histFrom).order('created_at', { ascending: true }).limit(20000),
      sb.from('ruta_store_meta').select('*').or('store_id.like.order:%,store_id.like.chat:%').gte('updated_at', untilISO).lt('updated_at', histFrom).limit(30000),
    ]);
    if (v.error || m.error) throw v.error || m.error;
    const have = new Set(state.visits.map(x => x.id));
    state.visits = v.data.filter(x => !have.has(x.id)).concat(state.visits);
    for (const r of m.data) if (!(r.store_id in state.meta)) state.meta[r.store_id] = r.data || {};
    histFrom = untilISO; bump(); refresh();
    toast(t('histLoaded', { n: v.data.length }));
    return true;
  } catch (e) { console.warn('history', e); toast(t('histFail')); return false; }
  finally { histBusy = false; }
}
const histLabel = () => histFrom ? t('histSince', { d: new Date(histFrom).toLocaleDateString(state.lang === 'es' ? 'es-US' : 'en-US', { month: 'short', day: 'numeric', year: 'numeric' }) }) : '';

/* ---------- shelf photos: shrunk on the phone (max 960px, JPEG ~70 KB), stored in Supabase Storage bucket "ruta-photos".
   Offline or upload error: kept on the phone and retried automatically. */
const PHOTO_BUCKET = 'ruta-photos';
let photoQ = ls.get('photoQ', []);
/* waiting photos live in localStorage AND IndexedDB, so app updates, a full localStorage or a cleared cache never lose them */
const savePhotoQ = () => { try { localStorage.setItem(LS + 'photoQ', JSON.stringify(photoQ)); } catch { try { localStorage.removeItem(LS + 'photoQ'); } catch {} } idb.set('photoQ', photoQ.slice()); };
(async () => {   // bring back anything only IndexedDB still has (e.g. localStorage was full or cleared)
  const saved = await idb.get('photoQ'); if (!Array.isArray(saved) || !saved.length) { if (photoQ.length) idb.set('photoQ', photoQ.slice()); return; }
  const have = new Set(photoQ.map(x => x.path)), add = saved.filter(x => x && x.path && x.data && !have.has(x.path));
  if (add.length) { photoQ = photoQ.concat(add); savePhotoQ(); renderPhotoPush(); setTimeout(flushPhotos, 2000); }
})();
function shrinkImage(file, max = 960, q = 0.62) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', q));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('image')); };
    img.src = url;
  });
}
const dataUrlBlob = d => { const [h, b] = d.split(','), bin = atob(b), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: (h.match(/:(.*?);/) || [])[1] || 'image/jpeg' }); };
function photoUrl(path) {
  const q = photoQ.find(x => x.path === path); if (q) return q.data;
  const c = syncCfg(); return c ? `${c.url.replace(/\/$/, '')}/storage/v1/object/public/${PHOTO_BUCKET}/${path}` : '';
}
async function uploadPhoto(item) {
  if (!sb || !sbUser || !navigator.onLine) return { ok: false, err: !navigator.onLine ? 'offline' : 'signin' };
  try {
    // upsert:false needs only the "insert" permission (upsert also needs select + update, which blocked uploads)
    const r = await sb.storage.from(PHOTO_BUCKET).upload(item.path, dataUrlBlob(item.data), { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' });
    if (!r.error) return { ok: true };
    const msg = String(r.error.message || r.error.error || ''), code = String(r.error.statusCode || r.error.status || '');
    if (/exist|duplicate/i.test(msg) || code === '409') return { ok: true };   // already uploaded earlier
    console.warn('photo upload', msg, code);
    return { ok: false, err: /bucket not found/i.test(msg) ? 'bucket' : /row-level|policy|unauthori|403|401/i.test(msg + code) ? 'perm' : /size|large|413/i.test(msg + code) ? 'size' : 'net', msg };
  } catch (e) { console.warn('photo upload', e); return { ok: false, err: 'net', msg: String(e && e.message || e) }; }
}
let photoBusy = null;
async function flushPhotos(manual) {
  if (photoBusy) return photoBusy;
  if (!photoQ.length) { renderPhotoPush(); return { sent: 0, left: 0 }; }
  if (!sb || !sbUser) { renderPhotoPush(); return { sent: 0, left: photoQ.length, err: 'signin' }; }
  if (!navigator.onLine) { renderPhotoPush(); return { sent: 0, left: photoQ.length, err: 'offline' }; }
  photoBusy = (async () => {
    const rest = [], sentItems = []; let err = '', msg = '';
    for (const it of photoQ.slice()) { const r = await uploadPhoto(it); if (r.ok) sentItems.push(it); else { rest.push(it); err = err || r.err; msg = msg || r.msg || ''; } }
    photoQ = photoQ.filter(x => !sentItems.includes(x));   // keeps failed ones and any taken while sending
    savePhotoQ();
    if (sentItems.length) { bump(); if (state.tab === 'admin') renderAdmin(); if (state.sel) openStore(state.sel); }
    return { sent: sentItems.length, left: photoQ.length, err, msg, items: sentItems };
  })();
  try { return await photoBusy; } finally { photoBusy = null; renderPhotoPush(); }
}
/* "Send photos now": anyone (driver, worker, boss) can push their waiting shelf photos right away, and the bosses get a chat alert */
async function pushPhotosNow(btn) {
  if (btn) { btn.disabled = true; btn.classList.add('busy'); }
  const before = photoQ.length;
  const r = await flushPhotos(true);
  if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
  if (r.sent) {
    const stores = [...new Set((r.items || []).map(it => { const v = state.visits.find(x => x.id === it.vid); return v && BYID[v.store_id] ? BYID[v.store_id].n : ''; }).filter(Boolean))];
    toast(r.left ? t('phSentSome', { n: r.sent, m: r.left }) : t('phSentAll', { n: r.sent }));
    try { await postChat(t('phChat', { n: r.sent, s: stores.slice(0, 3).join(', ') || '—' }), { photos: (r.items || []).map(it => it.path).slice(0, 8) }); } catch {}
    SFX.play('chat');
  } else if (!before) toast(t('phNothing'));
  else toast(t('phErr_' + (r.err || 'net')) + (r.msg && canAdmin() ? ' (' + r.msg.slice(0, 80) + ')' : ''));
  return r;
}
function renderPhotoPush() {
  let el = document.getElementById('phPush');
  const n = photoQ.length;
  if (!n) { if (el) el.hidden = true; return; }
  if (!el) { el = document.createElement('div'); el.id = 'phPush'; el.className = 'ph-push'; document.body.appendChild(el);
    el.addEventListener('click', e => { const b = e.target.closest('[data-phpush]'); if (b) pushPhotosNow(b); }); }
  el.hidden = false;
  el.innerHTML = `${ICON.cam}<span><b>${t('phWaiting', { n })}</b><small>${navigator.onLine ? t('phWaitSub') : t('phErr_offline')}</small></span><button type="button" class="btn sm ok" data-phpush>${photoBusy ? t('phSending') : t('phSendShort')}</button>`;
}
window.addEventListener('online', () => setTimeout(flushPhotos, 1500));
window.addEventListener('offline', renderPhotoPush);
document.addEventListener('click', e => {   // shelf photos posted in team chat: tap to view full size
  const b = e.target.closest('[data-chatph]'); if (!b || b.classList.contains('ph-err')) return;
  const box = document.createElement('div'); box.className = 'ph-view'; box.setAttribute('role', 'dialog');
  box.innerHTML = `<div class="phv-top"><div><b>${t('phTitle')}</b></div><button type="button" class="phv-x" aria-label="${t('cancel')}">${ICON.x}</button></div><img src="${esc(b.dataset.chatph)}" alt="">`;
  box.onclick = ev => { if (ev.target.closest('.phv-x') || ev.target === box) box.remove(); };
  document.body.appendChild(box);
});
setInterval(flushPhotos, 60000);
setTimeout(renderPhotoPush, 1200);
const photosOf = v => { const p = actOf(v)?.photos; return p && ((p.before || []).length || (p.after || []).length) ? p : null; };
function photoStrip(v, big) {
  const p = photosOf(v); if (!p) return '';
  const one = (side, arr) => arr.map((path, i) => `<button type="button" class="ph-th" data-photo="${esc(v.id)}" data-side="${side}" data-i="${i}"><img src="${esc(photoUrl(path))}" alt="${t('ph_' + side)}" loading="lazy" onerror="this.parentElement.classList.add('ph-err')"><span>${t('ph_' + side)}</span><em class="ph-miss">${t('phNotUp')}</em></button>`).join('');
  return `<div class="ph-strip${big ? ' big' : ''}">${one('before', p.before || [])}${one('after', p.after || [])}</div>`;
}
function photoViewer(vid, side, i) {
  const v = state.visits.find(x => x.id === vid); if (!v) return;
  const p = photosOf(v), s = BYID[v.store_id]; if (!p) return;
  const all = [].concat((p.before || []).map(x => ['before', x]), (p.after || []).map(x => ['after', x]));
  let k = Math.min(all.length - 1, side === 'after' ? (p.before || []).length + +i : +i);
  const box = document.createElement('div'); box.className = 'ph-view'; box.setAttribute('role', 'dialog');
  const draw = () => { const [sd, path] = all[k];
    box.innerHTML = `<div class="phv-top"><div><b>${esc(s?.n || '')}</b><span>${t('ph_' + sd)} · ${nameHtml(v.rep_name, false, v.rep_id)} · ${ago(v.created_at)}</span></div><button type="button" class="phv-x" aria-label="${t('cancel')}">${ICON.x}</button></div>
      <img src="${esc(photoUrl(path))}" alt="${t('ph_' + sd)}">
      ${all.length > 1 ? `<div class="phv-nav">${all.map(([s2], j) => `<button type="button" class="${j === k ? 'on' : ''}" data-k="${j}">${t('ph_' + s2)}</button>`).join('')}</div>` : ''}`; };
  draw(); document.body.appendChild(box);
  box.onclick = e => { const b = e.target.closest('[data-k]'); if (b) { k = +b.dataset.k; draw(); return; } if (e.target.closest('.phv-x') || e.target === box) box.remove(); };
}
function renderPhotos(V) {
  const el = $('#photoCard'); if (!el) return;
  const rows = V.filter(v => photosOf(v)).slice(0, 40);
  el.innerHTML = `<div class="card-h"><h2>${ICON.cam}<span>${t('phTitle')}</span></h2><span class="badge">${rows.length}</span></div>
    <p class="hint" style="margin-top:-4px">${t('phLede')}</p>
    <div class="btn-row ph-tools"><button type="button" class="btn sm ok" data-phpush>${ICON.cam}${photoQ.length ? t('phSendNowN', { n: photoQ.length }) : t('phSendNow')}</button><button type="button" class="btn sm" id="phReload">${ICON.undo}${t('phReload')}</button></div>
    ${rows.length ? `<div class="ph-grid">${rows.map(v => { const s = BYID[v.store_id]; return `<div class="ph-card"><div class="ph-card-h" data-open="${s.id}"><b>${esc(s.n)}</b><span class="muted">${esc(s.c)} · ${nameHtml(v.rep_name, false, v.rep_id)} · ${ago(v.created_at)}</span></div>${photoStrip(v, true)}<button type="button" class="link ph-ask" data-phask="${esc(v.id)}" hidden>${t('phAsk', { d: esc(v.rep_name || '—') })}</button></div>`; }).join('')}</div>` : `<div class="empty-st">${t('phEmpty')}</div>`}
    ${photoQ.length ? `<p class="hint">${t('phPending', { n: photoQ.length })}</p>` : ''}`;
  // show "ask driver" only under photos that never reached the cloud
  const mark = () => el.querySelectorAll('.ph-card').forEach(c => { const a = c.querySelector('.ph-ask'); if (a) a.hidden = !c.querySelector('.ph-err'); });
  el.querySelectorAll('.ph-card img').forEach(img => img.addEventListener('error', mark)); setTimeout(mark, 2500);
  el.onclick = async e => {
    if (e.target.closest('[data-phpush]')) { pushPhotosNow(e.target.closest('[data-phpush]')); return; }
    if (e.target.closest('#phReload')) { el.querySelectorAll('.ph-card img').forEach(img => { const u = img.getAttribute('src'); if (/^https?:/.test(u)) { img.parentElement.classList.remove('ph-err'); img.src = u.split('?')[0] + '?r=' + Date.now(); } }); setTimeout(mark, 2500); toast(t('phReloaded')); return; }
    const a = e.target.closest('[data-phask]'); if (a) { const v = state.visits.find(x => x.id === a.dataset.phask); if (!v) return; await postChat(t('phAskChat', { d: v.rep_name || '—', s: BYID[v.store_id]?.n || '' })); a.disabled = true; a.textContent = t('phAsked'); toast(t('phAsked')); }
  };
}

/* ---------- GPS-verified check-ins: the phone's location is checked when a visit is saved.
   Within GPS_RADIUS_M of the store pin = verified. Otherwise the visit is saved but doesn't count as covered until a boss approves it. */
const GPS_RADIUS_M = 250;
const gpsOf = v => state.meta['order:' + v.id]?.gps || null;
const gpsCounts = v => { const m = state.meta['order:' + v.id]; if (!m || m.deleted || !m.gps) return true; return !!(m.gps.ok || m.gpsOk || (m.proof === 'photo' && m.gps.lat == null)); };
const gpsPending = () => state.visits.filter(v => BYID[v.store_id] && gpsOf(v) && !gpsOf(v).ok && !(state.meta['order:' + v.id].proof === 'photo' && gpsOf(v).lat == null) && !state.meta['order:' + v.id].gpsOk && !state.meta['order:' + v.id].gpsNo && !state.meta['order:' + v.id].deleted).sort((a, b) => b.created_at.localeCompare(a.created_at));
const fmtDist = m => m == null ? '—' : m < 1000 ? Math.round(m) + ' m' : (m / 1609.34).toFixed(m < 16093 ? 1 : 0) + ' mi';
function gpsNow(onFix) {   // watch briefly and keep the most accurate fix: done at <= 20 m, or after 4 s if <= 65 m, at most 9 s
  return new Promise(res => {
    if (!navigator.geolocation) return res({ err: 'nogps' });
    let best = null, done = false, wid = null;
    const t0 = Date.now();
    const finish = r => { if (done) return; done = true; if (wid != null) navigator.geolocation.clearWatch(wid); clearTimeout(tm); clearTimeout(soft); res(r || best || { err: 'nogps' }); };
    const tm = setTimeout(() => finish(null), 9000);
    const soft = setTimeout(() => { if (best && best.acc <= 65) finish(best); }, 4000);
    try {
      wid = navigator.geolocation.watchPosition(p => {
        const a = p.coords.accuracy;
        const f = { lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(a == null || isNaN(a) ? 999 : a) };
        if (!best || f.acc < best.acc) best = f;
        if (onFix) onFix(best);
        if (f.acc <= 20 || (Date.now() - t0 > 4000 && f.acc <= 65)) finish(f);
      }, e => { if (e && e.code === 1) finish({ err: 'denied' }); }, { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 });
    } catch { finish({ err: 'nogps' }); }
  });
}
async function verifyAt(id, onFix) {
  const p = await gpsNow(onFix);
  if (p.err) return { ok: false, why: p.err, at: new Date().toISOString() };
  state.gps = { lat: p.lat, lng: p.lng, t: Date.now() };
  const r = v => Math.round(v * 1e4) / 1e4, base = { lat: r(p.lat), lng: r(p.lng), acc: p.acc, at: new Date().toISOString() };
  const c = ll(id);
  if (!c) {   // store has no pin yet: a precise phone fix teaches the map where it is
    if (p.acc <= 80) { await api.saveGeo(id, { lat: p.lat, lng: p.lng, q: 'manual', src: 'visit-gps' }); return Object.assign(base, { ok: true, why: 'learned', dist: 0 }); }
    return Object.assign(base, { ok: false, why: 'nopin' });
  }
  const dist = Math.round(hav(c, [p.lat, p.lng]) * 1609.34);
  return Object.assign(base, { dist, ok: dist <= GPS_RADIUS_M + Math.min(p.acc, 150), why: dist <= GPS_RADIUS_M + Math.min(p.acc, 150) ? 'near' : 'far' });
}
function gpsBadge(v) {
  const g = gpsOf(v); if (!g) return '';
  const m = state.meta['order:' + v.id] || {};
  if (g.ok) return `<span class="gps-b ok" title="${t('gpsOkT')}">${ICON.pin}${g.why === 'learned' ? t('gpsLearned') : t('gpsOk')}</span>`;
  if (m.gpsOk) return `<span class="gps-b ok">${ICON.pin}${t('gpsApproved', { r: esc(m.gpsOk.by || '') })}</span>`;
  if (m.proof === 'photo' && g.lat == null) return `<span class="gps-b proof">${ICON.cam}${t('proofBadge')}</span>`;
  return `<span class="gps-b bad">${ICON.pin}${t('gpsNo_' + g.why, { d: fmtDist(g.dist) })}</span>`;
}
async function gpsDecide(vid, kind) {
  const v = state.visits.find(x => x.id === vid); if (!v || !canAdmin()) return;
  const me = { by: myName(), id: state.user.id, at: new Date().toISOString() }, g = gpsOf(v) || {};
  if (kind === 'ok') await api.saveMeta('order:' + vid, { gpsOk: me });
  if (kind === 'no') await api.saveMeta('order:' + vid, { gpsNo: me });
  if (kind === 'pin' && g.lat != null) { await api.saveGeo(v.store_id, { lat: g.lat, lng: g.lng, q: 'manual', src: 'admin-from-visit' }); await api.saveMeta('order:' + vid, { gpsOk: Object.assign(me, { pin: true }) }); }
  await postChat(t('gpsChat_' + kind, { d: v.rep_name || '—', s: BYID[v.store_id]?.n || '' }), { mk: true, mkStore: v.store_id });
  bump(); refresh(); renderAdmin(); toast(t('saved'));
}
function renderGps() {
  const el = $('#gpsCard'); if (!el) return;
  const list = gpsPending(); el.hidden = !list.length;
  if (!list.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="card-h"><h2>${ICON.pin}<span>${t('gpsTitle')}</span><span class="badge winback">${list.length}</span></h2></div>
    <p class="hint" style="margin-top:-4px">${t('gpsLede', { r: GPS_RADIUS_M })}</p>
    ${list.slice(0, 30).map(v => { const g = gpsOf(v), s = BYID[v.store_id]; return `<div class="mk-row gps-row">
      <div class="fb-store" data-open="${s.id}"><b>${esc(s.n)}</b><span class="muted">${esc(fullAddr(s))}</span></div>
      <div class="fb-by"><span class="fb-lbl">${t('fbBy')}</span> ${nameHtml(v.rep_name, true, v.rep_id)} · <span class="kbadge k-${kindOf(v)}">${esc(outcomeLabel(v))}</span> · ${ago(v.created_at)}</div>
      <div>${gpsBadge(v)}${g.acc ? ` <span class="muted" style="font-size:12px">± ${fmtDist(g.acc)}</span>` : ''}</div>
      ${g.lat != null ? `<a class="muted gps-map" href="https://www.google.com/maps/dir/?api=1&origin=${g.lat},${g.lng}&destination=${encodeURIComponent(fullAddr(s))}" target="_blank" rel="noopener">${ICON.nav}${t('gpsSeeMap')}</a>` : ''}
      <div class="btn-row"><button type="button" class="btn sm ok" data-gps="ok" data-v="${v.id}">${ICON.check}${t('gpsApprove')}</button>${g.lat != null ? `<button type="button" class="btn sm" data-gps="pin" data-v="${v.id}">${ICON.pin}${t('gpsFixPin')}</button>` : ''}<button type="button" class="btn sm ghost" data-gps="no" data-v="${v.id}">${t('gpsReject')}</button></div></div>`; }).join('')}`;
}

/* ---------- push notifications on this device (Web Push). Subscriptions are saved as meta rows push:<user>:<device>;
   the Supabase Edge Function "notify" reads them and sends alerts when the app is closed. */
const pushKey = () => (window.RUTA_CONFIG || {}).vapidPublicKey || '';
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!pushKey();
function b64urlToU8(b) { const p = '='.repeat((4 - b.length % 4) % 4), s2 = atob((b + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s2, c => c.charCodeAt(0)); }
const deviceId = () => { let d = ls.get('deviceId', ''); if (!d) { d = uid().slice(0, 8); ls.set('deviceId', d); } return d; };
const swReady = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, rej) => setTimeout(() => rej(new Error('sw')), 4000))]);
async function pushState() {
  if (!pushSupported()) return isIOS() && !isStandalone() ? 'ioshome' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  try { const reg = await swReady(); const sub = await reg.pushManager.getSubscription(); return sub ? 'on' : 'off'; } catch { return 'unsupported'; }
}
async function pushEnable() {
  if (!sbUser) { toast(t('pushSignIn')); return; }
  try {
    const perm = await Notification.requestPermission(); if (perm !== 'granted') { toast(t('pushDenied')); renderPushUi(); return; }
    const reg = await swReady();
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToU8(pushKey()) });
    await api.saveMeta('push:' + state.user.id + ':' + deviceId(), { push: true, sub: sub.toJSON(), id: state.user.id, name: myName(), email: (sbUser.email || '').toLowerCase(), role: myRole(), lang: state.lang, ua: navigator.userAgent.slice(0, 120), at: new Date().toISOString() });
    toast(t('pushOn')); renderPushUi();
  } catch (e) { console.warn('push', e); toast(t('pushFail')); renderPushUi(); }
}
async function pushDisable() {
  try { const reg = await swReady(); const sub = await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch {}
  await api.saveMeta('push:' + state.user.id + ':' + deviceId(), { push: false, deleted: true, sub: null });
  toast(t('pushOff')); renderPushUi();
}
async function pushTest() {
  try { const reg = await swReady(); await reg.showNotification(t('pushTestT'), { body: t('pushTestB'), icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'ruta-test' }); } catch { toast(t('pushFail')); }
}
async function renderPushUi() {
  const el = $('#pushBox'); if (!el) return;
  const st = await pushState();
  el.innerHTML = `<div class="push-h">${ICON.bell}<b>${t('pushT')}</b><span class="badge ${st === 'on' ? 'ok' : ''}">${t('push_' + st)}</span></div>
    ${st === 'ioshome' ? `<button type="button" class="btn sm primary" id="iosHowBtn" style="margin:6px 0 4px">${ADDHOME_IC}${t('iosHow')}</button>` : ''}<p class="hint" style="margin:6px 0 8px">${st === 'ioshome' ? t('pushIos') : st === 'blocked' ? t('pushBlockedH') : st === 'unsupported' ? t('pushUnsup') : t('pushH')}</p>
    ${st === 'off' ? `<button type="button" class="btn sm primary" id="pushOnBtn">${ICON.bell}${t('pushEnable')}</button>` : st === 'on' ? `<div class="btn-row"><button type="button" class="btn sm" id="pushTestBtn">${t('pushTest')}</button><button type="button" class="btn sm ghost" id="pushOffBtn">${t('pushDisable')}</button></div>` : ''}`;
  $('#iosHowBtn')?.addEventListener('click', () => iosInstallPrompt(true));
  $('#pushOnBtn')?.addEventListener('click', pushEnable); $('#pushOffBtn')?.addEventListener('click', pushDisable); $('#pushTestBtn')?.addEventListener('click', pushTest);
}

function renderPrices() {
  if (!$('#pricesCard')) return;
  $('#pricesCard').innerHTML = `<div class="card-h"><h2>${t('prices')}</h2><span class="muted">${t('pricesSet', { n: PRODUCTS.filter(([p]) => priceOf(p) != null).length, t: PRODUCTS.length })}</span></div><p class="hint">${t('pricesHint')} ${t('pricesSync')}</p>
    <details class="qb-set"><summary>${t('pastePrices')}</summary><p class="hint">${t('pasteHint')}</p><textarea id="pricePaste" placeholder="Original Michelada Mix, 24.00&#10;Mango Michelada Cup, 18.50"></textarea><div class="btn-row" style="margin-top:8px"><button type="button" class="btn sm primary" id="priceImport">${t('pasteApply')}</button></div></details>
    <div class="price-grid">${PRODUCTS.map(([p]) => `<label>${esc(p)}<input type="number" inputmode="decimal" min="0" step="0.01" placeholder="$ / case" data-price="${esc(p)}" value="${priceOf(p) ?? ''}"></label>`).join('')}</div>`;
}
function renderAdmSettings() {
  const el = $('#admSetCard'); if (!el) return;
  const cyc = cycleDays();
  el.innerHTML = `<div class="card-h"><h2>${ICON.check}<span>${t('admSetT')}</span></h2></div>
    <label class="fld">${t('coverWindow')}<select id="cycleSel">${[7, 10, 15, 21, 30, 45, 60].map(n => `<option value="${n}"${n === cyc ? ' selected' : ''}>${t('days', { n })}</option>`).join('')}</select></label>
    <p class="hint" style="margin:0">${t('cycleHint', { d: cyc })}</p>`;
}

/* ---------- iPhone / iPad: install prompt. Shown only on iOS when the app runs in the browser instead of from the Home Screen,
   because Apple only allows notifications (and full-screen mode) for Home Screen apps. Never shown on PC or Android. */
const SHARE_IC = '<svg viewBox="0 0 24 24"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
const ADDHOME_IC = '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
function iosInstallPrompt(force) {
  if (!isIOS() || isStandalone()) return;
  if (!force && Date.now() - +ls.get('iosLater', 0) < 6 * 3600000) return;   // "not now" snoozes for 6 hours
  if ($('#iosSheet')) return;
  const ipad = /ipad/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const other = /crios|fxios|edgios/i.test(navigator.userAgent);   // Chrome / Firefox / Edge on iPhone
  const box = document.createElement('div'); box.id = 'iosSheet'; box.className = 'ios-wrap' + (ipad ? ' ipad' : '');
  const draw = () => {
    box.innerHTML = `<div class="ios-sheet" role="dialog" aria-modal="true" aria-labelledby="iosT">
      <div class="ios-lang"><button type="button" data-ioslang="en" class="${state.lang === 'en' ? 'on' : ''}">EN</button><button type="button" data-ioslang="es" class="${state.lang === 'es' ? 'on' : ''}">ES</button></div>
      <img class="ios-app" src="icons/apple-touch-icon.png" alt="Ruta360" width="72" height="72">
      <h2 id="iosT">${t('iosT')}</h2>
      <p class="ios-sub">${t('iosSub')}</p>
      <ol class="ios-steps">
        <li><span class="ios-n">1</span><span class="ios-ic">${SHARE_IC}</span><span>${other ? t('iosS1o') : ipad ? t('iosS1p') : t('iosS1')}</span></li>
        <li><span class="ios-n">2</span><span class="ios-ic">${ADDHOME_IC}</span><span>${t('iosS2')}</span></li>
        <li><span class="ios-n">3</span><span class="ios-ic ios-ic-app"><img src="icons/apple-touch-icon.png" alt=""></span><span>${t('iosS3')}</span></li>
      </ol>
      <div class="ios-why">${ICON.bell}<span>${t('iosWhy')}</span></div>
      <button type="button" class="btn primary ios-done" id="iosDone">${t('iosDone')}</button>
      <button type="button" class="ios-later" id="iosLater">${t('iosLater')}</button>
    </div>
    <div class="ios-arrow" aria-hidden="true">${SHARE_IC}<i></i></div>`;
    $('#iosDone').onclick = () => { box.classList.add('ios-out'); setTimeout(() => box.remove(), 250); toast(t('iosDoneT')); };
    $('#iosLater').onclick = () => { ls.set('iosLater', Date.now()); box.classList.add('ios-out'); setTimeout(() => box.remove(), 250); };
  };
  box.addEventListener('click', e => { const l = e.target.closest('[data-ioslang]'); if (l) { state.lang = l.dataset.ioslang; ls.set('lang', state.lang); applyI18n(); draw(); } });
  document.body.appendChild(box); draw();
}

/* ---------- refresh button for Home Screen apps (iPhone/Android standalone mode has no browser refresh) */
function setupAppRefresh() {
  const b = $('#appRefresh'); if (!b) return;
  const show = () => { b.hidden = !isStandalone(); };
  show(); matchMedia('(display-mode: standalone)').addEventListener?.('change', show);
  b.addEventListener('click', async () => {
    if (b.classList.contains('spin')) return;
    b.classList.add('spin');
    try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) { await reg.update(); if (reg.waiting) reg.waiting.postMessage('skipWaiting'); } } catch {}
    try { if (sb) await Promise.race([sb.auth.getSession(), new Promise(r => setTimeout(r, 1500))]); } catch {}
    setTimeout(() => location.reload(), 350);   // a refresh keeps the tab you're on
  });
}

/* ---------- team roles: bosses/admins and dev get a shine on their name; employees stay plain white ---------- */
/* Roles are tied to sign-in emails. Jesse: vibrant yellow BOSS, Genesis: vibrant blue BOSS/JEFA, Juan: red DEV.
   When one of them signs in, their account id is saved in the shared settings so everyone sees their style. */
const ROLE_EMAILS = { 'jesse@cejasmicheladas.com': 'boss', 'genesis@cejasmicheladas.com': 'bossb', 'eztv209@gmail.com': 'dev' };
const myRole = () => (sbUser && ROLE_EMAILS[String(sbUser.email || '').toLowerCase()]) || '';
const isHiddenRep = v => !!(state.settings.hiddenUsers || {})[v.rep_id || v.rep_name];
const roleById = id => (id && (state.settings.roles || {})[id]) || (id && id === state.user.id ? myRole() : '') || '';
function repIdByName(n) { if (!n) return ''; const roles = state.settings.roles || {}; const v = state.visits.find(x => x.rep_name === n && roles[x.rep_id]); return v ? v.rep_id : ''; }
const roleOf = (n, id) => roleById(id || repIdByName(n));
const ROLE_ICON = {
  boss: '<svg viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8Z"/></svg>',
  bossb: '<svg viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8Z"/></svg>',
  dev: '<svg viewBox="0 0 24 24"><path d="m8 7-5 5 5 5m8-10 5 5-5 5M14 4l-4 16"/></svg>',
};
function nameHtml(n, tag = true, id) {
  const r = roleOf(n, id), safe = esc(n || '—');
  if (!r) return `<span class="nm">${safe}</span>`;
  return `<span class="nm nm-${r}">${safe}</span>${tag ? `<span class="role-tag role-${r}">${ROLE_ICON[r]}${t(r === 'dev' ? 'roleDev' : r === 'bossb' ? 'roleBossF' : 'roleBoss')}</span>` : ''}`;
}
const canAdmin = () => !!myRole();   // only the signed-in accounts of Jesse, Genesis and Juan
const avClass = (n, id) => { const r = roleOf(n, id); return r ? ' av-' + r : ''; };

/* ---------- QuickBooks Desktop: analyze a month and build import files ----------
   Customers.csv + Items.csv -> File > Utilities > Import > Excel Files (Advanced Import)
   Invoices.iif              -> File > Utilities > Import > IIF Files                     */
const QB_NAME_MAX = 41, QB_ITEM_MAX = 31;
function qbCustomerNames() {
  const out = {}, used = new Set();
  for (const s of STORES) {
    let base = s.n.replace(/[:\t\r\n"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, QB_NAME_MAX).trim(), nm = base, i = 2;
    while (used.has(nm.toLowerCase())) { const suf = ' ' + i++; nm = base.slice(0, QB_NAME_MAX - suf.length).trim() + suf; }
    used.add(nm.toLowerCase()); out[s.id] = nm;
  }
  return out;
}
const qbItemName = p => skuName(p).replace(/[:\t"]/g, ' ').slice(0, QB_ITEM_MAX).trim();
const qbSettings = () => Object.assign({ ar: 'Accounts Receivable', income: 'Sales', next: 1001, terms: 'Net 30', itemType: 'Non-inventory Part' }, state.settings.qb || {});
const QB_YEARS = [2026, 2027, 2028, 2029];
const curMonth = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
function monthList() { const out = []; for (const y of QB_YEARS.slice().reverse()) for (let m = 12; m >= 1; m--) out.push(y + '-' + String(m).padStart(2, '0')); const c = curMonth(); if (!out.includes(c)) out.unshift(c); return out; }
const monthLabel = m => { const [y, mo] = m.split('-'); return new Date(+y, +mo - 1, 1).toLocaleDateString(state.lang === 'es' ? 'es-US' : 'en-US', { month: 'long', year: 'numeric' }); };
function analyzeMonth(m) {
  const [y, mo] = m.split('-').map(Number), start = new Date(y, mo - 1, 1), end = new Date(y, mo, 1);
  const vis = state.visits.filter(v => { const d = new Date(v.created_at); return d >= start && d < end; });
  const orders = vis.filter(v => v.outcome === 'order').sort((a, b) => a.created_at.localeCompare(b.created_at));
  const names = qbCustomerNames(), lines = [], issues = [], noLines = [], missingPrice = new Set(), unknown = [];
  const byCust = {}, bySku = {}, byRep = {};
  for (const v of orders) {
    const st = BYID[v.store_id]; if (!st) { unknown.push(v); continue; }
    const o = orderOf(v);
    if (!o || !Object.keys(o.items).length) { noLines.push(v); continue; }
    for (const [sku, n] of Object.entries(o.items)) {
      const pr = linePrice(o, sku); if (pr == null) missingPrice.add(sku);
      const amt = (pr || 0) * n;
      lines.push({ v, st, sku, n, pr, amt });
      (byCust[st.id] ||= { st, cases: 0, amt: 0, orders: new Set() }); byCust[st.id].cases += n; byCust[st.id].amt += amt; byCust[st.id].orders.add(v.id);
      (bySku[sku] ||= { cases: 0, amt: 0 }); bySku[sku].cases += n; bySku[sku].amt += amt;
      (byRep[v.rep_name || '—'] ||= { cases: 0, amt: 0, orders: new Set() }); byRep[v.rep_name || '—'].cases += n; byRep[v.rep_name || '—'].amt += amt; byRep[v.rep_name || '—'].orders.add(v.id);
    }
  }
  const invoiced = orders.filter(v => !noLines.includes(v) && !unknown.includes(v));
  if (missingPrice.size) issues.push({ k: 'price', bad: true, txt: t('qbIssuePrice', { n: missingPrice.size, list: [...missingPrice].map(skuName).join(', ') }) });
  if (noLines.length) issues.push({ k: 'nolines', bad: false, txt: t('qbIssueNoLines', { n: noLines.length }), stores: noLines.map(v => v.store_id) });
  const longNames = invoiced.filter(v => BYID[v.store_id].n.length > QB_NAME_MAX).length;
  if (longNames) issues.push({ k: 'names', bad: false, txt: t('qbIssueNames', { n: longNames }) });
  const ex = (state.settings.qbExported || {})[m];
  if (ex) issues.push({ k: 'dup', bad: false, txt: t('qbIssueDup', { w: new Date(ex.at).toLocaleDateString(), r: ex.by || '—', a: ex.from, b: ex.to }) });
  return { m, vis, orders, invoiced, lines, names, issues, byCust, bySku, byRep, missingPrice,
    total: lines.reduce((a, l) => a + l.amt, 0), cases: lines.reduce((a, l) => a + l.n, 0), ready: !missingPrice.size && invoiced.length > 0 };
}
const csvCell = v => { const x = String(v ?? ''); return /[",\n\r]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
const toCsv = rows => '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
const iifCell = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[·•–—]/g, '-').replace(/[^\x20-\x7E]/g, '').replace(/[\t\r\n]+/g, ' ').trim();
const qbDate = iso => { const d = new Date(iso); return (d.getMonth() + 1) + '/' + d.getDate() + '/' + d.getFullYear(); };
function downloadFile(name, text, type) {
  try {
    const blob = new Blob([text], { type: type || 'text/plain' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(t('downloaded', { f: name }));
  } catch { copyText(text); }
}
function qbCustomersCsv() {
  const names = qbCustomerNames();
  return toCsv([['Customer', 'Company', 'Bill to 1', 'Bill to 2', 'Bill to 3', 'Contact', 'Phone', 'Customer Type', 'Terms', 'Note'],
    ...STORES.map(s => { const m = state.meta[s.id] || {}; return [names[s.id], s.n, s.n, s.a, `${s.c}, CA`, m.buyer || '', m.phone || '', (COUNTIES.find(c => c.k === s.k) || {}).n || '', qbSettings().terms, chainOf(s).name || ''];})]);
}
function qbItemsCsv() {
  const q = qbSettings();
  return toCsv([['Item', 'Type', 'Description', 'Sales Price', 'Income Account'], ...PRODUCTS.map(([p]) => [qbItemName(p), q.itemType, 'El Cejas ' + p, priceOf(p) ?? '', q.income])]);
}
function docStart(m) { const ex = (state.settings.qbExported || {})[m]; return ex ? +ex.from : (+qbSettings().next || 1001); }
function docNumbers(A) { let n = docStart(A.m); const d = {}; for (const v of A.invoiced) if (A.lines.some(l => l.v === v)) d[v.id] = n++; return d; }
function qbInvoicesIif(A) {
  const q = qbSettings(); let num = +q.next || 1001; const out = [];
  out.push(['!TRNS', 'TRNSID', 'TRNSTYPE', 'DATE', 'ACCNT', 'NAME', 'AMOUNT', 'DOCNUM', 'MEMO', 'TERMS'].join('\t'));
  out.push(['!SPL', 'SPLID', 'TRNSTYPE', 'DATE', 'ACCNT', 'NAME', 'AMOUNT', 'DOCNUM', 'MEMO', 'QNTY', 'PRICE', 'INVITEM'].join('\t'));
  out.push('!ENDTRNS');
  const first = num;
  for (const v of A.invoiced) {
    const ls = A.lines.filter(l => l.v === v); if (!ls.length) continue;
    const tot = ls.reduce((a, l) => a + l.amt, 0), d = qbDate(v.created_at), doc = String(num++);
    out.push(['TRNS', '', 'INVOICE', d, iifCell(q.ar), iifCell(A.names[v.store_id]), tot.toFixed(2), doc, iifCell('Ruta360 · ' + (v.rep_name || '') + (noteText(v) ? ' · ' + noteText(v) : '')), iifCell(q.terms)].join('\t'));
    for (const l of ls) out.push(['SPL', '', 'INVOICE', d, iifCell(q.income), '', (-l.amt).toFixed(2), doc, iifCell('El Cejas ' + l.sku), String(-l.n), (l.pr || 0).toFixed(2), iifCell(qbItemName(l.sku))].join('\t'));
    out.push('ENDTRNS');
  }
  return { text: out.join('\r\n') + '\r\n', first, last: num - 1 };
}
function qbDetailCsv(A) {
  const doc = docNumbers(A);
  return toCsv([['Date', 'Invoice #', 'Customer', 'City', 'County', 'Chain', 'Sales rep', 'Item', 'Cases', 'Price per case', 'Amount'],
    ...A.lines.map(l => [qbDate(l.v.created_at), doc[l.v.id], A.names[l.st.id], l.st.c, (COUNTIES.find(c => c.k === l.st.k) || {}).n, chainOf(l.st).name, l.v.rep_name || '', qbItemName(l.sku), l.n, l.pr ?? '', l.amt.toFixed(2)])]);
}
function renderQb() {
  const el = $('#qbCard'); if (!el) return;
  const months = monthList(), m = el.dataset.month && months.includes(el.dataset.month) ? el.dataset.month : curMonth();
  el.dataset.month = m;
  const A = analyzeMonth(m), q = qbSettings();
  const top = (obj, f) => Object.entries(obj).sort((a, b) => b[1].amt - a[1].amt || b[1].cases - a[1].cases).slice(0, 8).map(f).join('');
  el.innerHTML = `<div class="card-h"><h2>${ICON.file}${t('qbTitle')}</h2><select id="qbMonth" style="width:auto;min-height:38px">${[...new Set(months.map(x => x.slice(0, 4)))].map(y => `<optgroup label="${y}">${months.filter(x => x.startsWith(y)).map(x => `<option value="${x}"${x === m ? ' selected' : ''}>${esc(monthLabel(x))}${x > curMonth() ? ' ·' : ''}</option>`).join('')}</optgroup>`).join('')}</select></div>
    <p class="hint">${t('qbIntro')}</p>
    <div class="qb-kpis"><div><b class="num">${A.invoiced.length}</b><span>${t('qbInvoices')}</span></div><div><b class="num">${fmtC(A.cases)}</b><span>${t('casesWord')}</span></div><div><b class="num">${fmtMoney2(A.total)}</b><span>${t('qbTotal')}</span></div><div><b class="num">${Object.keys(A.byCust).length}</b><span>${t('qbCustomers')}</span></div></div>
    <div class="qb-check">
      <div class="qb-li ${A.invoiced.length ? 'ok' : 'warn'}">${A.invoiced.length ? ICON.check : ICON.eye}<span>${A.invoiced.length ? t('qbOkOrders', { n: A.invoiced.length, v: A.vis.length }) : t('qbNoOrders')}</span></div>
      <div class="qb-li ${A.missingPrice.size ? 'bad' : 'ok'}">${A.missingPrice.size ? ICON.eye : ICON.check}<span>${A.missingPrice.size ? '' : t('qbOkPrices')}${A.issues.filter(i => i.k === 'price').map(i => esc(i.txt)).join('')}</span></div>
      ${A.issues.filter(i => i.k !== 'price').map(i => `<div class="qb-li warn">${ICON.eye}<span>${esc(i.txt)}</span></div>`).join('')}
    </div>
    ${A.lines.length ? `<div class="grid2 qb-tops"><div><h3>${t('qbBySku')}</h3><div class="bars">${top(A.bySku, ([k, o]) => `<div class="bar-row"><span class="bl">${esc(skuName(k))}</span><span class="bt"><i style="width:${o.cases / Math.max(...Object.values(A.bySku).map(x => x.cases)) * 100}%"></i></span><span class="bv">${fmtC(o.cases)}</span></div>`)}</div></div>
      <div><h3>${t('qbByCustomer')}</h3><div class="bars">${top(A.byCust, ([k, o]) => `<div class="bar-row click" data-open="${k}"><span class="bl">${esc(o.st.n)}</span><span class="bt"><i style="width:${o.cases / Math.max(...Object.values(A.byCust).map(x => x.cases)) * 100}%"></i></span><span class="bv">${fmtC(o.cases)}</span></div>`)}</div></div></div>` : ''}
    <details class="qb-set"><summary>${t('qbSettings')}</summary>
      <div class="qb-grid">
        <label class="fld">${t('qbAr')}<input type="text" data-qb="ar" value="${esc(q.ar)}"></label>
        <label class="fld">${t('qbIncome')}<input type="text" data-qb="income" value="${esc(q.income)}"></label>
        <label class="fld">${t('qbNext')}<input type="number" data-qb="next" value="${esc(q.next)}" min="1"></label>
        <label class="fld">${t('qbTerms')}<input type="text" data-qb="terms" value="${esc(q.terms)}"></label>
      </div><p class="hint">${t('qbSetHint')}</p></details>
    <div class="qb-report"><div><b>${t('xlCardTitle', { m: esc(monthLabel(m)) })}</b><small>${t('xlCardSub')}</small></div><button type="button" class="btn primary" data-qbdl="excel">${ICON.file}${t('xlButton')}</button></div>
    <div class="qb-steps">
      <div class="qb-step"><span class="n">1</span><div><b>${t('qbStep1')}</b><small>${t('qbStep1s')}</small></div><button type="button" class="btn sm" data-qbdl="customers">${ICON.file}Customers.csv</button></div>
      <div class="qb-step"><span class="n">2</span><div><b>${t('qbStep2')}</b><small>${t('qbStep2s')}</small></div><button type="button" class="btn sm" data-qbdl="items">${ICON.file}Items.csv</button></div>
      <div class="qb-step"><span class="n">3</span><div><b>${t('qbStep3', { m: esc(monthLabel(m)) })}</b><small>${t('qbStep3s')}</small></div><button type="button" class="btn sm primary" data-qbdl="invoices"${A.ready ? '' : ' disabled'}>${ICON.file}Invoices.iif</button></div>
      <div class="qb-step"><span class="n">4</span><div><b>${t('qbStep4')}</b><small>${t('qbStep4s')}</small></div><button type="button" class="btn sm" data-qbdl="detail"${A.lines.length ? '' : ' disabled'}>${ICON.file}Sales-detail.csv</button></div>
    </div>`;
}
/* ---------- organized monthly Excel report for the bosses and the accountant ---------- */
function loadScript(src) { return new Promise((res, rej) => { if (document.querySelector(`script[src="${src}"]`)) return res(); const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); }); }
async function qbExcelReport(A) {
  toast(t('xlBuilding'));
  try { await loadScript('vendor/exceljs.min.js'); } catch { toast(t('xlFail')); return; }
  const wb = new ExcelJS.Workbook(); wb.creator = 'Ruta360'; wb.created = new Date();
  const RED = 'FFC40018', INK = 'FF1A1A1A', ZEBRA = 'FFF6F6F7', MONEY = '$#,##0.00', CASES = '#,##0.##';
  const doc = docNumbers(A), cnty = s => (COUNTIES.find(c => c.k === s.k) || {}).n || '', month = monthLabel(A.m);
  const xd = iso => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000); };   // Excel shows local time
  const sheet = (name, title, cols, rows, opts = {}) => {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 3 }], properties: { tabColor: { argb: opts.tab || RED } }, pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '3:3' } });
    ws.mergeCells(1, 1, 1, cols.length); const tc = ws.getCell(1, 1);
    tc.value = title; tc.font = { bold: true, size: 15, color: { argb: INK } };
    ws.mergeCells(2, 1, 2, cols.length); const sc = ws.getCell(2, 1);
    sc.value = `El Cejas · ${month} · ${t('xlGenerated')} ${new Date().toLocaleDateString()}${state.user.name ? ' · ' + state.user.name : ''}`; sc.font = { size: 10, color: { argb: 'FF777777' } };
    const hr = ws.getRow(3); cols.forEach((c, i) => { const cell = hr.getCell(i + 1); cell.value = c.h; cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: RED } }; cell.alignment = { vertical: 'middle', horizontal: c.num ? 'right' : 'left', wrapText: true }; ws.getColumn(i + 1).width = c.w || 16; if (c.fmt) ws.getColumn(i + 1).numFmt = c.fmt; });
    hr.height = 22;
    rows.forEach((r, ri) => { const row = ws.addRow(r); if (ri % 2) row.eachCell({ includeEmpty: true }, cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA } }; }); cols.forEach((c, i) => { if (c.num) row.getCell(i + 1).alignment = { horizontal: 'right' }; }); });
    if (opts.totals && rows.length) {
      const tr = ws.addRow(cols.map((c, i) => i === 0 ? t('xlTotal') : c.sum ? { formula: `SUM(${ws.getColumn(i + 1).letter}4:${ws.getColumn(i + 1).letter}${rows.length + 3})` } : ''));
      tr.eachCell({ includeEmpty: true }, cell => { cell.font = { bold: true }; cell.border = { top: { style: 'medium', color: { argb: RED } } }; });
    }
    if (rows.length) ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + rows.length, column: cols.length } };
    if (!rows.length) ws.addRow([t('xlEmpty')]).getCell(1).font = { italic: true, color: { argb: 'FF888888' } };
    return ws;
  };
  // 1. Read me / summary
  const rm = wb.addWorksheet(t('xlReadme'), { properties: { tabColor: { argb: 'FF111111' } }, pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  rm.getColumn(1).width = 34; rm.getColumn(2).width = 70;
  const put = (a, b, st) => { const r = rm.addRow([a, b]); if (st) r.getCell(1).font = st; return r; };
  rm.mergeCells('A1:B1'); rm.getCell('A1').value = t('xlTitle'); rm.getCell('A1').font = { bold: true, size: 18, color: { argb: RED } };
  rm.mergeCells('A2:B2'); rm.getCell('A2').value = `${month} · ${t('xlGenerated')} ${new Date().toLocaleString()}${state.user.name ? ' · ' + state.user.name : ''}`; rm.getCell('A2').font = { color: { argb: 'FF777777' } };
  rm.addRow([]);
  put(t('xlSummary'), '', { bold: true, size: 13 });
  const kv = [[t('qbInvoices'), A.invoiced.length], [t('xlCases'), A.cases], [t('xlSales'), A.total], [t('qbCustomers'), Object.keys(A.byCust).length], [t('xlVisits'), A.vis.length], [t('xlInvRange'), A.invoiced.length ? `${docStart(A.m)} – ${docStart(A.m) + A.invoiced.length - 1}` : '—']];
  kv.forEach(([a, b], i) => { const r = put(a, b); if (i === 2) r.getCell(2).numFmt = MONEY; r.getCell(2).alignment = { horizontal: 'left' }; r.getCell(2).font = { bold: true }; });
  rm.addRow([]);
  put(t('xlSheets'), '', { bold: true, size: 13 });
  [[t('xlShInvoices'), t('xlShInvoicesD')], [t('xlShLines'), t('xlShLinesD')], [t('xlShCust'), t('xlShCustD')], [t('xlShProd'), t('xlShProdD')], [t('xlShRep'), t('xlShRepD')], [t('xlShArea'), t('xlShAreaD')], [t('xlShVisits'), t('xlShVisitsD')], [t('xlShPrices'), t('xlShPricesD')]].forEach(([a, b]) => put(a, b, { bold: true }));
  rm.addRow([]);
  put(t('xlQbSteps'), '', { bold: true, size: 13 });
  [t('xlQb1'), t('xlQb2'), t('xlQb3'), t('xlQb4')].forEach((x, i) => put(`${i + 1}.`, x));
  rm.addRow([]);
  put(t('xlNotes'), t('xlNotesD')).getCell(2).alignment = { wrapText: true };
  rm.eachRow(r => { r.getCell(2).alignment = Object.assign({ wrapText: true, vertical: 'top' }, r.getCell(2).alignment || {}); });
  // 2. Invoices
  const invRows = A.invoiced.filter(v => doc[v.id]).map(v => { const ls = A.lines.filter(l => l.v === v), st = BYID[v.store_id];
    return [doc[v.id], xd(v.created_at), A.names[st.id], st.c, cnty(st), chainOf(st).name || t('independent'), v.rep_name || '', ls.map(l => `${l.n} ${qbItemName(l.sku)}`).join(', '), ls.reduce((a, l) => a + l.n, 0), ls.reduce((a, l) => a + l.amt, 0)]; });
  sheet(t('xlShInvoices'), t('xlShInvoices') + ' · ' + month, [{ h: t('xlInv'), w: 11 }, { h: t('xlDate'), w: 12, fmt: 'mm/dd/yyyy' }, { h: t('xlCustomer'), w: 32 }, { h: t('city'), w: 14 }, { h: t('xlCounty'), w: 13 }, { h: t('xlChain'), w: 18 }, { h: t('xlRep'), w: 14 }, { h: t('xlItems'), w: 46 }, { h: t('xlCases'), w: 9, num: 1, sum: 1, fmt: CASES }, { h: t('xlAmount'), w: 13, num: 1, sum: 1, fmt: MONEY }], invRows, { totals: true });
  // 3. Invoice lines
  sheet(t('xlShLines'), t('xlShLines') + ' · ' + month, [{ h: t('xlInv'), w: 11 }, { h: t('xlDate'), w: 12, fmt: 'mm/dd/yyyy' }, { h: t('xlCustomer'), w: 32 }, { h: t('xlItem'), w: 26 }, { h: t('xlDesc'), w: 40 }, { h: t('xlCases'), w: 9, num: 1, sum: 1, fmt: CASES }, { h: t('xlPrice'), w: 12, num: 1, fmt: MONEY }, { h: t('xlAmount'), w: 13, num: 1, sum: 1, fmt: MONEY }],
    A.lines.map(l => [doc[l.v.id], xd(l.v.created_at), A.names[l.st.id], qbItemName(l.sku), 'El Cejas ' + l.sku, l.n, l.pr ?? 0, l.amt]), { totals: true });
  // 4. Sales by customer
  sheet(t('xlShCust'), t('xlShCust') + ' · ' + month, [{ h: t('xlCustomer'), w: 34 }, { h: t('city'), w: 14 }, { h: t('xlCounty'), w: 13 }, { h: t('xlChain'), w: 18 }, { h: t('qbInvoices'), w: 10, num: 1, sum: 1 }, { h: t('xlCases'), w: 10, num: 1, sum: 1, fmt: CASES }, { h: t('xlAmount'), w: 14, num: 1, sum: 1, fmt: MONEY }],
    Object.values(A.byCust).sort((a, b) => b.amt - a.amt || b.cases - a.cases).map(o => [A.names[o.st.id], o.st.c, cnty(o.st), chainOf(o.st).name || t('independent'), o.orders.size, o.cases, o.amt]), { totals: true, tab: 'FF0A84FF' });
  // 5. Sales by product
  sheet(t('xlShProd'), t('xlShProd') + ' · ' + month, [{ h: t('xlItem'), w: 28 }, { h: t('xlPack'), w: 14 }, { h: t('xlCases'), w: 10, num: 1, sum: 1, fmt: CASES }, { h: t('xlPrice'), w: 12, num: 1, fmt: MONEY }, { h: t('xlAmount'), w: 14, num: 1, sum: 1, fmt: MONEY }, { h: t('xlShare'), w: 11, num: 1, fmt: '0.0%' }],
    Object.entries(A.bySku).sort((a, b) => b[1].cases - a[1].cases).map(([k, o]) => [qbItemName(k), skuPack(k), o.cases, o.cases && o.amt ? o.amt / o.cases : (priceOf(k) ?? 0), o.amt, A.total ? o.amt / A.total : (A.cases ? o.cases / A.cases : 0)]), { totals: true, tab: 'FFFFB800' });
  // 6. Sales by rep
  const visBy = {}; A.vis.forEach(v => { (visBy[v.rep_name || '—'] ||= { visits: 0, stores: new Set() }); visBy[v.rep_name || '—'].visits++; visBy[v.rep_name || '—'].stores.add(v.store_id); });
  const reps = [...new Set([...Object.keys(visBy), ...Object.keys(A.byRep)])];
  sheet(t('xlShRep'), t('xlShRep') + ' · ' + month, [{ h: t('xlRep'), w: 20 }, { h: t('xlVisits'), w: 10, num: 1, sum: 1 }, { h: t('xlStores'), w: 12, num: 1, sum: 1 }, { h: t('qbInvoices'), w: 10, num: 1, sum: 1 }, { h: t('xlCases'), w: 10, num: 1, sum: 1, fmt: CASES }, { h: t('xlAmount'), w: 14, num: 1, sum: 1, fmt: MONEY }],
    reps.map(r => [r, visBy[r]?.visits || 0, visBy[r]?.stores.size || 0, A.byRep[r]?.orders.size || 0, A.byRep[r]?.cases || 0, A.byRep[r]?.amt || 0]).sort((a, b) => b[5] - a[5] || b[1] - a[1]), { totals: true, tab: 'FF3DDC84' });
  // 7. By county and chain
  const grp = f => { const g = {}; A.lines.forEach(l => { const k = f(l.st); (g[k] ||= { cases: 0, amt: 0, cust: new Set() }); g[k].cases += l.n; g[k].amt += l.amt; g[k].cust.add(l.st.id); }); return Object.entries(g).sort((a, b) => b[1].amt - a[1].amt || b[1].cases - a[1].cases); };
  const areaRows = [...grp(cnty).map(([k, o]) => [t('xlCounty'), k, o.cust.size, o.cases, o.amt]), ...grp(s => chainOf(s).name || t('independent')).map(([k, o]) => [t('xlChain'), k, o.cust.size, o.cases, o.amt])];
  sheet(t('xlShArea'), t('xlShArea') + ' · ' + month, [{ h: t('xlGroup'), w: 12 }, { h: t('xlName'), w: 26 }, { h: t('qbCustomers'), w: 11, num: 1 }, { h: t('xlCases'), w: 10, num: 1, fmt: CASES }, { h: t('xlAmount'), w: 14, num: 1, fmt: MONEY }], areaRows, { tab: 'FFB07CFF' });
  // 8. Visit log
  sheet(t('xlShVisits'), t('xlShVisits') + ' · ' + month, [{ h: t('xlDate'), w: 18, fmt: 'mm/dd/yyyy h:mm AM/PM' }, { h: t('xlRep'), w: 14 }, { h: t('xlCustomer'), w: 32 }, { h: t('city'), w: 14 }, { h: t('xlCounty'), w: 13 }, { h: t('xlOutcome'), w: 22 }, { h: t('xlCases'), w: 9, num: 1, fmt: CASES }, { h: t('xlInv'), w: 10 }, { h: t('note'), w: 44 }],
    [...A.vis].sort((a, b) => a.created_at.localeCompare(b.created_at)).filter(v => BYID[v.store_id]).map(v => { const st = BYID[v.store_id]; return [xd(v.created_at), v.rep_name || '', A.names[st.id], st.c, cnty(st), outcomeLabel(v), v.cases || '', doc[v.id] || '', noteText(v)]; }), { tab: 'FF8A8F98' });
  // 9. Price list
  sheet(t('xlShPrices'), t('xlShPrices'), [{ h: t('xlItem'), w: 28 }, { h: t('xlDesc'), w: 42 }, { h: t('xlPack'), w: 14 }, { h: t('xlPrice'), w: 14, num: 1, fmt: MONEY }, { h: t('xlIncomeAcct'), w: 16 }],
    PRODUCTS.map(([p]) => [qbItemName(p), 'El Cejas ' + p, skuPack(p), priceOf(p) ?? null, qbSettings().income]), { tab: 'FFC40018' });
  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(`El-Cejas-Monthly-Report-${A.m}.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}
function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast(t('downloaded', { f: name }));
}
/* paste a price list: "Product, price" per line */
function importPrices(text) {
  const prices = Object.assign({}, state.settings.prices); let n = 0; const miss = [];
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\s*"?(.+?)"?\s*[,\t;:]\s*\$?\s*([\d.]+)\s*$/); if (!m) continue;
    const key = m[1].toLowerCase().replace(/\s+/g, ' ').trim();
    const p = PRODUCTS.map(x => x[0]).find(x => x.toLowerCase() === key || skuName(x).toLowerCase() === key || qbItemName(x).toLowerCase() === key);
    if (p) { prices[p] = +m[2]; n++; } else miss.push(m[1]);
  }
  return { prices, n, miss };
}
const qbSoon = debounce(() => renderQb(), 600);   // wait so a tap on an export button right after editing a price still lands
function qbAction(kind) {
  const m = $('#qbCard').dataset.month, A = analyzeMonth(m), tag = m;
  if (kind === 'customers') downloadFile('Ruta360-Customers.csv', qbCustomersCsv(), 'text/csv');
  if (kind === 'items') downloadFile('Ruta360-Items.csv', qbItemsCsv(), 'text/csv');
  if (kind === 'excel') { qbExcelReport(A); return; }
  if (kind === 'detail') downloadFile(`Ruta360-Sales-detail-${tag}.csv`, qbDetailCsv(A), 'text/csv');
  if (kind === 'invoices') {
    if (!A.ready) { toast(t('qbFixFirst')); return; }
    const r = qbInvoicesIif(A);
    downloadFile(`Ruta360-Invoices-${tag}.iif`, r.text, 'text/plain');
    const ex = Object.assign({}, state.settings.qbExported || {}); ex[m] = { at: new Date().toISOString(), by: state.user.name || '', from: r.first, to: r.last };
    api.saveSetting('qbExported', ex);
    api.saveSetting('qb', Object.assign({}, qbSettings(), { next: r.last + 1 })).then(renderQb);
  }
}

/* ---------- team chat (stored in ruta_store_meta as 'chat:' rows, so no database changes are needed) ---------- */
const isChatId = id => String(id).startsWith('chat:');
function chatMsgs() {
  return Object.entries(state.meta).filter(([id, m]) => isChatId(id) && m && m.chat && !m.deleted)
    .map(([id, m]) => ({ id, ...m })).sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(-150);
}
function unreadChat() { const seen = ls.get('chatSeen', ''); return chatMsgs().filter(m => m.at > seen && m.rep_id !== state.user.id).length; }
function renderChatBadge() { const n = unreadChat(), b = $('#chatBadge'); if (!b) return; b.hidden = !n || state.tab === 'team'; b.textContent = n > 9 ? '9+' : n; }
function renderChat() {
  const list = $('#chatList'); if (!list) return;
  const msgs = chatMsgs(), atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
  let lastDay = '';
  list.innerHTML = msgs.length ? msgs.map(m => {
    const mine = m.rep_id === state.user.id, d = new Date(m.at), day = d.toDateString();
    const sep = day !== lastDay ? `<div class="chat-day">${esc(d.toLocaleDateString(state.lang === 'es' ? 'es-US' : 'en-US', { weekday: 'short', month: 'short', day: 'numeric' }))}</div>` : ''; lastDay = day;
    return `${sep}<div class="msg${mine ? ' mine' : ''}${m.fb ? ' msg-fb' : ''}${roleOf(m.rep, m.rep_id) ? ' role-' + roleOf(m.rep, m.rep_id) + '-msg' : ''}"><span class="av${avClass(m.rep, m.rep_id)}">${esc((m.rep || '?').slice(0, 2).toUpperCase())}</span><div class="bubble"><div class="mh"><b>${nameHtml(m.rep, true, m.rep_id)}</b><span>${esc(d.toLocaleTimeString(state.lang === 'es' ? 'es-US' : 'en-US', { hour: 'numeric', minute: '2-digit' }))}</span>${mine ? `<button type="button" class="msg-x" data-delmsg="${esc(m.id)}" aria-label="${t('delete')}">${ICON.x}</button>` : ''}</div>${m.fb ? `<div class="mb-fb" data-open="${esc(m.fbStore || '')}"><span class="stars-sm ${m.fbStars <= 3 ? 'low' : 'high'}">${'★'.repeat(m.fbStars || 0)}<i>${'★'.repeat(5 - (m.fbStars || 0))}</i></span><span>${ICON.check}${t('fbStep_' + m.fbStep)}</span></div>` : ''}<div class="mb">${esc(m.body)}</div>${Array.isArray(m.photos) && m.photos.length ? `<div class="chat-ph">${m.photos.slice(0, 8).map(pth => `<button type="button" class="ph-th" data-chatph="${esc(photoUrl(pth))}"><img src="${esc(photoUrl(pth))}" alt="" loading="lazy" onerror="this.parentElement.classList.add('ph-err')"><em class="ph-miss">${t('phNotUp')}</em></button>`).join('')}</div>` : ''}${m.fb && m.fbText ? `<div class="mb-q">“${esc(m.fbText)}”</div>` : ''}${m.fb && m.fbFor === state.user.id ? `<div class="mb-you">${t('fbYours')}</div>` : ''}</div></div>`;
  }).join('') : `<div class="empty-st">${t('chatEmpty')}</div>`;
  $('#chatMeta').textContent = sb && sbUser ? t('chatLive') : t('chatLocal');
  if (atBottom || list.dataset.init !== '1') { list.scrollTop = list.scrollHeight; list.dataset.init = '1'; }
  if (state.tab === 'team' && !document.hidden) ls.set('chatSeen', msgs.length ? msgs[msgs.length - 1].at : '');
  renderChatBadge();
}
async function sendChat(body) {
  body = body.trim(); if (!body) return;
  const at = new Date().toISOString(), id = 'chat:' + at + ':' + uid().slice(0, 6);
  await api.saveMeta(id, { chat: true, body: body.slice(0, 500), rep: state.user.name || '—', rep_id: state.user.id, at });
  SFX.play(myRole() ? 'chat-' + myRole() : 'chat');
  renderChat();
}

function clearActivityModal() {
  if (!canAdmin()) return;
  $('#modalCard').innerHTML = `<h2>${t('actClearTitle')}</h2>
    <p class="hint" style="margin-top:-4px">${t('actClearInfo')}</p>
    <label class="chk"><input type="checkbox" id="actSure"> <span>${t('actClearSure')}</span></label>
    <div class="btn-row" style="margin-top:12px"><button type="button" class="btn ghost" id="acCancel">${t('cancel')}</button><button type="button" class="btn primary" id="acGo" style="flex:1" disabled>${t('actClearBtn')}</button></div>`;
  $('#modal').hidden = false;
  $('#actSure').onchange = e => { $('#acGo').disabled = !e.target.checked; };
  $('#acCancel').onclick = () => { $('#modal').hidden = true; };
  $('#acGo').onclick = async () => {
    const prev = state.settings.actCleared || null;
    const rec = { at: new Date().toISOString(), by: state.user.name || '', id: state.user.id };
    const log = (state.settings.actClearLog || []).concat([rec]).slice(-50);
    await api.saveSetting('actCleared', rec); await api.saveSetting('actClearLog', log);
    $('#modal').hidden = true; renderActivity(); if (state.tab === 'team') renderTeam();
    toast(t('actCleared'), { label: t('undo'), fn: async () => { await api.saveSetting('actCleared', prev); await api.saveSetting('actClearLog', log.slice(0, -1)); renderActivity(); if (state.tab === 'team') renderTeam(); } });
  };
}

/* ---------- live activity carousel (map) ---------- */
let actTimer = null, actNewest = null;
function renderActivity() {
  const el = $('#activity'); if (!el) return;
  const hidden = ls.get('actHidden', false);
  const cl = state.settings.actCleared, since = Math.max(Date.now() - 7 * DAY, cl ? new Date(cl.at).getTime() : 0);
  const recent = state.visits.filter(v => BYID[v.store_id] && new Date(v.created_at).getTime() > since).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 10);
  const todo = VIEW().filter(needsCheck).length;
  const oc = { order: t('oOrder'), noorder: t('oNoOrder'), followup: t('oFollow'), closed: t('oClosed') };
  el.classList.toggle('min', hidden);
  if (hidden) {
    el.innerHTML = `<button type="button" class="act-pill" id="actShow"><i class="live-dot"></i>${t('activity')}${recent.length ? ` <b>${recent.length}</b>` : ''}</button>`;
    clearInterval(actTimer); return;
  }
  const cards = recent.map(v => { const st = BYID[v.store_id], ok = COVER_OUTCOMES.has(v.outcome);
    return `<button type="button" class="act-card${v.id === actNewest ? ' fresh' : ''}" data-open="${st.id}"><span class="act-av ${ok ? 'ok' : ''}">${ok ? ICON.check : esc((v.rep_name || '?').slice(0, 1).toUpperCase())}</span><span class="act-tx"><b>${esc(st.n)}</b><small>${nameHtml(v.rep_name, false, v.rep_id)} · ${esc(outcomeLabel(v))} · ${ago(v.created_at)}</small></span></button>`; }).join('');
  el.innerHTML = `<div class="act-head"><span><i class="live-dot"></i>${t('activity')}</span><span class="act-acts">${canAdmin() ? `<button type="button" class="link act-clear" id="actClear">${t('actClear')}</button>` : ''}<button type="button" class="link" data-go="team">${t('seeAll')} ›</button><button type="button" class="act-x" id="actHide" aria-label="${t('hide')}">${ICON.x}</button></span></div>
    <div class="act-track" id="actTrack">
      <button type="button" class="act-card todo" data-todo="1"><span class="act-av eye">${ICON.eye}</span><span class="act-tx"><b>${t('todoCard', { n: todo })}</b><small>${t('todoSub')}</small></span></button>
      ${cards || `<div class="act-card empty"><span class="act-tx"><b>${t('actEmpty')}</b><small>${t('actEmptySub')}</small></span></div>`}
    </div>`;
  clearInterval(actTimer);
  const tr = $('#actTrack');
  if (recent.length && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let hold = 0;
    ['pointerdown', 'touchstart', 'wheel'].forEach(ev => tr.addEventListener(ev, () => { hold = Date.now(); }, { passive: true }));
    actTimer = setInterval(() => {
      if (Date.now() - hold < 8000 || document.hidden || state.tab !== 'map') return;
      const max = tr.scrollWidth - tr.clientWidth;
      if (tr.scrollLeft >= max - 4) tr.scrollTo({ left: 0, behavior: 'smooth' });
      else tr.scrollBy({ left: tr.querySelector('.act-card').offsetWidth + 8, behavior: 'smooth' });
    }, 4500);
  }
}

/* ---------- route view ---------- */
let lastRoute = null;
function renderRoute() {
  const R = lastRoute = computeRoute();
  const total = R.done.length + R.order.length + R.noGeo.length;
  $('#routeProg').style.width = total ? (R.done.length / total * 100) + '%' : '0';
  $('#routeStats').textContent = total ? t('doneOf', { d: R.done.length, t: total }) : '';
  // territory + city chips
  $('#terrChips').innerHTML = viewRegions().map(r => `<button type="button" class="chip" data-load-reg="${r.k}"><span class="d" style="background:${r.c}"></span>+ ${esc(regName(r.k))} <b>${STORES.filter(s => regionOf(s) === r.k && tierOk(s) && !coverInfo(s.id).covered).length}</b></button>`).join('');
  const cities = [...new Set(VIEW().map(s => s.c))].sort((a, b) => VIEW().filter(s => s.c === b).length - VIEW().filter(s => s.c === a).length);
  $('#cityChips').innerHTML = cities.map(c => `<button type="button" class="chip" data-load-city="${esc(c)}">+ ${esc(c)} <b>${STORES.filter(s => s.c === c && tierOk(s) && !coverInfo(s.id).covered).length}</b></button>`).join('');
  $('#startMode').value = state.route.startMode; $('#routeMode').value = state.route.mode; $('#routeTiers').value = state.route.tiers;
  // stops
  const li = (id, i, cls) => {
    const s = BYID[id], ci = coverInfo(id), prev = i > 0 ? ll(R.order[i - 1]) : R.origin?.c, c = ll(id);
    const leg = cls === 'pend' && prev && c ? `${fmtN(hav(prev, c) * ROAD, 1)} mi · ` : '';
    const ic = (RANK[id] <= TOP_N ? '<span class="mini-ic money">$</span>' : '') + (needsCheck(s) ? `<span class="mini-ic eye">${ICON.eye}</span>` : '');
    return `<li class="stop ${cls === 'done' ? 'done' : ''}${cls === 'pend' && i === 0 ? ' next' : ''}">
      <span class="n">${cls === 'done' ? ICON.check : cls === 'nogeo' ? '?' : i + 1}</span>
      <div data-open="${id}" style="cursor:pointer"><div class="t"><span>${esc(s.n)}</span>${ic}</div><div class="s">${leg}${esc(s.a)}, ${esc(s.c)}${cls === 'done' && ci.last ? ' · ' + t('confirmed') + ' ' + nameHtml(ci.last.rep_name, false, ci.last.rep_id) + ' ' + ago(ci.last.created_at) : ''}</div></div>
      <div class="acts">${cls === 'done' ? `<button type="button" class="icon-btn" data-act="unconfirm" data-id="${id}" aria-label="${t('undoConfirm')}">${ICON.undo}</button>` : `<a class="icon-btn" href="${gUrl(s)}" target="_blank" rel="noopener" aria-label="${t('navigate')}">${ICON.nav}</a><button type="button" class="icon-btn" data-act="visit" data-id="${id}" aria-label="${t('markVisited')}">${ICON.check}</button>`}<button type="button" class="icon-btn" data-act="unroute" data-id="${id}" aria-label="${t('removeFromRoute')}">${ICON.x}</button></div>
    </li>`;
  };
  let html = R.done.map((id, i) => li(id, i, 'done')).join('') + R.order.map((id, i) => li(id, i, 'pend')).join('') + R.noGeo.map((id, i) => li(id, i, 'nogeo')).join('');
  if (!total) html = `<li class="empty-st">${t('emptyRoute')}</li>`;
  if (R.noGeo.length) html += `<li class="hint" style="list-style:none;padding-top:8px">${t('noLocStops', { n: R.noGeo.length })}</li>`;
  if (R.order.length) html = `<li class="hint" style="list-style:none;padding-bottom:6px">${t('estDrive', { mi: fmtN(R.miles, 1), min: fmtN(R.mins) })}</li>` + html;
  $('#stops').innerHTML = html;
  // legs
  const fromGps = R.origin?.why === 'gps';
  const L_ = legs(R.order, fromGps);
  $('#legs').innerHTML = L_.map(l => `<div class="leg"><div><b>${t('leg', { n: l.n })}</b><span>${t('legStops', { a: l.a, b: l.b })}</span></div><a class="btn sm primary" href="${l.url}" target="_blank" rel="noopener">${ICON.nav}${t('openGoogle')}</a></div>`).join('') || `<div class="hint">—</div>`;
  renderNBS(R);
  if (state.tab === 'route') drawRouteLayer(R); else drawRouteLayer(state.route.ids.length ? R : null);
}
function renderNBS(R) {
  const el = $('#nbs');
  if (minis.nbsMini) { try { minis.nbsMini.remove(); } catch {} delete minis.nbsMini; }
  const id = R.order[0];
  if (!id) {
    el.className = 'nbs empty';
    el.innerHTML = `<div class="lbl" style="color:var(--mute)"><i style="background:var(--mute)"></i>${t('nextBest')}</div><h3 style="font-size:20px">${R.done.length ? t('routeDone') : t('emptyRoute')}</h3>`;
    return;
  }
  const s = BYID[id], c = ll(id), o = R.origin;
  const dist = o && c ? hav(o.c, c) * ROAD : null;
  const from = o ? (o.why === 'gps' ? t('fromGps') : t('fromLast', { s: BYID[o.id]?.n || '' })) : t('fromStart');
  const tasks = tasksFor(s), main = tasks.find(x => x.strong) || tasks[0];
  const alts = R.order.slice(1, 3).map(x => BYID[x]);
  const meta = state.meta[id] || {};
  el.className = 'nbs';
  el.innerHTML = `
    <div class="lbl"><i></i>${t('nextBest')} · ${esc(from)}</div>
    ${isBig(s) ? `<div class="nbs-logo">${logoImg(chainOf(s).name)}</div>` : ''}
    <h3>${esc(s.n)}</h3>
    <div class="addr">${esc(s.a)}, ${esc(s.c)}</div>
    <div class="mini-map nbs-mini" id="nbsMini"></div>
    <div class="why">
      ${dist != null ? `<span>${fmtN(dist, 1)} mi</span>` : ''}
      <span>${t(s.pr)}</span>
      <span>${fmtC(s.y)} ${t('cases2026').toLowerCase()}</span>
      ${RANK[id] <= TOP_N ? `<span>$ ${t('rank', { n: RANK[id] })}</span>` : ''}
      ${s.st === 'winback' ? `<span>${t('winback')}</span>` : ''}
    </div>
    ${main ? `<div class="task">${ICON.eye}<div>${esc(main.txt)}<div style="opacity:.8;margin-top:4px">${esc(improveLine(s))}</div>${pitchLine(s) ? `<div class="nbs-pitch">${ICON.bag}<span>${esc(pitchLine(s))}</span></div>` : ''}${meta.buyer || meta.phone ? `<div style="opacity:.8;margin-top:4px">${esc(meta.buyer || '')}${meta.phone ? ' · ' + esc(meta.phone) : ''}</div>` : ''}</div></div>` : ''}
    <div class="btn-row">
      <a class="btn" href="${gUrl(s)}" target="_blank" rel="noopener">${ICON.nav}${t('navigate')}</a>
      <button type="button" class="btn ok" data-act="visit" data-id="${id}">${ICON.check}${t('markVisited')}</button>
      <button type="button" class="btn" data-act="skip" data-id="${id}">${ICON.skip}${t('skip')}</button>
      <button type="button" class="btn" data-act="open" data-id="${id}">${t('details')}</button>
    </div>
    ${alts.length ? `<div class="alts">${t('alsoNear')}: ${alts.map(a => `<button type="button" data-open="${a.id}">${esc(a.n)}</button>`).join(' · ')}</div>` : ''}
    <div class="alts" style="opacity:.75">${t('recalcNote')}</div>`;
  if (el.dataset.mini !== id || !minis.nbsMini) { el.dataset.mini = id; }
  miniMap('nbsMini', id, { static: true, zoom: 17 });
}
function saveRoute() { ls.set('route', state.route); }
function addToRoute(ids) {
  if (state.route.startMode === 'gps' && !state.gps) locate(() => renderRoute());
  const set = new Set(state.route.ids);
  ids.forEach(id => set.add(id));
  state.route.ids = [...set]; saveRoute();
}

/* ---------- priority view ---------- */
function renderPriority() {
  const tot = VIEW().reduce((a, s) => a + Math.max(0, s.y), 0);
  const h = VIEW().filter(s => s.pr === 'high'), hp = Math.round(h.reduce((a, s) => a + s.y, 0) / tot * 100);
  $('#priLede').textContent = t('priLede', { h: h.length, hp, w: VIEW().filter(s => s.st === 'winback').length });
  $('#tierCards').innerHTML = TIERS.map(k => {
    const arr = VIEW().filter(s => s.pr === k), cs = arr.reduce((a, s) => a + s.y, 0);
    return `<button type="button" class="tier${state.priSeg === k ? ' on' : ''}" style="--c:var(--${k})" data-seg="${k}"><div class="k num">${arr.length}</div><div class="l">${t(k)}</div><div class="d">${t(k + 'D')}</div><div class="p">${fmtC(cs)} ${t('cases2026').toLowerCase()}</div></button>`;
  }).join('');
  const segs = [['all', t('segAll')], ['big', t('bigChains')], ['check', t('needsCheck')], ['revisit', t('segRevisit')], ['decline', t('segDecline')], ['top', '$ ' + t('bigSpender')], ...TIERS.map(k => [k, t(k)])];
  $('#priSeg').innerHTML = segs.map(([k, l]) => `<button type="button" class="chip${state.priSeg === k ? ' on' : ''}" data-seg="${k}">${esc(l)}</button>`).join('');
  let arr = VIEW().slice(), opts = {};
  const sg = state.priSeg;
  if (TIERS.includes(sg)) arr = arr.filter(s => s.pr === sg);
  if (sg === 'check') arr = arr.filter(needsCheck).sort((a, b) => needScore(b) - needScore(a));
  else if (sg === 'revisit') arr = arr.filter(s => !coverInfo(s.id).covered && (s.st === 'winback' || coverInfo(s.id).due)).sort((a, b) => b.y - a.y);
  else if (sg === 'decline') { arr = arr.filter(s => s.st === 'reorder' && s.e >= 8 && pace(s).change <= -.4).sort((a, b) => pace(a).change - pace(b).change); }
  else if (sg === 'big') arr = arr.filter(isBig).sort((a, b) => b.y - a.y);
  else if (sg === 'top') arr = arr.filter(s => RANK[s.id] <= TOP_N).sort((a, b) => RANK[a.id] - RANK[b.id]);
  else arr.sort((a, b) => needScore(b) - needScore(a) || b.y - a.y);
  $('#priList').innerHTML = arr.length ? arr.map(s => {
    const tk = tasksFor(s).find(x => x.strong) || tasksFor(s)[0];
    const sub = `${esc(s.c)} · ${tk && !coverInfo(s.id).covered ? esc(tk.txt) : coverInfo(s.id).covered ? t('confirmed') : t(s.st)}`;
    return rowHtml(s, { sub, ...opts });
  }).join('') : `<div class="empty-st">—</div>`;
  $('#priRules').textContent = t('priRules') + ' ' + t('cycleRule', { d: cycleDays(), q: TARGET_Q });
}

/* ---------- revenue view ---------- */
function bars(el, rows, opts = {}) {
  const max = Math.max(...rows.map(r => Math.abs(r.v)), 1);
  el.innerHTML = rows.map(r => `<div class="bar-row${r.id ? ' click' : ''}${r.logo && LOGOS[r.logo] ? ' has-logo' : ''}"${r.id ? ` data-open="${r.id}"` : ''}><span class="bl" title="${esc(r.l)}">${r.logo && LOGOS[r.logo] ? `<span class="logo-chip">${logoImg(r.logo)}</span>` : ''}${esc(r.l)}</span><span class="bt"><i style="width:${Math.max(0, r.v) / max * 100}%"></i>${r.r != null ? `<i class="r" style="width:${Math.max(0, r.r) / max * 100}%"></i>` : ''}</span><span class="bv">${opts.money ? fmtMoney(r.v) : fmtC(r.v)}</span></div>`).join('');
}
function renderRevenue() {
  const tot = VIEW().reduce((a, s) => a + s.y, 0), rec = VIEW().reduce((a, s) => a + s.r, 0), ear = tot - rec;
  const er = ear / 34, rr = rec / 13, ch = (rr - er) / er;
  const dir = ch > .03 ? t('up') : ch < -.03 ? t('down') : t('flat');
  $('#revTitle').textContent = t('revTitle', { c: fmtC(tot), dir });
  $('#revLede').textContent = t('revLede');
  const active = VIEW().filter(s => s.y > 0).length;
  const priced = PRODUCTS.filter(([p]) => priceOf(p) != null).length;
  const revTot = VIEW().reduce((a, s) => a + (revenueOf(s) || 0), 0);
  $('#kpis').innerHTML = [
    ['hero', fmtC(tot), t('kCases')], ['', fmtC(rec), t('kRecent')], ['', fmtN(active), t('kActive')],
    ['', fmtN(tot / Math.max(1, active), 1), t('kAvg')],
    ['', priced ? fmtMoney(revTot) : '—', priced ? t('kRevenue') + ' · ' + t('partPrices', { n: priced, t: PRODUCTS.length }) : t('kRevenue') + ': ' + t('noPrices')],
  ].map(([c, v, l]) => `<div class="kpi ${c}"><div class="v">${v}</div><div class="l">${esc(l)}</div></div>`).join('');
  $('#runRate').innerHTML = `<div class="rr"><div class="c"><span>${t('earlier')}</span><b class="num">${fmtN(er, 1)}</b><span>${t('perWeek')}</span></div><div class="c"><span>${t('recentL')}</span><b class="num">${fmtN(rr, 1)}</b><span>${t('perWeek')}</span></div><div class="delta ${ch >= 0 ? 'up' : 'down'}">${ch >= 0 ? ICON.up : ICON.down} ${fmtN(Math.abs(ch * 100), 1)}% ${t('weeklyPace')}</div></div>`;
  const group = key => { const m = {}; for (const s of STORES) { m[s[key]] = m[s[key]] || { v: 0, r: 0 }; m[s[key]].v += s.y; m[s[key]].r += s.r; } return Object.entries(m).sort((a, b) => b[1].v - a[1].v); };
  { const m = {}; for (const s_ of STORES) { const k = regionOf(s_); m[k] = m[k] || { v: 0, r: 0 }; m[k].v += s_.y; m[k].r += s_.r; }
    bars($('#byTerr'), Object.entries(m).sort((a, b) => b[1].v - a[1].v).map(([k, o]) => ({ l: regName(k), v: o.v, r: o.r }))); }
  bars($('#byCity'), group('c').map(([k, o]) => ({ l: k, v: o.v, r: o.r })));
  bars($('#byProduct'), PRODUCTS.map(([p, v]) => ({ l: p, v })));
  const top = VIEW().filter(s => s.y > 0).sort((a, b) => b.y - a.y).slice(0, 15);
  bars($('#topStores'), top.map(s => ({ l: `${s.n} · ${s.c}`, v: s.y, r: s.r, id: s.id })));
  { const m = {}; for (const s_ of VIEW()) { const ch = chainOf(s_), k = ch.type === 'ind' ? t('independent') : ch.name; m[k] = m[k] || { v: 0, r: 0, n: 0 }; m[k].v += s_.y; m[k].r += s_.r; m[k].n++; }
    bars($('#byChain'), Object.entries(m).sort((a, b) => b[1].v - a[1].v).map(([k, o]) => ({ l: `${k} (${o.n})`, v: o.v, r: o.r, logo: k }))); }
  // growth: biggest volume at stake (win-backs + slowing), cases needed to reach $$$ state
  const growth = VIEW().filter(s => !coverInfo(s.id).covered && (s.st === 'winback' || (s.e >= 8 && pace(s).change <= -.4) || (!moneyGap(s).great && (s.pr === 'med')))).map(s => ({ s, gap: moneyGap(s).needQ }))
    .sort((a, b) => (b.s.y - a.s.y)).slice(0, 14);
  $('#growth').innerHTML = growth.map(({ s, gap }) => rowHtml(s, { sub: `${esc(s.c)} · ${s.st === 'winback' ? t('winback') : t('segDecline')} · ${t('gapShort', { n: fmtC(gap) })}`, val: s.y })).join('') || '<div class="empty-st">—</div>';
  const zero = VIEW().filter(s => s.y <= 2).sort((a, b) => a.y - b.y);
  $('#zeroLow').innerHTML = zero.slice(0, 40).map(s => rowHtml(s, { sub: `${esc(s.c)} · ${s.y <= 0 ? t('opp') : t('low')}` })).join('');
  renderTable();
  const qbb = $('#qbJump'); if (qbb) qbb.hidden = !canAdmin(); if (qbb && canAdmin()) { const A = analyzeMonth(curMonth()); qbb.innerHTML = `<div><b>${t('qbTitle')}</b><small>${t('qbJumpSub', { n: A.invoiced.length, a: fmtMoney2(A.total) })}</small></div><button type="button" class="btn primary" id="qbGo">${ICON.file}${t('qbAnalyze')}</button>`; }
}
function renderTable() {
  const k = state.tableSort.k, d = state.tableSort.d;
  const val = s => k === 'n' ? s.n : k === 'c' ? s.c : k === 'pr' ? TIERS.indexOf(s.pr) : k === 'st' ? s.st : k === 'l' ? (lastCover(s.id)?.created_at || '') : k === 'rev' ? (revenueOf(s) || 0) : s[k];
  const arr = VIEW().slice().sort((a, b) => { const x = val(a), y = val(b); return (typeof x === 'string' ? x.localeCompare(y) : x - y) * d; });
  const priced = PRODUCTS.some(([p]) => priceOf(p) != null);
  const cols = [['n', t('colStore')], ['c', t('colCity')], ['pr', t('colTier')], ['st', t('colStatus')], ['r', t('colRecent'), 1], ['y', t('col2026'), 1], ...(priced ? [['rev', t('kRevenue'), 1]] : []), ['l', t('colLast')]];
  $('#allStoresMeta').textContent = t('nStores', { n: VIEW().length });
  $('#storeTable').innerHTML = `<thead><tr>${cols.map(([c, l, r]) => `<th class="${r ? 'r' : ''}" data-sort="${c}">${esc(l)}${k === c ? (d > 0 ? ICON.up : ICON.down) : ''}</th>`).join('')}</tr></thead><tbody>${arr.map(s => {
    const lv = lastCover(s.id);
    return `<tr data-open="${s.id}"><td>${RANK[s.id] <= TOP_N ? '<span class="mini-ic money">$</span> ' : ''}${esc(s.n)}</td><td>${esc(s.c)}</td><td>${tierBadge(s)}</td><td>${t(s.st)}</td><td class="r${s.r < 0 ? ' neg' : ''}">${fmtC(s.r)}</td><td class="r${s.y < 0 ? ' neg' : ''}">${fmtC(s.y)}</td>${priced ? `<td class="r">${revenueOf(s) != null ? fmtMoney(revenueOf(s)) : '—'}</td>` : ''}<td>${lv ? ago(lv.created_at) : '—'}</td></tr>`;
  }).join('')}</tbody>`;
}

/* ---------- chains view ---------- */
function renderChains() {
  const V = VIEW(), sel = state.chainSel || '';
  const chains = CHAINS.filter(c => c[2] === 'big').map(([n]) => { const arr = V.filter(s => chainOf(s).name === n); return { n, arr,
    y: arr.reduce((a, s) => a + s.y, 0), r: arr.reduce((a, s) => a + s.r, 0), wb: arr.filter(s => s.st === 'winback').length, chk: arr.filter(needsCheck).length, done: arr.filter(s => coverInfo(s.id).covered).length }; })
    .filter(c => c.arr.length).sort((a, b) => b.y - a.y);
  const totAll = V.reduce((a, s) => a + s.y, 0), bigY = chains.reduce((a, c) => a + c.y, 0), bigN = chains.reduce((a, c) => a + c.arr.length, 0);
  $('#chainsLede').textContent = t('chainsLede', { n: bigN, p: totAll ? Math.round(bigY / totAll * 100) : 0 });
  $('#chainGrid').innerHTML = chains.map(c => `<button type="button" class="chain-card${sel === c.n ? ' on' : ''}" data-chain="${esc(c.n)}">
      <div class="chain-logo">${logoImg(c.n)}</div>
      <div class="chain-stats"><div><b class="num">${c.arr.length}</b><span>${t('regStores')}</span></div><div><b class="num">${fmtN(c.y)}</b><span>${t('regCases')}</span></div><div><b class="num">${fmtN(c.y / c.arr.length, 0)}</b><span>${t('perStore')}</span></div></div>
      <div class="chain-tags">${c.chk ? `<span class="badge winback">${ICON.eye}${c.chk} ${t('regCheck').toLowerCase()}</span>` : ''}${c.wb ? `<span class="badge">${c.wb} ${t('winback').toLowerCase()}</span>` : ''}${c.done ? `<span class="badge ok">${ICON.check}${c.done}</span>` : ''}</div>
    </button>`).join('') || `<div class="empty-st">—</div>`;
  const box = $('#chainDetail');
  if (!sel) { box.hidden = true; return; }
  const c = chains.find(x => x.n === sel); if (!c) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = `<div class="card-h chain-dh"><div class="chain-dlogo">${logoImg(c.n)}</div><div class="btn-row"><button type="button" class="btn sm" data-chain-map="${esc(c.n)}">${ICON.pin}${t('showOnMap')}</button><button type="button" class="btn sm primary" data-chain-route="${esc(c.n)}">${ICON.nav}${t('routeChain', { n: esc(c.n) })}</button></div></div>
    <div class="qb-kpis"><div><b class="num">${c.arr.length}</b><span>${t('regStores')}</span></div><div><b class="num">${fmtC(c.y)}</b><span>${t('regCases')}</span></div><div><b class="num">${fmtC(c.r)}</b><span>${t('storeRecent')}</span></div><div><b class="num">${c.chk}</b><span>${t('regCheck')}</span></div></div>
    <div class="rows">${c.arr.slice().sort((a, b) => needScore(b) - needScore(a) || b.y - a.y).map(s => { const tk = tasksFor(s).find(x => x.strong); return rowHtml(s, { sub: `${esc(s.c)} · ${tk && !coverInfo(s.id).covered ? esc(tk.txt) : coverInfo(s.id).covered ? t('confirmed') : t(s.st)}` }); }).join('')}</div>`;
}

/* ---------- team view ---------- */
function renderTeam() {
  renderContacts();
  // coverage
  const cov = viewRegions().map(r => { const arr = STORES.filter(s => regionOf(s) === r.k), c = arr.filter(s => coverInfo(s.id).covered).length; return { l: regName(r.k), v: c, n: arr.length || 1 }; });
  const reps = {}; const since = Date.now() - cycleDays() * DAY;
  state.visits.forEach(v => { if (new Date(v.created_at).getTime() >= since) reps[v.rep_name || '—'] = (reps[v.rep_name || '—'] || 0) + 1; });
  $('#coverage').innerHTML = `<div class="bars">${cov.map(c => `<div class="bar-row"><span class="bl">${esc(c.l)}</span><span class="bt"><i style="width:${c.v / c.n * 100}%;background:linear-gradient(90deg,#0f5132,var(--ok))"></i></span><span class="bv">${c.v}/${c.n}</span></div>`).join('')}</div>
    <h3 class="muted" style="margin:16px 0 8px;font-size:13px">${t('repStats', { n: cycleDays() })}</h3>
    <div class="bars">${Object.entries(reps).sort((a, b) => b[1] - a[1]).map(([r, n]) => `<div class="bar-row"><span class="bl">${nameHtml(r, false)}</span><span class="bt"><i style="width:${n / Math.max(...Object.values(reps)) * 100}%"></i></span><span class="bv">${n}</span></div>`).join('') || '<div class="muted">—</div>'}</div>`;
  // profile
  $('#profileCard').innerHTML = `<div class="card-h"><h2>${t('profile')}</h2></div>
    <form id="profileForm"><label class="fld">${t('yourName')}<input type="text" id="pName" maxlength="40" value="${esc(state.user.name)}" autocomplete="name"></label>
    <button class="btn primary" type="submit">${t('save')}</button></form>`;
  // sync
  const c = syncCfg();
  let syncHtml = `<div class="card-h"><h2>${t('syncTitle')}</h2><span class="badge ${state.sync === 'live' ? 'ok' : ''}">${esc(syncLabel())}</span></div>`;
  if (!c) {
    syncHtml += `<p class="hint">${t('syncLocal')}</p><form id="syncForm"><label class="fld">${t('syncUrl')}<input type="text" id="sUrl" placeholder="https://xxxx.supabase.co" autocomplete="off" inputmode="url"></label><label class="fld">${t('syncKey')}<input type="text" id="sKey" placeholder="eyJ…" autocomplete="off"></label><button class="btn primary" type="submit">${t('connect')}</button></form><p class="hint">${t('syncHow')}</p>`;
  } else if (!sbUser) {
    syncHtml += `<p class="hint">${t('signInHint')}</p><form id="pwForm"><label class="fld">${t('email')}<input type="email" id="pEmail" autocomplete="username" required></label><label class="fld">${t('password')}<input type="password" id="pPass" autocomplete="current-password" required minlength="6"></label><div class="btn-row"><button class="btn primary" type="submit" id="pwBtn">${t('signIn')}</button>${ls.get('sync', null) ? `<button class="btn ghost" type="button" id="sDisc">${t('disconnect')}</button>` : ''}</div></form>`;
  } else {
    syncHtml += `<p class="hint">${t('syncLive')}</p><p>${t('signedInAs', { e: esc(sbUser.email || '') })}</p><div class="btn-row"><button class="btn" type="button" id="sOut">${t('signOut')}</button>${ls.get('sync', null) ? `<button class="btn ghost" type="button" id="sDisc">${t('disconnect')}</button>` : ''}</div>`;
  }
  $('#syncCard').innerHTML = syncHtml;
  // prefs
  const cyc = cycleDays();
  $('#prefsCard').innerHTML = `<div class="card-h"><h2>${t('prefs')}</h2></div>
    <div class="push-box" id="pushBox"></div>
    <label class="chk" style="margin-bottom:8px"><input type="checkbox" id="soundOn"${SFX.on() ? ' checked' : ''}> <span>${t('soundOn')}</span></label>
    <div class="btn-row" style="margin-bottom:6px"><button type="button" class="btn sm" data-sfx="complete">${t('sfxComplete')}</button><button type="button" class="btn sm" data-sfx="chat">${t('sfxChat')}</button><button type="button" class="btn sm" data-sfx="chat-boss">Jesse</button><button type="button" class="btn sm" data-sfx="chat-bossb">Genesis</button><button type="button" class="btn sm" data-sfx="chat-dev">Juan</button><button type="button" class="btn sm" data-sfx="alert">${t('sfxAlert')}</button></div>
    <p class="hint sfx-credit">${t('sfxCredit')}</p>
    <div class="qsec"><h3>${t('offlineMap')}</h3><p class="hint" id="offlineTxt" style="margin:0">…</p></div>`;
  renderPushUi();
  offlineMapStatus().then(st => { const el = $('#offlineTxt'); if (el) el.textContent = st.k === 'saved' ? t('offSaved', { mb: st.mb ?? '' }) : st.k === 'saving' ? t('offSaving') : t('offNone'); });
  // add store
  const cities = [...new Set(STORES.map(s => s.c))].sort();
  $('#addStoreCard').innerHTML = `<div class="card-h"><h2>${t('addStore')}</h2></div><form id="addForm">
    <label class="fld">${t('storeName')}<input type="text" id="aName" required maxlength="80"></label>
    <label class="fld">${t('address')}<input type="text" id="aAddr" required maxlength="120" autocomplete="street-address"></label>
    <label class="fld">${t('city')}<input type="text" id="aCity" required list="cityList" maxlength="40"><datalist id="cityList">${cities.map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>
    <button class="btn primary" type="submit">${t('add')}</button></form>`;
  renderQuality();
}
function renderQuality() {
  const notFound = STORES.filter(s => state.geo[s.id]?.q === 'failed');
  const notYet = STORES.filter(s => !state.geo[s.id]);
  const approx = STORES.filter(s => state.geo[s.id]?.q === 'street');
  const ret = STORES.filter(s => s.i.includes('returns'));
  const nopos = STORES.filter(s => s.y <= 0);
  const flags = STORES.filter(s => s.f.length);
  const chips = arr => `<div class="qlist">${arr.map(s => `<button type="button" data-open="${s.id}">${esc(s.n)}${s.f.length ? ' · ' + s.f.map(f => t('flag_' + f)).join(', ') : ''}</button>`).join('') || '<span class="muted">—</span>'}</div>`;
  $('#qualityCard').innerHTML = `<div class="card-h"><h2>${t('quality')}</h2>${notFound.length ? `<button class="btn sm" type="button" id="retryGeo">${t('retryGeo')}</button>` : ''}</div><p class="hint">${t('qualityHint')}</p>
    <div class="qsec"><h3>${t('qNotFound')}<span class="muted">${notFound.length}${notYet.length ? ' · ' + t('qPending', { n: notYet.length }) : ''}</span></h3>${notFound.length ? `<div class="qfind">${notFound.map(x => `<div class="qf-row"><span><b>${esc(x.n)}</b><small>${esc(fullAddr(x))}</small></span><span class="btn-row" style="margin:0;flex-wrap:nowrap"><button type="button" class="btn sm" data-geofind="${x.id}">${ICON.pin}${t('qFind')}</button><button type="button" class="btn sm ghost" data-open="${x.id}">${t('placePin')}</button></span></div>`).join('')}</div>` : '<span class="muted">—</span>'}</div>
    <div class="qsec"><h3>${t('qApprox')}<span class="muted">${approx.length}</span></h3>${chips(approx)}</div>
    <div class="qsec"><h3>${t('qReturns')}<span class="muted">${ret.length}</span></h3>${chips(ret)}</div>
    <div class="qsec"><h3>${t('qNoPos')}<span class="muted">${nopos.length}</span></h3>${chips(nopos)}</div>
    <div class="qsec"><h3>${t('qFlags')}<span class="muted">${flags.length}</span></h3>${chips(flags)}</div>
    <div class="qsec"><h3>${t('qMissing')}</h3><p class="hint" style="margin:0">${t('qMissingTxt')}</p></div>
    <p class="hint">${esc(META.source || '')}</p>`;
}
function syncLabel() { return { local: t('sLocal'), live: t('sLive'), offline: t('sOffline'), syncing: t('sSyncing'), signin: t('sSignIn') }[state.sync]; }
function renderSyncPill() {
  const p = $('#syncPill');
  p.className = 'sync-pill' + (state.sync === 'live' ? ' live' : state.sync === 'offline' || state.sync === 'signin' ? ' off' : '');
  $('#syncTxt').textContent = syncLabel() + (state.sync === 'live' && state.online > 1 ? ' · ' + state.online : '');
  $('#avatarTxt').textContent = (state.user.name || '?').trim().slice(0, 2).toUpperCase() || '?';
  $('#avatarBtn').className = 'avatar' + (myRole() ? ' av-' + myRole() : '');
}

/* ---------- store sheet ---------- */
function openStore(id) {
  const s = BYID[id]; if (!s) return;
  state.sel = id;
  const ci = coverInfo(id), rk = RANK[id], g = state.geo[id], meta = state.meta[id] || {}, pc = pace(s), gap = moneyGap(s);
  const tasks = tasksFor(s), hist = visitsFor(id), inR = state.route.ids.includes(id);
  const oc = { order: t('oOrder'), noorder: t('oNoOrder'), followup: t('oFollow'), closed: t('oClosed') };
  const locQ = { exact: t('locExact'), street: t('locStreet'), manual: t('locManual'), failed: t('locNone') }[g?.q] || t('locNone');
  $('#sheetBody').innerHTML = `
    <div class="sd-top">${isBig(s) ? `<div class="sd-logo">${logoImg(chainOf(s).name)}</div>` : '<span></span>'}
      <button type="button" class="sheet-log${ci.covered ? ' done' : ''}" data-act="visit" data-id="${id}"><span class="sl-ic">${ICON.check}</span><span class="sl-tx"><b>${t('logVisitBtn')}</b><small>${ci.covered ? t('slDone') : t('slSub')}</small></span></button></div>
    <div class="sd-h"><h2 id="sheetTitle">${esc(s.n)}</h2></div>
    <div class="sd-badges">${isBig(s) ? `<span class="badge chain">${ICON.store}${esc(chainOf(s).name)}</span>` : chainOf(s).name ? `<span class="badge">${esc(chainOf(s).name)}</span>` : ''}${tierBadge(s)}<span class="badge ${s.st === 'winback' ? 'winback' : ''}">${t(s.st)}</span>${rk && rk <= TOP_N ? `<span class="badge gold">$ ${t('rank', { n: rk })}</span>` : rk ? `<span class="badge">${t('rank', { n: rk })}</span>` : ''}${ci.covered ? `<span class="badge ok">${ICON.check}${t('confirmed')} · ${t('nextCheck', { d: fmtDate(ci.next) })}</span>` : ci.due ? `<span class="badge winback">${t('followDue')}</span>` : ''}${s.f.map(f => `<span class="badge flag">${t('flag_' + f)}</span>`).join('')}</div>
    ${ci.covered ? `<button type="button" class="btn sm undo-btn" data-act="unconfirm" data-id="${id}">${ICON.undo}${t('undoConfirm')}</button>` : ''}
    <div class="sd-addr"><div><b>${esc(s.a)}</b><span>${esc(s.c)}, CA · ${esc(regName(regionOf(s)))} · ${esc(locQ)}</span></div><button type="button" class="icon-btn" data-copy="${esc(fullAddr(s))}" aria-label="${t('copyAddrOne')}">${ICON.copy}</button></div>
    <div class="btn-row"><a class="btn sm primary" href="${gUrl(s)}" target="_blank" rel="noopener">${ICON.nav}Google Maps</a><a class="btn sm" href="${aUrl(s)}" target="_blank" rel="noopener">${t('appleMaps')}</a><a class="btn sm" href="${gSearch(s)}" target="_blank" rel="noopener">${ICON.pin}${t('viewPlace')}</a><a class="btn sm" href="${osmUrl(s)}" target="_blank" rel="noopener">OpenStreetMap</a></div>
    <div class="sd-sec"><h3 style="display:flex;justify-content:space-between;align-items:center">${t('liveView')}<span class="mini-seg"><button type="button" data-mini="street" class="${ls.get('miniMode', 'street') === 'street' ? 'on' : ''}">${t('viewStreets')}</button><button type="button" data-mini="sat" class="${ls.get('miniMode', 'street') === 'sat' ? 'on' : ''}">${t('viewSat')}</button></span></h3>
      <div class="mini-map" id="sheetMini"></div>
      <div class="btn-row" style="margin-top:8px"><a class="btn sm" href="${svUrl(s)}" target="_blank" rel="noopener">${ICON.eye}${t('streetView')}</a>${mlyUrl(s) ? `<a class="btn sm" href="${mlyUrl(s)}" target="_blank" rel="noopener">Mapillary</a>` : ''}</div></div>
    <div class="sd-kpis"><div><b class="num">${fmtC(s.y)}</b><span>${t('store2026')}</span></div><div><b class="num">${fmtC(s.r)}</b><span>${t('storeRecent')}</span></div><div><b class="num">${hist[0] ? ago(hist[0].created_at) : '—'}</b><span>${t('lastVisit')}</span></div></div>
    ${pc.change != null ? `<div class="muted">${fmtN(pc.er, 2)} → ${fmtN(pc.rr, 2)} ${t('perWeek')} · <span class="${pc.change >= 0 ? 'up' : 'down'}">${pc.change >= 0 ? t('trendUp') : t('trendDown')}</span></div>` : ''}
    <div class="sd-sec"><h3>${t('moneyTitle')}</h3><div class="task-i ${gap.great ? 'soft' : ''}">${ICON.money}<div>${esc(improveLine(s))}<div class="muted" style="margin-top:4px">${t('moneyRule', { q: TARGET_Q, y: TARGET_Y })}</div></div></div></div>
    <div class="sd-sec"><h3>${t('tasks')}</h3><div class="tasks">${tasks.length ? tasks.map(x => `<div class="task-i${x.strong ? '' : ' soft'}">${x.strong ? ICON.eye : ICON.plus}<div>${esc(x.txt)}</div></div>`).join('') : `<div class="muted">${t('noTasks')}</div>`}</div></div>
    <div class="sd-sec"><h3>${t('ctSheetT')}</h3>${meta.phone ? `<div class="btn-row" style="margin-bottom:10px"><a class="btn sm primary" href="${telHref(meta.phone)}">${ICON.phone}${esc(meta.phone)}</a><a class="btn sm" href="${smsHref(meta.phone)}">${t('ctText')}</a>${followState(meta).l ? `<span class="badge ${followState(meta).k === 'soon' ? '' : 'winback'}" style="align-self:center">${esc(followState(meta).l)}</span>` : ''}</div>` : ''}<form id="metaForm">${contactFormHtml(meta)}
      ${meta.ctAt ? `<div class="muted" style="margin:-2px 0 10px">${t('ctUpdated')} ${nameHtml(meta.ctBy || '—', true, meta.ctById)} · ${ago(meta.ctAt)}</div>` : ''}
      <button class="btn sm" type="submit">${t('save')}</button></form></div>
    ${s.p.length ? `<div class="sd-sec"><h3>${t('product')}</h3><table class="ptable"><thead><tr><th>${t('product')}</th><th>${t('storeRecent')}</th><th>2026</th></tr></thead><tbody>${[...s.p].sort((a, b) => b[2] - a[2]).map(([p, r, y]) => `<tr><td>${esc(p)}</td><td class="r${r < 0 ? ' neg' : ''}">${fmtC(r)}</td><td class="r${y < 0 ? ' neg' : ''}">${fmtC(y)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="sd-sec"><h3>${t('history')}</h3><div class="hist">${hist.length ? hist.slice(0, 20).map(v => `<div><b>${esc(outcomeLabel(v))}</b>${v.cases ? ' · ' + fmtC(v.cases) : ''} · ${nameHtml(v.rep_name, false, v.rep_id)} · ${new Date(v.created_at).toLocaleString(state.lang === 'es' ? 'es-US' : 'en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}${gpsBadge(v) ? `<div>${gpsBadge(v)}</div>` : ''}${actDetail(v) ? `<div class="muted">${actDetail(v)}</div>` : ''}${photoStrip(v)}${(() => { const mk = state.meta['order:' + v.id]?.mistake; if (mk?.status === 'pending') return `<div class="mk-flag">${ICON.undo}${t('mkPendingYou')}</div>`; if (mk?.status === 'kept') return `<div class="mk-flag kept">${t('mkKeptNote', { r: esc(mk.doneBy || '') })}</div>`; if (canAdmin()) return `<button type="button" class="mk-link" data-rm="${v.id}">${ICON.trash}${t('rmShort')}</button>`; if (v.rep_id === state.user.id && Date.now() - new Date(v.created_at).getTime() < 7 * DAY) return `<button type="button" class="mk-link" data-mk="${v.id}">${ICON.undo}${t('mkLink')}</button>`; return ''; })()}${(actOf(v)?.fbSteps || []).map(st => `<div class="fb-hist">${ICON.check}${t('fbStep_' + st.k)} · ${esc(st.by)} · ${ago(st.at)}</div>`).join('')}${noteText(v) ? `<div class="muted">${esc(noteText(v))}</div>` : ''}</div>`).join('') : `<div class="muted">${t('never')}</div>`}</div></div>
    <div class="sd-sec"><h3>${t('mapPin')}</h3><div class="btn-row"><button class="btn sm" type="button" data-act="place" data-id="${id}">${t('placePin')}</button>${ll(id) ? `<button class="btn sm" type="button" data-act="drag" data-id="${id}">${t('movePin')}</button>` : ''}</div></div>
    <div class="sticky-acts"><button class="btn" type="button" data-act="${inR ? 'unroute' : 'route'}" data-id="${id}">${inR ? ICON.check + t('inRoute') : '+ ' + t('addToRoute')}</button><button class="btn warn" type="button" data-act="unsure" data-id="${id}">${ICON.eye}${t('kUnsureShort')}</button><button class="btn ok" type="button" data-act="visit" data-id="${id}">${ICON.check}${t('markVisited')}</button></div>`;
  $('#sheet').hidden = false; $('#scrim').hidden = false;
  $('#sheetBody').scrollTop = 0;
  miniMap('sheetMini', id);
  bindContactForm($('#metaForm'));
  $('#metaForm').onsubmit = async e => { e.preventDefault(); if (await saveContactFrom(id, $('#metaForm'))) { openStore(id); if (state.tab === 'team') renderContacts(); } };
  const c = ll(id);
  if (c && map) { updateMarker(id); if (window.innerWidth >= 1024) map.panTo(c); }
  $$('.row').forEach(r => r.classList.toggle('sel', r.dataset.open === id));
}
function closeSheet() {
  const id = state.sel; state.sel = null;
  if (minis.sheetMini) { try { minis.sheetMini.remove(); } catch {} delete minis.sheetMini; }
  $('#sheet').hidden = true; $('#scrim').hidden = true;
  if (id) updateMarker(id);
  $$('.row.sel').forEach(r => r.classList.remove('sel'));
}

/* ---------- visit modal ---------- */
/* ---------- log a visit: sale, swap, check-in, new lead, not sure, no sale, closed.
   DB outcome stays one of order/noorder/followup/closed; the kind and product detail live on meta row act:<visitId> (order:<visitId> for sales, which QuickBooks reads). */
const KINDS = { sale: 'order', swap: 'noorder', checkin: 'noorder', lead: 'followup', unsure: 'closed', nosale: 'noorder', closed: 'closed' };
const KIND_TAG = { swap: '#swap', checkin: '#checkin', lead: '#lead', unsure: '#unsure' };
const UNSURE_REASONS = ['price', 'shelf', 'ask', 'samples', 'supplier', 'slow', 'other'];
const actOf = v => { const m = state.meta['order:' + v.id]; return m && !m.deleted ? m : null; };
const kindOf = v => { const m = actOf(v); if (m && m.kind) return m.kind; const n = String(v.note || ''); for (const [k, tg] of Object.entries(KIND_TAG)) if (n.startsWith(tg)) return k; if (isRecheck(v)) return 'recheck'; return { order: 'sale', noorder: 'nosale', followup: 'followup', closed: 'closed' }[v.outcome] || v.outcome; };
const itemsTxt = o => Object.entries(o || {}).filter(([, n]) => n > 0).map(([k, n]) => n + ' × ' + skuName(k)).join(', ');
function actDetail(v, html = true) {   // one-line product detail for feeds, CSV and the store history
  const m = actOf(v); if (!m) return '';
  const E = html ? esc : x => x, out = [];
  if (m.rating) out.push((html ? `<span class="stars-sm ${m.rating <= 3 ? 'low' : 'high'}">${'★'.repeat(m.rating)}<i>${'★'.repeat(5 - m.rating)}</i></span>` : m.rating + '/5 stars') + (m.fb ? ' ' + E('“' + m.fb + '”') : ''));
  if (m.items && Object.keys(m.items).length) out.push(t('wBrought') + ': ' + E(itemsTxt(m.items)));
  if (m.px && Object.keys(m.px).length) out.push(t('pxCustom') + ': ' + E(Object.entries(m.px).map(([k, v]) => skuName(k) + ' ' + fmtMoney2(+v) + ' / ' + t('caseWord')).join(', ')));
  if (m.swapOut && Object.keys(m.swapOut).length) out.push(t('wOut') + ': ' + E(itemsTxt(m.swapOut)));
  if (m.swapIn && Object.keys(m.swapIn).length) out.push(t('wIn') + ': ' + E(itemsTxt(m.swapIn)));
  if (m.expired && Object.keys(m.expired).length) { const ev = expValue(m); out.push(t('exShort') + ': ' + E(Object.entries(m.expired).map(([k, n]) => n + ' ' + (m.expUnit === 'item' ? t('itemsWord') : t('casesWord')) + ' ' + skuName(k)).join(', ')) + (ev.val ? ' · −' + fmtMoney2(ev.val) : '')); }
  if (m.stock) out.push(t('wStock') + ': ' + t('stock_' + m.stock));
  if (m.reasons && m.reasons.length) out.push(t('wWhy') + ': ' + m.reasons.map(r => t('why_' + r)).join(', '));
  if (m.interest && m.interest.length) out.push(t('wInterest') + ': ' + E(m.interest.map(skuName).join(', ')));
  if (m.contact && (m.contact.name || m.contact.phone)) out.push(t('wContact') + ': ' + E([m.contact.name, m.contact.phone].filter(Boolean).join(' · ')));
  if (m.sample) out.push(t('wSample'));
  return out.join(html ? '<br>' : ' | ');
}
function visitModal(id, start) {
  const s = BYID[id];
  const kinds = [['sale', t('kSale'), ICON.money], ['swap', t('kSwap'), ICON.undo], ['checkin', t('kCheckin'), ICON.check], ['lead', t('kLead'), ICON.plus], ['nosale', t('kNoSale'), ICON.minus], ['closed', t('kClosed'), ICON.store]];
  let pick = start || 'sale';
  const usual = [...s.p].filter(p => p[2] > 0).sort((a, b) => b[2] - a[2]).map(p => p[0]);
  const rest = PRODUCTS.map(p => p[0]).filter(p => !usual.includes(p));
  const row = (p, px) => `<div class="sku" data-sku="${esc(p)}"><span class="sku-n">${esc(skuName(p))}<small>${esc(skuPack(p))}${priceOf(p) != null ? ' · ' + fmtMoney2(priceOf(p)) : ''}</small></span><span class="step"><button type="button" class="st-m" aria-label="-">${ICON.minus}</button><input type="number" class="qty-in" inputmode="numeric" min="0" step="1" value="" placeholder="0" aria-label="${esc(p)}"><button type="button" class="st-p" aria-label="+">${ICON.plus}</button></span>${px ? `<label class="sku-px"><span>${t('pxLbl')}</span><span class="px-field"><i>$</i><input type="number" class="px-in" inputmode="decimal" min="0" step="0.01" value="${priceOf(p) ?? ''}" placeholder="0.00" aria-label="${esc(t('pxLbl') + ' ' + skuName(p))}"></span><em class="px-st">${priceOf(p) != null ? t('pxSheet', { p: fmtMoney2(priceOf(p)) }) : t('pxNone')}</em><button type="button" class="px-reset" hidden>${t('pxReset')}</button></label>` : ''}</div>`;
  const box = (bid, title, hint) => `<div class="sku-box" id="${bid}"><div class="sku-head"><b>${title}</b><span class="muted tot"></span></div>${hint ? `<p class="hint" style="margin:-4px 0 8px">${hint}</p>` : ''}
      ${usual.length ? `<div class="sku-group">${t('usualProducts')}</div>${usual.map(p => row(p, bid === 'boxSale')).join('')}` : ''}
      <details class="sku-more"${usual.length ? '' : ' open'}><summary>${t('moreProducts', { n: rest.length })}</summary>${rest.map(p => row(p, bid === 'boxSale')).join('')}</details></div>`;
  const chipsP = (cls) => `<div class="pick-chips ${cls}">${usual.concat(rest).slice(0, 14).map(p => `<button type="button" class="chip" data-int="${esc(p)}">${esc(skuName(p))}</button>`).join('')}</div>`;
  const m0 = state.meta[id] || {};
  const contactFlds = pre => `<div class="ct-grid"><label class="fld">${t('ctName')}<input type="text" id="${pre}Name" maxlength="80" value="${esc(m0.buyer || '')}"></label><label class="fld">${t('phone')}<input type="tel" id="${pre}Phone" maxlength="30" inputmode="tel" value="${esc(m0.phone || '')}"></label></div>
      <label class="fld">${t('ctBest')}<select id="${pre}Best"><option value="">—</option>${CT_TIMES.map(r => `<option value="${r}"${m0.best === r ? ' selected' : ''}>${t('ctTime_' + r)}</option>`).join('')}</select></label>`;
  $('#modalCard').innerHTML = `<h2>${t('outcomeTitle', { s: esc(s.n) })}</h2>
    <div class="opts kinds">${kinds.map(([k, l, ic]) => `<button type="button" data-o="${k}" class="${k === pick ? 'on' : ''}">${ic}<span>${esc(l)}</span></button>`).join('')}</div>
    <button type="button" class="btn unsure-big${pick === 'unsure' ? ' on' : ''}" data-o="unsure">${ICON.eye}<span><b>${t('kUnsure')}</b><small>${t('kUnsureSub')}</small></span></button>
    <div data-for="sale">${box('boxSale', t('wBroughtT'), t('wBroughtH'))}
      <details class="sku-also"><summary>${t('wAlsoSwap')}</summary>${box('boxOut2', t('wOutT'))}</details></div>
    <div data-for="swap">${box('boxOut', t('wOutT'), t('wOutH'))}${box('boxIn', t('wInT'), t('wInH'))}</div>
    <div data-for="checkin"><label class="fld">${t('wStockT')}</label><div class="opts stock">${['full', 'ok', 'low', 'empty'].map(k => `<button type="button" data-stock="${k}">${t('stock_' + k)}</button>`).join('')}</div></div>
    <div data-for="lead"><p class="hint">${t('wLeadH')}</p>${contactFlds('ld')}<label class="fld">${t('wInterestT')}</label>${chipsP('ld')}<label class="chk" style="margin-bottom:10px"><input type="checkbox" id="ldSample"> <span>${t('wSampleT')}</span></label></div>
    <div data-for="unsure"><p class="hint unsure-h">${t('wUnsureH')}</p><label class="fld">${t('wWhyT')}</label><div class="pick-chips why">${UNSURE_REASONS.map(r => `<button type="button" class="chip" data-why="${r}">${t('why_' + r)}</button>`).join('')}</div>
      <label class="fld">${t('wInterestT')}</label>${chipsP('us')}${contactFlds('us')}</div>
    <details class="sku-exp" id="expWrap"><summary>${ICON.trash}<span>${t('exT')}</span><span class="muted tot" id="expTot"></span></summary>
      <p class="hint" style="margin:6px 0 8px">${t('exH')}</p>
      <div class="mini-seg exp-unit"><button type="button" data-eu="case" class="on">${t('exCases')}</button><button type="button" data-eu="item">${t('exItems')}</button></div>
      ${box('boxExp', t('exCount'))}</details>
    <div class="ph-box" id="phBox"><div class="fb-h"><b>${ICON.cam}${t('phT')}</b><span class="muted">${t('phOpt')}</span></div>
      <div class="ph-sides">${['before', 'after'].map(sd => `<div class="ph-side" data-side="${sd}"><span class="ph-lbl">${t('ph_' + sd)}</span><div class="ph-list"></div><label class="ph-add">${ICON.cam}<span>${t('phAdd')}</span><input type="file" accept="image/*" capture="environment" data-phside="${sd}" hidden></label></div>`).join('')}</div></div>
    <div class="fb-box" id="fbBox"><div class="fb-h"><b>${t('fbT')}</b><span class="muted" id="fbLbl">${t('fbPick')}</span></div>
      <div class="stars" role="radiogroup" aria-label="${t('fbT')}">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="star" data-star="${n}" role="radio" aria-checked="false" aria-label="${n}">${ICON.star}</button>`).join('')}</div>
      <textarea id="fbText" maxlength="500" placeholder="${t('fbPh')}"></textarea></div>
    <label class="fld"><span id="noteLbl">${t('visitNote')}</span><textarea id="vNote" maxlength="500"></textarea></label>
    <p class="hint" id="vHint"></p>
    <p class="gps-hint">${ICON.pin}<span>${t('gpsHint')} ${t('proofHint')}</span></p>
    <div class="btn-row"><button type="button" class="btn ghost" id="vCancel">${t('cancel')}</button><button type="button" class="btn ok" id="vSave" style="flex:1">${ICON.check}${t('logVisit')}</button></div>`;
  $('#modal').hidden = false;
  const MC = $('#modalCard'); MC.onchange = null;
  const qtyOf = bid => { const o = {}; $$('#' + bid + ' .sku').forEach(el => { const n = Math.max(0, Math.round(+el.querySelector('.qty-in').value || 0)); if (n) o[el.dataset.sku] = n; }); return o; };
  const pxIn = el => { const i = el.querySelector('.px-in'); if (!i) return priceOf(el.dataset.sku); const v = parseFloat(i.value); return isNaN(v) || v < 0 ? priceOf(el.dataset.sku) : Math.round(v * 100) / 100; };
  const customPx = () => { const o = {}; $$('#boxSale .sku').forEach(el => { const n = Math.max(0, Math.round(+el.querySelector('.qty-in').value || 0)); if (!n) return; const pr = pxIn(el), sh = priceOf(el.dataset.sku); if (pr != null && (sh == null || Math.abs(pr - sh) > 0.004)) o[el.dataset.sku] = pr; }); return o; };
  let expUnit = 'case', stars = 0; const shots = { before: [], after: [] };
  const drawShots = () => ['before', 'after'].forEach(sd => { const box = $(`#phBox .ph-side[data-side="${sd}"]`); box.querySelector('.ph-list').innerHTML = shots[sd].map((d, i) => `<span class="ph-mini"><img src="${d}" alt=""><button type="button" data-phdel="${sd}" data-i="${i}" aria-label="${t('delete')}">${ICON.x}</button></span>`).join(''); box.querySelector('.ph-add').hidden = shots[sd].length >= 2; });
  const upd = () => ['boxSale', 'boxOut2', 'boxOut', 'boxIn', 'boxExp'].forEach(bid => {
    let cases = 0, amt = 0, priced = true;
    $$('#' + bid + ' .sku').forEach(el => { const n = Math.max(0, Math.round(+el.querySelector('.qty-in').value || 0)); cases += n; const pr = bid === 'boxSale' ? pxIn(el) : priceOf(el.dataset.sku); if (n && pr == null) priced = false; amt += n * (pr || 0); el.classList.toggle('has', n > 0);
      if (bid === 'boxSale') { const sh = priceOf(el.dataset.sku), cu = pr != null && (sh == null || Math.abs(pr - sh) > 0.004), stl = el.querySelector('.px-st'), rb = el.querySelector('.px-reset'); el.classList.toggle('custom', cu); if (stl) stl.textContent = cu ? t('pxCustom') + (sh != null ? ' · ' + t('pxSheet', { p: fmtMoney2(sh) }) : '') + (n ? ' · ' + fmtMoney2(n * pr) : '') : sh != null ? t('pxSheet', { p: fmtMoney2(sh) }) + (n ? ' · ' + fmtMoney2(n * sh) : '') : t('pxNone'); if (rb) rb.hidden = !(cu && sh != null); } });
    if (bid === 'boxExp') { const ev = expValue({ expired: qtyOf('boxExp'), expUnit }); $('#expTot').textContent = cases ? `${fmtC(cases)} ${expUnit === 'case' ? t('casesWord') : t('itemsWord')}${ev.val ? ' · −' + fmtMoney2(ev.val) + (ev.priced ? '' : '+') : ''}` : ''; return; }
    const tot = $('#' + bid + ' .tot'); if (tot) tot.textContent = cases ? `${fmtC(cases)} ${t('casesWord')}${bid === 'boxSale' && amt ? ' · ' + fmtMoney2(amt) + (priced ? '' : '+') : ''}` : '';
  });
  MC.onclick = e => {
    const rs = e.target.closest('.px-reset'); if (rs) { e.preventDefault(); const el = rs.closest('.sku'); el.querySelector('.px-in').value = priceOf(el.dataset.sku) ?? ''; upd(); return; }
    const b2 = e.target.closest('.st-m,.st-p');
    if (b2) { const inp = b2.parentElement.querySelector('input'); inp.value = Math.max(0, (+inp.value || 0) + (b2.classList.contains('st-p') ? 1 : -1)) || ''; upd(); return; }
    const c = e.target.closest('[data-int],[data-why]'); if (c) { c.classList.toggle('on'); return; }
    const pd = e.target.closest('[data-phdel]'); if (pd) { shots[pd.dataset.phdel].splice(+pd.dataset.i, 1); drawShots(); return; }
    const sr = e.target.closest('[data-star]'); if (sr) { stars = +sr.dataset.star; $$('#modalCard [data-star]').forEach(x => { const on = +x.dataset.star <= stars; x.classList.toggle('on', on); x.setAttribute('aria-checked', +x.dataset.star === stars); }); $('#fbBox').className = 'fb-box ' + (stars <= 3 ? 'low' : 'high'); $('#fbLbl').textContent = t('fbS' + stars); $('#fbText').placeholder = stars <= 3 ? t('fbPhLow') : t('fbPh'); return; }
    const eu = e.target.closest('[data-eu]'); if (eu) { expUnit = eu.dataset.eu; $$('#modalCard [data-eu]').forEach(x => x.classList.toggle('on', x === eu)); upd(); return; }
    const st = e.target.closest('[data-stock]'); if (st) { $$('#modalCard [data-stock]').forEach(x => x.classList.toggle('on', x === st)); return; }
    const o = e.target.closest('[data-o]'); if (o) setKind(o.dataset.o);
  };
  MC.oninput = upd;
  MC.onchange = async e => {
    const f = e.target.closest('[data-phside]'); if (!f || !f.files[0]) return;
    const sd = f.dataset.phside, file = f.files[0]; f.value = '';
    try { shots[sd].push(await shrinkImage(file)); drawShots(); } catch { toast(t('phFail')); }
  };
  function setKind(k) {
    pick = k;
    $$('#modalCard [data-o]').forEach(x => x.classList.toggle('on', x.dataset.o === k));
    $$('#modalCard [data-for]').forEach(x => { x.hidden = x.dataset.for !== k; });
    $('#expWrap').hidden = ['lead', 'unsure', 'closed'].includes(k);
    $('#phBox').hidden = k === 'closed';
    $('#noteLbl').textContent = k === 'unsure' ? t('wUnsureNote') : k === 'lead' ? t('wLeadNote') : t('visitNote');
    $('#vHint').textContent = k === 'unsure' ? t('wUnsureHint') : COVER_OUTCOMES.has(KINDS[k]) ? t('confirmHint', { d: cycleDays() }) : '';
    $('#vSave').className = 'btn ' + (k === 'unsure' ? 'warn' : 'ok'); $('#vSave').innerHTML = (k === 'unsure' ? ICON.eye + t('wSendBoss') : ICON.check + t('logVisit'));
    delete $('#vSave').dataset.warned;
  }
  setKind(pick);
  $('#vCancel').onclick = () => { $('#modal').hidden = true; };
  $('#vSave').onclick = async () => {
    upd();
    const note = $('#vNote').value.trim(), rec = { kind: pick };
    if (pick === 'sale') { rec.items = qtyOf('boxSale'); const px = customPx(); if (Object.keys(px).length) rec.px = px; const so = qtyOf('boxOut2'); if (Object.keys(so).length) rec.swapOut = so; }
    if (pick === 'swap') { rec.swapOut = qtyOf('boxOut'); rec.swapIn = qtyOf('boxIn'); }
    if (pick === 'checkin') { const st = $('#modalCard [data-stock].on'); if (st) rec.stock = st.dataset.stock; }
    if (pick === 'lead' || pick === 'unsure') {
      const pre = pick === 'lead' ? 'ld' : 'us';
      rec.interest = $$(`#modalCard .pick-chips.${pre} .on`).map(x => x.dataset.int);
      rec.contact = { name: $('#' + pre + 'Name').value.trim(), phone: fmtPhone($('#' + pre + 'Phone').value), best: $('#' + pre + 'Best').value };
      if (pick === 'lead') rec.sample = $('#ldSample').checked;
      if (pick === 'unsure') { rec.reasons = $$('#modalCard [data-why].on').map(x => x.dataset.why); rec.status = 'open'; }
    }
    if (!$('#expWrap').hidden) { const ex = qtyOf('boxExp'); if (Object.keys(ex).length) { rec.expired = ex; rec.expUnit = expUnit; } }
    const total = Object.values(rec.items || {}).reduce((a2, n) => a2 + n, 0);
    const warn = msg => { if ($('#vSave').dataset.warned) return true; $('#vSave').dataset.warned = '1'; toast(msg); return false; };
    if (!stars) { toast(t('fbNeed')); $('#fbBox').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('#fbBox').classList.add('shake'); setTimeout(() => $('#fbBox')?.classList.remove('shake'), 600); return; }
    rec.rating = stars; const fbt = $('#fbText').value.trim(); if (fbt) rec.fb = fbt; if (stars <= 3) rec.fbStatus = 'new';
    if (pick === 'sale' && !total && !warn(t('noLinesWarn'))) return;
    if (pick === 'swap' && !Object.keys(rec.swapIn).length && !Object.keys(rec.swapOut).length && !warn(t('wSwapWarn'))) return;
    if (pick === 'unsure' && !rec.reasons.length && !note && !warn(t('wUnsureWarn'))) return;
    $('#vSave').disabled = true; const saveHtml = $('#vSave').innerHTML; $('#vSave').innerHTML = ICON.pin + t('gpsChecking');
    rec.gps = await verifyAt(id, f => { const b = $('#vSave'); if (b) b.innerHTML = ICON.pin + t('gpsChecking') + ` ±${fmtDist(f.acc)}`; });
    $('#vSave').innerHTML = saveHtml;
    const noFix = !rec.gps.ok && rec.gps.lat == null;   // no GPS at all (off, blocked, no signal)
    if (noFix && COVER_OUTCOMES.has(KINDS[pick])) {
      if (!shots.before.length && !shots.after.length) {   // proof required
        $('#vSave').disabled = false;
        toast(t('proofNeed'));
        const pb = $('#phBox'); pb.classList.add('need'); pb.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => pb.classList.remove('need'), 2400);
        return;
      }
      rec.proof = 'photo';
    }
    const v = await api.addVisit(id, KINDS[pick], pick === 'sale' ? (total || null) : null, ((KIND_TAG[pick] || '') + ' ' + note).trim());
    if (pick !== 'closed' && (shots.before.length || shots.after.length)) {
      const d = new Date(), dir = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${id}`;
      rec.photos = { before: [], after: [] };
      for (const sd of ['before', 'after']) shots[sd].forEach((data, i) => { const path = `${dir}/${v.id}-${sd}-${i + 1}.jpg`; rec.photos[sd].push(path); photoQ.push({ path, data, vid: v.id }); });
      savePhotoQ(); renderPhotoPush(); setTimeout(flushPhotos, 300);
    }
    await api.saveMeta('order:' + v.id, Object.assign(rec, { sn: s.n, sc: s.c, order: pick === 'sale' && total > 0, visit: v.id, store: id, at: v.created_at, rep: v.rep_name, rep_id: v.rep_id }));
    // keep the contacts directory in step with leads and not-sure visits
    if ((pick === 'lead' || pick === 'unsure') && (rec.contact.name || rec.contact.phone)) {
      const mm = state.meta[id] || {}, stamp = new Date().toLocaleDateString(state.lang === 'es' ? 'es-US' : 'en-US', { month: 'short', day: 'numeric' });
      const line = `${stamp} · ${state.user.name || '—'}: ${pick === 'unsure' ? t('kUnsure') : t('kLead')}${rec.reasons?.length ? ' (' + rec.reasons.map(r => t('why_' + r)).join(', ') + ')' : ''}${note ? ' · ' + note : ''}`;
      await api.saveMeta(id, { buyer: rec.contact.name || mm.buyer || '', phone: rec.contact.phone || mm.phone || '', best: rec.contact.best || mm.best || '', ctRole: mm.ctRole || (pick === 'lead' ? 'buyer' : 'owner'),
        follow: mm.follow || new Date(Date.now() + (pick === 'unsure' ? 2 : 7) * DAY).toLocaleDateString('en-CA'), needs: (line + (mm.needs ? '\n' + mm.needs : '')).slice(0, 1000), ctBy: state.user.name || '—', ctById: state.user.id, ctAt: new Date().toISOString() });
    }
    $('#modal').hidden = true;
    refresh();
    if (state.sel === id) openStore(id);
    const covers = COVER_OUTCOMES.has(KINDS[pick]) && (rec.gps.ok || rec.proof === 'photo');
    if (covers) { SFX.play('complete'); celebrate({ store: s.n, cases: total || 0, stars }); } else if (pick === 'unsure') SFX.play('team-complete');
    if (!rec.gps.ok && rec.proof !== 'photo') setTimeout(() => toast(t('gpsSavedNo_' + rec.gps.why, { d: fmtDist(rec.gps.dist) })), 2600);
    if (rec.proof === 'photo') setTimeout(() => toast(t('proofSaved')), 2600);
    toast(pick === 'unsure' ? t('wUnsureSaved') : covers ? t('visitSaved') : COVER_OUTCOMES.has(KINDS[pick]) ? t('gpsPendingT') : t('attemptSaved'), { label: t('undo'), fn: async () => { await api.saveSetting('removedLog', (state.settings.removedLog || []).concat([{ at: new Date().toISOString(), by: myName(), id: state.user.id, reason: t('rmUndoReason'), visit: v, act: state.meta['order:' + v.id] || null, self: true }]).slice(-200)); await api.delVisit(v); if (state.meta['order:' + v.id]) await api.saveMeta('order:' + v.id, { deleted: true }); refresh(); if (state.sel === id) openStore(id); toast(t('undone')); } });
  };
}
/* ---------- "not sure" queue: store owner undecided, a boss looks into it */
const unsureOpen = () => state.visits.filter(v => kindOf(v) === 'unsure' && afterClear('uq', v)).map(v => ({ v, m: actOf(v) || {} })).filter(x => !x.m.status || x.m.status === 'open' || x.m.status === 'claimed').sort((a, b) => b.v.created_at.localeCompare(a.v.created_at));
function renderUnsure() {
  const el = $('#unsureCard'); if (!el) return;
  const list = unsureOpen(), adm = canAdmin();
  el.hidden = !list.length && !adm;
  el.innerHTML = `<div class="card-h"><h2>${ICON.eye}<span>${t('uqTitle')}</span>${list.length ? `<span class="badge winback">${list.length}</span>` : ''}</h2>${adm && list.length ? `<button type="button" class="btn sm ghost" data-clr="uq">${ICON.trash}${t('actClear')}</button>` : ''}</div>${clearedAt('uq') ? `<p class="muted clr-note">${t('clrBy', { r: esc(state.settings.uqCleared.by || '—'), w: ago(state.settings.uqCleared.at) })}</p>` : ''}
    <p class="hint" style="margin-top:-4px">${t('uqLede')}</p>
    <div class="uq-list">${list.length ? list.map(({ v, m }) => { const s = BYID[v.store_id]; if (!s) return ''; const c = m.contact || {}, mm = state.meta[s.id] || {}, ph = c.phone || mm.phone;
      return `<div class="uq-row${m.status === 'claimed' ? ' claimed' : ''}">
        <div class="uq-top">${isBig(s) ? logoImg(chainOf(s).name, 'ct-logo') : `<span class="ct-ico">${ICON.store}</span>`}<div class="ct-main"><b>${esc(s.n)}</b><span class="muted">${esc(fullAddr(s))}</span><span>${nameHtml(v.rep_name, true, v.rep_id)} · ${ago(v.created_at)}</span></div></div>
        ${m.reasons?.length ? `<div class="pick-chips">${m.reasons.map(r => `<span class="chip on sm">${t('why_' + r)}</span>`).join('')}</div>` : ''}
        ${noteText(v) ? `<div class="ct-needs"><b>${t('wUnsureNote')}</b><div>${esc(noteText(v))}</div></div>` : ''}
        <div class="ct-lines">${m.interest?.length ? `<div>${ICON.bag}<span>${t('wInterest')}: ${esc(m.interest.map(skuName).join(', '))}</span></div>` : ''}
          ${c.name || ph ? `<div>${ICON.phone}<span>${esc(c.name || mm.buyer || '')}${ph ? ` · <a href="${telHref(ph)}">${esc(ph)}</a>` : ''}${c.best ? ' · ' + t('ctTime_' + c.best) : ''}</span></div>` : ''}
          <div>${ICON.money}<span>${esc(topProducts(s, 2).join(', ') || '—')} · ${fmtC(s.y)} ${t('ctCases2026')}</span></div>
          ${m.status === 'claimed' && m.claim ? `<div>${ICON.nav}<span>${t('uqClaimed', { r: nameHtml(m.claim.by, true, m.claim.id) })} · ${ago(m.claim.at)}</span></div>` : ''}</div>
        <div class="btn-row">${ph ? `<a class="btn sm primary" href="${telHref(ph)}">${ICON.phone}${t('ctCall')}</a>` : ''}<a class="btn sm" href="${gUrl(s)}" target="_blank" rel="noopener">${ICON.nav}${t('ctDirections')}</a>
          ${adm ? `${m.status !== 'claimed' ? `<button type="button" class="btn sm" data-uq="claim" data-v="${v.id}">${t('uqGo')}</button>` : ''}<button type="button" class="btn sm ok" data-uq="won" data-v="${v.id}">${ICON.check}${t('uqWon')}</button><button type="button" class="btn sm ghost" data-uq="lost" data-v="${v.id}">${t('uqLost')}</button>` : ''}
          <button type="button" class="btn sm ghost" data-open="${s.id}">${t('ctOpen')}</button>${adm ? `<button type="button" class="btn sm ghost" data-rm="${v.id}">${ICON.trash}${t('rmShort')}</button>` : ''}</div></div>`; }).join('') : `<div class="empty-st">${t('uqEmpty')}</div>`}</div>`;
}
async function unsureAct(kind, vid) {
  const v = state.visits.find(x => x.id === vid); if (!v || !canAdmin()) return;
  const me = { by: state.user.name || '—', id: state.user.id, at: new Date().toISOString() };
  if (kind === 'claim') { await api.saveMeta('order:' + vid, { kind: 'unsure', status: 'claimed', claim: me }); renderUnsure(); toast(t('uqClaimedT')); return; }
  $('#modalCard').innerHTML = `<h2>${kind === 'won' ? t('uqWon') : t('uqLost')}</h2><p class="hint" style="margin-top:-4px">${esc(BYID[v.store_id]?.n || '')}</p>
    <label class="fld">${t('uqResNote')}<textarea id="uqNote" maxlength="500" placeholder="${kind === 'won' ? t('uqWonPh') : t('uqLostPh')}"></textarea></label>
    <div class="btn-row"><button type="button" class="btn ghost" id="uqC">${t('cancel')}</button><button type="button" class="btn ${kind === 'won' ? 'ok' : 'primary'}" id="uqS" style="flex:1">${kind === 'won' ? t('uqWonGo') : t('save')}</button></div>`;
  $('#modal').hidden = false;
  $('#uqC').onclick = () => { $('#modal').hidden = true; };
  $('#uqS').onclick = async () => {
    await api.saveMeta('order:' + vid, { kind: 'unsure', status: kind, resolved: Object.assign(me, { note: $('#uqNote').value.trim() }) });
    $('#modal').hidden = true; renderUnsure(); renderWork();
    if (kind === 'won') visitModal(v.store_id, 'sale'); else toast(t('saved'));
  };
}
const skuName = p => p.replace(/\s*\(.*\)\s*$/, '');
const skuPack = p => (p.match(/\(([^)]*)\)/) || [, ''])[1];
const fmtMoney2 = n => Number(n).toLocaleString(state.lang === 'es' ? 'es-US' : 'en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });
const orderOf = v => { const m = state.meta['order:' + v.id]; return m && m.order && !m.deleted ? m : null; };

/* ---------- undo confirmed / not sure ---------- */
function unconfirmModal(id) {
  const s = BYID[id], v = lastCover(id); if (!v) return;
  const mine = v.rep_id === state.user.id;
  let pick = mine && Date.now() - new Date(v.created_at).getTime() < DAY ? 'remove' : 'unsure';
  $('#modalCard').innerHTML = `<h2>${t('undoTitle', { s: esc(s.n) })}</h2>
    <p class="hint" style="margin-top:-6px">${t('undoInfo', { r: nameHtml(v.rep_name, false, v.rep_id), w: ago(v.created_at) })}</p>
    <div class="opts" style="grid-template-columns:1fr">
      ${mine ? `<button type="button" data-u="remove" class="${pick === 'remove' ? 'on' : ''}">${t('undoRemove')}</button>` : ''}
      <button type="button" data-u="unsure" class="${pick === 'unsure' ? 'on' : ''}">${t('undoUnsure')}</button>
    </div>
    <label class="fld">${t('visitNote')}<textarea id="uNote" maxlength="300" placeholder="${t('undoNotePh')}"></textarea></label>
    <p class="hint">${t('undoHint')}</p>
    <div class="btn-row"><button type="button" class="btn ghost" id="uCancel">${t('cancel')}</button><button type="button" class="btn primary" id="uSave" style="flex:1">${ICON.undo}${t('undoSave')}</button></div>`;
  $('#modal').hidden = false;
  $$('#modalCard [data-u]').forEach(b => b.onclick = () => { pick = b.dataset.u; $$('#modalCard [data-u]').forEach(x => x.classList.toggle('on', x === b)); });
  $('#uCancel').onclick = () => { $('#modal').hidden = true; };
  $('#uSave').onclick = async () => {
    $('#uSave').disabled = true;
    if (pick === 'remove') await api.delVisit(v);
    else await api.addVisit(id, 'closed', null, (RECHECK + ' ' + $('#uNote').value.trim()).trim());
    $('#modal').hidden = true;
    refresh(); if (state.sel === id) openStore(id);
    toast(t('undoDone'));
  };
}

/* ---------- actions ---------- */
function action(act, id) {
  if (act === 'open') { openStore(id); return; }
  if (act === 'visit') { visitModal(id); return; }
  if (act === 'unsure') { visitModal(id, 'unsure'); return; }
  if (act === 'unconfirm') { unconfirmModal(id); return; }
  if (act === 'route') { addToRoute([id]); refresh(); if (state.sel === id) openStore(id); toast('+ ' + BYID[id].n); return; }
  if (act === 'unroute') { state.route.ids = state.route.ids.filter(x => x !== id); saveRoute(); refresh(); if (state.sel === id) openStore(id); return; }
  if (act === 'skip') { if (!state.route.skipped.includes(id)) state.route.skipped.push(id); saveRoute(); refresh(); return; }
  if (act === 'place') { placing = id; closeSheet(); go('map'); toast(t('tapToPlace'), { label: t('cancel'), fn: () => { placing = null; } }); map.getContainer().style.cursor = 'crosshair'; return; }
  if (act === 'drag') { const m = markers[id]; closeSheet(); go('map'); if (m) { if (!map.hasLayer(m)) m.addTo(map); m.dragging.enable(); map.setView(m.getLatLng(), 17); toast(t('dragHint')); } return; }
}

/* ---------- navigation ---------- */
function go(tab) {
  if (!['map', 'route', 'chains', 'priority', 'revenue', 'team', 'admin'].includes(tab)) tab = 'map';
  if (tab === 'admin' && !canAdmin()) tab = 'team';
  if (state.tab !== tab && state.sel) closeSheet();
  state.tab = tab;
  $$('.view').forEach(v => { v.hidden = v.dataset.view !== tab; });
  $$('.nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
  try { sessionStorage.setItem('ruta360:tab', tab); } catch {}
  if (tab === 'map' || tab === 'route') moveMap(tab);
  if (tab === 'route') { renderRoute(); syncMarkers([]); const ids = [...lastRoute.done, ...lastRoute.order]; if (ids.length) setTimeout(() => fitStores(ids), 80); }
  if (map) drawZones();
  if (tab === 'map') { renderList(); drawRouteLayer(state.route.ids.length ? lastRoute : null); }
  if (tab === 'priority') renderPriority();
  if (tab === 'chains') renderChains();
  if (tab === 'revenue') renderRevenue();
  if (tab === 'team') { renderTeam(); renderChat(); renderContacts(); }
  if (tab === 'admin') renderAdmin();
  renderChatBadge(); renderAdminNav(); presTrack();
}
function refresh() {
  bump();
  rankSpenders();
  renderSyncPill();
  renderLegend();
  renderCounty();
  renderActivity();
  if (state.tab === 'map') { renderFilters(); renderList(); }
  renderRoute();
  if (state.tab === 'route') syncMarkers([]);
  if (state.tab === 'priority') renderPriority();
  if (state.tab === 'chains') renderChains();
  if (state.tab === 'revenue') renderRevenue();
  renderAdminNav();
  if (state.tab === 'admin') renderAdmin();
  if (state.tab === 'team') { const a = document.activeElement; if (!a || !$('#view-team').contains(a) || a.tagName === 'BUTTON') renderTeam(); else renderQuality(); }
}
const refreshSoon = debounce(refresh, 250);

/* ---------- horizontal scrollers: arrows, mouse wheel, drag, edge fades ---------- */
function enhanceScroller(el) {
  if (!el || el.dataset.hs) return; el.dataset.hs = '1';
  const wrap = document.createElement('div');
  wrap.className = 'hs' + (el.id === 'regionBar' ? ' hs-regions' : '');
  el.parentNode.insertBefore(wrap, el);
  const mk = dir => { const b = document.createElement('button'); b.type = 'button'; b.className = 'hs-btn hs-' + dir; b.setAttribute('aria-label', dir === 'l' ? 'Scroll left' : 'Scroll right'); b.innerHTML = `<svg viewBox="0 0 24 24"><path d="${dir === 'l' ? 'm15 5-7 7 7 7' : 'm9 5 7 7-7 7'}"/></svg>`; b.onclick = e => { e.stopPropagation(); el.scrollBy({ left: (dir === 'l' ? -1 : 1) * Math.max(160, el.clientWidth * .7), behavior: 'smooth' }); }; return b; };
  wrap.append(mk('l'), el, mk('r'));
  const upd = () => { const max = el.scrollWidth - el.clientWidth; wrap.classList.toggle('can-l', el.scrollLeft > 4); wrap.classList.toggle('can-r', el.scrollLeft < max - 4); };
  el.addEventListener('scroll', upd, { passive: true });
  el.addEventListener('wheel', e => { if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; el.scrollLeft += e.deltaY; e.preventDefault(); }, { passive: false });
  let down = null, moved = false;
  el.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; down = { x: e.clientX, l: el.scrollLeft }; moved = false; });
  window.addEventListener('pointermove', e => { if (!down) return; const dx = e.clientX - down.x; if (Math.abs(dx) > 5) { moved = true; el.scrollLeft = down.l - dx; } });
  window.addEventListener('pointerup', () => { down = null; });
  el.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  const hsRo = new ResizeObserver(upd); hsRo.observe(el);
  const hsMo = new MutationObserver(() => requestAnimationFrame(upd)); hsMo.observe(el, { childList: true, subtree: true });
  upd();
}

/* ---------- events ---------- */
function bind() {
  $('#wx').addEventListener('click', () => { const p = $('#wxPop'); p.hidden = !p.hidden; if (!p.hidden) { renderWxPop(); if (Date.now() - (wx.data?.at || 0) > 15 * 60000) loadWeather(true); } });
  document.addEventListener('click', e => { const p = $('#wxPop'); if (!p.hidden && !e.target.closest('#wxPop,#wx')) p.hidden = true; });
  setupAppRefresh();
  setTimeout(() => iosInstallPrompt(false), 1200);
  renderWeather(); loadWeather(); setInterval(() => { if (!document.hidden) loadWeather(); }, 15 * 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadWeather(); });
  // keep the app UI from zooming on phones; pinch-zoom still works inside the maps
  document.addEventListener('gesturestart', e => { if (!e.target.closest?.('.leaflet-container')) e.preventDefault(); });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 && !e.target.closest?.('.leaflet-container')) e.preventDefault(); }, { passive: false });
  // double-tap zoom is turned off with CSS touch-action instead, so quick taps on chips, stars and +/- are never swallowed
  ['#countyMap', '#countyPri', '#countyRev', '#countyRoute', '#countyChains', '#regionBar', '#fPri', '#fMore', '#terrChips', '#cityChips', '#priSeg'].forEach(q => enhanceScroller($(q)));
  document.addEventListener('click', e => {
    const tgt = e.target;
    const tab = tgt.closest('[data-tab]'); if (tab) { closeSheet(); go(tab.dataset.tab); return; }
    const g2 = tgt.closest('[data-go]'); if (g2) { go(g2.dataset.go); return; }
    const lang = tgt.closest('[data-lang]'); if (lang) { state.lang = lang.dataset.lang; ls.set('lang', state.lang); applyI18n(); if (state.base === 'offline') setTiles('offline'); renderOfflineUi(); renderFilters(); refresh(); go(state.tab); renderWeather(); if (state.sel) openStore(state.sel); return; }
    const rt = tgt.closest('[data-route]'); if (rt) { e.stopPropagation(); const id = rt.dataset.route; action(state.route.ids.includes(id) ? 'unroute' : 'route', id); return; }
    const ph = tgt.closest('[data-photo]'); if (ph) { e.stopPropagation(); photoViewer(ph.dataset.photo, ph.dataset.side, ph.dataset.i); return; }
    const act = tgt.closest('[data-act]'); if (act && !act.closest('.leaflet-popup')) { action(act.dataset.act, act.dataset.id); return; }
    const mm = tgt.closest('[data-mini]'); if (mm) { ls.set('miniMode', mm.dataset.mini); $$('[data-mini]').forEach(b => b.classList.toggle('on', b === mm)); if (state.sel) miniMap('sheetMini', state.sel); if (lastRoute?.order[0]) miniMap('nbsMini', lastRoute.order[0], { static: true, zoom: 17 }); return; }
    const cp = tgt.closest('[data-copy]'); if (cp) { copyText(cp.dataset.copy); return; }
    const op = tgt.closest('[data-open]'); if (op) { openStore(op.dataset.open); return; }
    const chm = tgt.closest('[data-chain-map]'); if (chm) { state.filters.type = 'chain:' + chm.dataset.chainMap; state.filters.region = ''; go('map'); renderFilters(); renderList(); fitStores(filtered().map(x => x.id)); return; }
    const chr = tgt.closest('[data-chain-route]'); if (chr) { const ids = VIEW().filter(x => chainOf(x).name === chr.dataset.chainRoute && !coverInfo(x.id).covered).map(x => x.id); addToRoute(ids); toast('+ ' + ids.length); go('route'); return; }
    const chc = tgt.closest('[data-chain]'); if (chc) { state.chainSel = state.chainSel === chc.dataset.chain ? '' : chc.dataset.chain; renderChains(); if (state.chainSel) setTimeout(() => $('#chainDetail').scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); return; }
    const ap = tgt.closest('[data-admper]'); if (ap) { wkState.per = ap.dataset.admper; renderAdmin(); if (ap.dataset.admper === 'all') loadHistory('2020-01-01T00:00:00Z').then(ok => ok && renderAdmin()); return; }
    const hb = tgt.closest('[data-hist]'); if (hb) { const d = new Date(new Date(histFrom).getTime() - +hb.dataset.hist * DAY).toISOString(); loadHistory(d).then(ok => ok && renderAdmin()); return; }
    const lur = tgt.closest('[data-lurm]'); if (lur) { removeUserModal(lur.dataset.lurm, lur.dataset.luname); return; }
    const luw = tgt.closest('[data-luwipe]'); if (luw) { removeUserModal(luw.dataset.luwipe, luw.dataset.luname, true); return; }
    const lug = tgt.closest('[data-lugone]'); if (lug) { forgetUserModal(lug.dataset.lugone, lug.dataset.luname); return; }
    const lus = tgt.closest('[data-lurestore]'); if (lus) { restoreUser(lus.dataset.lurestore); return; }
    const gpb = tgt.closest('[data-gps]'); if (gpb) { gpsDecide(gpb.dataset.v, gpb.dataset.gps); return; }
    const rmb = tgt.closest('[data-rm]'); if (rmb) { removeEntryModal(rmb.dataset.rm); return; }
    const kpb = tgt.closest('[data-keep]'); if (kpb) { keepEntry(kpb.dataset.keep); return; }
    const mkb = tgt.closest('[data-mk]'); if (mkb) { reportMistake(mkb.dataset.mk); return; }
    const clr = tgt.closest('[data-clr]'); if (clr) { clearListModal(clr.dataset.clr); return; }
    const fbb = tgt.closest('[data-fb]'); if (fbb) { fbAct(fbb.dataset.fb, fbb.dataset.v); return; }
    const gf = tgt.closest('[data-geofind]'); if (gf) { geoFindOne(gf.dataset.geofind, gf); return; }
    const uq = tgt.closest('[data-uq]'); if (uq) { unsureAct(uq.dataset.uq, uq.dataset.v); return; }
    const sfx = tgt.closest('[data-sfx]'); if (sfx) { SFX.play(sfx.dataset.sfx); if (sfx.dataset.sfx === 'complete') celebrate({ store: 'Food 4 Less #3', cases: 6, stars: 5 }); return; }
    const qd = tgt.closest('[data-qbdl]'); if (qd) { qbAction(qd.dataset.qbdl); return; }
    if (tgt.closest('#qbGo')) { go('admin'); setTimeout(() => $('#qbCard')?.scrollIntoView({ behavior: 'smooth' }), 150); return; }
    const dm = tgt.closest('[data-delmsg]'); if (dm) { api.saveMeta(dm.dataset.delmsg, { deleted: true }).then(renderChat); return; }
    const cty = tgt.closest('[data-county]'); if (cty) { setCounty(cty.dataset.county); return; }
    if (tgt.closest('#actClear')) { clearActivityModal(); return; }
    if (tgt.closest('#actHide')) { ls.set('actHidden', true); renderActivity(); return; }
    if (tgt.closest('#actShow')) { ls.set('actHidden', false); renderActivity(); return; }
    if (tgt.closest('[data-todo]')) { state.priSeg = 'check'; go('priority'); return; }
    const rr = tgt.closest('[data-route-region]'); if (rr) { const ids = STORES.filter(s => regionOf(s) === rr.dataset.routeRegion && tierOk(s) && !coverInfo(s.id).covered).map(s => s.id); addToRoute(ids); toast('+ ' + ids.length); go('route'); return; }
    const rg = tgt.closest('[data-region]'); if (rg) { selectRegion(rg.dataset.region); return; }
    const pri = tgt.closest('[data-pri]'); if (pri) { const k = pri.dataset.pri, s = state.filters.pri; s.has(k) ? s.delete(k) : s.add(k); renderFilters(); renderList(); return; }
    const mo = tgt.closest('[data-more]'); if (mo) { const k = mo.dataset.more, s = state.filters.more; s.has(k) ? s.delete(k) : s.add(k); if (k === 'pending') s.delete('done'); if (k === 'done') s.delete('pending'); renderFilters(); renderList(); return; }
    const seg = tgt.closest('[data-seg]'); if (seg) { state.priSeg = state.priSeg === seg.dataset.seg && TIERS.includes(seg.dataset.seg) ? 'all' : seg.dataset.seg; renderPriority(); return; }
    const lt = tgt.closest('[data-load-reg],[data-load-city]');
    if (lt) {
      const ids = STORES.filter(s => (lt.dataset.loadReg ? regionOf(s) === lt.dataset.loadReg : s.c === lt.dataset.loadCity) && tierOk(s) && !coverInfo(s.id).covered).map(s => s.id);
      addToRoute(ids); renderRoute(); drawRouteLayer(lastRoute); fitStores([...lastRoute.order]); toast('+ ' + ids.length); return;
    }
    const th = tgt.closest('[data-sort]'); if (th) { const k = th.dataset.sort; state.tableSort = { k, d: state.tableSort.k === k ? -state.tableSort.d : (k === 'n' || k === 'c' ? 1 : -1) }; renderTable(); return; }
  });
  $('#q').addEventListener('input', debounce(e => { state.filters.q = e.target.value; renderList(); }, 150));
  $('#fCity').addEventListener('change', e => { state.filters.city = e.target.value; renderList(); fitStores(); });
  $('#fType').addEventListener('change', e => { state.filters.type = e.target.value; renderList(); fitStores(); });
  $('#fSort').addEventListener('change', e => { state.filters.sort = e.target.value; if (e.target.value === 'dist' && !state.gps) locate(ok => renderList()); else renderList(); });
  $('#addAllRoute').addEventListener('click', () => { const ids = filtered().filter(s => !coverInfo(s.id).covered).map(s => s.id); addToRoute(ids); toast('+ ' + ids.length); refresh(); });
  $('#listToggle').addEventListener('click', () => { const v = $('#view-map'); v.classList.toggle('list-open'); $('#listToggle span').textContent = v.classList.contains('list-open') ? t('showMap') : t('showList'); if (!v.classList.contains('list-open')) setTimeout(() => map.invalidateSize(), 320); });
  $('#locBtn').addEventListener('click', () => locate(ok => { if (ok) { map.setView([state.gps.lat, state.gps.lng], 14); refresh(); } }));
  $('#heatBtn').addEventListener('click', e => { state.heat = !state.heat; ls.set('heat', state.heat); e.currentTarget.classList.toggle('on', state.heat); e.currentTarget.setAttribute('aria-pressed', state.heat); drawHeat(); });
  $('#offBtn').addEventListener('click', openOfflineCard);
  $('#offBanner').addEventListener('click', e => { if (e.target.closest('#offLive')) goOffline(false); });
  $('#zoneBtn').addEventListener('click', e => { state.zones = !state.zones; ls.set('zones', state.zones); e.currentTarget.classList.toggle('on', state.zones); e.currentTarget.setAttribute('aria-pressed', state.zones); drawZones(); });
  $('#layerBtn').addEventListener('click', () => { const k = state.base === 'offline' ? state.layer : (state.layer === 'sat' ? 'streets' : 'sat'); state.offlineAuto = false; setTiles(k); ls.set('layer', k); renderOfflineUi(); toast(t('layer_' + k)); });
  $('#fitBtn').addEventListener('click', () => fitStores());
  $('#legend').addEventListener('click', e => {
    if (!e.target.closest('#legendBtn,#legendX')) return;
    const lg = $('#legend'); lg.classList.toggle('min', e.target.closest('#legendX') ? true : !lg.classList.contains('min'));
    ls.set('legendMin', lg.classList.contains('min')); $('#legendBtn').setAttribute('aria-expanded', !lg.classList.contains('min'));
  });
  $('#geoPause').addEventListener('click', () => { if (geo.running) { geo.paused = true; renderGeoBar(); } else { geo.paused = false; geoQueueStart(); } });
  $('#sheetClose').addEventListener('click', closeSheet);
  $('#scrim').addEventListener('click', closeSheet);
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') $('#modal').hidden = true; });
  new MutationObserver(() => { if ($('#modal').hidden) { $('#modalCard').onclick = null; $('#modalCard').oninput = null; } }).observe($('#modal'), { attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#modal').hidden) $('#modal').hidden = true; else closeSheet(); } });
  $('#clearRoute').addEventListener('click', () => { state.route.ids = []; state.route.skipped = []; saveRoute(); refresh(); });
  $('#startMode').addEventListener('change', e => { state.route.startMode = e.target.value; saveRoute(); if (e.target.value === 'gps') locate(() => renderRoute()); else renderRoute(); });
  $('#routeMode').addEventListener('change', e => { state.route.mode = e.target.value; saveRoute(); renderRoute(); });
  $('#routeTiers').addEventListener('change', e => { state.route.tiers = e.target.value; saveRoute(); renderRoute(); });
  $('#copyRoute').addEventListener('click', () => {
    const R = lastRoute, fromGps = R.origin?.why === 'gps';
    const lines = [`Ruta360 · ${new Date().toLocaleDateString()}`, ''].concat(R.order.map((id, i) => { const s = BYID[id]; return `${i + 1}. ${s.n}\n   ${fullAddr(s)}`; }));
    const L_ = legs(R.order, fromGps);
    if (L_.length) { lines.push('', 'Google Maps:'); L_.forEach(l => lines.push(`${t('leg', { n: l.n })} (${t('legStops', { a: l.a, b: l.b })}): ${l.url}`)); }
    copyText(lines.join('\n'));
  });
  $('#copyAddr').addEventListener('click', () => copyText(lastRoute.order.map(id => fullAddr(BYID[id])).join('\n')));
  $('#copyCsv').addEventListener('click', () => {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['Stop', 'Name', 'Address', 'City', 'State', 'Priority', 'Cases 2026', 'Recent cases', 'Task'].map(q).join(',')];
    lastRoute.order.forEach((id, i) => { const s = BYID[id], tk = tasksFor(s).find(x => x.strong) || tasksFor(s)[0]; rows.push([i + 1, s.n, s.a, s.c, 'CA', t(s.pr), s.y, s.r, tk ? tk.txt : ''].map(q).join(',')); });
    copyText(rows.join('\n'));
  });
  // team forms (delegated)
  document.addEventListener('submit', async e => {
    const f = e.target; e.preventDefault();
    if (f.id === 'chatForm') { const i = $('#chatInput'), v = i.value; i.value = ''; await sendChat(v); i.focus(); return; }
    if (f.id === 'profileForm') { state.user.name = $('#pName').value.trim(); ls.set('user', state.user); if (sb && sbUser) sb.auth.updateUser({ data: { name: state.user.name } }); renderSyncPill(); toast(t('saved')); }
    if (f.id === 'syncForm') { const url = $('#sUrl').value.trim(), key = $('#sKey').value.trim(); if (!/^https:\/\//.test(url) || key.length < 20) return; ls.set('sync', { url, key }); await initSupabase(); renderTeam(); }
    if (f.id === 'pwForm') {
      const btn = $('#pwBtn'); btn.disabled = true;
      const { error } = await sb.auth.signInWithPassword({ email: $('#pEmail').value.trim(), password: $('#pPass').value });
      btn.disabled = false;
      if (error) toast(/invalid/i.test(error.message) ? t('badLogin') : error.message);
      else { closeSheet(); $('#modal').hidden = true; go('map'); window.scrollTo(0, 0); toast(t('signedInWelcome')); }
    }
    if (f.id === 'addForm') {
      const id = 'new-' + uid().slice(0, 8), c = $('#aCity').value.trim();
      await api.saveMeta(id, { added: true, n: $('#aName').value.trim(), a: $('#aAddr').value.trim(), c, t: terrFor(c) });
      buildStores(); f.reset(); toast(t('addedStore')); refresh(); renderTeam(); geoQueueStart();
    }
  });
  document.addEventListener('click', async e => {
    if (e.target.id === 'sOut') { await sb.auth.signOut(); renderTeam(); }
    if (e.target.id === 'sDisc') { ls.set('sync', null); location.reload(); }
    if (e.target.id === 'retryGeo') geoQueueStart(true);
    if (e.target.id === 'priceImport') { const r = importPrices($('#pricePaste').value); if (!r.n) { toast(t('pasteNone')); return; } await api.saveSetting('prices', r.prices); rankSpenders(); bump(); renderPrices(); qbSoon(); if (state.tab === 'admin') renderAdmin(); toast(t('pasteDone', { n: r.n }) + (r.miss.length ? ' · ' + t('pasteMiss', { list: r.miss.slice(0, 4).join(', ') }) : '')); }
  });
  document.addEventListener('change', e => {
    if (e.target.dataset && e.target.dataset.pack != null) { const pk = Object.assign({}, state.settings.packs || {}); const n = Math.round(+e.target.value); if (n > 0) pk[e.target.dataset.pack] = n; else delete pk[e.target.dataset.pack]; api.saveSetting('packs', pk).then(() => { bump(); toast(t('saved')); }); return; }
    if (e.target.id === 'soundOn') { ls.set('sound', e.target.checked); if (e.target.checked) SFX.play('team-complete'); return; }
    if (e.target.id === 'qbMonth') { $('#qbCard').dataset.month = e.target.value; const [yy, mm] = e.target.value.split('-').map(Number), st = new Date(yy, mm - 1, 1).toISOString(); if (histFrom && st < histFrom) loadHistory(st).then(renderQb); renderQb(); return; }
    if (e.target.dataset.qb) { const q = qbSettings(); q[e.target.dataset.qb] = e.target.dataset.qb === 'next' ? +e.target.value : e.target.value.trim(); api.saveSetting('qb', q).then(() => { toast(t('saved')); qbSoon(); }); return; }
    if (e.target.id === 'cycleSel') { if (!canAdmin()) return; api.saveSetting('cycle', +e.target.value).then(() => { bump(); refresh(); renderAdmSettings(); toast(t('saved')); }); return; }
    if (e.target.dataset.price != null) {
      const prices = Object.assign({}, state.settings.prices); const v = e.target.value.trim();
      if (v === '') delete prices[e.target.dataset.price]; else prices[e.target.dataset.price] = +v;
      api.saveSetting('prices', prices).then(() => { rankSpenders(); qbSoon(); toast(t('saved')); });
    }
  });
  window.addEventListener('hashchange', () => go(location.hash.slice(1)));
  // swipe-down to close sheet on touch
  let y0 = null;
  $('#sheet').addEventListener('touchstart', e => { y0 = $('#sheetBody').scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  $('#sheet').addEventListener('touchend', e => { if (y0 != null && e.changedTouches[0].clientY - y0 > 90) closeSheet(); y0 = null; }, { passive: true });
  // refresh "covered" states and GPS periodically so the 15-day cycle and next stop stay current
  setInterval(() => { if (state.route.startMode === 'gps' && state.gps && state.tab === 'route') locate(() => renderRoute()); refreshSoon(); }, 120000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshSoon(); });
}

/* ---------- offline map ---------- */
async function probeFile(url) {
  try {
    const r = await fetch(url, { headers: { Range: 'bytes=0-6' } });
    if (!(r.ok || r.status === 206)) return false;
    return new TextDecoder().decode((await r.arrayBuffer()).slice(0, 7)) === 'PMTiles';
  } catch { return false; }
}
async function probeOfflineMap() {
  if (IS_FILE || !window.protomapsL) return null;
  const [ca, region] = await Promise.all([probeFile(OFF.ca), probeFile(OFF.region)]);
  return ca || region ? { ca, region } : null;
}
async function cachedSize(path) {
  try { const c = await caches.open('ruta360-map-v1'); const hit = await c.match(new URL(path, location.href).href); if (!hit) return 0; let n = +hit.headers.get('content-length') || 0; if (!n) n = (await hit.blob()).size; return n; } catch { return 0; }
}
async function offlineMapStatus() {
  if (!state.offlineMap) return { k: 'none' };
  const [ca, rg] = await Promise.all([cachedSize(OFF.ca), cachedSize(OFF.region)]);
  const need = (state.offlineMap.ca ? 1 : 0) + (state.offlineMap.region ? 1 : 0), have = (ca ? 1 : 0) + (rg ? 1 : 0);
  return { k: have >= need ? 'saved' : 'saving', mb: Math.max(1, Math.round((ca + rg) / 1048576)), ca: !!ca, rg: !!rg };
}
function goOffline(on, auto) {
  state.offlineAuto = !!(on && auto);
  setTiles(on ? 'offline' : state.layer);
  if (state.sel) miniMap('sheetMini', state.sel);
  renderOfflineUi();
}
function renderOfflineUi() {
  const on = state.base === 'offline';
  $('#offBtn')?.classList.toggle('on', on);
  const ban = $('#offBanner');
  if (ban) { ban.hidden = !on; ban.innerHTML = `${ICON.offline}<span>${navigator.onLine ? t('offPreview') : t('offNoSignal')}</span>${navigator.onLine ? `<button type="button" class="link" id="offLive">${t('offBackLive')}</button>` : ''}`; }
}
async function openOfflineCard() {
  const st = await offlineMapStatus(), on = state.base === 'offline';
  const line = (ok, avail, label) => `<div class="off-line">${ok ? `<span class="mini-ic done">${ICON.check}</span>` : `<span class="mini-ic wait">${ICON.cloud}</span>`}<span><b>${label}</b><small>${!avail ? t('offNotBuilt') : ok ? t('offSavedShort') : t('offSavingShort')}</small></span></div>`;
  $('#modalCard').innerHTML = `<h2>${t('offlineMap')}</h2>
    <p class="hint" style="margin-top:-6px">${t('offIntro')}</p>
    ${line(st.ca, state.offlineMap?.ca, t('offCa'))}
    ${line(st.rg, state.offlineMap?.region, t('offRegion'))}
    <p class="hint">${st.k === 'saved' ? t('offTotal', { mb: st.mb }) : t('offKeepOpen')} ${t('offSatNote')}</p>
    <div class="btn-row"><button type="button" class="btn ghost" id="offClose">${t('cancel')}</button>
      ${st.k === 'saving' && state.offlineMap ? `<button type="button" class="btn" id="offSave">${ICON.cloud}${t('offSaveNow')}</button>` : ''}
      <button type="button" class="btn primary" id="offToggle" style="flex:1">${on ? t('offBackLive') : t('offPreviewBtn')}</button></div>`;
  $('#modal').hidden = false;
  $('#offClose').onclick = () => { $('#modal').hidden = true; };
  $('#offToggle').onclick = () => { $('#modal').hidden = true; goOffline(!on, false); };
  const sv = $('#offSave'); if (sv) sv.onclick = () => { navigator.serviceWorker?.controller?.postMessage('cache-map'); toast(t('offSavingShort')); $('#modal').hidden = true; };
}
window.addEventListener('offline', () => { if (state.base !== 'offline') goOffline(true, true); });
window.addEventListener('online', () => { if (state.offlineAuto) goOffline(false); else renderOfflineUi(); });

/* ---------- boot ---------- */
function boot() {
  local.load();
  buildStores();
  applyI18n();
  initMap();
  bind();
  renderFilters();
  $('#heatBtn').classList.toggle('on', state.heat);
  $('#zoneBtn').classList.toggle('on', state.zones);
  // always open on the Map. Only a tap on a push notification (link has ?from=push) opens straight to its tab.
  const qs = new URLSearchParams(location.search), fromPush = qs.get('from') === 'push';
  // a refresh keeps the tab you were on; a fresh open of the app starts on the Map
  let isReload = false;
  try { const nav = performance.getEntriesByType('navigation')[0]; isReload = nav ? nav.type === 'reload' : performance.navigation?.type === 1; } catch {}
  const lastTab = (() => { try { return sessionStorage.getItem('ruta360:tab'); } catch { return null; } })();
  const startTab = fromPush ? (location.hash.slice(1) || 'map') : isReload ? (location.hash.slice(1) || lastTab || 'map') : 'map';
  if (fromPush) history.replaceState(null, '', location.pathname + '#' + startTab);
  go(startTab);
  refresh();
  if (!state.restoredView) setTimeout(() => fitStores(), 200);
  if (state.route.startMode === 'gps' && state.route.ids.length) locate(() => renderRoute());
  initSupabase().then(() => { if (!sb) geoQueueStart(); });
  probeOfflineMap().then(av => {
    state.offlineMap = av;
    if (av) navigator.serviceWorker?.controller?.postMessage('cache-map');
    if (!navigator.onLine) goOffline(true, true);
    if (state.tab === 'team') renderTeam();
  });
  if (!navigator.onLine) goOffline(true, true);
  renderChatBadge();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();
})();
