import type { APIResponse } from '@playwright/test';
import type { LifecycleAgentApi } from '../../src/api/lifecycle-write.api';
import { qaAccounts, qaE2eTenant } from '../../src/config/qa-accounts';
import { isSit } from '../../src/config/target';
import { expectCodedError, expectJson } from '../../src/support/http';
import {
  bangkokDate,
  DEAL,
  nearMidnightReason,
  oneMonthBack,
  pdf,
  png,
  SIGNATURE,
  TEST_PHONE,
  TEST_THAI_ID,
} from '../../src/write/lifecycle-data';
import { expect, test } from '../../src/write/write.fixture';

/**
 * ข้อมูลตั้งต้นที่ชุดหน้าเว็บกับชุดมือถือต้องใช้ แต่ชุดเขียนเดิมไม่สร้าง (แผนของ 19 พ.ย. 2026 ใน
 *   claude/nestyk-prod-test-data-needs-part2-2026-11-18.md หัวข้อ "เทียบ: ข้อมูลที่เทสต้องมี กับสิ่งที่ชุดเขียนสร้างได้")
 *   ทุกข้อเดินขั้นเดียวกับ rental-lifecycle.write.spec.ts (ไม่มีนัดดูห้องและไม่มีเคสระดับ 2) แล้วหยุดกลางวงจรโดยตั้งใจ
 *   ป้ายของข้อมูลคือ E2E-FX-<รหัสรอบ>-<เลขเคส>
 *
 * เคส (ลำดับนี้ตั้งใจ: GET /agent/tenants เรียงผู้เช่าใหม่สุดก่อน (agent-tenants.service.ts:198) เทสหน้าเว็บ CCR-005 ถึง 012
 *   เลือกผู้เช่า E2E รายแรก จึงสร้างผู้เช่าแบบ ข เป็นรายสุดท้าย)
 *   FX-003 แบบ ค กับ ง: ขั้น 1 ถึง 9 ของวงจร แล้วผู้เช่าสั่งออกบิล ไม่ชำระ ไม่แจ้งย้ายออก คู่สัญญาคือ qa-tenant กับ qa-landlord
 *     ผลที่ค้าง: สัญญาเช่า active ที่ไม่มีวันสิ้นสุด (ชิป "ผู้เช่าแล้ว" ของมือถือ MTEN-004, 008, 010) และบิลเดือนนี้ที่ยังไม่ชำระ
 *     ที่ qa-tenant กับ qa-landlord เห็น (BIL-011 ถึง 013)
 *   FX-001 แบบ ก: ขั้น 1 ถึง 4 (ห้อง ลีด ข้อเสนอที่ยืนยันทางโทรศัพท์ ผู้เช่า) ผู้เช่ายังไม่มีเอกสาร (CCR-002, CCR-013, BIL-008, MTEN-003)
 *   FX-002 แบบ ข: ขั้น 1 ถึง 5 (เพิ่มหนังสือแต่งตั้งนายหน้าที่ลงนามแล้ว active) (CCR-003, 005 ถึง 012, 014, 016 ถึง 023, CSG-001, 002, 005 ถึง 008)
 *   FX-001 กับ FX-002 ใช้อีเมลของ qa-e2e-tenant กับเลขบัตรเดียวกับวงจรเช่าห้อง (API ยอมเมื่อเลขบัตรตรงกัน: assertTenantEmailNotShared
 *   ใน party-login.ts) ทั้ง 2 เคสไม่สร้างหนังสือจองหรือสัญญาเช่า qa-e2e-tenant จึงไม่เห็นเอกสารใหม่ใน /contracts/mine
 *
 * ทำไมต้องตั้ง E2E_ALLOW_FIXTURE_WRITES=yes เพิ่ม: ไฟล์นี้สร้างข้อมูลค้างถาวรทุกรอบ (ไม่มีเส้นทางลบ) และไม่ใช่การเทสพฤติกรรม
 *   ผู้รันจึงต้องตั้งใจรันเอง ไม่อย่างนั้น `npm run test:write` จะข้ามทั้งไฟล์
 *
 * แก้แถวที่มีอยู่แล้ว (วัดจากห้องทดลองที่ API 4bb69d3 บนสภาพเดียวกับ PROD หลัง W1 ถึง W4 เมื่อ 19 พ.ย. 2026 ตัวนับจำนวนแถวไม่เห็น)
 *   - แถว users ของ qa-tenant: ตอนสร้างหนังสือจองของ FX-003 API เติมเลขบัตรทดสอบ (TEST_THAI_ID) กับสัญชาติในช่องที่ว่าง
 *     (ensurePartyLogin ใน party-login.ts) บัญชีนี้ทีมใช้ทดสอบในแอปด้วย ; qa-landlord ไม่เปลี่ยน
 *     บน SIT (develop d00d0f1) ensurePartyLogin เติมช่องที่ว่างของบัญชีที่มีอยู่ 5 ช่อง (เบอร์ ชื่อ นามสกุล เลขบัตร สัญชาติ)
 *     ทั้งของ qa-tenant และ qa-landlord (party-login.ts:197-207) จะเปลี่ยนจริงหรือไม่ขึ้นกับว่าโปรไฟล์บน SIT มีช่องว่างหรือไม่
 *     Mos อนุญาตแล้ว (Teams 2 ธ.ค. 2026)
 *   - ผู้ติดต่อเบอร์ TEST_PHONE ของ qa-agent: POST /agent/rooms ใช้แถวเดิมเมื่อเบอร์ตรง และเขียนชื่อใหม่ทุกครั้ง
 *     (agent-rooms.service.ts:607-620) หลังรันชื่อของผู้ติดต่อนี้เป็น "E2E-FX-<รหัสรอบ>-002 Owner" รวมถึงในห้องของวงจรเช่าห้องที่ใช้แถวเดียวกัน
 *
 * ข้อที่ต้องรู้
 *   - FX-003 ผูกสัญญาจริงกับ qa-tenant กับ qa-landlord ซึ่งชุดหน้าเว็บอ่านอย่างเดียวใช้อยู่ เทสที่คาดว่า qa-tenant ยังไม่มีบิล
 *     (party-pages "No bills yet", N10b) อาจไม่ผ่านหลังรันไฟล์นี้ (อนุมาน)
 *   - ก่อนเขียน FX-003 หยุดถ้า qa-tenant หรือ qa-landlord มีสัญญาที่ชื่อโครงการไม่ขึ้นต้น E2E-FX- เพราะ POST /bills/mine/refresh
 *     ออกบิลให้ทุกสัญญาของผู้เช่า (เหตุผลเดียวกับ rental-lifecycle.write.spec.ts:154-163)
 *   - ถ้า API ตัวไหนที่ต่อฐานเดียวกันเปิดงานตั้งเวลาข้ามเวลา 00:05 จะออกบิลเดือนถัดไปให้สัญญาเช่าของ FX-003 ทุกเดือน
 *     (สัญญาไม่มีวันสิ้นสุดก่อนครบ 12 เดือน) บิลที่ไม่ชำระจะเริ่มมีวันจ่ายช้าหลังวันผ่อนผัน (ค่าตั้งต้น 5 วัน rent-schedule.ts)
 *   - ไม่เริ่มช่วง 23:50 ถึง 00:10 เวลากรุงเทพ (nearMidnightReason)
 */

