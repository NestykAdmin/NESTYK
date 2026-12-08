import {
  PDFDocument,
  PDFHexString,
  PDFPage,
  rgb,
  beginText,
  endText,
  setFontAndSize,
  setTextMatrix,
  showText,
  setFillingRgbColor,
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import sharp from "sharp";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { LeaseAgreementInput } from "@nestyk/types";
import { leaseInitialPaymentTotal } from "./lease-agreement";
import { bahtText } from "./financial-document";
import { appendContractTerms, bahtInEnglish, wrapContractText } from "./contract-pdf-text";

export const LEASE_AGREEMENT_VERSION = "v1";

type LeaseTextField = Exclude<
  keyof LeaseAgreementInput,
  "landlordSignaturePng" | "tenantSignaturePng" | "additionalTerms"
>;

type Blank = {
  page: number;
  x: number;
  w: number;
  y: number;
  size?: number;
  align?: "left" | "center";
};

/**
 * Blank slots measured from pdf.js text runs on lease-agreement.pdf
 * (Letter 612×792). Coordinates are PDF space (origin bottom-left).
 */
const SLOTS: Partial<Record<LeaseTextField, Blank>> = {
  documentNo: { page: 0, x: 470.0, w: 100.0, y: 672.0 },
  issueDate: { page: 0, x: 480.0, w: 90.0, y: 686.0 },
  landlordName: { page: 0, x: 285.0, w: 250.0, y: 557.0 },
  landlordNationality: { page: 0, x: 285.0, w: 250.0, y: 546.0 },
  landlordId: { page: 0, x: 285.0, w: 250.0, y: 535.0 },
  landlordAddress: { page: 0, x: 285.0, w: 250.0, y: 522.0 },
  landlordPhone: { page: 0, x: 285.0, w: 88.0, y: 510.0 },
  landlordEmail: { page: 0, x: 445.0, w: 110.0, y: 510.0 },
  tenantName: { page: 0, x: 285.0, w: 250.0, y: 454.0 },
  tenantNationality: { page: 0, x: 285.0, w: 250.0, y: 443.0 },
  tenantId: { page: 0, x: 285.0, w: 250.0, y: 431.0 },
  tenantAddress: { page: 0, x: 285.0, w: 250.0, y: 420.0 },
  tenantPhone: { page: 0, x: 285.0, w: 88.0, y: 408.0 },
  tenantEmail: { page: 0, x: 445.0, w: 110.0, y: 408.0 },
  propertyType: { page: 0, x: 285.0, w: 250.0, y: 306.0 },
  project: { page: 0, x: 285.0, w: 250.0, y: 295.0 },
  houseNo: { page: 0, x: 285.0, w: 250.0, y: 283.0 },
  propertyAddress: { page: 0, x: 285.0, w: 250.0, y: 272.0 },
  roomType: { page: 0, x: 285.0, w: 250.0, y: 261.0 },
  floor: { page: 0, x: 285.0, w: 250.0, y: 249.0 },
  area: { page: 0, x: 285.0, w: 25.0, y: 238.0 },
  termMonths: { page: 0, x: 148.0, w: 48.0, y: 113.0, align: "center" },
  termFrom: { page: 0, x: 332.0, w: 60.0, y: 113.0, align: "center" },
  termTo: { page: 0, x: 458.0, w: 70.0, y: 113.0, align: "center" },
  monthlyRent: { page: 1, x: 135.0, w: 125.0, y: 621.0, align: "center" },
  monthlyRentWords: { page: 1, x: 295.0, w: 190.0, y: 621.0, align: "center" },
  rentDueDay: { page: 1, x: 185.0, w: 55.0, y: 608.0, align: "center" },
  graceDay: { page: 1, x: 422.0, w: 40.0, y: 608.0, align: "center" },
  latePenalty: { page: 1, x: 320.0, w: 45.0, y: 596.0, align: "center" },
  latePenaltyWords: { page: 1, x: 395.0, w: 90.0, y: 596.0, align: "center" },
  bankName: { page: 1, x: 220.0, w: 280.0, y: 478.0 },
  accountName: { page: 1, x: 220.0, w: 280.0, y: 467.0 },
  accountNo: { page: 1, x: 220.0, w: 280.0, y: 456.0 },
  otherPaymentMethod: { page: 1, x: 78.0, w: 450.0, y: 394.0 },
  advanceMonths: { page: 1, x: 198.0, w: 24.0, y: 254.0, align: "center" },
  advanceAmount: { page: 1, x: 430.0, w: 90.0, y: 254.0, align: "center" },
  depositMonths: { page: 1, x: 224.0, w: 20.0, y: 231.0, align: "center" },
  depositAmount: { page: 1, x: 430.0, w: 90.0, y: 231.0, align: "center" },
  otherInitialPayment: { page: 1, x: 120.0, w: 279.0, y: 208.0 },
  otherInitialPaymentAmount: { page: 1, x: 413, w: 112, y: 202, align: "center" },
  agentContact: { page: 6, x: 78.0, w: 450.0, y: 459.0, size: 8 },
  landlordSignName: {
    page: 6,
    x: 78.0,
    w: 196.0,
    y: 205.0,
    size: 8,
  },
  tenantSignName: {
    page: 6,
    x: 319.0,
    w: 211.0,
    y: 205.0,
    size: 8,
  },
  witnessSignName: {
    page: 6,
    x: 209.0,
    w: 124.0,
    y: 141.0,
    size: 8,
    align: "center",
  },
};

const SIGNATURE_SLOTS: Array<{
  key: "landlordSignaturePng" | "tenantSignaturePng";
  page: number;
  x: number;
  y: number;
  maxW: number;
  maxH: number;
}> = [
  // Footer Sign……Landlord / Tenant on pages 1–6 (0-based 0–5)
  ...[0, 1, 2, 3, 4, 5].flatMap((page) => [
    {
      key: "landlordSignaturePng" as const,
      page,
      x: 90.0,
      y: 42.0,
      maxW: 160,
      maxH: 24,
    },
    {
      key: "tenantSignaturePng" as const,
      page,
      x: 350.0,
      y: 42.0,
      maxW: 160,
      maxH: 24,
    },
  ]),
  // Formal signature boxes on page 7
  {
    key: "landlordSignaturePng",
    page: 6,
    x: 76.0,
    y: 228.0,
    maxW: 130,
    maxH: 36,
  },
  {
    key: "tenantSignaturePng",
    page: 6,
    x: 319.0,
    y: 228.0,
    maxW: 130,
    maxH: 36,
  },
];

function formatDate(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function amountWords(value: string | undefined) {
  const clean = (value ?? "").replace(/[,\s]/g, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return "";
  const amount = Number(clean);
  // The blank is already followed by "บาทถ้วน" on the form, so a whole amount gives the number only.
  return amount > 0 ? bahtText(amount).replace(/บาทถ้วน$/, "") : "";
}

function formatMoney(value: string) {
  const clean = value.replace(/[,\s]/g, "").trim();
  if (!clean) return "";
  if (!/^\d+(\.\d+)?$/.test(clean)) return value.trim();
  const [whole, fraction] = clean.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction != null ? `${grouped}.${fraction}` : grouped;
}

async function transparentSignaturePng(dataUrl: string): Promise<Buffer> {
  const input = Buffer.from(
    dataUrl.replace(/^data:image\/png;base64,/i, ""),
    "base64",
  );
  const { data, info } = await sharp(input)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    if (r >= 235 && g >= 235 && b >= 235) data[i + 3] = 0;
  }
  return sharp(data, {
    raw: {
      width: info.width,
      height: info.height,
      channels: 4,
    },
  })
    .png()
    .toBuffer();
}

function signatureSlots(pageCount: number) {
  const continuation = Array.from({ length: Math.max(0, pageCount - 7) }, (_, offset) => [
    { ...SIGNATURE_SLOTS[0]!, page: 7 + offset },
    { ...SIGNATURE_SLOTS[1]!, page: 7 + offset },
  ]).flat();
  return [...SIGNATURE_SLOTS, ...continuation];
}

/** Prefer dist assets; fall back to src when nest watch missed a new file. */
async function readAsset(name: string): Promise<Buffer> {
  const primary = join(__dirname, "assets", name);
  try {
    return await readFile(primary);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return readFile(
      join(process.cwd(), "src/agent/contracts/assets", name),
    );
  }
}

/** S36.5 (QA SIT 8 Dec 2026): the attachment boxes on page 7, ticked for the files attached to the deal. */
export type LeaseAttachmentMarks = Partial<Record<"inventory" | "handover" | "rightToLet" | "signer" | "buildingRules" | "other", boolean>>;
const ATTACHMENT_BOXES: Record<keyof LeaseAttachmentMarks, { x: number; y: number }> = {
  inventory: { x: 147, y: 432 },
  handover: { x: 282.5, y: 432 },
  rightToLet: { x: 384, y: 432 },
  signer: { x: 147, y: 391 },
  buildingRules: { x: 282.5, y: 391 },
  other: { x: 384, y: 391 },
};
/** The master document types that each box on page 7 stands for. */
export const LEASE_ATTACHMENT_TYPES: Record<string, keyof LeaseAttachmentMarks> = {
  lease_annex_1: "inventory",
  lease_annex_2: "handover",
  ownership_proof: "rightToLet",
  national_id: "signer",
  passport: "signer",
  power_of_attorney: "signer",
  other: "other",
};

export async function createLeaseAgreementPdf(
  data: LeaseAgreementInput,
  attachments: LeaseAttachmentMarks = {},
): Promise<Buffer> {
  const template = await readAsset("lease-agreement.pdf");
  const pdf = await PDFDocument.load(template);
  pdf.registerFontkit(fontkit);
  const bytes = await readAsset("NotoSansThai_400Regular.ttf");
  const font = await pdf.embedFont(bytes, { subset: true });
  const shaping = fontkit.create(bytes);
  const pages = pdf.getPages();
  const fontKeys = pages.map((page) =>
    page.node.newFontDictionary(font.name, font.ref),
  );
  const ink = rgb(0.12, 0.12, 0.12);
  const widthOf = (value: string, size: number) =>
    (shaping.layout(value).positions.reduce((sum, p) => sum + p.xAdvance, 0) *
      size) /
    shaping.unitsPerEm;

  function drawShaped(
    page: PDFPage,
    fontKey: ReturnType<PDFPage["node"]["newFontDictionary"]>,
    value: string,
    x: number,
    y: number,
    size: number,
  ) {
    const run = shaping.layout(value);
    const encoded = font.encodeText(value).asString();
    if (encoded.length !== run.glyphs.length * 4)
      throw new Error("Unexpected font encoding");
    let dx = 0;
    let dy = 0;
    const scale = size / shaping.unitsPerEm;
    page.pushOperators(
      beginText(),
      setFontAndSize(fontKey, size),
      setFillingRgbColor(ink.red, ink.green, ink.blue),
    );
    run.positions.forEach((pos, i) => {
      page.pushOperators(
        setTextMatrix(
          1,
          0,
          0,
          1,
          x + (dx + pos.xOffset) * scale,
          y + (dy + pos.yOffset) * scale,
        ),
        showText(PDFHexString.of(encoded.slice(i * 4, i * 4 + 4))),
      );
      dx += pos.xAdvance;
      dy += pos.yAdvance;
    });
    page.pushOperators(endText());
  }

  function fit(value: string, maxWidth: number, preferredSize: number) {
    const clean = value.replace(/[\r\n\t]+/g, " ").trim();
    if (!clean) return { text: "", size: preferredSize };
    let size = preferredSize;
    while (size > 6.5 && widthOf(clean, size) > maxWidth) size -= 0.5;
    if (widthOf(clean, size) <= maxWidth) return { text: clean, size };
    let out = clean;
    while (out.length && widthOf(out, size) > maxWidth) out = out.slice(0, -1);
    if (out !== clean && out.length > 3) out = `${out.slice(0, -1)}…`;
    return { text: out, size };
  }

  function write(value: string, slot: Blank) {
    const page = pages[slot.page];
    const fontKey = fontKeys[slot.page];
    if (!page || !fontKey) return;
    const preferred = slot.size ?? 9;
    const { text, size } = fit(value, slot.w - 2, preferred);
    if (!text) return;
    const textW = widthOf(text, size);
    const x =
      slot.align === "center"
        ? slot.x + Math.max(0, (slot.w - textW) / 2)
        : slot.x + 1;
    drawShaped(page, fontKey, text, x, slot.y + 0.8, size);
  }

  const values: LeaseAgreementInput = {
    ...data,
    issueDate: formatDate(data.issueDate),
    termFrom: formatDate(data.termFrom),
    termTo: formatDate(data.termTo),
    monthlyRent: formatMoney(data.monthlyRent),
    // S36.3 (QA SIT 8 Dec 2026): the amounts in Thai words, when the form left them empty.
    monthlyRentWords: data.monthlyRentWords?.trim() || amountWords(data.monthlyRent),
    latePenaltyWords: data.latePenaltyWords?.trim() || amountWords(data.latePenalty),
    advanceAmount: formatMoney(data.advanceAmount),
    depositAmount: formatMoney(data.depositAmount),
    latePenalty: formatMoney(data.latePenalty),
    landlordSignName: data.landlordName || data.landlordSignName || "",
    tenantSignName: data.tenantName || data.tenantSignName || "",
    otherInitialPaymentAmount: formatMoney(data.otherInitialPaymentAmount ?? ""),
  };

  // Keep the printed role labels adjacent to the signature lines and give each name its own full column.
  pages[6]?.drawRectangle({ x: 75, y: 197, width: 458, height: 21, color: rgb(1, 1, 1) });
  (Object.entries(SLOTS) as [LeaseTextField, Blank][]).forEach(([key, slot]) =>
    write(String(values[key] ?? ""), slot),
  );
  const englishPayments = [
    { text: values.monthlyRent, x: 161, w: 100, y: 571 },
    { text: bahtInEnglish(values.monthlyRent), x: 295, w: 232, y: 571 },
    { text: values.rentDueDay, x: 126, w: 56, y: 559 },
    { text: values.graceDay, x: 423, w: 107, y: 559 },
    { text: values.latePenalty, x: 205, w: 52, y: 546 },
    { text: bahtInEnglish(values.latePenalty), x: 282, w: 160, y: 546 },
  ];
  for (const { text, ...slot } of englishPayments) {
    write(text ?? "", { ...slot, page: 1, size: 8, align: "center" });
  }
  const terms = wrapContractText(data.additionalTerms ?? "", (line) => widthOf(line, 9) <= 450);
  const termsPage = pages[6];
  if (termsPage) {
    termsPage.drawRectangle({ x: 526, y: 757, width: 17, height: 17, color: rgb(1, 1, 1) });
    write("7", { page: 6, x: 529, w: 12, y: 762, size: 8 });
    if (terms.length) {
      termsPage.drawRectangle({ x: 76, y: 505, width: 460, height: 104, color: rgb(1, 1, 1) });
      const mainPageLines = terms.length > 7
        ? ["ดูข้อตกลงเพิ่มเติมหน้า 8 / See additional terms on page 8"]
        : terms;
      mainPageLines.forEach((line, index) => write(line, { page: 6, x: 76, w: 454, y: 595 - index * 14 }));
    }
  }
  if (terms.length > 7) {
    appendContractTerms(pdf, "ข้อ 18 ข้อตกลงเพิ่มเติม / Clause 18 - Additional terms", values.documentNo, terms,
      (page, value, x, y, size) => {
        let key = fontKeys[pdf.getPages().indexOf(page)];
        if (!key) {
          key = page.node.newFontDictionary(font.name, font.ref);
          fontKeys.push(key);
        }
        drawShaped(page, key, value, x, y, size);
      });
  }
  write(formatMoney(leaseInitialPaymentTotal(data).replace(/\.00$/, "")), {
    page: 1, x: 413, w: 112, y: 172, align: "center",
  });
  const policyMarks = [
    [data.petPolicy, 181, 350, 568],
    [data.smokingPolicy, 181, 350, 540],
  ] as const;
  for (const [policy, prohibitedX, allowedX, y] of policyMarks) {
    if (policy !== "prohibited" && policy !== "as_specified") continue;
    const page = pages[3];
    if (!page) continue;
    const x = policy === "prohibited" ? prohibitedX : allowedX;
    const join = { x: x + 1.6, y: y - 1.9 };
    page.drawLine({ start: { x, y }, end: join, thickness: 0.8, color: ink });
    page.drawLine({ start: join, end: { x: x + 4.4, y: y + 2.8 }, thickness: 0.8, color: ink });
  }

  const attachmentPage = pages[6];
  for (const [key, box] of Object.entries(ATTACHMENT_BOXES) as [keyof LeaseAttachmentMarks, { x: number; y: number }][]) {
    if (!attachments[key] || !attachmentPage) continue;
    const join = { x: box.x + 1.6, y: box.y - 1.9 };
    attachmentPage.drawLine({ start: box, end: join, thickness: 0.8, color: ink });
    attachmentPage.drawLine({ start: join, end: { x: box.x + 4.4, y: box.y + 2.8 }, thickness: 0.8, color: ink });
  }

  const signatureImages = new Map<
    "landlordSignaturePng" | "tenantSignaturePng",
    Awaited<ReturnType<PDFDocument["embedPng"]>>
  >();
  const filledPages = pdf.getPages();
  for (const slot of signatureSlots(filledPages.length)) {
    const raw = values[slot.key];
    if (!raw) continue;
    const page = filledPages[slot.page];
    if (!page) continue;
    let image = signatureImages.get(slot.key);
    if (!image) {
      const png = await transparentSignaturePng(raw);
      image = await pdf.embedPng(png);
      signatureImages.set(slot.key, image);
    }
    const size = image.scaleToFit(slot.maxW, slot.maxH);
    page.drawImage(image, {
      x: slot.x + (slot.maxW - size.width) / 2,
      y: slot.y,
      width: size.width,
      height: size.height,
    });
  }

  pdf.setTitle("สัญญาเช่าเพื่ออยู่อาศัย");
  pdf.setCreator("NESTYK");
  return Buffer.from(await pdf.save());
}

/** D9: the witness signs once, in the box above the witness name on page 7. */
export const WITNESS_SIGNATURE_SLOT = { page: 6, x: 206.0, y: 164.0, maxW: 130, maxH: 36 } as const;

/** Stamp owner (landlord) + tenant PNGs onto a filled lease PDF (every page), and the witness PNG on page 7. */
export async function stampLeaseAgreementSignatures(
  base: Buffer,
  signatures: { owner: Buffer; tenant: Buffer; witness?: Buffer },
): Promise<Buffer> {
  const pdf = await PDFDocument.load(base);
  const pages = pdf.getPages();
  const byKey = {
    landlordSignaturePng: signatures.owner,
    tenantSignaturePng: signatures.tenant,
  } as const;
  const embedded = new Map<keyof typeof byKey, Awaited<ReturnType<PDFDocument["embedPng"]>>>();
  const witnessPage = pages[WITNESS_SIGNATURE_SLOT.page];
  if (signatures.witness && witnessPage) {
    const image = await pdf.embedPng(signatures.witness);
    const size = image.scaleToFit(WITNESS_SIGNATURE_SLOT.maxW, WITNESS_SIGNATURE_SLOT.maxH);
    witnessPage.drawImage(image, {
      x: WITNESS_SIGNATURE_SLOT.x + (WITNESS_SIGNATURE_SLOT.maxW - size.width) / 2,
      y: WITNESS_SIGNATURE_SLOT.y,
      width: size.width,
      height: size.height,
    });
  }
  for (const slot of signatureSlots(pages.length)) {
    const page = pages[slot.page];
    if (!page) continue;
    let image = embedded.get(slot.key);
    if (!image) {
      image = await pdf.embedPng(byKey[slot.key]);
      embedded.set(slot.key, image);
    }
    const size = image.scaleToFit(slot.maxW, slot.maxH);
    page.drawImage(image, {
      x: slot.x + (slot.maxW - size.width) / 2,
      y: slot.y,
      width: size.width,
      height: size.height,
    });
  }
  return Buffer.from(await pdf.save());
}
