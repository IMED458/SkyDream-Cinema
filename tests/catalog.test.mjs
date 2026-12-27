import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createDB} from '../server/sqlite.js';
import {defaults} from '../core/defaults.js';
import {cinemaApi} from '../server/service.js';
import {validateCatalog} from '../core/validate.js';

const site='https://site.test';
const sample=()=>structuredClone(defaults);
async function sandbox(t){
  const env={DB:createDB(),ALLOWED_ORIGINS:site,PASSWORD_PEPPER:'p'.repeat(40),SETUP_CODE:'s'.repeat(20)};
  t.after(()=>env.DB.close());
  const send=(path,body,headers={})=>cinemaApi(new Request('https://api.test'+path,{method:body?'POST':'GET',
    headers:{origin:site,'content-type':'application/json',...headers},body:body instanceof Uint8Array?body:body?JSON.stringify(body):undefined}),env);
  const {token}=await(await send('/api/setup',{code:env.SETUP_CODE,username:'owner',name:'Owner',password:'fixture-pass-1'})).json();
  const admin=(path,body,extra={})=>send(path,body,{authorization:'Bearer '+token,...extra});
  const save=(catalog,version=0,action='draft',extra)=>admin('/api/manage/save',{catalog,version,action},extra);
  return {read:(path='/api/catalog')=>send(path),admin,save};
}
test('actual flyer and catalog structure',async t=>{
  const {read,admin}=await sandbox(t);const current=await (await read()).json();
  assert.equal(current.version,0);assert.equal(current.catalog.movies.length,5);
  assert.deepEqual(current.catalog.shows.map(x=>x.price),[8,12,16,18,18,10,14,12,16]);
  assert.deepEqual(current.catalog.halls.map(h=>h.rows.reduce((a,b)=>a+b)),[72,49]);
  const state=await(await admin('/api/manage/state')).json();
  assert.deepEqual(validateCatalog(state.catalog),validateCatalog(current.catalog));
});
test('unauthorized requests, unknown routes and foreign origins rejected',async t=>{
  const {read,admin,save}=await sandbox(t);
  assert.equal((await read('/api/manage/state')).status,401);
  assert.equal((await read('/api/users')).status,401);
  assert.equal((await read('/admin')).status,404);
  assert.equal((await admin('/api/manage/state',null,{authorization:'Bearer '+'x'.repeat(43)})).status,401);
  assert.equal((await admin('/api/manage/no_such_operation')).status,404);
  const foreign=await save(sample(),0,'publish',{origin:'https://elsewhere.test'});
  assert.equal(foreign.status,403);assert.equal(foreign.headers.get('access-control-allow-origin'),null);
  assert.equal((await save(sample(),0,'other')).status,400);
  assert.equal((await (await read()).json()).version,0);
});
test('draft, publish, blocks, new date, archive and restore',async t=>{
  const {read,admin,save}=await sandbox(t);
  const c=sample();c.shows[0].price=12.5;c.shows[0].blocked=['2-1'];
  c.settings.notice=['ახალი აფიშა','New schedule'];c.settings.ticketMode='info';
  c.shows.push({...c.shows[0],date:'2027-01-01',id:'new-day'});c.halls[1].blocked=['1-1'];
  const draft=await save(c);assert.equal(draft.status,201);assert.equal((await draft.json()).published,0);
  assert.equal((await (await read()).json()).catalog.shows[0].price,8);
  assert.equal((await save(c,1,'publish')).status,201);
  const visitor=await(await read()).json();assert.equal(visitor.version,2);
  assert.deepEqual(visitor.catalog,validateCatalog(c));
  const original=(await (await admin('/api/manage/history/0')).json()).catalog;
  assert.equal((await save(original,2)).status,201);
  assert.equal((await (await read()).json()).version,2);
  assert.equal((await save(original,3,'publish')).status,201);
  assert.equal((await(await read()).json()).catalog.shows[0].price,8);
  const history=await(await admin('/api/manage/state')).json();
  assert.equal(history.history.length,5);assert.equal(history.published,4);
  assert.equal((await admin('/api/manage/history/99')).status,404);
});
test('concurrent saves cannot overwrite each other',async t=>{
  const {save,admin}=await sandbox(t);
  const a=sample(),b=sample();b.shows[1].price=32;
  const responses=await Promise.all([save(a),save(b)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);
  assert.equal((await(await admin('/api/manage/state')).json()).version,1);
});
test('bad data never persists',async t=>{
  const {save,read}=await sandbox(t);
  const c=sample();c.shows[1].price=-10;
  assert.equal((await save(c,0,'publish')).status,422);
  c.shows[1].price=10;c.shows[1].time='11:10';
  assert.equal((await save(c)).status,422);
  assert.equal((await (await read()).json()).version,0);
});
test('draft-only and hidden content does not leak into listings',async t=>{
  const {read,save}=await sandbox(t);const c=sample();
  c.movies[0].active=false;c.halls[0].active=false;c.shows.at(-1).active=false;
  assert.equal((await save(c,0,'publish')).status,201);
  const live=await(await read()).json();
  assert.equal(live.catalog.movies.length,4);assert.equal(live.catalog.halls.length,1);
  assert.deepEqual(live.catalog.shows.map(s=>s.movieId),['bank']);
});
test('image validation, upload, serving and storage',async t=>{
  const {read,admin}=await sandbox(t);
  const image=readFileSync(new URL('../assets/dune-p.webp',import.meta.url));
  const upload=(bytes,type)=>admin('/api/manage/upload',bytes,{'content-type':type});
  assert.equal((await upload(image,'image/png')).status,415);
  assert.equal((await upload(new Uint8Array(1),'image/webp')).status,415);
  assert.equal((await upload(new Uint8Array(5*1024*1024+1),'image/webp')).status,413);
  const r=await upload(image,'image/webp');assert.equal(r.status,201);
  const {url}=await r.json();
  for(const result of [await read(url),await admin(url)]){
    assert.equal(result.status,200);assert.equal(result.headers.get('content-type'),'image/webp');
    assert.deepEqual(Buffer.from(await result.arrayBuffer()),image);
  }
});
test('creating, editing, reordering and removing a film and its screening',async t=>{
 const {save,read}=await sandbox(t);const c=sample();
 c.movies.unshift({...c.movies[0],id:'new',slug:'new',name:['ახალი','New']});
 c.shows.push({...c.shows[2],movieId:'new',id:'screen',date:'2027-07-02'});
 assert.equal((await save(c,0,'publish')).status,201);
 assert.equal((await(await read()).json()).catalog.movies[0].id,'new');
 c.movies[0].name[0]='პრემიერა';c.movies.push(c.movies.shift());
 assert.equal((await save(c,1,'publish')).status,201);
 assert.equal((await(await read()).json()).catalog.movies.at(-1).name[0],'პრემიერა');
 c.movies.pop();assert.equal((await save(c,2,'publish')).status,422);
 c.shows.pop();assert.equal((await save(c,2,'publish')).status,201);
 assert.equal((await(await read()).json()).catalog.movies.length,5);
});
