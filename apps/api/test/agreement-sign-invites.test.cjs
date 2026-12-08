const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
require('reflect-metadata');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true }, fileName: filename,
}).outputText, filename);
const { AgentContractsService } = require('../src/agent/contracts/agent-contracts.service.ts');
const { AgentContractsController } = require('../src/agent/contracts/agent-contracts.controller.ts');
const { PublicContractSignController } = require('../src/agent/contracts/public-contract-sign.controller.ts');
const { AdminSelfOwnerContractsController } = require('../src/agent/admin-self-owner.controllers.ts');
const { AgreementAttachmentsService, attachmentChecklist } = require('../src/agent/contracts/agreement-attachments.service.ts');
const { AgreementSignInviteEntity } = require('../src/entities/agreement-sign-invite.entity.ts');
const { AgreementSignatureEntity } = require('../src/entities/agreement-signature.entity.ts');
const { LeaseContractEntity } = require('../src/entities/lease-contract.entity.ts');
const { createShareLinkToken, hashShareLinkToken } = require('../src/common/share-link-token.ts');
const { nestykActor } = require('../src/agent/deal-scope.ts');
const { AuthGuard } = require('../src/auth/guards/auth.guard.ts');
const { AuthService } = require('../src/auth/auth.service.ts');
const { Module, UnauthorizedException } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');

const signaturePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEElEQVQImWNgYGD4D8UQBgAd9AP9JAD7OgAAAABJRU5ErkJggg==';
const tokenFrom = (invite) => new URL(invite.url).pathname.split('/').at(-1);
const status = (value) => (error) => error.getStatus?.() === value;

function fixture(overrides = {}) {
  let row = {
    id: 11, rent_room_id: 3, created_by_user_id: 7, tenant_id: 4,
    status: 'draft', contract_no: 'LS202600011', party_snapshot: {},
    data: { leaseAgreement: {
      landlordName: 'Example', issueDate: '2026-12-08', termFrom: '2027-01-01', termTo: '2027-12-31',
      monthlyRent: '10000', advanceAmount: '10000', depositAmount: '20000', latePenalty: '0',
    } },
    template: { form_kind: 'lease' }, receipt_url: null, document_url: null,
    updated_at: new Date(), tenant_signed_at: null, owner_signed_at: null,
    ...overrides,
  };
  let invites = [];
  let log = [];
  const removed = [];
  const files = [{ id: 25, file_name: 'attachment.pdf', document_type_code: 'passport', file_path: '7/11/attachments/a.pdf' }];
  let beforeUpdate = () => {};
  function builder() {
    let inScope = true;
    const q = { getOne: async () => inScope ? { ...row } : null };
    for (const key of ['leftJoinAndSelect', 'setLock', 'andWhere']) q[key] = () => q;
    q.where = (sql, params) => {
      if (params?.agentId) inScope = params.agentId === row.created_by_user_id && row.self_owner_room_id == null;
      if (sql.includes('c.self_owner_room_id IS NOT NULL')) inScope = row.self_owner_room_id != null;
      return q;
    };
    return q;
  }
  const matches = (record, where) => Object.entries(where).every(([key, expected]) => {
    if (expected?.type === 'isNull') return record[key] == null;
    if (expected?.type === 'moreThan') return record[key] > expected.value;
    if (expected?.type === 'raw') return JSON.stringify(record[key] ?? {}) === expected.objectLiteralParameters.expectedData;
    return record[key] === expected;
  });
  const manager = {
    getRepository(entity) {
      if (entity === LeaseContractEntity) return { createQueryBuilder: builder };
      assert.equal(entity, AgreementSignInviteEntity);
      return {
        findOneBy: async (where) => invites.find((item) => matches(item, where)) ?? null,
      };
    },
    async update(entity, where, patch) {
      if (entity === LeaseContractEntity) beforeUpdate();
      const matched = (entity === LeaseContractEntity ? [row] : invites).filter((item) => matches(item, where));
      matched.forEach(item => Object.assign(item, patch));
      return { affected: matched.length };
    },
    async insert(entity, record) {
      if (entity === AgreementSignInviteEntity) invites.push({ id: invites.length + 1, ...record });
      else {
        assert.equal(entity, AgreementSignatureEntity);
        log.push(...record);
      }
    },
  };
  let pending = Promise.resolve();
  const db = {
    getRepository: manager.getRepository,
    manager,
    transaction(fn) {
      const next = pending.then(async () => {
        const original = structuredClone({ row, invites, log });
        try { return await fn(manager); }
        catch (err) { ({ row, invites, log } = original); throw err; }
      });
      pending = next.catch(() => {});
      return next;
    },
  };
  const documents = {
    uploadSignature: async () => ({ path: `7/11/signatures/${createShareLinkToken()}.png` }),
    remove: async (path) => { removed.push(path); },
    signPaths: async (paths, seconds) => {
      assert.equal(seconds, 300);
      return new Map(paths.map(p => [p, 'https://storage.example/signed']));
    },
  };
  const attachments = {
    currentForSigning: async () => files,
    assertReadyForSubject: async () => {},
  };
  const service = new AgentContractsService(db, documents, attachments);
  service.assertReservationAppointment = async () => {};
  // Use a test PDF response while still exercising the current version and document scope checks.
  service.renderPartyPreview = async () => Buffer.from('%PDF-1.7 example');
  return {
    service, files, removed, attachments,
    invite: async (party = 'tenant', actor = 7, locale) => tokenFrom(await service.createSignInvite(actor, 11, { party, locale })),
    body: (preview) => ({ signaturePng, readDocumentIds: preview.documents.map(({ id }) => id) }),
    row: () => row, invites: () => invites, log: () => log, race: (fn) => { beforeUpdate = fn; },
  };
}

