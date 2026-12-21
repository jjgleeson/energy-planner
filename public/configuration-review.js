/* Configuration review: live draft checks + scoped, saved electrical register. */
(()=>{
'use strict';
const view=document.getElementById('view-review');if(!view)return;
const tr=(en,sv)=>I18n.language==='sv'?sv:en;
const E=(tag,text='',cls='')=>{const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el;};
const button=(text,action,cls='')=>{const b=E('button',text,cls);b.type='button';b.onclick=action;return b;};
const scope=()=>window.EnergyHomeWizardScope?.()||{};
const key=s=>[s.property_id,s.configuration_id,s.configuration_revision].join(':');
let loaded='',register=null,registerState='idle',epoch=0,controller=null,filter='all',severity='all',findingType='all',query='',includeAcknowledged=false;
const ackStorage='ep-review-ack-v1';
let acknowledged={};try{const q=JSON.parse(localStorage.getItem(ackStorage)||'{}');if(q&&typeof q==='object'&&!Array.isArray(q))acknowledged=q;}catch{}
const ackKey=(f,s)=>[s.property_id,f.scope==='configuration'?s.configuration_id||'draft':'shared',f.key].join(':');
const isAck=(f,s)=>f.severity!=='error'&&acknowledged[ackKey(f,s)]===true;
function setAck(f,s,v){const k=ackKey(f,s);if(v)acknowledged[k]=true;else delete acknowledged[k];try{localStorage.setItem(ackStorage,JSON.stringify(acknowledged));}catch{}render();}
const strings={
 name:['Appliance name missing','Apparatnamn saknas'],room:['Room / space not assigned','Utrymme saknas'],category:['Appliance category not assigned','Apparatkategori saknas'],details:['Model details not entered','Apparatens modelluppgifter saknas'],power:['Maximum electrical power missing or invalid','Maximal eleffekt saknas eller är ogiltig'],
 unsaved_register:['Not yet in the saved phase register; save the configuration first','Saknas i sparat fasregister; spara konfigurationen först'],phase:['Electrical phase unknown (choose None if not applicable)','Elfas okänd (välj Ingen om ej tillämpligt)'],group:['Group number missing','Gruppnummer saknas'],status:['Appliance status unknown','Apparatstatus okänd'],
 months_standby:['All operating months disabled; standby still consumes electricity','Alla driftmånader avstängda; standby förbrukar fortfarande el'],schedule_standby:['Operating schedule disabled; standby still consumes electricity','Driftschemat är avstängt; standby förbrukar fortfarande el'],standby_invalid:['Standby power is invalid','Standbyeffekten är ogiltig'],
 months_off:['All operating months are disabled; model calculates zero','Alla driftmånader är avstängda; modellen beräknar noll'],schedule_disabled:['Operating schedule explicitly disabled; model calculates zero','Driftschemat är uttryckligen avstängt; modellen beräknar noll'],schedule_empty:['Active appliance has no enabled operating schedule','Aktiv apparat saknar aktiverat driftschema'],schedule_invalid:['Operating schedule is invalid or overlapping','Driftschemat är ogiltigt eller överlappar'],overlap:['Thermal schedule has overlapping periods; check intended priority','Värmeschemat har överlappande perioder; kontrollera avsedd prioritet'],
 fixed_power:['Operating power (W) missing or invalid','Drifteffekt (W) saknas eller är ogiltig'],cycle_kwh:['Consumption per cycle missing or invalid','Förbrukning per cykel saknas eller är ogiltig'],cycle_duration:['Cycle duration missing or invalid','Cykeltid saknas eller är ogiltig'],method:['Calculation method missing or invalid','Beräkningsmetod saknas eller är ogiltig'],room_model:['Room-based thermal model has incomplete or incompatible geometry','Rumsbaserad värmemodell har ofullständig eller inkompatibel geometri'],cop:['Heat pump COP values missing or invalid','Värmepumpens COP-värden saknas eller är ogiltiga'],model_parameter:['Missing or invalid model parameter','Modellparameter saknas eller är ogiltig'],
 geometry:['Room dimensions incomplete','Utrymmets dimensioner är ofullständiga'],group_invalid:['Combined space membership incomplete or invalid','Kombinerat utrymme har ofullständiga eller ogiltiga delar'],group_geometry:['One or more member spaces have incomplete dimensions','Ett eller flera delutrymmen har ofullständiga dimensioner'],zone:['Electricity price area missing','Elområde saknas'],location:['Property location missing; climate lookup may be unavailable','Fastighetens plats saknas; klimatuppslag kan saknas'],rate:['Electricity rate not entered explicitly','Elprisuppgift ej uttryckligen angiven'],weather:['Climate data missing or invalid','Klimatdata saknas eller är ogiltiga'],tariff:['Tariff calendar incomplete or invalid','Tariffkalendern är ofullständig eller ogiltig']
};
const labels={duty:['Available power (%)','Tillgänglig effekt (%)'],scale:['Adjustment factor','Justeringsfaktor'],loss:['Heat-loss coefficient','Värmeförlustkoefficient'],mass:['Thermal capacity','Värmekapacitet'],backgroundTemp:['Background temperature','Bakgrundstemperatur'],gain:['Heat gain','Värmetillskott'],ambient:['Ambient temperature','Omgivningstemperatur'],exposure:['Exposure','Exponering'],high:['High tariff','Högtariff'],low:['Low tariff','Lågtariff'],markup:['Supplier markup','Påslag'],energyTax:['Energy tax','Energiskatt']};
const msg=f=>tr(...(strings[f.code]||[f.code,f.code]))+(f.detail&&labels[f.detail]?' · '+tr(...labels[f.detail]):'');
const sev={error:['Error','Fel'],warning:['Warning','Varning'],suggestion:['Suggestion','Förslag']};
const status=f=>f.status==='room'?tr('Space','Utrymme'):f.status==='property'?tr('Property','Fastighet'):I18n.resolve(statusLabel(f.status));
const panel=E('section','','panel ep-review-panel ep-review-summary-panel'),detailsPanel=E('section','','panel ep-review-panel ep-review-details-panel'),summaryState=E('div','','ep-review-summary-state'),intro=E('p','','hint'),summary=E('div','','ep-review-summary'),toolbar=E('div','','ep-review-toolbar'),coverage=E('p','','ep-review-coverage'),registerNote=E('p','','hint'),list=E('div','','ep-review-list'),ackHint=E('p','','hint');
const filterSelect=E('select'),severitySelect=E('select'),typeSelect=E('select'),search=E('input'),check=E('input');search.type='search';check.type='checkbox';
const filters=[['all','All findings','Alla fynd'],['active','Active appliances','Aktiva apparater'],['inactive','Inactive appliances','Inaktiva apparater'],['other','Other appliance statuses','Övriga apparatstatusar'],['room','Spaces','Utrymmen'],['property','Property','Fastighet']];
const severityOptions=[['all','All severities','Alla allvarlighetsgrader'],['error','Errors','Fel'],['warning','Warnings','Varningar'],['suggestion','Suggestions','Förslag']];
const filterLabel=E('label'),severityLabel=E('label'),typeLabel=E('label'),searchLabel=E('label'),ackLabel=E('label','','ep-review-check');
const filterText=E('span'),severityText=E('span'),typeText=E('span'),searchText=E('span'),ackText=E('span');
filterLabel.append(filterText,filterSelect);severityLabel.append(severityText,severitySelect);typeLabel.append(typeText,typeSelect);typeSelect.id='reviewFindingType';searchLabel.append(searchText,search);ackLabel.append(check,ackText);
toolbar.append(filterLabel,severityLabel,typeLabel,searchLabel,ackLabel);
panel.id='reviewSummaryPanel';panel.dataset.foldDefault='open';detailsPanel.id='reviewDetailsPanel';
registerNote.setAttribute('role','status');summary.setAttribute('aria-live','polite');summaryState.setAttribute('role','status');
panel.append(E('h3',I18n.token('Review summary')),intro,coverage,summary,registerNote,summaryState);
detailsPanel.append(E('h3',I18n.token('Review details')),toolbar,list,ackHint);
view.append(panel,detailsPanel);
filterSelect.onchange=()=>{filter=filterSelect.value;render();};severitySelect.onchange=()=>{severity=severitySelect.value;render();};typeSelect.onchange=()=>{findingType=typeSelect.value;render();};search.oninput=()=>{query=search.value;render();};check.onchange=()=>{includeAcknowledged=check.checked;render();};
function localize(){
 intro.textContent=tr('Review the current working configuration, including active and inactive appliances. Electrical phase and group information comes from the saved property register. No configuration is changed by this review.','Kontrollera den aktuella arbetskonfigurationen, inklusive aktiva och inaktiva apparater. Fas och gruppnummer hämtas från fastighetens sparade register. Kontrollen ändrar ingen konfiguration.');
 filterSelect.replaceChildren(...filters.map(([v,en,sv])=>new Option(tr(en,sv),v)));filterSelect.value=filter;
 severitySelect.replaceChildren(...severityOptions.map(([v,en,sv])=>new Option(tr(en,sv),v)));severitySelect.value=severity;
 filterText.textContent=tr('Show','Visa');severityText.textContent=tr('Severity','Allvarlighetsgrad');typeText.textContent=tr('Finding type','Fyndtyp');searchText.textContent=tr('Search','Sök');search.placeholder=tr('Appliance, room or finding','Apparat, utrymme eller fynd');ackText.textContent=tr('Show acknowledged','Visa kvitterade');
 ackHint.textContent=tr('Acknowledging a warning or suggestion hides it on this browser until restored. Errors cannot be hidden. Property findings apply across configurations; schedule findings refer only to this configuration.','Kvitterade varningar och förslag döljs i denna webbläsare tills de återställs. Fel kan inte döljas. Fastighetsfynd gäller i alla konfigurationer; schemafynd gäller bara denna konfiguration.');
}
function go(f){
 if(f.target==='appliance'){window.EnergyOpenAppliance?.(f.id,f.section,f.field);return;}
 if(f.target==='register'){window.EnergyHomeWizard?.openField(f.id,f.field);return;}
 if(f.target==='room'){document.querySelector('[data-view-target="spaces"]')?.click();window.openPropertyRoomEditor?.(f.id,f.field);return;}
 document.querySelector('[data-view-target="properties"]')?.click();const field=document.getElementById(f.field),section=document.getElementById(f.section);for(let node=field||section;node;node=node.parentElement)if(node.tagName==='DETAILS')node.open=true;window.EnergySections?.reveal(field||section);(field||section)?.scrollIntoView({block:'center'});if(field?.matches('input,select,textarea,button'))field.focus({preventScroll:true});
}
function destination(f){return f.target==='appliance'?tr('Appliances','Apparater')+' · '+I18n.resolve(I18n.token(f.section)):f.target==='register'?tr('Appliance & phase register','Apparat- och fasregister'):f.target==='room'?tr('Spaces','Utrymmen'):tr('Properties','Fastigheter');}
const typeKey=f=>JSON.stringify([f.code,f.detail||'']);
function updateFindingTypes(findings){
 const types=new Map();
 for(const f of findings){const k=typeKey(f);if(!types.has(k))types.set(k,{label:msg(f),count:0});types.get(k).count++;}
 // Keep the chosen type at zero after resolving the last instance, including
 // while the register reloads. This avoids silently switching the user's filter.
 if(findingType!=='all'&&!types.has(findingType)){const [code,detail]=JSON.parse(findingType);types.set(findingType,{label:msg({code,detail}),count:0});}
 const sorted=[...types].sort((a,b)=>a[1].label.localeCompare(b[1].label,I18n.language==='sv'?'sv-SE':'en-GB'));
 typeSelect.replaceChildren(new Option(tr('All finding types','Alla fyndtyper')+' ('+findings.length+')','all'),...sorted.map(([k,{label,count}])=>new Option(label+' ('+count+')',k)));
 typeSelect.value=findingType;
}
function render(){
 if(view.hidden)return;
 try{renderReview();}catch(err){
  console.error('Configuration review failed:',err);
  summary.replaceChildren();coverage.textContent='';updateFindingTypes([]);summaryState.replaceChildren(E('p',tr('The configuration checks failed. No conclusion can be drawn.','Konfigurationskontrollen misslyckades. Ingen slutsats kan dras.'),'ep-review-state error'),button(tr('Reload page','Ladda om sidan'),()=>window.location.reload()));
  registerNote.textContent=tr('Review could not be completed.','Kontrollen kunde inte slutföras.');
  list.replaceChildren(E('p',tr('The configuration checks failed. No conclusion can be drawn. Reload the page and try again.','Konfigurationskontrollen misslyckades. Ingen slutsats kan dras. Ladda om sidan och försök igen.'),'ep-review-state error'),button(tr('Reload page','Ladda om sidan'),()=>window.location.reload()));
 }
}
function renderReview(){
 const s=scope();summary.replaceChildren();list.replaceChildren();summaryState.replaceChildren();coverage.textContent='';
 if(!s.ready||!s.property_id){
  updateFindingTypes([]);registerNote.textContent='';summaryState.textContent=tr('Select a property and wait for its configuration to load. No checks have been completed yet.','Välj fastighet och vänta tills konfigurationen har lästs in. Inga kontroller har slutförts ännu.');
  list.append(E('p',tr('Select a property and wait for its configuration to load. No checks have been completed yet.','Välj fastighet och vänta tills konfigurationen har lästs in. Inga kontroller har slutförts ännu.'),'ep-review-state'));return;
 }
 if(typeof globalThis.ConfigurationReviewEngine?.review!=='function')throw Error('Missing configuration-review-engine.js');
 if(!Array.isArray(data)||!Array.isArray(roomCatalogue)||!weather||!tariff||!dailySettings)throw Error('Configuration data is incomplete or unavailable');
 const registerReady=loaded===key(s)&&registerState==='ready'&&Array.isArray(register);
 const phaseState=loaded===key(s)?registerState:'idle';
 const propertyName=window.EnergyCategoryScope?.().name||'';
 const findings=ConfigurationReviewEngine.review({data,rooms:roomCatalogue,weather,tariff,daily:dailySettings,register:registerReady?register:null,categoryId:r=>window.EnergyCategories?.idFor(r)||'',propertyName});
 const active=data.filter(r=>r.status==='active').length,inactive=data.filter(r=>r.status==='inactive').length,other=data.length-active-inactive;
 coverage.textContent=(propertyName?propertyName+' · ':'')+tr(
  `Checked ${data.length} appliances (${active} active, ${inactive} inactive, ${other} other), ${roomCatalogue.length} spaces and property settings.`,
  `Kontrollerat ${data.length} apparater (${active} aktiva, ${inactive} inaktiva, ${other} övriga), ${roomCatalogue.length} utrymmen och fastighetsinställningar.`);
 for(const level of ['error','warning','suggestion']){
  const count=findings.filter(f=>f.severity===level&&!isAck(f,s)).length;
  const tile=E('div','','ep-review-count '+level);tile.append(E('strong',String(count)),E('span',tr(...sev[level])));summary.append(tile);
 }
 const acknowledgedCount=findings.filter(f=>isAck(f,s)).length;
 registerNote.textContent=(phaseState==='loading'?tr('Loading saved electrical register…','Läser in sparat elregister…'):phaseState==='unavailable'?tr('Electrical register unavailable; phase and group checks could not be completed.','Elregistret ej tillgängligt; fas- och gruppkontroll kunde inte slutföras.'):registerReady?tr('Electrical register checked: '+register.length+' saved appliances.','Elregistret kontrollerat: '+register.length+' sparade apparater.'):tr('Electrical register not yet checked.','Elregistret ännu inte kontrollerat.'))+(acknowledgedCount?' · '+acknowledgedCount+' '+tr('acknowledged','kvitterade'):'');
 if(!findings.length)summaryState.append(E('p',registerReady?tr('✓ No issues found. All applicable configuration checks completed.','✓ Inga problem hittades. Alla tillämpliga konfigurationskontroller har slutförts.'):tr('No issues found in the checks completed so far. The electrical register has not been verified.','Inga problem hittades i hittills slutförda kontroller. Elregistret har inte verifierats.'),'ep-review-state'+(registerReady?' success':'')));
 if(phaseState==='unavailable')registerNote.append(' ',button(tr('Retry','Försök igen'),()=>loadRegister(true)));
 const q=query.trim().toLocaleLowerCase();
 const otherFilters=findings.filter(f=>(includeAcknowledged||!isAck(f,s))&&(severity==='all'||f.severity===severity)&&(filter==='all'||filter==='other'&&['unknown','unused','non-electric'].includes(f.status)||f.status===filter)&&(!q||[f.name,msg(f),status(f)].join(' ').toLocaleLowerCase().includes(q)));
 updateFindingTypes(otherFilters);
 const shown=otherFilters.filter(f=>findingType==='all'||typeKey(f)===findingType);
 if(!shown.length){
  if(!findings.length){
   if(registerReady)list.append(E('p',tr('✓ No issues found. All applicable configuration checks completed.','✓ Inga problem hittades. Alla tillämpliga konfigurationskontroller har slutförts.'),'ep-review-state success'));
   else list.append(E('p',tr('No issues found in the checks completed so far. The electrical register has not been verified.','Inga problem hittades i hittills slutförda kontroller. Elregistret har inte verifierats.'),'ep-review-state'));
  }else if(!includeAcknowledged&&acknowledgedCount===findings.length){
   list.append(E('p',tr('No unacknowledged findings. '+acknowledgedCount+' acknowledged findings remain.','Inga okvitterade fynd. '+acknowledgedCount+' kvitterade fynd kvarstår.'),'ep-review-state'),button(tr('Show acknowledged','Visa kvitterade'),()=>{includeAcknowledged=true;check.checked=true;resetFilters();}));
  }else{
   list.append(E('p',tr('No findings match these filters. '+findings.length+' total findings exist.','Inga fynd matchar dessa filter. Totalt finns '+findings.length+' fynd.'),'ep-review-state'),button(tr('Reset filters','Återställ filter'),resetFilters));
  }
  return;
 }
 for(const f of shown){
  const row=E('article','','ep-review-row '+f.severity+(isAck(f,s)?' acknowledged':'')),body=E('div','','ep-review-body'),heading=E('div','','ep-review-row-head'),badge=E('span',tr(...sev[f.severity]),'ep-review-severity');
  heading.append(badge,E('strong',f.name||tr('Unnamed appliance','Namnlös apparat')));
  body.append(heading,E('p',msg(f)),E('small',status(f)+' · '+(f.scope==='property'?tr('Property-wide','Fastighetsgemensam'):tr('Current configuration','Aktuell konfiguration')),'hint'));
  const actions=E('div','','ep-review-actions'),link=button(destination(f)+' →',()=>go(f),'ep-review-link');
  actions.append(link);if(f.severity!=='error')actions.append(button(isAck(f,s)?tr('Restore','Återställ'):tr('Acknowledge','Kvittera'),()=>setAck(f,s,!isAck(f,s))));
  row.append(body,actions);list.append(row);
 }
}
function resetFilters(){filter='all';severity='all';findingType='all';query='';filterSelect.value=filter;severitySelect.value=severity;typeSelect.value=findingType;search.value='';render();}
async function loadRegister(force=false){
 const s=scope(),k=key(s);if(view.hidden||!s.ready||!s.property_id)return;if(!force&&loaded===k)return;
 controller?.abort();const current=++epoch;controller=new AbortController();const requestController=controller,signal=requestController.signal;const timer=setTimeout(()=>requestController.abort(),8000);
 loaded=k;register=null;registerState='loading';render();
 try{
  const res=await fetch('api.php',{method:'POST',credentials:'same-origin',cache:'no-store',signal,headers:{'Content-Type':'application/json','X-CSRF-Token':document.querySelector('meta[name=csrf-token]').content},body:JSON.stringify({action:'hw_register',property_id:s.property_id,configuration_id:s.configuration_id||0})});
  if(!res.ok)throw Error('register unavailable');const result=await res.json();
  if(!Array.isArray(result.rows)||result.rows.some(r=>!r||typeof r.id!=='string'))throw Error('invalid register');
  if(current!==epoch||key(scope())!==k)return;register=result.rows;registerState='ready';
 }catch{if(current!==epoch||key(scope())!==k)return;register=null;registerState='unavailable';}
 finally{clearTimeout(timer);if(current===epoch&&key(scope())===k)render();}
}
function refresh(){if(view.hidden)return;const s=scope();if(!s.ready||!s.property_id){render();return;}if(loaded!==key(s))loadRegister();else render();}
function activate(){localize();if(scope().ready&&scope().property_id)loadRegister(true);else render();}
localize();I18n.onChange(()=>{localize();render();});
window.EnergyReview={activate,refresh};
// Hide the workspace diagnostic only after this module has initialized.
const fallback=document.getElementById('reviewFallback');if(fallback)fallback.hidden=true;
if(!view.hidden)refresh();
})();
