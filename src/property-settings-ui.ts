import { Notice, type TextComponent } from 'obsidian';
import type { CreateSetting } from './setting-section';
import type DecoratorPlugin from './main';
import { DEFAULT_SETTINGS, parsePropertyNames } from './settings-values';

/** One atomic edit for both names permits swapping them without a collision. */
export function addPropertyControls(createSetting: CreateSetting, plugin: DecoratorPlugin, sync: (() => void)[]): void {
	let scope!: TextComponent;
	let limit!: TextComponent;
	createSetting()
		.setName('Scope property name')
		.setDesc('A note property with value “heading” or “note”. Blank restores the default.')
		.addText(text => {
			scope = text;
			text.setPlaceholder(DEFAULT_SETTINGS.scopeProperty).setValue(plugin.settings.scopeProperty);
		});
	createSetting()
		.setName('Limit property name')
		.setDesc('A note property containing a positive whole number. Blank restores the default.')
		.addText(text => {
			limit = text;
			text.setPlaceholder(DEFAULT_SETTINGS.limitProperty).setValue(plugin.settings.limitProperty);
		});
	scope.inputEl.setAttribute('aria-label', 'Scope property name');
	limit.inputEl.setAttribute('aria-label', 'Limit property name');
	const applyRow = createSetting()
		.setName('Save property names')
		.setDesc('Save both property names together. Existing notes are never modified.');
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
			? 'Use distinct names with letters, digits, spaces, hyphens, underscores or periods. Previous names remain in use.'
			: failed ? 'Could not save property names. Apply again to retry.'
			: pending ? 'Saving property names…' : '';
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
		button.buttonEl.setAttribute('aria-label', 'Apply scope and limit property names');
		button.setButtonText('Apply').onClick(async () => {
			const names = validate();
			if (!names || pending) return;
			const draftScope = scope.inputEl.value;
			const draftLimit = limit.inputEl.value;
			pending = true;
			failed = false;
			button.setDisabled(true);
			validate();
			try {
				await plugin.saveSettings(names);
				if (scope.inputEl.value === draftScope && limit.inputEl.value === draftLimit) dirty = false;
			} catch {
				failed = true;
				new Notice('Could not save property names.');
			} finally {
				pending = false;
				button.setDisabled(false);
				updateControls();
			}
		});
	});
	for (const input of [scope.inputEl, limit.inputEl]) {
		input.addEventListener('input', () => { dirty = true; failed = false; validate(); });
	}
	updateControls();
}
