import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';

// Preview only. Keep the installed manifest and personal editor styles.
const { VAULT_PATH } = parseEnv(await readFile('../.env', 'utf8'));
if (!VAULT_PATH) throw Error('Missing VAULT_PATH in ../.env');
const source = JSON.parse(await readFile('manifest.json', 'utf8'));
const target = resolve('..', VAULT_PATH, '.obsidian', 'plugins', source.id);
const installed = JSON.parse(await readFile(join(target, 'manifest.json'), 'utf8'));
if (installed.id !== source.id || installed.name !== source.name ||
    ![source.version, '0.2.0'].includes(installed.version)) {
	throw Error('Unverified local installation. Check plugin ID and version.');
}
const marker = '/* Task Focus controls */';
const cssPath = join(target, 'styles.css');
const original = await readFile(cssPath, 'utf8');
const css = await readFile('styles.css', 'utf8');
const end = '/* End Task Focus controls */';
const start = original.indexOf(marker);
const stop = original.indexOf(end);
if (!css.includes(marker) || (start >= 0 && stop < start)) throw Error('Invalid CSS section');
const prefix = start < 0 ? original : original.slice(0, start);
const suffix = start < 0 ? '' : original.slice(stop + end.length);
const accent = prefix.includes('--bg-opacity: 0.3') && prefix.includes('var(--color-accent)');
const defaults = accent ? [
	'.task-focus-settings { --task-focus-default-backgroundOpacity: 30; --task-focus-default-lastTaskOpacity: 40; }',
	'.task-marker-highlight.task-num-1 { --task-focus-background: var(--color-accent); }',
].join('\n') : '';
const merged = prefix.trimEnd() + '\n\n' + css.slice(css.indexOf(marker)) + defaults + '\n' + end + suffix;
await writeFile(cssPath, merged);
await writeFile(join(target, '.hotreload'), '', { flag: 'a' });
await copyFile('main.js', join(target, 'main.js'));
console.log('Local preview installed in', target, 'retaining version', installed.version);
