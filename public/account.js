/* Server-side configuration management. The v46 simulation runs independently. */
(() => {
'use strict';
const el=id=>document.getElementById(id);
const csrf=document.querySelector('meta[name="csrf-token"]').content;
let catalog={properties:[],configs:[],backups:[]}, active=null, contextPid=0, energyBase={status:"empty",revision:0}, applianceBase={status:"empty",revision:0,items:[]}, fingerprint=null, busy=false, ready=false, blankBaseline=JSON.stringify(configurationSnapshot());
const snapshot=()=>configurationSnapshot();
const dirty=()=>JSON.stringify(snapshot())!==(fingerprint??blankBaseline);
const selectedProperty=()=>Number(el('cloudProperty').value)||0;
const selectedConfig=()=>Number(el('cloudConfig').value)||0;
const workingProperty=()=>active?.property_id||contextPid||selectedProperty();
const propertyEnergy=id=>catalog.properties.find(p=>Number(p.id)===id)?.energy||{status:"empty",revision:0};
const energyPart=s=>({weather:s.weather,tariff:s.tariff,daily:cleanDailySettings(s.daily),thermalDefaults:cleanThermalDefaults(s.thermalDefaults)});
const energyEqual=(a,b)=>{const normalize=x=>Array.isArray(x)?x.map(normalize):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,normalize(x[k])])):x;return JSON.stringify(normalize(a))===JSON.stringify(normalize(b));};
function useEnergy(pid,state){contextPid=Number(pid);energyBase=state||{status:"empty",revision:0};const p=catalog.properties.find(p=>Number(p.id)===contextPid);if(p)p.energy=energyBase;}
function sharedChanged(){return !energyBase.settings||!energyEqual(energyPart(snapshot()),energyPart(energyBase.settings));}
function confirmShared(){return energyBase.status!=="saved"||!sharedChanged()||confirm(I18n.resolve("s_de5782d15c0b"));}
const applianceScheduleKeys=new Set(['status','months','fixedSchedule','cycleSchedule','scheduleBackground','periodsEnabled','periods','schedule','target','hours','days','begin','begin2','hours2','boost','t1','b1','h1','t2','b2','h2','categoryDraft']);
const propertyAppliances=id=>catalog.properties.find(p=>Number(p.id)===id)?.appliances||{status:"empty",revision:0,items:[]};
const appliancePart=rows=>rows.map(a=>Object.fromEntries(Object.entries(a).filter(([k])=>!applianceScheduleKeys.has(k))));
const tr=(en,sv)=>I18n.language==='sv'?sv:en;
function useAppliances(pid,state){applianceBase=state||propertyAppliances(Number(pid));const p=catalog.properties.find(p=>Number(p.id)===Number(pid));if(p)p.appliances=applianceBase;}
function confirmAppliances(){
 if(applianceBase.status==='conflict'){status(tr('Resolve the conflicting appliance lists first.','Lös konflikten mellan apparatlistorna först.'),true);return false;}
 return !['saved','uniform'].includes(applianceBase.status)||energyEqual(appliancePart(snapshot().data),appliancePart(applianceBase.items))||confirm(tr('Appliance changes affect every configuration in this property. Each configuration keeps its own status and schedules. Continue?','Apparatändringarna påverkar alla konfigurationer i fastigheten. Varje konfiguration behåller egen status och egna scheman. Fortsätta?'));
}
function withRevision(params){return {...params,property_revision:energyBase.revision,appliances_revision:applianceBase.revision};}
const propertyRooms=id=>catalog.properties.find(p=>Number(p.id)===id)?.rooms||[];
const propertyName=id=>catalog.properties.find(p=>Number(p.id)===id)?.name||"s_40040cb181f7";
function status(message,error=false){el('cloudStatus').textContent=message;el('cloudStatus').classList.toggle('cloud-error',error);}
async function api(action,params={}){
 const res=await fetch('api.php',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({action,...params}),cache:'no-store'});
 let result;try{result=await res.json();}catch{throw Error("s_b66c51eb9e1d");}
 if(!res.ok)throw Error(I18n.serverError(result.error)||`s_e4f36ce45f20${res.status}).`);return result;
}
function optionList(node,rows,placeholder,chosen=0){node.replaceChildren(new Option(placeholder,''));for(const r of rows)node.add(new Option(r.name,String(r.id)));if(rows.some(r=>Number(r.id)===chosen))node.value=String(chosen);}
function setOptions(pid=selectedProperty(),cid=selectedConfig()){
 optionList(el('cloudProperty'),catalog.properties,"s_4add4d772635",pid);
 if(!selectedProperty()&&catalog.properties.length)el('cloudProperty').value=String(catalog.properties[0].id);
 const current=selectedProperty();optionList(el('cloudConfig'),catalog.configs.filter(c=>Number(c.property_id)===current),"s_4004b3e881bf",cid);
 el('cloudBackupStatus').textContent='';update();
}
function update(){
 const locked=busy||roomEditBusy;
 el('cloudActive').textContent=active?`${propertyName(active.property_id)} / ${active.name} s_5f370e4f527a ${active.revision})`:"s_18eabc394d95";
 el('manageRooms').disabled=locked||!ready||!workingProperty();el('spaceAddRoom').disabled=el('manageRooms').disabled;
 el('roomPropertySummary').textContent=workingProperty()?`${roomCatalogue.length} s_704887848141 ${propertyName(workingProperty())}`:"s_d3013bcfbe10";
 window.PropertySettings?.sync({propertyId:workingProperty(),name:propertyName(workingProperty()),status:energyBase.status,dirty:sharedChanged(),disabled:locked||!ready||!workingProperty()||energyBase.status==='conflict'});
 el('cloudDirty').textContent=active?(dirty()?"s_a710c2b90913":"s_0a3af2569fbc"):(dirty()?"s_a710c2b90913":"s_22b3467c1ba9");
 const buttons={cloudSave:!!active&&energyBase.status!=='conflict'&&applianceBase.status!=='conflict',cloudSaveAs:!!workingProperty()&&energyBase.status!=='conflict'&&applianceBase.status!=='conflict',cloudRename:!!active,cloudDelete:!!active,cloudBlank:true,cloudNewProperty:true,cloudRenameProperty:!!selectedProperty()};
 Object.entries(buttons).forEach(([id,enabled])=>el(id).disabled=locked||!ready||!enabled);el('cloudProperty').disabled=locked||!ready;el('cloudConfig').disabled=locked||!ready;drawBackups(locked||!ready);
 refreshSpaceList();window.EnergyCategories?.refresh();window.EnergyReview?.refresh();
}
window.updateCloudStatus=update;
function confirmDiscard(){return !dirty()||confirm(I18n.resolve("s_d1796e6e9329"));}
function askName(message,value=''){const name=prompt(I18n.resolve(message),value);return name===null?null:name.trim()||null;}
async function refresh(pid,cid){catalog=await api('list');setOptions(pid,cid);}
async function run(fn){if(busy||roomEditBusy)return;busy=true;update();try{await fn();}catch(e){status(e.message,true);}finally{busy=false;update();}}
function initialConfiguration(catalog){
 const remembered=catalog.configs.find(c=>Number(c.id)===Number(catalog.last_configuration_id));
 return remembered||[...catalog.configs].sort((a,b)=>String(b.modified_at).localeCompare(String(a.modified_at))||Number(b.id)-Number(a.id))[0]||null;
}
async function rememberActive(){
 if(!active)return;
 try{await api('configuration_select',{id:active.id});}
 catch(e){status(tr('Configuration loaded, but the last-used selection could not be saved.','Konfigurationen lästes in, men det senast använda valet kunde inte sparas.')+' '+e.message,true);}
}
function setActive(r,snap){active={id:Number(r.id),property_id:Number(r.property_id),name:r.name,revision:Number(r.revision)};fingerprint=JSON.stringify(snap);}
function acceptCategoryState(pid,state){
 if(!state)return;
 const valid=new Set((state.categories||[]).map(c=>c.id));
 for(const p of catalog.properties){
  if(Number(p.id)===Number(pid))p.categories=state;
  else if(p.categories)p.categories={...p.categories,revision:state.revision,categories:state.categories,usage:state.usage,assignments:Object.fromEntries(Object.entries(p.categories.assignments||{}).filter(([,id])=>valid.has(id)))};
 }
}
function acceptSaved(r,snap){
 const canonical=r.snapshot||snap,unchanged=JSON.stringify(snapshot())===JSON.stringify(snap);
 useEnergy(r.property_id,r.energy||propertyEnergy(Number(r.property_id)));useAppliances(r.property_id,r.appliances);
 acceptCategoryState(r.property_id,r.categories);
 // Remove only drafts that were actually acknowledged. Keep later edits and rebase their expected value.
 const sent=new Map(snap.data.filter(a=>a.categoryDraft).map(a=>[a.monitorId,a.categoryDraft]));
 for(const a of data)if(a.categoryDraft&&sent.has(a.monitorId)){
  const submitted=sent.get(a.monitorId);if(JSON.stringify(a.categoryDraft)===JSON.stringify(submitted))delete a.categoryDraft;
  else if(r.categories){const current=r.categories.assignments?.[a.monitorId]||'';if(a.categoryDraft.value===current)delete a.categoryDraft;else a.categoryDraft.expected=current;}
 }
 if(unchanged&&r.snapshot){setRoomCatalogue(canonical.rooms||[],true);setActive(r,snapshot());}
 else setActive(r,canonical);
 window.EnergyCategories?.refresh();
}
async function load(id){
 const before=JSON.stringify(snapshot());let r=await api('load',{id});
 if(JSON.stringify(snapshot())!==before)throw Error("s_5c2c786091c3");
 if(r.energy?.status==='conflict'){
  const chosen=await resolveEnergy(r);if(!chosen)throw Error("s_3ddfa3e7443e");r=await api('load',{id});
 }
 if(r.appliances?.status==='conflict'){
  const message=tr('Saved appliance lists differ. Use this configuration as the authoritative appliance list for the entire property? Other lists will be replaced; status and schedules are preserved only for matching appliance IDs. Cancel to inspect another configuration or run the migration script.','Sparade apparatlistor skiljer sig. Använd denna konfiguration som fastighetens gemensamma apparatlista? Övriga listor ersätts; status och scheman bevaras endast för matchande apparat-ID:n. Avbryt för att granska en annan konfiguration eller köra migreringsskriptet.');
  if(confirm(message+'\n\n'+r.name)){await api('appliances_resolve',{property_id:Number(r.property_id),configuration_id:Number(r.id),revision:Number(r.revision)});await refresh(Number(r.property_id),Number(r.id));r=await api('load',{id});}
 }
 if(JSON.stringify(snapshot())!==before)throw Error("s_5c2c786091c3");
 validateConfiguration(r.snapshot);useEnergy(r.property_id,r.energy);useAppliances(r.property_id,r.appliances);acceptCategoryState(r.property_id,r.categories);applyConfiguration(r.snapshot);setActive(r,snapshot());setOptions(active.property_id,active.id);if(applianceBase.status==='conflict')status(tr('Conflicting appliance lists: saving is disabled until you select a source configuration.','Motstridiga apparatlistor: sparning är spärrad tills en källkonfiguration har valts.'),true);else status("s_f98e9c56cf97");await rememberActive();
}
async function resolveEnergy(r){
 const candidates=r.energy.candidates||[];const d=el('energyConflictDialog'),sel=el('energyConflictChoice');sel.replaceChildren(...candidates.map(c=>new Option(c.name,String(c.id))));sel.value=String(r.id);
 const preview=async()=>{const id=Number(sel.value);el('energyConflictPreview').textContent="s_ba3bbbe10d8b";try{const c=await api('load',{id});if(Number(sel.value)===id)el('energyConflictPreview').textContent=JSON.stringify(energyPart(c.snapshot),null,2);}catch(e){el('energyConflictPreview').textContent=e.message;}};sel.onchange=preview;preview();
 const result=await new Promise(resolve=>{d.returnValue='cancel';d.addEventListener('close',()=>resolve(d.returnValue),{once:true});d.showModal();});sel.onchange=null;if(result!=='use')return false;
 const result2=await api('property_energy_resolve',{property_id:Number(r.property_id),configuration_id:Number(sel.value)});return !!result2.energy;
}
function blankFor(pid){
 const state=propertyEnergy(pid);if(state.status==='conflict')throw Error("s_81aadfaa722b");
 const before=snapshot(),shared=state.settings||structuredClone(PLANNER_DEFAULTS.property);
 if(propertyAppliances(pid).status==='conflict')throw Error(tr('Resolve the conflicting appliance lists first.','Lös konflikten mellan apparatlistorna först.'));
 useEnergy(pid,state);useAppliances(pid,propertyAppliances(pid));
 const rows=structuredClone(applianceBase.items).map(a=>({...a,status:'inactive',months:Array(12).fill(false),fixedSchedule:{continuous:false,periods:[]},cycleSchedule:{periods:[]},scheduleBackground:{...a.scheduleBackground,enabled:false},periodsEnabled:false,periods:[],schedule:'',boost:'off'}));
 active=null;fingerprint=null;applyConfiguration({...before,...shared,thermalDefaults:cleanThermalDefaults(shared.thermalDefaults),data:rows,rooms:propertyRooms(pid)});blankBaseline=JSON.stringify(snapshot());setOptions(pid,0);
}
window.savePropertyEnergy=()=>run(async()=>{if(!workingProperty()||!confirmShared())return;const snap=workingSnapshot(),part=energyPart(snap);const r=await api('property_energy_save',withRevision({property_id:workingProperty(),settings:part}));useEnergy(workingProperty(),r.energy);if(fingerprint)fingerprint=JSON.stringify({...JSON.parse(fingerprint),...part});else blankBaseline=JSON.stringify({...JSON.parse(blankBaseline),...part});status("s_6d791bdd0513");});
function workingSnapshot(){return validateConfiguration(snapshot());}
el('cloudProperty').onchange=()=>{const pid=selectedProperty(),old=workingProperty();if(!pid||pid===old){restoreSelection(old);return;}run(async()=>{try{if(dirty()){const choice=await askSwitch();if(choice==='cancel'||(choice==='save'&&!(await saveBeforeSwitch(old)))){restoreSelection(old);return;}if(!['save','discard'].includes(choice)){restoreSelection(old);return;}}const first=catalog.configs.filter(c=>Number(c.property_id)===pid).sort((a,b)=>String(b.modified_at).localeCompare(String(a.modified_at))||Number(b.id)-Number(a.id))[0];if(first)await load(Number(first.id));else {const c=await api('category_list',{property_id:pid});acceptCategoryState(pid,c.state);blankFor(pid);}}catch(e){restoreSelection(old);throw e;}});};
function restoreSelection(pid){setOptions(active?.property_id||contextPid||pid,active?.id||0);}
function askSwitch(){
 const d=el('cloudSwitchDialog');
 el('cloudSwitchSave').textContent=active?"s_b341e4a5b1a1":"s_6bd88b0b87fc";
 return new Promise(resolve=>{d.returnValue='cancel';d.addEventListener('close',()=>resolve(d.returnValue),{once:true});d.showModal();});
}
async function saveBeforeSwitch(pid){
 if(!confirmShared()||!confirmAppliances())return false;const snap=workingSnapshot();let r;
 if(active){r=await api('save',withRevision({id:active.id,revision:active.revision,snapshot:snap}));}
 else{const name=askName("s_dfa46dd1e71c",'Normal consumption');if(!name)return false;if(!pid)throw Error("s_061684d79d29");r=await api('create',withRevision({property_id:pid,name,snapshot:snap}));}
 acceptSaved(r,snap);await refresh(active.property_id,active.id);
 if(dirty())throw Error("s_dbb22e080e6a");
 return true;
}
el('cloudConfig').onchange=()=>{
 const id=selectedConfig(),pid=selectedProperty();
 if(busy||!ready||!id||(id===active?.id&&applianceBase.status!=='conflict')){restoreSelection(pid);return;}
 run(async()=>{
  try{
   if(dirty()){
    const choice=await askSwitch();
    if(choice==='cancel'){restoreSelection(pid);status("s_e16d998ad74e");return;}
    if(choice==='save'&&!(await saveBeforeSwitch(pid))){restoreSelection(pid);status("s_e16d998ad74e");return;}
    if(choice!=='save'&&choice!=='discard'){restoreSelection(pid);return;}
   }
   await load(id);
  }catch(e){restoreSelection(pid);throw e;}
 });
};
el('cloudSave').onclick=()=>{if(!active)return;run(async()=>{if(!confirmShared()||!confirmAppliances())return;const snap=workingSnapshot();const r=await api('save',withRevision({id:active.id,revision:active.revision,snapshot:snap}));acceptSaved(r,snap);status("s_61bb6c7da491");await refresh(active.property_id,active.id);});};
el('cloudSaveAs').onclick=()=>{const pid=workingProperty(),name=askName("s_dfa46dd1e71c",active?`${active.name} – copy`:'Normal consumption');if(!pid||!name)return;run(async()=>{if(!confirmShared()||!confirmAppliances())return;const snap=workingSnapshot();const r=await api('create',withRevision({property_id:pid,name,snapshot:snap}));acceptSaved(r,snap);status("s_622befaeb9e4");await refresh(pid,active.id);});};
el('cloudRename').onclick=()=>{if(!active)return;const name=askName("s_3d1eb71153ad",active.name);if(!name||name===active.name)return;run(async()=>{const r=await api('rename',{id:active.id,revision:active.revision,name});active={...active,name:r.name,revision:Number(r.revision)};status("s_a865921625fd");await refresh(active.property_id,active.id);});};
el('cloudDelete').onclick=()=>{if(!active||!confirm(I18n.resolve(`s_a5cd13333d36${active.name}s_068bc2785a2f`)))return;run(async()=>{const pid=active.property_id;await api('delete',{id:active.id,revision:active.revision});await refresh(pid,0);if(propertyAppliances(pid).status==='conflict'){const remaining=catalog.configs.find(c=>Number(c.property_id)===pid);if(remaining)await load(Number(remaining.id));}else blankFor(pid);status("s_3e1a21e3f987");});};
el('cloudBlank').onclick=()=>{if(!confirmDiscard())return;run(async()=>{blankFor(workingProperty());status("s_1e381f46de89");});};
el('cloudNewProperty').onclick=()=>{const name=askName("s_1b73cab732d9");if(!name)return;run(async()=>{const old=workingProperty();if(dirty()){const choice=await askSwitch();if(choice==='cancel'||(choice==='save'&&!(await saveBeforeSwitch(old))))return;if(!['save','discard'].includes(choice))return;}const r=await api('property_create',{name});await refresh(Number(r.id),0);blankFor(Number(r.id));status("s_d74ecbe3155b");});};
el('cloudRenameProperty').onclick=()=>{const id=selectedProperty(),name=askName("s_564ed5ea31a6",propertyName(id));if(!id||!name)return;run(async()=>{await api('property_rename',{id,name});await refresh(id,active?.id||0);status("s_5eb9072a854b");});};
function drawBackups(disabled){
 const pid=selectedProperty(),rows=catalog.backups.filter(b=>Number(b.property_id)===pid).sort((a,b)=>Number(b.id)-Number(a.id));
 el('cloudBackupCount').textContent=`${rows.length} s_07fa8d47b749`;
 const list=el('cloudBackupList'),key=JSON.stringify([pid,rows,disabled]);if(list.dataset.signature===key)return;list.dataset.signature=key;list.replaceChildren();
 if(!rows.length){const p=document.createElement('p');p.className='hint';p.textContent="s_47053fbdf3f4";list.append(p);return;}
 for(const b of rows){const row=document.createElement('div');row.className='backup-row';const info=document.createElement('div');info.className='backup-info';const title=document.createElement('strong');title.textContent=b.name;const meta=document.createElement('small');meta.textContent=`s_2e516d68f42f ${b.revision} · ${I18n.token(b.reason)} · ${b.created_at} UTC`;info.append(title,meta);const actions=document.createElement('div');actions.className='backup-actions';const restore=document.createElement('button');restore.type='button';restore.textContent="s_2a9d3689e435";restore.disabled=disabled;restore.onclick=()=>restoreBackup(b);const del=document.createElement('button');del.type='button';del.className='backup-delete';del.textContent="s_e2d0a54968ea";del.disabled=disabled;del.setAttribute('aria-label',`s_02bd7fef387f ${b.name}s_a63e01f0e48f ${b.revision}, ${b.created_at} UTC`);del.onclick=()=>deleteBackup(b);actions.append(restore,del);row.append(info,actions);list.append(row);}
}
function backupNotice(msg,error=false){el('cloudBackupStatus').textContent=msg;el('cloudBackupStatus').classList.toggle('cloud-error',error);}
function restoreBackup(b){if(!b||busy||roomEditBusy||!ready)return;run(async()=>{try{if(dirty()){const choice=await askSwitch();if(choice==='cancel'||(choice==='save'&&!(await saveBeforeSwitch(workingProperty()))))return;if(!['save','discard'].includes(choice))return;}const name=askName("s_f31442b8e3e0",`${b.name} – restored`);if(!name)return;const r=await api('restore',{id:Number(b.id),name});await refresh(Number(r.property_id),Number(r.id));await load(Number(r.id));status("s_8e95fd0c9ff7");backupNotice("s_88c14ae95d22");}catch(e){backupNotice(e.message,true);throw e;}});}
async function deleteBackup(b){if(!b||busy||roomEditBusy||!ready)return;const d=el('backupDeleteDialog');if(d.open)return;el('backupDeleteMessage').textContent=`s_c17a2fe9da17${b.name}s_72de87b55520 ${b.revision}, ${b.created_at} UTC)?`;const choice=await new Promise(resolve=>{d.returnValue='cancel';d.addEventListener('close',()=>resolve(d.returnValue),{once:true});d.showModal();});if(choice!=='delete')return;run(async()=>{try{const pid=selectedProperty(),cid=selectedConfig();await api('backup_delete',{id:Number(b.id),property_id:pid});await refresh(pid,cid);status("s_32fc95540d11");backupNotice("s_32fc95540d11");}catch(e){backupNotice(e.message,true);throw e;}});}

