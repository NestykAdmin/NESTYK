import { BadRequestException } from "@nestjs/common";
import { contractAmount } from './contract-money';
import { isIsoDate, leaseTermEnd } from "./lease-term";
import { landlordIdentityError, nationalityError } from "../../common/identity-number";
import { assertLandlordAddressPresent } from "./landlord-address";
import type { LeaseAgreementInput, LeaseUsePolicy } from "@nestyk/types";

const TEXT = [
  ["documentNo", 40],
  ["issueDate", 32],
  ["landlordName", 80],
  ["landlordFirstName", 80],
  ["landlordLastName", 80],
  ["landlordNationality", 40],
  ["landlordId", 40],
  ["landlordAddress", 160],
  ["landlordPhone", 40],
  ["landlordEmail", 80],
  ["tenantName", 80],
  ["tenantFirstName", 80],
  ["tenantLastName", 80],
  ["tenantNationality", 40],
  ["tenantId", 40],
  ["tenantAddress", 160],
  ["tenantPhone", 40],
  ["tenantEmail", 80],
  ["propertyType", 60],
  ["project", 80],
  ["houseNo", 40],
  ["propertyAddress", 160],
  ["roomType", 60],
  ["floor", 20],
  ["area", 20],
  ["termMonths", 12],
  ["termFrom", 32],
  ["termTo", 32],
  ["monthlyRent", 40],
  ["monthlyRentWords", 80],
  ["rentDueDay", 8],
  ["graceDay", 8],
  ["latePenalty", 24],
  ["latePenaltyWords", 60],
  ["bankName", 80],
  ["accountName", 80],
  ["accountNo", 40],
  ["otherPaymentMethod", 160],
  ["advanceMonths", 8],
  ["advanceAmount", 40],
  ["depositMonths", 8],
  ["depositAmount", 40],
  ["otherInitialPayment", 120],
  ["otherInitialPaymentAmount", 40],
  ["additionalTerms", 800],
  ["agentContact", 200],
  ["witnessSignName", 60],
] as const;

const MAX_SIGNATURE_BYTES = 2 * 1024 * 1024;
const PNG_MAGIC = "89504e470d0a1a0a";

function leaseUsePolicy(value: unknown): LeaseUsePolicy {
  if (value == null || value === "") return "";
  if (value === "prohibited" || value === "as_specified") return value;
  throw new BadRequestException("เงื่อนไขสัตว์เลี้ยงหรือการสูบบุหรี่ไม่ถูกต้อง");
}

export function leaseInitialPaymentTotal(data: LeaseAgreementInput): string {
  if (Number(data.advanceMonths) > 0 && !data.advanceAmount?.trim())
    return "";
  if (data.otherInitialPayment?.trim() && !data.otherInitialPaymentAmount?.trim())
    return "";
  const amounts = [data.advanceAmount, data.depositAmount, data.otherInitialPaymentAmount]
    .map((amount) => amount?.trim()).filter((amount): amount is string => Boolean(amount));
  if (!amounts.length || amounts.some((amount) => !/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(amount)))
    return "";
  const satang = amounts.reduce((sum, amount) => sum + Math.round(Number(amount.replace(/,/g, "")) * 100), 0);
  return (satang / 100).toFixed(2);
}

function optionalPng(value: unknown, label: string): string {
  if (value == null || value === "") return "";
  if (typeof value !== "string")
    throw new BadRequestException(`${label}ไม่ถูกต้อง`);
  const raw = value.replace(/^data:image\/png;base64,/i, "");
  let png: Buffer;
  try {
    png = Buffer.from(raw, "base64");
  } catch {
    throw new BadRequestException(`${label}ไม่ถูกต้อง`);
  }
  if (
    png.length < 32 ||
    png.length > MAX_SIGNATURE_BYTES ||
    png.subarray(0, 8).toString("hex") !== PNG_MAGIC
  )
    throw new BadRequestException(`${label}ต้องเป็นไฟล์ PNG`);
  return value.startsWith("data:") ? value : `data:image/png;base64,${raw}`;
}

