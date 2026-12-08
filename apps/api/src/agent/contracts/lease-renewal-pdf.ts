import {
  PDFDocument,
  PDFHexString,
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
import type { LeaseRenewalInput } from "@nestyk/types";
import { appendContractTerms, wrapContractText } from "./contract-pdf-text";

export const LEASE_RENEWAL_VERSION = "v1";

type RenewalTextField = Exclude<
  keyof LeaseRenewalInput,
  | "landlordSignaturePng"
  | "tenantSignaturePng"
  | "firstLeaseNo"
  | "firstLeaseDate"
  | "firstLeaseStart"
  | "firstLeaseEnd"
>;

type Blank = {
  x: number;
  w: number;
  y: number;
  size?: number;
  align?: "left" | "center";
};

/**
 * Blanks on lease-renewal.pdf (PDF user space, origin bottom-left).
 * Tuned against the printed underscores of หนังสือต่อสัญญาเช่า.
 */
const SLOTS: Record<RenewalTextField, Blank> = {
  documentNo: { x: 348, w: 70, y: 749 },
  issueDate: { x: 500, w: 70, y: 749 },
  landlordName: { x: 97, w: 219, y: 632 },
  tenantName: { x: 362, w: 183, y: 632 },
  propertyLine: { x: 189, w: 354, y: 602, size: 8.5 },
  originalLeaseNo: { x: 123, w: 194, y: 573 },
  originalLeaseDate: { x: 352, w: 192, y: 573 },
  originalExpiryDate: { x: 152, w: 166, y: 544 },
  renewMonths: { x: 147, w: 27, y: 501, align: "center" },
  startDate: { x: 101, w: 106, y: 471 },
  endDate: { x: 369, w: 105, y: 471 },
  monthlyRent: { x: 64, w: 105, y: 416 },
  dueDay: { x: 334, w: 106, y: 416, align: "center" },
  bankAccount: { x: 186, w: 358, y: 386 },
  depositCarried: { x: 239, w: 81, y: 343 },
  additionalChanges: { x: 130, w: 414, y: 182, size: 9 },
  landlordSignName: { x: 63, w: 215, y: 125, size: 8 },
  tenantSignName: { x: 334, w: 215, y: 125, size: 8 },
};

const SIGNATURE_SLOTS = [
  { key: "landlordSignaturePng" as const, x: 65, y: 140, maxW: 130, maxH: 30 },
  { key: "tenantSignaturePng" as const, x: 335, y: 140, maxW: 130, maxH: 30 },
];

function formatDate(iso: string) {
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

function formatMoney(value: string) {
  const clean = value.replace(/[,\s]/g, "").trim();
  if (!clean || !/^\d+(\.\d+)?$/.test(clean)) return value.trim();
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
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png()
    .toBuffer();
}

async function readAsset(name: string): Promise<Buffer> {
  const primary = join(__dirname, "assets", name);
  try {
    return await readFile(primary);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return readFile(join(process.cwd(), "src/agent/contracts/assets", name));
  }
}

export async function createLeaseRenewalPdf(
  data: LeaseRenewalInput,
): Promise<Buffer> {
  const template = await readAsset("lease-renewal.pdf");
  const pdf = await PDFDocument.load(template);
  pdf.registerFontkit(fontkit);
  const bytes = await readAsset("NotoSansThai_400Regular.ttf");
  const font = await pdf.embedFont(bytes, { subset: true });
  const shaping = fontkit.create(bytes);
  const page = pdf.getPages()[0];
  if (!page) throw new Error("Renewal template has no page");
  const fontKeys = new Map([[page, page.node.newFontDictionary(font.name, font.ref)]]);
  const ink = rgb(0.12, 0.12, 0.12);
  const widthOf = (value: string, size: number) =>
    (shaping.layout(value).positions.reduce((sum, p) => sum + p.xAdvance, 0) *
      size) /
    shaping.unitsPerEm;

  function drawShaped(value: string, x: number, y: number, size: number, target = page) {
    let fontKey = fontKeys.get(target);
    if (!fontKey) {
      fontKey = target.node.newFontDictionary(font.name, font.ref);
      fontKeys.set(target, fontKey);
    }
    const run = shaping.layout(value);
    const encoded = font.encodeText(value).asString();
    if (encoded.length !== run.glyphs.length * 4)
      throw new Error("Unexpected font encoding");
    let dx = 0;
    let dy = 0;
    const scale = size / shaping.unitsPerEm;
    target.pushOperators(
      beginText(),
      setFontAndSize(fontKey, size),
      setFillingRgbColor(ink.red, ink.green, ink.blue),
    );
    run.positions.forEach((pos, i) => {
      target.pushOperators(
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
    target.pushOperators(endText());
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
    const preferred = slot.size ?? 9;
    const { text, size } = fit(value, slot.w - 2, preferred);
    if (!text) return;
    const textW = widthOf(text, size);
    const x =
      slot.align === "center"
        ? slot.x + Math.max(0, (slot.w - textW) / 2)
        : slot.x + 1;
    drawShaped(text, x, slot.y + 0.8, size);
  }

  const values: LeaseRenewalInput = {
    ...data,
    issueDate: formatDate(data.issueDate),
    originalLeaseDate: formatDate(data.originalLeaseDate),
    originalExpiryDate: formatDate(data.originalExpiryDate),
    startDate: formatDate(data.startDate),
    endDate: formatDate(data.endDate),
    monthlyRent: formatMoney(data.monthlyRent),
    depositCarried: formatMoney(data.depositCarried),
    landlordSignName: data.landlordName || data.landlordSignName || "",
    tenantSignName: data.tenantName || data.tenantSignName || "",
  };

  page.drawRectangle({ x: 61, y: 119, width: 487, height: 16, color: rgb(1, 1, 1) });
  (Object.keys(SLOTS) as RenewalTextField[]).forEach((key) => {
    if (key !== "additionalChanges") write(values[key], SLOTS[key]);
  });
  const changes = wrapContractText(data.additionalChanges ?? "", (line) => widthOf(line, 9) <= 411);
  if (changes.length <= 1) {
    write(changes[0] ?? "", SLOTS.additionalChanges);
  } else {
    write("ดูข้อตกลงเพิ่มเติมหน้า 2 / See additional changes on page 2", SLOTS.additionalChanges);
    const lines = wrapContractText(data.additionalChanges, (line) => widthOf(line, 9) <= 450);
    appendContractTerms(pdf, "ข้อตกลงเพิ่มเติม / Additional changes", values.documentNo, lines,
      (target, value, x, y, size) => drawShaped(value, x, y, size, target));
    page.drawRectangle({ x: 524, y: 17, width: 32, height: 14, color: rgb(1, 1, 1) });
    write(`1 / ${pdf.getPageCount()}`, { x: 533, w: 21, y: 19, size: 7 });
  }

  for (const slot of SIGNATURE_SLOTS) {
    const raw = values[slot.key];
    if (!raw) continue;
    const png = await transparentSignaturePng(raw);
    const image = await pdf.embedPng(png);
    const size = image.scaleToFit(slot.maxW, slot.maxH);
    page.drawImage(image, {
      x: slot.x + (slot.maxW - size.width) / 2,
      y: slot.y,
      width: size.width,
      height: size.height,
    });
  }

  pdf.setTitle("หนังสือต่อสัญญาเช่า");
  pdf.setCreator("NESTYK");
  return Buffer.from(await pdf.save());
}

export async function stampLeaseRenewalSignatures(
  base: Buffer,
  signatures: { owner: Buffer; tenant: Buffer },
): Promise<Buffer> {
  const pdf = await PDFDocument.load(base);
  const pages = pdf.getPages();
  const pairs = [
    { slot: SIGNATURE_SLOTS[0]!, png: signatures.owner },
    { slot: SIGNATURE_SLOTS[1]!, png: signatures.tenant },
  ];
  for (const { slot, png } of pairs) {
    const image = await pdf.embedPng(png);
    const size = image.scaleToFit(slot.maxW, slot.maxH);
    pages.forEach((page, index) => {
      const x = index === 0 ? slot.x : slot.x + (slot.key === "landlordSignaturePng" ? 11 : 0);
      page.drawImage(image, {
        x: x + (slot.maxW - size.width) / 2,
        y: index === 0 ? slot.y : 42,
        width: size.width,
        height: size.height,
      });
    });
  }
  return Buffer.from(await pdf.save());
}
