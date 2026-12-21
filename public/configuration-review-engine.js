/* Read-only completeness checks, independent of DOM, account and storage. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./thermal-engine.js'):root.EnergyThermal);if(typeof module==='object'&&module.exports)module.exports=api;else root.ConfigurationReviewEngine=api;})(globalThis,T=>{
'use strict';
const blank=v=>typeof v!=='string'||!v.trim();
const num=(v,min=0,max=Infinity)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const dates=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const mask=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(x=>typeof x==='boolean');
const numericList=(v,n,min,max)=>Array.isArray(v)&&v.length===n&&v.every(x=>num(x,min,max));
const rank={error:0,warning:1,suggestion:2};
function review({data=[],rooms=[],daily={},weather={},tariff={},register=null,categoryId=()=>'',propertyName=''}={}){
 const findings=[],byRoom=new Map(rooms.map(r=>[r.id,r])),byPhase=new Map((register||[]).map(r=>[r.id,r]));
 const add=(target,id,name,status,code,severity,scope,section,field,detail='')=>findings.push({key:[scope,target,id,code,field].join('|'),target,id,name,status,code,severity,scope,section,field,detail});
 for(const r of data){
  const id=r.monitorId,status=r.status,name=r.name||'',active=status==='active',kind=T.modelKind(r),wood=T.isWood(r);
  const a=(code,severity,scope,section,field,detail)=>add('appliance',id,name,status,code,severity,scope,section,field,detail);
  const needed=active?'error':'warning',general='General',model='Energy model',schedule='Operating schedule',thermal='Thermal characteristics',cop='Heat pump efficiency (COP)';
  const linked=byRoom.get(r.roomId),reg=byPhase.get(id),nonElectric=status==='non-electric'||wood||reg?.phase==='None';
  if(blank(r.name))a('name','warning','property',general,'name');
  if(!linked)a('room','warning','property',general,'roomId');
  if(!categoryId(r))a('category','suggestion','property',general,'category');
  if(blank(r.modelDetails))a('details','suggestion','property',general,'modelDetails');
  if(!nonElectric&&!num(r.power))a('power',active&&kind==='thermal'&&r.months?.some(Boolean)&&!T.scheduleOff(r)?'error':'warning','property',general,'power');
  if(register&&!reg)a('unsaved_register','suggestion','configuration',general,'name');
  if(reg){
   const e=(code,severity,field)=>add('register',id,name,status,code,severity,'property','',field);
   if(reg.phase==='Unknown')e('phase','warning','phase');
   if(reg.phase!=='None'&&!nonElectric&&blank(reg.group_number))e('group','suggestion','group');
  }
  if(status==='unknown')a('status','suggestion','configuration',general,'status');
  if(kind==='none'||wood||status==='non-electric')continue;
  const off=T.scheduleOff(r),monthsOn=Array.isArray(r.months)&&r.months.some(Boolean);
  if(active){
   if(!monthsOn)a(T.standbyPower(r)>0?'months_standby':'months_off','suggestion','configuration',schedule,'schedule');
   else if(off){
    const intentional=kind==='thermal'&&r.scheduleBackground?.enabled===false&&r.periodsEnabled===false;
    if(intentional)a(T.standbyPower(r)>0?'schedule_standby':'schedule_disabled','suggestion','configuration',schedule,'schedule');
    else a('schedule_empty','warning','configuration',schedule,'schedule');
   }
  }
  if(!T.standbyValid(r))a('standby_invalid',needed,'property',model,'standbyWatts');
  if(!off&&!T.scheduleValid(r)){
   if(kind!=='cycle'||num(r.cycleMinutes,1,1440)&&Number.isInteger(r.cycleMinutes))a('schedule_invalid',needed,'configuration',schedule,'schedule');
  }
  const running=active&&!off&&monthsOn,required=running?'error':'warning';
  if(kind==='fixed'){
   if(!num(r.operatingWatts)&&(T.fixedSchedule(r).continuous||!T.electricalPeriods(r).length))a('fixed_power',running&&T.fixedSchedule(r).continuous?'error':'warning','property',model,'operatingWatts');
   continue;
  }
  if(kind==='cycle'){
   if(!num(r.cycleKwh,0,10000))a('cycle_kwh',required,'property',model,'cycleKwh');
   if(!num(r.cycleMinutes,1,1440)||!Number.isInteger(r.cycleMinutes))a('cycle_duration',required,'property',model,'cycleMinutes');
   continue;
  }
  if(!['pump','resistance','floor'].includes(r.method))a('method',required,'property',model,'method');
  if(!num(r.duty,0,100))a('model_parameter',required,'property',model,'duty','duty');
  if(!num(r.scale))a('model_parameter',required,'property',thermal,'scale','scale');
  if(r.thermalMode==='room'){
   if(!linked||!T.zoneGeometry(linked,rooms)||!['pump','resistance'].includes(r.method))a('room_model',required,'property',thermal,'thermalMode');
  }else{
   if(!num(r.loss))a('model_parameter',required,'property',thermal,'loss','loss');
   if(!num(r.mass,.001))a('model_parameter',required,'property',thermal,'mass','mass');
  }
  for(const [k,min,max] of T.backgroundMode(r)==='fixed'?[['backgroundTemp',-30,60]]:[['gain',-20,30],...(r.method==='floor'?[['ambient',-10,40],['exposure',0,1]]:[])]){
   if(!num(r[k],min,max))a('model_parameter',required,'property',thermal,k,k);
  }
  if(r.method==='pump'&&(!Array.isArray(r.cop)||r.cop.length!==7||r.cop.some(v=>!num(v,Number.MIN_VALUE))))a('cop',required,'property',cop,'cop');
  if(r.periodsEnabled!==false&&Array.isArray(r.periods)&&r.periods.length>1&&T.scheduleValid(r)){
   let overlap=false;for(let wd=0;wd<7&&!overlap;wd++)for(let q=0;q<96&&!overlap;q++)overlap=r.periods.filter(p=>T.periodMatches(p,wd,(q+.5)/4)).length>1;
   if(overlap)a('overlap','warning','configuration',schedule,'schedule');
  }
 }
 for(const r of rooms){
  const a=(code,severity,field)=>add('room',r.id,r.name,'room',code,severity,'property','',field);
  if(r.members?.length){
   if(r.members.length<2||new Set(r.members).size!==r.members.length||r.members.some(id=>id===r.id||!byRoom.has(id)||byRoom.get(id).members?.length))a('group_invalid','warning','roomMembers');
   else if(!T.zoneGeometry(r,rooms))a('group_geometry','warning','roomMembers');
  }else if(![r.length,r.width,r.height].every(v=>num(v,Number.MIN_VALUE)))a('geometry','warning','roomLength');
 }
 const p=(code,severity,section,field,detail='')=>add('property','property',propertyName,'property',code,severity,'property',section,field,detail);
 if(!['SE1','SE2','SE3','SE4'].includes(daily.zone))p('zone','warning','propertyLocation','property-zone');
 if(blank(daily.postcode)&&blank(daily.coords))p('location','suggestion','propertyLocation','property-postcode');
 for(const k of ['high','low','markup'])if(!num(daily[k],-100000,100000))p('rate','warning','propertyRates','property-'+k,k);
 if(!num(daily.energyTax,0,100000))p('rate','warning','propertyRates','property-energyTax','energyTax');
 if(!numericList(weather.temps,12,-50,50)||!numericList(weather.diurnal,12,0,20)||!num(weather.daily,0,20))p('weather','error','propertyClimate','weatherFields');
 if(!Number.isInteger(tariff.year)||!dates(tariff.start)||!dates(tariff.end)||!mask(tariff.weekdays,7)||!mask(tariff.months,12))p('tariff','error','propertyTariffCalendar','tariffFields');
 return findings.sort((a,b)=>rank[a.severity]-rank[b.severity]||a.name.localeCompare(b.name)||a.code.localeCompare(b.code));
}
return {review};
});
