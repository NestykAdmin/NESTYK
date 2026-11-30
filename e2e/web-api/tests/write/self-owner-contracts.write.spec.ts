import type { APIResponse } from '@playwright/test';
import type { PartyContractsApi } from '../../src/api/party-contracts.api';
import { qaSelfOwner, qaSelfOwner2 } from '../../src/config/qa-accounts';
import { expectError, expectJson } from '../../src/support/http';
import { PNG_BLUE } from '../../src/support/test-images';
import { TEAM_DB_VARIABLE } from '../../src/write/write-guard';
import { expect, test } from '../../src/write/write.fixture';

/**
 * สัญญาของห้อง self-owner ผ่าน /contracts/mine (งานของ Jom ที่ Mos ฝาก QA 27 พ.ย. 2026 "ผลรีวิว merge งาน Self owner contracts")
 *   ตารางเคส: เอกสารโปรเจกต์ claude/nestyk-self-owner-cases-draft-2026-11-30.md หัวข้อ "สัญญา self-owner" (Aof อนุมัติแผน 30 พ.ย. 2026)
 *   ไม่อยู่ในไฟล์นี้: SOC-007 (ไม่มีที่เก็บเอกสาร 503 ต้องเปิด API แบบไม่ตั้ง Storage) SOC-008 ถึง 010 (หน้าเว็บ) SOC-012 (ชุดของ agent ที่มีอยู่)
 *     SOC-014 (ต้องแก้ข้อมูลในฐานตรง) และ flow ปิดสัญญา หมดอายุ เงินประกัน ลบบัญชี ที่ทีมบอกว่ายังไม่ต้องเทส
 *
 * ที่มา (pre/dev/review c90340b, เลขบรรทัดของไฟล์ใน apps/api/src/agent/contracts/):
 *   SVC = agent-contracts.service.ts ; CTL = party-contracts.controller.ts ; SCRIPT = apps/api/scripts/db-self-owner-contracts.cjs
 *
 * ข้อมูลที่เทสใช้: สัญญา 8 ฉบับที่ SCRIPT สร้าง (data.seed = "self-owner-contracts", self-owner-contracts-plan.cjs:29)
 *   qa-admin เป็นผู้สร้างแทนนายหน้า qa-self-owner เป็นเจ้าของห้อง qa-tenant เป็นผู้เช่า ห้อง A B C คือ 3 ห้องแรกของ qa-self-owner
 *   id และเลขสัญญาเปลี่ยนทุกครั้งที่รัน SCRIPT เทสจึงหาสัญญาจาก data.seed + formKind + status ไม่ใช้ id ตายตัว
 *
 * สิ่งที่ต้องมีก่อนรัน
 *   - E2E_ALLOW_WRITES=yes E2E_WRITE_DB=local และตั้ง E2E_QA_SELF_OWNER_UUID, E2E_QA_SELF_OWNER2_UUID (ไม่ตั้ง = ข้ามทั้งไฟล์)
 *   - รัน SCRIPT ก่อน: ALLOW_SELF_OWNER_CONTRACT_SEED=true npm run db:self-owner-contracts -w @nestyk/api
 *   - กลุ่ม "signing" เขียนลายเซ็นจริงและย้อนกลับไม่ได้ (ไม่มีเส้นทางถอนลายเซ็นใน CTL) ต้องรัน SCRIPT ใหม่ก่อนทุกรอบที่ต้องการให้กลุ่มนี้รัน
 *     ถ้าเจอว่าเคยเซ็นไปแล้ว กลุ่มนี้ข้ามพร้อมเหตุผล ส่วนกลุ่มอื่นรันได้ทุกรอบเพราะอ่านอย่างเดียวหรือถูกปฏิเสธก่อนเขียน (SVC:3042-3068)
 *     คำขอที่ต้องถูกปฏิเสธส่งลายเซ็นว่าง ถ้าตัวกันพังจนผ่านทุกข้อ API ก็ยังหยุดที่ "กรุณาวาดลายเซ็นก่อนยืนยัน" (SVC:392) ไม่เขียนลายเซ็นจริง
 *
 * ยังไม่ครอบคลุม: เงื่อนไข "ห้อง self-owner ต้องเป็นของผู้เรียก" ในตัวกรองของเจ้าของ (SVC:711, ส่วนหลังของ SVC:3021)
 *   ทุกสัญญาของ seed มี owner_user_id เป็นเจ้าของห้องคนเดียวกัน (self-owner-contracts-plan.cjs:273-274) จึงทดสอบข้อนี้ไม่ได้
 *   ต้องแก้ข้อมูลในฐานตรงแบบ SOC-014 ซึ่งรออนุมัติแยก
 *
 * ข้อมูลที่เขียน (เฉพาะกลุ่ม signing): ลายเซ็นของ owner 3 ฉบับและของ tenant 1 ฉบับ แต่ละครั้งเขียน lease_contracts, agreement_signatures
 *   และไฟล์ PNG ใน bucket สัญญา (SVC:3070-3119) ทั้งหมดถูกลบเมื่อรัน SCRIPT รอบถัดไป (SCRIPT:190, 266-284, 550-553)
 */

