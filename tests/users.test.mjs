import test from 'node:test';
import assert from 'node:assert/strict';
import {createDB} from '../server/sqlite.js';
import {cinemaApi} from '../server/service.js';
import {readable} from '../server/auth.js';

const site='https://site.test',PASS='fixture-pass-1',NEXT='another-pass-2';
async function setup(t){
  const env={DB:createDB(),ALLOWED_ORIGINS:site,PASSWORD_PEPPER:'p'.repeat(40),SETUP_CODE:'s'.repeat(20)};
  t.after(()=>env.DB.close());
  const call=async(path,body,token,ip='1.1.1.1')=>{
    const r=await cinemaApi(new Request('https://api.test'+path,{method:body?'POST':'GET',headers:{origin:site,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined}),env,ip);
    return {status:r.status,...await r.json()};
  };
  const first=await call('/api/setup',{code:env.SETUP_CODE,username:'owner',name:'Owner',password:PASS});
  const owner=first.token;
  // Adds a person and completes the forced password change.
  async function add(username,role='editor'){
    const made=await call('/api/users',{username,name:username,role},owner);
    const {token}=await call('/api/auth/login',{username,password:made.password});
    assert.equal((await call('/api/auth/password',{current:made.password,password:PASS},token)).status,200);
    return {id:made.user.id,token};
  }
  const login=(username,password,ip)=>call('/api/auth/login',{username,password},null,ip);
  return {env,call,owner,first,add,login};
}
test('first administrator needs the code and can only be made once',async t=>{
  const env={DB:createDB(),ALLOWED_ORIGINS:site,PASSWORD_PEPPER:'p'.repeat(40),SETUP_CODE:'s'.repeat(20)};t.after(()=>env.DB.close());
  const go=code=>cinemaApi(new Request('https://api.test/api/setup',{method:'POST',headers:{origin:site,'content-type':'application/json'},body:JSON.stringify({code,username:'owner',name:'O',password:PASS})}),env);
  assert.equal((await go('wrong')).status,403);
  const both=await Promise.all([go(env.SETUP_CODE),go(env.SETUP_CODE)]);
  assert.deepEqual(both.map(r=>r.status).sort(),[201,409]);
  const missing=await cinemaApi(new Request('https://api.test/api/setup',{method:'POST',headers:{origin:site,'content-type':'application/json'},body:'{"code":""}'}),{...env,SETUP_CODE:undefined});
  assert.equal(missing.status,409);
});
test('e-mail addresses are not accepted as usernames; weak passwords refused',async t=>{
  const {call,owner}=await setup(t);
  assert.equal((await call('/api/users',{username:'a@b.ge',name:'A',role:'editor'},owner)).status,422);
  assert.equal((await call('/api/users',{username:'anna',name:'A',role:'editor',password:'short'},owner)).status,422);
  assert.equal((await call('/api/users',{username:'anna',name:'A',role:'root'},owner)).status,422);
});
test('six characters are enough, five or an obvious password are not',async t=>{
  const {call,owner,login}=await setup(t);
  const add=password=>call('/api/users',{username:'pin',name:'P',role:'editor',password},owner);
  for(const bad of ['48205','123456','111111'])assert.equal((await add(bad)).status,422,bad);
  assert.equal((await add('482057')).status,201);
  assert.equal((await login('pin','482057')).status,200);
  assert.equal((await call('/api/users',{username:'auto',name:'A',role:'editor'},owner)).password.length,6);
});
test('temporary password only allows choosing a new one',async t=>{
  const {call,owner}=await setup(t);
  const made=await call('/api/users',{username:'Nino',name:'Nino',role:'editor'},owner);
  assert.equal(made.status,201);assert.equal(made.user.username,'nino');
  const {token,user}=await call('/api/auth/login',{username:'NINO',password:made.password});
  assert.equal(user.mustChange,true);
  assert.equal((await call('/api/manage/state',null,token)).status,403);
  assert.equal((await call('/api/auth/password',{current:made.password,password:NEXT},token)).status,200);
  assert.equal((await call('/api/manage/state',null,token)).status,200);
});
test('editors manage the programme but not people',async t=>{
  const {call,add}=await setup(t);const {token,id}=await add('editor');
  assert.equal((await call('/api/manage/state',null,token)).status,200);
  for(const [path,body] of [['/api/users'],['/api/audit'],['/api/users',{username:'evil',name:'E',role:'admin'}],['/api/users/'+id,{username:'editor',name:'E',role:'admin'}],['/api/users/'+id+'/password',{}]])
    assert.equal((await call(path,body,token)).status,403);
});
test('edit, block, delete, restore and purge',async t=>{
  const {call,owner,add,login}=await setup(t);const {id,token}=await add('gio');
  const base={username:'giorgi',name:'Giorgi',role:'editor'};
  assert.equal((await call('/api/users/'+id,base,owner)).user.username,'giorgi');
  assert.equal((await call('/api/users/'+id,{...base,active:false},owner)).user.active,false);
  assert.equal((await call('/api/auth/me',null,token)).status,401);
  assert.equal((await login('giorgi',PASS)).status,401);
  await call('/api/users/'+id,{...base,active:true},owner);
  assert.equal((await call('/api/auth/me',null,token)).status,401,'old sessions stay closed');
  assert.equal((await login('giorgi',PASS)).status,200);
  assert.equal((await call('/api/users/'+id+'/purge',{},owner)).status,409);
  assert.ok((await call('/api/users/'+id+'/delete',{},owner)).user.deleted);
  assert.equal((await login('giorgi',PASS)).status,401);
  assert.equal((await call('/api/users',{...base},owner)).status,409);
  assert.equal((await call('/api/users/'+id+'/restore',{},owner)).user.deleted,null);
  assert.equal((await login('giorgi',PASS)).status,200);
  await call('/api/users/'+id+'/delete',{},owner);
  assert.equal((await call('/api/users/'+id+'/purge',{},owner)).status,200);
  assert.equal((await call('/api/users',null,owner)).users.length,1);
  assert.ok((await call('/api/audit',null,owner)).audit.length>5);
});
test('administrator resets a password and old sessions end',async t=>{
  const {call,owner,add,login}=await setup(t);const {id,token}=await add('lika');
  const reset=await call('/api/users/'+id+'/password',{},owner);
  assert.equal(reset.status,200);assert.equal(reset.user.mustChange,true);
  assert.equal((await call('/api/auth/me',null,token)).status,401);
  assert.equal((await login('lika',PASS)).status,401);
  assert.equal((await login('lika',reset.password)).status,200);
});
test('recovery code works once and ends sessions',async t=>{
  const {call,owner,login}=await setup(t);
  assert.equal((await call('/api/auth/recovery',{current:'wrong-password'},owner)).status,403);
  const {code}=await call('/api/auth/recovery',{current:PASS},owner);
  const recover=(c,password=NEXT)=>call('/api/auth/recover',{username:'owner',code:c,password});
  assert.equal((await recover('nope')).status,401);
  assert.equal((await recover(code,'short')).status,422);
  assert.equal((await recover(code.toUpperCase().replaceAll('-',' '))).status,200);
  assert.equal((await recover(code)).status,401);
  assert.equal((await call('/api/auth/me',null,owner)).status,401);
  assert.equal((await login('owner',NEXT)).status,200);
});
test('an administrator cannot lock everyone out',async t=>{
  const {call,owner,first,add}=await setup(t);const id=first.user.id,self={username:'owner',name:'O',role:'admin'};
  assert.equal((await call('/api/users/'+id+'/delete',{},owner)).status,409);
  assert.equal((await call('/api/users/'+id,{...self,role:'editor'},owner)).status,409);
  assert.equal((await call('/api/users/'+id,{...self,active:false},owner)).status,409);
  const other=await add('second','admin');
  const both=await Promise.all([call('/api/users/'+other.id+'/delete',{},owner),call('/api/users/'+id+'/delete',{},other.token)]);
  assert.ok(both.some(r=>r.status!==200),'two administrators cannot delete each other');
});
test('guessing is limited, other addresses can still sign in',async t=>{
  const {login}=await setup(t);
  for(let i=0;i<8;i++)assert.equal((await login('owner','bad-guess',"9.9.9.9")).status,401);
  assert.equal((await login('owner',PASS,'9.9.9.9')).status,429);
  assert.equal((await login('owner',PASS,'2.2.2.2')).status,200);
});
test('secrets are never stored or returned in the clear',async t=>{
  const {env,call,owner}=await setup(t);
  const rows=JSON.stringify([(await env.DB.prepare('SELECT * FROM users').all()).results,(await env.DB.prepare('SELECT * FROM sessions').all()).results]);
  assert.ok(!rows.includes(PASS)&&!rows.includes(owner));
  assert.doesNotMatch(JSON.stringify(await call('/api/users',null,owner)),/\$|"password"/);
  assert.match(readable(4,4),/^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);
});
