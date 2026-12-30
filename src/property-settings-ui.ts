import { t } from './i18n';
import { Notice, type TextComponent } from 'obsidian';
import type { CreateSetting } from './setting-section';
import type DecoratorPlugin from './main';
import { DEFAULT_SETTINGS, parsePropertyNames } from './settings-values';
import { markSettingLayout } from './settings-layout';

/** One atomic edit for both names permits swapping them without a collision. */
export function addPropertyControls(createSetting: CreateSetting, plugin: DecoratorPlugin, sync: (() => void)[]): void {
	let scope!: TextComponent;
	let limit!: TextComponent;
	const scopeRow = createSetting().setName(t('scopePropertyName')).setDesc(t('scopePropertyDesc'));
	scopeRow.addText(text => {
		markSettingLayout(scopeRow, 'text');
		scope = text;
		text.setPlaceholder(DEFAULT_SETTINGS.scopeProperty).setValue(plugin.settings.scopeProperty);
	});
	const limitRow = createSetting().setName(t('limitPropertyName')).setDesc(t('limitPropertyDesc'));
	limitRow.addText(text => {
		markSettingLayout(limitRow, 'text');
		limit = text;
		text.setPlaceholder(DEFAULT_SETTINGS.limitProperty).setValue(plugin.settings.limitProperty);
	});
	scope.inputEl.setAttribute('aria-label', t('scopePropertyName'));
	limit.inputEl.setAttribute('aria-label', t('limitPropertyName'));
	const applyRow = createSetting()
		.setName(t('savePropertyNamesName'))
		.setDesc(t('savePropertyNamesDesc'));
	const feedback = applyRow.descEl.createDiv();
	feedback.setAttribute('role', 'status');
	feedback.setAttribute('aria-live', 'polite');
	let pending = false;
	let dirty = false;
	let failed = false;

	const validate = () => {
		const names = parsePropertyNames(scope.inputEl.value, limit.inputEl.value);
		scope.inputEl.setAttribute('aria-invalid', String(!names));
		limit.inputEl.setAttribute('aria-invalid', String(!names));
		feedback.textContent = !names
			? t('propertyNamesInvalid')
			: failed ? t('propertyNamesRetry')
			: pending ? t('propertyNamesSaving') : '';
		feedback.hidden = feedback.textContent === '';
		return names;
	};
	const updateControls = () => {
		if (!dirty && !pending) {
			scope.setValue(plugin.settings.scopeProperty);
			limit.setValue(plugin.settings.limitProperty);
		}
		validate();
	};
	sync.push(updateControls);
	applyRow.addButton(button => {
		button.buttonEl.setAttribute('aria-label', t('propertyNamesApplyAria'));
		button.setButtonText(t('apply')).onClick(async () => {
			const names = validate();
			if (!names || pending) return;
			const draftScope = scope.inputEl.value;
			const draftLimit = limit.inputEl.value;
			pending = true;
			failed = false;
			// ButtonComponent.setDisabled has a newer documented API floor.
			button.buttonEl.disabled = true;
			validate();
			try {
				await plugin.saveSettings(names);
				if (scope.inputEl.value === draftScope && limit.inputEl.value === draftLimit) dirty = false;
			} catch {
				failed = true;
				new Notice(t('propertyNamesSaveFailed'));
			} finally {
				pending = false;
				button.buttonEl.disabled = false;
				updateControls();
			}
		});
	});
	for (const input of [scope.inputEl, limit.inputEl]) {
		input.addEventListener('input', () => { dirty = true; failed = false; validate(); });
	}
	updateControls();
}
