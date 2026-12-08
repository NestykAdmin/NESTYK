// D2 (AC-2.1 to 2.4, round 1, Aof 22 Oct 2026): the agent's offer inside the booking sheet, and the landlord's list.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { i18nMock, contractsTh, fillTemplate } = require('./test-i18n.cjs');
const { localizedError } = (() => { const m = { exports: {} }; new Function('require', 'module', 'exports', ts.transpileModule(fs.readFileSync(path.join(__dirname, '../../../packages/i18n/src/error-message.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(require, m, m.exports); return m.exports; })();
const load = (file, requireFn) => { const m = { exports: {} }; new Function('require', 'module', 'exports', ts.transpileModule(fs.readFileSync(path.join(__dirname, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText)(requireFn, m, m.exports); return m.exports; };
const rules = load('../lib/deal-offer.ts', require);
const oc = contractsTh.offer;
const nodes = (node) => (!node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)]);
const label = (n) => [].concat(n.props.children).flat().join('');

const offer = (patch = {}) => ({
  id: 5, leadId: 7, leadName: 'Lead A', rentRoomId: 42, roomLabel: 'Aria · ห้อง 1201', status: 'draft', revision: 2, monthlyRent: '15000',
  termMonths: 12, startDate: '2026-11-01', endDate: '2027-10-31', depositAmount: '30000', reservationAmount: '15000', contractDate: '2026-10-25',
  rentDueDay: 1, graceDay: 5, lateFeePerDay: '200', renewalNoticeDays: 30, coBroke: false, coBrokeAgentName: null, sentAt: null,
  confirmedAt: null, confirmationChannel: null, confirmationMethod: null, confirmationNote: null, confirmedByName: null, landlordInApp: true, closedAt: null, ...patch,
});

/** Renders a component with stand-in hooks, so effects and api calls can be driven step by step. */
function harness(file, exportName, props, api) {
  const states = [], refs = [], effectDeps = [], effects = [], callbacks = [];
  let stateIndex = 0, refIndex = 0, effectIndex = 0, callbackIndex = 0;
  const hooked = { ...React,
    useRef: (initial) => (refs[refIndex++] ??= { current: initial }),
    useState: (initial) => { const i = stateIndex++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial; return [states[i], (next) => { states[i] = typeof next === 'function' ? next(states[i]) : next; }]; },
    useCallback: (fn, deps) => { const i = callbackIndex++, old = callbacks[i]; if (!old || deps.some((v, j) => v !== old.deps[j])) callbacks[i] = { fn, deps }; return callbacks[i].fn; },
    useEffect: (fn, deps) => { const i = effectIndex++, old = effectDeps[i]; if (!old || deps.some((v, j) => v !== old[j])) { effectDeps[i] = deps; effects.push(fn); } },
  };
  const deps = {
    react: hooked,
    'react-native': { View: 'section', Text: 'span', ActivityIndicator: 'progress' },
    // Desktop two-column terms (Jom 1 Dec 2026): host stand-ins; the phone layout is the same fields in order.
    './DesktopFieldGrid': { DesktopFieldGrid: 'field-grid', DesktopGridField: 'grid-field' },
    '@nestyk/ui/native': { tokens: { colors: { brand: { 500: '#ff0' }, danger: '#c00' }, typography: { native: {} } }, useMobileTheme: () => ({ theme: {} }), MobileButton: 'button', MobileInput: 'input' },
    '@nestyk/i18n': { ...i18nMock({ common: { errorGeneric: 'เกิดข้อผิดพลาด' } }), localizedError },
    '@nestyk/feature-listing': { MoveInDateField: 'date-picker' },
    '../lib/bill-format': load('../lib/bill-format.ts', require),
    '../lib/deal-offer': rules,
    '../lib/deal-offers-api': api,
  };
  const requireFn = (id) => {
    if (id === './DealOfferSection') return section;
    if (!(id in deps)) throw new Error(`Unexpected dependency: ${id}`);
    return deps[id];
  };
  const section = file === 'DealOfferSection.tsx' ? null : load('DealOfferSection.tsx', requireFn);
  const mod = load(file, requireFn);
  const render = () => { stateIndex = refIndex = effectIndex = callbackIndex = 0; const tree = mod[exportName](props); effects.splice(0).forEach((fn) => fn()); return tree; };
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const settle = async () => { render(); for (let i = 0; i < 4; i++) await tick(); return expand(render()); };
  // Summary components are rendered too, so their lines can be found.
  const expand = (tree) => [...nodes(tree), ...nodes(tree).filter((n) => typeof n.type === 'function').flatMap((n) => nodes(n.type(n.props)))];
  return { render, tick, settle, expand };
}
function agent(offers, overrides = {}, props = {}) {
  const calls = [], confirmed = [], revised = [], defaultCalls = [];
  const api = {
    listLeadDealOffers: async (leadId) => { calls.push(['list', leadId]); return typeof offers === 'function' ? offers() : offers; },
    // QA 14 items 5-6: the first values of a new offer; none unless a test gives them.
    getDealOfferDefaults: async (leadId, roomId) => { defaultCalls.push([leadId, roomId]); return overrides.defaults ? overrides.defaults() : null; },
    createDealOffer: async (body) => { calls.push(['create', body]); return overrides.create?.(body) ?? offer({ revision: 1 }); },
    updateDealOffer: async (id, body) => { calls.push(['update', id, body]); return overrides.update?.(body) ?? offer({ revision: 3 }); },
    sendDealOffer: async (id, revision) => { calls.push(['send', id, revision]); if (overrides.send) return overrides.send(); return offer({ status: 'awaiting_landlord', revision }); },
    recordDealOfferConfirmation: async (id, body) => { calls.push(['record', id, body]); return offer({ status: 'confirmed', confirmationChannel: 'agent_recorded', confirmationMethod: body.method, confirmationNote: body.note }); },
    cancelDealOffer: async (id, revision) => { calls.push(['cancel', id, revision]); return offer({ status: 'cancelled', revision }); },
    reviseDealOffer: async (id, body) => { calls.push(['revise', id, body]); if (overrides.revise) return overrides.revise(body); return offer({ status: 'confirmed', revision: body.revision + 1, monthlyRent: body.monthlyRent, confirmationChannel: 'app' }); },
  };
  const h = harness('DealOfferSection.tsx', 'DealOfferSection',
    { leadId: 7, roomId: 42, onConfirmedChange: (value) => confirmed.push(value), onRevised: (value) => revised.push(value), ...props }, api);
  return { ...h, calls, confirmed, revised, defaultCalls };
}
const buttons = (tree) => tree.filter((n) => n.type === 'button');
const button = (tree, text) => buttons(tree).find((n) => label(n) === text);
const input = (tree, key) => tree.find((n) => ['input', 'date-picker'].includes(n.type) && n.props.label === oc.fields[key]);
const setInput = (tree, key, value) => {
  const field = input(tree, key);
  (field.props.onChange ?? field.props.onChangeText)(value);
};
const texts = (tree) => tree.filter((n) => n.type === 'span').map(label);

test('no offer yet: the agent fills in the terms; the form checks them before creating it for this lead and room', async () => {
  const h = agent([offer({ rentRoomId: 99 }), offer({ status: 'cancelled' })]);
  let tree = await h.settle();
  assert.deepEqual(h.calls, [['list', 7]]);
  assert.equal(h.confirmed.at(-1), false);
  assert.equal(input(tree, 'startDate').type, 'date-picker');
  assert.equal(input(tree, 'contractDate').type, 'date-picker');
  assert.ok(texts(tree).includes(oc.intro));
  assert.deepEqual(buttons(tree).map(label), [oc.yes, oc.no, oc.save], 'no send, record or cancel before saving');
  button(tree, oc.save).props.onPress();
  tree = h.expand(h.render());
  assert.equal(input(tree, 'monthlyRent').props.error, oc.issues.required);
  assert.equal(h.calls.length, 1, 'nothing sent with issues');
  for (const [key, value] of Object.entries({ monthlyRent: '15000', startDate: '2026-11-01', depositAmount: '30000', contractDate: '2026-10-25', rentDueDay: '1' }))
    setInput(h.expand(h.render()), key, value);
  tree = h.expand(h.render());
  assert.equal(input(tree, 'monthlyRent').props.error, undefined, 'typing clears the message');
  assert.ok(texts(tree).includes(fillTemplate(oc.reservationAmount, { amount: '15000' })), 'the reservation is 1 month of rent');
  button(tree, oc.yes).props.onPress();
  tree = h.expand(h.render());
  assert.ok(input(tree, 'coBrokeAgentName'), 'another agent asks for the name');
  button(tree, oc.save).props.onPress();
  assert.equal(h.expand(h.render()).find((n) => n.type === 'input' && n.props.label === oc.fields.coBrokeAgentName).props.error, oc.issues.coBrokeName);
  input(h.expand(h.render()), 'coBrokeAgentName').props.onChangeText('Other Agent');
  button(h.expand(h.render()), oc.save).props.onPress();
  await h.tick(); await h.tick();
  assert.deepEqual(h.calls[1], ['create', { monthlyRent: '15000', termMonths: 12, startDate: '2026-11-01', depositAmount: '30000', contractDate: '2026-10-25',
    rentDueDay: 1, graceDay: null, lateFeePerDay: null, renewalNoticeDays: null, coBroke: true, coBrokeAgentName: 'Other Agent', leadId: 7, rentRoomId: 42 }]);
});

// QA 14 items 5-6 (Dec 2026): a new offer on the booking sheet starts from the room's rent, the deposit and the
// lead's move-in; the form stays blank when they fail, and an open offer or the contract screen does not ask.
test('no offer yet: the form starts from the defaults for this lead and room; a failed read leaves it blank', async () => {
  const defaults = { monthlyRent: '10000', termMonths: '12', startDate: '2027-03-15', depositAmount: '20000', contractDate: '2026-12-08', rentDueDay: '15' };
  let h = agent([], { defaults: () => defaults });
  let tree = await h.settle();
  assert.deepEqual(h.defaultCalls, [[7, 42]]);
  for (const [key, value] of Object.entries(defaults)) assert.equal(input(tree, key).props.value, value, key);
  h = agent([], { defaults: () => Promise.reject(new Error('offline')) });
  tree = await h.settle();
  assert.equal(input(tree, 'monthlyRent').props.value, '');
  assert.ok(texts(tree).includes(oc.intro), 'no error for missing defaults');
  h = agent([offer()], { defaults: () => defaults });
  await h.settle();
  assert.deepEqual(h.defaultCalls, [], 'an open offer shows its own terms');
  h = agent([], { defaults: () => defaults }, { mode: 'deal' });
  await h.settle();
  assert.deepEqual(h.defaultCalls, [], 'the contract screen does not ask');
});

test('a saved draft: send it to the landlord or record the confirmation, but save edits first; the revision goes with each step', async () => {
  const h = agent([offer()]);
  let tree = await h.settle();
  assert.equal(h.confirmed.at(-1), false, 'a draft does not allow booking');
  assert.equal(button(tree, oc.save).props.disabled, true, 'nothing to save');
  assert.ok(button(tree, oc.send) && button(tree, oc.record) && button(tree, oc.cancel));
  input(tree, 'monthlyRent').props.onChangeText('16000');
  tree = h.expand(h.render());
  assert.ok(texts(tree).includes(oc.unsaved));
  assert.deepEqual([button(tree, oc.save).props.disabled, button(tree, oc.send).props.disabled, button(tree, oc.record).props.disabled], [false, true, true]);
  button(tree, oc.save).props.onPress();
  await h.tick(); await h.tick();
  assert.deepEqual(h.calls[1], ['update', 5, { ...rules.dealOfferBody({ ...rules.dealOfferForm(offer()), monthlyRent: '16000' }), revision: 2 }]);
  tree = h.expand(h.render());
  button(tree, oc.send).props.onPress();
  await h.tick(); await h.tick();
  assert.deepEqual(h.calls[2], ['send', 5, 3]);
  tree = h.expand(h.render());
  assert.equal(h.confirmed.at(-1), false, 'waiting for the landlord does not allow booking');
  assert.ok(texts(tree).includes(oc.sentHint));
  assert.equal(button(tree, oc.send), undefined, 'sent once');
  // Recording: a note is required.
  button(tree, oc.record).props.onPress();
  tree = h.expand(h.render());
  button(tree, oc.methods.line).props.onPress();
  button(h.expand(h.render()), oc.recordConfirm).props.onPress();
  tree = h.expand(h.render());
  assert.equal(tree.find((n) => n.type === 'input' && n.props.label === oc.recordNote).props.error, oc.recordNoteRequired);
  assert.equal(h.calls.length, 3);
  tree.find((n) => n.type === 'input' && n.props.label === oc.recordNote).props.onChangeText('  said yes on LINE  ');
  button(h.expand(h.render()), oc.recordConfirm).props.onPress();
  await h.tick(); await h.tick();
  assert.deepEqual(h.calls[3], ['record', 5, { revision: 3, method: 'line', note: 'said yes on LINE' }]);
  tree = h.expand(h.render());
  assert.equal(h.confirmed.at(-1), true, 'the sheet may now book');
  assert.ok(texts(tree).includes(fillTemplate(oc.confirmedRecorded, { method: oc.methods.line, note: 'said yes on LINE' })));
});

test('a landlord without an app account: no send button, and the agent is told to record the confirmation', async () => {
  const tree = await agent([offer({ landlordInApp: false })]).settle();
  assert.equal(button(tree, oc.send), undefined);
  assert.ok(texts(tree).includes(oc.noLandlordApp));
  assert.ok(button(tree, oc.record));
});

test('a confirmed offer shows its terms and how it was confirmed; it is changed with "change offer" or cancelled before booking', async () => {
  const h = agent([offer({ status: 'confirmed', confirmationChannel: 'app', coBroke: true, coBrokeAgentName: 'Other Agent', graceDay: null })]);
  let tree = await h.settle();
  assert.equal(h.confirmed.at(-1), true);
  assert.equal(tree.filter((n) => n.type === 'input').length, 0);
  const lines = texts(tree);
  const sc = oc.summary;
  for (const line of [`${sc.rent}: 15,000 ฿`, `${sc.term}: ${fillTemplate(sc.termValue, { months: '12', from: '1 พ.ย. 2026', to: '31 ต.ค. 2027' })}`, `${sc.reservation}: 15,000 ฿`,
    `${sc.grace}: ${sc.none}`, `${sc.coBroke}: Other Agent`, oc.confirmedInApp, oc.locked]) assert.ok(lines.includes(line), line);
  assert.deepEqual(buttons(tree).map(label), [oc.revise.open, oc.cancel]);
  button(tree, oc.cancel).props.onPress();
  await h.tick(); await h.tick();
  assert.deepEqual(h.calls[1], ['cancel', 5, 2]);
  tree = h.expand(h.render());
  assert.equal(h.confirmed.at(-1), false, 'cancelled: booking waits again');
  assert.ok(input(tree, 'monthlyRent'), 'a new offer starts');
});

test('a refused step shows why and reads the offer again (e.g. the landlord confirmed meanwhile)', async () => {
  let list = [offer()];
  const h = agent(() => list, { send: () => { throw Object.assign(new Error('ข้อเสนอถูกแก้ไขแล้ว กรุณาเปิดใหม่ก่อนดำเนินการ'), { status: 409 }); } });
  let tree = await h.settle();
  list = [offer({ status: 'confirmed', confirmationChannel: 'app' })];
  button(tree, oc.send).props.onPress();
  for (let i = 0; i < 4; i++) await h.tick();
  tree = h.expand(h.render());
  assert.deepEqual(h.calls.map((c) => c[0]), ['list', 'send', 'list']);
  assert.ok(tree.some((n) => n.type === 'span' && n.props.accessibilityRole === 'alert' && label(n) === 'ข้อเสนอถูกแก้ไขแล้ว กรุณาเปิดใหม่ก่อนดำเนินการ'));
  assert.ok(texts(tree).includes(oc.confirmedInApp), 'the offer read again is shown');
  assert.equal(h.confirmed.at(-1), true);
});

function landlord(list, failConfirm = false) {
  const calls = [];
  const api = {
    listLandlordDealOffers: async () => { calls.push(['list']); return typeof list === 'function' ? list() : list; },
    confirmLandlordDealOffer: async (id, revision) => {
      calls.push(['confirm', id, revision]);
      if (failConfirm) throw Object.assign(new Error('ข้อเสนอถูกแก้ไขแล้ว กรุณาเปิดใหม่ก่อนดำเนินการ'), { status: 409 });
      return offer({ id, status: 'confirmed', confirmationChannel: 'app' });
    },
  };
  const h = harness('LandlordDealOffers.tsx', 'LandlordDealOffers', { reloadToken: 1 }, api);
  return { ...h, calls };
}

test('the landlord sees offers waiting for them on their rooms and confirms the revision they read', async () => {
  const h = landlord([offer({ status: 'awaiting_landlord', revision: 3 }), offer({ id: 6, status: 'confirmed', leadName: 'Lead B' })]);
  let tree = await h.settle();
  const lines = texts(tree);
  for (const line of [oc.landlordTitle, oc.landlordConfirmedTitle, 'Aria · ห้อง 1201', fillTemplate(oc.landlordTenant, { name: 'Lead A' }),
    fillTemplate(oc.landlordTenant, { name: 'Lead B' }), oc.landlordConfirmHint, `${oc.summary.rent}: 15,000 ฿`]) assert.ok(lines.includes(line), line);
  assert.deepEqual(buttons(tree).map(label), [oc.landlordConfirm], 'only the waiting offer can be confirmed');
  button(tree, oc.landlordConfirm).props.onPress();
  for (let i = 0; i < 3; i++) await h.tick();
  assert.deepEqual(h.calls, [['list'], ['confirm', 5, 3]]);
  tree = h.expand(h.render());
  assert.deepEqual(buttons(tree).map(label), [], 'confirmed now');
  assert.equal(texts(tree).includes(oc.landlordTitle), false);
});

test('the landlord\'s confirmation refused (the agent changed the terms): the reason shows and the list is read again', async () => {
  let list = [offer({ status: 'awaiting_landlord', revision: 3 })];
  const h = landlord(() => list, true);
  let tree = await h.settle();
  list = [offer({ status: 'awaiting_landlord', revision: 4, monthlyRent: '15500' })];
  button(tree, oc.landlordConfirm).props.onPress();
  for (let i = 0; i < 4; i++) await h.tick();
  tree = h.expand(h.render());
  assert.deepEqual(h.calls.map((c) => c[0]), ['list', 'confirm', 'list']);
  assert.ok(texts(tree).includes('ข้อเสนอถูกแก้ไขแล้ว กรุณาเปิดใหม่ก่อนดำเนินการ'));
  assert.ok(texts(tree).includes(`${oc.summary.rent}: 15,500 ฿`), 'the latest terms are shown');
});

test('a landlord with no offer sees nothing', async () => {
  const h = landlord([offer({ status: 'draft' }), offer({ status: 'cancelled' })]);
  await h.settle();
  assert.equal(h.render(), null);
});

test('the landlord\'s view has no other agent\'s name: the summary says there is one', async () => {
  const h = landlord([offer({ status: 'awaiting_landlord', coBroke: true, coBrokeAgentName: null })]);
  const tree = await h.settle();
  assert.ok(texts(tree).includes(`${oc.summary.coBroke}: ${oc.yes}`));
});

// D2 round 2 (AC-2.4, Aof 26 Oct 2026): a confirmed offer changes with a reason and how the landlord agreed.
const rv = oc.revise;
test('D2 round 2: the agent changes a confirmed offer: the terms, a reason and how the landlord agreed; nothing is sent until it changed', async () => {
  const h = agent([offer({ status: 'confirmed', confirmationChannel: 'app' })]);
  let tree = await h.settle();
  button(tree, rv.open).props.onPress();
  tree = h.expand(h.render());
  assert.equal(input(tree, 'monthlyRent').props.value, '15000', 'starts from the confirmed terms');
  assert.ok(texts(tree).includes(rv.intro) && texts(tree).includes(rv.unchanged));
  assert.equal(button(tree, rv.save).props.disabled, true, 'nothing changed yet');
  assert.equal(button(tree, oc.cancel), undefined, 'cancel is not offered while changing');
  input(tree, 'monthlyRent').props.onChangeText('14000');
  tree = h.expand(h.render());
  assert.equal(button(tree, rv.save).props.disabled, false);
  button(tree, rv.save).props.onPress();
  tree = h.expand(h.render());
  assert.equal(tree.find((n) => n.type === 'input' && n.props.label === rv.reason).props.error, rv.reasonRequired);
  input(tree, 'termMonths').props.onChangeText('0');
  button(h.expand(h.render()), rv.save).props.onPress();
  tree = h.expand(h.render());
  assert.equal(input(tree, 'termMonths').props.error, oc.issues.months, 'the terms are checked like any offer');
  input(tree, 'termMonths').props.onChangeText('12');
  assert.equal(h.calls.length, 1, 'nothing sent with issues or without a reason');
  tree = h.expand(h.render());
  tree.find((n) => n.type === 'input' && n.props.label === rv.reason).props.onChangeText('  ต่อรองลดค่าเช่า  ');
  button(h.expand(h.render()), oc.methods.line).props.onPress();
  button(h.expand(h.render()), rv.save).props.onPress();
  await h.tick(); await h.tick();
  assert.deepEqual(h.calls[1], ['revise', 5, { ...rules.dealOfferBody({ ...rules.dealOfferForm(offer()), monthlyRent: '14000' }), revision: 2, reason: 'ต่อรองลดค่าเช่า', agreedVia: 'line' }]);
  tree = h.expand(h.render());
  assert.ok(texts(tree).includes(rv.done));
  assert.deepEqual(h.revised.map((o) => [o.revision, o.monthlyRent]), [[3, '14000']], 'the contract screen is told to read the documents again');
  assert.equal(tree.find((n) => n.type === 'input' && n.props.label === rv.reason), undefined, 'closed after saving');
  assert.ok(texts(tree).includes(`${oc.summary.rent}: 14,000 ฿`));
  assert.equal(h.confirmed.at(-1), true, 'still confirmed');
});

test('D2 round 2: a refused change shows the app\'s own reason and keeps what the agent typed', async () => {
  for (const [code, text] of [['OFFER_LEASE_SIGNED', rv.errors.leaseSigned], ['OFFER_DOCUMENT_SIGNING', rv.errors.documentSigning],
    ['OFFER_START_BEFORE_LEASE_END', rv.errors.startBeforeLeaseEnd], ['OFFER_UNCHANGED', rv.unchanged]]) {
    const h = agent([offer({ status: 'confirmed', confirmationChannel: 'app' })], { revise: () => { throw Object.assign(new Error('Thai-only server text'), { code }); } });
    let tree = await h.settle();
    button(tree, rv.open).props.onPress();
    input(h.expand(h.render()), 'monthlyRent').props.onChangeText('14000');
    h.expand(h.render()).find((n) => n.type === 'input' && n.props.label === rv.reason).props.onChangeText('x');
    button(h.expand(h.render()), rv.save).props.onPress();
    for (let i = 0; i < 3; i++) await h.tick();
    tree = h.expand(h.render());
    assert.ok(tree.some((n) => n.type === 'span' && n.props.accessibilityRole === 'alert' && label(n) === text), code);
    assert.equal(input(tree, 'monthlyRent').props.value, '14000', `${code}: the typed terms stay`);
    assert.deepEqual(h.calls.map((c) => c[0]), ['list', 'revise'], `${code}: not read again over the typed terms`);
    assert.deepEqual(h.revised, []);
    button(tree, rv.cancel).props.onPress();
    tree = h.expand(h.render());
    assert.ok(texts(tree).includes(`${oc.summary.rent}: 15,000 ฿`), `${code}: closing shows the saved offer`);
  }
});

test('D2 round 2: a change refused because the offer changed meanwhile reads the latest offer', async () => {
  const h = agent([offer({ status: 'confirmed', confirmationChannel: 'app' })], { revise: () => { throw Object.assign(new Error('x'), { code: 'OFFER_CHANGED' }); } });
  await h.settle();
  button(h.expand(h.render()), rv.open).props.onPress();
  input(h.expand(h.render()), 'monthlyRent').props.onChangeText('14000');
  h.expand(h.render()).find((n) => n.type === 'input' && n.props.label === rv.reason).props.onChangeText('x');
  button(h.expand(h.render()), rv.save).props.onPress();
  for (let i = 0; i < 3; i++) await h.tick();
  assert.deepEqual(h.calls.map((c) => c[0]), ['list', 'revise', 'list'], 'read again');
  const tree = h.expand(h.render());
  assert.ok(tree.some((n) => n.type === 'span' && n.props.accessibilityRole === 'alert'), 'the refusal still shows');
});

test('D2 round 2: the history of changes, and a warning when the tenant paid more booking money than the new rent', async () => {
  // 06:00 on 26 Oct in Bangkok is still 25 Oct in UTC: the day shown is Bangkok's.
  const revision = { revision: 3, reason: 'ต่อรองลดค่าเช่า', agreedVia: 'line', createdAt: '2026-10-25T23:00:00.000Z',
    before: rules.dealOfferBody(rules.dealOfferForm(offer())), after: { ...rules.dealOfferBody(rules.dealOfferForm(offer())), monthlyRent: '14000', graceDay: null } };
  const confirmed = offer({ status: 'confirmed', confirmationChannel: 'app', monthlyRent: '14000', revisions: [revision], reservationPaid: '15000' });
  const tree = await agent([confirmed]).settle();
  const lines = texts(tree);
  for (const line of [rv.history, fillTemplate(rv.historyItem, { n: '1', date: '2026-10-26', method: oc.methods.line }),
    fillTemplate(rv.change, { field: rv.labels.monthlyRent, from: '15000', to: '14000' }),
    fillTemplate(rv.change, { field: rv.labels.graceDay, from: '5', to: oc.summary.none }),
    fillTemplate(rv.historyReason, { reason: 'ต่อรองลดค่าเช่า' })]) assert.ok(lines.includes(line), line);
  assert.equal(lines.filter((line) => line.includes('→')).length, 2, 'only what changed');
  assert.ok(tree.some((n) => n.type === 'span' && n.props.accessibilityRole === 'alert' && label(n) === fillTemplate(rv.overpaid, { paid: '15000', rent: '14000' })));
  for (const patch of [{ reservationPaid: '14000' }, { reservationPaid: null }, { reservationPaid: '13000' }]) {
    const quiet = await agent([{ ...confirmed, ...patch }]).settle();
    assert.equal(texts(quiet).some((line) => line === fillTemplate(rv.overpaid, { paid: String(patch.reservationPaid), rent: '14000' })), false, JSON.stringify(patch));
  }
  // The landlord's list shows the history without the agent's reason (the API sends none).
  const l = landlord([offer({ status: 'confirmed', confirmationChannel: 'app', revisions: [{ ...revision, reason: null }] })]);
  const ltexts = texts(await l.settle());
  assert.ok(ltexts.includes(fillTemplate(rv.change, { field: rv.labels.monthlyRent, from: '15000', to: '14000' })));
  assert.equal(ltexts.some((line) => line.startsWith(fillTemplate(rv.historyReason, { reason: '' }))), false);
});

test('D2 round 2: on the contract screen ("deal" mode) only a confirmed offer shows, to read and change; no cancel', async () => {
  for (const list of [[], [offer()], [offer({ status: 'awaiting_landlord' })], [offer({ status: 'cancelled' })]]) {
    const h = agent(list, {}, { mode: 'deal' });
    await h.settle();
    assert.equal(h.render(), null, JSON.stringify(list.map((o) => o.status)));
  }
  const h = agent([offer({ status: 'confirmed', confirmationChannel: 'app' })], {}, { mode: 'deal' });
  const tree = await h.settle();
  assert.ok(texts(tree).includes(`${oc.summary.rent}: 15,000 ฿`));
  assert.deepEqual(buttons(tree).map(label), [rv.open]);
});
