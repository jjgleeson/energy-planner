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
let drawn=[],texts=[],textColors=[],strokes=[],buttonTitle='';
const canvasContext=new Proxy({fillText:(x,cx,y)=>{texts.push(x);textColors.push([x,canvasContext.fillStyle,y,parseFloat(canvasContext.font?.split(' ')[1])]);},stroke:()=>strokes.push(canvasContext.strokeStyle),fillRect:(...args)=>drawn.push(args),measureText:t=>({width:t.length*9})},{get:(t,k)=>k in t?t[k]:(()=>{}),set:(t,k,v)=>(t[k]=v,true)});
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
// Comparison switches to the complete energy model, independent of hidden
// appliance selections, while suppressing cost bars/axis and part hover details.
hours[0].parts[1]={...b};hours[0].total=1.5;rows[0].total=100;
hours[1].total=3.2; // deliberately larger than measured value to test shared scale
// Three separated measured hours. Two have usable prices and the third
// has no price: measured energy still includes all three; cost is partial.
sandbox.measuredHours=new Map([[1700000000,2.4],[1700007200,2.6],[1700014400,1.0]]);const priorLookup=sandbox.$;
rows.forEach((row,i)=>row.t=1700000000+3600*i);rows[2].total=200;rows[4].total=null;
const checkbox={checked:true},sourceLegend={hidden:false},costLegend={hidden:false},comparisonLegend={hidden:true},tempLegend={hidden:false},priceLegend={hidden:false},spotLegend={hidden:false},summary={hidden:false};
sandbox.$=id=>id==='showHwHourly'?checkbox:id==='sourceLegend'?sourceLegend:id==='applianceCostLegend'?costLegend:id==='hwHourlyLegend'?comparisonLegend:id==='tempLegend'?tempLegend:id==='totalPriceLegend'?priceLegend:id==='spotPriceLegend'?spotLegend:id==='metrics'?summary:priorLookup(id);
texts=[];drawn=[];textColors=[];strokes=[];run('plot(current,false)');
assert.ok(sourceLegend.hidden&&costLegend.hidden&&tempLegend.hidden&&priceLegend.hidden&&spotLegend.hidden&&summary.hidden&&!comparisonLegend.hidden);
assert.ok(texts.includes('kWh'));assert.ok(texts.includes('3.2'),'axis includes both series');
assert.ok(!texts.includes('\ue100s_e991463c1731\ue101'),'SEK/hour axis hidden');
assert.ok(!texts.includes('°C')&&!texts.includes('öre/kWh'),'temperature and price axes hidden');
assert.deepEqual(drawn.map(r=>r.slice(2)),[[3,3],[3,3],[3,3]],'only isolated measurement markers; no appliance-cost bars');
assert.ok(strokes.includes('#d97706')&&strokes.includes('#8b5cf6'),'energy lines shown');
assert.ok(!strokes.includes('#087f89')&&!strokes.includes('#1263b5')&&!strokes.includes('#8a94a6'),'other data lines hidden');
assert.ok(textColors.some(([label,color])=>label==='8* kr'&&color==='#8b5cf6'),'measured cost: 2.4×1 + 2.6×2 = 7.6 SEK, rounded and partial');
assert.ok(textColors.some(([label,color])=>label==='6* kWh'&&color==='#8b5cf6'),'measured energy retains the unpriced hour');
assert.ok(textColors.some(([label,color])=>label.endsWith(' kWh')&&color==='#d97706'),'modelled total labels use modelled line colour');
assert.ok(textColors.some(([label,color])=>label==='– kr'&&color==='#8b5cf6'),'no measured cost on missing day');
// At the top edge the cost text starts 8px inside the plot; at the bottom
// edge the energy text ends 8px inside it, regardless of fitted font sizes.
for(const [label,color,y,size] of textColors){
 if(color==='#d97706'&&label.endsWith(' kr'))approx(y-size/2,32+8);
 if(color==='#8b5cf6'&&label.endsWith(' kWh'))approx(y+size/2,430-52-8);
}

canvas.onmousemove({clientX:60});assert.ok(canvas.title.includes('HomeWizard: 2.40 kWh'));assert.ok(canvas.title.includes('7.60* kr'));assert.ok(canvas.title.includes('6.00* kWh'));assert.ok(canvas.title.includes('1.50'));assert.ok(!canvas.title.includes('°C')&&!canvas.title.includes('öre/kWh'));assert.ok(!canvas.title.includes('Pump:'));assert.ok(!canvas.title.includes('Radiator:'));
assert.equal(run('hiddenSources.size'),2);
checkbox.checked=false;texts=[];drawn=[];run('plot(current,false)');assert.ok(!sourceLegend.hidden&&!costLegend.hidden&&!tempLegend.hidden&&!priceLegend.hidden&&!spotLegend.hidden&&!summary.hidden&&comparisonLegend.hidden);assert.ok(texts.includes('\ue100s_e991463c1731\ue101'));assert.equal(run('hiddenSources.size'),2);
run('hiddenSources.clear()');drawn=[];run('plot(current,false)');assert.ok(drawn.length>48,'individual stacks return');
console.log('PASS two consumption lines only, colour-matched modelled and measured daily cost/energy, missing price handling, comparison tooltips, and restoration.');
