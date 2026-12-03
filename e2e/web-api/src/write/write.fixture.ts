import { test as base, expect, type APIRequestContext, type APIResponse, type PlaywrightWorkerArgs } from '@playwright/test';
import { ApiClient } from '../api/api-client';
import { AuthApi } from '../api/auth.api';
import { LeadsApi } from '../api/leads.api';
import { LeadsWriteApi } from '../api/leads-write.api';
import { LifecycleAgentApi, LifecyclePartyApi } from '../api/lifecycle-write.api';
import { BillsApi } from '../api/bills.api';
import { ContractsApi } from '../api/contracts.api';
import { LeadMatchingApi } from '../api/lead-matching.api';
import { ListingsApi } from '../api/listings.api';
import { AgentRoomsApi } from '../api/rooms.api';
import { PublicRoomShareApi, RoomShareLinksApi } from '../api/share-links.api';
import { TenantsApi } from '../api/tenants.api';
import { LeadViewingsApi } from '../api/viewings.api';
import { SelfOwnerRoomsApi } from '../api/self-owner-rooms.api';
import { PartyContractsApi } from '../api/party-contracts.api';
import { env } from '../config/env';
import { allQaAccounts, malformedSelfOwnerUuidVariables, qaAccounts, qaAgent2, qaAuthorization, qaE2eLandlord, qaE2eTenant, qaSelfOwner, qaSelfOwner2, type QaAccount } from '../config/qa-accounts';
import { isDeployed, isSit } from '../config/target';
import { assertEnvFileStorageIsLocal, assertWriteSetupDone, TEAM_DB_VARIABLE } from './write-guard';

/**
 * fixture ของเทสที่เขียนข้อมูล ต่อจาก @playwright/test ตรง ๆ (ไม่ใช่ src/fixtures/api.fixture.ts)
 * เทสใน tests/write จึงมีแค่ผู้เรียกที่ประกาศในไฟล์นี้ ไม่มี agent, qa หรือ apiAs ที่ข้ามตัวกันได้
 *   writer    = ผู้เรียกที่ล็อกอินด้วย qa-agent (เทสลีด) ใช้ได้ทั้งใน beforeAll, afterAll และตัวเทส (ขอบเขต worker)
 *   crossAgent = qa-agent (owner) กับ qa-agent2 (intruder) ของเทสข้ามนายหน้า (ขอบเขต worker)
 *   agent2Auth = เส้นทาง /auth ของ qa-agent2 สำหรับเทสรูปโปรไฟล์ (ขอบเขต worker)
 *   shareWriter = qa-agent (ห้อง รายการห้อง ลิงก์แชร์) กับผู้เปิดหน้าแชร์สาธารณะที่ไม่ล็อกอิน สำหรับเทสลิงก์แชร์ห้อง (ขอบเขต worker)
 *   lifecycle = ผู้เรียก 3 บทบาทของเทสวงจรเช่าห้อง: qa-agent, qa-e2e-tenant และ qa-e2e-landlord (ขอบเขต worker)
 *               qa-e2e-tenant กับ qa-e2e-landlord ต้องตั้ง E2E_QA_E2E_TENANT_UUID กับ E2E_QA_E2E_LANDLORD_UUID (เทสข้ามก่อนถึง fixture ถ้าไม่ได้ตั้ง)
 *               และถ้า TEAM_DB_WRITES_AGREED เป็น false ตรวจ SUPABASE_URL ใน .env.api ก่อนสร้างผู้เรียก (assertEnvFileStorageIsLocal)
 *   fixtureParties = qa-agent (รวมรายการผู้เช่า) กับ qa-tenant และ qa-landlord ของไฟล์ข้อมูลตั้งต้น (ขอบเขต worker)
 *               ตรวจที่เก็บไฟล์แบบเดียวกับ lifecycle
 *   ตรวจตัวกันก่อนสร้างผู้เรียกทุกตัว ถ้าไม่ผ่าน เทสหยุดก่อนส่งคำขอ
 */

/** ตัวเรียกที่เทสเขียนข้อมูลใช้: อ่านลีด อ่านห้อง และเส้นทางที่เขียนลีด */
export interface WriterSession {
  leads: LeadsApi;
  listings: ListingsApi;
  leadsWrite: LeadsWriteApi;
}

/** ผู้เรียก 3 บทบาทของเทสวงจรเช่าห้อง (tests/write/rental-lifecycle.write.spec.ts) */
export interface LifecycleSession {
  agent: LifecycleAgentApi;
  tenant: LifecyclePartyApi;
  landlord: LifecyclePartyApi;
}

