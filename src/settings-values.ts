export type TaskScope = 'heading' | 'note';

export interface DecoratorPluginSettings {
	displayTaskNumber: number;
	enableTaskFade: boolean;
	taskScope: TaskScope;
	scopeProperty: string;
	limitProperty: string;
}

export type TaskDisplaySettings = Pick<DecoratorPluginSettings, 'displayTaskNumber' | 'enableTaskFade' | 'taskScope'>;

export const DEFAULT_SETTINGS: DecoratorPluginSettings = {
	displayTaskNumber: 3,
	enableTaskFade: true,
	taskScope: 'heading',
	scopeProperty: 'task-focus-scope',
	limitProperty: 'task-focus-limit',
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

/** Old or malformed saved preferences must not disable the task counter accidentally. */
export function normalizeSettings(value: unknown): DecoratorPluginSettings {
	const stored = value && typeof value === 'object' ? value as Partial<DecoratorPluginSettings> : {};
	const properties = parsePropertyNames(
		typeof stored.scopeProperty === 'string' ? stored.scopeProperty : '',
		typeof stored.limitProperty === 'string' ? stored.limitProperty : '',
	) ?? { scopeProperty: DEFAULT_SETTINGS.scopeProperty, limitProperty: DEFAULT_SETTINGS.limitProperty };
	return {
		displayTaskNumber: isTaskLimit(stored.displayTaskNumber) ? stored.displayTaskNumber : DEFAULT_SETTINGS.displayTaskNumber,
		enableTaskFade: typeof stored.enableTaskFade === 'boolean'
			? stored.enableTaskFade : DEFAULT_SETTINGS.enableTaskFade,
		taskScope: isTaskScope(stored.taskScope) ? stored.taskScope : DEFAULT_SETTINGS.taskScope,
		...properties,
	};
}

export function sameSettings(a: DecoratorPluginSettings, b: DecoratorPluginSettings): boolean {
	return a.displayTaskNumber === b.displayTaskNumber && a.enableTaskFade === b.enableTaskFade
		&& a.taskScope === b.taskScope && a.scopeProperty === b.scopeProperty && a.limitProperty === b.limitProperty;
}

export function sameDisplaySettings(a: TaskDisplaySettings, b: TaskDisplaySettings): boolean {
	return a.displayTaskNumber === b.displayTaskNumber && a.enableTaskFade === b.enableTaskFade && a.taskScope === b.taskScope;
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
		enableTaskFade: global.enableTaskFade,
	};
}
