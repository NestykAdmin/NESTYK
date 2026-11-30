// Step 2 (design W, Mos 24 Nov 2026): on the phone the guest web is the guest's whole screen. The app shows no header
// or tab bar for guest; the page's app bar opens the app's side menu and notifications; sign-in and legal links open
// the app's own screens; the side menu's Favourites / My viewing requests move the page.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const index = read('app/index.tsx');
const view = read('components/GuestWebView.tsx');

test('guest on the phone: the guest web instead of the app page frame', () => {
  assert.match(index, /const guestWebShell = Platform\.OS !== 'web' && activeRole === 'guest';/);
  assert.match(index, /\{guestWebShell \|\| guestWebKept \? \(\s*<GuestWebView\s+ref=\{guestWebRef\}\s+active=\{guestWebShell\}\s+onShown=\{\(\) => setGuestWebKept\(true\)\}\s+onOpenMenu=\{\(\) => setDrawerOpen\(true\)\}\s+onOpenNotifications=\{\(\) => setNotificationsOpen\(true\)\}\s+onOpenPage=\{\(page\) => router\.push\(APP_PAGE_ROUTE\[page\] as never\)\}\s+backEnabled=\{!drawerOpen && !notificationsOpen\}\s+\/>\s*\) : null\}\s*\{guestWebShell \? null : \(\s*<AgentWorkspace/);
  assert.match(index, /<\/AgentWorkspace>\s*\)\}\s*<MobileProfileDrawer/, 'the side menu and notifications stay outside, for guest too');
  assert.equal(/guestWebTab/.test(index), false);
});

// Mos 27 Nov 2026: switching to Guest was slow because the view was thrown away with every role change and the whole
// page loaded again. After its first visit the view stays loaded (hidden) while another role is open.
test('the guest web stays loaded while another role is open, hidden and out of the way', () => {
  assert.match(index, /const \[guestWebKept, setGuestWebKept\] = useState\(false\);/);
  // Kept only once its page was shown on screen: the app's first render is Guest (the default role) before a signed-in
  // account moves to its workspace, and that moment must not leave the guest web loading behind it.
  assert.match(index, /onShown=\{\(\) => setGuestWebKept\(true\)\}/);
  assert.equal(/if \(guestWebShell\) setGuestWebKept\(true\)/.test(index), false);
  assert.match(view, /useEffect\(\(\) => \{\s*if \(active && ready\) onShown\?\.\(\);\s*\}, \[active, ready, onShown\]\);/);
  assert.match(view, /style=\{\[active \? styles\.fill : styles\.hidden, \{ backgroundColor: theme\.background \}\]\}/);
  // Kept at full size and only made invisible: a view laid out at no size (display none) came back blank for a moment.
  assert.match(view, /hidden: \{ \.\.\.StyleSheet\.absoluteFillObject, opacity: 0 \}/);
  assert.equal(/display: 'none'/.test(view), false);
  assert.match(view, /pointerEvents=\{active \? 'auto' : 'none'\}/);
  assert.match(view, /accessibilityElementsHidden=\{!active\}/);
  assert.match(view, /importantForAccessibility=\{active \? 'auto' : 'no-hide-descendants'\}/);
  assert.match(view, /backOn\.current = backEnabled && active;/, 'Android Back belongs to the role on screen');
  assert.match(view, /\{active \? <StatusBar barStyle="light-content" translucent backgroundColor="transparent" \/> : null\}/);
});

test('the loading outline goes when the page shows its first content, or when loading ends', () => {
  assert.match(view, /const \[ready, setReady\] = useState\(false\);/);
  assert.match(view, /if \(message\.type === 'app\.ready'\) \{\s*setReady\(true\);\s*return;/);
  assert.match(view, /onLoadEnd=\{onLoadEnd\}/, 'also on an error, so the error page is not covered');
  assert.match(view, /\{ready \? null : <GuestWebSkeleton \/>\}/);
  assert.equal(/^\s*startInLoadingState\b|renderLoading=/m.test(view), false, "the library's own cover stays until the whole page has loaded");
  // A page the phone dropped while it was hidden loads again instead of staying blank.
  assert.match(view, /onContentProcessDidTerminate=\{restart\}/);
  assert.match(view, /onRenderProcessGone=\{restart\}/);
  assert.match(view, /key=\{life\}/);
});

test("the side menu's guest items move the page", () => {
  assert.match(index, /const webPath = guestWebShell \? guestWebPathForMenu\(action\.path\) : null;\s*if \(webPath\) \{\s*guestWebRef\.current\?\.navigate\(webPath\);\s*setDrawerOpen\(false\);\s*return;/);
});

test('the view answers the app bar and hands account pages to the app', () => {
  assert.match(view, /if \(message\.type === 'app\.menu'\) \{\s*onOpenMenu\(\);/);
  assert.match(view, /if \(message\.type === 'app\.notifications'\) \{\s*onOpenNotifications\(\);/);
  assert.match(view, /if \(message\.type === 'app\.open'\) \{\s*onOpenPage\(message\.page\);/);
  assert.match(view, /if \(decision === 'app'\) \{\s*const page = appPageOf\(request\.url, origin\);\s*if \(page\) onOpenPage\(page\);/);
  assert.match(view, /return decision === 'allow';/, "'app' never loads in the view");
  assert.match(view, /injectedJavaScriptBeforeContentLoaded=\{boot\}/);
  assert.match(view, /bootScript\(origin, \{ top: insets\.top, bottom: insets\.bottom \}\)/);
  assert.match(view, /useImperativeHandle\(handle, \(\) => \(\{ navigate: \(path: string\) => reply\(\{ type: 'navigate', path \}\) \}\), \[reply\]\);/);
});

test('Android Back walks back through the web pages, only on this screen and with the menus closed (review R1)', () => {
  assert.match(view, /useFocusEffect\(\s*useCallback\(\(\) => \{\s*if \(Platform\.OS !== 'android'\) return undefined;\s*const sub = BackHandler\.addEventListener\('hardwareBackPress', \(\) => \{\s*if \(!backOn\.current \|\| !canGoBack\.current\) return false;\s*ref\.current\?\.goBack\(\);\s*return true;/);
  assert.match(view, /onNavigationStateChange=\{onNavigationStateChange\}/);
  assert.match(view, /canGoBack\.current = state\.canGoBack;/);
});
