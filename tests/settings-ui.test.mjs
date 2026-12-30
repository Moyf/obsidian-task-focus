import assert from 'node:assert/strict';
import nodeTest from 'node:test';
import { build } from 'esbuild';

// Bundle the real settings tab with a tiny mocked Obsidian host. No vault,
// installed plugin, browser API or external service is used by this test.
async function loadHost(mode) {
const version = mode === 'modern' ? '1.13.0' : mode === 'legacy' ? '0.15.0' : mode;
const hasPickerFactory = mode !== 'legacy';
const hasPickerValue = !['legacy', '0.16.0'].includes(mode);
const hasTooltip = ['1.1.0', 'modern'].includes(mode);
const { outputFiles } = await build({
	stdin: { contents: 'export * from "./src/settings.ts"; export { catalogs } from "./src/i18n/index.ts"; export { Setting as FixtureSetting } from "obsidian";', resolveDir: process.cwd() },
	bundle: true,
	write: false,
	format: 'esm',
	platform: 'node',
	plugins: [{
		name: 'obsidian-settings-fixture',
		setup(builder) {
			builder.onResolve({ filter: /^obsidian$/ }, () => ({ path: 'obsidian', namespace: 'fixture' }));
			builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
				contents: `
					class Element extends EventTarget {
						value = ''; attributes = new Map(); children = []; hidden = false; disabled = false; textContent = ''; style = {};
						ownerDocument = { defaultView: null };
						classes = new Set(); classList = { add: name => this.classes.add(name), contains: name => this.classes.has(name), toggle: (name, flag) => { if (flag) this.classes.add(name); else this.classes.delete(name); } };
						createSpan() { return this.createDiv(); } createDiv() { const child = new Element(); this.children.push(child); return child; }
						setAttribute(name, value) { this.attributes.set(name, value); }
						empty() { this.children = []; }
					}
					export class PluginSettingTab { constructor(app) { this.containerEl = app.containerEl; } }
					export function requireApiVersion(required) {
						const current = '${version}'.split('.').map(Number);
						const target = required.split('.').map(Number);
						for (let i = 0; i < 3; i++) { if (current[i] !== target[i]) return current[i] > target[i]; }
						return true;
					}
					export class Notice { constructor(message) { globalThis.testNotices.push(message); } }
					export class Setting {
						constructor(container) { container.children.push(this); this.controlEl = new Element(); this.nameEl = new Element(); this.descEl = new Element(); this.settingEl = new Element(); }
						setHeading() { this.heading = true; return this; }
						setName(name) { this.name = name; return this; }
						setDesc(desc) { this.desc = desc; return this; }
						addSlider(callback) {
							this.slider = {sliderEl:new Element(),setLimits(){return this;},setValue(value){this.value=value;return this;},onChange(fn){this.change=fn;}};
							callback(this.slider); return this;
						}
						addToggle(callback) {
							this.toggle = {
								setValue(value) { this.value = value; return this; },
								onChange(callback) { this.change = callback; return this; },
							};
							callback(this.toggle); return this;
						}
						addDropdown(callback) {
							this.dropdown = {
								options: [],
								addOption(value, label) { this.options.push([value, label]); return this; },
								setValue(value) { this.value = value; return this; },
								onChange(callback) { this.change = callback; return this; },
							};
							callback(this.dropdown); return this;
						}
						addExtraButton(callback) {
							this.button = { extraSettingsEl: new Element(), setIcon(icon){this.icon=icon;return this;}, ${hasTooltip ? 'setTooltip(label){this.label=label;return this;},' : ''} onClick(fn){this.click=fn;} };
							callback(this.button); return this;
						}
						addButton(callback) {
							this.button = {
								buttonEl: new Element(),
								setButtonText(label) { this.label = label; return this; },
								${mode === 'modern' ? 'setDisabled(value) { this.buttonEl.disabled = value; return this; },' : ''}
								onClick(callback) { this.click = callback; return this; },
							};
							callback(this.button); return this;
						}
						${hasPickerFactory ? `addColorPicker(callback) {
							this.picker = ${hasPickerValue ? '{ setValue(value) { this.value = value; return this; }, onChange(callback) { this.change = callback; return this; } }' : '{}'};
							callback(this.picker); return this;
						}` : ''}
						addText(callback) {
							this.input = new Element();
							const text = {
								inputEl: this.input,
								setPlaceholder(value) { this.inputEl.placeholder = value; return this; },
								setValue(value) { this.inputEl.value = value; return this; },
							};
							callback(text); return this;
						}
					}
					${mode === 'modern' ? `export function getLanguage() { return globalThis.testLanguage; } export class SettingGroup {
						constructor(container) { this.group = true; this.children = []; container.children.push(this); this.classes = new Set(); this.classList = {toggle: (name, flag) => { if (flag) this.classes.add(name); else this.classes.delete(name); }, contains: name => this.classes.has(name)}; }
						querySelector(selector) { return this.children.find(row => selector === '.setting-item[hidden]' ? row.settingEl.hidden : !row.settingEl.hidden && !row.heading) ?? null; }
						setHeading(heading) { this.heading = heading; return this; }
						addSetting(callback) { callback(new Setting(this)); return this; }
					}` : ''}
				`,
			}));
		},
	}],
});
return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
}

