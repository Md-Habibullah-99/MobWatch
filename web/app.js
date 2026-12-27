'use strict';
const $ = (id) => document.getElementById(id);
const native = window.MobWatchNative || null; // set by the Android app

const GROUPS = { mob: 'Mob & unrest', crime: 'Violent crime', conflict: 'War & terror' };
const CATS = {
  mob_attack: ['mob', 'Mob attack / lynching'], riot: ['mob', 'Riot / violent protest'], clash: ['mob', 'Group clash'],
  shooting: ['crime', 'Shooting'], assault: ['crime', 'Killing / assault'], sexual: ['crime', 'Sexual violence'], kidnapping: ['crime', 'Kidnapping'],
  bombing: ['conflict', 'Bombing / terror'], war: ['conflict', 'Armed conflict'],
};
const ICONS = {
  mob_attack: '<circle cx="8" cy="4.500" r="2.500"/><circle cx="3" cy="6" r="1.800"/><circle cx="13" cy="6" r="1.800"/><path d="M4 14c0-3.500 1.600-5.500 4-5.500s4 2 4 5.500ZM.300 13c0-2.600.900-4.200 2.900-4.300C3 10 2.700 11.300 2.700 13ZM15.700 13c0-2.600-.900-4.200-2.900-4.300.200 1.300.500 2.600.500 4.300Z"/>',
  riot: '<path d="M8.600.800c.500 2.700 4.400 4.400 4.400 8.700A5 5 0 0 1 3 9.800c0-1.900.900-3 1.900-4.200.200 1.100.700 1.700 1.400 1.900C6.100 5 6.900 2.300 8.600.800Z"/>',
  clash: '<path d="M1 5h5V2.500L10 6.500 6 10.500V8H1ZM15 14h-4.500v2L7 12.500 10.500 9v2H15Z"/>',
  shooting: '<path d="M7.200.500h1.600v2.100a5.500 5.500 0 0 1 4.600 4.600h2.100v1.600h-2.100a5.500 5.500 0 0 1-4.600 4.600v2.100H7.200v-2.100a5.500 5.500 0 0 1-4.600-4.600H.500V7.200h2.100a5.500 5.500 0 0 1 4.600-4.600ZM8 4.200a3.800 3.800 0 1 0 0 7.600 3.800 3.800 0 0 0 0-7.600Zm0 2.200a1.600 1.600 0 1 1 0 3.200 1.600 1.600 0 0 1 0-3.200Z"/>',
  assault: '<path d="M14.800 1.200c-.400 4.300-2.500 7-5.900 8.700L6.100 7.100ZM5.300 7.900l2.800 2.800-1 1-.900-.900-3.500 3.500a1.300 1.300 0 0 1-1.900-1.900L4.300 9.900l-1-1Z"/>',
  sexual: '<path d="M8 .800 14 3v4.600c0 3.600-2.400 6.200-6 7.600-3.600-1.400-6-4-6-7.600V3Zm-.900 3.400v5h1.800v-5Zm0 6.200v1.800h1.800v-1.800Z"/>',
  kidnapping: '<path d="M4 7V5a4 4 0 0 1 8 0v2h1.200v7.500H2.800V7Zm1.800 0h4.400V5a2.200 2.200 0 0 0-4.400 0Z"/>',
  bombing: '<path d="m8 .500 1.500 3.600L13 2l-.800 3.900 3.800.600-3.100 2.300 2.400 3-3.900-.300.100 4L8 12.900l-3.500 2.600.100-4-3.900.300 2.400-3L0 6.500l3.800-.600L3 2l3.500 2.100Z"/>',
  war: '<path d="M14.800 1.200c.200 3.700-1 6.300-3.300 8.300l.100 3.100-2.800 2.200-.700-3-2.900-2.900-3-.700 2.200-2.800 3.100.100c2-2.300 3.600-4.500 7.300-4.300ZM10.500 4a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3ZM4.200 11l.900.900L2 14.900 1.100 14Z"/>',
};
const RANGES = [[24, '24 hours'], [72, '3 days'], [168, '7 days'], [720, '30 days']];