test.skip(process.env[TEAM_DB_VARIABLE] !== 'local', `สัญญาของห้อง self-owner มีเฉพาะฐานในเครื่อง ต้องตั้ง ${TEAM_DB_VARIABLE}=local`);
test.skip(qaSelfOwner.uuid === null || qaSelfOwner2.uuid === null, `ยังไม่ได้ตั้ง ${qaSelfOwner.uuidVariable} หรือ ${qaSelfOwner2.uuidVariable}`);

const SEED = 'self-owner-contracts';
const RESEED = 'รัน ALLOW_SELF_OWNER_CONTRACT_SEED=true npm run db:self-owner-contracts -w @nestyk/api ใหม่ก่อน';
const NOT_FOUND = 'ไม่พบสัญญา'; // SVC:3045, contractForParty SVC:2770
const SIGNATURE = `data:image/png;base64,${PNG_BLUE().buffer.toString('base64')}`; // PNG 4x3 ผ่าน validateSignaturePng (signature-image.ts:8-24) ใช้เฉพาะกลุ่ม signing
/** เนื้อคำขอของข้อที่ต้องถูกปฏิเสธ: ลายเซ็นว่าง ถูกตรวจหลังทุกข้อที่เทสคาด (SVC:3044-3054 ก่อน validateSign SVC:3058) */
const refused = (party: string) => ({ party, signaturePng: '' });

interface Contract {
  id: number;
  formKind: 'lease' | 'renewal' | 'broker_appointment' | 'reservation';
  status: string;
  selfOwnerRoomId: number | null;
  ownerSignedAt: string | null;
  tenantSignedAt: string | null;
  agentSignedAt: string | null;
  ownerSignatureUrl: string | null;
  myParties: string[];
  nextRentBill: unknown;
  data: { seed?: string } | null;
}

async function seedRows(api: PartyContractsApi): Promise<Contract[]> {
  const rows = await expectJson<Contract[]>(await api.mine(), 200);
  return rows.filter((row) => row.data?.seed === SEED);
}

const countBy = (rows: Contract[]) =>
  rows.reduce<Record<string, number>>((acc, row) => ({ ...acc, [row.formKind]: (acc[row.formKind] ?? 0) + 1 }), {});

/** สัญญาของ seed ที่เทสใช้ หาจากชนิดและสถานะตามแผนของ SCRIPT (self-owner-contracts-plan.cjs:421-461) */
interface SeedSet {
  all: Contract[];
  leaseA: Contract; // สัญญาเช่าห้อง A ผู้เช่าเซ็นแล้ว รอเจ้าของ
  renewal: Contract; // สัญญาต่ออายุห้อง B ยังไม่มีใครเซ็น
  brokerC: Contract; // ใบแต่งตั้งนายหน้าห้อง C ยังไม่มีใครเซ็น
  activeLeases: Contract[]; // ห้อง B กับ C (self-owner-contracts-plan.cjs:448, 458)
  expiredLease: Contract;
}

