/* Pure thermal engine. v0.2.2 equations and fixed 365-day synthetic weather retained.
 * No document, globals, network, persistence or account dependencies.
 * Annual results are appliance-model estimates, not measured energy. */
(function(root,factory){const engine=factory();if(typeof module==='object'&&module.exports)module.exports=engine;else root.EnergyThermal=engine;})(typeof globalThis==='object'?globalThis:this,()=>{
'use strict';
const D=Object.freeze([31,28,31,30,31,30,31,31,30,31,30,31]),dt=.25;
const num=v=>Number(v)||0,clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),zeros=()=>Array(12).fill(0);
const valid=(r,keys)=>keys.every(k=>r[k]!==''&&r[k]!==null&&Number.isFinite(Number(r[k])));
const THERMAL_OPTIONS={"insulation": ["poor", "normal", "good", "verygood"], "construction": ["light", "medium", "heavy"], "exposure": ["low", "normal", "high"], "ventilation": ["natural", "f", "ft", "fx", "ftx", "hybrid", "mixed", "unknown", "mechanical"]};
const THERMAL_DEFAULTS={insulation:'normal',construction:'medium',exposure:'normal',ventilation:'natural',airChanges:.5,heatRecovery:70};
function roomMembers(r,rooms){if(!r)return [];if(!r.members?.length)return [r];return r.members.map(id=>rooms.find(q=>q.id===id)).filter(Boolean);}
function zoneGeometry(r,rooms){const rs=roomMembers(r,rooms);if(!rs.length||(r.members?.length&&rs.length!==r.members.length)||rs.some(x=>x.members?.length||![x.length,x.width,x.height].every(v=>Number.isFinite(v)&&v>0)))return null;return {area:rs.reduce((s,x)=>s+x.length*x.width,0),volume:rs.reduce((s,x)=>s+x.length*x.width*x.height,0)};}
function zoneThermal(r,rooms,thermalDefaults){const g=zoneGeometry(r,rooms);if(!g)return null;let loss=0,mass=0;for(const x of roomMembers(r,rooms)){const a=x.length*x.width,v=a*x.height;const k=Object.fromEntries(Object.keys(THERMAL_OPTIONS).map(k=>[k,THERMAL_OPTIONS[k].includes(x.thermal?.[k])?x.thermal[k]:thermalDefaults[k]]));const envelope={poor:1.25,normal:.70,good:.45,verygood:.25}[k.insulation],exposure={low:.5,normal:1,high:1.5}[k.exposure],capacity={light:25,medium:50,heavy:100}[k.construction],ach=Number.isFinite(x.airChanges)?x.airChanges:(Number.isFinite(thermalDefaults.airChanges)?thermalDefaults.airChanges:.5),recovery=k.ventilation==='ftx'?(Number.isFinite(thermalDefaults.heatRecovery)?thermalDefaults.heatRecovery:70)/100:0;loss+=a*envelope*exposure+.33*v*ach*(1-recovery);mass+=a*capacity/1000;}return {...g,loss,mass};}
function effectiveThermal(r,roomCatalogue,thermalDefaults){if(r.thermalMode!=='room')return {loss:r.loss,mass:r.mass};if(!['pump','resistance'].includes(r.method))return null;return zoneThermal(roomCatalogue.find(q=>q.id===r.roomId),roomCatalogue,thermalDefaults);}
function thermalValues(r,roomCatalogue,thermalDefaults){return effectiveThermal(r,roomCatalogue,thermalDefaults)||{loss:null,mass:null};}
const periodMatches=(p,wd,h)=>p.end>p.start?p.days.includes(wd)&&h>=p.start&&h<p.end:(p.days.includes(wd)&&h>=p.start)||(p.days.includes((wd+6)%7)&&h<p.end);
const periodAt=(r,wd,h)=>{let hit=r.scheduleBackground?.enabled?r.scheduleBackground:null;if(r.periodsEnabled!==false)for(const p of r.periods||[]){if(periodMatches(p,wd,h))hit=p;}return hit;};
const validTemp=t=>Number.isFinite(t)&&t>=-30&&t<=60;
// An explicitly off background and disabled/empty overrides mean zero operation.
const scheduleOff=r=>isElectric(r)?(modelKind(r)==='fixed'?!fixedSchedule(r).continuous&&!electricalPeriods(r).length:!electricalPeriods(r).length):Array.isArray(r.periods)&&r.scheduleBackground?.enabled===false&&(r.periodsEnabled===false||(r.periodsEnabled===true&&r.periods.length===0));
const scheduleValid=r=>isElectric(r)?electricalScheduleValid(r):Array.isArray(r.periods)&&(scheduleOff(r)||((!r.scheduleBackground?.enabled||validTemp(r.scheduleBackground.temp))&&(r.scheduleBackground?.enabled||(r.periodsEnabled!==false&&r.periods.length>0))&&(r.periodsEnabled===false||r.periods.every(p=>Number.isFinite(p.start)&&Number.isFinite(p.end)&&p.start>=0&&p.start<24&&p.end>=0&&p.end<=24&&p.end!==p.start&&validTemp(p.temp)&&Array.isArray(p.days)&&p.days.length>0&&p.days.every(d=>Number.isInteger(d)&&d>=0&&d<=6)))));
function copAt(r,t){if(r.method!=='pump')return 1;let q=clamp((t+15)/5,0,6),i=Math.min(5,Math.floor(q));return Math.max(.1,num(r.cop[i])+(num(r.cop[i+1])-num(r.cop[i]))*(q-i))}
const highTariffWindow=(tariff,h)=>{const a=toHour(tariff.start),b=toHour(tariff.end);return a<b?h>=a&&h<b:a>b?h>=a||h<b:false};
function outTemp(weather,m,d,h){return num(weather.temps[m])+num(weather.daily)*Math.sin(2*Math.PI*(d+.5)/D[m])+num(weather.diurnal[m])*Math.cos(2*Math.PI*(h-15)/24)}
function step(T,sink,H,C,loads){let a=H>0?Math.exp(-H/1000*dt/C):1,b=H>0?(1-a)/(H/1000):dt/C,free=sink+(T-sink)*a;let heat=0,used=[];for(const l of loads){let q=l.on?clamp((l.target-free-b*heat)/b,0,l.cap):0;heat+=q;used.push(q/l.cop*dt)}return {T:free+b*heat,used}}
function cap(r,t){return Math.max(0,num(r.power)/1000*clamp(num(r.duty),0,100)/100)*copAt(r,t)}
const backgroundMode=r=>r.backgroundMode||'outdoor';
function backgroundSink(r,t){return backgroundMode(r)==='fixed'?num(r.backgroundTemp):(r.method==='floor'?(num(r.exposure)*t+(1-num(r.exposure))*num(r.ambient)):t)+num(r.gain);}
const calendarDay=(tariff,m,d)=>new Date(Date.UTC(tariff.year,m,d+1)).getUTCDay();
const toHour=s=>{const [h,m]=s.split(':').map(Number);return h+m/60};
function tariffDays(tariff){const excluded=new Set(tariff.exclusions.split(/[\s,;]+/).filter(Boolean));return D.map((n,m)=>Array.from({length:n},(_,d)=>{const key=String(m+1).padStart(2,'0')+'-'+String(d+1).padStart(2,'0');return tariff.months[m]&&tariff.weekdays[calendarDay(tariff,m,d)]&&!excluded.has(key);}));}
function simSingle(r,context,scenario=null){if(isElectric(r))return electricalSim(r,context,scenario);let a=zeros(),highMonths=zeros(),daily=[],weekdaySlots=scenario?null:Array.from({length:7},()=>({count:0,slots:Array(96).fill(0)})),high=0,T=backgroundMode(r)==='fixed'?num(r.backgroundTemp):18,day=0,unmet=0,enabledHours=0;const {rooms,thermalDefaults,weather,tariff}=context, highDays=tariffDays(tariff);const off=scheduleOff(r),th=off?{loss:0,mass:1}:thermalValues(r,rooms,thermalDefaults),H=num(th.loss)*num(r.scale)/100,C=Math.max(.001,num(th.mass));for(let m=scenario?scenario.month:0;m<(scenario?scenario.month+1:12);m++){for(let d=0;d<(scenario?28:D[m]);d++,day++){let dayEnergy=0;const wd=calendarDay(tariff,m,d),slotRow=!scenario&&(r.months[m]||standbyPower(r)>0)?weekdaySlots[wd]:null;if(slotRow)slotRow.count++;if(off&&!standbyPower(r)){daily.push({m,v:0});continue;}for(let k=0;k<96;k++){let h=(k+.5)*dt,t=scenario?scenario.temp:outTemp(weather,m,d,h),sink=backgroundSink(r,t),period=periodAt(r,calendarDay(tariff,m,d),h),on=!!period&&(!!scenario||r.months[m]),target=period?period.temp:0;let z=off?{T,used:[0]}:step(T,sink,H,C,[{on,target,cap:cap(r,t),cop:copAt(r,t)}]);T=z.T;const e=thermalSlotEnergy(r,z.used[0]);if(!scenario||d>=21)a[m]+=e;dayEnergy+=e;if(slotRow)slotRow.slots[k]+=e;if(!scenario&&highDays[m]?.[d]&&highTariffWindow(tariff,h)){high+=e;highMonths[m]+=e;}if(on&&!off){enabledHours+=dt;if(T<target-.5)unmet+=dt}}daily.push({m,v:dayEnergy});}}return {a,unmet,enabledHours,daily,high,highMonths,weekdaySlots}}

const modelKind=r=>r.modelKind||'thermal';
const isThermal=r=>modelKind(r)==='thermal';
const isElectric=r=>['fixed','cycle'].includes(modelKind(r));
const isWood=r=>isThermal(r)&&r.method==='wood';
const supportsStandby=r=>modelKind(r)==='cycle'||isThermal(r)&&!isWood(r);
const standbyValid=r=>!supportsStandby(r)||r.standbyWatts===undefined||r.standbyWatts===''||validNumber(r.standbyWatts,0,10000000);
const standbyPower=r=>supportsStandby(r)&&standbyValid(r)?num(r.standbyWatts):0;
// Thermal demand is averaged over 15-minute slots, not compressor duty.
// A wholly idle slot draws standby; heating energy already represents electrical input.
const thermalSlotEnergy=(r,heatingKwh)=>heatingKwh>0?heatingKwh:standbyPower(r)/1000*dt;
const fixedSchedule=r=>r.fixedSchedule||{continuous:false,periods:[]};
const cycleSchedule=r=>r.cycleSchedule||{periods:[]};
const electricalPeriods=r=>modelKind(r)==='fixed'?fixedSchedule(r).periods:cycleSchedule(r).periods;
const validNumber=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const validDays=d=>Array.isArray(d)&&d.length>0&&d.length<=7&&new Set(d).size===d.length&&d.every(x=>Number.isInteger(x)&&x>=0&&x<=6);
const validStart=v=>validNumber(v,0,23.75)&&Number.isInteger(v*4);
function electricalScheduleValid(r){
 const fixed=modelKind(r)==='fixed',s=fixed?fixedSchedule(r):cycleSchedule(r),ps=s.periods;
 if(!Array.isArray(ps)||ps.length>200||fixed&&typeof s.continuous!=='boolean')return false;
 if(ps.some(p=>!p||!validStart(p.start)||!validDays(p.days)||fixed&&(!validNumber(p.end,0,24)||!Number.isInteger(p.end*4)||p.end===p.start||!validNumber(p.watts,0,10000000))))return false;
 // For cycles, reject overlapping starts even across midnight or week boundaries.
 if(!fixed&&ps.length){
  if(!validNumber(r.cycleMinutes,1,1440)||!Number.isInteger(r.cycleMinutes))return false;
  const starts=ps.flatMap(p=>p.days.map(d=>d*1440+p.start*60)).sort((a,b)=>a-b);
  if(starts.some((x,i)=>(i+1<starts.length?starts[i+1]:starts[0]+10080)-x<r.cycleMinutes))return false;
 }
 // Reject overlapping fixed overrides (continuous background is not an override).
 if(fixed)for(let wd=0;wd<7;wd++)for(let k=0;k<96;k++)if(ps.filter(p=>periodMatches(p,wd,(k+.5)*.25)).length>1)return false;
 return true;
}
function electricalReady(r){
 if(!electricalScheduleValid(r)||!standbyValid(r))return false;
 if(modelKind(r)==='fixed')return !fixedSchedule(r).continuous||validNumber(r.operatingWatts,0,10000000);
 return !electricalPeriods(r).length||validNumber(r.cycleKwh,0,10000)&&validNumber(r.cycleMinutes,1,1440)&&Number.isInteger(r.cycleMinutes);
}
function electricalSlot(r,date,h,ignoreMonths=false,includeStandby=true){
 const wd=date.getUTCDay(),m=date.getUTCMonth();
 if(modelKind(r)==='fixed'){
  if(!ignoreMonths&&!r.months[m])return 0;
  let watts=fixedSchedule(r).continuous?num(r.operatingWatts):0;
  for(const p of electricalPeriods(r))if(periodMatches(p,wd,h))watts=p.watts;
  return watts/1000*dt;
 }
 const standby=includeStandby?standbyPower(r)/1000:0;
 if(!r.cycleMinutes||!electricalPeriods(r).length)return standby*dt;
 const duration=r.cycleMinutes/60,lo=h-dt/2,hi=h+dt/2;let energy=0;
 const prev=new Date(date.getTime()-86400000);
 for(const p of electricalPeriods(r)){
  if((ignoreMonths||r.months[m])&&p.days.includes(wd))energy+=Math.max(0,Math.min(hi,p.start+duration)-Math.max(lo,p.start));
  if((ignoreMonths||r.months[prev.getUTCMonth()])&&p.days.includes(prev.getUTCDay()))energy+=Math.max(0,Math.min(hi,p.start+duration-24)-Math.max(lo,p.start-24));
 }
 return energy/duration*num(r.cycleKwh)+standby*Math.max(0,dt-energy);
}
function electricalSim(r,context,scenario=null){
 const a=zeros(),highMonths=zeros(),daily=[],weekdaySlots=scenario?null:Array.from({length:7},()=>({count:0,slots:Array(96).fill(0)}));let high=0,enabledHours=0;
 const {tariff}=context,highDays=tariffDays(tariff);
 for(let m=scenario?scenario.month:0;m<(scenario?scenario.month+1:12);m++)for(let d=0;d<(scenario?28:D[m]);d++){
  const date=new Date(Date.UTC(tariff.year,m,d+1)),wd=date.getUTCDay(),row=weekdaySlots?.[wd];if(row)row.count++;let v=0;
  for(let k=0;k<96;k++){const h=(k+.5)*dt,e=electricalSlot(r,date,h,!!scenario);v+=e;if(e>0&&(!standbyPower(r)||electricalSlot(r,date,h,!!scenario,false)>0))enabledHours+=dt;if(!scenario||d>=21)a[m]+=e;if(row)row.slots[k]+=e;if(!scenario&&highDays[m][d]&&highTariffWindow(tariff,h)){high+=e;highMonths[m]+=e;}}
  daily.push({m,v});
 }
 return {a,unmet:0,enabledHours,daily,high,highMonths,weekdaySlots};
}
// A schedule preview uses a representative full week, ignoring seasonal flags.
// Fractions of quarter-hours are integrated by electricalSlot.
function electricalPreview(r,wd){const date=new Date(Date.UTC(2024,0,7+wd));return Array.from({length:96},(_,k)=>electricalSlot(r,date,(k+.5)/4,true));}
// Presentation only: represent operating periods, continuous fixed power and idle standby
// distinctly. Cycle durations use whole minutes (including spillover from the previous day).
function electricalScheduleSegments(r,wd){
 if(!electricalReady(r))return [];
 const segments=[],append=(start,end,kind,watts)=>{
  if(end<=start)return;
  const energy=watts*(end-start)/60000,last=segments[segments.length-1];
  if(last&&last.end===start&&last.kind===kind&&last.watts===watts){last.end=end;last.kwh+=energy;}
  else segments.push({start,end,kind,watts,kwh:energy});
 };
 if(modelKind(r)==='fixed'){
  for(let k=0;k<96;k++){
   const p=electricalPeriods(r).find(p=>periodMatches(p,wd,(k+.5)/4));
   const watts=p?num(p.watts):fixedSchedule(r).continuous?num(r.operatingWatts):0;
   append(k*15,(k+1)*15,watts>0?(p?'scheduled':'continuous'):'off',watts);
  }
 }else{
  const duration=num(r.cycleMinutes),cycleWatts=duration>0?num(r.cycleKwh)*60000/duration:0,standby=standbyPower(r);
  const intervals=[];
  for(const p of electricalPeriods(r))for(const day of [wd,(wd+6)%7])if(p.days.includes(day)){
   const start=p.start*60-(day===wd?0:1440),end=start+duration;
   if(start<1440&&end>0)intervals.push([Math.max(0,start),Math.min(1440,end)]);
  }
  intervals.sort((a,b)=>a[0]-b[0]);let pos=0;
  for(const [start,end] of intervals){append(pos,start,standby?'standby':'off',standby);append(start,end,'scheduled',cycleWatts);pos=end;}
  append(pos,1440,standby?'standby':'off',standby);
 }
 return segments;
}
const hasModel=r=>r.modelKind!=='none';
function ready(r,ctx){
 if(isElectric(r))return r.status==='active'&&electricalReady(r);
 if(!hasModel(r)||r.status!=='active'||!['pump','resistance','floor'].includes(r.method)||!standbyValid(r)||!scheduleValid(r))return false;
 if(scheduleOff(r))return true;
 if(r.thermalMode==='room'&&!effectiveThermal(r,ctx.rooms,ctx.thermalDefaults))return false;
 for(const [k,min,max] of [['power',0,Infinity],['duty',0,100],['scale',0,Infinity],['loss',0,Infinity],['mass',.001,Infinity]]){if(r.thermalMode==='room'&&['loss','mass'].includes(k))continue;if(!valid(r,[k])||num(r[k])<min||num(r[k])>max)return false;}
 const checks=backgroundMode(r)==='fixed'?[['backgroundTemp',-30,60]]:[['gain',-20,30],...(r.method==='floor'?[['ambient',-10,40],['exposure',0,1]]:[])];
 for(const [k,min,max] of checks)if(!valid(r,[k])||num(r[k])<min||num(r[k])>max)return false;
 return r.method!=='pump'||(Array.isArray(r.cop)&&r.cop.length===7&&r.cop.every(x=>x!==''&&Number.isFinite(Number(x))&&Number(x)>0));
}
function summarize(snapshot){
 const ctx={rooms:snapshot.rooms||[],thermalDefaults:{...THERMAL_DEFAULTS,...snapshot.thermalDefaults},weather:snapshot.weather,tariff:snapshot.tariff};
 const months=zeros(),highMonths=zeros(),missing=[],overlaps=[],appliances=[];let high=0,unmet=0,enabledHours=0;
 const children=r=>roomMembers(ctx.rooms.find(q=>q.id===r.roomId),ctx.rooms).map(q=>q.id);
 const active=snapshot.data.filter(r=>hasModel(r)&&r.status==='active'&&!isWood(r));
 for(let i=0;i<active.length;i++){
   const r=active[i];if(!ready(r,ctx)){missing.push(r.name);continue;}
   const ids=new Set(children(r));for(const q of active.slice(i+1))if(isThermal(r)&&isThermal(q)&&!scheduleOff(r)&&!scheduleOff(q)&&(r.thermalMode==='room'||q.thermalMode==='room'||r.roomId===q.roomId)&&children(q).some(id=>ids.has(id)))overlaps.push([r.name,q.name]);
   const z=simSingle(r,ctx);z.a.forEach((v,j)=>{months[j]+=v;highMonths[j]+=z.highMonths[j];});high+=z.high;unmet+=z.unmet;enabledHours+=z.enabledHours;appliances.push({name:r.name,months:z.a,total:z.a.reduce((a,b)=>a+b,0)});
 }
 const total=months.reduce((a,b)=>a+b,0);
 const lowMonths=months.map((v,i)=>Math.max(0,v-highMonths[i]));
 return {months,total,high,low:Math.max(0,total-high),highMonths,lowMonths,unmet,enabledHours,missing,overlaps,appliances};
}
return Object.freeze({days:D,roomMembers,zoneGeometry,zoneThermal,effectiveThermal,thermalValues,periodMatches,periodAt,scheduleOff,scheduleValid,copAt,highTariffWindow,tariffDays,outTemp,step,cap,backgroundMode,backgroundSink,simSingle,summarize,ready,hasModel,modelKind,isThermal,isElectric,isWood,fixedSchedule,cycleSchedule,electricalPeriods,electricalScheduleValid,electricalReady,electricalSlot,electricalPreview,electricalScheduleSegments,supportsStandby,standbyValid,standbyPower,thermalSlotEnergy});
});
