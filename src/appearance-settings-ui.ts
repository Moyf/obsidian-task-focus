import { Notice, requireApiVersion, type Setting } from 'obsidian';
import { t } from './i18n';
import type { MessageKey } from './i18n/en';
import type DecoratorPlugin from './main';
import type { CreateSetting } from './setting-section';
import { normalizeHexColor } from './settings-values';

type StaticKey = Exclude<MessageKey, 'countInvalid'>;
type BooleanKey = 'showCustomNoteProperties' | 'firstTaskTextColorEnabled'
	| 'firstTaskBackgroundEnabled' | 'firstTaskBold' | 'firstTaskUnderline';
type ColorKey = 'firstTaskTextColor' | 'firstTaskBackgroundColor';

export function bindBooleanSetting(row: Setting, plugin: DecoratorPlugin, sync: (() => void)[],
	key: BooleanKey, failure: StaticKey): void {
	row.addToggle(toggle => {
		let revision = 0;
		let pending = false;
		const refresh = () => { if (!pending) toggle.setValue(plugin.settings[key]); };
		sync.push(refresh);
		refresh();
		toggle.onChange(async value => {
			const current = ++revision;
			pending = true;
			try {
				await plugin.saveSettings({ [key]: value });
			} catch {
				if (current === revision) new Notice(t(failure));
			} finally {
				if (current === revision) {
					pending = false;
					refresh();
				}
			}
		});
	});
}

function visibleWhen(row: Setting, sync: (() => void)[], visible: () => boolean): void {
	const update = () => {
		const show = visible();
		row.settingEl.hidden = !show;
		row.settingEl.style.display = show ? '' : 'none';
	};
	sync.push(update);
	update();
}

function addColorControl(createSetting: CreateSetting, plugin: DecoratorPlugin, sync: (() => void)[],
	enabledKey: 'firstTaskTextColorEnabled' | 'firstTaskBackgroundEnabled', colorKey: ColorKey,
	name: StaticKey, description: StaticKey, pickerName: StaticKey, fallback: string): void {
	const toggleRow = createSetting().setName(t(name)).setDesc(t(description));
	bindBooleanSetting(toggleRow, plugin, sync, enabledKey, 'firstStyleSaveFailed');
	visibleWhen(toggleRow, sync, () => plugin.settings.highlightFirstTask);

	const colorRow = createSetting().setName(t(pickerName));
	visibleWhen(colorRow, sync, () => plugin.settings.highlightFirstTask && plugin.settings[enabledKey]);
	let revision = 0;
	let pending = false;
	let dirty = false;
	let invalid = false;
	let refreshValue: (() => void) | undefined;
	const refresh = () => {
		const color = plugin.settings[colorKey];
		colorRow.setDesc(invalid ? t('colorHexInvalid') : color ?? t('colorDefault'));
		if (!pending && !dirty) refreshValue?.();
	};
	sync.push(refresh);
	async function commit(value: string | null) {
		const current = ++revision;
		pending = true;
		dirty = false;
		invalid = false;
		try {
			await plugin.saveSettings({ [colorKey]: value });
		} catch {
			if (current === revision) new Notice(t('firstStyleSaveFailed'));
		} finally {
			if (current === revision) {
				pending = false;
				refresh();
			}
		}
	}
	// Native ColorComponent is available in new hosts; a validated hex input
	// keeps the control usable on the oldest supported Obsidian (0.15).
	if (requireApiVersion('0.16.0') && typeof colorRow.addColorPicker === 'function') {
		colorRow.addColorPicker(picker => {
			refreshValue = () => { picker.setValue(plugin.settings[colorKey] ?? fallback); };
			refreshValue();
			picker.onChange(async value => {
				const color = normalizeHexColor(value);
				if (color && plugin.settings[enabledKey] && plugin.settings.highlightFirstTask) {
					await commit(color);
				}
			});
		});
	} else {
		colorRow.addText(text => {
			text.setPlaceholder('#RRGGBB');
			const input = text.inputEl;
			input.setAttribute('aria-label', t(pickerName));
			refreshValue = () => {
				input.value = plugin.settings[colorKey] ?? '';
				input.setAttribute('aria-invalid', 'false');
			};
			refreshValue();
			const apply = () => {
				const value = input.value.trim();
				const color = normalizeHexColor(value);
				if (value && color === null) {
					invalid = true;
					input.setAttribute('aria-invalid', 'true');
					refresh();
					return;
				}
				invalid = false;
				input.setAttribute('aria-invalid', 'false');
				if (dirty && plugin.settings[enabledKey] && plugin.settings.highlightFirstTask) void commit(color);
			};
			input.addEventListener('input', () => {
				dirty = true;
				invalid = !!input.value.trim() && normalizeHexColor(input.value.trim()) === null;
				input.setAttribute('aria-invalid', String(invalid));
				refresh();
			});
			input.addEventListener('blur', apply);
			input.addEventListener('keydown', event => {
				if (event.key === 'Enter' && !event.isComposing) {
					event.preventDefault();
					apply();
				}
			});
		});
	}
	colorRow.addButton(button => {
		button.buttonEl.setAttribute('aria-label', t('resetColor') + ': ' + t(pickerName));
		button.setButtonText(t('resetColor')).onClick(async () => {
			await commit(null);
		});
	});
	refresh();
}

export function addFirstTaskAppearanceControls(createSetting: CreateSetting, plugin: DecoratorPlugin, sync: (() => void)[]): void {
	addColorControl(createSetting, plugin, sync, 'firstTaskTextColorEnabled', 'firstTaskTextColor',
		'firstTextColorName', 'firstTextColorDesc', 'firstTextColorPicker', '#7f6df2');
	addColorControl(createSetting, plugin, sync, 'firstTaskBackgroundEnabled', 'firstTaskBackgroundColor',
		'firstBackgroundName', 'firstBackgroundDesc', 'firstBackgroundPicker', '#e7946d');
	for (const [key, name] of [
		['firstTaskBold', 'firstBoldName'],
		['firstTaskUnderline', 'firstUnderlineName'],
	] as const) {
		const row = createSetting().setName(t(name));
		bindBooleanSetting(row, plugin, sync, key, 'firstStyleSaveFailed');
		visibleWhen(row, sync, () => plugin.settings.highlightFirstTask);
	}
}
