// Guest copy in the browser (Mos 30 Nov 2026): every guest page carried the copy of the whole system in 4 languages
// (779 KB in dev). The server now hands the page only the guest copy of its own language; client code never imports
// the @nestyk/i18n root (it loads every language), only types and two small files with no copy in them.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const compile = (module, filename) =>
  module._compile(
    ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
      fileName: filename,
    }).outputText,
    filename,
  );
require.extensions['.ts'] = compile;
require.extensions['.tsx'] = compile;

const webRoot = path.join(__dirname, '..');
const rel = (file) => path.relative(webRoot, file);
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '(share)' ? [] : walk(full);
    return /\.(tsx?)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [full] : [];
  });

/** Server-only files: they may read every language (pages, layouts, the shell and footer, the copy builder). */
function serverOnly(file) {
  const source = fs.readFileSync(file, 'utf8');
  if (/^'use client';/m.test(source)) return false;
  const name = rel(file);
  if (/^app\/\[locale\]\/.*(page|layout)\.tsx$/.test(name)) return true;
  return ['app/components/guest/GuestShell.tsx', 'app/components/guest/GuestFooter.tsx', 'lib/guest-copy.ts'].includes(name);
}

test('client code imports only types from the @nestyk/i18n root', () => {
  const files = [...walk(path.join(webRoot, 'app')), ...walk(path.join(webRoot, 'lib'))];
  const offenders = [];
  for (const file of files) {
    if (serverOnly(file)) continue;
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/^import ([^;]*?) from '@nestyk\/i18n';/gms)) {
      if (!/^type /.test(match[1])) offenders.push(`${rel(file)}: import ${match[1].replace(/\s+/g, ' ')}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test('the two small entry points client code may use carry no copy and import nothing', () => {
  const allowed = new Set(['@nestyk/i18n/src/template', '@nestyk/i18n/src/amenities-catalog-labels', '@nestyk/i18n/src/locale-context-core']);
  for (const file of [...walk(path.join(webRoot, 'app')), ...walk(path.join(webRoot, 'lib'))]) {
    for (const match of fs.readFileSync(file, 'utf8').matchAll(/from '(@nestyk\/i18n\/[^']+)'/g)) {
      if (serverOnly(file) && match[1] === '@nestyk/i18n/src/translations') continue;
      assert.ok(allowed.has(match[1]), `${rel(file)}: ${match[1]}`);
    }
  }
  for (const entry of allowed) {
    const base = path.join(webRoot, '../../packages/i18n', entry.replace('@nestyk/i18n/', ''));
    const source = fs.readFileSync(fs.existsSync(`${base}.ts`) ? `${base}.ts` : `${base}.tsx`, 'utf8');
    // Only React and types: no copy of any language.
    for (const line of source.match(/^import [^;]+;/gm) || []) assert.match(line, /^import (type .+|\{[^}]*\} from 'react');$/s, `${entry}: ${line}`);
  }
});

test('the page gets the guest copy of its language and the few other keys guest code reads', () => {
  const { guestClientCopy } = require('./guest-copy.ts');
  const { getTranslations } = require('../../../packages/i18n/src/index.ts');
  for (const locale of ['th', 'en', 'ja', 'zh']) {
    const all = getTranslations(locale);
    const copy = guestClientCopy(locale);
    assert.deepEqual(Object.keys(copy).sort(), ['agent', 'common', 'guest', 'legal', 'mobile', 'roles', 'webSession']);
    assert.equal(copy.guest, all.guest);
    assert.equal(copy.roles, all.roles);
    assert.deepEqual(copy.mobile, { profile: { role: all.mobile.profile.role, roleDescriptions: all.mobile.profile.roleDescriptions } });
    // The shared map pieces (feature-listing: PublicRoomAreaMap, MapConsentGate) read these through the same context.
    assert.deepEqual(copy.agent, { dashboard: { webWorkspace: all.agent.dashboard.webWorkspace }, createRoom: { mapUnavailable: all.agent.createRoom.mapUnavailable } });
    assert.deepEqual(copy.common, { loading: all.common.loading });
    assert.deepEqual(copy.legal, { cookieNotice: all.legal.cookieNotice });
    assert.deepEqual(copy.webSession, { otherSite: all.webSession.otherSite });
    assert.ok(JSON.stringify(copy).length < JSON.stringify(all).length / 2, `${locale}: much smaller than the whole copy`);
  }
});

test('the layout hands the copy to the provider, which keeps it in its own context', () => {
  assert.match(fs.readFileSync(path.join(webRoot, 'app/[locale]/layout.tsx'), 'utf8'), /<GuestLocaleProvider locale=\{locale\} copy=\{guestClientCopy\(locale\)\}>/);
  const provider = fs.readFileSync(path.join(webRoot, 'app/components/GuestLocaleProvider.tsx'), 'utf8');
  assert.doesNotMatch(provider, /LocaleProvider \} from '@nestyk\/i18n'|import \{[^}]*LocaleProvider/);
  assert.match(provider, /export function useLocale\(\): GuestLocaleValue \{/);
  assert.match(provider, /import type \{ GuestClientCopy \} from '\.\.\/\.\.\/lib\/guest-copy';/);
  // One context for guest code and the shared package pieces: @nestyk/i18n's, without its copy of every language.
  assert.match(provider, /import \{ LocaleContext, useLocale as useCopyContext \} from '@nestyk\/i18n\/src\/locale-context-core';/);
  assert.match(provider, /<LocaleContext\.Provider value=\{value\}>/);
});

test('@nestyk/i18n keeps one context in a file without copy; its provider (every language) uses that same context', () => {
  const core = fs.readFileSync(path.join(webRoot, '../../packages/i18n/src/locale-context-core.ts'), 'utf8');
  assert.match(core, /export const LocaleContext = createContext<LocaleContextValue \| null>\(null\);/);
  assert.match(core, /export function useLocale\(\): LocaleContextValue \{/);
  const full = fs.readFileSync(path.join(webRoot, '../../packages/i18n/src/LocaleContext.tsx'), 'utf8');
  assert.match(full, /import \{ LocaleContext, useLocale, type LocaleContextValue \} from '\.\/locale-context-core';/);
  assert.doesNotMatch(full, /createContext/);
  assert.match(full, /export \{ useLocale, type LocaleContextValue \};/);
});

test('guest map pages take the map pieces from @nestyk/feature-listing/maps, whose files never load every language', () => {
  for (const file of ['app/components/guest/room/RoomLocation.tsx', 'app/components/guest/SearchMap.tsx']) {
    const source = fs.readFileSync(path.join(webRoot, file), 'utf8');
    assert.match(source, /from '@nestyk\/feature-listing\/maps';/, file);
    assert.doesNotMatch(source, /@nestyk\/feature-listing\/desktop/, file);
  }
  const pkgDir = path.join(webRoot, '../../packages/feature-listing');
  const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
  assert.deepEqual(pkg.exports['./maps'], { types: './src/maps.ts', default: './src/maps.ts' });
  for (const file of ['src/components/PublicRoomAreaMap.tsx', 'src/components/MapConsentGate.tsx']) {
    const source = fs.readFileSync(path.join(pkgDir, file), 'utf8');
    assert.match(source, /import \{ useLocale \} from '@nestyk\/i18n\/src\/locale-context-core';/, file);
    assert.doesNotMatch(source, /from '@nestyk\/i18n';/, file);
  }
});

// The @nestyk/i18n root re-exports its 'use client' provider, which imports every language. A server page that imports
// anything from the root makes Next put that provider in the page's browser bundle, rendered or not (dev: an 801 KB
// chunk on every guest page). Server files read the copy from translations.ts, which is not a client file.
test('guest server files read copy from @nestyk/i18n/src/translations, never the root at runtime', () => {
  const offenders = [];
  for (const file of [...walk(path.join(webRoot, 'app')), ...walk(path.join(webRoot, 'lib'))]) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/^import ([^;]*?) from '@nestyk\/i18n';/gms)) {
      if (!/^type /.test(match[1])) offenders.push(`${rel(file)}: import ${match[1].replace(/\s+/g, ' ')}`);
    }
  }
  assert.deepEqual(offenders, []);
  const dir = path.join(webRoot, '../../packages/i18n/src');
  const translations = fs.readFileSync(path.join(dir, 'translations.ts'), 'utf8');
  assert.doesNotMatch(translations, /^['"]use client['"];/m);
  for (const line of translations.match(/^import [^;]+;/gm) || []) assert.match(line, /from '\.\/(locales\/(th|en|zh|ja)|types)';$/, line);
  assert.match(translations, /export function getTranslations\(locale: SupportedLocale = 'th'\): TranslationSchema \{/);
  // The root keeps the same names for the app and the API, taken from translations.ts.
  const index = fs.readFileSync(path.join(dir, 'index.ts'), 'utf8');
  assert.match(index, /export \{ getTranslations, locales \} from '\.\/translations';/);
  assert.doesNotMatch(index, /from '\.\/locales\//);
  const { getTranslations } = require('../../../packages/i18n/src/translations.ts');
  assert.equal(getTranslations('ja').guest, require('../../../packages/i18n/src/locales/ja.ts').ja.guest);
  assert.equal(getTranslations('xx').guest, require('../../../packages/i18n/src/locales/th.ts').th.guest);
});