/** ผู้เรียกของ tests/write/prod-fixtures.write.spec.ts: qa-agent กับคู่สัญญาของ FX-003 (qa-tenant, qa-landlord) */
export interface FixtureSession {
  agent: LifecycleAgentApi;
  agentTenants: TenantsApi;
  tenant: LifecyclePartyApi;
  landlord: LifecyclePartyApi;
}

/** ตัวเรียกของนายหน้า 1 คนในเทสข้ามนายหน้า (tests/write/cross-agent.write.spec.ts) */
export interface CrossAgentApis {
  leads: LeadsApi;
  leadsWrite: LeadsWriteApi;
  viewings: LeadViewingsApi;
  matching: LeadMatchingApi;
  listings: ListingsApi;
  rooms: AgentRoomsApi;
  shareLinks: RoomShareLinksApi;
  tenants: TenantsApi;
  contracts: ContractsApi;
  bills: BillsApi;
  lifecycle: LifecycleAgentApi;
}

/** ผู้เรียกของเทสลิงก์แชร์ห้อง (tests/write/share-links.write.spec.ts) */
export interface ShareWriterSession {
  listings: ListingsApi;
  rooms: AgentRoomsApi;
  shareLinks: RoomShareLinksApi;
  /** เปิดหน้าแชร์สาธารณะโดยไม่ส่งบัตรผ่าน (คืนผลที่ไม่มี URL) */
  publicShares: PublicRoomShareApi;
}

/**
 * ผู้เรียกของเทสห้อง self-owner (tests/write/self-owner-rooms.write.spec.ts)
 *   ownerA = qa-self-owner, ownerB = qa-self-owner2 ; others = บทบาทอื่นที่ตั้ง uuid แล้ว (qa-agent เสมอ, qa-tenant qa-landlord qa-admin qa-guest ถ้าตั้ง)
 *   anonymous = ไม่ส่งบัตรผ่าน ; publicSearch = GET public/rooms/search โดยไม่ส่งบัตรผ่าน (public-rooms.controller.ts ไม่มี guard)
 */
export interface SelfOwnerSession {
  ownerA: SelfOwnerRoomsApi;
  ownerB: SelfOwnerRoomsApi;
  others: Array<{ who: string; rooms: SelfOwnerRoomsApi }>;
  anonymous: SelfOwnerRoomsApi;
  publicSearch: (q: string) => Promise<APIResponse>;
}

/**
 * ผู้เรียก /contracts/mine ของเทสสัญญา self-owner (tests/write/self-owner-contracts.write.spec.ts)
 *   ownerA = qa-self-owner (เจ้าของห้องของสัญญาที่ scripts/db-self-owner-contracts.cjs สร้าง) ; ownerB = qa-self-owner2 (ไม่มีสัญญา)
 *   tenant = qa-tenant (ผู้เช่าของสัญญาเหล่านั้น) ; landlord = qa-landlord ; เป็น null ถ้ายังไม่ได้ตั้ง uuid ของบัญชีนั้น
 */
export interface SelfOwnerContractsSession {
  ownerA: PartyContractsApi;
  ownerB: PartyContractsApi;
  tenant: PartyContractsApi | null;
  landlord: PartyContractsApi | null;
}

/** owner = qa-agent (เจ้าของข้อมูล ใช้อ่านก่อนกับหลัง) ; intruder = qa-agent2 (ส่งคำขอที่ต้องถูกปฏิเสธ) */
export interface CrossAgentSession {
  owner: CrossAgentApis;
  intruder: CrossAgentApis;
}

function crossAgentApis(client: ApiClient): CrossAgentApis {
  return {
    leads: new LeadsApi(client),
    leadsWrite: new LeadsWriteApi(client),
    viewings: new LeadViewingsApi(client),
    matching: new LeadMatchingApi(client),
    listings: new ListingsApi(client),
    rooms: new AgentRoomsApi(client),
    shareLinks: new RoomShareLinksApi(client),
    tenants: new TenantsApi(client),
    contracts: new ContractsApi(client),
    bills: new BillsApi(client),
    lifecycle: new LifecycleAgentApi(client),
  };
}

interface WriteWorkerFixtures {
  writer: WriterSession;
  lifecycle: LifecycleSession;
  fixtureParties: FixtureSession;
  crossAgent: CrossAgentSession;
  agent2Auth: AuthApi;
  shareWriter: ShareWriterSession;
  selfOwners: SelfOwnerSession;
  selfOwnerContracts: SelfOwnerContractsSession;
  /** รหัสรอบที่ write-global-setup ตั้ง */
  runId: string;
}

