import { Notice, requireApiVersion, type ExtraButtonComponent, type Setting } from 'obsidian';
import { t } from './i18n';
import type { MessageKey } from './i18n/en';
import type DecoratorPlugin from './main';
import type { CreateSetting } from './setting-section';
import { normalizeColor } from './settings-values';
import { markSettingLayout } from './settings-layout';

type StaticKey = Exclude<MessageKey, 'countInvalid'>;
type BooleanKey = 'showCustomNoteProperties' | 'firstTaskTextColorEnabled'
	| 'firstTaskBackgroundEnabled' | 'firstTaskBold' | 'highlightFirstTask' | 'enableTaskFade' | 'fadeLastTask';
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

export function visibleWhen(row: Setting, sync: (() => void)[], visible: () => boolean): void {
	const update = () => {
		const show = visible();
		row.settingEl.hidden = !show;
		row.settingEl.style.display = show ? '' : 'none';
	};
	sync.push(update);
	update();
}

function pickerPreview(row: HTMLElement, color: string, fallback: string): string {
	if (color.startsWith('#')) {
		return color.length <= 5 ? color.slice(0, 4).replace(/[\da-f]/gi, '$&$&') : color.slice(0, 7);
	}
	const view = row.ownerDocument.defaultView;
	if (!view) return fallback;
	const probe = row.createSpan();
	try {
		probe.style.color = color.slice(0, -1) + ', ' + fallback + ')';
		const rgb = /^rgba?\((\d+), (\d+), (\d+)/.exec(view.getComputedStyle(probe).color);
		if (!rgb) return fallback;
		return '#' + rgb.slice(1).map(channel => ('0' + Number(channel).toString(16)).slice(-2)).join('');
	} catch {
		return fallback;
	} finally {
		probe.remove();
	}
}

// The icon and click APIs are available at our minimum version, but the
// public tooltip method was added in 1.1. Keep the accessible native title on
// earlier hosts instead of invoking an unavailable API.
function configureResetButton(button: ExtraButtonComponent, label: string, action: () => Promise<void>): void {
	button.setIcon('reset');
	button.extraSettingsEl.setAttribute('aria-label', label);
	if (requireApiVersion('1.1.0') && typeof button.setTooltip === 'function') {
		button.setTooltip(label);
	} else {
		button.extraSettingsEl.setAttribute('title', label);
	}
	button.onClick(action);
}

function addColorControl(createSetting: CreateSetting, plugin: DecoratorPlugin, sync: (() => void)[],
	enabledKey: 'firstTaskTextColorEnabled' | 'firstTaskBackgroundEnabled', colorKey: ColorKey,
	name: StaticKey, description: StaticKey, pickerName: StaticKey, fallback: string): void {
	const toggleRow = createSetting().setName(t(name)).setDesc(t(description));
	bindBooleanSetting(toggleRow, plugin, sync, enabledKey, 'firstStyleSaveFailed');
	visibleWhen(toggleRow, sync, () => plugin.settings.highlightFirstTask);

	addColorInput(createSetting(), plugin, sync, enabledKey, colorKey, pickerName, fallback);
}

export function addColorInput(colorRow: Setting, plugin: DecoratorPlugin, sync: (() => void)[],
	enabledKey: 'firstTaskTextColorEnabled' | 'firstTaskBackgroundEnabled', colorKey: ColorKey,
	pickerName: StaticKey, fallback: string): void {
	colorRow.setName(t(pickerName));
	visibleWhen(colorRow, sync, () => plugin.settings.highlightFirstTask && plugin.settings[enabledKey]);
	let revision = 0;
	let pending = false;
	let dirty = false;
	let invalid = false;
	let refreshValue: (() => void) | undefined;
	const refresh = () => {
		const color = plugin.settings[colorKey];
		colorRow.setDesc(invalid ? t('colorHexInvalid') : color ? t('colorHint') : t('colorDefault'));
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
	colorRow.addText(text => {
		markSettingLayout(colorRow, 'text');
		text.setPlaceholder('#RGB / var(--color-accent)');
		const input = text.inputEl;
		input.setAttribute('aria-label', t(pickerName));
		refreshValue = () => {
			input.value = plugin.settings[colorKey] ?? '';
			input.setAttribute('aria-invalid', 'false');
		};
		refreshValue();
		const apply = () => {
			const value = input.value.trim();
			const color = normalizeColor(value);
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
			invalid = !!input.value.trim() && normalizeColor(input.value.trim()) === null;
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
	// The picker factory dates to 0.16, but its public value/change API
	// requires 1.0. Older hosts retain the full text-based color control.
	if (requireApiVersion('1.0.0') && typeof colorRow.addColorPicker === 'function') {
		colorRow.addColorPicker(picker => {
			markSettingLayout(colorRow, 'color');
			const refreshText = refreshValue;
			let syncing = false;
			let lastPreview: string | undefined;
			refreshValue = () => {
				refreshText?.();
				const color = plugin.settings[colorKey] ?? fallback;
				// Native pickers accept opaque RGB only. Never persist their preview on sync.
				if (color === lastPreview) return;
				lastPreview = color;
				const rgb = pickerPreview(colorRow.settingEl, color, fallback);
				syncing = true;
				try {
					if (requireApiVersion('1.0.0')) picker.setValue(rgb);
				} finally { syncing = false; }
			};
			refreshValue();
			if (requireApiVersion('1.0.0')) picker.onChange(async value => {
				const color = normalizeColor(value);
				if (!syncing && color && plugin.settings[enabledKey] && plugin.settings.highlightFirstTask) {
					lastPreview = undefined;
					await commit(color);
				}
			});
		});
	}
	colorRow.addExtraButton(button => {
		configureResetButton(button, t('resetColor') + ' · ' + t(pickerName), () => commit(null));
	});
	refresh();
}

export function addFirstTaskAppearanceControls(createSetting: CreateSetting, plugin: DecoratorPlugin, sync: (() => void)[]): void {
	addColorControl(createSetting, plugin, sync, 'firstTaskTextColorEnabled', 'firstTaskTextColor',
		'firstTextColorName', 'firstTextColorDesc', 'firstTextColorPicker', '#7f6df2');
	addColorControl(createSetting, plugin, sync, 'firstTaskBackgroundEnabled', 'firstTaskBackgroundColor',
		'firstBackgroundName', 'firstBackgroundDesc', 'firstBackgroundPicker', '#e7946d');
	addOpacity(createSetting, plugin, sync, 'backgroundOpacity', 34,
		() => plugin.settings.highlightFirstTask && plugin.settings.firstTaskBackgroundEnabled);
	const bold = createSetting().setName(t('firstBoldName'));
	bindBooleanSetting(bold, plugin, sync, 'firstTaskBold', 'firstStyleSaveFailed');
	visibleWhen(bold, sync, () => plugin.settings.highlightFirstTask);
}

export function addOpacity(create: CreateSetting, plugin: DecoratorPlugin, sync: (() => void)[],
	key: 'backgroundOpacity' | 'fadeOpacity' | 'lastTaskOpacity', fallback: number, show: () => boolean): void {
	const row = create().setName(t(key));
	visibleWhen(row, sync, show);
	row.addSlider(slider => {
		markSettingLayout(row, 'range');
		const output = row.controlEl.createSpan('task-focus-percent');
		slider.setLimits(0, 100, 1);
		slider.sliderEl.setAttribute('aria-label', t(key));
		let revision = 0;
		let pending = false;
		const display = (value: number) => {
			output.textContent = String(value) + '%';
			slider.sliderEl.setAttribute('aria-valuetext', output.textContent);
		};
		const refresh = () => {
			if (pending) return;
			const custom = key === 'backgroundOpacity' && plugin.settings.firstTaskBackgroundColor;
			const view = row.settingEl.ownerDocument.defaultView;
			const css = view?.getComputedStyle(row.settingEl).getPropertyValue('--task-focus-default-' + key) ?? '';
			const value = plugin.settings[key] ?? (custom ? 100 : parseInt(css, 10) || fallback);
			slider.setValue(value);
			display(value);
		};
		sync.push(refresh);
		refresh();
		const save = async (value: number | null) => {
			const current = ++revision;
			pending = true;
			if (value !== null) display(value);
			try {
				await plugin.saveSettings({ [key]: value });
			} catch {
				if (revision === current) new Notice(t('appearanceSaveFailed'));
			} finally {
				if (revision === current) {
					pending = false;
					refresh();
				}
			}
		};
		slider.sliderEl.addEventListener('input', () => { display(slider.getValue()); });
		slider.onChange(save);
		row.addExtraButton(button => {
			configureResetButton(button, t('resetOpacity') + ' · ' + t(key), () => save(null));
		});
	});
}
