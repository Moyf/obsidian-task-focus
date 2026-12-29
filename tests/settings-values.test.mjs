import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const {outputFiles} = await build({
  entryPoints:['src/settings-values.ts'], bundle:true, write:false, format:'esm', platform:'node',
});
const { DEFAULT_SETTINGS, normalizeSettings, effectiveTaskSettings, savedSettingsRecord } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

test('legacy reveal matching is typed, independently applies modern overrides, and never reads inherited properties', () => {
  const settings = {...DEFAULT_SETTINGS, metadataProperty:'review tags', metadataValue:'3'};
  const outcomes = [
    [3, false], ['3', false], [[false, {label:'3'}, 3], false],
    [true, false], [false, true], [undefined, true], [null, true],
    [[], true], [[null, {label:'3'}], true], [{label:'3'}, true], ['4', true],
  ];
  for (const [stored, enableTaskFade] of outcomes) {
    assert.deepEqual(effectiveTaskSettings(settings, {
      'review tags':stored, task_scope:'note', task_limit:2,
    }), {enableTaskFade, taskScope:'note', displayTaskNumber:2, highlightFirstTask:true, fadeLastTask:enableTaskFade, firstTaskTextColorEnabled:false, firstTaskTextColor:null, firstTaskBackgroundEnabled:true, firstTaskBackgroundColor:null, firstTaskBold:false, backgroundOpacity:null, fadeOpacity:null, lastTaskOpacity:null});
  }
  assert.equal(effectiveTaskSettings(settings, {reveal_tasks:false, 'review tags':true}).enableTaskFade, true);
  assert.equal(effectiveTaskSettings(settings, {reveal_tasks:true, 'review tags':false}).enableTaskFade, false);
  assert.equal(effectiveTaskSettings(settings, Object.create({'reveal_tasks':true, 'review tags':3})).enableTaskFade, true);
  assert.equal(effectiveTaskSettings({...settings, enableTaskFade:false}, {reveal_tasks:false}).enableTaskFade, false);
  assert.equal(effectiveTaskSettings({...settings, metadataValue:false}, {'review tags':true}).enableTaskFade, false,
    'checkbox uses its value, not configured matcher');
  assert.equal(effectiveTaskSettings({...settings, metadataValue:false}, {'review tags':[false]}).enableTaskFade, false,
    'list matches its primitive members');
});

test('legacy defaults and malformed settings are safe while raw unknown JSON remains opaque', () => {
  const raw = JSON.parse('{"highlightFirstTask":false,"fadeLastTask":true,"metadataProperty":"review","metadataValue":0,"__proto__":{"future":true},"extra":{"x":null}}');
  const stored = savedSettingsRecord(raw);
  assert.deepEqual(stored, raw);
  assert.equal(Object.getPrototypeOf(stored), Object.prototype);
  const settings = normalizeSettings(stored);
  assert.deepEqual(settings, {...DEFAULT_SETTINGS, highlightFirstTask:false, fadeLastTask:true, metadataProperty:'review', metadataValue:0});
  assert.equal(Object.hasOwn(settings, '__proto__'), false);
  assert.deepEqual(normalizeSettings({highlightFirstTask:'false', fadeLastTask:null, metadataProperty:' ', metadataValue:{}}), DEFAULT_SETTINGS);
});

