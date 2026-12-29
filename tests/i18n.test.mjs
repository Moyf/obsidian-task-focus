import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

async function loadLocaleHost(modern) {
  const {outputFiles} = await build({
    entryPoints: ['src/i18n/index.ts'], bundle: true, write: false, format: 'esm', platform: 'node',
    plugins: [{
      name: 'language-fixture',
      setup(builder) {
        builder.onResolve({filter:/^obsidian$/}, () => ({path:'host',namespace:'fixture'}));
        builder.onLoad({filter:/.*/,namespace:'fixture'}, () => ({
          contents: modern ? 'export function getLanguage() { return globalThis.testLanguage; }' : 'export {}',
        }));
      },
    }],
  });
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
}

test('every translation catalog has exactly the same keys and interpolation tokens', async () => {
  const {catalogs} = await loadLocaleHost(true);
  const keys = Object.keys(catalogs.en).sort();
  assert.equal(keys.length, 51);
  assert.deepEqual(Object.keys(catalogs).sort(), ['en','ja','zh','zh-TW'].sort());
  // Locale-specific anchor strings also catch swapped locale imports.
  assert.equal(catalogs.en.apply, 'Apply');
  assert.equal(catalogs.zh.apply, '应用');
  assert.equal(catalogs['zh-TW'].apply, '套用');
  assert.equal(catalogs.ja.apply, '適用');
  for (const [locale, catalog] of Object.entries(catalogs)) {
    assert.deepEqual(Object.keys(catalog).sort(), keys, locale);
    for (const key of keys) {
      const message = catalog[key];
      assert.ok(message.trim(), locale + ':' + key);
      assert.deepEqual(message.match(/\{\w+\}/g), catalogs.en[key].match(/\{\w+\}/g), locale + ':' + key);
    }
    assert.match(catalog.scopePropertyDesc, /heading/);
    assert.match(catalog.scopePropertyDesc, /note/);
    assert.match(catalog.saveRevealDesc, /reveal_tasks/);
  }
});

test('official locale codes, common aliases, unsupported codes and missing public API', async () => {
  const modern = await loadLocaleHost(true);
  const legacy = await loadLocaleHost(false);
  const original = globalThis.testLanguage;
  try {
    for (const [language, locale] of [
      ['en','en'],['en-GB','en'],['zh','zh'],['zh-CN','zh'],['zh-Hans','zh'],
      ['zh_Hans_CN','zh'],['zh-TW','zh-TW'],['zh-Hant-TW','zh-TW'],
      ['zh-HK','zh-TW'],['ja','ja'],['ja-JP','ja'],['fr','en'],['ko','en'],[undefined,'en'],
    ]) {
      globalThis.testLanguage = language;
      assert.equal(modern.resolveLocale(language), locale);
      assert.equal(modern.t('countName'), modern.catalogs[locale].countName);
      assert.equal(modern.t('countInvalid', 123), modern.catalogs[locale].countInvalid.replace('{count}','123'));
      assert.equal(legacy.t('countName'), legacy.catalogs.en.countName);
    }
  } finally {
    if (original === undefined) delete globalThis.testLanguage;
    else globalThis.testLanguage = original;
  }
});
