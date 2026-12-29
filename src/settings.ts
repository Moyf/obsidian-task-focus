import { t } from './i18n';
import { App, Notice, PluginSettingTab } from 'obsidian';
import type DecoratorPlugin from './main';
import { isTaskScope, parseDisplayTaskNumber } from './settings-values';
import { addPropertyControls } from './property-settings-ui';
import { addAppearanceControls, addRevealControls } from './legacy-settings-ui';
import { createSettingSection } from './setting-section';
import { bindBooleanSetting } from './appearance-settings-ui';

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
		const appearance = createSettingSection(containerEl);

		const countSetting = appearance()
			.setName(t('countName'))
			.setDesc(t('countDesc'));

		countSetting.addText(text => {
			text.setPlaceholder('3').setValue(String(this.plugin.settings.displayTaskNumber));
			const input = text.inputEl;
			input.inputMode = 'numeric';
			input.setAttribute('aria-label', t('countName'));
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
					? t('countInvalid', this.plugin.settings.displayTaskNumber)
					: count === failedCount
						? t('countRetry')
						: count === pendingCount
							? t('countSaving')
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
					new Notice(t('countSaveFailed'));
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
			.setName(t('scopeName'))
			.setDesc(t('scopeDesc'))
			.addDropdown(dropdown => {
				let revision = 0;
				let pending = false;
				this.syncCommittedControls.push(() => {
					if (!pending) dropdown.setValue(this.plugin.settings.taskScope);
				});
				dropdown.addOption('heading', t('scopeHeading')).addOption('note', t('scopeNote'))
					.setValue(this.plugin.settings.taskScope).onChange(async value => {
						if (!isTaskScope(value)) return;
						const current = ++revision;
						pending = true;
						try {
							await this.plugin.saveSettings({ taskScope: value });
						} catch {
							if (current === revision) new Notice(t('scopeSaveFailed'));
						} finally {
							if (current === revision) {
								pending = false;
								dropdown.setValue(this.plugin.settings.taskScope);
							}
						}
					});
			});
		appearance()
			.setName(t('fadeName'))
			.setDesc(t('fadeDesc'))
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
						new Notice(t('fadeSaveFailed'));
					} finally {
						if (current === revision) {
							pending = false;
							toggle.setValue(this.plugin.settings.enableTaskFade);
						}
					}
				});
			});

		addAppearanceControls(appearance, this.plugin, this.syncCommittedControls);
		const showPropertyControls = appearance().setName(t('customPropertiesName')).setDesc(t('customPropertiesDesc'));
		const propertyControls = containerEl.createDiv();
		bindBooleanSetting(showPropertyControls, this.plugin, this.syncCommittedControls, 'showCustomNoteProperties', 'customPropertiesSaveFailed');
		const updatePropertyVisibility = () => {
			const show = this.plugin.settings.showCustomNoteProperties;
			propertyControls.hidden = !show;
			propertyControls.style.display = show ? '' : 'none';
		};
		this.syncCommittedControls.push(updatePropertyVisibility);
		updatePropertyVisibility();
		const reveal = createSettingSection(propertyControls, t('revealGroup'));
		addRevealControls(reveal, this.plugin, this.syncCommittedControls);
		const properties = createSettingSection(propertyControls, t('propertiesGroup'));
		addPropertyControls(properties, this.plugin, this.syncCommittedControls);

	}
}
