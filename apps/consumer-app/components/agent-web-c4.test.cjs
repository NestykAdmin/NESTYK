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
  assert.equal(prop(rule(css, `${AGENT} .awt-tile.is-selected`), 'border-color'), '#f8b615');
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

test('dashboard header: one primary (add room, emerald) and a raised secondary new lead; icons follow the text colour', () => {
  const start = overviewTsx.indexOf('className="aov-quick-actions"');
  const quick = overviewTsx.slice(start, overviewTsx.indexOf('</header>', start));
  assert.equal((quick.match(/className="aw-button aw-button-primary"/g) || []).length, 1);
  assert.equal((quick.match(/className="aw-button aw-button-secondary"/g) || []).length, 1);
  assert.doesNotMatch(quick, /aw-button-ink/);
  assert.equal((quick.match(/color="currentColor"/g) || []).length, 2);
  assert.doesNotMatch(overviewCss, /aw-button-ink/);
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
