// QA (Aof 1 Dec 2026, self owner web on c90340b; Mos passed it to Jom): four findings, all fixed (Jom: "แก้ หมดเลย").
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('1. the rooms page offers Try again when the list does not load (table, cards and phone)', () => {
  const page = read('components/self-owner/SelfOwnerRoomsPage.web.tsx');
  assert.match(page, /onRetry=\{onRetry\}\s*\n\s*skeletonRows/, 'the table');
  assert.match(page, /if \(status === "error"\) return <WebState kind="error" onRetry=\{onRetry\} \/>;/, 'the cards');
  assert.match(read('components/self-owner/SelfOwnerRoomsPage.types.ts'), /onRetry\?: \(\) => void;/);
  assert.match(read('components/self-owner/MobileSelfOwnerRoomsScreen.tsx'), /if \(status === 'error'\) return <MobileLoadError onRetry=\{onRetry\}/);
  const index = read('app/index.tsx');
  assert.equal((index.match(/onRetry=\{\(\) => void selfOwnerRoomStore\.refresh\(\)\}/g) ?? []).length, 2, 'web and phone');
});

test('2. a file that does not open says the owner must open it to sign (the tick still waits for the last page)', () => {
  const doc = read('components/self-owner/SelfOwnerContractDocument.web.tsx');
  assert.match(doc, /onFailedChange\?\.\(failed\)/);
  const flow = read('components/self-owner/SelfOwnerContractSignFlow.web.tsx');
  assert.match(flow, /onFailedChange=\{setDocFailed\}/);
  assert.match(flow, /reachedEnd \? so\.readDone : docFailed \? so\.readNeedsDocument : so\.readToEnd/);
  assert.match(flow, /disabled=\{!reachedEnd\}/, 'signing still needs the file read to its end');
});

test('3. closing the sign dialog (Esc, outside, X, back) asks first once the owner ticked or reached the pad', () => {
  const flow = read('components/self-owner/SelfOwnerContractSignFlow.web.tsx');
  assert.match(flow, /onDirtyChange\?\.\(dirty\)/);
  assert.match(flow, /const dirty = shown !== "done" && \(accepted \|\| shown === "sign"\);/);
  const page = read('components/self-owner/SelfOwnerContractsPage.web.tsx');
  assert.match(page, /onClose=\{\(\) => leaveSigning\(onClose\)\}/);
  assert.match(page, /onClick=\{\(\) => leaveSigning\(\(\) => setSigning\(false\)\)\}/);
  assert.match(page, /testID="self-owner-contract-leave"/);
  for (const locale of ['th', 'en', 'ja', 'zh']) {
    const copy = read(`../../packages/i18n/src/locales/${locale}.ts`);
    for (const key of ['readNeedsDocument', 'leaveSignTitle', 'leaveSignBody', 'leaveSignConfirm', 'leaveSignStay'])
      assert.match(copy, new RegExp(`\\b${key}: '`), `${locale} ${key}`);
  }
});

test('4. a renewal shows no advance rent tile (the renewal form has none)', () => {
  assert.match(read('components/self-owner/contract-detail-rows.ts'), /\.\.\.\(contract\.kind === "renewal" \? \[\] : \[\{ label: so\.advanceRent/);
});
