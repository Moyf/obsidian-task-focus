import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const executablePath = process.env.CHROMIUM_EXECUTABLE;
const playwrightModule = process.env.PLAYWRIGHT_MODULE;
for (const mode of ['modern', 'legacy', 'missing']) test('per-view metadata events refresh real CM views in Chromium without edits (' + mode + ')', {skip: !executablePath || !playwrightModule}, async () => {
  const folder = await mkdtemp(join(tmpdir(), 'task-focus-browser-'));
  try {
    await build({
      entryPoints:['tests/fixtures/note-settings-browser.ts'],
      bundle:true, platform:'browser', format:'iife', outfile:join(folder,'browser.js'),
      plugins:[{
        name:'mock-obsidian-file-info',
        setup(builder) {
          builder.onResolve({filter:/^obsidian$/}, () => ({path:'host', namespace:'fixture'}));
          builder.onLoad({filter:/.*/,namespace:'fixture'}, () => ({
            contents:'import {StateField} from "@codemirror/state"; const field=StateField.define({create:()=>null,update:value=>value}); export const editorInfoField='+(mode==='modern'?'field':'undefined')+'; export const editorViewField='+(mode==='missing'?'undefined':'field')+';',
            resolveDir:process.cwd(),
          }));
        },
      }],
    });
    await writeFile(join(folder,'index.html'), '<!doctype html><meta charset="utf-8"><style>' + await readFile('styles.css','utf8') + '</style><pre id="result">PENDING</pre><script src="browser.js"></script>');
    const { chromium } = await import(playwrightModule);
    const browser = await chromium.launch({executablePath, headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
    try {
      const page = await browser.newPage({viewport:{width:1000,height:800}});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(pathToFileURL(join(folder,'index.html')).href);
      await page.waitForFunction(() => document.querySelector('#result').textContent !== 'PENDING');
      const result = await page.locator('#result').textContent();
      assert.match(result ?? '', /^PASS:/, result);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  } finally {
    await rm(folder,{recursive:true,force:true});
  }
});