test('scoped invites use a 7-day lifetime, store a hash and replace only the same unsigned party', async () => {
  const f = fixture();
  await assert.rejects(() => f.invite('tenant', 9), status(404));
  const owner = await f.invite('owner');
  const before = Date.now();
  const replaced = await f.invite();
  const current = await f.invite();
  assert.notEqual(replaced, current);
  assert.equal(f.invites()[2].token_hash, hashShareLinkToken(current));
  assert.ok(f.invites()[2].expires_at.getTime() >= before + 7 * 86400000);
  assert.ok(f.invites()[2].expires_at.getTime() <= Date.now() + 7 * 86400000);
  assert.equal(f.invites()[2].created_by_user_id, 7);
  assert.ok(f.invites()[1].revoked_at);
  assert.equal(f.invites()[0].revoked_at, null);
  await assert.rejects(() => f.service.publicSignPreview(replaced), status(404));
  assert.equal((await f.service.publicSignPreview(owner)).party, 'owner');
  const selfOwner = fixture({ self_owner_room_id: 8, rent_room_id: null });
  await assert.rejects(() => selfOwner.invite(), status(404));
  await selfOwner.invite('owner', nestykActor(9));
  assert.equal(selfOwner.invites()[0].created_by_user_id, 9);
});

test('malformed, missing and revoked tokens give the same 404, expired links give 410', async () => {
  const f = fixture();
  const token = await f.invite();
  const bad = ['!invalid!', createShareLinkToken(), token];
  f.invites()[0].revoked_at = new Date();
  const messages = [];
  for (const input of bad) {
    await assert.rejects(() => f.service.publicSignPreview(input), error => {
      messages.push(error.message);
      return status(404)(error);
    });
  }
  assert.equal(new Set(messages).size, 1);
  f.invites()[0].revoked_at = null;
  f.invites()[0].expires_at = new Date(Date.now() - 1);
  await assert.rejects(() => f.service.publicSignPreview(token), status(410));
  await assert.rejects(() => f.service.publicSign(token, {}), status(410));
});

