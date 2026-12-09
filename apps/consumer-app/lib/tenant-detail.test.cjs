const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, deps = {}) {
  const loaded = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  new Function('module', 'exports', 'require', source)(loaded, loaded.exports, (id) => deps[id] ?? require(id));
  return loaded.exports;
}
const detail = load('tenant-detail.ts');
const { demoTenantBilling } = load('tenant-billing-demo.ts', { './tenant-detail': detail });
const {
  tenantLease,
  missingProfileFields,
  rentDueDay,
  leaseProgress,
  billingTotals,
  tenantNextAction,
  confirmBill,
  withLiveSlips,
  tenantSlips,
  tenantStage,
  tenantDocuments,
} = detail;
const slip = (over = {}) => ({
  id: 41,
  leaseContractId: 7,
  period: '2026-10',
  documentNo: 'RB202610000007',
  issueDate: '2026-09-30',
  dueDate: '2026-10-05',
  amount: 18000,
  status: 'pending',
  ...over,
});

const contract = (over = {}) => ({
  id: 7,
  formKind: 'lease',
  status: 'active',
  startDate: '2026-06-01',
  endDate: '2027-05-31',
  moveInDate: '2026-06-01',
  monthlyRent: 18000,
  deposit: 36000,
  bookingDate: null,
  reservationPayment: null,
  data: { leaseAgreement: { rentDueDay: '5', advanceMonths: '1' } },
  ...over,
});
const tenant = (over = {}) => ({
  id: 1,
  name: 'ธนากร ศรีสุข',
  phone: '0812345678',
  email: 'a@b.co',
  identityNumber: '1234567890123',
  nationality: 'ไทย',
  brokerAppointmentReady: true,
  contracts: [contract()],
  ...over,
});

test('the active lease wins over newer drafts and cancelled leases are ignored', () => {
  const active = contract({ id: 1, startDate: '2026-01-01' });
  const draft = contract({ id: 2, status: 'draft', startDate: '2026-09-01' });
  const cancelled = contract({ id: 3, status: 'cancelled', startDate: '2026-10-01' });
  assert.equal(tenantLease(tenant({ contracts: [draft, active, cancelled] })).id, 1);
  assert.equal(tenantLease(tenant({ contracts: [cancelled, draft] })).id, 2);
  assert.equal(tenantLease(tenant({ contracts: [] })), null);
});

test('missing profile fields treat blank strings as missing', () => {
  assert.deepEqual(missingProfileFields(tenant()), []);
  assert.deepEqual(missingProfileFields(tenant({ email: ' ', identityNumber: null })), ['email', 'identityNumber']);
});

test('rent due day reads the lease form and rejects out-of-range values', () => {
  assert.equal(rentDueDay(contract()), 5);
  assert.equal(rentDueDay(contract({ data: { leaseAgreement: { rentDueDay: 31 } } })), 31);
  assert.equal(rentDueDay(contract({ data: { leaseAgreement: { rentDueDay: '0' } } })), null);
  assert.equal(rentDueDay(contract({ data: {} })), null);
});

test('lease progress counts days left and clamps the ratio', () => {
  const progress = leaseProgress(contract({ startDate: '2026-01-01', endDate: '2026-01-11' }), new Date(2026, 0, 6));
  assert.equal(progress.daysLeft, 5);
  assert.equal(progress.ratio, 0.5);
  assert.equal(leaseProgress(contract({ endDate: '2026-01-11' }), new Date(2026, 5, 1)).daysLeft, 0);
  assert.equal(leaseProgress(contract({ endDate: null })), null);
});

test('demo billing skips advance months, marks every issued bill paid and shows the next one', () => {
  const billing = demoTenantBilling(tenant(), new Date(2026, 9, 7));
  assert.deepEqual(billing.advancePeriods, ['2026-06']);
  assert.deepEqual(billing.bills.map((b) => [b.period, b.status]), [
    ['2026-10', 'paid'],
    ['2026-09', 'paid'],
    ['2026-08', 'paid'],
    ['2026-07', 'paid'],
  ]);
  assert.ok(billing.bills.every((b) => b.id < 0));
  assert.equal(billing.bills[0].documentNo, 'RB202610000007');
  assert.deepEqual(billing.upcoming, { period: '2026-11', issueDate: '2026-10-31', dueDate: '2026-11-05', amount: 18000 });
  assert.equal(billing.payments.length, 4);
});

