import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import yaml from 'js-yaml';

const {outputFiles} = await build({
  stdin: {contents: [
    'export * from "./src/task-sort";',
    'export * from "./src/note-overrides";',
    'export * from "./src/settings-values";',
    'export * from "./src/task-commands";',
  ].join('\n'), resolveDir:process.cwd()},
  bundle:true, write:false, format:'esm', platform:'node',
  plugins:[{name:'isolated-note', setup(b) {
    b.onResolve({filter:/^obsidian$/}, () => ({path:'host',namespace:'fixture'}));
    b.onLoad({filter:/.*/, namespace:'fixture'}, () => ({contents:`
      export const requireApiVersion = () => true;
      export const getLanguage = () => 'en';
      export class Notice { constructor(message){globalThis.lastMessage=message;} }
      export class Modal {
        constructor(app){this.app=app;this.titleEl={setText(){}};this.contentEl={createEl(){},empty(){}}}
        open(){globalThis.buttons={};this.onOpen()}
        close(){this.onClose()}
      }
      export class Setting {
        setName(){return this} setDesc(){return this}
        addText(fn){globalThis.input={setAttribute(){},addEventListener(){},focus(){}};fn({inputEl:globalThis.input});return this}
        addButton(fn){fn({setButtonText(label){this.label=label;return this},setCta(){return this},onClick(cb){globalThis.buttons[this.label]=cb}});return this}
      }
    `}));
  }}],
});
const {sortCurrentList,sortEditorList,applyOverride,DEFAULT_SETTINGS,effectiveTaskSettings,registerTaskCommands} =
  await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));

test('priority suffixes, stable ties, completion classes and time-like text', () => {
  const lines = ['[x] a','[ ] b ⏬','[ ] 12:20 🔼','[ ] c 🔽','[ ] 🔺 embedded',
    '[ ] d ⏫','[ ] e 🔺  ','[ ] f 🔼','[ ] g ✅','[-] h','[X] i','[ ] j ✅ 2026-01-01','[ ] k'].map(x=>'- '+x);
  for (const [mode, order] of [
    ['priority',[6,5,2,7,4,12,3,1,0,9,10,11,8]],
    ['completed',[1,2,3,4,5,6,7,12,0,9,10,11,8]],
  ]) {
    const sorted=sortCurrentList(lines,3,mode);
    assert.equal(sorted.text,order.map(i=>lines[i]).join('\n'));
    assert.equal(sortCurrentList(sorted.text.split('\n'),0,mode),null);
  }
});

test('one undoable edit moves subtrees, preserving continuations, mixed indentation and fences', () => {
  const lines=['intro','- [x] parent  ','  description','  - [x] old','\tcontinued','  - [ ] next',
    '  ~~~js','- [ ] example 🔺','  ~~~','- [ ] first','','  more','- plain','- [x] last','- [ ] before','outro'];
  let tx;
  const editor={getCursor:()=>({line:3,ch:5}),getValue:()=>lines.join('\n'),transaction:t=>{assert.equal(tx,undefined);tx=t}};
  assert.equal(sortEditorList(editor,'completed'),true);
  assert.deepEqual(tx.changes,[{from:{line:1,ch:0},to:{line:14,ch:lines[14].length},
    text:[9,10,11,1,2,5,3,4,6,7,8,12,14,13].map(i=>lines[i]).join('\n')}]);
  assert.deepEqual(tx.selection.from,{line:7,ch:5});
  assert.equal(sortCurrentList(lines,7,'priority'),null);
});

test('frontmatter, indented code, fenced code and neighboring blocks are protected', () => {
  const lines=['---','- [x] no','- [ ] no','---','    - [x] no','    - [ ] no','~~~','- [x] no','- [ ] no','~~~',
    '* [x] first','* [ ] second','','- [x] isolated','- [ ] isolated'];
  for(const line of [1,4,7,12]) assert.equal(sortCurrentList(lines,line,'completed'),null);
  const change=sortCurrentList(lines,11,'completed');
  assert.equal(change.text,'* [ ] second\n* [x] first');
  assert.equal(change.start,10); assert.equal(change.end,11);
});

test('commands apply, reopen and remove only their own YAML values with local keys', async () => {
  const settings=Object.freeze({...DEFAULT_SETTINGS,scopeProperty:'area',limitProperty:'cap',metadataProperty:'labels',metadataValue:'all'});
  const initial={title:'fixture',labels:['keep'],other:{enabled:true}};
  let disk=yaml.dump(initial),writes=0;
  const file={basename:'fixture',extension:'md'};
  const app={workspace:{getActiveFile:()=>file},metadataCache:{getFileCache:()=>({frontmatter:yaml.load(disk)})},
    fileManager:{async processFrontMatter(target,edit){assert.equal(target,file);const fm=yaml.load(disk);edit(fm);disk=yaml.dump(fm);writes++}}};
  const commands=new Map();
  registerTaskCommands({settings,app,addCommand:c=>commands.set(c.id,c)});
  const open=kind=>{
    const cmd=commands.get('configure-note-'+kind);
    assert.equal(cmd.checkCallback(true),true);cmd.checkCallback(false);return globalThis.buttons;
  };
  const current=()=>effectiveTaskSettings(settings,yaml.load(disk));
  open('scope').Cancel();assert.equal(writes,0);
  await open('scope')['Whole note']();
  const buttons=open('limit');globalThis.input.value='0';buttons.Apply();assert.equal(writes,1);
  globalThis.input.value='8';buttons.Apply();assert.equal(open('limit') && globalThis.input.value,'8');
  await open('reveal').Apply();
  assert.deepEqual(yaml.load(disk),{...initial,area:'note',cap:8,labels:['keep','all']});
  assert.equal(current().enableTaskFade,false);assert.equal(current().fadeLastTask,false);
  assert.equal(current().taskScope,'note');assert.equal(current().displayTaskNumber,8);
  for(const kind of ['scope','reveal','limit']) await open(kind)['Follow global settings']();
  assert.deepEqual(yaml.load(disk),initial);
  assert.deepEqual(current(),effectiveTaskSettings(settings));
});

test('legacy checkbox wins and conflicting values cannot be overwritten', () => {
  const settings={...DEFAULT_SETTINGS,metadataProperty:'choice',metadataValue:'all'};
  const data={reveal_tasks:false,choice:'other'};
  applyOverride(data,settings,{kind:'reveal',value:true});
  assert.deepEqual(data,{reveal_tasks:true,choice:'other'});
  applyOverride(data,settings,{kind:'reveal',value:null});
  assert.deepEqual(data,{choice:'other'});
  assert.throws(()=>applyOverride(data,settings,{kind:'reveal',value:true}));
  for (const key of ['__proto__','constructor','task_scope','reveal_tasks']) {
    assert.throws(()=>applyOverride(data,{...settings,limitProperty:key},{kind:'limit',value:2}));
  }
  assert.deepEqual(data,{choice:'other'});
});
