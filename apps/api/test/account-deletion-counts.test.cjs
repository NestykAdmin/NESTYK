// Aof (QA) confirmed 3 Nov 2026: an account can be deleted only when no agreement holds it, in any role (tenant,
// landlord, or the agent who manages the deal). The rule itself is agreement-hold.ts (agreement-hold.test.cjs).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
require('reflect-metadata');
require.extensions['.ts'] = (module, filename) => {
  module._compile(ts.transpileModule(require('node:fs').readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true }, fileName: filename,
  }).outputText, filename);
};
const { AuthService } = require('../src/auth/auth.service.ts');
const { bangkokToday } = require('../src/billing/rent-schedule.ts');

/** Bangkok today moved by whole months (dates in fixtures are relative, so the 11/13-month cases never go stale). */
function monthsAgo(n) {
  const [y, m, d] = bangkokToday().split('-').map(Number);
  const at = new Date(Date.UTC(y, m - 1 - n, d));
  return at.toISOString().slice(0, 10);
}
const agreement = (o) => ({ id: 1, form_kind: 'lease', status: 'active', start_date: monthsAgo(1), data: {},
  as_agent: false, as_party: false, lease_started: false, ...o });

function service({ agreements = [], unpaid = 0, review = 0, deposits = 0 } = {}) {
  const queries = [];
  const db = {
    query: async (sql, params) => {
      queries.push({ sql, params });
      if (/tenant_bills/.test(sql)) return [{ unpaid, review }];
      if (/contract_deposit_settlements/.test(sql)) return [{ n: deposits }];
      return agreements;
    },
  };
  const users = { findOne: async () => ({ id: 5, deletion_effective_at: null }) };
  return { auth: new AuthService(users, {}, {}, db), queries };
}
const reasonsOf = async (options) => (await service(options).auth.deletionPreview(5)).reasons;

test('an agent with an open lease cannot delete (open_agent_contract); an agent with only cancelled drafts can', async () => {
  const { auth, queries } = service({ agreements: [agreement({ as_agent: true })] });
  assert.deepEqual(await auth.deletionPreview(5), { blocked: true, reasons: ['open_agent_contract'], scheduledFor: null, deleteNowAvailable: false });
  await assert.rejects(() => auth.scheduleAccountDeletion(5), (e) => e.getStatus() === 409 && e.getResponse().reasons.includes('open_agent_contract'));
  const sql = queries.find((q) => /lease_started/.test(q.sql));
  assert.ok(sql, 'one query reads the agreements of every role');
  assert.deepEqual(sql.params, [5]);
  assert.match(sql.sql, /c\.created_by_user_id = \$1 OR c\.owner_user_id = \$1 OR t\.user_id = \$1/);
  assert.match(sql.sql, /c\.status <> 'cancelled'/);
  assert.deepEqual(await reasonsOf({ agreements: [agreement({ as_agent: true, status: 'cancelled' }), agreement({ id: 2, as_agent: true, status: 'cancelled', form_kind: 'reservation' })] }), []);
});

test('a broker appointment holds the landlord and the agent for 1 year: 11 months cannot delete, 13 months can', async () => {
  const appointment = (months) => agreement({ form_kind: 'broker_appointment', start_date: monthsAgo(months), as_party: true });
  assert.deepEqual(await reasonsOf({ agreements: [appointment(11)] }), ['open_contract']);
  assert.deepEqual(await reasonsOf({ agreements: [appointment(13)] }), []);
  assert.deepEqual(await reasonsOf({ agreements: [{ ...appointment(11), as_party: false, as_agent: true }] }), ['open_agent_contract']);
});

test('an expired lease still waiting for a decision blocks; once the stay is released it does not', async () => {
  const lease = (data) => agreement({ status: 'expired', data, as_party: true });
  assert.deepEqual(await reasonsOf({ agreements: [lease({ undecided: { since: monthsAgo(1) } })] }), ['open_contract']);
  assert.deepEqual(await reasonsOf({ agreements: [lease({})] }), []);
});