export function emptyLeaseAgreement(): LeaseAgreementInput {
  return {
    documentNo: "",
    issueDate: "",
    landlordName: "",
    landlordFirstName: "",
    landlordLastName: "",
    landlordNationality: "",
    landlordId: "",
    landlordAddress: "",
    landlordPhone: "",
    landlordEmail: "",
    tenantName: "",
    tenantFirstName: "",
    tenantLastName: "",
    tenantNationality: "",
    tenantId: "",
    tenantAddress: "",
    tenantPhone: "",
    tenantEmail: "",
    propertyType: "",
    project: "",
    houseNo: "",
    propertyAddress: "",
    roomType: "",
    floor: "",
    area: "",
    termMonths: "",
    termFrom: "",
    termTo: "",
    monthlyRent: "",
    monthlyRentWords: "",
    rentDueDay: "",
    graceDay: "",
    latePenalty: "",
    latePenaltyWords: "",
    bankName: "",
    accountName: "",
    accountNo: "",
    otherPaymentMethod: "",
    advanceMonths: "",
    advanceAmount: "",
    depositMonths: "",
    depositAmount: "",
    otherInitialPayment: "",
    otherInitialPaymentAmount: "",
    petPolicy: "",
    smokingPolicy: "",
    additionalTerms: "",
    agentContact: "",
    landlordSignName: "",
    tenantSignName: "",
    witnessSignName: "",
    landlordSignaturePng: "",
    tenantSignaturePng: "",
  };
}

