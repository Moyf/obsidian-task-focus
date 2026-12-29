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
}

export type TaskDisplaySettings = Pick<DecoratorPluginSettings,
	'displayTaskNumber' | 'enableTaskFade' | 'taskScope' | 'highlightFirstTask' | 'fadeLastTask'>;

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
	};
}

export function sameSettings(a: DecoratorPluginSettings, b: DecoratorPluginSettings): boolean {
	return sameDisplaySettings(a, b)
		&& a.scopeProperty === b.scopeProperty && a.limitProperty === b.limitProperty
		&& a.metadataProperty === b.metadataProperty && a.metadataValue === b.metadataValue;
}

export function sameDisplaySettings(a: TaskDisplaySettings, b: TaskDisplaySettings): boolean {
	return a.displayTaskNumber === b.displayTaskNumber && a.enableTaskFade === b.enableTaskFade
		&& a.taskScope === b.taskScope && a.highlightFirstTask === b.highlightFirstTask
		&& a.fadeLastTask === b.fadeLastTask;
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
	return {
		taskScope: isTaskScope(scope) ? scope : global.taskScope,
		displayTaskNumber: isTaskLimit(limit) ? limit : global.displayTaskNumber,
		enableTaskFade: global.enableTaskFade && !revealsTasks(global, own),
		highlightFirstTask: global.highlightFirstTask,
		fadeLastTask: global.fadeLastTask,
	};
}
