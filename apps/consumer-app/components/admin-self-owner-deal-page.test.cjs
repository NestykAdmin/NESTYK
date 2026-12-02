const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, file), 'utf8');
const shell = read('../app/index.tsx');
const pagePath = 'agent-web/AdminSelfOwnerDealPage.web.tsx';
const page = fs.existsSync(path.join(__dirname, pagePath)) ? read(pagePath) : '';

test('only admin web self-owner deals replace the existing agent lead body', () => {
  const route = shell.match(/if \(activeTab === 'leadDetail' && activeLead\) \{[\s\S]*?\n    \}/)?.[0];
  assert.ok(route);
  assert.match(route, /isAdminWeb && activeLead\.selfOwnerRoomId != null[\s\S]*?<AdminSelfOwnerDealPage[\s\S]*?<AgentLeadDetailBody/);
  assert.match(page, /<h1>\{lead\.name\}<\/h1>/);
  assert.doesNotMatch(page, /budget|matching|roomType|lead\.pins/);
  assert.match(page, /getSelfOwnerDealOverview\(lead\.id\)/);
  assert.match(page, /onOpenInfo/);
});

test('the deal renders API steps and dispatches all five next actions', () => {
  const action = shell.match(/const openSelfOwnerDealAction = [\s\S]*?\n  };\n/)?.[0];
  assert.ok(action);
  assert.match(page, /steps\.map\(/);
  assert.match(page, /onClick=\{\(\) => runAction\(next\)\}/);
  assert.match(page, /action.kind === 'schedule_viewing'[\s\S]*?setViewingDialog/);
  assert.match(action, /case 'book':[\s\S]*?openDealBooking\(lead,[\s\S]*?id: room.id[\s\S]*?'leadDetail'/);
  assert.match(action, /case 'complete_tenant_profile':[\s\S]*?editProfile: true/);
  assert.match(action, /case 'create_document':[\s\S]*?startContract: action.formKind/);
  assert.match(action, /case 'open_document':[\s\S]*?focusContractId: action.contractId/);
});

test('tenant entries apply their requested action after loading a tenant by id', () => {
  const screen = read('AgentTenantsScreen.tsx');
  assert.match(screen, /entry\.tenant \?\? await getAgentTenant\(entry\.tenantId\)/);
  assert.match(screen, /entry\.startContract[\s\S]*?setSection\("contracts"\)/);
  assert.match(screen, /tenant\.contracts\.find\(\(contract\) => contract\.id === entry\.focusContractId\)/);
  assert.match(screen, /if \(entry\.editProfile\)[\s\S]*?setSection\("profile"\);\s*beginEdit\(tenant\)/);
});

test('viewings refresh the overview and only published rooms link to a listing', () => {
  assert.match(page, /room\.published[\s\S]*?href=\{[^\n]*room\.publicPath[^\n]*\} target="_blank"/);
  assert.match(page, /<AdminDealViewingDialog[\s\S]*?roomId=\{room\.id\}[\s\S]*?onSaved=\{\(\) => \{[\s\S]*?reload\(\)/);
});

// QA Aof 2 Dec 2026: the tenant's requested time shows until an admin confirms it in the request queue.
test('the deal shows the tenant\'s requested time only while the request is not confirmed', () => {
  assert.match(page, /request && !\['scheduled', 'viewed', 'cancelled', 'closed'\]\.includes\(request\.status\)/);
  assert.match(page, /copy\.requestedTime\.replace\('\{time\}', formatDateTime\(request\.preferredAt, locale\)/);
  assert.match(page, /copy\.requestUnconfirmed/);
  const root = path.resolve(__dirname, '../../..');
  for (const lang of ['th', 'en', 'ja', 'zh']) {
    const s = fs.readFileSync(path.join(root, `packages/i18n/src/locales/${lang}.ts`), 'utf8');
    assert.match(s, /requestedTime: "[^"]*\{time\}[^"]*"/, lang);
    assert.match(s, /requestUnconfirmed: "[^"]+"/, lang);
  }
});
