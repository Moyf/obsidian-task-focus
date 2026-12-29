import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const {outputFiles} = await build({
  stdin:{contents:'export * from "./src/settings-values.ts"; export { firstTaskStyle } from "./src/plugins/firstTaskStyle.ts";',resolveDir:process.cwd()},
  bundle:true,write:false,format:'esm',platform:'node',
});
const {DEFAULT_SETTINGS, normalizeSettings, effectiveTaskSettings, firstTaskStyle, sameRuntimeSettings, sameSettings} =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

test('default first-task style leaves the existing stock or custom stylesheet entirely in control', () => {
  assert.equal(firstTaskStyle(effectiveTaskSettings(DEFAULT_SETTINGS)), '');
  const stored = normalizeSettings({highlightFirstTask:false, firstTaskTextColorEnabled:true, firstTaskTextColor:'#123456',
    firstTaskBackgroundEnabled:false, firstTaskBold:true, firstTaskUnderline:true});
  assert.equal(firstTaskStyle(effectiveTaskSettings(stored)), '');
  assert.equal(stored.firstTaskTextColor,'#123456');
  assert.equal(stored.firstTaskBold,true);
  assert.equal(stored.firstTaskUnderline,undefined);
});

test('only safe hex color styles, theme accent defaults, explicit no-background, bold without underline are emitted', () => {
  const selected = normalizeSettings({firstTaskTextColorEnabled:true,firstTaskTextColor:'#AABBCC',
    firstTaskBackgroundEnabled:true,firstTaskBackgroundColor:'#012345',firstTaskBold:true,firstTaskUnderline:true});
  assert.equal(firstTaskStyle(effectiveTaskSettings(selected)),
    'color:#aabbcc !important;background-color:#012345 !important;font-weight:bold');
  const theme = normalizeSettings({firstTaskTextColorEnabled:true,firstTaskBackgroundEnabled:false});
  assert.equal(firstTaskStyle(effectiveTaskSettings(theme)), 'color:var(--text-accent) !important;background-color:transparent !important');
  const invalid = normalizeSettings({firstTaskTextColorEnabled:true,firstTaskTextColor:'red;position:absolute',
    firstTaskBackgroundColor:'#fff;url(x)'});
  assert.equal(invalid.firstTaskTextColor,null); assert.equal(invalid.firstTaskBackgroundColor,null);
  assert.equal(firstTaskStyle(effectiveTaskSettings(invalid)), 'color:var(--text-accent) !important');
  assert.equal(firstTaskStyle(effectiveTaskSettings({...DEFAULT_SETTINGS,firstTaskTextColorEnabled:true,
    firstTaskTextColor:'red;position:absolute'})), 'color:var(--text-accent) !important');
});

test('custom note control visibility is false by default and does not affect configured note overrides', () => {
  const hidden = normalizeSettings({scopeProperty:'my_scope',limitProperty:'my_limit',metadataProperty:'custom_reveal'});
  const shown = {...hidden, showCustomNoteProperties:true};
  const data = {my_scope:'note',my_limit:2,custom_reveal:true};
  assert.equal(hidden.showCustomNoteProperties,false);
  assert.equal(sameSettings(hidden,shown),false);
  assert.equal(sameRuntimeSettings(hidden,shown),true);
  assert.deepEqual(effectiveTaskSettings(hidden,data),effectiveTaskSettings(shown,data));
  assert.equal(effectiveTaskSettings(hidden,data).taskScope,'note');
  assert.equal(effectiveTaskSettings(hidden,data).displayTaskNumber,2);
  assert.equal(effectiveTaskSettings(hidden,data).enableTaskFade,false);
});

test('theme variables and hex alpha survive persistence, malformed tokens are discarded', () => {
  for (const color of ['#123','#1234','#123456','#12345678','var(--Accent-color)']) {
    const s = normalizeSettings({firstTaskBackgroundColor:color, backgroundOpacity:0});
    assert.equal(normalizeSettings(JSON.parse(JSON.stringify(s))).firstTaskBackgroundColor,color);
    assert.equal(firstTaskStyle(effectiveTaskSettings(s)), 'background-color:color-mix(in srgb, '+color+' 0%, transparent) !important');
  }
  for (const color of ['#12','#12345','var(--','var(--x);color:red','var(--x, url(x))']) {
    assert.equal(normalizeSettings({firstTaskTextColor:color}).firstTaskTextColor,null);
  }
});
