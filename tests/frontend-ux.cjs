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

console.log('frontend-ux: ' + count + ' assertions passed');
