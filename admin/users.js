// User management for administrators.
import {request,me,field,submit} from './account.js';
const roles={admin:'ადმინისტრატორი',editor:'რედაქტორი'};
export function usersPage(ui){
  const {esc,button,tool,makeIcon,fmt,modal,confirmAction}=ui;
  let users=null,audit=[],trouble='';
  const find=id=>users?.find(u=>u.id===id);
  async function load(){
    try{
      const [a,b]=await Promise.all([request('/api/users'),request('/api/audit')]);
      users=a.users;audit=b.audit;trouble='';
    }catch(e){trouble=e.message}
    if(ui.showing())ui.rerender();
  }
  function row(u){
    const self=u.id===me().id;
    const state=u.deleted?`<span class="tag">წაშლილი ${fmt(u.deleted)}</span>`:!u.active?'<span class="tag blocked">დაბლოკილი</span>':u.mustChange?'<span class="tag">დროებითი პაროლი</span>':'<span class="tag live">აქტიური</span>';
    const tools=u.deleted?button('user:restore:'+u.id,makeIcon('rotate-ccw')+'აღდგენა','outline')+tool('user:purge:'+u.id,'trash-2','საბოლოოდ წაშლა')
      :tool('user:edit:'+u.id,'pencil','რედაქტირება')+(self?'':tool('user:password:'+u.id,'key-round','პაროლის განულება')
        +tool('user:toggle:'+u.id,u.active?'lock':'lock-open',u.active?'დაბლოკვა':'განბლოკვა')+tool('user:remove:'+u.id,'trash-2','წაშლა'));
    return `<tr class="${u.deleted||!u.active?'muted':''}"><td><div class="person"><div class="avatar">${esc(u.name.slice(0,1).toUpperCase())}</div><div><b>${esc(u.name)}${self?' (შენ)':''}</b><small>${esc(u.username)}</small></div></div></td>
      <td>${roles[u.role]}</td><td>${state}</td><td>${u.lastLogin?fmt(u.lastLogin,true):'—'}</td><td><div class="row-tools">${tools}</div></td></tr>`;
  }
  const table=list=>`<div class="table-scroll"><table><thead><tr><th>მომხმარებელი</th><th>როლი</th><th>სტატუსი</th><th>ბოლო შესვლა</th><th class="sr">მართვა</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>`;
  function view(){
    const head=ui.header('მომხმარებლები',button('user:add',makeIcon('plus')+'მომხმარებლის დამატება','gold'));
    if(trouble)return head+`<div class="error-pane"><p>${esc(trouble)}</p>${button('user:reload','ხელახლა ცდა','gold')}</div>`;
    if(!users)return head+'<div class="loading">იტვირთება…</div>';
    const gone=users.filter(u=>u.deleted);
    return head+`<div class="panel users">${table(users.filter(u=>!u.deleted))}</div>
      ${gone.length?`<div class="panel users"><div class="panel-title"><h2>წაშლილი მომხმარებლები</h2></div>${table(gone)}</div>`:''}
      <div class="panel users"><div class="panel-title"><h2>მოქმედებების ჟურნალი</h2></div><div class="journal">${audit.map(a=>`<div><time>${fmt(a.at,true)}</time><span><b>${esc(a.actor)}</b> · ${esc(a.action)}${a.target&&a.target!==a.actor?' · '+esc(a.target):''}</span></div>`).join('')}</div></div>`;
  }
  function showPassword(user,password){
    modal('დროებითი პაროლი',`<div class="confirm"><p>გადაეცი „${esc(user.username)}“-ს. პაროლი მეორედ აღარ გამოჩნდება. პირველი შესვლისას მომხმარებელი ახალს აირჩევს.</p><output class="secret">${esc(password)}</output><div class="actions">${button('cancel','დახურვა','gold')}</div></div>`,true);
  }
  const optional=()=>field('password','დროებითი პაროლი',{auto:'off',required:false,hint:'ცარიელი დატოვე და სისტემა თვითონ შექმნის'});
  function form(title,fields,ok,fn){
    modal(title,`<form class="confirm">${fields}<div class="form-error" role="alert"></div><div class="actions">${button('cancel','გაუქმება','plain')}<button type="submit" class="btn gold">${ok}</button></div></form>`,true);
    submit(ui.dlg.querySelector('form'),fn);
  }
  function edit(u){
    const self=u?.id===me().id;
    const role=`<label class="fld"><span>როლი</span><select name="role" ${self?'disabled':''}>${Object.entries(roles).map(([k,v])=>`<option value="${k}" ${(u?.role||'editor')===k?'selected':''}>${v}</option>`).join('')}</select><small>რედაქტორი მართავს აფიშას. ადმინისტრატორი დამატებით მართავს მომხმარებლებს.</small></label>`;
    form(u?'მომხმარებლის რედაქტირება':'მომხმარებლის დამატება',field('name','სახელი და გვარი',{value:u?.name})+field('username','მომხმარებლის სახელი',{value:u?.username,hint:'ლათინური ასოები, ციფრები, წერტილი, ტირე'})+role+(u?'':optional()),u?'შენახვა':'დამატება',async data=>{
      const body={...data,role:data.role||u.role};
      const r=await request('/api/users'+(u?'/'+u.id:''),u?{...body,active:u.active}:body);
      if(self)Object.assign(me(),r.user);
      if(u){ui.close();ui.notify('ცვლილება შენახულია')}else showPassword(r.user,r.password);
      await load();
    });
  }
  const run=(id,op,message,body={})=>async()=>{
    await request('/api/users/'+id+op,body);ui.close();ui.notify(message);await load();
  };
  function action(op,id){
    if(op==='reload'||op==='add'){return op==='add'?edit():load()}
    const u=find(id);if(!u)return;
    const who='„'+u.name+'“ ('+u.username+')';
    if(op==='edit')return edit(u);
    if(op==='password')return form('პაროლის განულება',`<p>${esc(who)} გამოვა ყველა მოწყობილობიდან და მიიღებს დროებით პაროლს.</p>`+optional(),'განულება',async data=>{
      const r=await request('/api/users/'+id+'/password',data);showPassword(r.user,r.password);await load();
    });
    if(op==='toggle')return confirmAction(u.active?'დაბლოკვა':'განბლოკვა',u.active?who+' დაუყოვნებლივ გამოვა პანელიდან და ვეღარ შევა.':who+' ისევ შეძლებს შესვლას.',u.active?'დაბლოკვა':'განბლოკვა',run(id,'',u.active?'მომხმარებელი დაბლოკილია':'მომხმარებელი განბლოკილია',{username:u.username,name:u.name,role:u.role,active:!u.active}),u.active);
    if(op==='remove')return confirmAction('მომხმარებლის წაშლა',who+' ვეღარ შევა. აღდგენა შესაძლებელი იქნება წაშლილების სიიდან.','წაშლა',run(id,'/delete','მომხმარებელი წაიშალა'),true);
    if(op==='restore')return confirmAction('მომხმარებლის აღდგენა',who+' დაბრუნდება იმავე როლითა და პაროლით.','აღდგენა',run(id,'/restore','მომხმარებელი აღდგენილია'));
    if(op==='purge')return confirmAction('საბოლოო წაშლა',who+' სამუდამოდ წაიშლება. აღდგენა ვეღარ მოხერხდება.','სამუდამოდ წაშლა',run(id,'/purge','მომხმარებელი სამუდამოდ წაიშალა'),true);
  }
  return {view,load,action};
}
