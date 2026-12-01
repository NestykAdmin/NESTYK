// Round B (Jom 30 Nov 2026): viewing requests and saved rooms take a self owner room, and a request records the admin
// who took it. Project plans/2026-11-30-self-owner-viewing-requests.md, Task 1.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', '..', '..');
const sql = fs.readFileSync(path.join(root, 'supabase/migrations/20261130100000_self_owner_viewing_saved.sql'), 'utf8');
const body = sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');
const entity = (name) => fs.readFileSync(path.join(__dirname, '..', 'src/entities', name), 'utf8');

test('viewing_requests: one room of either kind, CASCADE with the self owner room, one open request per room', () => {
  assert.match(body, /ALTER TABLE public\.viewing_requests ALTER COLUMN rent_room_id DROP NOT NULL;/);
  assert.match(body, /ALTER TABLE public\.viewing_requests ADD COLUMN self_owner_room_id integer;/);
  assert.match(body, /viewing_requests_self_owner_room_id_fkey FOREIGN KEY \(self_owner_room_id\) REFERENCES public\.self_owner_rooms \(id\) ON DELETE CASCADE/);
  assert.match(body, /chk_viewing_requests_one_room CHECK \(num_nonnulls\(rent_room_id, self_owner_room_id\) = 1\)/);
  assert.match(body, /CREATE INDEX idx_viewing_requests_self_owner_room_id ON public\.viewing_requests \(self_owner_room_id\);/);
  assert.match(body, /CREATE UNIQUE INDEX uq_viewing_requests_open_per_self_owner_room ON public\.viewing_requests \(requester_user_id, self_owner_room_id\)\s+WHERE status IN \('new', 'awaiting_agent', 'agent_handling', 'admin_handling', 'scheduled'\);/);
  assert.match(body, /ALTER TABLE public\.viewing_requests ADD COLUMN handled_by_user_id integer;/);
  assert.match(body, /viewing_requests_handled_by_user_id_fkey FOREIGN KEY \(handled_by_user_id\) REFERENCES public\.users \(id\) ON DELETE SET NULL/);
});

test('saved_rooms: one room of either kind, CASCADE, saved once per account', () => {
  assert.match(body, /ALTER TABLE public\.saved_rooms ALTER COLUMN rent_room_id DROP NOT NULL;/);
  assert.match(body, /ALTER TABLE public\.saved_rooms ADD COLUMN self_owner_room_id integer;/);
  assert.match(body, /saved_rooms_self_owner_room_id_fkey FOREIGN KEY \(self_owner_room_id\) REFERENCES public\.self_owner_rooms \(id\) ON DELETE CASCADE/);
  assert.match(body, /chk_saved_rooms_one_room CHECK \(num_nonnulls\(rent_room_id, self_owner_room_id\) = 1\)/);
  assert.match(body, /CREATE INDEX idx_saved_rooms_self_owner_room_id ON public\.saved_rooms \(self_owner_room_id\);/);
  assert.match(body, /saved_rooms_user_self_owner_room_key UNIQUE \(user_id, self_owner_room_id\)/);
});

test('the migration carries an undo and touches nothing else', () => {
  assert.match(sql, /-- Undo/);
  assert.doesNotMatch(body, /DROP TABLE|DELETE FROM|UPDATE public\./);
});

test('entities match the migration (db:check compares them)', () => {
  const viewing = entity('viewing-request.entity.ts');
  assert.match(viewing, /@Check\('chk_viewing_requests_one_room', 'num_nonnulls\(rent_room_id, self_owner_room_id\) = 1'\)/);
  assert.match(viewing, /@Index\('uq_viewing_requests_open_per_self_owner_room', \['requester_user_id', 'self_owner_room_id'\]/);
  assert.match(viewing, /@Column\(\{ type: 'int', nullable: true \}\)\s+rent_room_id: number \| null;/);
  assert.match(viewing, /@Index\('idx_viewing_requests_self_owner_room_id'\)\s+@Column\(\{ type: 'int', nullable: true \}\)\s+self_owner_room_id: number \| null;/);
  assert.match(viewing, /foreignKeyConstraintName: 'viewing_requests_self_owner_room_id_fkey'/);
  assert.match(viewing, /handled_by_user_id: number \| null;/);
  assert.match(viewing, /foreignKeyConstraintName: 'viewing_requests_handled_by_user_id_fkey'/);
  const saved = entity('saved-room.entity.ts');
  assert.match(saved, /@Check\('chk_saved_rooms_one_room', 'num_nonnulls\(rent_room_id, self_owner_room_id\) = 1'\)/);
  assert.match(saved, /@Unique\('saved_rooms_user_self_owner_room_key', \['user_id', 'self_owner_room_id'\]\)/);
  assert.match(saved, /@Index\('idx_saved_rooms_self_owner_room_id'\)\s+@Column\(\{ type: 'int', nullable: true \}\)\s+self_owner_room_id: number \| null;/);
  assert.match(saved, /foreignKeyConstraintName: 'saved_rooms_self_owner_room_id_fkey'/);
});

test('round B fix: handled_by_user_id has an index (its FK is ON DELETE SET NULL), in its own migration', () => {
  const extra = fs.readFileSync(path.join(root, 'supabase/migrations/20261130110000_viewing_requests_handled_by_index.sql'), 'utf8');
  assert.match(extra, /CREATE INDEX idx_viewing_requests_handled_by_user_id ON public\.viewing_requests \(handled_by_user_id\);/);
  assert.match(extra, /-- Undo: DROP INDEX public\.idx_viewing_requests_handled_by_user_id;/);
  assert.match(entity('viewing-request.entity.ts'), /@Index\('idx_viewing_requests_handled_by_user_id'\)\s+@Column\(\{ type: 'int', nullable: true \}\)\s+handled_by_user_id: number \| null;/);
});
