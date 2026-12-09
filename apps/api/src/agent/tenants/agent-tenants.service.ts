import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, In, IsNull, Not, QueryFailedError } from "typeorm";
import type {
  AgentTenant,
  CreateAgentTenant,
  UpdateAgentTenant,
} from "@nestyk/types";
import { TenantEntity } from "../../entities/tenant.entity";
import { IDENTITY_NUMBER_MESSAGES, identityNumberProblem, normalizeIdentityNumber } from "../../common/identity-number";
import { LeadEntity } from "../../entities/lead.entity";
import { RentRoomEntity } from "../../entities/rent-room.entity";
import { LeadViewingEntity } from "../../entities/lead-viewing.entity";
import { AgentContractsService, brokerAppointmentKey } from "../contracts/agent-contracts.service";
import { DealOfferEntity } from "../../entities/deal-offer.entity";
import { OFFER_NOT_CONFIRMED, closeOffersOfBookedRoom } from "../contracts/deal-offers.service";
import { isNestyk, roomRowScope, roomRowScopeSql, tenantScopeSql, userIdOf, type DealActor } from "../deal-scope";
import { actorRoomRef, assertLeadRoom, dealRoomRef, findDealRoom, roomColumnSql, roomColumns, roomWhere } from "../deal-room";
import { LeaseContractEntity } from "../../entities/lease-contract.entity";
import { SelfOwnerRoomEntity } from "../../entities/self-owner-room.entity";
import { TENANT_EMAIL_IN_USE_ON_TENANT, assertTenantEmailNotShared } from "../contracts/party-login";

const ROOM_ALREADY_BOOKED = "ห้องนี้มีผู้จองแล้ว";
export const DEAL_ALREADY_CLOSED = "ดีลนี้ยกเลิกหรือสิ้นสุดแล้ว";
export const DEAL_HAS_CONTRACT = "ดีลนี้มีหนังสือจองหรือสัญญาเช่าแล้ว ให้ยกเลิกดีลจากเอกสารนั้น";

/** S41/Q12: the reason typed when a deal without a booking letter is cancelled (kept on the lead, up to 500). */
export function validateBookingCancel(input: unknown): { reason: string } {
  const b = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  if (Object.keys(b).some((key) => key !== "reason")) throw new BadRequestException("ข้อมูลยกเลิกดีลมีฟิลด์ที่ไม่รองรับ");
  const reason = typeof b.reason === "string" ? b.reason.trim() : "";
  if (!reason) throw new BadRequestException({ code: "CANCELLATION_INCOMPLETE", missing: ["reason"], message: "กรุณากรอกเหตุผล" });
  if (reason.length > 500) throw new BadRequestException("เหตุผลต้องไม่เกิน 500 ตัวอักษร");
  return { reason };
}
export const TENANT_EMAIL_LOCKED =
  "ผู้เช่ามีบัญชีเข้าใช้งานแล้ว จึงเปลี่ยนอีเมลไม่ได้ แก้ข้อมูลอื่นได้ตามปกติ";

/** Postgres unique violation on `uq_leads_one_booked_per_room`: two bookings of one room raced. */
function isRoomAlreadyBookedError(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driver = error.driverError as
    | { code?: string; constraint?: string }
    | undefined;
  return (
    driver?.code === "23505" &&
    driver?.constraint === "uq_leads_one_booked_per_room"
  );
}

