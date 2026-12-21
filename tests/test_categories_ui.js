'use strict';
// Run the production category view and its expansion/edit callbacks against a
// lightweight DOM and a property-owned saved category state.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
class El{
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this._text='';this.hidden=false;this.value='';this.dataset={};this.attributes={};this.classList={toggle(){}};}
 set textContent(v){this._text=String(v);this.children=[];}
 get textContent(){return this._text+this.children.map(c=>typeof c==='string'?c:c.textContent).join(' ');}
 append(...cs){for(const c of cs){if(typeof c!=='string')c.parent=this;this.children.push(c);}}
 replaceChildren(...cs){this._text='';this.children=[];this.append(...cs);}
 add(c){this.append(c);}
 setAttribute(k,v){this.attributes[k]=String(v);}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);}
 focus(){}
}
const view=new El('section');view.hidden=true; // no network access; saved state already available
const categories=[{id:'heating',en:'Heating',sv:'Värme',emoji:'🔥'},{id:'other',en:'Other',sv:'Övrigt',emoji:'📦'}];
const scope={propertyId:1,ready:true,name:'My home',state:{revision:1,categories,assignments:{a:'heating',b:'heating',missing:'heating'}}};
const rows=[{monitorId:'a',name:'Zeta radiator',roomId:'a1',status:'active'},{monitorId:'b',name:'Alpha radiator',roomId:'b1',status:'inactive'},{monitorId:'c',name:'Unassigned',roomId:'b1',status:'active'}];
let opened=null,langChanged;
const ctx={document:{getElementById:()=>view,createElement:t=>new El(t),querySelector:()=>({content:'csrf'}),querySelectorAll:()=>[]},
 I18n:{language:'en',resolve:x=>x,onChange:cb=>{langChanged=cb;}},statusLabel:x=>x,Option:class extends El{constructor(txt,val){super('option');this.textContent=txt;this.value=val;}},
 data:rows,roomCatalogue:[{id:'a1',name:'Vardagsrum'},{id:'b1',name:'Garage'}],EnergyCategoryScope:()=>scope,EnergyOpenAppliance:(...a)=>opened=a};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(fs.readFileSync(__dirname+'/../public/categories.js','utf8'),ctx);
assert.match(view.textContent,/Category list/);assert.doesNotMatch(view.textContent,/My home/);assert.equal(view.children[0].dataset.foldDefault,'open');
const all=(root=view)=>[root,...root.children.filter(c=>typeof c!=='string').flatMap(c=>all(c))];
const find=cls=>all().filter(e=>e.className===cls);
const first=()=>find('ep-category-members')[0],toggle=()=>find('ep-category-toggle')[0];
assert.ok(first().hidden);assert.equal(toggle().attributes['aria-expanded'],'false');
assert.equal(find('ep-category-count')[0].textContent,'3');
toggle().onclick();assert.equal(first().hidden,false);assert.equal(toggle().attributes['aria-expanded'],'true');
assert.equal(toggle().attributes['aria-controls'],first().id);
const links=find('ep-category-member-link');assert.deepEqual(links.map(e=>e.textContent),['Alpha radiator','Zeta radiator']);
assert.match(first().textContent,/Alpha radiator Garage inactive/);assert.match(first().textContent,/Zeta radiator Vardagsrum active/);
assert.match(first().textContent,/1 saved assignment/);assert.doesNotMatch(first().textContent,/Unassigned/);
links[0].onclick();assert.deepEqual(opened,['b','General']);
const before=JSON.stringify(scope.state);
rows[1].status='active';ctx.EnergyCategories.refresh();assert.equal(first().hidden,false);assert.match(first().textContent,/Alpha radiator Garage active/);
ctx.I18n.language='sv';langChanged();assert.equal(first().hidden,false);assert.match(toggle().textContent,/Värme/);
assert.equal(JSON.stringify(scope.state),before);
toggle().onclick();assert.equal(first().hidden,true);
toggle().onclick();scope.propertyId=2;scope.state={...scope.state,assignments:{}};ctx.EnergyCategories.refresh();
assert.ok(first().hidden);assert.match(first().textContent,/Inga tilldelade apparater/);
console.log('PASS categories: collapsed by default, alphabetical saved assignments, live configuration status and room, exact counts, direct links, language/property switching, no data edits.');

// The production cache updater shares definitions, never another property's assignments.
const account=fs.readFileSync(__dirname+'/../public/account.js','utf8');
const propertiesBefore=[{id:1,categories:{revision:1,categories,assignments:{a:'heating'}}},{id:2,categories:{revision:1,categories,assignments:{x:'heating',y:'other'}}}];
const cache={catalog:{properties:propertiesBefore}};vm.createContext(cache);vm.runInContext(account.slice(account.indexOf('function acceptCategoryState('),account.indexOf('function acceptSaved(')),cache);
const globalState={revision:2,categories:[{id:'heating',sv:'Värme',en:'Heat',emoji:'🔥'}],assignments:{a:'heating'},usage:{heating:2}};
cache.acceptCategoryState(1,globalState);
assert.equal(propertiesBefore[1].categories.categories[0].en,'Heat');assert.equal(propertiesBefore[1].categories.revision,2);
assert.equal(JSON.stringify(propertiesBefore[1].categories.assignments),JSON.stringify({x:'heating'}));
assert.equal(propertiesBefore[1].categories.usage.heating,2);
console.log('PASS account-wide category cache and property-local assignments.');

// Category activation refreshes the already-rendered cached list. Editing is
// intentionally disabled until the category_list request settles, even when
// the requested category name is already present in the DOM.
(async()=>{
 ctx.EnergyCategoryAccept=(pid,saved)=>{assert.equal(pid,scope.propertyId);scope.state=saved;ctx.EnergyCategories.refresh();};
 for(const [lang,addText,categoryText,readyText] of [
  ['sv','Lägg till kategori','Värme','Kategorier uppdaterade.'],
  ['en','Add category','Heating','Categories refreshed.']
 ]){
  view.hidden=true;ctx.I18n.language=lang;langChanged();
  let resolveResponse,requests=0;
  ctx.fetch=(url,options)=>{
   assert.equal(url,'api.php');
   assert.equal(JSON.parse(options.body).action,'category_list');
   requests++;
   return new Promise(resolve=>{resolveResponse=resolve;});
  };
  view.hidden=false;ctx.EnergyCategories.activate();
  const add=()=>all().find(e=>e.tagName==='BUTTON'&&e.textContent===addText);
  assert.equal(requests,1);
  assert.match(toggle().textContent,new RegExp(categoryText));
  assert.equal(add().disabled,true,'Cached category names do not establish readiness');
  resolveResponse({ok:true,json:async()=>({state:scope.state})});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(find('ep-category-status')[0].textContent,readyText);
  assert.equal(add().disabled,false,'Category editing is enabled after successful refresh');
 }
 console.log('PASS category refresh: cached names are visible while controls are disabled and both languages enable editing after the response.');
})().catch(err=>{console.error(err);process.exitCode=1;});
