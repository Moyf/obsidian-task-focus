import type { Setting } from 'obsidian';
import type DecoratorPlugin from './main';
import { t } from './i18n';
import type { MessageKey } from './i18n/en';
import { addColorInput, addOpacity, bindBooleanSetting } from './appearance-settings-ui';
import { addPropertyControls } from './property-settings-ui';
import { addRevealControls } from './legacy-settings-ui';

type Key = Exclude<MessageKey, 'countInvalid'>;
type Sync = () => void;
type Render = (row: Setting, sync: Sync[]) => void;
type Visible = () => boolean;

// Public 1.13 definition subset. Keep the pre-1.13 display path usable.
interface Row {
	name: string;
	desc?: string;
	aliases?: string[];
	visible?: Visible;
	render: (setting: Setting, group: object) => Sync;
}
interface Page {
	type: 'page';
	name: string;
	desc: string;
	visible?: Visible;
	items: Group[];
}
interface Group {
	type: 'group';
	heading?: string;
	cls: string;
	visible?: Visible;
	items: (Row | Page)[];
}

export function buildDefinitions(plugin: DecoratorPlugin, active: Set<Sync>, count: Render, scope: Render): Group[] {
	const group = (items: (Row | Page)[], heading?: Key, visible?: Visible): Group => ({
		type: 'group', cls: 'task-focus-settings', heading: heading && t(heading), visible, items,
	});
	const row = (name: Key, desc: Key | undefined, bind: Render, visible?: Visible, aliases?: string[]): Row => ({
		name: t(name), desc: desc && t(desc), visible, aliases,
		render(setting) {
			const callbacks: Sync[] = [];
			bind(setting, callbacks);
			const refresh = () => { callbacks.forEach(fn => { fn(); }); };
			active.add(refresh);
			return () => { active.delete(refresh); };
		},
	});
	const toggle = (name: Key, desc: Key | undefined, key: Parameters<typeof bindBooleanSetting>[3],
		failure: Key, visible?: Visible) => row(name, desc,
		(setting, sync) => { bindBooleanSetting(setting, plugin, sync, key, failure); }, visible);
	const opacity = (key: Parameters<typeof addOpacity>[3], fallback: number, visible: Visible) =>
		row(key, undefined, (setting, sync) => { addOpacity(() => setting, plugin, sync, key, fallback, visible); }, visible);
	const first = () => plugin.settings.highlightFirstTask;
	const text = () => first() && plugin.settings.firstTaskTextColorEnabled;
	const background = () => first() && plugin.settings.firstTaskBackgroundEnabled;
	const last = () => plugin.settings.fadeLastTask;
	const blur = () => plugin.settings.enableTaskFade;
	const dim = () => last() || blur();
	const properties = () => plugin.settings.showCustomNoteProperties;

	// Paired text fields share validation and one atomic Apply. Keep each row
	// searchable, and isolate drafts between simultaneous settings documents.
	function propertyGroup(heading: Key, fields: [Key, Key, string?][], bind: typeof addPropertyControls): Group {
		const instances = new WeakMap<object, Map<number, Setting>>();
		return group(fields.map(([name, desc, alias], index) => ({
			name: t(name), desc: t(desc), aliases: alias ? [alias] : [], visible: properties,
			render(setting: Setting, parent: object) {
				const rows = instances.get(parent) ?? new Map<number, Setting>();
				instances.set(parent, rows);
				rows.set(index, setting);
				const callbacks: Sync[] = [];
				if (rows.size === fields.length) {
					let next = 0;
					bind(() => {
						const field = rows.get(next++);
						if (!field) throw new Error('Missing property control');
						return field;
					}, plugin, callbacks);
				}
				const refresh = () => { callbacks.forEach(fn => { fn(); }); };
				active.add(refresh);
				return () => {
					active.delete(refresh);
					if (rows.get(index) === setting) rows.delete(index);
				};
			},
		})), heading, properties);
	}

	return [
		group([
			row('countName', 'countDesc', count),
			row('scopeName', 'scopeDesc', scope),
			toggle('firstName', 'firstDesc', 'highlightFirstTask', 'firstSaveFailed'),
			toggle('lastName', 'lastDesc', 'fadeLastTask', 'lastSaveFailed'),
			toggle('fadeName', 'fadeDesc', 'enableTaskFade', 'fadeSaveFailed'),
		]),
		group([
			{
				type: 'page', name: t('firstPage'), desc: t('firstPageDesc'), visible: first,
				items: [group([
					toggle('firstTextColorName', 'firstTextColorDesc', 'firstTaskTextColorEnabled', 'firstStyleSaveFailed', first),
					row('firstTextColorPicker', 'colorHint', (setting, sync) =>
						{ addColorInput(setting, plugin, sync, 'firstTaskTextColorEnabled', 'firstTaskTextColor', 'firstTextColorPicker', '#7f6df2'); }, text),
					toggle('firstBackgroundName', 'firstBackgroundDesc', 'firstTaskBackgroundEnabled', 'firstStyleSaveFailed', first),
					row('firstBackgroundPicker', 'colorHint', (setting, sync) =>
						{ addColorInput(setting, plugin, sync, 'firstTaskBackgroundEnabled', 'firstTaskBackgroundColor', 'firstBackgroundPicker', '#e7946d'); }, background),
					opacity('backgroundOpacity', 34, background),
					toggle('firstBoldName', undefined, 'firstTaskBold', 'firstStyleSaveFailed', first),
				], undefined, first)],
			},
			{
				type: 'page', name: t('dimPage'), desc: t('dimPageDesc'), visible: dim,
				items: [group([opacity('lastTaskOpacity', 60, last), opacity('fadeOpacity', 30, blur)], undefined, dim)],
			},
		], 'stylesGroup', () => first() || dim()),
		group([
			toggle('customPropertiesName', 'customPropertiesDesc', 'showCustomNoteProperties', 'customPropertiesSaveFailed'),
			{
				type: 'page', name: t('propertyPage'), desc: t('propertyPageDesc'), visible: properties,
				items: [
					propertyGroup('revealGroup', [
						['revealPropertyName', 'revealPropertyDesc', 'reveal_tasks'],
						['revealValueName', 'revealValueDesc'], ['saveRevealName', 'saveRevealDesc'],
					], addRevealControls),
					propertyGroup('propertiesGroup', [
						['scopePropertyName', 'scopePropertyDesc', 'task_scope'],
						['limitPropertyName', 'limitPropertyDesc', 'task_limit'], ['savePropertyNamesName', 'savePropertyNamesDesc'],
					], addPropertyControls),
				],
			},
		], 'noteGroup'),
	];
}