// Room catalogue and appliance assignments are shared at property level.
let roomEditId=null,roomEditBusy=false,roomPid=0,directRoom=false,roomListSignature='';
const rd=el('roomDialog'),rf=el('roomForm');
function roomError(message,error=false){el('roomError').textContent=message;el('roomError').classList.toggle('cloud-error',error);}
function readRoom(){const n=id=>el(id).value===''?null:Number(el(id).value);return {id:roomEditId||'',name:el('roomName').value.trim(),locationGroup:el('roomLocationGroup').value.trim(),notes:el('roomNotes').value,length:n('roomLength'),width:n('roomWidth'),height:n('roomHeight'),doors:n('roomDoors'),windows:n('roomWindows'),airChanges:n('roomAch'),members:el('roomType').value==='group'?[...el('roomMembers').querySelectorAll('input:checked')].map(x=>x.value):[],thermal:Object.fromEntries(Object.keys(THERMAL_OPTIONS).map(k=>[k,el('roomThermal'+k).value]))};}
function previewRoom(){const group=el('roomType').value==='group';el('roomMembersPanel').hidden=!group;el('roomLocationLabel').hidden=group;for(const id of ['roomDimensionsSection','roomOpeningsSection','roomThermalSection']){const section=el(id);section.hidden=group;for(const x of section.querySelectorAll('input,select'))x.disabled=group;}const r=readRoom();if(group){r.length=null;r.width=null;r.height=2.4;}const z=group&&r.members.length<2?null:zoneThermal(r);el('roomPreview').textContent=(group&&r.members.length<2?"s_338e7358bf0e":roomGeometry(r))+(z?` · ${z.loss.toFixed(2)} W/K · ${z.mass.toFixed(3)} kWh/K`:'');}
function spaceMetrics(r,rooms,appliances){
 const geometry=zoneGeometry(r,rooms);
 // Area remains known if all length/width values are known, even if a legacy room has no valid height.
 const members=r.members?.length?r.members.map(id=>rooms.find(q=>q.id===id)):[r];
 const area=members.every(q=>q&&Number.isFinite(q.length)&&q.length>0&&Number.isFinite(q.width)&&q.width>0)?members.reduce((sum,q)=>sum+q.length*q.width,0):null;
 return {area,volume:geometry?.volume??null,appliances:appliances.filter(a=>a.roomId===r.id).length};
}
function roomRegisterGroups(rooms,appliances,query,sort,desc,language){
 const comparer=new Intl.Collator(language==='sv'?'sv-SE':'en-GB',{numeric:true,sensitivity:'base'}),normalize=x=>String(x??'').toLocaleLowerCase(language==='sv'?'sv-SE':'en-GB');
 const physical=rooms.filter(r=>!r.members?.length),hasGroups=physical.some(r=>(r.locationGroup||'').trim());
 const groups=new Map();
 for(const r of rooms){
  const combined=!!r.members?.length,location=combined?'':(r.locationGroup||'').trim(),key=combined?'combined':'physical:'+location;
  const memberNames=combined?r.members.map(id=>rooms.find(q=>q.id===id)?.name||'').join(' + '):'';
  if(query&&!normalize([r.name,location,memberNames].join(' ')).includes(normalize(query.trim())))continue;
  if(!groups.has(key))groups.set(key,{key,combined,location,hasGroups,rows:[]});
  groups.get(key).rows.push({r,...spaceMetrics(r,rooms,appliances),memberNames});
 }
 const byValue=(a,b)=>{const av=sort==='name'?a.r.name:a[sort],bv=sort==='name'?b.r.name:b[sort];
  if(av==null||bv==null)return av==null?(bv==null?comparer.compare(a.r.name,b.r.name):1):-1;
  const order=sort==='name'?comparer.compare(av,bv):av-bv;
  return order*(desc?-1:1)||comparer.compare(a.r.name,b.r.name);
 };
 const list=[...groups.values()].sort((a,b)=>Number(a.combined)-Number(b.combined)||Number(!a.location)-Number(!b.location)||comparer.compare(a.location,b.location));
 list.forEach(g=>g.rows.sort(byValue));return list;
}
const spaceColumns=[['name','s_c51000000003'],['area','s_c51000000004'],['volume','s_c51000000005'],['appliances','s_6fccf1550536']];
let spaceSearch='',spaceSort='name',spaceDescending=false,spaceFoldPid=0;const spaceClosed=new Set();
function node(tag,text='',cls=''){const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;}
function spaceNumber(n,unit){return Number.isFinite(n)?Number(n.toFixed(1)).toLocaleString(I18n.language==='sv'?'sv-SE':'en-GB',{maximumFractionDigits:1})+' '+unit:'—';}
function drawRooms(){
 el('roomDialogProperty').textContent=I18n.resolve('s_c067dfe5f20e')+' '+propertyName(roomPid);
 if(roomPid!==spaceFoldPid){spaceFoldPid=roomPid;spaceClosed.clear();}
 const list=el('roomList'),signature=JSON.stringify([roomPid,roomCatalogue,propertyRooms(roomPid).map(r=>r.id),data.map(r=>r.roomId),roomEditBusy,busy,ready,spaceSearch,spaceSort,spaceDescending,[...spaceClosed],I18n.language]);
 if(signature!==roomListSignature){
  roomListSignature=signature;list.replaceChildren();
  const groups=roomRegisterGroups(roomCatalogue,data,spaceSearch,spaceSort,spaceDescending,I18n.language),saved=new Set(propertyRooms(roomPid).map(r=>r.id));
  if(!groups.length)list.append(node('p',spaceSearch.trim()?'s_c51000000012':'s_c51000000021','hint'));
  else{
   const table=node('table','','space-table'),head=node('thead'),header=node('tr');
   for(const [key,label] of spaceColumns){const th=node('th');th.scope='col';th.setAttribute('aria-sort',spaceSort===key?(spaceDescending?'descending':'ascending'):'none');const b=node('button',label,'space-sort');b.type='button';b.dataset.spaceSort=key;th.append(b);header.append(th);}
   head.append(header);table.append(head);
   for(const group of groups){
    const body=node('tbody'),groupRow=node('tr','','space-group-row'),cell=node('th');cell.colSpan=4;cell.scope='rowgroup';
    const name=group.combined?'s_c51000000007':group.location||(group.hasGroups?'s_c51000000008':'s_c51000000006');
    const expanded=!!spaceSearch.trim()||!spaceClosed.has(group.key),toggle=node('button','','space-group-toggle');toggle.type='button';toggle.dataset.spaceGroup=group.key;toggle.setAttribute('aria-expanded',String(expanded));toggle.disabled=!!spaceSearch.trim();
    const arrow=node('span',expanded?'▾':'▸','space-chevron');arrow.setAttribute('aria-hidden','true');toggle.append(arrow,node('span',name),node('small',String(group.rows.length),'space-group-count'));cell.append(toggle);groupRow.append(cell);body.append(groupRow);
    if(expanded)for(const item of group.rows){
     const r=item.r,row=node('tr','','space-row');row.dataset.roomId=r.id;const nameCell=node('td','','space-name-cell'),link=node('button',r.name,'space-name');link.type='button';link.dataset.roomAction='edit';link.dataset.roomId=r.id;link.disabled=roomEditBusy||busy||!ready||!roomPid;nameCell.append(link);
     if(!saved.has(r.id))nameCell.append(node('small','s_364ab8d6cbda','space-secondary'));
     if(item.memberNames)nameCell.append(node('small',item.memberNames,'space-secondary'));
     row.append(nameCell);
     for(const [key,value] of [['area',spaceNumber(item.area,'m²')],['volume',spaceNumber(item.volume,'m³')],['appliances',String(item.appliances)]]){const td=node('td',value,'space-number');td.dataset.label=I18n.resolve(spaceColumns.find(c=>c[0]===key)[1]);td.dataset.spaceColumn=key;row.append(td);}
     body.append(row);
    }
    table.append(body);
   }
   list.append(table);
  }
  const mobileSort=el('spaceSortField'),direction=el('spaceSortDir');
  if(mobileSort)mobileSort.value=spaceSort;if(direction){direction.textContent=spaceDescending?'↓':'↑';direction.setAttribute('aria-label',I18n.resolve(spaceDescending?'s_a65000000006':'s_a65000000005'));}
 }
 el('spaceAddRoom').disabled=roomEditBusy||busy||!ready||!workingProperty();
 el('roomAdd').disabled=roomEditBusy;el('roomSave').disabled=roomEditBusy;el('roomClose').disabled=roomEditBusy;el('roomCancel').disabled=roomEditBusy;el('roomRemove').disabled=roomEditBusy;
 el('roomAppliances').querySelectorAll('button').forEach(b=>b.disabled=roomEditBusy||!b.dataset.applianceId);
}
function registerSpaceControls(){
 const search=el('spaceSearch'),sort=el('spaceSortField'),dir=el('spaceSortDir');if(!search||search.dataset.bound)return;
 search.dataset.bound='1';search.addEventListener('input',()=>{spaceSearch=search.value;drawRooms();});
 sort.addEventListener('change',()=>{spaceSort=sort.value;spaceDescending=false;drawRooms();});
 dir.addEventListener('click',()=>{spaceDescending=!spaceDescending;drawRooms();});
}
function roomFormFingerprint(){return JSON.stringify([el('roomType').value,readRoom()]);}
let roomFormBaseline='';
function drawRoomAppliances(r){
 const box=el('roomAppliances');box.replaceChildren();const assigned=r?data.filter(a=>a.roomId===r.id):[];
 if(!assigned.length){box.append(node('p','s_c51000000013','hint'));return;}
 for(const a of assigned){const b=node('button',a.name,'room-appliance-link');b.type='button';b.dataset.applianceId=a.monitorId||'';b.disabled=!a.monitorId;
  b.onclick=()=>{if(roomEditBusy)return;if(roomFormFingerprint()!==roomFormBaseline&&!confirm(I18n.resolve('s_c51000000014')))return;
   if(!window.EnergyOpenAppliance?.(a.monitorId)){roomError('s_c51000000015',true);return;}closeRoomForm();rd.close();
  };box.append(b);}
}
function refreshSpaceList(){registerSpaceControls();if(!rd.open&&!roomEditBusy){const next=workingProperty();if(roomPid!==next){roomPid=next;el('spacePageStatus').textContent='';}}drawRooms();}
window.refreshSpaceList=refreshSpaceList;
function closeRoomForm(){rf.hidden=true;roomEditId=null;}
function openRoomForm(r=null){roomEditId=r?.id||null;el('roomLocationGroup').value=r?.locationGroup||'';const choices=el('roomLocationGroups');choices.replaceChildren(...[...new Set(roomCatalogue.map(q=>(q.locationGroup||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,I18n.language==='sv'?'sv-SE':'en-GB')).map(v=>new Option(v,v)));el('roomNotes').value=r?.notes||'';el('roomFormTitle').textContent=r?"s_28a28177b963":"s_4dd17622731c";for(const [key,id] of [['name','roomName'],['length','roomLength'],['width','roomWidth'],['height','roomHeight'],['doors','roomDoors'],['windows','roomWindows'],['airChanges','roomAch']])el(id).value=r?.[key]??(key==='height'?PLANNER_DEFAULTS.space.height:'');el('roomType').value=r?(r.members?.length?'group':'physical'):PLANNER_DEFAULTS.space.type;el('roomMembers').replaceChildren();for(const q of roomCatalogue.filter(q=>q.id!==r?.id&&!q.members?.length)){const label=document.createElement('label'),box=document.createElement('input');box.type='checkbox';box.value=q.id;box.checked=!!r?.members?.includes(q.id);label.append(box,document.createTextNode(' '+q.name));el('roomMembers').append(label);}for(const k of Object.keys(THERMAL_OPTIONS))el('roomThermal'+k).value=r?.thermal?.[k]||'inherit';rf.hidden=false;el('roomRemove').hidden=!r;for(const id of ['roomDimensionsSection','roomOpeningsSection','roomThermalSection','roomApplianceSection','roomNotesSection'])el(id).open=false;drawRoomAppliances(r);roomError('');previewRoom();roomFormBaseline=roomFormFingerprint();el('roomName').focus();}
function updatePropertyRooms(pid,serverRooms,deleted=null){
 const oldIds=new Set(propertyRooms(pid).map(r=>r.id));const freshIds=new Set(serverRooms.map(r=>r.id));
 // Keep portable rooms from a local import until the user saves the configuration.
 const drafts=roomCatalogue.filter(r=>!oldIds.has(r.id)&&!freshIds.has(r.id)&&r.id!==deleted);
 const prop=catalog.properties.find(p=>Number(p.id)===pid);if(prop)prop.rooms=structuredClone(serverRooms);
 const merged=[...serverRooms,...drafts];setRoomCatalogue(merged,true);
 if(deleted&&applianceBase.items){applianceBase.items=applianceBase.items.map(a=>a.roomId===deleted?{...a,roomId:''}:a);}

 // Shared metadata is already saved. Keep source assignments and other pending changes dirty.
 for(const k of ['fingerprint','blank']){const raw=k==='fingerprint'?fingerprint:blankBaseline;if(raw){const base=JSON.parse(raw);base.rooms=structuredClone(serverRooms);if(k==='fingerprint')fingerprint=JSON.stringify(base);else blankBaseline=JSON.stringify(base);}}
 update();drawRooms();
}
function reconcileRooms(){const live=propertyRooms(workingProperty()),ids=new Set(live.map(r=>r.id));setRoomCatalogue([...live,...roomCatalogue.filter(r=>!ids.has(r.id))]);update();}
window.reconcileImportedRooms=reconcileRooms;
function openRooms(id=null,direct=false){if(busy||!ready||!workingProperty()||rd.open)return;roomPid=workingProperty();reconcileRooms();const room=id===null?null:roomCatalogue.find(r=>r.id===id);if(id!==null&&!room)return;directRoom=direct;el('roomTitle').textContent=direct?(room?room.name:"s_4dd17622731c"):"s_5d99deb77c77";el('roomAdd').hidden=direct;el('roomClose').hidden=direct;closeRoomForm();roomError('');drawRooms();rd.showModal();if(direct)openRoomForm(room);update();}
function showSpaces(){document.querySelector('[data-view-target="spaces"]')?.click();}el('manageRooms').onclick=showSpaces;el('spaceAddRoom').onclick=()=>openRooms(null,true);window.openPropertyRoomEditor=(id,field=null)=>{openRooms(id,true);if(field&&rd.open){const node=el(field);if(node){const section=node.closest('details');if(section)section.open=true;node.scrollIntoView({block:'nearest'});if(node.matches('input,select,textarea,button'))node.focus();}}};
el('sections').addEventListener('click',e=>{if(e.target.closest('[data-manage-rooms]'))showSpaces();});
el('roomAdd').onclick=()=>openRoomForm();el('roomCancel').onclick=()=>{closeRoomForm();roomError('');if(directRoom)rd.close();};el('roomClose').onclick=()=>{if(!roomEditBusy)rd.close();};rd.addEventListener('cancel',e=>{if(roomEditBusy)e.preventDefault();});rf.addEventListener('input',previewRoom);rf.addEventListener('invalid',e=>{const section=e.target.closest('details.room-editor-section');if(section)section.open=true;},true);
rf.onsubmit=async e=>{e.preventDefault();if(roomEditBusy||!rf.reportValidity())return;const room=readRoom();if(el('roomType').value==='group'){if(room.members.length<2){roomError("s_338e7358bf0e",true);return;}Object.assign(room,{length:null,width:null,height:2.4,doors:null,windows:null,airChanges:null});}if(!room.name){roomError("s_c52bb13a875c",true);return;}room.id=roomEditId||crypto.randomUUID();roomEditBusy=true;update();drawRooms();try{const result=await api('room_upsert',{property_id:roomPid,room});updatePropertyRooms(roomPid,result.rooms);closeRoomForm();roomError("s_003fe4db9c6c");if(directRoom){rd.close();status("s_003fe4db9c6c");}}catch(e){roomError(e.message,true);}finally{roomEditBusy=false;update();drawRooms();}};
async function removeRoom(room){
 if(!room||roomEditBusy||busy||!ready||!workingProperty())return;
 roomPid=workingProperty();if(!confirm(I18n.resolve(`s_5b7e3a54b292${room.name}s_fc79c7b47da5`)))return;
 roomEditBusy=true;update();drawRooms();try{
  if(propertyRooms(roomPid).some(r=>r.id===room.id)){const result=await api('room_delete',{property_id:roomPid,room_id:room.id});updatePropertyRooms(roomPid,result.rooms,room.id);}else{setRoomCatalogue(roomCatalogue.filter(r=>r.id!==room.id),true);update();}
  closeRoomForm();if(rd.open)rd.close();el('spacePageStatus').textContent="s_c94f9d80cf68";el('spacePageStatus').classList.remove('cloud-error');
 }catch(e){if(rd.open)roomError(e.message,true);else{el('spacePageStatus').textContent=e.message;el('spacePageStatus').classList.add('cloud-error');}}
 finally{roomEditBusy=false;update();drawRooms();}
}
el('roomRemove').onclick=()=>removeRoom(roomCatalogue.find(r=>r.id===roomEditId));
el('roomList').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.spaceSort){const sort=b.dataset.spaceSort;if(spaceSort===sort)spaceDescending=!spaceDescending;else{spaceSort=sort;spaceDescending=false;}drawRooms();el('roomList').querySelector('[data-space-sort="'+sort+'"]')?.focus();return;}
 if(b.dataset.spaceGroup){const k=b.dataset.spaceGroup;if(spaceClosed.has(k))spaceClosed.delete(k);else spaceClosed.add(k);drawRooms();[...el('roomList').querySelectorAll('[data-space-group]')].find(x=>x.dataset.spaceGroup===k)?.focus();return;}
 if(b.dataset.roomAction==='edit')openRooms(b.dataset.roomId,true);
};
I18n.onChange(()=>{roomListSignature='';drawRooms();});
window.EnergyCategoryScope=()=>({propertyId:workingProperty(),name:propertyName(workingProperty()),ready:ready&&!busy&&!roomEditBusy,state:catalog.properties.find(p=>Number(p.id)===workingProperty())?.categories||null});
window.EnergyCategoryAccept=(pid,state)=>{acceptCategoryState(pid,state);window.EnergyCategories?.refresh();};
window.EnergyAnalysisRefresh=async(id=0)=>{await refresh(workingProperty(),id||Number(active?.id)||0);if(id&&!dirty())await load(id);update();};
window.EnergyAnalysisCatalog=()=>({propertyId:workingProperty(),propertyRevision:energyBase.revision,applianceRevision:applianceBase.revision,rooms:propertyRooms(workingProperty()),configId:Number(active?.id)||0,ready:ready&&!busy&&!roomEditBusy,configs:catalog.configs.filter(c=>Number(c.property_id)===workingProperty()).map(c=>({id:Number(c.id),name:c.name,revision:c.revision}))});
window.EnergyHomeWizardScope=()=>({property_id:workingProperty(),configuration_id:Number(active?.id)||0,configuration_revision:active?.revision||0,dirty:dirty(),ready:ready&&!busy&&!roomEditBusy});
let leaving=false;el('logoutForm').addEventListener('submit',e=>{if(!confirmDiscard())e.preventDefault();else leaving=true;});
window.addEventListener('beforeunload',e=>{if(!leaving&&dirty()){e.preventDefault();e.returnValue='';}});
update();run(async()=>{await refresh(0,0);ready=true;contextPid=selectedProperty();energyBase=propertyEnergy(contextPid);if(catalog.configs.length){const chosen=initialConfiguration(catalog);if(!dirty())await load(Number(chosen.id));else status("s_286458e44f9a");}else {blankFor(selectedProperty());status("s_864e402070e9");}});
})();
