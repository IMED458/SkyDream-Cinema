import { icons } from "./icons.js";
import { mountView } from "./view.js";
import { API, resolve } from "./config.js";

const $ = (sel,root=document) => root.querySelector(sel);
const $$ = (sel,root=document) => Array.from(root.querySelectorAll(sel));
const hero = $(".hero");
const dialog = $("#dialog");
const rm = matchMedia("(prefers-reduced-motion: reduce)");
let english=false, locale=null, settings=null, movies=[], halls=[], shows=[], featured=[], dates=[];
let day="", detailDay="", version=null, fetching=false, today="";
try { locale=localStorage.getItem("sd-language"); } catch {}
const t=(ka,en)=>english?en:ka;
// All user-editable copy is plain text. Keep raw values for DOM properties only.
const esc=value=>String(value??"").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const local=pair=>esc(pair?.[+english]);
function url(value){
  if(typeof value!=="string")return "";
  if(/^\/(assets|media)\/[a-zA-Z0-9._-]+$/.test(value))return resolve(value);
  try{const u=new URL(value); return u.protocol==="https:" && !u.username && !u.password?u.href:"";}catch{return ""}
}
const icon=name=>`<svg class="icon i-${name}" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
const ext=(href,html,cls="")=>url(href)?`<a class="${cls}" target="_blank" rel="noopener noreferrer" href="${esc(url(href))}">${html}</a>`:"";
const logo=()=>`<a class="brand" href="#home" aria-label="${esc(settings.brand)}">${url(settings.logo)?`<img src="${esc(url(settings.logo))}" alt="${esc(settings.brand)}" width="214" height="73">`:esc(settings.brand)}</a>`;
const btn=(act,label,cls="",extra="")=>`<button type="button" class="${cls}" data-act="${act}" ${extra}>${label}</button>`;
const circle=(act,ic,title,cls="")=>btn(act,icon(ic),"round "+cls,`aria-label="${title}"`);
const format=h=>esc(h.format);
const hall=h=>local(h.name);
const description=s=>[hall(s.hall),format(s.hall),esc(s.language)].join(" · ");
const duration=f=>[Math.floor(f.length/60)?Math.floor(f.length/60)+t(" სთ","h"):"",f.length%60?f.length%60+t(" წთ","m"):""].filter(Boolean).join(" ");
const poster=f=>esc(url(f.poster));
const art=f=>url(f?.image)||url(f?.poster)||url(settings.logo);
const linkToTrailer=f=>/^[A-Za-z0-9_-]{11}$/.test(f.trailer||"")?ext("https://www.youtube.com/watch?v="+f.trailer,icon("play")+t("ტრეილერი","Trailer"),"btn ghost trailer"):"";
const purchase=()=>local(settings.salesText);
const infoMode=()=>settings.ticketMode==="info";
const noSale=()=>infoMode()?t("მხოლოდ დათვალიერება. ონლაინ დაჯავშნა არ ხდება.","View only. Online booking is unavailable."):t("ადგილების არჩევა სადემონსტრაციოა. ადგილი არ იჯავშნება.","Seat selection is a demo. No seats are reserved.");
const unique=arr=>[...new Set(arr)];
const formats=f=>unique(f.shows.map(s=>format(s.hall))).join(" / ");
const languages=f=>unique(f.shows.map(s=>esc(s.language))).join(" / ");
const info=f=>`<div class="metadata"><span>${local(f.genre)}</span><b></b><span>${duration(f)}</span><b></b><span>${esc(f.age)}</span>${[formats(f),languages(f)].filter(Boolean).map(v=>`<em>${v}</em>`).join("")}</div>`;
const price=n=>Math.round(n*100)/100+" ₾";
const visibleHalls=()=>settings.showHalls&&halls.length>0;
const gallery=()=>settings.showGallery&&movies.length>0;
const titles=()=>[["home",t("მთავარი","Home")],gallery()&&["films",t("აფიშა","Films")],["times",t("სეანსები","Showtimes")],visibleHalls()&&["halls",t("დარბაზები","Halls")],["contact",t("კონტაქტი","Contact")]].filter(Boolean);
const localToday=()=>{
  const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Tbilisi",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  return ["year","month","day"].map(type=>parts.find(p=>p.type===type).value).join("-");
};
const months='იანვარი თებერვალი მარტი აპრილი მაისი ივნისი ივლისი აგვისტო სექტემბერი ოქტომბერი ნოემბერი დეკემბერი'.split(' ');
const dateLabel=d=>{
  const [y,m,n]=d.split('-');
  return english ? new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',day:'numeric',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z')) : Number(n)+' '+months[m-1]+', '+y;
};
const chooseDay=(options,previous)=>options.includes(previous)?previous:options.find(d=>d>=today)||options.at(-1)||"";
const archive=()=>t("არქივი","Archive");
function dateSelection(options,value,context){
  if(!options.length)return "";
  const label=t("სეანსის თარიღი","Show date");
  return `<div class="schedule-date">${icon("calendar-days")}${options.length>1?
    `<label class="date-select"><select data-dates="${context}" aria-label="${label}">${options.map(d=>`<option value="${esc(d)}" ${value===d?"selected":""}>${dateLabel(d)}${d<today?" · "+archive():""}</option>`).join("")}</select>${icon("chevron-down")}</label>`
    :`<strong>${dateLabel(value)}</strong>${value<today?`<span>${archive()}</span>`:""}`}</div>`;
}
const dusk = `<svg class="dune-mark" viewBox="0 0 338 86" aria-hidden="true">
  <g fill="none" stroke="currentColor" stroke-width="3.3">
  <path d="M3 5h27a25 25 0 0 1 0 50H3M95 5v25a25 25 0 0 0 50 0V5M188 55V30a25 25 0 0 1 50 0v25M333 5h-26a25 25 0 0 0 0 50h26M285 30h53"/>
  </g><text x="169" y="83" text-anchor="middle" fill="currentColor" font-family="Arial,sans-serif" font-size="11" textLength="166" lengthAdjust="spacing">PART THREE</text></svg>`;
let current=0, hallFilter=-1, reelStart=0, scrollQueued=false, drawer=false, stopView=null;
let currentScreen="home";
let reelAdjusted=false;
function renderHeader() {
  $("#header").innerHTML = `${logo()}<nav id="menu" aria-label="${t("ნავიგაცია","Navigation")}">
  ${titles().map(([key,title])=>`<a href="#${key}">${title}</a>`).join("")}</nav>
  <div class="tools"><label class="lang">${icon("globe")}<span>${t("KA","EN")}</span>${icon("chevron-down")}<select aria-label="${t('ენა','Language')}">
  <option value="ka" ${english?"":"selected"}>ქართული</option><option value="en" ${english?"selected":""}>English</option></select></label>
  <a class="btn primary buy" href="#times">${icon("ticket")}${t("ბილეთები","Tickets")}</a>${btn("menu",icon("menu"),"menu-btn",`aria-label="${t("მენიუ","Menu")}" aria-expanded="false" aria-controls="menu"`)}</div>`;
  $(".lang select").onchange=e=>{
    locale=e.target.value;english=locale==="en";
    try {localStorage.setItem("sd-language",e.target.value)}catch{}
    drawer=false; render();
  };
}
function artwork(f){
  // The custom typography belongs to the original artwork, not its slide number.
  const slug=["dune","avengers","hexed","bank","violent"].find(k=>(f.image||f.poster)==="/assets/"+k+".webp")||"";
  const title=f.slug!==slug?"":slug==="dune"?dusk:slug==="bank"?'<div class="bank-title">HOW TO<br>ROB A BANK</div>':slug==="hexed"?'<div class="hexed-title">HEXED</div>':"";
  return {slug,title};
}
// Pictures are never cropped. Nearly matching shapes fill the frame, all others
// are shown whole inside it.
function fit(img){
  if(!img.naturalWidth||!img.clientHeight)return;
  const difference=Math.log(img.naturalWidth/img.naturalHeight/(img.clientWidth/img.clientHeight));
  img.style.objectFit=Math.abs(difference)<.1?"fill":"contain";
}
document.addEventListener("load",e=>{if(e.target.matches?.("img[data-fit]"))fit(e.target)},true);
window.addEventListener("resize",()=>$$("img[data-fit]").forEach(fit));
function renderHero(){
  $$(".room").forEach(img=>{if(img.getAttribute("src")!==url(settings.roomImage))img.src=url(settings.roomImage)});
  $("#home").classList.toggle("single",featured.length<2||!settings.heroMotion);
  hero.classList.toggle("stationary",!settings.heroMotion);
  hero.style.removeProperty("--depth");
  hero.style.removeProperty("--dx");
  hero.style.removeProperty("--dy");
  $(".screen").innerHTML=featured.length?featured.map((f,i)=>{
    const {slug,title}=artwork(f);
    return `<div class="still ${title?slug:""} ${i===current?"visible":""}">
      <img class="backdrop" src="${esc(art(f))}" alt="" draggable="false"><img data-fit src="${esc(art(f))}" alt="" fetchpriority="${i===current?"high":"low"}" draggable="false">${title}</div>`;
  }).join(""):`<div class="still blank visible"><img src="${esc(url(settings.logo))}" alt=""></div>`;
  $(".hero-controls").innerHTML = featured.length>1?circle("prev","chevron-left",t("წინა ფილმი","Previous movie"),"prev")+circle("next","chevron-right",t("შემდეგი ფილმი","Next movie"),"next"):"";
  $(".hero-foot").innerHTML = `<a href="#contact" class="footlink">${icon("map-pin")}<span>${local(settings.location)}</span></a>
     <div class="dots">${featured.length>1?featured.map((f,i)=>btn("slide-"+i,`<span></span>`,"dot",`aria-label="${local(f.name)}"`)).join(""):""}</div>
     ${visibleHalls()?btn("tour",icon("box")+t("3D დარბაზი","3D Hall"),"footlink"):""}`;
  setSlide(current,true);
}
function setSlide(index,force=false) {
  if(index===current&&!force)return;
  current=index;
  const f=featured[index];
  $$(".dot").forEach((el,i)=>el.setAttribute("aria-pressed",String(current===i)));
  const dot=$('.dot[aria-pressed=true]');
  if(dot)dot.parentElement.scrollLeft=dot.offsetLeft+dot.clientWidth/2-dot.parentElement.clientWidth/2;
  $$(".still").forEach((el,i)=>el.classList.toggle("visible",current===i));
  hero.style.setProperty("--hue",(Number(f?.hue)||0)+"deg");
  const name=f?f.name[+english]:settings.brand;
  $(".hero-caption").innerHTML=`<div class="film-title"><h1 class="${name.length>26?"long":""} ${name.length>45?"longest":""}">${esc(name)}</h1></div>
    ${f?info(f):`<div class="metadata">${local(settings.location)}</div>`}
    <div class="actions">${f?btn("details-"+f.index,icon("calendar-days")+t("სეანსების ნახვა","Showtimes"),"btn primary")+linkToTrailer(f):`<a href="#times" class="btn primary">${icon("calendar-days")}${t("სეანსების ნახვა","Showtimes")}</a>`}</div>`;
}
function moveSlide(index){
  if(featured.length<2)return;
  const to=(index+featured.length)%featured.length;
  setSlide(to);
  const len=$("#home").offsetHeight-hero.offsetHeight;
  intentionalScroll=false;
  if(len>0)window.scrollTo({top:Math.round(to*len/(featured.length-1)),behavior:"instant"});
}
function updateNavigation() {
  const atEnd=window.innerHeight+scrollY>=document.documentElement.scrollHeight-6;
  let key=atEnd?"contact":"home";
  if(!atEnd) for(const [k] of titles()) if($("#"+k).getBoundingClientRect().top<window.innerHeight*.34)key=k;
  $("#header").classList.toggle("fixed",hero.getBoundingClientRect().top< -25);
  $$("#menu a").forEach(a=>{ if(a.hash==="#"+key) a.setAttribute("aria-current","location");else a.removeAttribute("aria-current"); });
  currentScreen=key;
}
// Follow intentional scrolling, keeping focus movement and browser layout
// adjustments from changing the film while somebody is choosing a show.
let intentionalScroll = false, idleScrollTimer;
function rememberScroll() {
  if(dialog.open)return;
  intentionalScroll=true;
  clearTimeout(idleScrollTimer);
  idleScrollTimer=setTimeout(()=>intentionalScroll=false,700);
}
window.addEventListener("wheel",e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX))rememberScroll()}, {passive:true});
window.addEventListener("touchmove",rememberScroll, {passive:true});
window.addEventListener("pointerdown",e=>{if(e.clientX>=document.documentElement.clientWidth)rememberScroll()}, {passive:true});
window.addEventListener("keydown",e=>{if(["ArrowUp","ArrowDown","PageUp","PageDown","Home","End"," "].includes(e.key))rememberScroll()});
function onScroll() {
  scrollQueued=false;
  if(!settings)return;
  const length=$("#home").offsetHeight-hero.offsetHeight;
  if(settings.heroMotion && featured.length>1 && !rm.matches && length>0 && !dialog.open) {
    const pct=Math.min(1,Math.max(0,scrollY/length));
    if(intentionalScroll){
      setSlide(Math.round(pct*(featured.length-1)));
      rememberScroll();
    }
    hero.style.setProperty("--depth",1.014+pct*.046);
  }
  updateNavigation();
  placeReel();
}
window.addEventListener("scroll",()=>{if(!scrollQueued){scrollQueued=true;requestAnimationFrame(onScroll)}},{passive:true});
window.addEventListener("resize",onScroll);
rm.addEventListener("change",onScroll);
hero.addEventListener("pointermove",e=>{
  if(!settings?.heroMotion||e.pointerType!=="mouse"||rm.matches) return;
  hero.style.setProperty("--dx",((e.clientX/innerWidth)-.5)*-13+"px");
  hero.style.setProperty("--dy",((e.clientY/innerHeight)-.5)*-8+"px");
});
hero.addEventListener("pointerleave",()=>{hero.style.setProperty("--dx","0px");hero.style.setProperty("--dy","0px")});
let touch=null;
hero.addEventListener("touchstart",e=>{touch=e.touches[0]},{passive:true});
hero.addEventListener("touchend",e=>{
  if(!touch)return;
  const dx=e.changedTouches[0].clientX-touch.clientX,dy=e.changedTouches[0].clientY-touch.clientY;
  if(Math.abs(dx)>Math.abs(dy)*1.5 && Math.abs(dx)>42)moveSlide(current-Math.sign(dx));
  touch=null;
},{passive:true});
function renderFilms(){
  $("#films").hidden=!gallery();
  if(!gallery()){$("#films").replaceChildren();return}
  $("#films").innerHTML=`<div class="wrap section-title"><h2>${t("ფილმების აფიშა","Film gallery")}</h2>
   <div class="reel-btns">${circle("reel-prev","chevron-left",t("წინა პოსტერი","Previous poster"))}${circle("reel-next","chevron-right",t("შემდეგი პოსტერი","Next poster"))}</div></div>
   <div class="reel"><div class="strip">${movies.map((f,i)=>btn("details-"+i,`<div class="poster"><img data-fit src="${poster(f)}" alt="" loading="lazy" draggable="false"><div class="over">${icon("calendar-days")}${t("სეანსები","Showtimes")}</div></div>
   <strong>${local(f.name)}</strong><span>${[formats(f),duration(f),esc(f.age)].filter(Boolean).join(" · ")}</span>`,"card")).join("")}</div></div>`;
  const reel=$(".reel");
  reel.scrollLeft=reelStart;
  reel.onwheel=e=>{if(Math.abs(e.deltaX)>0)reelAdjusted=true};
  reel.onscroll=()=>{reelStart=reel.scrollLeft;placeReel()};
  let start=null,drag=false;
  reel.onpointerdown=e=>{reelAdjusted=true;if(e.pointerType==="mouse" && e.button===0){start={x:e.clientX,s:reel.scrollLeft};drag=false}};
  reel.onpointermove=e=>{
    if(!start)return;
    if(Math.abs(start.x-e.clientX)>6){drag=true;reel.setPointerCapture(e.pointerId);reel.scrollLeft=start.s+start.x-e.clientX}
  };
  reel.onpointerup=reel.onpointercancel=()=>{start=null; setTimeout(()=>drag=false,10)};
  reel.addEventListener("click",e=>{if(drag)e.stopPropagation()},true);
}
function placeReel() {
  const reel=$(".reel");
  if(!reel) return;
  const box=reel.getBoundingClientRect();
  $(".reel-btns button").disabled=reel.scrollLeft<2;
  $(".reel-btns button:last-child").disabled=reel.scrollLeft+reel.clientWidth>=reel.scrollWidth-3;
  if(innerWidth<=700||!settings.heroMotion||box.top>innerHeight+150||box.bottom< -150 || rm.matches) return;
  const prog=Math.max(-1,Math.min(1,(box.top+box.height*.5-innerHeight*.5)/innerHeight));
  if(!reelAdjusted && innerWidth>700){
    const travel=Math.min(innerWidth*.17,reel.scrollWidth-reel.clientWidth);
    reel.scrollLeft=Math.max(0,Math.min(1,.14-prog))*travel;
  }
  $$(".card").forEach(el=>{
    const r=el.getBoundingClientRect(), d=(r.left+r.width*.5-innerWidth*.5)/innerWidth;
    el.style.setProperty("--tilt",(-d*22+prog*13)+"deg");
    el.style.setProperty("--offset",prog*50*(1+Math.abs(d))+"px");
    el.style.setProperty("--pan",(-prog*4)+"%");
  });
}
const blockedSeats=(h,s)=>new Set([...(h?.blocked||[]),...(s?.blocked||[])]);
const capacity=h=>h.rows.reduce((total,n)=>total+n,0);
const potentiallySold=s=>blockedSeats(s.hall,s).size>=capacity(s.hall);
const sold=()=>t("თავისუფალი ადგილი არ არის","No seats available");
function groups(list){
  const values=new Map();
  for(const show of list){
    const k=JSON.stringify([show.hallId,show.language]);
    if(!values.has(k))values.set(k,[]);
    values.get(k).push(show);
  }
  return [...values.values()];
}
function times(f,list){
  return `<div class="times">${list.map(s=>btn("show-"+f.index+"-"+s.index,
    `<strong>${esc(s.time)}</strong><span>${price(s.price)}</span>${potentiallySold(s)?`<small>${t("შევსებულია","Full")}</small>`:""}`,"show",`aria-label="${local(f.name)}, ${description(s)}, ${esc(s.time)}, ${price(s.price)}${potentiallySold(s)?", "+sold():""}"`)).join("")}</div>`;
}
const noShows=()=>t("სეანსები ჯერ არ გამოქვეყნებულა.","Showtimes have not been posted yet.");
function renderTimes(){
  const list=movies.flatMap(f=>groups(f.shows.filter(s=>s.date===day&&(hallFilter<0||s.hall===halls[hallFilter]))).map(group=>`<article>
    ${btn("details-"+f.index,`<img data-fit src="${poster(f)}" loading="lazy" alt=""><div><h3>${local(f.name)}</h3><span>${description(group[0])} · ${esc(f.age)}</span></div>`,"listing")}
    ${times(f,group)}</article>`));
  const filters=halls.length>1&&shows.length? `<div class="filters">${[null,...halls].map((h,i)=>btn("filter-"+i,h?hall(h):t("ყველა","All"),"",`aria-pressed="${i-1===hallFilter}"`)).join("")}</div>`:"";
  const notice=local(settings.notice);
  $("#times").innerHTML=`<div class="wrap">
    <div class="section-title"><h2>${t("სეანსები","Showtimes")}</h2>${filters}</div>
    ${notice?`<p class="notice">${notice}</p>`:""}
    ${dateSelection(dates,day,"schedule")}
    <p class="purchase">${purchase()} ${ext(settings.facebook,t("ახალი აფიშა Facebook-ზე","Latest listings on Facebook"))}</p>
    <div class="schedule">${list.join("")||`<p class="empty">${shows.length?t("ამ დღეს არჩეულ დარბაზში სეანსი არ არის.","There are no shows in this hall on this date."):noShows()}</p>`}</div>
    ${ext(settings.posterUrl,t("კინოთეატრის აფიშა","Cinema listings")+icon("external-link"),"source")}
  </div>`;
}
function renderBottom(){
  const hallSection=$("#halls");
  hallSection.hidden=!visibleHalls();
  hallSection.innerHTML=visibleHalls()?`<img loading="lazy" class="real-hall" src="${esc(url(settings.hallImage))}" alt="${esc(settings.brand)}"><div class="wrap hall-block">
    <h2>${t("დარბაზები","Our halls")}</h2>
    <p>${local(settings.hallText)}</p>
    <div class="hall-links">${halls.map((h,i)=>btn("hall-"+i,`${icon("box")}<span><strong>${hall(h)} · ${format(h)}</strong><small>${capacity(h)} ${t("ადგილი","seats")}</small></span>${icon("chevron-right")}`)).join("")}</div>
   </div>`:"";
  $("#contact").innerHTML=`<div class="wrap contacts"><div>${logo()}<div class="socials">${ext(settings.facebook,"Facebook")}${ext(settings.instagram,"Instagram")}</div></div>
  <div><h3>${t("მისამართი","Address")}</h3>${ext(settings.directions,local(settings.address)+icon("external-link"))||local(settings.address)}</div>
  <div><h3>${t("კონტაქტი","Contact")}</h3><a class="number" href="tel:${String(settings.phone).replace(/[^0-9+]/g,"")}">${icon("phone")}${esc(settings.phone)}</a></div></div>`;
}
function render(){
  document.documentElement.lang=t("ka","en");
  document.title=settings.brand+" — "+settings.location[+english];
  $('meta[name="description"]').content=[settings.brand,settings.address[+english],settings.notice[+english],settings.salesText[+english]].filter(Boolean).join(" · ");
  const accent=/^#[\da-f]{6}$/i.test(settings.accent)?settings.accent:"#ffcd79";
  const rgb=accent.substring(1).match(/../g).map(x=>parseInt(x,16)/255).map(c=>c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4));
  const dark=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722<.2;
  const root=document.documentElement.style;
  root.setProperty("--accent",accent);
  root.setProperty("--on-accent",dark?"#fff":"#19130c");
  root.setProperty("--gold",dark?"color-mix(in srgb,"+accent+", white 55%)":accent);
  renderHeader();renderHero();renderFilms();renderTimes();renderBottom();onScroll();
}

// The sample flow is browser-only. No seats are held or paid for.
let movieId=0, session=-1, selected=[], lastSeat=null, step="", origin="", room=null;
const active=()=>movies[movieId];
const chosenShow=()=>shows[session];
const hint=()=>t("სავარძლების განლაგება პირობითია.","Seat positions are illustrative.");
const seatInfo=seat=>t("რიგი "+(seat.r+1)+" · ადგილი "+(seat.c+1),"Row "+(seat.r+1)+" · Seat "+(seat.c+1));
const eq=(a,b)=>a?.r===b.r&&a?.c===b.c;
const sessionLine=()=>[description(chosenShow()),dateLabel(chosenShow().date),esc(chosenShow().time),price(chosenShow().price)].join(" · ");
const seatName=(r,c)=>t("რიგი "+(r+1)+", ადგილი "+(c+1),"Row "+(r+1)+", Seat "+(c+1));
const goBack=()=>circle("back","chevron-left",t("უკან","Back"),"back");
function drawDialog(cls,content,canGoBack=false) {
  if(stopView) {stopView();stopView=null}
  dialog.className=cls;
  dialog.innerHTML=`<div class="panel">
    ${canGoBack?goBack():""}${circle("close","x",t("დახურვა","Close"),"close")}
    ${content}</div>`;
  if(!dialog.open){document.body.classList.add("modal-open");dialog.showModal()}
  dialog.scrollTop=0;
  $("#dialog-title")?.focus({preventScroll:true});
}
dialog.addEventListener("close",()=>{
  if(stopView){stopView();stopView=null}
  document.body.classList.remove("modal-open");
  step="";dialog.innerHTML="";
});
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
function details(id,choose=true){
  movieId=id;
  step="details";
  const f=active();
  const options=unique(f.shows.map(s=>s.date));
  detailDay=chooseDay(options,choose?day:detailDay);
  const batches=groups(f.shows.filter(s=>s.date===detailDay));
  const story=local(f.story);
  drawDialog("details",`<div class="detail-grid">
    <img class="detail-poster" data-fit src="${poster(f)}" alt="">
    <div class="detail-text"><h2 id="dialog-title" tabindex="-1">${local(f.name)}</h2>
    ${info(f)}${story?`<p>${story}</p>`:""}
    ${linkToTrailer(f)}</div>
    <div class="detail-times">
      ${dateSelection(options,detailDay,"detail")}
      ${batches.map(list=>`<strong>${description(list[0])}</strong>${times(f,list)}`).join("")||`<p class="empty">${noShows()}</p>`}
      <p class="note">${batches.length?noSale():""} ${purchase()}</p>
    </div>
  </div>`);
}
function openSeats(id,j,source,h=shows[j]?.hall){
  if(!h)return;
  movieId=id;session=j;room=h;selected=[];lastSeat=null;origin=source;seatMap(true);
}
const previewOnly=()=>session<0||infoMode();
const locked=()=>t("დაკავებული","Unavailable");
function seatMap(enter=false){
  step="seats";
  const f=active(),rows=room.rows,tour=session<0;
  const blocked=blockedSeats(room,chosenShow()),full=blocked.size>=capacity(room);
  const preview=previewOnly();
  const seat=(r,c)=>{
    const unavailable=blocked.has((r+1)+"-"+(c+1));
    const label=seatName(r,c)+(unavailable?", "+locked():"");
    const state=unavailable?"disabled":preview?"":`aria-pressed="${selected.some(s=>eq(s,{r,c}))}"`;
    return btn("seat-"+r+"-"+c,c+1,"seat",`aria-label="${label}" ${state}`);
  };
  drawDialog("seats",`<div class="seat-top">
    <h2 id="dialog-title" tabindex="-1">${tour?t("აირჩიე ადგილი","Choose a seat"):local(f.name)}</h2>
    <p>${tour?hall(room)+" · "+format(room)+" · "+capacity(room)+t(" ადგილი"," seats"):sessionLine()}</p></div>
    <div class="seat-body">
      <div class="screenline"><span>${t("ეკრანი","Screen")}</span></div>
      <div class="map-viewport"><div class="map ${enter?"fly":""}" style="--cols:${Math.max(...rows)}">
        ${rows.map((num,r)=>`<div class="seat-row"><span>${r+1}</span>${Array.from({length:num},(_,c)=>seat(r,c)).join("")}<span>${r+1}</span></div>`).join("")}
      </div></div>
    </div>
    <div class="legend">${full?sold():preview?icon("eye")+t("ხედის სანახავად დააჭირე სავარძელს","Select a seat to see the view"):`<span><i></i>${t("თავისუფალი","Available")}</span><span><i class="chosen"></i>${t("არჩეული","Selected")}</span>`}${blocked.size&&!full?`<span><i class="unavailable"></i>${locked()}</span>`:""}</div>
    <p class="note">${tour?"":noSale()+" "}${hint()}</p>
    <div class="selection" aria-live="polite"></div>`,origin==="details");
  const viewport=$(".map-viewport");
  viewport.scrollLeft=(viewport.scrollWidth-viewport.clientWidth)/2;
  if(!full)updateOrder();
}
function updateOrder(){
  if(previewOnly())return;
  const n=selected.length,cost=chosenShow().price;
  $(".selection").innerHTML=`<div class="bill">
    <div><strong>${n?t("არჩეულია "+n+" ადგილი",n+" seat"+(n===1?"":"s")+" selected"):t("აირჩიე ადგილი","Choose a seat")}</strong>
    <span>${n?n+" × "+price(cost)+" = "+price(n*cost):price(cost)+t(" / ადგილი"," per seat")}</span></div>
    ${btn("view",icon("eye")+t("3D ხედი","3D view"),"btn ghost",n?"":"disabled")}
    ${btn("finish",icon("ticket")+t("დემო ბილეთი","Demo ticket"),"btn primary",n?"":"disabled")}
    </div>`;
}
function toggleSeat(r,c) {
  const seat={r,c};
  if(blockedSeats(room,chosenShow()).has((r+1)+"-"+(c+1)))return;
  if(previewOnly()){lastSeat=seat;showView();return}
  const index=selected.findIndex(item=>eq(item,seat));
  if(index<0)selected.push(seat);
  else selected.splice(index,1);
  lastSeat=selected.at(-1);
  $('[data-act="seat-'+r+'-'+c+'"]').setAttribute("aria-pressed",String(index<0));
  updateOrder();
}
function showView() {
  step="view";
  const f=active(),rows=room.rows;
  drawDialog("viewer",`<div class="seat-top"><h2 id="dialog-title" tabindex="-1">${seatInfo(lastSeat)}</h2>
   <p>${hall(room)} · ${format(room)} · ${t("3D ხედი","3D view")}</p></div>
   <div class="pov" aria-label="${t("ხედი არჩეული ადგილიდან","View from your seat")}" role="img"></div>
   <div class="view-tools"><div><p>${icon("hand")}${t("გაამოძრავე ხედი მაუსით ან თითით","Drag to look around")}</p><span>${hint()}</span></div>
   ${btn("back",icon("armchair")+t("ადგილებზე დაბრუნება","Back to seats"),"btn primary")}</div>`,true);
  stopView=mountView($(".pov"),{rows,row:lastSeat.r,col:lastSeat.c,image:art(f),hue:Number(f?.hue)||0});
}
function exampleTicket(){
  step="ticket";
  const f=active(),{time,price:cost,language,date}=chosenShow();
  const order=selected.slice().sort((a,b)=>a.r-b.r||a.c-b.c);
  const grouped=room.rows.map((_,r)=>{
    let cols=order.filter(s=>s.r===r).map(s=>s.c+1);
    return cols.length?`<div>${t("რიგი ","Row ")}${r+1} · ${t("ადგილი ","Seat ")}${cols.join(", ")}</div>`:"";
  }).join("");
  drawDialog("receipt",`<div class="pass">
     <div class="ticket-paper"><div class="ticket-label">${esc(settings.brand)}</div><h2 id="dialog-title" tabindex="-1">${t("დემო ბილეთი","Demo ticket")}</h2>
     <h3>${local(f.name)}</h3><p>${dateLabel(date)} · ${esc(time)}</p>
     <p>${hall(room)} · ${format(room)} · ${esc(language)}</p>
     <div class="summary">${grouped}</div></div>
     <div class="stub"><span>${order.length} × ${price(cost)}</span><strong>${price(order.length*cost)}</strong></div></div>
     <p class="note">${t("ეს ნიმუშია. ადგილი არ დაჯავშნილა და თანხა არ ჩამოგეჭრა.","This is a sample. No seat has been booked and no payment has been taken.")} ${purchase()}</p>
     ${btn("close",t("დასრულება","Done"),"btn primary")}`,true);
}
function toggleDrawer(open) {
  drawer=open;if(!open)setTimeout(resume,0);$("#header").classList.toggle("open",drawer);
  $(".menu-btn").setAttribute("aria-expanded",String(open));
  $(".menu-btn").innerHTML=icon(open?"x":"menu");
}
document.addEventListener("click",e=>{
  const anchor=e.target.closest('a[href^="#"]');
  const action=e.target.closest("[data-act]")?.dataset.act;
  if(action==="retry"){refresh();return}
  if(!settings)return;
  if(drawer && action!=="menu")toggleDrawer(false);
  if(anchor){
    e.preventDefault();
    const hash=anchor.getAttribute("href");
    intentionalScroll=false;
    if(hash==="#times" && anchor.classList.contains("buy")){hallFilter=-1;renderTimes()}
    const dest=$(hash);
    if(dest) {
      if(hash==="#home")setSlide(0);
      const top=dest.getBoundingClientRect().top+scrollY-(hash==="#home"?0:74);
      // Header jumps bypass the pinned film sequence.
      window.scrollTo({top,behavior:rm.matches||Math.abs(scrollY-top)>innerHeight?"instant":"smooth"});
      try{history.replaceState(null,"",hash)}catch{}
    }
  }
  if(!action)return;
  const [cmd,v,w]=action.split("-"),i=+v;
  switch(cmd){
    case "prev":moveSlide(current-1);break;
    case "next":moveSlide(current+1);break;
    case "slide":moveSlide(i);break;
    case "details":details(i);break;
    case "show":openSeats(i,+w,step==="details"?"details":"times");break;
    case "filter":hallFilter=i-1;renderTimes();updateNavigation();break;
    case "menu":toggleDrawer(!drawer);break;
    case "reel":reelAdjusted=true;$(".reel").scrollBy({left:(v==="prev"?-1:1)*($(".card").offsetWidth+24),behavior:rm.matches?"instant":"smooth"});break;
    case "hall":{
      const representative=movies.find(f=>f.shows.some(s=>s.hall===halls[i]))||featured[current]||movies[0];
      openSeats(representative?.index??-1,-1,"hall",halls[i]);break;
    }
    case "tour":{
      const film=featured[current]||movies[0];
      openSeats(film?.index??-1,-1,"hero",film?.shows.find(s=>s.date===day)?.hall||film?.shows[0]?.hall||halls[0]);break;
    }
    case "seat":toggleSeat(i,+w);break;
    case "view":if(lastSeat)showView();break;
    case "finish":if(!previewOnly()&&selected.length)exampleTicket();break;
    case "close":dialog.close();break;
    case "back":if(step==="ticket"||step==="view")seatMap();else if(origin==="details")details(movieId,false);else dialog.close();break;
  }
});
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"&&drawer)toggleDrawer(false);
  if(dialog.open||currentScreen!=="home"||e.target.tagName==="SELECT"||drawer||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();moveSlide(current+(e.key==="ArrowRight"?1:-1))}
});
document.addEventListener("change",e=>{
  const which=e.target.dataset.dates;
  if(which==="schedule"){
    day=e.target.value;
    renderTimes();
    $('[data-dates="schedule"]')?.focus({preventScroll:true});
  }else if(which==="detail"){
    detailDay=e.target.value;
    const top=dialog.scrollTop;
    details(movieId,false);
    dialog.scrollTop=top;
    $('[data-dates="detail"]')?.focus({preventScroll:true});
  }
});
function install({catalog,version:newVersion}){
  const initial=!settings,previous=featured[current]?.id,priorHall=halls[hallFilter]?.id;
  const oldAnchor=initial?null:titles().map(([key])=>$("#"+key)).reverse().find(s=>s.getBoundingClientRect().top<=90);
  const offset=oldAnchor?.getBoundingClientRect().top;
  const oldToday=today;
  today=localToday();
  settings=catalog.settings;
  english=(locale||settings.defaultLang)==="en";
  halls=catalog.halls.filter(h=>h.active&&h.rows.length);
  const venues=new Map(halls.map(h=>[h.id,h]));
  movies=catalog.movies.filter(f=>f.active).map((f,index)=>({...f,index,shows:[]}));
  const movieMap=new Map(movies.map(f=>[f.id,f]));
  shows=catalog.shows.filter(s=>s.active&&movieMap.has(s.movieId)&&venues.has(s.hallId))
    .sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))
    .map((s,index)=>({...s,index,hall:venues.get(s.hallId)}));
  for(const s of shows)movieMap.get(s.movieId).shows.push(s);
  featured=movies.filter(f=>f.featured);
  dates=unique(shows.map(s=>s.date));
  day=chooseDay(dates,day===oldToday&&oldToday!==today?"":day);
  hallFilter=halls.length>1?halls.findIndex(h=>h.id===priorHall):-1;
  current=Math.max(0,featured.findIndex(f=>f.id===previous));
  intentionalScroll=false;
  render();
  if(initial){
    const target=titles().find(([key])=>"#"+key===location.hash);
    if(target)$("#"+target[0]).scrollIntoView({behavior:"instant"});
  }else if(oldAnchor&&!oldAnchor.hidden&&oldAnchor.id!=="home"){
    window.scrollBy({top:oldAnchor.getBoundingClientRect().top-offset,behavior:"instant"});
  }
  version=newVersion;
}
let deferred=false;
function occupied(){return dialog.open||drawer||document.hidden}
async function refresh(){
  if(fetching)return;
  if(settings&&occupied()){deferred=true;return}
  deferred=false;
  fetching=true;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),12000);
  try{
    const response=await fetch(API+"/api/catalog",{cache:"no-store",signal:controller.signal});
    if(!response.ok)throw new Error("Catalog unavailable");
    const payload=await response.json();
    if(settings&&version===payload.version&&today===localToday())return;
    if(settings&&occupied()){deferred=true;return}
    install(payload);
  }catch(err){
    if(!settings){
      $(".hero-caption").innerHTML=`<p class="empty">${t("აფიშის ჩატვირთვა ვერ მოხერხდა.","The programme could not be loaded.")}</p>${btn("retry",t("სცადე ხელახლა","Try again"),"btn primary")}`;
    }
  }finally{
    clearTimeout(timer);
    fetching=false;
  }
}
const resume=()=>{if(deferred&&!occupied())refresh()};
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh()});
document.addEventListener("focusout",()=>setTimeout(resume,0));
dialog.addEventListener("close",resume);
window.addEventListener("pageshow",e=>{if(e.persisted)refresh()});
window.addEventListener("focus",()=>{if(settings)refresh()});
setInterval(refresh,30000);
refresh();

window.addEventListener("load",onScroll);