const saved = (() => { try { return JSON.parse(localStorage.getItem('view') || '{}'); } catch { return {}; } })();
const state = {
  hours: RANGES.some(([h]) => h === saved.hours) ? saved.hours : 24,
  off: new Set((saved.off || []).filter((g) => GROUPS[g])),
  category: CATS[saved.category] ? saved.category : '', country: typeof saved.country === 'string' ? saved.country : '',
  sort: saved.sort || 'new', victims: !!saved.victims, exact: !!saved.exact, search: '',
  all: [], shown: [], selected: null, limit: 60, generatedAt: Date.now(),
};
const save = () => { try { const { hours, off, category, country, sort, victims, exact } = state; localStorage.setItem('view', JSON.stringify({ hours, off: [...off], category, country, sort, victims, exact })); } catch { /* private mode */ } };

/* ---------- small helpers ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n) => Number(n).toLocaleString('en');
const icon = (c) => `<svg viewBox="0 0 16 16" fill="currentColor" fill-rule="evenodd" aria-hidden="true">${ICONS[c]}</svg>`;
const dot = (i) => `<div class="dot${i.precision === 'city' ? '' : ' approx'}" data-g="${i.group}">${icon(i.category)}</div>`;
const ago = (t) => {
  const m = Math.max(0, Math.round((state.generatedAt - t) / 60e3));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`;
};
const when = (t) => new Date(t).toLocaleString('en', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fromHeadline = (i) => i.victimsFrom === 'headline';
const victimsText = (i) => {
  if (!fromHeadline(i)) return '';
  return [i.killed ? `<b>${fmt(i.killed)} killed</b>` : '', i.injured ? `<b>${fmt(i.injured)} injured</b>` : ''].filter(Boolean).join(', ');
};

/* ---------- map ---------- */
const map = L.map('map', { worldCopyJump: true, minZoom: 2, zoomControl: true, maxBounds: [[-85, -Infinity], [85, Infinity]] }).setView(innerWidth < 821 ? [22, 40] : [25, 15], 2);
map.attributionControl.setPrefix('');
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>, news: <a href="https://www.gdeltproject.org/" target="_blank" rel="noopener">GDELT</a>' }).addTo(map);
const cluster = L.markerClusterGroup({
  maxClusterRadius: 44, showCoverageOnHover: false, chunkedLoading: true, spiderfyDistanceMultiplier: 1.6, spiderLegPolylineOptions: { weight: 1, color: '#777', opacity: 0.6 },
  iconCreateFunction(c) {
    const n = { mob: 0, crime: 0, conflict: 0 }, kids = c.getAllChildMarkers();
    for (const m of kids) n[m.incident.group]++;
    let a = 0;
    const stops = Object.keys(n).filter((g) => n[g]).map((g) => { const from = a; a += (n[g] / kids.length) * 360; return `var(--${g}) ${from}deg ${a}deg`; });
    const size = 34 + Math.min(22, Math.sqrt(kids.length) * 2.2);
    return L.divIcon({ className: '', iconSize: [size, size], html: `<div class="ring" style="background:conic-gradient(${stops})"><span>${fmt(kids.length)}</span></div>` });
  },
}).addTo(map);
const markers = new Map();
const sizeOf = (i) => 26 + Math.min(26, Math.sqrt(fromHeadline(i) ? i.killed || 0 : 0) * 4);
const makeIcon = (i) => { const s = sizeOf(i); return L.divIcon({ className: state.selected === i.id ? 'sel' : '', iconSize: [s, s], html: dot(i) }); };

function drawMap() {
  cluster.clearLayers();
  markers.clear();
  const list = state.shown.map((i) => {
    const v = victimsText(i);
    const m = L.marker([i.lat, i.lon], { icon: makeIcon(i), keyboard: true, alt: `${CATS[i.category][1]}, ${i.place}` });
    m.incident = i;
    m.bindTooltip(`<strong>${esc(i.title.slice(0, 120))}</strong><br>${esc(i.place)}${v ? `<br>${v}` : ''}`, { direction: 'top', offset: [0, -12], className: 'maptip' });
    m.on('click', () => select(i.id));
    markers.set(i.id, m);
    return m;
  });
  cluster.addLayers(list);
}