function rows(container) {
	return container.children.flatMap(row => row.group || row.wrapper ? rows(row) : row.heading ? [] : [row]);
}
function findRow(container, name) { return rows(container).find(row => row.name === name); }

for (const mode of ['modern', 'legacy', '0.16.0', '1.0.0', '1.1.0']) {
const supportsPicker = ['modern','1.0.0','1.1.0'].includes(mode);
const supportsTooltip = ['modern','1.1.0'].includes(mode);
const { DecorationSettingTab, normalizeSettings, DEFAULT_SETTINGS, catalogs, FixtureSetting } = await loadHost(mode);
const test = (name, fn) => nodeTest(name + ' (' + mode + ')', fn);

function fixture(initial = {}) {
	globalThis.testNotices = [];
	const containerEl = { addClass() {}, children: [], empty() { this.children = []; }, createDiv() { const wrapper = {wrapper:true, children:[], hidden:false, style:{}}; this.children.push(wrapper); return wrapper; }, querySelectorAll() { return this.children.flatMap(row => row.group ? [row] : row.wrapper ? row.children.filter(child => child.group) : []); } };
	const plugin = {
		settings: {...DEFAULT_SETTINGS, ...initial},
		saves: [],
		reloads: 0,
		async saveSettings(patch) {
			const next = { ...this.settings, ...patch };
			if (JSON.stringify(next) === JSON.stringify(this.settings)) return;
			this.settings = next; this.saves.push({ ...this.settings }); this.reloads++;
			this.tab.refreshCommittedSettings();
		},
		reloadTaskMarkerExtension() { this.reloads++; },
	};
	const tab = new DecorationSettingTab({ containerEl }, plugin);
	plugin.tab = tab;
	tab.display();
	const all = rows(containerEl);
	const count = all[0], fade = all[4];
	return { plugin, tab, containerEl, fade, count, input: count.input, feedback: count.descEl.children[0] };
}
function type(input, value) {
	input.value = value;
	input.dispatchEvent(new Event('input'));
}
function enter(input, isComposing = false) {
	const event = new Event('keydown', { cancelable: true });
	Object.defineProperties(event, { key: { value: 'Enter' }, isComposing: { value: isComposing } });
	input.dispatchEvent(event);
	return event;
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('count draft stays unapplied while typing, Enter/blur commits once', async () => {
	const { plugin, input, feedback, count } = fixture();
	assert.equal(count.name, 'Tasks to focus on');
	assert.equal(input.inputMode, 'numeric');
	type(input, '1');
	type(input, '12');
	assert.equal(plugin.settings.displayTaskNumber, 3);
	assert.equal(plugin.saves.length, 0);
	assert.equal(feedback.hidden, true);
	assert.equal(enter(input).defaultPrevented, true);
	input.dispatchEvent(new Event('blur'));
	await settle();
	assert.equal(plugin.settings.displayTaskNumber, 12);
	assert.equal(plugin.saves.length, 1);
	assert.equal(plugin.reloads, 1);
	type(input, '00012');
	input.dispatchEvent(new Event('blur'));
	assert.equal(input.value, '12');
	assert.equal(plugin.saves.length, 1);
});

test('invalid or partial input never saves, reports actual previous value, valid blur recovers', async () => {
	const { plugin, input, feedback } = fixture();
	for (const invalid of ['', 'abc', '3abc', '2.7', '0', '-3', '1e2', '9007199254740992']) {
		type(input, invalid);
		enter(input);
		input.dispatchEvent(new Event('blur'));
		assert.equal(input.attributes.get('aria-invalid'), 'true');
		assert.match(feedback.textContent, /Still using 3/);
		assert.equal(feedback.hidden, false);
		assert.equal(plugin.settings.displayTaskNumber, 3);
		assert.equal(plugin.saves.length, 0);
	}
	type(input, ' 5 ');
	assert.equal(input.attributes.get('aria-invalid'), 'false');
	assert.equal(feedback.hidden, true);
	input.dispatchEvent(new Event('blur'));
	await settle();
	assert.equal(input.value, '5');
	assert.equal(plugin.settings.displayTaskNumber, 5);
	assert.equal(plugin.saves.length, 1);
});

test('IME Enter does not commit; mobile-friendly blur commits without keyboard', async () => {
	const { plugin, input } = fixture();
	type(input, '9');
	assert.equal(enter(input, true).defaultPrevented, false);
	assert.equal(plugin.saves.length, 0);
	input.dispatchEvent(new Event('blur'));
	await settle();
	assert.equal(plugin.saves.length, 1);
	assert.equal(plugin.settings.displayTaskNumber, 9);
});

test('toggle retains task count and triggers save/refresh', async () => {
	const { plugin, fade } = fixture();
	await fade.toggle.change(false);
	assert.deepEqual(plugin.settings, { ...DEFAULT_SETTINGS, enableTaskFade: false });
	assert.equal(plugin.saves.length, 1);
	assert.equal(plugin.reloads, 1);
});

test('safe persisted settings preserve legitimate values and repair malformed ones', () => {
	assert.deepEqual(normalizeSettings(null), { ...DEFAULT_SETTINGS });
	assert.deepEqual(normalizeSettings({ displayTaskNumber: Number.MAX_SAFE_INTEGER, enableTaskFade: false }),
		{ ...DEFAULT_SETTINGS, displayTaskNumber: Number.MAX_SAFE_INTEGER, enableTaskFade: false });
	for (const invalid of [undefined, null, '4', 0, -1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
		assert.deepEqual(normalizeSettings({ displayTaskNumber: invalid, enableTaskFade: 'false' }),
			{ ...DEFAULT_SETTINGS });
	}
});

test('save rejection surfaces feedback rather than rejecting from the UI', async () => {
	const { plugin, input, fade, feedback } = fixture();
	plugin.saveSettings = async () => { throw new Error('test disk unavailable'); };
	type(input, '10');
	input.dispatchEvent(new Event('blur'));
	await settle();
	await fade.toggle.change(false);
	assert.deepEqual(globalThis.testNotices, ['Could not save the task limit.', 'Could not save the task blur setting.']);
	assert.equal(plugin.reloads, 0);
	assert.equal(feedback.hidden, false);
	assert.match(feedback.textContent, /retry/);
	assert.equal(input.value, '10');
	assert.equal(plugin.settings.displayTaskNumber, 3);
	assert.equal(plugin.settings.enableTaskFade, true);
	assert.equal(fade.toggle.value, true);
	plugin.saveSettings = async patch => { plugin.settings = { ...plugin.settings, ...patch }; plugin.saves.push({ ...plugin.settings }); plugin.reloads++; };
	enter(input);
	input.dispatchEvent(new Event('blur'));
	await settle();
	assert.equal(plugin.saves.length, 1);
	assert.equal(plugin.reloads, 1);
	assert.equal(feedback.hidden, true);
});


test('reopened controls reflect late committed values but do not overwrite a new draft', async () => {
	const { plugin, tab, containerEl, input } = fixture();
	let complete;
	plugin.saveSettings = patch => new Promise(resolve => {
		complete = () => {
			plugin.settings = { ...plugin.settings, ...patch };
			tab.refreshCommittedSettings();
			resolve();
		};
	});
	type(input, '10');
	enter(input);
	tab.hide();
	tab.display();
	const reopened = findRow(containerEl, 'Tasks to focus on').input;
	assert.equal(reopened.value, '3');
	complete();
	await settle();
	assert.equal(reopened.value, '10');
	type(reopened, '12');
	plugin.settings = { ...plugin.settings, displayTaskNumber: 11, enableTaskFade: false };
	tab.refreshCommittedSettings();
	assert.equal(reopened.value, '12');
	assert.equal(findRow(containerEl, 'Blur tasks beyond the limit').toggle.value, false);
});

test('scope control and custom property pair validate without committing invalid drafts', async () => {
  const { plugin, containerEl } = fixture({showCustomNoteProperties:true});
  const [scope, scopeKey, limitKey, apply] = ['Task focus scope', 'Scope property name', 'Limit property name', 'Save property names'].map(name => findRow(containerEl, name));
  await scope.dropdown.change('note');
  assert.equal(plugin.settings.taskScope, 'note');
  type(scopeKey.input, 'my-scope');
  type(limitKey.input, 'MY-SCOPE');
  assert.equal(scopeKey.input.attributes.get('aria-invalid'), 'true');
  assert.match(apply.descEl.children[0].textContent, /Previous names/);
  await apply.button.click();
  assert.equal(plugin.saves.length, 1);
  type(limitKey.input, '任务数');
  await apply.button.click();
  assert.equal(plugin.settings.scopeProperty, 'my-scope');
  assert.equal(plugin.settings.limitProperty, '任务数');
  assert.equal(plugin.saves.length, 2);
  type(scopeKey.input, '');
  type(limitKey.input, '');
  await apply.button.click();
  assert.equal(plugin.settings.scopeProperty, DEFAULT_SETTINGS.scopeProperty);
  assert.equal(plugin.settings.limitProperty, DEFAULT_SETTINGS.limitProperty);
  assert.equal(plugin.saves.length, 3);
});

test('invalid stored property names repair only property pair, and a failed draft remains unapplied', async () => {
  assert.deepEqual(normalizeSettings({
    taskScope:'note', displayTaskNumber:7, enableTaskFade:false,
    scopeProperty:' same ', limitProperty:'SAME',
  }), {...DEFAULT_SETTINGS, taskScope:'note', displayTaskNumber:7, enableTaskFade:false});
  assert.deepEqual(normalizeSettings({
    scopeProperty:' focus mode ', limitProperty:'任务数',
  }), {...DEFAULT_SETTINGS, scopeProperty:'focus mode', limitProperty:'任务数'});
  const { plugin, containerEl } = fixture({showCustomNoteProperties:true});
  const [scope, scopeKey, limitKey, apply] = ['Task focus scope', 'Scope property name', 'Limit property name', 'Save property names'].map(name => findRow(containerEl, name));
  plugin.saveSettings = async () => {throw new Error('disk unavailable');};
  type(scopeKey.input,'name: invalid');
  assert.equal(scopeKey.input.attributes.get('aria-invalid'),'true');
  type(scopeKey.input,'my-scope');
  type(limitKey.input,'my-limit');
  await apply.button.click();
  assert.equal(plugin.settings.scopeProperty, DEFAULT_SETTINGS.scopeProperty);
  assert.equal(scopeKey.input.value, 'my-scope');
  assert.match(apply.descEl.children[0].textContent,/retry/);
  await scope.dropdown.change('note');
  assert.equal(scope.dropdown.value, 'heading');
  assert.deepEqual(globalThis.testNotices,['Could not save property names.','Could not save the task scope.']);
});


test('legacy controls preserve existing preferences and save reveal name/value atomically', async () => {
  const { plugin, containerEl, tab } = fixture({showCustomNoteProperties:true});
  plugin.settings = {...plugin.settings, highlightFirstTask: false, fadeLastTask: true,
    metadataProperty: 'custom reveal', metadataValue: 3};
  tab.refreshCommittedSettings();
  const find = name => findRow(containerEl, name);
  const first = find('Emphasize first task'), last = find('Fade last focused task');
  const key = find('Reveal all property name'), value = find('Reveal all property value'), apply = find('Save reveal settings');
  assert.equal(first.toggle.value, false);
  assert.equal(last.toggle.value, true);
  assert.equal(key.input.value, 'custom reveal');
  assert.equal(value.input.value, '3');
  await first.toggle.change(true);
  await last.toggle.change(false);
  assert.equal(plugin.settings.highlightFirstTask, true);
  assert.equal(plugin.settings.fadeLastTask, false);
  type(key.input, 'review tags');
  assert.equal(plugin.settings.metadataProperty, 'custom reveal');
  await apply.button.click();
  assert.equal(plugin.settings.metadataProperty, 'review tags');
  assert.equal(plugin.settings.metadataValue, 3, 'unchanged stored value retains primitive type');
  type(value.input, 'false');
  await apply.button.click();
  assert.equal(plugin.settings.metadataValue, false);
  type(key.input, '');
  type(value.input, '');
  await apply.button.click();
  assert.equal(plugin.settings.metadataProperty, DEFAULT_SETTINGS.metadataProperty);
  assert.equal(plugin.settings.metadataValue, true);
});

test('legacy control failure keeps reveal draft retryable, switches revert, unrelated controls remain usable', async () => {
  const { plugin, containerEl } = fixture({showCustomNoteProperties:true});
  const find = name => findRow(containerEl, name);
  const first = find('Emphasize first task'), key = find('Reveal all property name'), value = find('Reveal all property value'), apply = find('Save reveal settings');
  const save = plugin.saveSettings.bind(plugin);
  plugin.saveSettings = async () => { throw new Error('disk unavailable'); };
  await first.toggle.change(false);
  assert.equal(first.toggle.value, true);
  type(key.input, 'review tags');
  type(value.input, 'review');
  await apply.button.click();
  assert.equal(plugin.settings.metadataProperty, 'reveal_tasks');
  assert.equal(key.input.value, 'review tags');
  assert.equal(value.input.value, 'review');
  assert.match(apply.descEl.children[0].textContent, /retry/);
  plugin.saveSettings = save;
  await apply.button.click();
  assert.equal(plugin.settings.metadataProperty, 'review tags');
  assert.equal(plugin.settings.metadataValue, 'review');
  assert.equal(apply.descEl.children[0].hidden, true);
});

test('property apply disables its native button while saving and restores on failure or success', async () => {
  const { plugin, containerEl } = fixture({showCustomNoteProperties:true});
  const find = name => findRow(containerEl, name);
  for (const [rowName, keyName, settingKey] of [
    ['Save property names', 'Scope property name', 'scopeProperty'],
    ['Save reveal settings', 'Reveal all property name', 'metadataProperty'],
  ]) {
    const apply = find(rowName), key = find(keyName);
    const original = plugin.settings[settingKey];
    const save = plugin.saveSettings.bind(plugin);
    let settleSave;
    let calls = 0;
    plugin.saveSettings = () => { calls++; return new Promise((resolve, reject) => { settleSave = reject; }); };
    type(key.input, 'changed_property');
    const pending = apply.button.click();
    assert.equal(apply.button.buttonEl.disabled, true);
    await apply.button.click();
    assert.equal(calls, 1);
    settleSave(new Error('disk unavailable'));
    await pending;
    assert.equal(apply.button.buttonEl.disabled, false);
    assert.equal(plugin.settings[settingKey], original);
    assert.equal(key.input.value, 'changed_property');
    plugin.saveSettings = save;
    await apply.button.click();
    assert.equal(apply.button.buttonEl.disabled, false);
    assert.equal(plugin.settings[settingKey], 'changed_property');
  }
});

test('native sections or accessible legacy headings group every control exactly once', () => {
  const { containerEl, tab } = fixture();
  const expected = [
    [undefined, ['Tasks to focus on', 'Task focus scope', 'Emphasize first task', 'Fade last focused task', 'Blur tasks beyond the limit']],
    ['Custom styles', [
      'Use text color', 'First task text color', 'Use background color', 'First task background color',
      'Background opacity', 'Bold first task', 'Last focused task opacity', 'Blurred task opacity']],
    ['Note properties', ['Customize note properties']],
    ['Reveal all task properties', ['Reveal all property name', 'Reveal all property value', 'Save reveal settings']],
    ['Task settings properties', ['Scope property name', 'Limit property name', 'Save property names']],
  ];
  function verify() {
    if (mode === 'modern') {
      assert.equal(containerEl.children.length, 4);
      const groups = [...containerEl.children.slice(0,3), ...containerEl.children[3].children];
      assert.ok(groups.every(group => group.group));
      assert.deepEqual(groups.map(group => [group.heading, group.children.map(row => row.name)]), expected);
    } else {
      assert.equal(containerEl.children.length, 17);
      const sections = [[undefined, []]];
      const flat = containerEl.children.flatMap(row => row.wrapper ? row.children : [row]);
      for (const row of flat) {
        if (row.heading) {
          assert.equal(row.nameEl.attributes.get('role'), 'heading');
          assert.equal(row.nameEl.attributes.get('aria-level'), '2');
          sections.push([row.name, []]);
        } else {
          sections.at(-1)[1].push(row.name);
        }
      }
      assert.deepEqual(sections, expected);
    }
    assert.equal(rows(containerEl).length, 20);
    assert.equal(findRow(containerEl, 'Save property names').button.buttonEl.attributes.get('aria-label'),
      'Apply scope and limit property names');
    assert.equal(findRow(containerEl, 'Save reveal settings').button.buttonEl.attributes.get('aria-label'),
      'Apply reveal all property settings');
  }
  verify();
  tab.hide();
  tab.display();
  verify();
  tab.display();
  verify();
});

test('visible strings follow host locale, and localized edits retain literal keys and values', async () => {
  // Keep localization text in catalogs only; verify each rendered row uses its
  // own semantic key, independent of a particular translation's wording.
  const groupKeys = [
    [undefined, ['countName','scopeName','firstName','lastName','fadeName']],
    ['stylesGroup',['firstTextColorName','firstTextColorPicker','firstBackgroundName','firstBackgroundPicker','backgroundOpacity','firstBoldName','lastTaskOpacity','fadeOpacity']],
    ['noteGroup',['customPropertiesName']],
    ['revealGroup', ['revealPropertyName','revealValueName','saveRevealName']],
    ['propertiesGroup', ['scopePropertyName','limitPropertyName','savePropertyNamesName']],
  ];
  const descKeys = ['countDesc','scopeDesc','firstDesc','lastDesc','fadeDesc','firstTextColorDesc','colorDefault','firstBackgroundDesc','colorDefault',undefined,undefined,undefined,undefined,'customPropertiesDesc',
    'revealPropertyDesc','revealValueDesc','saveRevealDesc',
    'scopePropertyDesc','limitPropertyDesc','savePropertyNamesDesc'];
  const oldLanguage = globalThis.testLanguage;
  try {
    for (const language of ['zh', 'zh-TW', 'ja', 'en', 'de', 'zh-CN']) {
      globalThis.testLanguage = language;
      const locale = mode !== 'modern' ? 'en' : language === 'zh-CN' ? 'zh' : language === 'de' ? 'en' : language;
      const catalog = catalogs[locale];
      const want = {
        groups: groupKeys.map(([heading, rowKeys]) => [heading === undefined ? undefined : catalog[heading], rowKeys.map(key => catalog[key])]),
        desc: descKeys.map(key => key === undefined ? undefined : catalog[key]),
        options: [['heading', catalog.scopeHeading], ['note', catalog.scopeNote]],
        apply: catalog.apply, propAria: catalog.propertyNamesApplyAria, revealAria: catalog.revealApplyAria,
        countInvalid: catalog.countInvalid.replace('{count}', '3'),
        propInvalid: catalog.propertyNamesInvalid, countNotice: catalog.countSaveFailed,
        firstNotice: catalog.firstSaveFailed, lastNotice: catalog.lastSaveFailed, propNotice: catalog.propertyNamesSaveFailed,
        propRetry: catalog.propertyNamesRetry, revealNotice: catalog.revealSaveFailed, revealRetry: catalog.revealRetry,
        scopeNotice: catalog.scopeSaveFailed, fadeNotice: catalog.fadeSaveFailed,
      };
      const { plugin, containerEl, input, feedback } = fixture({showCustomNoteProperties:true});
      const names = want.groups.flatMap(group => group[1]);
      const all = rows(containerEl);
      assert.deepEqual(all.map(row => row.name), names);
      assert.deepEqual(all.map(row => row.desc), want.desc);
      const flat = containerEl.children.flatMap(row => row.wrapper ? row.children : [row]);
      assert.deepEqual(flat.filter(row => mode === 'modern' ? row.group : row.heading)
        .map(row => mode === 'modern' ? row.heading : row.name), want.groups.slice(mode === 'modern' ? 0 : 1).map(group => group[0]));
      const [count, scope, first, last, fade, , , , , , , , , , revealKey, revealValue, revealApply, scopeKey, limitKey, propApply] = all;
      assert.deepEqual(scope.dropdown.options, want.options);
      assert.equal(input.attributes.get('aria-label'), count.name);
      for (const row of [scopeKey, limitKey, revealKey, revealValue]) assert.equal(row.input.attributes.get('aria-label'), row.name);
      assert.equal(propApply.button.label, want.apply);
      assert.equal(revealApply.button.label, want.apply);
      assert.equal(propApply.button.buttonEl.attributes.get('aria-label'), want.propAria);
      assert.equal(revealApply.button.buttonEl.attributes.get('aria-label'), want.revealAria);
      assert.deepEqual([scopeKey,limitKey,revealKey,revealValue].map(row => row.input.placeholder),
        ['task_scope','task_limit','reveal_tasks','true']);
      type(input, '0');
      assert.equal(feedback.textContent, want.countInvalid);
      type(scopeKey.input, 'same');
      type(limitKey.input, 'same');
      assert.equal(propApply.descEl.children[0].textContent, want.propInvalid);
      assert.equal(plugin.saves.length, 0);
      // Exercise change/failure notices after locale selection; the UI remains editable.
      const save = plugin.saveSettings.bind(plugin);
      plugin.saveSettings = async () => { throw new Error('disk unavailable'); };
      type(input, '7'); enter(input); await settle();
      await first.toggle.change(false);
      await last.toggle.change(false);
      await scope.dropdown.change('note');
      await fade.toggle.change(false);
      type(scopeKey.input, 'custom-scope');
      type(limitKey.input, 'custom-limit');
      await propApply.button.click();
      assert.equal(propApply.descEl.children[0].textContent, want.propRetry);
      type(revealKey.input, 'custom-reveal');
      type(revealValue.input, 'false');
      await revealApply.button.click();
      assert.equal(revealApply.descEl.children[0].textContent, want.revealRetry);
      assert.deepEqual(globalThis.testNotices,[want.countNotice,want.firstNotice,want.lastNotice,want.scopeNotice,want.fadeNotice,want.propNotice,want.revealNotice]);
      plugin.saveSettings = save;
      enter(input); await settle();
      await scope.dropdown.change('note');
      await propApply.button.click();
      await revealApply.button.click();
      assert.equal(plugin.settings.displayTaskNumber, 7);
      assert.equal(plugin.settings.taskScope, 'note');
      assert.equal(plugin.settings.scopeProperty, 'custom-scope');
      assert.equal(plugin.settings.limitProperty, 'custom-limit');
      assert.equal(plugin.settings.metadataProperty, 'custom-reveal');
      assert.equal(plugin.settings.metadataValue, false);
      assert.equal(Object.hasOwn(plugin.settings, 'language'), false);
    }
  } finally {
    if (oldLanguage === undefined) delete globalThis.testLanguage;
    else globalThis.testLanguage = oldLanguage;
  }
});


test('searchable pages follow the switches and keep the count compact and numeric', () => {
  const {tab, plugin, input} = fixture();
  assert.equal(input.type, 'number');
  assert.equal(input.min, '1');
  assert.equal(input.step, '1');
  assert.equal(tab.icon, 'list-checks');
  const [main, styles, notes] = tab.getSettingDefinitions();
  assert.deepEqual(main.items.map(item => item.name), ['Tasks to focus on', 'Task focus scope',
    'Emphasize first task', 'Fade last focused task', 'Blur tasks beyond the limit']);
  const [first, dim] = styles.items;
  const properties = notes.items[1];
  assert.deepEqual([first, dim, properties].map(item => item.type), ['page', 'page', 'page']);
  assert.equal(properties.visible(), false);
  plugin.settings.showCustomNoteProperties = true;
  assert.equal(properties.visible(), true);
  assert.deepEqual(properties.items[1].items[0].aliases, ['task_scope']);
  plugin.settings.highlightFirstTask = false;
  plugin.settings.enableTaskFade = false;
  assert.equal(first.visible(), false);
  assert.equal(dim.visible(), true);
  assert.deepEqual(dim.items[0].items.filter(item => item.visible()).map(item => item.name), ['Last focused task opacity']);
  plugin.settings.fadeLastTask = false;
  assert.equal(dim.visible(), false);
  assert.equal(styles.visible(), false);
  assert.equal(first.items[0].visible(), false);
  assert.equal(dim.items[0].visible(), false);
  plugin.settings.highlightFirstTask = true;
  assert.equal(styles.visible(), true);
  assert.equal(first.items[0].visible(), true);
  plugin.settings.showCustomNoteProperties = false;
  assert.equal(properties.items[0].visible(), false);
  assert.equal(properties.items[1].visible(), false);
});

test('custom note control visibility is default off, persists across reopen, and failed save does not expose or lose controls', async () => {
  const { plugin, tab, containerEl } = fixture();
  const find = name => findRow(containerEl, name);
  const wrapper = () => containerEl.children.find(row => row.wrapper);
  assert.equal(plugin.settings.showCustomNoteProperties, false);
  assert.equal(wrapper().hidden, true);
  assert.equal(wrapper().style.display, 'none');
  const realSave = plugin.saveSettings.bind(plugin);
  plugin.saveSettings = async () => { throw new Error('disk unavailable'); };
  await find('Customize note properties').toggle.change(true);
  assert.equal(wrapper().hidden, true);
  assert.equal(find('Customize note properties').toggle.value, false);
  assert.deepEqual(globalThis.testNotices, [catalogs.en.customPropertiesSaveFailed]);
  plugin.saveSettings = realSave;
  await find('Customize note properties').toggle.change(true);
  assert.equal(wrapper().hidden, false);
  assert.equal(wrapper().style.display, '');
  type(find('Scope property name').input, 'my_scope');
  await find('Save property names').button.click();
  await find('Customize note properties').toggle.change(false);
  assert.equal(wrapper().hidden, true);
  assert.equal(plugin.settings.scopeProperty, 'my_scope');
  tab.hide(); tab.display();
  assert.equal(wrapper().hidden, true);
  assert.equal(find('Scope property name').input.value, 'my_scope');
  await find('Customize note properties').toggle.change(true);
  tab.hide(); tab.display();
  assert.equal(wrapper().hidden, false);
  assert.equal(find('Customize note properties').toggle.value, true);
});

test('layout markers belong to created controls, and legacy native group hides and reappears exactly', async () => {
  const { plugin, tab, containerEl } = fixture({showCustomNoteProperties:true});
  const find = name => findRow(containerEl, name);
  const check = (name, kind) => {
    assert.ok(find(name).settingEl.classList.contains('task-focus-row-' + kind), name);
    assert.ok(find(name).controlEl.classList.contains('task-focus-control-' + kind), name);
  };
  check('Tasks to focus on', 'compact'); check('Task focus scope', 'compact');
  assert.equal(find('Tasks to focus on').settingEl.classList.contains('task-focus-row-text'), false);
  for (const name of ['First task text color','First task background color','Scope property name','Limit property name','Reveal all property name','Reveal all property value']) check(name,'text');
  for (const name of ['Background opacity','Last focused task opacity','Blurred task opacity']) check(name,'range');
  assert.equal(find('First task background color').controlEl.classList.contains('task-focus-control-color'), supportsPicker);
  if (mode === 'modern') {
    const group = () => containerEl.children.find(row => row.heading === catalogs.en.stylesGroup);
    assert.equal(group().classList.contains('task-focus-empty-group'), false);
    for (const name of ['Emphasize first task', 'Fade last focused task', 'Blur tasks beyond the limit']) await find(name).toggle.change(false);
    assert.equal(group().classList.contains('task-focus-empty-group'), true);
    await find('Fade last focused task').toggle.change(true);
    assert.equal(group().classList.contains('task-focus-empty-group'), false);
    tab.hide(); tab.display();
    assert.equal(group().classList.contains('task-focus-empty-group'), false);
  }
});

test('declarative controls remain isolated across rendered setting groups and dispose on close', async () => {
  const { plugin, tab } = fixture({showCustomNoteProperties:true});
  const [main,, notes] = tab.getSettingDefinitions();
  const create = () => new FixtureSetting({children:[]});
  const count = create();
  const disposeCount = main.items[0].render(count, {});
  assert.ok(count.controlEl.classList.contains('task-focus-control-compact'));
  const group = notes.items[1].items[1];
  const a = [], b = [], cleanA = [], cleanB = [];
  const parentA = {}, parentB = {};
  for (const definition of group.items) {
    const left = create(), right = create(); a.push(left); b.push(right);
    cleanA.push(definition.render(left,parentA)); cleanB.push(definition.render(right,parentB));
  }
  for (const row of [a[0],a[1],b[0],b[1]]) assert.ok(row.controlEl.classList.contains('task-focus-control-text'));
  type(a[0].input, 'local_scope');
  await a[2].button.click();
  assert.equal(plugin.settings.scopeProperty, 'local_scope');
  assert.equal(b[0].input.value, 'local_scope');
  cleanA.forEach(fn => fn()); disposeCount();
  await plugin.saveSettings({scopeProperty:'external_scope',displayTaskNumber:7});
  assert.equal(a[0].input.value, 'local_scope');
  assert.equal(count.input.value, '3');
  assert.equal(b[0].input.value, 'external_scope');
  cleanB.forEach(fn => fn());
});

test('first-task optional colors and style controls follow committed emphasis, reset to default, and retain settings', async () => {
  const { plugin, tab, containerEl } = fixture();
  const find = name => findRow(containerEl, name);
  const hidden = name => find(name).settingEl.hidden;
  assert.equal(hidden('Use text color'), false);
  assert.equal(hidden('First task text color'), true);
  assert.equal(hidden('First task background color'), false);
  assert.equal(find('Use text color').toggle.value, false);
  assert.equal(find('Use background color').toggle.value, true);
  assert.equal(find('Bold first task').toggle.value, false);
  assert.equal(find('First task background color').desc, catalogs.en.colorDefault);
  await find('Use text color').toggle.change(true);
  assert.equal(hidden('First task text color'), false);
  const textRow = find('First task text color');
  type(textRow.input, 'var(--MyAccent)'); enter(textRow.input); await settle();
  tab.refreshCommittedSettings();
  assert.equal(textRow.input.value, 'var(--MyAccent)');
  type(textRow.input, '#12345'); enter(textRow.input); await settle();
  assert.equal(plugin.settings.firstTaskTextColor, 'var(--MyAccent)');
  await textRow.button.click();
  assert.equal(Boolean(textRow.picker), supportsPicker);
  if (supportsPicker) {
    await textRow.picker.change('#ABCDEF');
  } else {
    type(textRow.input, 'red; position:absolute');
    enter(textRow.input);
    assert.equal(textRow.input.attributes.get('aria-invalid'), 'true');
    assert.equal(plugin.settings.firstTaskTextColor, null);
    type(textRow.input, '#ABCDEF'); enter(textRow.input); await settle();
  }
  assert.equal(plugin.settings.firstTaskTextColor, '#abcdef');
  const save = plugin.saveSettings.bind(plugin);
  plugin.saveSettings = async () => { throw new Error('disk unavailable'); };
  if (supportsPicker) await textRow.picker.change('#aabbcc');
  else { type(textRow.input, '#aabbcc'); enter(textRow.input); await settle(); }
  assert.equal(plugin.settings.firstTaskTextColor, '#abcdef');
  assert.equal(supportsPicker ? textRow.picker.value : textRow.input.value, '#abcdef');
  plugin.saveSettings = save;
  await textRow.button.click();
  assert.equal(plugin.settings.firstTaskTextColor, null);
  assert.equal(textRow.desc, catalogs.en.colorDefault);
  for (const row of [textRow, find('First task background color'), find('Background opacity'), find('Last focused task opacity'), find('Blurred task opacity')]) {
    const label = row.button.extraSettingsEl.attributes.get('aria-label');
    assert.ok(label);
    assert.equal(row.button.icon, 'reset');
    if (supportsTooltip) assert.equal(row.button.label, label);
    else assert.equal(row.button.extraSettingsEl.attributes.get('title'), label);
  }
  await find('Use background color').toggle.change(false);
  assert.equal(hidden('First task background color'), true);
  await find('Bold first task').toggle.change(true);
  await find('Emphasize first task').toggle.change(false);
  for (const name of ['Use text color','First task text color','Use background color','First task background color','Bold first task']) assert.equal(hidden(name), true, name);
  await find('Blurred task opacity').slider.change(25);
  assert.equal(plugin.settings.fadeOpacity, 25);
  await find('Blur tasks beyond the limit').toggle.change(false);
  assert.equal(hidden('Blurred task opacity'), true);
  assert.equal(hidden('Fade last focused task'), false);
  assert.equal(hidden('Last focused task opacity'), false);
  await find('Last focused task opacity').slider.change(43);
  assert.equal(plugin.settings.lastTaskOpacity, 43);
  await find('Last focused task opacity').button.click();
  assert.equal(plugin.settings.lastTaskOpacity, null);
  tab.hide(); tab.display();
  assert.equal(hidden('Use text color'), true);
  await find('Emphasize first task').toggle.change(true);
  assert.equal(find('Use text color').toggle.value, true);
  assert.equal(find('Use background color').toggle.value, false);
  assert.equal(find('Bold first task').toggle.value, true);
});
}
