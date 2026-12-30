import type { Setting } from 'obsidian';

type LayoutKind = 'text' | 'compact' | 'color' | 'range';

/** Label only the controls this plugin creates; avoid relational CSS invalidation. */
export function markSettingLayout(setting: Setting, kind: LayoutKind): void {
	setting.settingEl.classList.add('task-focus-row-' + kind);
	setting.controlEl.classList.add('task-focus-control-' + kind);
}

/**
 * Preserve the legacy group rule exactly: hide only if at least one setting
 * item is hidden and no non-heading item is visible. Run once after the
 * plugin-owned settings tab is built or its visibility is refreshed.
 * Declarative groups use the host's own visibility predicates.
 */
export function refreshOwnedSettingGroups(container: HTMLElement): void {
	for (const group of Array.from(container.querySelectorAll<HTMLElement>('.setting-group'))) {
		const hasHidden = group.querySelector('.setting-item[hidden]') !== null;
		const hasVisible = group.querySelector('.setting-item:not([hidden], .setting-item-heading)') !== null;
		group.classList.toggle('task-focus-empty-group', hasHidden && !hasVisible);
	}
}
