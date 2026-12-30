import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const executablePath = process.env.CHROMIUM_EXECUTABLE;
const playwrightModule = process.env.PLAYWRIGHT_MODULE;
const styles = await readFile('styles.css','utf8');
const legacySelectors = [
  ['.setting-item-control.task-focus-control-color','.setting-item-control:has(input[type="color"])'],
  ['.setting-item-control.task-focus-control-range','.setting-item-control:has(.task-focus-percent)'],
  ['.setting-group.task-focus-empty-group','.setting-group:has(.setting-item[hidden]):not(:has(.setting-item:not([hidden], .setting-item-heading)))'],
  ['.setting-item.task-focus-row-compact','.setting-item:has(input[type="number"], select)'],
  ['.setting-item-control.task-focus-control-compact','.setting-item-control:has(input[type="number"], select)'],
  ['.setting-item.task-focus-row-range','.setting-item:has(input[type="range"])'],
  ['.setting-item.task-focus-row-text','.setting-item:has(input[type="text"])'],
  ['.setting-item-control.task-focus-control-text','.setting-item-control:has(input[type="text"])'],
];
const baseline = legacySelectors.reduce((css,[current,previous]) => css.replaceAll(current,previous),styles);

test('settings stylesheet uses explicit markers instead of relational selectors', () => {
  assert.doesNotMatch(styles, /:has\(/);
  assert.equal((baseline.match(/:has\(/g) ?? []).length,10);
});

test('real Chromium matches old settings geometry, group visibility and cross-document theme previews', {skip:!executablePath || !playwrightModule}, async () => {
  const {outputFiles} = await build({
    stdin:{contents:'import {DecorationSettingTab, DEFAULT_SETTINGS} from "./src/settings.ts"; import {refreshOwnedSettingGroups} from "./src/settings-layout.ts"; import {installHelpers, setVersion} from "./tests/fixtures/settings-layout-host.mjs"; window.fixture={DecorationSettingTab, DEFAULT_SETTINGS, refreshOwnedSettingGroups, installHelpers, setVersion};',resolveDir:process.cwd()},
    bundle:true,write:false,format:'iife',platform:'browser',
    plugins:[{name:'mock-obsidian-settings',setup(builder){builder.onResolve({filter:/^obsidian$/},()=>({path:process.cwd()+'/tests/fixtures/settings-layout-host.mjs'}));}}],
  });
  const {chromium} = await import(playwrightModule);
  const browser = await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    const page = await browser.newPage({viewport:{width:1100,height:1000}});
    await page.setContent('<iframe style="width:1000px;height:900px;border:0"></iframe>');
    await page.addScriptTag({content:outputFiles[0].text});
    const result = await page.evaluate(async ({styles,baseline}) => {
      const {DecorationSettingTab,DEFAULT_SETTINGS,refreshOwnedSettingGroups,installHelpers,setVersion}=window.fixture;
      const frame=document.querySelector('iframe'), doc=frame.contentDocument, view=frame.contentWindow;
      installHelpers(view);
      const hostStyle=doc.createElement('style');
      hostStyle.textContent='.setting-item{display:flex;flex-direction:row;align-items:baseline;gap:2px}.setting-item[hidden]{display:none}.setting-item-info{flex:1 1 auto}.setting-item-control{display:flex;flex:1 1 auto;justify-content:flex-end}.setting-group{display:block}.setting-group-heading{font-weight:bold} input[type=text]{width:100px}';
      doc.head.appendChild(hostStyle);
      const sheet=doc.createElement('style');doc.head.appendChild(sheet);
      const globalComputed=getComputedStyle;
      window.getComputedStyle=el=>{if(el.ownerDocument!==document)throw Error('wrong window');return globalComputed(el);};
      let comparisons=0, benchmark;
      const assertEqual=(a,b,context)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(context+' '+JSON.stringify({a,b}));};
      function snapshot(container) {
        return Array.from(container.querySelectorAll('.setting-item,.setting-item-control,input,select,.slider-value,.setting-group')).map(el=>{
          const style=view.getComputedStyle(el);
          return [style.display,style.flexDirection,style.alignItems,style.justifyContent,style.flexGrow,style.flexShrink,style.flexBasis,style.width,style.minWidth,style.gap];
        });
      }
      function createTab() {
        const container=doc.createElement('div');
        container.style.setProperty('--MyAccent','rgb(13, 24, 35)');
        container.style.setProperty('--task-focus-default-backgroundOpacity','47');
        container.style.setProperty('--task-focus-default-lastTaskOpacity','41');
        doc.body.appendChild(container);
        const plugin={settings:{...DEFAULT_SETTINGS,showCustomNoteProperties:true,firstTaskTextColorEnabled:true,firstTaskTextColor:'var(--MyAccent)',backgroundOpacity:null,lastTaskOpacity:null},
          async saveSettings(patch){this.settings={...this.settings,...patch};tab.refreshCommittedSettings();}};
        const tab=new DecorationSettingTab({containerEl:container},plugin);tab.display();
        return {container,plugin,tab};
      }
      const row=(container,name)=>Array.from(container.querySelectorAll('.setting-item')).find(el=>el.querySelector('.setting-item-name')?.textContent===name);
      try {
        for(const version of ['0.15.0','1.11.0','1.13.0']) {
          setVersion(version); sheet.textContent=styles;
          const {container,plugin,tab}=createTab();
          for(const width of [320,420,650]) {
            container.style.width=width+'px';
            for(const state of [
              {highlightFirstTask:true,fadeLastTask:true,enableTaskFade:true,showCustomNoteProperties:true},
              {highlightFirstTask:false,fadeLastTask:false,enableTaskFade:false,showCustomNoteProperties:false},
              {highlightFirstTask:false,fadeLastTask:true,enableTaskFade:false,showCustomNoteProperties:true},
            ]) {
              await plugin.saveSettings(state);
              sheet.textContent=styles;const next=snapshot(container);
              sheet.textContent=baseline;const old=snapshot(container);
              assertEqual(next,old,version+'/'+width+'/'+JSON.stringify(state));comparisons++;
            }
          }
          sheet.textContent=styles;
          await plugin.saveSettings({highlightFirstTask:true,firstTaskTextColor:'var(--MyAccent)',fadeLastTask:true});
          const text=row(container,'First task text color');
          const picker=text.querySelector('input[type=color]');
          assertEqual(!!picker,version!=='0.15.0','native picker floor');
          if(picker) {
            assertEqual(picker.value,'#0d1823','owner-window theme color');
            const children=text.children.length;
            const compute=view.getComputedStyle.bind(view);
            view.getComputedStyle=el=>{if(el.tagName==='SPAN'&&el.parentElement===text)throw Error('preview unavailable');return compute(el);};
            await plugin.saveSettings({firstTaskTextColor:'var(--MissingColor)'});
            assertEqual(picker.value,'#7f6df2','preview exception fallback');
            assertEqual(text.children.length,children,'probe removed after exception');
            view.getComputedStyle=compute;
          }
          assertEqual(row(container,'Background opacity').querySelector('input[type=range]').value,'47','owner-window background default');
          assertEqual(row(container,'Last focused task opacity').querySelector('input[type=range]').value,'41','owner-window last-task default');
          assertEqual(view.getComputedStyle(row(container,'Background opacity').querySelector('.slider-value')).display,'none','hide duplicate percentage');
          tab.hide();container.remove();
        }
        // The editor and unrelated settings groups must remain untouched.
        const editor=doc.createElement('div');editor.className='cm-editor';doc.body.appendChild(editor);
        editor.innerHTML='<div class="cm-line HyperMD-task-line"><span class="cm-list-1"><span class="task-marker-highlight task-num-1">First</span><span class="task-marker-highlight task-num-last task-focus-dim" style="--task-focus-opacity:0.4">Last</span><span class="task-marker-fade">Beyond</span></span></div>';
        const reading=doc.createElement('div');reading.className='markdown-preview-view';reading.innerHTML='<li class="task-list-item"><input type="checkbox">Reading view task</li>';doc.body.appendChild(reading);
        const custom=doc.createElement('style');custom.textContent='.cm-list-1 .task-marker-highlight.task-num-1{background-color:rgb(18,35,52)}.task-marker-fade{filter:blur(1px)}';doc.head.appendChild(custom);
        const editorSnapshot=()=>[...editor.querySelectorAll('span'),...reading.querySelectorAll('li')].map(el=>{
          const css=view.getComputedStyle(el);return [el.className,css.color,css.backgroundColor,css.opacity,css.filter,css.display];
        });
        sheet.textContent=baseline;const before=editorSnapshot();sheet.textContent=styles;
        assertEqual(editorSnapshot(),before,'custom editor and reading view styles');
        const unrelated=doc.createElement('div');unrelated.className='setting-group';unrelated.createDiv('setting-item').hidden=true;doc.body.appendChild(unrelated);
        // Exact group predicate, including completely empty and heading-only groups.
        const scope=doc.createElement('div');scope.className='task-focus-settings';doc.body.appendChild(scope);
        const group=scope.createDiv('setting-group');
        refreshOwnedSettingGroups(scope);assertEqual(view.getComputedStyle(group).display,'block','empty group');
        group.createDiv('setting-item setting-item-heading');
        refreshOwnedSettingGroups(scope);assertEqual(view.getComputedStyle(group).display,'block','heading-only group');
        const hidden=group.createDiv('setting-item');hidden.hidden=true;
        refreshOwnedSettingGroups(scope);assertEqual(view.getComputedStyle(group).display,'none','only hidden rows');
        hidden.hidden=false;refreshOwnedSettingGroups(scope);assertEqual(view.getComputedStyle(group).display,'block','restored visible row');
        // Bounded settings-only refresh cost; not a benchmark of editor typing.
        const timings=[];
        for(let i=0;i<300;i++){
          hidden.hidden=i%2===0;
          const start=performance.now();refreshOwnedSettingGroups(scope);
          void view.getComputedStyle(group).display;timings.push(performance.now()-start);
        }
        timings.sort((a,b)=>a-b);benchmark={medianMs:timings[150],p95Ms:timings[285],maxMs:timings.at(-1)};
        assertEqual(unrelated.classList.contains("task-focus-empty-group"),false,"unrelated group unchanged");
        assertEqual(editorSnapshot(),before,"editor and reading view unchanged by refresh");
        scope.remove();unrelated.remove();editor.remove();reading.remove();custom.remove();
      } finally {window.getComputedStyle=globalComputed;}
      return {comparisons,benchmark};
    },{styles,baseline});
    assert.equal(result.comparisons,27);
    console.log('Settings-only visibility refresh (synthetic Chromium):',result.benchmark);
  } finally { await browser.close(); }
});
