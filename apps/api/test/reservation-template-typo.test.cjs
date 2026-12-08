const { test } = require('node:test');
const assert = require('node:assert/strict');
const { inflateSync } = require('node:zlib');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(require('node:fs').readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }, fileName: filename }).outputText, filename);
const { PDFDocument, PDFArray, PDFRawStream } = require('pdf-lib');
const { createReservationLetterPdf, TEMPLATE_TYPO_FIX } = require('../src/agent/contracts/reservation-pdf.ts');
const { emptyReservationLetter } = require('../src/agent/contracts/reservation-letter.ts');

test('S45 (QA SIT 8 Dec 2026): reservation letter adds the missing ไม้โท over "ผู" in clause 04 line 3', async () => {
  assert.equal(TEMPLATE_TYPO_FIX.mark, '้');
  const pdf = await PDFDocument.load(await createReservationLetterPdf(emptyReservationLetter()));
  const contents = pdf.getPages()[0].node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => pdf.context.lookup(ref)) : [contents];
  const ops = streams
    .filter((s) => s instanceof PDFRawStream)
    .map((s) => { try { return inflateSync(Buffer.from(s.contents)).toString('latin1'); } catch { return Buffer.from(s.contents).toString('latin1'); } })
    .join('\n');
  assert.match(ops, new RegExp(`1 0 0 1 ${TEMPLATE_TYPO_FIX.x} ${TEMPLATE_TYPO_FIX.y} Tm`));
});
