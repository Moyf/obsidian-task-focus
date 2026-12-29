import * as obsidian from 'obsidian';
import { Setting } from 'obsidian';

/**
 * SettingGroup is public from Obsidian 1.11.0 onward. The plugin's pinned
 * development types predate it; model only the optional public API we use.
 */
interface NativeSettingGroup {
	setHeading(heading: string): NativeSettingGroup;
	addSetting(render: (setting: Setting) => void): NativeSettingGroup;
}

type NativeSettingGroupConstructor = new (container: HTMLElement) => NativeSettingGroup;
export type CreateSetting = () => Setting;

/** Native grouped rows on current Obsidian; standard accessible headings on older hosts. */
export function createSettingSection(container: HTMLElement, heading?: string): CreateSetting {
	const host: { Setting: typeof Setting; SettingGroup?: NativeSettingGroupConstructor } = obsidian;
	const Group = host.SettingGroup;
	if (typeof Group === 'function') {
		const group = new Group(container);
		if (heading) group.setHeading(heading);
		return () => {
			// addSetting creates the row and invokes its builder synchronously.
			let row!: Setting;
			group.addSetting(setting => { row = setting; });
			return row;
		};
	}
	if (heading) {
		const sectionHeading = new Setting(container).setName(heading).setHeading();
		// Older hosts style the row as a heading; make its name discoverable to
		// assistive technology too (without depending on newer grouping classes).
		sectionHeading.nameEl.setAttribute('role', 'heading');
		sectionHeading.nameEl.setAttribute('aria-level', '2');
	}
	return () => new Setting(container);
}