function pick(all: Contract[]): SeedSet {
  const one = (what: string, match: (row: Contract) => boolean) => {
    const found = all.filter(match);
    expect(found.length, `ต้องพบ${what} 1 ฉบับในสัญญาของ seed (${RESEED})`).toBe(1);
    return found[0];
  };
  return {
    all,
    leaseA: one('สัญญาเช่าที่รอเซ็นหรือรอตรวจ', (r) => r.formKind === 'lease' && ['awaiting_signatures', 'awaiting_agent_review'].includes(r.status)),
    renewal: one('สัญญาต่ออายุ', (r) => r.formKind === 'renewal'),
    brokerC: one('ใบแต่งตั้งนายหน้าที่ยังไม่ active', (r) => r.formKind === 'broker_appointment' && r.status !== 'active'),
    activeLeases: all.filter((r) => r.formKind === 'lease' && r.status === 'active'),
    expiredLease: one('สัญญาเช่าที่หมดอายุ', (r) => r.formKind === 'lease' && r.status === 'expired'),
  };
}

let seed: SeedSet;

test.beforeAll(async ({ selfOwnerContracts }) => {
  seed = pick(await seedRows(selfOwnerContracts.ownerA));
  expect(seed.activeLeases.length, `ต้องมีสัญญาเช่า active ของ seed 2 ฉบับ (plan.cjs:448, 458 ; ${RESEED})`).toBe(2);
});

test.describe('who sees the contracts of a self-owner room', () => {
  test('SOC-001 the owner sees the 8 seed contracts of their rooms and the other owner sees none', async ({ selfOwnerContracts }) => {
    // listForUser กรอง owner ด้วย owner_user_id + owner_delivered_at (SVC:3021) เงื่อนไขเจ้าของห้องยังไม่ครอบคลุม (ดูหัวไฟล์)
    expect(countBy(seed.all), 'ชนิดของสัญญาตามแผน SCRIPT').toEqual({ broker_appointment: 2, reservation: 1, lease: 4, renewal: 1 });
    for (const row of seed.all) {
      expect(row.myParties, `สัญญา ${row.id}`).toEqual(['owner']);
      expect(row.selfOwnerRoomId, `สัญญา ${row.id} ต้องผูกกับห้อง self-owner`).not.toBeNull();
      expect(row.nextRentBill, `สัญญา ${row.id}: ห้อง self-owner ไม่มีบิลจากเส้นทางนี้ (SVC:3032-3039)`).toBeNull();
    }
    expect(new Set(seed.all.map((r) => r.selfOwnerRoomId)).size, 'สัญญาอยู่บนห้อง A B C').toBe(3);
    // กรองด้วย id ของสัญญาที่เจ้าของเห็น ไม่ใช่ data.seed เผื่อมุมมองของผู้อื่นตัด data ออก
    const seedIds = new Set(seed.all.map((r) => r.id));
    const rowsB = await expectJson<Contract[]>(await selfOwnerContracts.ownerB.mine(), 200);
    expect(rowsB.filter((r) => seedIds.has(r.id)), 'qa-self-owner2 ต้องไม่เห็นสัญญาของ qa-self-owner').toEqual([]);
  });

  test('SOC-011 the tenant sees only the seed contracts where they are the tenant', async ({ selfOwnerContracts }) => {
    test.skip(!selfOwnerContracts.tenant, 'ยังไม่ได้ตั้ง uuid ของ qa-tenant');
    // ฝ่าย tenant ต้องมี tenant.user_id = ผู้เรียก และ tenant_delivered_at (SVC:3021) ; SCRIPT ไม่ส่งใบแต่งตั้งนายหน้าถึงผู้เช่า
    //   (tenant_delivered_at = null, self-owner-contracts-plan.cjs:289) และสัญญาที่หมดอายุเป็นของผู้เช่าคนอื่นที่ไม่มีบัญชี (:142-143)
    const tenantRows = await seedRows(selfOwnerContracts.tenant!);
    expect(countBy(tenantRows)).toEqual({ reservation: 1, lease: 3, renewal: 1 });
    for (const row of tenantRows) expect(row.myParties, `สัญญา ${row.id}`).toEqual(['tenant']);
    expect(tenantRows.map((r) => r.id).every((id) => seed.all.some((o) => o.id === id)), 'ทุกฉบับต้องเป็นสัญญาเดียวกับที่เจ้าของเห็น').toBe(true);
  });

  test('SOC-011 the landlord does not see any seed contract', async ({ selfOwnerContracts }) => {
    test.skip(!selfOwnerContracts.landlord, 'ยังไม่ได้ตั้ง uuid ของ qa-landlord');
    // กรองด้วย id ของสัญญา seed ที่เจ้าของเห็น ไม่ใช่ data.seed (qa-landlord มีสัญญาเดิมของตัวเองอยู่แล้ว)
    const seedIds = new Set(seed.all.map((r) => r.id));
    const rows = await expectJson<Contract[]>(await selfOwnerContracts.landlord!.mine(), 200);
    expect(rows.filter((r) => seedIds.has(r.id)), 'qa-landlord ไม่ใช่คู่สัญญาของ seed').toEqual([]);
  });

  test('SOC-013 a self-owner cannot call the routes that are only for a landlord', async ({ selfOwnerContracts }) => {
    // @Roles('landlord') ระดับ method แทนระดับ class (CTL:103-126 ; roles.guard.ts:18 getAllAndOverride, :34 ข้อความ)
    const calls: Array<[string, () => Promise<APIResponse>]> = [
      ['GET mine/deal-offers', () => selfOwnerContracts.ownerA.landlordDealOffers()],
      ['GET mine/reminders', () => selfOwnerContracts.ownerA.landlordReminders()],
      ['POST mine/deal-offers/:id/confirm', () => selfOwnerContracts.ownerA.landlordConfirmDealOfferEmptyBody(2147483647)],
    ];
    for (const [route, call] of calls) {
      await test.step(route, async () => {
        expect(await expectError(await call(), 403), route).toBe('Required role: landlord');
      });
    }
  });
});

