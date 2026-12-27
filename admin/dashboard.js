import {icons} from './pictograms.js';
import {mountEditor} from './editors.js';
import {validateCatalog} from '../core/validate.js';
import {resolve} from '../config.js';
import {request,session,openGate,accountActions,me} from './account.js';
import {usersPage} from './users.js';

const $=sel=>document.querySelector(sel);
const dlg=$('#modal');
const main=$('#main');
const pages={
  home:['მიმოხილვა','layout-dashboard'],movies:['ფილმები','film'],
  shows:['სეანსები','calendar-days'],halls:['დარბაზები','armchair'],
  settings:['საიტის მართვა','settings-2'],history:['ვერსიები','history'],users:['მომხმარებლები','users']
};
const labels={movie:'ფილმის',show:'სეანსის',hall:'დარბაზის'};
const makeIcon=k=>`<svg class="ico" width="20" height="20" viewBox="0 0 24 24" stroke-width="1.7" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">${icons[k]||''}</svg>`;
const esc=v=>String(v??'').replace(/[&<>"']/g,a=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[a]));
const money=n=>n+' ₾';
const button=(cmd,html,cl='',label='',off=false)=>`<button type="button" class="btn ${cl}" data-cmd="${esc(cmd)}" ${label?`aria-label="${esc(label)}" title="${esc(label)}"`:''} ${off?'disabled':''}>${html}</button>`;
const tool=(cmd,ic,label,off=false)=>button(cmd,makeIcon(ic),'mini',label,off);
const on=(f)=>f?.active;
const name=m=>esc(m.name[0]);
const poster=m=>`<img class="thumb" src="${esc(resolve(m.poster))}" alt="">`;
const months='იანვარი თებერვალი მარტი აპრილი მაისი ივნისი ივლისი აგვისტო სექტემბერი ოქტომბერი ნოემბერი დეკემბერი'.split(' ');
const fmt=(d,clock=false)=>{
  const local=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tbilisi',dateStyle:'short',timeStyle:'short'}).format(new Date(d));
  const [y,m,n]=local.slice(0,10).split('-');
  return Number(n)+' '+months[m-1]+', '+y+(clock?' · '+local.slice(-5):'');
};
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tbilisi',dateStyle:'short'}).format(new Date());
const allSeats=h=>h.rows.reduce((sum,n)=>sum+n,0);
const moviesById=id=>cat.movies.find(f=>f.id===id);
const hallsById=id=>cat.halls.find(h=>h.id===id);
const showing=s=>s.active && moviesById(s.movieId).active && hallsById(s.hallId).active;
const dates=()=>[...new Set(cat.shows.map(s=>s.date))].sort();
const preferred=()=>dates().find(d=>d>=today())||dates().at(-1)||today();
const showsOn=(day,room='')=>cat.shows.filter(s=>(!day||s.date===day)&&(!room||s.hallId===room)).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
const site=()=>'../';
const empty=text=>`<div class="empty">${text}</div>`;
const stateTag=active=>`<span class="tag ${active?'live':''}">${active?'აქტიური':'დამალული'}</span>`;
let page='home',state,cat,day='',room='',query='',busy=false,timer,accept=null,conflict=false;
const id=()=>crypto.randomUUID();
function notify(msg,err=false){
  const p=$('#feedback');p.textContent=msg;p.className=err?'bad visible':'visible';clearTimeout(timer);
  timer=setTimeout(()=>p.className='',err?7200:3400);
}
async function api(path,body){
  try{return await request('/api/manage/'+path,body)}
  catch(e){if(e.status===409)conflict=true;throw e}
}
const upload=async file=>(await api('upload',await shrink(file))).url;
function setData(value){
  state=value;cat=validateCatalog(value.catalog);
  if(day && !dates().includes(day))day=preferred();
  if(!day&&page!=='shows')day=preferred();
  if(room&&!hallsById(room))room='';
}
// Phone photos are far larger than the site needs. Animations stay untouched.
async function shrink(file){
  if(file.size<400000||!['image/jpeg','image/png','image/webp'].includes(file.type))return file;
  try{
    const bitmap=await createImageBitmap(file),scale=Math.min(1,2000/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise(done=>canvas.toBlob(done,'image/webp',.86));
    return blob?.type==='image/webp'&&blob.size<file.size?new File([blob],'image.webp',{type:'image/webp'}):file;
  }catch{return file}
}
async function load(){
  try{
    const data=await api('state');setData(data);conflict=false;render();
  }catch(e){
    main.innerHTML=`<div class="error-pane">${makeIcon('circle-alert')}<h2>მონაცემები ვერ ჩაიტვირთა</h2><p>${esc(e.message)}</p>${button('retry','ხელახლა ცდა','gold')}</div>`;
  }
}
function close(){if(dlg.open)dlg.close();dlg.innerHTML='';accept=null}
function modal(title,body,small=false){
  dlg.className=small?'small':'';
  dlg.innerHTML=`<div class="modal-top"><h2 id="modal-heading">${esc(title)}</h2>${tool('cancel','x','დახურვა')}</div>${body}`;
  if(!dlg.open)dlg.showModal();
  dlg.scrollTop=0;
}
function confirmAction(title,message,ok,fn,danger=false,extra=''){
  modal(title,`<div class="confirm"><p>${esc(message)}</p>${extra}<div id="op-error" role="alert"></div><div class="actions">${button('cancel','გაუქმება','plain')}${button('confirm',ok,danger?'danger':'gold')}</div></div>`,true);
  accept=fn;
}
function failure(e){
  const message=e.message||'ცვლილება ვერ შეინახა.';
  const inline=dlg.querySelector('#op-error,.ed-error');
  if(inline)inline.textContent=message;
  else notify(message,true);
  if(conflict){
    const bar=$('#top');bar.innerHTML=`<span class="warn">ვერსია შეიცვალა</span>${button('retry','განახლება','gold')}`;
    if(inline)inline.textContent='ვერსია შეიცვალა. ამ ფორმის მონაცემები ჯერ არ შენახულა. დააკოპირე შესწორებები, დახურე ფორმა და დააჭირე „განახლებას“.';
  }
}
async function commit(next,description,action='draft'){
  if(busy)return;
  let clean;
  try{clean=validateCatalog(next)}catch(e){failure(e);return}
  busy=true;document.body.classList.add('busy');dlg.inert=true;
  try{
    setData(await api('save',{version:state.version,catalog:clean,action,description}));
    close();render();notify(action==='publish'?'საიტი განახლდა':'მონახაზი შენახულია');
  }catch(e){failure(e)}finally{busy=false;document.body.classList.remove('busy');dlg.inert=false}
}
function renderSide(){
  $('#side').innerHTML=`<div class="brand"><img alt="Sky Dream Cinema" src="../assets/logo.svg"></div>
    <nav aria-label="მართვა">${Object.entries(pages).filter(([k])=>k!=='users'||me()?.role==='admin').map(([k,[title,icon]])=>`${k==='settings'?'<hr>':''}<a href="#${k}" ${page===k?'aria-current="page"':''}>${makeIcon(icon)}${title}</a>`).join('')}</nav>
    <div class="side-bottom"><a href="${site()}" target="_blank" rel="noopener">${makeIcon('globe')}საიტის ნახვა${makeIcon('external-link')}</a>
    <button type="button" class="profile" data-cmd="account"><div class="avatar">${esc((me()?.name||"").slice(0,1).toUpperCase())}</div><div>${esc(me()?.name)}<small>${me()?.role==="admin"?"ადმინისტრატორი":"რედაქტორი"}</small></div></button>
    <button type="button" class="side-out" data-cmd="logout">${makeIcon("log-out")}გასვლა</button></div>`;
}
function top(){
  const published=state.version===state.published;
  $('#top').innerHTML=`${button('menu',makeIcon('menu'),'mini mobile-menu','მენიუ')}
    <div class="crumb"><span>მართვის პანელი</span>${makeIcon('chevron-right')}<strong>${pages[page][0]}</strong></div>
    <div class="sync ${published?'':'edited'}">${makeIcon(published?'circle-check':'cloud')}${published?'გამოქვეყნებულია':'მონახაზი შენახულია'}</div>
    ${button('publish',makeIcon('cloud-upload')+'გამოქვეყნება',published?'outline':'gold','',published)}`;
}
function header(title,actions=''){
  return `<div class="headline"><h1>${title}</h1><div class="actions">${actions}</div></div>`;
}
function addButton(k){return button('add:'+k, makeIcon('plus')+labels[k]+' დამატება','gold')}
function filterDates(all=false){
  const opts=dates();
  return `<label class="select">${makeIcon('calendar-days')}<select id="day" aria-label="თარიღი">
    ${all?`<option value="">ყველა თარიღი</option>`:''}
    ${(opts.length?opts:[today()]).map(d=>`<option value="${d}" ${day===d?'selected':''}>${fmt(d)}</option>`).join('')}</select>${makeIcon('chevron-down')}</label>`;
}
function filterHall(){
  return `<label class="select"><select id="room" aria-label="დარბაზი"><option value="">ყველა დარბაზი</option>${cat.halls.map(h=>`<option value="${h.id}" ${room===h.id?'selected':''}>${name(h)}</option>`).join('')}</select>${makeIcon('chevron-down')}</label>`;
}
function search(placeholder){
  return `<label class="search">${makeIcon('search')}<input type="search" id="search" placeholder="${placeholder}" aria-label="ძებნა" value="${esc(query)}"></label>`;
}
const matches=f=>[...f.name,...(f.genre||[])].some(t=>t.toLowerCase().includes(query.toLowerCase().trim()));
function tools(k,m){
  return `<div class="row-tools">${tool('edit:'+k+':'+m.id,'pencil','რედაქტირება')}
    ${k==='show'?tool('copy:'+k+':'+m.id,'copy','სეანსის კოპირება'):''}
    ${tool('toggle:'+k+':'+m.id,m.active?'eye-off':'eye',m.active?'დამალვა':'გამოჩენა')}
    ${tool('remove:'+k+':'+m.id,'trash-2','წაშლა')}</div>`;
}
function showTable(full=false){
  const items=showsOn(day,full?room:'').filter(s=>!full||matches(moviesById(s.movieId)));
  if(!items.length)return empty('სეანსები არ მოიძებნა');
  return `<div class="table-scroll"><table><thead><tr><th>დრო</th><th>ფილმი</th><th>დარბაზი</th>${full?'<th>თავისუფალი</th>':''}<th>ფასი</th><th class="sr">მართვა</th></tr></thead><tbody>${items.map(s=>{
    const f=moviesById(s.movieId),h=hallsById(s.hallId);
    const count=allSeats(h)-new Set([...h.blocked,...s.blocked]).size;
    return `<tr class="${showing(s)?'':'muted'}"><td class="time">${s.time}${day?'':`<small>${s.date}</small>`}</td>
      <td><button class="title-cell" data-cmd="edit:show:${s.id}">${poster(f)}<span>${name(f)}<small>${h.format} · ${s.language} · ${f.age}${showing(s)?'':' · დამალული'}</small></span></button></td>
      <td>${name(h)}</td>${full?`<td>${count} / ${allSeats(h)}</td>`:''}<td class="price">${money(s.price)}</td>
      <td>${full?tools("show",s):tool("edit:show:"+s.id,"pencil","სეანსის რედაქტირება "+s.time)}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
function dashboard(){
  const liveMovies=cat.movies.filter(on),liveHalls=cat.halls.filter(on),sessions=showsOn(day).filter(showing);
  const counts=[['ფილმები',liveMovies.length,'film','movies'],['სეანსები',sessions.length,'calendar-days','shows'],['დარბაზები',liveHalls.length,'clapperboard','halls'],['ადგილები',liveHalls.reduce((a,h)=>a+allSeats(h)-h.blocked.length,0),'armchair','halls']];
  return header('მიმოხილვა',filterDates()+addButton('show'))+`<div class="stats">${counts.map(([title,value,icon,k])=>`<a href="#${k}" class="stat"><div class="tile">${makeIcon(icon)}</div><div><span>${title}</span><strong>${value}</strong></div></a>`).join('')}</div>
  <div class="split"><div class="panel schedule"><div class="panel-title"><h2>სეანსების განრიგი</h2><a href="#shows">ყველა სეანსი${makeIcon('chevron-right')}</a></div>${showTable()}</div>
  <div class="rail"><div class="panel lineup"><div class="panel-title"><h2>აფიშა</h2>${tool('add:movie','plus','ფილმის დამატება')}</div>
  ${cat.movies.length?cat.movies.slice(0,6).map(f=>`<button class="lineup-item" data-cmd="edit:movie:${f.id}">${poster(f)}<span>${name(f)}<small>${f.active?esc(f.genre[0])+' · '+f.length+' წთ':'დამალული'}</small></span>${makeIcon('chevron-right')}</button>`).join(''):empty('დაამატე პირველი ფილმი')}
  <a class="more" href="#movies">ფილმების მართვა${makeIcon('chevron-right')}</a></div>
  <div class="panel preview"><img src="${esc(resolve(cat.settings.roomImage))}" alt=""><a target="_blank" rel="noopener" href="${site()}">საიტის ნახვა${makeIcon('external-link')}</a></div></div></div>`;
}
function movieGrid(){
  return `<div class="grid">${cat.movies.filter(matches).map(f=>{
    const i=cat.movies.indexOf(f);
    return `<article class="panel movie"><button class="cover" data-cmd="edit:movie:${f.id}"><img src="${esc(resolve(f.image))}" alt="">${stateTag(f.active)}</button>
      <div class="movie-body"><button class="movie-name" data-cmd="edit:movie:${f.id}"><h3>${name(f)}</h3><small>${esc(f.genre[0])} · ${f.length} წთ · ${f.age}</small></button>
      <p>${cat.shows.filter(s=>s.movieId===f.id).length} სეანსი${f.featured?' · მთავარ ეკრანზე':''}</p>
      <div class="bottom"><div class="row-tools">${tool('up:movie:'+f.id,'arrow-up','ზემოთ გადატანა',i===0)}${tool('down:movie:'+f.id,'arrow-down','ქვემოთ გადატანა',i===cat.movies.length-1)}</div>${tools('movie',f)}</div></div></article>`;
  }).join('')||empty('ფილმები არ მოიძებნა')}</div>`
}
function hallGrid(){
  return `<div class="halls">${cat.halls.map(h=>`<article class="panel hall"><div class="panel-title"><h2>${name(h)} · ${h.format}</h2>${stateTag(h.active)}</div>
    <button class="seat-preview" data-cmd="edit:hall:${h.id}" aria-label="${name(h)}"><div></div>
     ${h.rows.map((n,r)=>`<span>${Array.from({length:n},(_,i)=>`<i class="${h.blocked.includes((r+1)+'-'+(i+1))?'blocked':''}"></i>`).join('')}</span>`).join('')}
    </button>
    <div class="bottom"><span>${h.rows.length} რიგი · ${allSeats(h)} ადგილი<small>${h.blocked.length} დახურული</small></span>${tools('hall',h)}</div></article>`).join('')||empty('დაამატე დარბაზი')}</div>`;
}
function settingsView(){
  const s=cat.settings;
  return `<div class="settings-grid"><div class="panel"><div class="panel-title"><h2>ინფორმაცია</h2>${tool('edit:settings','pencil','რედაქტირება')}</div>
    ${[['კინოთეატრი',s.brand],['ტელეფონი',s.phone],['მისამართი',s.address[0]],['საწყისი ენა',s.defaultLang==='ka'?'ქართული':'English'],['განცხადება',s.notice[0]||'—'],['ბილეთები',s.ticketMode==='demo'?'დემო':'მხოლოდ ინფორმაცია'],['გაყიდვის პირობები',s.salesText[0]]].map(([k,v])=>`<div class="setting-row"><span>${k}</span><b>${esc(v)}</b></div>`).join('')}
  </div><div class="rail"><div class="panel brand-card"><img src="${esc(resolve(s.roomImage))}" class="wall" alt=""><img src="${esc(resolve(s.logo))}" alt="ლოგო"></div><div class="panel">
    <div class="panel-title"><h2>მთავარი გვერდი</h2></div>
    ${[['ანიმაცია',s.heroMotion],['აფიშა',s.showGallery],['დარბაზები',s.showHalls]].map(([k,v])=>`<div class="setting-row"><span>${k}</span><b>${v?'ჩართულია':'გამორთულია'}</b></div>`).join('')}
    <div class="setting-row"><span>მთავარი ფერი</span><b><i style="background:${s.accent}"></i>${s.accent}</b></div></div></div></div>`;
}
function historyView(){
  return `<p class="help">აღდგენილი ვერსია ჯერ მონახაზად შეინახება. საიტი მხოლოდ გამოქვეყნების შემდეგ შეიცვლება.</p>
    <div class="panel history">${state.history.map(rev=>`<div class="revision">
      <div class="revision-icon">${makeIcon(rev.action==='publish'?'cloud-upload':'save')}</div>
      <div><h3>${esc(rev.description)}</h3><small>ვერსია ${rev.version}${rev.created?' · '+fmt(rev.created,true):''}${rev.author?' · '+esc(rev.author):''} · ${rev.action==='publish'?'გამოქვეყნება':'მონახაზი'}</small></div>
      <div class="end">${rev.version===state.published?'<span class="tag live">საიტზე</span>':''}
      ${rev.version===state.version?'<span class="tag">მიმდინარე</span>':button('restore:'+rev.version,makeIcon('rotate-ccw')+'აღდგენა','outline')}</div></div>`).join('')}</div>`;
}
function render(){
  renderSide();top();
  main.innerHTML={
    home:dashboard,
    movies:()=>header("ფილმები",search("ფილმის ძებნა")+addButton("movie"))+'<div id="result">'+movieGrid()+'</div>',
    shows:()=>header("სეანსები",button('duplicate',makeIcon('copy')+'დღის კოპირება','outline','',!day||!showsOn(day).length)+addButton("show"))+
      `<div class="filters">${filterDates(true)}${filterHall()}${search('ფილმის ძებნა')}</div><div id="result" class="panel sessions">${showTable(true)}</div>`,
    halls:()=>header("დარბაზები",addButton('hall'))+hallGrid(),
    settings:()=>header("საიტის მართვა",button("edit:settings",makeIcon('pencil')+'რედაქტირება','gold'))+settingsView(),
    history:()=>header("ვერსიები",button('export',makeIcon('download')+'ექსპორტი','outline')+button('import',makeIcon('upload')+'იმპორტი','outline'))+historyView(),
    users:()=>people.view()
  }[page]();
}


function fresh(kind){
  const uid=id();
  switch(kind){
    case 'movie': return {id:uid,slug:uid,name:['',''],genre:['',''],story:['',''],length:100,hue:0,active:true,featured:true,age:'13+',poster:'',image:'',trailer:''};
    case 'hall':return {id:uid,name:['',''],format:'2D',rows:[9,9,9,9,9],blocked:[],active:true};
    case 'show':return {id:uid,movieId:cat.movies.find(on)?.id||cat.movies[0]?.id||'',hallId:room||cat.halls.find(on)?.id||cat.halls[0]?.id||'',date:day||today(),time:'12:00',price:12,language:'GEO',active:true,blocked:[]};
  }
}
function openEditor(kind,existing,duplicate=false){
  if(kind==='show' && (!cat.movies.length||!cat.halls.length))return notify("ჯერ დაამატე ფილმი და დარბაზი.",true);
  const item=existing?structuredClone(existing):fresh(kind);
  if(duplicate){item.id=id();item.blocked=[]}
  const title=kind==='settings'?pages.settings[0]:duplicate?'სეანსის კოპირება':labels[kind]+(existing?' რედაქტირება':' დამატება');
  modal(title,'<div class="editor"></div>');
  mountEditor($('.editor'),{kind,item,catalog:cat,upload,onCancel:close,onSave(updated){
    const next=structuredClone(cat);
    if(kind==='settings')next.settings=updated;
    else{
      const list=next[kind+'s'],i=list.findIndex(f=>f.id===updated.id);
      if(i<0)list.push(updated);else list[i]=updated;
    }
    const target=kind==='show'?moviesById(updated.movieId).name[0]+' · '+updated.date+' '+updated.time:updated.name?.[0]||updated.brand;
    const clean=validateCatalog(next);
    if(kind==='show'){day=updated.date;room=''}
    commit(clean,title+' · '+target);
  }});
  const submit=dlg.querySelector('.ed-submit');if(submit)submit.textContent="მონახაზის შენახვა";
}
function action(cmd){
  const [op,k,key]=cmd.split(':');
  if(busy)return;
  if(op==='retry')return load();
  if(op==='menu')return document.body.classList.toggle('nav-open');
  if(op==='cancel')return close();
  if(op==='confirm')return accept?.();
  if(op==='account')return account.open();
  if(op==='logout')return account.logout();
  if(op==='user')return people.action(k,key);
  if(!cat)return;
  const list=cat[k+'s'],i=list?.findIndex(it=>it.id===key),rec=k==='settings'?cat.settings:list?.[i];
  if(op==='add')return openEditor(k);
  if(op==='edit'||op==='copy')return openEditor(k,rec,op==='copy');
  if(op==='toggle'||op==='up'||op==='down'){
    const next=structuredClone(cat),arr=next[k+'s'];
    if(op==='toggle')arr[i].active=!arr[i].active;
    else{const j=i+(op==='up'?-1:1);if(!arr[j])return;[arr[i],arr[j]]=[arr[j],arr[i]]}
    return commit(next,labels[k]+(op==='toggle'?(rec.active?' დამალვა':' გამოჩენა'):' გადაადგილება')+' · '+(rec.name?.[0]||rec.time));
  }
  if(op==='remove'){
    const dep=cat.shows.filter(s=>s[k+'Id']===key).length;
    const what=k==='show'?moviesById(rec.movieId).name[0]+' · '+rec.date+' '+rec.time:rec.name[0];
    return confirmAction(labels[k]+' წაშლა','„'+what+'“ წაიშლება მონახაზიდან.'+(dep?' ასევე წაიშლება '+dep+' დაკავშირებული სეანსი.':''),'წაშლა',()=>{
      const next=structuredClone(cat);next[k+'s'].splice(i,1);
      if(dep)next.shows=next.shows.filter(s=>s[k+'Id']!==key);
      return commit(next,labels[k]+' წაშლა · '+what)
    },true)
  }
  if(op==='duplicate'){
    const source=showsOn(day);const nextDay=new Date(day+'T12:00:00Z');nextDay.setUTCDate(nextDay.getUTCDate()+1);
    return confirmAction('დღის კოპირება',fmt(day)+' · '+source.length+' სეანსი დაკოპირდება ახალ თარიღზე. ადგილების დაკავების სტატუსი განულდება.','კოპირება',()=>{
      const target=$('#newdate').value;
      if(!target||target===day)throw Error('აირჩიე განსხვავებული თარიღი.');
      const next=structuredClone(cat);next.shows.push(...source.map(s=>({...s,date:target,id:id(),blocked:[]})));
      const clean=validateCatalog(next);const from=day;day=target;room='';
      return commit(clean,'დღის კოპირება · '+from+' → '+target);
    },false,`<label class="copydate">ახალი თარიღი<input id="newdate" type="date" value="${nextDay.toISOString().slice(0,10)}"></label>`)
  }
  if(op==='publish'){
    const enabled=cat.shows.filter(showing).length;
    return confirmAction("გამოქვეყნება","მთავარ საიტზე გამოჩნდება "+cat.movies.filter(on).length+" ფილმი და "+enabled+" სეანსი. ცვლილება არ შეეხება საიტის წვდომის პარამეტრებს.","გამოქვეყნება",()=>commit(cat,"აფიშის გამოქვეყნება",'publish'))
  }
  if(op==='restore'){
    return confirmAction("ვერსიის აღდგენა","ვერსია "+k+" შეინახება ახალ მონახაზად. მოქმედი აფიშა უცვლელი დარჩება.","აღდგენა",async()=>{
      const previous=await api('history/'+k);return commit(previous.catalog,"აღდგენილია ვერსია "+k)
    });
  }
  if(op==='export'){
    const blob=new Blob([JSON.stringify(cat,null,2)],{type:'application/json'});
    const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download='SkyDream-v'+state.version+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);return
  }
  if(op==='import')$('#importfile').click();
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-cmd]');
  if(!b){if(e.target.closest('nav a'))document.body.classList.remove('nav-open');return}
  try{await action(b.dataset.cmd)}catch(e){failure(e)}
});
$('#importfile').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    if(file.size>2500000)throw Error("ფაილი ზედმეტად დიდია.");
    const obj=validateCatalog(JSON.parse(await file.text()));
    confirmAction('აფიშის იმპორტი',obj.movies.length+' ფილმი და '+obj.shows.length+' სეანსი ჩაანაცვლებს მიმდინარე მონახაზს.','იმპორტი',()=>commit(obj,'აფიშის იმპორტი'));
  }catch(e){failure(e)}
};
document.addEventListener('change',e=>{
  if(e.target.id==='day'){day=e.target.value;render()}
  if(e.target.id==='room'){room=e.target.value;render()}
});
document.addEventListener('input',e=>{
  if(e.target.id!=='search')return;
  query=e.target.value;
  $('#result').innerHTML=page==='movies'?movieGrid():showTable(true);
});
dlg.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
function navigate(){
  const key=location.hash.slice(1);
  page=Object.hasOwn(pages,key)&&(key!=='users'||me()?.role==='admin')?key:'home';
  query='';room='';
  document.body.classList.remove('nav-open');
  if(!busy)close();
  if(cat){if(!day&&page==='home')day=preferred();render();if(page==='users')people.load()}
  window.scrollTo(0,0);
}
window.addEventListener('hashchange',navigate);
document.addEventListener('keydown',e=>{if(e.key==='Escape')document.body.classList.remove('nav-open')});
window.addEventListener('beforeunload',e=>{if(busy||dlg.querySelector('form')){e.preventDefault();e.returnValue=true}});
const kit={modal,close,confirmAction,notify,button,tool,makeIcon,esc,fmt,header,empty,dlg,
  rerender:()=>{if(cat)render()},showing:()=>page==='users'};
const account=accountActions(kit);
const people=usersPage(kit);
// The panel is drawn only after the server confirms who is signed in.
openGate(async()=>{navigate();renderSide();await load();if(page==='users')people.load()});