export function validateLeaseAgreement(input: unknown): LeaseAgreementInput {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new BadRequestException("กรุณาระบุข้อมูลสัญญาเช่า");
  const b = input as Record<string, unknown>;
  const out = emptyLeaseAgreement();
  for (const [key, max] of TEXT) {
    const v = b[key];
    if (key === "landlordAddress") assertLandlordAddressPresent(v);
    if (
      (key === "landlordFirstName" ||
        key === "landlordLastName" ||
        key === "tenantFirstName" ||
        key === "tenantLastName" ||
        key === "otherInitialPaymentAmount") &&
      (v == null || v === "")
    ) {
      out[key] = "";
      continue;
    }
    if (typeof v !== "string" || v.trim().length > max)
      throw new BadRequestException(`ข้อมูลในฟอร์มไม่ครบหรือยาวเกินไป (${key} ไม่เกิน ${max} ตัวอักษร)`);
    out[key] = v.trim();
  }
  out.petPolicy = leaseUsePolicy(b.petPolicy);
  out.smokingPolicy = leaseUsePolicy(b.smokingPolicy);
  if ((out.petPolicy === "as_specified" || out.smokingPolicy === "as_specified") && !out.additionalTerms)
    throw new BadRequestException("กรุณาระบุรายละเอียดสัตว์เลี้ยงหรือพื้นที่สูบบุหรี่ในข้อ 18");
  if (out.landlordFirstName)
    out.landlordName = [out.landlordFirstName, out.landlordLastName].filter(Boolean).join(" ");
  if (out.tenantFirstName)
    out.tenantName = [out.tenantFirstName, out.tenantLastName].filter(Boolean).join(" ");
  out.landlordSignaturePng = optionalPng(
    b.landlordSignaturePng,
    "ลายเซ็นผู้ให้เช่า",
  );
  out.tenantSignaturePng = optionalPng(
    b.tenantSignaturePng,
    "ลายเซ็นผู้เช่า",
  );
  for (const key of [
    "issueDate",
    "landlordName",
    "tenantName",
    "project",
    "termFrom",
    "termTo",
    "monthlyRent",
    "depositAmount",
  ] as const) {
    if (!out[key])
      throw new BadRequestException("กรุณากรอกข้อมูลที่จำเป็นให้ครบ");
  }
  for (const key of ["issueDate", "termFrom", "termTo"] as const) {
    if (!isIsoDate(out[key]))
      throw new BadRequestException("รูปแบบวันที่ไม่ถูกต้อง (YYYY-MM-DD)");
  }
  if (out.termTo <= out.termFrom)
    throw new BadRequestException("วันสิ้นสุดต้องอยู่หลังวันเริ่มเช่า");
  // A8 (Mos, QA SIT 8 Dec 2026): the landlord's and the tenant's nationality are required.
  const nationalityProblem = nationalityError(out.landlordNationality, "landlord") ?? nationalityError(out.tenantNationality, "tenant");
  if (nationalityProblem) throw new BadRequestException(nationalityProblem);
  const landlordIdProblem = landlordIdentityError(out.landlordId, out.landlordNationality);
  if (landlordIdProblem) throw new BadRequestException(landlordIdProblem);
  contractAmount(out.monthlyRent, 'ค่าเช่า', true);
  contractAmount(out.depositAmount, 'เงินประกัน');
  for (const key of ['advanceAmount', 'latePenalty'] as const) {
    if (out[key]) contractAmount(out[key], key);
  }
  if (out.otherInitialPaymentAmount) {
    contractAmount(out.otherInitialPaymentAmount, "ยอดรายการแรกเข้าอื่น");
    if (!out.otherInitialPayment)
      throw new BadRequestException("กรุณาระบุรายละเอียดรายการแรกเข้าอื่น");
  }
  for (const key of ['rentDueDay', 'graceDay'] as const) {
    if (out[key] && (!/^\d{1,2}$/.test(out[key]) || Number(out[key]) < 1 || Number(out[key]) > 31)) throw new BadRequestException(`${key}ต้องเป็นวันที่ 1–31`);
  }
  for (const key of ['advanceMonths', 'depositMonths'] as const) {
    if (out[key] && (!/^\d{1,2}$/.test(out[key]) || Number(out[key]) > 12)) throw new BadRequestException(`${key}ต้องเป็นจำนวนเดือน 0–12`);
  }
  const termMonths = Number(out.termMonths);
  if (/^\d{1,3}$/.test(out.termMonths) && termMonths > 0) {
    const termEnd = leaseTermEnd(out.termFrom, termMonths);
    if (out.termTo !== termEnd)
      throw new BadRequestException(
        "วันสิ้นสุดต้องเป็นวันก่อนครบรอบตามจำนวนเดือน เช่น เริ่ม 25 ธ.ค. ต่อ 12 เดือน สิ้นสุด 24 ธ.ค. ปีถัดไป",
      );
  }
  out.landlordSignName = out.landlordName;
  out.tenantSignName = out.tenantName;
  if (!out.witnessSignName) out.witnessSignName = out.agentContact;
  return out;
}

/** Persistable fields only — drop large signature payloads from contract JSON. */
export function leaseAgreementSnapshot(
  data: LeaseAgreementInput,
): Omit<LeaseAgreementInput, "landlordSignaturePng" | "tenantSignaturePng"> {
  const {
    landlordSignaturePng: _l,
    tenantSignaturePng: _t,
    ...rest
  } = data;
  return rest;
}