test('a booking letter left active after its lease started does not block; one with no lease yet does', async () => {
  const letter = (lease_started) => agreement({ form_kind: 'reservation', as_party: true, lease_started });
  assert.deepEqual(await reasonsOf({ agreements: [letter(true)] }), []);
  assert.deepEqual(await reasonsOf({ agreements: [letter(false)] }), ['open_contract']);
});

test('an unpaid bill and a bill whose slip waits for the agent are told apart', async () => {
  assert.deepEqual(await reasonsOf({ unpaid: 1 }), ['unpaid_bill']);
  assert.deepEqual(await reasonsOf({ review: 1 }), ['bill_awaiting_review']);
  assert.deepEqual(await reasonsOf({ unpaid: 1, review: 2, deposits: 1 }), ['unpaid_bill', 'bill_awaiting_review', 'unrefunded_deposit']);
  const { auth, queries } = service();
  await auth.deletionPreview(5);
  const bills = queries.find((q) => /tenant_bills/.test(q.sql)).sql;
  assert.match(bills, /payment_slip_path IS NOT NULL AND b\.slip_submitted_at IS NOT NULL/);
});

// QA A2/D3: the "account deleted" email goes out only after the login and the profile are really gone.
const emailModule = require('../src/auth/account-deleted-email.ts');
function deletion({ loginError = null, failTransaction = false, avatar = null, roomPhotoUrls = [], referencedRooms = [], roomProperties = [] } = {}) {
  const events = [];
  const user = { id: 5, email: 'ann@example.test', supabase_user_id: 'sb-5', avatar_url: avatar };
  emailModule.notifyAccountDeleted = async (email) => { events.push(`email ${email}`); return true; };
  const counts = async (sql, params) => {
    events.push('check blockers');
    // Final review (26 Nov 2026): the own rooms a lease or a tenancy points at (ON DELETE RESTRICT), locked.
    if (/FROM public\.self_owner_rooms r/.test(sql) && /lease_contracts/.test(sql)) {
      events.push(`read referenced own rooms${/l\.self_owner_room_id = r\.id/.test(sql) && /y\.self_owner_room_id = r\.id/.test(sql) && /room_tenancies y/.test(sql) && /FOR UPDATE OF r/.test(sql) ? ' (leases and tenancies, locked)' : ''}`);
      return referencedRooms.map((id) => ({ id }));
    }
    // QA addendum 3: the buildings of the rooms that go are read first, then removed when no room uses them.
    if (/SELECT DISTINCT s\.properties_id FROM public\.self_owner_rooms s/.test(sql)) {
      events.push(`read own room buildings except ${params[1].join(',') || 'none'}`);
      return roomProperties.map((properties_id) => ({ properties_id }));
    }
    if (/DELETE FROM public\.properties p/.test(sql)) {
      const guarded = /NOT EXISTS \(SELECT 1 FROM public\.rent_rooms x WHERE x\.properties_id = p\.id\)/.test(sql)
        && /NOT EXISTS \(SELECT 1 FROM public\.self_owner_rooms o WHERE o\.properties_id = p\.id\)/.test(sql);
      events.push(`remove unused buildings ${params[0].join(',')}${guarded ? ' (not used by any room)' : ''}`);
      return [];
    }
    if (/self_owner_room_medias/.test(sql)) { events.push(`read own room photos ${/room_medias a/.test(sql) ? 'not in agent rooms' : 'all'}`); return roomPhotoUrls.map((media_url) => ({ media_url })); }
    return /tenant_bills/.test(sql) ? [{ unpaid: 0, review: 0 }] : /contract_deposit_settlements/.test(sql) ? [{ n: 0 }] : [];
  };
  const db = {
    query: async () => { throw new Error('the checks must run inside the deletion transaction'); },
    transaction: async (fn) => {
      const saved = structuredClone(user);
      const manager = {
        query: counts,
        getRepository: (entity) => ({
          findOne: async ({ lock }) => { events.push(`lock user ${lock?.mode}`); return structuredClone(user); },
          delete: async (where) => {
            const except = where.id ? ` except ${where.id.type}:${where.id.value.join(',')}` : '';
            events.push(entity?.name === 'SavedRoomEntity' ? `remove saved rooms ${where.user_id}`
              : entity?.name === 'SelfOwnerRoomEntity' ? `remove own rooms ${where.owner_user_id}${except}`
                : entity?.name === 'SelfOwnerRoomMediaEntity' ? `remove own room media rows ${where.room_id.type}:${where.room_id.value.join(',')}` : 'remove roles');
          },
          update: async (where, patch) => {
            if (failTransaction) throw new Error('database down');
            if (entity?.name === 'SelfOwnerRoomEntity') {
              events.push(`anonymize own rooms ${where.id.type}:${where.id.value.join(',')} ${JSON.stringify(patch)}`);
              return;
            }
            events.push('anonymize user'); Object.assign(user, patch);
          },
        }),
      };
      try { return await fn(manager); } catch (e) { Object.assign(user, saved); throw e; }
    },
  };
  const avatars = { removeOwned: async (id, url) => { events.push(`remove photo ${id} ${url}`); return true; } };
  const roomPhotos = { removeOwnedPhotos: async (id, urls) => { events.push(`remove room photos ${id} ${urls.join(',')}`); return urls.length; } };
  const auth = new AuthService({}, {}, {}, db, avatars, roomPhotos);
  auth.adminClient = () => ({ auth: { admin: { deleteUser: async () => { events.push('delete login'); return { error: loginError }; } } } });
  return { auth, events, user };
}