function parseTenantProfile(input: unknown): UpdateAgentTenant {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new BadRequestException("กรุณาระบุข้อมูลผู้เช่า");
  const b = input as Record<string, unknown>;
  for (const [key, max] of [
    ["firstName", 255],
    ["lastName", 255],
    ["phone", 50],
    ["email", 255],
    ["note", 500],
    ["identityNumber", 100],
    ["nationality", 120],
  ] as const) {
    const v = b[key];
    const required = key === "phone";
    if (v == null && !required) continue;
    if (
      typeof v !== "string" ||
      v.trim().length > max ||
      (required && !v.trim())
    )
      throw new BadRequestException(
        "กรุณาระบุชื่อและเบอร์โทรให้ครบ และตรวจสอบความยาวข้อมูล",
      );
  }
  const email = typeof b.email === "string" ? b.email.trim() : "";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new BadRequestException("รูปแบบอีเมลไม่ถูกต้อง");
  const phone = String(b.phone).trim();
  if (
    !/^[+\d\s().-]+$/.test(phone) ||
    phone.replace(/\D/g, "").length < 7 ||
    phone.replace(/\D/g, "").length > 15
  )
    throw new BadRequestException("กรุณาระบุเบอร์โทรที่ถูกต้อง");
  const identityNumber =
    typeof b.identityNumber === "string" ? b.identityNumber.trim() : "";
  if (
    identityNumber &&
    !/^[A-Za-z0-9][A-Za-z0-9\s/-]{4,99}$/.test(identityNumber)
  )
    throw new BadRequestException(
      "กรุณาระบุเลขบัตรประชาชนหรือพาสปอร์ตให้ถูกต้อง",
    );
  let firstName = typeof b.firstName === "string" ? b.firstName.trim() : "";
  let lastName = typeof b.lastName === "string" ? b.lastName.trim() : "";
  if (!firstName && typeof b.name === "string" && b.name.trim()) {
    const parts = b.name.trim().split(/\s+/);
    firstName = parts[0] ?? "";
    lastName = lastName || parts.slice(1).join(" ");
  }
  if (!firstName || firstName.length > 255 || lastName.length > 255)
    throw new BadRequestException(
      "กรุณาระบุชื่อและเบอร์โทรให้ครบ และตรวจสอบความยาวข้อมูล",
    );
  // tenants.name is varchar(255): check the joined name too, like agent-leads.service.ts (QA, 11 Nov 2026).
  const name = [firstName, lastName].filter(Boolean).join(" ");
  if (name.length > 255)
    throw new BadRequestException("ชื่อและนามสกุลรวมกันต้องไม่เกิน 255 ตัวอักษร");
  return {
    name,
    firstName,
    lastName,
    phone,
    email,
    note: typeof b.note === "string" ? b.note.trim() : "",
    identityNumber,
    nationality:
      typeof b.nationality === "string" ? b.nationality.trim() : "",
  };
}

/** C3 (Aof, 22 Oct 2026): a Thai ID number must pass its check digit; a Thai national must give a Thai ID. */
function assertTenantIdentity(identityNumber: string | undefined | null, nationality: string | undefined | null) {
  const value = (identityNumber ?? "").trim();
  if (!value) return;
  const problem = identityNumberProblem(value, nationality);
  if (problem) throw new BadRequestException(IDENTITY_NUMBER_MESSAGES[problem]);
}

export function validateTenantProfile(input: unknown): UpdateAgentTenant {
  return parseTenantProfile(input);
}

export function validateTenant(input: unknown): CreateAgentTenant {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new BadRequestException("กรุณาระบุข้อมูลผู้เช่า");
  const b = input as Record<string, unknown>;
  for (const key of ["leadId", "rentRoomId"])
    if (
      !Number.isSafeInteger(b[key]) ||
      Number(b[key]) < 1 ||
      Number(b[key]) > 2147483647
    )
      throw new BadRequestException("กรุณาเลือก Lead และห้องที่เช่า");
  return {
    leadId: Number(b.leadId),
    rentRoomId: Number(b.rentRoomId),
    ...parseTenantProfile(input),
  };
}

