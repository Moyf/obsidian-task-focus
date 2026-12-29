import { t } from './i18n';
import { Notice, type TextComponent } from 'obsidian';
import type { CreateSetting } from './setting-section';
import type DecoratorPlugin from './main';
import { DEFAULT_SETTINGS } from './settings-values';
import { addFirstTaskAppearanceControls } from './appearance-settings-ui';

type VisualSwitch = 'highlightFirstTask' | 'fadeLastTask';

function addVisualSwitch(createSetting: CreateSetting, plugin: DecoratorPlugin, sync: (() => void)[],
	key: VisualSwitch, name: string, description: string, failure: 'firstSaveFailed' | 'lastSaveFailed'): void {
	createSetting().setName(name).setDesc(description).addToggle(toggle => {
		let revision = 0;
		let pending = false;
		sync.push(() => { if (!pending) toggle.setValue(plugin.settings[key]); });
		toggle.setValue(plugin.settings[key]).onChange(async value => {
			const current = ++revision;
			pending = true;
			try {
				await plugin.saveSettings({ [key]: value });
			} catch {
				if (current === revision) new Notice(t(failure));
			} finally {
				if (current === revision) {
					pending = false;
					toggle.setValue(plugin.settings[key]);
				}
			}
		});
	});
}

/** Retain controls from older Task Decorator builds without a note migration. */
export function addAppearanceControls(createSetting: CreateSetting, plugin: DecoratorPlugin, sync: (() => void)[]): void {
	addVisualSwitch(createSetting, plugin, sync, 'highlightFirstTask', t('firstName'),
		t('firstDesc'), 'firstSaveFailed');
	addFirstTaskAppearanceControls(createSetting, plugin, sync);
	addVisualSwitch(createSetting, plugin, sync, 'fadeLastTask', t('lastName'),
		t('lastDesc'), 'lastSaveFailed');
}

export function addRevealControls(createSetting: CreateSetting, plugin: DecoratorPlugin, sync: (() => void)[]): void {
	let property!: TextComponent;
	let value!: TextComponent;
	createSetting().setName(t('revealPropertyName'))
		.setDesc(t('revealPropertyDesc'))
		.addText(text => {
			property = text;
			text.setPlaceholder(DEFAULT_SETTINGS.metadataProperty).setValue(plugin.settings.metadataProperty);
		});
	createSetting().setName(t('revealValueName'))
		.setDesc(t('revealValueDesc'))
		.addText(text => {
			value = text;
			text.setPlaceholder('true').setValue(String(plugin.settings.metadataValue));
		});
	property.inputEl.setAttribute('aria-label', t('revealPropertyName'));
	value.inputEl.setAttribute('aria-label', t('revealValueName'));

	const applyRow = createSetting().setName(t('saveRevealName'))
		.setDesc(t('saveRevealDesc'));
	const feedback = applyRow.descEl.createDiv();
	feedback.setAttribute('role', 'status');
	feedback.setAttribute('aria-live', 'polite');
	let dirty = false;
	let pending = false;
	let failed = false;
	const updateControls = () => {
		if (!dirty && !pending) {
			property.setValue(plugin.settings.metadataProperty);
			value.setValue(String(plugin.settings.metadataValue));
		}
		feedback.textContent = failed ? t('revealRetry')
			: pending ? t('revealSaving') : '';
		feedback.hidden = feedback.textContent === '';
	};
	sync.push(updateControls);
	applyRow.addButton(button => {
		button.buttonEl.setAttribute('aria-label', t('revealApplyAria'));
		button.setButtonText(t('apply')).onClick(async () => {
			if (pending) return;
			const draftProperty = property.inputEl.value;
			const draftValue = value.inputEl.value;
			const metadataProperty = draftProperty.trim() ? draftProperty : DEFAULT_SETTINGS.metadataProperty;
			// Preserve an unchanged stored value type; edited values follow the old
			// boolean/text input convention. All matching compares primitive strings.
			const metadataValue = draftValue === String(plugin.settings.metadataValue) ? plugin.settings.metadataValue
				: draftValue === 'false' ? false : draftValue === 'true' || !draftValue ? true : draftValue;
			pending = true;
			failed = false;
			button.setDisabled(true);
			updateControls();
			try {
				await plugin.saveSettings({ metadataProperty, metadataValue });
				if (property.inputEl.value === draftProperty && value.inputEl.value === draftValue) dirty = false;
			} catch {
				failed = true;
				new Notice(t('revealSaveFailed'));
			} finally {
				pending = false;
				button.setDisabled(false);
				updateControls();
			}
		});
	});
	for (const input of [property.inputEl, value.inputEl]) {
		input.addEventListener('input', () => { dirty = true; failed = false; updateControls(); });
	}
	updateControls();
}