test('live slips replace the sample bill and payment of the same period', () => {
  const billing = withLiveSlips(demoTenantBilling(tenant(), new Date(2026, 9, 7)), [slip()]);
  assert.deepEqual(billing.bills.slice(0, 2).map((b) => [b.id, b.period, b.status]), [
    [41, '2026-10', 'awaiting_review'],
    [-4, '2026-09', 'paid'],
  ]);
  assert.equal(billing.bills.length, 4);
  assert.ok(!billing.payments.some((p) => p.period === '2026-10'));
  assert.equal(withLiveSlips(null, [slip()]).bills.length, 1);
  const none = demoTenantBilling(tenant(), new Date(2026, 9, 7));
  assert.equal(withLiveSlips(none, []), none);
});

test('tenant slips match by any of the tenant contracts', () => {
  assert.deepEqual(tenantSlips(tenant(), [slip(), slip({ id: 42, leaseContractId: 99 })]).map((b) => b.id), [41]);
});

test('demo billing has no bills without an active lease but keeps a paid reservation fee', () => {
  const reservation = contract({
    id: 9,
    formKind: 'reservation',
    status: 'awaiting_signatures',
    bookingDate: '2026-05-20',
    reservationPayment: { status: 'paid', total: 5000, submittedAt: null, paymentSlipUrl: 'x', receiptDocumentNo: 'RC1' },
  });
  const billing = demoTenantBilling(tenant({ contracts: [reservation] }), new Date(2026, 9, 7));
  assert.deepEqual(billing.bills, []);
  assert.equal(billing.upcoming, null);
  assert.deepEqual(billing.payments.map((p) => [p.kind, p.amount, p.paidAt, p.receiptIssued]), [
    ['reservation', 5000, '2026-05-20', true],
  ]);
});

test('next action prefers a slip to review, then a missing contract, then signatures', () => {
  const billing = withLiveSlips(demoTenantBilling(tenant(), new Date(2026, 9, 7)), [slip()]);
  assert.equal(tenantNextAction(tenant(), billing).kind, 'review_slip');
  assert.equal(tenantNextAction(tenant({ contracts: [] }), null).kind, 'reservation');
  assert.equal(tenantNextAction(tenant({ contracts: [contract({ status: 'awaiting_signatures' })] }), null).kind, 'sign');
  assert.equal(tenantNextAction(tenant(), demoTenantBilling(tenant(), new Date(2026, 9, 7))), null);
});

test('a fully signed document asks the agent to confirm it before any document still collecting signatures', () => {
  const signing = contract({ id: 8, formKind: 'reservation', status: 'awaiting_signatures' });
  const signed = contract({ id: 9, formKind: 'reservation', status: 'awaiting_agent_review' });
  const next = tenantNextAction(tenant({ contracts: [signing, signed] }), null);
  assert.equal(next.kind, 'confirm');
  assert.equal(next.contract.id, 9);
  const billing = withLiveSlips(demoTenantBilling(tenant(), new Date(2026, 9, 7)), [slip()]);
  assert.equal(tenantNextAction(tenant({ contracts: [signed] }), billing).kind, 'review_slip');
});

test('D3 (TC-3.07): a reservation letter past its signing due day comes first among letters to sign, as late', () => {
  const late = contract({ id: 8, formKind: 'reservation', status: 'draft', signDueDate: '2026-10-13' });
  const signing = contract({ id: 9, formKind: 'lease', status: 'awaiting_signatures' });
  const on13 = new Date('2026-10-13T16:59:00Z'); // 23:59 on 13 Oct in Bangkok
  const on14 = new Date('2026-10-13T17:00:00Z'); // 00:00 on 14 Oct in Bangkok
  assert.deepEqual(tenantNextAction(tenant({ contracts: [late, signing] }), null, on13), { kind: 'sign', contract: signing }, 'not late yet');
  assert.deepEqual(tenantNextAction(tenant({ contracts: [late, signing] }), null, on14), { kind: 'sign', contract: late, late: true });
  const signed = contract({ id: 10, formKind: 'reservation', status: 'awaiting_agent_review' });
  assert.equal(tenantNextAction(tenant({ contracts: [late, signed] }), null, on14).kind, 'confirm', 'a letter to confirm still comes first');
  assert.equal(tenantNextAction(tenant({ contracts: [contract({ ...late, formKind: 'lease' })] }), null, on14), null, 'only letters have the 3-day due day');
});

