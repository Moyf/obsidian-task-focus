// Real CodeMirror views, representative HyperMD tokens; Obsidian host metadata
// and editor association are simulated using the public API contract.
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { StreamLanguage, ensureSyntaxTree } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { editorInfoField, editorViewField } from 'obsidian';
const fileField = editorInfoField ?? editorViewField;
import { createNoteSettingsSource } from '../../src/plugins/noteSettingsSource';
import { createTaskMarkerPlugin } from '../../src/plugins/taskMarkerPlugin';
import { TaskMarkerIndex } from '../../src/plugins/taskMarkerIndex';
import { DEFAULT_SETTINGS, type DecoratorPluginSettings } from '../../src/settings-values';

const fixture = StreamLanguage.define({
  token(stream) {
    const text = stream.string;
    stream.skipToEnd();
    return /^# /.test(text) ? 'HyperMD-header'
      : /^\s*- \[[^\]]\]/.test(text) ? 'HyperMD-task-line'
      : /^\s*- /.test(text) ? 'HyperMD-list-line' : null;
  },
  tokenTable: {'HyperMD-header': tags.heading, 'HyperMD-task-line': tags.keyword, 'HyperMD-list-line': tags.list},
});
function bus() {
  const refs = new Map<symbol, { name: string; callback: (...args: any[]) => void }>();
  return {
    on(name: string, callback: (...args: any[]) => void) {
      const ref = Symbol(name); refs.set(ref, {name, callback}); return ref;
    },
    offref(ref: symbol) { refs.delete(ref); },
    emit(name: string, ...args: any[]) {
      for (const row of refs.values()) if (row.name === name) row.callback(...args);
    },
    get size() {return refs.size;}
  };
}
const a = {path:'a.md'}, b = {path:'b.md'};
const cache = new Map<any, any>([
  [a, {'task-focus-scope':'note','task-focus-limit':2}],
  [b, {'task-focus-scope':'heading','task-focus-limit':1}],
]);
let metadataReads = 0;
const metadataCache = Object.assign(bus(), {getFileCache(file: any) { metadataReads++; return {frontmatter: cache.get(file)}; }});
const workspace = Object.assign(bus(), {getActiveFile() {throw new Error('must not read active file');}});
const vault = bus();
const app = {metadataCache,workspace,vault};
const settingsRef = {current: {...DEFAULT_SETTINGS} as DecoratorPluginSettings};
const plugin = createTaskMarkerPlugin(settingsRef, createNoteSettingsSource(app as never));
const original = '# First\n- [ ] one\n- [ ] two\n# Second\n- [ ] three\n- [ ] four';
let changes = 0;
const views: EditorView[] = [];
let builds = 0;
let scanned = 0;
const refresh = TaskMarkerIndex.prototype.refresh;
TaskMarkerIndex.prototype.refresh = function(...args: Parameters<typeof refresh>) {
  const count = refresh.apply(this, args);
  scanned += count;
  return count;
};

