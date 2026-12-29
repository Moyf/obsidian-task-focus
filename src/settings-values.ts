export type TaskScope = 'heading' | 'note';

type MetadataValue = string | number | boolean;

export interface DecoratorPluginSettings {
	displayTaskNumber: number;
	enableTaskFade: boolean;
	taskScope: TaskScope;
	scopeProperty: string;
	limitProperty: string;
	highlightFirstTask: boolean;
	fadeLastTask: boolean;
	metadataProperty: string;
	metadataValue: MetadataValue;
	showCustomNoteProperties: boolean;
	firstTaskTextColorEnabled: boolean;
	firstTaskTextColor: string | null;
	firstTaskBackgroundEnabled: boolean;
	firstTaskBackgroundColor: string | null;
	firstTaskBold: boolean;
	backgroundOpacity: number | null;
	fadeOpacity: number | null;
	lastTaskOpacity: number | null;
}

export type TaskDisplaySettings = Pick<DecoratorPluginSettings,
	'displayTaskNumber' | 'enableTaskFade' | 'taskScope' | 'highlightFirstTask' | 'fadeLastTask'
	| 'firstTaskTextColorEnabled' | 'firstTaskTextColor' | 'firstTaskBackgroundEnabled'
	| 'firstTaskBackgroundColor' | 'firstTaskBold' | 'backgroundOpacity' | 'fadeOpacity' | 'lastTaskOpacity'>;

export const DEFAULT_SETTINGS: DecoratorPluginSettings = {
	displayTaskNumber: 3,
	enableTaskFade: true,
	taskScope: 'heading',
	scopeProperty: 'task_scope',
	limitProperty: 'task_limit',
	highlightFirstTask: true,
	fadeLastTask: true,
	metadataProperty: 'reveal_tasks',
	metadataValue: true,
	showCustomNoteProperties: false,
	firstTaskTextColorEnabled: false,
	firstTaskTextColor: null,
	firstTaskBackgroundEnabled: true,
	firstTaskBackgroundColor: null,
	firstTaskBold: false,
	backgroundOpacity: null,
	fadeOpacity: null,
	lastTaskOpacity: null,
};

/** A task count must be an exact, positive safe integer, not a parsed prefix. */
export function parseDisplayTaskNumber(input: string): number | null {
	const value = input.trim();
	if (!/^\d+$/.test(value)) return null;
	const number = Number(value);
	return isTaskLimit(number) ? number : null;
}