// AUTH-3 (review R11): deleting keeps the users row (anonymized), so its saved rooms are removed here, not by CASCADE.
// The same goes for a self owner's own rooms (20 Nov 2026 review): their contact name, phone and LINE go with them.
test('the deleted email is sent after the login and the profile are gone, and never when deleting fails', async () => {
  const ok = deletion();
  assert.deepEqual(await ok.auth.deleteAccount(5), { deleted: true });
  assert.deepEqual(ok.events.filter((e) => !e.startsWith('check')), ['lock user pessimistic_write', 'delete login', 'remove roles', 'remove saved rooms 5', 'read own room photos not in agent rooms', 'read referenced own rooms (leases and tenancies, locked)', 'read own room buildings except none', 'remove own rooms 5', 'anonymize user', 'email ann@example.test']);

  const login = deletion({ loginError: { message: 'Supabase is down' } });
  await assert.rejects(() => login.auth.deleteAccount(5), (e) => e.getStatus() === 503);
  assert.ok(!login.events.some((e) => e.startsWith('email')), 'no email when the login could not be deleted');

  const profile = deletion({ failTransaction: true });
  await assert.rejects(() => profile.auth.deleteAccount(5), /database down/);
  assert.ok(!profile.events.some((e) => e.startsWith('email')), 'no email when the profile was not cleared');
});

test('A9: deletion locks the user row and checks the blockers inside that transaction; a second request sends nothing again', async () => {
  const h = deletion();
  await h.auth.deleteAccount(5);
  const lock = h.events.indexOf('lock user pessimistic_write');
  const check = h.events.indexOf('check blockers');
  assert.ok(lock >= 0 && check > lock, 'the blockers are read after the row lock, in the transaction');
  assert.ok(check < h.events.indexOf('delete login'));
  h.events.length = 0;
  // The second of two taps waits for the lock, then finds the account already deleted.
  assert.deepEqual(await h.auth.deleteAccount(5), { deleted: true });
  assert.deepEqual(h.events, ['lock user pessimistic_write'], 'no second login deletion, no second email');
});

