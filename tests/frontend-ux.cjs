// Regression tests for frontend coordinate validation, UX fixes, and JsBridge hardening.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..');
const appJs = fs.readFileSync(path.join(root, 'app/src/main/assets/web/app.js'), 'utf8');
const bridgeJava = fs.readFileSync(path.join(root, 'app/src/main/java/io/github/zhaoyuxiangyyds_lab/anydoor/JsBridge.java'), 'utf8');
const serviceJava = fs.readFileSync(path.join(root, 'app/src/main/java/io/github/zhaoyuxiangyyds_lab/anydoor/SpoofService.java'), 'utf8');

let count = 0;
function check(ok, msg) { assert.ok(ok, msg); count++; }

// 1. Test parseCoord directly from app.js
const ctx = { S: { crs: 'wgs84' }, Math, isFinite, parseFloat };
vm.createContext(ctx);
vm.runInContext(appJs.slice(appJs.indexOf('const G = (() =>'), appJs.indexOf('/* ==== app state ==== */')), ctx);
vm.runInContext(appJs.slice(appJs.indexOf('function parseCoord('), appJs.indexOf('async function runSearch(')), ctx);

const c1 = ctx.parseCoord('39.908722, 116.397499');
check(c1 && Math.abs(c1[0] - 39.908722) < 1e-6 && Math.abs(c1[1] - 116.397499) < 1e-6, 'standard lat,lng parsed');
const c2 = ctx.parseCoord('116.397499, 39.908722');
check(c2 && Math.abs(c2[0] - 39.908722) < 1e-6 && Math.abs(c2[1] - 116.397499) < 1e-6, 'swapped lng,lat auto-detected');
check(ctx.parseCoord('999, 999') === null, 'out-of-range 999,999 rejected');
check(ctx.parseCoord('95, 95') === null, 'out-of-range 95,95 rejected');
check(ctx.parseCoord('-90, 180') !== null, 'exact poles/dateline accepted');
ctx.S.crs = 'gcj02';
const c3 = ctx.parseCoord('39.908722, 116.397499');
check(c3 && c3[2] === 'GCJ02→WGS84' && Math.abs(c3[0] - 39.908722) > 0.0001, 'GCJ02 input converts to WGS84');

// 2. Verify fixed bugs do not regress
check(!appJs.includes("join('\\\\n')"), 'privacy identity copy uses real newline, not literal \\n');
check(appJs.includes("join('\\n')"), 'privacy identity copy joins lines with newline');
check(!/const toast = .*N\.toast/.test(appJs), 'frontend toast does not trigger duplicate native toast');
check(!appJs.includes('function patchGCJ'), 'dead patchGCJ no-op removed');
check(appJs.includes("S.mapMode === 'routeAdd'"), 'manual route point adding uses persistent mapMode');
check(appJs.includes("$('#layerPop').classList.contains('hidden')") && appJs.includes("$('#dpad').classList.contains('hidden')"), 'handleBack dismisses layer popover and dpad');
check(appJs.includes('pinMarker.on(\'dragend\''), 'pinMarker supports drag-to-reposition');
check(appJs.includes('checkEnvAsync'), 'frontend prefers async env check');

// 3. Verify Java hardening & performance fixes
const getStateBody = bridgeJava.slice(bridgeJava.indexOf('public String getState()'), bridgeJava.indexOf('public void checkEnvAsync'));
check(!getStateBody.includes('Config.app('), 'getState no longer serializes full app prefs on every poll');
check(bridgeJava.includes('\\u2028') && bridgeJava.includes('\\u2029'), 'JsBridge escapes JS line/paragraph separators');
check(bridgeJava.includes('public void checkEnvAsync(') && bridgeJava.includes('public void rootSetupAsync(') && bridgeJava.includes('public void listAppsAsync('), 'JsBridge exposes async root/app helpers');
check(!bridgeJava.includes('Thread.sleep(100)'), 'JsBridge no longer sleep-polls for SpoofService startup');
check(serviceJava.includes('ACTION_START_ROUTE') && serviceJava.includes('ACTION_STEP_BURST'), 'SpoofService accepts direct route/step start intents');
check(serviceJava.includes('private final Object stateLock'), 'SpoofService guards shared route/position state');
check(serviceJava.includes('PARTIAL_WAKE_LOCK'), 'SpoofService holds partial wake lock while spoofing');
check(bridgeJava.includes('public void forceStopAppsAsync(') && bridgeJava.includes('requestIgnoreBattery'), 'JsBridge supports target app force-stop and battery whitelist');