/* ---------- data ---------- */
/** In the Android app with no server set, the phone gathers the news itself (mobile/engine.js). */
const onPhone = () => !!native && !JSON.parse(native.getSettings()).url;
const engineReady = native && new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = 'engine.js'; s.onload = () => ok(window.MobWatchEngine); s.onerror = no;
  document.head.append(s);
});
async function getJson(path) {
  const r = await fetch(path, { cache: 'no-store' });
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
  return r.json();
}
let loadNo = 0;
async function load() {
  if (onPhone()) return loadOnPhone();
  const no = ++loadNo;
  try {
    const d = await getJson(`api/incidents?hours=${state.hours}`);
    if (no !== loadNo) return;
    Object.assign(state, { all: d.incidents, generatedAt: d.generatedAt });
    notice('');
    render();
    const h = await getJson('api/health').catch(() => null);
    if (h) setStatus(h);
  } catch (e) {
    if (no !== loadNo) return;
    notice(native ? 'Cannot reach your server. Check its address, or clear the address to load news directly on this phone.' : 'Cannot reach the server. Retrying every minute.', native ? 'Settings' : '');
  }
}
let lastPhoneCheck = 0;
/** Show what is already saved on the phone, then add new reports as they arrive. */
async function loadOnPhone() {
  const no = ++loadNo, hours = state.hours;
  let engine;
  try { engine = await engineReady; } catch { return notice('The news reader could not start. Please update "Android System WebView" in the Play Store.'); }
  const show = async () => {
    const d = await engine.list(hours);
    if (no !== loadNo) return;
    const { updating, progress, lastUpdate } = engine.status;
    $('status').textContent = updating ? `Loading news${progress ? ` (${progress})` : '…'}` : lastUpdate ? `Updated ${new Date(lastUpdate).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}` : '';
    const old = state.all;
    const same = old.length === d.incidents.length && old.every((i, k) => { const n = d.incidents[k]; return i.id === n.id && i.updatedAt === n.updatedAt && i.sources === n.sources; });
    Object.assign(state, { all: d.incidents, generatedAt: d.generatedAt });
    if (!same) render(); // redrawing closes open map clusters, so only when something changed
  };
  await show();
  await engine.update(hours, show);
  lastPhoneCheck = Date.now();
  await show();
  if (no !== loadNo) return;
  render();
  native.setCursor((await engine.alerts({ after: -1 })).cursor);
  const oldest = Math.min(...state.all.map((i) => i.reportedAt));
  notice(engine.status.error ? `No connection to the news service. ${state.all.length ? 'Showing the news saved on this phone.' : 'Check your internet.'}`
    : hours > 72 && Date.now() - oldest < (hours - 24) * 3600e3 ? 'The phone loads up to 3 days back. Older news builds up as you keep using the app.' : '');
}
function notice(text, action) {
  const n = $('notice');
  n.hidden = !text;
  n.textContent = '';
  n.append(Object.assign(document.createElement('span'), { textContent: text }));
  if (action) n.append(Object.assign(document.createElement('button'), { className: 'btn', textContent: action, onclick: openSettings }));
}
function setStatus(h) {
  const bad = (h.sources || []).filter((s) => s.ok === false);
  $('status').textContent = h.updating && !h.lastUpdate ? 'Loading the first day of news…' : h.lastUpdate ? `Updated ${new Date(h.lastUpdate).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}${bad.length ? `, ${bad.map((s) => s.name).join(', ')} not responding` : ''}` : bad.length ? 'News sources are not responding' : '';
  if (h.updating && !h.lastUpdate) { clearTimeout(setStatus.t); setStatus.t = setTimeout(load, 5000); }
}

/* ---------- filtering and drawing ---------- */
function matches(i, skipGroup) {
  if (!skipGroup && state.off.has(i.group)) return false;
  if (state.category && i.category !== state.category) return false;
  if (state.country && i.country !== state.country) return false;
  if (state.victims && !(fromHeadline(i) && (i.killed || i.injured))) return false;
  if (state.exact && i.precision !== 'city') return false;
  if (state.search && !`${i.title} ${i.place}`.toLowerCase().includes(state.search)) return false;
  return true;
}
const SORT = { new: (a, b) => b.updatedAt - a.updatedAt, killed: (a, b) => (fromHeadline(b) ? b.killed || 0 : 0) - (fromHeadline(a) ? a.killed || 0 : 0) || b.sources - a.sources, sources: (a, b) => b.sources - a.sources };

