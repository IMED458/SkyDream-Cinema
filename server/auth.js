// Username and password accounts for the control panel. There is deliberately
// no e-mail anywhere: lost passwords are reset by an administrator or with the
// personal recovery code.
import {json,fail,jsonBody} from './http.js';

export const ITERATIONS=100000; // The maximum Cloudflare Workers allows.
const SESSION=12*3600e3, WINDOW=15*60e3;
const enc=new TextEncoder();
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const random=n=>crypto.getRandomValues(new Uint8Array(n));
const now=()=>new Date().toISOString();
const sha=async text=>b64(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(text))));
function same(a,b){
  if(a.length!==b.length)return false;
  let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
// No 0/O, 1/l/I: these are read aloud and typed by hand.
const ALPHABET='abcdefghjkmnpqrstuvwxyz23456789';
export function readable(groups,size){
  const pick=()=>{for(;;){const [n]=random(1);if(n<248)return ALPHABET[n%31]}};
  return Array.from({length:groups},()=>Array.from({length:size},pick).join('')).join('-');
}
async function derive(password,salt,iterations,pepper){
  // The pepper is a server secret, so a copy of the database alone is not enough to guess passwords.
  const mac=await crypto.subtle.importKey('raw',enc.encode(pepper),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const seed=await crypto.subtle.sign('HMAC',mac,enc.encode(password.normalize('NFKC')));
  const key=await crypto.subtle.importKey('raw',seed,'PBKDF2',false,['deriveBits']);
  return b64(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations},key,256)));
}
export async function hashPassword(password,env){
  const salt=b64(random(16));
  return ITERATIONS+'$'+salt+'$'+await derive(password,salt,ITERATIONS,env.PASSWORD_PEPPER);
}
const DUMMY=ITERATIONS+'$AAAAAAAAAAAAAAAAAAAAAA$'+'A'.repeat(43);
export async function checkPassword(password,stored,env){
  const [iterations,salt,hash]=stored.split('$');
  return same(await derive(password,salt,Number(iterations),env.PASSWORD_PEPPER),hash);
}
const cleanCode=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');

const text=value=>typeof value==='string'?value.trim():'';
function readName(body){
  const username=text(body.username).toLowerCase(),name=text(body.name).replace(/\s+/g,' ');
  if(!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username))throw Error('მომხმარებლის სახელი: 3–32 სიმბოლო, ლათინური ასოები, ციფრები, წერტილი, ტირე.');
  if(!name||name.length>60)throw Error('მიუთითე სახელი, მაქსიმუმ 60 სიმბოლო.');
  return {username,name};
}
function readRole(body){
  if(!['admin','editor'].includes(body.role))throw Error('აირჩიე როლი.');
  return body.role;
}
export function readPassword(value,username=''){
  if(typeof value!=='string'||value.length<6||value.length>200)throw Error('პაროლი უნდა შეიცავდეს მინიმუმ 6 სიმბოლოს.');
  if(new Set(value).size<3||['123456','654321','123123','qwerty'].includes(value.toLowerCase())||(username&&value.toLowerCase().includes(username)))throw Error('პაროლი ძალიან მარტივია.');
  return value;
}
const view=u=>({id:u.id,username:u.username,name:u.name,role:u.role,active:!!u.active,mustChange:!!u.must_change,
  hasRecovery:!!u.recovery,created:u.created,lastLogin:u.last_login,deleted:u.deleted});

const log=(db,actor,action,target='')=>db.prepare('INSERT INTO audit(at,actor,action,target) VALUES(?,?,?,?)').bind(now(),actor,action,target);
const endSessions=(db,id,keep='')=>db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').bind(id,keep);
const byId=(db,id)=>db.prepare('SELECT * FROM users WHERE id=?').bind(id).first();

