/* Scenario comparisons and calibration are read-only analyses of saved snapshots.
 * Fitting is read-only; applying the fitted model explicitly updates shared appliance parameters.
 * Saved datasets are separate property-owned records; only explicit calibration alternatives are written. */
(()=>{
'use strict';
const tr=(en,sv)=>I18n.language==='sv'?sv:en, E=(tag,text='',cls='')=>{const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el;};
const n=(v,d=1)=>Number.isFinite(v)?v.toLocaleString(I18n.language==='sv'?'sv-SE':'en-GB',{maximumFractionDigits:d}):'—';
const month=i=>new Intl.DateTimeFormat(I18n.language==='sv'?'sv-SE':'en-GB',{month:'short',timeZone:'UTC'}).format(new Date(Date.UTC(2025,i,1)));
const cat=()=>window.EnergyAnalysisCatalog?.()||{ready:false,propertyId:0,configs:[]};
const token=document.querySelector('meta[name=csrf-token]').content;
const signature=c=>JSON.stringify([c.propertyId,c.propertyRevision,c.applianceRevision,c.rooms,c.configs.map(x=>[x.id,x.revision,x.name])]);
const total=a=>a.reduce((s,v)=>s+v,0);
const btn=(label,fn)=>{const b=E('button',label);b.type='button';b.onclick=fn;return b;};
const fld=(label,el)=>{const l=E('label',label);l.append(el);return l;};
const input=(value='',min='',step='any')=>{const x=E('input');x.type='number';x.value=value;x.min=min;x.step=step;return x;};
const select=()=>E('select');
const metric=(label,value)=>{const b=E('div','','metric');b.append(E('span',label),E('b',value));return b;};
const panel=(label)=>{const p=E('section','','panel ep-analysis-panel');if(label)p.append(E('h3',label));return p;};
const viewC=document.getElementById('view-comparison'),viewM=document.getElementById('view-calibration');
if(!viewC||!viewM)return;
let chosenKey='',scopeId=0,compareState=null,calState=null,sensitivity=null,request=0,measurement=Array(12).fill(''),measureYear=Number(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Europe/Stockholm'}).format(new Date())),baseline='',selection={a:'',b:'',m:''};
let compare,cal;
function download(name,rows){
 const blob=new Blob(['\uFEFF'+rows.map(row=>row.map(v=>String(v??'').replace(/[;\r\n]/g,' ')).join(';')).join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob),a=E('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
let measurementType='whole',weatherCache=null,autoSelectDataset=false,weatherPermission=false,weatherBusy=false;
let datasets=[],datasetId=0,datasetRevision=0,datasetScope=0,datasetDirty=false,datasetBusy=false,datasetLoadError=false,fitGeneration=0,fitWorker=null,weatherInput=null;
async function analysisRequest(action,args,c=cat()){
 const res=await fetch('api.php',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-CSRF-Token':token},body:JSON.stringify({action,property_id:c.propertyId,...args})});
 const body=await res.json();if(!res.ok)throw Error(I18n.serverError(body.error||'Request failed'));return body;
}
function fitError(message){const map={
 'At least one completed month with measurements is required.':'Minst en avslutad månad med mätvärden krävs.',
 'At least three completed months with measurements are required.':'Minst tre avslutade månader med mätvärden krävs.',
 'Missing or invalid hourly weather. No synthetic data substituted.':'Timväder saknas eller är ogiltigt. Inga syntetiska värden ersattes.',
 'Overlapping or unknown heating zones. Automatic fitting is disabled.':'Överlappande eller okända värmezoner. Automatisk kalibrering är avstängd.',
 'Complete all active heating model inputs before automatic calibration.':'Komplettera modellvärden för alla aktiva värmekällor före automatisk kalibrering.',
 'Assign active heaters to rooms before automatic calibration.':'Tilldela aktiva värmekällor till utrymmen före automatisk kalibrering.',
 'No active electric heating appliances.':'Inga aktiva elektriska värmekällor.',
 'Invalid measurements or baseline exceeds a measured month.':'Ogiltiga mätvärden eller baslasten överstiger en uppmätt månad.',
 'Invalid measurement data.':'Ogiltiga mätvärden.',
 'No non-zero heat loss to calibrate.':'Ingen värmeförlust större än noll kan kalibreras.',
 'Invalid hourly weather.':'Ogiltigt timväder.',
 'Weather timestamps must be unique UTC hours.':'Vädrets tidsstämplar måste vara unika hela UTC-timmar.',
 'Automatic calibration supports up to 50 active heaters.':'Automatisk kalibrering stöder upp till 50 aktiva värmekällor.'
 };return tr(message,map[message]||message);}
function stopFit(){fitGeneration++;fitWorker?.terminate();fitWorker=null;weatherBusy=false;if(cal?.fitRun){cal.historicalRun.disabled=!cat().ready||!cat().configs.length;cal.run.disabled=cal.historicalRun.disabled;cal.fitRun.disabled=!(calState?.kind==='historical'&&calState.historical?.indices.length>=3);cal.fitOut.replaceChildren();cal.fitStatus.textContent='';}}
function editData(){datasetDirty=true;invalidateValidation();if(cal?.datasetStatus)status(cal.datasetStatus,tr('Unsaved measurement changes','Osparade mätvärden'));}
function showDatasetList(){
 if(!cal?.datasetSelect)return;
 options(cal.datasetSelect,datasets,datasetId,tr('New measurement dataset','Ny mätdatauppsättning'));
 cal.datasetRetry.hidden=!datasetLoadError;cal.datasetRetry.disabled=datasetBusy;cal.datasetDelete.disabled=!datasetId||datasetBusy;cal.datasetSave.disabled=datasetBusy||!cat().ready||!cat().propertyId;
}
async function loadDatasets(){
 const c=cat();if(!c.ready||!c.propertyId||datasetBusy)return;
 datasetBusy=true;datasetLoadError=false;showDatasetList();
 try{const r=await analysisRequest('measurement_list',{},c);if(cat().propertyId!==c.propertyId)return;datasets=r.datasets;datasetScope=c.propertyId;showDatasetList();if(!autoSelectDataset&&!datasetDirty&&!datasetId&&datasets.length){autoSelectDataset=true;chooseDataset(datasets[0].id);return;}autoSelectDataset=true;if(!datasetDirty)status(cal.datasetStatus,datasets.length?tr('Saved datasets are available.','Sparade mätdata finns tillgängliga.'):tr('No saved datasets yet.','Inga sparade mätdata ännu.'));}
 catch(e){if(cat().propertyId===c.propertyId){datasetLoadError=true;status(cal.datasetStatus,e.message,true);}}
 finally{datasetBusy=false;showDatasetList();if(!viewM.hidden&&cat().propertyId!==c.propertyId)loadDatasets();}
}
function chooseDataset(id){
 const selected=datasets.find(x=>x.id===id);
 datasetId=selected?.id||0;datasetRevision=selected?.revision||0;datasetDirty=false;invalidateValidation();
 measurement=selected?selected.readings.map(v=>v===null?'':String(v)):Array(12).fill('');
 baseline=selected?.baseline==null?'':String(selected.baseline);measurementType=selected?(selected.baseline==null?'heating':'whole'):'whole';
 measureYear=selected?.year||Number(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Europe/Stockholm'}).format(new Date()));
 cal.inputs.forEach((v,i)=>v.value=measurement[i]);cal.base.value=baseline;cal.year.value=measureYear;cal.datasetName.value=selected?.name||'';updateMeasurementType();cal.editor.open=false;
 showDatasetList();status(cal.datasetStatus,selected?tr('Loaded saved measurements.','Sparade mätvärden inlästa.'):'');
}
async function saveDataset(remove=false){
 const c=cat();if(datasetBusy||!c.ready)return;
 if(remove&&!confirm(tr('Delete this saved dataset?','Ta bort dessa sparade mätdata?')))return;
 if(!remove&&(!cal.datasetName.value.trim()||!measurementValid())){status(cal.datasetStatus,tr('Enter a dataset name and valid measurements.','Ange namn och giltiga mätvärden.'),true);return;}
 if(!remove&&cal.inputs.some((el,i)=>el.value!==''&&!completeMonths(Number(cal.year.value)).includes(i))){status(cal.datasetStatus,tr('Only completed calendar months can be saved. Remove current or future month entries.','Endast avslutade kalendermånader kan sparas. Ta bort värden för innevarande eller framtida månader.'),true);return;}
 datasetBusy=true;showDatasetList();status(cal.datasetStatus,tr('Saving…','Sparar…'));
 try{
   const r=await analysisRequest(remove?'measurement_delete':'measurement_save',{id:datasetId,revision:datasetRevision,name:cal.datasetName.value.trim(),year:Number(cal.year.value),readings:cal.inputs.map(el=>el.value===''?null:Number(el.value)),baseline:baselineValue()},c);
   if(cat().propertyId!==c.propertyId)return;datasets=r.datasets;datasetScope=c.propertyId;datasetDirty=false;datasetLoadError=false;
   chooseDataset(remove?0:r.id);status(cal.datasetStatus,remove?tr('Dataset deleted.','Mätdata borttagna.'):tr('Measurements saved to this property.','Mätvärden sparade för fastigheten.'));
 }catch(e){if(cat().propertyId===c.propertyId)status(cal.datasetStatus,e.message,true);}
 finally{datasetBusy=false;showDatasetList();if(!viewM.hidden&&cat().propertyId!==c.propertyId)loadDatasets();}
}
function measurementValid(){
 return cal.year.value!==''&&cal.year.validity.valid&&Number.isInteger(Number(cal.year.value))&&cal.inputs.every(el=>el.validity.valid)&&
  (measurementType==='heating'||(cal.base.value!==''&&cal.base.validity.valid&&Number(cal.base.value)>=0));
}
function baselineValue(){return measurementType==='heating'?null:(cal.base.value===''?null:Number(cal.base.value));}
function completeMonths(year){return Array.from({length:12},(_,i)=>i).filter(i=>EnergyWeatherCalibration.boundary(year,i+1)<=Date.now()/1000);}
function invalidateValidation(){
 if(cal?.message)status(cal.message,'');
 calState=null;sensitivity=null;weatherCache=null;request++;stopFit();
 if(cal?.output){cal.output.replaceChildren();cal.adjust.disabled=true;cal.test.disabled=true;cal.fitRun.disabled=true;}
}
function updateMeasurementType(){
 cal.baseField.hidden=measurementType==='heating';
 cal.type.value=measurementType;
}
async function runHistorical(fitting=false){
 const c=cat();if(!c.ready||!cal.m.value)return;
 if(!measurementValid()){status(cal.message,tr('Choose the measurement scope and enter valid values and baseline if needed.','Välj vad mätdata omfattar och ange giltiga värden samt eventuell baslast.'),true);cal.editor.open=true;return;}
 const year=Number(cal.year.value),reading=cal.inputs.map(i=>i.value===''?null:Number(i.value)),base=baselineValue();
 if(fitting&&(!calState||calState.kind!=='historical'||!weatherCache)){status(cal.fitStatus,tr('Run historical validation first.','Kör historisk validering först.'),true);return;}
 stopFit();const generation=fitGeneration,sig=signature(c),configId=Number(cal.m.value);
 const current=()=>generation===fitGeneration&&signature(cat())===sig&&Number(cal.m.value)===configId;
 const msg=fitting?cal.fitStatus:cal.message;
 if(!fitting){calState=null;sensitivity=null;cal.output.replaceChildren();cal.adjust.disabled=true;cal.test.disabled=true;weatherCache=null;}
 weatherBusy=true;cal.historicalRun.disabled=true;cal.run.disabled=true;cal.fitRun.disabled=true;
 status(msg,tr('Checking measurements and weather…','Kontrollerar mätvärden och väder…'));
 try{
  const plan=EnergyWeatherCalibration.target(year,reading,base,Date.now()/1000,fitting?3:1);
  const model=fitting?calState:await load(configId,c.propertyId);if(!current())return;
  let weather=fitting?weatherCache:weatherInput;
  if(!weather){
   if(!cal.weatherConsent.checked){cal.weatherOptions.open=true;throw Error(tr('Confirm private/non-commercial weather use or import an hourly weather CSV.','Bekräfta privat/icke-kommersiell väderanvändning eller importera timvis väder-CSV.'));}
   weather=await analysisRequest('weather_history',{configuration_id:configId,start:plan.start,end:plan.end,noncommercial:true},c);
   if(!current())return;
  }
  status(msg,fitting?tr('Testing heat-loss adjustments…','Provar värmeförlustjusteringar…'):tr('Simulating the selected months with historical weather…','Simulerar valda månader med historiskt väder…'));
  const worker=fitWorker=new Worker('weather-calibration-worker.js?v=0.5.32');
  const finish=()=>{worker.terminate();fitWorker=null;weatherBusy=false;if(current()){cal.historicalRun.disabled=false;cal.run.disabled=false;cal.fitRun.disabled=!(calState?.kind==='historical'&&calState.historical?.indices.length>=3);}};
  worker.onmessage=e=>{
   if(!current()){worker.terminate();return;}
   if(e.data.progress){status(msg,tr('Tested heat-loss multipliers: ','Testade värmeförlustmultiplikatorer: ')+e.data.progress);return;}
   if(e.data.error){finish();status(msg,fitError(e.data.error),true);return;}
   const r=e.data.result;
   if(!fitting){calState={...model,kind:'historical',historical:r};weatherCache=weather;cal.editor.open=false;cal.weatherOptions.open=false;drawCalibration();finish();status(msg,tr('Historical comparison complete. No model changes made.','Historisk jämförelse klar. Modellen är oförändrad.'));return;}
   finish();status(msg,tr('Preview ready. Nothing has been saved.','Förhandsvisning klar. Inget har sparats.'));
   const p=panel(tr('Proposed thermal adjustments','Förslag på termiska justeringar')),metrics=E('div','','metrics ep-analysis-metrics');
   metrics.append(metric(tr('Original mean monthly error','Ursprunglig absolut månadsavvikelse'),n(r.initial)+' kWh'),metric(tr('Trial mean monthly error','Provets absoluta månadsavvikelse'),n(r.best.mae)+' kWh'),metric(tr('Heat-loss multiplier','Värmeförlustmultiplikator'),n(r.best.factor*100,1)+' %'));
   p.append(metrics,E('p',tr('Fitted and evaluated on the same months: not independent validation. Historical schedules, baseline, COP and temperature data must be representative.','Anpassat och utvärderat på samma månader: inte oberoende validering. Historiska scheman, baslast, COP och temperaturdata måste vara representativa.'),'hint'));
   if(r.atBound||r.flat)p.append(E('p',tr('The optimum is at the search boundary or has little effect. Review the model manually; applying this result is disabled.','Optimum ligger vid sökgränsen eller ger liten effekt. Granska modellen manuellt; tillämpning är spärrad.'),'cloud-error'));
   chart(p,[{label:tr('Measured / adjusted','Uppmätt / justerat'),values:r.observed,color:'#bd7800'},{label:tr('Original','Ursprunglig'),values:r.base,color:'#64748b'},{label:tr('Trial','Prov'),values:r.best.values,color:'#16899d'}],tr('Monthly heating comparison','Månatlig värmejämförelse'));
   p.append(table([tr('Appliance','Apparat'),tr('Current heat-loss scale','Nuvarande värmeförlustskala'),tr('Proposed scale','Föreslagen skala')],r.scales.map(s=>[s.name,n(s.old,2)+' %',n(s.next,2)+' %'])));
   p.append(btn(tr('Export preview CSV','Exportera förslag CSV'),()=>download('energy-weather-fit-'+year+'.csv',[['month','measured_adjusted_kWh','weather_matched_original_kWh','weather_matched_fitted_kWh','heat_loss_multiplier'],...r.indices.map(i=>[i+1,r.observed[i],r.base[i],r.best.values[i],r.best.factor])])));
   if(!r.flat&&!r.atBound&&r.best.mae<r.initial-0.001&&r.scales.length){
    const apply=btn(tr('Apply these shared parameters','Tillämpa dessa gemensamma parametrar'),async()=>{
     if(!current())return;
     if(window.EnergyHomeWizardScope?.().dirty){status(msg,tr('Save or discard pending changes before applying calibration.','Spara eller ångra osparade ändringar före kalibrering.'),true);return;}
     if(!confirm(tr('Apply ONLY the listed heat-loss scales to every configuration in this property? Status and schedules stay unchanged. No new configuration is created.','Tillämpa ENDAST listade värmeförlustskalor i fastighetens alla konfigurationer? Status och scheman är oförändrade. Ingen ny konfiguration skapas.')))return;
     apply.disabled=true;
     try{await analysisRequest('calibration_apply',{configuration_id:configId,configuration_revision:model.revision,property_revision:c.propertyRevision,appliances_revision:model.appliances.revision,confirm_shared:true,rooms:model.snapshot.rooms,factor:r.best.factor,appliance_ids:r.scales.map(s=>s.id)},c);await window.EnergyAnalysisRefresh?.(c.configId);if(cat().propertyId===c.propertyId){invalidateValidation();status(cal.message,tr('Shared parameters updated. Run a new validation.','Gemensamma parametrar uppdaterade. Kör en ny validering.'));}}
     catch(e){if(current()){status(msg,e.message,true);apply.disabled=false;}}
    });p.append(apply);
   }
   cal.fitOut.replaceChildren(p);
  };
  worker.onerror=()=>{finish();if(current())status(msg,tr('Weather calculation failed.','Väderberäkningen misslyckades.'),true);};
  worker.postMessage({snapshot:model.snapshot,weather,plan,kind:fitting?'fit':'validate'});
 }catch(e){if(current()){weatherBusy=false;status(msg,fitError(e.message),true);cal.historicalRun.disabled=false;cal.run.disabled=false;cal.fitRun.disabled=!(calState?.kind==='historical'&&calState.historical?.indices.length>=3);}}
}
function options(el,rows,chosen,placeholder){
 el.replaceChildren(new Option(placeholder,''),...rows.map(r=>new Option(r.name,String(r.id))));if(rows.some(r=>String(r.id)===String(chosen)))el.value=String(chosen);
}
function status(el,msg,error=false){el.textContent=msg;el.classList.toggle('cloud-error',error);}
function sync(force=false){
 const c=cat();if(!c.ready){compare.run.disabled=true;cal.run.disabled=true;if(cal.fitRun){cal.fitRun.disabled=true;cal.historicalRun.disabled=true;}if(cal.datasetSave)cal.datasetSave.disabled=true;return;}
 const sig=signature(c);if(!force&&sig===chosenKey){showDatasetList();compare.run.disabled=c.configs.length<2;cal.run.disabled=!c.configs.length||weatherBusy;if(cal.fitRun)cal.historicalRun.disabled=!c.configs.length||weatherBusy;cal.fitRun.disabled=!(calState?.kind==='historical'&&calState.historical?.indices.length>=3)||weatherBusy;return;}
 if(scopeId!==c.propertyId){
   scopeId=c.propertyId;datasetScope=0;datasetLoadError=false;autoSelectDataset=false;measureYear=Number(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Europe/Stockholm'}).format(new Date()));measurementType='whole';datasets=[];datasetId=0;datasetRevision=0;datasetDirty=false;weatherInput=null;stopFit();if(cal.datasetName)cal.datasetName.value='';showDatasetList();measurement=Array(12).fill('');baseline='';selection={a:'',b:'',m:''};
   cal.inputs.forEach((v,i)=>v.value=measurement[i]);cal.base.value='';cal.year.value=measureYear;updateMeasurementType();
 }
 request++;calState=null;sensitivity=null;weatherCache=null;stopFit();compareState=null;chosenKey=sig;cal.adjust.disabled=true;cal.test.disabled=true;
 const ids=c.configs.map(x=>String(x.id)),first=ids.includes(String(c.configId))?String(c.configId):(ids[0]||'');
 selection.a=ids.includes(selection.a)?selection.a:first;
 selection.b=ids.includes(selection.b)&&selection.b!==selection.a?selection.b:(ids.find(x=>x!==selection.a)||'');
 selection.m=ids.includes(selection.m)?selection.m:first;
 const prompt=tr('Select a saved configuration','Välj sparad konfiguration');
 options(compare.a,c.configs,selection.a,prompt);options(compare.b,c.configs,selection.b,prompt);options(cal.m,c.configs,selection.m,prompt);
 compare.run.disabled=c.configs.length<2;cal.run.disabled=!c.configs.length;cal.historicalRun.disabled=!c.configs.length;cal.fitRun.disabled=true;
 compare.output.replaceChildren();cal.output.replaceChildren();
 status(compare.message,c.configs.length<2?tr('Save two configurations for this property to compare them. Use Save as new to create an alternative.','Spara två konfigurationer för fastigheten för att jämföra. Använd Spara som ny för att skapa ett alternativ.'):'');
 status(cal.message,c.configs.length? '':tr('Save a configuration to analyse it.','Spara en konfiguration för att analysera den.'));
}
async function load(id,propertyId,withModel=true){
 if(!id)throw Error(tr('Select a configuration.','Välj en konfiguration.'));
 const res=await fetch('api.php',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-CSRF-Token':token},body:JSON.stringify({action:'load',id:Number(id)})});
 const body=await res.json();if(!res.ok)throw Error(I18n.resolve(I18n.serverError(body.error||'Request failed')));
 if(Number(body.property_id)!==propertyId||body.energy?.status==='conflict'||body.appliances?.status==='conflict')throw Error(tr('Property settings changed or require conflict resolution. Reload and retry.','Fastighetsinställningarna ändrades eller kräver konflikthantering. Läs in på nytt och försök igen.'));
 validateConfiguration(body.snapshot);
 return {name:body.name,revision:body.revision,appliances:body.appliances,year:body.snapshot.tariff.year,snapshot:body.snapshot,sharedKey:JSON.stringify([body.energy?.revision,body.appliances?.revision,body.snapshot.rooms,body.snapshot.thermalDefaults,body.snapshot.weather,body.snapshot.tariff,body.snapshot.daily]),model:withModel?EnergyThermal.summarize(body.snapshot):null};
}
function warning(p,label,x){
 if(x.model.missing.length)p.append(E('p',label+': '+tr('Missing or invalid inputs — excluded from totals: ','Saknade eller ogiltiga värden – uteslutna från summeringen: ')+x.model.missing.join(', '),'cloud-error'));
 if(x.model.overlaps.length)p.append(E('p',label+': '+tr('Overlapping heating zones may double-count demand: ','Överlappande värmezoner kan dubbelräkna värmebehov: ')+x.model.overlaps.map(pair=>pair.join(' / ')).join(', '),'hint'));
}
function table(headers,rows){
 const wrap=E('div','','ep-analysis-table');const t=E('table'),h=E('thead'),r=E('tr');headers.forEach(x=>{const cell=E('th',x);cell.scope='col';r.append(cell);});h.append(r);t.append(h);const b=E('tbody');rows.forEach(row=>{const trr=E('tr');row.forEach((x,i)=>{const c=E(i?'td':'th',String(x));if(!i)c.scope='row';trr.append(c);});b.append(trr);});t.append(b);wrap.append(t);return wrap;
}
function chart(p,series,description,unit="kWh"){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 760 260');svg.setAttribute('role','img');svg.setAttribute('aria-label',description);svg.classList.add('ep-analysis-chart');
 const add=(tag,attrs,text)=>{const x=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))x.setAttribute(k,v);if(text!==undefined)x.textContent=text;svg.append(x);return x;};
 const finite=series.flatMap(x=>x.values).filter(Number.isFinite),max=Math.max(1,...finite),min=Math.min(0,...finite),x=i=>62+i*56,y=v=>225-(v-min)/(max-min)*200;
 for(let j=0;j<=4;j++){const v=min+(max-min)*j/4;add('line',{x1:53,y1:y(v),x2:750,y2:y(v),stroke:'var(--line)'});add('text',{x:47,y:y(v)+4,'text-anchor':'end',fill:'var(--muted)','font-size':11},n(v,0));}
 for(let i=0;i<12;i++){add('text',{x:x(i)+20,y:246,'text-anchor':'middle',fill:'var(--muted)','font-size':11},month(i));series.forEach((s,j)=>{if(!Number.isFinite(s.values[i]))return;const w=38/series.length,v=s.values[i],bar=add('rect',{x:x(i)+j*w,y:Math.min(y(v),y(0)),width:w-2,height:Math.max(1,Math.abs(y(v)-y(0))),rx:2,fill:s.color});const title=document.createElementNS(ns,'title');title.textContent=s.label+' · '+month(i)+': '+n(v)+' '+unit;bar.append(title);});}
 const legend=E('div','','ep-analysis-legend');series.forEach(s=>{const label=E('span'),marker=E('i');marker.style.background=s.color;label.append(marker,document.createTextNode(s.label));legend.append(label);});p.append(svg,legend);
}
function drawCompare(){
 const state=compareState;if(!state)return;
 const {a,b}=state,p=panel(tr('Annual comparison','Årsjämförelse'));p.dataset.foldDefault='open';compare.output.replaceChildren(p);
 const delta=b.model.total-a.model.total,ca=EnergyAnalysisModel.networkCosts(a.model,a.snapshot.daily),cb=EnergyAnalysisModel.networkCosts(b.model,b.snapshot.daily),hasCost=ca!==null&&cb!==null;
 const diff=(v,ref,unit,d=1)=>(v>0?'+':'')+n(v,d)+' '+unit+(ref>0?' · '+(v>0?'+':'')+n(v/ref*100,1)+' %':'');
 const energyDelta=diff(delta,a.model.total,'kWh'),costDelta=hasCost?diff(cb.total-ca.total,ca.total,'kr',0):'—';
 const metrics=E('div','','metrics ep-analysis-metrics ep-comparison-metrics');
 metrics.append(metric(tr('A · Annual energy','A · Årsförbrukning'),n(a.model.total,0)+' kWh'),metric(tr('B · Annual energy','B · Årsförbrukning'),n(b.model.total,0)+' kWh'),metric(tr('Energy difference (B − A)','Energiskillnad (B − A)'),energyDelta),metric(tr('Network cost difference (B − A)','Nätkostnadsskillnad (B − A)'),costDelta));
 p.append(metrics);warning(p,a.name,a);warning(p,b.name,b);
 p.append(E('h4',tr('Annual tariff allocation and network cost','Årets fördelning och rörliga nätkostnad')));
 const share=x=>x.model.total>0?n(x.model.high/x.model.total*100,1)+' %':'—';
 p.append(table([tr('Scenario','Scenario'),tr('High-tariff energy (kWh)','Högtariff (kWh)'),tr('Low-tariff energy (kWh)','Lågtariff (kWh)'),tr('High-tariff share','Andel högtariff'),tr('Network cost (kr)','Nätkostnad (kr)')],[[a.name,n(a.model.high),n(a.model.low),share(a),hasCost?n(ca.total,0):'—'],[b.name,n(b.model.high),n(b.model.low),share(b),hasCost?n(cb.total,0):'—']]));
 if(!hasCost)p.append(E('p',tr('Network cost is unavailable. Complete the tariff settings for the property; the energy comparison remains available.','Nätkostnad kan inte beräknas. Komplettera fastighetens tariffinställningar; energijämförelsen är fortfarande tillgänglig.'),'cloud-error'));
 p.append(E('p',tr('Model estimates for a synthetic 365-day year of active modelled electric heating using the saved property tariff calendar, network charges and VAT setting. Excludes electricity trading, energy tax, markup, fixed fees and demand charges.','Modellberäkning för ett syntetiskt år på 365 dagar, för aktiva modellerade elektriska värmekällor med fastighetens sparade tariffkalender, nätavgifter och momsinställning. Elhandel, energiskatt, påslag, fasta avgifter och effektavgifter ingår inte.'),'hint'));
 p.append(E('h4',tr('Heating consumption by month (kWh)','Värmeförbrukning per månad (kWh)')));
 chart(p,[{label:a.name,values:a.model.months,color:'#16899d'},{label:b.name,values:b.model.months,color:'#bd7800'}],tr('Monthly heating consumption comparison','Jämförelse av månatlig värmeförbrukning'));
 if(hasCost){
  p.append(E('h4',tr('Monthly network cost difference B − A (kr)','Nätkostnadsskillnad per månad B − A (kr)')));
  chart(p,[{label:tr('B − A','B − A'),values:cb.months.map((v,i)=>v-ca.months[i]),color:'#6179b7'}],tr('Monthly network cost difference','Nätkostnadsskillnad per månad'),'kr');
 }
 const headers=[tr('Month','Månad'),'A (kWh)','B (kWh)',tr('Δ kWh','Δ kWh'),...(hasCost?['A (kr)','B (kr)','Δ kr']:[])];
 const rows=a.model.months.map((v,i)=>[month(i),n(v),n(b.model.months[i]),n(b.model.months[i]-v),...(hasCost?[n(ca.months[i]),n(cb.months[i]),n(cb.months[i]-ca.months[i])]:[])]);
 rows.push([tr('Annual total','Årssumma'),n(a.model.total),n(b.model.total),n(delta),...(hasCost?[n(ca.total),n(cb.total),n(cb.total-ca.total)]:[])]);
 const monthlyTable=table(headers,rows);monthlyTable.classList.add('ep-monthly-comparison');p.append(monthlyTable);
 p.append(E('h4',tr('Heating availability','Värmekomfort')));
 p.append(table([tr('Scenario','Scenario'),tr('Enabled device-hours','Aktiva apparattimmar'),tr('Below setpoint by >0.5°C','Mer än 0,5 °C under börvärde')],[[a.name,n(a.model.enabledHours),n(a.model.unmet)],[b.name,n(b.model.enabledHours),n(b.model.unmet)]]),E('p',tr('Unmet setpoint hours are device-hours, not room comfort hours.','Underskridna börvärdestimmar är apparattimmar, inte komforttimmar per rum.'),'hint'));
 p.append(btn(tr('Export comparison CSV','Exportera jämförelse CSV'),()=>download('energy-scenario-comparison.csv',[['month','scenario_A_kWh','scenario_B_kWh','delta_B_minus_A_kWh','A_high_kWh','A_low_kWh','B_high_kWh','B_low_kWh','A_network_cost_kr','B_network_cost_kr','delta_network_cost_kr'],...a.model.months.map((v,i)=>[i+1,v.toFixed(3),b.model.months[i].toFixed(3),(b.model.months[i]-v).toFixed(3),a.model.highMonths[i].toFixed(3),a.model.lowMonths[i].toFixed(3),b.model.highMonths[i].toFixed(3),b.model.lowMonths[i].toFixed(3),hasCost?ca.months[i].toFixed(2):'',hasCost?cb.months[i].toFixed(2):'',hasCost?(cb.months[i]-ca.months[i]).toFixed(2):''])])));
}
function drawCalibration(){
 const x=calState;if(!x||!measurementValid())return;
 const year=Number(cal.year.value),completed=completeMonths(year),base=baselineValue(),historical=x.kind==='historical',model=historical?x.historical.base:x.model.months;
 const q=EnergyAnalysisModel.calibrate({model,measurement,baseline:base,year,completed}),{entered,adjusted,valid,modeled,observed,diff,mae,estimated,baselineMonths,matchedMeasured,matchedEstimated,biasPercent,wape}=q;
 const whole=base!==null,p=panel(historical?tr('Historical model validation','Historisk modellvalidering'):tr('Climate-normal comparison (diagnostic)','Jämförelse med klimatnormaler (diagnostik)'));
 p.classList.add('ep-validation-result');cal.output.replaceChildren(p);
 const source=historical?x.historical.source+' · '+n(x.historical.hours,0)+' '+tr('hourly records including warm-up · 100% required-hour coverage','timvärden inklusive uppvärmningsperiod · 100 % av nödvändiga timmar'):tr('Synthetic 365-day climate year — not historical validation.','Syntetiskt klimatår på 365 dagar — inte historisk validering.');
 p.append(E('p',x.name+' · '+year+' · '+source,'hint'));warning(p,x.name,x);
 const metrics=E('div','','metrics ep-analysis-metrics ep-validation-metrics');
 metrics.append(metric(tr('Measured','Uppmätt'),valid.length?n(matchedMeasured,0)+' kWh':'—'),metric(whole?tr('Estimated total','Beräknat totalt'):tr('Modelled heating','Modellerad värme'),valid.length?n(matchedEstimated,0)+' kWh':'—'),metric(tr('Difference (measured − estimated)','Avvikelse (uppmätt − beräknat)'),valid.length?(diff>0?'+':'')+n(diff,0)+' kWh'+(biasPercent===null?'':' · '+(biasPercent>0?'+':'')+n(biasPercent,1)+' %'):'—'),metric(tr('Comparable months','Jämförbara månader'),valid.length+' / '+completed.length));
 p.append(metrics);
 if(valid.length){const detail=E('div','','ep-validation-diagnostics');detail.append(metric(tr('Mean absolute monthly error','Absolut månadsavvikelse i snitt'),n(mae)+' kWh'),metric(tr('Total absolute error / measured','Total absolut avvikelse / uppmätt'),wape===null?'—':n(wape,1)+' %'));p.append(detail);}
 const excluded=entered.filter((v,i)=>v!==null&&!valid.includes(i)).length;
 if(excluded)p.append(E('p',excluded+' '+tr('entered month(s) excluded: incomplete calendar month, missing model or negative adjusted use.','angiven månad(er) utesluten: ej avslutad kalendermånad, saknad modell eller negativ justerad förbrukning.'),'cloud-error'));
 if(!valid.length){p.append(E('p',tr('No comparable completed months. Enter completed monthly measurements and verify the baseline.','Inga jämförbara avslutade månader. Ange mätvärden för avslutade månader och kontrollera baslasten.'),'hint'));return;}
 const plotted=a=>a.map((v,i)=>valid.includes(i)?v:null);
 const series=[{label:tr('Measured','Uppmätt'),values:plotted(entered),color:'#bd7800'},{label:whole?tr('Estimated total','Beräknat totalt'):tr('Modelled heating','Modellerad värme'),values:plotted(estimated),color:'#16899d'}];
 if(sensitivity&&x.kind==='normals')series.push({label:tr('Sensitivity trial','Känslighetsprov'),values:plotted(sensitivity.model.months.map((v,i)=>v+(baselineMonths[i]??0))),color:'#7756ad'});
 chart(p,series,tr('Comparable completed months only','Endast jämförbara avslutade månader'));
 const energyHeaders=[tr('Month','Månad'),tr('Measured kWh','Uppmätt kWh'),...(whole?[tr('Estimated baseline kWh','Uppskattad baslast kWh')]:[]),tr('Modelled heating kWh','Modellerad värme kWh'),...(whole?[tr('Estimated total kWh','Beräknat totalt kWh')]:[]),tr('Difference kWh','Avvikelse kWh'),tr('Difference %','Avvikelse %')];
 const rows=valid.map(i=>[month(i),n(entered[i]),...(whole?[n(baselineMonths[i])]:[]),n(model[i]),...(whole?[n(estimated[i])]:[]),n(entered[i]-estimated[i]),entered[i]>0?n((entered[i]-estimated[i])/entered[i]*100,1)+' %':'—']);
 rows.push([tr('Matched total','Matchad summa'),n(matchedMeasured),...(whole?[n(total(valid.map(i=>baselineMonths[i])))]:[]),n(modeled),...(whole?[n(matchedEstimated)]:[]),n(diff),biasPercent===null?'—':n(biasPercent,1)+' %']);
 p.append(table(energyHeaders,rows));
 if(whole)p.append(E('p',tr('Estimated total = modeled appliances + estimated daily baseline. The baseline must cover consumption not included in the appliance models. It is not independently measured heating use.','Beräknat totalt = modellerade apparater + uppskattad daglig baslast. Baslasten ska täcka förbrukning som inte ingår i apparatmodellerna. Återstående förbrukning är inte oberoende uppmätt värme.'),'hint'));
 p.append(E('p',tr('Positive difference means the model underestimates use. Check corresponding historical schedules, heater status, baseline, wood heating and heat-pump COP before adjusting heat loss.','Positiv avvikelse betyder att modellen underskattar förbrukningen. Kontrollera historiska scheman, apparatstatus, baslast, vedeldning och värmepumpens COP innan värmeförlust justeras.'),'hint'));
 if(sensitivity&&x.kind==='normals'){
  const trial=sensitivity.model.months,trialDiff=total(valid.map(i=>adjusted[i]-trial[i])),trialMae=total(valid.map(i=>Math.abs(adjusted[i]-trial[i])))/valid.length;
  p.append(E('h4',tr('Sensitivity trial (not saved)','Känslighetsprov (ej sparat)')),E('p',sensitivity.name+' · '+n(sensitivity.original,2)+' % → '+n(sensitivity.adjusted,2)+' %'),table([tr('Model','Modell'),tr('Annual heating kWh','Årlig värme kWh'),tr('Matched residual kWh','Avvikelse matchade kWh'),tr('Mean absolute monthly difference','Absolut månadsavvikelse i snitt')],[[tr('Original','Ursprunglig'),n(x.model.total),n(diff),n(mae)],[tr('Trial','Prov'),n(sensitivity.model.total),n(trialDiff),n(trialMae)]]));
 }
 p.append(btn(tr('Export comparison CSV','Exportera jämförelse CSV'),()=>download('energy-validation-'+year+'.csv',[['month','measured_kWh','baseline_kWh_per_day','measurement_year','modeled_heating_kWh','estimated_total_kWh','residual_kWh','residual_percent','method'],...valid.map(i=>[i+1,entered[i],base??'',year,model[i].toFixed(3),estimated[i].toFixed(3),(entered[i]-estimated[i]).toFixed(3),entered[i]>0?((entered[i]-estimated[i])/entered[i]*100).toFixed(3):'',historical?'historical_weather':'climate_normals'])])));
}
async function run(kind){
 const c=cat(),sig=signature(c),id=++request;if(!c.ready)return;
 const ctrl=kind==='comparison'?compare:cal;if(kind==='calibration'&&!measurementValid()){status(cal.message,tr('Correct the measurement year, baseline or monthly values.','Korrigera mätår, baslast eller månadsvärden.'),true);return;}status(ctrl.message,tr('Calculating saved configurations…','Beräknar sparade konfigurationer…'));ctrl.run.disabled=true;
 if(kind==='comparison'){compareState=null;compare.output.replaceChildren();}else{calState=null;sensitivity=null;weatherCache=null;stopFit();cal.run.disabled=true;cal.historicalRun.disabled=true;cal.adjust.disabled=true;cal.test.disabled=true;cal.output.replaceChildren();}
 try{
  if(kind==='comparison'){
   if(!compare.a.value||!compare.b.value||compare.a.value===compare.b.value)throw Error(tr('Choose two different configurations.','Välj två olika konfigurationer.'));
   const [a,b]=await Promise.all([load(compare.a.value,c.propertyId),load(compare.b.value,c.propertyId)]);
   if(id!==request||sig!==signature(cat()))return;if(a.sharedKey!==b.sharedKey)throw Error(tr('Shared property inputs changed during comparison. Reload and retry.','Gemensamma fastighetsvärden ändrades under jämförelsen. Läs in på nytt och försök igen.'));compareState={a,b};drawCompare();
  }else{
   const x=await load(cal.m.value,c.propertyId);if(id!==request||sig!==signature(cat()))return;calState={...x,kind:'normals'};const items=x.snapshot.data.map((r,i)=>({r,i})).filter(({r})=>EnergyThermal.isThermal(r)&&r.status==='active'&&!EnergyThermal.scheduleOff(r)&&['pump','resistance','floor'].includes(r.method)&&Number.isFinite(Number(r.scale))&&r.scale!==''&&Number(r.scale)>0&&EnergyThermal.ready(r,{rooms:x.snapshot.rooms||[],thermalDefaults:x.snapshot.thermalDefaults,weather:x.snapshot.weather,tariff:x.snapshot.tariff}));cal.adjust.replaceChildren(new Option(tr('Select appliance','Välj apparat'),''),...items.map(({r,i})=>new Option(r.name,String(i))));cal.adjust.disabled=!items.length;cal.test.disabled=!items.length;drawCalibration();
  }
  status(ctrl.message,tr('Saved configurations analysed. No model changes made.','Sparade konfigurationer analyserade. Modellen är oförändrad.'));
 }catch(e){if(id===request)status(ctrl.message,e.message,true);}
 finally{if(id===request){ctrl.run.disabled=false;if(kind==='calibration')cal.historicalRun.disabled=false;}}
}
function parseMeasurements(text){try{return EnergyAnalysisModel.parseMonthlyCSV(text);}catch(e){const messages={
 rows:tr('Expected a header and 1–12 month rows.','Förväntar rubrik och 1–12 månadsrader.'),
 header:tr('Use month;kwh (month 1–12) or an exported calibration CSV.','Använd month;kwh (månad 1–12) eller exporterad kalibrerings-CSV.'),
 value:tr('Invalid, duplicate or negative monthly value.','Ogiltigt, duplicerat eller negativt månadsvärde.'),
 baseline:tr('Invalid baseline.','Ogiltig baslast.'),
 'conflicting-baseline':tr('Conflicting baseline values.','Motstridiga baslastvärden.'),
 year:tr('Invalid measurement year.','Ogiltigt mätår.')
 };throw Error(messages[e.message]||tr('Invalid monthly CSV.','Ogiltig månads-CSV.'));}}
function build(){
 const previousDatasetName=cal?.datasetName?.value||'';
 viewC.querySelector('.ep-analysis-root')?.remove();viewM.querySelector('.ep-analysis-root')?.remove();
 const cRoot=E('div','','ep-analysis-root'),mRoot=E('div','','ep-analysis-root');viewC.append(cRoot);viewM.append(mRoot);
 const c=panel(tr('Compare two saved configurations','Jämför två sparade konfigurationer')),m=panel(tr('Model validation','Modellvalidering'));c.dataset.foldDefault='open';cRoot.append(c);mRoot.append(m);
 c.append(E('p',tr('Uses saved configurations for the current property and its shared current settings. The editor is not changed.','Använder sparade konfigurationer för vald fastighet och dess gemensamma aktuella inställningar. Redigeraren ändras inte.'),'hint'));
 const a=select(),b=select(),fields=E('div','','fields ep-compare-fields');
 a.dataset.helpTopic=b.dataset.helpTopic='comparison-scenarios';
 fields.append(fld(tr('A — reference','A – referens'),a),fld(tr('B — alternative','B – alternativ'),b));
 c.append(fields);const cRun=btn(tr('Compare','Jämför'),()=>run('comparison')),cMsg=E('p','','hint');cMsg.setAttribute('role','status');cRun.className='ep-primary';const cActions=E('div','','ep-compare-actions');cActions.append(cRun,cMsg);c.append(cActions);const cOut=E('div');cRoot.append(cOut);
 compare={a,b,run:cRun,message:cMsg,output:cOut};
 a.onchange=()=>{selection.a=a.value;request++;compareState=null;cOut.replaceChildren();cRun.disabled=false;};b.onchange=()=>{selection.b=b.value;request++;compareState=null;cOut.replaceChildren();cRun.disabled=false;};
 // Primary workflow: select saved historical evidence and model, then validate.
 m.classList.add('ep-validation-setup');
 const ms=select(),datasetSelect=select(),mOut=E('div','','ep-validation-output'),mMsg=E('p','','hint');mMsg.setAttribute('role','status');
 const mf=E('div','','fields ep-validation-selectors');
 ms.dataset.helpTopic='comparison-scenarios';datasetSelect.dataset.helpTopic='comparison-data';
 mf.append(fld(tr('Saved configuration','Sparad konfiguration'),ms),fld(tr('Measurement dataset','Mätdata'),datasetSelect));m.append(mf);
 const year=input(String(measureYear),'1900','1'),base=input(baseline,'0','any'),type=select();year.max='2200';
 type.append(new Option(tr('Whole property electricity','Hela fastighetens elförbrukning'),'whole'),new Option(tr('Modelled heating only','Endast modellerad elvärme'),'heating'));type.value=measurementType;
 const editor=E('details','','ep-validation-details');editor.append(E('summary',tr('Manage measurements','Hantera mätdata')));
 const datasetName=E('input');datasetName.maxLength=160;datasetName.value=previousDatasetName||datasets.find(x=>x.id===datasetId)?.name||'';datasetName.placeholder=tr('e.g. Electricity 2025','t.ex. Elförbrukning 2025');
 for(const input of [datasetName,year,base,type])input.dataset.helpTopic='comparison-data';
 const dsFields=E('div','','fields ep-validation-data-fields'),baseField=fld(tr('Estimated baseline, kWh/day','Uppskattad baslast, kWh/dygn'),base);
 dsFields.append(fld(tr('Dataset name','Namn på mätdata'),datasetName),fld(tr('Measurement year','Mätår'),year),fld(tr('Measurement scope','Mätdata avser'),type),baseField);
 editor.append(dsFields,E('p',tr('For whole-property data, enter an estimate for electricity not covered by the appliance models. Enter only completed calendar months; leave missing values blank. Use monthly bill or meter totals, not average power.','För helhusdata, uppskatta elförbrukning som inte ingår i apparatmodellerna. Ange endast avslutade kalendermånader; lämna saknade värden tomma. Använd månadens mätar- eller fakturavärde, inte medeleffekt.'),'hint'));
 const months=E('div','','ep-analysis-months'),inputs=measurement.map((v,i)=>{const x=input(v,'0','any');months.append(fld(month(i)+' (kWh)',x));x.oninput=editData;return x;});editor.append(months);
 const file=E('input');file.type='file';file.accept='.csv,text/csv';file.dataset.helpTopic='comparison-data';
 const datasetSave=btn(tr('Save dataset','Spara mätdata'),()=>saveDataset()),datasetDelete=btn(tr('Delete dataset','Ta bort mätdata'),()=>saveDataset(true)),datasetStatus=E('p','','hint');datasetStatus.setAttribute('role','status');
 datasetSave.className='ep-primary';
 const dsButtons=E('div','','ep-action-row');const datasetRetry=btn(tr('Retry loading datasets','Försök läsa in mätdata igen'),loadDatasets);datasetRetry.hidden=true;dsButtons.append(datasetSave,datasetDelete,datasetRetry);
 const transfer=E('div','','toolbar ep-validation-transfer');transfer.append(fld(tr('Import monthly CSV','Importera månads-CSV'),file),btn(tr('Export input CSV','Exportera indata CSV'),()=>download('energy-validation-input-'+measureYear+'.csv',[['month','measured_kWh','baseline_kWh_per_day','measurement_year'],...measurement.map((v,i)=>[i+1,v,measurementType==='whole'?baseline:'',measureYear])])));
 editor.append(dsButtons,transfer,datasetStatus);editor.open=false;
 const weatherOptions=E('details','','ep-validation-details');weatherOptions.append(E('summary',tr('Historical weather source','Historisk väderkälla')));
 const weatherConsent=E('input');weatherConsent.type='checkbox';weatherConsent.checked=weatherPermission;
 const consentLabel=E('label','','ep-check');consentLabel.append(weatherConsent,E('span',tr('Use Open-Meteo historical data for private/non-commercial use. Property coordinates or postcode are sent for weather lookup.','Använd Open-Meteos historiska data för privat/icke-kommersiellt bruk. Fastighetens koordinater eller postnummer skickas för väderuppslag.')));
 const weatherFile=E('input');weatherFile.type='file';weatherFile.accept='.csv,text/csv';weatherFile.dataset.helpTopic='comparison-weather';
 const weatherFileStatus=E('p',weatherInput?tr('Hourly weather CSV loaded.','Timvis väder-CSV inläst.'):'','hint');
 weatherFile.onchange=async()=>{try{invalidateValidation();const f=weatherFile.files[0];if(!f){weatherInput=null;weatherFileStatus.textContent='';return;}if(f.size>1500000)throw Error(tr('Weather file too large.','Väderfilen är för stor.'));const property=scopeId,parsed=EnergyWeatherCalibration.csv(await f.text());if(property!==scopeId)return;weatherInput=parsed;weatherFileStatus.textContent=tr('Hourly weather records: ','Timvisa vädervärden: ')+parsed.times.length;}catch(e){weatherInput=null;weatherFileStatus.textContent=e.message;}};
 weatherConsent.onchange=()=>{weatherPermission=weatherConsent.checked;invalidateValidation();};
 weatherOptions.open=false;weatherOptions.append(consentLabel,fld(tr('Or import hourly weather CSV (timestamp_utc;temperature_c)','Eller importera timvis väder-CSV (timestamp_utc;temperature_c)'),weatherFile),weatherFileStatus);
 const historicalRun=btn(tr('Validate with historical weather','Validera med historiskt väder'),()=>runHistorical()),mRun=btn(tr('Compare with climate normals','Jämför med klimatnormaler'),()=>run('calibration'));historicalRun.className='ep-primary';
 const action=E('div','','ep-validation-actions');action.append(historicalRun,mRun);m.append(action,mMsg,editor,weatherOptions);mRoot.append(mOut);
 // Advanced tools are subordinate to the comparison. No changes without an explicit confirmation.
 const advanced=E('details','','panel ep-analysis-panel ep-validation-advanced');advanced.append(E('summary',tr('Advanced calibration and sensitivity','Avancerad modellkalibrering och känslighet')));
 const fitRun=btn(tr('Preview automatic calibration','Förhandsvisa automatisk kalibrering'),()=>runHistorical(true)),fitStatus=E('p','','hint'),fitOut=E('div');fitStatus.setAttribute('role','status');
 advanced.append(E('p',tr('Validate at least three completed months against historical weather before testing common heat-loss scaling (50–150%). Only participating heaters are proposed; nothing changes until you explicitly apply the preview.','Validera minst tre avslutade månader mot historiskt väder innan gemensam värmeförlustskalning (50–150 %) provas. Endast deltagande värmekällor föreslås; inget ändras förrän du uttryckligen tillämpar förslaget.'),'hint'),fitRun,fitStatus,fitOut);
 const adjust=select(),factor=input('100','1','1'),test=btn(tr('Run sensitivity trial','Kör känslighetsprov'),()=>{
   if(!calState||calState.kind!=='normals'||adjust.value===''){status(mMsg,tr('Compare with climate normals and select an appliance.','Jämför med klimatnormaler och välj en apparat.'),true);return;}
   const f=Number(factor.value);if(!factor.value||!factor.validity.valid||!Number.isFinite(f)||f<1||f>300){status(mMsg,tr('Choose an adjustment between 1 and 300%.','Välj en justering mellan 1 och 300 %.'),true);return;}
   const s=structuredClone(calState.snapshot),r=s.data[Number(adjust.value)],old=Number(r.scale);r.scale=old*f/100;
   sensitivity={name:r.name,original:old,adjusted:r.scale,model:EnergyThermal.summarize(s)};drawCalibration();status(mMsg,tr('Trial completed. Saved configuration unchanged.','Prov genomfört. Sparad konfiguration oförändrad.'));
 });
 factor.max='300';adjust.disabled=true;test.disabled=true;adjust.append(new Option(tr('Compare climate normals first','Jämför klimatnormaler först'),''));
 const sens=E('section','','ep-validation-sensitivity');sens.append(E('h4',tr('Manual sensitivity — climate normals','Manuellt känslighetsprov — klimatnormaler')),E('p',tr('Relative multiplier on one heater’s existing heat-loss scale. 100% is unchanged. Read-only.','Relativ multiplikator för en värmekällas befintliga värmeförlustskala. 100 % är oförändrat. Ändrar inga sparade data.'),'hint'));
 const sensFields=E('div','','fields ep-validation-data-fields');sensFields.append(fld(tr('Appliance','Apparat'),adjust),fld(tr('Multiplier of existing scale (%)','Multiplikator av befintlig skala (%)'),factor),test);sens.append(sensFields);advanced.append(sens);mRoot.append(advanced);
 cal={m:ms,year,base,baseField,type,editor,inputs,run:mRun,historicalRun,message:mMsg,output:mOut,adjust,factor,test,datasetName,datasetSelect,datasetSave,datasetDelete,datasetRetry,datasetStatus,weatherConsent,weatherOptions,fitRun,fitStatus,fitOut};
 updateMeasurementType();showDatasetList();
 datasetName.oninput=()=>{datasetDirty=true;status(datasetStatus,tr('Unsaved measurement changes','Osparade mätvärden'));};
 datasetSelect.onchange=()=>{if(datasetDirty&&!confirm(tr('Discard unsaved measurement edits?','Kasta osparade mätvärden?'))){datasetSelect.value=datasetId?String(datasetId):'';return;}chooseDataset(Number(datasetSelect.value));};
 ms.onchange=()=>{selection.m=ms.value;invalidateValidation();};
 type.onchange=()=>{measurementType=type.value;updateMeasurementType();editData();};
 base.oninput=()=>{baseline=base.value;editData();};year.onchange=()=>{if(year.value!==''&&year.validity.valid&&Number.isInteger(Number(year.value)))measureYear=Number(year.value);editData();};
 inputs.forEach((v,i)=>v.oninput=()=>{measurement[i]=v.value;editData();});
 file.onchange=async()=>{try{const selected=file.files[0];if(!selected)return;if(selected.size>100000)throw Error(tr('Monthly CSV is too large.','Månads-CSV är för stor.'));const pid=scopeId;const parsed=parseMeasurements(await selected.text());if(pid!==scopeId)return;measurement=parsed.next;inputs.forEach((el,i)=>el.value=measurement[i]);if(parsed.savedBase!==null){base.value=baseline=parsed.savedBase;measurementType=parsed.savedBase===''?'heating':'whole';updateMeasurementType();}if(parsed.savedYear!==null)year.value=measureYear=parsed.savedYear;editData();status(mMsg,tr('Monthly readings loaded.','Månadsdata inlästa.'));}catch(e){status(mMsg,e.message,true);}finally{file.value='';}};
 sync(true);
}
build();window.EnergyAnalysis={activate:id=>{sync();if(id==='calibration')loadDatasets();}};
new MutationObserver(()=>{if(!viewC.hidden||!viewM.hidden){sync();if(!viewM.hidden&&datasetScope!==cat().propertyId)loadDatasets();}}).observe(document.getElementById('cloudActive'),{childList:true,subtree:true,characterData:true});
I18n.onChange(()=>{stopFit();build();});
})();
