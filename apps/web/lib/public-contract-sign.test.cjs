const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');

const file = path.join(__dirname, '../app/components/PublicContractSigning.tsx');
function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (!node || typeof node !== 'object') return [];
  return [node, ...nodes(node.props?.children)];
}
function loadComponent(factory) {
  const compilerOptions = { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true };
  const module = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions }).outputText;
  new Function('require', 'module', 'exports', source)(factory, module, module.exports);
  return module.exports;
}

test('the signing form disables acknowledgements until documents are opened, and requires all of them', async () => {
  const states = [], refs = [];
  let stateIndex = 0, refIndex = 0;
  const fakeReact = {
    ...React,
    useState(initial) {
      const index = stateIndex++;
      if (!(index in states)) states[index] = initial;
      return [states[index], (next) => { states[index] = typeof next === 'function' ? next(states[index]) : next; }];
    },
    useRef(initial) { return refs[refIndex++] ??= { current: initial }; },
  };
  const { ContractSignForm } = loadComponent(name => {
    if (name === 'react') return fakeReact;
    if (name === '@nestyk/i18n/src/template' || name.endsWith('.css')) return {};
    throw new Error(name);
  });
  const documents = [
    { id: 'contract-version', name: null, type: 'contract', url: '/api/public/contract-sign/example/documents/contract-version' },
    { id: '3', name: 'attachment.pdf', type: 'attachment', url: '/api/public/contract-sign/example/documents/3' },
  ];
  const copy = { sign: 'Sign', signature: 'Signature', open: 'Read', read: 'Read it', confirm: 'Confirm' };
  const submissions = [];
  const render = () => {
    stateIndex = refIndex = 0;
    return nodes(ContractSignForm({ preview: { documents, signingBlockedReason: null }, copy, error: '', saving: false, onSign: (...args) => submissions.push(args) }));
  };
  const checks = () => render().filter(n => n.type === 'input');
  const open = () => render().filter(n => n.type === 'a');
  const sign = () => render().find(n => n.type === 'button' && n.props.children === 'Sign');
  const canvas = render().find(n => n.type === 'canvas');
  const drawing = { getContext: () => ({ beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} }), getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }), setPointerCapture() {}, width: 100, height: 100, toDataURL: () => 'image-png' };
  canvas.props.ref.current = drawing;
  const event = { currentTarget: drawing, clientX: 4, clientY: 4, pointerId: 1 };
  canvas.props.onPointerDown(event);
  canvas.props.onPointerMove({ ...event, clientX: 10 });
  assert.equal(sign().props.disabled, true);
  assert.deepEqual(checks().map(n => n.props.disabled), [true, true]);
  open()[0].props.onClick();
  assert.deepEqual(checks().map(n => n.props.disabled), [false, true]);
  checks()[0].props.onChange({ currentTarget: { checked: true } });
  assert.equal(sign().props.disabled, true);
  open()[1].props.onClick();
  assert.equal(sign().props.disabled, true);
  checks()[1].props.onChange({ currentTarget: { checked: true } });
  assert.equal(sign().props.disabled, false);
  const restore = global.window;
  try {
    global.window = { confirm: () => false };
    await sign().props.onClick();
    assert.deepEqual(submissions, []);
    global.window = { confirm: () => true };
    await sign().props.onClick();
    assert.deepEqual(submissions, [['image-png', ['contract-version', '3']]]);
  } finally {
    global.window = restore;
  }
});