test('the profile photo leaves the public bucket once the account is deleted, and only then', async () => {
  const url = 'https://x.supabase.co/storage/v1/object/public/profile-avatars/5/a.jpg';
  const ok = deletion({ avatar: url });
  await ok.auth.deleteAccount(5);
  assert.deepEqual(ok.events.slice(-2), ['email ann@example.test', `remove photo 5 ${url}`]);
  const failed = deletion({ avatar: url, failTransaction: true });
  await assert.rejects(() => failed.auth.deleteAccount(5));
  assert.ok(!failed.events.some((e) => e.startsWith('remove photo')));
  const none = deletion();
  await none.auth.deleteAccount(5);
  assert.ok(!none.events.some((e) => e.startsWith('remove photo')));
});

// Follow-up (23 Nov 2026): a self owner's room photos sit in the public bucket too; they go once the account is gone,
// except a photo an agent room (kept after deletion) also uses.
test('the self owner room photos leave the bucket once the account is deleted, and only then', async () => {
  const urls = ['https://x.supabase.co/storage/v1/object/public/property-images/5/a.jpg', 'https://x.supabase.co/storage/v1/object/public/property-images/5/b.jpg'];
  const ok = deletion({ roomPhotoUrls: urls });
  await ok.auth.deleteAccount(5);
  assert.ok(ok.events.includes('read own room photos not in agent rooms'), 'photos also used by an agent room stay');
  assert.ok(ok.events.indexOf('read own room photos not in agent rooms') < ok.events.indexOf('remove own rooms 5'), 'read before the rows go');
  assert.equal(ok.events.at(-1), `remove room photos 5 ${urls.join(',')}`);
  assert.ok(ok.events.indexOf('email ann@example.test') < ok.events.length - 1, 'after the account is gone');
  const failed = deletion({ roomPhotoUrls: urls, failTransaction: true });
  await assert.rejects(() => failed.auth.deleteAccount(5));
  assert.ok(!failed.events.some((e) => e.startsWith('remove room photos')));
  const none = deletion();
  await none.auth.deleteAccount(5);
  assert.ok(!none.events.some((e) => e.startsWith('remove room photos')));
});

// Final review (26 Nov 2026): lease_contracts.self_owner_room_id and room_tenancies.self_owner_room_id are ON DELETE
// RESTRICT. A self owner room a lease or a tenancy points at stays for the contract's record, anonymized (no contact,
// unlisted, no photos); only the other rooms are deleted. Agent rooms are not touched (they are not the user's rows).
test('own rooms a lease or a tenancy points at are anonymized and kept; the others are deleted', async () => {
  const urls = ['https://x.supabase.co/storage/v1/object/public/property-images/5/a.jpg'];
  const h = deletion({ referencedRooms: [41, 43], roomPhotoUrls: urls });
  assert.deepEqual(await h.auth.deleteAccount(5), { deleted: true });
  const steps = h.events.filter((e) => !e.startsWith('check'));
  assert.deepEqual(steps, [
    'lock user pessimistic_write', 'delete login', 'remove roles', 'remove saved rooms 5', 'read own room photos not in agent rooms',
    'read referenced own rooms (leases and tenancies, locked)',
    'remove own room media rows in:41,43',
    `anonymize own rooms in:41,43 ${JSON.stringify({ contact_name: '', contact_phone: '', contact_line_id: null, contact_facebook: null, visibility: 'private' })}`,
    'read own room buildings except 41,43',
    'remove own rooms 5 except not:41,43',
    'anonymize user', 'email ann@example.test', `remove room photos 5 ${urls.join(',')}`,
  ]);
  // No referenced room: every own room goes, as before.
  const none = deletion();
  await none.auth.deleteAccount(5);
  assert.ok(none.events.includes('remove own rooms 5'));
  assert.ok(!none.events.some((e) => e.startsWith('anonymize own rooms') || e.startsWith('remove own room media rows')));
});

// QA addendum 3: the buildings (address, coordinates) of the rooms that go do not stay behind, unless a kept room or
// another room still uses them (the SQL checks both room tables).
test('account deletion removes the buildings of the deleted own rooms that no room uses any more', async () => {
  const h = deletion({ referencedRooms: [41], roomProperties: [7, 8] });
  await h.auth.deleteAccount(5);
  const steps = h.events.filter((e) => !e.startsWith('check'));
  assert.deepEqual(steps.slice(steps.indexOf('read own room buildings except 41'), steps.indexOf('anonymize user')), [
    'read own room buildings except 41', 'remove own rooms 5 except not:41', 'remove unused buildings 7,8 (not used by any room)',
  ]);
});

