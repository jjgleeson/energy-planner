/* Exercise actual asynchronous data retrieval orchestration with controlled providers.
   No live location, meter, price or weather data. */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../public/daily-dashboard.html'),'utf8');
const slice=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const field=(value='')=>({value,hidden:true,disabled:false,textContent:'',className:'',checked:true});
const inputs={postcode:field('13647'),coords:field(),zone:field('SE3'),range:field('future'),high:field('30'),low:field('20'),markup:field('5'),energyTax:field('36'),tariffVat:field(),retryData:field(),taxInfo:field(),status:field()};
let deferred=null,fail=false,locates=0,painted=[],support=0;
const ctx={
 Date,Intl,document:{hidden:false,getElementById:id=>inputs[id]},window:{parent:{EnergyDaily:{}}},
 $:id=>inputs[id],readNum:id=>inputs[id].value===''?null:Number(inputs[id].value),
 locate:async()=>{locates++;if(deferred){const p=deferred;deferred=null;await p;}return {lat:59,lon:18,name:'Fixture'};},
 municipalityFor:async()=> 'Fixture',
 getWeather:async()=>{if(fail)throw Error('offline');return {map:new Map(),warnings:[]};},
 getPrices:async d=>({data:[d],error:fail?'offline':null}),
 getWarmupWeather:async()=>new Map(),hourlyPrices:x=>x,
 makeData:(weather,prices,days)=>days.map(day=>({day,temp:fail?null:3})),
 readSupport:()=>0,updateSupportEstimate:()=>support++,renderPropertyLabels:()=>{},store:()=>{},
 redraw:()=>painted.push(vm.runInContext('current.map(x=>x.day)',ctx)),
 clearResults:()=>vm.runInContext('current=[]',ctx),
};
vm.createContext(ctx);
vm.runInContext(slice("'use strict';","const fetchJSON=async"),ctx);
vm.runInContext(slice('async function update(){','const darkPalette='),ctx);
vm.runInContext(slice('const DATA_MAX_AGE','let legendConfigName;'),ctx);
const run=s=>vm.runInContext(s,ctx);
const flush=async()=>{for(let i=0;i<30&&run('fetching');i++)await new Promise(r=>setImmediate(r));assert.equal(run('fetching'),false);};
(async()=>{
 run('settingsKey="fixture";isActive=true;ensureFresh()');await flush();
 assert.equal(locates,1);assert.equal(painted.length,1);assert.equal(painted[0].length,2);assert.equal(inputs.retryData.hidden,true);
 run('ensureFresh()');await flush();assert.equal(locates,1);
 // Errors show retry, but successful cached requests do not need a button.
 fail=true;run('ensureFresh(true)');await flush();assert.equal(inputs.retryData.hidden,false);assert.equal(run('lastFetchOK'),false);
 fail=false;run('ensureFresh(true)');await flush();assert.equal(inputs.retryData.hidden,true);assert.equal(run('lastFetchOK'),true);
 // Old range must never paint after the user selects another range mid-request.
 const n=painted.length;let release;deferred=new Promise(r=>release=r);
 run('ensureFresh(true)');inputs.range.value='past';run('generation++;supportRequest++;lastFetchKey="";ensureFresh(true)');
 release();await flush();assert.equal(painted.length,n+1);assert.equal(painted.at(-1).length,7);assert.equal(run('pendingRefresh'),false);
 // Missing rates may show a status warning but should not prompt repeated network retries.
 inputs.high.value='';run('ensureFresh(true)');await flush();assert.equal(run('lastFetchOK'),true);assert.equal(inputs.retryData.hidden,true);
 ctx.document.hidden=true;const m=locates;run('ensureFresh(true)');assert.equal(locates,m);
 console.log('PASS actual async refresh, partial failure, retry, stale result rejection, coalescing, rate warning and hidden tab.');
})().catch(e=>{console.error(e);process.exitCode=1;});
