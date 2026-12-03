// QA 1 Dec 2026 (Aof): Income kept the month as an index from the first (demo) month list; once the real list came in
// shorter, the page showed its last month but "previous" stayed disabled. The pick is now a year and month.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const src = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
function load(file) {
  const out = { exports: {} };
  new Function('module', 'exports', 'require', ts.transpileModule(src(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(out, out.exports, () => { throw new Error('no deps'); });
  return out.exports;
}

test('the shown month follows the list: the pick if it is still there, else the start month, else the newest', () => {
  const { shownMonthIndex } = load('lib/self-owner-month-pick.ts');
  const demo = Array.from({ length: 12 }, (_, i) => ({ year: 2026, month: i + 1 }));
  const real = [{ year: 2026, month: 11 }, { year: 2026, month: 12 }];
  assert.equal(shownMonthIndex(demo, null), 11);
  assert.equal(shownMonthIndex(real, null), 1, 'the newest of the real list, so "previous" (index 0) is there');
  assert.equal(shownMonthIndex(real, { year: 2026, month: 11 }), 0);
  assert.equal(shownMonthIndex(real, { year: 2026, month: 3 }), 1, 'a pick the list no longer has falls back');
  assert.equal(shownMonthIndex(real, null, { year: 2026, month: 11 }), 0);
  assert.equal(shownMonthIndex([], null), 0);
});

test('web and phone Income keep the picked year and month, not an index taken once', () => {
  for (const file of ['components/self-owner/SelfOwnerIncomePage.web.tsx', 'components/self-owner/MobileSelfOwnerIncomeScreen.tsx']) {
    const s = src(file);
    assert.match(s, /useState<YearMonth \| null>\(null\)/, file);
    assert.match(s, /const index = shownMonthIndex\(months, picked, initialMonth\);/, file);
    assert.doesNotMatch(s, /useState\(\(\) => (monthIndex|indexOf)\(months, initialMonth\)\)/, file);
  }
});

test('QA note: the sign flow reports "dirty" in the tick and Next handlers, not only after render', () => {
  const s = src('components/self-owner/SelfOwnerContractSignFlow.web.tsx');
  assert.match(s, /onChange=\{\(event\) => \{\s*setAccepted\(event\.target\.checked\);\s*reportDirty\(event\.target\.checked\);/);
  assert.match(s, /onClick=\{\(\) => \{\s*setStep\("sign"\);\s*reportDirty\(true\);/);
});