test.describe.configure({ mode: 'serial' });

test.skip(
  process.env.E2E_ALLOW_FIXTURE_WRITES !== 'yes',
  'ตั้ง E2E_ALLOW_FIXTURE_WRITES=yes เมื่อตั้งใจสร้างข้อมูลตั้งต้น (ไฟล์นี้สร้างข้อมูลค้างถาวร ไม่มีเส้นทางลบ)',
);
const missing = [qaE2eTenant, qaAccounts.tenant, qaAccounts.landlord].filter((account) => account.uuid === null).map((account) => account.uuidVariable);
test.skip(missing.length > 0, `ยังไม่ได้ตั้ง ${missing.join(', ')}`);

interface IdBody {
  id: number;
}
interface Master {
  id: number;
  code: string;
}
interface Deal {
  roomId: number;
  leadId: number;
  offerId: number;
  tenantId: number;
}

const FIXTURE_PROPERTY_PREFIX = 'E2E-FX-';

const contracts = async (response: Promise<APIResponse>) => expectJson<{ id: number; property: string | null }[]>(await response, 200);

/** ขั้น 1 ถึง 4 ของ rental-lifecycle.write.spec.ts (ห้อง scout, ลีด, ข้อเสนอที่ยืนยันทางโทรศัพท์, ผู้เช่า) ไม่มีนัดดูห้อง */
async function dealToTenant(agent: LifecycleAgentApi, label: string, tenantEmail: string, startDate: string, rentDueDay: number): Promise<Deal> {
  const contractType = (await expectJson<Master[]>(await agent.contractTypes(), 200)).find((type) => type.code === 'monthly_12');
  const roomType = (await expectJson<Master[]>(await agent.roomTypes(), 200)).find((type) => type.code === 'studio');
  const propertyType = (await expectJson<Master[]>(await agent.propertyTypes(), 200)).find((type) => type.code === 'condo');
  expect(contractType, 'ต้องมีประเภทสัญญา monthly_12').toBeDefined();
  expect(roomType, 'ต้องมีประเภทห้อง studio').toBeDefined();
  expect(propertyType, 'ต้องมีประเภทโครงการ condo').toBeDefined();
  const room = await expectJson<IdBody>(
    await agent.createRoom({
      visibility: 'private',
      contacts: [{ name: `${label} Owner`, phone: TEST_PHONE }],
      property: {
        name: `${label} Tower`,
        address: `${label} Rd`,
        district: 'Khlong Toei',
        province: 'Bangkok',
        propertyTypeId: propertyType!.id,
        latitude: 13.72,
        longitude: 100.56,
      },
      latitude: 13.72,
      longitude: 100.56,
      listingTitle: `${label} room`,
      roomTypeId: roomType!.id,
      listingSourceCode: 'owner',
      layout: [
        { code: 'bedroom', value: '1' },
        { code: 'bathroom', value: '1' },
      ],
      // ค่าเดียวกับวงจรเช่าห้อง: ค่าเช่าล่วงหน้า 1 เดือน บิลเดือนนี้จึงออก (rent-schedule.ts บรรทัด 146-147)
      prices: [{ contractTypeId: contractType!.id, price: DEAL.monthlyRent, advanceRentMonths: 1, depositMonths: 2 }],
    }),
    201,
  );
  const leadId = (await expectJson<IdBody>(await agent.createLead({ firstName: `${label} Lead`, phone: TEST_PHONE }), 201)).id;
  const offer = await expectJson<IdBody & { revision: number }>(
    await agent.createOffer({
      leadId,
      rentRoomId: room.id,
      monthlyRent: DEAL.monthlyRent,
      termMonths: DEAL.termMonths,
      startDate,
      depositAmount: DEAL.depositAmount,
      contractDate: startDate,
      rentDueDay,
      coBroke: false,
    }),
    201,
  );
  // ห้อง scout ส่งให้เจ้าของในแอปไม่ได้ (deal-offers.service.ts บรรทัด 483) นายหน้าบันทึกว่าเจ้าของยืนยันทางโทรศัพท์
  await expectCodedError(await agent.sendOffer(offer.id, { revision: offer.revision }), 400, 'OFFER_NO_LANDLORD_APP');
  await expectJson(await agent.confirmOffer(offer.id, { revision: offer.revision, method: 'phone', note: `${label} confirmed by phone` }), 200);
  const tenantId = (
    await expectJson<IdBody>(
      await agent.createTenant({
        leadId,
        rentRoomId: room.id,
        firstName: `${label} Tenant`,
        phone: TEST_PHONE,
        email: tenantEmail,
        identityNumber: TEST_THAI_ID,
        nationality: 'Thai',
      }),
      201,
    )
  ).id;
  expect((await expectJson<{ status: string }>(await agent.lead(leadId), 200)).status, 'สร้างผู้เช่าแล้วลีดเป็น booked').toBe('booked');
  return { roomId: room.id, leadId, offerId: offer.id, tenantId };
}