test('a tenant whose only documents were cancelled is offered a new reservation', () => {
  const cancelled = contract({ id: 8, formKind: 'reservation', status: 'cancelled' });
  assert.equal(tenantNextAction(tenant({ contracts: [cancelled] }), null).kind, 'reservation');
  const draft = contract({ id: 9, formKind: 'reservation', status: 'draft' });
  assert.equal(tenantNextAction(tenant({ contracts: [cancelled, draft] }), null), null);
});

test('tenant stage separates an active lease, an ended lease and one still being drawn up', () => {
  const today = new Date(2026, 9, 7);
  assert.equal(tenantStage(tenant(), today), 'active');
  assert.equal(tenantStage(tenant({ contracts: [contract({ status: 'expired' })] }), today), 'ended');
  assert.equal(tenantStage(tenant({ contracts: [contract({ status: 'terminated' })] }), today), 'ended');
  assert.equal(tenantStage(tenant({ contracts: [contract({ status: 'awaiting_signatures' })] }), today), 'signing');
  assert.equal(tenantStage(tenant({ contracts: [contract({ status: 'cancelled' })] }), today), 'signing');
  assert.equal(tenantStage(tenant({ contracts: [] }), today), 'signing');
  // A new lease being drawn up after the old one ended counts as signing again.
  const ended = contract({ id: 1, status: 'expired', startDate: '2025-06-01', endDate: '2026-05-31' });
  const next = contract({ id: 2, status: 'draft', startDate: '2026-11-01', endDate: '2027-10-31' });
  assert.equal(tenantStage(tenant({ contracts: [ended, next] }), today), 'signing');
  // So does a new reservation in progress, but a cancelled one leaves the lease ended.
  const reserving = contract({ id: 3, formKind: 'reservation', status: 'awaiting_signatures', startDate: '2026-11-01' });
  assert.equal(tenantStage(tenant({ contracts: [ended, reserving] }), today), 'signing');
  const dropped = contract({ id: 4, formKind: 'reservation', status: 'cancelled', startDate: '2026-11-01' });
  assert.equal(tenantStage(tenant({ contracts: [ended, dropped] }), today), 'ended');
  // The usual case: the reservation that led to the lease is itself active.
  const booked = contract({ id: 5, formKind: 'reservation', status: 'active', startDate: '2025-05-20' });
  assert.equal(tenantStage(tenant({ contracts: [booked, ended] }), today), 'ended');
});

test('tenant documents skip cancelled ones and list the newest first', () => {
  const cancelled = contract({ id: 1, status: 'cancelled', startDate: '2026-09-01' });
  assert.deepEqual(tenantDocuments(tenant({ contracts: [cancelled] })), []);
  const older = contract({ id: 2, status: 'expired', startDate: '2025-06-01' });
  const draft = contract({ id: 3, formKind: 'reservation', status: 'draft', startDate: '2026-11-01' });
  assert.deepEqual(tenantDocuments(tenant({ contracts: [older, cancelled, draft] })).map((c) => c.id), [3, 2]);
});

test('confirming a slip pays the bill and records the payment once', () => {
  const billing = withLiveSlips(demoTenantBilling(tenant(), new Date(2026, 9, 7)), [slip()]);
  assert.equal(billingTotals(billing).awaiting.length, 1);
  const confirmed = confirmBill(billing, 41, new Date('2026-10-07T03:00:00Z'));
  assert.equal(confirmed.bills[0].status, 'paid');
  assert.equal(confirmed.payments[0].period, '2026-10');
  assert.equal(billingTotals(confirmed).awaiting.length, 0);
  assert.equal(confirmBill(confirmed, 41), confirmed);
});