/** สร้างตัวส่งคำขอด้วยหัว Authorization ของบัญชี QA 1 บัญชี (null = ไม่ล็อกอิน) baseURL ต้องปิดท้ายด้วย / (ดู relativePath ใน api-client.ts) */
function contextFor(playwright: PlaywrightWorkerArgs['playwright'], authorization: string | null): Promise<APIRequestContext> {
  return playwright.request.newContext({
    baseURL: `${env.apiBaseUrl}/`,
    extraHTTPHeaders: authorization === null ? { Accept: 'application/json' } : { Accept: 'application/json', Authorization: authorization },
  });
}

/**
 * หัว Authorization ของบัญชี: ระบบเดิมใช้บัตรผ่านนักพัฒนา (Bearer dev|uuid|email) ส่วน E2E_ENV=sit ใช้ token จากการล็อกอินด้วยรหัสผ่าน
 *   ที่ global-setup ทำไว้ (qaAuthorization ใน src/config/qa-accounts.ts) หยุดพร้อมชื่อตัวแปรถ้ายังไม่ได้ตั้ง uuid
 *   หรือบน SIT ถ้าบัญชีนั้นล็อกอินไม่ผ่าน
 */
function authorizationOf(account: Pick<QaAccount, 'uuid' | 'uuidVariable' | 'email'>): string {
  return qaAuthorization(account);
}

/**
 * E2E_ENV=sit ยอมเฉพาะ fixtureParties (tests/write/prod-fixtures.write.spec.ts) ตามที่ Mos อนุญาต fixture อื่นหยุดก่อนสร้างผู้เรียก
 *   เป็นด่านที่ 2 ต่อจาก testMatch ใน playwright.write.config.ts
 */
function refuseOnSit(fixture: string): void {
  if (isSit()) {
    throw new Error(`หยุดก่อนเรียก API: fixture ${fixture} ใช้บน SIT ไม่ได้ (E2E_ENV=sit ยอมเฉพาะ fixtureParties ของไฟล์ prod-fixtures.write.spec.ts)`);
  }
  // E2E_ENV=dev: ด่านที่ 2 ต่อจาก assertWriteEnvironment (write-guard.ts) ช่วงแรกบน dev ไม่มี fixture ไหนเขียนได้
  if (isDeployed()) {
    throw new Error(`หยุดก่อนเรียก API: fixture ${fixture} ใช้บน dev ไม่ได้ (ช่วงแรกบน dev อ่านอย่างเดียว ขั้นที่ 167)`);
  }
}


/**
 * ตัวกันของเทส self-owner ทั้งห้องและสัญญา (fixture selfOwners กับ selfOwnerContracts)
 *   ตาราง self_owner_* และสัญญาของห้อง self-owner มีเฉพาะฐานในเครื่อง จึงยอมเฉพาะ E2E_WRITE_DB=local
 */
function assertSelfOwnerLocal(): void {
  // ตาราง self_owner_* มีเฉพาะฐานที่รัน migration 20261120081500 แล้ว: ฐานในเครื่องของ QA (30 พ.ย. 2026)
  //   Supabase dev ยังไม่มี (Mos 25 พ.ย. 2026) และเลยวันเขียน PROD แล้ว จึงยอมเฉพาะ E2E_WRITE_DB=local
  //   (assertWriteSetupDone ตรวจแล้วว่า .env.api ชี้ฐานเดียวกับค่านี้)
  if (process.env[TEAM_DB_VARIABLE] !== 'local') {
    throw new Error(`หยุดก่อนเรียก API: เทส self-owner (ห้องและสัญญา) รันได้เฉพาะ ${TEAM_DB_VARIABLE}=local (ตาราง self_owner_* มีเฉพาะฐานในเครื่อง)`);
  }
  // ที่เก็บไฟล์: ตัวกันที่ทำงานจริงคือ runId (assertTeamWriteTarget บังคับให้ SUPABASE_URL ใน .env.api เป็นฐานเดียวกับ local: write-guard.ts:253-265)
  //   assertEnvFileStorageIsLocal ไม่ตรวจอะไรตั้งแต่ทีมตกลงให้เขียนฐานทีม (TEAM_DB_WRITES_AGREED, write-guard.ts:128) เรียกไว้เผื่อค่านั้นกลับเป็น false
  assertEnvFileStorageIsLocal();
  const malformed = malformedSelfOwnerUuidVariables();
  if (malformed.length) throw new Error(`หยุดก่อนเรียก API: uuid รูปแบบผิด: ${malformed.join(', ')}`);
  // เจ้าของ 2 คนต้องเป็นคนละบัญชี และไม่ซ้ำกับบัญชีบทบาทอื่น ไม่อย่างนั้นเคสเจ้าของต่างคน (SOR-003 ถึง 006) ไม่มีความหมาย
  //   เทียบแบบตัวพิมพ์เล็ก เพราะตัวตรวจรูปแบบไม่สนตัวพิมพ์ (qa-accounts.ts:50) และคอลัมน์ uuid ของ PostgreSQL ก็ไม่สน
  const known = allQaAccounts().flatMap((account) => (account.uuid === null ? [] : [account.uuid.toLowerCase()]));
  const owners = [qaSelfOwner.uuid, qaSelfOwner2.uuid].flatMap((uuid) => (uuid === null ? [] : [uuid.toLowerCase()]));
  if (new Set(owners).size !== owners.length || owners.some((uuid) => known.includes(uuid))) {
    throw new Error(`หยุดก่อนเรียก API: ${qaSelfOwner.uuidVariable} กับ ${qaSelfOwner2.uuidVariable} ต้องเป็นคนละบัญชี และไม่ซ้ำกับบัญชี qa-* อื่น`);
  }
}

