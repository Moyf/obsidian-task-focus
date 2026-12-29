import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

// Bundle the actual plugin and CM extensions with only Obsidian's unavailable
// runtime mocked. No note or plugin settings are read from a vault.
const result = await build({
  stdin: { contents: 'export { default } from "./src/main.ts"; export { catalogs } from "./src/i18n/index.ts";', resolveDir: process.cwd() }, bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{
    name: 'mock-obsidian',
    setup(builder) {
      builder.onResolve({ filter: /^obsidian$/ }, () => ({ path: 'host', namespace: 'mock' }));
      builder.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({
        contents: 'export const Platform = { get isMobile() { return globalThis.__taskFocusTestMobile === true; } }; export class Modal {} export class Plugin {} export class PluginSettingTab {} export class Setting {} export class MarkdownView {} export const editorInfoField=undefined, editorViewField=undefined; export class Notice { constructor(message) { globalThis.testRuntimeNotices?.push(message); } } export function setIcon() {} export function getLanguage() { return globalThis.testLanguage; } export function requireApiVersion() { return false; }',
      }));
    },
  }],
});
const defaults = { taskScope: 'heading', scopeProperty: 'task_scope', limitProperty: 'task_limit',
  highlightFirstTask: true, fadeLastTask: true, metadataProperty: 'reveal_tasks', metadataValue: true,
  showCustomNoteProperties:false, firstTaskTextColorEnabled:false, firstTaskTextColor:null,
  firstTaskBackgroundEnabled:true, firstTaskBackgroundColor:null, firstTaskBold:false, backgroundOpacity:null, fadeOpacity:null, lastTaskOpacity:null };
const { default: DecoratorPlugin, catalogs } = await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'));