function render() {
  // country options follow the data
  const counts = {};
  for (const i of state.all) counts[i.country] = (counts[i.country] || 0) + 1;
  if (state.country && !counts[state.country]) counts[state.country] = 0;
  $('country').innerHTML = '<option value="">All countries</option>' + Object.keys(counts).sort((a, b) => a.localeCompare(b)).map((c) => `<option value="${esc(c)}">${esc(c)} (${counts[c]})</option>`).join('');
  $('country').value = state.country;

  const loose = state.all.filter((i) => matches(i, true));
  $('legend').innerHTML = Object.entries(GROUPS).map(([g, l]) => `<button class="chip" data-g="${g}" aria-pressed="${!state.off.has(g)}"><i></i>${esc(l)} <b>${fmt(loose.filter((i) => i.group === g).length)}</b></button>`).join('');
  state.shown = loose.filter((i) => !state.off.has(i.group)).sort(SORT[state.sort] || SORT.new);

  const sum = (k) => state.shown.reduce((n, i) => n + (fromHeadline(i) ? i[k] || 0 : 0), 0);
  $('stats').innerHTML = [['Incidents', state.shown.length], ['Reported killed', sum('killed')], ['Reported injured', sum('injured')]].map(([l, n]) => `<div class="stat"><b>${fmt(n)}</b><span>${l}</span></div>`).join('');
  const q = new URLSearchParams({ hours: state.hours });
  if (state.category) q.set('category', state.category);
  if (state.country) q.set('country', state.country);
  $('export').href = `api/export.csv?${q}`;
  drawHist();
  drawList();
  drawMap();
}

function drawList() {
  $('list').innerHTML = state.shown.length
    ? state.shown.slice(0, state.limit).map((i) => {
      const v = victimsText(i);
      return `<li><button class="item" data-id="${i.id}"><span class="ic">${dot(i)}</span><span class="t" dir="auto">${esc(i.title)}</span><span class="m">${v ? `${v} · ` : ''}${esc(i.place)} · ${ago(i.updatedAt)}${i.sources > 1 ? ` · ${i.sources} sites` : ''}</span></button></li>`;
    }).join('')
    : `<li class="empty">${state.all.length ? 'Nothing matches these filters.' : 'No incidents loaded yet.'}</li>`;
  $('more').hidden = state.shown.length <= state.limit;
}

function drawHist() {
  const daily = state.hours > 72, step = daily ? 864e5 : state.hours > 24 ? 3 * 36e5 : 36e5;
  const n = Math.round((state.hours * 36e5) / step), end = state.generatedAt, bins = Array(n).fill(0);
  for (const i of state.shown) { const k = n - 1 - Math.floor((end - i.reportedAt) / step); if (k >= 0 && k < n) bins[k]++; }
  const max = Math.max(1, ...bins), W = 368, H = 56, w = W / n;
  const label = (k) => { const a = new Date(end - (n - k) * step), b = new Date(end - (n - k - 1) * step); return daily ? a.toLocaleDateString('en', { day: 'numeric', month: 'short' }) : `${a.toLocaleString('en', { weekday: 'short', hour: '2-digit', minute: '2-digit' })} to ${b.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}`; };
  const unit = daily ? 'day' : step > 36e5 ? '3 hours' : 'hour';
  $('hist').innerHTML = `<figcaption>First reports per ${unit}, highest ${fmt(max)}</figcaption>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Incidents over time">${bins.map((c, k) => { const h = c ? Math.max(2, (c / max) * H) : 0; return `<g data-tip="${esc(`${label(k)}: ${c} incident${c === 1 ? '' : 's'}`)}"><rect x="${k * w}" width="${w}" height="${H}" fill="transparent"/><rect class="b" x="${k * w + 1}" y="${H - h}" width="${Math.max(1, w - 2)}" height="${h}" rx="1.500"/></g>`; }).join('')}</svg>
    <div class="axis"><span>${state.hours <= 24 ? '24 hours ago' : `${state.hours / 24} days ago`}</span><span>Now</span></div>`;
}

