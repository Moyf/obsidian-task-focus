import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

// Bundle the real settings tab with a tiny mocked Obsidian host. No vault,
// installed plugin, browser API or external service is used by this test.
const { outputFiles } = await build({
	entryPoints: ['src/settings.ts'],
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
						value = ''; attributes = new Map(); children = []; hidden = false; textContent = '';
						createDiv() { const child = new Element(); this.children.push(child); return child; }
						setAttribute(name, value) { this.attributes.set(name, value); }
						empty() { this.children = []; }
					}
					export class PluginSettingTab { constructor(app) { this.containerEl = app.containerEl; } }
					export class Notice { constructor(message) { globalThis.testNotices.push(message); } }
					export class Setting {
						constructor(container) { container.children.push(this); this.descEl = new Element(); }
						setName(name) { this.name = name; return this; }
						setDesc(desc) { this.desc = desc; return this; }
						addToggle(callback) {
							this.toggle = {
								setValue(value) { this.value = value; return this; },
								onChange(callback) { this.change = callback; return this; },
							};
							callback(this.toggle); return this;
						}
						addDropdown(callback) {
							this.dropdown = {
								addOption() { return this; },
								setValue(value) { this.value = value; return this; },
								onChange(callback) { this.change = callback; return this; },
							};
							callback(this.dropdown); return this;
						}
						addButton(callback) {
							this.button = {
								setButtonText() { return this; },
								setDisabled(value) { this.disabled = value; return this; },
								onClick(callback) { this.click = callback; return this; },
							};
							callback(this.button); return this;
						}
						addText(callback) {
							this.input = new Element();
							const text = {
								inputEl: this.input,
								setPlaceholder() { return this; },
								setValue(value) { this.inputEl.value = value; return this; },
							};
							callback(text); return this;
						}
					}
				`,
			}));
		},
	}],
});
const { DecorationSettingTab, normalizeSettings, DEFAULT_SETTINGS } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

function fixture() {
	globalThis.testNotices = [];
	const containerEl = { children: [], empty() { this.children = []; } };
	const plugin = {
		settings: {...DEFAULT_SETTINGS},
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
	const [fade, count] = containerEl.children;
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
	assert.equal(count.name, 'Tasks to emphasize');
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
	assert.deepEqual(globalThis.testNotices, ['Could not save the task limit.', 'Could not save the task fade setting.']);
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
	const reopened = containerEl.children[1].input;
	assert.equal(reopened.value, '3');
	complete();
	await settle();
	assert.equal(reopened.value, '10');
	type(reopened, '12');
	plugin.settings = { ...plugin.settings, displayTaskNumber: 11, enableTaskFade: false };
	tab.refreshCommittedSettings();
	assert.equal(reopened.value, '12');
	assert.equal(containerEl.children[0].toggle.value, false);
});

test('scope control and custom property pair validate without committing invalid drafts', async () => {
  const { plugin, containerEl } = fixture();
  const [, , scope, scopeKey, limitKey, apply] = containerEl.children;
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
  const { plugin, containerEl } = fixture();
  const [, , scope, scopeKey, limitKey, apply] = containerEl.children;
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
  const { plugin, containerEl, tab } = fixture();
  plugin.settings = {...plugin.settings, highlightFirstTask: false, fadeLastTask: true,
    metadataProperty: 'custom reveal', metadataValue: 3};
  tab.refreshCommittedSettings();
  const find = name => containerEl.children.find(row => row.name === name);
  const first = find('Highlight first task'), last = find('Fade last emphasized task');
  const key = find('Reveal all property name'), value = find('Reveal all property value'), apply = find('Reveal all override');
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
  const { plugin, containerEl } = fixture();
  const find = name => containerEl.children.find(row => row.name === name);
  const first = find('Highlight first task'), key = find('Reveal all property name'), value = find('Reveal all property value'), apply = find('Reveal all override');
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
