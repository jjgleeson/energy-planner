/* Weather-matched fitting, independent of DOM and persistence. */
(function(root,factory){const engine=factory(typeof module==='object'&&module.exports?require('./thermal-engine.js'):root.EnergyThermal);if(typeof module==='object'&&module.exports)module.exports=engine;else root.EnergyWeatherCalibration=engine;})(typeof globalThis==='object'?globalThis:this,T=>{
'use strict';
const tz='Europe/Stockholm',fmt=new Intl.DateTimeFormat('en-GB',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23',weekday:'short'});
const week=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function local(t){const p=Object.fromEntries(fmt.formatToParts(t*1000).map(x=>[x.type,x.value]));return {year:+p.year,month:+p.month-1,day:+p.day,hour:+p.hour,wd:week.indexOf(p.weekday)};}
function boundary(year,m){const d=new Date(Date.UTC(year,m,1)),y=d.getUTCFullYear(),mo=d.getUTCMonth(),v=d.getTime()/1000;for(let t=v-4*3600;t<=v+4*3600;t+=3600){const p=local(t);if(p.year===y&&p.month===mo&&p.day===1&&p.hour===0)return t;}throw Error('Local calendar boundary not found.');}
function target(year,readings,baseline,now=Date.now()/1000,minMonths=3){
 if(!Array.isArray(readings)||readings.length!==12||readings.some(v=>v!==null&&v!==''&&(!Number.isFinite(Number(v))||Number(v)<0))||(baseline!==null&&baseline!==''&&(!Number.isFinite(Number(baseline))||Number(baseline)<0)))throw Error('Invalid measurement data.');
 const adjusted=readings.map((v,m)=>v===null||v===''?null:Number(v)-(baseline===null||baseline===''?0:Number(baseline))*new Date(Date.UTC(year,m+1,0)).getUTCDate());
 if(!Number.isInteger(year)||year<1900||year>2200||readings.length!==12||adjusted.some((v,i)=>v!==null&&boundary(year,i+1)<=now&&(!Number.isFinite(v)||v<0)))throw Error('Invalid measurements or baseline exceeds a measured month.');
 const indices=adjusted.map((v,i)=>v!==null&&boundary(year,i+1)<=now?i:null).filter(v=>v!==null);
 if(indices.length<minMonths)throw Error(minMonths===1?'At least one completed month with measurements is required.':'At least three completed months with measurements are required.');
 const first=boundary(year,indices[0])-14*86400,last=boundary(year,indices.at(-1)+1);
 return {year,adjusted,indices,first,last,start:new Date(first*1000).toISOString().slice(0,10),end:new Date((last-3600)*1000).toISOString().slice(0,10)};
}
function csv(text){
 const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/);if(lines.length<2||lines.length>10001)throw Error('Expected at most 10,000 hourly weather records.');
 const sep=lines[0].includes(';')?';':',',head=lines[0].trim().toLowerCase().split(sep);if(head[0]!=='timestamp_utc'||head[1]!=='temperature_c')throw Error('Use timestamp_utc;temperature_c (ISO UTC timestamp and temperature in °C).');
 const times=[],temperatures=[];
 for(const line of lines.slice(1)){const [t,v]=line.split(sep);if(!/(Z|\+00:00)$/.test(t||'')||!v?.trim())throw Error('Invalid UTC weather row.');times.push(Date.parse(t)/1000);temperatures.push(Number(v.replace(',','.')));}
 return {times,temperatures,source:'Imported hourly weather CSV'};
}
function prepare(snapshot,weather,plan,forFit){
 if(!weather||!Array.isArray(weather.times)||!Array.isArray(weather.temperatures)||weather.times.length!==weather.temperatures.length)throw Error('Invalid hourly weather.');
 const map=new Map();
 weather.times.forEach((v,i)=>{const w=weather.temperatures[i];if(!Number.isInteger(v)||v%3600||map.has(v))throw Error('Weather timestamps must be unique UTC hours.');map.set(v,w);});
 const hours=[];
 for(let t=plan.first;t<plan.last;t+=3600){
   const temp=map.get(t);if(!Number.isFinite(temp)||temp< -80||temp>65)throw Error('Missing or invalid hourly weather. No synthetic data substituted.');
   hours.push({...local(t),temp,t});
 }
 const ctx={rooms:snapshot.rooms||[],thermalDefaults:snapshot.thermalDefaults||{},weather:snapshot.weather,tariff:snapshot.tariff};
 const active=snapshot.data.filter(r=>T.isThermal(r)&&r.status==='active'&&!T.isWood(r)&&!T.scheduleOff(r));
 if(active.length>50)throw Error('Automatic calibration supports up to 50 active heaters.');
 if(forFit&&!active.length)throw Error('No active electric heating appliances.');
 if(active.some(r=>!T.ready(r,ctx)))throw Error('Complete all active heating model inputs before automatic calibration.');
 if(forFit&&active.some(r=>!r.roomId))throw Error('Assign active heaters to rooms before automatic calibration.');
 const zones=new Set();
 for(const r of active){const room=ctx.rooms.find(x=>x.id===r.roomId),members=T.roomMembers(room,ctx.rooms);if(forFit&&(!members.length||members.some(q=>zones.has(q.id))))throw Error('Overlapping or unknown heating zones. Automatic fitting is disabled.');for(const q of members)zones.add(q.id);}
 const electric=snapshot.data.filter(r=>T.isElectric(r)&&r.status==='active'&&(!T.scheduleOff(r)||T.standbyPower(r)>0));
 if(electric.some(r=>!T.ready(r,ctx)))throw Error('Complete all active heating model inputs before automatic calibration.');
 const idleThermal=snapshot.data.filter(r=>T.isThermal(r)&&!T.isWood(r)&&r.status==='active'&&T.scheduleOff(r)&&T.standbyPower(r)>0);
 if(idleThermal.some(r=>!T.ready(r,ctx)))throw Error('Complete all active heating model inputs before automatic calibration.');
 const direct=Array(12).fill(0);
 for(const r of idleThermal)for(const h of hours)if(h.year===plan.year&&plan.indices.includes(h.month))direct[h.month]+=4*T.thermalSlotEnergy(r,0);
 for(const r of electric)for(const h of hours)if(h.year===plan.year&&plan.indices.includes(h.month))for(let q=0;q<4;q++)direct[h.month]+=T.electricalSlot(r,new Date(Date.UTC(h.year,h.month,h.day)),h.hour+(q+.5)*.25);
 const models=active.map(r=>{
   const th=T.thermalValues(r,ctx.rooms,ctx.thermalDefaults),H=Number(th.loss)*Number(r.scale)/100,C=Number(th.mass);
   // Precompute COP, boundary condition and schedules once per heater/hour.
   const prepared=hours.map(h=>({sink:T.backgroundSink(r,h.temp),cop:T.copAt(r,h.temp),cap:T.cap(r,h.temp),target:Array.from({length:4},(_,q)=>r.months[h.month]?T.periodAt(r,h.wd,h.hour+(q+.5)*.25)?.temp??null:null)}));
   const participates=H>0&&prepared.some((p,i)=>hours[i].year===plan.year&&plan.indices.includes(hours[i].month)&&p.cap>0&&p.target.some(v=>v!==null));
   return {r,H,C,prepared,participates};
 });
 if(forFit&&!models.some(m=>m.participates))throw Error('No non-zero heat loss to calibrate.');
 function simulate(factor){
   const values=direct.slice();
   for(const {r,H,C,prepared,participates} of models){
     let indoor=T.backgroundMode(r)==='fixed'?Number(r.backgroundTemp):18;
     for(let i=0;i<hours.length;i++){const h=hours[i],p=prepared[i];for(let q=0;q<4;q++){
       const target=p.target[q],z=T.step(indoor,p.sink,H*(participates?factor:1),C,[{on:target!==null,target:target??0,cap:p.cap,cop:p.cop}]);indoor=z.T;
       if(h.year===plan.year&&plan.indices.includes(h.month))values[h.month]+=T.thermalSlotEnergy(r,z.used[0]);
     }}
   }
   return values.map((v,i)=>plan.indices.includes(i)?v:null);
 }
 return {simulate,models,hours};
}
function compare(snapshot,weather,plan){
 const {simulate,hours}=prepare(snapshot,weather,plan,false);
 return {base:simulate(1),indices:plan.indices,source:weather.source,hours:hours.length};
}
function fit(snapshot,weather,plan,progress=()=>{}){
 const {simulate,models,hours}=prepare(snapshot,weather,plan,true);
 const score=v=>plan.indices.reduce((a,i)=>a+Math.abs(v[i]-plan.adjusted[i]),0)/plan.indices.length;
 const base=simulate(1),initial=score(base);let best={factor:1,values:base,mae:initial};
 // Deterministic bounded grid. Tie-break in favour of less change.
 const tested=new Set();function trial(f){f=Math.round(f*1000)/1000;if(f<.5||f>1.5||tested.has(f))return;tested.add(f);const values=simulate(f),mae=score(values);if(mae<best.mae-1e-8||(Math.abs(mae-best.mae)<=1e-8&&Math.abs(f-1)<Math.abs(best.factor-1)))best={factor:f,values,mae};progress(tested.size);}
 for(let i=5;i<=15;i++)trial(i/10);
 const coarse=best.factor;for(let i=-4;i<=4;i++)trial(coarse+i*.025);
 const flat=Math.max(...plan.indices.map(i=>Math.abs(best.values[i]-base[i])))<.001;
 return {base,initial,best,observed:plan.adjusted.map((v,i)=>plan.indices.includes(i)?v:null),indices:plan.indices,source:weather.source,hours:hours.length,flat,scales:models.filter(m=>m.participates).map(({r})=>({id:r.monitorId,name:r.name,old:Number(r.scale),next:Number(r.scale)*best.factor})),atBound:best.factor===.5||best.factor===1.5};
}
return {target,csv,fit,compare,boundary};
});
