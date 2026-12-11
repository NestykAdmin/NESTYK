const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
require('reflect-metadata');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(require('node:fs').readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true }, fileName: filename }).outputText, filename);
const { isValidThaiId, identityNumberProblem, normalizeIdentityNumber, isThaiNationality, IDENTITY_NUMBER_MESSAGES } = require('../src/common/identity-number.ts');
const { validateReservationLetter, TENANT_ID_REQUIRED } = require('../src/agent/contracts/reservation-letter.ts');

// C3 (Aof, 22 Oct 2026): the person is matched by ID number only, so the number has to be right.
test('Thai ID check digit', () => {
  // Sum of digit x weight (13..2) over the first 12 digits, then (11 - sum % 11) % 10 is the 13th digit:
  // 1234567890121: 352, 352 % 11 = 0, 11 % 10 = 1 · 3101234567893: 261, % 11 = 8, 3 · 1100100000000: 34, % 11 = 1, 10 % 10 = 0.
  for (const id of ['1234567890121', '3101234567893', '1100100000000']) assert.equal(isValidThaiId(id), true, id);
  for (const id of ['1234567890123', '1234567890120', '123456789012', '12345678901211', '123456789012a', '']) assert.equal(isValidThaiId(id), false, id);
  // Every wrong last digit of a valid number fails.
  for (let d = 0; d <= 9; d++) assert.equal(isValidThaiId(`123456789012${d}`), d === 1, `last digit ${d}`);
});

test('identity number problems: format, Thai ID when 13 digits or a Thai national', () => {
  assert.equal(normalizeIdentityNumber(' e 1234-5678 '), 'E12345678');
  for (const n of ['ไทย', 'Thai', ' THAI ', 'TH', 'tha', 'สัญชาติไทย']) assert.equal(isThaiNationality(n), true, n);
  for (const n of ['', null, 'British', 'Thailand-born Lao']) assert.equal(isThaiNationality(n), false, String(n));
  assert.equal(identityNumberProblem('1-2345-67890-12-1', 'ไทย'), null);
  assert.equal(identityNumberProblem('1 2345 67890 12 1'), null);
  assert.equal(identityNumberProblem('1-2345-67890-12-3'), 'thai_id', 'with no nationality, 13 digits are a Thai ID');
  assert.equal(identityNumberProblem('1-2345-67890-12-3', 'ไทย'), 'thai_id');
  assert.equal(identityNumberProblem('900101-1234567', 'Korean'), null, 'another nationality with 13 digits (a Korean ID) is not checked as a Thai ID');
  assert.equal(identityNumberProblem('E12345678', 'ไทย'), 'thai_id', 'a Thai national gives the Thai ID');
  assert.equal(identityNumberProblem('E12345678', 'British'), null);
  assert.equal(identityNumberProblem('AB/123-45', ''), null);
  for (const bad of ['ab', '1234', '-1234567', 'E1234567!', 'a'.repeat(101)]) assert.equal(identityNumberProblem(bad, ''), 'format', bad);
  assert.ok(IDENTITY_NUMBER_MESSAGES.format && IDENTITY_NUMBER_MESSAGES.thai_id);
});

const letter = { tenantName: 'Pim Sukjai', tenantNationality: 'ไทย', landlordName: 'Owner', landlordId: '1101700203450', landlordNationality: 'ไทย', project: 'Condo', issueDate: '2026-10-22', reservationPayment: '5,000' };
const fill = (patch) => {
  const out = {};
  for (const key of ['documentNo', 'tenantName', 'tenantPhone', 'tenantId', 'tenantNationality', 'landlordName', 'landlordPhone', 'landlordId', 'landlordNationality', 'agentName', 'companyName', 'agentPhone', 'project', 'address', 'unitNo', 'floor', 'area', 'beds', 'baths', 'termMonths', 'termFrom', 'termTo', 'monthlyRent', 'advanceMonths', 'advanceAmount', 'depositMonths', 'depositAmount', 'reservationPayment', 'reservationWords', 'balanceDue', 'payee', 'paymentMethod', 'bankAccount', 'tenantSignName', 'landlordSignName', 'agentSignName', 'issueDate']) out[key] = '';
  return { ...out, ...letter, ...patch };
};

