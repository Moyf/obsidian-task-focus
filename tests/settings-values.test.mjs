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
      'review tags':stored, 'task-focus-scope':'note', 'task-focus-limit':2,
    }), {enableTaskFade, taskScope:'note', displayTaskNumber:2, highlightFirstTask:true, fadeLastTask:true});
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
