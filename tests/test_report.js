'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../public/report.js'),'utf8');
const dict=JSON.parse(fs.readFileSync(path.join(__dirname,'../public/translations.json'),'utf8'));
const context={console,AbortController,setTimeout,clearTimeout,document:{querySelector:()=>({content:'test-csrf'})}};
const appliance=(name,monitorId,status,model=true)=>({name,monitorId,status,model,method:'resistance',power:1000,duty:100,scale:100,months:Array(12).fill(true),roomId:'room'});
const A=appliance('Active current name','a','active'), B=appliance('Inactive appliance','b','inactive'), C=appliance('Unmodelled appliance','c','active',false), D=appliance('Active no results','d','active'), U=appliance('Active unsaved','u','active'), E=appliance('Unused appliance','e','unused');
A.standbyWatts=12.5;
A.modelDetails='Exact model <script>\nhttps://example.com/manual';
const rows=[
 {id:'a',name:'Active saved name',room:'Kök',phase:'L1',group_number:'007',rated_w:1000},
 {id:'b',name:B.name,room:'Garage',phase:'L1 + L2',group_number:'4',rated_w:2000},
 {id:'c',name:C.name,room:'Kök',phase:'L2',group_number:'8',rated_w:800},
 {id:'d',name:D.name,room:'Kök',phase:'L3',group_number:'',rated_w:null},
 {id:'e',name:'<Unsafe & text>',room:'Kök',phase:'Unknown',group_number:'<script>',rated_w:123},
];
Object.assign(context,{
 esc:v=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'),
 I18n:{language:'en',rawText:()=>'',token:k=>k},
 data:[A,B,C,D,U,E],calc:r=>r===A?Array(12).fill(10):r===U?Array(12).fill(0):null,
 tariffResults:new Map([[A,{high:60}],[U,{high:0}]]),sourceColour:()=> '#123456',
 M:['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],sum:v=>v.reduce((a,b)=>a+b,0),
 $:()=>({querySelectorAll:()=>[],selectedOptions:[]}),
 EnergyThermal:{hasModel:r=>r.model,isElectric:()=>false,standbyPower:r=>r.standbyWatts||0},statusLabel:s=>s,monthlyChartSVG:()=>'<svg></svg>',
 scheduleValid:()=>false,thermalValues:()=>({loss:10,mass:1}),backgroundMode:()=> 'fixed',diagnostics:new Map(),
 roomCatalogue:[{id:'room',name:'Kök'}],zoneGeometry:()=>({area:20,volume:50}),
 weather:{temps:Array(12).fill(10),diurnal:Array(12).fill(2),daily:1},tariff:{year:2026,start:'06',end:'22',weekdays:[],months:[]},
 window:{ENERGY_PLANNER_VERSION:'1.1.1'},
 fmt:v=>String(v),pct:v=>v+'%',EnergyCategories:{idFor:r=>r===A?'custom':'',labelFor:r=>r===A?'User <category>':''},
});
vm.createContext(context);
const dashboard=fs.readFileSync(path.join(__dirname,'../public/dashboard.php'),'utf8');
vm.runInContext(dashboard.slice(dashboard.indexOf('function annualCategoryItems('),dashboard.indexOf('function renderCategoryShare(')),context);
vm.runInContext(dashboard.slice(dashboard.indexOf('function scheduleStateColour('),dashboard.indexOf('function electricGraphic(')),context);

vm.runInContext(src.slice(src.indexOf('const E='),src.indexOf('const dialog='))+'\n;globalThis.testReport={mainsPhaseRows, mainsHTML, reportHTML, loadReportRegister};',context);
const {mainsPhaseRows,mainsHTML,reportHTML,loadReportRegister}=context.testReport;
const same=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),b);
same(mainsPhaseRows(rows),[
 {phase:'L1',count:2,rated:2000,partial:false},{phase:'L2',count:2,rated:1800,partial:false},{phase:'L3',count:1,rated:null,partial:true},
]);
same(mainsPhaseRows([]),['L1','L2','L3'].map(phase=>({phase,count:0,rated:0,partial:false})));
same(mainsPhaseRows([{phase:'3 phases',rated_w:4000}]),['L1','L2','L3'].map(phase=>({phase,count:1,rated:4000/3,partial:false})));
const localise=(html,lang)=>html.replace(/\uE100([^\uE101]+)\uE101/g,(_,key)=>{assert.ok(dict[key],key);return dict[key][lang];});
const stove={name:'Tiled stove',phase:'None',rated_w:1500,room:'Vardagsrum'};
same(mainsPhaseRows([stove]),JSON.parse(JSON.stringify(mainsPhaseRows([]))));
const stoveReport=localise(mainsHTML({rows:[stove]}),'en');
assert.ok(stoveReport.includes('Tiled stove')&&stoveReport.includes('>None<'));
assert.ok(!stoveReport.includes('Appliances with unassigned phase: 1'));
const before=JSON.stringify(context.data),raw=reportHTML({rows,dirty:true}),html=localise(raw,'en');
assert.ok(html.includes('Appliance model details:')&&html.includes('Exact model &lt;script&gt;')&&html.includes('href="https://example.com/manual"'));
assert.ok(html.includes('Modelled annual consumption by category')&&html.includes('User &lt;category&gt;')&&html.includes('120 kWh · 100%'));
const month=html.split('<table class="wide monthly">')[1].split('</table>')[0];
for(const r of [A,D,U])assert.ok(month.includes(r.name),r.name);
for(const r of [B,C,E])assert.ok(!month.includes(r.name),r.name);
assert.ok(month.includes('120'));
const mains=html.split('<h2>Distribution board and phases</h2>')[1];
assert.ok(mains.includes('Phase summary'));assert.ok(mains.includes('Appliance and phase register'));
for(const r of rows.slice(0,4))assert.ok(mains.includes(r.name),r.name);
assert.ok(!mains.includes(U.name));
assert.ok(mains.includes('2,000')&&mains.includes('1,800')&&mains.includes('—'));
assert.ok(mains.includes('Appliances with unassigned phase: 1'));
assert.ok(mains.includes('assuming equal distribution between assigned phases'));
assert.ok(localise(raw,'sv').includes('antagandet att effekten fördelas lika mellan tilldelade faser'));
same(mainsPhaseRows([{phase:'L1 + L3',rated_w:1200},{phase:'L1',rated_w:null}]),[{phase:'L1',count:2,rated:600,partial:true},{phase:'L2',count:0,rated:0,partial:false},{phase:'L3',count:1,rated:600,partial:false}]);
assert.ok(mains.includes('&lt;Unsafe &amp; text&gt;')&&mains.includes('&lt;script&gt;'));
assert.ok(mains.includes('unsaved appliance changes'));
const cards=html.split('<article class="device-card">');
assert.ok(cards[1].includes('<dt>Standby power (W)</dt><dd>12.50 W</dd>')||cards[1].includes('<dt>Standby power (W)</dt><dd>12.5 W</dd>'));
assert.ok(localise(raw,'sv').includes('Standbyeffekt (W)'));
assert.ok(cards[1].includes(A.name)&&cards[1].includes('<dt>Phase</dt><dd>L1</dd>')&&cards[1].includes('<dt>Group number</dt><dd>007</dd>'));
assert.ok(cards[2].includes(D.name)&&cards[2].includes('<dt>Phase</dt><dd>L3</dd>')&&cards[2].includes('<dt>Group number</dt><dd>—</dd>'));
assert.ok(cards[3].includes(U.name)&&cards[3].includes('<dt>Phase</dt><dd>—</dd>'));
assert.equal(JSON.stringify(context.data),before);
assert.ok(localise(raw,'sv').includes('Elcentral och faser'));
assert.ok(localise(mainsHTML({rows:null,reason:'unavailable'}),'en').includes('unavailable'));
assert.ok(!mainsHTML({rows:null,reason:'unavailable'}).includes('mains-summary'));
assert.ok(localise(mainsHTML({rows:[]}),'en').includes('No saved appliances'));
assert.ok(localise(reportHTML({rows:null}),'en').includes('Active current name'));
// Production electrical preview logic is shared by the report and the app.
const T=require('../public/thermal-engine');
const short={...A,name:'Microwave',modelKind:'cycle',cycleKwh:.1,cycleMinutes:3,standbyWatts:1,cycleSchedule:{periods:[{start:18,days:[1]}]}};
const fixedAppliance={...A,name:'Projector',modelKind:'fixed',operatingWatts:2,fixedSchedule:{continuous:true,periods:[{start:16,end:20,watts:83,days:[1]}]}};
const oldData=context.data,oldEngine=context.EnergyThermal,oldCalc=context.calc,oldResults=context.tariffResults,oldValid=context.scheduleValid;
Object.assign(context,{data:[short,fixedAppliance],EnergyThermal:T,calc:()=>Array(12).fill(10),tariffResults:new Map([[short,{high:20}],[fixedAppliance,{high:30}]]),scheduleValid:T.electricalReady,electricSummary:()=>'',energyModelLabel:r=>r.modelKind,clock:h=>String(Math.floor(h))+':'+String(Math.round((h%1)*60)).padStart(2,'0')});
const scheduleReport=localise(reportHTML({rows:[]}),'en');
assert.match(scheduleReport,/data-schedule-state="standby"[^>]+fill="#b6c8db"/);
assert.match(scheduleReport,/data-schedule-state="scheduled"[^>]+fill="#287fc4"/);
assert.match(scheduleReport,/data-schedule-state="continuous"[^>]+fill="#197e8c"/);
assert.match(scheduleReport,/18:00–18:03/);
assert.match(scheduleReport,/\.new-page\{break-before:auto\}/);
assert.match(scheduleReport,/class="report-section new-page monthly-section"/);
Object.assign(context,{data:oldData,EnergyThermal:oldEngine,calc:oldCalc,tariffResults:oldResults,scheduleValid:oldValid});
(async()=>{
 const scope={property_id:42,configuration_id:5,ready:true,dirty:true};
 let got;context.fetch=async(url,opts)=>{got={url,opts};return {ok:true,json:async()=>({rows})};};
 same(await loadReportRegister(scope),{rows,dirty:true});assert.equal(got.url,'api.php');
 same(JSON.parse(got.opts.body),{action:'hw_register',property_id:42,configuration_id:5});
 assert.equal(got.opts.headers['X-CSRF-Token'],'test-csrf');
 context.fetch=async()=>{throw Error('offline');};
 same(await loadReportRegister(scope),{rows:null,reason:'unavailable'});
 context.fetch=async()=>({ok:true,json:async()=>({rows:[rows[0],rows[0]]})});
 same(await loadReportRegister(scope),{rows:null,reason:'unavailable'});
 same(await loadReportRegister({}),{rows:null,reason:'no_property'});
 console.log('PASS report: active-only table, stable appliance IDs, full saved electrical register, multi-phase and missing power, bilingual labels, scoped read and unavailable/unsaved data.');
})().catch(err=>{console.error(err);process.exitCode=1;});
