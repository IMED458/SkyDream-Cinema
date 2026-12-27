// Sign-in, first set-up, password recovery and the signed-in person's own account.
import {API} from '../config.js';
const KEY='sky-panel';
let user=null,started=null;
export const me=()=>user;
export const session={
  get(){try{return sessionStorage.getItem(KEY)}catch{return null}},
  set(v){try{v?sessionStorage.setItem(KEY,v):sessionStorage.removeItem(KEY)}catch{}}
};
export async function request(path,body){
  const options={cache:'no-store',headers:{},signal:AbortSignal.timeout(30000)};
  const token=session.get();
  if(token)options.headers.authorization='Bearer '+token;
  if(body!==undefined){
    const file=body instanceof File;
    options.method='POST';options.headers['content-type']=file?body.type:'application/json';
    options.body=file?body:JSON.stringify(body);
  }
  let r;
  try{r=await fetch(API+path,options)}catch{throw Error('სერვერთან კავშირი ვერ დამყარდა. შეამოწმე ინტერნეტი და სცადე ხელახლა.')}
  const data=await r.json().catch(()=>({error:'სერვერმა არასწორი პასუხი დააბრუნა.'}));
  if(!r.ok||data.error){
    const e=Error(data.error||'მოთხოვნა ვერ შესრულდა.');e.status=r.status;
    if(r.status===401&&token){session.set(null);location.reload()}
    throw e;
  }
  return data;
}
const gate=document.querySelector('#gate');
const esc=v=>String(v??'').replace(/[&<>"']/g,a=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[a]));
export const field=(name,label,{type='text',auto='off',hint='',value='',min='',required=true}={})=>`<label class="fld"><span>${label}</span><input name="${name}" type="${type}" autocomplete="${auto}" value="${esc(value)}" ${min?`minlength="${min}"`:''} ${required?'required':''} ${type==='text'?'autocapitalize="none" spellcheck="false"':''}>${hint?`<small>${hint}</small>`:''}</label>`;
const passwords=(label='ახალი პაროლი')=>field('password',label,{type:'password',auto:'new-password',min:10,hint:'მინიმუმ 10 სიმბოლო'})+field('again','გაიმეორე პაროლი',{type:'password',auto:'new-password',min:10});
export function values(form){
  const data=Object.fromEntries(new FormData(form));
  if('again' in data){if(data.again!==data.password)throw Error('პაროლები არ ემთხვევა.');delete data.again}
  return data;
}
// Wires a form: one submission at a time, errors shown inside it.
export function submit(form,fn){
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const button=form.querySelector('[type=submit]'),error=form.querySelector('.form-error');
    if(button.disabled)return;
    button.disabled=true;error.textContent='';
    try{await fn(values(form))}catch(e){error.textContent=e.message}finally{button.disabled=false}
  });
}
function screen(title,text,fields,ok,fn,links=''){
  document.body.classList.add('locked');gate.hidden=false;
  gate.innerHTML=`<div class="gate-card"><img src="../assets/logo.svg" alt="Sky Dream Cinema"><h1>${title}</h1>${text?`<p>${text}</p>`:''}
    <form>${fields}<div class="form-error" role="alert"></div><button type="submit" class="btn gold">${ok}</button></form>${links}</div>`;
  submit(gate.querySelector('form'),fn);
  gate.querySelector('input')?.focus();
}
const link=(id,label)=>`<button type="button" class="text-link" id="${id}">${label}</button>`;
async function enter(next){
  user=next;
  if(user.mustChange)return replaceTemporary();
  gate.hidden=true;gate.innerHTML='';document.body.classList.remove('locked');
  await started();
}
function login(message=''){
  screen('მართვის პანელი',message,field('username','მომხმარებლის სახელი',{auto:'username'})+field('password','პაროლი',{type:'password',auto:'current-password'}),'შესვლა',async data=>{
    const r=await request('/api/auth/login',data);session.set(r.token);await enter(r.user);
  },link('forgot','დაგავიწყდა პაროლი?'));
  gate.querySelector('#forgot').onclick=recover;
}
function recover(){
  screen('პაროლის აღდგენა','შეიყვანე პირადი აღდგენის კოდი. თუ კოდი არ გაქვს, სთხოვე ადმინისტრატორს პაროლის განულება.',
    field('username','მომხმარებლის სახელი',{auto:'username'})+field('code','აღდგენის კოდი')+passwords(),'პაროლის შეცვლა',async data=>{
      await request('/api/auth/recover',data);login('პაროლი შეიცვალა. შედი ახალი პაროლით.');
    },link('back','შესვლაზე დაბრუნება'));
  gate.querySelector('#back').onclick=()=>login();
}
function setup(){
  screen('პირველი გაშვება','შექმენი მთავარი ადმინისტრატორი. დაყენების კოდი მხოლოდ სერვერის მფლობელს აქვს.',
    field('code','დაყენების კოდი')+field('name','სახელი და გვარი',{auto:'name'})+field('username','მომხმარებლის სახელი',{auto:'username',hint:'ლათინური ასოები, ციფრები, წერტილი, ტირე'})+passwords('პაროლი'),'შექმნა',async data=>{
      const r=await request('/api/setup',data);session.set(r.token);await enter(r.user);
    });
}
function replaceTemporary(){
  screen('აირჩიე ახალი პაროლი','შესული ხარ დროებითი პაროლით. გასაგრძელებლად შეცვალე.',field('current','დროებითი პაროლი',{type:'password',auto:'current-password'})+passwords(),'შენახვა',async data=>{
    await enter((await request('/api/auth/password',data)).user);
  },link('out','გასვლა'));
  gate.querySelector('#out').onclick=leave;
}
async function leave(){
  try{await request('/api/auth/logout',{})}catch{}
  session.set(null);location.reload();
}
export async function openGate(start){
  started=start;
  if(window.top!==window.self)return; // Never run inside someone else's page.
  try{
    if(session.get())return await enter((await request('/api/auth/me')).user);
    if((await request('/api/setup')).needed)setup();else login();
  }catch(e){
    screen('კავშირი ვერ დამყარდა',esc(e.message),'','ხელახლა ცდა',async()=>location.reload());
  }
}
export function accountActions(ui){
  const done=`<div class="actions"><button type="button" class="btn gold" data-cmd="cancel">დახურვა</button></div>`;
  return {
    logout:()=>ui.confirmAction('გასვლა','დახურავ პანელს ამ მოწყობილობაზე.','გასვლა',leave),
    open(){
      ui.modal('ჩემი ანგარიში',`<div class="confirm account"><p><b>${esc(user.name)}</b> · ${esc(user.username)}</p>
        <form id="own-password"><h3>პაროლის შეცვლა</h3>${field('current','ამჟამინდელი პაროლი',{type:'password',auto:'current-password'})}${passwords()}<div class="form-error" role="alert"></div><button type="submit" class="btn gold">პაროლის შენახვა</button></form>
        <form id="own-code"><h3>აღდგენის კოდი</h3><p>${user.hasRecovery?'კოდი უკვე შექმნილია. ახლის შექმნა ძველს გააუქმებს.':'კოდი არ გაქვს. შექმენი, რომ დავიწყებული პაროლი თვითონ აღადგინო.'}</p>${field('current','ამჟამინდელი პაროლი',{type:'password',auto:'current-password'})}<div class="form-error" role="alert"></div><button type="submit" class="btn outline">კოდის შექმნა</button></form></div>`,true);
      submit(ui.dlg.querySelector('#own-password'),async data=>{
        user=(await request('/api/auth/password',data)).user;ui.close();ui.notify('პაროლი შეიცვალა');
      });
      submit(ui.dlg.querySelector('#own-code'),async data=>{
        const {code}=await request('/api/auth/recovery',data);user.hasRecovery=true;
        ui.modal('აღდგენის კოდი',`<div class="confirm"><p>შეინახე უსაფრთხო ადგილას. კოდი მეორედ აღარ გამოჩნდება და ერთხელ გამოიყენება.</p><output class="secret">${esc(code)}</output>${done}</div>`,true);
      });
    }
  };
}