test('a booking letter of a self owner room counts its lease as started (same room on either column)', async () => {
  const { auth, queries } = service();
  await auth.deletionPreview(5);
  const sql = queries.find((q) => /lease_started/.test(q.sql)).sql;
  assert.match(sql, /\(l\.rent_room_id = c\.rent_room_id OR l\.self_owner_room_id = c\.self_owner_room_id\)/);
});

test('the scheduled deletion job runs on one API instance at a time (advisory lock)', async () => {
  const run = (locked) => {
    const calls = [];
    const runner = {
      connect: async () => calls.push('connect'),
      query: async (sql) => { calls.push(sql.includes('pg_try_advisory_lock') ? 'try lock' : sql.includes('pg_advisory_unlock') ? 'unlock' : sql); return [{ locked }]; },
      release: async () => calls.push('release'),
    };
    const qb = { where: () => qb, andWhere: () => qb, getMany: async () => { calls.push('find due'); return []; } };
    const auth = new AuthService({ createQueryBuilder: () => qb }, {}, {}, { createQueryRunner: () => runner });
    return { auth, calls };
  };
  const first = run(true);
  assert.equal(await first.auth.deleteDueAccounts(new Date()), 0);
  assert.deepEqual(first.calls, ['connect', 'try lock', 'find due', 'unlock', 'release']);
  const other = run(false);
  assert.equal(await other.auth.deleteDueAccounts(new Date()), 0);
  assert.deepEqual(other.calls, ['connect', 'try lock', 'release'], 'another instance holds the job: skip it');
});

// "Delete now" is for QA only (Jom, 3 Nov 2026): off unless ALLOW_IMMEDIATE_ACCOUNT_DELETION=true. A scheduled
// deletion retries itself the next night, so production keeps only that one.
test('delete now answers 404 unless ALLOW_IMMEDIATE_ACCOUNT_DELETION=true; the preview tells the app', async (t) => {
  const previous = process.env.ALLOW_IMMEDIATE_ACCOUNT_DELETION;
  t.after(() => { if (previous === undefined) delete process.env.ALLOW_IMMEDIATE_ACCOUNT_DELETION; else process.env.ALLOW_IMMEDIATE_ACCOUNT_DELETION = previous; });
  for (const value of [undefined, 'false', '1', 'TRUE']) {
    if (value === undefined) delete process.env.ALLOW_IMMEDIATE_ACCOUNT_DELETION; else process.env.ALLOW_IMMEDIATE_ACCOUNT_DELETION = value;
    const off = deletion();
    await assert.rejects(() => off.auth.deleteAccountNow(5), (e) => e.getStatus() === 404 && e.getResponse().code === 'IMMEDIATE_DELETION_UNAVAILABLE', String(value));
    assert.deepEqual(off.events, [], 'nothing is touched');
    assert.equal((await service().auth.deletionPreview(5)).deleteNowAvailable, false);
  }
  process.env.ALLOW_IMMEDIATE_ACCOUNT_DELETION = 'true';
  const on = deletion();
  assert.deepEqual(await on.auth.deleteAccountNow(5), { deleted: true });
  assert.ok(on.events.includes('delete login'));
  assert.equal((await service().auth.deletionPreview(5)).deleteNowAvailable, true);
  // The route goes through the switch; the scheduled job keeps calling deleteAccount itself.
  const controller = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/auth/auth.controller.ts'), 'utf8');
  assert.match(controller, /@Delete\('account'\)[\s\S]{0,200}?this\.authService\.deleteAccountNow\(user\.id\)/);
  const example = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../../.env.api.example'), 'utf8');
  assert.match(example, /^ALLOW_IMMEDIATE_ACCOUNT_DELETION=false$/m);
});
