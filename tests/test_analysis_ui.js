/* Lightweight DOM-contract smoke tests. Real-layout/browser tests remain separate. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const T=require('../public/thermal-engine.js'),A=require('../public/analysis-engine.js'),W=require('../public/weather-calibration.js');
const {context,cases}=require('./thermal-regression.json');
class Element{
 constructor(tag,text=''){this.tag=tag;this.dataset={};this.text=text;this.children=[];this.value='';this.disabled=false;this.hidden=false;this.style={};this.validity={valid:true};this.attributes={};this.className='';this.classList={add:(s)=>this.className+=' '+s,toggle:()=>{}};}
 get textContent(){return this.text+this.children.map(x=>x.textContent).join('');}
 set textContent(t){this.text=String(t);this.children=[];}
 append(...nodes){for(const x of nodes){const n=typeof x==='string'?new Element('#text',x):x;n.parent=this;this.children.push(n);}}
 insertBefore(n,ref){n.parent=this;this.children.splice(this.children.indexOf(ref),0,n);}
 replaceChildren(...nodes){this.children=[];this.text='';this.append(...nodes);if(this.tag==='select')this.value=nodes[0]?.value??'';}
 setAttribute(k,v){this.attributes[k]=v;}
 querySelector(q){return walk(this).find(n=>q.startsWith('.')&&n.className.split(/\s+/).includes(q.slice(1)))||null;}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
}
const walk=e=>[e,...e.children.flatMap(walk)],find=(e,tag,text)=>{const x=walk(e).find(n=>n.tag===tag&&n.text===text);assert.ok(x,'Missing '+text);return x;};
const views={'view-comparison':new Element('section'),'view-calibration':new Element('section'),'cloudActive':new Element('div')};
const daily={high:80,low:20,tariffVat:true};
const saved=[{...context,daily,rooms:context.rooms,data:[cases[0].r,cases[1].r]},{...context,daily,rooms:context.rooms,data:[{...cases[0].r,periodsEnabled:false},cases[1].r]}];
let scope={propertyId:1,propertyRevision:1,rooms:context.rooms,configId:1,ready:true,configs:[{id:1,name:'Baseline',revision:1},{id:2,name:'Alternative',revision:1}]};
saved.forEach(s=>s.data.forEach((r,i)=>r.monitorId=(i+1).toString().repeat(32)));
const year=2025,plan=W.target(year,[150,150,150,...Array(9).fill(null)],0,Date.UTC(2026,0,1)/1000);
const weather={times:[],temperatures:[],source:'fixture weather'};
for(let t=plan.first;t<plan.last;t+=3600){weather.times.push(t);weather.temperatures.push(0);}
const before=JSON.stringify(saved),calls=[];let workerMessages=[];
class Worker{
 constructor(){this.dead=false;}
 postMessage(data){workerMessages.push(data.kind);if(this.dead)return;const result=data.kind==='validate'?W.compare(data.snapshot,data.weather,data.plan):W.fit(data.snapshot,data.weather,data.plan);this.onmessage({data:{result}});}
 terminate(){this.dead=true;}
}

const sandbox={
 document:{getElementById:id=>views[id],querySelector:()=>({content:'fixture-csrf'}),createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag),createTextNode:s=>new Element('#text',s),body:new Element('body')},
 I18n:{language:'en',resolve:x=>x,serverError:x=>x,onChange:()=>{}},
 Option:function(text,value){const e=new Element('option',text);e.value=value;return e;},
 MutationObserver:class{observe(){}},confirm:()=>true,EnergyAnalysisModel:A,EnergyThermal:T,EnergyWeatherCalibration:W,Worker,structuredClone,validateConfiguration:()=>{},Intl,Date,JSON,Number,Array,Promise,Math,URL,Blob,setTimeout,
 fetch:async(_,params)=>{const r=JSON.parse(params.body);calls.push(r);if(r.action==='weather_history')return {ok:true,json:async()=>weather};if(r.action==='calibration_apply')return {ok:true,json:async()=>({id:1,applied:r.appliance_ids})};assert.equal(r.action,'load');return {ok:true,json:async()=>({name:scope.configs[r.id-1].name,revision:1,property_id:1,energy:{status:'saved'},appliances:{revision:1,status:'saved'},snapshot:structuredClone(saved[r.id-1])})};}
};
sandbox.window=sandbox;sandbox.EnergyAnalysisCatalog=()=>scope;
(async()=>{
 vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../public/analysis-tools.js'),'utf8'),vm.createContext(sandbox));
 const c=views['view-comparison'],m=views['view-calibration'];
 await find(c,'button','Compare').onclick();assert.ok(c.textContent.includes('Annual comparison'));assert.ok(c.textContent.includes('Energy difference (B − A)'));assert.equal(calls.length,2);assert.equal(walk(c).filter(x=>x.className.split(/\s+/).includes('ep-analysis-panel')&&x.dataset.foldDefault==='open').length,2);
 assert.equal(walk(c).filter(x=>x.tag==='input').length,0);assert.ok(c.textContent.includes('Network cost difference (B − A)'));assert.ok(c.textContent.includes('Monthly network cost difference B − A (kr)'));assert.ok(!c.textContent.includes('kr/kWh'));
 const [ca,cb]=saved.map(s=>A.networkCosts(T.summarize(s),s.daily));const formatted=x=>x.toLocaleString('en-GB',{maximumFractionDigits:0})+' kr';assert.ok(c.textContent.includes(formatted(cb.total-ca.total)));
 saved.forEach(s=>s.daily={});await find(c,'button','Compare').onclick();assert.ok(c.textContent.includes('Network cost is unavailable.'));assert.ok(!c.textContent.includes('Monthly network cost difference B − A (kr)'));saved.forEach(s=>s.daily=daily);
 const fields=walk(m).filter(x=>x.tag==='input'&&x.type==='number');fields[0].value=String(year);fields[0].onchange();fields[1].value='0';fields[1].oninput();fields[2].value='150';fields[2].oninput();await find(m,'button','Compare with climate normals').onclick();assert.ok(m.textContent.includes('Climate-normal comparison (diagnostic)'));assert.ok(m.textContent.includes('1 / 12'));
 const selects=walk(m).filter(x=>x.tag==='select'),adjust=selects[3];adjust.value='0';const factor=walk(m).find(x=>x.tag==='input'&&x.value==='100');factor.value='80';find(m,'button','Run sensitivity trial').onclick();assert.ok(m.textContent.includes('Sensitivity trial (not saved)'));
 assert.equal(JSON.stringify(saved),before);
 // Main comparison is historical, not a forecast, and starts the actual worker.
 const truth=structuredClone(saved[0]);truth.data.forEach(r=>r.scale*=1.25);const observed=W.compare(truth,weather,plan).base;for(let i=0;i<3;i++){fields[i+2].value=String(observed[i]);fields[i+2].oninput();}
 const consent=walk(m).find(x=>x.type==='checkbox');consent.checked=true;consent.onchange();
 await find(m,'button','Validate with historical weather').onclick();
 assert.ok(m.textContent.includes('Historical model validation'));assert.ok(m.textContent.includes('fixture weather'));assert.ok(m.textContent.includes('3 / 12'));assert.ok(workerMessages.includes('validate'));
 assert.equal(find(m,'button','Preview automatic calibration').disabled,false);
 // Fitting uses the same weather already loaded by validation. Avoid overlapping room fixtures.
 assert.ok(calls.filter(r=>r.action==='weather_history').length===1);
 assert.ok(calls.every(r=>['load','weather_history'].includes(r.action)));
 await find(m,'button','Preview automatic calibration').onclick();assert.ok(workerMessages.includes('fit'));assert.ok(m.textContent.includes('Proposed thermal adjustments'));assert.equal(calls.filter(r=>r.action==='weather_history').length,1);assert.equal(calls.filter(r=>r.action==='calibration_apply').length,0);
 const apply=find(m,'button','Apply these shared parameters');await apply.onclick();
 const submitted=calls.find(r=>r.action==='calibration_apply');assert.ok(submitted.confirm_shared);assert.deepEqual(submitted.appliance_ids,saved[0].data.map(r=>r.monitorId));assert.ok(!('name' in submitted));assert.equal(JSON.stringify(saved),before);
scope={...scope,propertyId:2,configs:[]};sandbox.EnergyAnalysis.activate();assert.ok(!m.textContent.includes('Historical model validation'));assert.ok(find(c,'button','Compare').disabled);
 console.log('PASS scenario comparison, matched measurements, read-only sensitivity and property isolation DOM contract.');
})().catch(e=>{console.error(e);process.exitCode=1;});
