// Desktop pages for the admin and self owner web (Jom 1 Dec 2026): the contract detail splits into two columns there,
// and keeps the phone order (no wrapper) everywhere else; the document viewer picks the desktop window the same way.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');

function load(file, deps) {
  const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
  const out = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', out)((id) => { if (!(id in deps)) throw new Error(`Unexpected dependency: ${id}`); return deps[id]; }, module, module.exports);
  return module.exports;
}
const rn = { View: 'section', Text: 'span', Pressable: 'button', Modal: 'dialog', StyleSheet: { create: (s) => s, absoluteFill: {}, hairlineWidth: 1 }, Platform: { OS: 'web' } };
const kids = (el) => React.Children.toArray(el.props.children);

test('contract detail: two columns on desktop (main left, side right), the given order elsewhere', () => {
  const { DesktopColumns } = load('DesktopColumns.tsx', { react: React, 'react-native': rn });
  const segments = [['side', 'A'], ['main', 'B'], ['side', 'C'], ['main', 'D'], ['side', 'E']];
  const phone = DesktopColumns({ desktop: false, segments });
  assert.equal(phone.type, React.Fragment);
  assert.deepEqual(kids(phone).map((f) => f.props.children), ['A', 'B', 'C', 'D', 'E']);
  const desk = DesktopColumns({ desktop: true, segments });
  assert.equal(desk.props.testID, 'contract-detail.columns');
  const [main, side] = kids(desk);
  assert.deepEqual(kids(main).map((f) => f.props.children), ['B', 'D']);
  assert.deepEqual(kids(side).map((f) => f.props.children), ['A', 'C', 'E']);
});

test('document viewer: a centred window in the desktop shells, the full-screen page elsewhere', () => {
  for (const desktop of [true, false]) {
    const { DocumentPreviewModal } = load('DocumentPreviewModal.tsx', {
      react: React, 'react-native': rn,
      'react-native-safe-area-context': { SafeAreaProvider: 'safe-provider', SafeAreaView: 'safe-view', initialWindowMetrics: null },
      '@nestyk/ui/native': { useDesktopLayout: () => desktop, useMobileTheme: () => ({ theme: { overlay: '#0008', card: '#fff', border: '#eee', background: '#fafafa' } }) },
      './ContractDocumentPreview': { ContractDocumentPreview: 'pdf' },
    });
    const seen = [];
    const el = DocumentPreviewModal({ url: 'a.pdf', title: 'BA', closeLabel: 'ปิด', closeAccessibilityLabel: 'ปิดเอกสาร', onClose() {}, actions: (d) => { seen.push(d); return 'act'; } });
    assert.equal(el.props.visible, true);
    if (desktop) {
      assert.equal(el.props.transparent, true);
      assert.equal(el.props.presentationStyle, undefined);
    } else {
      assert.equal(el.props.presentationStyle, 'fullScreen');
      assert.equal(kids(el)[0].props.style.height, '100dvh');
    }
    assert.deepEqual(seen, [desktop], 'the actions know which layout they are in');
    assert.equal(DocumentPreviewModal({ url: null, title: '', closeLabel: '', closeAccessibilityLabel: '', onClose() {} }).props.visible, false);
  }
});

test('admin deals list: no blank add-deal button (admin deals come from viewing requests; the form has no room)', () => {
  const index = fs.readFileSync(path.join(__dirname, '../app/index.tsx'), 'utf8');
  assert.match(index, /activeTab === 'listingLead' && !isAdminWeb\s*\n\s*\? openCreateLead/);
  assert.match(index, /onAddLead=\{isAdminWeb \? undefined : openCreateLead\}/);
});