test('refresh uses a single registered extension array and coalesces updates without changing note content', () => {
  const previousWindow = globalThis.window;
  const timers = new Map();
  let nextTimer = 0;
  globalThis.window = {
    setTimeout(callback) { const id = ++nextTimer; timers.set(id, callback); return id; },
    clearTimeout(id) { timers.delete(id); },
  };
  const plugin = new DecoratorPlugin();
  const registrations = [];
  let reconfigures = 0;
  try {
    plugin.settings = { ...defaults, displayTaskNumber: 3, enableTaskFade: true };
    plugin.registerEditorExtension = extension => registrations.push(extension);
    plugin.app = { workspace: {
      updateOptions() { reconfigures++; },
      iterateAllLeaves() { assert.fail('refresh must not obtain or rewrite editor content'); },
    } };
    plugin.loadTaskMarkerExtension();
    const array = registrations[0];
    const original = array[0];
    for (const displayTaskNumber of [4, 5, 6]) {
      plugin.settings = { ...defaults, displayTaskNumber, enableTaskFade: false };
      plugin.reloadTaskMarkerExtension();
    }
    assert.equal(timers.size, 1);
    assert.equal(reconfigures, 0);
    assert.equal(array[0], original);
    const [id, callback] = timers.entries().next().value;
    timers.delete(id);
    callback();
    assert.equal(registrations.length, 1);
    assert.equal(array.length, 1);
    assert.notEqual(array[0], original);
    assert.equal(reconfigures, 1);
    assert.deepEqual(plugin.sharedSettings.current, { ...defaults, displayTaskNumber: 6, enableTaskFade: false });

    plugin.reloadTaskMarkerExtension();
    assert.equal(timers.size, 1);
    plugin.onunload();
    assert.equal(timers.size, 0);
    // A save may complete after unload; do not schedule a refresh on a dead plugin.
    plugin.reloadTaskMarkerExtension();
    assert.equal(timers.size, 0);
    assert.equal(reconfigures, 1);
  } finally {
    plugin.onunload();
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('serialized field saves commit only successful snapshots and never persist a failed draft indirectly', async () => {
  const previousWindow = globalThis.window;
  const timers = new Map();
  let nextTimer = 0;
  globalThis.window = {
    setTimeout(callback) { const id = ++nextTimer; timers.set(id, callback); return id; },
    clearTimeout(id) { timers.delete(id); },
  };
  const plugin = new DecoratorPlugin();
  let disk = { ...defaults, displayTaskNumber: 3, enableTaskFade: true };
  const writes = [];
  const settle = () => new Promise(resolve => setImmediate(resolve));
  plugin.loadData = async () => ({ ...disk });
  plugin.saveData = snapshot => new Promise((resolve, reject) => {
    writes.push({ snapshot, success() { disk = { ...snapshot }; resolve(); }, failure() { reject(new Error('disk full')); } });
  });
  plugin.registerEditorExtension = () => {};
  plugin.app = { workspace: { updateOptions() {} } };
  try {
    await plugin.loadSettings();
    plugin.loadTaskMarkerExtension();
    const failedCount = plugin.saveSettings({ displayTaskNumber: 10 });
    const rejected = assert.rejects(failedCount, /disk full/);
    const toggle = plugin.saveSettings({ enableTaskFade: false });
    await settle();
    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0].snapshot, { ...defaults, displayTaskNumber: 10, enableTaskFade: true });
    assert.deepEqual(plugin.settings, disk);
    assert.deepEqual(plugin.sharedSettings.current, disk);
    writes[0].failure();
    await rejected;
    await settle();
    assert.equal(writes.length, 2);
    assert.deepEqual(writes[1].snapshot, { ...defaults, displayTaskNumber: 3, enableTaskFade: false });
    assert.equal(timers.size, 0);
    writes[1].success();
    await toggle;
    assert.deepEqual(plugin.sharedSettings.current, disk);
    assert.deepEqual(plugin.settings, { ...defaults, displayTaskNumber: 3, enableTaskFade: false });
    const retry = plugin.saveSettings({ displayTaskNumber: 10 });
    const firstCommand = plugin.toggleTaskFade();
    const secondCommand = plugin.toggleTaskFade();
    await settle();
    assert.equal(writes.length, 3);
    assert.deepEqual(writes[2].snapshot, { ...defaults, displayTaskNumber: 10, enableTaskFade: false });
    writes[2].success();
    await retry;
    await settle();
    assert.deepEqual(writes[3].snapshot, { ...defaults, displayTaskNumber: 10, enableTaskFade: true });
    writes[3].success();
    await firstCommand;
    await settle();
    assert.deepEqual(writes[4].snapshot, { ...defaults, displayTaskNumber: 10, enableTaskFade: false });
    writes[4].success();
    await secondCommand;
    assert.deepEqual(plugin.settings, disk);
    assert.deepEqual(plugin.sharedSettings.current, disk);
    assert.equal(timers.size, 1);
    const reopened = new DecoratorPlugin();
    reopened.loadData = plugin.loadData;
    await reopened.loadSettings();
    assert.deepEqual(reopened.settings, disk);
  } finally {
    plugin.onunload();
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('scope and property names save atomically through the existing queue and reject duplicate names', async () => {
  const plugin = new DecoratorPlugin();
  plugin.loadData = async () => ({ displayTaskNumber: 3, enableTaskFade: true });
  const writes = [];
  plugin.saveData = async next => { writes.push(next); };
  plugin.reloadTaskMarkerExtension = () => {};
  await plugin.loadSettings();
  await plugin.saveSettings({ taskScope: 'note', scopeProperty: 'focus mode', limitProperty: 'focus count' });
  assert.equal(writes.length, 1);
  assert.equal(plugin.settings.taskScope, 'note');
  await assert.rejects(plugin.saveSettings({ scopeProperty: 'focus count' }), /duplicate/);
  assert.equal(writes.length, 1);
  assert.equal(plugin.settings.scopeProperty, 'focus mode');
  await plugin.saveSettings({ scopeProperty: 'focus count', limitProperty: 'focus mode' });
  assert.equal(writes.length, 2);
});

test('mobile initialization skips unsupported status bar but retains editor extension and controls', async () => {
  const previous = globalThis.__taskFocusTestMobile;
  globalThis.__taskFocusTestMobile = true;
  try {
    const plugin = new DecoratorPlugin();
    plugin.loadData = async () => ({});
    let extensions = 0;
    let settingsTabs = 0;
    let commands = 0;
    plugin.registerEditorExtension = () => { extensions++; };
    plugin.addStatusBarItem = () => assert.fail('status bar is unavailable on mobile');
    plugin.addSettingTab = () => { settingsTabs++; };
    plugin.addCommand = () => { commands++; };
    await plugin.onload();
    assert.equal(extensions, 1);
    assert.equal(settingsTabs, 1);
    assert.equal(commands, 8);
    plugin.onunload();
  } finally {
    if (previous === undefined) delete globalThis.__taskFocusTestMobile;
    else globalThis.__taskFocusTestMobile = previous;
  }
});


test('first changed write and restart preserve legacy switches, property values and unknown nested JSON', async () => {
  const plugin = new DecoratorPlugin();
  const legacy = {
    displayTaskNumber: 3, enableTaskFade: true, highlightFirstTask: false, fadeLastTask: true,
    metadataProperty: 'custom reveal', metadataValue: 'yes',
    futureOption: { list: [true, null, { label: 'opaque' }], version: 7 },
    futureFlag: false, futureText: '',
  };
  let disk = structuredClone(legacy);
  const writes = [];
  const settle = () => new Promise(resolve => setImmediate(resolve));
  plugin.loadData = async () => structuredClone(disk);
  plugin.saveData = payload => new Promise((resolve, reject) => {
    writes.push({ payload: structuredClone(payload), success() {disk = structuredClone(payload); resolve();},
      failure() {reject(new Error('disk unavailable'));} });
  });
  plugin.reloadTaskMarkerExtension = () => {};
  await plugin.loadSettings();
  assert.equal(writes.length, 0);
  assert.equal(plugin.settings.highlightFirstTask, false);
  assert.equal(plugin.settings.fadeLastTask, true);
  assert.equal(plugin.settings.metadataProperty, 'custom reveal');
  assert.equal(plugin.settings.metadataValue, 'yes');
  assert.equal(Object.hasOwn(plugin.settings, 'futureOption'), false, 'opaque fields must stay out of runtime settings');
  await plugin.saveSettings({ displayTaskNumber: 3 });
  assert.equal(writes.length, 0, 'no-op does not migrate settings');
  const failed = plugin.saveSettings({ highlightFirstTask: true, metadataProperty: 'failed change' });
  const rejection = assert.rejects(failed, /disk unavailable/);
  const count = plugin.saveSettings({ displayTaskNumber: 4 });
  const next = plugin.saveSettings({ taskScope: 'note' });
  await settle();
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].payload.futureOption, legacy.futureOption);
  writes[0].failure();
  await rejection;
  await settle();
  assert.equal(writes.length, 2);
  assert.deepEqual(disk, legacy, 'failed write has no persisted changes');
  assert.equal(writes[1].payload.highlightFirstTask, false, 'unrelated write does not leak failed draft');
  assert.equal(writes[1].payload.metadataProperty, 'custom reveal');
  writes[1].success();
  await count;
  await settle();
  assert.equal(writes.length, 3);
  writes[2].success();
  await next;
  assert.deepEqual(disk, { ...defaults, ...legacy, displayTaskNumber: 4, taskScope: 'note' });
  assert.deepEqual(plugin.settings, { ...defaults, displayTaskNumber: 4, enableTaskFade: true,
    highlightFirstTask: false, fadeLastTask: true, taskScope: 'note', metadataProperty: 'custom reveal', metadataValue: 'yes' });
  const reopened = new DecoratorPlugin();
  reopened.loadData = async () => structuredClone(disk);
  reopened.saveData = async payload => { disk = structuredClone(payload); };
  reopened.reloadTaskMarkerExtension = () => {};
  await reopened.loadSettings();
  await reopened.saveSettings({ metadataValue: false, fadeLastTask: false });
  assert.deepEqual(disk, { ...defaults, ...legacy, displayTaskNumber: 4, taskScope: 'note',
    metadataValue: false, fadeLastTask: false });
  assert.deepEqual(disk.futureOption, legacy.futureOption);
});

test('legacy appearance commands use the serialized settings path and preserve other fields', async () => {
  const plugin = new DecoratorPlugin();
  const original = { ...defaults, displayTaskNumber: 3, enableTaskFade: true,
    highlightFirstTask: false, fadeLastTask: false, unknown: ['retain'] };
  let disk = structuredClone(original);
  plugin.loadData = async () => structuredClone(disk);
  plugin.saveData = async payload => { disk = structuredClone(payload); };
  plugin.reloadTaskMarkerExtension = () => {};
  await plugin.loadSettings();
  await Promise.all([
    plugin.toggleVisualSwitch('highlightFirstTask'),
    plugin.toggleVisualSwitch('fadeLastTask'),
    plugin.toggleVisualSwitch('highlightFirstTask'),
  ]);
  assert.deepEqual(disk, { ...original, fadeLastTask: true });
});


test('command names and status bar labels localize without changing command IDs or setting keys', async () => {
  const oldLanguage = globalThis.testLanguage;
  const oldNotices = globalThis.testRuntimeNotices;
  try {
    for (const locale of ['en','zh','zh-TW','ja','fr']) {
      globalThis.testLanguage = locale;
      globalThis.testRuntimeNotices = [];
      const catalog = catalogs[locale] ?? catalogs.en;
      const want = { commands: [catalog.commandFade,catalog.commandFirst,catalog.commandLast,catalog.commandCompleted,catalog.commandPriority,catalog.commandReveal,catalog.commandScope,catalog.commandLimit],
        status: [catalog.statusReveal,catalog.statusFade], errors: [catalog.fadeSaveFailed,catalog.appearanceSaveFailed] };
      const plugin = new DecoratorPlugin();
      const commands = [];
      const attrs = new Map();
      const item = {
        empty() {}, addClass() {}, addEventListener() {},
        createSpan() {return {addClass() {}};},
        setAttribute(key,value) {attrs.set(key,value);},
      };
      plugin.loadData = async () => ({});
      plugin.saveData = async () => {throw new Error('disk unavailable');};
      plugin.registerEditorExtension = () => {};
      plugin.addStatusBarItem = () => item;
      plugin.addSettingTab = () => {};
      plugin.addCommand = command => commands.push(command);
      await plugin.onload();
      assert.deepEqual(commands.map(c => c.id), ['toggle-task-fade','toggle-highlight-first','toggle-fade-last','sort-list-completed','sort-list-priority','configure-note-reveal','configure-note-scope','configure-note-limit']);
      assert.deepEqual(commands.map(c => c.name), want.commands);
      assert.equal(attrs.get('aria-label'), want.status[0]);
      plugin.settings.enableTaskFade = false;
      plugin.updateStatusBarItem();
      assert.equal(attrs.get('aria-label'), want.status[1]);
      await commands[0].callback();
      await commands[1].callback();
      await commands[2].callback();
      assert.deepEqual(globalThis.testRuntimeNotices,[want.errors[0],want.errors[1],want.errors[1]]);
      plugin.onunload();
    }
  } finally {
    if (oldLanguage === undefined) delete globalThis.testLanguage;
    else globalThis.testLanguage = oldLanguage;
    if (oldNotices === undefined) delete globalThis.testRuntimeNotices;
    else globalThis.testRuntimeNotices = oldNotices;
  }
});

test('loading old explicit property names does not auto-save, and later writes preserve them across restart', async () => {
  const original = { scopeProperty: 'task-focus-scope', limitProperty: 'task_scope', taskScope: 'note',
    displayTaskNumber: 4, unknown: { preserve: true } };
  let disk = structuredClone(original);
  const writes = [];
  const plugin = new DecoratorPlugin();
  plugin.loadData = async () => structuredClone(disk);
  plugin.saveData = async payload => { writes.push(payload); disk = structuredClone(payload); };
  plugin.reloadTaskMarkerExtension = () => {};
  await plugin.loadSettings();
  assert.equal(writes.length, 0);
  assert.equal(plugin.settings.scopeProperty, original.scopeProperty);
  assert.equal(plugin.settings.limitProperty, original.limitProperty);
  await plugin.saveSettings({displayTaskNumber:5});
  assert.equal(writes.length, 1);
  assert.equal(disk.scopeProperty, original.scopeProperty);
  assert.equal(disk.limitProperty, original.limitProperty);
  assert.deepEqual(disk.unknown, original.unknown);
  await assert.rejects(plugin.saveSettings({scopeProperty: 'TASK_SCOPE'}), /duplicate/);
  assert.equal(writes.length, 1);
  const reopened = new DecoratorPlugin();
  reopened.loadData = async () => structuredClone(disk);
  reopened.saveData = async payload => { writes.push(payload); disk = structuredClone(payload); };
  reopened.reloadTaskMarkerExtension = () => {};
  await reopened.loadSettings();
  assert.equal(writes.length, 1);
  assert.equal(reopened.settings.scopeProperty, original.scopeProperty);
  assert.equal(reopened.settings.limitProperty, original.limitProperty);
  await reopened.saveSettings({scopeProperty:'',limitProperty:''});
  assert.equal(disk.scopeProperty, 'task_scope');
  assert.equal(disk.limitProperty, 'task_limit');
  assert.deepEqual(disk.unknown, original.unknown);
});

test('partial historical default collisions neither auto-save nor lose the custom key on unrelated save or restart', async () => {
  for (const [original, scopeProperty, limitProperty] of [
    [{scopeProperty:'task_limit'},'task_limit','task-focus-limit'],
    [{scopeProperty:'TASK_LIMIT',limitProperty:' '},'TASK_LIMIT','task-focus-limit'],
    [{limitProperty:'task_scope'},'task-focus-scope','task_scope'],
    [{scopeProperty:' ',limitProperty:'TASK_SCOPE'},'task-focus-scope','TASK_SCOPE'],
  ]) {
    let disk = {...original, unknown: {keep: true}};
    const writes = [];
    const makePlugin = () => {
      const plugin = new DecoratorPlugin();
      plugin.loadData = async () => structuredClone(disk);
      plugin.saveData = async payload => {writes.push(payload); disk = structuredClone(payload);};
      plugin.reloadTaskMarkerExtension = () => {};
      return plugin;
    };
    const plugin = makePlugin();
    await plugin.loadSettings();
    assert.equal(writes.length,0);
    assert.deepEqual(disk,{...original,unknown:{keep:true}});
    assert.equal(plugin.settings.scopeProperty,scopeProperty);
    assert.equal(plugin.settings.limitProperty,limitProperty);
    await plugin.saveSettings({displayTaskNumber:7});
    assert.equal(writes.length,1);
    assert.equal(disk.scopeProperty,scopeProperty);
    assert.equal(disk.limitProperty,limitProperty);
    assert.deepEqual(disk.unknown,{keep:true});
    const reopened = makePlugin();
    await reopened.loadSettings();
    assert.equal(writes.length,1);
    assert.equal(reopened.settings.scopeProperty,scopeProperty);
    assert.equal(reopened.settings.limitProperty,limitProperty);
    assert.equal(reopened.settings.displayTaskNumber,7);
    await assert.rejects(reopened.saveSettings({scopeProperty:limitProperty.toUpperCase()}),/duplicate/);
    assert.equal(writes.length,1,'explicit duplicate Apply remains rejected');
  }
});


test('visibility-only writes persist and survive restart without editor reconfigure; appearance writes still refresh', async () => {
  let disk = { ...defaults, displayTaskNumber:3, enableTaskFade:true, scopeProperty:'mine', limitProperty:'limit',
    metadataProperty:'custom-reveal', unknown:{keep:true} };
  const plugin = new DecoratorPlugin(); let reloads=0, status=0, sync=0;
  plugin.loadData = async () => structuredClone(disk);
  plugin.saveData = async payload => {disk=structuredClone(payload);};
  plugin.reloadTaskMarkerExtension = () => {reloads++;};
  plugin.updateStatusBarItem = () => {status++;};
  plugin.settingsTab = {refreshCommittedSettings(){sync++;}};
  await plugin.loadSettings();
  await plugin.saveSettings({showCustomNoteProperties:true});
  assert.equal(disk.showCustomNoteProperties,true); assert.equal(reloads,0); assert.equal(status,0);assert.equal(sync,1);
  assert.equal(plugin.sharedSettings.current.showCustomNoteProperties,true);
  assert.equal(disk.scopeProperty,'mine');assert.equal(disk.metadataProperty,'custom-reveal');
  plugin.saveData=async ()=>{throw Error('disk full')};
  await assert.rejects(plugin.saveSettings({showCustomNoteProperties:false}), /disk full/);
  assert.equal(plugin.settings.showCustomNoteProperties,true); assert.equal(reloads,0);assert.equal(disk.showCustomNoteProperties,true);
  plugin.saveData=async payload=>{disk=structuredClone(payload);};
  await plugin.saveSettings({firstTaskTextColorEnabled:true,firstTaskTextColor:'#AABBCC',firstTaskBold:true});
  assert.equal(reloads,1);assert.equal(disk.firstTaskTextColor,'#aabbcc');assert.equal(disk.firstTaskBold,true);
  const reopened=new DecoratorPlugin();reopened.loadData=async ()=>structuredClone(disk);await reopened.loadSettings();
  assert.equal(reopened.settings.showCustomNoteProperties,true);
  assert.equal(reopened.settings.firstTaskTextColor,'#aabbcc');assert.equal(reopened.settings.firstTaskBold,true);
  assert.equal(reopened.settings.scopeProperty,'mine');assert.deepEqual(disk.unknown,{keep:true});
});
