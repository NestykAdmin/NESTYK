// Review R3 #2 (Mos 4 Dec 2026): the admin deal viewing dialog keeps a request viewing's note read only and never
// sends it, since the API refuses a changed note on a viewing tied to a viewing request.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, 'agent-web/AdminDealViewingDialog.web.tsx'), 'utf8');

test('a request viewing note is read only and left out of the update', () => {
  const pattern = new RegExp(source.match(/REQUEST_VIEWING_NOTE = \/(.+)\/;/)[1]);
  assert.equal(pattern.test('จากคำร้องนัดดูห้อง #12'), true);
  assert.equal(pattern.test('นัดเพิ่ม'), false);
  assert.match(source, /disabled=\{busy \|\| noteLocked\}/);
  assert.match(source, /noteLocked \? \{ scheduledAt \} : \{ scheduledAt, note: note\.trim\(\) \|\| null \}/);
});
