const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const module_ = { exports: {} };
new Function('require', 'module', 'exports', ts.transpileModule(fs.readFileSync(path.join(__dirname, 'phone.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText)(require, module_, module_.exports);
const { formatPhoneDisplay } = module_.exports;

test('S43 (QA SIT 8 Dec 2026): an invalid number is shown as stored, without losing its leading 0', () => {
  assert.equal(formatPhoneDisplay('0000000001'), '0000000001');
  assert.equal(formatPhoneDisplay(' 0000000001 '), '0000000001');
  assert.equal(formatPhoneDisplay('0812345678'), '081 234 5678');
  assert.equal(formatPhoneDisplay('+66812345678'), '081 234 5678');
  assert.match(formatPhoneDisplay('+8613800138000'), /^\+86 138 0013 8000$/);
});
