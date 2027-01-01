'use strict';
/* ==== Native bridge ==== */
const N = window.Native || window.__mockNative;
const cbs = {};
let cbSeq = 1;
window.__cb = (id, data) => { const f = cbs[id]; if (f) { delete cbs[id]; f(data); } };
function call(method, ...args) {
  return new Promise((resolve) => {
    const id = cbSeq++;
    const timeoutMs = method === 'locate' ? 12000
      : method === 'planRoute' ? 120000
      : (method === 'checkEnvAsync' || method === 'rootSetupAsync' || method === 'diagnosticReportAsync') ? 45000
      : 30000;
    const finish = (data) => { clearTimeout(timer); delete cbs[id]; resolve(data); };
    const timer = setTimeout(() => finish({ ok: false, error: method === 'locate'
      ? '定位超时，请确认定位权限和系统定位开关后重试' : '请求超时，请检查网络后重试' }), timeoutMs);
    cbs[id] = finish;
    try { N[method](id, ...args); } catch (e) { finish({ ok: false, error: String(e) }); }
  });
}
// Both entry points share one request; repeated taps cannot build an unbounded native queue.
let locating = null;
function requestRealLocation() {
  if (!locating) locating = call('locate').then(r => { locating = null; return r; });
  return locating;
}
const toast = (m, opts) => { showToast(m, opts); };
function showToast(m, opts) {
  const t = $('#toast'), txt = $('#toastText'), act = $('#toastAct');
  if (!t) return;
  if (txt) txt.textContent = m; else t.textContent = m;
  if (act) {
    if (opts && opts.undo) {
      act.textContent = opts.actText || '撤销';
      act.classList.remove('hidden');
      t.classList.add('has-act');
      act.onclick = () => {
        t.classList.remove('show', 'has-act');
        clearTimeout(showToast._t);
        opts.undo();
      };
    } else {
      act.classList.add('hidden');
      t.classList.remove('has-act');
      act.onclick = null;
    }
  }
  t.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    t.classList.remove('show', 'has-act');
  }, (opts && opts.duration) || (opts && opts.undo ? 3600 : 1900));
}
const vib = (ms) => { try { N.vibrate(ms || 12); } catch (e) {} };
const T = (key, zh, ...args) => (window.I18N ? window.I18N.t(key, zh, ...args) : zh);

/* ==== helpers ==== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n, d = 6) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d);
async function getApp(k, def) { try { const v = await N.getApp(k); return v == null ? def : v; } catch (e) { return def; } }
const setApp = (k, v) => { try { N.setApp(k, v == null ? null : String(v)); } catch (e) {} };
async function getJSON(k, def) { try { const v = await N.getApp(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
const setJSON = (k, v) => setApp(k, JSON.stringify(v));

async function fetchEnvAsync() {
  if (typeof N.checkEnvAsync === 'function') {
    const res = await call('checkEnvAsync');
    if (res && res.ok === false && res.error && res.systemHook === undefined) throw new Error(res.error);
    return res;
  }
  return JSON.parse(await N.checkEnv());
}

/* ==== GCJ-02 / BD-09 <-> WGS-84 (mirror of GeoMath) ==== */
const G = (() => {
  const PI = Math.PI, a = 6378245.0, ee = 0.00669342162296594323, xpi = PI * 3000 / 180;
  const out = (lat, lng) => lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
  const tLat = (x, y) => { let r = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x)); r += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3; r += (20 * Math.sin(y * PI) + 40 * Math.sin(y / 3 * PI)) * 2 / 3; r += (160 * Math.sin(y / 12 * PI) + 320 * Math.sin(y * PI / 30)) * 2 / 3; return r; };
  const tLng = (x, y) => { let r = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x)); r += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3; r += (20 * Math.sin(x * PI) + 40 * Math.sin(x / 3 * PI)) * 2 / 3; r += (150 * Math.sin(x / 12 * PI) + 300 * Math.sin(x / 30 * PI)) * 2 / 3; return r; };
  function wgs2gcj(lat, lng) {
    if (out(lat, lng)) return [lat, lng];
    let dLat = tLat(lng - 105, lat - 35), dLng = tLng(lng - 105, lat - 35);
    const rad = lat / 180 * PI; let magic = Math.sin(rad); magic = 1 - ee * magic * magic; const s = Math.sqrt(magic);
    dLat = (dLat * 180) / ((a * (1 - ee)) / (magic * s) * PI);
    dLng = (dLng * 180) / (a / s * Math.cos(rad) * PI);
    return [lat + dLat, lng + dLng];
  }
  function gcj2wgs(lat, lng) {
    if (out(lat, lng)) return [lat, lng];
    let wLat = lat, wLng = lng;
    for (let i = 0; i < 6; i++) { const g = wgs2gcj(wLat, wLng); wLat -= g[0] - lat; wLng -= g[1] - lng; }
    return [wLat, wLng];
  }
  function gcj2bd(lat, lng) { const z = Math.sqrt(lng * lng + lat * lat) + 0.00002 * Math.sin(lat * xpi); const t = Math.atan2(lat, lng) + 0.000003 * Math.cos(lng * xpi); return [z * Math.sin(t) + 0.006, z * Math.cos(t) + 0.0065]; }
  function bd2gcj(lat, lng) { const x = lng - 0.0065, y = lat - 0.006; const z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin(y * xpi); const t = Math.atan2(y, x) - 0.000003 * Math.cos(x * xpi); return [z * Math.sin(t), z * Math.cos(t)]; }
  return {
    wgs2gcj, gcj2wgs,
    wgs2bd: (la, ln) => { const g = wgs2gcj(la, ln); return gcj2bd(g[0], g[1]); },
    bd2wgs: (la, ln) => { const g = bd2gcj(la, ln); return gcj2wgs(g[0], g[1]); },
  };
})();

/* ==== app state ==== */
const S = {
  target: null,        // {lat,lng} WGS-84
  curPos: null,        // {lat,lng} WGS-84 live simulated position
  realPos: null,       // {lat,lng} WGS-84 last real GPS fix
  name: '', addr: '',
  running: false,
  locked: false,       // anti-mistouch lock while running
  mockError: '',
  layer: 'amap',
  crs: 'wgs84',        // input CRS for pasted coords / display
  searchSrc: 'auto',
  page: null,
  mapMode: null,       // null | 'pick' | 'routeAdd' | 'routePreview'
  routePts: [],        // [{lat,lng,s?}] WGS-84 – manual waypoints or the planned polyline
  routeRunning: false,
  routeTab: 'plan',    // plan | manual
  routeMode: 'walking',
  routeLoop: 'none',   // none | pingpong | loop
  plan: { start: null, end: null, vias: [], planned: null, routes: [], sel: 0 },
  favs: [], hist: [], routes: [],
  dpadStep: 5,
  night: false,
  version: '1.4.5',
};

/* ==== Leaflet map ==== */
let map, pinMarker, curMarker, realMarker, routeLine, routeMarkers = [];
const LAYERS = {};
const LAYER_ATTR = { amap: '高德地图 · Leaflet', amapSat: '高德卫星 · Leaflet', osm: 'OSM · Leaflet' };

function initMap() {
  map = L.map('map', { zoomControl: false, attributionControl: false, tap: true, doubleClickZoom: false, maxZoom: 19 }).setView([39.9087, 116.3975], 12);
  const tile = (url, opts) => L.tileLayer(url, Object.assign({ maxZoom: 19, subdomains: '1234' }, opts));
  LAYERS.amap = tile('https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}', {});
  LAYERS.amapSat = L.layerGroup([
    tile('https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}', {}),
    tile('https://webst0{s}.is.autonavi.com/appmaptile?style=8&x={x}&y={y}&z={z}', {}),
  ]);
  LAYERS.osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 });
  setLayer(S.layer, true);
  map.on('click', (e) => {
    const w = fromMap(e.latlng.lat, e.latlng.lng);
    if (S.mapMode === 'pick' && mapPick) {
      const f = mapPick;
      exitMapMode(false);
      vib();
      f(w[0], w[1]);
      return;
    }
    if (S.mapMode === 'routeAdd') {
      addRoutePoint(w[0], w[1]);
      updateMapBanner();
      return;
    }
    if (S.mapMode === 'routePreview') return;
    if (S.running && S.locked) {
      toast('已开启防误触锁定，点左上角解锁后可移动');
      return;
    }
    pickTarget(w[0], w[1], { reverse: true, fly: false, undoable: S.running });
    vib();
  });
  map.on('movestart', () => $('#results').classList.remove('open'));
}

// When the active layer is AutoNavi we place markers using GCJ so they line up with tiles.
function toMap(lat, lng) { return (S.layer === 'amap' || S.layer === 'amapSat') ? G.wgs2gcj(lat, lng) : [lat, lng]; }
function fromMap(lat, lng) { return (S.layer === 'amap' || S.layer === 'amapSat') ? G.gcj2wgs(lat, lng) : [lat, lng]; }

function setLayer(k, initial) {
  const prev = S.layer;
  Object.values(LAYERS).forEach(l => map.hasLayer(l) && map.removeLayer(l));
  S.layer = LAYERS[k] ? k : 'amap';
  LAYERS[S.layer].addTo(map);
  setApp('map_layer', S.layer);
  const mapEl = $('#map');
  if (mapEl) {
    mapEl.classList.toggle('tile-sat', S.layer === 'amapSat');
    mapEl.classList.toggle('tile-standard', S.layer !== 'amapSat');
  }
  const attr = $('#mapAttr');
  if (attr) attr.textContent = LAYER_ATTR[S.layer] || 'Leaflet';
  $$('#layerPop .opt').forEach(o => o.classList.toggle('on', o.dataset.layer === S.layer));
  if (!initial) {
    // Reproject every active overlay when switching between GCJ-02 (Amap) and WGS-84 (OSM).
    redrawMarkers();
    if (curMarker && S.curPos && map.hasLayer(curMarker)) curMarker.setLatLng(toMap(S.curPos.lat, S.curPos.lng));
    if (realMarker && S.realPos && map.hasLayer(realMarker)) realMarker.setLatLng(toMap(S.realPos.lat, S.realPos.lng));
    drawRoute();
    drawEndpoints();
    const c = map.getCenter();
    const w = (prev === 'amap' || prev === 'amapSat') ? G.gcj2wgs(c.lat, c.lng) : [c.lat, c.lng];
    map.setView(toMap(w[0], w[1]), map.getZoom(), { animate: false });
  }
}

const pinHTML = '<div class="pin"><svg viewBox="0 0 44 56"><path class="pin-body" d="M22 2C11.5 2 3 10.5 3 21c0 14 19 33 19 33s19-19 19-33C41 10.5 32.5 2 22 2z"/><rect class="pin-door" x="15" y="12" width="14" height="20" rx="2"/><circle class="pin-knob" cx="26" cy="22" r="1.6"/></svg></div>';
function redrawMarkers() {
  if (!S.target) return;
  const p = toMap(S.target.lat, S.target.lng);
  if (!pinMarker) {
    pinMarker = L.marker(p, {
      icon: L.divIcon({ className: '', html: pinHTML, iconSize: [44, 56], iconAnchor: [22, 54] }),
      draggable: true,
      zIndexOffset: 500,
    }).addTo(map);
    pinMarker.on('dragstart', () => {
      const elPin = pinMarker.getElement() && pinMarker.getElement().querySelector('.pin');
      if (elPin) elPin.classList.add('dragging');
    });
    pinMarker.on('dragend', () => {
      const elPin = pinMarker.getElement() && pinMarker.getElement().querySelector('.pin');
      if (elPin) elPin.classList.remove('dragging');
      if (S.running && S.locked) {
        redrawMarkers();
        toast('已开启防误触锁定，点左上角解锁后可拖动');
        return;
      }
      const ll = pinMarker.getLatLng();
      const w = fromMap(ll.lat, ll.lng);
      pickTarget(w[0], w[1], { reverse: true, fly: false, undoable: S.running });
      vib(10);
    });
  } else {
    pinMarker.setLatLng(p);
  }
}

