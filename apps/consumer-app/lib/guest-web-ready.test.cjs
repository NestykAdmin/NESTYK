// Mos 27 Nov 2026: when the app opens on Guest, the preload stays until the guest web shows its first content, so the
// user sees the preload and then the page, with no grey outline in between. Capped, so a slow site never holds the app.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file) {
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', source)((id) => {
    throw new Error(`${file} must not import ${id}`);
  }, mod, mod.exports);
  return mod.exports;
}

test('the guest web tells the preload whether it is still waiting, and listeners hear only real changes', () => {
  const R = load('guest-web-ready.ts');
  assert.equal(R.guestWebWaiting(), false, 'nothing to wait for until the guest web says so');
  let heard = 0;
  const stop = R.subscribeGuestWebWaiting(() => { heard += 1; });
  R.setGuestWebWaiting(true);
  R.setGuestWebWaiting(true);
  assert.equal(R.guestWebWaiting(), true);
  assert.equal(heard, 1, 'the same value twice is one change');
  R.setGuestWebWaiting(false);
  assert.equal(R.guestWebWaiting(), false);
  assert.equal(heard, 2);
  stop();
  R.setGuestWebWaiting(true);
  assert.equal(heard, 2, 'a listener that left hears nothing');
});

test('the preload may close when the guest web is not on screen or not loading, or when the wait reached its cap', () => {
  const R = load('guest-web-ready.ts');
  assert.equal(R.GUEST_WEB_PRELOAD_CAP_MS, 4000);
  assert.equal(R.preloadMayClose({ appReady: false, guestWaiting: false, capped: false }), false, 'the app itself is not ready');
  assert.equal(R.preloadMayClose({ appReady: true, guestWaiting: false, capped: false }), true, 'another role, or the page is up');
  assert.equal(R.preloadMayClose({ appReady: true, guestWaiting: true, capped: false }), false, 'guest page still loading');
  assert.equal(R.preloadMayClose({ appReady: true, guestWaiting: true, capped: true }), true, 'a slow site never holds the app');
  assert.equal(R.preloadMayClose({ appReady: false, guestWaiting: true, capped: true }), false, 'the cap never skips the app itself');
});

test('the preload gate and the guest web are wired to it', () => {
  const layout = fs.readFileSync(path.join(__dirname, '..', 'app/_layout.tsx'), 'utf8');
  const view = fs.readFileSync(path.join(__dirname, '..', 'components/GuestWebView.tsx'), 'utf8');
  assert.match(layout, /const guestWaiting = useSyncExternalStore\(subscribeGuestWebWaiting, guestWebWaiting, guestWebWaiting\);/);
  assert.match(layout, /const timer = setTimeout\(\(\) => setCapped\(true\), GUEST_WEB_PRELOAD_CAP_MS\);/);
  assert.match(layout, /const bootstrapReady = preloadMayClose\(\{ appReady: ready && minElapsed, guestWaiting, capped \}\);/);
  // Waiting only while Guest is the role on screen and its page has not shown content yet; never after it leaves.
  assert.match(view, /useLayoutEffect\(\(\) => \{\s*setGuestWebWaiting\(active && !ready\);\s*\}, \[active, ready\]\);/);
  assert.match(view, /useEffect\(\(\) => \(\) => setGuestWebWaiting\(false\), \[\]\);/);
});
