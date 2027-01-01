'use strict';
/* Mock Native bridge — only used when running in a plain browser (no Android WebView).
   On device, window.Native exists and this whole shim is skipped. */
if (!window.Native) {
  const store = {
    config: { started: false, lat: '39.908722', lng: '116.397499', alt: '50', acc: '8', jitter: '3', interval: '1000', wifi_block: true, cell_block: true, gnss_block: true, mock_driver: true, mock_network: true, app_mode: 'exempt', exempt: '', scope_apps: '' },
    app: { map_layer: 'amap', input_crs: 'wgs84', search_src: 'auto', theme: 'auto', lang: 'auto', amap_key: 'preview_demo_key_0000000000000000', restart_apps: '', auto_restart: 'false' },
  };
  let running = false, curLat = 39.908722, curLng = 116.397499, route = null, routeStart = 0, steps = 1234, burst = 0;
  const cb = (id, obj) => setTimeout(() => window.__cb(id, obj), 160 + Math.random() * 160);
  const demo = [
    { name: '天安门广场', addr: '北京市东城区东长安街', lat: 39.905607, lng: 116.391300 },
    { name: '故宫博物院', addr: '北京市东城区景山前街4号', lat: 39.917530, lng: 116.397077 },
    { name: '上海外滩', addr: '上海市黄浦区中山东一路', lat: 31.240710, lng: 121.490250 },
    { name: '广州塔', addr: '广东省广州市海珠区阅江西路222号', lat: 23.106520, lng: 113.324520 },
    { name: '西湖', addr: '浙江省杭州市西湖区龙井路1号', lat: 30.242700, lng: 120.150000 },
  ];
  const envObj = () => ({
    version: '1.5.0', protocol: 1, sysVersion: '1.5.0', sysProtocol: 1,
    configRevision: 1, sysRevision: 1, mirrorRevision: 1, mirrorError: '',
    binderSynced: true, binderRevision: 1, sysSyncHook: true,
    batteryIgnored: true, suPath: '/system/bin/su',
    liveHook: true, deliveries: running ? 12 : 0, lastDelivery: Date.now() - 1500,
    moduleActive: true, systemHook: true, sysPrefs: true, sysChannel: 'binder',
    sysStarted: running, started: running, mockGrant: true,
    sysHooks: 'last=1 deliver=0 report=1 accept=2 mock=4 sync=1 wifi=ok conn=ok cellgate=2 pump=12+',
    sysPump: '12+', injected: 0, lastInject: 0, sysWifi: 'ok', sysConn: 'ok', sysCellGate: 2, sysSdk: 34,
    root: true, mockAllowed: true, overlay: true, vectorCli: true, moduleEnabled: true,
    appMode: store.config.app_mode, appCount: String((store.config.app_mode === 'scope' ? store.config.scope_apps : store.config.exempt) || '').split(',').filter(s => s.trim()).length,
    scope: 'android/0 com.android.phone/0 com.android.bluetooth/0',
    sdk: 34, device: 'Preview Device / Android 14', mockError: '',
    service: { running, gpsReady: running, networkReady: running },
  });
  window.__mockNative = window.Native = {
    getState: () => JSON.stringify({ config: store.config, started: running, version: '1.5.0',
      service: running ? { running: true, lat: +store.config.lat, lng: +store.config.lng, curLat, curLng, speed: route ? route.speed : 0, bearing: 0, routeActive: !!route, paused: false, steps: Math.floor(steps), burstLeft: burst, routeDone: route ? Math.min(route.total, (Date.now() - routeStart) / 1000 * route.speed) : 0, routeTotal: route ? route.total : 0, joystick: false, providers: true, mockError: '' } : { running: false } }),
    checkEnv: () => JSON.stringify(envObj()),
    checkEnvAsync: (id) => cb(id, envObj()),
    diagnosticReport: () => JSON.stringify({ preview: true, version: '1.5.0' }),
    diagnosticReportAsync: (id) => cb(id, { ok: true, report: JSON.stringify({ preview: true, version: '1.5.0' }, null, 2) }),
    rootSetup: () => '✓ 已授予模拟位置权限\n✓ 已授予悬浮窗权限\n✓ 已加入电池优化白名单\n✓ 配置快照已同步',
    rootSetupAsync: (id) => cb(id, { ok: true, text: '✓ 已授予模拟位置权限\n✓ 已授予悬浮窗权限\n✓ 已加入电池优化白名单\n✓ 配置快照已同步' }),
    requestIgnoreBattery: () => {},
    forceStopAppsAsync: (id, csv) => {
      const n = String(csv || '').split(',').map(s => s.trim()).filter(Boolean).length;
      cb(id, { ok: true, count: n, error: '' });
    },
    listAppsAsync: (id) => cb(id, { ok: true, items: [
      { pkg: 'com.tencent.mm', name: '微信', sys: false },
      { pkg: 'com.alibaba.android.rimet', name: '钉钉', sys: false },
      { pkg: 'com.autonavi.minimap', name: '高德地图', sys: false },
      { pkg: 'com.baidu.BaiduMap', name: '百度地图', sys: false },
    ] }),
    reboot: () => alert('reboot (preview)'),
    setTarget: (lat, lng) => { store.config.lat = String(lat); store.config.lng = String(lng); curLat = lat; curLng = lng; },
    setStarted: (on) => { running = on; store.config.started = on; if (!on) route = null; },
    setConfig: (j) => { try { Object.assign(store.config, JSON.parse(j)); } catch (e) {} },
    getApp: (key) => store.app[key],
    setApp: (k, v) => { if (v == null) delete store.app[k]; else store.app[k] = v; },
    startRoute: (j) => { try { const o = JSON.parse(j); let t = 0; for (let i = 1; i < o.points.length; i++) { const a = o.points[i - 1], b = o.points[i]; t += Math.hypot((b.lat - a.lat) * 111320, (b.lng - a.lng) * 88000); } route = { points: o.points, speed: o.speed, total: t, stride: o.stride || 0 }; routeStart = Date.now(); running = true; curLat = o.points[0].lat; curLng = o.points[0].lng; return true; } catch (e) { return false; } },
    stopRoute: () => { route = null; },
    planRoute: (id, j) => {
      const o = JSON.parse(j);
      const routes = [0, 1, 2].map(k => {
        const pts = [];
        for (let leg = 1; leg < o.points.length; leg++) {
          const a = o.points[leg - 1], b = o.points[leg], n = 24;
          for (let i = leg === 1 ? 0 : 1; i <= n; i++) { const f = i / n, bulge = (k - 1) * 0.0018 * Math.sin(f * Math.PI); pts.push({ lat: a.lat + (b.lat - a.lat) * f + Math.sin(f * Math.PI * 3) * 0.0006 + bulge, lng: a.lng + (b.lng - a.lng) * f + Math.cos(f * Math.PI * 2) * 0.0006 - bulge, s: i % 6 === 0 ? 1 : 0 }); }
        }
        let d = 0; for (let i = 1; i < pts.length; i++) d += Math.hypot((pts[i].lat - pts[i - 1].lat) * 111320, (pts[i].lng - pts[i - 1].lng) * 88000);
        return { points: pts, distance: d, duration: d / (1.3 + k * 0.1), label: k === 0 ? '高德推荐' : '备选 ' + (k + 1) };
      });
      cb(id, { ok: true, mode: o.mode, routes, points: routes[0].points, distance: routes[0].distance, duration: routes[0].duration });
    },
    stepBurst: (n, r) => { burst = n; running = true; store.config.started = true; },
    stopSteps: () => { burst = 0; },
    setSteps: (n) => { steps = n; },
    getIdentity: () => JSON.stringify({ fake_imei: '862345678901234', fake_meid: 'A0000012345678', fake_imsi: '460011234567890', fake_iccid: '89860112345678901234', fake_android_id: '9f3c2a1b8d7e6f50', fake_serial: 'K7Q2M9X4T1B8R6ZP', fake_phone: '13812345678' }),
    regenIdentity: () => window.Native.getIdentity(),
    privacyPreset: (on) => { store.config.privacy = on; if (on) Object.assign(store.config, { wifi_block: true, cell_block: true, gnss_block: true, id_spoof: true, bt_block: true, sensor_block: true }); },
    toggleJoystick: () => alert('悬浮摇杆需要在真机上使用'),
    toast: (m) => {},
    copy: (t) => { try { navigator.clipboard.writeText(t); } catch (e) {} },
    paste: () => '',
    openUrl: (u) => window.open(u, '_blank'),
    share: () => {},
    vibrate: () => {},
    saveDonateQr: () => alert('保存到相册需要在真机上使用（预览模式）'),
    getLogs: () => '[]',
    frameworkLog: () => '(preview) no framework log',
    frameworkLogAsync: (id) => cb(id, { ok: true, log: '[preview] AnyDoor 1.5.0 system hooks + binder sync ready' }),
  };
  window.Native.search = (id, q) => {
    const items = demo.filter(d => d.name.includes(q) || d.addr.includes(q));
    cb(id, { ok: items.length > 0, source: 'preview', items: items.length ? items : demo.slice(0, 3), error: '' });
  };
  window.Native.reverse = (id, lat, lng) => cb(id, { ok: true, name: '普度寺遗址', address: '北京市东城区东华门街道普渡寺西巷 (' + lat.toFixed(4) + ', ' + lng.toFixed(4) + ')', source: 'preview' });
  window.Native.locate = (id) => cb(id, { ok: true, lat: 39.9087, lng: 116.3975, acc: 20, provider: 'gps', age: 3000 });
  setInterval(() => {
    if (burst > 0) { const a = Math.min(burst, 1); burst -= a; steps += a; }
    if (!route) return;
    if (route.stride) steps += route.speed * 0.5 / route.stride;
    const elapsed = (Date.now() - routeStart) / 1000, dist = elapsed * route.speed;
    let acc = 0;
    for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1], b = route.points[i];
      const seg = Math.hypot((b.lat - a.lat) * 111320, (b.lng - a.lng) * 88000);
      if (acc + seg >= dist) { const f = (dist - acc) / seg; curLat = a.lat + (b.lat - a.lat) * f; curLng = a.lng + (b.lng - a.lng) * f; return; }
      acc += seg;
    }
    route = null;
  }, 500);
}
