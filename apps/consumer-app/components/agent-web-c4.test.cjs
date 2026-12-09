// Design C4 (Mos, 8 Dec 2026), round 1 "shared base": C3's colour cues on C1's lift.
// Agent role only: emerald primary button, raised white secondary, cards with a line + two-layer shadow (radius 12),
// pop-over shadow, muted text #5E6E82 on the grey page, and the C4 status colours for badges and chips.
// Other roles (admin, self_owner) and the mobile app keep the v1.2 look. Canvas: artifact d8af6abc (C4 ทุกหน้า).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const ui = path.join(__dirname, '../../../packages/ui/src');
const web = path.join(__dirname, 'agent-web');
const read = (p) => fs.readFileSync(p, 'utf8');

function load(file, stubs = {}) {
  const loaded = { exports: {} };
  const req = (name) => (name in stubs ? stubs[name] : require(name));
  new Function('require', 'module', 'exports', ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
  }).outputText)(req, loaded, loaded.exports);
  return loaded.exports;
}
function lum(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
    .reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrast(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** Body of the first rule whose selector list is exactly `selector` (whitespace-insensitive). */
function rule(css, selector) {
  const want = selector.replace(/\s+/g, ' ').trim();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (m[1].replace(/\s+/g, ' ').trim() === want) return m[2];
  }
  return null;
}
/** Value of a custom property or property inside a rule body. */
const prop = (body, name) => {
  const m = body && body.match(new RegExp(`(?:^|;|\\s)${name.replace(/[-]/g, '\\-')}\\s*:\\s*([^;]+);`));
  return m ? m[1].trim() : null;
};

const css = read(path.join(web, 'ui/agent-web-ui.css'));
const AGENT = '.aw-shell[data-role="agent"]';
const AGENT_DARK = '.aw-shell[data-role="agent"][data-theme="dark"]';

test('C4: the shell tells CSS which role it serves', () => {
  const shell = read(path.join(web, 'AgentWorkspace.web.tsx'));
  assert.match(shell, /className=\{`aw-shell[^`]*`\}\s*data-role=\{shellRole\}/);
});

test('C4: new tokens default to the v1.2 look, so roles other than agent do not change', () => {
  const root = rule(css, ':root');
  assert.equal(prop(root, '--aw-primary'), 'var(--aw-brand)');
  assert.equal(prop(root, '--aw-primary-hover'), 'var(--aw-brand-hover)');
  assert.equal(prop(root, '--aw-on-primary'), 'var(--aw-on-brand)');
  assert.equal(prop(root, '--aw-link'), 'var(--aw-ink)');
});

test('C4: agent primary is the role emerald, readable in both themes', () => {
  const light = rule(css, AGENT);
  const dark = rule(css, AGENT_DARK);
  assert.ok(light && dark, 'agent light and dark token blocks');
  assert.equal(prop(light, '--aw-primary').toLowerCase(), '#065f46');
  assert.equal(prop(dark, '--aw-primary').toLowerCase(), '#0f7a57');
  assert.equal(prop(light, '--aw-link').toLowerCase(), '#065f46');
  assert.equal(prop(dark, '--aw-link').toLowerCase(), '#6ee7b7');
  for (const block of [light, dark]) {
    const on = prop(block, '--aw-on-primary');
    for (const fill of [prop(block, '--aw-primary'), prop(block, '--aw-primary-hover')]) {
      assert.ok(contrast(on, fill) >= 4.5, `${on} on ${fill}`);
    }
  }
  // links on the card and on the grey page (light) / on the dark card
  assert.ok(contrast('#065F46', '#FFFFFF') >= 4.5 && contrast('#065F46', '#F1F5F9') >= 4.5);
  assert.ok(contrast('#6EE7B7', '#2F2B2B') >= 4.5);
});

test('C4: agent cards get a line, radius 12 and the two-layer shadow; pop-overs the pop shadow', () => {
  for (const block of [rule(css, AGENT), rule(css, AGENT_DARK)]) {
    for (const name of ['--aw-card-line', '--aw-card-shadow', '--aw-pop-shadow', '--aw-btn-bg', '--aw-btn-line', '--aw-btn-shadow', '--aw-field-line']) {
      assert.ok(prop(block, name), name);
    }
  }
  const cards = ['.awu-card', '.aov-kpi', '.aov-panel', '.awr-table-card', '.awr-card', '.awtc-card', '.awtc-rail', '.awt-tile', '.awt-detail-side', '.awc-card', '.aw-settings-card'];
  const body = rule(css, cards.map((c) => `${AGENT} ${c}`).join(', '));
  assert.ok(body, 'one agent-scoped rule for every card');
  assert.equal(prop(body, 'border'), '1px solid var(--aw-card-line)');
  assert.equal(prop(body, 'border-radius'), '12px');
  assert.equal(prop(body, 'box-shadow'), 'var(--aw-card-shadow)');
  const pops = ['.awu-menu-list', '.awu-dialog', '.aw-account-popover', '.aw-notifications'];
  assert.equal(prop(rule(css, pops.map((c) => `${AGENT} ${c}`).join(', ')), 'box-shadow'), 'var(--aw-pop-shadow)');
});

test('C4: agent buttons: emerald primary, raised white secondary, 40px high', () => {
  const pri = rule(css, `${AGENT} .awu-btn-primary, ${AGENT} .aw-button-primary`);
  assert.equal(prop(pri, 'background'), 'var(--aw-primary)');
  assert.match(prop(pri, 'color'), /^var\(--aw-on-primary\)/);
  const priHover = rule(css, `${AGENT} .awu-btn-primary:hover, ${AGENT} .aw-button-primary:hover`);
  assert.equal(prop(priHover, 'background'), 'var(--aw-primary-hover)');
  const sec = rule(css, `${AGENT} .awu-btn:not(.awu-btn-primary), ${AGENT} .aw-button-secondary`);
  assert.equal(prop(sec, 'background'), 'var(--aw-btn-bg)');
  assert.equal(prop(sec, 'border-color'), 'var(--aw-btn-line)');
  assert.equal(prop(sec, 'box-shadow'), 'var(--aw-btn-shadow)');
  const all = rule(css, `${AGENT} .awu-btn, ${AGENT} .aw-button`);
  assert.equal(prop(all, 'min-height'), '40px');
  assert.equal(prop(all, 'font-weight'), '600');
  // the confirm dialog's delete stays filled red (meaning kept)
  assert.doesNotMatch(css, /data-role="agent"\][^{]*\.aw-button-danger/);
});

test('C4: agent muted text is #5E6E82 in light mode (the old #64748B read 4.34:1 on the grey page)', () => {
  const shell = read(path.join(web, 'AgentWorkspace.web.tsx'));
  assert.match(shell, /"--aw-muted": !isDark && shellRole === "agent" \? "#5E6E82" : theme\.textSecondary/);
  assert.ok(contrast('#5E6E82', '#F1F5F9') >= 4.5);
  assert.ok(contrast('#5E6E82', '#FFFFFF') >= 4.5);
});

// ---- Status colours: C4 for the agent web only, through a palette context ----

const tokens = load(path.join(ui, 'theme/tokens.ts')).tokens;
const pill = load(path.join(ui, 'components/MobileStatusPill.tsx'), {
  react: { createElement: () => null },
  'react-native': { StyleSheet: { create: (s) => s }, Text: 'Text', View: 'View' },
  '../theme/tokens': { tokens },
  '../theme/ThemeContext': { useMobileThemeOptional: () => null },
});
const intents = load(path.join(web, 'ui/statusIntent.ts'));

test('C4 palette: the app pill tones the app already has (so dark mode maps by itself)', () => {
  const T = pill.STATUS_PILL_TONES;
  const map = { attn: 'yellow', prog: 'blue', done: 'green', neutral: 'slate', crit: 'red', appt: 'purple' };
  for (const [intent, key] of Object.entries(map)) {
    assert.equal(intents.C4_INTENT_TONES[intent].bg, T[key].bg, intent);
    assert.equal(intents.C4_INTENT_TONES[intent].fg, T[key].fg, intent);
  }
});

test('app palette is unchanged (mobile app and other roles); "appt" looks like "prog" there', () => {
  const A = intents.STATUS_INTENT_TONES;
  assert.equal(A.attn.bg, '#FFF0C4');
  assert.equal(A.prog.bg, '#211E1E');
  assert.deepEqual(A.appt, A.prog);
  assert.deepEqual([...intents.STATUS_INTENTS], ['attn', 'prog', 'done', 'neutral', 'crit', 'appt']);
});

test('viewings are "appt" (ink in C4), other work in progress stays "prog" (blue in C4)', () => {
  const now = new Date('2026-11-03T10:00:00+07:00');
  assert.equal(intents.leadStatusIntent('viewing'), 'appt');
  assert.equal(intents.leadStatusIntent('inprogress'), 'prog');
  assert.equal(intents.viewingIntent('scheduled', '2026-11-03T11:00:00+07:00', now), 'appt');
  assert.equal(intents.viewingIntent('scheduled', '2026-11-03T09:00:00+07:00', now), 'attn');
});

test('palette context: default app; the agent shell switches to C4; badges, chips and calendar dots read it', () => {
  const palette = read(path.join(web, 'ui/StatusPalette.tsx'));
  assert.match(palette, /createContext<StatusPalette>\("app"\)/);
  const shell = read(path.join(web, 'AgentWorkspace.web.tsx'));
  assert.match(shell, /<StatusPaletteProvider value=\{shellRole === "agent" \? "c4" : "app"\}>\s*\{settingsPage \?\? props\.children\}\s*<\/StatusPaletteProvider>/);
  const badge = read(path.join(web, 'ui/StatusBadge.tsx'));
  assert.equal((badge.match(/useIntentTones\(\)/g) || []).length, 2);
  assert.doesNotMatch(badge, /STATUS_INTENT_TONES\[/);
  const cal = read(path.join(web, 'AgentCalendarPage.web.tsx'));
  assert.match(cal, /useIntentTones\(\)/);
  assert.doesNotMatch(cal, /STATUS_INTENT_TONES\[/);
  assert.match(read(path.join(web, 'ui/index.ts')), /export \* from "\.\/StatusPalette";/);
});

// ---- Review fixes (nestyk-reviewer, 8 Dec 2026) ----

test('C4 cards keep their own hover and selected states (the agent card rule outranks them)', () => {
  const hover = rule(css, `${AGENT} button.aov-kpi:hover, ${AGENT} button.awr-card:hover`);
  assert.equal(prop(hover, 'border-color'), 'var(--aw-btn-line)');
  assert.equal(prop(hover, 'box-shadow'), 'var(--aw-card-shadow-hover)');
  assert.equal(prop(rule(css, `${AGENT} .awt-tile:hover:not(:disabled)`), 'border-color'), 'var(--aw-brand-text)');
  // tenants round (Mos, 8 Dec 2026): the picked tile takes the role colour, like a filter that is on
  const picked = rule(css, `${AGENT} .awt-tile.is-selected, ${AGENT} .awt-tile.is-selected:hover:not(:disabled)`);
  assert.equal(prop(picked, 'border-color'), 'var(--aw-primary)');
  assert.equal(prop(picked, 'background'), 'var(--aw-primary-soft)');
  // review R1 (tenants): the hover rule must not take the green away while the pointer rests on the picked tile
  assert.ok(css.indexOf('.awt-tile.is-selected, ') > css.indexOf(`${AGENT} .awt-tile:hover:not(:disabled) {`));
  for (const block of [rule(css, AGENT), rule(css, AGENT_DARK)]) assert.ok(prop(block, '--aw-card-shadow-hover'));
});

test('C4 calendar dots in dark mode use the dark pill dots (inline light dots are too dark on #2F2B2B)', () => {
  const D = pill.STATUS_PILL_DARK_TONES;
  const want = { attn: D.yellow.dot, prog: D.blue.dot, done: D.green.dot, neutral: D.slate.dot, crit: D.red.dot };
  for (const [intent, dot] of Object.entries(want)) {
    const body = rule(css, `${AGENT_DARK} .awc-dot[data-intent="${intent}"]`);
    assert.equal(prop(body, 'background'), `${dot} !important`, intent);
    assert.ok(contrast(dot, '#2F2B2B') >= 3, `${intent} ${dot}`);
  }
  // appt keeps the yellow dot (7.8:1 on the dark card), so no rule for it
  assert.equal(rule(css, `${AGENT_DARK} .awc-dot[data-intent="appt"]`), null);
});

test('useIntentTones returns the C4 table under a "c4" provider and the app table otherwise', () => {
  const fakeReact = (value) => ({ createContext: (v) => ({ _currentValue: v }), useContext: () => value, createElement: () => null });
  const c4 = load(path.join(web, 'ui/StatusPalette.tsx'), { react: fakeReact('c4'), './statusIntent': intents });
  assert.equal(c4.useIntentTones(), intents.C4_INTENT_TONES);
  const app = load(path.join(web, 'ui/StatusPalette.tsx'), { react: fakeReact('app'), './statusIntent': intents });
  assert.equal(app.useIntentTones(), intents.STATUS_INTENT_TONES);
});

// ---- Round 2: dashboard (/agent), Mos 8 Dec 2026 ----

const overviewTsx = read(path.join(web, 'AgentOverview.web.tsx'));
const overviewCss = read(path.join(web, 'agent-overview.css'));

test('dashboard header: the create buttons moved to the top bar (Mos 8 Dec 2026, option ก); no ink button CSS left', () => {
  assert.doesNotMatch(overviewTsx, /aw-button-ink/);
  assert.doesNotMatch(overviewCss, /aw-button-ink|aov-quick-actions/);
});

test('dashboard work rows: colour bar and chip by urgency (overdue red, leads amber, signing blue, renewal slate)', () => {
  assert.match(overviewTsx, /const WORK_TONE: Record<AgentWorkItemKind, WorkTone> = \{\s*overdue_payment: "danger",\s*lead_follow_up: "warning",\s*awaiting_signature: "info",\s*renewal: "neutral",\s*\};/);
  assert.match(overviewTsx, /data-tone=\{WORK_TONE\[item\.kind\]\}/);
  assert.match(overviewTsx, /className=\{`aov-icon-well aov-tone-\$\{WORK_TONE\[item\.kind\]\}`\}/);
  const bars = { danger: ['#dc2626', '#f87171'], warning: ['#d97706', '#fbbf24'], info: ['#2563eb', '#60a5fa'], neutral: ['#94a3b8', '#78716c'] };
  for (const [tone, [light, dark]] of Object.entries(bars)) {
    assert.equal(prop(rule(overviewCss, `.aov-work-row[data-tone="${tone}"]`), '--aov-bar'), light, tone);
    assert.equal(prop(rule(overviewCss, `.aov-scroll[data-theme="dark"] .aov-work-row[data-tone="${tone}"]`), '--aov-bar'), dark, tone);
  }
  assert.equal(prop(rule(overviewCss, '.aov-work-row'), 'box-shadow'), 'inset 3px 0 0 var(--aov-bar, transparent)');
});

test('dashboard KPI chips: green rooms, amber leads, blue tenants, ink viewings; icon in currentColor', () => {
  const tones = [...overviewTsx.matchAll(/icon: "(buildings|clipboard|handshake|calendar)",\s*tone: "(\w+)"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(tones, [['buildings', 'success'], ['clipboard', 'warning'], ['handshake', 'info'], ['calendar', 'ink']]);
  assert.match(overviewTsx, /<span className=\{`aov-kpi-icon aov-tone-\$\{item\.tone\}`\} aria-hidden="true">\s*<MobileIcon name=\{item\.icon\} size=\{18\} color="currentColor" \/>/);
  assert.equal(prop(rule(overviewCss, '.aov-tone-ink'), 'background'), '#211e1e');
  assert.equal(prop(rule(overviewCss, '.aov-scroll[data-theme="dark"] .aov-tone-ink'), 'background'), '#4a4545');
  assert.equal(prop(rule(overviewCss, '.aov-kpi-icon'), 'background'), null);
});

test('dashboard warning tone is C4 amber in both themes and readable', () => {
  const T = pill.STATUS_PILL_TONES, D = pill.STATUS_PILL_DARK_TONES;
  const light = rule(overviewCss, '.aov-tone-warning');
  assert.equal(prop(light, 'color').toLowerCase(), T.yellow.fg.toLowerCase());
  assert.equal(prop(light, 'background').toLowerCase(), T.yellow.bg.toLowerCase());
  assert.ok(contrast(T.yellow.fg, T.yellow.bg) >= 4.5);
  const dark = rule(overviewCss, '.aov-scroll[data-theme="dark"] .aov-tone-warning');
  assert.equal(prop(dark, 'color').toLowerCase(), D.yellow.fg.toLowerCase());
  assert.equal(prop(dark, 'background').replace(/\s/g, ''), D.yellow.bg.replace(/\s/g, ''));
});

// ---- Round 3: Listing /agent/rooms (fields, view switch, filters, pager, selected row), Mos 8 Dec 2026 ----

test('listing: field / selection tokens exist in both themes', () => {
  for (const block of [rule(css, AGENT), rule(css, AGENT_DARK)]) {
    for (const name of ['--aw-field-bg', '--aw-primary-soft', '--aw-focus-ring', '--aw-row-selected']) assert.ok(prop(block, name), name);
  }
  // link text on the soft fill stays readable (light: read from the tokens, the soft fill is opaque there)
  const light = rule(css, AGENT);
  assert.ok(contrast(prop(light, '--aw-link'), prop(light, '--aw-primary-soft')) >= 4.5);
});

test('listing: search, selects and price inputs use the field line; focus uses the role colour', () => {
  const fields = ['.awr-search', '.awr-status-select select', '.awr-sort-select select', '.awr-field select', '.awr-price-row input'];
  const body = rule(css, fields.map((f) => `${AGENT} ${f}`).join(', '));
  assert.equal(prop(body, 'border-color'), 'var(--aw-field-line)');
  assert.equal(prop(body, 'background'), 'var(--aw-field-bg)');
  const focus = rule(css, `${AGENT} .awr-search:focus-within, ${AGENT} .awr-status-select select:focus, ${AGENT} .awr-sort-select select:focus, ${AGENT} .awr-field select:focus, ${AGENT} .awr-price-row input:focus`);
  assert.equal(prop(focus, 'border-color'), 'var(--aw-primary)');
  assert.equal(prop(focus, 'box-shadow'), '0 0 0 3px var(--aw-focus-ring)');
});

test('listing: chosen things in the page take the role colour (view switch, filters on, chips, current page)', () => {
  assert.equal(prop(rule(css, `${AGENT} .awr-view`), 'border-color'), 'var(--aw-field-line)');
  const view = rule(css, `${AGENT} .awr-view-btn.is-active`);
  assert.equal(prop(view, 'background'), 'var(--aw-primary)');
  assert.equal(prop(view, 'color'), 'var(--aw-on-primary)');
  // the filter button is also an .awu-btn: same specificity as the round-1 secondary :hover rule, so it comes later
  const on = rule(css, `${AGENT} .awu-btn.awr-filter-btn.is-on, ${AGENT} .awu-btn.awr-filter-btn.is-on:hover`);
  assert.equal(prop(on, 'background'), 'var(--aw-primary-soft)');
  assert.equal(prop(on, 'border-color'), 'var(--aw-primary)');
  const count = rule(css, `${AGENT} .awr-filter-count`);
  assert.equal(prop(count, 'background'), 'var(--aw-primary)');
  assert.equal(prop(count, 'color'), 'var(--aw-on-primary)');
  const chip = rule(css, `${AGENT} .awr-chip`);
  assert.equal(prop(chip, 'background'), 'var(--aw-primary-soft)');
  assert.equal(prop(chip, 'color'), 'var(--aw-link)');
  const page = rule(css, `${AGENT} .awr-page-btn`);
  assert.equal(prop(page, 'background'), 'var(--aw-btn-bg)');
  assert.equal(prop(page, 'box-shadow'), 'var(--aw-btn-shadow)');
  const current = rule(css, `${AGENT} .awr-page-btn.is-current`);
  assert.equal(prop(current, 'background'), 'var(--aw-primary)');
  assert.equal(prop(current, 'color'), 'var(--aw-on-primary)');
});

test('listing: a selected table row is light grey with the yellow 3px bar on its first cell', () => {
  assert.equal(prop(rule(css, `${AGENT} .awu-table tr.is-selected td`), 'background'), 'var(--aw-row-selected)');
  assert.equal(prop(rule(css, `${AGENT} .awu-table tr.is-selected td:first-child`), 'box-shadow'), 'inset 3px 0 0 #f8b615');
});

test('listing: an invalid price input stays red (the agent field rule outranks agent-rooms.css)', () => {
  assert.equal(prop(rule(css, `${AGENT} .awr-price-row input[aria-invalid="true"], ${AGENT} .awr-price-row input[aria-invalid="true"]:focus`), 'border-color'), 'var(--aw-danger)');
  // it must come after the field and focus rules (same or higher specificity wins by order)
  assert.ok(css.indexOf('.awr-price-row input[aria-invalid="true"], ') > css.indexOf('.awr-price-row input:focus {'));
});

test('listing: the filter button that is on keeps its look on hover', () => {
  const hover = rule(css, `${AGENT} .awu-btn.awr-filter-btn.is-on, ${AGENT} .awu-btn.awr-filter-btn.is-on:hover`);
  assert.equal(prop(hover, 'background'), 'var(--aw-primary-soft)');
  assert.ok(css.indexOf('.awr-filter-btn.is-on:hover {') > css.indexOf('.awu-btn:not(.awu-btn-primary):hover'));
});

test('scope guard: every rule after the C4 marker is agent-scoped', () => {
  const tail = css.slice(css.indexOf('/* ===== Design C4')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '');
  for (const m of tail.matchAll(/([^{}]+)\{[^}]*\}/g)) {
    for (const sel of m[1].split(',')) assert.match(sel.trim(), /^\.aw-shell\[data-role="agent"\]/, sel.trim());
  }
});

// ---- One create control (Mos, 8 Dec 2026, option ก): the top bar carries the page's create; no second button below ----

const indexTsx = read(path.join(__dirname, '../app/index.tsx'));

test('top bar: on rooms / leads / tenants the main button is that page\'s create, ▾ opens the other two', () => {
  const shell = read(path.join(web, 'AgentWorkspace.web.tsx'));
  assert.match(shell, /const pageCreate: AgentWebCreateKind \| null =\s*!create \|\| settingsOpen \|\| props\.detailOpen\s*\? null\s*: props\.activeTab === "listingRoom"\s*\? "room"\s*: props\.activeTab === "listingLead"\s*\? "lead"\s*: props\.activeTab === "clients" && !props\.creating\s*\? "tenant"\s*: null;/);
  assert.match(shell, /const createLabel: Record<AgentWebCreateKind, string> = \{\s*room: t\.agent\.listings\.addRoom,\s*lead: t\.agent\.leads\.create,\s*tenant: t\.agent\.tenants\.create,\s*\};/);
  assert.match(shell, /className="aw-button aw-button-primary aw-create-main"\s*onClick=\{\(\) => create\(pageCreate\)\}/);
  assert.match(shell, /triggerClassName="aw-create-more"/);
  assert.match(shell, /items=\{createItems\.filter\(\(item\) => item\.key !== pageCreate\)\}/);
  // elsewhere (dashboard, calendar, settings) the grey "+ Create" menu with all three
  assert.match(shell, /triggerClassName="aw-create"[\s\S]*?items=\{createItems\}/);
});

test('agent web pages lose their own create button: rooms and leads have no header band, tenants keep the subtitle', () => {
  assert.match(indexTsx, /if \(isAgentWeb && !isSecondary && \(activeTab === 'listingRoom' \|\| activeTab === 'listingLead'\)\) return null;/);
  assert.match(indexTsx, /onAddPress=\{\s*isAgentWeb\s*\? undefined/);
});

test('dashboard: no create buttons in the greeting (the top bar menu creates)', () => {
  assert.doesNotMatch(overviewTsx, /aov-quick-actions/);
  assert.doesNotMatch(overviewTsx, /aw-button-primary/);
});

test('top bar split button: emerald main + ▾, 38px to sit in the pill bar', () => {
  const main = rule(css, `${AGENT} .aw-create-main, ${AGENT} .aw-create-more`);
  assert.equal(prop(main, 'height'), '38px');
  assert.equal(prop(main, 'background'), 'var(--aw-primary)');
  assert.equal(prop(main, 'color'), 'var(--aw-on-primary) !important');
  assert.equal(prop(rule(css, `${AGENT} .aw-create-main`), 'border-radius'), '999px 0 0 999px');
  assert.equal(prop(rule(css, `${AGENT} .aw-create-more`), 'border-radius'), '0 999px 999px 0');
});

test('top bar split button: icon-only on narrow screens (the page title keeps its room), still named for screen readers', () => {
  const shell = read(path.join(web, 'AgentWorkspace.web.tsx'));
  assert.match(shell, /className="aw-button aw-button-primary aw-create-main"[\s\S]{0,200}aria-label=\{createLabel\[pageCreate\]\}/);
  assert.match(css, /@media \(max-width: 1023px\) \{\s*\.aw-shell\[data-role="agent"\] \.aw-create-main \.aw-create-label \{\s*display: none;/);
});

test('review fixes: no green create on a tenant detail page; one name per create; disabled main button has no pointer', () => {
  const shell = read(path.join(web, 'AgentWorkspace.web.tsx'));
  assert.match(read(path.join(web, 'AgentWorkspace.types.ts')), /detailOpen\?: boolean;/);
  assert.match(indexTsx, /detailOpen=\{isTenantDetail\}/);
  // the ▾ / grey menu items use the same names as the main button
  for (const kind of ['room', 'lead', 'tenant']) assert.match(shell, new RegExp(`key: "${kind}" as const, icon: "[a-z-]+" as const, label: createLabel\\.${kind},`));
  assert.equal(prop(rule(css, `${AGENT} .aw-create-main, ${AGENT} .aw-create-more`), 'cursor'), null);
  assert.equal(prop(rule(css, `${AGENT} .aw-create-main:not(:disabled), ${AGENT} .aw-create-more`), 'cursor'), 'pointer');
  assert.doesNotMatch(overviewCss, /\.aov-scroll \.aw-button-primary/);
});

test('mobile and admin keep their header create buttons (only isAgentWeb moves it to the top bar)', () => {
  const add = indexTsx.slice(indexTsx.indexOf('onAddPress={'), indexTsx.indexOf('addVariant={'));
  assert.match(add, /isAgentWeb\s*\? undefined/);
  assert.match(add, /activeTab === 'listingRoom'\s*\? openCreateListing/);
  assert.match(add, /activeTab === 'listingLead' && !isAdminWeb\s*\? openCreateLead/);
  assert.match(add, /activeTab === 'clients'\s*\? \(\) => setCreatingTenant\(true\)/);
});

// ---- Leads /agent/leads (Mos, 8 Dec 2026): C4 status colours for the agent; admin deals and the mobile app unchanged ----

const leadsTsx = read(path.join(web, 'AgentLeadsPage.web.tsx'));

test('leads: "ปกติ" (new) is slate in C4; viewing ink, in care blue, booked green, lost slate', () => {
  assert.deepEqual(['new', 'inprogress', 'viewing', 'booked', 'lost'].map(intents.leadStatusIntent), ['neutral', 'prog', 'appt', 'done', 'neutral']);
});

test('leads: under the C4 palette the page uses the web badges and chips; otherwise the shared app ones', () => {
  assert.match(read(path.join(web, 'ui/StatusPalette.tsx')), /export function useStatusPalette\(\): StatusPalette \{\s*return useContext\(StatusPaletteContext\);\s*\}/);
  assert.match(leadsTsx, /const c4 = useStatusPalette\(\) === "c4";/);
  assert.match(leadsTsx, /c4 \? \(\s*<>\s*<StatusBadge label=\{c\.statuses\[shown as LeadDisplayStatus\] \|\| shown\} intent=\{leadStatusIntent\(shown\)\} \/>\s*\{leadIsFresh\(lead\) \? <StatusBadge label=\{c\.badgeNew\} intent="attn" \/> : null\}\s*<\/>\s*\) : \(\s*<>\s*<LeadStatusBadge status=\{shown\} \/>\s*<LeadNewBadge lead=\{lead\} \/>\s*<\/>\s*\)/);
  assert.match(leadsTsx, /c4 \? \(\s*<StatusFilterChip[\s\S]{0,400}intent=\{value \? leadStatusIntent\(value\) : "neutral"\}/);
  // the mobile file is untouched by this round
  assert.match(read(path.join(__dirname, 'AgentLeadDetailBody.tsx')), /new: 'yellow',\s*inprogress: 'blue',\s*viewing: 'purple',/);
});

test('leads: admin deals keep the shared app chip with the app tones and a slate "All"', () => {
  assert.match(leadsTsx, /<MobileFilterChip[\s\S]{0,300}tone=\{value \? leadStatusTone\(value\) : "slate"\}/);
});

// ---- Create tenant /agent/clients/new (W4, Mos 8 Dec 2026): C4 look + summary, one list card and "next step" side panel.
// Agent only: admin books from a deal on the same page and keeps its v1.2 look (no c4 palette → no summary, no side panel).

const createTsx = read(path.join(web, 'AgentTenantCreatePage.web.tsx'));
const createCss = read(path.join(web, 'agent-tenant-create.css'));

test('create tenant: rail progress is emerald; current step grey with the yellow bar; done steps emerald with a white tick', () => {
  assert.equal(prop(rule(css, `${AGENT} .awtc-bar > span`), 'background'), 'var(--aw-primary)');
  const cur = rule(css, `${AGENT} .awtc-step.is-current`);
  assert.equal(prop(cur, 'background'), 'var(--aw-row-selected)');
  assert.equal(prop(cur, 'box-shadow'), 'inset 3px 0 0 #f8b615');
  const curN = rule(css, `${AGENT} .awtc-step.is-current .awtc-step-n`);
  assert.equal(prop(curN, 'border-color'), '#f8b615');
  assert.equal(prop(curN, 'background'), 'var(--aw-brand-soft)');
  assert.equal(prop(curN, 'color'), 'var(--aw-ink)');
  const done = rule(css, `${AGENT} .awtc-step-done .awtc-step-n`);
  assert.equal(prop(done, 'background'), 'var(--aw-primary)');
  assert.equal(prop(done, 'border-color'), 'var(--aw-primary)');
  assert.equal(prop(done, 'color'), 'var(--aw-on-primary)');
  assert.equal(prop(rule(css, `${AGENT} .awtc-step-change`), 'color'), 'var(--aw-link)');
});

test('create tenant: fields use the field line and an emerald focus; a bad field and a bad card stay red', () => {
  const field = rule(css, `${AGENT} .awtc-input, ${AGENT} .awtc-search`);
  assert.equal(prop(field, 'border-color'), 'var(--aw-field-line)');
  assert.equal(prop(field, 'background'), 'var(--aw-field-bg)');
  const focus = rule(css, `${AGENT} .awtc-input:focus-visible, ${AGENT} .awtc-search:focus-within`);
  assert.equal(prop(focus, 'border-color'), 'var(--aw-primary)');
  assert.equal(prop(focus, 'box-shadow'), '0 0 0 3px var(--aw-focus-ring)');
  // transparent, not none: forced-colors mode drops the shadow but still draws the outline
  assert.equal(prop(focus, 'outline'), '2px solid transparent');
  // the input inside the search box draws no second ring
  assert.equal(prop(rule(css, `${AGENT} .awtc-search .awtc-input, ${AGENT} .awtc-search .awtc-input:focus-visible`), 'box-shadow'), 'none');
  const bad = rule(css, `${AGENT} .awtc-input.is-bad, ${AGENT} .awtc-input.is-bad:focus-visible`);
  assert.equal(prop(bad, 'border-color'), 'var(--aw-danger)');
  assert.ok(css.indexOf('.awtc-input.is-bad, ') > css.indexOf('.awtc-input:focus-visible, '));
  // round 1 card rule outranks .awtc-card.is-bad in agent-tenant-create.css: restate it
  assert.equal(prop(rule(css, `${AGENT} .awtc-card.is-bad`), 'border-color'), 'var(--aw-danger)');
  assert.ok(css.indexOf(`${AGENT} .awtc-card.is-bad`) > css.indexOf(`${AGENT} .awtc-card,`));
});

test('create tenant: "book when the landlord confirms" reads amber; the booked dialog floats with the pop-over shadow', () => {
  assert.equal(prop(rule(css, `${AGENT} .awtc-wait`), 'color'), '#92400e');
  assert.equal(prop(rule(css, `${AGENT_DARK} .awtc-wait`), 'color'), '#fcd34d');
  // the hint sits in the bar row on the grey page, not on a card
  assert.ok(contrast('#92400e', '#f1f5f9') >= 4.5);
  assert.match(createTsx, /className="awtc-hint awtc-wait" id="awtc-why"/);
  assert.equal(prop(rule(css, `${AGENT} .awtc-dialog`), 'box-shadow'), 'var(--aw-pop-shadow)');
});

test('create tenant: lead and room lists sit in one card with lines between rows; the picked row is grey with the yellow bar', () => {
  // all roles get the wrapper; its base keeps the old gap so admin looks the same
  assert.equal(prop(rule(createCss, '.awtc-rows'), 'gap'), 'var(--aw-s2)');
  assert.equal((createTsx.match(/\?\? \(\s*<div className="awtc-rows">/g) || []).length, 2);
  const card = rule(css, `${AGENT} .awtc-list`);
  assert.equal(prop(card, 'border'), '1px solid var(--aw-card-line)');
  assert.equal(prop(card, 'border-radius'), '12px');
  assert.equal(prop(card, 'box-shadow'), 'var(--aw-card-shadow)');
  assert.equal(prop(rule(css, `${AGENT} .awtc-rows`), 'gap'), '0');
  const row = rule(css, `${AGENT} .awtc-rows .awtc-pick`);
  assert.equal(prop(row, 'border'), '0');
  assert.equal(prop(row, 'border-bottom'), '1px solid var(--aw-card-line)');
  assert.equal(prop(row, 'border-radius'), '0');
  const on = rule(css, `${AGENT} .awtc-rows .awtc-pick.is-on, ${AGENT} .awtc-rows .awtc-pick.is-on:hover:not(:disabled)`);
  assert.equal(prop(on, 'background'), 'var(--aw-row-selected)');
  assert.equal(prop(on, 'box-shadow'), 'inset 3px 0 0 #f8b615');
  // review R3: hovering the picked row keeps it picked (same specificity, so it must come after the hover rule)
  assert.ok(css.indexOf('.awtc-pick.is-on, ') > css.indexOf('.awtc-rows .awtc-pick:hover:not(:disabled) {'));
  // review R4: a row's keyboard focus uses the role colour (the old ring is near black in dark mode)
  assert.equal(prop(rule(css, `${AGENT} .awtc-rows .awtc-pick:focus-visible`), 'outline-color'), 'var(--aw-link)');
  // the card names its step (agent only)
  assert.match(createTsx, /\{c4 \? \(\s*<header className="awtc-list-head">\s*<h2 id=\{`\$\{uid\}-lead-h`\}>\{c\.stepLead\}<\/h2>\s*<small>\{web\.leadSub\}<\/small>/);
  assert.match(createTsx, /\{c4 && lead \? \(\s*<header className="awtc-list-head">\s*<h2 id=\{`\$\{uid\}-room-h`\}>\{c\.stepRoom\}<\/h2>\s*<small>\{c\.roomFor\.replace\("\{name\}", lead\.name\)\}<\/small>/);
  // review R5: with a heading the section takes its name from it (no name read twice); admin keeps aria-label
  assert.match(createTsx, /aria-label=\{c4 \? undefined : c\.stepLead\}\s*aria-labelledby=\{c4 \? `\$\{uid\}-lead-h` : undefined\}/);
  assert.match(createTsx, /aria-label=\{c4 && lead \? undefined : c\.stepRoom\}\s*aria-labelledby=\{c4 && lead \? `\$\{uid\}-room-h` : undefined\}/);
});

test('create tenant: C4 badges: a viewed room is ink (appt), a lead shows its nationality; admin keeps the amber viewed badge', () => {
  assert.match(createTsx, /const c4 = useStatusPalette\(\) === "c4";/);
  assert.match(createTsx, /\{r\.viewed \? <StatusBadge label=\{c\.roomViewed\} intent=\{c4 \? "appt" : "attn"\} \/> : null\}/);
  // review R7: nationality is free text (up to 120 characters): the badge is capped so the lead name keeps its room
  assert.match(createTsx, /\{c4 && l\.nationality \? \(\s*<span className="awtc-nat" title=\{l\.nationality\}>\s*<StatusBadge label=\{l\.nationality\} intent="neutral" \/>\s*<\/span>\s*\) : null\}/);
  assert.equal(prop(rule(css, `${AGENT} .awtc-nat`), 'max-width'), '140px');
});

test('create tenant: step 3 opens with a customer + room summary; the lower card only edits (agent only)', () => {
  assert.match(createTsx, /\{c4 \? \(\s*<div className="awtc-card awtc-summary" data-testid="reserve\.summary">/);
  assert.match(createTsx, /<small>\{c\.reserveCustomer\}<\/small>/);
  assert.match(createTsx, /<small>\{c\.reserveRoom\}<\/small>/);
  assert.match(createTsx, /\{room\.viewed \? <StatusBadge label=\{c\.roomViewed\} intent="appt" \/> : null\}/);
  // summary first in the step, before the offer
  assert.ok(createTsx.indexOf('reserve.summary') < createTsx.indexOf('<DealOfferSection'));
  assert.match(createTsx, /<h2>\{c4 \? c\.reserveProfileTitle : web\.customerTitle\}<\/h2>/);
  assert.match(createTsx, /: c4\s*\? c\.reserveProfileHint\s*: customerLine \|\| web\.customerHint/);
  assert.equal(prop(rule(css, `${AGENT} .awtc-summary`), 'display'), 'grid');
});

test('create tenant: step 3 has a "next step" box under the steps, with existing words; it hides when the steps go on top', () => {
  // review R1: "ready" only when email and ID are there (same rule as TenantDetailHub); the doc hint is not repeated
  assert.match(createTsx, /\{!form\.email\.trim\(\)\s*\? c\.reservedNeedsEmail\s*: !form\.identityNumber\.trim\(\)\s*\? c\.reservedNeedsIdentity\s*: c\.nextStepBody\}/);
  const aside = createTsx.slice(createTsx.indexOf('<aside className="awtc-after"'), createTsx.indexOf('</aside>', createTsx.indexOf('<aside className="awtc-after"')));
  assert.doesNotMatch(aside, /web\.docHint/);
  assert.doesNotMatch(createTsx, /awtc-step3/);
  assert.equal(rule(css, `${AGENT} .awtc-step3`), null);
});

// ---- Create pages (Mos 9 Dec 2026): every create page keeps its side boxes on the RIGHT, the form on the left.
// Create lead already did (readiness panel); create tenant moves its steps and "next step" to one right column.
test('create pages: side boxes on the right; create tenant stacks steps and "next step" in one right column (agent)', () => {
  // the steps come first in the page (read first, on top when narrow); the grid puts them on the right when wide
  assert.match(createTsx, /\{c4 \? \(\s*<div className="awtc-side">\s*\{rail\}\s*\{step === 3 && confirmSection \? after : null\}\s*<\/div>\s*\) : \(\s*rail\s*\)\}\s*<div className="awtc-main">/);
  assert.match(createTsx, /\{step === 3 && confirmSection \? confirmSection : null\}/);
  assert.equal(prop(rule(css, `${AGENT} .awtc-layout`), 'grid-template-columns'), 'minmax(0, 1fr) 264px');
  const side = rule(css, `${AGENT} .awtc-side`);
  assert.equal(prop(side, 'grid-column'), '2');
  assert.equal(prop(side, 'grid-row'), '1');
  assert.equal(prop(side, 'position'), 'sticky');
  const main = rule(css, `${AGENT} .awtc-main`);
  assert.equal(prop(main, 'grid-column'), '1');
  assert.equal(prop(main, 'grid-row'), '1');
  assert.equal(prop(rule(css, `${AGENT} .awtc-side > .awtc-rail`), 'position'), 'static');
  // narrow (steps as a row on top): one column, the side box first, "next step" hidden
  for (const [media, shell] of [['@media (max-width: 1100px) {', '\\.aw-shell\\[data-role="agent"\\]'], ['@media (max-width: 1279px) {', '\\.aw-shell\\[data-role="agent"\\]:not\\(\\.aw-collapsed\\)']]) {
    const at = css.indexOf(media, css.indexOf(`${AGENT} .awtc-side`));
    assert.ok(at > 0, media);
    const block = css.slice(at, css.indexOf('\n}\n', at));
    assert.match(block, new RegExp(`${shell} \\.awtc-layout \\{\\s*grid-template-columns: minmax\\(0, 1fr\\);`), media);
    assert.match(block, new RegExp(`${shell} \\.awtc-side, ${shell} \\.awtc-main \\{\\s*grid-column: auto;\\s*grid-row: auto;`), media);
    assert.match(block, new RegExp(`${shell} \\.awtc-side \\{\\s*position: static;`), media);
    assert.match(block, new RegExp(`${shell} \\.awtc-after \\{\\s*display: none;`), media);
  }
  // create lead: its readiness panel already sits right of the form
  assert.equal(prop(rule(read(path.join(web, 'agent-lead-form.css')), '.awlf-layout'), 'grid-template-areas'), '"form panel"');
});

// ---- Tenants /agent/clients (Mos, 8 Dec 2026): C4 urgency colours on the "To do" tiles and rows, C4 badges and chips on
// "All tenants", the tenant page menu like a selected row. Admin opens the same tables: everything new sits behind c4 / AGENT.

const workTsx = read(path.join(web, 'TenantWorkTable.web.tsx'));
const dirTsx = read(path.join(web, 'TenantDirectoryTable.web.tsx'));

test('tenants: renewal is slate like the dashboard; a row reads green when the signed document waits for the agent and red when the lease is past its end', () => {
  assert.equal(intents.tenantWorkIntent('renewal'), 'neutral');
  const row = intents.tenantWorkItemIntent;
  assert.equal(row({ kind: 'slip' }), 'attn');
  assert.equal(row({ kind: 'overdue' }), 'crit');
  assert.equal(row({ kind: 'signing', contract: { status: 'awaiting_signatures' } }), 'prog');
  assert.equal(row({ kind: 'signing', contract: { status: 'awaiting_agent_review' } }), 'done');
  assert.equal(row({ kind: 'renewal', daysLeft: 12 }), 'neutral');
  assert.equal(row({ kind: 'renewal', daysLeft: 0 }), 'neutral');
  assert.equal(row({ kind: 'renewal', daysLeft: -2 }), 'crit');
});

test('tenants: "To do" tiles carry their intent; icon and count colours come from CSS (agent), inline tones stay for admin', () => {
  assert.match(workTsx, /const c4 = useStatusPalette\(\) === "c4";/);
  assert.match(workTsx, /data-intent=\{c4 \? tenantWorkIntent\(k\) : undefined\}/);
  assert.match(workTsx, /<span className="awt-work-icon" style=\{c4 \? undefined : \{ background: tone\.bg \}\} aria-hidden="true">\s*<MobileIcon name=\{WORK_ICON\[k\]\} size=\{18\} color=\{c4 \? "currentColor" : tone\.fg\} \/>/);
  assert.match(workTsx, /<span className="awt-tile-count" style=\{c4 \? undefined : \{ color: disabled \? theme\.textSecondary : tone\.fg \}\}>/);
  // the bar + chip per intent, light and dark; the off tile (overdue, waits for billing) is slate
  for (const [intent, bar] of [['attn', '#d97706'], ['prog', '#2563eb'], ['done', '#16a34a'], ['neutral', '#94a3b8'], ['crit', '#dc2626']]) {
    // review R4: only tiles and work cells (other pages put data-intent on calendar dots)
    const on = (pre, tail = '') => `${pre} .awt-tile[data-intent="${intent}"]${tail}, ${pre} .awt-work[data-intent="${intent}"]${tail}`;
    assert.equal(prop(rule(css, on(AGENT)), '--awt-bar'), bar, intent);
    assert.ok(prop(rule(css, on(AGENT_DARK)), '--awt-bar'), intent);
    assert.ok(prop(rule(css, on(AGENT, ' .awt-work-icon')), 'background'), intent);
    assert.ok(prop(rule(css, on(AGENT_DARK, ' .awt-work-icon')), 'color'), intent);
  }
  assert.equal(prop(rule(css, `${AGENT} .awt-tile`), 'box-shadow'), 'inset 3px 0 0 var(--awt-bar, transparent), var(--aw-card-shadow)');
  assert.equal(prop(rule(css, `${AGENT} .awt-tile:disabled`), '--awt-bar'), '#94a3b8');
  assert.ok(css.indexOf(`${AGENT} .awt-tile:disabled {`) > css.indexOf(`${AGENT_DARK} .awt-tile[data-intent="crit"], `));
  // review R5: in dark mode the off tile uses the dark slate, not a bar brighter than the live ones
  assert.equal(prop(rule(css, `${AGENT_DARK} .awt-tile:disabled`), '--awt-bar'), '#78716c');
  assert.ok(css.indexOf(`${AGENT_DARK} .awt-tile:disabled`) > css.indexOf(`${AGENT} .awt-tile:disabled {`));
  assert.equal(prop(rule(css, `${AGENT} .awt-tile[data-intent] .awt-tile-count`), 'color'), 'var(--aw-ink)');
  // the off tile's chip is slate too (not the red of its intent)
  const offChip = rule(css, `${AGENT} .awt-tile:disabled .awt-work-icon`);
  assert.equal(prop(offChip, 'background'), 'var(--aw-bg)');
  assert.equal(prop(offChip, 'color'), 'var(--aw-muted)');
  assert.ok(css.indexOf(`${AGENT} .awt-tile:disabled .awt-work-icon`) > css.indexOf(`${AGENT_DARK} .awt-tile[data-intent="crit"] .awt-work-icon`));
  assert.equal(prop(rule(css, `${AGENT} .awt-filtered`), 'border-color'), 'var(--aw-primary)');
});

test('tenants: "To do" rows use the C4 badge with the row intent and a bar on the first cell (agent only)', () => {
  assert.match(workTsx, /const intent = tenantWorkItemIntent\(item\);/);
  assert.match(workTsx, /c4 \? \(\s*<span className="awt-work" data-intent=\{intent\}>[\s\S]{0,300}<StatusBadge label=\{pill\(item\)\} intent=\{intent\} \/>/);
  assert.match(workTsx, /<MobileStatusPill label=\{pill\(item\)\} tone=\{tone\} \/>/);
  assert.equal(prop(rule(css, `${AGENT} .awu-table tr:has(.awt-work[data-intent]) td:first-child`), 'box-shadow'), 'inset 3px 0 0 var(--awt-bar)');
  assert.equal(prop(rule(css, `${AGENT} .awu-table tr:has(.awt-work[data-intent="attn"])`), '--awt-bar'), '#d97706');
});

test('tenants: "All tenants" uses C4 badges and chips for the agent; admin keeps the app pill and chip', () => {
  assert.match(dirTsx, /const c4 = useStatusPalette\(\) === "c4";/);
  assert.match(dirTsx, /c4 \? <StatusBadge label=\{pill\.label\} intent=\{pill\.intent\} \/> : <MobileStatusPill label=\{pill\.label\} tone=\{pill\.tone\} \/>/);
  for (const [kind, intent] of [['slip', 'attn'], ['active', 'done'], ['ended', 'neutral']]) {
    assert.match(dirTsx, new RegExp(`kind === "${kind}"\\) return \\{[^}]*intent: "${intent}" \\}`), kind);
  }
  assert.match(dirTsx, /tone: WORK_TONE\.signing, intent: signed \? "done" : "prog" \}/);
  // review R2: past the lease end the tenant is red here too, like its "To do" row
  assert.match(dirTsx, /tone: WORK_TONE\.renewal, intent: days < 0 \? "crit" : "neutral" \}/);
  assert.match(dirTsx, /c4 \? \(\s*<StatusFilterChip[\s\S]{0,300}intent=\{FILTER_INTENT\[item\.key\]\}/);
  assert.match(dirTsx, /const FILTER_INTENT: Record<TenantDirectoryFilter, StatusIntent> = \{ all: "neutral", signing: "prog", active: "done" \};/);
});

test('tenant page: the open section in the side menu is a selected row (grey + yellow bar), also on hover', () => {
  const cur = rule(css, `${AGENT} .awt-detail-link.is-current, ${AGENT} .awt-detail-link.is-current:hover:not(:disabled)`);
  assert.equal(prop(cur, 'background'), 'var(--aw-row-selected)');
  assert.equal(prop(cur, 'box-shadow'), 'inset 3px 0 0 #f8b615');
  assert.equal(prop(cur, 'color'), 'var(--aw-ink)');
  assert.ok(css.indexOf('.awt-detail-link.is-current, ') > css.indexOf(`${AGENT} .awt-detail-link:hover:not(:disabled) {`));
});

// ---- Calendar /agent/calendar and settings /agent/settings (Mos, 9 Dec 2026): CSS only, agent only.
// self_owner opens the same calendar and every role opens the same settings: all rules sit under AGENT.

test('calendar: today is an emerald number, the picked day a selected cell (grey + yellow ring), the mini picker picks in emerald', () => {
  // the agenda's today circle matches the month grid
  const today = rule(css, `${AGENT} .awc-cell.is-today .awc-num, ${AGENT} .awc-ag.is-today .awc-ag-num`);
  assert.equal(prop(today, 'background'), 'var(--aw-primary)');
  assert.equal(prop(today, 'color'), 'var(--aw-on-primary)');
  const cell = rule(css, `${AGENT} .awc-cell.is-selected`);
  assert.equal(prop(cell, 'background'), 'var(--aw-row-selected)');
  assert.equal(prop(cell, 'box-shadow'), 'inset 0 0 0 2px #f8b615');
  assert.equal(prop(rule(css, `${AGENT} .awc-mini-day.is-today`), 'box-shadow'), 'inset 0 0 0 2px var(--aw-primary)');
  const mini = rule(css, `${AGENT} .awc-mini-day.is-selected`);
  assert.equal(prop(mini, 'background'), 'var(--aw-primary)');
  assert.equal(prop(mini, 'color'), 'var(--aw-on-primary)');
  assert.equal(prop(mini, 'box-shadow'), 'none');
  // picked wins over today (same specificity, later rule)
  assert.ok(css.indexOf(`${AGENT} .awc-mini-day.is-selected`) > css.indexOf(`${AGENT} .awc-mini-day.is-today`));
  // review R4: a picked day from the next / last month is not faded on emerald
  assert.equal(prop(rule(css, `${AGENT} .awc-mini-day.is-selected.is-out`), 'opacity'), '1');
});

test('calendar: month chips take the badge colours (scheduled ink, done green, past the time amber), light and dark', () => {
  // review R3: read the colours from the rules, so a later edit cannot slip below AA unnoticed
  for (const [state, bg] of [['scheduled', '#211e1e'], ['done', '#dcfce7'], ['overdue', '#fef3c7']]) {
    const chip = rule(css, `${AGENT} .awc-chip.is-${state}`);
    assert.equal(prop(chip, 'background'), bg, state);
    assert.ok(contrast(prop(chip, 'color'), prop(chip, 'background')) >= 4.5, state);
  }
  // dark chips are see-through: measure them over the picked cell (#3a3535), the darkest place they sit
  const over = (rgba, base) => {
    const [r, g, b, a] = rgba.match(/[\d.]+/g).map(Number);
    const mix = (c, i) => Math.round(c * a + parseInt(base.slice(1 + i * 2, 3 + i * 2), 16) * (1 - a));
    return '#' + [r, g, b].map((c, i) => mix(c, i).toString(16).padStart(2, '0')).join('');
  };
  const darkDone = rule(css, `${AGENT_DARK} .awc-chip.is-done`);
  assert.equal(prop(darkDone, 'color'), '#86efac');
  assert.ok(contrast(prop(darkDone, 'color'), over(prop(darkDone, 'background'), '#3a3535')) >= 4.5);
  const darkLate = rule(css, `${AGENT_DARK} .awc-chip.is-overdue`);
  assert.equal(prop(darkLate, 'color'), '#fcd34d');
  assert.ok(contrast(prop(darkLate, 'color'), over(prop(darkLate, 'background'), '#3a3535')) >= 4.5);
  assert.equal(prop(rule(css, `${AGENT_DARK} .awc-chip.is-scheduled`), 'color'), '#ffffff');
  assert.equal(prop(rule(css, `${AGENT} .awc-more`), 'color'), 'var(--aw-link)');
});

test('calendar: search, view switch and status checkboxes look like the Listing controls', () => {
  const field = rule(css, `${AGENT} .awc-search`);
  assert.equal(prop(field, 'border-color'), 'var(--aw-field-line)');
  assert.equal(prop(field, 'background'), 'var(--aw-field-bg)');
  const focus = rule(css, `${AGENT} .awc-search:focus-within`);
  assert.equal(prop(focus, 'border-color'), 'var(--aw-primary)');
  assert.equal(prop(focus, 'box-shadow'), '0 0 0 3px var(--aw-focus-ring)');
  const on = rule(css, `${AGENT} .awc-view-btn.is-active`);
  assert.equal(prop(on, 'background'), 'var(--aw-primary)');
  assert.equal(prop(on, 'color'), 'var(--aw-on-primary)');
  const box = rule(css, `${AGENT} .awc-check input:checked`);
  assert.equal(prop(box, 'background-color'), 'var(--aw-primary)');
  assert.equal(prop(box, 'border-color'), 'var(--aw-primary)');
  // dark: the base rule draws a dark tick for the ink box; on emerald the tick stays white
  assert.match(prop(rule(css, `${AGENT_DARK} .awc-check input:checked`), 'background-image') || '', /stroke='%23ffffff'/);
});

test('settings: the chosen language / theme and the role in use take the role colour; profile fields like the other forms', () => {
  const choice = rule(css, `${AGENT} .aw-settings-choice.is-current`);
  assert.equal(prop(choice, 'border-color'), 'var(--aw-primary)');
  assert.equal(prop(choice, 'box-shadow'), '0 0 0 1px var(--aw-primary)');
  assert.equal(prop(choice, 'background'), 'var(--aw-primary-soft)');
  const radio = rule(css, `${AGENT} .aw-settings-choice.is-current .aw-settings-radio`);
  assert.equal(prop(radio, 'border-color'), 'var(--aw-primary)');
  assert.equal(prop(radio, 'background'), 'var(--aw-primary)');
  // review R1: the tick takes the radio's text colour: ink for other roles (as before), white on the agent's emerald
  const shellTsx = read(path.join(web, 'AgentWorkspace.web.tsx'));
  assert.equal((shellTsx.match(/<span className="aw-settings-radio" aria-hidden="true">\s*\{current \? <MobileIcon name="check" size=\{12\} color="currentColor" weight="bold" \/> : null\}/g) || []).length, 2);
  assert.doesNotMatch(shellTsx, /size=\{12\} color="#211E1E" weight="bold"/);
  assert.equal(prop(rule(read(path.join(web, 'agent-workspace.css')), '.aw-settings-radio'), 'color'), '#211e1e');
  assert.equal(prop(radio, 'color'), 'var(--aw-on-primary)');
  assert.ok(contrast('#ffffff', '#065f46') >= 4.5);
  assert.equal(prop(rule(css, `${AGENT} .aw-settings-role-row.is-current`), 'background'), 'var(--aw-primary-soft)');
  const field = rule(css, `${AGENT} .aw-settings .aw-profile-form input:not(.aw-photo-file)`);
  assert.equal(prop(field, 'border-color'), 'var(--aw-field-line)');
  const focus = rule(css, `${AGENT} .aw-settings .aw-profile-form input:not(.aw-photo-file):focus-visible`);
  assert.equal(prop(focus, 'border-color'), 'var(--aw-primary)');
  assert.equal(prop(focus, 'box-shadow'), '0 0 0 3px var(--aw-focus-ring)');
  assert.equal(prop(focus, 'outline'), '2px solid transparent');
  // review R5: the read-only email looks read-only (grey), not like a field to type in
  assert.equal(prop(rule(css, `${AGENT} .aw-settings .aw-profile-form input.is-readonly`), 'background'), 'var(--aw-bg)');
  // the open tab keeps the yellow underline: it says where you are, like the left menu
  assert.equal(rule(css, `${AGENT} .aw-settings-tab.is-current`), null);
});

// ---- Create / edit lead /agent/leads/new (Mos, 9 Dec 2026): the readiness panel and the form frame, CSS only.
// The form itself is the app's CreateLeadForm (shared with the phone app, code freeze): unchanged.

test('lead form: the form frame and the readiness panel are C4 cards', () => {
  const cardRule = rule(css, `${AGENT} .awlf-panel, ${AGENT} .awlf-form`);
  assert.equal(prop(cardRule, 'border'), '1px solid var(--aw-card-line)');
  assert.equal(prop(cardRule, 'border-radius'), '12px');
  assert.equal(prop(cardRule, 'box-shadow'), 'var(--aw-card-shadow)');
});

test('lead form: missing is amber, done is an emerald tick, the open tab\'s item is a selected row', () => {
  const icon = rule(css, `${AGENT} .awlf-panel-icon`);
  assert.equal(prop(icon, 'background'), '#fef3c7');
  assert.equal(prop(icon, 'color'), '#92400e');
  // ready keeps the green it had (light: the .is-ready rule is more specific)
  assert.equal(prop(rule(css, `${AGENT} .awlf-panel-icon.is-ready`), 'background'), 'var(--aw-success-soft)');
  assert.equal(prop(rule(css, `${AGENT} .awlf-item`), 'color'), 'var(--aw-ink)');
  // review R1: amber-700 keeps 3:1 on the grey of the selected row too
  const mark = prop(rule(css, `${AGENT} .awlf-mark`), 'border-color');
  assert.equal(mark, '#b45309');
  assert.ok(contrast(mark, '#f1f5f9') >= 3 && contrast(mark, '#ffffff') >= 3);
  assert.ok(contrast('#ffffff', '#065f46') >= 4.5 && contrast('#ffffff', '#0f7a57') >= 4.5);
  const done = rule(css, `${AGENT} .awlf-item.is-done .awlf-mark`);
  assert.equal(prop(done, 'background'), 'var(--aw-primary)');
  assert.equal(prop(done, 'color'), 'var(--aw-on-primary)');
  const cur = rule(css, `${AGENT} .awlf-item.is-current, ${AGENT} .awlf-item.is-current:hover`);
  assert.equal(prop(cur, 'background'), 'var(--aw-row-selected)');
  assert.equal(prop(cur, 'box-shadow'), 'inset 3px 0 0 #f8b615');
  // dark
  assert.equal(prop(rule(css, `${AGENT_DARK} .awlf-panel-icon`), 'color'), '#fcd34d');
  assert.equal(prop(rule(css, `${AGENT_DARK} .awlf-mark`), 'border-color'), '#fbbf24');
  // review R3/R4: dark ready is the C4 green (same specificity as the dark amber rule, so it must come later)
  assert.equal(prop(rule(css, `${AGENT_DARK} .awlf-panel-icon.is-ready`), 'color'), '#86efac');
  assert.ok(css.indexOf(`${AGENT_DARK} .awlf-panel-icon.is-ready`) > css.indexOf(`${AGENT_DARK} .awlf-panel-icon {`));
  // review R5: hovering another item is lighter than the selected grey
  assert.equal(prop(rule(css, `${AGENT} .awlf-item:not(.is-current):hover`), 'background'), 'var(--aw-btn-hover)');
});

test('lead form: the show / hide button (under 1280) is a C4 secondary button; focus rings in the role colour', () => {
  const btn = rule(css, `${AGENT} .awlf-toggle`);
  assert.equal(prop(btn, 'border-color'), 'var(--aw-btn-line)');
  assert.equal(prop(btn, 'background'), 'var(--aw-btn-bg)');
  assert.equal(prop(btn, 'box-shadow'), 'var(--aw-btn-shadow)');
  assert.equal(prop(btn, 'display'), null);
  assert.equal(prop(rule(css, `${AGENT} .awlf-toggle:focus-visible, ${AGENT} .awlf-item:focus-visible`), 'outline-color'), 'var(--aw-link)');
});

// ---- Side boxes by job (Mos, 9 Dec 2026, rule ข): boxes that take you somewhere (steps, page menu, day picker) on the
// left; boxes that sum up what you are looking at (price, lead card, checklist, next step, the day's viewings) on the right.

test('rule ข: view pages keep their sides (page menu left; price right); create pages are all right (test above)', () => {
  // other roles still see the create tenant steps on the left (base layout); the agent rule moves them (test above)
  assert.equal(prop(rule(read(path.join(web, 'agent-tenant-create.css')), '.awtc-layout'), 'grid-template-columns'), '264px minmax(0, 1fr)');
  assert.equal(prop(rule(read(path.join(web, 'agent-tenants.css')), '.awt-detail'), 'grid-template-columns'), '260px minmax(0, 1fr)');
  // room page: the price box is the base layout's second column; no agent rule moves it
  const roomCss = read(path.join(__dirname, '../../../packages/feature-listing/src/components/agent-room-desktop.css'));
  assert.equal(prop(rule(roomCss, '.ard-detail-grid'), 'grid-template-columns'), 'minmax(0, 1fr) 340px');
  assert.doesNotMatch(css, /\.ard-detail-grid|\.ard-sidebar/);
});

test('rule ข: the lead card (summary) moves to the right; matched rooms (the work) take the left', () => {
  assert.equal(prop(rule(css, `${AGENT} .awl-detail`), 'grid-template-columns'), 'minmax(0, 1fr) minmax(320px, 400px)');
  const card = rule(css, `${AGENT} .awl-detail > .awl-detail-main`);
  assert.equal(prop(card, 'grid-column'), '2');
  assert.equal(prop(card, 'grid-row'), '1');
  const rooms = rule(css, `${AGENT} .awl-detail > .awl-detail-rooms`);
  assert.equal(prop(rooms, 'grid-column'), '1');
  assert.equal(prop(rooms, 'grid-row'), '1');
  assert.match(css, /@media \(max-width: 1100px\) \{\s*\.aw-shell\[data-role="agent"\] \.awl-detail \{\s*grid-template-columns: minmax\(0, 1fr\) minmax\(280px, 340px\);/);
  // the column names come from LeadDetailColumn side="main" | "rooms"
  const body = read(path.join(__dirname, 'AgentLeadDetailBody.tsx'));
  assert.match(body, /<LeadDetailColumn web=\{webColumns\} side="main">/);
  assert.match(body, /<LeadDetailColumn web=\{webColumns\} side="rooms">/);
});

test('rule ข: the calendar gets three columns when the month keeps ~700px: from 1600px, or from 1440px with the menu folded', () => {
  // review R1: at 1440 with the menu open the month dropped to ~540px and the chips lost the room names
  const A = '\\.aw-shell\\[data-role="agent"\\]';
  for (const [media, shell] of [['@media (min-width: 1600px) {', A], ['@media (min-width: 1440px) {', `${A}\\.aw-collapsed`]]) {
    const at = css.indexOf(media);
    assert.ok(at > css.indexOf('/* ===== Design C4'), media);
    const block = css.slice(at, css.indexOf('\n}\n', at));
    assert.match(block, new RegExp(`${shell} \\.awc-layout \\{\\s*grid-template-columns: 260px minmax\\(0, 1fr\\) 280px;\\s*grid-template-areas: "picker main day" "status main day";\\s*grid-template-rows: auto 1fr;`), media);
    assert.match(block, new RegExp(`${shell} \\.awc-side \\{\\s*display: contents;`), media);
    for (const [hook, area] of [['\\[data-testid="calendar\\.picker"\\]', 'picker'], ['\\[data-testid="calendar\\.status"\\]', 'status'], ['\\[data-testid="calendar\\.dayList"\\]', 'day'], ['\\.awc-main', 'main']]) {
      assert.match(block, new RegExp(`${shell} ${hook} \\{\\s*grid-area: ${area};`), `${media} ${area}`);
    }
  }
  // no later agent rule re-lays the calendar
  assert.equal(css.lastIndexOf('.awc-layout {'), css.indexOf('.awc-layout {', css.indexOf('@media (min-width: 1440px) {')));
  const cal = read(path.join(web, 'AgentCalendarPage.web.tsx'));
  for (const id of ['calendar.picker', 'calendar.status', 'calendar.dayList']) assert.match(cal, new RegExp(`data-testid="${id.replace('.', '\\.')}"`));
});

// ---- Room detail window (Mos 9 Dec 2026): the window sits outside the shell's <main>, so it needs its own role ----
test('room detail: the window carries the agent role when the C4 palette is on, so C4 applies inside it', () => {
  const modal = read(path.join(__dirname, 'AgentRoomDetailModal.web.tsx'));
  assert.match(modal, /import \{ useStatusPalette \} from "\.\/agent-web\/ui\/StatusPalette";/);
  assert.match(modal, /const c4 = useStatusPalette\(\) === "c4";/);
  assert.match(modal, /className="aw-shell ard-dialog"\s*data-role=\{c4 && !sharePreviewing \? "agent" : undefined\}/);
});

test('room detail C4: cards lift, the chosen contract and the share progress use the role green, position marks stay yellow', () => {
  const card = rule(css, `${AGENT} .ard-card`);
  assert.equal(prop(card, 'border'), '1px solid var(--aw-card-line)');
  assert.equal(prop(card, 'box-shadow'), 'var(--aw-card-shadow)');
  const chosen = rule(css, `${AGENT} .ard-contracts button[aria-pressed="true"]`);
  assert.equal(prop(chosen, 'border-color'), 'var(--aw-primary)');
  assert.equal(prop(chosen, 'background'), 'var(--aw-primary-soft)');
  const tick = rule(css, `${AGENT} .ard-contracts button[aria-pressed="true"] .ard-contract-check`);
  assert.equal(prop(tick, 'background'), 'var(--aw-primary)');
  assert.equal(prop(tick, 'border-color'), 'var(--aw-primary)');
  assert.equal(prop(tick, 'color'), 'var(--aw-on-primary)');
  assert.equal(prop(rule(css, `${AGENT} .ard-share-readiness progress::-webkit-progress-value`), 'background'), 'var(--aw-primary)');
  assert.equal(prop(rule(css, `${AGENT} .ard-share-readiness progress::-moz-progress-bar`), 'background'), 'var(--aw-primary)');
  assert.equal(prop(rule(css, `${AGENT} .ard-share-readiness button`), 'color'), 'var(--aw-link)');
  assert.equal(prop(rule(css, `${AGENT} .ard-loading-indicator`), 'border-top-color'), 'var(--aw-primary)');
  // dark mode: the frozen body sets a gold pick (.ard-dialog[data-theme="dark"] …); the agent rule must outrank it
  const darkChosen = rule(css, `${AGENT_DARK} .ard-contracts button[aria-pressed="true"], ${AGENT_DARK} .ard-nearby-filters > button[aria-pressed="true"]`);
  assert.equal(prop(darkChosen, 'background'), 'var(--aw-primary-soft)');
  assert.equal(prop(darkChosen, 'color'), 'var(--aw-ink)');
  // the nearby-places filter that is on is a user choice too
  const near = rule(css, `${AGENT} .ard-nearby-filters > button[aria-pressed="true"]`);
  assert.equal(prop(near, 'border-color'), 'var(--aw-primary)');
  assert.equal(prop(near, 'background'), 'var(--aw-primary-soft)');
  assert.equal(prop(near, 'color'), 'var(--aw-ink)');
  // the title bar and the section tabs are position marks: no agent override, they stay CI yellow
  assert.equal(rule(css, `${AGENT} .ard-header-title`), null);
  assert.equal(rule(css, `${AGENT} .ard-section-nav button:hover`), null);
  // all of it after the C4 marker
  assert.ok(css.indexOf(`${AGENT} .ard-card`) > css.indexOf('/* ===== Design C4'));
});
