// QA item 8 (4 Dec 2026): the broker appointment form of a self owner room needs the commission, an amount or
// months of rent, exactly one of them and above 0. Agent forms keep the old rule (both blank is fine).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function loadFields() {
  const source = fs.readFileSync(path.join(__dirname, 'BrokerAppointmentFields.tsx'), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText;
  const loaded = { exports: {} };
  const stub = (name) => {
    if (name === 'react') return require('react');
    if (name === 'react-native') return { Text: 'p', View: 'div' };
    if (name === '@nestyk/ui/native') return { MobileInput: 'input', useMobileTheme: () => ({ theme: {} }) };
    if (name === '@nestyk/i18n') return { useLocale: () => ({}) };
    if (name === './DesktopFieldGrid') return { DesktopFieldGrid: 'div', DesktopGridField: 'div' };
    if (name === '../lib/identity-number') {
      const idLoaded = { exports: {} };
      const idSource = fs.readFileSync(path.join(__dirname, '../lib/identity-number.ts'), 'utf8');
      new Function('require', 'module', 'exports', ts.transpileModule(idSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(require, idLoaded, idLoaded.exports);
      return idLoaded.exports;
    }
    throw new Error(`Unexpected dependency: ${name}`);
  };
  new Function('require', 'module', 'exports', code)(stub, loaded, loaded.exports);
  return loaded.exports;
}

const { brokerAppointmentFieldErrors, emptyBrokerAppointmentForm } = loadFields();
const messages = { required: 'required', dateFormat: 'date', commissionEither: 'either', commissionPositive: 'positive', landlordIdMissing: 'landlordId', landlordIdThai: 'thaiId', landlordIdFormat: 'idFormat', nationalityMissing: 'nationality' };
const form = (commission) => ({
  ...emptyBrokerAppointmentForm(), issueDate: '2026-12-04', landlordFirstName: 'QA', landlordNationality: 'ไทย', landlordId: '1101700203450', brokerCompany: 'NESTYK',
  brokerContact: 'QA Admin', propertyLine: 'E2E-SO-DEV-1', landlordAddress: '1 Owner Road', ...commission,
});
const selfOwner = { requireCommission: true };

test('self owner: one of amount or months, above 0', () => {
  assert.deepEqual(brokerAppointmentFieldErrors(form({ commissionMonths: '1' }), messages, selfOwner), {});
  assert.deepEqual(brokerAppointmentFieldErrors(form({ commissionFee: '20,000' }), messages, selfOwner), {});
  assert.deepEqual(brokerAppointmentFieldErrors(form({}), messages, selfOwner), { commissionFee: 'either' });
  assert.deepEqual(brokerAppointmentFieldErrors(form({ commissionFee: '1', commissionMonths: '1' }), messages, selfOwner), { commissionFee: 'either' });
  assert.deepEqual(brokerAppointmentFieldErrors(form({ commissionMonths: '0' }), messages, selfOwner), { commissionMonths: 'positive' });
  assert.deepEqual(brokerAppointmentFieldErrors(form({ commissionFee: 'abc' }), messages, selfOwner), { commissionFee: 'positive' });
});

test('agent: both blank is still fine, both filled is not', () => {
  assert.deepEqual(brokerAppointmentFieldErrors(form({}), messages), {});
  assert.deepEqual(brokerAppointmentFieldErrors(form({ commissionFee: '1', commissionMonths: '1' }), messages), { commissionFee: 'either' });
});

test('the contracts screen requires it on a self owner tenant', () => {
  const src = fs.readFileSync(path.join(__dirname, 'ContractsScreen.tsx'), 'utf8');
  assert.match(src, /const selfOwnerDeal = tenant\?\.selfOwnerRoomId != null;/);
  assert.equal(src.match(/brokerAppointmentFieldErrors\([a-zA-Z]+, tc\.validation, \{ requireCommission: selfOwnerDeal \}\)/g).length, 2);
});

test('the new message is in all four languages', () => {
  for (const lang of ['th', 'en', 'ja', 'zh']) {
    const src = fs.readFileSync(path.join(__dirname, `../../../packages/i18n/src/locales/contracts/${lang}.ts`), 'utf8');
    assert.match(src, /commissionPositive: '/, lang);
  }
});

// QA 14 item 10 (8 Dec 2026): the landlord ID number is required, a Thai landlord uses the Thai ID only.
test('the landlord ID number is required, Thai ID only for a Thai landlord', () => {
  assert.deepEqual(brokerAppointmentFieldErrors(form({ commissionMonths: '1', landlordId: '' }), messages, selfOwner), { landlordId: 'landlordId' });
  assert.deepEqual(brokerAppointmentFieldErrors(form({ commissionMonths: '1', landlordId: 'AA1234567', landlordNationality: 'Thai' }), messages, selfOwner), { landlordId: 'thaiId' });
  assert.deepEqual(brokerAppointmentFieldErrors(form({ commissionMonths: '1', landlordId: 'AA1234567', landlordNationality: 'Japanese' }), messages, selfOwner), {});
});

// A8 (Mos, QA SIT 8 Dec 2026): the landlord's nationality is required; the broker's stays optional (defaults to ไทย).
test('the landlord nationality is required, the broker nationality is not', () => {
  for (const landlordNationality of ['', '   '])
    assert.deepEqual(brokerAppointmentFieldErrors(form({ commissionMonths: '1', landlordNationality }), messages, selfOwner), { landlordNationality: 'nationality' });
  assert.deepEqual(brokerAppointmentFieldErrors(form({ commissionMonths: '1', brokerNationality: '' }), messages, selfOwner), {});
  const src = fs.readFileSync(path.join(__dirname, 'BrokerAppointmentFields.tsx'), 'utf8');
  assert.match(src, /\{ key: "landlordNationality", required: true \}/, 'the field shows *');
  assert.match(src, /\{ key: "brokerNationality" \}/);
});

test('A3: the appointment starts without a landlord address and marks the field as required', () => {
  assert.equal(emptyBrokerAppointmentForm().landlordAddress, '');
  for (const landlordAddress of ['', '  ']) {
    assert.deepEqual(brokerAppointmentFieldErrors(form({ landlordAddress }), messages), { landlordAddress: 'required' });
    assert.deepEqual(brokerAppointmentFieldErrors(form({ landlordAddress, commissionMonths: '1' }), messages, selfOwner), { landlordAddress: 'required' });
  }
  const src = fs.readFileSync(path.join(__dirname, 'BrokerAppointmentFields.tsx'), 'utf8');
  assert.match(src, /\{ key: "landlordAddress", required: true, multiline: true \}/);
});
