const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

const read = (file) => fs.existsSync(path.join(__dirname, file))
  ? fs.readFileSync(path.join(__dirname, file), 'utf8')
  : '';

function loadGrid(file, desktop) {
  const source = read(file);
  assert.ok(source, file);
  const loaded = { exports: {} };
  const requireGrid = (name) => {
    if (name === 'react') return React;
    if (name === 'react-native') return { View: 'section' };
    if (name === '@nestyk/ui/native') return { useDesktopLayout: () => desktop };
    if (name.endsWith('.css')) return {};
    throw new Error(`Unexpected dependency: ${name}`);
  };
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText;
  new Function('require', 'module', 'exports', code)(requireGrid, loaded, loaded.exports);
  return loaded.exports;
}

test('desktop fields use two equal columns, keep long fields full width and start explicit pairs on a fresh row', () => {
  const { DesktopFieldGrid: Grid, DesktopGridField: Field } = loadGrid('DesktopFieldGrid.web.tsx', true);
  const markup = renderToStaticMarkup(React.createElement(Grid, null, [
    React.createElement(Field, { key: 'name', startRow: true }, 'Name'),
    React.createElement(Field, { key: 'last' }, 'Last name'),
    React.createElement(Field, { key: 'address', full: true }, 'Address'),
  ]));
  assert.match(markup, /class="desktop-field-grid"/);
  assert.match(markup, /class="desktop-grid-field is-row-start">Name/);
  assert.match(markup, /class="desktop-grid-field is-full">Address/);
  const css = read('desktop-field-grid.css');
  assert.match(css, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.desktop-grid-field\.is-full\s*\{\s*grid-column: 1 \/ -1/);
  assert.match(css, /\.desktop-grid-field\.is-row-start\s*\{\s*grid-column-start: 1/);
});

test('agent web and native keep the same elements and original wrapper styles', () => {
  for (const file of ['DesktopFieldGrid.web.tsx', 'DesktopFieldGrid.tsx']) {
    const { DesktopFieldGrid: Grid, DesktopGridField: Field } = loadGrid(file, false);
    const legacy = { gap: 12 };
    const markup = renderToStaticMarkup(
      React.createElement(Grid, { legacyStyle: legacy },
        React.createElement(Field, { full: true, legacyStyle: legacy },
          React.createElement(Grid, null, React.createElement(Field, null, 'Existing input')))),
    );
    assert.equal(markup, '<section style="gap:12px"><section style="gap:12px">Existing input</section></section>', file);
  }
});

test('all six document forms use the shared grid and give long fields a full row', () => {
  for (const [form, full] of [
    ['BrokerAppointmentFields', /full=\{field\.multiline\}/],
    ['ReservationLetterFields', /full=\{field\.multiline\}/],
    ['LeaseAgreementFields', /full=\{field\.multiline\}/],
    ['LeaseRenewalFields', /full=\{.*"propertyLine".*"additionalChanges".*\}/],
    ['FinancialDocumentForm', /full=\{multiline\}/],
    ['CommissionConfirmationForm', /full=\{.*"propertyAddress".*"bankAccount".*\}/],
  ]) {
    const source = read(`${form}.tsx`);
    assert.match(source, /<DesktopFieldGrid/, form);
    assert.match(source, full, form);
  }
});

test('admin deal list is chosen by the shell, has its own columns and no location or budget ordering', () => {
  const web = read('agent-web/AgentLeadsPage.web.tsx');
  // The agent web uses the desktop layout too (8 Dec 2026), so the context cannot tell admin from agent.
  assert.match(web, /export function AgentLeadsPage\(\{ adminDeals = false, \.\.\.props \}/);
  assert.doesNotMatch(web, /useDesktopLayout/);
  assert.match(read('../app/index.tsx'), /<AgentLeadsPage[\s\S]*?adminDeals=\{isAdminWeb\}/);
  assert.match(web, /const columns[\s\S]*?adminDeals\s*\? \[leadColumn, roomColumn, statusColumn, nextViewingColumn, updatedColumn\]/);
  assert.match(web, /key: "room"[\s\S]*?lead\.selfOwnerRoom/);
  assert.match(web, /key: "nextViewing"[\s\S]*?lead\.nextViewingAt/);
  assert.match(web, /!adminDeals \? \([\s\S]*?data-testid="leads.filters"/);
  assert.match(web, /adminDeals \? \[\] : \[[\s\S]*?value: "budget_asc"[\s\S]*?value: "budget_desc"/);
  assert.match(web, /\.\.\.\(adminDeals \? \{\} : \{\s*province: location\.province/);
  assert.match(web, /\[leadColumn, areaColumn, budgetColumn, statusColumn, matchColumn, updatedColumn\]/);
});

function loadActions(desktop) {
  const source = read('DesktopActions.tsx');
  assert.ok(source, 'DesktopActions.tsx');
  const loaded = { exports: {} };
  const requireActions = (name) => {
    if (name === 'react') return React;
    if (name === 'react-native') return {
      View: ({ children }) => React.createElement('div', { className: 'row' }, children),
      Platform: { OS: 'web' },
      StyleSheet: { create: (value) => value },
    };
    if (name === '@nestyk/ui/native') return { useDesktopLayout: () => desktop };
    throw new Error(`Unexpected dependency: ${name}`);
  };
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText;
  new Function('require', 'module', 'exports', code)(requireActions, loaded, loaded.exports);
  return loaded.exports.DesktopActions;
}

test('desktop action rows wrap buttons only on the desktop shells and leave phones untouched', () => {
  const buttons = [React.createElement('button', { key: 'a' }, 'A'), null, React.createElement('button', { key: 'b' }, 'B')];
  assert.equal(renderToStaticMarkup(React.createElement(loadActions(false), null, buttons)), '<button>A</button><button>B</button>');
  assert.equal(renderToStaticMarkup(React.createElement(loadActions(true), null, buttons)), '<div class="row"><button>A</button><button>B</button></div>');
  // Every button hidden: no empty padded row on desktop.
  assert.equal(renderToStaticMarkup(React.createElement(loadActions(true), null, [null, false])), '');
});

test('agent web uses the desktop layout but keeps its contract documents in the app layout', () => {
  const shell = read('../app/index.tsx');
  assert.match(shell, /<DesktopLayoutProvider desktop=\{isAdminWeb \|\| isSelfOwnerWeb \|\| isAgentWeb\}>/);
  assert.match(shell, /<AgentTenantsScreen[\s\S]*?legacyDocuments=\{isAgentWeb\}/);
  const tenants = read('AgentTenantsScreen.tsx');
  assert.match(tenants, /legacyDocuments \? <DesktopLayoutProvider desktop=\{false\}>\{node\}<\/DesktopLayoutProvider> : node/);
  assert.match(tenants, /section === "contracts" \? \(\s*documents\(<ContractsScreen/);
  assert.match(tenants, /lateFeeReceipt \? \(\s*documents\(<FinancialDocumentForm/);
});