function initMovingMarker() {
  if (curMarker) return;
  curMarker = L.marker([0, 0], { icon: L.divIcon({ className: '', html: '<div class="cur-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false, zIndexOffset: 1000 });
}

/* ==== target selection ==== */
let reverseSeq = 0;
function pickTarget(lat, lng, opts = {}) {
  const prev = S.target ? { lat: S.target.lat, lng: S.target.lng, name: S.name, addr: S.addr } : null;
  S.target = { lat, lng };
  if (opts.name != null) { S.name = opts.name; S.addr = opts.addr || ''; }
  else if (!opts.keepName) { S.name = '地图选点'; S.addr = ''; }
  redrawMarkers();
  const p = toMap(lat, lng);
  if (opts.fly !== false) map.flyTo(p, Math.max(map.getZoom(), 16), { duration: .5 });
  updateSheet();
  N.setTarget(lat, lng);
  if (opts.undoable && prev && !near(prev, S.target)) {
    toast(T('toastUpdated', '模拟位置已更新'), {
      actText: T('undo', '撤销'),
      undo: () => {
        pickTarget(prev.lat, prev.lng, { name: prev.name, addr: prev.addr, fly: true, reverse: false });
        toast(T('toastReverted', '已恢复原位置'));
      },
    });
  }
  if (opts.reverse) {
    const my = ++reverseSeq;
    S.addr = T('toastResolving', '正在解析地址…'); updateSheet();
    call('reverse', lat, lng).then(r => {
      if (my !== reverseSeq) return;
      if (r && r.ok) {
        S.addr = r.address || '';
        if (!opts.name) S.name = (r.name && r.name.trim()) ? r.name.trim() : firstLine(r.address);
      } else {
        S.addr = '';
      }
      updateSheet();
    });
  }
}
const firstLine = (s) => (s || '').split(/[,，]/)[0].trim() || '未知地点';

function displayCoords() {
  if (!S.target) return '--';
  const { lat, lng } = S.target; let a = lat, b = lng, tag = 'WGS84';
  if (S.crs === 'gcj02') { const g = G.wgs2gcj(lat, lng); a = g[0]; b = g[1]; tag = 'GCJ02'; }
  else if (S.crs === 'bd09') { const d = G.wgs2bd(lat, lng); a = d[0]; b = d[1]; tag = 'BD09'; }
  $('#crsLabel').textContent = tag;
  return fmt(a) + ', ' + fmt(b);
}
function updateSheet() {
  $('#tName').textContent = S.name || (S.target ? T('sheetPickedTitle', '已选位置') : T('sheetPickTitle', '点击地图选择位置'));
  const fallbackSub = S.running
    ? (S.routeRunning ? T('sheetRouteSub', '路线模拟运行中') : T('sheetRunningSub', '正在持续推送当前位置'))
    : (S.target ? T('sheetIdleSub', '点击「开始模拟」应用此位置，或拖动大头针微调') : T('sheetPickSub', '拖动大头针微调，或在上方搜索 / 粘贴坐标'));
  $('#tAddr').textContent = S.addr || fallbackSub;
  $('#coordText').textContent = displayCoords();
  const fav = S.target && S.favs.some(f => near(f, S.target));
  $('#btnFav').classList.toggle('on', !!fav);
  const go = $('#btnGo');
  go.classList.toggle('stop', S.running);
  $('#goText').textContent = S.running ? T('btnStop', '停止模拟') : T('btnStart', '开始模拟');
}
const near = (a, b) => Math.abs(a.lat - b.lat) < 1e-6 && Math.abs(a.lng - b.lng) < 1e-6;

/* ==== search ==== */
let searchSeq = 0, searchTimer;
function onSearchInput() {
  const box = $('#searchBox'), q = $('#q').value.trim();
  box.classList.toggle('has-text', q.length > 0);
  clearTimeout(searchTimer);
  const coord = parseCoord(q);
  if (coord) { renderResults([{ coord: true, lat: coord[0], lng: coord[1], name: '坐标定位', addr: fmt(coord[0]) + ', ' + fmt(coord[1]) + '  (' + coord[2] + ')' }]); return; }
  if (q.length < 2) { $('#results').classList.remove('open'); return; }
  searchTimer = setTimeout(() => runSearch(q), 380);
}
function parseCoord(q) {
  const m = q.match(/^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,，\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
  if (!m) return null;
  let x = parseFloat(m[1]), y = parseFloat(m[2]);
  if (!isFinite(x) || !isFinite(y)) return null;
  let lat, lng;
  if (Math.abs(x) <= 90 && Math.abs(y) <= 180) { lat = x; lng = y; }
  else if (Math.abs(y) <= 90 && Math.abs(x) <= 180) { lat = y; lng = x; }
  else return null;
  let w = [lat, lng], tag = 'WGS84';
  if (S.crs === 'gcj02') { w = G.gcj2wgs(lat, lng); tag = 'GCJ02→WGS84'; }
  else if (S.crs === 'bd09') { w = G.bd2wgs(lat, lng); tag = 'BD09→WGS84'; }
  return [w[0], w[1], tag];
}
async function runSearch(q) {
  const my = ++searchSeq;
  if (S.searchSrc !== 'nominatim') {
    const key = await getApp('amap_key', '');
    if (!key || !key.trim()) { $('#results').classList.remove('open'); promptAmapKey(q); return; }
  }
  $('#searchBox').classList.add('loading');
  const nearPt = S.target || (map ? mapCenterWGS() : { lat: 0, lng: 0 });
  const r = await call('search', q, nearPt.lat || 0, nearPt.lng || 0);
  $('#searchBox').classList.remove('loading');
  if (my !== searchSeq) return;
  if (!r || !r.ok || !r.items || !r.items.length) {
    let msg = (r && r.error) || '没有找到相关地点\n试试更完整的名称，或直接粘贴坐标';
    if (r && /INVALID_USER_KEY|USERKEY_PLAT_NOMATCH|无权限|INVALID/i.test(r.error || '')) {
      $('#results').classList.remove('open'); promptAmapKey(q, '高德 Key 无效或类型不对，请重新填写（需选「Web服务」类型）'); return;
    }
    if (r && /DAILY_QUERY_OVER_LIMIT|CUQPS|QUOTA|限|LIMIT/i.test(r.error || '')) msg = '高德 Key 今日额度用尽，明天恢复，或更换一个 Key';
    renderResults(null, msg);
    return;
  }
  renderResults(r.items);
}
function promptAmapKey(retryQuery, note) {
  const m = openModal(
    '<h3>开启中国地点搜索</h3>' +
    '<p>' + (note ? esc(note) + '\n\n' : '') + '中国网络下，地点搜索走高德地图，需要一个免费的高德 Key（约 2 分钟，一次配置长期有效）。</p>' +
    '<div style="display:flex;flex-direction:column;gap:8px">' +
    '<button class="chip primary" id="ak_open" style="width:100%;height:42px">① 打开高德开放平台申请 Key</button>' +
    '<div class="muted small" style="line-height:1.6">② 登录 → 应用管理 → 创建应用 → 添加 Key → 服务平台选 <b>「Web服务」</b> → 复制 Key</div>' +
    '<input id="ak_input" placeholder="③ 粘贴 Key（32 位）" autocomplete="off">' +
    '</div>' +
    '<div class="actions"><button id="ak_osm">改用海外(OSM)</button><button id="ak_cancel">取消</button><button class="primary" id="ak_ok">保存并搜索</button></div>');
  const inp = m.querySelector('#ak_input');
  getApp('amap_key', '').then(k => { if (k) inp.value = k; });
  const clip = N.paste ? N.paste() : '';
  if (clip && /^[0-9a-f]{24,40}$/i.test(clip.trim())) inp.value = clip.trim();
  m.querySelector('#ak_open').onclick = () => N.openUrl('https://lbs.amap.com/api/webservice/guide/create-project/get-key');
  m.querySelector('#ak_cancel').onclick = closeModal;
  m.querySelector('#ak_osm').onclick = () => { S.searchSrc = 'nominatim'; setApp('search_src', 'nominatim'); closeModal(); toast('已切换到 OSM（海外网络更稳）'); if (retryQuery) runSearch(retryQuery); };
  m.querySelector('#ak_ok').onclick = async () => {
    const key = inp.value.trim();
    if (!key) { toast('请粘贴 Key'); return; }
    setApp('amap_key', key);
    closeModal();
    toast('已保存 Key');
    if (retryQuery) { $('#q').value = retryQuery; onSearchInput(); runSearch(retryQuery); }
  };
}
function mapCenterWGS() { const c = map.getCenter(); const w = fromMap(c.lat, c.lng); return { lat: w[0], lng: w[1] }; }
function renderResults(items, emptyMsg) {
  const box = $('#results'); box.innerHTML = '';
  if (!items) { box.appendChild(el('div', 'empty', esc(emptyMsg || '无结果'))); box.classList.add('open'); return; }
  items.forEach(it => {
    const b = el('button', 'result');
    const ico = it.coord ? '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/>' : '<path d="M12 21s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="9.5" r="2.5"/>';
    b.innerHTML = '<span class="ri"><svg viewBox="0 0 24 24">' + ico + '</svg></span><span class="rt"><div class="rn">' + esc(it.name) + '</div><div class="ra">' + esc(it.addr || it.address || '') + '</div></span>';
    b.onclick = () => {
      $('#results').classList.remove('open');
      $('#q').blur();
      pickTarget(it.lat, it.lng, { name: it.coord ? null : it.name, addr: it.addr || it.address || '', reverse: it.coord, undoable: S.running });
      addHistory({ name: it.name, addr: it.addr || it.address || '', lat: it.lat, lng: it.lng });
      collapseSheet(false);
    };
    box.appendChild(b);
  });
  box.classList.add('open');
}

/* ==== favorites & history ==== */
async function loadLists() {
  S.favs = await getJSON('favorites', []);
  S.hist = await getJSON('history', []);
  S.routes = await getJSON('routes', []);
}
function addHistory(x) {
  S.hist = S.hist.filter(h => !near(h, x));
  S.hist.unshift(Object.assign({ t: Date.now() }, x));
  if (S.hist.length > 50) S.hist.length = 50;
  setJSON('history', S.hist);
}
function toggleFav() {
  if (!S.target) { toast('请先选择一个位置'); return; }
  const i = S.favs.findIndex(f => near(f, S.target));
  if (i >= 0) { S.favs.splice(i, 1); toast('已取消收藏'); }
  else { S.favs.unshift({ name: S.name || firstLine(S.addr), addr: S.addr, lat: S.target.lat, lng: S.target.lng, t: Date.now() }); toast('已收藏'); vib(); }
  setJSON('favorites', S.favs); updateSheet();
}

/* ==== spoof toggle ==== */
async function toggleSpoof() {
  if (!S.running && !S.target) { toast(T('toastNeedTarget', '请先选择一个位置')); return; }
  S.running = !S.running;
  if (!S.running) S.locked = false;
  N.setStarted(S.running);
  updateSheet(); updatePill(); scheduleStatusPoll();
  vib(S.running ? 18 : 10);
  if (S.running) {
    const c = await getConfig();
    toast(scopeIsEmpty(c) ? T('toastScopeEmpty', '作用域列表为空，虚拟定位不会对任何应用生效 · 请到设置里添加') : T('toastStarted', '已开始模拟 · 可在环境检查确认同步'));
    addHistory({ name: S.name || T('toastMapPick', '地图选点'), addr: S.addr, lat: S.target.lat, lng: S.target.lng });
    maybeAutoRestartApps();
  } else {
    toast(T('toastStopped', '已停止模拟'));
  }
  setTimeout(refreshStatus, 400);
}
const scopeIsEmpty = (c) => c.app_mode === 'scope' && !splitPkgs(c.scope_apps).length;
async function maybeAutoRestartApps() {
  if (typeof N.forceStopAppsAsync !== 'function') return;
  const on = (await getApp('auto_restart', 'false')) === 'true';
  const csv = (await getApp('restart_apps', '') || '').trim();
  if (!on || !csv) return;
  setTimeout(async () => {
    const r = await call('forceStopAppsAsync', csv);
    if (r && r.ok && r.count > 0) toast(T('toastRestarted', '已重启 {0} 个目标应用以清缓存', r.count));
  }, 300);
}
function updatePill() {
  const p = $('#pill');
  p.classList.toggle('on', S.running);
  p.classList.toggle('warn', !!S.mockError);
  $('#pillText').textContent = S.running ? (S.routeRunning ? T('pillRoute', '路线模拟中') : T('pillOn', '模拟中')) : T('pillIdle', '未开始');
  const lk = $('#btnLock');
  if (lk) {
    lk.classList.toggle('hidden', !S.running);
    lk.classList.toggle('locked', S.locked);
    const lt = $('#lockText');
    if (lt) lt.textContent = S.locked ? T('lockOn', '已锁定') : T('lockOff', '防误触');
  }
}

/* ==== status polling ==== */
let statusTimer;
function scheduleStatusPoll() {
  clearTimeout(statusTimer);
  if (document.hidden) return;
  const delay = S.running ? 1500 : 5000;
  statusTimer = setTimeout(async () => {
    await refreshStatus();
    scheduleStatusPoll();
  }, delay);
}
async function refreshStatus() {
  let st;
  try { st = JSON.parse(await N.getState()); } catch (e) { return; }
  const svc = st.service || {};
  S.running = !!st.started && !!svc.running;
  if (!S.running) S.locked = false;
  S.routeRunning = !!svc.routeActive;
  S.mockError = svc.mockError || '';
  S.version = st.version || '1.4.5';
  if (svc.running && svc.curLat != null) {
    S.curPos = { lat: svc.curLat, lng: svc.curLng };
    initMovingMarker();
    const p = toMap(svc.curLat, svc.curLng);
    curMarker.setLatLng(p); if (!map.hasLayer(curMarker)) curMarker.addTo(map);
    curMarker.getElement() && curMarker.getElement().querySelector('.cur-dot').classList.toggle('moving', svc.speed > 0.3);
  } else {
    S.curPos = null;
    if (curMarker && map.hasLayer(curMarker)) map.removeLayer(curMarker);
  }
  const rb = $('#routeBar');
  const showRb = !!(S.routeRunning && svc.routeTotal);
  if (showRb) {
    rb.classList.remove('hidden');
    const pct = Math.min(100, svc.routeDone / svc.routeTotal * 100);
    $('#routeProg').style.width = pct.toFixed(1) + '%';
    $('#routeText').textContent = (svc.paused ? '路口停顿 · ' : '路线模拟 · ') + Math.round(svc.routeDone) + '/' + Math.round(svc.routeTotal) + ' m';
  } else rb.classList.add('hidden');
  document.body.classList.toggle('route-bar-open', showRb);
  if (S.page === 'route') updateStepStatus(svc);
  $('#fabJoy').classList.toggle('on', !!svc.joystick);
  updatePill(); updateSheet();
}

/* ==== bottom sheet ==== */
let sheetCollapsed = false;
function collapseSheet(c) {
  sheetCollapsed = c;
  $('#sheet').classList.toggle('collapsed', c);
  document.body.classList.toggle('sheet-collapsed', c);
}
function initSheetDrag() {
  const sheet = $('#sheet'), zone = $('#sheetDragZone');
  let sy = 0, moved = 0, dragging = false;
  const start = (e) => {
    if (e.target && e.target.closest && e.target.closest('button')) return;
    sy = e.touches[0].clientY; moved = 0; dragging = false;
  };
  const move = (e) => {
    const dy = e.touches[0].clientY - sy;
    if (!dragging) {
      if (Math.abs(dy) < 8) return;
      dragging = true;
      sheet.style.transition = 'none';
    }
    moved = dy;
    if (sheetCollapsed) {
      const shift = Math.min(0, Math.max(-130, moved));
      sheet.style.transform = 'translateY(calc(100% - 92px - var(--sab) + ' + shift + 'px))';
    } else {
      sheet.style.transform = 'translateY(' + Math.max(-16, moved) + 'px)';
    }
  };
  const end = () => {
    if (!dragging) return;
    dragging = false; sheet.style.transition = ''; sheet.style.transform = '';
    if (!sheetCollapsed && moved > 50) collapseSheet(true);
    else if (sheetCollapsed && moved < -35) collapseSheet(false);
  };
  zone.addEventListener('touchstart', start, { passive: true });
  zone.addEventListener('touchmove', move, { passive: true });
  zone.addEventListener('touchend', end);
  zone.addEventListener('touchcancel', end);
  $('.sheet-head').addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('button')) return;
    if (sheetCollapsed) collapseSheet(false);
  });
}

/* ==== d-pad ==== */
function nudge(bearing) {
  if (!S.target) { toast('请先选择位置'); return; }
  const d = S.dpadStep;
  const rad = bearing * Math.PI / 180;
  const dyNorth = Math.cos(rad) * d, dxEast = Math.sin(rad) * d;
  const dLat = dyNorth / 111320, dLng = dxEast / (111320 * Math.cos(S.target.lat * Math.PI / 180));
  pickTarget(S.target.lat + dLat, S.target.lng + dLng, { keepName: true, fly: false });
  vib(8);
}

/* ==== contextual map modes (route add / endpoint pick / route preview) ==== */
let mapPick = null;
let mapPickLabel = '';
function enterMapMode(mode, label) {
  S.mapMode = mode;
  mapPickLabel = label || '';
  $$('.page.open').forEach(p => p.classList.remove('open'));
  S.page = null;
  collapseSheet(true);
  updateMapBanner();
}
function updateMapBanner() {
  const b = $('#mapBanner'), txt = $('#mapBannerText'), acts = $('#mapBannerActs');
  document.body.classList.toggle('map-mode-active', !!S.mapMode);
  if (!b) return;
  if (!S.mapMode) { b.classList.add('hidden'); return; }
  b.classList.remove('hidden');
  acts.innerHTML = '';
  if (S.mapMode === 'routeAdd') {
    txt.textContent = '点击地图添加路径点 · 已选 ' + S.routePts.length + ' 个';
    const undo = el('button', 'mini', '撤销');
    undo.onclick = () => {
      if (!S.routePts.length) return;
      S.routePts.pop(); drawRoute(); updateMapBanner(); vib(8);
    };
    const done = el('button', 'mini primary', '完成');
    done.onclick = () => exitMapMode(true);
    acts.append(undo, done);
  } else if (S.mapMode === 'pick') {
    txt.textContent = '点击地图选择' + (mapPickLabel || '位置');
    const cancel = el('button', 'mini', '取消');
    cancel.onclick = () => exitMapMode(true);
    acts.append(cancel);
  } else if (S.mapMode === 'routePreview') {
    const routes = S.plan.routes || [];
    const cur = routes[S.plan.sel];
    txt.textContent = cur ? ((cur.label || '路线 ' + (S.plan.sel + 1)) + ' · ' + fmtDist(cur.distance) + '（点灰线可切换）') : '预览路线';
    const back = el('button', 'mini primary', '返回路线页');
    back.onclick = () => exitMapMode(true);
    acts.append(back);
  }
}
function exitMapMode(reopenRoute) {
  const prev = S.mapMode;
  S.mapMode = null;
  mapPick = null;
  document.body.classList.remove('map-mode-active');
  $('#mapBanner').classList.add('hidden');
  if (prev === 'routeAdd') {
    const b = $('#routeEdit');
    if (b) { b.classList.remove('on'); b.textContent = '在地图上添加路径点'; }
  }
  collapseSheet(false);
  if (reopenRoute) openPage('route');
}

/* ==== drawer & pages ==== */
function openDrawer(o) { $('#drawer').classList.toggle('open', o); $('#scrim').classList.toggle('hidden', !o); requestAnimationFrame(() => $('#scrim').classList.toggle('show', o)); }
function openPage(id) {
  if (S.mapMode) exitMapMode(false);
  S.page = id;
  const p = $('#page-' + id); if (!p) return;
  p.classList.add('open');
  openDrawer(false);
  if (id === 'favorites') renderFavs();
  else if (id === 'history') renderHist();
  else if (id === 'settings') renderSettings();
  else if (id === 'env') renderEnv();
  else if (id === 'route') renderRoutePage();
  else if (id === 'privacy') renderPrivacy();
  else if (id === 'about') $('#aboutVer').textContent = S.version;
}
function closePage() {
  const open = $$('.page.open');
  if (!open.length) return false;
  const top = open[open.length - 1];
  top.classList.remove('open');
  S.page = null;
  return true;
}
window.handleBack = () => {
  if ($('#modalScrim').classList.contains('hidden') === false) { closeModal(); return true; }
  if ($('#drawer').classList.contains('open')) { openDrawer(false); return true; }
  if ($('#results').classList.contains('open')) { $('#results').classList.remove('open'); return true; }
  if (!$('#layerPop').classList.contains('hidden')) { $('#layerPop').classList.add('hidden'); return true; }
  if (!$('#dpad').classList.contains('hidden')) { $('#dpad').classList.add('hidden'); $('#fabDpad').classList.remove('on'); return true; }
  if (S.mapMode) { exitMapMode(true); return true; }
  return closePage();
};

/* ==== favorites/history rendering ==== */
function renderFavs() {
  const box = $('#favList'); box.innerHTML = '';
  if (!S.favs.length) { box.appendChild(el('div', 'empty-state', '还没有收藏\n在地图选好位置后点右下角星标即可收藏')); return; }
  S.favs.forEach((f, i) => box.appendChild(listItem(f, i, 'fav')));
}
function renderHist() {
  const box = $('#histList'); box.innerHTML = '';
  if (!S.hist.length) { box.appendChild(el('div', 'empty-state', '暂无历史记录')); return; }
  S.hist.forEach((h, i) => box.appendChild(listItem(h, i, 'hist')));
}
function listItem(x, i, type) {
  const it = el('div', 'item');
  const ini = (x.name || '?').trim().slice(0, 1);
  it.innerHTML = '<span class="ii">' + esc(ini) + '</span><span class="it"><div class="in">' + esc(x.name || '未命名') + '</div><div class="ia">' + esc(x.addr || (fmt(x.lat, 5) + ', ' + fmt(x.lng, 5))) + '</div></span><button class="more">⋯</button>';
  it.querySelector('.it').onclick = () => { closePage(); pickTarget(x.lat, x.lng, { name: x.name, addr: x.addr, undoable: S.running }); collapseSheet(false); };
  it.querySelector('.more').onclick = (e) => { e.stopPropagation(); itemMenu(x, i, type); };
  return it;
}
function itemMenu(x, i, type) {
  const acts = [{ t: '设为目标并开始', fn: () => { closePage(); pickTarget(x.lat, x.lng, { name: x.name, addr: x.addr }); if (!S.running) toggleSpoof(); collapseSheet(false); } },
    { t: '复制坐标', fn: () => { N.copy(fmt(x.lat) + ', ' + fmt(x.lng)); toast('已复制'); } }];
  if (type === 'fav') acts.push({ t: '重命名', fn: () => renameFav(i) });
  acts.push({ t: '删除', danger: true, fn: () => { if (type === 'fav') { S.favs.splice(i, 1); setJSON('favorites', S.favs); renderFavs(); } else { S.hist.splice(i, 1); setJSON('history', S.hist); renderHist(); } } });
  sheetMenu(x.name || '操作', acts);
}
function renameFav(i) {
  modalInput('重命名收藏', S.favs[i].name || '', (v) => { S.favs[i].name = v || '未命名'; setJSON('favorites', S.favs); renderFavs(); });
}

/* ==== settings ==== */
let cfg = {};
async function renderSettings() {
  cfg = await getConfig();
  const b = $('#settingsBody'); b.innerHTML = '';
  b.appendChild(sectionTitle(T('secSim', '模拟参数')));
  const c1 = el('div', 'card');
  c1.appendChild(rangeRow(T('lblJitter', '随机漂移半径'), 'jitter', 0, 30, 1, +cfg.jitter || 0, 'm', T('descJitter', '让坐标在小范围内随机抖动，更接近真实 GPS。0 为固定不动。')));
  c1.appendChild(numRow(T('lblAlt', '海拔高度'), 'alt', +cfg.alt || 50, 'm', false, -500, 10000));
  c1.appendChild(numRow(T('lblAcc', '定位精度'), 'acc', +cfg.acc || 8, 'm', false, 1, 500));
  c1.appendChild(numRow(T('lblInterval', '刷新间隔'), 'interval', +cfg.interval || 1000, 'ms', true, 200, 30000));
  b.appendChild(c1);

  b.appendChild(sectionTitle(T('secKeepAlive', '后台保活与目标应用重启')));
  const ck = el('div', 'card');
  const batRow = el('div', 'row col');
  batRow.innerHTML = '<div class="rl"><div>' + esc(T('lblBatKeep', '忽略电池优化（防止后台冻结掉线）')) + '</div><div class="desc">' + esc(T('descBatKeep', '国产 ROM 常在切后台 10~15 秒后冻结应用导致定位掉落。开启后配合唤醒锁可长时间后台保活，无需再挂小窗。')) + '</div></div><div class="toolbar"><button class="chip primary" id="setBatBtn">' + esc(T('btnBatAllow', '允许后台无限制运行')) + '</button></div>';
  ck.appendChild(batRow);
  const autoRes = (await getApp('auto_restart', 'false')) === 'true';
  const arRow = el('label', 'row switch');
  arRow.innerHTML = '<div class="rl">' + esc(T('lblAutoRestart', '开始模拟时自动重启目标应用')) + '<div class="desc">' + esc(T('descAutoRestart', '类似 Location Spoofer，开始模拟时强制停止所选应用（如微信/钉钉）以清掉定位 SDK 缓存。需要 Root。')) + '</div></div><input type="checkbox" id="autoRestart"' + (autoRes ? ' checked' : '') + '><i></i>';
  ck.appendChild(arRow);
  const raRow = el('div', 'row col');
  raRow.innerHTML = '<div class="rl"><input type="text" class="wide" id="restartApps" placeholder="' + esc(T('phRestartApps', '目标应用包名，逗号分隔，如 com.tencent.mm')) + '"><div class="toolbar"><button class="chip" id="restartPick">' + esc(T('btnPickApps', '从已安装应用选择')) + '</button><button class="chip" id="restartNow">' + esc(T('btnRestartNow', '立即重启目标应用')) + '</button><button class="chip" id="restartClear">' + esc(T('btnClearList', '清空')) + '</button></div></div>';
  ck.appendChild(raRow);
  b.appendChild(ck);
  $('#setBatBtn').onclick = () => { if (N.requestIgnoreBattery) N.requestIgnoreBattery(); else toast('请在系统电池设置中允许任意门后台运行'); };
  $('#autoRestart').onchange = (e) => { setApp('auto_restart', e.target.checked ? 'true' : 'false'); toast(T('saved', '已保存')); };
  $('#restartApps').value = await getApp('restart_apps', '');
  $('#restartApps').onchange = () => { setApp('restart_apps', $('#restartApps').value.trim()); toast(T('saved', '已保存')); };
  $('#restartPick').onclick = () => openAppPicker($('#restartApps').value, (val) => { $('#restartApps').value = val; setApp('restart_apps', val); });
  $('#restartClear').onclick = () => { $('#restartApps').value = ''; setApp('restart_apps', ''); toast(T('saved', '已清空')); };
  $('#restartNow').onclick = async () => {
    const csv = $('#restartApps').value.trim();
    if (!csv) { toast(T('phRestartApps', '请先选择要重启的目标应用')); return; }
    if (typeof N.forceStopAppsAsync !== 'function') { toast('不支持'); return; }
    const r = await call('forceStopAppsAsync', csv);
    if (r && r.ok) toast(T('toastRestarted', '已重启 {0} 个目标应用以清缓存', r.count || 0));
    else toast(T('toastRestartFail', '重启失败：{0}', (r && r.error) || 'Root 未授权'));
  };

  b.appendChild(sectionTitle(T('secAnti', '防检测 / 生效范围')));
  const c2 = el('div', 'card');
  c2.appendChild(switchRow(T('lblWifi', '屏蔽 WiFi 定位'), 'wifi_block', cfg.wifi_block !== false, T('descWifi', '隐藏周围 WiFi，避免被反推真实位置（强烈建议开启）')));
  c2.appendChild(switchRow(T('lblCell', '屏蔽基站定位'), 'cell_block', cfg.cell_block !== false, T('descCell', '隐藏基站信息，防止运营商定位反推')));
  c2.appendChild(switchRow(T('lblGnss', '屏蔽原始 GNSS'), 'gnss_block', cfg.gnss_block !== false, T('descGnss', '屏蔽卫星原始观测量，防止应用自行解算')));
  c2.appendChild(switchRow(T('lblMockDriver', '推送到测试定位源'), 'mock_driver', cfg.mock_driver !== false, T('descMockDriver', '室内无 GPS 信号时也能持续输出定位')));
  c2.appendChild(switchRow(T('lblMockNet', '同时模拟网络定位'), 'mock_network', cfg.mock_network !== false, T('descMockNet', '连同 network provider 一起改写')));
  b.appendChild(c2);

  renderAppMode(b);

  b.appendChild(sectionTitle(T('secGeo', '坐标与地址')));
  const c4 = el('div', 'card');
  c4.appendChild(segRow(T('lblInputCrs', '输入坐标系'), ['wgs84', 'gcj02', 'bd09'], ['WGS84 (GPS)', 'GCJ02', 'BD09'], S.crs, (v) => { S.crs = v; setApp('input_crs', v); updateSheet(); }));
  c4.appendChild(segRow(T('lblSearchSrc', '搜索来源'), ['auto', 'amap', 'nominatim'], [T('srcAuto', '自动'), T('srcAmap', '高德'), T('srcOsm', 'OSM')], S.searchSrc, (v) => { S.searchSrc = v; setApp('search_src', v); }));
  const keyRow = el('div', 'row col');
  keyRow.innerHTML = '<div class="rl"><input type="text" class="wide" id="amapKey" placeholder="' + esc(T('phAmapKey', '高德 Web 服务 Key（可选，中国大陆搜索更准）')) + '"><div class="desc">' + esc(T('descAmapKey', '在高德开放平台申请「Web服务」类型 Key，填入后国内地点搜索/逆地址更准确。')) + '</div></div>';
  c4.appendChild(keyRow);
  b.appendChild(c4);
  $('#amapKey').value = await getApp('amap_key', '');
  $('#amapKey').onchange = () => { setApp('amap_key', $('#amapKey').value.trim()); toast(T('saved', '高德 Key 已保存')); };

  b.appendChild(sectionTitle(T('secAppear', '外观与语言')));
  const c5 = el('div', 'card');
  const langPref = await getApp('lang', 'auto');
  c5.appendChild(segRow(T('lblLang', '语言 / Language'), ['auto', 'zh', 'en'], [T('langAuto', '跟随系统'), '简体中文', 'English'], langPref, (v) => {
    setApp('lang', v);
    if (window.I18N) window.I18N.setLang(v);
    updateSheet(); updatePill(); renderSettings(); updateDrawerStatus();
  }));
  const theme = await getApp('theme', 'auto');
  c5.appendChild(segRow(T('lblTheme', '主题'), ['auto', 'light', 'dark'], [T('themeAuto', '跟随系统'), T('themeLight', '浅色'), T('themeDark', '深色')], theme, (v) => { setApp('theme', v); applyTheme(v); }));
  b.appendChild(c5);

  b.appendChild(sectionTitle(T('secData', '数据')));
  const c6 = el('div', 'card');
  const tb = el('div', 'toolbar');
  tb.append(chip(T('btnExportAll', '导出全部设置'), () => exportAll()), chip(T('btnImportAll', '导入设置'), () => importAll()), chip(T('btnResetDef', '恢复默认'), () => resetDefaults(), true));
  c6.appendChild(tb);
  b.appendChild(c6);
}
// Full-width punctuation, spaces and line breaks also separate names; same rule as AppFilter.parse.
const splitPkgs = (v) => [...new Set(String(v || '').split(/[\s,;，；、]+/).filter(Boolean))];
/** Which apps are spoofed. Exempt mode and scope mode keep separate lists, so switching never inverts one. */
function renderAppMode(b) {
  b.appendChild(sectionTitle(T('secApps', '生效应用')));
  const tip = el('div', 'card warn-card');
  tip.innerHTML = T('appsWarnHtml', '<b>这里只决定虚拟定位对哪些应用生效，与 LSPosed 的「模块作用域」是两回事。</b><ul class="tight"><li>LSPosed 里只需勾「系统框架」「电话」「蓝牙」；改定位、屏蔽 WiFi/基站都在系统侧完成。</li><li>高德 / 微信 / 得力e+ / 分身多开类应用不要勾进 LSPosed 模块作用域，可能触发它们的自我保护而<b>闪退</b>。</li><li>想改哪个应用的定位，就不要把它设为豁免；用作用域模式时则要把它填进列表。</li></ul>');
  b.appendChild(tip);
  const card = el('div', 'card'), body = el('div', 'row col');
  const draw = () => {
    const scope = cfg.app_mode === 'scope', key = scope ? 'scope_apps' : 'exempt';
    body.innerHTML = '<div class="rl"><div style="margin-bottom:8px">' + esc(scope ? T('lblScopeApps', '仅对这些应用生效') : T('lblExemptApps', '豁免应用（保留真实定位）')) + '</div>'
      + '<input type="text" class="wide" id="appList" placeholder="' + esc(T('phApps', '包名，逗号分隔，如 com.autonavi.minimap')) + '">'
      + '<div class="toolbar"><button class="chip" id="appListPick">' + esc(T('btnPickApps', '从已安装应用选择')) + '</button><button class="chip" id="appListClear">' + esc(T('btnClearList', '清空')) + '</button></div>'
      + '<div class="desc" id="appListEmpty" style="color:var(--bad)">' + esc(T('scopeEmpty', '列表为空：虚拟定位目前不会对任何应用生效。')) + '</div>'
      + '<div class="desc">' + esc(scope
        ? T('descScope', '只有填入的应用收到模拟定位（WiFi / 基站屏蔽、隐私加固同样只对它们生效），其他应用一律保留真实定位，由系统框架直推下发。通过 Google Play 服务取位的应用，需要把 com.google.android.gms 也填进来（所有经它定位的应用会一起生效）。')
        : T('descExempt', '虚拟定位对所有应用生效，填入的应用除外。填入后不再注册测试定位源，其他应用改由系统框架直推模拟定位（环境检查里显示「系统直推模式」）。不需要豁免时请留空，测试定位源模式更稳。')) + '</div></div>';
    const inp = body.querySelector('#appList');
    const show = () => {
      inp.value = splitPkgs(cfg[key]).join(', ');
      body.querySelector('#appListEmpty').classList.toggle('hidden', !scope || !!inp.value);
    };
    const save = (v) => {
      const pkgs = splitPkgs(v), bad = pkgs.filter(p => !/^\w+(\.\w+)+$/.test(p));
      saveConfig({ [key]: pkgs.join(', ') });
      show();
      toast(bad.length ? T('badPkgs', '已保存，但这些不像包名：{0}', bad.join(', ')) : T('saved', '已保存'));
    };
    inp.onchange = () => save(inp.value);
    body.querySelector('#appListPick').onclick = () => openAppPicker(inp.value, save);
    body.querySelector('#appListClear').onclick = () => save('');
    show();
  };
  card.appendChild(segRow(T('lblAppMode', '生效模式'), ['exempt', 'scope'], [T('modeExempt', '豁免模式'), T('modeScope', '作用域模式')], cfg.app_mode === 'scope' ? 'scope' : 'exempt', (v) => { saveConfig({ app_mode: v }); draw(); }));
  card.appendChild(body);
  b.appendChild(card);
  draw();
}
async function openAppPicker(initialCsv, onSave) {
  if (typeof N.listAppsAsync !== 'function') { toast('当前环境不支持读取应用列表'); return; }
  const m = openModal('<h3>' + esc(T('btnPickApps', '选择应用')) + '</h3><input id="apQ" placeholder="' + esc(T('searchPh', '搜索应用名或包名')) + '" autocomplete="off"><div class="picker-list" id="apList"><div class="muted small">Loading…</div></div><div class="actions"><button id="apCancel">' + esc(T('cancel', '取消')) + '</button><button class="primary" id="apOk">' + esc(T('save', '保存')) + '</button></div>');
  m.querySelector('#apCancel').onclick = closeModal;
  const selected = new Set(splitPkgs(initialCsv));
  const r = await call('listAppsAsync');
  const box = m.querySelector('#apList');
  if (!r || !r.ok || !r.items) { box.innerHTML = '<div class="muted small">' + esc(r && r.error || 'Error') + '</div>'; return; }
  const items = r.items;
  const draw = (q) => {
    const kw = (q || '').trim().toLowerCase();
    box.innerHTML = '';
    const filtered = kw ? items.filter(it => (it.name || '').toLowerCase().includes(kw) || (it.pkg || '').toLowerCase().includes(kw)) : items;
    if (!filtered.length) { box.innerHTML = '<div class="muted small">No matches</div>'; return; }
    filtered.slice(0, 120).forEach(it => {
      const lab = el('label', 'pick-app');
      lab.innerHTML = '<span>' + esc(it.name) + '<small>' + esc(it.pkg) + '</small></span><input type="checkbox"' + (selected.has(it.pkg) ? ' checked' : '') + '>';
      lab.querySelector('input').onchange = (e) => { if (e.target.checked) selected.add(it.pkg); else selected.delete(it.pkg); };
      box.appendChild(lab);
    });
  };
  draw('');
  m.querySelector('#apQ').oninput = (e) => draw(e.target.value);
  m.querySelector('#apOk').onclick = () => {
    const val = [...selected].join(', ');
    closeModal();
    toast(T('saved', '已保存'));
    onSave(val);
  };
}
function sectionTitle(t) { return el('div', 'section-title', esc(t)); }
function numRow(label, key, val, unit, isInt, minV, maxV) {
  const r = el('div', 'row'); r.innerHTML = '<div class="rl">' + esc(label) + '</div><input type="number" value="' + val + '"> <span class="muted" style="width:26px">' + esc(unit) + '</span>';
  const inp = r.querySelector('input');
  inp.onchange = () => {
    let v = parseFloat(inp.value);
    if (isNaN(v)) return;
    if (minV != null) v = Math.max(minV, v);
    if (maxV != null) v = Math.min(maxV, v);
    if (isInt) v = Math.round(v);
    inp.value = v;
    saveConfig({ [key]: v });
    toast(label + '已保存');
  };
  return r;
}
function rangeRow(label, key, min, max, step, val, unit, desc) {
  const r = el('div', 'row col');
  r.innerHTML = '<div class="row" style="padding:0"><div class="rl">' + esc(label) + '</div><span class="muted"><b id="rv_' + key + '">' + val + '</b> ' + esc(unit) + '</span></div><input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '"><div class="desc">' + esc(desc) + '</div>';
  const inp = r.querySelector('input');
  inp.oninput = () => { $('#rv_' + key).textContent = inp.value; };
  inp.onchange = () => saveConfig({ [key]: parseFloat(inp.value) });
  return r;
}
function switchRow(label, key, on, desc) {
  const r = el('label', 'row switch');
  r.innerHTML = '<div class="rl">' + esc(label) + '<div class="desc">' + esc(desc) + '</div></div><input type="checkbox"' + (on ? ' checked' : '') + '><i></i>';
  r.querySelector('input').onchange = (e) => saveConfig({ [key]: e.target.checked });
  return r;
}
function segRow(label, vals, names, cur, fn) {
  const r = el('div', 'row col');
  const seg = el('div', 'seg');
  vals.forEach((v, i) => { const b = el('button', v === cur ? 'on' : '', esc(names[i])); b.onclick = () => { seg.querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on'); fn(v); }; seg.appendChild(b); });
  r.innerHTML = '<div class="rl" style="margin-bottom:8px">' + esc(label) + '</div>';
  r.appendChild(seg);
  return r;
}
function chip(t, fn, danger) { const b = el('button', 'chip', esc(t)); if (danger) b.style.color = 'var(--bad)'; b.onclick = fn; return b; }

async function getConfig() { try { const st = JSON.parse(await N.getState()); return st.config || {}; } catch (e) { return {}; } }
function saveConfig(obj) { N.setConfig(JSON.stringify(obj)); Object.assign(cfg, obj); }

/* ==== route page ==== */
const MODES = {
  walking:   { name: '步行', def: 5,  min: 2,  max: 8,   stride: 0.7, chips: [3, 5, 6] },
  running:   { name: '跑步', def: 10, min: 6,  max: 20,  stride: 1.1, chips: [8, 10, 12, 15] },
  bicycling: { name: '骑行', def: 18, min: 8,  max: 35,  stride: 0,   chips: [12, 18, 25] },
  driving:   { name: '驾车', def: 45, min: 15, max: 120, stride: 0,   chips: [30, 45, 60, 80, 100] },
};
async function renderRoutePage() {
  cfg = await getConfig();
  setRouteTab(S.routeTab);
  applyMode(S.routeMode, true);
  $('#stepFake').checked = !!cfg.step_fake;
  $('#stride').value = cfg.stride || 0.7;
  $$('#loopSeg button').forEach(b => b.classList.toggle('on', b.dataset.loop === S.routeLoop));
  renderEndpoints(); renderRoutePoints(); renderRouteAlts(); renderSavedRoutes(); updateRouteSummary();
  refreshStatus();
}
function clearPlan(keepPoints) {
  S.plan.planned = null; S.plan.routes = []; S.plan.sel = 0;
  if (!keepPoints) S.routePts = [];
  renderRouteAlts();
}
function setRouteTab(t) {
  S.routeTab = t;
  $$('#routeTabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  $('#routePlan').classList.toggle('hidden', t !== 'plan');
  $('#routeManual').classList.toggle('hidden', t !== 'manual');
  if (t === 'manual' && S.plan.planned) { clearPlan(false); drawRoute(); }
  if (t === 'plan' && !S.plan.planned && S.routePts.length) { S.routePts = []; drawRoute(); }
  drawEndpoints();
  updateRouteSummary();
}
function applyMode(m, keepSpeed) {
  const M = MODES[m] || MODES.walking; S.routeMode = m;
  $$('#modeChips .chip').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  const sl = $('#routeSpeed'); sl.min = M.min; sl.max = M.max;
  if (!keepSpeed || +sl.value < M.min || +sl.value > M.max) sl.value = M.def;
  $('#routeSpeedText').textContent = sl.value + ' km/h';
  const sc = $('#speedChips'); sc.innerHTML = '';
  M.chips.forEach(v => { const b = el('button', 'chip', v + ' km/h'); b.onclick = () => { sl.value = v; $('#routeSpeedText').textContent = v + ' km/h'; updateRouteSummary(); }; sc.appendChild(b); });
  if (M.stride) $('#stride').value = M.stride;
  if (S.plan.planned && S.plan.planned.mode !== m) { clearPlan(true); $('#planSummary').textContent = '交通方式已变，请重新规划。'; }
  updateRouteSummary();
}
function swapEndpoints() {
  const curStart = S.plan.start || (S.target ? { lat: S.target.lat, lng: S.target.lng, name: S.name || '当前模拟位置' } : null);
  if (!curStart && !S.plan.end) { toast('请先选择起点或终点'); return; }
  const oldEnd = S.plan.end;
  S.plan.start = oldEnd;
  S.plan.end = curStart;
  if (S.plan.vias && S.plan.vias.length > 1) S.plan.vias.reverse();
  clearPlan(false); drawRoute(); renderEndpoints(); updateRouteSummary();
  vib(8); toast('已互换起点与终点');
}
function renderEndpoints() {
  const st = S.plan.start, en = S.plan.end;
  $('#epStartText').textContent = st ? (st.name || fmt(st.lat, 5) + ', ' + fmt(st.lng, 5)) : '当前模拟位置' + (S.target ? '（' + (S.name || fmt(S.target.lat, 5) + ', ' + fmt(S.target.lng, 5)) + '）' : '');
  $('#epEndText').textContent = en ? (en.name || fmt(en.lat, 5) + ', ' + fmt(en.lng, 5)) : '未设置终点';
  renderVias();
  drawEndpoints();
}
function renderVias() {
  const box = $('#viaList'); if (!box) return;
  box.innerHTML = '';
  (S.plan.vias || []).forEach((v, i) => {
    const row = el('div', 'ep');
    row.innerHTML = '<span class="ep-dot via"></span><span class="ep-text"></span><button class="mini">移除</button>';
    row.querySelector('.ep-text').textContent = '途经 ' + (i + 1) + '：' + (v.name || fmt(v.lat, 5) + ', ' + fmt(v.lng, 5));
    row.querySelector('button').onclick = () => { S.plan.vias.splice(i, 1); clearPlan(false); drawRoute(); renderEndpoints(); updateRouteSummary(); };
    box.appendChild(row);
  });
}
function endpointMenu(which) {
  const isVia = which === 'via';
  const set = (lat, lng, name) => {
    if (isVia) S.plan.vias.push({ lat, lng, name }); else S.plan[which] = { lat, lng, name };
    clearPlan(false); drawRoute(); renderEndpoints(); updateRouteSummary();
  };
  const label = which === 'start' ? '起点' : which === 'end' ? '终点' : '途经点';
  const acts = [];
  if (which === 'start') acts.push({ t: '当前模拟位置（默认）', fn: () => { S.plan.start = null; clearPlan(false); drawRoute(); renderEndpoints(); updateRouteSummary(); } });
  else if (S.target) acts.push({ t: '当前模拟目标', fn: () => set(S.target.lat, S.target.lng, S.name) });
  acts.push({ t: '在地图上点选', fn: () => {
    mapPick = (lat, lng) => { set(lat, lng, label + ' · 地图选点'); openPage('route'); };
    enterMapMode('pick', label);
  } });
  acts.push({ t: '搜索地点', fn: () => placePicker('搜索' + label, (it) => set(it.lat, it.lng, it.name)) });
  if (S.favs.length) acts.push({ t: '从收藏选择', fn: () => listPicker('收藏夹', S.favs, (f) => set(f.lat, f.lng, f.name)) });
  if (S.hist.length) acts.push({ t: '从历史选择', fn: () => listPicker('历史记录', S.hist, (h) => set(h.lat, h.lng, h.name)) });
  if (which === 'start') acts.push({ t: '真实位置', fn: async () => { const r = await requestRealLocation(); if (r && r.ok) set(r.lat, r.lng, '真实位置'); else toast(r && r.error || '定位失败'); } });
  sheetMenu(label, acts);
}
function listPicker(title, items, onPick) {
  const m = openModal('<h3>' + esc(title) + '</h3><div class="picker-list" id="pl"></div><div class="actions"><button id="mc">取消</button></div>');
  const box = m.querySelector('#pl');
  items.slice(0, 40).forEach(it => { const b = el('button', '', esc(it.name || '未命名') + '<small>' + esc(it.addr || fmt(it.lat, 5) + ', ' + fmt(it.lng, 5)) + '</small>'); b.onclick = () => { closeModal(); onPick(it); }; box.appendChild(b); });
  m.querySelector('#mc').onclick = closeModal;
}
function placePicker(title, onPick) {
  const m = openModal('<h3>' + esc(title) + '</h3><input id="pq" placeholder="地点名称，或粘贴坐标" autocomplete="off"><div class="picker-list" id="pl"></div><div class="actions"><button id="mc">取消</button></div>');
  const inp = m.querySelector('#pq'), box = m.querySelector('#pl');
  m.querySelector('#mc').onclick = closeModal;
  let seq = 0, timer;
  inp.oninput = () => {
    clearTimeout(timer);
    const q = inp.value.trim();
    const c = parseCoord(q);
    if (c) { box.innerHTML = ''; const b = el('button', '', '坐标 ' + fmt(c[0]) + ', ' + fmt(c[1]) + '<small>' + c[2] + '</small>'); b.onclick = () => { closeModal(); onPick({ lat: c[0], lng: c[1], name: '坐标 ' + fmt(c[0], 4) + ', ' + fmt(c[1], 4) }); }; box.appendChild(b); return; }
    if (q.length < 2) { box.innerHTML = ''; return; }
    timer = setTimeout(async () => {
      const my = ++seq;
      box.innerHTML = '<div class="muted small">搜索中…</div>';
      const nearPt = S.target || mapCenterWGS();
      const r = await call('search', q, nearPt.lat || 0, nearPt.lng || 0);
      if (my !== seq) return;
      box.innerHTML = '';
      if (!r || !r.ok || !r.items || !r.items.length) { box.innerHTML = '<div class="muted small">' + esc((r && r.error) || '没有找到相关地点') + '</div>'; return; }
      r.items.forEach(it => { const b = el('button', '', esc(it.name) + '<small>' + esc(it.address || it.addr || '') + '</small>'); b.onclick = () => { closeModal(); onPick({ lat: it.lat, lng: it.lng, name: it.name, addr: it.address }); }; box.appendChild(b); });
    }, 350);
  };
  setTimeout(() => inp.focus(), 50);
}
async function planRoute() {
  const start = S.plan.start || (S.target ? { lat: S.target.lat, lng: S.target.lng } : null);
  if (!start) { toast('请先设置起点'); return; }
  if (!S.plan.end) { toast('请先选择终点'); return; }
  const key = await getApp('amap_key', '');
  if (!key || !key.trim()) { promptAmapKey(null, '路径规划需要高德 Key'); return; }
  $('#planSummary').textContent = '正在规划…';
  const points = [start].concat(S.plan.vias || [], [S.plan.end]);
  const r = await call('planRoute', JSON.stringify({ mode: S.routeMode, points }));
  if (!r || !r.ok) {
    let msg = (r && r.error) || '规划失败';
    if (/NO_KEY/.test(msg)) msg = '需要高德 Key';
    else if (/DAILY_QUERY_OVER_LIMIT|CUQPS|QUOTA|LIMIT/i.test(msg)) msg = '高德 Key 今日额度用尽';
    else if (/USERKEY|INVALID/i.test(msg)) msg = '高德 Key 无效（需「Web服务」类型）';
    $('#planSummary').textContent = '规划失败：' + msg; toast('规划失败'); return;
  }
  S.plan.routes = (r.routes && r.routes.length) ? r.routes : [{ points: r.points, distance: r.distance, duration: r.duration, label: '高德推荐' }];
  selectRoute(0); fitRoute(); vib();
  if (S.plan.routes.length > 1) toast('高德给出 ' + S.plan.routes.length + ' 条路线，可点选或预览');
}
function selectRoute(i) {
  const routes = S.plan.routes || [];
  if (!routes.length) return;
  i = Math.max(0, Math.min(i, routes.length - 1));
  const r = routes[i];
  S.plan.sel = i;
  S.routePts = r.points; S.plan.planned = { distance: r.distance, duration: r.duration, mode: S.routeMode };
  drawRoute(); renderRouteAlts(); updateRouteSummary();
  if (S.mapMode === 'routePreview') updateMapBanner();
  const crossings = r.points.filter(p => p.s).length;
  $('#planSummary').textContent = MODES[S.routeMode].name + '路线' + (routes.length > 1 ? '（' + (r.label || '路线 ' + (i + 1)) + '）' : '') + ' · 全程 ' + fmtDist(r.distance) + ' · ' + r.points.length + ' 个路径点 · ' + crossings + ' 处路口 · 高德预计 ' + fmtDur(r.duration);
}
function renderRouteAlts() {
  const box = $('#routeAlts'), hint = $('#routeAltsHint'), pBar = $('#routePreviewBar');
  if (!box) return;
  const routes = S.plan.routes || [];
  const show = routes.length > 1;
  box.classList.toggle('hidden', !show);
  if (hint) hint.classList.toggle('hidden', !show);
  if (pBar) pBar.classList.toggle('hidden', !S.plan.planned);
  box.innerHTML = '';
  if (!show) return;
  routes.forEach((r, i) => {
    const it = el('div', 'item' + (i === S.plan.sel ? ' on' : ''));
    it.innerHTML = '<span class="ii">' + (i + 1) + '</span><span class="it"><div class="in"></div><div class="ia"></div></span>';
    it.querySelector('.in').textContent = (r.label || '路线 ' + (i + 1)) + ' · ' + fmtDist(r.distance) + ' · 高德预计 ' + fmtDur(r.duration);
    it.querySelector('.ia').textContent = r.points.length + ' 个路径点 · ' + r.points.filter(p => p.s).length + ' 处路口';
    it.onclick = () => { selectRoute(i); vib(8); };
    box.appendChild(it);
  });
}
function fitRoute() { if (S.routePts.length > 1) map.fitBounds(L.latLngBounds(S.routePts.map(p => toMap(p.lat, p.lng))), { padding: [48, 84], maxZoom: 17 }); }
let epMarkers = [];
function drawEndpoints() {
  epMarkers.forEach(m => map.removeLayer(m)); epMarkers = [];
  if (S.routeTab !== 'plan') return;
  const st = S.plan.start, en = S.plan.end;
  const mk = (pt, cls, txt) => { const m = L.marker(toMap(pt.lat, pt.lng), { icon: L.divIcon({ className: '', html: '<div class="wp ' + cls + '">' + txt + '</div>', iconSize: [24, 24], iconAnchor: [12, 12] }), interactive: false }).addTo(map); epMarkers.push(m); };
  if (st) mk(st, 'start', '起');
  (S.plan.vias || []).forEach((v, i) => mk(v, 'via', String(i + 1)));
  if (en) mk(en, 'end', '终');
}
function enterRouteAddMode() {
  $('#routeEdit').classList.add('on');
  $('#routeEdit').textContent = '添加中…';
  enterMapMode('routeAdd');
}
function addRoutePoint(lat, lng) { S.routePts.push({ lat, lng }); drawRoute(); vib(8); }
let altLines = [];
function drawRoute() {
  clearRouteMarkers();
  if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
  altLines.forEach(l => map.removeLayer(l)); altLines = [];
  if (!S.routePts.length) return;
  const planned = !!S.plan.planned;
  if (planned && S.plan.routes && S.plan.routes.length > 1) {
    S.plan.routes.forEach((r, i) => {
      if (i === S.plan.sel) return;
      const l = L.polyline(r.points.map(p => toMap(p.lat, p.lng)), { color: '#9CA3AF', weight: 6, opacity: .65 }).addTo(map);
      l.on('click', (e) => { L.DomEvent.stop(e); selectRoute(i); vib(8); });
      altLines.push(l);
    });
  }
  const pts = S.routePts.map(p => toMap(p.lat, p.lng));
  routeLine = L.polyline(pts, { color: '#3B82F6', weight: planned ? 5 : 4, opacity: .88, dashArray: planned ? null : '2 8' }).addTo(map);
  if (!planned) pts.forEach((p, i) => { const m = L.marker(p, { icon: L.divIcon({ className: '', html: '<div class="wp">' + (i + 1) + '</div>', iconSize: [24, 24], iconAnchor: [12, 12] }) }).addTo(map); routeMarkers.push(m); });
}
function clearRouteMarkers() { routeMarkers.forEach(m => map.removeLayer(m)); routeMarkers = []; }
function renderRoutePoints() {
  const box = $('#routePoints'); box.innerHTML = '';
  const pts = S.plan.planned ? [] : S.routePts;
  $('#routeCount').textContent = pts.length + ' 个';
  if (!pts.length) { box.appendChild(el('div', 'empty-state', '还没有路径点')); return; }
  pts.forEach((p, i) => {
    const it = el('div', 'item');
    it.innerHTML = '<span class="ii">' + (i + 1) + '</span><span class="it"><div class="in">路径点 ' + (i + 1) + '</div><div class="ia">' + fmt(p.lat, 5) + ', ' + fmt(p.lng, 5) + '</div></span><button class="more">✕</button>';
    it.querySelector('.more').onclick = () => { S.routePts.splice(i, 1); drawRoute(); renderRoutePoints(); updateRouteSummary(); };
    box.appendChild(it);
  });
}
function haversine(a, b) { const R = 6371008.8, p1 = a.lat * Math.PI / 180, p2 = b.lat * Math.PI / 180, dp = (b.lat - a.lat) * Math.PI / 180, dl = (b.lng - a.lng) * Math.PI / 180; const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2; return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)); }
const fmtDist = (m) => m >= 1000 ? (m / 1000).toFixed(2) + ' km' : Math.round(m) + ' m';
function routeDistance() { let d = 0; for (let i = 1; i < S.routePts.length; i++) d += haversine(S.routePts[i - 1], S.routePts[i]); return d; }
function currentStride() { const M = MODES[S.routeMode]; if (!M.stride) return 0; const v = parseFloat($('#stride').value); return isNaN(v) || v <= 0 ? M.stride : v; }
function updateRouteSummary() {
  const d = routeDistance();
  const spd = parseFloat($('#routeSpeed').value) || 5;
  const sec = d / (spd / 3.6);
  $('#routeVarText').textContent = '±' + $('#routeVar').value + '%';
  const stride = currentStride();
  $('#routeSummary').textContent = S.routePts.length < 2 ? (S.routeTab === 'plan' ? '先规划一条路线' : '添加至少 2 个路径点') : ('全程 ' + fmtDist(d) + '，约 ' + fmtDur(sec) + '（' + spd + ' km/h' + (S.routeLoop === 'pingpong' ? '，往返' : S.routeLoop === 'loop' ? '，循环' : '') + '）');
  $('#stepEstimate').textContent = stride ? ('按步幅 ' + stride + ' m，全程约 ' + Math.round(d / stride) + ' 步' + (S.routeMode === 'running' ? '（跑步）' : '')) : '骑行 / 驾车不产生步数';
}
function fmtDur(sec) { if (!isFinite(sec)) return '--'; if (sec < 60) return Math.round(sec) + ' 秒'; if (sec < 3600) return Math.round(sec / 60) + ' 分钟'; return (sec / 3600).toFixed(1) + ' 小时'; }
function startRouteSim() {
  if (S.routePts.length < 2) { toast(S.routeTab === 'plan' ? '请先规划路线' : '至少需要 2 个路径点'); return; }
  const spd = (parseFloat($('#routeSpeed').value) || 5) / 3.6;
  saveConfig({ step_fake: $('#stepFake').checked, stride: parseFloat($('#stride').value) || 0.7 });
  N.startRoute(JSON.stringify({ points: S.routePts, speed: spd, loop: S.routeLoop, mode: S.routeMode,
    var: (parseFloat($('#routeVar').value) || 0) / 100, pause: $('#routePause').checked, stride: currentStride() }));
  S.running = true; S.routeRunning = true;
  closePage(); collapseSheet(false); updatePill(); updateSheet(); scheduleStatusPoll();
  toast('路线模拟开始 · ' + MODES[S.routeMode].name); vib(18);
  setTimeout(refreshStatus, 400);
}
function updateStepStatus(svc) {
  $('#curSteps').textContent = Math.round(svc.steps || cfg.steps || 0);
  const left = Math.round(svc.burstLeft || 0);
  $('#burstText').textContent = left > 0 ? ('刷步中，还剩 ' + left + ' 步') : '';
}
function stepBurst() {
  const n = parseInt($('#burstN').value, 10), rate = parseInt($('#burstRate').value, 10);
  if (!n || n <= 0) { toast('请输入步数'); return; }
  saveConfig({ step_fake: true }); $('#stepFake').checked = true;
  N.stepBurst(n, rate || 110); S.running = true; scheduleStatusPoll();
  toast('开始刷步：' + n + ' 步 @ ' + (rate || 110) + ' 步/分'); vib();
  setTimeout(refreshStatus, 400);
}
function renderSavedRoutes() {
  const box = $('#routeSaved'); box.innerHTML = '';
  if (!S.routes.length) { box.appendChild(el('div', 'empty-state', '暂无保存的路线')); return; }
  S.routes.forEach((r, i) => {
    const it = el('div', 'item');
    const tag = r.planned ? (MODES[r.mode] || MODES.walking).name + ' · ' : '';
    it.innerHTML = '<span class="ii">' + (r.planned ? '⇢' : '⤳') + '</span><span class="it"><div class="in">' + esc(r.name) + '</div><div class="ia">' + tag + r.points.length + ' 个点 · ' + r.speed + ' km/h' + (r.loop && r.loop !== 'none' && r.loop !== false ? ' · ' + (r.loop === 'pingpong' ? '往返' : '循环') : '') + '</div></span><button class="more">⋯</button>';
    it.querySelector('.it').onclick = () => {
      S.routePts = r.points.slice(); S.routeLoop = typeof r.loop === 'boolean' ? (r.loop ? 'loop' : 'none') : (r.loop || 'none');
      S.plan.routes = []; S.plan.sel = 0; S.plan.vias = (r.vias || []).slice();
      if (r.planned) { S.plan.start = r.start || null; S.plan.end = r.end || null; S.plan.planned = { distance: routeDistance(), duration: 0, mode: r.mode }; S.routeTab = 'plan'; }
      else { S.plan.planned = null; S.routeTab = 'manual'; }
      setRouteTab(S.routeTab); applyMode(r.mode || 'walking', true); $('#routeSpeed').value = r.speed; $('#routeSpeedText').textContent = r.speed + ' km/h';
      $$('#loopSeg button').forEach(b => b.classList.toggle('on', b.dataset.loop === S.routeLoop));
      drawRoute(); renderEndpoints(); renderRoutePoints(); renderRouteAlts(); updateRouteSummary(); fitRoute(); toast('已载入路线');
      if (r.planned) $('#planSummary').textContent = '已载入保存的' + MODES[r.mode || 'walking'].name + '路线 · ' + fmtDist(routeDistance());
    };
    it.querySelector('.more').onclick = () => sheetMenu(r.name, [{ t: '删除', danger: true, fn: () => { S.routes.splice(i, 1); setJSON('routes', S.routes); renderSavedRoutes(); } }]);
    box.appendChild(it);
  });
}
function saveRoute() {
  if (S.routePts.length < 2) { toast('至少需要 2 个路径点'); return; }
  const def = S.plan.planned && S.plan.end ? ((S.plan.start ? S.plan.start.name : (S.name || '当前位置')) + ' → ' + S.plan.end.name) : '路线 ' + (S.routes.length + 1);
  modalInput('保存路线', def, (name) => {
    S.routes.unshift({ name: name || '未命名路线', points: S.routePts.slice(), speed: parseFloat($('#routeSpeed').value) || 5, loop: S.routeLoop,
      mode: S.routeMode, planned: !!S.plan.planned, start: S.plan.start, end: S.plan.end, vias: (S.plan.vias || []).slice() });
    setJSON('routes', S.routes); renderSavedRoutes(); toast('已保存');
  });
}

/* ==== privacy page ==== */
const ID_LABELS = { fake_imei: 'IMEI', fake_meid: 'MEID', fake_imsi: 'IMSI', fake_iccid: 'ICCID', fake_android_id: 'Android ID', fake_serial: '序列号', fake_phone: '手机号' };
async function renderPrivacy() {
  cfg = await getConfig();
  const b = $('#privacyBody'); b.innerHTML = '';
  const on = !!cfg.privacy;
  const c0 = el('div', 'card');
  c0.innerHTML = '<label class="big-switch switch"><div><div class="bt">' + esc(T('pvMasterTitle', '一键隐私加固')) + '</div><div class="desc">' + esc(T('pvMasterDesc', '对所有普通 App：屏蔽 WiFi / 基站 / GNSS / 蓝牙环境，伪造 IMEI、IMSI、ICCID、Android ID、序列号等设备标识，屏蔽气压计。不依赖是否正在模拟位置。')) + '</div></div><input type="checkbox" id="pvMaster"' + (on ? ' checked' : '') + '><i></i></label>';
  if (cfg.app_mode === 'scope') c0.appendChild(el('div', 'desc muted small', esc(T('pvScopeNote', '当前为作用域模式：以下各项只对「设置 → 生效应用」里填入的应用生效；蓝牙扫描屏蔽无法区分应用，仍对全机生效。'))));
  b.appendChild(c0);
  $('#pvMaster').onchange = (e) => { N.privacyPreset(e.target.checked); vib(); toast(e.target.checked ? T('saved', '隐私加固已开启') : T('saved', '隐私加固已关闭')); setTimeout(renderPrivacy, 150); };

  b.appendChild(sectionTitle(T('secPvToggles', '细分开关')));
  const c1 = el('div', 'card');
  const envOn = cfg.wifi_block !== false && cfg.cell_block !== false && cfg.gnss_block !== false;
  const envRow = switchRow(T('pvEnvTitle', '屏蔽定位环境'), '_env', envOn, T('pvEnvDesc', 'WiFi 列表、基站、原始 GNSS 一律返回空（三项一起切换）'));
  envRow.querySelector('input').onchange = (e) => saveConfig({ wifi_block: e.target.checked, cell_block: e.target.checked, gnss_block: e.target.checked });
  c1.appendChild(envRow);
  c1.appendChild(switchRow(T('pvIdTitle', '伪造设备标识'), 'id_spoof', cfg.id_spoof !== false, T('pvIdDesc', 'IMEI / MEID / IMSI / ICCID / Android ID / 序列号 / 本机号码；Android 10+ 普通 App 本就读不到 IMEI，此处主要覆盖 Android ID 与旧系统')));
  c1.appendChild(switchRow(T('pvBtTitle', '屏蔽蓝牙扫描'), 'bt_block', cfg.bt_block !== false, T('pvBtDesc', '任何 App（包括系统设置）都扫不到蓝牙设备与 Beacon；需在 LSPosed 模块作用域里勾选「蓝牙」')));
  c1.appendChild(switchRow(T('pvSensorTitle', '屏蔽气压计'), 'sensor_block', cfg.sensor_block !== false, T('pvSensorDesc', '防止用气压反推楼层 / 海拔；仅对加入 LSPosed 模块作用域的 App 生效')));
  b.appendChild(c1);

  b.appendChild(sectionTitle(T('secPvId', '虚拟设备身份')));
  const c2 = el('div', 'card');
  let ids = {};
  try { ids = JSON.parse(await N.getIdentity()); } catch (e) {}
  Object.keys(ID_LABELS).forEach(k => { const r = el('div', 'id-row'); r.innerHTML = '<span>' + ID_LABELS[k] + '</span><code>' + esc(ids[k] || '--') + '</code>'; c2.appendChild(r); });
  const tb = el('div', 'toolbar');
  tb.append(chip(T('btnRegenId', '重新生成身份'), () => confirmModal(T('btnRegenId', '重新生成'), '将生成一套新的随机标识。部分 App（银行、支付、游戏）可能因此判定为新设备并要求重新登录。', async () => { try { await N.regenIdentity(); } catch (e) {} toast(T('saved', '已生成新身份')); renderPrivacy(); }, T('ok', '生成'), true)),
    chip(T('btnCopy', '复制'), () => { N.copy(Object.keys(ID_LABELS).map(k => ID_LABELS[k] + ': ' + (ids[k] || '')).join('\n')); toast(T('copied', '已复制')); }));
  c2.appendChild(tb);
  const note = el('div', 'desc muted small'); note.style.marginTop = '8px'; note.textContent = T('pvIdNote', '标识固定不变，App 会把它当作同一台「别的手机」。系统 App（设置 / SystemUI）、不在生效范围内的应用看到的仍是真实值。');
  c2.appendChild(note);
  b.appendChild(c2);

  b.appendChild(sectionTitle(T('secPvBounds', '必须知道的边界')));
  const c3 = el('div', 'card warn-card');
  c3.innerHTML = '<div class="card-title">这些做不到，任何软件都做不到</div><ul class="tight">' +
    '<li><b>运营商</b>始终能通过基站知道 SIM 卡在哪；本工具只能挡住 App，挡不住运营商。真要不可定位：飞行模式 + 拔卡。</li>' +
    '<li><b>公网 IP</b> 由网络决定，IP 归属地不会跟着模拟位置走（手机流量通常只精确到省）。</li>' +
    '<li><b>GrapheneOS</b> 不能 Root、不能装 Xposed，本模块无法在其上运行；它自带的按 App 权限 / 网络 / 传感器开关已经覆盖了大部分需求。</li>' +
    '<li><b>机型信息</b>（Build.MODEL 等）、厂商广告 ID（OAID）、账号登录态未伪造 —— 改机型容易让 App 崩溃或封号。</li>' +
    '<li>计步 / 气压 / 客户端侧标识伪造只对<b>加入 LSPosed 模块作用域</b>的 App 生效（强化模式）。</li>' +
    '</ul><div class="muted small" style="margin-top:8px">新增的 hook 在更新本版本后需要<b>重启一次手机</b>；LSPosed 模块作用域里请勾上「蓝牙 (com.android.bluetooth)」。</div>';
  b.appendChild(c3);
}

/* ==== env ==== */
// Pure diagnostic decision, also exercised by tests. Missing fields mean incompatible protocol, not IO failure.
function configDiagnosis(e) {
  const en = typeof window !== 'undefined' && window.I18N && window.I18N.lang === 'en';
  if (!e.systemHook) return ['bad', en ? 'System module did not respond — check scope and reboot' : '系统模块未响应，请检查作用域并重启手机'];
  if (e.sysProtocol !== e.protocol || e.sysVersion !== e.version)
    return ['bad', en ? `App ${e.version || '?'} / Hook ${e.sysVersion || 'old'}: reboot device after upgrade` : `应用 ${e.version || '?'} / 系统模块 ${e.sysVersion || '旧版'}：升级后请完整重启手机`];
  if (!e.sysPrefs) return ['bad', (en ? 'System could not read valid config: ' : '系统未读到有效配置：') + (e.sysError || (en ? 'tap One-Tap Root Setup and refresh' : '请点一键 Root 配置后刷新'))];
  if (!!e.started !== !!e.sysStarted) return ['bad', e.started ? (en ? 'Start state not synced yet, or heartbeat lease expired' : '启动状态尚未同步，或服务心跳已过期') : (en ? 'Stopped, but system still reads started=true' : '已停止，但系统仍读到开启状态')];
  if (!e.configRevision || e.sysRevision < (e.probeRevisionStart || e.configRevision) || e.sysRevision > e.configRevision) return ['warn', en ? 'Config is syncing, refresh shortly' : '配置正在同步，请稍后刷新；持续不同步请导出诊断'];
  return ['ok', en ? ('System confirmed config (' + (e.sysChannel || 'unknown') + '), ' + (e.started ? 'spoofing synced' : 'currently idle')) : ('系统已确认当前配置（' + (e.sysChannel || 'unknown') + '），' + (e.started ? '模拟开关已同步' : '当前已停止'))];
}
function appModeDiagnosis(e) {
  const n = e.appCount || 0;
  if (e.appMode === 'scope') return n ? ['ok', T('envAppsScope', '作用域模式：仅对填入的 {0} 个应用生效', n)]
    : ['warn', T('envAppsScopeEmpty', '作用域模式，但列表为空：虚拟定位不会对任何应用生效，请到设置里添加')];
  return ['ok', n ? T('envAppsExempt', '豁免模式：除 {0} 个豁免应用外全部生效', n) : T('envAppsAll', '豁免模式：对所有应用生效')];
}
async function renderEnv() {
  const box = $('#envList'), hero = $('#envHero');
  if (hero) hero.classList.add('hidden');
  box.innerHTML = '<div class="empty-state">' + esc(T('envChecking', '正在检查环境…')) + '</div>';
  let e;
  try { e = await fetchEnvAsync(); } catch (err) { box.innerHTML = '<div class="empty-state">Error: ' + esc(String(err)) + '</div>'; return; }
  box.innerHTML = '';
  const binderOk = e.sysChannel === 'binder' || e.binderSynced;
  const rows = [
    [T('envRoot', 'Root 权限'),
      e.root ? 'ok' : (binderOk ? 'warn' : 'bad'),
      e.root ? T('envRootOk', '已获取 su（{0}）', e.suPath || 'su')
        : (binderOk
          ? T('envRootBinderWarn', '未检测到 su（APatch / KernelSU 需在管理器中显式授权）。但 Binder 免 Root 直传通道已就绪，核心全局定位与抹除模拟标记仍可正常工作。')
          : T('envRootBad', '未获取，请在 Magisk / KernelSU / APatch 中授予本应用 Root'))],
    [T('envModule', 'Xposed 模块'), e.moduleActive || e.systemHook ? 'ok' : 'bad', e.moduleActive || e.systemHook ? T('envModuleOk', '检测到模块响应') : T('envModuleBad', '未激活，请在框架中启用并重启')],
    [T('envSysHook', '系统模块响应'), e.systemHook ? 'ok' : 'bad', e.systemHook ? T('envSysHookOk', '探针已响应，继续检查配置与定位下发') : T('envSysHookBad', '未响应，请勾选系统框架（system / android）并重启')],
  ];
  const diag = configDiagnosis(e);
  rows.push([T('envSync', '系统配置同步'), ...diag]);
  rows.push([T('envMirror', '配置同步通道'),
    binderOk ? 'ok' : (e.mirrorError ? 'warn' : 'ok'),
    binderOk ? T('envMirrorBinder', 'Binder 免 Root 直传已同步（版本 {0}）', e.binderRevision || e.sysRevision || 0)
      : (e.mirrorError || T('envMirrorOk', 'Root 快照版本 {0}', e.mirrorRevision))]);
  if (e.sysProtocol === e.protocol && e.sysVersion === e.version) {
    rows.push([T('envLiveHook', '定位回调 Hook'), e.liveHook ? 'ok' : 'bad', e.liveHook ? T('envLiveHookOk', '已安装实时下发 Hook；不代表目标应用已采用坐标') : T('envLiveHookBad', '未找到实时下发方法，请导出诊断')]);
    rows.push([T('envDeliveries', '最近定位下发'), e.deliveries > 0 ? 'ok' : 'warn', e.deliveries > 0 ? T('envDeliveriesOk', '本次系统启动已改写 {0} 次；最近 {1}', e.deliveries, new Date(e.lastDelivery).toLocaleTimeString()) : T('envDeliveriesWarn', '尚未观察到下发，请开始模拟并在目标应用请求定位')]);
  }
  const svc = e.service || {};
  if (e.appMode) rows.push([T('envApps', '生效应用'), ...appModeDiagnosis(e)]);
  if (e.started) {
    if (svc.running && svc.pumpActive) {
      const ok = /^(12\+|legacy)$/.test(e.sysPump || svc.pumpStatus || '');
      const n = e.injected || svc.pumpInjected || 0;
      const partial = svc.pumpProviders && !/gps/.test(svc.pumpProviders) ? 'GPS 测试定位源就绪；网络定位改由系统直推' : '系统直推模式（未注册测试定位源）';
      rows.push([T('envService', '定位服务'), ok ? (n > 0 ? 'ok' : 'warn') : 'bad',
        ok ? (partial + '：已向应用直推 ' + n + ' 次' + (n > 0 ? '；最近 ' + new Date(e.lastInject || svc.pumpLast).toLocaleTimeString() : '，等待目标应用请求定位'))
           : '系统直推不可用（系统模块 ' + (e.sysPump || '未响应') + '），请升级模块并重启手机']);
    } else {
      rows.push([T('envService', '定位服务'), svc.running ? 'ok' : 'bad', svc.running ? T('envServiceReady', 'GPS {0} / 网络 {1}', svc.gpsReady ? T('envReadyWord', '就绪') : T('envNotReadyWord', '未就绪'), svc.networkReady ? T('envReadyWord', '就绪') : T('envNotReadyWord', '未就绪')) : T('envServiceOff', '服务未运行，请重新开始模拟')]);
    }
  }
  if (e.sysProtocol === e.protocol && e.sysVersion === e.version && e.sysWifi !== undefined) {
    const wifiOk = e.sysWifi === 'ok', connOk = e.sysConn === 'ok' || (e.sysSdk && e.sysSdk < 30), cellOk = e.sysCellGate > 0 || (e.sysSdk && e.sysSdk < 29);
    const parts = ['WiFi ' + (wifiOk ? '✓' : e.sysWifi || '?'), 'Conn ' + (connOk ? '✓' : e.sysConn || '?'), 'Cell ' + (cellOk ? '✓' : '✕')];
    rows.push([T('envBlock', 'WiFi / 基站屏蔽'), wifiOk && connOk && cellOk ? 'ok' : 'warn', parts.join(' · ')]);
  }
  rows.push([T('envMockPerm', '模拟位置权限'), (e.mockAllowed || e.mockGrant) ? 'ok' : 'bad',
    e.mockAllowed ? T('envMockAllowed', '已授予') : (e.mockGrant ? T('envMockFramework', '已由系统框架放行（无需在开发者选项手动选择）') : T('envMockBad', '未授予（点下方一键配置）'))]);
  rows.push([T('envBattery', '后台保活（电池优化）'), e.batteryIgnored ? 'ok' : 'warn',
    e.batteryIgnored ? T('envBatteryOk', '已忽略电池优化（配合唤醒锁防后台冻结掉线）') : T('envBatteryWarn', '未加入电池白名单：部分国产 ROM 会在切后台 10~15 秒后冻结进程导致定位掉落，点下方「忽略电池优化」开启')]);
  rows.push([T('envOverlay', '悬浮窗权限'), e.overlay ? 'ok' : 'warn', e.overlay ? T('envOverlayOk', '已授予（摇杆可用）') : T('envOverlayWarn', '未授予，摇杆不可用')]);

  if (hero) {
    const badCount = rows.filter(r => r[1] === 'bad').length;
    const warnCount = rows.filter(r => r[1] === 'warn').length;
    const hState = badCount > 0 ? 'bad' : warnCount > 0 ? 'warn' : 'ok';
    const hTitle = hState === 'ok' ? T('envHeroOk', '环境全部就绪') : hState === 'warn' ? T('envHeroWarn', '环境基本可用（有 {0} 项提示）', warnCount) : T('envHeroBad', '环境未就绪（{0} 项异常）', badCount);
    const hSym = hState === 'ok' ? '✓' : hState === 'warn' ? '!' : '✕';
    hero.className = 'env-hero ' + hState;
    hero.innerHTML = '<span class="eh-badge">' + hSym + '</span><div><div class="eh-title">' + esc(hTitle) + '</div><div class="eh-sub">' + esc(diag[1]) + '</div></div>';
  }

  rows.forEach(([name, state, desc]) => box.appendChild(envItem(name, state, desc)));
  const dev = el('div', 'card muted small');
  dev.textContent = `${e.device} · SDK ${e.sdk}\nApp ${e.version || '?'} / Hook ${e.sysVersion || 'unknown'}\nRev ${e.configRevision || 0} / Sys ${e.sysRevision || 0} (${e.sysChannel || 'none'})`
    + (e.scope ? '\nScope: ' + e.scope.replace(/\s+/g, ' ') : '') + (e.sysHooks ? '\nHooks: ' + e.sysHooks : '');
  dev.style.whiteSpace = 'pre-wrap'; box.appendChild(dev);
  for (const text of [friendlyMockError(e.mockError), svc.providerNote]) if (text) { const m = el('div', 'card small'); m.textContent = text; box.appendChild(m); }
  updateDrawerStatus(e);
}
function friendlyMockError(msg) {
  if (!msg) return msg;
  if (/MOCK_LOCATION/i.test(msg)) return '系统拒绝模拟定位：更新到本版本后请完整重启手机，让系统框架 Hook 放行本应用；若仍失败，可在「开发者选项 → 模拟位置信息应用」里选择任意门。原始信息：' + msg;
  return msg;
}
function envItem(name, st, desc) {
  const it = el('div', 'env');
  const sym = st === 'ok' ? '✓' : st === 'warn' ? '!' : '✕';
  it.innerHTML = '<span class="st ' + st + '">' + sym + '</span><span class="et"><div class="en">' + esc(name) + '</div><div class="ed">' + esc(desc) + '</div></span>';
  return it;
}
async function updateDrawerStatus(e) {
  if (!e) { try { e = await fetchEnvAsync(); } catch (_) { return; } }
  const ds = $('#drawerStatus'); if (!ds) return;
  const [state, desc] = configDiagnosis(e);
  ds.className = 'drawer-status ' + state;
  ds.textContent = desc;
}

/* ==== modal & sheet menu ==== */
function showDonate() {
  const m = openModal('<h3>赞赏支持 ☕</h3>'
    + '<p class="muted small" style="margin:2px 0 10px">任意门免费开源。觉得好用的话，欢迎请作者喝杯奶茶，谢谢支持 🙏</p>'
    + '<div style="text-align:center"><img src="donate.jpg" alt="微信收款码" style="width:80%;max-width:290px;border-radius:14px"></div>'
    + '<p class="muted small" style="margin:10px 0 0;text-align:center;line-height:1.6">在本机赞赏：先「保存到相册」，再打开<b>微信 → 扫一扫 → 右上角相册</b>，选择这张二维码即可。</p>'
    + '<div class="actions"><button id="dSave">保存到相册</button><button id="dClose" class="primary">好的</button></div>');
  m.querySelector('#dSave').onclick = () => { if (window.Native && Native.saveDonateQr) Native.saveDonateQr(); else toast('请截图保存二维码'); };
  m.querySelector('#dClose').onclick = closeModal;
}
function openModal(html) { const m = $('#modal'); m.innerHTML = html; $('#modalScrim').classList.remove('hidden'); return m; }
function closeModal() { $('#modalScrim').classList.add('hidden'); }
function modalInput(title, val, onOk) {
  const m = openModal('<h3>' + esc(title) + '</h3><input id="mi" value="' + esc(val) + '"><div class="actions"><button id="mc">取消</button><button class="primary" id="mo">确定</button></div>');
  const inp = m.querySelector('#mi'); inp.focus(); inp.select && inp.select();
  m.querySelector('#mc').onclick = closeModal;
  m.querySelector('#mo').onclick = () => { closeModal(); onOk(inp.value.trim()); };
}
function modalText(title, placeholder, val, onOk) {
  const m = openModal('<h3>' + esc(title) + '</h3><textarea id="mt" placeholder="' + esc(placeholder) + '">' + esc(val || '') + '</textarea><div class="actions"><button id="mc">取消</button><button class="primary" id="mo">确定</button></div>');
  m.querySelector('#mc').onclick = closeModal;
  m.querySelector('#mo').onclick = () => { const v = m.querySelector('#mt').value; closeModal(); onOk(v); };
}
function confirmModal(title, msg, onOk, okText, danger) {
  const m = openModal('<h3>' + esc(title) + '</h3><p>' + esc(msg) + '</p><div class="actions"><button id="mc">取消</button><button class="' + (danger ? 'danger' : 'primary') + '" id="mo">' + esc(okText || '确定') + '</button></div>');
  m.querySelector('#mc').onclick = closeModal;
  m.querySelector('#mo').onclick = () => { closeModal(); onOk(); };
}
function sheetMenu(title, acts) {
  let h = '<h3>' + esc(title) + '</h3><div style="display:flex;flex-direction:column;gap:6px"></div>';
  const m = openModal(h);
  const box = m.querySelector('div');
  acts.forEach(a => { const b = el('button', 'chip', esc(a.t)); b.style.width = '100%'; b.style.height = '44px'; if (a.danger) b.style.color = 'var(--bad)'; b.onclick = () => { closeModal(); a.fn(); }; box.appendChild(b); });
  const c = el('button', 'chip', '取消'); c.style.width = '100%'; c.style.height = '44px'; c.onclick = closeModal; box.appendChild(c);
}

/* ==== import/export ==== */
async function exportAll() {
  const data = { config: await getConfig(), favorites: S.favs, routes: S.routes, amap_key: await getApp('amap_key', ''), input_crs: S.crs, theme: await getApp('theme', 'auto') };
  N.copy(JSON.stringify(data, null, 2)); toast('已复制到剪贴板');
}
function importAll() {
  const clip = N.paste ? N.paste() : '';
  modalText('导入设置', '粘贴之前导出的 JSON', clip, (v) => {
    try { const d = JSON.parse(v); if (d.config) saveConfig(d.config); if (d.favorites) { S.favs = d.favorites; setJSON('favorites', S.favs); } if (d.routes) { S.routes = d.routes; setJSON('routes', S.routes); } if (d.amap_key != null) setApp('amap_key', d.amap_key); if (d.input_crs) { S.crs = d.input_crs; setApp('input_crs', d.input_crs); } if (d.theme) { setApp('theme', d.theme); applyTheme(d.theme); } toast('导入成功'); renderSettings(); } catch (e) { toast('JSON 解析失败'); }
  });
}
function resetDefaults() { confirmModal('恢复默认', '将清空所有模拟参数并恢复默认值，收藏与历史保留。', () => { saveConfig({ jitter: 3, alt: 50, acc: 8, interval: 1000, wifi_block: true, cell_block: true, gnss_block: true, mock_driver: true, mock_network: true, app_mode: 'exempt', exempt: '', scope_apps: '' }); renderSettings(); toast('已恢复默认'); }, '恢复', true); }

/* ==== favorites import/export ==== */
function favExport() { N.copy(JSON.stringify(S.favs)); toast('收藏已复制'); }
function favImport() { const clip = N.paste ? N.paste() : ''; modalText('导入收藏', '粘贴收藏 JSON', clip, (v) => { try { const a = JSON.parse(v); if (Array.isArray(a)) { S.favs = a.concat(S.favs); setJSON('favorites', S.favs); renderFavs(); toast('已导入 ' + a.length + ' 条'); } } catch (e) { toast('解析失败'); } }); }

/* ==== theme ==== */
function applyTheme(t) {
  let dark = t === 'dark';
  if (t === 'auto') dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  S.night = dark;
}

/* ==== wiring ==== */
function bind() {
  $('#btnMenu').onclick = () => openDrawer(true);
  $('#scrim').onclick = () => openDrawer(false);
  $('#drawerStatus').onclick = () => openPage('env');
  $$('.nav[data-page]').forEach(b => b.onclick = () => openPage(b.dataset.page));
  $$('[data-back]').forEach(b => b.onclick = () => closePage());
  $('#q').addEventListener('input', onSearchInput);
  $('#q').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    clearTimeout(searchTimer);
    const q = $('#q').value.trim();
    const c = parseCoord(q);
    if (c) {
      $('#results').classList.remove('open');
      $('#q').blur();
      pickTarget(c[0], c[1], { reverse: true, undoable: S.running });
      collapseSheet(false);
      return;
    }
    if (q.length >= 1) runSearch(q);
  });
  $('#q').addEventListener('focus', () => { if ($('#q').value.trim().length >= 2) $('#results').classList.add('open'); });
  $('#btnClear').onclick = () => { $('#q').value = ''; $('#searchBox').classList.remove('has-text'); $('#results').classList.remove('open'); };
  $('#btnGo').onclick = toggleSpoof;
  $('#btnFav').onclick = toggleFav;
  $('#btnCopy').onclick = () => { if (!S.target) return; N.copy($('#coordText').textContent); toast('坐标已复制'); };
  $('#coordBtn').onclick = () => {
    const arr = ['wgs84', 'gcj02', 'bd09'];
    const labels = { wgs84: 'WGS84（GPS）', gcj02: 'GCJ02（火星）', bd09: 'BD09（百度）' };
    S.crs = arr[(arr.indexOf(S.crs) + 1) % 3];
    setApp('input_crs', S.crs);
    updateSheet();
    toast('坐标系已切换为 ' + labels[S.crs]);
  };
  $('#pill').onclick = () => {
    if (S.mockError) { openPage('env'); return; }
    if (S.running && S.curPos) {
      map.flyTo(toMap(S.curPos.lat, S.curPos.lng), Math.max(map.getZoom(), 16), { duration: .45 });
      toast('已定位到当前模拟位置');
    } else if (S.target) {
      map.flyTo(toMap(S.target.lat, S.target.lng), Math.max(map.getZoom(), 16), { duration: .45 });
    } else {
      openPage('env');
    }
  };
  $('#btnLock').onclick = () => {
    S.locked = !S.locked;
    updatePill();
    vib(8);
    toast(S.locked ? '已锁定位置，防止误触地图瞬移' : '已解锁，点图或拖动可更新位置');
  };
  $('#btnDonate').onclick = showDonate;
  $('#drawerDonate').onclick = () => { openDrawer(false); showDonate(); };
  $('#fabLocate').onclick = locateReal;
  $('#fabLayers').onclick = (e) => { e.stopPropagation(); $('#layerPop').classList.toggle('hidden'); };
  document.addEventListener('click', (e) => { if (!$('#layerPop').contains(e.target) && e.target !== $('#fabLayers') && !$('#fabLayers').contains(e.target)) $('#layerPop').classList.add('hidden'); });
  $$('#layerPop .opt').forEach(o => o.onclick = () => { setLayer(o.dataset.layer); $('#layerPop').classList.add('hidden'); });
  $('#fabDpad').onclick = () => { const d = $('#dpad'); d.classList.toggle('hidden'); $('#fabDpad').classList.toggle('on', !d.classList.contains('hidden')); };
  $('#dpadClose').onclick = () => { $('#dpad').classList.add('hidden'); $('#fabDpad').classList.remove('on'); };
  $$('#dpad .dpad-grid button[data-d]').forEach(b => b.onclick = () => nudge(+b.dataset.d));
  $$('#dpad .dpad-steps button').forEach(b => b.onclick = () => { $$('#dpad .dpad-steps button').forEach(x => x.classList.remove('on')); b.classList.add('on'); S.dpadStep = +b.dataset.step; $('#dpadStep').textContent = b.textContent; });
  $('#fabJoy').onclick = () => { N.toggleJoystick(); vib(); setTimeout(refreshStatus, 300); };
  // favorites page
  $('#favAdd').onclick = () => { if (S.target) toggleFav(); else toast('请先选择位置'); };
  $('#favImport').onclick = favImport; $('#favExport').onclick = favExport;
  $('#histClear').onclick = () => confirmModal('清空历史', '确定清空所有历史记录？', () => { S.hist = []; setJSON('history', []); renderHist(); }, '清空', true);
  // route page
  $('#routeEdit').onclick = () => enterRouteAddMode();
  $('#routeAddCur').onclick = () => { if (S.target) { addRoutePoint(S.target.lat, S.target.lng); renderRoutePoints(); updateRouteSummary(); toast('已添加第 ' + S.routePts.length + ' 个点'); } else toast('请先选择目标'); };
  $('#routeClear').onclick = () => { S.routePts = []; drawRoute(); renderRoutePoints(); updateRouteSummary(); };
  $('#routeGo').onclick = startRouteSim;
  $('#routeStop').onclick = () => { N.stopRoute(); S.routeRunning = false; toast('已停止路线'); setTimeout(refreshStatus, 300); };
  $('#routeSave').onclick = saveRoute;
  $('#routeSpeed').oninput = () => { $('#routeSpeedText').textContent = $('#routeSpeed').value + ' km/h'; updateRouteSummary(); };
  $('#routeVar').oninput = updateRouteSummary;
  $$('#routeTabs button').forEach(b => b.onclick = () => { setRouteTab(b.dataset.tab); renderEndpoints(); renderRoutePoints(); });
  $$('#modeChips .chip').forEach(b => b.onclick = () => { applyMode(b.dataset.mode, false); vib(8); });
  $$('#loopSeg button').forEach(b => b.onclick = () => { $$('#loopSeg button').forEach(x => x.classList.remove('on')); b.classList.add('on'); S.routeLoop = b.dataset.loop; updateRouteSummary(); });
  $('#epSwapBtn').onclick = swapEndpoints;
  $('#epStartBtn').onclick = () => endpointMenu('start');
  $('#epEndBtn').onclick = () => endpointMenu('end');
  $('#viaAddBtn').onclick = () => { if ((S.plan.vias || []).length >= 8) { toast('最多 8 个途经点'); return; } endpointMenu('via'); };
  $('#routePlanBtn').onclick = planRoute;
  $('#routePreviewBtn').onclick = () => { enterMapMode('routePreview'); setTimeout(fitRoute, 80); };
  $('#stepFake').onchange = (e) => saveConfig({ step_fake: e.target.checked });
  $('#stride').onchange = () => { const v = parseFloat($('#stride').value); if (v > 0) saveConfig({ stride: v }); updateRouteSummary(); };
  $('#stepsSet').onclick = () => modalInput('设置当前累计步数', $('#curSteps').textContent, (v) => { const n = parseInt(v, 10); if (isNaN(n) || n < 0) return; N.setSteps(n); saveConfig({ steps: n }); $('#curSteps').textContent = n; toast('已设置'); });
  $('#burstGo').onclick = stepBurst;
  $('#burstStop').onclick = () => { N.stopSteps(); toast('已停止刷步'); setTimeout(refreshStatus, 300); };
  // env page (fully async when supported)
  $('#envCopy').onclick = async () => {
    toast('正在生成诊断…');
    let report;
    if (typeof N.diagnosticReportAsync === 'function') {
      const r = await call('diagnosticReportAsync');
      report = r && r.ok ? r.report : (r && r.error || '诊断导出失败');
    } else {
      report = await N.diagnosticReport();
    }
    await N.copy(report);
    toast('诊断已复制，可发给开发者');
  };
  $('#envRefresh').onclick = renderEnv;
  $('#envBattery').onclick = () => { if (N.requestIgnoreBattery) N.requestIgnoreBattery(); else toast('请在系统设置中允许任意门后台运行'); };
  $('#envSetup').onclick = async () => {
    toast('正在执行 Root 配置…');
    let text;
    if (typeof N.rootSetupAsync === 'function') {
      const r = await call('rootSetupAsync');
      text = r && r.ok ? r.text : (r && r.error || '配置失败');
    } else {
      text = await call2(() => N.rootSetup());
    }
    openModal('<h3>一键配置结果</h3><p>' + esc(text) + '</p><div class="actions"><button class="primary" id="mo">好</button></div>').querySelector('#mo').onclick = closeModal;
    renderEnv();
  };
  $('#envReboot').onclick = () => confirmModal('重启手机', '现在重启手机以使框架作用域生效？', () => N.reboot(), '重启');
  $('#envLog').onclick = async () => {
    const box = $('#envLogBox');
    box.classList.toggle('hidden');
    if (box.classList.contains('hidden')) return;
    box.textContent = '正在读取框架日志…';
    if (typeof N.frameworkLogAsync === 'function') {
      const r = await call('frameworkLogAsync');
      box.textContent = (r && r.ok && r.log) ? r.log : ((r && r.error) || '暂无相关日志');
    } else {
      box.textContent = N.frameworkLog ? N.frameworkLog() : '不可用';
    }
  };
  window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { getApp('theme', 'auto').then(t => { if (t === 'auto') applyTheme('auto'); }); });
  window.onNativeThemeChange = () => { getApp('theme', 'auto').then(t => { if (t === 'auto') applyTheme('auto'); }); };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(statusTimer);
    else { refreshStatus(); scheduleStatusPoll(); }
  });
}
function call2(fn) { return new Promise(res => { try { res(fn()); } catch (e) { res(String(e)); } }); }

