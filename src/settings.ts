import { buildDefinitions } from './setting-definitions';
import { t } from './i18n';
import { App, Notice, PluginSettingTab, type Setting } from 'obsidian';
import type DecoratorPlugin from './main';
import { isTaskScope, parseDisplayTaskNumber } from './settings-values';
import { addPropertyControls } from './property-settings-ui';
import { addAppearanceControls, addDisplaySwitches, addRevealControls } from './legacy-settings-ui';
import { createSettingSection } from './setting-section';
import { bindBooleanSetting } from './appearance-settings-ui';
import { markSettingLayout, refreshOwnedSettingGroups } from './settings-layout';

export { DEFAULT_SETTINGS, normalizeSettings } from './settings-values';
export type { DecoratorPluginSettings } from './settings-values';

export class DecorationSettingTab extends PluginSettingTab {
	icon = 'list-checks';
	plugin: DecoratorPlugin;
	private readonly nativeControls = new Set<() => void>();

	getSettingDefinitions() {
		return buildDefinitions(this.plugin, this.nativeControls,
			(row, sync) => { this.renderCount(row, sync); }, (row, sync) => { this.renderScope(row, sync); });
	}
	private syncCommittedControls: (() => void)[] = [];

	constructor(app: App, plugin: DecoratorPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	refreshCommittedSettings(): void {
		this.syncCommittedControls.forEach(sync => { sync(); });
		this.nativeControls.forEach(sync => { sync(); });
		// The pinned Obsidian 1.10 types predate the declarative API.
		const tab = this as this & { refreshDomState?: () => void };
		tab.refreshDomState?.();
		// The legacy display path owns these groups; declarative pages use the
		// host's visibility predicates instead, including in other windows.
		if (this.syncCommittedControls.length) refreshOwnedSettingGroups(this.containerEl);
	}

	hide(): void {
		this.syncCommittedControls = [];
	}

	display(): void {
		this.syncCommittedControls = [];
		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass('task-focus-settings');
		const appearance = createSettingSection(containerEl);

		this.renderCount(appearance(), this.syncCommittedControls);
		this.renderScope(appearance(), this.syncCommittedControls);
		addDisplaySwitches(appearance, this.plugin, this.syncCommittedControls);
		const styles = createSettingSection(containerEl, t('stylesGroup'));
		addAppearanceControls(styles, this.plugin, this.syncCommittedControls);
		const note = createSettingSection(containerEl, t('noteGroup'));
		const showPropertyControls = note().setName(t('customPropertiesName')).setDesc(t('customPropertiesDesc'));
		const propertyControls = containerEl.createDiv('task-focus-properties');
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
		refreshOwnedSettingGroups(containerEl);
	}

	private renderCount(countSetting: Setting, sync: (() => void)[]): void {
		countSetting
			.setName(t('countName'))
			.setDesc(t('countDesc'));

		countSetting.addText(text => {
			text.setPlaceholder('3').setValue(String(this.plugin.settings.displayTaskNumber));
			const input = text.inputEl;
			input.type = 'number';
			markSettingLayout(countSetting, 'compact');
			input.min = '1';
			input.step = '1';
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

			sync.push(() => {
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
	}

	private renderScope(scopeSetting: Setting, sync: (() => void)[]): void {
		scopeSetting
			.setName(t('scopeName'))
			.setDesc(t('scopeDesc'))
			.addDropdown(dropdown => {
				markSettingLayout(scopeSetting, 'compact');
				let revision = 0;
				let pending = false;
				sync.push(() => {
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
	}
}