test.describe('signing is refused before anything is written', () => {
  test('SOC-002 SOC-003 the other owner gets 404 for the contract of a room that is not theirs', async ({ selfOwnerContracts }) => {
    // 404 มาก่อนการตรวจเนื้อคำขอ (SVC:3043-3045) และเนื้อคำขอเป็นลายเซ็นว่าง จึงไม่ถึงขั้นเขียนแม้ตัวกันพัง
    for (const target of [seed.leaseA, seed.renewal]) {
      expect(await expectError(await selfOwnerContracts.ownerB.sign(target.id, refused('owner')), 404)).toBe(NOT_FOUND);
      expect(await expectError(await selfOwnerContracts.ownerB.attachments(target.id), 404)).toBe(NOT_FOUND);
    }
  });

  test('the tenant gets 404 for a broker appointment that was not sent to them', async ({ selfOwnerContracts }) => {
    test.skip(!selfOwnerContracts.tenant, 'ยังไม่ได้ตั้ง uuid ของ qa-tenant');
    expect(await expectError(await selfOwnerContracts.tenant!.sign(seed.brokerC.id, refused('tenant')), 404)).toBe(NOT_FOUND);
  });

  test('SOC-004 a party cannot sign as another party', async ({ selfOwnerContracts }) => {
    // shareParty รับเฉพาะ owner/tenant (SVC:2708-2719) แล้วจึงตรวจว่าเป็นฝ่ายของผู้เรียก (SVC:3047-3048) ทั้งสองข้อก่อนตรวจสถานะ
    const owner = selfOwnerContracts.ownerA;
    expect(await expectError(await owner.sign(seed.renewal.id, refused('tenant')), 400)).toBe('ลงนามได้เฉพาะฝ่ายของคุณ');
    for (const party of ['landlord', 'agent', '']) {
      expect(await expectError(await owner.sign(seed.renewal.id, refused(party)), 400), `party "${party}"`).toBe('ส่งสัญญาได้เฉพาะผู้เช่าหรือผู้ให้เช่า');
    }
  });

  test('SOC-004 the tenant cannot sign as the owner', async ({ selfOwnerContracts }) => {
    test.skip(!selfOwnerContracts.tenant, 'ยังไม่ได้ตั้ง uuid ของ qa-tenant');
    expect(await expectError(await selfOwnerContracts.tenant!.sign(seed.renewal.id, refused('owner')), 400)).toBe('ลงนามได้เฉพาะฝ่ายของคุณ');
  });

  test('an ended or active contract cannot be signed', async ({ selfOwnerContracts }) => {
    const owner = selfOwnerContracts.ownerA;
    // expired ถูกตรวจที่ assertNotEnded (SVC:855-858) ก่อนรายการสถานะที่เซ็นไม่ได้ ; active อยู่ใน CLOSED_STATUSES (SVC:159-166, ตรวจที่ :3051-3052)
    //   active ได้ข้อความนี้แม้เจ้าของเซ็นไปแล้ว เพราะตรวจสถานะก่อน "ฝ่ายนี้ลงนามแล้ว"
    expect(await expectError(await owner.sign(seed.expiredLease.id, refused('owner')), 400)).toBe('สัญญานี้สิ้นสุดแล้ว ไม่สามารถสร้างหรือแก้ไขเอกสารใหม่ได้');
    for (const lease of seed.activeLeases) {
      expect(await expectError(await owner.sign(lease.id, refused('owner')), 400), `สัญญา ${lease.id}`).toBe('สัญญานี้ไม่สามารถลงนามได้');
    }
  });
});