// The counter is raised before the password is checked, so parallel guesses all count.
async function limited(db,limits){
  const time=Date.now();
  const rows=await db.batch(limits.map(([key])=>db.prepare(`INSERT INTO attempts(key,count,reset) VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET count=CASE WHEN reset<? THEN 1 ELSE count+1 END,
    reset=CASE WHEN reset<? THEN ? ELSE reset END RETURNING count`).bind(key,time+WINDOW,time,time,time+WINDOW)));
  return rows.some((r,i)=>r.results[0].count>limits[i][1]);
}
const guard=(db,username,ip)=>limited(db,[['login:'+username+':'+ip,8],['ip:'+ip,40],['user:'+username,60]]);
const forgive=(db,username,ip)=>db.prepare('DELETE FROM attempts WHERE key IN (?,?) OR reset<?').bind('login:'+username+':'+ip,'user:'+username,Date.now());
const tooMany=()=>fail('ძალიან ბევრი მცდელობა. სცადე 15 წუთში.',429);

export async function currentUser(request,env){
  const token=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get('authorization')||'')?.[1];
  if(!token)return null;
  const hashed=await sha(token);
  const user=await env.DB.prepare(`SELECT users.* FROM sessions JOIN users ON users.id=sessions.user_id
    WHERE sessions.token=? AND sessions.expires>? AND users.active=1 AND users.deleted IS NULL`).bind(hashed,Date.now()).first();
  return user?{...user,session:hashed}:null;
}
async function openSession(db,user){
  const token=b64(random(32));
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires<?').bind(Date.now()),
    db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').bind(await sha(token),user.id,Date.now()+SESSION),
    db.prepare('UPDATE users SET last_login=? WHERE id=?').bind(now(),user.id)
  ]);
  return token;
}
const insertUser=(db,u)=>db.prepare(`INSERT INTO users(id,username,name,role,password,must_change,created)
  VALUES(?,?,?,?,?,?,?)`).bind(u.id,u.username,u.name,u.role,u.password,u.must,now());

// Routes that work without a session.
export async function openRoutes(request,env,path,ip){
  const db=env.DB;
  if(request.method==='GET'&&path==='/api/setup'){
    return json({needed:!await db.prepare('SELECT id FROM users LIMIT 1').first()});
  }
  if(request.method!=='POST'||!['/api/setup','/api/auth/login','/api/auth/recover'].includes(path))return null;
  const body=await jsonBody(request);
  if(!body)return fail('არასწორი მოთხოვნა.');

  if(path==='/api/setup'){
    if(await db.prepare('SELECT id FROM users LIMIT 1').first())return fail('ადმინისტრატორი უკვე შექმნილია.',409);
    if(await limited(db,[['setup:'+ip,10]]))return tooMany();
    if(!env.SETUP_CODE||env.SETUP_CODE.length<16||!same(await sha(text(body.code)),await sha(env.SETUP_CODE)))return fail('დაყენების კოდი არასწორია.',403);
    const names=readName(body);readPassword(body.password,names.username);
    const id=crypto.randomUUID();
    // The condition keeps two simultaneous requests from both creating an owner.
    const made=await db.prepare(`INSERT INTO users(id,username,name,role,password,must_change,created)
      SELECT ?,?,?,'admin',?,0,? WHERE NOT EXISTS (SELECT 1 FROM users)`)
      .bind(id,names.username,names.name,await hashPassword(body.password,env),now()).run();
    if(!made.meta.changes)return fail('ადმინისტრატორი უკვე შექმნილია.',409);
    await log(db,names.username,'პირველი ადმინისტრატორის შექმნა',names.username).run();
    const user=await byId(db,id);
    return json({token:await openSession(db,user),user:view(user)},201);
  }

  const username=text(body.username).toLowerCase().slice(0,64);
  if(await guard(db,username,ip))return tooMany();
  const user=await db.prepare('SELECT * FROM users WHERE username=? AND deleted IS NULL AND active=1').bind(username).first();
  if(path==='/api/auth/login'){
    const password=typeof body.password==='string'?body.password.slice(0,200):'';
    const right=await checkPassword(password,user?user.password:DUMMY,env);
    if(!user||!right)return fail('მომხმარებლის სახელი ან პაროლი არასწორია.',401);
    await db.batch([forgive(db,username,ip),log(db,username,'შესვლა')]);
    return json({token:await openSession(db,user),user:view(user)});
  }
  // Recovery with the personal one-time code.
  const given=await sha(cleanCode(body.code));
  if(!user||!user.recovery||!same(given,user.recovery))return fail('მომხმარებლის სახელი ან აღდგენის კოდი არასწორია.',401);
  readPassword(body.password,username);
  const changed=await db.prepare(`UPDATE users SET password=?,recovery='',must_change=0 WHERE id=? AND recovery=?`)
    .bind(await hashPassword(body.password,env),user.id,given).run();
  if(!changed.meta.changes)return fail('კოდი უკვე გამოყენებულია.',409);
  await db.batch([endSessions(db,user.id),forgive(db,username,ip),log(db,username,'პაროლის აღდგენა კოდით')]);
  return json({ok:true});
}

