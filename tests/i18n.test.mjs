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
  assert.equal(keys.length, 77);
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

test('feedback terminology, untitled main section and exact property headings in all locales', async () => {
  const {catalogs} = await loadLocaleHost(true);
  const expected = {
    en: ['Tasks to focus on','Task focus scope','Blur tasks beyond the limit','Fade last focused task','Reveal all task properties','Task settings properties'],
    zh: ['专注显示的任务数','专注显示的计数范围','模糊超出上限的任务','淡化最后一项专注显示任务','显示全部任务','计数范围与上限'],
    'zh-TW': ['專注顯示的任務數','專注顯示的計數範圍','模糊超出上限的任務','淡化最後一項專注顯示任務','全顯任務屬性','任務設定屬性'],
    ja: ['フォーカス表示するタスク数','タスクをフォーカス表示する範囲','上限を超えたタスクをぼかす','最後のフォーカスタスクを薄く表示','全タスク表示のプロパティ','タスク設定のプロパティ'],
  };
  const keys = ['countName','scopeName','fadeName','lastName','revealGroup','propertiesGroup'];
  for (const [locale,catalog] of Object.entries(catalogs)) {
    assert.deepEqual(keys.map(key => catalog[key]), expected[locale]);
    assert.equal(Object.hasOwn(catalog,'appearanceGroup'), false);
  }
  for (const locale of ['zh','zh-TW']) {
    const messageSet = Object.values(catalogs[locale]).join('\n');
    assert.doesNotMatch(messageSet,/重点显示|重点任务|重點顯示|重點任務/);
  }
  assert.equal(catalogs.zh.firstName, '突出显示第一个任务');
  assert.equal(catalogs.zh.customPropertiesName, '自定义笔记属性');
  assert.match(catalogs.en.fadeDesc, /Blur/);
  assert.match(catalogs.en.commandFade, /blur/);
  assert.match(catalogs.en.statusFade, /blur/);
  assert.match(catalogs.en.lastDesc, /Dim the task at the limit/);
});
