// QA 4 Dec 2026: on fixed web pages (add room, lead, tenant) a wheel over the margins beside the form column
// scrolls the form; a wheel over anything that scrolls by itself is left to the browser.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const file = path.join(__dirname, 'agent-web/page-gutter-wheel.ts');
const loaded = { exports: {} };
new Function('require', 'module', 'exports', ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText)(require, loaded, loaded.exports);
const { forwardGutterWheel } = loaded.exports;

function box(name, { overflow = 'visible', scrollHeight = 100, clientHeight = 100, parent = null } = {}) {
  const el = { name, overflow, scrollHeight, clientHeight, parentElement: parent, isConnected: true, scrolled: [], scrollBy(o) { this.scrolled.push(o.top); } };
  return el;
}
function page() {
  const root = box('root');
  const gutter = box('gutter', { parent: root });
  const form = box('form', { overflow: 'auto', scrollHeight: 2000, clientHeight: 800, parent: gutter });
  const field = box('field', { parent: form });
  const list = box('list', { overflow: 'auto', scrollHeight: 400, clientHeight: 200, parent: form });
  const all = [gutter, form, field, list];
  const env = { overflowY: (el) => el.overflow, descendants: () => all };
  return { root, gutter, form, field, list, env };
}

test('a wheel over the margin scrolls the form column', () => {
  const p = page();
  assert.equal(forwardGutterWheel({ target: p.gutter, deltaY: 120, deltaMode: 0 }, p.root, p.env), p.form);
  assert.deepEqual(p.form.scrolled, [120]);
  assert.deepEqual(p.list.scrolled, [], 'the tallest scroll area, not a small list');
});

test('a wheel over the form or a list inside it is left to the browser', () => {
  const p = page();
  assert.equal(forwardGutterWheel({ target: p.field, deltaY: 120, deltaMode: 0 }, p.root, p.env), null);
  assert.equal(forwardGutterWheel({ target: p.list, deltaY: 120, deltaMode: 0 }, p.root, p.env), null);
  assert.deepEqual(p.form.scrolled, []);
});

test('line mode wheels scroll by lines; nothing to scroll does nothing', () => {
  const p = page();
  forwardGutterWheel({ target: p.gutter, deltaY: 3, deltaMode: 1 }, p.root, p.env);
  assert.deepEqual(p.form.scrolled, [48]);
  p.form.scrollHeight = 800;
  p.list.scrollHeight = 200;
  assert.equal(forwardGutterWheel({ target: p.gutter, deltaY: 120, deltaMode: 0 }, p.root, p.env), null);
});

test('the web page frame forwards wheels only on fixed pages', () => {
  const src = fs.readFileSync(path.join(__dirname, 'agent-web/AgentWorkspace.web.tsx'), 'utf8');
  assert.match(src, /const onWheel = scrollable\s*\? undefined\s*: \(event: React\.WheelEvent<HTMLDivElement>\) => \{\s*forwardGutterWheel\(event, event\.currentTarget, browserWheelEnv, scroller\);/);
  assert.match(src, /className=\{`aw-page-content \$\{scrollable \? "aw-page-scroll" : "aw-page-fixed"\}`\} onWheel=\{onWheel\}/);
});

// "Edit room" opens in the room popup (agent and self owner), not on a page: its editor area forwards wheels too.
test('the room popups forward wheels over the editor margins', () => {
  for (const file of ['AgentRoomDetailModal.web.tsx', 'self-owner/SelfOwnerRoomDetailModal.web.tsx']) {
    const src = fs.readFileSync(path.join(__dirname, file), 'utf8');
    assert.match(src, /<div className="ard-editor" onWheel=\{onGutterWheel\}>/, file);
  }
});

// The room form's scroll area reaches over the grey margins, so a wheel there scrolls natively (and bounces at the
// ends like inside the column); the wheel forwarding above still covers the margins beside the header and footer.
test('the room form scroll area spans the margins on the form page and in the room popup', () => {
  const css = fs.readFileSync(path.join(__dirname, 'agent-web/agent-workspace.css'), 'utf8');
  assert.match(css, /\.aw-page-fixed,\s*\.ard-editor \{\s*container-type: inline-size;\s*\}/);
  assert.match(css, /\.aw-page-fixed #listing-form-scroll,\s*\.ard-editor #listing-form-scroll \{\s*margin-inline: calc\(\(100% - 100cqw\) \/ 2\);\s*padding-inline: calc\(\(100cqw - 100%\) \/ 2\);\s*\}/);
  const wizard = fs.readFileSync(path.join(__dirname, '../../../packages/feature-listing/src/components/MobileCreateListingWizardBody.tsx'), 'utf8');
  assert.equal((wizard.match(/nativeID="listing-form-scroll"/g) ?? []).length, 2);
});