// Routes for the signed-in person's own account.
export async function accountRoutes(request,env,path,me,ip){
  const db=env.DB;
  if(request.method==='GET'&&path==='/api/auth/me')return json({user:view(me)});
  if(request.method!=='POST'||!['/api/auth/logout','/api/auth/password','/api/auth/recovery'].includes(path))return null;
  if(path==='/api/auth/logout'){
    await db.prepare('DELETE FROM sessions WHERE token=?').bind(me.session).run();
    return json({ok:true});
  }
  const body=await jsonBody(request);
  if(!body)return fail('არასწორი მოთხოვნა.');
  if(await guard(db,me.username,ip))return tooMany();
  if(typeof body.current!=='string'||!await checkPassword(body.current.slice(0,200),me.password,env))return fail('ამჟამინდელი პაროლი არასწორია.',403);
  if(path==='/api/auth/password'){
    readPassword(body.password,me.username);
    if(body.password===body.current)return fail('ახალი პაროლი უნდა განსხვავდებოდეს ძველისგან.');
    await db.batch([
      db.prepare('UPDATE users SET password=?,must_change=0 WHERE id=?').bind(await hashPassword(body.password,env),me.id),
      endSessions(db,me.id,me.session),forgive(db,me.username,ip),log(db,me.username,'საკუთარი პაროლის შეცვლა')
    ]);
    return json({user:view(await byId(db,me.id))});
  }
  const code=readable(5,5);
  await db.batch([
    db.prepare('UPDATE users SET recovery=? WHERE id=?').bind(await sha(cleanCode(code)),me.id),
    forgive(db,me.username,ip),log(db,me.username,'აღდგენის კოდის შექმნა')
  ]);
  return json({code});
}