// S16/S36.1 (QA SIT 8 Dec 2026): the lease shows the property and room type in words, not the master code.
// (The API does not read @nestyk/i18n, so the words of the master codes live here.)
const PROPERTY_TYPE_WORDS: Record<string, string> = {
  condo: "คอนโด (Condo)",
  apartment: "อะพาร์ตเมนต์ (Apartment)",
  house: "บ้าน (House)",
};
const ROOM_TYPE_WORDS: Record<string, string> = {
  studio: "สตูดิโอ (Studio)",
  one_bedroom: "1 ห้องนอน (1 Bedroom)",
  one_bedroom_plus: "1 ห้องนอนพลัส (1 Bedroom Plus)",
  two_bedroom: "2 ห้องนอน (2 Bedrooms)",
  three_bedroom: "3 ห้องนอน (3 Bedrooms)",
  four_bedroom: "4 ห้องนอน (4 Bedrooms)",
  duplex: "ดูเพล็กซ์ (Duplex)",
  penthouse: "เพนต์เฮาส์ (Penthouse)",
};
export function propertyTypeWords(code: string | null | undefined): string {
  const key = code?.trim() ?? "";
  return PROPERTY_TYPE_WORDS[key] ?? key;
}
export function roomTypeWords(code: string | null | undefined): string {
  const key = code?.trim() ?? "";
  return ROOM_TYPE_WORDS[key] ?? key;
}

type LayoutRoom = {
  layout_values?: Array<{ layout?: { code?: string | null } | null; value?: string | null }> | null;
  room_type?: { bedroom_count?: number | null } | null;
} | null | undefined;

/** S14/S16 (QA SIT 8 Dec 2026): the room's floor, size, bedrooms and bathrooms from its layout values
 *  (a rent room keeps the size as `room_size`; a self owner room is read as `area_sqm`). */
export function roomLayoutFields(room: LayoutRoom): { floor: string; area: string; beds: string; baths: string } {
  const value = (...codes: string[]) => {
    for (const code of codes) {
      const text = room?.layout_values?.find((row) => row.layout?.code === code)?.value?.trim();
      if (text) return text;
    }
    return "";
  };
  const bedroomCount = room?.room_type?.bedroom_count;
  return {
    floor: value("floor"),
    area: value("room_size", "area_sqm", "area"),
    beds: value("bedroom") || (bedroomCount != null ? String(bedroomCount) : ""),
    baths: value("bathroom"),
  };
}

export function pickLeaseRentFromRoom(
  room:
    | {
        price_rows?: Array<{
          price: string;
          contract_type?: { term_months?: number } | null;
        }> | null;
        prices?: Record<string, unknown>[] | null;
        advance_rent_months?: number | null;
        deposit_months?: number | null;
      }
    | null
    | undefined,
  preferredMonths: number | null | undefined,
): {
  monthlyRent: string;
  termMonths: string;
  advanceMonths: string;
  depositMonths: string;
} {
  type Row = { price: number; termMonths: number | null };
  const rows: Row[] = [];
  if (room?.price_rows?.length) {
    for (const row of room.price_rows) {
      const price = Number(row.price);
      if (!Number.isFinite(price)) continue;
      rows.push({
        price,
        termMonths: row.contract_type?.term_months ?? null,
      });
    }
    rows.sort((a, b) => (a.termMonths ?? 0) - (b.termMonths ?? 0));
  } else if (room?.prices?.length) {
    for (const row of room.prices) {
      const price = Number(row.price);
      if (
        !Number.isFinite(price) ||
        typeof row.contractTypeCode !== "string"
      )
        continue;
      rows.push({
        price,
        termMonths:
          Number(String(row.contractTypeCode).replace("monthly_", "")) || null,
      });
    }
  }
  const fromLead =
    preferredMonths != null && preferredMonths > 0
      ? String(preferredMonths)
      : "";
  const advanceMonths =
    room?.advance_rent_months != null ? String(room.advance_rent_months) : "";
  const depositMonths =
    room?.deposit_months != null ? String(room.deposit_months) : "";
  if (!rows.length)
    return { monthlyRent: "", termMonths: fromLead, advanceMonths, depositMonths };
  const match =
    preferredMonths != null
      ? rows.find((r) => r.termMonths === preferredMonths)
      : undefined;
  const picked = match ?? rows[0]!;
  return {
    monthlyRent: String(picked.price),
    termMonths:
      fromLead || (picked.termMonths != null ? String(picked.termMonths) : ""),
    advanceMonths,
    depositMonths,
  };
}