test('the public contract and current attachments must be read, and consumed links only show when signing happened', async () => {
  const f = fixture({ owner_signed_at: new Date() });
  const token = await f.invite();
  const preview = await f.service.publicSignPreview(token);
  assert.equal(preview.status, 'pending');
  assert.equal(preview.documents.length, 2);
  assert.ok(preview.documents[0].url.includes('/documents/'));
  assert.equal(preview.documents[1].name, 'attachment.pdf');
  assert.equal(JSON.stringify(preview).includes('file_path'), false);
  const [contract, attachment] = preview.documents;
  await assert.rejects(() => f.service.publicSignDocument(token, '999'), status(404));
  assert.ok((await f.service.publicSignDocument(token, contract.id)).pdf.toString().startsWith('%PDF'));
  assert.deepEqual(await f.service.publicSignDocument(token, attachment.id), { url: 'https://storage.example/signed' });
  await assert.rejects(() => f.service.publicSign(token, { signaturePng, readDocumentIds: [contract.id] }), status(400));
  assert.equal(f.invites()[0].used_at, null);
  f.files[0] = { ...f.files[0], id: 26 };
  await assert.rejects(() => f.service.publicSign(token, f.body(preview)), status(400));
  const refreshed = await f.service.publicSignPreview(token);
  const result = await f.service.publicSign(token, f.body(refreshed));
  assert.equal(f.row().status, 'awaiting_agent_review');
  assert.equal(f.invites()[0].used_at.toISOString(), result.signedAt);
  assert.equal(f.log()[0].sign_invite_id, f.invites()[0].id);
  assert.equal(f.log()[0].signed_by_user_id, null);
  assert.equal(f.log()[0].channel, 'link');
  assert.deepEqual(await f.service.publicSignPreview(token), { status: 'signed', contractNo: 'LS202600011', signedAt: result.signedAt });
  await assert.rejects(() => f.service.publicSign(token, f.body(refreshed)), status(409));
  await assert.rejects(() => f.service.publicSignDocument(token, contract.id), status(404));
  await assert.rejects(() => f.invite(), status(400));
});

test('link and app use the same booking payment and attachment requirements', async () => {
  const f = fixture({ template: { form_kind: 'reservation' } });
  const token = await f.invite();
  const preview = await f.service.publicSignPreview(token);
  assert.equal(preview.signingBlockedReason, 'booking_payment');
  await assert.rejects(() => f.service.publicSign(token, f.body(preview)), /ชำระค่าจอง/);
  assert.equal(f.log().length, 0);
  f.row().receipt_url = '7/11/receipt/receipt.pdf';
  f.attachments.assertReadyForSubject = async () => {
    throw new (require('@nestjs/common').BadRequestException)('กรุณาแนบเอกสารของคุณให้ครบก่อนลงนาม');
  };
  const refreshed = await f.service.publicSignPreview(token);
  assert.equal(refreshed.signingBlockedReason, 'attachments');
  await assert.rejects(() => f.service.publicSign(token, f.body(refreshed)), /กรุณาแนบเอกสาร/);
  assert.equal(f.invites()[0].used_at, null);
});

test('two simultaneous submissions yield one signature and clean up lost uploads', async () => {
  const f = fixture();
  const token = await f.invite();
  const body = f.body(await f.service.publicSignPreview(token));
  const outcomes = await Promise.allSettled([f.service.publicSign(token, body), f.service.publicSign(token, body)]);
  assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(outcomes.find(result => result.status === 'rejected').reason.getStatus(), 409);
  assert.equal(f.log().length, 1);
  assert.equal(f.removed.length, 1);
});

test('a contract changing at the final update rolls back invite consumption and deletes the uploaded signature', async () => {
  const f = fixture();
  const token = await f.invite();
  const preview = await f.service.publicSignPreview(token);
  f.race(() => { f.row().data = { updated: true }; });
  await assert.rejects(() => f.service.publicSign(token, f.body(preview)), status(409));
  assert.equal(f.invites()[0].used_at, null);
  assert.equal(f.log().length, 0);
  assert.equal(f.removed.length, 1);
});

test('current attachments omit removed and superseded copies, and rejection still counts as attached', async () => {
  const documents = [
    { id: 1, subject: 'tenant', document_type_code: 'national_id', removed_at: null, supersedes_document_id: null },
    { id: 2, subject: 'tenant', document_type_code: 'national_id', removed_at: null, supersedes_document_id: 1, review_status: 'rejected' },
    { id: 3, subject: 'owner', document_type_code: 'national_id', removed_at: new Date(), supersedes_document_id: null },
  ];
  const service = new AgreementAttachmentsService({ manager: { find: async () => documents } }, {});
  assert.deepEqual((await service.currentForSigning({ id: 11 })).map(doc => doc.id), [2]);
  const groups = attachmentChecklist(
    [{ group_key: 'tenant_id', label: 'บัตรผู้เช่า', subject: 'tenant', document_type_code: 'national_id' }],
    documents,
  );
  assert.equal(groups[0].complete, true);
});

