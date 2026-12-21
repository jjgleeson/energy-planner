'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(__dirname+'/../public/'+f,'utf8');
const ws=read('workspace.js'), form=read('property-settings.js'), account=read('account.js'), css=read('release-v51.css'), scheduleCss=read('workspace.css'), dash=read('dashboard.php'), dict=JSON.parse(read('translations.json'));
class Node {
 constructor(tag='div',cls='',text=''){this.tag=tag;this.className=cls;this.textContent=text;this.children=[];this.parentElement=null;this.disabled=false;this.attrs={};}
 append(...nodes){for(const node of nodes)this.insertBefore(node,null);}
 insertBefore(node,ref){if(node.parentElement){let old=node.parentElement.children;old.splice(old.indexOf(node),1);}const i=ref==null?this.children.length:this.children.indexOf(ref);assert.ok(i>=0);this.children.splice(i,0,node);node.parentElement=this;}
 after(node){let parent=this.parentElement;parent.insertBefore(node,parent.children[parent.children.indexOf(this)+1]||null);}
 querySelector(sel){for(const c of this.children){if(sel.startsWith('.')&&c.className.split(' ').includes(sel.slice(1)))return c;const inside=c.querySelector(sel);if(inside)return inside;}return null;}
 setAttribute(k,v){this.attrs[k]=v;}
}
const make=(...args)=>new Node(...args),el=(tag,txt)=>make(tag,'',txt);
const props=make('section'),head=make('div','ws-view-head'),help=make('a','ws-help'),heading=make('h2','', 'Properties'),notice=make('p','model-notice'),climate=make('section','panel'),toolbar=make('div','toolbar'),newBtn=make('button'),rename=make('button');
toolbar.append(newBtn,rename);head.append(heading,help);props.append(head,notice,climate);
const cloud=make('section');const ids={cloudNewProperty:newBtn,cloudRenameProperty:rename,'view-properties':props};
const document={getElementById(id){if(ids[id])return ids[id];function find(n){if(n.id===id)return n;for(const c of n.children){const f=find(c);if(f)return f;}return null;}return find(props);},activeElement:null};
const fetchButton=make('button'),fetchStatus=make('span'),thermal=make('input'),input=make('input');ids.propertyThermalairChanges=thermal;
let saves=0;
const sandbox={make,el,props,cloud,$:id=>document.getElementById(id),document,window:{savePropertyEnergy:()=>saves++},THERMAL_DEFAULTS:{airChanges:.5},dailySettings:{postcode:'13647'},fetchButton,fetchStatus,pending:false,contextEpoch:0,lastPid:0,last:{},inputs:{postcode:input},saveButtons:[],statusLabels:[]};
vm.createContext(sandbox);
// Run the production DOM reparenting snippet against a small deterministic DOM.
vm.runInContext(ws.slice(ws.indexOf('const management=cloud.querySelector'),ws.indexOf('const thPanel=make')),sandbox);
assert.equal(props.children[0],head);
assert.equal(props.children[1],notice);
assert.equal(props.children[2].id,'propertyManagement');
assert.equal(newBtn.parentElement,toolbar);assert.equal(rename.parentElement,toolbar);
assert.ok(document.getElementById('selectedPropertyName'));
// Run the production save-control creation, its placement and its actual sync logic.
vm.runInContext(form.slice(form.indexOf('function addSave('),form.indexOf("panel('properties'")),sandbox);
vm.runInContext(form.slice(form.indexOf('const propertyView='),form.indexOf('const d=el(')),sandbox);
assert.equal(head.children[0],heading);assert.equal(head.children[1].className,'property-save-bar');assert.equal(head.children[2],help);
assert.equal(props.children.filter(n=>n.className==='property-save-bar').length,0);
vm.runInContext(form.slice(form.indexOf('function sync(state=last)'),form.indexOf('window.PropertySettings=')),sandbox);
const sync=state=>sandbox.sync(state),button=sandbox.saveButtons[0],label=sandbox.statusLabels[0],name=document.getElementById('selectedPropertyName');
assert.equal(button.disabled,true);
sync({disabled:true,dirty:true});assert.equal(name.textContent,'—');assert.equal(button.disabled,true);
sync({propertyId:1,name:'My home',status:'saved',dirty:false,disabled:false});assert.equal(name.textContent,'My home');assert.equal(button.disabled,true);assert.equal(label.textContent,'\ue100s_e3f40b1e1d56\ue101');
sync({propertyId:1,name:'My home',status:'saved',dirty:true,disabled:false});assert.equal(button.disabled,false);assert.equal(label.textContent,'\ue100s_58624c0d5007\ue101');button.onclick();assert.equal(saves,1);
sync({propertyId:1,name:'My home renamed',status:'saved',dirty:false,disabled:false});assert.equal(name.textContent,'My home renamed');assert.equal(button.disabled,true);
sync({propertyId:2,name:'Other property',status:'conflict',dirty:true,disabled:true});assert.equal(name.textContent,'Other property');assert.equal(button.disabled,true);assert.equal(label.textContent,'\ue100s_0216c8b21636\ue101');
sync({propertyId:2,name:'Other property',status:'saved',dirty:true,disabled:true});assert.equal(button.disabled,true);
// The unchanged property-level dirty calculation deliberately excludes scenario-only values.
const base={weather:{temps:[1]},tariff:{},daily:{postcode:'13647'},thermalDefaults:{airChanges:.5},data:[{status:'active'}]};
const clone=x=>JSON.parse(JSON.stringify(x));
const ctx={settings:clone(base),energyBase:{settings:clone(base)},cleanDailySettings:x=>x,cleanThermalDefaults:x=>x};
ctx.snapshot=()=>ctx.settings;vm.createContext(ctx);
vm.runInContext(account.slice(account.indexOf('const energyPart='),account.indexOf('function confirmShared(')),ctx);
assert.equal(ctx.sharedChanged(),false);
ctx.settings.data[0].status='inactive';ctx.settings.data[0].periods=[{start:0}];assert.equal(ctx.sharedChanged(),false);
ctx.settings.daily.postcode='12345';assert.equal(ctx.sharedChanged(),true);
ctx.settings=clone(base);ctx.settings.thermalDefaults.airChanges=1;assert.equal(ctx.sharedChanged(),true);
assert.equal(dict.s_189f05ab168c.en,'Daily operating schedule');assert.equal(dict.s_189f05ab168c.sv,'Dagligt driftschema');
assert.equal(dict.s_a52200000001.en,'Selected property');assert.equal(dict.s_a52200000001.sv,'Vald fastighet');
assert.match(dash,/<details class="panel" id="scheduleGraphic"><summary class="sg-head">/);
assert.match(dash,/\.sg-head\{background:var\(--card\);color:var\(--ink\)/);
assert.match(scheduleCss,/\.sg-description\{display:block;color:var\(--muted\)/);
assert.match(scheduleCss,/\.sg-title\{display:block;font-weight:650;font-size:18px/);
assert.match(css,/\.property-save-bar button:disabled\{/);
console.log('PASS Properties heading/management/save placement, selected property, clean/dirty/locked/conflict states, configuration-only edits, unchanged save action, bilingual schedule surface and title.');