export function isTaskLimit(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function isTaskScope(value: unknown): value is TaskScope {
	return value === 'heading' || value === 'note';
}

type PropertyNames = Pick<DecoratorPluginSettings, 'scopeProperty' | 'limitProperty'>;

/** Blank restores the default; accept safe plain YAML key names including Unicode. */
export function parsePropertyNames(scope: string, limit: string): PropertyNames | null {
	const scopeProperty = scope.trim() || DEFAULT_SETTINGS.scopeProperty;
	const limitProperty = limit.trim() || DEFAULT_SETTINGS.limitProperty;
	const safeKey = new RegExp('^[\\p{L}\\p{N}_][\\p{L}\\p{N}\\p{M}_. -]*$', 'u');
	if (!safeKey.test(scopeProperty) || !safeKey.test(limitProperty)
		|| scopeProperty.toLowerCase() === limitProperty.toLowerCase()) return null;
	return { scopeProperty, limitProperty };
}

function isMetadataValue(value: unknown): value is MetadataValue {
	return typeof value === 'string' || typeof value === 'boolean'
		|| (typeof value === 'number' && Number.isFinite(value));
}

function opacity(value: unknown): number | null {
	return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100 ? value : null;
}

/** Accept one color token only. CSS variable names are case sensitive. */
export function normalizeColor(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	if (/^#[\da-f]{3,4}$|^#[\da-f]{6}([\da-f]{2})?$/i.test(value)) return value.toLowerCase();
	return /^var\(--[\w-]+\)$/.test(value) ? value : null;
}

function booleanPreference(value: unknown, fallback: boolean): boolean {
	return typeof value === 'boolean' ? value : fallback;
}

/** Read saved JSON without letting unknown fields enter the runtime settings. */
export function savedSettingsRecord(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value)
		? { ...value as Record<string, unknown> } : {};
}

/** Old or malformed saved preferences must not disable the task counter accidentally. */
export function normalizeSettings(value: unknown): DecoratorPluginSettings {
	const stored = savedSettingsRecord(value);
	const scope = typeof stored.scopeProperty === 'string' ? stored.scopeProperty.trim() : '';
	const limit = typeof stored.limitProperty === 'string' ? stored.limitProperty.trim() : '';
	// A valid partial preference from a preview may use the other field's new
	// default as its explicit key. Keep that key and fall back to the previous
	// default only for the missing/blank counterpart. Two explicit duplicate
	// keys remain invalid; the UI's atomic Apply validation is unchanged.
	const properties = parsePropertyNames(scope, limit)
		?? (!limit && scope.toLowerCase() === DEFAULT_SETTINGS.limitProperty.toLowerCase()
			? parsePropertyNames(scope, 'task-focus-limit') : null)
		?? (!scope && limit.toLowerCase() === DEFAULT_SETTINGS.scopeProperty.toLowerCase()
			? parsePropertyNames('task-focus-scope', limit) : null)
		?? { scopeProperty: DEFAULT_SETTINGS.scopeProperty, limitProperty: DEFAULT_SETTINGS.limitProperty };
	return {
		displayTaskNumber: isTaskLimit(stored.displayTaskNumber) ? stored.displayTaskNumber : DEFAULT_SETTINGS.displayTaskNumber,
		enableTaskFade: typeof stored.enableTaskFade === 'boolean'
			? stored.enableTaskFade : DEFAULT_SETTINGS.enableTaskFade,
		taskScope: isTaskScope(stored.taskScope) ? stored.taskScope : DEFAULT_SETTINGS.taskScope,
		...properties,
		highlightFirstTask: typeof stored.highlightFirstTask === 'boolean'
			? stored.highlightFirstTask : DEFAULT_SETTINGS.highlightFirstTask,
		fadeLastTask: typeof stored.fadeLastTask === 'boolean'
			? stored.fadeLastTask : DEFAULT_SETTINGS.fadeLastTask,
		metadataProperty: typeof stored.metadataProperty === 'string' && stored.metadataProperty.trim()
			? stored.metadataProperty : DEFAULT_SETTINGS.metadataProperty,
		metadataValue: isMetadataValue(stored.metadataValue) ? stored.metadataValue : DEFAULT_SETTINGS.metadataValue,
		showCustomNoteProperties: booleanPreference(stored.showCustomNoteProperties, DEFAULT_SETTINGS.showCustomNoteProperties),
		firstTaskTextColorEnabled: booleanPreference(stored.firstTaskTextColorEnabled, DEFAULT_SETTINGS.firstTaskTextColorEnabled),
		firstTaskTextColor: normalizeColor(stored.firstTaskTextColor),
		firstTaskBackgroundEnabled: booleanPreference(stored.firstTaskBackgroundEnabled, DEFAULT_SETTINGS.firstTaskBackgroundEnabled),
		firstTaskBackgroundColor: normalizeColor(stored.firstTaskBackgroundColor),
		firstTaskBold: booleanPreference(stored.firstTaskBold, DEFAULT_SETTINGS.firstTaskBold),
		backgroundOpacity: opacity(stored.backgroundOpacity),
		fadeOpacity: opacity(stored.fadeOpacity),
		lastTaskOpacity: opacity(stored.lastTaskOpacity),
	};
}

export function sameSettings(a: DecoratorPluginSettings, b: DecoratorPluginSettings): boolean {
	return a.showCustomNoteProperties === b.showCustomNoteProperties && sameRuntimeSettings(a, b);
}

/** The controls visibility is not part of the editor decoration configuration. */
export function sameRuntimeSettings(a: DecoratorPluginSettings, b: DecoratorPluginSettings): boolean {
	return sameDisplaySettings(a, b)
		&& a.scopeProperty === b.scopeProperty && a.limitProperty === b.limitProperty
		&& a.metadataProperty === b.metadataProperty && a.metadataValue === b.metadataValue;
}

export function sameDisplaySettings(a: TaskDisplaySettings, b: TaskDisplaySettings): boolean {
	return a.displayTaskNumber === b.displayTaskNumber && a.enableTaskFade === b.enableTaskFade
		&& a.taskScope === b.taskScope && a.highlightFirstTask === b.highlightFirstTask
		&& a.fadeLastTask === b.fadeLastTask
		&& a.firstTaskTextColorEnabled === b.firstTaskTextColorEnabled
		&& a.firstTaskTextColor === b.firstTaskTextColor
		&& a.firstTaskBackgroundEnabled === b.firstTaskBackgroundEnabled
		&& a.firstTaskBackgroundColor === b.firstTaskBackgroundColor
		&& a.firstTaskBold === b.firstTaskBold
		&& a.backgroundOpacity === b.backgroundOpacity
		&& a.fadeOpacity === b.fadeOpacity
		&& a.lastTaskOpacity === b.lastTaskOpacity;
}

/** Older builds treated an explicit reveal_tasks boolean as the highest-priority override.
 * A configurable checkbox ignores metadataValue; text/number and list matches compare primitive values.
 */
function revealsTasks(global: DecoratorPluginSettings, own: (key: string) => unknown): boolean {
	const legacy = own('reveal_tasks');
	if (typeof legacy === 'boolean') return legacy;
	const value = own(global.metadataProperty);
	if (typeof value === 'boolean') return value;
	const matches = (item: unknown): boolean => isMetadataValue(item) && String(item) === String(global.metadataValue);
	return Array.isArray(value) ? value.some(matches) : matches(value);
}

/** Apply each valid property independently. Only own exact keys are read. */
export function effectiveTaskSettings(global: DecoratorPluginSettings, frontmatter?: Record<string, unknown>): TaskDisplaySettings {
	const own = (key: string): unknown => frontmatter && Object.prototype.hasOwnProperty.call(frontmatter, key)
		? frontmatter[key] : undefined;
	const scope = own(global.scopeProperty);
	const limit = own(global.limitProperty);
	const reveal = revealsTasks(global, own);
	return {
		taskScope: isTaskScope(scope) ? scope : global.taskScope,
		displayTaskNumber: isTaskLimit(limit) ? limit : global.displayTaskNumber,
		enableTaskFade: global.enableTaskFade && !reveal,
		highlightFirstTask: global.highlightFirstTask,
		fadeLastTask: global.fadeLastTask && !reveal,
		firstTaskTextColorEnabled: global.firstTaskTextColorEnabled,
		firstTaskTextColor: global.firstTaskTextColor,
		firstTaskBackgroundEnabled: global.firstTaskBackgroundEnabled,
		firstTaskBackgroundColor: global.firstTaskBackgroundColor,
		firstTaskBold: global.firstTaskBold,
		backgroundOpacity: global.backgroundOpacity,
		fadeOpacity: global.fadeOpacity,
		lastTaskOpacity: global.lastTaskOpacity,
	};
}
