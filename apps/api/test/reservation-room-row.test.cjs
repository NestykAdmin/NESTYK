const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(require('node:fs').readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }, fileName: filename }).outputText, filename);
const { RESERVATION_SLOTS } = require('../src/agent/contracts/reservation-pdf.ts');

// S35 (QA dev 9 Dec 2026): RS202600005 printed its unit number over «ชั้น / Floor» and its floor over
// «พื้นที่ / Area», because the room row's slots sat 15–25 pt right of the template's blanks.
// The underscore runs below were measured from assets/reservation-letter.pdf (x from–to in pt, Letter page).
const UNDERLINES = {
  unitNo: [126.7, 166.3],
  floor: [208.3, 251.7],
  area: [300.5, 348.3],
  beds: [438.2, 473.7],
  baths: [513.3, 544.7],
  termMonths: [118.6, 181.7],
  advanceMonths: [229.0, 244.9],
  depositMonths: [392.5, 408.3],
};

for (const [field, [from, to]] of Object.entries(UNDERLINES)) {
  test(`S35: the reservation letter draws ${field} on its own blank`, () => {
    const slot = RESERVATION_SLOTS[field];
    assert.ok(slot.x >= from - 0.5, `${field} starts at ${slot.x}, before its blank at ${from}`);
    assert.ok(slot.x + slot.w <= to + 0.5, `${field} ends at ${slot.x + slot.w}, past its blank at ${to}`);
  });
}

test('S35: the room row slots do not overlap each other', () => {
  const row = ['unitNo', 'floor', 'area', 'beds', 'baths'].map((key) => RESERVATION_SLOTS[key]);
  for (let i = 1; i < row.length; i += 1) {
    assert.equal(row[i].y, row[0].y);
    assert.ok(row[i - 1].x + row[i - 1].w < row[i].x);
  }
});
