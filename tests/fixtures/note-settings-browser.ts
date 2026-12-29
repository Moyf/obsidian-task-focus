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
  [a, {'task_scope':'note','task_limit':2}],
  [b, {'task_scope':'heading','task_limit':1}],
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

function make(info: {file: any}, doc = original) {
  const root = document.createElement('div');
  root.style.height = '210px';
  document.body.append(root);
  let state = EditorState.create({doc, extensions: [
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
  // Real CodeMirror marks preserve the user stylesheet by default, then apply
  // explicit first-task styling only to the first task without writing notes.
  const style = document.createElement('style');
  style.textContent = '.cm-editor { --text-accent: rgb(22, 33, 44); } .task-num-1 { background-color: rgb(200, 100, 50) !important; }';
  document.head.append(style);
  const firstMark = () => av.dom.querySelector<HTMLElement>('.task-num-1');
  const firstBefore = firstMark();
  check(!!firstBefore && !firstBefore.hasAttribute('style'), 'default first task leaves user CSS unchanged');
  check(getComputedStyle(firstBefore!).backgroundColor === 'rgb(200, 100, 50)', 'existing user background remains');
  const styleScan = scanned;
  settingsRef.current = {...settingsRef.current, firstTaskTextColorEnabled:true, firstTaskBackgroundColor:'#123456',
    firstTaskBold:true};
  views.forEach(v=>v.dispatch({})); await sleep();
  const emphasized = firstMark();
  check(!!emphasized, 'first task remains marked');
  const computed = getComputedStyle(emphasized!);
  check(computed.color === 'rgb(22, 33, 44)', 'theme accent foreground');
  check(computed.backgroundColor === 'rgb(18, 52, 86)', 'explicit custom background overrides user stylesheet');
  check(Number(computed.fontWeight) >= 700 && !computed.textDecorationLine.includes('underline'), 'bold without underline');
  const second = av.dom.querySelector<HTMLElement>('.task-num-2');
  check(!!second && !second.hasAttribute('style'), 'other task is not styled');
  av.dom.style.setProperty('--Accent-color', '#1234');
  settingsRef.current = {...settingsRef.current, firstTaskTextColor:'var(--Accent-color)', firstTaskBackgroundColor:'#abcd', backgroundOpacity:50};
  views.forEach(v=>v.dispatch({})); await sleep();
  const mixed = getComputedStyle(firstMark()!);
  check(mixed.color.startsWith('rgba(17, 34, 51,') && mixed.opacity === '1' && mixed.backgroundColor.includes('0.433'), 'alpha affects background only: '+mixed.backgroundColor);
  av.dom.style.setProperty('--Accent-color', '#f00');
  check(mixed.color === 'rgb(255, 0, 0)', 'theme follows CSS without rebuild');
  settingsRef.current = {...settingsRef.current, firstTaskTextColor:'#abcdef', firstTaskBackgroundEnabled:false};
  views.forEach(v=>v.dispatch({})); await sleep();
  const disabledBg = getComputedStyle(firstMark()!);
  check(disabledBg.color === 'rgb(171, 205, 239)' && disabledBg.backgroundColor === 'rgba(0, 0, 0, 0)', 'custom text and disabled background');
  settingsRef.current = {...settingsRef.current, highlightFirstTask:false};
  views.forEach(v=>v.dispatch({})); await sleep();
  check(!firstMark(), 'first style disappears when emphasis disabled');
  settingsRef.current = {...settingsRef.current, displayTaskNumber:1, fadeOpacity:21, lastTaskOpacity:47};
  views.forEach(v=>v.dispatch({})); await sleep();
  const dim = bv.dom.querySelector<HTMLElement>('.task-marker-fade')!;
  check(getComputedStyle(dim).opacity === '0.21', 'fade independent of first task');
  check(getComputedStyle(bv.dom.querySelector('.task-num-last')!).opacity === '0.47', 'last independent of first task');
  dim.parentElement!.classList.add('cm-active');
  check(getComputedStyle(dim).opacity === '0.8', 'active task remains readable');
  dim.parentElement!.classList.remove('cm-active');
  settingsRef.current = {...settingsRef.current, enableTaskFade:false};
  views.forEach(v=>v.dispatch({})); await sleep();
  check(!bv.dom.querySelector('.task-marker-fade'), 'overflow is clear');
  check(getComputedStyle(bv.dom.querySelector('.task-num-last')!).opacity === '0.47', 'last focused task stays dim without blur');
  settingsRef.current = {...DEFAULT_SETTINGS};
  views.forEach(v=>v.dispatch({})); await sleep();
  check(!!firstMark() && !firstMark()!.hasAttribute('style'), 'reset returns to original CSS and no inline style');
  style.remove();
  check(scanned === styleScan && changes === 0, 'appearance changes reuse index and do not mutate documents');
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
  cache.set(a, {'task_scope':'heading','task_limit':1});
  metadataCache.emit('changed',a); metadataCache.emit('changed',a); await sleep();
  check(row(av,5,'task-num-1') && row(cv,5,'task-num-1'), 'both A panes update');
  check(scanned === beforeMetadataScan, 'property refresh reuses semantic prefix');
  cache.set(a, {'task_scope':'invalid','task_limit':0});
  metadataCache.emit('changed',a); await sleep();
  check(row(av,6,'task-num-2') && row(cv,6,'task-num-2'), 'invalid independent global fallback');
  cache.set(a, {'task_scope':'note','task_limit':'1'});
  metadataCache.emit('changed',a); await sleep();
  check(row(av,5,'task-num-3') && row(av,6,'task-marker-fade'), 'valid scope and invalid quoted limit independent');
  cache.delete(a); metadataCache.emit('deleted',a); await sleep();
  check(row(av,5,'task-num-1') && row(av,6,'task-num-2'), 'removed metadata fallback');
  cache.set(a, {'task_scope':'note','task_limit':1,'my scope':'heading','my limit':2});
  settingsRef.current = {...settingsRef.current, scopeProperty:'my scope', limitProperty:'my limit'};
  views.forEach(v => v.dispatch({})); await sleep();
  check(row(av,5,'task-num-1') && row(av,6,'task-num-2'), 'custom keys ignore original defaults');
  check(row(bv,6,'task-num-2'), 'new keys absent in B fallback');
  // Old reveal-all property is independent of scope/limit and local to each pane.
  settingsRef.current = {...settingsRef.current, metadataProperty:'review tags', metadataValue:'yes'};
  cache.set(a, {'my scope':'note','my limit':2, 'review tags':['no','yes']});
  cache.set(b, {'my scope':'heading','my limit':1, 'review tags':false});
  const revealScan = scanned;
  views.forEach(v => v.dispatch({})); await sleep();
  check(!row(av,5,'task-marker-fade') && !row(cv,5,'task-marker-fade') && row(bv,3,'task-marker-fade'), 'custom reveal list isolated');
  check(row(av,3,'task-num-2') && !row(av,3,'task-num-last-fade'), 'reveal disables last fade, not ordinal emphasis');
  cache.set(a, {'my scope':'note','my limit':2, 'reveal_tasks':false, 'review tags':true});
  metadataCache.emit('changed',a); await sleep();
  check(row(av,5,'task-marker-fade') && row(cv,5,'task-marker-fade'), 'explicit false checkbox takes priority over custom true');
  cache.set(a, {'my scope':'note','my limit':2, 'reveal_tasks':true, 'review tags':false});
  metadataCache.emit('changed',a); await sleep();
  check(!row(av,5,'task-marker-fade') && !row(cv,5,'task-marker-fade') && row(bv,3,'task-marker-fade'), 'explicit true checkbox takes priority');
  cache.set(a, {'my scope':'note','my limit':2, 'review tags':{label:'yes'}});
  metadataCache.emit('changed',a); await sleep();
  check(row(av,5,'task-marker-fade'), 'nonprimitive values fail closed');
  settingsRef.current = {...settingsRef.current, highlightFirstTask:false, fadeLastTask:true};
  views.forEach(v => v.dispatch({})); await sleep();
  check(!row(av,2,'task-num-1') && row(av,3,'task-num-last-fade') && !row(bv,2,'task-num-1') && row(bv,2,'task-num-last-fade'), 'legacy visual switches and limit=1 aliases');
  check(scanned === revealScan, 'legacy reveal and visual changes reuse the indexed prefix');
  settingsRef.current = {...DEFAULT_SETTINGS, scopeProperty:'my scope', limitProperty:'my limit'};
  cache.set(a, {'my scope':'heading','my limit':2}); cache.delete(b);
  views.forEach(v => v.dispatch({})); await sleep();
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
  // Unsaved editor text cannot leak between notes; use public metadata cache as the single authority.
  // Deliberately stale synthetic metadata retains the last known decision until its event arrives.
  const d = {path:'d.md'};
  const text = '---\nreveal_tasks: false\n---\n# Tasks\n- [ ] first\n- [ ] second';
  cache.set(d, {'my limit':1, reveal_tasks:false});
  const dv = make({file:d}, text); await sleep();
  check(row(dv,6,'task-marker-fade'), 'initial cache false');
  const beforeEdit = changes;
  const from = text.indexOf('false');
  dv.dispatch({changes:{from,to:from+5,insert:'true'}}); await sleep();
  check(row(dv,6,'task-marker-fade'), 'stale cache remains authoritative until refreshed');
  cache.set(d, {'my limit':1, reveal_tasks:true}); metadataCache.emit('changed',d); await sleep();
  check(!row(dv,6,'task-marker-fade') && changes === beforeEdit + 1, 'cache update applies without extra document writes');
  check(dv.state.doc.toString()===text.replace('false','true'), 'user edit remains intact');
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
