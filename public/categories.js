/* Account-owned category definitions; appliance assignments remain property-scoped save drafts. */
(()=>{
'use strict';
const view=document.getElementById('view-categories');if(!view)return;
const tr=(en,sv)=>I18n.language==='sv'?sv:en;
const E=(tag,text='',cls='')=>{const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el;};
const btn=(text,fn,cls='')=>{const b=E('button',text,cls);b.type='button';b.onclick=fn;return b;};
const scope=()=>window.EnergyCategoryScope?.()||{propertyId:0,ready:false,state:null};
const token=document.querySelector('meta[name=csrf-token]').content;
const empty={revision:0,categories:[],assignments:{}};
const state=()=>scope().state||empty;
const name=c=>c?.[I18n.language]||c?.en||c?.sv||tr('Uncategorised','Okategoriserad');
const baseId=r=>state().assignments?.[r.monitorId]||'';
const idFor=r=>r.categoryDraft?.value??baseId(r);
const labelFor=r=>idFor(r)?name(state().categories.find(c=>c.id===idFor(r))):'';
const emojiPalette=[["🔥","Heating","Värme"],["🌬️","Ventilation","Ventilation"],["🚿","Shower","Dusch"],["🍳","Cooking","Matlagning"],["🧺","Laundry","Tvätt"],["💡","Lighting","Belysning"],["💻","Computer","Dator"],["📦","Other","Övrigt"],["🏷️","Category","Kategori"],["🔌","Plug","Kontakt"],["🌡️","Temperature","Temperatur"],["❄️","Cooling","Kyla"],["☀️","Solar","Sol"],["💧","Water","Vatten"],["🌀","Fan","Fläkt"],["🛁","Bath","Bad"],["🧹","Cleaning","Städning"],["🧽","Cleaning sponge","Svamp"],["🧊","Freezer","Frys"],["🥘","Food","Mat"],["☕","Coffee","Kaffe"],["📺","TV","TV"],["🔊","Audio","Ljud"],["🖨️","Printer","Skrivare"],["📱","Phone","Telefon"],["🔋","Battery","Batteri"],["⚡","Electricity","El"],["⚙️","Equipment","Utrustning"],["🏠","Home","Hem"],["🚗","Vehicle","Fordon"],["🌱","Garden","Trädgård"],["🛠️","Tools","Verktyg"]];
const emojiForCategory=cat=>emojiPalette.some(([value])=>value===cat?.emoji)?cat.emoji:(window.EnergyWorkspaceCategories?.defaultEmoji(cat?.id||'custom')||'🏷️');
const emojiFor=r=>idFor(r)?emojiForCategory(state().categories.find(c=>c.id===idFor(r))||{id:idFor(r)}):'🔌';

let panel, list, status, propertyHeading, form, sv, en, heading, emoji, submit, add, refreshBtn, loadedProperty=0, selected='',busy=false,pid=0,editRevision=0,last='',message='',error=false;
async function request(action,args,c){
 const res=await fetch('api.php',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-CSRF-Token':token},body:JSON.stringify({action,property_id:c.propertyId,...args})});
 const body=await res.json();if(!res.ok)throw Error(I18n.serverError(body.error||'Request failed'));return body;
}
function setStatus(text,bad=false){message=text;error=bad;status.textContent=text;status.classList.toggle('cloud-error',bad);}
const expandedCategories=new Set();
function savedMembers(cat,s){
 const assigned=new Set(Object.entries(s.assignments||{}).filter(([,id])=>id===cat.id).map(([id])=>id));
 const collator=new Intl.Collator(I18n.language==='sv'?'sv-SE':'en-GB',{numeric:true,sensitivity:'base'});
 return data.filter(r=>assigned.has(r.monitorId)).sort((a,b)=>collator.compare(a.name||'',b.name||'')||String(a.monitorId).localeCompare(String(b.monitorId)));
}
function categoryMembers(cat,s,n,ready){
 const members=E('div','','ep-category-members');members.id='category-members-'+cat.id;
 if(!ready){members.append(E('p',tr('Waiting for the configuration to load…','Väntar på att konfigurationen ska läsas in…'),'hint'));return members;}
 const assigned=savedMembers(cat,s);
 for(const r of assigned){
  const row=E('div','','ep-category-member'),link=btn(r.name||tr('Unnamed appliance','Namnlös apparat'),()=>window.EnergyOpenAppliance?.(r.monitorId,'General'),'ep-category-member-link');
  const room=roomCatalogue.find(x=>x.id===r.roomId);
  row.append(link,E('span',room?.name||tr('No space assigned','Inget utrymme tilldelat'),'hint'),E('span',I18n.resolve(statusLabel(r.status)),'hint'));members.append(row);
 }
 if(!n)members.append(E('p',tr('No assigned appliances.','Inga tilldelade apparater.'),'hint'));
 if(assigned.length<n)members.append(E('p',tr((n-assigned.length)+' saved assignment(s) are not in the current working inventory. Save or reload to reconcile.',''+(n-assigned.length)+' sparade tilldelningar saknas i aktuell arbetskonfiguration. Spara eller ladda om för att uppdatera.'),'hint'));
 return members;
}
function counts(s){const result={};for(const id of Object.values(s.assignments||{}))result[id]=(result[id]||0)+1;return result;}
function options(sel,r){
 const current=idFor(r),c=scope(),opts=state().categories;const sig=JSON.stringify([c.propertyId,c.ready,I18n.language,opts,current]);
 if(sel.dataset.signature===sig)return;sel.dataset.signature=sig;
 sel.replaceChildren(new Option(tr('Uncategorised','Okategoriserad'),''),...opts.map(x=>new Option(name(x),x.id)));
 if(current&&!opts.some(x=>x.id===current)){const missing=new Option(tr('Deleted category — choose another','Borttagen kategori – välj en annan'),current);missing.disabled=true;sel.add(missing);}
 sel.value=current;sel.disabled=!c.ready||!c.state;
}
function syncEditor(){
 for(const slot of document.querySelectorAll('[data-category-slot]')){
  const index=Number(slot.dataset.categorySlot),r=data[index];if(!r)continue;
  let sel=slot.querySelector('select');
  if(!sel){
   const label=E('label'),text=E('span',tr('Category','Kategori'));sel=E('select');sel.dataset.applianceCategory='1';label.append(text,sel);slot.append(label);
   const detail=E('small','','ep-category-hint');slot.append(detail);
   sel.onchange=()=>{
    const current=data[index];if(!current||!scope().ready)return;
    const value=sel.value,expected=baseId(current);
    if(value===baseId(current))delete current.categoryDraft;else current.categoryDraft={value,expected};
    detail.textContent=current.categoryDraft?tr('Saved with configuration','Sparas med konfigurationen'):'';
    window.EnergyWorkspaceCategories?.keepSelection(current);
    window.updateCloudStatus?.();window.EnergyWorkspaceCategories?.refresh();
   };
  }
  slot.querySelector('label span').textContent=tr('Category','Kategori');
  options(sel,r);
  const hint=slot.querySelector('small');
  hint.textContent=r.categoryDraft?tr('Saved with configuration','Sparas med konfigurationen'):'';
  if(r.categoryDraft&&r.categoryDraft.expected!==baseId(r)&&r.categoryDraft.value!==baseId(r)){
   hint.textContent=tr('Saved category changed. Choose again to confirm your assignment.','Sparad kategori har ändrats. Välj igen för att bekräfta din tilldelning.');
   if(state().categories.some(c=>c.id===r.categoryDraft.value)||r.categoryDraft.value===''){
    const keep=btn(tr('Keep selection','Behåll valet'),()=>{r.categoryDraft.expected=baseId(r);window.updateCloudStatus?.();syncEditor();});hint.append(' ',keep);
   }
  }
 }
 const filter=window.EnergyWorkspaceCategories?.filter;
 if(filter){
  const c=scope(),opts=state().categories,sig=JSON.stringify([c.propertyId,I18n.language,opts]);
  if(filter.dataset.signature!==sig){const old=filter.dataset.propertyId===String(c.propertyId)?filter.value:'*';filter.dataset.signature=sig;filter.dataset.propertyId=String(c.propertyId);
   filter.setAttribute('aria-label',tr('Filter by category','Filtrera efter kategori'));
   filter.replaceChildren(new Option(tr('All categories','Alla kategorier'),'*'),new Option(tr('Uncategorised','Okategoriserad'),''),...opts.map(x=>new Option(name(x),x.id)));
   filter.value=Array.from(filter.options).some(o=>o.value===old)?old:'*';
  }
  filter.disabled=!c.state;
 }
}
function closeForm(){selected='';form.hidden=true;sv.value=en.value='';emoji.value='🏷️';}
function openForm(id=''){
 const c=scope(),cat=state().categories.find(x=>x.id===id);if(!c.ready||busy)return;
 selected=id;editRevision=state().revision;heading.textContent=id?tr('Edit category','Redigera kategori'):tr('New category','Ny kategori');sv.value=cat?.sv||'';en.value=cat?.en||'';emoji.value=emojiForCategory(cat);form.hidden=false;(I18n.language==='sv'?sv:en).focus();
}
function render(){
 const c=scope(),s=state();if(pid!==c.propertyId){pid=c.propertyId;expandedCategories.clear();closeForm();message='';error=false;}
 setStatus(message,error);add.disabled=refreshBtn.disabled=busy||!c.ready||!c.propertyId||!c.state;refreshBtn.hidden=!error||!form.hidden;
 submit.disabled=busy||!c.ready;
 list.replaceChildren();if(!c.propertyId||!c.state){list.append(E('p',tr('Select a saved property to manage categories.','Välj en sparad fastighet för att hantera kategorier.'),'ep-empty'));return;}
 const tally=counts(s);
 const hdr=E('div','','ep-category-list-head');hdr.append(E('span',tr('Category','Kategori')),E('span',tr('Assigned in selected property','Tilldelade i vald fastighet')),E('span',tr('Order and actions','Ordning och åtgärder')));list.append(hdr);
 s.categories.forEach((cat,i)=>{
  const row=E('div','','ep-category-row'),title=E('div','','ep-category-name'),n=tally[cat.id]||0;
  const toggle=btn('',()=>setExpanded(!expandedCategories.has(cat.id)),'ep-category-toggle');
  const line=E('div','','ep-category-title'),chevron=E('span','','ep-category-chevron'),glyph=E('span',emojiForCategory(cat),'ep-category-emoji');
  chevron.setAttribute('aria-hidden','true');glyph.setAttribute('aria-hidden','true');line.append(chevron,glyph,E('strong',name(cat)));toggle.append(line);
  if(cat.en!==cat.sv)toggle.append(E('small',I18n.language==='sv'?cat.en:cat.sv,'hint'));title.append(toggle);
  const members=categoryMembers(cat,s,n,c.ready);
  toggle.setAttribute('aria-controls',members.id);
  function setExpanded(open){if(open)expandedCategories.add(cat.id);else expandedCategories.delete(cat.id);members.hidden=!open;chevron.textContent=open?'▾':'▸';toggle.setAttribute('aria-expanded',String(open));}
  setExpanded(expandedCategories.has(cat.id));
  const amount=E('span',String(n),'ep-category-count');amount.setAttribute('aria-label',n+' '+tr('assigned appliances','tilldelade apparater'));amount.dataset.mobileLabel=tr('assigned here','tilldelade här');amount.title=tr('Account total: ','Totalt på kontot: ')+(s.usage?.[cat.id]??n);
  const actions=E('div','','ep-category-actions'),up=btn('↑',()=>mutate('category_move',{id:cat.id,delta:-1})),down=btn('↓',()=>mutate('category_move',{id:cat.id,delta:1})),edit=btn(tr('Edit','Redigera'),()=>openForm(cat.id)),del=btn(tr('Delete','Ta bort'),()=>{
    const all=s.usage?.[cat.id]??n;
    const prompt=all?tr('Delete this account-wide category and remove it from '+all+' assigned appliances across all properties? No appliance is deleted.','Ta bort kontots kategori från '+all+' tilldelade apparater i alla fastigheter? Ingen apparat raderas.'):tr('Delete this category from all properties?','Ta bort kategorin från alla fastigheter?');
    if(confirm(prompt))mutate('category_delete',{id:cat.id,confirm_scope:'account',confirm_unassign:all>0});
  },'ep-danger');
  up.setAttribute('aria-label',tr('Move up: ','Flytta upp: ')+name(cat));down.setAttribute('aria-label',tr('Move down: ','Flytta ned: ')+name(cat));
  up.disabled=busy||!c.ready||i===0;down.disabled=busy||!c.ready||i===s.categories.length-1;edit.disabled=del.disabled=busy||!c.ready;
  actions.append(up,down,edit,del);row.append(title,amount,actions,members);list.append(row);
 });
 if(!s.categories.length)list.append(E('p',tr('No categories yet. Add one to organise your appliances.','Inga kategorier ännu. Lägg till en för att organisera apparaterna.'),'ep-empty'));
}
async function mutate(action,args,revision=state().revision){
 const c=scope();if(!c.ready||busy)return;busy=true;render();setStatus(tr('Saving…','Sparar…'));
 try{
  const result=await request(action,{revision,...args},c);
  if(scope().propertyId!==c.propertyId)return;
  window.EnergyCategoryAccept?.(c.propertyId,result.state);closeForm();setStatus(tr('Categories saved.','Kategorier sparade.'));
 }catch(e){if(scope().propertyId===c.propertyId)setStatus(e.message,true);}
 finally{busy=false;render();syncEditor();window.EnergyWorkspaceCategories?.refresh();}
}
async function reload(){
 const c=scope();if(!c.ready||!c.propertyId||busy||!form.hidden)return;loadedProperty=c.propertyId;busy=true;render();
 try{const r=await request('category_list',{},c);if(scope().propertyId===c.propertyId){window.EnergyCategoryAccept?.(c.propertyId,r.state);closeForm();setStatus(tr('Categories refreshed.','Kategorier uppdaterade.'));}}
 catch(e){if(scope().propertyId===c.propertyId)setStatus(e.message,true);}
 finally{busy=false;render();syncEditor();window.EnergyWorkspaceCategories?.refresh();if(!view.hidden&&scope().propertyId!==c.propertyId)refresh();}
}
function field(label,input){const l=E('label',label);l.append(input);return l;}
function build(){
 panel?.remove();panel=E('section','','panel ep-category-panel');panel.dataset.foldDefault='open';view.append(panel);
 const top=E('div','','ep-category-header'),copy=E('div');propertyHeading=E('h3',tr('Category list','Kategorilista'));copy.append(propertyHeading,E('p',tr('Categories are shared across all properties in your account. Assignments and the expanded appliance lists refer to the selected property. Assign categories in Appliances.','Kategorier delas mellan alla fastigheter på ditt konto. Tilldelningar och utfällda apparatlistor avser vald fastighet. Tilldela kategorier under Apparater.'),'hint'));
 add=btn(tr('Add category','Lägg till kategori'),()=>openForm(),'ep-primary');refreshBtn=btn(tr('Retry','Försök igen'),reload);const actions=E('div','','ep-action-row');actions.append(add,refreshBtn);top.append(copy,actions);
 status=E('p','','ep-category-status');status.setAttribute('role','status');
 form=E('form','','ep-category-form');heading=E('h4');sv=E('input');en=E('input');sv.maxLength=en.maxLength=100;emoji=E('select');emoji.id='categoryEmoji';for(const [value,english,swedish] of emojiPalette)emoji.add(new Option(value+' '+tr(english,swedish),value));
 const fields=E('div','','fields');fields.append(field(tr('Swedish name','Svenskt namn'),sv),field(tr('English name','Engelskt namn'),en),field(tr('Emoji','Emoji'),emoji));
 submit=E('button',tr('Save category','Spara kategori'),'ep-primary');submit.type='submit';const controls=E('div','','ep-action-row');controls.append(submit,btn(tr('Cancel','Avbryt'),closeForm));form.append(heading,fields,E('p',tr('If one name is left blank, the other name is used in both languages.','Om ett namn lämnas tomt används det andra i båda språken.'),'hint'),controls);
 form.onsubmit=e=>{e.preventDefault();const a=sv.value.trim()||en.value.trim(),b=en.value.trim()||sv.value.trim();if(!a){setStatus(tr('Enter a category name.','Ange ett kategorinamn.'),true);return;}mutate('category_save',{id:selected,sv:a,en:b,emoji:emoji.value},editRevision);};
 list=E('div','','ep-category-list');panel.append(top,status,form,list);closeForm();render();
}
function refresh(){
 syncEditor();const c=scope();const sig=JSON.stringify([c.propertyId,c.ready,c.state,I18n.language,c.ready?data.map(r=>[r.monitorId,r.name,r.roomId,r.status]):null,c.ready?roomCatalogue.map(r=>[r.id,r.name]):null]);
 if(sig!==last){last=sig;render();window.EnergyWorkspaceCategories?.refresh();}if(!view.hidden&&c.ready&&c.propertyId&&loadedProperty!==c.propertyId&&form.hidden&&!busy)reload();
}
window.EnergyCategories={refresh,syncEditor,idFor,labelFor,emojiFor,activate:()=>{loadedProperty=0;refresh();}};
build();refresh();I18n.onChange(()=>{const activeEdit=!form.hidden?{selected,sv:sv.value,en:en.value,emoji:emoji.value,editRevision}:null;build();if(activeEdit){openForm(activeEdit.selected);sv.value=activeEdit.sv;en.value=activeEdit.en;emoji.value=activeEdit.emoji;editRevision=activeEdit.editRevision;}refresh();});
})();
