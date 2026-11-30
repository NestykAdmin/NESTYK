// Self owner rooms on the guest web (round A, Jom 30 Nov 2026): rooms "so-<id>" open like agent rooms, but saving
// and asking to view come in round B, so their buttons stay off on these rooms.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function loadTs(file) {
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', source)(require, mod, mod.exports);
  return mod.exports;
}
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const ref = loadTs(path.join(__dirname, 'public-room-ref.ts'));

test('isSelfOwnerRoomId: only "so-" and a room number', () => {
  assert.equal(ref.isSelfOwnerRoomId('so-6'), true);
  assert.equal(ref.isSelfOwnerRoomId('so-2147483647'), true);
  for (const id of ['6', 'so-', 'so-0', 'SO-6', 'so-6abc', ' so-6', 'so-2147483648', '']) assert.equal(ref.isSelfOwnerRoomId(id), false, id);
});

test('the heart shows only on rooms that can be saved (agent ids)', () => {
  const source = read('app/components/guest/FavoriteButton.tsx');
  assert.match(source, /import \{[^}]*isSavedRoomId[^}]*\} from '[^']*guest-saved'/);
  assert.match(source, /if \(!isSavedRoomId\(roomId\)\) return null;/);
});

test('the room page leaves out the viewing card and both viewing buttons on a self owner room', () => {
  const source = read('app/[locale]/(marketplace)/rooms/[id]/page.tsx');
  assert.match(source, /const canAskViewing = !isSelfOwnerRoomId\(room\.id\);/);
  assert.match(source, /canAskViewing \? <RoomViewingCard /);
  assert.equal((source.match(/canAskViewing \? <RoomViewingButton /g) ?? []).length, 2);
});
