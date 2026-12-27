import { defaults } from '../core/defaults.js';
import { validateCatalog } from '../core/validate.js';
import { json, fail, common, bytesOf } from './http.js';
import { mediaStore } from './media.js';
import { currentUser, openRoutes, accountRoutes, userRoutes } from './auth.js';

const base = {version:0,created:null,description:"საწყისი აფიშა",action:"publish",author:""};
const starter=()=>({...base,catalog:structuredClone(defaults)});
const maxFile=5*1024*1024, maxBody=1150*1024;
const types={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif','image/avif':'avif'};
const isKey=s=>/^\/media\/[a-f0-9-]{36}\.(jpg|png|webp|gif|avif)$/.test(s);

function identify(bytes) {
  const tag=(s,n=0)=>s.split('').every((c,i)=>bytes[n+i]===c.charCodeAt(0));
  if (bytes.length<16) return;
  if (tag('\x89PNG\r\n\x1a\n') && tag('IHDR',12))return 'image/png';
  if (tag('\xff\xd8\xff') && bytes.at(-2)===255 && bytes.at(-1)===217) return 'image/jpeg';
  if (tag('RIFF') && tag('WEBP',8) && tag('VP8',12))return 'image/webp';
  if (tag('GIF87a')||tag('GIF89a'))return 'image/gif';
  if (tag('ftyp',4) && (tag('avif',8)||tag('avis',8)))return 'image/avif';
}
async function upload(request,store){
  const bytes=await bytesOf(request,maxFile);
  if(!bytes)return fail("ფაილი 5 მბ-ზე დიდია.",413);
  const mime=identify(bytes);
  if(!mime || request.headers.get("content-type")!==mime) return fail("გამოიყენე JPG, PNG, WebP, GIF ან AVIF სურათი.",415);
  const key="media/"+crypto.randomUUID()+"."+types[mime];
  await store.put(key,bytes,mime);
  return json({url:"/"+key},201);
}
export async function media(path,store){
  if(!isKey(path))return fail("სურათი ვერ მოიძებნა.",404);
  let file=await store.get(path.slice(1));
  if(!file)return fail("სურათი ვერ მოიძებნა.",404);
  const mime=file.type;
  if(!Object.hasOwn(types,mime))return fail("არასწორი ფორმატი",415);
  return new Response(file.body,{headers:{...common,"cache-control":"public, max-age=31536000, immutable","content-type":mime,"content-security-policy":"default-src 'none'; sandbox","cross-origin-resource-policy":"cross-origin"}});
}
function pack(r){
  if(!r)return starter();
  const {document,...meta}=r;
  return {...meta,catalog:JSON.parse(document)};
}
async function snapshot(db,version) {
  if(version===0)return starter();
  const row=await db.prepare("SELECT * FROM revisions WHERE version=?").bind(version).first();
  return row?pack(row):null;
}
async function state(db){
  // One consistent read even if another administrator is saving.
  const [latest,published,history]=await db.batch([
    db.prepare("SELECT * FROM revisions ORDER BY version DESC LIMIT 1"),
    db.prepare("SELECT version FROM revisions WHERE action='publish' ORDER BY version DESC LIMIT 1"),
    db.prepare("SELECT version,action,created,description,author FROM revisions ORDER BY version DESC LIMIT 50")
  ]);
  const current=pack(latest.results[0]);
  return {...current, published:published.results[0]?.version??0,history:[...history.results,base]};
}
export function visitorCatalog(catalog){
  const movies=catalog.movies.filter(m=>m.active);
  const halls=catalog.halls.filter(h=>h.active);
  const mi=new Set(movies.map(m=>m.id)),hi=new Set(halls.map(h=>h.id));
  return {settings:catalog.settings,movies,halls,shows:catalog.shows.filter(s=>s.active&&mi.has(s.movieId)&&hi.has(s.hallId))};
}
async function publicRead(db){
  const rev=pack(await db.prepare("SELECT * FROM revisions WHERE action='publish' ORDER BY version DESC LIMIT 1").first());
  return json({version:rev.version,catalog:visitorCatalog(rev.catalog)});
}
async function commit(req,env,me){
  if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return fail("საჭიროა JSON.",415);
  const data=await bytesOf(req,maxBody);
  if(!data) return fail("მონაცემები ზედმეტად დიდია.",413);
  let payload;
  try{payload=JSON.parse(new TextDecoder().decode(data))}catch{return fail("დაზიანებული JSON ფაილი.")}
  const {version,action,description}=payload||{};
  if(!Number.isSafeInteger(version)||version<0||!['draft','publish'].includes(action))return fail("შეამოწმე ვერსია და მოქმედება.");
  let catalog;
  try{catalog=validateCatalog(payload.catalog)}catch(e){return fail(e.message,422)}
  const summary=String(description||"").trim().slice(0,160)|| (action==='publish'?"გამოქვეყნება":"მონახაზი");
  const body=JSON.stringify(catalog);
  if(new TextEncoder().encode(body).length>1000000)return fail("აფიშა ზედმეტად დიდია. შეამცირე ჩანაწერების რაოდენობა.",413);
  // The comparison and insert are atomic. Stale edits receive HTTP 409.
  const result=await env.DB.prepare(`INSERT INTO revisions(version,action,created,description,document,author)
    SELECT ?,?,?,?,?,? WHERE ?=(SELECT COALESCE(MAX(version),0) FROM revisions)`)
    .bind(version+1,action,new Date().toISOString(),summary,body,me.name,version).run();
  if(!result.meta.changes)return fail("უფრო ახალი ვერსია უკვე შენახულია. გადმოწერე შენი ცვლილებები და განაახლე გვერდი.",409);
  return json(await state(env.DB),201);
}

async function route(request,env,ip){
  const path=new URL(request.url).pathname;
  const get=request.method==='GET',post=request.method==='POST';
  if(get && path==='/api/catalog')return publicRead(env.DB);
  if(get && path.startsWith('/media/'))return media(path,mediaStore(env.DB));
  const open=await openRoutes(request,env,path,ip);
  if(open)return open;
  if(!/^\/api\/(auth|manage|users|audit)(\/|$)/.test(path))return fail("ვერ მოიძებნა.",404);

  const me=await currentUser(request,env);
  if(!me)return fail("საჭიროა ავტორიზაცია.",401);
  const account=await accountRoutes(request,env,path,me,ip);
  if(account)return account;
  // A temporary password only opens the "choose a new password" step.
  if(me.must_change)return fail("ჯერ შეცვალე დროებითი პაროლი.",403,{mustChange:true});
  if(path.startsWith('/api/users')||path==='/api/audit'){
    if(me.role!=='admin')return fail("ეს მოქმედება მხოლოდ ადმინისტრატორს შეუძლია.",403);
    return await userRoutes(request,env,path,me)||fail("ვერ მოიძებნა.",404);
  }
  if(get && path==='/api/manage/state')return json(await state(env.DB));
  if(get && /^\/api\/manage\/history\/\d{1,10}$/.test(path)){
    const row=await snapshot(env.DB,Number(path.split('/').at(-1)));
    return row?json(row):fail("ვერსია არ არსებობს.",404);
  }
  if(post && path==='/api/manage/save')return commit(request,env,me);
  if(post && path==='/api/manage/upload')return upload(request,mediaStore(env.DB));
  return fail("ვერ მოიძებნა.",404);
}

// env: DB, ALLOWED_ORIGINS (comma separated), PASSWORD_PEPPER, SETUP_CODE
export async function cinemaApi(request,env,ip='local'){
  const origin=request.headers.get('origin');
  const allowed=!!origin&&String(env.ALLOWED_ORIGINS||'').split(',').includes(origin);
  let response;
  if(request.method==='OPTIONS'){
    response=new Response(null,{status:allowed?204:403,headers:allowed?{
      'access-control-allow-methods':'GET, POST','access-control-allow-headers':'authorization, content-type','access-control-max-age':'86400'}:{}});
  }else if(request.method==='POST'&&!allowed)response=fail("ქმედება დაუშვებელია.",403);
  else try{
    if(!env.PASSWORD_PEPPER||env.PASSWORD_PEPPER.length<32)throw new Error('PASSWORD_PEPPER is missing');
    response=await route(request,env,ip);
  }catch(e){
    // Field checks throw plain Errors with a message for the person.
    if(e?.constructor===Error&&/[ა-ჰ]/.test(e.message))response=fail(e.message,422);
    else{
      console.error('Request failed',e?.name||'Error',e?.message);
      response=fail("სერვისი დროებით მიუწვდომელია. სცადე ხელახლა.",503);
    }
  }
  response.headers.append('vary','Origin');
  if(allowed)response.headers.set('access-control-allow-origin',origin);
  return response;
}
