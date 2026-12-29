import { normalizeColor, type TaskDisplaySettings } from '../settings-values';

/**
 * The default does not emit styles: the stock or user-customized stylesheet
 * remains in charge. Explicit options override only first-task decorations,
 * including restored user themes with important background declarations.
 */
export function firstTaskStyle(settings: TaskDisplaySettings): string {
	if (!settings.highlightFirstTask) return '';
	const declarations: string[] = [];
	if (settings.firstTaskTextColorEnabled) {
		declarations.push('color:' + (normalizeColor(settings.firstTaskTextColor) ?? 'var(--text-accent)') + ' !important');
	}
	if (!settings.firstTaskBackgroundEnabled) {
		declarations.push('background-color:transparent !important');
	} else {
		let color = normalizeColor(settings.firstTaskBackgroundColor);
		if (settings.backgroundOpacity != null) {
			const base = color ?? 'var(--task-focus-background, #e7946d)';
			color = 'color-mix(in srgb, ' + base + ' ' + String(settings.backgroundOpacity) + '%, transparent)';
		}
		if (color) declarations.push('background-color:' + color + ' !important');
	}
	if (settings.firstTaskBold) declarations.push('font-weight:bold');
	return declarations.join(';');
}
