import type { Editor } from 'obsidian';

interface Item {
	line: number;
	indent: number;
	content: number;
	rank: number | null;
	children: Part[];
}
type Part = Item | number;
export type SortMode = 'completed' | 'priority';

const priorities = ['🔺', '⏫', '🔼', '', '🔽', '⏬'];
const bullet = /^([ \t]*)([-+*]|\d{1,9}[.)])([ \t]+)(.*)$/;
const fence = /^([~]{3,}|`{3,})(.*)$/;

function taskRank(body: string, mode: SortMode): number | null {
	const task = /^\[([^[\]])\](?:[ \t]|$)/.exec(body);
	if (!task) return null;
	const text = body.trimEnd().replace(/\uFE0F/g, '');
	if (text.endsWith('✅')) return 7;
	if (/^[xX-]$/.test(task[1] ?? '') || text.includes('✅')) return 6;
	if (mode === 'completed') return 0;
	return priorities.indexOf(/(🔺|⏫|🔼|🔽|⏬)$/.exec(text)?.[1] ?? '');
}

function width(indent: string): number {
	let col = 0;
	for (const ch of indent) col += ch === '\t' ? 4 - col % 4 : 1;
	return col;
}

// Every original line travels exactly once. Plain siblings and continuations
// separate runs. A nested list is sorted independently inside its parent.
function orderedLines(parts: Part[]): number[] {
	const output: number[] = [];
	const pending: Part[] = [];
	function pushRun(items: Part[]) {
		let end = items.length;
		while (end > 0) {
			const last = items[end - 1];
			if (last === undefined) break;
			if (typeof last === 'number' || last.rank === null) {
				pending.push(last);
				end--;
				continue;
			}
			const run: Item[] = [];
			let start = end;
			while (start > 0) {
				const item = items[start - 1];
				if (!item || typeof item === 'number' || item.rank === null || item.indent !== last.indent) break;
				run.push(item);
				start--;
			}
			run.sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0) || b.line - a.line);
			for (const item of run) pending.push(item);
			end = start;
		}
	}
	pushRun(parts);
	while (pending.length) {
		const part = pending.pop();
		if (typeof part === 'number') output.push(part);
		else if (part) {
			output.push(part.line);
			pushRun(part.children);
		}
	}
	return output;
}

export function sortCurrentList(lines: string[], cursor: number, mode: SortMode) {
	const roots: Item[] = [];
	const stack: Item[] = [];
	let yaml = /^\uFEFF?---\s*$/.test(lines[0] ?? '');
	let delimiter = '';
	let target = false;
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i] ?? '';
		if (yaml) {
			if (i > 0 && /^(---|\.\.\.)\s*$/.test(line)) yaml = false;
			continue;
		}
		if (delimiter) {
			stack[stack.length - 1]?.children.push(i);
			const close = line.trim();
			if (close.startsWith(delimiter) && close.split(delimiter.charAt(0)).join('') === '') delimiter = '';
			continue;
		}
		// A blank line followed by indented content belongs to the same item.
		if (!line.trim() && stack.length) {
			let after = i + 1;
			while (after < lines.length && !lines[after]?.trim()) after++;
			const nextIndent = width(/^[ \t]*/.exec(lines[after] ?? '')?.[0] ?? '');
			while (stack.length && nextIndent < (stack[stack.length - 1]?.content ?? 0)) stack.pop();
			const owner = stack[stack.length - 1];
			if (owner) {
				for (; i < after; i++) owner.children.push(i);
				i--;
				continue;
			}
		}
		const match = bullet.exec(line);
		const indent = width(/^[ \t]*/.exec(line)?.[0] ?? '');
		const body = match?.[4] ?? line.trimStart();
		const opening = fence.exec(body)?.[1];
		if (opening) delimiter = opening;
		while (stack.length && indent < (stack[stack.length - 1]?.content ?? 0)) stack.pop();
		const parent = stack[stack.length - 1];
		if (!parent && (!match || indent >= 4 || indent !== roots[0]?.indent)) {
			if (target) break;
			roots.length = 0;
		}
		if (!match || (!parent && indent >= 4) || (parent && indent >= parent.content + 4)) {
			parent?.children.push(i);
			continue;
		}
		const item: Item = {
			line: i, indent, content: width(line.slice(0, line.length - body.length)),
			rank: /^\d/.test(match[2] ?? '') ? null : taskRank(body, mode), children: [],
		};
		(parent?.children ?? roots).push(item);
		stack.push(item);
		if (i === cursor) target = true;
	}
	if (!target || delimiter && stack.length) return null;
	const order = orderedLines(roots);
	const start = roots[0]?.line;
	if (start === undefined) return null;
	const end = start + order.length - 1;
	if (order.every((line, index) => line === start + index)) return null;
	return { start, end, cursor: start + order.indexOf(cursor), text: order.map(index => lines[index]).join('\n') };
}

export function sortEditorList(editor: Editor, mode: SortMode): boolean {
	const cursor = editor.getCursor();
	const lines = editor.getValue().split(/\r?\n/);
	const change = sortCurrentList(lines, cursor.line, mode);
	if (!change) return false;
	const { start, end, text } = change;
	editor.transaction({
		changes: [{ from: { line: start, ch: 0 }, to: { line: end, ch: lines[end]?.length ?? 0 }, text }],
		selection: { from: { line: change.cursor, ch: cursor.ch } },
	});
	return true;
}
