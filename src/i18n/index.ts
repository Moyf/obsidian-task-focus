import * as obsidian from 'obsidian';
import en, { type Catalog, type MessageKey } from './en';
import zh from './zh';
import zhTW from './zh-TW';
import ja from './ja';

export type { MessageKey } from './en';

export type Locale = 'en' | 'zh' | 'zh-TW' | 'ja';
export const catalogs: Record<Locale, Catalog> = { en, zh, 'zh-TW': zhTW, ja };

/** Official host language codes are en, zh, zh-TW, ja; accept common aliases. */
export function resolveLocale(language: unknown): Locale {
	if (typeof language !== 'string') return 'en';
	const tag = language.trim().toLowerCase().replace(/_/g, '-');
	if (/^zh(?:-hant(?:-|$)|-(?:tw|hk|mo)(?:-|$))/.test(tag)) return 'zh-TW';
	if (tag === 'zh' || /^zh(?:-hans(?:-|$)|-(?:cn|sg)(?:-|$))/.test(tag)) return 'zh';
	if (tag === 'ja' || tag.startsWith('ja-')) return 'ja';
	return 'en';
}

/** getLanguage is public from Obsidian 1.8.7. Older hosts use English. */
function getLocale(): Locale {
	const host: { getLanguage?: () => string } = obsidian;
	return resolveLocale(typeof host.getLanguage === 'function' ? host.getLanguage() : undefined);
}

type CountKey = 'countInvalid';
export function t(key: Exclude<MessageKey, CountKey>): string;
export function t(key: CountKey, count: number): string;
export function t(key: MessageKey, count?: number): string {
	const message = catalogs[getLocale()][key];
	return key === 'countInvalid' ? message.replace('{count}', String(count)) : message;
}
