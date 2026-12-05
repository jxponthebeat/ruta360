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
  phone: '<svg viewBox="0 0 24 24"><path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2Z"/></svg>',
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
  filters: { q: '', city: '', region: '', pri: new Set(), more: new Set(), sort: 'y' },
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
function mergePregeo() {   // locations found ahead of time by the GitHub Action; hand-placed pins always win
  for (const [id, g] of Object.entries(PREGEO)) {
    const cur = state.geo[id];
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
const VIEW = () => state.county ? STORES.filter(s => s.k === state.county) : STORES;
const viewRegions = () => state.county ? REGIONS.filter(r => r.co === state.county) : REGIONS;
const regName = k => t('reg_' + k);
function priceOf(p) { const v = parseFloat(state.settings.prices?.[p]); return isNaN(v) ? null : v; }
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
  for (const v of visitsFor(id)) { if (isRecheck(v)) return null; if (COVER_OUTCOMES.has(v.outcome)) return v; }
  return null;
}
function lastRecheck(id) { const v = visitsFor(id)[0]; return v && isRecheck(v) ? v : null; }
const outcomeLabel = v => isRecheck(v) ? t('oRecheck') : ({ order: t('oOrder'), noorder: t('oNoOrder'), followup: t('oFollow'), closed: t('oClosed') }[v.outcome] || v.outcome);
const noteText = v => isRecheck(v) ? String(v.note).slice(RECHECK.length).trim() : (v.note || '');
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
  return m === 'all' || (m === 'hm' && (s.pr === 'high' || s.pr === 'med')) || (m === 'h' && s.pr === 'high') || (m === 'wb' && (s.st === 'winback' || coverInfo(s.id).due));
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
    mergePregeo();
  },
  persist() { ls.set('visits', state.visits.slice(-5000)); ls.set('geo', state.geo); ls.set('meta', state.meta); ls.set('settings', state.settings); },
};
let sb = null, sbUser = null, queue = ls.get('queue', []);
function syncCfg() { const o = ls.get('sync', null); return o && o.url ? o : (CFG.supabaseUrl ? { url: CFG.supabaseUrl, key: CFG.supabaseAnonKey } : null); }
function setSync(s) { state.sync = s; renderSyncPill(); }
async function initSupabase() {
  const c = syncCfg();
  if (!c || !window.supabase) { setSync('local'); return; }
  try {
    sb = window.supabase.createClient(c.url, c.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    const { data } = await sb.auth.getSession();
    sbUser = data.session?.user || null;
    sb.auth.onAuthStateChange((_e, session) => {
      const was = sbUser?.id; sbUser = session?.user || null;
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
    const since = new Date(Date.now() - 180 * DAY).toISOString();
    const [v, g, m, s] = await Promise.all([
      sb.from('ruta_visits').select('*').gte('created_at', since).order('created_at', { ascending: true }).limit(10000),
      sb.from('ruta_geo').select('*'),
      sb.from('ruta_store_meta').select('*').limit(50000),
      sb.from('ruta_settings').select('*'),
    ]);
    for (const r of [v, g, m, s]) if (r.error) throw r.error;
    const serverIds = new Set(v.data.map(x => x.id)), oldId = ls.get('user', {}).localId;
    const pendingLocal = state.visits.filter(x => !serverIds.has(x.id) && !queue.some(q => q.row && q.row.id === x.id));
    state.visits = v.data;
    for (const x of pendingLocal) { const row = Object.assign({}, x, { rep_id: sbUser.id }); state.visits.push(row); sb.from('ruta_visits').insert(row).then(r => { if (r.error) console.warn(r.error); }); }
    state.geo = Object.fromEntries(g.data.map(r => [r.store_id, { lat: r.lat, lng: r.lng, q: r.quality, src: r.source }]));
    state.meta = Object.fromEntries(m.data.map(r => [r.store_id, r.data || {}]));
    const st = Object.fromEntries(s.data.map(r => [r.key, r.value]));
    state.settings = Object.assign({ prices: {}, cycle: 15 }, st);
    mergePregeo(); bump();
    local.persist();
    channels.forEach(ch => sb.removeChannel(ch)); channels = [];
    const ch = sb.channel('ruta-db')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ruta_visits' }, onVisitChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ruta_geo' }, p => { const r = p.new; if (r?.store_id) { state.geo[r.store_id] = { lat: r.lat, lng: r.lng, q: r.quality, src: r.source }; refreshSoon(); } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ruta_store_meta' }, p => { const r = p.new; if (r?.store_id) { const isNew = !state.meta[r.store_id]; state.meta[r.store_id] = r.data || {}; if (isChatId(r.store_id)) { renderChat(); if (isNew && r.data?.rep_id !== state.user.id && !r.data?.deleted && state.tab !== 'team') toast(t('chatNew', { r: r.data?.rep || '?' }) + ': ' + String(r.data?.body || '').slice(0, 60)); return; } buildStores(); refreshSoon(); } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ruta_settings' }, p => { const r = p.new; if (r?.key) { state.settings[r.key] = r.value; rankSpenders(); refreshSoon(); } })
      .subscribe(st => { if (st === 'SUBSCRIBED') setSync('live'); if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') setSync('offline'); });
    const pres = sb.channel('ruta-presence', { config: { presence: { key: state.user.id } } });
    pres.on('presence', { event: 'sync' }, () => { state.online = Object.keys(pres.presenceState()).length || 1; renderSyncPill(); const o = $('#onlineTxt'); if (o) o.textContent = t('online', { n: state.online }); })
      .subscribe(async st => { if (st === 'SUBSCRIBED') await pres.track({ name: state.user.name, at: Date.now() }); });
    channels = [ch, pres];
    buildStores(); flushQueue(); refresh(); renderChat(); geoQueueStart();
  } catch (e) { console.warn('sync load failed', e); setSync('offline'); }
}
function onVisitChange(p) {
  bump();
  if (p.eventType === 'DELETE') { state.visits = state.visits.filter(v => v.id !== p.old.id); refreshSoon(); return; }
  const r = p.new; const i = state.visits.findIndex(v => v.id === r.id);
  if (i >= 0) state.visits[i] = r; else {
    state.visits.push(r);
    actNewest = r.id; setTimeout(() => { actNewest = null; }, 6000);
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
window.addEventListener('online', () => { flushQueue(); if (sb && sbUser) setSync('live'); geoQueueStart(); });
window.addEventListener('offline', () => { if (sb) setSync('offline'); });
setInterval(flushQueue, 30000);

const api = {
  async addVisit(storeId, outcome, cases, note) {
    const v = { id: uid(), store_id: storeId, outcome, cases: cases === '' || cases == null ? null : +cases, note: note || null, rep_name: state.user.name || '—', rep_id: state.user.id, created_at: new Date().toISOString() };
    state.visits.push(v); bump(); actNewest = v.id; setTimeout(() => { actNewest = null; }, 6000);
    state.route.skipped = state.route.skipped.filter(x => x !== storeId); saveRoute();
    await write('ruta_visits', 'insert', v);
    return v;
  },
  async delVisit(v) { state.visits = state.visits.filter(x => x.id !== v.id); bump(); await write('ruta_visits', 'delete', { id: v.id }); },
  async saveGeo(id, g) {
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
function geoTodo(retryFailed) { return STORES.filter(s => !state.geo[s.id] || (retryFailed && state.geo[s.id].q === 'failed')); }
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
async function geoQueueStart(retryFailed) {
  if (geo.running || !navigator.onLine) return;
  const lock = ls.get('geolock', 0);
  if (Date.now() - lock < 15000 && !retryFailed) { setTimeout(() => geoQueueStart(), 16000); return; }
  const todo = geoTodo(retryFailed);
  if (!todo.length) return;
  geo.running = true; geo.paused = false; geo.total = STORES.length; geo.done = STORES.length - todo.length;
  renderGeoBar();
  const front = todo.slice(), nomOnly = [], wait = ms => new Promise(r => setTimeout(r, ms));
  const finish = async (s, g) => { await api.saveGeo(s.id, g); geo.done++; ls.set('geolock', Date.now()); renderGeoBar(); updateMarker(s.id); drawHeatSoon(); zonesSoon(); };
  // Lane A: OpenStreetMap Nominatim, 1 request per second (its usage policy). Takes from the front, plus anything Photon couldn't pin exactly.
  const laneA = (async () => {
    while (!geo.paused) {
      const s = nomOnly.shift() || front.shift(); if (!s) break;
      let g = await nomOne(s);
      if (!g) g = await photonOne(s, false);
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
  return `<div class="pin ${ci.covered ? 'done' : s.pr}${state.sel === s.id ? ' sel' : ''}${rk && rk <= TOP_N ? ' big' : ''}"><span class="c"></span>${tags ? `<span class="tags">${tags}</span>` : ''}</div>`;
}
function pinKey(s) { const ci = coverInfo(s.id); return [s.pr, ci.covered, needsCheck(s), RANK[s.id] <= TOP_N, state.sel === s.id].join('|'); }
function makeIcon(s) { const big = RANK[s.id] <= TOP_N; return L.divIcon({ className: '', html: pinHtml(s), iconSize: big ? [20, 20] : [16, 16], iconAnchor: big ? [10, 10] : [8, 8], popupAnchor: [0, -14] }); }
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
    <h4>${esc(s.n)}</h4>
    <div class="s">${esc(s.a)}, ${esc(s.c)}</div>
    <div class="sd-badges">${tierBadge(s)}${s.st === 'winback' ? `<span class="badge winback">${t('winback')}</span>` : ''}${rk && rk <= TOP_N ? `<span class="badge gold">$ ${t('rank', { n: rk })}</span>` : ''}${ci.covered ? `<span class="badge ok">${ICON.check}${t('confirmed')}</span>` : ''}</div>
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
  const pts = [];
  for (const id of visibleIds) { const c = ll(id), s = BYID[id]; if (!c || !s) continue; const w = needScore(s); if (w > 0.05) pts.push([c[0], c[1], w]); }
  heat = L.heatLayer(pts, { radius: 30, blur: 24, maxZoom: 13, max: 1, minOpacity: .25, gradient: { .15: '#3a0006', .35: '#8a000e', .55: '#d4001a', .75: '#ff3b2f', .92: '#ff8a3d', 1: '#ffd36b' } }).addTo(map);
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
  }, () => { toast(t('gpsDenied')); cb && cb(false); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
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
    if (f.pri.size && !f.pri.has(s.pr)) return false;
    if (f.more.has('check') && !needsCheck(s)) return false;
    if (f.more.has('top') && !(RANK[s.id] <= TOP_N)) return false;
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
  const ic = (rk && rk <= TOP_N ? '<span class="mini-ic money">$</span>' : '') + (needsCheck(s) ? `<span class="mini-ic eye">${ICON.eye}</span>` : '') + (ci.covered ? `<span class="mini-ic done">${ICON.check}</span>` : '');
  const sub = opts.sub ?? `${esc(s.c)} · ${t(s.st)}${ci.last ? ' · ' + ago(ci.last.created_at) : ''}`;
  return `<div class="row${state.sel === s.id ? ' sel' : ''}" role="listitem" data-open="${s.id}">
    <span class="dot" style="background:var(--${ci.covered ? 'ok' : s.pr})"></span>
    <div><div class="t"><span style="overflow:hidden;text-overflow:ellipsis">${esc(s.n)}</span><span class="ic">${ic}</span></div><div class="s">${sub}</div></div>
    <div class="v">${fmtC(opts.val ?? s.y)}<small>${opts.valL ?? t('store2026')}</small></div>
    ${opts.noAdd ? '' : `<button type="button" class="addbtn${inR ? ' on' : ''}" data-route="${s.id}" aria-label="${t('addToRoute')}">${inR ? ICON.check : ICON.plus}</button>`}
  </div>`;
}
function renderFilters() {
  const cities = [...new Set(VIEW().map(s => s.c))].sort();
  $('#fCity').innerHTML = `<option value="">${t('allCities')}</option>` + cities.map(c => `<option${c === state.filters.city ? ' selected' : ''}>${esc(c)}</option>`).join('');
  $('#fSort').value = state.filters.sort;
  $('#fPri').innerHTML = TIERS.map(k => `<button type="button" class="chip${state.filters.pri.has(k) ? ' on' : ''}" data-pri="${k}"><span class="d" style="background:var(--${k})"></span>${t(k)} <b>${VIEW().filter(s => s.pr === k).length}</b></button>`).join('');
  const more = [['check', t('needsCheck')], ['top', '$ ' + t('bigSpender')], ['winback', t('winback')], ['pending', t('pending')], ['done', t('confirmed')]];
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
  renderCounty(); renderFilters(); refresh(); if (state.tab === 'priority') renderPriority(); if (state.tab === 'revenue') renderRevenue();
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
    <div class="li"><span class="mini-ic money">$</span><span>${t('legendTop')}</span></div>
    <div class="li"><span class="mini-ic eye">${ICON.eye}</span><span>${t('legendEye')}</span></div>
    <div class="li"><span class="mini-ic done">${ICON.check}</span><span>${t('legendDone', { d: cycleDays() })}</span></div>
    <div class="li"><span class="dots">${TIERS.map(k => `<i style="background:var(--${k})"></i>`).join('')}</span><span>${TIERS.map(k => t(k)).join(' · ')}</span></div>`;
}

/* ---------- team roles: bosses/admins and dev get a shine on their name; employees stay plain white ---------- */
const ROLES = { jesse: 'boss', genesis: 'bossb', juan: 'dev' };   // Jesse: vibrant yellow, Genesis: vibrant blue, Juan: red
const roleOf = n => ROLES[String(n || '').trim().split(/\s+/)[0].toLowerCase()] || '';
const ROLE_ICON = {
  boss: '<svg viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8Z"/></svg>',
  bossb: '<svg viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8Z"/></svg>',
  dev: '<svg viewBox="0 0 24 24"><path d="m8 7-5 5 5 5m8-10 5 5-5 5M14 4l-4 16"/></svg>',
};
function nameHtml(n, tag = true) {
  const r = roleOf(n), safe = esc(n || '—');
  if (!r) return `<span class="nm">${safe}</span>`;
  return `<span class="nm nm-${r}">${safe}</span>${tag ? `<span class="role-tag role-${r}">${ROLE_ICON[r]}${t(r === 'dev' ? 'roleDev' : 'roleBoss')}</span>` : ''}`;
}
const avClass = n => { const r = roleOf(n); return r ? ' av-' + r : ''; };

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
    return `${sep}<div class="msg${mine ? ' mine' : ''}${roleOf(m.rep) ? ' role-' + roleOf(m.rep) + '-msg' : ''}"><span class="av${avClass(m.rep)}">${esc((m.rep || '?').slice(0, 2).toUpperCase())}</span><div class="bubble"><div class="mh"><b>${nameHtml(m.rep)}</b><span>${esc(d.toLocaleTimeString(state.lang === 'es' ? 'es-US' : 'en-US', { hour: 'numeric', minute: '2-digit' }))}</span>${mine ? `<button type="button" class="msg-x" data-delmsg="${esc(m.id)}" aria-label="${t('delete')}">${ICON.x}</button>` : ''}</div><div class="mb">${esc(m.body)}</div></div></div>`;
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
  renderChat();
}

/* ---------- live activity carousel (map) ---------- */
let actTimer = null, actNewest = null;
function renderActivity() {
  const el = $('#activity'); if (!el) return;
  const hidden = ls.get('actHidden', false);
  const since = Date.now() - 7 * DAY;
  const recent = state.visits.filter(v => BYID[v.store_id] && new Date(v.created_at).getTime() >= since).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 10);
  const todo = VIEW().filter(needsCheck).length;
  const oc = { order: t('oOrder'), noorder: t('oNoOrder'), followup: t('oFollow'), closed: t('oClosed') };
  el.classList.toggle('min', hidden);
  if (hidden) {
    el.innerHTML = `<button type="button" class="act-pill" id="actShow"><i class="live-dot"></i>${t('activity')}${recent.length ? ` <b>${recent.length}</b>` : ''}</button>`;
    clearInterval(actTimer); return;
  }
  const cards = recent.map(v => { const st = BYID[v.store_id], ok = COVER_OUTCOMES.has(v.outcome);
    return `<button type="button" class="act-card${v.id === actNewest ? ' fresh' : ''}" data-open="${st.id}"><span class="act-av ${ok ? 'ok' : ''}">${ok ? ICON.check : esc((v.rep_name || '?').slice(0, 1).toUpperCase())}</span><span class="act-tx"><b>${esc(st.n)}</b><small>${nameHtml(v.rep_name, false)} · ${esc(outcomeLabel(v))} · ${ago(v.created_at)}</small></span></button>`; }).join('');
  el.innerHTML = `<div class="act-head"><span><i class="live-dot"></i>${t('activity')}</span><span class="act-acts"><button type="button" class="link" data-go="team">${t('seeAll')} ›</button><button type="button" class="act-x" id="actHide" aria-label="${t('hide')}">${ICON.x}</button></span></div>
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
      <div data-open="${id}" style="cursor:pointer"><div class="t"><span>${esc(s.n)}</span>${ic}</div><div class="s">${leg}${esc(s.a)}, ${esc(s.c)}${cls === 'done' && ci.last ? ' · ' + t('confirmed') + ' ' + nameHtml(ci.last.rep_name, false) + ' ' + ago(ci.last.created_at) : ''}</div></div>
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
  const segs = [['all', t('segAll')], ['check', t('needsCheck')], ['revisit', t('segRevisit')], ['decline', t('segDecline')], ['top', '$ ' + t('bigSpender')], ...TIERS.map(k => [k, t(k)])];
  $('#priSeg').innerHTML = segs.map(([k, l]) => `<button type="button" class="chip${state.priSeg === k ? ' on' : ''}" data-seg="${k}">${esc(l)}</button>`).join('');
  let arr = VIEW().slice(), opts = {};
  const sg = state.priSeg;
  if (TIERS.includes(sg)) arr = arr.filter(s => s.pr === sg);
  if (sg === 'check') arr = arr.filter(needsCheck).sort((a, b) => needScore(b) - needScore(a));
  else if (sg === 'revisit') arr = arr.filter(s => !coverInfo(s.id).covered && (s.st === 'winback' || coverInfo(s.id).due)).sort((a, b) => b.y - a.y);
  else if (sg === 'decline') { arr = arr.filter(s => s.st === 'reorder' && s.e >= 8 && pace(s).change <= -.4).sort((a, b) => pace(a).change - pace(b).change); }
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
  el.innerHTML = rows.map(r => `<div class="bar-row${r.id ? ' click' : ''}"${r.id ? ` data-open="${r.id}"` : ''}><span class="bl" title="${esc(r.l)}">${esc(r.l)}</span><span class="bt"><i style="width:${Math.max(0, r.v) / max * 100}%"></i>${r.r != null ? `<i class="r" style="width:${Math.max(0, r.r) / max * 100}%"></i>` : ''}</span><span class="bv">${opts.money ? fmtMoney(r.v) : fmtC(r.v)}</span></div>`).join('');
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
  // growth: biggest volume at stake (win-backs + slowing), cases needed to reach $$$ state
  const growth = VIEW().filter(s => !coverInfo(s.id).covered && (s.st === 'winback' || (s.e >= 8 && pace(s).change <= -.4) || (!moneyGap(s).great && (s.pr === 'med')))).map(s => ({ s, gap: moneyGap(s).needQ }))
    .sort((a, b) => (b.s.y - a.s.y)).slice(0, 14);
  $('#growth').innerHTML = growth.map(({ s, gap }) => rowHtml(s, { sub: `${esc(s.c)} · ${s.st === 'winback' ? t('winback') : t('segDecline')} · ${t('gapShort', { n: fmtC(gap) })}`, val: s.y })).join('') || '<div class="empty-st">—</div>';
  const zero = VIEW().filter(s => s.y <= 2).sort((a, b) => a.y - b.y);
  $('#zeroLow').innerHTML = zero.slice(0, 40).map(s => rowHtml(s, { sub: `${esc(s.c)} · ${s.y <= 0 ? t('opp') : t('low')}` })).join('');
  renderTable();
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

/* ---------- team view ---------- */
function renderTeam() {
  const feed = state.visits.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 40);
  const oc = { order: t('oOrder'), noorder: t('oNoOrder'), followup: t('oFollow'), closed: t('oClosed') };
  $('#feed').innerHTML = feed.length ? feed.map(v => {
    const s = BYID[v.store_id]; if (!s) return '';
    return `<div class="feed-row" data-open="${s.id}" style="cursor:pointer"><span class="av${avClass(v.rep_name)}">${esc((v.rep_name || '?').slice(0, 2).toUpperCase())}</span><div><b>${nameHtml(v.rep_name)}</b> · ${esc(outcomeLabel(v))}${v.cases ? ' · ' + fmtC(v.cases) + ' ' + t('cases2026').split(' ').pop() : ''}<div class="muted">${esc(s.n)}, ${esc(s.c)}${noteText(v) ? ' — ' + esc(noteText(v)) : ''}</div></div><span class="muted">${ago(v.created_at)}</span></div>`;
  }).join('') : `<div class="empty-st">${t('noActivity')}</div>`;
  $('#onlineTxt').textContent = state.sync === 'live' ? t('online', { n: state.online }) : '';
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
    <label class="fld">${t('coverWindow')}<select id="cycleSel">${[7, 15, 21, 30].map(n => `<option value="${n}"${n === cyc ? ' selected' : ''}>${t('days', { n })}</option>`).join('')}</select></label>
    <p class="hint">${t('cycleHint', { d: cyc })}</p>
    <div class="qsec"><h3>${t('offlineMap')}</h3><p class="hint" id="offlineTxt" style="margin:0">…</p></div>`;
  offlineMapStatus().then(st => { const el = $('#offlineTxt'); if (el) el.textContent = st.k === 'saved' ? t('offSaved', { mb: st.mb ?? '' }) : st.k === 'saving' ? t('offSaving') : t('offNone'); });
  // add store
  const cities = [...new Set(STORES.map(s => s.c))].sort();
  $('#addStoreCard').innerHTML = `<div class="card-h"><h2>${t('addStore')}</h2></div><form id="addForm">
    <label class="fld">${t('storeName')}<input type="text" id="aName" required maxlength="80"></label>
    <label class="fld">${t('address')}<input type="text" id="aAddr" required maxlength="120" autocomplete="street-address"></label>
    <label class="fld">${t('city')}<input type="text" id="aCity" required list="cityList" maxlength="40"><datalist id="cityList">${cities.map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>
    <button class="btn primary" type="submit">${t('add')}</button></form>`;
  // prices
  $('#pricesCard').innerHTML = `<div class="card-h"><h2>${t('prices')}</h2></div><p class="hint">${t('pricesHint')}</p>
    <div class="price-grid">${PRODUCTS.map(([p]) => `<label>${esc(p)}<input type="number" inputmode="decimal" min="0" step="0.01" placeholder="$ / case" data-price="${esc(p)}" value="${priceOf(p) ?? ''}"></label>`).join('')}</div>`;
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
    <div class="qsec"><h3>${t('qNotFound')}<span class="muted">${notFound.length}${notYet.length ? ' · ' + t('qPending', { n: notYet.length }) : ''}</span></h3>${chips(notFound)}</div>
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
  $('#avatarBtn').className = 'avatar' + avClass(state.user.name);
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
    <div class="sd-h"><h2 id="sheetTitle">${esc(s.n)}</h2></div>
    <div class="sd-badges">${tierBadge(s)}<span class="badge ${s.st === 'winback' ? 'winback' : ''}">${t(s.st)}</span>${rk && rk <= TOP_N ? `<span class="badge gold">$ ${t('rank', { n: rk })}</span>` : rk ? `<span class="badge">${t('rank', { n: rk })}</span>` : ''}${ci.covered ? `<span class="badge ok">${ICON.check}${t('confirmed')} · ${t('nextCheck', { d: fmtDate(ci.next) })}</span>` : ci.due ? `<span class="badge winback">${t('followDue')}</span>` : ''}${s.f.map(f => `<span class="badge flag">${t('flag_' + f)}</span>`).join('')}</div>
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
    <div class="sd-sec"><h3>${t('notes')}</h3><form id="metaForm">
      <label class="fld">${t('buyer')}<input type="text" id="mBuyer" maxlength="80" value="${esc(meta.buyer || '')}"></label>
      <label class="fld">${t('phone')}<input type="tel" id="mPhone" maxlength="30" value="${esc(meta.phone || '')}" autocomplete="tel"></label>
      ${meta.phone ? `<div class="muted" style="margin:-4px 0 10px">${ICON.phone.replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px"')} <a href="tel:${esc(String(meta.phone).replace(/[^\d+]/g, ''))}" style="color:var(--red2)">${esc(meta.phone)}</a></div>` : ''}
      <label class="fld">${t('bestDay')}<input type="text" id="mDay" maxlength="60" value="${esc(meta.day || '')}"></label>
      <label class="fld">${t('note')}<textarea id="mNote" maxlength="1000">${esc(meta.note || '')}</textarea></label>
      <button class="btn sm" type="submit">${t('save')}</button></form></div>
    ${s.p.length ? `<div class="sd-sec"><h3>${t('product')}</h3><table class="ptable"><thead><tr><th>${t('product')}</th><th>${t('storeRecent')}</th><th>2026</th></tr></thead><tbody>${[...s.p].sort((a, b) => b[2] - a[2]).map(([p, r, y]) => `<tr><td>${esc(p)}</td><td class="r${r < 0 ? ' neg' : ''}">${fmtC(r)}</td><td class="r${y < 0 ? ' neg' : ''}">${fmtC(y)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="sd-sec"><h3>${t('history')}</h3><div class="hist">${hist.length ? hist.slice(0, 20).map(v => `<div><b>${esc(outcomeLabel(v))}</b>${v.cases ? ' · ' + fmtC(v.cases) : ''} · ${nameHtml(v.rep_name, false)} · ${new Date(v.created_at).toLocaleString(state.lang === 'es' ? 'es-US' : 'en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}${noteText(v) ? `<div class="muted">${esc(noteText(v))}</div>` : ''}</div>`).join('') : `<div class="muted">${t('never')}</div>`}</div></div>
    <div class="sd-sec"><h3>${t('mapPin')}</h3><div class="btn-row"><button class="btn sm" type="button" data-act="place" data-id="${id}">${t('placePin')}</button>${ll(id) ? `<button class="btn sm" type="button" data-act="drag" data-id="${id}">${t('movePin')}</button>` : ''}</div></div>
    <div class="sticky-acts"><button class="btn" type="button" data-act="${inR ? 'unroute' : 'route'}" data-id="${id}">${inR ? ICON.check + t('inRoute') : '+ ' + t('addToRoute')}</button><button class="btn ok" type="button" data-act="visit" data-id="${id}">${ICON.check}${t('markVisited')}</button></div>`;
  $('#sheet').hidden = false; $('#scrim').hidden = false;
  $('#sheetBody').scrollTop = 0;
  miniMap('sheetMini', id);
  $('#metaForm').onsubmit = e => { e.preventDefault(); api.saveMeta(id, { buyer: $('#mBuyer').value.trim(), phone: $('#mPhone').value.trim(), day: $('#mDay').value.trim(), note: $('#mNote').value.trim() }).then(() => { toast(t('saved')); openStore(id); }); };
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
function visitModal(id) {
  const s = BYID[id];
  const outs = [['order', t('oOrder')], ['noorder', t('oNoOrder')], ['followup', t('oFollow')], ['closed', t('oClosed')]];
  let pick = 'order';
  $('#modalCard').innerHTML = `<h2>${t('outcomeTitle', { s: esc(s.n) })}</h2>
    <div class="opts">${outs.map(([k, l]) => `<button type="button" data-o="${k}" class="${k === pick ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>
    <label class="fld">${t('casesOrdered')}<input type="number" id="vCases" inputmode="decimal" min="0" step="0.5"></label>
    <label class="fld">${t('visitNote')}<textarea id="vNote" maxlength="500"></textarea></label>
    <p class="hint">${t('confirmHint', { d: cycleDays() })}</p>
    <div class="btn-row"><button type="button" class="btn ghost" id="vCancel">${t('cancel')}</button><button type="button" class="btn ok" id="vSave" style="flex:1">${ICON.check}${t('logVisit')}</button></div>`;
  $('#modal').hidden = false;
  $$('#modalCard [data-o]').forEach(b => b.onclick = () => { pick = b.dataset.o; $$('#modalCard [data-o]').forEach(x => x.classList.toggle('on', x === b)); });
  $('#vCancel').onclick = () => { $('#modal').hidden = true; };
  $('#vSave').onclick = async () => {
    $('#vSave').disabled = true;
    const v = await api.addVisit(id, pick, $('#vCases').value, $('#vNote').value.trim());
    $('#modal').hidden = true;
    refresh();
    if (state.sel === id) openStore(id);
    toast(COVER_OUTCOMES.has(pick) ? t('visitSaved') : t('attemptSaved'), { label: t('undo'), fn: async () => { await api.delVisit(v); refresh(); if (state.sel === id) openStore(id); toast(t('undone')); } });
  };
}

/* ---------- undo confirmed / not sure ---------- */
function unconfirmModal(id) {
  const s = BYID[id], v = lastCover(id); if (!v) return;
  const mine = v.rep_id === state.user.id;
  let pick = mine && Date.now() - new Date(v.created_at).getTime() < DAY ? 'remove' : 'unsure';
  $('#modalCard').innerHTML = `<h2>${t('undoTitle', { s: esc(s.n) })}</h2>
    <p class="hint" style="margin-top:-6px">${t('undoInfo', { r: nameHtml(v.rep_name, false), w: ago(v.created_at) })}</p>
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
  if (act === 'unconfirm') { unconfirmModal(id); return; }
  if (act === 'route') { addToRoute([id]); refresh(); if (state.sel === id) openStore(id); toast('+ ' + BYID[id].n); return; }
  if (act === 'unroute') { state.route.ids = state.route.ids.filter(x => x !== id); saveRoute(); refresh(); if (state.sel === id) openStore(id); return; }
  if (act === 'skip') { if (!state.route.skipped.includes(id)) state.route.skipped.push(id); saveRoute(); refresh(); return; }
  if (act === 'place') { placing = id; closeSheet(); go('map'); toast(t('tapToPlace'), { label: t('cancel'), fn: () => { placing = null; } }); map.getContainer().style.cursor = 'crosshair'; return; }
  if (act === 'drag') { const m = markers[id]; closeSheet(); go('map'); if (m) { if (!map.hasLayer(m)) m.addTo(map); m.dragging.enable(); map.setView(m.getLatLng(), 17); toast(t('dragHint')); } return; }
}

/* ---------- navigation ---------- */
function go(tab) {
  if (!['map', 'route', 'priority', 'revenue', 'team'].includes(tab)) tab = 'map';
  state.tab = tab;
  $$('.view').forEach(v => { v.hidden = v.dataset.view !== tab; });
  $$('.nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
  if (tab === 'map' || tab === 'route') moveMap(tab);
  if (tab === 'route') { renderRoute(); syncMarkers([]); const ids = [...lastRoute.done, ...lastRoute.order]; if (ids.length) setTimeout(() => fitStores(ids), 80); }
  if (map) drawZones();
  if (tab === 'map') { renderList(); drawRouteLayer(state.route.ids.length ? lastRoute : null); }
  if (tab === 'priority') renderPriority();
  if (tab === 'revenue') renderRevenue();
  if (tab === 'team') { renderTeam(); renderChat(); }
  renderChatBadge();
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
  if (state.tab === 'revenue') renderRevenue();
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
  // keep the app UI from zooming on phones; pinch-zoom still works inside the maps
  document.addEventListener('gesturestart', e => { if (!e.target.closest?.('.leaflet-container')) e.preventDefault(); });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 && !e.target.closest?.('.leaflet-container')) e.preventDefault(); }, { passive: false });
  let lastTap = 0; document.addEventListener('touchend', e => { const n = Date.now(); if (n - lastTap < 300 && !e.target.closest?.('.leaflet-container,input,textarea,select')) e.preventDefault(); lastTap = n; }, { passive: false });
  ['#countyMap', '#countyPri', '#countyRev', '#countyRoute', '#regionBar', '#fPri', '#fMore', '#terrChips', '#cityChips', '#priSeg'].forEach(q => enhanceScroller($(q)));
  document.addEventListener('click', e => {
    const tgt = e.target;
    const tab = tgt.closest('[data-tab]'); if (tab) { closeSheet(); go(tab.dataset.tab); return; }
    const g2 = tgt.closest('[data-go]'); if (g2) { go(g2.dataset.go); return; }
    const lang = tgt.closest('[data-lang]'); if (lang) { state.lang = lang.dataset.lang; ls.set('lang', state.lang); applyI18n(); if (state.base === 'offline') setTiles('offline'); renderOfflineUi(); renderFilters(); refresh(); go(state.tab); if (state.sel) openStore(state.sel); return; }
    const rt = tgt.closest('[data-route]'); if (rt) { e.stopPropagation(); const id = rt.dataset.route; action(state.route.ids.includes(id) ? 'unroute' : 'route', id); return; }
    const act = tgt.closest('[data-act]'); if (act && !act.closest('.leaflet-popup')) { action(act.dataset.act, act.dataset.id); return; }
    const mm = tgt.closest('[data-mini]'); if (mm) { ls.set('miniMode', mm.dataset.mini); $$('[data-mini]').forEach(b => b.classList.toggle('on', b === mm)); if (state.sel) miniMap('sheetMini', state.sel); if (lastRoute?.order[0]) miniMap('nbsMini', lastRoute.order[0], { static: true, zoom: 17 }); return; }
    const cp = tgt.closest('[data-copy]'); if (cp) { copyText(cp.dataset.copy); return; }
    const op = tgt.closest('[data-open]'); if (op) { openStore(op.dataset.open); return; }
    const dm = tgt.closest('[data-delmsg]'); if (dm) { api.saveMeta(dm.dataset.delmsg, { deleted: true }).then(renderChat); return; }
    const cty = tgt.closest('[data-county]'); if (cty) { setCounty(cty.dataset.county); return; }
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
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'cycleSel') { api.saveSetting('cycle', +e.target.value); refresh(); renderTeam(); }
    if (e.target.dataset.price != null) {
      const prices = Object.assign({}, state.settings.prices); const v = e.target.value.trim();
      if (v === '') delete prices[e.target.dataset.price]; else prices[e.target.dataset.price] = +v;
      api.saveSetting('prices', prices).then(() => { rankSpenders(); toast(t('saved')); });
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
  go(location.hash.slice(1) || 'map');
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
