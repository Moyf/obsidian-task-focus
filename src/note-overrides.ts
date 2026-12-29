import { isTaskLimit, isTaskScope, type DecoratorPluginSettings } from './settings-values';

export type NoteChange =
	| { kind: 'reveal'; value: true | null }
	| { kind: 'scope'; value: 'heading' | 'note' | null }
	| { kind: 'limit'; value: number | null };

type Properties = Record<string, unknown>;
const legacy = 'reveal_tasks';
const owns = (record: Properties, key: string) => Object.prototype.hasOwnProperty.call(record, key);

export class PropertyConflict extends Error {}

/** Only change the requested override. Reject ambiguous mappings before any mutation. */
export function applyOverride(data: Properties, settings: DecoratorPluginSettings, change: NoteChange): void {
	const { scopeProperty, limitProperty, metadataProperty, metadataValue } = settings;
	const keys = [scopeProperty, limitProperty, metadataProperty];
	const normalized = keys.map(key => key.toLowerCase());
	if (new Set(normalized).size !== 3 || normalized.slice(0, 2).includes(legacy)
		|| keys.some(key => Object.prototype.hasOwnProperty.call(Object.prototype, key)
			|| key === 'prototype' || /[\r\n]/.test(key))) throw new PropertyConflict();

	const key = change.kind === 'scope' ? scopeProperty : change.kind === 'limit' ? limitProperty : metadataProperty;
	const current = owns(data, key) ? data[key] : undefined;
	if (change.kind !== 'reveal') {
		const valid = change.kind === 'scope' ? isTaskScope : isTaskLimit;
		if ((current != null && !valid(current)) || (change.value !== null && !valid(change.value))) {
			throw new PropertyConflict();
		}
		if (change.value === null) Reflect.deleteProperty(data, key);
		else data[key] = change.value;
		return;
	}

	const hasLegacy = owns(data, legacy) && typeof data[legacy] === 'boolean';
	const matches = (item: unknown) => (typeof item === 'string' || typeof item === 'number'
		|| typeof item === 'boolean') && String(item) === String(metadataValue);
	if (change.value === null) {
		if (hasLegacy) Reflect.deleteProperty(data, legacy);
		if (Array.isArray(current)) {
			const rest: unknown[] = current.filter(item => !matches(item));
			if (rest.length === current.length) return;
			if (rest.length) data[key] = rest;
			else Reflect.deleteProperty(data, key);
		} else if (typeof current === 'boolean' || matches(current)) Reflect.deleteProperty(data, key);
		return;
	}

	if (hasLegacy) data[legacy] = true;
	else if (Array.isArray(current)) {
		if (!current.some(matches)) data[key] = [...current as unknown[], metadataValue];
	} else if (typeof current === 'boolean') data[key] = true;
	else if (current == null) data[key] = typeof metadataValue === 'boolean' ? true : metadataValue;
	else if (!matches(current)) throw new PropertyConflict();
}
