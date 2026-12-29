import { forceParsing, language, syntaxTree } from '@codemirror/language';
import { RangeSetBuilder } from '@codemirror/state';
import {
  Decoration,
  DecorationSet,
  EditorView,
  PluginSpec,
  PluginValue,
  ViewPlugin,
  ViewUpdate,
} from '@codemirror/view';
import { DEFAULT_SETTINGS, effectiveTaskSettings, sameDisplaySettings, type DecoratorPluginSettings, type TaskDisplaySettings } from '../settings-values';
import type { NoteSettingsSource } from './noteSettingsSource';
import { TaskMarkerIndex, visibleLastLine } from './taskMarkerIndex';
import { firstTaskStyle } from './firstTaskStyle';

class TaskMarkerPlugin implements PluginValue {
  decorations: DecorationSet;
  private readonly index = new TaskMarkerIndex();
  private timer: number | undefined;
  private continuation = false;
  private parseAttempts = 0;
  private effective: TaskDisplaySettings;
  private metadataTimer: number | undefined;
  private unsubscribe?: () => void;

  constructor(view: EditorView, private readonly settingsRef: { current: DecoratorPluginSettings },
      private readonly noteSource?: NoteSettingsSource) {
    this.effective = this.readSettings(view);
    this.decorations = this.buildDecorations(view);
    this.unsubscribe = this.noteSource?.subscribe(view, () => {
      if (this.metadataTimer !== undefined) return;
      this.metadataTimer = window.setTimeout(() => {
        this.metadataTimer = undefined;
        if (!sameDisplaySettings(this.effective, this.readSettings(view))) view.dispatch({});
      }, 0);
    });
  }

  private readSettings(view: EditorView): TaskDisplaySettings {
    return effectiveTaskSettings(this.settingsRef.current, this.noteSource?.frontmatter(view));
  }

  update(update: ViewUpdate) {
    const settings = this.readSettings(update.view);
    const settingsChanged = !sameDisplaySettings(this.effective, settings);
    this.effective = settings;
    if (update.docChanged || update.viewportChanged) this.parseAttempts = 0;
    let changedLine: number | undefined;
    if (update.docChanged) {
      update.changes.iterChangedRanges((_fromA, _toA, fromB) => {
        const line = Math.max(1, update.state.doc.lineAt(fromB).number - 1);
        changedLine = changedLine === undefined ? line : Math.min(changedLine, line);
      });
    }
    const reconfigured = update.transactions.some(transaction => transaction.reconfigured);
    const continueIndex = this.continuation;
    this.continuation = false;
    if (update.docChanged || update.viewportChanged || settingsChanged || continueIndex || reconfigured
        || update.startState.facet(language) !== update.state.facet(language)
        || syntaxTree(update.startState) !== syntaxTree(update.state)
        || update.startState.tabSize !== update.state.tabSize) {
      this.decorations = this.buildDecorations(update.view, changedLine, reconfigured);
    }
  }

  destroy() {
    if (this.timer !== undefined) window.clearTimeout(this.timer);
    if (this.metadataTimer !== undefined) window.clearTimeout(this.metadataTimer);
    this.unsubscribe?.();
  }

  private scheduleMore(view: EditorView) {
    if (this.timer !== undefined || !view.state.facet(language)) return;
    const delay = this.index.needsParsing ? 25 : 16;
    this.timer = window.setTimeout(() => {
      this.timer = undefined;
      const wanted = visibleLastLine(view.state, view.visibleRanges);
      if (this.index.throughLine >= wanted) return;
      if (!this.index.needsParsing) {
        // Large parsed prefixes are indexed in bounded chunks.
        this.continuation = true;
        view.dispatch({});
      } else if (this.parseAttempts < 100) {
        // Stream parsers can skip distant prefixes after a scroll jump.
        // Ask CM to fill that prefix in small, deferred time slices instead
        // of inventing section/task ancestry from an incomplete tree.
        this.parseAttempts++;
        const end = Math.min(view.state.doc.length, view.state.doc.line(this.index.nextGoal(wanted)).to + 1);
        this.continuation = true;
        forceParsing(view, end, 5);
        if (this.index.throughLine < wanted) {
          // forceParsing may finish without dispatching an update.
          this.continuation = false;
          this.scheduleMore(view);
        }
      }
    }, delay);
  }

  private buildDecorations(view: EditorView, changedLine?: number, reconfigured = false): DecorationSet {
    const wanted = visibleLastLine(view.state, view.visibleRanges);
    this.index.refresh(view.state, wanted, changedLine, reconfigured);
    if (this.index.throughLine < wanted) this.scheduleMore(view);
    const builder = new RangeSetBuilder<Decoration>();
    const appearance = firstTaskStyle(this.effective);
    for (const mark of this.index.marks(view.state, view.visibleRanges, this.effective)) {
      const classes = mark.className.split(' ');
      const styles = [];
      if (appearance && classes.includes('task-num-1')) styles.push(appearance);
      const opacity = classes.includes('task-num-last') || classes.includes('task-num-last-child')
        ? this.effective.lastTaskOpacity
        : classes.includes('task-marker-fade') || classes.includes('task-marker-fade-child')
          ? this.effective.fadeOpacity : null;
      if (opacity != null) styles.push('--task-focus-opacity:' + String(opacity / 100));
      const style = styles.join(';');
      builder.add(mark.from, mark.to, Decoration.mark({ class: opacity == null ? mark.className : mark.className + ' task-focus-dim', ...(style ? { attributes: { style } } : {}) }));
    }
    return builder.finish();
  }
}

const pluginSpec: PluginSpec<TaskMarkerPlugin> = {
  decorations: (value: TaskMarkerPlugin) => value.decorations,
};

export function createTaskMarkerPlugin(settingsRef: { current: DecoratorPluginSettings }, noteSource?: NoteSettingsSource) {
  return ViewPlugin.fromClass(
    class extends TaskMarkerPlugin {
      constructor(view: EditorView) {
        super(view, settingsRef, noteSource);
      }
    },
    pluginSpec
  );
}

const defaultSettings = { current: { ...DEFAULT_SETTINGS, enableTaskFade: false } };
export const taskMarkerPlugin = createTaskMarkerPlugin(defaultSettings);
