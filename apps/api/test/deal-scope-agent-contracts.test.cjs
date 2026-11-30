// C1 Task 2: agent-contracts.service.ts reaches leases and leads only through the deal scope helper, so an agent never
// reaches a self owner lease or lead even when created_by_user_id is the agent (Mos review 27 Nov 2026, item 2).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src/agent/contracts/agent-contracts.service.ts'), 'utf8');
const lines = src.split('\n');

/** Lines that still name the agent as creator, with the entity named in the 4 lines before them. */
function creatorLines() {
  const out = [];
  lines.forEach((line, i) => {
    if (!/created_by_user_id(: agentId| = :agentId)/.test(line)) return;
    const ctx = lines.slice(Math.max(0, i - 4), i + 1).join(' ');
    const own = /(\w+)\.created_by_user_id/.exec(line);
    const names = own ? [own[1]] : [...ctx.matchAll(/(\w+Entity)|createQueryBuilder\(["'](\w+)["']\)|\.where\("(\w+)\./g)].map((m) => m[1] || m[2] || m[3]);
    out.push({ line: i + 1, entity: names.at(-1) ?? '?', text: line.trim() });
  });
  return out;
}

test('every lease and lead lookup goes through roomRowScope / roomRowScopeSql', () => {
  assert.ok((src.match(/\.\.\.roomRowScope\(agentId\)/g) ?? []).length >= 38, 'find() lookups');
  assert.ok((src.match(/roomRowScopeSql\(agentId, "(c|lead)"\)/g) ?? []).length >= 4, 'query builders');
  // Review fix (30 Nov 2026): a self owner reservation's appointment is its creator's, on a self owner room.
  assert.match(src, /filter\.source === "self_owner"\n\s+\? "\(c\.created_by_user_id = :agentId AND c\.self_owner_room_id IS NOT NULL\)"/);
  const left = creatorLines().filter(({ entity, text }) =>
    ['LeaseContractEntity', 'LeadEntity', 'c', 'lead'].includes(entity) && !/^created_by_user_id: agentId,$/.test(text)
    && !/self_owner_room_id IS NOT NULL/.test(text));
  assert.deepEqual(left, [], 'lease / lead lookups still keyed on created_by_user_id alone');
});

test('the creator lines left are inserts or other tables (invoices, tenants, rooms, owners, tenancies)', () => {
  const allowed = new Set(['TenantEntity', 'AgentInvoiceEntity', 'AgentCommissionConfirmationEntity', 'PropertyOwnerEntity', 'RentRoomEntity', 'RoomTenancyEntity', 'tenant', 'room', 'LeaseContractEntity', 'LeadEntity']);
  for (const row of creatorLines()) {
    // A bare `created_by_user_id: agentId,` is a value written into a new row (an insert), whatever the table.
    if (row.text === 'created_by_user_id: agentId,' || /self_owner_room_id IS NOT NULL/.test(row.text)) continue;
    assert.ok(allowed.has(row.entity), `line ${row.line}: ${row.entity} ${row.text}`);
    if (['LeaseContractEntity', 'LeadEntity'].includes(row.entity)) assert.equal(row.text, 'created_by_user_id: agentId,', `line ${row.line} must be an insert value`);
  }
});
