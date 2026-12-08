// S49 (QA SIT 8 Dec 2026): a reservation letter whose deal was cancelled before it was generated said
// "document created" and still showed the signing hints. The card now says why it is locked, and a cancelled
// or ended contract shows no signing or "create the document" hints.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, deps = {}) {
  const loaded = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  new Function('module', 'exports', 'require', source)(loaded, loaded.exports, (id) => deps[id] ?? require(id));
  return loaded.exports;
}
const { fillTemplate } = load('../../../packages/i18n/src/template.ts');
const { attachmentLockText } = load('../lib/attachment-review.ts', { '@nestyk/i18n': { fillTemplate } });
const screen = fs.readFileSync(path.join(__dirname, 'ContractsScreen.tsx'), 'utf8');
const card = fs.readFileSync(path.join(__dirname, 'AgreementAttachments.tsx'), 'utf8');
const locales = Object.fromEntries(['th', 'en', 'zh', 'ja'].map((lang) => [lang,
  fs.readFileSync(path.join(__dirname, `../../../packages/i18n/src/locales/contracts/${lang}.ts`), 'utf8')]));

test('the locked attachments line follows the reason the API gives', () => {
  const copy = { locked: 'created', lockedCancelled: 'cancelled', lockedEnded: 'ended' };
  assert.equal(attachmentLockText('cancelled', copy), 'cancelled');
  assert.equal(attachmentLockText('ended', copy), 'ended');
  assert.equal(attachmentLockText('generated', copy), 'created');
  assert.equal(attachmentLockText(undefined, copy), 'created', 'an older API without a reason meant a generated document');
  // Both lines of the card use it, and a cancelled template without required documents says so too.
  assert.equal((card.match(/\? lockedText/g) || []).length, 2);
  assert.doesNotMatch(card, /\? ac\.locked\b/);
  assert.match(card, /state\.lockReason === "cancelled" \|\| state\.lockReason === "ended"\s*\? lockedText/);
});

test('no signing hint once nobody can sign, and a closed contract says so in place of "create the document"', () => {
  assert.match(screen, /const signingOver = !!selected && \(signingLocked\(selected\.status\) \|\| documentLocked\);/);
  assert.match(screen, /attachmentsRequired && !attachmentsReady && !signingOver \?/);
  assert.match(screen, /!party\.signed && !signingOver && bookingPaymentBlocksSigning/);
  assert.match(screen, /!party\.signed &&\s*!signingOver &&\s*\(party\.key === "owner" \|\| party\.key === "tenant"\) &&\s*!!partyDeliveredAt/);
  assert.match(screen, /!signingOver && attachmentReadiness\?\.contractId === selected\.id/);
  // Reservation letter, broker appointment and lease (or renewal) cards: closed first, then the generate hint.
  for (const hint of ['sc.reservationGenerateHint', 'sc.brokerGenerateHint', 'tc.renewalForm.preview'])
    assert.ok(screen.indexOf(`) : contractClosed ? (\n              <Text style={[s.small, muted]}>{closedNotice}</Text>\n            ) : (\n              <>\n                <Text style={[s.small, muted]}>\n                  ${hint.startsWith('tc.') ? '{selected.formKind === "renewal"\n                    ? tc.renewalForm.preview' : `{${hint}}`}`) > 0, hint);
  assert.match(screen, /selected\?\.status === "cancelled" \|\| selected\?\.status === "expired" \|\| selected\?\.status === "terminated"/);
});

test('the new lines exist in all 4 languages', () => {
  for (const [lang, source] of Object.entries(locales))
    for (const key of ['lockedCancelled', 'lockedEnded', 'cancelledNoGenerate', 'endedNoGenerate'])
      assert.match(source, new RegExp(`\\n    ${key}: '[^']+',`), `${lang} ${key}`);
});