test('HTTP routes scope invite creation by role and serve PDFs and signed attachments without a session', async (t) => {
  const agent = fixture();
  delete agent.service.renderPartyPreview;
  const admin = fixture({ self_owner_room_id: 8, rent_room_id: null });
  const controllers = [AgentContractsController, AdminSelfOwnerContractsController, PublicContractSignController];
  const contracts = {
    createSignInvite: (actor, ...args) => (typeof actor === 'number' ? agent : admin).service.createSignInvite(actor, ...args),
    publicSignPreview: agent.service.publicSignPreview.bind(agent.service),
    publicSignDocument: agent.service.publicSignDocument.bind(agent.service),
    publicSign: agent.service.publicSign.bind(agent.service),
  };
  t.mock.method(AuthGuard.prototype, 'canActivate', function (context) {
    const request = context.switchToHttp().getRequest();
    const role = request.headers['x-test-role'];
    if (!role) throw new UnauthorizedException();
    request.user = { id: role === 'admin' ? 9 : 7, roleNames: [role] };
    return true;
  });
  class TestModule {}
  // Use the existing role guard and replace session lookup, without reading environment credentials.
  Module({ controllers, providers: [
    { provide: AgentContractsService, useValue: contracts },
    { provide: AuthService, useValue: {} },
  ] })(TestModule);
  const app = await NestFactory.create(TestModule, { logger: false, abortOnError: false });
  app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const root = await app.getUrl();
  const post = (pathname, body, role) => fetch(root + pathname, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(role && { 'x-test-role': role }) },
    body: JSON.stringify(body),
  });
  const agentPath = '/api/v1/agent/contracts/11/sign-invites';
  const adminPath = '/api/v1/admin/self-owner/contracts/11/sign-invites';
  assert.equal((await post(agentPath, { party: 'tenant' })).status, 401);
  assert.equal((await post(agentPath, { party: 'tenant' }, 'tenant')).status, 403);
  assert.equal((await post(adminPath, { party: 'owner' }, 'agent')).status, 403);
  const adminResponse = await post(adminPath, { party: 'owner' }, 'admin');
  assert.equal(adminResponse.status, 201);
  assert.equal(admin.invites()[0].created_by_user_id, 9);
  const response = await post(agentPath, { party: 'tenant', locale: 'en' }, 'agent');
  assert.equal(response.status, 201);
  const invite = await response.json();
  assert.match(new URL(invite.url).pathname, /^\/en\/sign\//);
  const tokenPath = `/api/v1/public/contract-sign/${tokenFrom(invite)}`;
  const previewResponse = await fetch(root + tokenPath);
  assert.equal(previewResponse.status, 200);
  assert.equal(previewResponse.headers.get('cache-control'), 'no-store');
  const preview = await previewResponse.json();
  const contract = await fetch(root + tokenPath + '/documents/' + preview.documents[0].id);
  assert.equal(contract.status, 200);
  assert.equal(contract.headers.get('content-type'), 'application/pdf');
  assert.equal(contract.headers.get('referrer-policy'), 'no-referrer');
  const { PDFDocument } = require('pdf-lib');
  assert.ok((await PDFDocument.load(await contract.arrayBuffer())).getPageCount() > 0);
  const attachment = await fetch(root + tokenPath + '/documents/' + preview.documents[1].id, { redirect: 'manual' });
  assert.equal(attachment.status, 302);
  assert.equal(attachment.headers.get('location'), 'https://storage.example/signed');
  assert.equal((await post(tokenPath, agent.body(preview))).status, 200);
  const signed = await fetch(root + tokenPath);
  assert.deepEqual(Object.keys(await signed.json()).sort(), ['contractNo', 'signedAt', 'status']);
});