test('a reservation letter needs the tenant ID number, and a valid one', () => {
  assert.equal(validateReservationLetter(fill({ tenantId: '1-2345-67890-12-1', tenantNationality: 'ไทย' })).tenantId, '1-2345-67890-12-1');
  assert.equal(validateReservationLetter(fill({ tenantId: 'E12345678', tenantNationality: 'British' })).tenantId, 'E12345678');
  assert.equal(validateReservationLetter(fill({ tenantId: '9001011234567', tenantNationality: 'Korean' })).tenantId, '9001011234567');
  for (const tenantId of ['', '   '])
    assert.throws(() => validateReservationLetter(fill({ tenantId })), (e) => e.getStatus() === 400 && e.getResponse().code === 'TENANT_ID_REQUIRED' && e.message === TENANT_ID_REQUIRED);
  for (const [tenantId, tenantNationality, message] of [['1234567890123', 'ไทย', IDENTITY_NUMBER_MESSAGES.thai_id], ['E12345678', 'ไทย', IDENTITY_NUMBER_MESSAGES.thai_id], ['ab', 'British', IDENTITY_NUMBER_MESSAGES.format]])
    assert.throws(() => validateReservationLetter(fill({ tenantId, tenantNationality })),
      (e) => e.getStatus() === 400 && e.getResponse().code === 'TENANT_ID_INVALID' && e.message.startsWith(message) && e.message.includes('แก้ในข้อมูลผู้เช่า'), `${tenantId} / ${tenantNationality}`);
  // The other required fields are still checked first.
  assert.throws(() => validateReservationLetter(fill({ tenantId: '', project: '' })), (e) => e.message === 'กรุณากรอกข้อมูลที่จำเป็นให้ครบ');
});

// QA 14 item 10 (8 Dec 2026): every agent document needs the landlord's number; a Thai landlord uses the Thai ID only.
const { validateBrokerAppointment } = require('../src/agent/contracts/broker-appointment.ts');
const { validateLeaseAgreement, emptyLeaseAgreement } = require('../src/agent/contracts/lease-agreement.ts');
const reservation = (patch) => validateReservationLetter(fill({ tenantId: 'E12345678', tenantNationality: 'British', ...patch }));
const broker = (patch) => validateBrokerAppointment({ documentNo: '', issueDate: '2026-12-08', landlordName: 'Owner', landlordFirstName: 'Owner', landlordLastName: 'One',
  landlordNationality: 'ไทย', landlordId: '', landlordAddress: '1 Owner Road', landlordPhone: '', brokerCompany: 'NESTYK', brokerContact: 'Agent', brokerNationality: '', brokerId: '',
  brokerPhone: '', brokerAddress: '', propertyLine: 'Condo', monthlyRent: '15000', leaseMonths: '12', commissionFee: '', commissionMonths: '', landlordSignName: '', brokerSignName: '', ...patch });
const lease = (patch) => validateLeaseAgreement({ ...emptyLeaseAgreement(), issueDate: '2026-12-08', landlordName: 'Owner', landlordNationality: 'ไทย', tenantName: 'Tenant', tenantNationality: 'ไทย', project: 'Condo',
  termFrom: '2027-01-01', termTo: '2027-12-31', monthlyRent: '25000', depositAmount: '50000', landlordAddress: '1 Owner Road', ...patch });
test('the reservation letter, broker appointment and lease all need the landlord ID, Thai ID only for Thai landlords', () => {
  for (const [name, validate] of [['reservation', reservation], ['broker', broker], ['lease', lease]]) {
    assert.equal(validate({ landlordId: '1101700203450', landlordNationality: 'ไทย' }).landlordId, '1101700203450', name);
    assert.equal(validate({ landlordId: 'E12345678', landlordNationality: 'British' }).landlordId, 'E12345678', name);
    for (const landlordId of ['', '   '])
      assert.throws(() => validate({ landlordId }), (e) => e.getStatus() === 400 && e.getResponse().code === 'LANDLORD_ID_REQUIRED', `${name} empty`);
    for (const [landlordId, landlordNationality] of [['E12345678', 'ไทย'], ['E12345678', 'Thai'], ['1234567890123', 'ไทย']])
      assert.throws(() => validate({ landlordId, landlordNationality }), (e) => e.getStatus() === 400 && e.getResponse().code === 'LANDLORD_ID_INVALID', `${name} ${landlordId} / ${landlordNationality}`);
  }
});

