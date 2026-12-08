const { test } = require('node:test');
const assert = require('node:assert/strict');
const { inflateSync } = require('node:zlib');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(require('node:fs').readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }, fileName: filename }).outputText, filename);
const { PDFDocument, PDFArray, PDFRawStream } = require('pdf-lib');
const { createReservationLetterPdf } = require('../src/agent/contracts/reservation-pdf.ts');
const { emptyReservationLetter } = require('../src/agent/contracts/reservation-letter.ts');

// S45 (QA SIT 8 Dec 2026): clause 04 line 3 printed "หากผูเช่า". The ไม้โท is now
// part of the template file itself (drawn at x 170.13, y 159 over "ผู").
const MARK_AT = /1 0 0 1 170\.13 159 Tm/g;

async function pageOps(bytes) {
  const pdf = await PDFDocument.load(bytes);
  const contents = pdf.getPages()[0].node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => pdf.context.lookup(ref)) : [contents];
  return streams
    .filter((s) => s instanceof PDFRawStream)
    .map((s) => { try { return inflateSync(Buffer.from(s.contents)).toString('latin1'); } catch { return Buffer.from(s.contents).toString('latin1'); } })
    .join('\n');
}

test('S45: reservation letter template already carries the ไม้โท over "ผู" in clause 04 line 3', async () => {
  const template = readFileSync(join(__dirname, '../src/agent/contracts/assets/reservation-letter.pdf'));
  assert.equal((await pageOps(template)).match(MARK_AT)?.length, 1);
});

test('S45: generated reservation letter keeps the corrected word without drawing the mark twice', async () => {
  const ops = await pageOps(await createReservationLetterPdf(emptyReservationLetter()));
  assert.equal(ops.match(MARK_AT)?.length, 1);
});
