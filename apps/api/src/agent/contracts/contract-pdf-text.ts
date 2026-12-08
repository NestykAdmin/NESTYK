import type { PDFDocument, PDFPage } from "pdf-lib";

const words = new Intl.Segmenter(["th", "en"], { granularity: "word" });
const characters = new Intl.Segmenter(["th", "en"], { granularity: "grapheme" });

const smallNumbers = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
  "seventeen", "eighteen", "nineteen",
];
const tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const scales = [[1_000_000_000, "billion"], [1_000_000, "million"], [1_000, "thousand"], [100, "hundred"]] as const;

function englishInteger(value: number): string {
  if (value < 20) return smallNumbers[value]!;
  if (value < 100) {
    const rest = value % 10;
    return tens[Math.floor(value / 10)]! + (rest ? `-${englishInteger(rest)}` : "");
  }
  const [base, name] = scales.find(([size]) => value >= size)!;
  const rest = value % base;
  return `${englishInteger(Math.floor(value / base))} ${name}${rest ? ` ${englishInteger(rest)}` : ""}`;
}

export function bahtInEnglish(formatted: string): string {
  const value = Number(formatted.replace(/,/g, ""));
  if (!formatted || !Number.isFinite(value) || value < 0 || value >= 1e10) return "";
  const satang = Math.round(value * 100);
  const fraction = satang % 100;
  return `${englishInteger(Math.floor(satang / 100))} baht${fraction ? ` and ${englishInteger(fraction)} satang` : ""}`;
}

export function wrapContractText(text: string, fits: (line: string) => boolean): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const { segment } of words.segment(paragraph.trim())) {
      if (fits(line + segment)) {
        line += segment;
        continue;
      }
      if (line.trim()) lines.push(line.trimEnd());
      line = segment.trimStart();
      if (fits(line)) continue;
      const longWord = line;
      line = "";
      for (const { segment: character } of characters.segment(longWord)) {
        if (line && !fits(line + character)) {
          lines.push(line);
          line = "";
        }
        line += character;
      }
    }
    if (line.trim()) lines.push(line.trimEnd());
  }
  return lines;
}

export function appendContractTerms(
  pdf: PDFDocument,
  heading: string,
  contractNo: string,
  lines: string[],
  draw: (page: PDFPage, value: string, x: number, y: number, size: number) => void,
) {
  const linesPerPage = 43;
  for (let start = 0; start < lines.length; start += linesPerPage) {
    const page = pdf.addPage([612, 792]);
    draw(page, heading, 76, 738, 13);
    draw(page, ["เลขที่ / No.", contractNo].join(" "), 76, 714, 9);
    draw(page, String(pdf.getPageCount()), 530, 760, 9);
    lines.slice(start, start + linesPerPage).forEach((line, index) =>
      draw(page, line, 76, 687 - index * 14, 9),
    );
    page.drawLine({ start: { x: 76, y: 42 }, end: { x: 251, y: 42 }, thickness: 0.5 });
    page.drawLine({ start: { x: 335, y: 42 }, end: { x: 510, y: 42 }, thickness: 0.5 });
    draw(page, "ผู้ให้เช่า / Landlord", 76, 28, 8);
    draw(page, "ผู้เช่า / Tenant", 335, 28, 8);
  }
}
