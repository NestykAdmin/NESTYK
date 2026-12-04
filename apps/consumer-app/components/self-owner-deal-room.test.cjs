const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');

const read = (file) => fs.readFileSync(path.join(__dirname, file), 'utf8');
const shell = read('../app/index.tsx');
const readOptional = (file) => fs.existsSync(path.join(__dirname, file)) ? read(file) : '';
const webCard = readOptional('agent-web/AdminDealRoomCard.web.tsx');

test('the admin deal details load and open the exact self-owner room, and can retry a failed load', () => {
  const detail = read('AgentLeadDetailBody.tsx');
  assert.match(detail, /tenantRoomOptions\('', \{ leadId: lead\.id, roomId: dealRoomId \}\)/);
  assert.match(detail, /rooms\.find\(\(room\) => room\.id === dealRoomId\)/);
  assert.match(detail, /c\.dealRoomTitle/);
  assert.match(detail, /onOpenDealRoom[?.]*\(dealRoom\)/);
  assert.match(detail, /setDealRoomAttempt\(\(n\) => n \+ 1\)/);
  assert.match(shell, /onOpenDealRoom=\{openDealRoom\}/);
});

test('the admin room renders its summary and viewing banner without mounting the agent room readers', () => {
  const adminRoom = shell.match(/if \(activeTab === 'leadRoom' && activeLead && isAdminWeb && activeDealRoom\) \{[\s\S]*?\n    \}/)?.[0];
  assert.ok(adminRoom, 'admin room has its own view');
  assert.match(shell, /import \{ AdminDealRoomCard \} from '\.\.\/components\/agent-web\/AdminDealRoomCard';/);
  assert.match(adminRoom, /<AdminDealRoomCard[\s\S]*?room=\{activeDealRoom\}[\s\S]*?viewing=\{leadRoomViewing\.viewing\}/);
  assert.match(webCard, /<LeadRoomViewingBanner viewing=\{viewing\}/);
  assert.match(webCard, /\{room\.property\}/);
  assert.match(webCard, /import '\.\/admin-deal-viewing\.css';/);
  assert.doesNotMatch(adminRoom + webCard, /LeadMatchedRoomBody|AgentRoomDetailModal|fetchAgentRoom/);
  assert.match(shell, /activeTab === 'leadRoom' && activeLead && !isAdminWeb && activeMatch/);
  assert.match(shell, /startContract: next === 'reservation' \? 'reservation' : null/);
});

test('admin deal actions are in the room card while the agent keeps its booking and viewing sheets', () => {
  const adminRoom = shell.match(/if \(activeTab === 'leadRoom' && activeLead && isAdminWeb && activeDealRoom\) \{[\s\S]*?\n    \}/)?.[0];
  assert.ok(adminRoom);
  assert.match(adminRoom, /onBook=\{\(\) => openDealBooking\(activeLead, activeDealRoom\)\}/);
  assert.doesNotMatch(adminRoom, /<button|<section|<AdminDealViewingDialog/);
  assert.match(webCard, /<button[^>]*onClick=\{onBook\}/);
  assert.match(webCard, /<AdminDealViewingDialog/);
  assert.doesNotMatch(adminRoom + webCard, /<LeadRoomActions|<ReserveRoomSheet|<LeadViewingSheet/);
  assert.match(shell, /!isAdminWeb && activeTab === 'leadRoom' && activeLead && activeMatch \? \(\s*<LeadRoomActions/);
  const actions = read('LeadRoomActions.tsx');
  assert.match(actions, /<LeadViewingSheet/);
  assert.match(actions, /<ReserveRoomSheet/);
});

test('the admin viewing dialog creates the appointment on the deal room and confirms before cancelling', () => {
  const dialog = readOptional('agent-web/AdminDealViewingDialog.web.tsx');
  assert.match(dialog, /<WebDialog/);
  assert.match(dialog, /createLeadViewing\(leadId, \{ rentRoomId: roomId, scheduledAt, note:/);
  // Review R3 #2: a request viewing's note is not sent (admin-deal-viewing-note.test.cjs).
  assert.match(dialog, /updateLeadViewing\(viewing\.id, noteLocked \? \{ scheduledAt \} : \{ scheduledAt, note:/);
  assert.match(dialog, /confirmCancel[\s\S]*?updateLeadViewing\(viewing\.id, \{ status: 'cancelled' \}\)/);
  const section = read('LeadViewingsSection.tsx');
  assert.match(section, /adminWeb \? \([\s\S]*?<AdminDealViewingDialog[\s\S]*?\) : \(\s*<LeadViewingSheet/);
});

test('the admin viewing dialog checks for conflicts from the start of the selected day', () => {
  const dialog = read('agent-web/AdminDealViewingDialog.web.tsx');
  assert.match(dialog, /const start = calendarLocalDate\(date\);\s*start\.setHours\(0, 0, 0, 0\);/);
  assert.match(dialog, /listAgentViewings\(start\.toISOString\(\), end\.toISOString\(\)\)/);
});

const copy = { book: 'Schedule viewing', manage: 'Edit viewing', reserve: 'Book this room' };
const modules = {
  react: { ...React, useState: (initial) => [initial, () => {}] },
  'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', StyleSheet: { create: (styles) => styles } },
  '@nestyk/i18n': { useLocale: () => ({ t: { agent: { leads: { viewing: copy, bookedOpenTenant: 'Open tenant' } } } }) },
  '@nestyk/ui/native': { useMobileTheme: () => ({ theme: {} }), tokens: { colors: { brand: {} }, typography: { native: {} } } },
  './LeadViewingSheet': { LeadViewingSheet: 'LeadViewingSheet' },
  './ReserveRoomSheet': { ReserveRoomSheet: 'ReserveRoomSheet' },
};
const loaded = { exports: {} };
const source = ts.transpileModule(read('LeadRoomActions.tsx'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
}).outputText;
new Function('require', 'module', 'exports', source)((name) => modules[name], loaded, loaded.exports);
const { LeadRoomActions } = loaded.exports;
const match = { room: { id: 40, property: { name: 'Sky Place' }, listingTitle: null } };
const buttons = (node) => {
  if (!node) return [];
  if (Array.isArray(node)) return node.flatMap(buttons);
  if (typeof node.type === 'function') return [node.props];
  return buttons(node.props?.children);
};

test('a booked admin deal opens the tenant of the self-owner room', () => {
  const opened = [];
  const lead = { id: 1, status: 'booked', rentRoomId: null, selfOwnerRoomId: 40, tenantId: 50 };
  const [button] = buttons(LeadRoomActions({ lead, match, viewing: null, onOpenTenant: (id) => opened.push(id) }));
  assert.equal(button.label, 'Open tenant');
  assert.equal(button.disabled, false);
  button.onPress();
  assert.deepEqual(opened, [50]);
});

test('a completed self-owner viewing lets the admin book without scheduling another viewing', () => {
  const lead = { id: 1, status: 'new', rentRoomId: null, selfOwnerRoomId: 40 };
  const labels = (hasViewed) => buttons(LeadRoomActions({ lead, match, viewing: null, hasViewed })).map((b) => b.label);
  assert.deepEqual(labels(true), [copy.book, copy.reserve]);
  assert.deepEqual(labels(false), [copy.book]);
});
