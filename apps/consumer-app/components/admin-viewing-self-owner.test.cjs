// Round B fixes (Jom 30 Nov 2026): the admin queue tells a self owner room ("so-<id>") apart from an agent room with the
// same number, finds it by "so-6", and shows the owner's name and phone to arrange the viewing.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.join(__dirname, '..', '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function loadTs(file) {
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', source)(require, mod, mod.exports);
  return mod.exports;
}

test('search finds a request by the room\'s public id', () => {
  const lib = loadTs(path.join(__dirname, '..', 'lib', 'admin-viewing-requests.ts'));
  const base = { id: 1, status: 'new', contact: { name: 'Mint', phone: '0812345678', email: null }, room: { id: 6, title: 'The Line', number: null } };
  const list = [{ ...base, room: { ...base.room, publicId: 'so-6' } }, { ...base, id: 2, room: { ...base.room, publicId: '6' } }];
  assert.deepEqual(lib.filterRequests(list, lib.tabOf('new'), 'so-6').map((r) => r.id), [1]);
});

test('the detail shows the room number (not the room code), the self owner label and the owner\'s phone', () => {
  const page = read('apps/consumer-app/components/agent-web/AdminViewingRequestsPage.web.tsx');
  // Jom 1 Dec 2026: admin sees the room number, in the queue and the detail; the public room code is not shown.
  assert.match(page, /current\.room\.number \? <span>\{fillTemplate\(copy\.roomNumber, \{ number: current\.room\.number \}\)\}<\/span> : null/);
  assert.match(page, /<span className="avr-item-room">\{request\.room\.title\}\{request\.room\.number \? ` · \$\{fillTemplate\(copy\.roomNumber, \{ number: request\.room\.number \}\)\}` : ""\}<\/span>/);
  assert.doesNotMatch(page, /copy\.roomCode/);
  assert.match(page, /current\.room\.publicId\?\.startsWith\("so-"\)\s*\?\s*copy\.selfOwnerRoom/);
  assert.match(page, /request\.ownerContact\s*\?\s*fillTemplate\(copy\.ownerSelf, \{ name: request\.ownerContact\.name \}\)/);
  assert.match(page, /current\.ownerContact \? \(/);
  assert.match(page, /<dt>\{copy\.ownerPhone\}<\/dt>/);
  assert.match(page, /href=\{`tel:\$\{current\.ownerContact\.phone\.replace\(/);
});

test('the new labels are in 4 languages and the Thai ones have no English', () => {
  const want = {
    th: ['ห้องที่เจ้าของลงประกาศเอง', 'ห้อง {number}', 'เจ้าของห้อง {name}', 'เบอร์เจ้าของห้อง'],
    en: ['Room listed by its owner', 'Room {number}', 'Owner {name}', 'Owner phone'],
    ja: ['オーナー自身が掲載した物件', '部屋番号 {number}', 'オーナー {name}', 'オーナーの電話番号'],
    zh: ['业主自行发布的房源', '房间号 {number}', '业主 {name}', '业主电话'],
  };
  const keys = ['selfOwnerRoom', 'roomNumber', 'ownerSelf', 'ownerPhone'];
  const types = read('packages/i18n/src/types.ts');
  for (const key of keys) assert.match(types, new RegExp(`${key}: string;`));
  for (const [locale, texts] of Object.entries(want)) {
    const file = read(`packages/i18n/src/locales/${locale}.ts`);
    keys.forEach((key, i) => assert.ok(file.includes(`${key}: '${texts[i]}'`), `${locale} ${key}`));
  }
  for (const text of want.th) assert.doesNotMatch(text.replace(/\{\w+\}/g, ''), /[A-Za-z]/);
});

test('Jom 30 Nov 2026: "รับดูแลเอง" asks first, then takes the request', () => {
  const page = read('apps/consumer-app/components/agent-web/AdminViewingRequestsPage.web.tsx');
  assert.match(page, /type Dialog = null \| "forward" \| "schedule" \| "close" \| "cancel" \| "take";/);
  assert.match(page, /else if \(action === "take"\) openDialog\("take"\);/);
  assert.doesNotMatch(page, /action === "take"\) void run/);
  assert.match(page, /open=\{dialog === "take"\}[\s\S]*?title=\{copy\.takeTitle\}[\s\S]*?description=\{copy\.takeBody\}[\s\S]*?testID="adminViewing\.takeDialog"[\s\S]*?onClick=\{\(\) => void run\(\{ action: "take" \}\)\}[\s\S]*?\{copy\.takeConfirm\}/);
  const want = {
    th: ['รับดูแลคำร้องนี้ใช่ไหม', 'คุณจะถูกบันทึกเป็นผู้รับนัดของคำร้องนี้ ผู้ดูแลระบบคนอื่นจะเห็นชื่อคุณ และเปลี่ยนภายหลังไม่ได้', 'รับดูแล'],
    en: ['Take this request?', 'You will be recorded as the admin who took this request. Other admins will see your name, and it cannot be changed later.', 'Take it'],
    ja: ['この依頼を担当しますか', 'あなたがこの依頼の担当者として記録されます。他の管理者にも名前が表示され、後から変更できません。', '担当する'],
    zh: ['要接手这个请求吗', '你将被记录为这个请求的负责人。其他管理员会看到你的名字，之后无法更改。', '接手'],
  };
  const keys = ['takeTitle', 'takeBody', 'takeConfirm'];
  for (const key of keys) assert.match(read('packages/i18n/src/types.ts'), new RegExp(`${key}: string;`));
  for (const [locale, texts] of Object.entries(want)) {
    const file = read(`packages/i18n/src/locales/${locale}.ts`);
    keys.forEach((key, i) => assert.ok(file.includes(`${key}: '${texts[i]}'`), `${locale} ${key}`));
  }
});