/** ขั้น 5: หนังสือแต่งตั้งนายหน้า นายหน้าลงนามแทนเจ้าของที่หน้างาน แล้วออกเอกสาร */
async function brokerAppointment(agent: LifecycleAgentApi, leadId: number, today: string): Promise<number> {
  const defaults = await expectJson<Record<string, unknown>>(await agent.defaults('broker-appointment', leadId), 200);
  const ba = await expectJson<IdBody>(
    await agent.createContract({ leadId, agreementTypeCode: 'broker_appointment', startDate: today, data: { brokerAppointment: defaults } }),
    201,
  );
  await expectJson(await agent.preview(ba.id, 'broker-appointment'), 200);
  await expectJson(await agent.sign(ba.id, { parties: ['owner', 'agent'], signaturePng: SIGNATURE }), 200);
  await expectJson(await agent.generate(ba.id, 'broker-appointment'), 200);
  expect((await expectJson<{ status: string }>(await agent.contract(ba.id), 200)).status, 'หนังสือแต่งตั้งออกเอกสารแล้ว').toBe('active');
  return ba.id;
}

test('FX-003 an active lease without a move-out and an unpaid rent bill for qa-tenant and qa-landlord', async ({ fixtureParties, runId }, testInfo) => {
  const midnight = nearMidnightReason();
  test.skip(midnight !== null, midnight ?? '');
  test.setTimeout(300_000);
  const label = `E2E-FX-${runId}-003`;
  const today = bangkokDate();
  const { startDate, rentDueDay } = oneMonthBack();
  const created: Record<string, number> = {};
  const { agent, tenant, landlord } = fixtureParties;
  try {
    // ตรวจก่อนเขียน (อ่านอย่างเดียว): สัญญาเดิมของ 2 บัญชีต้องเป็นของไฟล์นี้ทั้งหมด (บอกแค่ id)
    const existing = [...(await contracts(tenant.contracts())), ...(await contracts(landlord.contracts()))];
    const foreign = [...new Set(existing.filter((c) => !(c.property ?? '').startsWith(FIXTURE_PROPERTY_PREFIX)).map((c) => c.id))];
    expect(foreign, 'qa-tenant หรือ qa-landlord มีสัญญาที่ไม่ใช่ของไฟล์นี้ (id ตามนี้) ให้ถามทีมก่อนรัน เพราะการออกบิลจะออกให้สัญญาเหล่านี้ด้วย').toEqual([]);
    // E2E_ENV=sit: Mos ให้ลงข้อมูลตั้งต้นครั้งเดียว (2 ธ.ค. 2026) ถ้ามีสัญญาของไฟล์นี้อยู่แล้ว แปลว่าเคยรันแล้ว หยุดก่อนเขียน (บอกแค่ id)
    if (isSit()) expect(existing.map((c) => c.id), 'SIT มีสัญญา E2E-FX- ของ qa-tenant หรือ qa-landlord อยู่แล้ว (เคยลงข้อมูลตั้งต้นแล้ว)').toEqual([]);
    const tenantBefore = existing.map((c) => c.id);

    const deal = await dealToTenant(agent, label, qaAccounts.tenant.email, startDate, rentDueDay);
    Object.assign(created, deal);
    created.brokerAppointmentId = await brokerAppointment(agent, deal.leadId, today);

    // ขั้น 6 หนังสือจอง (rental-lifecycle ขั้น 6 โดยไม่มีเคสระดับ 2)
    const resDefaults = await expectJson<Record<string, unknown> & { termFrom: string; reservationPayment: string | number }>(
      await agent.defaults('reservation', deal.leadId),
      200,
    );
    const letter = { ...resDefaults, landlordEmail: qaAccounts.landlord.email, landlordPhone: TEST_PHONE, paymentMethod: 'transfer' };
    const reservationId = (
      await expectJson<IdBody>(
        await agent.createContract({
          leadId: deal.leadId,
          agreementTypeCode: 'reservation',
          startDate,
          moveInDate: resDefaults.termFrom,
          reservationFee: Number(resDefaults.reservationPayment),
          data: { reservationLetter: letter },
        }),
        201,
      )
    ).id;
    created.reservationId = reservationId;
    await expectJson(await agent.preview(reservationId, 'reservation'), 200);
    await expectJson(await tenant.reservationSlip(reservationId, png(label, 'reservation-slip')), 200);
    await expectJson(
      await agent.financialDocument(reservationId, 'receipt', { receivedBy: 'landlord', paymentMethod: 'transfer', paymentDetails: `${label} bank transfer` }),
      200,
    );
    const attached = await expectJson<{ documents: { id: number; documentTypeCode: string; reviewStatus: string }[] }>(
      await agent.attach(reservationId, pdf(label, 'ownership'), 'ownership_proof', 'property'),
      201,
    );
    const proof = attached.documents.find((doc) => doc.documentTypeCode === 'ownership_proof' && doc.reviewStatus === 'pending');
    expect(proof, 'เอกสารสิทธิ์ที่เพิ่งแนบต้องรอตรวจ').toBeDefined();
    await expectJson(await agent.reviewAttachment(reservationId, proof!.id, { status: 'accepted' }), 201);
    await expectJson(await agent.deliver(reservationId, 'tenant'), 200);
    await expectJson(await agent.deliver(reservationId, 'owner'), 200);
    await expectJson(await agent.sign(reservationId, { parties: ['agent'], signaturePng: SIGNATURE }), 200);
    await expectJson(await tenant.sign(reservationId, 'tenant', SIGNATURE), 200);
    await expectJson(await landlord.sign(reservationId, 'owner', SIGNATURE), 200);
    await expectJson(await agent.generate(reservationId, 'reservation'), 200);
    expect((await expectJson<{ status: string }>(await agent.contract(reservationId), 200)).status, 'หนังสือจองออกเอกสารแล้ว').toBe('active');

    // ขั้น 7 สัญญาเช่า
    const leaseDefaults = await expectJson<Record<string, unknown> & { termFrom: string; termTo: string; monthlyRent: string | number; depositAmount: string | number }>(
      await agent.defaults('lease', deal.leadId),
      200,
    );
    const leaseId = (
      await expectJson<IdBody>(
        await agent.createContract({
          leadId: deal.leadId,
          agreementTypeCode: 'lease',
          startDate: leaseDefaults.termFrom,
          endDate: leaseDefaults.termTo,
          monthlyRent: Number(leaseDefaults.monthlyRent),
          deposit: Number(leaseDefaults.depositAmount),
          data: { leaseAgreement: leaseDefaults },
        }),
        201,
      )
    ).id;
    created.leaseId = leaseId;
    for (const subject of ['owner', 'tenant']) {
      await expectJson(await agent.attach(leaseId, pdf(label, `${subject}-id`), 'national_id', subject), 201);
    }
    await expectJson(await agent.preview(leaseId, 'lease'), 200);
    await expectJson(await agent.deliver(leaseId, 'tenant'), 200);
    await expectJson(await agent.deliver(leaseId, 'owner'), 200);
    await expectJson(await tenant.sign(leaseId, 'tenant', SIGNATURE), 200);
    await expectJson(await landlord.sign(leaseId, 'owner', SIGNATURE), 200);
    await expectJson(await agent.witnessSign(leaseId, { asAgent: true, signaturePng: SIGNATURE }), 201);
    await expectJson(await agent.generate(leaseId, 'lease'), 200);

    // ขั้น 8 มัดจำ
    const deposit = (await expectJson<{ depositPayment: { invoiceId?: number } | null }>(await agent.contract(leaseId), 200)).depositPayment;
    expect(deposit?.invoiceId, 'ออกสัญญาเช่าแล้วต้องมีใบแจ้งหนี้มัดจำ').toEqual(expect.any(Number));
    await expectJson(await tenant.depositSlip(leaseId, png(label, 'deposit-slip')), 200);
    await expectJson(
      await agent.invoiceReceipt(deposit!.invoiceId!, { paymentMethod: 'transfer', paymentDetails: `${label} deposit transfer`, receivedBy: 'landlord' }),
      200,
    );

    // ขั้น 9 ส่งมอบห้อง แล้วสัญญาเริ่ม
    const revisionOf = async () => (await expectJson<{ revision: number }>(await agent.handover(leaseId, false), 200)).revision;
    await expectJson(
      await agent.saveHandover(leaseId, { revision: await revisionOf(), handoverDate: today, items: [{ name: `${label} key`, quantity: 2, condition: 'good' }] }),
      200,
    );
    await expectJson(await agent.handoverPhoto(leaseId, png(label, 'move-in'), false), 201);
    const revision = await revisionOf();
    await expectJson(await tenant.signHandover(leaseId, 'tenant', SIGNATURE, revision), 200);
    await expectJson(await landlord.signHandover(leaseId, 'owner', SIGNATURE, revision), 200);
    const lease = await expectJson<{ status: string; data: { endsOn?: unknown } }>(await agent.contract(leaseId), 200);
    expect(lease.status, 'ส่งมอบห้องแล้วสัญญาเช่า active').toBe('active');
    expect(lease.data.endsOn, 'ไม่แจ้งย้ายออก สัญญาต้องไม่มีวันสิ้นสุดก่อนกำหนด').toBeUndefined();

    // ขั้น 10 (บางส่วน): ผู้เช่าสั่งออกบิลที่ถึงกำหนด แต่ไม่ส่งสลิปและไม่ชำระ
    await expectJson(await tenant.refreshMyBills(), 200);
    const bills = (await expectJson<{ id: number; leaseContractId: number; period: string; amount: number; status: string }[]>(await tenant.myBills(), 200))
      .filter((bill) => bill.leaseContractId === leaseId);
    const seen = JSON.stringify(bills.map((bill) => [bill.period, bill.status, bill.amount]));
    expect(bills, `บิลของสัญญานี้: ${seen}`).toHaveLength(2);
    // บิลเดือนแรกหักเงินจองเต็มจำนวน จึงยอด 0 และ paid (เหมือน rental-lifecycle.write.spec.ts:559) ข้อมูลตั้งต้นจึงมีบิลค้างชำระใบเดียว
    expect(bills.find((bill) => bill.period === startDate.slice(0, 7)), `บิลเดือนแรก: ${seen}`).toMatchObject({ amount: 0, status: 'paid' });
    const due = bills.find((bill) => bill.period === today.slice(0, 7));
    expect(due, `บิลเดือนนี้ยังไม่ชำระ: ${seen}`).toMatchObject({ amount: DEAL.monthlyRent, status: 'pending' });
    created.unpaidBillId = due!.id;
    const received = (await expectJson<{ id: number; status: string }[]>(await landlord.receivedBills(), 200)).find((bill) => bill.id === due!.id);
    expect(received?.status, 'qa-landlord เห็นบิลเดียวกันว่ายังไม่ชำระ').toBe('pending');

    const tenantAfter = (await contracts(tenant.contracts())).map((c) => c.id).filter((id) => !tenantBefore.includes(id)).sort();
    expect(tenantAfter, 'qa-tenant เห็นสัญญาเพิ่ม 2 ฉบับ (จองกับเช่า)').toEqual([reservationId, leaseId].sort());
  } finally {
    testInfo.annotations.push({ type: 'ป้ายของข้อมูล', description: label }, { type: 'id ที่สร้าง', description: JSON.stringify(created) });
  }
});