// Administrators only.
const OTHER_ADMIN=`EXISTS (SELECT 1 FROM users o WHERE o.id<>users.id AND o.role='admin' AND o.active=1 AND o.deleted IS NULL)`;
export async function userRoutes(request,env,path,me){
  const db=env.DB;
  if(request.method==='GET'&&path==='/api/users'){
    const {results}=await db.prepare('SELECT * FROM users ORDER BY created').all();
    return json({users:results.map(view)});
  }
  if(request.method==='GET'&&path==='/api/audit'){
    const {results}=await db.prepare('SELECT at,actor,action,target FROM audit ORDER BY id DESC LIMIT 100').all();
    return json({audit:results});
  }
  if(request.method!=='POST')return null;
  const match=/^\/api\/users(?:\/([a-f0-9-]{36})(?:\/(delete|restore|purge|password))?)?$/.exec(path);
  if(!match)return null;
  const [,id,op]=match;
  const body=await jsonBody(request);
  if(!body)return fail('არასწორი მოთხოვნა.');
  const taken=async(username,except='')=>{
    const other=await db.prepare('SELECT deleted FROM users WHERE username=? AND id<>?').bind(username,except).first();
    return other&&fail(other.deleted?'ეს სახელი წაშლილ მომხმარებელს ეკუთვნის. აღადგინე ის ან აირჩიე სხვა სახელი.':'ეს მომხმარებლის სახელი დაკავებულია.',409);
  };
  if(!id){
    const names=readName(body),role=readRole(body);
    const password=body.password?readPassword(body.password,names.username):readable(1,6);
    const clash=await taken(names.username);if(clash)return clash;
    const user={id:crypto.randomUUID(),...names,role,password:await hashPassword(password,env),must:1};
    await db.batch([insertUser(db,user),log(db,me.username,'მომხმარებლის დამატება',names.username)]);
    return json({user:view(await byId(db,user.id)),password},201);
  }
  const user=await byId(db,id);
  if(!user)return fail('მომხმარებელი ვერ მოიძებნა.',404);
  const self=user.id===me.id;
  const lost=()=>fail('უნდა დარჩეს მინიმუმ ერთი აქტიური ადმინისტრატორი.',409);
  if(!op){
    if(user.deleted)return fail('ჯერ აღადგინე მომხმარებელი.',409);
    const names=readName(body),role=readRole(body),active=body.active===false?0:1;
    if(self&&(role!=='admin'||!active))return fail('საკუთარ თავს ვერ დაბლოკავ და როლს ვერ შეუცვლი.',409);
    const clash=await taken(names.username,id);if(clash)return clash;
    const done=await db.prepare(`UPDATE users SET username=?,name=?,role=?,active=? WHERE id=?
      AND (? OR ${OTHER_ADMIN})`).bind(names.username,names.name,role,active,id,role==='admin'&&active?1:0).run();
    if(!done.meta.changes)return lost();
    await db.batch([...(active?[]:[endSessions(db,id)]),log(db,me.username,!!user.active===!!active?'მომხმარებლის რედაქტირება':active?'მომხმარებლის განბლოკვა':'მომხმარებლის დაბლოკვა',names.username)]);
    return json({user:view(await byId(db,id))});
  }
  if(op==='password'){
    if(self)return fail('საკუთარი პაროლი შეცვალე ანგარიშის ფანჯრიდან.',409);
    if(user.deleted)return fail('ჯერ აღადგინე მომხმარებელი.',409);
    const password=body.password?readPassword(body.password,user.username):readable(1,6);
    await db.batch([
      db.prepare("UPDATE users SET password=?,must_change=1,recovery='' WHERE id=?").bind(await hashPassword(password,env),id),
      endSessions(db,id),db.prepare('DELETE FROM attempts WHERE key=? OR key LIKE ?').bind('user:'+user.username,'login:'+user.username+':%'),
      log(db,me.username,'პაროლის განულება',user.username)
    ]);
    return json({user:view(await byId(db,id)),password});
  }
  if(op==='delete'){
    if(self)return fail('საკუთარ ანგარიშს ვერ წაშლი.',409);
    if(user.deleted)return fail('მომხმარებელი უკვე წაშლილია.',409);
    const done=await db.prepare(`UPDATE users SET deleted=? WHERE id=? AND ${OTHER_ADMIN}`).bind(now(),id).run();
    if(!done.meta.changes)return lost();
    await db.batch([endSessions(db,id),log(db,me.username,'მომხმარებლის წაშლა',user.username)]);
    return json({user:view(await byId(db,id))});
  }
  if(!user.deleted)return fail('მომხმარებელი წაშლილი არ არის.',409);
  if(op==='restore'){
    await db.batch([db.prepare('UPDATE users SET deleted=NULL WHERE id=?').bind(id),log(db,me.username,'მომხმარებლის აღდგენა',user.username)]);
    return json({user:view(await byId(db,id))});
  }
  await db.batch([db.prepare('DELETE FROM users WHERE id=? AND deleted IS NOT NULL').bind(id),endSessions(db,id),log(db,me.username,'მომხმარებლის საბოლოო წაშლა',user.username)]);
  return json({ok:true});
}
