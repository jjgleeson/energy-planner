'use strict';
// Run the actual browser review module against its real rule engine and a
// minimal DOM, with controlled register responses and a working draft.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const R=require('../public/configuration-review-engine.js');
class Element{
 constructor(tag){this.tagName=tag.toUpperCase();this.dataset={};this.children=[];this._text='';this.hidden=false;this.value='';this.checked=false;}
 set textContent(text){this._text=String(text);this.children=[];}
 get textContent(){return this._text+this.children.map(c=>typeof c==='string'?c:c.textContent).join(' ');}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this._text='';this.children=children;}
 setAttribute(){}
}
const base={monitorId:'a'.repeat(32),name:'Radiator',status:'active',roomId:'room',modelKind:'thermal',method:'resistance',power:1000,duty:100,scale:100,loss:20,mass:.4,backgroundMode:'outdoor',gain:0,months:Array(12).fill(true),scheduleBackground:{enabled:true,temp:20},periodsEnabled:true,periods:[],modelDetails:'Model 123'};
const room={id:'room',name:'Room',length:4,width:4,height:2.4};
const script=fs.readFileSync(__dirname+'/../public/configuration-review.js','utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({ready=true,engine=R,data=[base],failed=false,language='en',phase='L2'}={}){
 const view=new Element('section'),fallback=new Element('section');view.append(fallback);
 const scope={property_id:1,configuration_id:2,configuration_revision:3,ready};
 let request,opened;
 const ctx={document:{createElement:t=>new Element(t),getElementById:id=>id==='view-review'?view:id==='reviewFallback'?fallback:null,querySelector:()=>({content:'csrf'})},localStorage:{getItem:()=>null,setItem(){}},
  console:{error(){}},I18n:{language,resolve:x=>x,token:x=>x,onChange(){}},statusLabel:x=>x,
  Option:class extends Element{constructor(txt,val){super('option');this.textContent=txt;this.value=val;}},
  setTimeout,clearTimeout,AbortController,ConfigurationReviewEngine:engine,
  data,roomCatalogue:[room],dailySettings:{zone:'SE3',postcode:'12345',high:0,low:0,markup:0,energyTax:36},
  weather:{temps:Array(12).fill(5),diurnal:Array(12).fill(0),daily:0},
  tariff:{year:2026,start:'06:00',end:'22:00',weekdays:Array(7).fill(true),months:Array(12).fill(true)},
  EnergyHomeWizardScope:()=>scope,EnergyCategoryScope:()=>({name:'Home'}),EnergyCategories:{idFor:()=>'heating'},
  EnergyOpenAppliance:(...args)=>{opened=args;},
  fetch:()=>new Promise((resolve,reject)=>{request=()=>failed?reject(Error('offline')):resolve({ok:true,json:async()=>({rows:data.map(r=>({id:r.monitorId,phase,group_number:'4'}))})});})};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(script,ctx);
 const elements=(root=view)=>[root,...root.children.filter(c=>typeof c!=='string').flatMap(c=>elements(c))];
 return {view,fallback,ctx,scope,elements,finish:async()=>{if(request){request();await settle();}},opened:()=>opened};
}
(async()=>{
 let f=fixture();
 assert.equal(f.fallback.hidden,true);
 const overview=f.elements().find(x=>x.id==='reviewSummaryPanel'),detail=f.elements().find(x=>x.id==='reviewDetailsPanel');
 assert.equal(overview.dataset.foldDefault,'open');assert.equal(detail.dataset.foldDefault,undefined);
 assert.ok(f.elements(overview).some(x=>x.className==='ep-review-summary'));
 assert.ok(f.elements(overview).some(x=>x.className==='ep-review-coverage'));
 assert.ok(f.elements(detail).some(x=>x.className==='ep-review-toolbar'));
 assert.ok(f.elements(detail).some(x=>x.className==='ep-review-list'));
 assert.ok(!f.elements(overview).some(x=>x.className==='ep-review-toolbar'));
 assert.match(f.view.textContent,/Loading saved electrical register/);
 assert.doesNotMatch(f.view.textContent,/All applicable configuration checks completed/);
 await f.finish();
 assert.match(f.view.textContent,/No issues found. All applicable configuration checks completed/);
 assert.match(f.view.textContent,/Checked 1 appliances \(1 active, 0 inactive, 0 other\), 1 spaces/);
 assert.match(f.view.textContent,/Electrical register checked: 1 saved appliances/);
 f=fixture({data:[{...base,scheduleBackground:{enabled:false,temp:20}},{...base,monitorId:'b'.repeat(32),name:'Unused heater',status:'inactive',modelDetails:''}]});
 await f.finish();assert.match(f.view.textContent,/Checked 2 appliances \(1 active, 1 inactive, 0 other\)/);
 assert.match(f.view.textContent,/Active appliance has no enabled operating schedule/);
 assert.match(f.view.textContent,/Model details not entered/);
 assert.doesNotMatch(f.view.textContent,/All applicable configuration checks completed/);
 f.elements().find(e=>e.className==='ep-review-link').onclick();
 assert.equal(f.opened()[0],base.monitorId);
 const type=f.elements().find(e=>e.id==='reviewFindingType');
 assert.ok(type.children.some(e=>e.textContent==='Model details not entered (1)'));
 assert.ok(type.children.some(e=>e.textContent==='Active appliance has no enabled operating schedule (1)'));
 type.value=type.children.find(e=>e.textContent==='Model details not entered (1)').value;type.onchange();
 assert.equal(f.elements().filter(e=>e.tagName==='ARTICLE').length,1);
 assert.match(f.elements().find(e=>e.tagName==='ARTICLE').textContent,/Unused heater/);
 // Changing another filter leaves a selected finding type at zero, not all.
 const severity=f.elements().find(e=>e.tagName==='SELECT'&&e.children.some(c=>c.value==='warning'));
 severity.value='warning';severity.onchange();
 assert.ok(type.children.some(e=>e.textContent==='Model details not entered (0)'));
 assert.equal(f.elements().filter(e=>e.tagName==='ARTICLE').length,0);
 f.elements().find(e=>e.tagName==='BUTTON'&&e.textContent==='Reset filters').onclick();
 assert.equal(type.value,'all');assert.equal(f.elements().filter(e=>e.tagName==='ARTICLE').length,2);
 const search=f.elements().find(e=>e.type==='search');search.value='unmatched string';search.oninput();
 assert.match(f.view.textContent,/No findings match these filters. 2 total findings exist/);
 f.elements().find(e=>e.tagName==='BUTTON'&&e.textContent==='Reset filters').onclick();
 assert.match(f.view.textContent,/Active appliance has no enabled operating schedule/);
 for(const e of f.elements().filter(e=>e.tagName==='BUTTON'&&e.textContent==='Acknowledge'))e.onclick();
 assert.match(f.view.textContent,/No unacknowledged findings. 2 acknowledged findings remain/);
 f=fixture({phase:'Unknown',data:[base,{...base,monitorId:'b'.repeat(32),name:'Other heater',status:'inactive',modelDetails:''}]});
 await f.finish();
 const phaseOption=f.elements().find(e=>e.id==='reviewFindingType').children.find(e=>e.textContent==='Electrical phase unknown (choose None if not applicable) (2)');
 assert.ok(phaseOption);
 const phaseSelect=f.elements().find(e=>e.id==='reviewFindingType');phaseSelect.value=phaseOption.value;phaseSelect.onchange();
 assert.equal(f.elements().filter(e=>e.tagName==='ARTICLE').length,2);
 for(const row of f.elements().filter(e=>e.tagName==='ARTICLE'))assert.match(row.textContent,/Electrical phase unknown/);
 f.elements().filter(e=>e.tagName==='BUTTON'&&e.textContent==='Acknowledge')[0].onclick();
 assert.ok(phaseSelect.children.some(e=>e.textContent==='Electrical phase unknown (choose None if not applicable) (1)'));
 assert.equal(f.elements().filter(e=>e.tagName==='ARTICLE').length,1);
 f=fixture({failed:true});await f.finish();
 assert.match(f.view.textContent,/Electrical register unavailable/);
 assert.match(f.view.textContent,/No issues found in the checks completed so far/);
 assert.doesNotMatch(f.view.textContent,/All applicable configuration checks completed/);
 f=fixture({engine:{}});await f.finish();assert.match(f.view.textContent,/Review could not be completed/);assert.doesNotMatch(f.view.textContent,/All applicable configuration checks completed/);
 f=fixture({ready:false});assert.match(f.view.textContent,/No checks have been completed yet/);
 f=fixture({language:'sv'});await f.finish();assert.match(f.view.textContent,/Inga problem hittades/);assert.match(f.view.textContent,/Alla fyndtyper/);
 console.log('PASS review UI: real engine, pending register, all-clear coverage, active unscheduled appliance, inactive missing details, editor links, filters, acknowledgements, API and engine errors, missing property and Swedish.');
})().catch(err=>{console.error(err);process.exitCode=1;});
