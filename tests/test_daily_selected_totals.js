/* Production aggregation and canvas background labels with cached synthetic results. */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../public','daily-dashboard.html'),'utf8');
const slice=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const rows=Array.from({length:48},(_,i)=>({key:(i<24?'2026-12-19':'2026-12-20')+'T'+String(i%24).padStart(2,'0'),day:i<24?'2026-12-19':'2026-12-20',hour:i%24,temp:0,spot:50,total:100,baseSpot:50,highRate:40,lowRate:10,baseMarkup:5,baseTax:36,factor:1.25,support:7,peak:false}));
const part=(high,low)=>({high,low,total:high+low}),a=part(.5,.5),b=part(.1,.4);
const series=[{name:'Pump',key:'pump',ordinal:1,color:'#00f'},{name:'Radiator',key:'radiator',ordinal:1,color:'#f00'}];
const hours=rows.map(()=>({high:.6,low:.9,total:1.5,parts:[{...a},{...b}]}));
const consumption={hours,series,missing:[]};
let drawn=[],texts=[],buttonTitle='';
const canvasContext=new Proxy({fillText:(x)=>texts.push(x),fillRect:(...args)=>drawn.push(args),measureText:t=>({width:t.length*9})},{get:(t,k)=>k in t?t[k]:(()=>{}),set:(t,k,v)=>(t[k]=v,true)});
const canvas={parentElement:{clientWidth:1000},style:{},getContext:()=>canvasContext,getBoundingClientRect:()=>({left:0,width:1000}),title:''};
const sandbox={current:rows,consumption,window:{devicePixelRatio:1},document:{documentElement:{dataset:{theme:'light'}}},I18n:{resolve:x=>x},$:id=>id==='chart'?canvas:id==='sourceLegend'?null:{textContent:''},chartColor:x=>x,fmt:(v,d=1)=>Number.isFinite(v)?v.toFixed(d):'–',tz:'Europe/Stockholm',Intl,Date,Map,Set};
vm.createContext(sandbox);
vm.runInContext(slice('function heatModel(','function table('),sandbox);
vm.runInContext(slice('function dailyHeatingTotals(','function metrics('),sandbox);
const run=x=>vm.runInContext(x,sandbox),approx=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,`${x} != ${y}`);
const cost=(p,e)=>(e.high*((p.baseSpot+p.highRate+p.baseMarkup+p.baseTax)*p.factor-p.support)+e.low*((p.baseSpot+p.lowRate+p.baseMarkup+p.baseTax)*p.factor-p.support))/100;
const total=cost(rows[0],hours[0]),pump=cost(rows[0],a),radiator=cost(rows[0],b);
approx(total,pump+radiator);
const full=JSON.stringify(consumption);
run('plot(current)');assert.ok(texts.includes((total*24).toFixed(0)+' kr'));assert.ok(texts.includes('36 kWh'));
let labels=()=>Array.from(texts.filter(x=>typeof x==='string'&&(/ kr$| kWh$/.test(x))));
run('hiddenSources.add("radiator")');texts=[];run('plot(current,false)');
assert.ok(labels().includes((pump*24).toFixed(0)+' kr'));assert.deepEqual(labels().filter(x=>x.endsWith(' kWh')),['24 kWh','24 kWh']);
approx(run('heatModel(true).cost(current[0])'),pump);approx(run('heatModel(true).energy(current[0])'),1);
assert.deepEqual(Array.from(run('heatModel(true).parts(current[0]).map(x=>x.name)')),['Pump']);
canvas.onmousemove({clientX:60});assert.ok(canvas.title.includes('Pump: 1.00 kWh'));assert.ok(!canvas.title.includes('Radiator:'));
approx(run('heatModel().cost(current[0])'),total);
assert.equal(run('heatModel().energy(current[0])'),1.5); // hourly table/full model
run('hiddenSources.add("pump")');texts=[];run('plot(current,false)');
assert.deepEqual(labels().filter(x=>x.endsWith(' kWh')),['0 kWh','0 kWh']);
assert.deepEqual(labels().filter(x=>x.endsWith(' kr')),['0 kr','0 kr']);
run('hiddenSources.clear()');texts=[];run('plot(current,false)');assert.deepEqual(labels().filter(x=>x.endsWith(' kWh')),['36 kWh','36 kWh']);
assert.equal(JSON.stringify(consumption),full);
// A hidden missing part must not contaminate the shown series. A shown missing part
// remains unknown and produces a partial-day marker, never a manufactured zero.
hours[0].parts[1]={high:null,low:null,total:null};hours[0].total=null;
run('hiddenSources.add("radiator")');assert.equal(run('heatModel(true).energy(current[0])'),1);
run('hiddenSources.clear();hiddenSources.add("pump")');
assert.equal(run('heatModel(true).energy(current[0])'),null);
assert.equal(run('heatModel(true).cost(current[0])'),null);
const partial=run('dailyHeatingTotals(current,current.map(heatModel(true).energy))[0]');
assert.equal(partial.count,23);assert.equal(partial.complete,false);approx(partial.total,11.5);
texts=[];run('plot(current,false)');assert.ok(labels().some(x=>x.includes('* kWh')));
run('hiddenSources.add("radiator")');assert.equal(run('heatModel(true).energy(current[0])'),0);
rows[0].total=null;assert.equal(run('heatModel(true).cost(current[0])'),0);
console.log('PASS daily background cost/kWh and hover follow legend; unfiltered table, exact tariff weighting, zero selection, restoration and missing data.');
