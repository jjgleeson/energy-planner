'use strict';
// Regression outputs captured from the unchanged v0.2.2 browser solver.
// This test runs without a browser, PHP, external APIs or customer data.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const T=require('../public/thermal-engine.js');
const {context,cases}=JSON.parse(fs.readFileSync(path.join(__dirname,'thermal-regression.json')));
let passed=0;
function test(name,fn){fn();passed++;console.log('PASS',name);}
const close=(a,b)=>assert.ok(Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b)),a+' != '+b);
for(const c of cases)test('v0.2.2 regression: '+c.name,()=>{
 const z=T.simSingle(c.r,context,c.scenario??null);
 assert.equal(z.a.length,12);z.a.forEach((v,i)=>close(v,c.expected.a[i]));close(z.high,c.expected.high);close(z.unmet,c.expected.unmet);close(z.enabledHours,c.expected.enabledHours);close(z.daily.reduce((s,d)=>s+d.v,0),c.expected.dailySum);
 if(z.weekdaySlots)z.weekdaySlots.forEach((r,i)=>close(r.slots.reduce((a,b)=>a+b,0),c.expected.weekdaySlotSum[i]));
});
test('conservation for no heat loss and resistance heat',()=>{
 const z=T.step(15,0,0,1,[{on:true,target:16,cap:4,cop:1}]);close(z.T,16);close(z.used[0],1);
});
test('zero power and passive cooling',()=>{
 const z=T.step(20,0,100,1,[{on:true,target:25,cap:0,cop:1}]);assert.ok(z.T<20&&z.T>0);close(z.used[0],0);
});
test('COP interpolation and endpoint clamp',()=>{
 const r=cases[0].r;close(T.copAt(r,-12.5),2.05);close(T.copAt(r,-30),1.9);close(T.copAt(r,30),4.5);close(T.copAt({...r,method:'resistance'},0),1);
});
test('overnight schedule follows starting weekday',()=>{
 const r=cases[3].r;assert.ok(T.periodAt(r,1,23));assert.ok(T.periodAt(r,2,5));assert.equal(T.periodAt(r,1,5),null);assert.equal(T.periodAt(r,2,6),null);
});
test('tariff exclusions and midnight window',()=>{
 const tariff={...context.tariff,start:'22:00',end:'06:00'};assert.equal(T.highTariffWindow(tariff,23),true);assert.equal(T.highTariffWindow(tariff,12),false);assert.equal(T.highTariffWindow(tariff,3),true);assert.equal(T.tariffDays(tariff)[11][23],false);
});
test('combined room geometry',()=>{const z=T.zoneThermal(context.rooms[2],context.rooms,context.thermalDefaults);close(z.area,45);close(z.volume,108);assert.ok(z.loss>0&&z.mass>0);});
test('snapshot comparison is read-only and matches each source',()=>{
 const snap={...context,data:[cases[0].r,cases[1].r]};const before=JSON.stringify(snap),result=T.summarize(snap);
 close(result.total,cases[0].expected.a.reduce((a,b)=>a+b,0)+cases[1].expected.a.reduce((a,b)=>a+b,0));close(result.high+result.low,result.total);close(result.highMonths.reduce((a,b)=>a+b,0),result.high);close(result.lowMonths.reduce((a,b)=>a+b,0),result.low);result.months.forEach((v,i)=>close(v,result.highMonths[i]+result.lowMonths[i]));assert.equal(JSON.stringify(snap),before);assert.equal(result.missing.length,0);
});
test('invalid input excluded rather than modelled as zero',()=>{const result=T.summarize({...context,data:[{...cases[0].r,power:''}]});assert.equal(result.missing.length,1);close(result.total,0);});
test('overlapping zones flagged',()=>{const result=T.summarize({...context,data:[cases[0].r,cases[2].r]});assert.equal(result.overlaps.length,1);});
test('legacy fixed 365-day year explicit',()=>assert.equal(T.days.reduce((a,b)=>a+b,0),365));
test('registered non-model appliance has no thermal or overlap contribution',()=>{
 const r=cases[0].r;const baseline=T.summarize({...context,data:[r]});
 const non={...r,name:'Non-thermal device',modelKind:'none',status:'active'};
 assert.equal(T.ready(non,context),false);
 const actual=T.summarize({...context,data:[r,non]});
 close(actual.total,baseline.total);assert.equal(actual.missing.length,baseline.missing.length);assert.equal(actual.overlaps.length,baseline.overlaps.length);
});
test('explicitly disabled schedules are valid zero-energy models',()=>{
 const r={...cases[0].r,scheduleBackground:{enabled:false,temp:18},periodsEnabled:false,power:'',mass:'',loss:'',cop:[]};
 assert.equal(T.scheduleOff(r),true);assert.equal(T.scheduleValid(r),true);assert.equal(T.ready(r,context),true);
 const z=T.simSingle(r,context);assert.equal(z.daily.length,365);assert.ok(z.daily.every(x=>x.v===0));assert.ok(z.a.every(v=>v===0));assert.equal(z.high,0);assert.equal(z.enabledHours,0);assert.ok(z.weekdaySlots.every(x=>x.slots.every(v=>v===0)));
 const sc=T.simSingle(r,context,{month:0,temp:-10});assert.equal(sc.daily.length,28);assert.ok(sc.a.every(v=>v===0));
 const s=T.summarize({...context,data:[r,cases[2].r]});assert.equal(s.missing.length,0);assert.equal(s.overlaps.length,0);assert.equal(s.appliances[0].total,0);
 assert.equal(T.ready({...r,periodsEnabled:true,periods:[]},context),true);
 assert.equal(T.ready({...r,periodsEnabled:true},context),false);
 assert.equal(T.ready({...r,scheduleBackground:{enabled:true,temp:18}},context),false);
 assert.equal(T.ready({...r,scheduleBackground:undefined},context),false);
});
console.log(passed+' thermal tests passed.');
test('property ACH and FTX recovery defaults, explicit zero, legacy compatibility and room overrides',()=>{
 const r={length:5,width:4,height:2.5,thermal:{ventilation:'inherit'}};
 const d={insulation:'normal',construction:'medium',exposure:'normal',ventilation:'ftx'};
 close(T.zoneThermal(r,[r],d).loss,14+.33*50*.5*.3);
 close(T.zoneThermal(r,[r],{...d,airChanges:1,heatRecovery:80}).loss,14+.33*50*.2);
 close(T.zoneThermal({...r,airChanges:.2},[r],{...d,airChanges:1,heatRecovery:80}).loss,14+.33*50*.2*.2);
 close(T.zoneThermal({...r,airChanges:0},[r],{...d,airChanges:1,heatRecovery:80}).loss,14);
 close(T.zoneThermal(r,[r],{...d,airChanges:1,heatRecovery:0}).loss,14+.33*50);
 for(const ventilation of ['natural','mechanical','f','ft','fx','hybrid','mixed','unknown']){
  close(T.zoneThermal(r,[r],{...d,ventilation,airChanges:1,heatRecovery:80}).loss,14+.33*50);
 }
 close(T.zoneThermal({...r,thermal:{ventilation:'ftx'}},[r],{...d,ventilation:'f',airChanges:1,heatRecovery:80}).loss,14+.33*50*.2);
});
