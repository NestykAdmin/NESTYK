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

test('admin deal list uses the desktop context, its own columns and no location or budget ordering', () => {
  const web = read('agent-web/AgentLeadsPage.web.tsx');
  assert.match(web, /const adminDeals = useDesktopLayout\(\)/);
  assert.match(web, /const columns[\s\S]*?adminDeals\s*\? \[leadColumn, roomColumn, statusColumn, nextViewingColumn, updatedColumn\]/);
  assert.match(web, /key: "room"[\s\S]*?lead\.selfOwnerRoom/);
  assert.match(web, /key: "nextViewing"[\s\S]*?lead\.nextViewingAt/);
  assert.match(web, /!adminDeals \? \([\s\S]*?data-testid="leads.filters"/);
  assert.match(web, /adminDeals \? \[\] : \[[\s\S]*?value: "budget_asc"[\s\S]*?value: "budget_desc"/);
  assert.match(web, /\.\.\.\(adminDeals \? \{\} : \{\s*province: location\.province/);
  assert.match(web, /\[leadColumn, areaColumn, budgetColumn, statusColumn, matchColumn, updatedColumn\]/);
});
