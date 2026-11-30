// C1 (Jom 30 Nov 2026, Project plans/2026-11-30-self-owner-admin-deals-c1.md): one scope helper for every deal path.
// An agent reaches only its own work on agent rooms; a "nestyk" actor (any admin) reaches the work on self owner rooms.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
require('reflect-metadata');
require.extensions['.ts'] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true }, fileName: filename,
  }).outputText, filename);
};
const root = path.join(__dirname, '..', '..', '..');
const sql = fs.readFileSync(path.join(root, 'supabase/migrations/20261130120000_self_owner_deal_rooms.sql'), 'utf8');
const body = sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');
const entity = (name) => fs.readFileSync(path.join(__dirname, '..', 'src/entities', name), 'utf8');
const S = require('../src/agent/deal-scope.ts');

test('migration: leads, deal_offers, lead_viewings and deal_cancellations can point at a self owner room', () => {
  for (const [table, onDelete] of [['leads', 'SET NULL'], ['deal_offers', 'RESTRICT'], ['lead_viewings', 'CASCADE'], ['deal_cancellations', 'RESTRICT']]) {
    assert.match(body, new RegExp(`ALTER TABLE public\\.${table} ADD COLUMN self_owner_room_id integer;`), table);
    assert.match(body, new RegExp(`${table}_self_owner_room_id_fkey FOREIGN KEY \\(self_owner_room_id\\) REFERENCES public\\.self_owner_rooms \\(id\\) ON DELETE ${onDelete}`), table);
    assert.match(body, new RegExp(`CREATE INDEX idx_${table}_self_owner_room_id ON public\\.${table} \\(self_owner_room_id\\);`), table);
  }
  assert.match(body, /chk_leads_one_room CHECK \(num_nonnulls\(rent_room_id, self_owner_room_id\) <= 1\)/);
  assert.match(body, /CREATE UNIQUE INDEX uq_leads_one_booked_per_self_owner_room ON public\.leads \(self_owner_room_id\) WHERE \(status\)::text = 'booked'::text AND booking_released_at IS NULL;/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'src/entities/lead.entity.ts'), 'utf8'), /uq_leads_one_booked_per_self_owner_room", \["self_owner_room_id"\], \{ unique: true, where: "\(\(status\)::text = 'booked'::text\) AND \(booking_released_at IS NULL\)" \}/);
  for (const table of ['deal_offers', 'lead_viewings', 'deal_cancellations']) {
    assert.match(body, new RegExp(`ALTER TABLE public\\.${table} ALTER COLUMN rent_room_id DROP NOT NULL;`), table);
    assert.match(body, new RegExp(`chk_${table}_one_room CHECK \\(num_nonnulls\\(rent_room_id, self_owner_room_id\\) = 1\\)`), table);
  }
  assert.match(body, /CREATE UNIQUE INDEX uq_deal_offers_one_open_self_owner ON public\.deal_offers \(lead_id, self_owner_room_id\)/);
  assert.match(sql, /-- Undo/);
  assert.doesNotMatch(body, /DROP TABLE|DELETE FROM|UPDATE public\./);
});

test('entities match the migration', () => {
  for (const [file, table] of [['lead.entity.ts', 'leads'], ['deal-offer.entity.ts', 'deal_offers'], ['lead-viewing.entity.ts', 'lead_viewings'], ['deal-cancellation.entity.ts', 'deal_cancellations']]) {
    const src = entity(file);
    assert.match(src, /self_owner_room_id: number \| null;/, file);
    assert.ok(src.includes(`foreignKeyConstraintName: "${table}_self_owner_room_id_fkey"`) || src.includes(`foreignKeyConstraintName: '${table}_self_owner_room_id_fkey'`), file);
    assert.ok(src.includes(`idx_${table}_self_owner_room_id`), file);
  }
  for (const file of ['deal-offer.entity.ts', 'lead-viewing.entity.ts', 'deal-cancellation.entity.ts']) {
    assert.match(entity(file), /rent_room_id: number \| null;/, file);
  }
});

test('actors: a number is an agent; nestyk is an admin acting for NESTYK', () => {
  assert.deepEqual(S.toActor(7), { kind: 'agent', userId: 7 });
  assert.deepEqual(S.toActor({ kind: 'nestyk', userId: 1 }), { kind: 'nestyk', userId: 1 });
  assert.equal(S.isNestyk(7), false);
  assert.equal(S.isNestyk(S.nestykActor(1)), true);
});

test('find() scope: agent = own rows on agent rooms; nestyk = rows on self owner rooms, whoever made them', () => {
  const agent = S.roomRowScope(7);
  assert.equal(agent.created_by_user_id, 7);
  assert.equal(agent.self_owner_room_id._type, 'isNull');
  const nestyk = S.roomRowScope(S.nestykActor(1));
  assert.equal('created_by_user_id' in nestyk, false);
  assert.equal(nestyk.self_owner_room_id._type, 'not');
  assert.equal(nestyk.self_owner_room_id._value._type, 'isNull');
});

test('SQL scope: the same rule for query builders, with the usual agent parameter name (:agentId), so existing query doubles still read it', () => {
  assert.deepEqual(S.roomRowScopeSql(7, 'c'), { sql: '(c.created_by_user_id = :agentId AND c.self_owner_room_id IS NULL)', params: { agentId: 7 } });
  assert.deepEqual(S.roomRowScopeSql(S.nestykActor(1), 'c'), { sql: '(c.self_owner_room_id IS NOT NULL)', params: {} });
  const tenant = S.tenantScopeSql(7, 't');
  assert.equal(tenant.sql, '(t.created_by_user_id = :agentId AND NOT EXISTS (SELECT 1 FROM leads dsl WHERE dsl.id = t.lead_id AND dsl.self_owner_room_id IS NOT NULL))');
  assert.deepEqual(tenant.params, { agentId: 7 });
  assert.equal(S.tenantScopeSql(S.nestykActor(1), 't').sql, '(EXISTS (SELECT 1 FROM leads dsl WHERE dsl.id = t.lead_id AND dsl.self_owner_room_id IS NOT NULL))');
});
