/* Daily Dashboard: reuse the planner's existing thermal solver. */
(()=>{'use strict';
function highAt(day,h){const m=Number(day.slice(5,7))-1,wd=new Date(day+'T12:00:00Z').getUTCDay();const ex=new Set(tariff.exclusions.split(/[\s,;]+/).filter(Boolean));return !!tariff.months[m]&&!!tariff.weekdays[wd]&&!ex.has(day.slice(5))&&highTariffWindow(h);}
function tariffFraction(day,h){return [0.125,.375,.625,.875].filter(x=>highAt(day,h+x)).length/4;}
function sourceSeries(){
 const counts=new Map();return data.map(r=>{const name=r.name,ordinal=(counts.get(name)||0)+1;counts.set(name,ordinal);const key=JSON.stringify([name,ordinal]);let hash=2166136261;for(let i=0;i<key.length;i++)hash=Math.imul(hash^key.charCodeAt(i),16777619);const u=hash>>>0;return {r,name,key,ordinal,color:`hsl(${u%360}, ${[65,78,53][Math.floor(u/360)%3]}%, ${[48,60,39][Math.floor(u/1080)%3]}%)`};}).filter(x=>ready(x.r));
}
function estimate(rows,warmupWeather=null){
 const series=sourceSeries(),active=series.map(x=>x.r),missing=data.filter(r=>EnergyThermal.hasModel(r)&&r.status==='active'&&!ready(r)&&!EnergyThermal.isWood(r)).map(r=>r.name);
 if(!Array.isArray(rows)||rows.length>745)return {hours:[],active:[],series:[],missing};
 const warmup={knownHours:0,syntheticHours:0};
 const state=active.map(r=>EnergyThermal.isElectric(r)?{r,electric:true}:EnergyThermal.scheduleOff(r)?{r,off:true}:{r,T:backgroundMode(r)==='fixed'?num(r.backgroundTemp):18,H:num(thermalValues(r).loss)*num(r.scale)/100,C:Math.max(.001,num(thermalValues(r).mass))});
 function advance(day,h,t,parts=null){let total=0;const m=Number(day.slice(5,7))-1,wd=new Date(day+'T12:00:00Z').getUTCDay();for(const [i,q] of state.entries()){const r=q.r;if(q.off){const e=EnergyThermal.thermalSlotEnergy(r,0);total+=e;if(parts)parts[i]+=e;continue;}if(q.electric){const e=EnergyThermal.electricalSlot(r,new Date(day+'T00:00:00Z'),h);total+=e;if(parts)parts[i]+=e;continue;}const p=periodAt(r,wd,h),z=step(q.T,backgroundSink(r,t),q.H,q.C,[{on:!!p&&!!r.months[m],target:p?p.temp:0,cap:cap(r,t),cop:copAt(r,t)}]);q.T=z.T;const e=EnergyThermal.thermalSlotEnergy(r,z.used[0]);total+=e;if(parts)parts[i]+=e;}return total;}
 const synthetic=(day,h)=>outTemp(Number(day.slice(5,7))-1,Number(day.slice(8))-1,h);
 if(rows.length){const first=new Date(rows[0].day+'T00:00:00Z');for(let d=14;d>0;d--){
  const day=new Date(first.getTime()-d*86400000).toISOString().slice(0,10);
  const base=Date.parse(day+'T00:00:00Z')/1000,formatter=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
  for(let ts=base-3*3600;ts<base+25*3600;ts+=3600){
   const parts=Object.fromEntries(formatter.formatToParts(new Date(ts*1000)).map(p=>[p.type,p.value]));
   if(parts.year+'-'+parts.month+'-'+parts.day!==day)continue;const hour=Number(parts.hour);
   const key=day+'T'+parts.hour,t=warmupWeather?.utc?.get(ts)??(typeof warmupWeather?.get==='function'?warmupWeather.get(key):undefined),known=Number.isFinite(t);
   if(known)warmup.knownHours++;else warmup.syntheticHours++;
   for(let k=0;k<4;k++){const h=hour+(k+.5)/4;advance(day,h,known?t:synthetic(day,h));}
  }
 }}
 const hours=rows.map(row=>{const m=Number(row.day.slice(5,7))-1;const independent=q=>q.off||q.electric||EnergyThermal.standbyPower(q.r)>0&&!q.r.months[m];const allOff=state.length>0&&state.every(independent);let high=0,low=0;const highs=state.map(()=>0),lows=state.map(()=>0),known=typeof row.temp==='number'&&Number.isFinite(row.temp);for(let k=0;k<4;k++){const h=row.hour+(k+.5)/4,peak=highAt(row.day,h),e=advance(row.day,h,known?row.temp:synthetic(row.day,h),peak?highs:lows);if(peak)high+=e;else low+=e;}return {high:known||allOff?high:null,low:known||allOff?low:null,total:known||allOff?high+low:null,parts:series.map((_,i)=>({high:known||independent(state[i])?highs[i]:null,low:known||independent(state[i])?lows[i]:null,total:known||independent(state[i])?highs[i]+lows[i]:null}))};});
 return {hours,active:active.map(r=>r.name),series:series.map(({r,...s})=>s),missing,warmup};}

function context(){return {propertyId:window.EnergyHomeWizardScope?.()?.property_id||0,settings:structuredClone(dailySettings),tariff:structuredClone(tariff),dark:document.body.classList.contains('dark'),name:I18n.rawText($('cloudActive')),visible:!$('view-daily')?.hidden,active:data.filter(ready).map(r=>r.name)};}
function refresh(){const f=$('dailyFrame');if(f&&f.hasAttribute('src'))try{f.contentWindow.dailySync?.(context());}catch(e){console.warn('Daily Dashboard refresh:',e.message);}}
async function externalData(url){
 const csrf=document.querySelector('meta[name="csrf-token"]').content;
 const options={method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({action:'external_data',url}),cache:'no-store'};
 if(typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function')options.signal=AbortSignal.timeout(20000);
 const response=await fetch('api.php',options);
 const payload=await response.json();
 if(!response.ok)throw Error(I18n.serverError(payload.error)||'External data unavailable.');
 return payload.data;
}
async function hourlyHistory(property_id,start,end){
 const csrf=document.querySelector('meta[name="csrf-token"]').content;
 const response=await fetch('api.php',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({action:'hw_hourly',property_id,start,end}),cache:'no-store'});
 const payload=await response.json();if(!response.ok)throw Error(I18n.serverError(payload.error)||'Hourly history unavailable.');return payload;
}
window.EnergyDaily={context,estimate,tariffFraction,refresh,externalData,hourlyHistory,openProperties:()=>document.querySelector('[data-view-target="properties"]')?.click()};
I18n.onChange(lang=>{const f=$('dailyFrame');if(f&&f.hasAttribute('src'))try{f.contentWindow.I18n?.apply(lang);}catch(e){console.warn(e);}});
new MutationObserver(refresh).observe(document.body,{attributes:true,attributeFilter:['class']});
// Account status is set after configuration application, including its name.
new MutationObserver(refresh).observe($('cloudActive'),{childList:true,characterData:true,subtree:true});
})();
