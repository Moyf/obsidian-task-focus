import * as obsidian from 'obsidian';
import type { App, MarkdownFileInfo, TFile } from 'obsidian';
import type { StateField } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

export interface NoteSettingsSource {
	frontmatter(view: EditorView): Record<string, unknown> | undefined;
	subscribe(view: EditorView, refresh: () => void): () => void;
}

export function createNoteSettingsSource(app: App): NoteSettingsSource {
	// The public per-editor field identifies the file even for inactive split panes.
	// A MarkdownFileInfo object may be reused, so resolve its file on each read.
	// Older supported Obsidian versions expose the equivalent editorViewField.
	// The installed host can predate the modern export even though the current
	// development typings declare both. Model that compatibility surface honestly.
	const fields: { editorInfoField?: StateField<MarkdownFileInfo>; editorViewField?: StateField<MarkdownFileInfo> } = obsidian;
	const field = fields.editorInfoField ?? fields.editorViewField;
	// Current type definitions assume both exports exist; legacy runtime may lack them.
	const fileFor = (view: EditorView): TFile | null => field ? view.state.field(field, false)?.file ?? null : null;
	const matches = (view: EditorView, file: { path: string }): boolean => fileFor(view)?.path === file.path;
	return {
		frontmatter(view) {
			const file = fileFor(view);
			return file ? app.metadataCache.getFileCache(file)?.frontmatter : undefined;
		},
		subscribe(view, refresh) {
			const changed = app.metadataCache.on('changed', file => { if (matches(view, file)) refresh(); });
			const deleted = app.metadataCache.on('deleted', file => { if (matches(view, file)) refresh(); });
			const renamed = app.vault.on('rename', file => { if (matches(view, file)) refresh(); });
			// A reused editor can change its associated file without a change to
			// the MarkdownFileInfo object's identity. Re-read its own file, never
			// the newly active workspace file; unaffected panes do not dispatch.
			const opened = app.workspace.on('file-open', refresh);
			return () => {
				app.metadataCache.offref(changed);
				app.metadataCache.offref(deleted);
				app.vault.offref(renamed);
				app.workspace.offref(opened);
			};
		},
	};
}
