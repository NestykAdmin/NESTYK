const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { contractsTh, i18nMock } = require('./test-i18n.cjs');

const labels = Object.fromEntries(['landlordFirstName', 'landlordNationality', 'tenantNationality',
  'agentName', 'agentNationality', 'propertyAddress', 'monthlyRent', 'agreedCommission'].map(key => [key, key]));

function openForm() {
  const states = [];
  const refs = [];
  const submissions = [];
  let stateIndex = 0;
  let refIndex = 0;
  let mounted = false;
  const dependencies = {
    react: { ...React,
      useState: initial => {
        const i = stateIndex++;
        if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
        return [states[i], next => { states[i] = typeof next === 'function' ? next(states[i]) : next; }];
      },
      useRef: initial => (refs[refIndex++] ??= { current: initial }),
      useEffect: effect => { if (!mounted) effect(); },
    },
    'react-native': { View: 'section', Text: 'span', ActivityIndicator: 'progress', BackHandler: { addEventListener: () => ({ remove() {} }) } },
    '@nestyk/ui/native': { MobileButton: 'button', MobileInput: 'input', useMobileTheme: () => ({ theme: {} }) },
    '@nestyk/i18n': i18nMock({ agent: { contracts: { commissionConfirmation: labels, financial: { confirm: 'save', required: 'required' } } }, common: {} }),
    '../lib/agent-contracts-api': {
      getNextCommissionNumber: async () => ({ documentNo: 'CC1' }),
      createCommissionConfirmation: async form => { submissions.push(form); return { documentNo: form.documentNo }; },
    },
    './DesktopFieldGrid': { DesktopFieldGrid: 'section', DesktopGridField: 'div' },
  };
  const file = path.join(__dirname, 'CommissionConfirmationForm.tsx');
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText;
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', code)(key => dependencies[key], loaded, loaded.exports);
  const render = () => {
    stateIndex = refIndex = 0;
    const tree = loaded.exports.CommissionConfirmationForm({ tenant: { name: 'QA Tenant' }, onBack() {}, onCreated() {} });
    mounted = true;
    return tree;
  };
  const nodes = node => !node || typeof node !== 'object' ? [] :
    Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
  const field = key => nodes(render()).find(node => node.type === 'input' && node.props.label === key).props;
  const submit = () => nodes(render()).find(node => node.type === 'button' && node.props.children === 'save').props.onPress();
  return { render, field, submit, submissions, fieldErrors: loaded.exports.commissionConfirmationFieldErrors };
}

test('A8: commission validation uses separate messages for nationality and other required fields', () => {
  const { fieldErrors } = openForm();
  const { required, nationalityMissing } = contractsTh.validation;
  const errors = fieldErrors({
    issueDate: '2026-12-09',
    landlordFirstName: 'QA Owner',
    landlordNationality: '',
    tenantFirstName: 'QA Tenant',
    tenantNationality: '   ',
    agentName: '',
    agentNationality: '',
    propertyAddress: 'QA Condo',
    monthlyRent: '15000',
    agreedCommission: '15000',
  }, { required, nationalityMissing });
  assert.deepEqual(errors, { landlordNationality: nationalityMissing, agentName: required, tenantNationality: nationalityMissing });
});

test('A8: commission form marks both parties’ nationalities as required and blocks blank submissions', async () => {
  const form = openForm();
  form.render();
  await new Promise(resolve => setImmediate(resolve));
  for (const [key, value] of Object.entries({ landlordFirstName: 'QA Owner', agentName: 'QA Agent',
    propertyAddress: 'QA Condo', monthlyRent: '15000', agreedCommission: '15000', tenantNationality: '   ' })) {
    form.field(key).onChangeText(value);
  }
  assert.equal(form.field('landlordNationality').required, true);
  assert.equal(form.field('tenantNationality').required, true);
  assert.equal(form.field('agentNationality').required, false);
  form.submit();
  assert.equal(form.submissions.length, 0);
  assert.equal(form.field('landlordNationality').error, contractsTh.validation.nationalityMissing);
  assert.equal(form.field('tenantNationality').error, contractsTh.validation.nationalityMissing);

  form.field('landlordNationality').onChangeText('ไทย');
  form.field('tenantNationality').onChangeText('British');
  form.submit();
  assert.equal(form.submissions.length, 1);
  assert.equal(form.submissions[0].agentNationality, '');
});