let locateUiBusy = false;
async function locateReal() {
  if (locateUiBusy) return;
  locateUiBusy = true;
  const button = $('#fabLocate');
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  try {
    toast('正在获取真实位置…');
    const r = await requestRealLocation();
    if (!r || !r.ok) { toast(r && r.error || '定位失败'); return; }
    if (typeof S !== 'undefined') S.realPos = { lat: r.lat, lng: r.lng };
    if (!realMarker) realMarker = L.marker([0, 0], { icon: L.divIcon({ className: '', html: '<div class="real-dot"></div>', iconSize: [14, 14], iconAnchor: [7, 7] }), interactive: false });
    const p = toMap(r.lat, r.lng); realMarker.setLatLng(p); realMarker.addTo(map);
    map.flyTo(p, 16, { duration: .5 });
    toast('真实位置 · ' + r.provider + ' · 精度' + Math.round(r.acc) + 'm');
    confirmModal('使用真实位置？', '把当前真实位置设为模拟目标（会先纠偏为标准坐标）。', () => pickTarget(r.lat, r.lng, { name: '当前真实位置', reverse: true }));
  } finally {
    locateUiBusy = false;
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
}

/* ==== boot ==== */
async function boot() {
  const langPref = await getApp('lang', 'auto');
  if (window.I18N) window.I18N.setLang(langPref);
  S.layer = await getApp('map_layer', 'amap');
  S.crs = await getApp('input_crs', 'wgs84');
  S.searchSrc = await getApp('search_src', 'auto');
  const theme = await getApp('theme', 'auto'); applyTheme(theme);
  await loadLists();
  initMap();
  bind();
  initSheetDrag();
  try {
    const st = JSON.parse(await N.getState());
    S.version = st.version || '1.5.0'; $('#verText').textContent = S.version;
    const c = st.config || {};
    const lat = parseFloat(c.lat), lng = parseFloat(c.lng);
    if (isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      S.target = { lat, lng };
      redrawMarkers();
      map.setView(toMap(S.target.lat, S.target.lng), 15);
      if (S.hist[0] && near(S.hist[0], S.target)) {
        S.name = S.hist[0].name || '';
        S.addr = S.hist[0].addr || '';
      } else {
        S.name = T('toastRestoredPos', '上次位置');
      }
    }
  } catch (e) {}
  updateSheet();
  refreshStatus();
  updateDrawerStatus();
  scheduleStatusPoll();
  window.onNativeResume = () => { refreshStatus(); loadLists(); scheduleStatusPoll(); };
}
window.addEventListener('DOMContentLoaded', boot);