/**
 * ช่องในรายการผู้เช่าของนายหน้า (GET /agent/tenants) ที่ 4bb69d3: name = ชื่อที่ส่งตอนสร้าง (agent-tenants.service.ts:176)
 *   brokerAppointmentReady = ลีดผูกห้องแล้วและมีหนังสือแต่งตั้งที่ใช้ได้ของห้องกับผู้เช่ารายนั้น เป็น boolean เสมอ (:182)
 */
interface TenantRow {
  id: number;
  name?: string | null;
  brokerAppointmentReady?: boolean;
}

test('FX-001 a tenant with no documents yet (stops after creating the tenant)', async ({ fixtureParties, runId }, testInfo) => {
  const midnight = nearMidnightReason();
  test.skip(midnight !== null, midnight ?? '');
  // ประมาณ 10 คำขอ บน PROD ช้ากว่าห้องทดลองหลายเท่า (W1/W2 ช้ากว่า 15-20 เท่า) จึงไม่ใช้เวลาจำกัดตั้งต้น 30 วินาที เพื่อไม่ให้หมดเวลากลางขั้น
  test.setTimeout(120_000);
  const label = `E2E-FX-${runId}-001`;
  const { startDate, rentDueDay } = oneMonthBack();
  const created: Record<string, number> = {};
  try {
    Object.assign(created, await dealToTenant(fixtureParties.agent, label, qaE2eTenant.email, startDate, rentDueDay));
    const tenants = await expectJson<TenantRow[]>(await fixtureParties.agentTenants.list(), 200);
    const mine = tenants.find((row) => row.id === created.tenantId);
    expect(mine?.name, 'ผู้เช่าที่สร้างขึ้นในรายการของ qa-agent').toContain(label);
    expect(mine?.brokerAppointmentReady, 'ยังไม่มีหนังสือแต่งตั้ง').toBe(false);
  } finally {
    testInfo.annotations.push({ type: 'ป้ายของข้อมูล', description: label }, { type: 'id ที่สร้าง', description: JSON.stringify(created) });
  }
});