function make(info: {file: any}) {
  const root = document.createElement('div');
  root.style.height = '210px';
  document.body.append(root);
  let state = EditorState.create({doc: original, extensions: [
    fixture, ...(fileField ? [fileField.init(() => info as never)] : []), plugin,
    EditorView.updateListener.of(u => {builds++; if (u.docChanged) changes++;}),
  ]});
  ensureSyntaxTree(state, state.doc.length, 1000);
  state = state.update({}).state;
  const view = new EditorView({state, parent:root});
  views.push(view);
  return view;
}
const ia = {file:a}, ib = {file:b}, ic = {file:a};
const av = make(ia), bv = make(ib), cv = make(ic);
const sleep = (ms = 30) => new Promise(resolve => setTimeout(resolve, ms));
function check(value: boolean, label: string) { if (!value) throw Error(label); }
function row(view: EditorView, n: number, kind: string) {
  return !!view.dom.querySelectorAll('.cm-line')[n-1]?.querySelector('.'+kind);
}
async function run() {
  await sleep(100);
  if (!fileField) {
    check(views.every(v => row(v,3,'task-num-2') && row(v,5,'task-num-1')), 'missing exports use global heading settings');
    check(metadataReads === 0, 'no metadata lookup without an editor-to-file association');
    const before = builds;
    metadataCache.emit('changed',a); workspace.emit('file-open',b); await sleep();
    check(builds === before && metadataReads === 0, 'missing exports do not dispatch on metadata');
    check(changes === 0 && views.every(v => v.state.doc.toString() === original), 'no document transaction');
    views.forEach(v => v.destroy());
    check(metadataCache.size === 0 && workspace.size === 0 && vault.size === 0, 'unsubscribe every event');
    return 'PASS: missing editor exports fall back globally without metadata access or document writes';
  }
  check(row(av,3,'task-num-2') && row(av,5,'task-marker-fade'), 'A whole note 2');
  check(row(bv,2,'task-num-1') && row(bv,3,'task-marker-fade') && row(bv,5,'task-num-1'), 'B heading 1');
  check(row(cv,5,'task-marker-fade'), 'same-note second pane');
  // Unrelated active workspace file changes cannot leak properties.
  workspace.emit('file-open',b); await sleep();
  check(row(av,5,'task-marker-fade') && row(bv,5,'task-num-1'), 'active file switch isolation');
  const beforeMetadataScan = scanned;
  cache.set(a, {'task-focus-scope':'heading','task-focus-limit':1});
  metadataCache.emit('changed',a); metadataCache.emit('changed',a); await sleep();
  check(row(av,5,'task-num-1') && row(cv,5,'task-num-1'), 'both A panes update');
  check(scanned === beforeMetadataScan, 'property refresh reuses semantic prefix');
  cache.set(a, {'task-focus-scope':'invalid','task-focus-limit':0});
  metadataCache.emit('changed',a); await sleep();
  check(row(av,6,'task-num-2') && row(cv,6,'task-num-2'), 'invalid independent global fallback');
  cache.set(a, {'task-focus-scope':'note','task-focus-limit':'1'});
  metadataCache.emit('changed',a); await sleep();
  check(row(av,5,'task-num-3') && row(av,6,'task-marker-fade'), 'valid scope and invalid quoted limit independent');
  cache.delete(a); metadataCache.emit('deleted',a); await sleep();
  check(row(av,5,'task-num-1') && row(av,6,'task-num-2'), 'removed metadata fallback');
  cache.set(a, {'task-focus-scope':'note','task-focus-limit':1,'my scope':'heading','my limit':2});
  settingsRef.current = {...settingsRef.current, scopeProperty:'my scope', limitProperty:'my limit'};
  views.forEach(v => v.dispatch({})); await sleep();
  check(row(av,5,'task-num-1') && row(av,6,'task-num-2'), 'custom keys ignore original defaults');
  check(row(bv,6,'task-num-2'), 'new keys absent in B fallback');
  // Reuse a view's mutable file info, without replacing its document/state.
  ib.file = a;
  workspace.emit('file-open',a); await sleep();
  cache.set(a, {'my scope':'note','my limit':1}); metadataCache.emit('changed',a); await sleep();
  check(views.every(v => row(v,3,'task-marker-fade') && row(v,5,'task-marker-fade')), 'reused leaf and same file metadata');
  ia.file = null; workspace.emit('file-open',null); await sleep();
  check(row(av,5,'task-num-1') && row(bv,5,'task-marker-fade'), 'no-file fallback isolated');
  const beforeUnrelated = builds;
  cache.set(b, {'my scope':'heading','my limit':2}); metadataCache.emit('changed',b); await sleep();
  check(builds === beforeUnrelated, 'unrelated file changes do not dispatch');
  check(row(cv,5,'task-marker-fade'), 'old file metadata cannot leak after file switch');
  a.path='renamed.md'; vault.emit('rename',a,'a.md');
  cache.set(a, {'my scope':'heading','my limit':2});
  metadataCache.emit('changed',a); await sleep();
  check(row(cv,5,'task-num-1'), 'rename uses actual file');
  check(changes === 0 && views.every(v => v.state.doc.toString() === original), 'no document transaction');
  views.forEach(v => v.destroy());
  check(metadataCache.size === 0 && workspace.size === 0 && vault.size === 0, 'unsubscribe every event');
  const before = builds;
  metadataCache.emit('changed',a); workspace.emit('file-open',a); await sleep();
  check(builds === before, 'destroy cancels metadata refresh');
  return 'PASS: real split CM views, per-file source, metadata refresh, name changes, mutable context, rename, no note writes, cleanup';
}
run().then(value => {document.getElementById('result')!.textContent = value;}).catch(err => {
  document.getElementById('result')!.textContent = 'FAIL: ' + String(err.stack ?? err);
});
