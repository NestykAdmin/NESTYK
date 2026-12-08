const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { i18nMock, contractsTh, leadFormat } = require('./test-i18n.cjs');
function load(file, deps = {}) {
  const module = { exports: {} };
  new Function('require', 'module', 'exports', ts.transpileModule(fs.readFileSync(path.join(__dirname, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText)(id => deps[id] ?? require(id), module, module.exports);
  return module.exports;
}
const lib = load('../lib/agent-contract-library.ts');
const dependencies = {
  react: { ...React, useMemo: fn => fn() },
  'react-native': { View: 'view', Text: 'text', Pressable: 'button', StyleSheet: { create: s => s } },
  '@nestyk/ui/native': {
    tokens: { typography: { native: {} }, colors: { brand: { 100: '#FFF0C4' }, onBrand: '#211E1E' } },
    MobileIcon: 'icon', MobileInput: 'input', MobileButton: 'button', MobileStatusPill: 'mark',
    useMobileTheme: () => ({ theme: {} }), getCardElevation: () => ({ boxShadow: 'none', elevation: 1 }),
  },
  './TenantDetailParts': { DetailCard: 'section', DetailMenuRow: 'button', ps: { grow: {}, row: {}, body: {}, small: {}, value: {} } },
  '@nestyk/i18n': i18nMock({ agent: { contracts: { commissionConfirmation: { menu: 'ค่าคอมมิชชัน' } } } }),
  '../lib/lead-format': leadFormat, '../lib/agent-contract-library': lib, '../lib/contract-status': load('../lib/contract-status.ts'),
};
const { AgentContractLibrary } = load('AgentContractLibrary.tsx', dependencies);
const { ContractTypePicker } = load('ContractTypePicker.tsx', dependencies);
const booking = { id: 7, contractNo: 'RS007', formKind: 'reservation', status: 'cancelled', startDate: '2026-10-01', property: 'Condo', room: '101', tenant: 'พิมพ์', reservationFee: 1000,
  invoiceUrl: 'booking-invoice.pdf', receiptUrl: 'booking-receipt.pdf', reservationPayment: { invoiceDocumentNo: 'BI007', receiptDocumentNo: 'BR007', total: 1000, status: 'paid' } };
const lease = { ...booking, id: 8, contractNo: 'LS008', formKind: 'lease', status: 'active', monthlyRent: 15000 };
const invoice = { id: 7, documentNo: 'INV007', customerName: 'พิมพ์', issueDate: '2026-10-02', total: 2000, invoiceUrl: 'invoice.pdf', receiptDocumentNo: 'REC007', receiptUrl: 'receipt.pdf' };
const commission = { id: 7, documentNo: 'COM007', issueDate: '2026-10-03', landlordName: 'Owner', tenantName: 'พิมพ์', pdfUrl: 'commission.pdf' };
const base = { contracts: [booking, lease], invoices: [invoice], commissions: [commission], busy: false, loading: false, onCreate() {} };
const entries = () => lib.contractLibraryEntries(base.contracts, base.invoices, base.commissions);
function nodes(node) { return !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)]; }
function render(view, overrides = {}) {
  let next, opened;
  const tree = AgentContractLibrary({ ...base, view, onViewChange: v => { next = v; }, onOpen: v => { opened = v; }, ...overrides });
  return { tree, nodes: nodes(tree), get next() { return next; }, get opened() { return opened; } };
}
test('folders include all source types and preserve financial history after booking closure', () => {
  const all = entries();
  assert.equal(new Set(all.map(e => e.key)).size, 7);
  assert.deepEqual(['rental', 'finance', 'brokerage'].map(folder => all.filter(e => e.folder === folder).length), [2, 4, 1]);
  assert.equal(all.find(e => e.kind === 'contract' && e.value === booking).state, 'closed');
  assert.equal(all.find(e => e.kind === 'booking_receipt').state, 'active');
  assert.equal(all.find(e => e.kind === 'booking_receipt').value, booking);
  assert.equal(all.find(e => e.kind === 'receipt').value, invoice);
  assert.equal(lib.contractLibraryEntries([{ ...booking, receiptUrl: null }], [{ ...invoice, receiptUrl: null }], []).filter(e => e.type === 'receipt').length, 0);
});
test('filters combine folder, type, status, document reference and Thai customer search', () => {
  const view = { ...lib.emptyLibraryView(), folder: 'finance', type: 'receipt', status: 'active', query: '  พิมพ์ ' };
  assert.deepEqual(lib.filterContractLibrary(entries(), view).map(e => e.kind), ['receipt', 'booking_receipt']);
  assert.deepEqual(lib.filterContractLibrary(entries(), { ...view, query: 'bi007' }).map(e => e.kind), ['booking_receipt']);
  assert.equal(lib.filterContractLibrary(entries(), { ...view, status: 'closed' }).length, 0);
  assert.equal(lib.filterContractLibrary([], view).length, 0);
});
test('folder navigation resets stale filters; receipt cards open the original source despite overlapping IDs', () => {
  const home = render({ ...lib.emptyLibraryView(), query: 'stale', type: 'lease' });
  home.nodes.find(n => n.props?.title === contractsTh.screen.library.finance).props.onPress();
  assert.deepEqual(home.next, { folder: 'finance', type: 'all', status: 'all', query: '' });
  const finance = render({ ...home.next, type: 'receipt' });
  const buttons = finance.nodes.filter(n => ['ใบเสร็จรับเงิน BR007', 'ใบเสร็จรับเงิน REC007'].includes(n.props?.accessibilityLabel));
  assert.equal(buttons.length, 2);
  buttons.find(n => n.props.accessibilityLabel.endsWith('BR007')).props.onPress();
  assert.equal(finance.opened.kind, 'booking_receipt'); assert.equal(finance.opened.value, booking);
  buttons.find(n => n.props.accessibilityLabel.endsWith('REC007')).props.onPress();
  assert.equal(finance.opened.kind, 'receipt'); assert.equal(finance.opened.value, invoice);
  finance.nodes.find(n => n.type === 'input').props.onChangeText('REC007');
  assert.equal(finance.next.query, 'REC007'); assert.equal(finance.next.type, 'receipt');
});
test('missing commission PDF is visible as pending and cannot open; busy disables document actions', () => {
  const view = { ...lib.emptyLibraryView(), folder: 'brokerage' };
  const missing = render(view, { commissions: [{ ...commission, pdfUrl: null }] });
  assert.equal(missing.nodes.find(n => n.props?.accessibilityLabel?.endsWith('COM007')).props.disabled, true);
  const busy = render({ ...view, folder: 'rental' }, { busy: true });
  assert.equal(busy.nodes.find(n => n.props?.accessibilityLabel?.endsWith('LS008')).props.disabled, true);
});
test('grouped create menu dispatches the five document kinds and keeps renewal disabled; no standalone commission (D13)', () => {
  const selected = [];
  const tree = ContractTypePicker({ onSelect: kind => { selected.push(kind); }, onBack() {}, disabledKinds: ['renewal'] });
  const buttons = nodes(tree).filter(n => n.props?.accessibilityLabel);
  assert.equal(buttons.length, 5);
  for (const n of buttons.filter(n => !n.props.disabled)) n.props.onPress();
  assert.deepEqual(selected, ['reservation', 'lease', 'invoice', 'broker_appointment'], 'the commission confirmation now comes with the reservation letter');
  const renewal = buttons.find(n => n.props.disabled);
  assert.match(renewal.props.accessibilityLabel, /ต่อสัญญา/);
});

test('inside a tenant the summary card drops the name the screen header already shows', () => {
  const view=lib.emptyLibraryView();
  const texts=r=>r.nodes.filter(n=>n.type==='text').map(n=>[].concat(n.props.children).join(''));
  const inside=render(view, { tenantName: 'พิมพ์ ใจดี', commissions: [{ ...commission, pdfUrl: null }] });
  assert.equal(texts(inside).some(t=>t.includes('พิมพ์ ใจดี')),false);
  assert.equal(texts(inside).includes(contractsTh.screen.library.title),false);
  assert.equal(texts(inside).includes('พใ'),false);
  assert.ok(texts(inside).includes(contractsTh.screen.library.documentCount.replace('{count}', String(entries().length))));
  assert.ok(inside.nodes.some(n=>n.type==='button' && n.props.onPress===base.onCreate));
  assert.ok(inside.nodes.some(n=>n.type==='mark'));
  const everyone=render(view);
  assert.ok(texts(everyone).includes(contractsTh.screen.library.title));
});

test('create waits until the document list has loaded, with or without a tenant', () => {
  // Otherwise the type picker would show lease and renewal locks worked out from an empty list.
  const view=lib.emptyLibraryView();
  const create=r=>r.nodes.find(n=>n.type==='button' && n.props.onPress===base.onCreate).props.disabled;
  for (const tenantName of ['พิมพ์ ใจดี', undefined]) {
    assert.equal(create(render(view, { tenantName, loading: true })),true,String(tenantName));
    assert.equal(create(render(view, { tenantName })),false,String(tenantName));
  }
});

test('a booking letter its lease took over shows "used" on the letter and on its booking invoice', () => {
  const used = { ...booking, status: 'terminated', endReasonCode: 'reservation_fulfilled' };
  // The letter is in the rental folder, its booking invoice in the finance folder.
  const texts = (contracts) => ['rental', 'finance'].flatMap((folder) => {
    const tree = AgentContractLibrary({ ...base, contracts, view: { ...lib.emptyLibraryView(), folder }, onViewChange() {}, onOpen() {} });
    return nodes(tree).map((n) => n.props?.children).flat().filter((c) => typeof c === 'string');
  });
  const shown = texts([used, lease]);
  assert.ok(shown.includes(contractsTh.common.statusFulfilled), 'the letter');
  assert.ok(shown.includes(contractsTh.payment.fulfilled), 'its booking invoice');
  const ended = texts([{ ...booking, status: 'terminated', endReasonCode: 'landlord_withdrew' }, lease]);
  assert.ok(!ended.includes(contractsTh.common.statusFulfilled));
  assert.ok(ended.includes(contractsTh.payment.closed));
});
test('S40 (QA SIT 8 Dec 2026): a reservation\'s own commission confirmation (CCM-RS…) is listed under the commission filter', () => {
  const reserved = { ...booking, id: 9, contractNo: 'RS202600003', status: 'terminated',
    commission: { documentNo: 'CCM-RS202600003', amount: '12345', url: 'ccm.pdf' } };
  const all = lib.contractLibraryEntries([reserved, { ...booking, commission: { documentNo: 'CCM-RS007', amount: '1', url: null } }], [], []);
  const view = { ...lib.emptyLibraryView(), folder: 'brokerage', type: 'agent_commission' };
  const shown = lib.filterContractLibrary(all, view);
  assert.deepEqual(shown.map(e => [e.kind, e.value.id, e.state]), [['reservation_commission', 9, 'active']]);
  assert.equal(lib.filterContractLibrary(all, { ...view, query: 'ccm-rs2026' }).length, 1);
  const card = render(view, { contracts: [reserved], commissions: [] });
  const button = card.nodes.find(n => n.props?.accessibilityLabel?.includes('CCM-RS202600003'));
  assert.ok(button);
  button.props.onPress();
  assert.equal(card.opened.kind, 'reservation_commission');
});
test('S11 (QA SIT 8 Dec 2026): the tenant page counts the same documents as that tenant\'s library, other tenants left out', () => {
  const mine = { tenantId: 3 };
  const theirs = { tenantId: 9 };
  const contracts = [{ ...booking, ...mine }, { ...lease, ...mine }, { ...lease, id: 9, contractNo: 'LS009', ...theirs }];
  const invoices = [{ ...invoice, ...mine }, { ...invoice, id: 8, documentNo: 'INV008', ...theirs }];
  const commissions = [{ ...commission, ...mine }, { ...commission, id: 8, tenantId: null }];
  const count = lib.tenantDocumentCount(3, contracts, invoices, commissions);
  // booking letter + its invoice + its receipt, lease, invoice + its receipt, commission confirmation.
  assert.equal(count, 7);
  assert.equal(count, lib.contractLibraryEntries(contracts.slice(0, 2), invoices.slice(0, 1), commissions.slice(0, 1)).length);
  assert.equal(lib.tenantDocumentCount(3, [], [], []), 0);
});