// 4. Verify gesture bar immersion, Binder sync, APatch su paths, and English i18n
const mainAct = fs.readFileSync(path.join(root, 'app/src/main/java/io/github/zhaoyuxiangyyds_lab/anydoor/MainActivity.java'), 'utf8');
const sysHooks = fs.readFileSync(path.join(root, 'app/src/main/java/io/github/zhaoyuxiangyyds_lab/anydoor/xposed/SystemHooks.java'), 'utf8');
const rootShell = fs.readFileSync(path.join(root, 'app/src/main/java/io/github/zhaoyuxiangyyds_lab/anydoor/RootShell.java'), 'utf8');
const i18nJs = fs.readFileSync(path.join(root, 'app/src/main/assets/web/i18n.js'), 'utf8');
check(mainAct.includes('SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION') && mainAct.includes('setNavigationBarContrastEnforced(false)'), 'MainActivity immerses bottom gesture pill');
check(sysHooks.includes('sendExtraCommand') && sysHooks.includes('isOwnAppUid'), 'SystemHooks provides UID-verified Binder config push');
check(rootShell.includes('/data/adb/ap/bin/su') && rootShell.includes('/data/adb/ksu/bin/su'), 'RootShell probes APatch and KernelSU su paths');
const iCtx = { window: {}, navigator: { language: 'en-US' } };
vm.createContext(iCtx);
vm.runInContext(i18nJs, iCtx);
check(iCtx.window.I18N.setLang('auto') === 'en' && iCtx.window.I18N.t('btnStart', '开始模拟') === 'Start Spoofing', 'i18n resolves English automatically on non-zh locales');
check(iCtx.window.I18N.setLang('zh') === 'zh' && iCtx.window.I18N.t('btnStart', '开始模拟') === '开始模拟', 'i18n switches cleanly back to Chinese');

// 5. Exempt / scope mode
const aCtx = { T: (k, zh, ...a) => a.reduce((s, v, i) => s.replace('{' + i + '}', v), zh) };
vm.createContext(aCtx);
const appModeSrc = appJs.slice(appJs.indexOf('const splitPkgs ='), appJs.indexOf('/** Which apps are spoofed.')) + appJs.slice(appJs.indexOf('const scopeIsEmpty ='), appJs.indexOf('async function maybeAutoRestartApps('))
  + appJs.slice(appJs.indexOf('function appModeDiagnosis('), appJs.indexOf('async function renderEnv('));
vm.runInContext(appModeSrc + ';this.splitPkgs = splitPkgs; this.scopeIsEmpty = scopeIsEmpty;', aCtx);
check([...aCtx.splitPkgs(' com.a.b，com.c.d;com.a.b\ncom.e.f、')].join() === 'com.a.b,com.c.d,com.e.f', 'package list tolerates pasted separators and duplicates');
check(aCtx.scopeIsEmpty({ app_mode: 'scope', scope_apps: ' , ', exempt: 'com.a.b' }) && !aCtx.scopeIsEmpty({ app_mode: 'scope', scope_apps: 'com.a.b' }) && !aCtx.scopeIsEmpty({ exempt: '' }), 'only an empty scope list counts as empty');
check(aCtx.appModeDiagnosis({ appMode: 'scope', appCount: 0 })[0] === 'warn' && aCtx.appModeDiagnosis({ appMode: 'scope', appCount: 2 }).join().includes('仅对填入的 2 个'), 'environment check explains scope mode');
check(aCtx.appModeDiagnosis({ appMode: 'exempt', appCount: 0 })[1].includes('所有应用'), 'environment check explains global mode');
check(/app_mode: 'exempt', exempt: '', scope_apps: ''/.test(appJs.slice(appJs.indexOf('function resetDefaults('))), 'reset clears mode and both lists');
const usedKeys = [...appJs.slice(appJs.indexOf('function renderAppMode('), appJs.indexOf('async function openAppPicker(')).matchAll(/T\('(\w+)'/g)].map(m => m[1]).concat('envApps', 'envAppsAll', 'envAppsExempt', 'envAppsScope', 'envAppsScopeEmpty', 'toastScopeEmpty', 'pvScopeNote');
check(usedKeys.length > 12 && usedKeys.every(k => iCtx.window.I18N.EN[k]), 'every new string has an English version');

console.log('frontend-ux: ' + count + ' assertions passed');
