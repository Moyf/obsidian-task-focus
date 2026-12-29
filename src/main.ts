import { registerTaskCommands } from './task-commands';
import { t } from './i18n';
import { Notice, Platform, Plugin, setIcon } from 'obsidian';
import { normalizeSettings, DecoratorPluginSettings, DecorationSettingTab } from './settings';
import { createTaskMarkerPlugin } from './plugins/taskMarkerPlugin';
import { createNoteSettingsSource } from './plugins/noteSettingsSource';
import { parsePropertyNames, sameSettings, sameRuntimeSettings, savedSettingsRecord } from './settings-values';

export default class DecoratorPlugin extends Plugin {
	settings: DecoratorPluginSettings;
	private readonly taskMarkerExtensions: ReturnType<typeof createTaskMarkerPlugin>[] = [];
	private refreshTimer: number | null = null;
	private disposed = false;
	private settingsTab: DecorationSettingTab | null = null;
	private saveQueue: Promise<void> = Promise.resolve();
	// Preserve opaque saved fields from other builds without treating them as runtime settings.
	private storedData: Record<string, unknown> = {};
	// 创建一个共享的设置对象，用于在扩展中引用
	public sharedSettings: { current: DecoratorPluginSettings } = { current: {} as DecoratorPluginSettings };
	// 状态栏项
	private statusBarItem: HTMLElement | null = null;

	async onload() {
		await this.loadSettings();

		this.loadTaskMarkerExtension();

		// The status bar is only available on desktop.
		if (!Platform.isMobile) {
			this.statusBarItem = this.addStatusBarItem();
			this.updateStatusBarItem();

			// 添加点击事件
			this.statusBarItem.addEventListener('click', (evt: MouseEvent) => {
				evt.preventDefault();
				void this.toggleTaskFade();
			});
		}

		// This adds a settings tab so the user can configure various aspects of the plugin
		this.settingsTab = new DecorationSettingTab(this.app, this);
		this.addSettingTab(this.settingsTab);

		// Add command to toggle task fade effect
		this.addCommand({
			id: 'toggle-task-fade',
			name: t('commandFade'),
			callback: () => this.toggleTaskFade(),
		});
		this.addCommand({
			id: 'toggle-highlight-first',
			name: t('commandFirst'),
			callback: () => this.toggleVisualSwitch('highlightFirstTask'),
		});
		this.addCommand({
			id: 'toggle-fade-last',
			name: t('commandLast'),
			callback: () => this.toggleVisualSwitch('fadeLastTask'),
		});
		registerTaskCommands(this);
	}

	onunload() {
		this.disposed = true;
		this.settingsTab = null;
		if (this.refreshTimer !== null) {
			window.clearTimeout(this.refreshTimer);
			this.refreshTimer = null;
		}
	}

	async loadSettings() {
		this.storedData = savedSettingsRecord(await this.loadData());
		this.settings = normalizeSettings(this.storedData);
	}

	/** Merge one explicit update against the last successful save, in invocation order. */
	saveSettings(update: Partial<DecoratorPluginSettings> | ((previous: Readonly<DecoratorPluginSettings>) => Partial<DecoratorPluginSettings>)): Promise<void> {
		const change = typeof update === 'function' ? update : { ...update };
		const write = this.saveQueue.then(async () => {
			const candidate = { ...this.settings, ...(typeof change === 'function' ? change(this.settings) : change) };
			if (!parsePropertyNames(candidate.scopeProperty, candidate.limitProperty)) throw new Error('Invalid or duplicate property names.');
			const next = normalizeSettings(candidate);
			if (sameSettings(next, this.settings)) return;
			const runtimeChanged = !sameRuntimeSettings(next, this.settings);
			const payload = { ...this.storedData, ...next };
			await this.saveData(payload);
			this.storedData = payload;
			this.settings = next;
			if (this.disposed) return;
			// Refresh errors are not disk-write failures: the settings are already saved.
			try {
				if (runtimeChanged) {
					this.reloadTaskMarkerExtension();
					this.updateStatusBarItem();
				} else {
					// A visibility-only change does not reconfigure editors.
					this.sharedSettings.current = { ...next };
				}
				this.settingsTab?.refreshCommittedSettings();
			} catch (error) {
				console.error('Task Focus settings saved, but refresh failed:', error);
			}
		});
		// A failed write must not block the next independent update or retry.
		this.saveQueue = write.catch(() => undefined);
		return write;
	}

	private async toggleTaskFade() {
		try {
			await this.saveSettings(previous => ({ enableTaskFade: !previous.enableTaskFade }));
		} catch {
			new Notice(t('fadeSaveFailed'));
		}
	}

	private async toggleVisualSwitch(key: 'highlightFirstTask' | 'fadeLastTask') {
		try {
			await this.saveSettings(previous => ({ [key]: !previous[key] }));
		} catch {
			new Notice(t('appearanceSaveFailed'));
		}
	}

	loadTaskMarkerExtension() {
		this.disposed = false;
		this.sharedSettings.current = { ...this.settings };
		this.taskMarkerExtensions.splice(0, this.taskMarkerExtensions.length, createTaskMarkerPlugin(this.sharedSettings, createNoteSettingsSource(this.app)));
		// Obsidian retains the array so it can be reconfigured without touching note text.
		this.registerEditorExtension(this.taskMarkerExtensions);
	}

	reloadTaskMarkerExtension() {
		if (this.disposed) return;
		this.sharedSettings.current = { ...this.settings };
		if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
		// Coalesce rapid setting changes. updateOptions reconfigures all Markdown
		// editors, so do this once, without rewriting their documents or selections.
		this.refreshTimer = window.setTimeout(() => {
			this.refreshTimer = null;
			this.taskMarkerExtensions.splice(0, this.taskMarkerExtensions.length, createTaskMarkerPlugin(this.sharedSettings, createNoteSettingsSource(this.app)));
			this.app.workspace.updateOptions();
		}, 100);
	}

	updateStatusBarItem() {
		if (!this.statusBarItem) return;

		// 清空状态栏项
		this.statusBarItem.empty();

		// 添加 mod-clickable 类，使状态栏项可点击并正确显示 tooltip
		this.statusBarItem.addClass('mod-clickable');

		// 根据当前设置状态设置图标
		const iconEl = this.statusBarItem.createSpan();
		iconEl.addClass('status-bar-item-icon');

		// 设置 tooltip 显示在上方
		this.statusBarItem.setAttribute('data-tooltip-position', 'top');

		// 使用 Obsidian 内置的 Lucide 图标
		// eye 表示查看所有任务（禁用模糊），eye-off 表示启用模糊
		if (this.settings.enableTaskFade) {
			setIcon(iconEl, 'eye-off');
			this.statusBarItem.setAttribute('aria-label', t('statusReveal'));
		} else {
			setIcon(iconEl, 'eye');
			this.statusBarItem.setAttribute('aria-label', t('statusFade'));
		}
	}
}
