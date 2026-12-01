// Round B (Jom 30 Nov 2026): every admin sees every request, and the request shows which admin took it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('the request detail shows the admin who took it, only when one did', () => {
  const page = read('apps/consumer-app/components/agent-web/AdminViewingRequestsPage.web.tsx');
  assert.match(page, /current\.handledByAdmin \? \(\s*<span data-testid="adminViewing\.handler">\{fillTemplate\(copy\.handledByAdmin, \{ name: current\.handledByAdmin\.name \}\)\}<\/span>\s*\) : null/);
});

test('the label is in 4 languages and the Thai one has no English', () => {
  assert.match(read('packages/i18n/src/types.ts'), /handledByAdmin: string;/);
  const want = { th: 'รับนัดโดย {name}', en: 'Taken by {name}', ja: '担当: {name}', zh: '负责人：{name}' };
  for (const [locale, text] of Object.entries(want)) {
    assert.ok(read(`packages/i18n/src/locales/${locale}.ts`).includes(`handledByAdmin: '${text}'`), locale);
  }
  assert.doesNotMatch(want.th.replace('{name}', ''), /[A-Za-z]/);
});
