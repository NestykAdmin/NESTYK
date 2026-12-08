// Room UID (QA 14 item 3, Jom 8 Dec 2026): prefix + 2-digit year created (Thai time) + 6-digit room ID.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const loaded = { exports: {} };
const source = fs.readFileSync(path.join(__dirname, '../src/agent-room-detail.ts'), 'utf8');
new Function('exports', ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText)(loaded.exports);
const { formatRoomUid, roomDetailUid } = loaded.exports;

test('the UID is the year created + the 6-digit room ID', () => {
  assert.equal(formatRoomUid('NK', 22, '2026-03-02T05:00:00Z'), 'NK-26000022');
  assert.equal(formatRoomUid('SO', '1000', '2027-06-01T00:00:00Z'), 'SO-27001000');
  assert.equal(formatRoomUid('NK', 1234567, '2026-03-02T05:00:00Z'), 'NK-261234567', 'a larger ID keeps all its digits');
});

test('the year follows Thai time (UTC+7)', () => {
  assert.equal(formatRoomUid('NK', 22, '2026-12-31T16:59:59Z'), 'NK-26000022');
  assert.equal(formatRoomUid('NK', 22, '2026-12-31T17:00:00Z'), 'NK-27000022', 'already 1 Jan 2027 in Bangkok');
});

test('no UID without a valid created date', () => {
  assert.equal(formatRoomUid('NK', 22, null), null);
  assert.equal(formatRoomUid('NK', 22, undefined), null);
  assert.equal(formatRoomUid('NK', 22, 'not a date'), null);
});

test('room detail: an agent room builds NK from its created date; a self owner room brings its own UID', () => {
  assert.equal(roomDetailUid({ id: 22, createdAt: '2026-03-02T05:00:00Z' }), 'NK-26000022');
  assert.equal(roomDetailUid({ id: 22 }), null);
  assert.equal(roomDetailUid({ id: 22, roomUid: 'SO-26000022', createdAt: '2025-01-01T00:00:00Z' }), 'SO-26000022');
  assert.equal(roomDetailUid({ id: 22, roomUid: null, createdAt: '2026-03-02T05:00:00Z' }), null, 'a demo room has none');
});
