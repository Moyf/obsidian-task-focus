import { Notice, Setting, type TextComponent } from 'obsidian';
import type DecoratorPlugin from './main';
import { DEFAULT_SETTINGS } from './settings-values';

type VisualSwitch = 'highlightFirstTask' | 'fadeLastTask';

function addVisualSwitch(container: HTMLElement, plugin: DecoratorPlugin, sync: (() => void)[],
	key: VisualSwitch, name: string, description: string): void {
	new Setting(container).setName(name).setDesc(description).addToggle(toggle => {
		let revision = 0;
		let pending = false;
		sync.push(() => { if (!pending) toggle.setValue(plugin.settings[key]); });
		toggle.setValue(plugin.settings[key]).onChange(async value => {
			const current = ++revision;
			pending = true;
			try {
				await plugin.saveSettings({ [key]: value });
			} catch {
				if (current === revision) new Notice('Could not save ' + name.toLowerCase() + '.');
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
export function addLegacyControls(container: HTMLElement, plugin: DecoratorPlugin, sync: (() => void)[]): void {
	addVisualSwitch(container, plugin, sync, 'highlightFirstTask', 'Highlight first task',
		'Give the first counted task additional emphasis.');
	addVisualSwitch(container, plugin, sync, 'fadeLastTask', 'Fade last emphasized task',
		'Dim the task at the limit and its ordinary child items while task fading is active.');

	let property!: TextComponent;
	let value!: TextComponent;
	new Setting(container).setName('Reveal all property name')
		.setDesc('A matching property disables fading in that note. Blank restores the default.')
		.addText(text => {
			property = text;
			text.setPlaceholder(DEFAULT_SETTINGS.metadataProperty).setValue(plugin.settings.metadataProperty);
		});
	new Setting(container).setName('Reveal all property value')
		.setDesc('Matches text, numbers or list items. A checkbox uses its checked state instead.')
		.addText(text => {
			value = text;
			text.setPlaceholder('true').setValue(String(plugin.settings.metadataValue));
		});
	property.inputEl.setAttribute('aria-label', 'Reveal all property name');
	value.inputEl.setAttribute('aria-label', 'Reveal all property value');

	const applyRow = new Setting(container).setName('Reveal all override')
		.setDesc('Save both values together. An existing reveal_tasks checkbox takes priority for compatibility.');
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
		feedback.textContent = failed ? 'Could not save the reveal all override. Apply again to retry.'
			: pending ? 'Saving the reveal all override…' : '';
		feedback.hidden = feedback.textContent === '';
	};
	sync.push(updateControls);
	applyRow.addButton(button => {
		button.setButtonText('Apply').onClick(async () => {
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
				new Notice('Could not save the reveal all override.');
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
