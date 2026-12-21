const assert=require('node:assert/strict');
const W=require('../public/weather-calibration.js');
const {context,cases}=require('./thermal-regression.json');
const r=structuredClone(cases.find(x=>x.r.status==='active'&&x.r.method==='resistance')?.r||cases[0].r);
r.roomId='cal-room';r.thermalMode='manual';r.status='active';
const room={id:'cal-room',name:'Test',length:4,width:4,height:2.4};
const snap={...context,rooms:[room],data:[r]};
const year=2025,readings=[100,100,100,null,null,null,null,null,null,null,null,null],now=Date.UTC(2026,0,1)/1000;
let plan=W.target(year,readings,null,now);
assert.equal(plan.indices.length,3);assert.equal((W.boundary(2025,3)-W.boundary(2025,2))/3600,743); // DST March
const times=[],temperatures=[];
for(let t=plan.first;t<plan.last;t+=3600){times.push(t);temperatures.push(-4+4*Math.sin(t/86400)+2*Math.cos(t/3600));}
const weather={times,temperatures,source:'fixture'};
const truth=structuredClone(snap);truth.data[0].scale*=1.25;
const actual=W.fit(truth,weather,plan).base;plan=W.target(year,actual,null,now);
const copy=JSON.stringify(snap),result=W.fit(snap,weather,plan);
assert.ok(Math.abs(result.best.factor-1.25)<.026,JSON.stringify(result.best));
assert.ok(result.best.mae<result.initial*.05);
assert.equal(JSON.stringify(snap),copy);
assert.throws(()=>W.fit(snap,{...weather,temperatures:[null,...temperatures.slice(1)]},plan),/Missing/);
assert.throws(()=>W.target(year,[1,1,...Array(10).fill(null)],null,now),/three/);
assert.throws(()=>W.fit({...snap,data:[r,{...r,name:'duplicate'}]},weather,plan),/Overlapping/);
assert.deepEqual(W.fit({...snap,data:[r,{...r,name:'Registered only',modelKind:'none'}]},weather,plan).base,result.base);
assert.deepEqual(W.csv('timestamp_utc;temperature_c\n2025-01-01T00:00:00Z;-1,2').temperatures,[-1.2]);
const off={...r,name:'Deliberately off',scheduleBackground:{enabled:false,temp:18},periodsEnabled:false,power:'',mass:'',cop:[]};
assert.deepEqual(W.fit({...snap,data:[r,off]},weather,plan).base,result.base);
// Validation does not fit, works with one completed month and correctly excludes current/future months.
const p=W.target(2025,[100,100,100,...Array(9).fill(null)],null,Date.UTC(2025,1,1,12)/1000,1);
assert.deepEqual(p.indices,[0]);const only=W.compare(snap,weather,p);assert.ok(Number.isFinite(only.base[0]));assert.equal(only.base[1],null);
assert.throws(()=>W.target(2025,[null,100,...Array(10).fill(null)],null,Date.UTC(2025,1,1,12)/1000,1),/one completed/);
const unknown={...off,monitorId:'b'.repeat(32)}, withIds={...snap,data:[{...r,monitorId:'a'.repeat(32)},unknown]};
const preview=W.fit(withIds,weather,plan);assert.deepEqual(preview.scales.map(s=>s.id),['a'.repeat(32)]);
const zero=W.compare({...snap,data:[unknown]},weather,plan);assert.ok(zero.indices.every(i=>zero.base[i]===0));
console.log('PASS weather matching, DST, warm-up, recovery of known heat-loss factor, missing data and overlap guards.');
const idleCycle={...r,modelKind:'cycle',cycleSchedule:{periods:[]},standbyWatts:2};
const standbyOnly=W.compare({...snap,data:[{...off,standbyWatts:12},idleCycle]},weather,plan);
for(const i of plan.indices){
 const expected=(W.boundary(year,i+1)-W.boundary(year,i))/3600*.014;
 assert.ok(Math.abs(standbyOnly.base[i]-expected)<1e-8);
}
const warmIdle={...r,method:'resistance',backgroundMode:'fixed',backgroundTemp:25,scheduleBackground:{enabled:true,temp:20},periodsEnabled:false,standbyWatts:7,months:Array(12).fill(true)};
const warmW=W.compare({...snap,data:[warmIdle]},weather,plan);
for(const i of plan.indices)assert.ok(Math.abs(warmW.base[i]-(W.boundary(year,i+1)-W.boundary(year,i))/3600*.007)<1e-8);
console.log('PASS weather-matched standby-only and warm idle thermal consumption including DST.');
