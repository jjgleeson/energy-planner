/* Exercise production display functions and delegated controls with synthetic cached model results. */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'../public',f),'utf8');
const php=read('dashboard.php'), workspace=read('workspace.js');
const slice=(from,to)=>php.slice(php.indexOf(from),php.indexOf(to,php.indexOf(from)));
const ids=['monthlyShowTotal','monthlyShowInactive','monthlySortColumn','monthlySortDirection','chart','chartLegend','annualShare','categoryShare','table','metrics'];
const els=Object.fromEntries(ids.map(id=>[id,{checked:false,innerHTML:'',value:'',listeners:{},addEventListener(k,f){this.listeners[k]=f;},querySelector(){return {focus(){}};}}]));
els.monthlyShowTotal.checked=/<input[^>]*id="monthlyShowTotal"[^>]*\bchecked\b/.test(php);
const data=[
 {name:'Zeta 12',status:'active',method:'resistance'},
 {name:'Alpha 2',status:'active',method:'resistance'},
 {name:'Alpha 10',status:'active',method:'resistance'},
 {name:'Inactive',status:'inactive',method:'resistance'},
 {name:'Unused',status:'unused',method:'resistance'},
 {name:'Unknown model',status:'active',method:'resistance'},
 {name:'Monitor only',status:'active',modelKind:'none',method:'resistance'},
 {name:'Disabled schedule',status:'active',method:'resistance'},
];
const result=[Array(12).fill(10.04),Array(12).fill(2),Array(12).fill(10.02),null,null,null,null,Array(12).fill(0)];
const map=new Map(data.map((r,i)=>[r,result[i]])),tariffResults=new Map(data.map((r,i)=>[r,{high:result[i]?result[i].reduce((a,b)=>a+b,0)/2:0}]));
const s={data,calc:r=>map.get(r),zeros:()=>Array(12).fill(0),sum:a=>a.reduce((x,y)=>x+y,0),fmt:v=>v.toLocaleString('en-GB',{maximumFractionDigits:1}),pct:v=>v+'%',M:Array.from({length:12},(_,i)=>'M'+(i+1)),I18n:{language:'en',resolve:x=>x},EnergyThermal:{hasModel:r=>r.modelKind!=='none',isWood:r=>r.method==='wood'},highTariffPct:r=>map.get(r)?.some(x=>x>0)?50:null,tariffResults,esc:s=>String(s??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;'),sourceColour:i=> '#'+String(i).padStart(6,'0'),sourceDash:()=>'',sourceMarker:()=>'',scheduleLink:(r,i)=>`<button data-schedule-link="${i}">Edit</button>`,statusLabel:r=>r,$:id=>els[id]};
vm.createContext(s);
vm.runInContext(slice('const hiddenChartSources=','// Presentation only:'),s);
vm.runInContext(slice('function renderAnnualShare(){','function scheduleLink('),s);
vm.runInContext(slice('let monthlySort=','function renderTable(){'),s);
vm.runInContext(php.split('\n').find(l=>l.startsWith("$('chartLegend').addEventListener('click'")),s);
const run=code=>vm.runInContext(code,s);
s.EnergyCategories={idFor:r=>r===data[0]||r===data[1]?'custom':'',labelFor:r=>r===data[0]||r===data[1]?'Custom purpose':''};
const original=JSON.stringify(data), rows=()=>Array.from(els.table.innerHTML.matchAll(/data-monthly-appliance="(\d+)"/g),m=>Number(m[1]));
run('renderChart();renderAnnualShare();renderMonthlyConsumption()');
assert.ok(els.categoryShare.innerHTML.includes('Custom purpose')&&els.categoryShare.innerHTML.includes('144.5 kWh'));
assert.deepEqual(rows(),[0,2,1,7,5]);assert.ok(els.table.innerHTML.includes('aria-sort="descending"'));assert.equal(els.monthlySortColumn.value,'13');
assert.ok(els.monthlyShowTotal.checked);
assert.ok(els.chart.innerHTML.includes('monthly-total-area'));
assert.ok(els.chartLegend.innerHTML.includes('monthly-total-key'));
const tableTotal=()=>els.table.innerHTML.match(/<tr class="total">.*?<\/tr>/)[0];
const firstTotal=tableTotal();
const expected=Array(12).fill(22.06);
assert.deepEqual(Array.from(run('monthlyModelledTotals(data.map(r=>({a:calc(r)})))')).map(v=>Math.round(v*100)/100),expected);
assert.ok(firstTotal.includes('22.1')&&firstTotal.includes('264.7'));
els.monthlyShowTotal.checked=true;els.monthlyShowTotal.listeners.change();
const area=()=>els.chart.innerHTML.match(/<polygon class="monthly-total-area"[^>]+>/)?.[0];
assert.ok(area());assert.ok(els.chartLegend.innerHTML.includes('monthly-total-key'));
assert.ok(els.chart.innerHTML.indexOf('monthly-total-area')<els.chart.innerHTML.indexOf('stroke-width="2.5"'));
const points=area().match(/points="([^"]+)"/)[1].split(' ').map(p=>p.split(',').map(Number));
const axisMax=Number([...els.chart.innerHTML.matchAll(/text-anchor="end"[^>]*>([^<]+)<\/text>/g)].at(-1)[1]);
assert.ok(axisMax>=22.06);
assert.ok(Math.abs((255-points[1][1])/(255-15)*axisMax-22.06)<1e-8);
const metrics=()=>Array.from(els.metrics.innerHTML.matchAll(/<b>([^<]+)<\/b>/g),m=>m[1]);
const fullArea=area();assert.deepEqual(metrics(),['264.7 kWh','22.1 kWh','132.4 kWh','132.4 kWh']);
els.chartLegend.listeners.click({target:{closest:()=>({dataset:{toggleSource:'0'}})}});assert.notEqual(area(),fullArea);assert.ok(els.categoryShare.innerHTML.includes('24 kWh'));
assert.deepEqual(metrics(),['144.2 kWh','12 kWh','72.1 kWh','72.1 kWh']);
assert.notEqual(tableTotal(),firstTotal);
assert.ok(tableTotal().includes('12')&&tableTotal().includes('144.2'));
assert.match(els.table.innerHTML,/<tr class="monthly-excluded" data-monthly-appliance="0"[^>]*>.*?10/);
assert.match(els.chartLegend.innerHTML,/data-toggle-source="0" aria-pressed="false"[^>]*>.*?<b>—<\/b>/);
assert.ok(!els.annualShare.innerHTML.includes('Zeta 12'));
assert.ok(els.annualShare.innerHTML.includes('Alpha 10'));
const filteredPoints=area().match(/points="([^"]+)"/)[1].split(' ').map(p=>p.split(',').map(Number));
assert.ok(Math.abs((255-filteredPoints[1][1])/(255-15)*axisMax-12.02)<1e-8);
run('hiddenChartSources.add(data[1]);hiddenChartSources.add(data[2]);hiddenChartSources.add(data[7]);renderChart();renderAnnualShare();renderMonthlyConsumption()');
assert.deepEqual(metrics(),['0 kWh','0 kWh','0 kWh','0 kWh']);
assert.match(els.annualShare.innerHTML,/s_a52300000001/);
assert.equal((els.chartLegend.innerHTML.match(/data-toggle-source=/g)||[]).length,4);
assert.ok(tableTotal().includes('>0</td>'));
assert.ok(area().match(/points="([^"]+)"/)[1].split(' ').every(p=>Number(p.split(',')[1])===255));
run('hiddenChartSources.delete(data[0]);hiddenChartSources.delete(data[1]);hiddenChartSources.delete(data[2]);hiddenChartSources.delete(data[7]);renderChart();renderAnnualShare();renderMonthlyConsumption()');
assert.equal(tableTotal(),firstTotal);assert.equal(area(),fullArea);assert.deepEqual(metrics(),['264.7 kWh','22.1 kWh','132.4 kWh','132.4 kWh']);
els.monthlyShowTotal.checked=false;els.monthlyShowTotal.listeners.change();assert.equal(area(),undefined);
els.monthlyShowInactive.checked=true;els.monthlyShowInactive.listeners.change();assert.deepEqual(rows(),[0,2,1,7,3,4,5]);assert.equal(tableTotal(),firstTotal);
const header=column=>els.table.listeners.click({target:{closest:()=>({dataset:{monthlySort:String(column)}})}});
header(1);assert.deepEqual(rows(),[0,2,1,7,3,4,5]);assert.ok(els.table.innerHTML.includes('aria-sort="descending"'));
header(1);assert.deepEqual(rows(),[7,1,2,0,3,4,5]);assert.ok(els.table.innerHTML.includes('aria-sort="ascending"'));
header(13);assert.deepEqual(rows(),[0,2,1,7,3,4,5]);header(13);assert.deepEqual(rows(),[7,3,4,1,2,0,5]);
header(0);assert.deepEqual(rows(),[1,2,7,3,5,4,0]);header(0);assert.deepEqual(rows(),[0,4,5,3,7,2,1]);
els.monthlySortColumn.listeners.change({target:{value:'14'}});assert.deepEqual(rows(),[0,1,2,3,4,5,7]); // equal high-tariff values; missing last
els.monthlySortDirection.listeners.click();assert.deepEqual(rows(),[0,1,2,3,4,5,7]);
assert.equal(tableTotal(),firstTotal);assert.equal(JSON.stringify(data),original);
els.monthlyShowInactive.checked=false;els.monthlyShowInactive.listeners.change();assert.deepEqual(rows(),[0,1,2,5,7]);
assert.match(php,/id="monthlyShowTotal" type="checkbox" autocomplete="off" checked/);assert.match(php,/id="monthlyShowInactive" type="checkbox" autocomplete="off"/);
assert.match(workspace,/overview.append\(metrics,chart,consumption\)/);assert.ok(!workspace.includes("view('consumption',"));
assert.match(workspace,/if\(id==='consumption'\)id='overview'/);
const translations=JSON.parse(read('translations.json'));for(let i=1;i<=8;i++)assert.ok(translations['s_a6500000000'+i]?.sv);
// Equal nonzero totals and inactive zero-consumption ties use alphabetical order.
map.set(data[2],map.get(data[0]));data[3].name='Zulu inactive';data[4].name='Alpha unused';
els.monthlyShowInactive.checked=true;run('monthlySort={column:13,direction:-1};renderMonthlyConsumption()');
assert.deepEqual(rows(),[2,0,1,4,7,3,5]);
assert.equal(els.monthlySortColumn.value,'13');
console.log('PASS monthly overview: exact sum, axis, hidden legends, inactive filter, sorting, selected chart totals and metrics, shared pie, grey rows, selected table totals and configuration isolation.');
const grouped=run(`annualCategoryItems([
 {r:{name:'same',status:'active',category:'a'},a:[10,20]},
 {r:{name:'same',status:'active',category:'a'},a:[1,2]},
 {r:{name:'same',status:'active',category:'b'},a:[4]},
 {r:{name:'same',status:'active'},a:[5]},
 {r:{name:'ignored',status:'inactive',category:'a'},a:[100]},
 {r:{name:'ignored',status:'active',category:'b'},a:[100],hidden:true}
],{idFor:r=>r.category,labelFor:r=>r.category?'Same label':''})`);
assert.deepEqual(JSON.parse(JSON.stringify(grouped.map(x=>[x.id,x.kwh]))),[['a',33],['',5],['b',4]]);
console.log('PASS category ID grouping, uncategorised, duplicate labels, hidden/inactive sources.');