/* ---------- detail ---------- */
let listScroll = 0;
async function select(id, { fly = false } = {}) {
  const prev = state.selected;
  state.selected = id;
  for (const x of [prev, id]) { const m = markers.get(x); if (m) m.setIcon(makeIcon(m.incident)); }
  if (id === null) {
    $('detailView').hidden = true; $('listView').hidden = false;
    $('panel').scrollTop = listScroll;
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    return;
  }
  if ($('detailView').hidden) listScroll = $('panel').scrollTop;
  history.replaceState(null, '', `#incident=${id}`);
  $('panel').classList.remove('open');
  let i = null;
  if (onPhone()) {
    i = await (await engineReady).get(id);
    if (state.selected !== id) return;
    if (!i) { notice('That incident is no longer on the map. It may have been joined with another report.'); return select(null); }
  } else {
    const known = state.all.find((x) => x.id === id);
    if (known) showDetail({ ...known, articles: null });
    try { i = await getJson(`api/incidents/${id}`); } catch (e) {
      if (state.selected !== id) return;
      if (known) return showDetail({ ...known, articles: [], failed: true });
      notice(e.status === 404 ? 'That incident is no longer on the map. It may have been joined with another report.' : 'Could not open that incident.');
      return select(null);
    }
  }
  if (state.selected !== id) return;
  showDetail(i);
  if (fly) {
    const m = markers.get(id), z = i.precision === 'city' ? 9 : i.precision === 'region' ? 6 : 4;
    m && cluster.hasLayer(m) ? cluster.zoomToShowLayer(m, () => map.getZoom() < z && map.setView([i.lat, i.lon], z)) : map.setView([i.lat, i.lon], z);
  }
}
function showDetail(i) {
  const [, label] = CATS[i.category];
  const has = i.killed !== null || i.injured !== null;
  const vict = !has ? '<p class="small">The headlines give no number of victims.</p>'
    : fromHeadline(i) ? `<div class="vict">${i.killed !== null ? `<div><b class="kill">${fmt(i.killed)}</b><span>killed</span></div>` : ''}${i.injured !== null ? `<div><b class="kill">${fmt(i.injured)}</b><span>injured</span></div>` : ''}</div>`
      : `<p class="small">Not confirmed: the article text mentions ${[i.killed ? `${fmt(i.killed)} killed` : '', i.injured ? `${fmt(i.injured)} injured` : ''].filter(Boolean).join(' and ')}. This may refer to another event.</p>`;
  const seen = new Set();
  const arts = (i.articles || []).filter((a) => !seen.has(a.site) && seen.add(a.site));
  $('listView').hidden = true;
  const d = $('detailView');
  d.hidden = false;
  d.innerHTML = `<button class="btn" id="back">Back to list</button>
    <div class="kind"><span class="ic">${dot(i)}</span>${esc(label)}</div>
    <h2 dir="auto">${esc(i.title)}</h2>${vict}
    <dl class="facts"><dt>Place</dt><dd>${esc(i.place)}${i.precision === 'city' ? '' : ` (approximate, only the ${i.precision} is known)`}</dd>
    <dt>First report</dt><dd>${when(i.reportedAt)}</dd><dt>Latest report</dt><dd>${when(i.updatedAt)}</dd></dl>
    <h3>${i.articles ? `Reported by ${fmt(i.sources)} news site${i.sources === 1 ? '' : 's'}` : 'Loading articles…'}</h3>
    ${i.failed ? '<p class="small">Could not load the articles.</p>' : ''}
    <ul class="src">${arts.slice(0, 40).map((a) => (/^https?:\/\//i.test(a.url) ? `<li><a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer" dir="auto">${esc(a.title)}<small>${esc(a.site)}, ${ago(a.at)}</small></a></li>` : '')).join('')}</ul>
    ${arts.length > 40 ? `<p class="small">Showing the newest 40.</p>` : ''}`;
  $('back').onclick = () => select(null);
  $('panel').scrollTop = 0;
}

/* ---------- Android settings ---------- */
function openSettings() {
  if (!native) return;
  const s = JSON.parse(native.getSettings());
  $('sUrl').value = s.url; $('sAlerts').checked = s.alerts;
  $('sGroup').innerHTML = '<option value="">All violence</option>' + Object.entries(GROUPS).map(([g, l]) => `<option value="${g}">${esc(l)}</option>`).join('');
  const countries = [...new Set([...state.all.map((i) => i.country), s.country].filter(Boolean))].sort();
  $('sCountry').innerHTML = '<option value="">All countries</option>' + countries.map((c) => `<option>${esc(c)}</option>`).join('');
  $('sGroup').value = s.group; $('sCountry').value = s.country; $('sMin').value = String(s.minKilled);
  $('sAlertOpts').hidden = !s.alerts; $('sMsg').textContent = '';
  $('settings').showModal();
}
async function saveSettings(ev) {
  ev.preventDefault();
  let url = $('sUrl').value.trim().replace(/\/+$/, '');
  if (url && !/^https?:\/\//i.test(url)) url = `http://${url}`;
  native.saveSettings(JSON.stringify({ url, alerts: $('sAlerts').checked, group: $('sGroup').value, country: $('sCountry').value, minKilled: +$('sMin').value }));
  if (!url) { $('settings').close(); state.all = []; select(null); return load(); }
  $('sMsg').textContent = 'Checking the server…';
  try {
    const h = await getJson('api/health');
    if (h.app !== 'mobwatch') throw new Error('other');
    $('settings').close();
    state.all = []; select(null);
    load();
  } catch { $('sMsg').textContent = 'Saved, but no MobWatch server answered at this address. Check that it is running and that the phone can reach it.'; }
}

