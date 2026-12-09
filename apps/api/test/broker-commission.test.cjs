// QA item 8 (4 Dec 2026): a self owner room's broker appointment names its commission, an amount or months of
// rent, exactly one of them; the PDF prints "-" in the other blank. Agent appointments may leave both blank.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }, fileName: filename }).outputText, filename);
const { validateBrokerAppointment } = require('../src/agent/contracts/broker-appointment.ts');
const { commissionBlanks } = require('../src/agent/contracts/broker-appointment-pdf.ts');

const form = (commission) => ({
  documentNo: '', issueDate: '2026-12-04', landlordName: 'QA Self Owner', landlordFirstName: 'QA', landlordLastName: 'Self Owner',
  landlordNationality: 'ไทย', landlordId: '1101700203450', landlordAddress: '1 Owner Road', landlordPhone: '', brokerCompany: 'NESTYK', brokerContact: 'QA Admin',
  brokerNationality: '', brokerId: '', brokerPhone: '', brokerAddress: '', propertyLine: 'E2E-SO-DEV-1', monthlyRent: '15000',
  leaseMonths: '12', commissionFee: '', commissionMonths: '', landlordSignName: '', brokerSignName: '', ...commission,
});
const message = (fn) => { try { fn(); } catch (e) { return e.message; } return null; };
const selfOwner = { requireCommission: true };

test('a self owner appointment takes months or an amount, one of them, above 0', () => {
  assert.equal(validateBrokerAppointment(form({ commissionMonths: '1' }), selfOwner).commissionMonths, '1');
  assert.equal(validateBrokerAppointment(form({ commissionFee: '20,000' }), selfOwner).commissionFee, '20,000');
  assert.equal(validateBrokerAppointment(form({ commissionMonths: '1.5' }), selfOwner).commissionMonths, '1.5');
  assert.match(message(() => validateBrokerAppointment(form({}), selfOwner)), /อย่างใดอย่างหนึ่ง/);
  assert.match(message(() => validateBrokerAppointment(form({ commissionFee: '1', commissionMonths: '1' }), selfOwner)), /อย่างใดอย่างหนึ่ง/);
  for (const bad of ['0', '-1', 'abc', '1 เดือน', '0.0'])
    assert.match(message(() => validateBrokerAppointment(form({ commissionMonths: bad }), selfOwner)), /มากกว่า 0/, bad);
  assert.match(message(() => validateBrokerAppointment(form({ commissionFee: '0' }), selfOwner)), /มากกว่า 0/);
});

test('an agent appointment may still leave the commission blank, but not fill both', () => {
  assert.equal(validateBrokerAppointment(form({})).commissionFee, '');
  assert.match(message(() => validateBrokerAppointment(form({ commissionFee: '1', commissionMonths: '1' }))), /อย่างใดอย่างหนึ่ง/);
});

test('the PDF prints "-" in the commission blank that was not chosen', () => {
  assert.deepEqual(commissionBlanks({ commissionFee: '', commissionMonths: '1' }), { commissionFee: '-', commissionMonths: '1' });
  assert.deepEqual(commissionBlanks({ commissionFee: '20000', commissionMonths: '' }), { commissionFee: '20,000', commissionMonths: '-' });
  assert.deepEqual(commissionBlanks({ commissionFee: '', commissionMonths: '' }), { commissionFee: '', commissionMonths: '' });
});

test('the save path requires it for self owner leads and the defaults start at 1 month of the room rent', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/agent/contracts/agent-contracts.service.ts'), 'utf8');
  assert.match(src, /validateBrokerAppointment\(rawData\.brokerAppointment, \{\s*requireCommission: lead\?\.self_owner_room_id != null,/);
  const defaults = src.slice(src.indexOf('async brokerAppointmentDefaults('), src.indexOf('async leaseDefaults('));
  assert.match(defaults, /selfOwnerRoomForLease\(/);
  assert.match(defaults, /commissionMonths: selfOwner \? "1" : ""/);
  // QA 14 item 7 (Dec 2026): the rent and term the landlord confirmed in the offer come before the room's price rows.
  assert.match(defaults, /const offer = await this\.leadOffer\(agentId, leadId\);/);
  assert.match(defaults, /offer \? plainAmount\(offer\.monthly_rent\) : fromRoom\.monthlyRent/);
  assert.match(defaults, /offer \? String\(offer\.term_months\) : fromRoom\.leaseMonths/);
  const tenants = fs.readFileSync(path.join(__dirname, '../src/agent/tenants/agent-tenants.service.ts'), 'utf8');
  assert.match(tenants, /selfOwnerRoomId: t\.lead\?\.self_owner_room_id \?\? null/);
});
