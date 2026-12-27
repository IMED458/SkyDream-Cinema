import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {dirname,join,normalize} from 'node:path';
import {defaults} from '../core/defaults.js';
import {createLocal} from '../server/local.js';

const root=join(import.meta.dirname,'..'),text=f=>readFileSync(join(root,f),'utf8');
// GitHub Pages serves the project from a sub-folder, so every address has to be relative and exist.
test('every file the pages ask for exists and is relative',()=>{
  const queue=['index.html','admin/index.html'],seen=new Set();
  while(queue.length){
    const file=queue.pop();if(seen.has(file))continue;seen.add(file);
    assert.ok(existsSync(join(root,file)),file+' is missing');
    const kind=file.split('.').pop();
    const found=kind==='html'?[...text(file).matchAll(/(?:src|href)="([^"]+)"/g)]:kind==='css'?[...text(file).matchAll(/url\(["']?([^)"']+)/g)]:kind==='js'?[...text(file).matchAll(/(?:from|import)\s*["'](\.[^"']+)["']/g)]:[];
    for(const [,link] of found){
      if(/^(data:|https:|#)/.test(link))continue;
      assert.ok(!link.startsWith('/'),file+' uses the absolute path '+link);
      queue.push(normalize(join(dirname(file),link)));
    }
  }
  assert.ok(seen.has('admin/users.js')&&seen.has('core/validate.js')&&seen.has('style.css'));
});
test('every browser script parses',()=>{
  for(const f of ['app.js','view.js','icons.js','config.js','admin/dashboard.js','admin/editors.js','admin/account.js','admin/users.js','admin/pictograms.js'])
    execFileSync(process.execPath,['--check',join(root,f)],{stdio:'pipe'});
});
test('starting pictures exist',()=>{
  for(const [,file] of JSON.stringify(defaults).matchAll(/"(\/assets\/[^"]+)"/g))assert.ok(existsSync(join(root,file)),file);
});
test('the content policy allows the configured API',()=>{
  const api=/PRODUCTION_API='([^']+)'/.exec(text('config.js'))[1];
  for(const page of ['index.html','admin/index.html'])assert.ok(text(page).includes("connect-src 'self' "+api+';'),page);
});
test('local server: pages, private files, API and persistence',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'sky-'));
  let app=await createLocal(dir);t.after(async()=>{app.close();await rm(dir,{recursive:true,force:true})});
  const at='http://127.0.0.1:8787';
  const get=path=>app.route(new Request(at+path));
  for(const p of ['/','/admin/','/app.js','/core/validate.js','/api/catalog','/api/setup'])assert.equal((await get(p)).status,200,p);
  for(const p of ['/server/auth.js','/.local-data/secrets.json','/package.json','/admin/../local.mjs','/missing'])assert.equal((await get(p)).status,404,p);
  assert.equal((await app.route(new Request('http://evil.test/'))).status,400);
  const made=await app.route(new Request(at+'/api/setup',{method:'POST',headers:{origin:at,'content-type':'application/json'},body:JSON.stringify({code:app.env.SETUP_CODE,username:'owner',name:'O',password:'fixture-pass-1'})}));
  assert.equal(made.status,201);
  app.close();app=await createLocal(dir);
  assert.equal((await(await get('/api/setup')).json()).needed,false);
});