/* ---------- wiring ---------- */
$('range').innerHTML = RANGES.map(([h, l]) => `<button role="radio" data-h="${h}">${l}</button>`).join('');
const markRange = () => { for (const b of $('range').children) b.setAttribute('aria-checked', String(+b.dataset.h === state.hours)); };
markRange();
$('range').onclick = (e) => { const h = +e.target.dataset.h; if (!h) return; state.hours = h; state.limit = 60; markRange(); save(); load(); };
$('category').innerHTML = '<option value="">All types</option>' + Object.entries(GROUPS).map(([g, l]) => `<optgroup label="${esc(l)}">${Object.entries(CATS).filter(([, c]) => c[0] === g).map(([k, c]) => `<option value="${k}">${esc(c[1])}</option>`).join('')}</optgroup>`).join('');
$('category').value = state.category; $('sort').value = state.sort; $('victims').checked = state.victims; $('exact').checked = state.exact;
const change = (fn) => (e) => { fn(e.target); state.limit = 60; save(); render(); };
$('category').onchange = change((t) => { state.category = t.value; if (t.value) state.off.delete(CATS[t.value][0]); });
$('country').onchange = (e) => {
  change((t) => { state.country = t.value; })(e);
  const pts = state.shown.filter((i) => state.country && i.country === state.country).map((i) => [i.lat, i.lon]);
  if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 7 });
};
$('sort').onchange = change((t) => { state.sort = t.value; });
$('victims').onchange = change((t) => { state.victims = t.checked; });
$('exact').onchange = change((t) => { state.exact = t.checked; });
let typing;
$('search').oninput = (e) => { clearTimeout(typing); typing = setTimeout(() => { state.search = e.target.value.trim().toLowerCase(); state.limit = 60; render(); }, 200); };
$('legend').onclick = (e) => { const b = e.target.closest('.chip'); if (!b) return; const g = b.dataset.g; state.off.has(g) ? state.off.delete(g) : state.off.add(g); save(); render(); document.querySelector(`.chip[data-g="${g}"]`).focus(); };
$('list').onclick = (e) => { const b = e.target.closest('.item'); if (b) select(+b.dataset.id, { fly: true }); };
$('more').onclick = () => { state.limit += 100; drawList(); };
$('grip').onclick = () => $('panel').classList.toggle('open');
$('aboutBtn').onclick = () => $('about').showModal();
$('theme').onclick = () => {
  const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'light' : 'dark';
  try { localStorage.setItem('theme', dark ? 'light' : 'dark'); } catch { /* private mode */ }
  native?.setDark(!dark);
};
$('hist').onpointermove = $('hist').onpointerdown = (e) => {
  const g = e.target.closest('g'), tip = $('tip');
  if (!g) { tip.hidden = true; return; }
  tip.textContent = g.dataset.tip; tip.hidden = false;
  tip.style.left = `${Math.min(innerWidth - 110, Math.max(110, e.clientX))}px`; tip.style.top = `${g.getBoundingClientRect().top}px`;
};
$('hist').onpointerleave = () => { $('tip').hidden = true; };
if (native) {
  document.documentElement.classList.add('native');
  native.setDark(document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
  $('connect').hidden = false; $('connect').onclick = openSettings;
  $('sCancel').onclick = () => $('settings').close();
  $('sAlerts').onchange = (e) => { $('sAlertOpts').hidden = !e.target.checked; };
  $('settingsForm').onsubmit = saveSettings;
}
/** The Android back button calls this. True means the page handled it. */
window.goBack = () => {
  const d = document.querySelector('dialog[open]');
  if (d) { d.close(); return true; }
  if (state.selected !== null) { select(null); return true; }
  if ($('panel').classList.contains('open')) { $('panel').classList.remove('open'); return true; }
  return false;
};
const fromHash = () => { const m = location.hash.match(/^#incident=(\d+)$/); if (m && +m[1] !== state.selected) select(+m[1], { fly: true }); };
addEventListener('hashchange', fromHash);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]') && state.selected !== null) select(null); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - state.generatedAt > 60e3) load(); });
setInterval(() => { if (!document.hidden && (!onPhone() || Date.now() - lastPhoneCheck > 5 * 60e3)) load(); }, 60e3);
load().then(fromHash);
