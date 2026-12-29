import { App, Notice, PluginSettingTab } from 'obsidian';
import type DecoratorPlugin from './main';
import { isTaskScope, parseDisplayTaskNumber } from './settings-values';
import { addPropertyControls } from './property-settings-ui';
import { addAppearanceControls, addRevealControls } from './legacy-settings-ui';
import { createSettingSection } from './setting-section';

export { DEFAULT_SETTINGS, normalizeSettings } from './settings-values';
export type { DecoratorPluginSettings } from './settings-values';

export class DecorationSettingTab extends PluginSettingTab {
	plugin: DecoratorPlugin;
	private syncCommittedControls: (() => void)[] = [];

	constructor(app: App, plugin: DecoratorPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	refreshCommittedSettings(): void {
		this.syncCommittedControls.forEach(sync => { sync(); });
	}

	hide(): void {
		this.syncCommittedControls = [];
	}

	display(): void {
		this.syncCommittedControls = [];
		const { containerEl } = this;
		containerEl.empty();
		const appearance = createSettingSection(containerEl, 'Task appearance');

		appearance()
			.setName('Fade tasks beyond the limit')
			.setDesc('Dim tasks after the highlighted tasks. Faded tasks remain editable.')
			.addToggle(toggle => {
				let revision = 0;
				let pending = false;
				this.syncCommittedControls.push(() => {
					if (!pending) toggle.setValue(this.plugin.settings.enableTaskFade);
				});
				toggle.setValue(this.plugin.settings.enableTaskFade).onChange(async (value) => {
					const current = ++revision;
					pending = true;
					try {
						await this.plugin.saveSettings({ enableTaskFade: value });
					} catch {
						if (current !== revision) return;
						toggle.setValue(this.plugin.settings.enableTaskFade);
						new Notice('Could not save the task fade setting.');
					} finally {
						if (current === revision) {
							pending = false;
							toggle.setValue(this.plugin.settings.enableTaskFade);
						}
					}
				});
			});

		const countSetting = appearance()
			.setName('Tasks to emphasize')
			.setDesc('Uses the scope below; leave the field to apply the limit.');

		countSetting.addText(text => {
			text.setPlaceholder('3').setValue(String(this.plugin.settings.displayTaskNumber));
			const input = text.inputEl;
			input.inputMode = 'numeric';
			input.setAttribute('aria-label', 'Tasks to emphasize');
			const feedback = countSetting.descEl.createDiv();
			feedback.setAttribute('role', 'status');
			feedback.setAttribute('aria-live', 'polite');
			feedback.hidden = true;
			let failedCount: number | null = null;
			let pendingCount: number | null = null;
			let saveRevision = 0;
			let hasDraft = false;

			const validate = () => {
				const count = parseDisplayTaskNumber(input.value);
				input.setAttribute('aria-invalid', String(count === null));
				const message = count === null
					? `Enter a positive whole number. Still using ${String(this.plugin.settings.displayTaskNumber)}.`
					: count === failedCount
						? 'The task limit could not be saved. Press Enter or leave the field to retry.'
						: count === pendingCount
							? 'Saving the task limit…'
							: '';
				feedback.hidden = message === '';
				feedback.textContent = message;
				return count;
			};

			this.syncCommittedControls.push(() => {
				if (!hasDraft && pendingCount === null) input.value = String(this.plugin.settings.displayTaskNumber);
				validate();
			});

			const commit = () => {
				const count = validate();
				if (count === null) return;
				input.value = String(count);
				// Pressing Enter and then leaving the field must not save twice.
				if (count === pendingCount) return;
				if (!hasDraft && pendingCount === null && count === this.plugin.settings.displayTaskNumber && count !== failedCount) {
					hasDraft = false;
					return;
				}
				hasDraft = true;
				failedCount = null;
				pendingCount = count;
				const revision = ++saveRevision;
				validate();
				void this.plugin.saveSettings({ displayTaskNumber: count }).then(() => {
					if (revision !== saveRevision) return;
					pendingCount = null;
					if (input.value === String(count)) hasDraft = false;
					validate();
				}).catch(() => {
					if (revision !== saveRevision) return;
					pendingCount = null;
					failedCount = count;
					validate();
					new Notice('Could not save the task limit.');
				});
			};

			input.addEventListener('input', () => { hasDraft = true; validate(); });
			input.addEventListener('blur', commit);
			input.addEventListener('keydown', (event) => {
				if (event.key === 'Enter' && !event.isComposing) {
					event.preventDefault();
					commit();
				}
			});
		});
		appearance()
			.setName('Task emphasis scope')
			.setDesc('Restart the count at each heading, or count tasks across the whole note.')
			.addDropdown(dropdown => {
				let revision = 0;
				let pending = false;
				this.syncCommittedControls.push(() => {
					if (!pending) dropdown.setValue(this.plugin.settings.taskScope);
				});
				dropdown.addOption('heading', 'Per heading').addOption('note', 'Whole note')
					.setValue(this.plugin.settings.taskScope).onChange(async value => {
						if (!isTaskScope(value)) return;
						const current = ++revision;
						pending = true;
						try {
							await this.plugin.saveSettings({ taskScope: value });
						} catch {
							if (current === revision) new Notice('Could not save the task scope.');
						} finally {
							if (current === revision) {
								pending = false;
								dropdown.setValue(this.plugin.settings.taskScope);
							}
						}
					});
			});
		addAppearanceControls(appearance, this.plugin, this.syncCommittedControls);
		const properties = createSettingSection(containerEl, 'Note property overrides');
		addPropertyControls(properties, this.plugin, this.syncCommittedControls);
		const reveal = createSettingSection(containerEl, 'Reveal all override');
		addRevealControls(reveal, this.plugin, this.syncCommittedControls);

	}
}