test('D1: before any booking the next step is the broker appointment, then the reservation', () => {
  const none = tenant({ contracts: [], brokerAppointmentReady: false });
  assert.deepEqual(tenantNextAction(none, null), { kind: 'broker_appointment', contract: null });
  // A broker appointment draft already started is opened instead of starting another one.
  const draft = contract({ id: 5, formKind: 'broker_appointment', status: 'draft' });
  assert.deepEqual(tenantNextAction(tenant({ contracts: [draft], brokerAppointmentReady: false }), null), { kind: 'broker_appointment', contract: draft });
  // Waiting for signatures or for the agent to confirm comes first.
  const signing = contract({ id: 6, formKind: 'broker_appointment', status: 'awaiting_signatures' });
  assert.equal(tenantNextAction(tenant({ contracts: [signing], brokerAppointmentReady: false }), null).kind, 'sign');
  const toConfirm = contract({ id: 7, formKind: 'broker_appointment', status: 'awaiting_agent_review' });
  assert.equal(tenantNextAction(tenant({ contracts: [toConfirm], brokerAppointmentReady: false }), null).kind, 'confirm');
  // Once the room's appointment is active (it may sit under another lead), the reservation is next.
  const active = contract({ id: 8, formKind: 'broker_appointment', status: 'active' });
  assert.equal(tenantNextAction(tenant({ contracts: [active] }), null).kind, 'reservation');
  assert.equal(tenantNextAction(tenant({ contracts: [] }), null).kind, 'reservation');
  // A cancelled appointment does not count as started.
  const cancelled = contract({ id: 9, formKind: 'broker_appointment', status: 'cancelled' });
  assert.deepEqual(tenantNextAction(tenant({ contracts: [cancelled], brokerAppointmentReady: false }), null), { kind: 'broker_appointment', contract: null });
  // Once a reservation or a lease (running or ended) exists, the booking steps are done.
  assert.equal(tenantNextAction(tenant({ contracts: [contract({ formKind: 'reservation', status: 'draft' })], brokerAppointmentReady: false }), null), null);
  for (const status of ['active', 'expired', 'terminated'])
    assert.equal(tenantNextAction(tenant({ contracts: [contract({ formKind: 'lease', status })], brokerAppointmentReady: false }), null), null, status);
});


// D7: a generated lease waits for its deposit receipt, then for the handover; it is active (and the tenant
// "ผู้เช่าแล้ว") only after the handover is signed.
test('D7: a lease waiting for the deposit or the handover is the next action, and the tenant is not active yet', () => {
  const today = new Date(2026, 6, 1);
  for (const [status, kind] of [['awaiting_deposit', 'deposit'], ['awaiting_handover', 'handover']]) {
    const lease = contract({ id: 12, status });
    const next = tenantNextAction(tenant({ contracts: [lease] }), null);
    assert.deepEqual([next.kind, next.contract.id], [kind, 12], status);
    assert.equal(tenantStage(tenant({ contracts: [lease] }), today), 'signing', `${status}: still being set up`);
  }
  // A document still to sign comes first; the deposit comes before the handover.
  const deposit = contract({ id: 12, status: 'awaiting_deposit' });
  const handover = contract({ id: 13, status: 'awaiting_handover' });
  assert.equal(tenantNextAction(tenant({ contracts: [handover, deposit] }), null).kind, 'deposit');
  assert.equal(tenantNextAction(tenant({ contracts: [deposit, contract({ id: 14, formKind: 'renewal', status: 'awaiting_signatures' })] }), null).kind, 'sign');
});

test('S41/Q13: a released booking with nothing left in progress is a cancelled deal with no next step', () => {
  const today = new Date(2026, 11, 9);
  const dropped = contract({ id: 8, formKind: 'reservation', status: 'cancelled' });
  const cancelled = tenant({ bookingReleased: true, contracts: [dropped] });
  assert.equal(tenantStage(cancelled, today), 'cancelled');
  assert.equal(tenantNextAction(cancelled, null, today), null, 'no new reservation for a released booking');
  assert.equal(tenantStage(tenant({ bookingReleased: true, contracts: [] }), today), 'cancelled', 'cancelled before any letter');
  // An ended lease stays ended, and a booked deal still in progress stays signing.
  assert.equal(tenantStage(tenant({ bookingReleased: true, contracts: [contract({ status: 'terminated' })] }), today), 'ended');
  assert.equal(tenantStage(tenant({ bookingReleased: false, contracts: [dropped] }), today), 'signing');
  // A slip waiting for review still comes first.
  const billing = { bills: [{ id: 1, status: 'awaiting_review', dueDate: '2026-12-05' }], payments: [] };
  assert.equal(tenantNextAction(cancelled, billing, today).kind, 'review_slip');
});