test('FX-002 a tenant with only an active broker appointment (stops after step 5)', async ({ fixtureParties, runId }, testInfo) => {
  const midnight = nearMidnightReason();
  test.skip(midnight !== null, midnight ?? '');
  // ประมาณ 16 คำขอ และสร้าง PDF 2 ฉบับผ่าน Storage (เหตุผลเดียวกับ FX-001)
  test.setTimeout(120_000);
  const label = `E2E-FX-${runId}-002`;
  const today = bangkokDate();
  const { startDate, rentDueDay } = oneMonthBack();
  const created: Record<string, number> = {};
  try {
    const { agent } = fixtureParties;
    Object.assign(created, await dealToTenant(agent, label, qaE2eTenant.email, startDate, rentDueDay));
    created.brokerAppointmentId = await brokerAppointment(agent, created.leadId, today);
    const tenants = await expectJson<TenantRow[]>(await fixtureParties.agentTenants.list(), 200);
    expect(tenants.find((row) => row.id === created.tenantId)?.brokerAppointmentReady, 'ผู้เช่ามีหนังสือแต่งตั้งที่ใช้ได้').toBe(true);
  } finally {
    testInfo.annotations.push({ type: 'ป้ายของข้อมูล', description: label }, { type: 'id ที่สร้าง', description: JSON.stringify(created) });
  }
});