test('new property defaults apply to missing or blank fields, never replace explicit valid keys', () => {
  assert.equal(DEFAULT_SETTINGS.scopeProperty, 'task_scope');
  assert.equal(DEFAULT_SETTINGS.limitProperty, 'task_limit');
  for (const stored of [{}, {scopeProperty:' ',limitProperty:''}]) {
    const normalized = normalizeSettings(stored);
    assert.equal(normalized.scopeProperty, 'task_scope');
    assert.equal(normalized.limitProperty, 'task_limit');
  }
  for (const [scopeProperty, limitProperty] of [
    ['task-focus-scope','task-focus-limit'],
    ['task-focus-scope','task_scope'],
    ['task_limit','task-focus-limit'],
    ['my_scope','自定义数量'],
    ['task_scope','custom-limit'],
  ]) {
    assert.deepEqual(normalizeSettings({scopeProperty,limitProperty}), {...DEFAULT_SETTINGS,scopeProperty,limitProperty});
  }
  assert.deepEqual(normalizeSettings({scopeProperty:'TASK_LIMIT',limitProperty:'task_limit'}), DEFAULT_SETTINGS,
    'duplicate names remain invalid (case-insensitively)');
});

test('only the configured key names affect each scope/limit; no implicit preview-key alias', () => {
  const old = {'task-focus-scope':'note','task-focus-limit':2};
  const modern = {task_scope:'heading',task_limit:1};
  assert.deepEqual(effectiveTaskSettings(DEFAULT_SETTINGS, old), {
    taskScope:'heading', displayTaskNumber:3, enableTaskFade:true, highlightFirstTask:true, fadeLastTask:true,
    firstTaskTextColorEnabled:false, firstTaskTextColor:null, firstTaskBackgroundEnabled:true, firstTaskBackgroundColor:null, firstTaskBold:false, backgroundOpacity:null, fadeOpacity:null, lastTaskOpacity:null,
  });
  assert.equal(effectiveTaskSettings(DEFAULT_SETTINGS, {...old,...modern}).displayTaskNumber, 1);
  const explicit = normalizeSettings({scopeProperty:'task-focus-scope',limitProperty:'task-focus-limit'});
  assert.equal(effectiveTaskSettings(explicit, {...old,...modern}).taskScope, 'note');
  assert.equal(effectiveTaskSettings(explicit, {...old,...modern}).displayTaskNumber, 2);
  const renamed = normalizeSettings({...explicit, scopeProperty:'task_scope',limitProperty:'task_limit'});
  assert.equal(effectiveTaskSettings(renamed, {...old,...modern}).taskScope, 'heading');
  assert.equal(effectiveTaskSettings(renamed, {...old,...modern}).displayTaskNumber, 1);
});

test('partial old settings preserve explicit key when the new missing-side default collides', () => {
  for (const [stored, scopeProperty, limitProperty] of [
    [{scopeProperty:'task_limit'},'task_limit','task-focus-limit'],
    [{scopeProperty:'TASK_LIMIT',limitProperty:' '},'TASK_LIMIT','task-focus-limit'],
    [{limitProperty:'task_scope'},'task-focus-scope','task_scope'],
    [{scopeProperty:' ',limitProperty:'TASK_SCOPE'},'task-focus-scope','TASK_SCOPE'],
    [{scopeProperty:'custom_scope'},'custom_scope','task_limit'],
    [{limitProperty:'custom_limit'},'task_scope','custom_limit'],
  ]) {
    const normalized = normalizeSettings(stored);
    assert.deepEqual(normalized, {...DEFAULT_SETTINGS,scopeProperty,limitProperty});
    assert.deepEqual(normalizeSettings(normalized), normalized, 'later loads preserve the valid pair');
    assert.equal(effectiveTaskSettings(normalized,{[scopeProperty]:'note',[limitProperty]:9}).taskScope,'note');
    assert.equal(effectiveTaskSettings(normalized,{[scopeProperty]:'note',[limitProperty]:9}).displayTaskNumber,9);
  }
  assert.deepEqual(normalizeSettings({scopeProperty:'task_limit',limitProperty:'TASK_LIMIT'}), DEFAULT_SETTINGS,
    'two explicit duplicate fields are still invalid');
  assert.deepEqual(normalizeSettings({scopeProperty:'TASK_SCOPE',limitProperty:'task_scope'}), DEFAULT_SETTINGS,
    'two explicit duplicate fields are not confused with missing-side fallback');
});