test.describe.serial('signing', () => {
  test.beforeAll(() => {
    // กลุ่มนี้ต้องเริ่มจากสภาพที่ SCRIPT เพิ่งสร้าง ลายเซ็นถอนไม่ได้ (ไม่มีเส้นทางใน CTL)
    const signedBefore = seed.leaseA.ownerSignedAt || seed.leaseA.status !== 'awaiting_signatures' || seed.renewal.ownerSignedAt || seed.renewal.tenantSignedAt || seed.brokerC.ownerSignedAt;
    test.skip(!!signedBefore, `สัญญาของ seed ถูกเซ็นไปแล้วในรอบก่อน: ${RESEED}`);
  });

  test('a signature that is empty or not a PNG is refused', async ({ selfOwnerContracts }) => {
    // validateSign ตรวจหลังการตรวจสิทธิ์ สถานะ ฝ่าย และเอกสารแนบ แต่ก่อนอัปโหลดและเขียน (SVC:3060-3070 ; ข้อความ SVC:392, 405)
    const owner = selfOwnerContracts.ownerA;
    expect(await expectError(await owner.sign(seed.brokerC.id, { party: 'owner', signaturePng: '' }), 400)).toBe('กรุณาวาดลายเซ็นก่อนยืนยัน');
    const notPng = `data:image/png;base64,${Buffer.from('E2E-SOC: this text is not a PNG image, 40+ bytes').toString('base64')}`;
    expect(await expectError(await owner.sign(seed.brokerC.id, { party: 'owner', signaturePng: notPng }), 400)).toBe('ลายเซ็นต้องเป็นไฟล์ PNG');
    const after = (await seedRows(owner)).find((r) => r.id === seed.brokerC.id);
    expect(after?.ownerSignedAt, 'ลายเซ็นที่ถูกปฏิเสธต้องไม่ถูกบันทึก').toBeNull();
  });

  test('SOC-005 the owner signs the lease that the tenant already signed and it waits for review', async ({ selfOwnerContracts }) => {
    // lease ครบเมื่อ owner + tenant เซ็น สถานะเปลี่ยนจาก awaiting_signatures เป็น awaiting_agent_review (SVC:3089-3098)
    const signed = await expectJson<Contract>(await selfOwnerContracts.ownerA.sign(seed.leaseA.id, { party: 'owner', signaturePng: SIGNATURE }), 200);
    expect(signed.status).toBe('awaiting_agent_review');
    expect(signed.ownerSignedAt).not.toBeNull();
    expect(signed.ownerSignatureUrl, 'ต้องมีที่อยู่ไฟล์ลายเซ็น').not.toBeNull();
    expect(signed.tenantSignedAt, 'ลายเซ็นของผู้เช่าต้องคงเดิม').toBe(seed.leaseA.tenantSignedAt);
    const listed = (await seedRows(selfOwnerContracts.ownerA)).find((r) => r.id === seed.leaseA.id);
    expect(listed).toMatchObject({ status: 'awaiting_agent_review', ownerSignedAt: signed.ownerSignedAt });
  });

  test('SOC-006 signing the same side again is refused', async ({ selfOwnerContracts }) => {
    // awaiting_agent_review ไม่อยู่ใน CLOSED_STATUSES จึงถึงการตรวจ "ฝ่ายนี้ลงนามแล้ว" (SVC:3053-3054)
    //   ข้อจำกัด: ส่งลายเซ็นว่างเพื่อไม่ให้เขียน ถ้าทีมย้ายการตรวจนี้ไปพึ่ง unique index (SVC:3124) ข้อนี้จะล้มทั้งที่ระบบถูก
    expect(await expectError(await selfOwnerContracts.ownerA.sign(seed.leaseA.id, refused('owner')), 400)).toBe('ฝ่ายนี้ลงนามแล้ว');
  });

  test('the renewal still waits for the tenant after the owner signs', async ({ selfOwnerContracts }) => {
    // renewal ครบเมื่อ owner + tenant เซ็น (SVC:3089-3098)
    const afterOwner = await expectJson<Contract>(await selfOwnerContracts.ownerA.sign(seed.renewal.id, { party: 'owner', signaturePng: SIGNATURE }), 200);
    expect(afterOwner).toMatchObject({ status: 'awaiting_signatures', tenantSignedAt: null });
    expect(afterOwner.ownerSignedAt).not.toBeNull();
  });

  test('the renewal waits for review after the tenant signs too', async ({ selfOwnerContracts }) => {
    test.skip(!selfOwnerContracts.tenant, 'ยังไม่ได้ตั้ง uuid ของ qa-tenant จึงเซ็นฝ่ายผู้เช่าไม่ได้');
    // ตรวจก่อนเขียนว่าเจ้าของเซ็นแล้ว (ข้อก่อนหน้า) กันกรณีสั่งรันข้อนี้ข้อเดียวแล้วใช้ seed หมดโดยเทสไม่มีความหมาย
    const before = (await seedRows(selfOwnerContracts.ownerA)).find((r) => r.id === seed.renewal.id);
    expect(before?.ownerSignedAt, 'เจ้าของต้องเซ็นสัญญาต่ออายุก่อน (รันทั้งกลุ่ม signing)').not.toBeNull();
    const afterTenant = await expectJson<Contract>(await selfOwnerContracts.tenant!.sign(seed.renewal.id, { party: 'tenant', signaturePng: SIGNATURE }), 200);
    expect(afterTenant.status).toBe('awaiting_agent_review');
    expect(afterTenant.tenantSignedAt).not.toBeNull();
  });

  test('the broker appointment stays waiting for the agent side after the owner signs', async ({ selfOwnerContracts }) => {
    // broker_appointment ครบเมื่อ owner + agent เซ็น (SVC:3093-3094) ฝั่งคู่สัญญาเซ็นเป็น agent ไม่ได้ (SVC:2708-2719)
    //   และเส้นทางของนายหน้าตัดห้อง self-owner ออก (SVC:498 AGENT_ROOM_ONLY) ตอนนี้จึงไม่มีทางให้ใบนี้ครบ
    //   ทีมรู้แล้ว: flow ของ admin สำหรับสัญญา self-owner (Mos 27 พ.ย. 2026 ข้อตัดสิน 1, Jom ข้อ 1) บันทึกผลไว้ ไม่แจ้งบั๊ก
    const signed = await expectJson<Contract>(await selfOwnerContracts.ownerA.sign(seed.brokerC.id, { party: 'owner', signaturePng: SIGNATURE }), 200);
    expect(signed).toMatchObject({ status: 'awaiting_signatures', agentSignedAt: null });
    expect(signed.ownerSignedAt).not.toBeNull();
    test.info().annotations.push({ type: 'รอ flow ของ admin', description: `ใบแต่งตั้งนายหน้า ${signed.id} ค้าง awaiting_signatures เพราะยังไม่มีทางเซ็นฝ่าย agent ของสัญญา self-owner` });
  });
});
