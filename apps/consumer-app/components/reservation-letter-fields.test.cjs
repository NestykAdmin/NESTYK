const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { i18nMock, contractsTh, fillTemplate, leadFormat } = require('./test-i18n.cjs');
const loaded = { exports: {} };
const loadTs = (file) => { const out = { exports: {} }; new Function('require', 'module', 'exports', ts.transpileModule(fs.readFileSync(path.join(__dirname, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(require, out, out.exports); return out.exports; };
const source = fs.readFileSync(path.join(__dirname, 'ReservationLetterFields.tsx'), 'utf8');
const mockRequire = name => {
  if (name === 'react') return React;
  if (name === './DesktopFieldGrid') {
    const PassThrough = ({ children }) => children;
    return { DesktopFieldGrid: PassThrough, DesktopGridField: PassThrough };
  }
  if (name === 'react-native') return { View: 'section', Text: 'span', Pressable: ({ children, accessibilityRole, accessibilityState, disabled }) => React.createElement('div', { role: accessibilityRole, 'aria-checked': accessibilityState?.checked, 'aria-disabled': accessibilityState?.disabled, 'data-disabled': disabled ? 'yes' : 'no' }, children) };
  if (name === '@nestyk/ui/native') return {
    useMobileTheme: () => ({ theme: {} }),
    tokens: { typography: { native: {} }, colors: { brand: { 50: '#fff9e8', 500: '#f8b615' } } },
    MobileInput: ({ label, value, editable, required, error, multiline, maxLength }) => React.createElement('input', {
      'aria-label': label, value, onChange() {}, readOnly: !editable, required, 'data-error': error,
      'data-multiline': multiline, maxLength,
    }),
  };
  if (name === '../lib/agent-contracts-api') return { searchOwnerUsers: async () => [] };
  if (name === '@nestyk/i18n') return i18nMock();
  if (name === '../lib/lead-format') return leadFormat;
  if (name === '../lib/identity-number') return loadTs('../lib/identity-number.ts');
  throw new Error(`Unexpected dependency: ${name}`);
};
new Function('require', 'module', 'exports', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText)(mockRequire, loaded, loaded.exports);
const { ReservationLetterFields, emptyReservationLetterForm, reservationLetterFieldErrors } = loaded.exports;
const render = (value, step, props) => renderToStaticMarkup(React.createElement(ReservationLetterFields, { value, step, onChange() {}, ...props }));

test('all original editable and locked text fields remain available across the four steps', () => {
  const value = emptyReservationLetterForm();
  for (const key of Object.keys(value)) if (typeof value[key] === 'string') value[key] = `field_${key}_value`;
  const markup = [0, 1, 2, 3].map(step => render(value, step)).join('');
  // Full names are derived from first/last name; issue date and number are system metadata; amount wording is generated.
  const derived = new Set(['tenantName', 'landlordName', 'documentNo', 'issueDate', 'reservationWords', 'tenantSignName', 'landlordSignName', 'agentSignName', 'commissionBankAccount']);
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string' && !derived.has(key) && key !== 'paymentMethod') assert.ok(markup.includes(`value="${entry}"`), `Missing input: ${key}`);
  }
});

test('tenant fields stay read-only while landlord fields stay editable', () => {
  const value = { ...emptyReservationLetterForm(), tenantFirstName: 'TENANT', landlordFirstName: 'OWNER' };
  const markup = render(value, 0);
  assert.match(markup, /<input[^>]*readOnly=""[^>]*value="TENANT"/);
  assert.doesNotMatch(markup, /<input[^>]*readOnly=""[^>]*value="OWNER"/);
});

test('signatories are derived from party names and have no editable alias on the review step', () => {
  const value = {
    ...emptyReservationLetterForm(),
    tenantName: 'Prospective tenant name', landlordName: 'Landlord name', agentName: 'Agent name',
    tenantSignName: 'Legacy tenant alias', landlordSignName: 'Legacy landlord alias', agentSignName: 'Legacy agent alias',
  };
  const markup = render(value, 3);
  assert.doesNotMatch(markup, /aria-label="ชื่อใต้ลายเซ็น|Legacy .* alias/);
  for (const name of [value.tenantName, value.landlordName, value.agentName])
    assert.ok(markup.includes(name));
});

test('payment allocation supports both independent choices and every existing payment method', () => {
  const value = { ...emptyReservationLetterForm(), applyToAdvance: true, applyToDeposit: true, paymentMethod: 'credit' };
  const markup = render(value, 2);
  assert.equal((markup.match(/role="checkbox" aria-checked="true"/g) || []).length, 2);
  assert.equal((markup.match(/role="radio"/g) || []).length, 3);
  assert.match(markup, /role="radio" aria-checked="true"[^>]*><span[^>]*>บัตรเครดิต/);
  assert.match(markup, /วันที่จอง/);
  assert.match(markup, /กำหนดทำสัญญา/);
  assert.match(render({ ...value, issueDate: '2026-12-08', plannedContractDate: '2026-12-15' }, 2), /กำหนดทำสัญญา[^<]*2026-12-15/);
  assert.match(markup, /ตัวอักษร/);
});

test('required-field rules do not expand with the redesign (apart from the tenant ID number, C3, the landlord ID number, QA 14 item 10, and both nationalities, A8)', () => {
  const value = { ...emptyReservationLetterForm(), tenantFirstName: 'Tenant', tenantPhone: '0800000000', tenantEmail: 'tenant@example.com', tenantId: '1-2345-67890-12-1', tenantNationality: 'ไทย', landlordFirstName: 'Owner', landlordId: '1101700203450', landlordNationality: 'ไทย', landlordPhone: '0800000001', landlordEmail: 'owner@example.com', project: 'Nest', reservationPayment: '5000' };
  assert.deepEqual(reservationLetterFieldErrors(value, contractsTh.validation), {});
  const invalid = reservationLetterFieldErrors({ ...value, tenantEmail: 'invalid', project: '', termFrom: '15/10/2026' }, contractsTh.validation);
  assert.deepEqual(Object.keys(invalid).sort(), ['project', 'tenantEmail', 'termFrom']);
});

// C3 (Aof, 22 Oct 2026): the tenant's account is matched by the ID or passport number, so the letter needs it,
// and a Thai ID must pass its check digit. 1234567890121 is valid: Σ d×(13−i) for the first 12 digits is 352,
// 352 mod 11 = 0, (11 − 0) mod 10 = 1, the 13th digit.
test('C3: the tenant ID number is required, a Thai ID must be valid, and the message sends the agent to the tenant details', () => {
  const base = { ...emptyReservationLetterForm(), tenantFirstName: 'Tenant', tenantPhone: '0800000000', tenantEmail: 'tenant@example.com', landlordFirstName: 'Owner', landlordPhone: '0800000001', landlordEmail: 'owner@example.com', project: 'Nest', reservationPayment: '5000' };
  const error = (patch) => reservationLetterFieldErrors({ ...base, ...patch }, contractsTh.validation).tenantId;
  assert.equal(error({ tenantId: '' }), contractsTh.validation.tenantIdMissing);
  assert.equal(error({ tenantId: '   ' }), contractsTh.validation.tenantIdMissing);
  assert.equal(error({ tenantId: '1-2345-67890-12-3' }), contractsTh.validation.tenantIdThai, 'wrong check digit');
  assert.equal(error({ tenantId: '1-2345-67890-12-1' }), undefined);
  assert.equal(error({ tenantId: '1 2345 67890 12 1', tenantNationality: 'ไทย' }), undefined);
  assert.equal(error({ tenantId: 'AA1234567', tenantNationality: 'Thai' }), contractsTh.validation.tenantIdThai, 'a Thai national needs a Thai ID');
  assert.equal(error({ tenantId: 'AA1234567', tenantNationality: 'Japanese' }), undefined, 'a passport for a foreigner');
  assert.equal(error({ tenantId: 'A1', tenantNationality: 'Japanese' }), contractsTh.validation.tenantIdFormat);
  for (const key of ['tenantIdMissing', 'tenantIdThai', 'tenantIdFormat']) assert.ok(contractsTh.validation[key], key);
});

// QA 14 item 10 (8 Dec 2026): the landlord's number is required too; a Thai landlord uses the Thai ID only, a foreigner a passport.
test('QA 14 item 10: the landlord ID number is required, and a Thai landlord needs a valid Thai ID', () => {
  const base = { ...emptyReservationLetterForm(), tenantFirstName: 'Tenant', tenantPhone: '0800000000', tenantEmail: 'tenant@example.com', tenantId: '1-2345-67890-12-1', landlordFirstName: 'Owner', landlordPhone: '0800000001', landlordEmail: 'owner@example.com', project: 'Nest', reservationPayment: '5000' };
  const error = (patch) => reservationLetterFieldErrors({ ...base, ...patch }, contractsTh.validation).landlordId;
  assert.equal(error({ landlordId: '' }), contractsTh.validation.landlordIdMissing);
  assert.equal(error({ landlordId: '1101700203450', landlordNationality: 'ไทย' }), undefined);
  assert.equal(error({ landlordId: 'AA1234567', landlordNationality: 'ไทย' }), contractsTh.validation.landlordIdThai, 'no passport for a Thai landlord');
  assert.equal(error({ landlordId: '1234567890123' }), contractsTh.validation.landlordIdThai, '13 digits are checked as a Thai ID');
  assert.equal(error({ landlordId: 'AA1234567', landlordNationality: 'Japanese' }), undefined, 'a passport for a foreigner');
  assert.equal(error({ landlordId: 'A1', landlordNationality: 'Japanese' }), contractsTh.validation.landlordIdFormat);
});

// A8 (Mos, QA SIT 8 Dec 2026): both nationalities are required. The tenant's is locked to the tenant details, so its
// message sends the agent there; the landlord's is typed here. Both fields show *.
test('A8: the tenant and the landlord nationality are required, and both fields show *', () => {
  const base = { ...emptyReservationLetterForm(), tenantFirstName: 'Tenant', tenantPhone: '0800000000', tenantEmail: 'tenant@example.com', tenantId: '1-2345-67890-12-1', tenantNationality: 'ไทย', landlordFirstName: 'Owner', landlordId: '1101700203450', landlordNationality: 'ไทย', landlordPhone: '0800000001', landlordEmail: 'owner@example.com', project: 'Nest', reservationPayment: '5000' };
  for (const blank of ['', '   ']) {
    assert.deepEqual(reservationLetterFieldErrors({ ...base, tenantNationality: blank }, contractsTh.validation), { tenantNationality: contractsTh.validation.tenantNationalityMissing });
    assert.deepEqual(reservationLetterFieldErrors({ ...base, landlordNationality: blank }, contractsTh.validation), { landlordNationality: contractsTh.validation.nationalityMissing });
  }
  assert.equal(contractsTh.validation.tenantNationalityMissing, 'เพิ่มสัญชาติในข้อมูลผู้เช่าก่อน');
  assert.equal(contractsTh.validation.nationalityMissing, 'กรุณาระบุสัญชาติ');
  const src = fs.readFileSync(path.join(__dirname, 'ReservationLetterFields.tsx'), 'utf8');
  assert.match(src, /\{ key: "tenantNationality", required: true, locked: true \}/);
  assert.match(src, /\{ key: "landlordNationality", required: true \}/);
});

test('D2: numbers from the offer the landlord confirmed are read-only, and the form says where they come from', () => {
  const offer = require('./test-i18n.cjs').contractsTh.offer;
  const keys = loadTs('../lib/deal-offer.ts').OFFER_RESERVATION_LOCKED_KEYS;
  const value = emptyReservationLetterForm();
  for (const key of Object.keys(value)) if (typeof value[key] === 'string') value[key] = `field_${key}_value`;
  const markup = [0, 1, 2, 3].map(step => renderToStaticMarkup(React.createElement(ReservationLetterFields, { value, step, onChange() {}, lockedKeys: keys }))).join('');
  for (const key of keys.filter(k => typeof value[k] === 'string'))
    assert.match(markup, new RegExp(`<input[^>]*readOnly=""[^>]*value="field_${key}_value"`), key);
  assert.doesNotMatch(markup, /<input[^>]*readOnly=""[^>]*value="field_landlordFirstName_value"/, 'other fields stay editable');
  // The reservation goes to the advance rent: both choices are fixed.
  assert.equal((markup.match(/role="checkbox"[^>]*aria-disabled="true"[^>]*data-disabled="yes"/g) || []).length, 2, 'cannot be pressed, and says so');
  assert.ok(markup.includes(offer.fromOffer));
  const free = render(value, 2);
  assert.equal((free.match(/aria-disabled="true"/g) || []).length, 0);
  assert.ok(!free.includes(offer.fromOffer));
});

test('A1: only the agent reservation form requires and shows the commission account', () => {
  const blank = { ...emptyReservationLetterForm(), commissionBankAccount: '  ' };
  const options = { requireCommissionBankAccount: true };
  const error = reservationLetterFieldErrors(blank, contractsTh.validation, options).commissionBankAccount;
  assert.equal(error, 'กรุณากรอกบัญชีรับค่าคอมของนายหน้า');
  assert.equal(reservationLetterFieldErrors(blank, contractsTh.validation).commissionBankAccount, undefined);
  const markup = render(blank, 2, { ...options, errors: { commissionBankAccount: error } });
  assert.match(markup, /aria-label="บัญชีรับค่าคอมของนายหน้า"[^>]*required=""[^>]*data-error="กรุณากรอกบัญชีรับค่าคอมของนายหน้า"[^>]*data-multiline="true"[^>]*maxLength="160"/);
  assert.doesNotMatch(render(blank, 2), /บัญชีรับค่าคอมของนายหน้า/);
  const value = { ...blank, commissionBankAccount: 'Agent account', bankAccount: 'Landlord account' };
  const review = render(value, 3, options);
  assert.match(review, /บัญชีรับค่าคอมของนายหน้า[^]*Agent account/);
  assert.match(review, /บัญชีรับเงินของผู้ให้เช่า[^]*Landlord account/);
  assert.doesNotMatch(render(value, 3), /Agent account/);
  assert.equal(reservationLetterFieldErrors(value, contractsTh.validation, options).commissionBankAccount, undefined);
  assert.notEqual(reservationLetterFieldErrors({ ...value, commissionBankAccount: 'a'.repeat(161) }, contractsTh.validation, options).commissionBankAccount, undefined);
});