export const test = base.extend<object, WriteWorkerFixtures>({
  runId: [
    async ({}, use) => {
      await use(assertWriteSetupDone());
    },
    { scope: 'worker' },
  ],

  writer: [
    async ({ playwright, runId }, use) => {
      refuseOnSit('writer');
      // ขอ runId ไว้เพื่อให้ตัวกันทำงานก่อนสร้างผู้เรียกเสมอ
      void runId;
      const context = await contextFor(playwright, authorizationOf(qaAccounts.agent));
      const client = new ApiClient(context);
      await use({ leads: new LeadsApi(client), listings: new ListingsApi(client), leadsWrite: new LeadsWriteApi(client) });
      await context.dispose();
    },
    { scope: 'worker' },
  ],

  lifecycle: [
    async ({ playwright, runId }, use) => {
      refuseOnSit('lifecycle');
      void runId;
      // เทสนี้อัปโหลดไฟล์ ถ้าค่าคงที่เป็น false ต้องให้ที่เก็บไฟล์อยู่เครื่องนี้ (ตรวจก่อนสร้างผู้เรียก ตอนนี้ข้ามเพราะทีมตกลงแล้ว)
      assertEnvFileStorageIsLocal();
      // authorizationOf หยุดพร้อมชื่อตัวแปรถ้ายังไม่ได้ตั้ง uuid ของบัญชีนั้น จึงอ่านบัตรผ่านครบทั้ง 3 ก่อนสร้างตัวส่งคำขอ
      const authorizations = [authorizationOf(qaAccounts.agent), authorizationOf(qaE2eTenant), authorizationOf(qaE2eLandlord)];
      const contexts = await Promise.all(authorizations.map((authorization) => contextFor(playwright, authorization)));
      const [agent, tenant, landlord] = contexts.map((context) => new ApiClient(context));
      await use({ agent: new LifecycleAgentApi(agent), tenant: new LifecyclePartyApi(tenant), landlord: new LifecyclePartyApi(landlord) });
      for (const context of contexts) await context.dispose();
    },
    { scope: 'worker' },
  ],

  fixtureParties: [
    async ({ playwright, runId }, use) => {
      void runId;
      // ไฟล์ข้อมูลตั้งต้นอัปโหลดไฟล์เหมือนเทสวงจรเช่าห้อง จึงตรวจที่เก็บไฟล์แบบเดียวกันก่อนสร้างผู้เรียก (ตอนนี้ข้ามเพราะทีมตกลงแล้ว)
      assertEnvFileStorageIsLocal();
      // ไฟล์นั้นข้ามก่อนถึง fixture ถ้ายังไม่ได้ตั้ง uuid ของ qa-tenant หรือ qa-landlord authorizationOf จึงเป็นตาข่ายสำรอง
      const authorizations = [authorizationOf(qaAccounts.agent), authorizationOf(qaAccounts.tenant), authorizationOf(qaAccounts.landlord)];
      const contexts = await Promise.all(authorizations.map((authorization) => contextFor(playwright, authorization)));
      const [agent, tenant, landlord] = contexts.map((context) => new ApiClient(context));
      await use({
        agent: new LifecycleAgentApi(agent),
        agentTenants: new TenantsApi(agent),
        tenant: new LifecyclePartyApi(tenant),
        landlord: new LifecyclePartyApi(landlord),
      });
      for (const context of contexts) await context.dispose();
    },
    { scope: 'worker' },
  ],

  crossAgent: [
    async ({ playwright, runId }, use) => {
      refuseOnSit('crossAgent');
      void runId;
      // เทสข้อนี้ข้ามก่อนถึง fixture ถ้ายังไม่ได้ตั้ง E2E_QA_AGENT2_UUID (ดู tests/write/cross-agent.write.spec.ts) authorizationOf จึงเป็นตาข่ายสำรอง
      const authorizations = [authorizationOf(qaAccounts.agent), authorizationOf(qaAgent2)];
      const contexts = await Promise.all(authorizations.map((authorization) => contextFor(playwright, authorization)));
      const [owner, intruder] = contexts.map((context) => crossAgentApis(new ApiClient(context)));
      await use({ owner, intruder });
      for (const context of contexts) await context.dispose();
    },
    { scope: 'worker' },
  ],

  agent2Auth: [
    async ({ playwright, runId }, use) => {
      refuseOnSit('agent2Auth');
      void runId;
      // เทสรูปโปรไฟล์ข้ามก่อนถึง fixture ถ้ายังไม่ได้ตั้ง E2E_QA_AGENT2_UUID authorizationOf จึงเป็นตาข่ายสำรอง
      const context = await contextFor(playwright, authorizationOf(qaAgent2));
      await use(new AuthApi(new ApiClient(context)));
      await context.dispose();
    },
    { scope: 'worker' },
  ],

  shareWriter: [
    async ({ playwright, runId }, use) => {
      refuseOnSit('shareWriter');
      void runId;
      const agentContext = await contextFor(playwright, authorizationOf(qaAccounts.agent));
      const client = new ApiClient(agentContext);
      await use({
        listings: new ListingsApi(client),
        rooms: new AgentRoomsApi(client),
        shareLinks: new RoomShareLinksApi(client),
        // ผู้เปิดหน้าแชร์ไม่ส่งบัตรผ่าน (หน้าแชร์ไม่มี guard: room-share-links.controller.ts บรรทัด 48-58)
        publicShares: new PublicRoomShareApi(env.apiBaseUrl),
      });
      await agentContext.dispose();
    },
    { scope: 'worker' },
  ],

  selfOwners: [
    async ({ playwright, runId }, use) => {
      refuseOnSit('selfOwners');
      void runId;
      assertSelfOwnerLocal();
      // authorizationOf หยุดพร้อมชื่อตัวแปรถ้ายังไม่ได้ตั้ง uuid ของเจ้าของห้อง (ไฟล์เทสข้ามก่อนถึง fixture ถ้ายังไม่ได้ตั้ง)
      const others: Array<[string, QaAccount]> = [
        ['qa-agent', qaAccounts.agent],
        ['qa-tenant', qaAccounts.tenant],
        ['qa-landlord', qaAccounts.landlord],
        ['qa-admin', qaAccounts.admin],
        ['qa-guest', qaAccounts.guest],
      ];
      const usable = others.filter(([, account]) => account.uuid !== null);
      const contexts = await Promise.all([
        contextFor(playwright, authorizationOf(qaSelfOwner)),
        contextFor(playwright, authorizationOf(qaSelfOwner2)),
        contextFor(playwright, null),
        ...usable.map(([, account]) => contextFor(playwright, authorizationOf(account))),
      ]);
      const [a, b, anon, ...rest] = contexts.map((context) => new ApiClient(context));
      await use({
        ownerA: new SelfOwnerRoomsApi(a),
        ownerB: new SelfOwnerRoomsApi(b),
        others: rest.map((client, index) => ({ who: usable[index][0], rooms: new SelfOwnerRoomsApi(client) })),
        anonymous: new SelfOwnerRoomsApi(anon),
        publicSearch: (q: string) => anon.get('public/rooms/search', { q }),
      });
      for (const context of contexts) await context.dispose();
    },
    { scope: 'worker' },
  ],

  selfOwnerContracts: [
    async ({ playwright, runId }, use) => {
      refuseOnSit('selfOwnerContracts');
      void runId;
      assertSelfOwnerLocal();
      const optional = [qaAccounts.tenant, qaAccounts.landlord].map((account) => (account.uuid === null ? null : account));
      const contexts = await Promise.all([
        contextFor(playwright, authorizationOf(qaSelfOwner)),
        contextFor(playwright, authorizationOf(qaSelfOwner2)),
        ...optional.flatMap((account) => (account === null ? [] : [contextFor(playwright, authorizationOf(account))])),
      ]);
      const [a, b, ...rest] = contexts.map((context) => new PartyContractsApi(new ApiClient(context)));
      const [tenant, landlord] = optional.map((account) => (account === null ? null : rest.shift() ?? null));
      await use({ ownerA: a, ownerB: b, tenant, landlord });
      for (const context of contexts) await context.dispose();
    },
    { scope: 'worker' },
  ],
});

export { expect };
