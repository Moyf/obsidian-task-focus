import { t } from './i18n';
import { Notice, type TextComponent } from 'obsidian';
import type { CreateSetting } from './setting-section';
import type DecoratorPlugin from './main';
import { DEFAULT_SETTINGS } from './settings-values';
import { addFirstTaskAppearanceControls, addOpacity, bindBooleanSetting } from './appearance-settings-ui';
import { markSettingLayout } from './settings-layout';

export function addDisplaySwitches(createSetting: CreateSetting, plugin: DecoratorPlugin, sync: (() => void)[]): void {
	const first = createSetting().setName(t('firstName')).setDesc(t('firstDesc'));
	bindBooleanSetting(first, plugin, sync, 'highlightFirstTask', 'firstSaveFailed');
	const last = createSetting().setName(t('lastName')).setDesc(t('lastDesc'));
	bindBooleanSetting(last, plugin, sync, 'fadeLastTask', 'lastSaveFailed');
	const fade = createSetting().setName(t('fadeName')).setDesc(t('fadeDesc'));
	bindBooleanSetting(fade, plugin, sync, 'enableTaskFade', 'fadeSaveFailed');
}

export function addAppearanceControls(createSetting: CreateSetting, plugin: DecoratorPlugin, sync: (() => void)[]): void {
	addFirstTaskAppearanceControls(createSetting, plugin, sync);
	addOpacity(createSetting, plugin, sync, 'lastTaskOpacity', 60,
		() => plugin.settings.fadeLastTask);
	addOpacity(createSetting, plugin, sync, 'fadeOpacity', 30, () => plugin.settings.enableTaskFade);
}

export function addRevealControls(createSetting: CreateSetting, plugin: DecoratorPlugin, sync: (() => void)[]): void {
	let property!: TextComponent;
	let value!: TextComponent;
	const propertyRow = createSetting().setName(t('revealPropertyName')).setDesc(t('revealPropertyDesc'));
	propertyRow.addText(text => {
		markSettingLayout(propertyRow, 'text');
		property = text;
		text.setPlaceholder(DEFAULT_SETTINGS.metadataProperty).setValue(plugin.settings.metadataProperty);
	});
	const valueRow = createSetting().setName(t('revealValueName')).setDesc(t('revealValueDesc'));
	valueRow.addText(text => {
		markSettingLayout(valueRow, 'text');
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
			// ButtonComponent.setDisabled has a newer documented API floor.
			button.buttonEl.disabled = true;
			updateControls();
			try {
				await plugin.saveSettings({ metadataProperty, metadataValue });
				if (property.inputEl.value === draftProperty && value.inputEl.value === draftValue) dirty = false;
			} catch {
				failed = true;
				new Notice(t('revealSaveFailed'));
			} finally {
				pending = false;
				button.buttonEl.disabled = false;
				updateControls();
			}
		});
	});
	for (const input of [property.inputEl, value.inputEl]) {
		input.addEventListener('input', () => { dirty = true; failed = false; updateControls(); });
	}
	updateControls();
}