@Injectable()
export class AgentTenantsService {
  constructor(
    private readonly db: DataSource,
    private readonly contracts: AgentContractsService,
  ) {}
  private query(agentId: DealActor | number) {
    return this.db
      .getRepository(TenantEntity)
      .createQueryBuilder("tenant")
      .leftJoinAndSelect("tenant.lead", "lead")
      .leftJoinAndSelect("lead.rent_room", "room")
      .leftJoinAndSelect("room.property", "property")
      .leftJoinAndSelect("lead.self_owner_room", "soRoom")
      .leftJoinAndSelect("soRoom.property", "soProperty")
      .where(tenantScopeSql(agentId, "tenant").sql, tenantScopeSql(agentId, "tenant").params);
  }
  private serialize(
    t: TenantEntity,
    contracts: AgentTenant["contracts"],
    appointments: Set<string> = new Set(),
  ): AgentTenant {
    // C2.2: a NESTYK tenant's room is the self owner room of its lead.
    const soRoom = t.lead?.self_owner_room;
    const property = soRoom ? soRoom.property : t.lead?.rent_room?.property;
    const ref = t.lead ? dealRoomRef(t.lead) : null;
    const own = contracts.filter((c) => c.tenantId === t.id);
    const fullAddress = property
      ? [
          property.address,
          property.subdistrict,
          property.district,
          property.province,
          property.postal_code,
        ]
          .map((part) => (typeof part === "string" ? part.trim() : ""))
          .filter((part) => part && part !== "-")
          .join(", ") || null
      : null;
    return {
      id: t.id,
      leadId: t.lead_id,
      name: t.name,
      firstName: t.first_name ?? "",
      lastName: t.last_name ?? "",
      phone: t.phone,
      email: t.email,
      hasAccount: t.user_id != null,
      brokerAppointmentReady: ref != null && appointments.has(brokerAppointmentKey(ref.id, t.id)),
      // Q13 (QA SIT 8 Dec 2026): the deal was cancelled or the stay ended, so the room is no longer held for them.
      bookingReleased: t.lead?.tenant_id === t.id && t.lead.status === "booked" && t.lead.booking_released_at != null,
      note: t.note,
      identityNumber: t.identity_number ?? null,
      nationality: t.nationality ?? null,
      createdAt: t.created_at.toISOString(),
      property:
        property?.name ||
        (soRoom ? soRoom.room_name : t.lead?.rent_room?.listing_title) ||
        "ยังไม่ระบุห้อง",
      // S10 (QA SIT 8 Dec 2026): a room saved without its number shows the unit from the tenant's documents.
      room:
        (soRoom ? soRoom.room_number : t.lead?.rent_room?.room_id) ||
        [...own].sort((a, b) => b.id - a.id).find((c) => c.status !== "cancelled" && c.room)?.room ||
        null,
      fullAddress,
      selfOwnerRoomId: t.lead?.self_owner_room_id ?? null,
      contracts: own,
    };
  }
  async list(agentId: DealActor | number) {
    const [tenants, contracts, appointments] = await Promise.all([
      this.query(agentId).orderBy("tenant.id", "DESC").getMany(),
      this.contracts.list(agentId),
      this.contracts.activeBrokerAppointments(agentId),
    ]);
    return tenants.map((t) => this.serialize(t, contracts, appointments));
  }
  async view(agentId: DealActor | number, id: number) {
    const tenant = await this.query(agentId)
      .andWhere("tenant.id = :id", { id })
      .getOne();
    if (!tenant) throw new NotFoundException("ไม่พบผู้เช่า");
    const roomId = tenant.lead ? dealRoomRef(tenant.lead)?.id : null;
    const [contracts, appointments] = await Promise.all([
      this.contracts.list(agentId),
      this.contracts.activeBrokerAppointments(agentId, { roomIds: roomId != null ? [roomId] : [], tenantIds: [tenant.id] }),
    ]);
    return this.serialize(tenant, contracts, appointments);
  }
  async leadOptions(agentId: DealActor | number, q = "") {
    const leads = await this.db
      .getRepository(LeadEntity)
      .createQueryBuilder("lead")
      .where(roomRowScopeSql(agentId, "lead").sql, roomRowScopeSql(agentId, "lead").params)
      .andWhere("lead.tenant_id IS NULL")
      .andWhere("lead.status != :lost", { lost: "lost" })
      .andWhere("(lead.name ILIKE :q OR lead.first_name ILIKE :q OR lead.last_name ILIKE :q OR lead.phone ILIKE :q)", {
        q: `%${String(q).slice(0, 255)}%`,
      })
      .orderBy("lead.id", "DESC")
      .take(30)
      .getMany();
    return leads.map((l) => ({
      id: l.id,
      name: l.name,
      firstName: l.first_name ?? "",
      lastName: l.last_name ?? "",
      phone: l.phone,
      email: l.email,
      nationality: l.nationality,
    }));
  }
  async roomOptions(
    agentId: DealActor | number,
    q = "",
    options: { leadId?: number; roomId?: number } = {},
  ) {
    const search = String(q).slice(0, 255);
    if (isNestyk(agentId)) return this.selfOwnerRoomOptions(agentId, search, options);
    const latest = await this.db
      .getRepository(RentRoomEntity)
      .createQueryBuilder("room")
      .leftJoinAndSelect("room.property", "property")
      .where("room.created_by_user_id = :agentId", { agentId: userIdOf(agentId) })
      .andWhere(
        "(property.name ILIKE :q OR room.room_id ILIKE :q OR room.listing_title ILIKE :q)",
        { q: `%${search}%` },
      )
      .orderBy("room.id", "DESC")
      .take(30)
      .getMany();
    // Rooms the lead has a viewing for, and the room being booked, lead the list even when they
    // are not among the latest 30.
    const viewedIds = options.leadId
      ? await this.viewedRoomIds(agentId, options.leadId)
      : [];
    const pinnedIds = [
      ...new Set([...(options.roomId ? [options.roomId] : []), ...viewedIds]),
    ];
    const pinned = await this.roomsById(agentId, pinnedIds, search);
    const pinnedSet = new Set(pinned.map((r) => r.id));
    const rooms = [
      ...pinned,
      ...latest.filter((r) => !pinnedSet.has(r.id)),
    ].slice(0, 30);
    const bookedBy = await this.bookedLeadNames(
      agentId,
      rooms.map((r) => r.id),
    );
    const viewed = new Set(viewedIds);
    return rooms.map((r) => ({
      id: r.id,
      property: r.property?.name || r.listing_title || "ไม่ระบุโครงการ",
      room: r.room_id,
      viewed: viewed.has(r.id),
      bookedBy: bookedBy.get(r.id) ?? null,
    }));
  }
  /**
   * C2.2: NESTYK's room picker lists self owner rooms; a lead's picker has only the room the lead was opened for.
   * `bookedBy` names the booked lead whichever admin made it (the deals are NESTYK's, not one admin's).
   */
  private async selfOwnerRoomOptions(actor: DealActor | number, search: string, options: { leadId?: number; roomId?: number }) {
    const lead = options.leadId
      ? await this.db.getRepository(LeadEntity).findOne({ select: { id: true, self_owner_room_id: true }, where: { id: options.leadId, ...roomRowScope(actor) } })
      : null;
    const qb = this.db.getRepository(SelfOwnerRoomEntity).createQueryBuilder("room")
      .leftJoinAndSelect("room.property", "property")
      .where("(property.name ILIKE :q OR room.room_number ILIKE :q OR room.room_name ILIKE :q)", { q: `%${search}%` });
    if (options.leadId) qb.andWhere("room.id = :leadRoom", { leadRoom: lead?.self_owner_room_id ?? 0 });
    const rooms = await qb.orderBy("room.id", "DESC").take(30).getMany();
    const ids = rooms.map((r) => r.id);
    const booked = ids.length
      ? await this.db.getRepository(LeadEntity).find({
          select: { id: true, name: true, self_owner_room_id: true },
          where: { self_owner_room_id: In(ids), status: "booked", booking_released_at: IsNull() },
        })
      : [];
    const viewed = lead
      ? new Set((await this.db.getRepository(LeadViewingEntity).find({
          select: { id: true, self_owner_room_id: true },
          where: { lead_id: lead.id, status: Not("cancelled") },
        })).map((v) => v.self_owner_room_id))
      : new Set<number | null>();
    return rooms.map((r) => ({
      id: r.id,
      property: r.property?.name || r.room_name || "ไม่ระบุโครงการ",
      room: r.room_number,
      viewed: viewed.has(r.id),
      bookedBy: booked.find((l) => l.self_owner_room_id === r.id)?.name ?? null,
    }));
  }
  /** Rooms this lead has a viewing of that was not cancelled. */
  private async viewedRoomIds(agentId: DealActor | number, leadId: number) {
    const viewings = await this.db.getRepository(LeadViewingEntity).find({
      where: {
        lead_id: leadId,
        ...roomRowScope(agentId),
        status: Not("cancelled"),
      },
      select: { id: true, rent_room_id: true },
    });
    return [...new Set(viewings.map((v) => v.rent_room_id).filter((id): id is number => id !== null))];
  }
  private async roomsById(agentId: DealActor | number, ids: number[], search: string) {
    if (!ids.length) return [];
    const rooms = await this.db.getRepository(RentRoomEntity).find({
      where: { id: In(ids), created_by_user_id: userIdOf(agentId) },
      relations: { property: true },
      order: { id: "DESC" },
    });
    const needle = search.trim().toLowerCase();
    if (!needle) return rooms;
    return rooms.filter((r) =>
      [r.property?.name, r.room_id, r.listing_title].some((value) =>
        (value ?? "").toLowerCase().includes(needle),
      ),
    );
  }
  /** Room id → name of the agent's lead that booked it. */
  private async bookedLeadNames(agentId: DealActor | number, roomIds: number[]) {
    const names = new Map<number, string>();
    if (!roomIds.length) return names;
    const leads = await this.db.getRepository(LeadEntity).find({
      where: {
        rent_room_id: In(roomIds),
        status: "booked",
        booking_released_at: IsNull(),
        created_by_user_id: userIdOf(agentId),
      },
      select: { id: true, name: true, rent_room_id: true },
    });
    for (const lead of leads)
      if (lead.rent_room_id != null) names.set(lead.rent_room_id, lead.name);
    return names;
  }
  async create(agentId: DealActor | number, input: unknown) {
    const b = validateTenant(input);
    const id = await this.promote(agentId, b).catch((error: unknown) => {
      if (isRoomAlreadyBookedError(error))
        throw new ConflictException({
          code: "ROOM_ALREADY_BOOKED",
          message: ROOM_ALREADY_BOOKED,
        });
      throw error;
    });
    return this.view(agentId, id);
  }
  /** The tenant row and the lead's move to `booked`, in one transaction. */
  private promote(agentId: DealActor | number, b: CreateAgentTenant): Promise<number> {
    return this.db.transaction(async (manager) => {
      const lead = await manager.findOne(LeadEntity, {
        where: { id: b.leadId, ...roomRowScope(agentId) },
        lock: { mode: "pessimistic_write" },
      });
      if (!lead) throw new NotFoundException("ไม่พบ Lead ที่คุณมีสิทธิ์จัดการ");
      if (
        lead.tenant_id ||
        (await manager.findOneBy(TenantEntity, { lead_id: lead.id }))
      )
        throw new ConflictException("Lead นี้ถูกสร้างเป็นผู้เช่าแล้ว");
      if (lead.status === "lost")
        throw new ConflictException(
          "Lead ที่ปิดเป็นไม่สำเร็จยังไม่สามารถสร้างผู้เช่าได้",
        );
      // C2.2: NESTYK books the self owner room its lead was opened for.
      const ref = actorRoomRef(agentId, b.rentRoomId);
      assertLeadRoom(lead, ref);
      // Locked, so two bookings of one room queue up here and the second sees the first below.
      const room = await findDealRoom(manager, agentId, ref, true);
      if (!room) throw new NotFoundException("ไม่พบห้องที่คุณมีสิทธิ์จัดการ");
      // One booked lead per room: say so here, before the unique index does.
      const taken = await manager.findOne(LeadEntity, {
        where: { ...roomWhere(ref), status: "booked", booking_released_at: IsNull() },
      });
      if (taken && taken.id !== lead.id)
        throw new ConflictException({
          code: "ROOM_ALREADY_BOOKED",
          message:
            taken.created_by_user_id === userIdOf(agentId)
              ? `${ROOM_ALREADY_BOOKED} (${taken.name})`
              : ROOM_ALREADY_BOOKED,
        });
      // D2 (AC-2.4, Aof 22 Oct 2026): a new booking needs the offer the landlord confirmed for this lead and room.
      // Locked after the lead and the room, so a cancel or a landlord confirmation waits for this booking.
      const offer = await manager.findOne(DealOfferEntity, {
        where: { lead_id: lead.id, ...roomWhere(ref), status: "confirmed" },
        lock: { mode: "pessimistic_write" },
      });
      if (!offer)
        throw new BadRequestException({ code: "OFFER_NOT_CONFIRMED", message: OFFER_NOT_CONFIRMED });
      // C3 (Aof, 22 Oct 2026): the number is checked with the nationality the tenant record will keep.
      assertTenantIdentity(b.identityNumber, b.nationality || lead.nationality);
      // S51: an email whose account is another person's is refused here, not only at the reservation letter.
      if (b.email)
        await assertTenantEmailNotShared(
          manager,
          { email: b.email, leadId: lead.id, name: b.name, firstName: b.firstName, lastName: b.lastName, identityNumber: b.identityNumber },
          TENANT_EMAIL_IN_USE_ON_TENANT,
        );
      const tenant = await manager.save(
        TenantEntity,
        manager.create(TenantEntity, {
          lead_id: lead.id,
          created_by_user_id: userIdOf(agentId),
          name: b.name,
          first_name: b.firstName,
          last_name: b.lastName,
          phone: b.phone,
          email: b.email || null,
          note: b.note || null,
          identity_number: b.identityNumber || null,
          nationality: b.nationality || lead.nationality || null,
        }),
      );
      lead.tenant_id = tenant.id;
      Object.assign(lead, roomColumns(ref));
      lead.status = "booked";
      lead.booking_released_at = null;
      await manager.save(LeadEntity, lead);
      // AC-3.1: the other leads' open offers for this room close as "room taken".
      await closeOffersOfBookedRoom(manager, ref, lead.id, new Date());
      return tenant.id;
    });
  }
  /**
   * S41/Q12 (QA SIT 8 Dec 2026, Mos): cancel a booked deal that has no booking letter or lease yet, from the tenant
   * or the lead page (POST /agent/tenants/:id/cancel-booking). No money was taken, so only a reason is asked; it is
   * kept on the lead and the room is released as the contract cancellation does (deal-cancellation.ts). A deal with a
   * letter or lease is cancelled through it instead (POST /agent/contracts/:id/cancel-deal: fault, evidence, money).
   */
  async cancelBooking(agentId: DealActor | number, id: number, input: unknown) {
    const { reason } = validateBookingCancel(input);
    const tenant = await this.query(agentId).andWhere("tenant.id = :id", { id }).getOne();
    if (!tenant) throw new NotFoundException("ไม่พบผู้เช่า");
    await this.db.transaction(async (manager) => {
      // Lead then room, the order booking and the contract flows lock them in.
      const lead = await manager.findOne(LeadEntity, {
        where: { id: tenant.lead_id, ...roomRowScope(agentId) },
        lock: { mode: "pessimistic_write" },
      });
      const ref = lead ? dealRoomRef(lead) : null;
      if (!lead || lead.tenant_id !== tenant.id || !ref) throw new NotFoundException("ไม่พบลีดหรือห้องของดีลนี้");
      if (lead.status !== "booked" || lead.booking_released_at)
        throw new ConflictException({ code: "DEAL_ALREADY_CLOSED", message: DEAL_ALREADY_CLOSED });
      if (!(await findDealRoom(manager, agentId, ref, true))) throw new NotFoundException("ไม่พบลีดหรือห้องของดีลนี้");
      const room = roomColumnSql(ref, "c");
      const open = await manager.getRepository(LeaseContractEntity).createQueryBuilder("c")
        .leftJoin("c.template", "template").leftJoin("c.agreement_type", "agreementType")
        .where(`c.lead_id = :leadId AND c.tenant_id = :tenantId AND ${room.sql}`, { leadId: lead.id, tenantId: tenant.id, ...room.params })
        .andWhere("COALESCE(template.form_kind, agreementType.form_kind) IN ('reservation', 'lease', 'renewal')")
        .andWhere("c.status NOT IN ('cancelled', 'expired', 'terminated')")
        .orderBy("c.id", "DESC")
        .getOne();
      if (open)
        throw new ConflictException({ code: "DEAL_HAS_CONTRACT", contractId: open.id, message: DEAL_HAS_CONTRACT });
      await manager.update(LeadEntity, { id: lead.id }, { booking_released_at: new Date(), lost_reason: reason });
    });
    return this.view(agentId, id);
  }
  async update(agentId: DealActor | number, id: number, input: unknown) {
    const b = validateTenantProfile(input);
    const tenant = await this.query(agentId)
      .andWhere("tenant.id = :id", { id })
      .getOne();
    if (!tenant) throw new NotFoundException("ไม่พบผู้เช่า");
    // C2: once a reservation letter made a login for this email, the email is the account; keep it.
    const sameEmail = (a: string | null | undefined) => (a ?? "").trim().toLowerCase();
    if (tenant.user_id != null && sameEmail(b.email) !== sameEmail(tenant.email))
      throw new ConflictException({ code: "TENANT_EMAIL_LOCKED", message: TENANT_EMAIL_LOCKED });
    tenant.name = b.name;
    tenant.first_name = b.firstName;
    tenant.last_name = b.lastName;
    tenant.phone = b.phone;
    // With a login the stored email stays exactly as it is (the check above allows only a case/space difference).
    if (tenant.user_id == null) tenant.email = b.email || null;
    tenant.note = b.note || null;
    // C3: only a new or changed number (or nationality) is checked, so an old record can still be edited.
    if (
      normalizeIdentityNumber(b.identityNumber) !== normalizeIdentityNumber(tenant.identity_number) ||
      (b.nationality || "").trim() !== (tenant.nationality ?? "").trim()
    )
      assertTenantIdentity(b.identityNumber, b.nationality);
    tenant.identity_number = b.identityNumber || null;
    tenant.nationality = b.nationality || null;
    // S51: before any login the email (and the person it must belong to) is checked like at booking.
    if (tenant.user_id == null && tenant.email)
      await assertTenantEmailNotShared(
        this.db,
        {
          email: tenant.email,
          leadId: tenant.lead_id,
          name: tenant.name,
          firstName: tenant.first_name,
          lastName: tenant.last_name,
          identityNumber: tenant.identity_number,
        },
        TENANT_EMAIL_IN_USE_ON_TENANT,
      );
    // Drafts nobody has signed or paid follow the new details (and their booking invoice).
    await this.contracts.saveTenantAndRefreshDrafts(agentId, tenant);
    return this.view(agentId, id);
  }
}