// A8 (Mos, QA SIT 8 Dec 2026): the reservation letter, broker appointment and lease need the tenant's and the landlord's
// nationality (the broker's defaults to ไทย). Only a save checks it, so an older document without one still makes its PDF.
test('the reservation letter, broker appointment and lease need the nationality of the tenant and the landlord', () => {
  const tenantFirst = 'กรุณาเพิ่มสัญชาติในข้อมูลผู้เช่าก่อน';
  const cases = [
    ['reservation', reservation, 'tenantNationality', tenantFirst],
    ['reservation', reservation, 'landlordNationality', 'กรุณาระบุสัญชาติของผู้ให้เช่า'],
    ['broker', broker, 'landlordNationality', 'กรุณาระบุสัญชาติของผู้ให้เช่า'],
    ['lease', lease, 'landlordNationality', 'กรุณาระบุสัญชาติของผู้ให้เช่า'],
    ['lease', lease, 'tenantNationality', 'กรุณาระบุสัญชาติของผู้เช่า'],
  ];
  for (const [name, validate, key, message] of cases)
    for (const value of ['', '   '])
      assert.throws(() => validate({ [key]: value }),
        (e) => e.getStatus() === 400 && e.getResponse().code === 'NATIONALITY_REQUIRED' && e.getResponse().field === key && e.message === message,
        `${name} ${key} ${JSON.stringify(value)}`);
  // The nationality is asked for before the number, since the number's format depends on it.
  assert.throws(() => reservation({ tenantNationality: '', tenantId: '' }), (e) => e.getResponse().code === 'NATIONALITY_REQUIRED');
  assert.throws(() => lease({ landlordNationality: '', landlordId: '' }), (e) => e.getResponse().code === 'NATIONALITY_REQUIRED');
  // The broker's own nationality stays optional.
  assert.equal(broker({ landlordId: '1101700203450', brokerNationality: '' }).brokerNationality, '');
  assert.equal(lease({ landlordId: '1101700203450', tenantNationality: 'British' }).tenantNationality, 'British');
});

test('A3: saving a broker appointment or lease requires a nonblank landlord address', () => {
  for (const validate of [broker, lease]) {
    for (const landlordAddress of ['', ' \t ', undefined, null]) {
      assert.throws(() => validate({ landlordId: '1101700203450', landlordAddress }),
        (e) => e.getStatus() === 400 && e.getResponse().code === 'LANDLORD_ADDRESS_REQUIRED' && e.getResponse().field === 'landlordAddress');
    }
    assert.equal(validate({ landlordId: '1101700203450', landlordAddress: '  23 Owner Road  ' }).landlordAddress, '23 Owner Road');
  }
});

test('an older reservation letter, broker appointment and lease without nationality or landlord address still make their PDFs', async () => {
  const { createReservationLetterPdf } = require('../src/agent/contracts/reservation-pdf.ts');
  const { createBrokerAppointmentPdf } = require('../src/agent/contracts/broker-appointment-pdf.ts');
  const { createLeaseAgreementPdf } = require('../src/agent/contracts/lease-agreement-pdf.ts');
  const noNationality = { tenantNationality: '', landlordNationality: '' };
  const pdfs = [
    await createReservationLetterPdf({ ...reservation({}), ...noNationality }),
    await createBrokerAppointmentPdf({ ...broker({ landlordId: '1101700203450' }), landlordNationality: '', landlordAddress: '' }),
    await createLeaseAgreementPdf({ ...lease({ landlordId: '1101700203450' }), ...noNationality, landlordAddress: '' }),
  ];
  for (const bytes of pdfs) assert.equal(Buffer.from(bytes).subarray(0, 5).toString('latin1'), '%PDF-');
});
