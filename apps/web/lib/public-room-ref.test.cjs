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

test('round B (Jom 30 Nov 2026): self owner rooms can be saved, so the heart shows on them too', () => {
  const saved = loadTs(path.join(__dirname, 'guest-saved.ts'));
  assert.equal(saved.isSavedRoomId('so-6'), true);
  assert.equal(saved.savedRoomUrl('so-6'), '/api/me/saved-rooms/so-6');
  for (const bad of ['so-', 'so-0', 'SO-6', 'so-6x', 'so-2147483648', ' so-6']) assert.equal(saved.isSavedRoomId(bad), false, bad);
});

test('round B: the room page shows the viewing card and both viewing buttons on every room', () => {
  const source = read('app/[locale]/(marketplace)/rooms/[id]/page.tsx');
  assert.doesNotMatch(source, /canAskViewing|isSelfOwnerRoomId/);
  assert.match(source, /<RoomViewingCard moveIn=\{moveIn\} room=\{viewingRoom\} \/>/);
  assert.equal((source.match(/<RoomViewingButton room=\{viewingRoom\}/g) ?? []).length, 2);
});
