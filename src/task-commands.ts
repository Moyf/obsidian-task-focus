import { Modal, Notice, Setting, requireApiVersion, type TFile } from 'obsidian';
import type DecoratorPlugin from './main';
import { t } from './i18n';
import { isTaskLimit, parseDisplayTaskNumber, type DecoratorPluginSettings } from './settings-values';
import { applyOverride, PropertyConflict, type NoteChange } from './note-overrides';
import { sortEditorList } from './task-sort';

const noteCommands = {
	reveal: ['configure-note-reveal', 'commandReveal'],
	scope: ['configure-note-scope', 'commandScope'],
	limit: ['configure-note-limit', 'commandLimit'],
} as const;

export function registerTaskCommands(plugin: DecoratorPlugin): void {
	for (const mode of ['completed', 'priority'] as const) {
		plugin.addCommand({
			id: 'sort-list-' + mode,
			name: t(mode === 'completed' ? 'commandCompleted' : 'commandPriority'),
			editorCallback: editor => {
				if (!sortEditorList(editor, mode)) new Notice(t('sortUnchanged'));
			},
		});
	}
	for (const kind of ['reveal', 'scope', 'limit'] as const) {
		const [id, name] = noteCommands[kind];
		plugin.addCommand({
			id, name: t(name),
			checkCallback: checking => {
				const file = plugin.app.workspace.getActiveFile();
				if (!file || file.extension !== 'md' || !requireApiVersion('1.4.4')) return false;
				if (!checking) new NoteOverrideModal(plugin, file, kind).open();
				return true;
			},
		});
	}
}

class NoteOverrideModal extends Modal {
	private pending = false;
	private readonly settings: DecoratorPluginSettings;

	constructor(private plugin: DecoratorPlugin, private file: TFile, private kind: NoteChange['kind']) {
		super(plugin.app);
		this.settings = plugin.settings;
	}

	onOpen(): void {
		const { contentEl, settings, kind } = this;
		this.titleEl.setText(t(noteCommands[kind][1]));
		contentEl.createEl('p', { text: this.file.basename });
		if (kind === 'limit') {
			const existing: unknown = this.app.metadataCache.getFileCache(this.file)?.frontmatter?.[settings.limitProperty];
			const initial = isTaskLimit(existing) ? existing : settings.displayTaskNumber;
			const row = new Setting(contentEl).setName(t('countName')).setDesc(settings.limitProperty);
			row.addText(text => {
				const input = text.inputEl;
				input.type = 'number';
				input.min = '1';
				input.step = '1';
				input.value = String(initial);
				input.setAttribute('aria-label', t('countName'));
				const apply = () => {
					const value = parseDisplayTaskNumber(input.value);
					if (value === null) {
						new Notice(t('countInvalid', initial));
						input.focus();
						return;
					}
					void this.save({ kind, value });
				};
				input.addEventListener('keydown', event => {
					if (event.key === 'Enter' && !event.isComposing) {
						event.preventDefault();
						apply();
					}
				});
				row.addButton(button => { button.setButtonText(t('apply')).setCta().onClick(apply); });
			});
		} else if (kind === 'scope') {
			const row = new Setting(contentEl).setName(t('scopeName')).setDesc(settings.scopeProperty);
			for (const value of ['heading', 'note'] as const) {
				row.addButton(button => {
					button.setButtonText(t(value === 'heading' ? 'scopeHeading' : 'scopeNote'))
						.onClick(() => this.save({ kind, value }));
				});
			}
		} else {
			new Setting(contentEl).setName(t('showAll')).setDesc(settings.metadataProperty)
				.addButton(button => { button.setButtonText(t('apply')).setCta().onClick(() => this.save({ kind, value: true })); });
		}
		new Setting(contentEl)
			.addButton(button => { button.setButtonText(t('followGlobal')).onClick(() => this.save({ kind, value: null })); })
			.addButton(button => { button.setButtonText(t('cancel')).onClick(() => { this.close(); }); });
	}

	private async save(change: NoteChange): Promise<void> {
		if (this.pending) return;
		this.pending = true;
		try {
			if (this.app.workspace.getActiveFile() !== this.file || this.plugin.settings !== this.settings) {
				throw new PropertyConflict();
			}
			if (!requireApiVersion('1.4.4')) return;
			await this.app.fileManager.processFrontMatter(this.file, (data: Record<string, unknown>) => {
				applyOverride(data, this.settings, change);
			});
			this.close();
			new Notice(t('noteSaved'));
		} catch (error) {
			new Notice(t(error instanceof PropertyConflict ? 'noteConflict' : 'noteFailed'));
		} finally {
			this.pending = false;
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
