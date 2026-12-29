import { normalizeHexColor, type TaskDisplaySettings } from '../settings-values';

/**
 * The default does not emit styles: the stock or user-customized stylesheet
 * remains in charge. Explicit options override only first-task decorations,
 * including restored user themes with important background declarations.
 */
export function firstTaskStyle(settings: TaskDisplaySettings): string {
	if (!settings.highlightFirstTask) return '';
	const declarations: string[] = [];
	if (settings.firstTaskTextColorEnabled) {
		declarations.push('color:' + (normalizeHexColor(settings.firstTaskTextColor) ?? 'var(--text-accent)') + ' !important');
	}
	if (!settings.firstTaskBackgroundEnabled) {
		declarations.push('background-color:transparent !important');
	} else {
		const color = normalizeHexColor(settings.firstTaskBackgroundColor);
		if (color) declarations.push('background-color:' + color + ' !important');
	}
	if (settings.firstTaskBold) declarations.push('font-weight:bold');
	if (settings.firstTaskUnderline) declarations.push('text-decoration-line:underline');
	return declarations.join(';');
}
