'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const f=name=>fs.readFileSync(path.join(__dirname,'../public',name),'utf8');
const doc=f('documentation.html'),workspace=f('workspace.js');
const chapters=['start','accounts','spaces','sources','schedules','weather','daily','results','comparison','homewizard','review','files','help','geometry','thermal','calibrate','metrics'];
const parts=['quick',...Array(12).fill('guide'),...Array(4).fill('reference')];
const ids=[...doc.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length,'Duplicate HTML IDs');
for(const lang of ['en','sv']){
 const langBlock=doc.split('<div class="language" data-lang="'+lang+'"')[1].split('</article>')[0].split('<div class="language" data-lang=')[0];
 const sections=[...langBlock.matchAll(/<section class="chapter" data-part="([^"]+)" data-chapter="([^"]+)" id="([^"]+)"><h2>(\d+)\. /g)];
 assert.deepEqual(sections.map(m=>m[2]),chapters,lang+' chapters');
 assert.deepEqual(sections.map(m=>m[1]),parts,lang+' chapter groups');
 assert.deepEqual(sections.map(m=>m[3]),chapters.map(c=>lang+'-'+c));
 assert.deepEqual(sections.map(m=>Number(m[4])),chapters.map((_,i)=>i+1),lang+' numbering');
 assert.deepEqual([...langBlock.matchAll(/data-guide-part="([^"]+)"/g)].map(m=>m[1]),['quick','guide','reference']);
 for(const m of langBlock.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(m[1])&&m[1].startsWith(lang+'-'),'Missing/mismatched link '+m[1]);
 for(const m of workspace.matchAll(/\bview\('[^']+',\s*"[^"]+",\s*'([^']+)'|\bhelp\('([^']+)'/g)){
  const chapter=m[1]||m[2];assert.ok(ids.includes(lang+'-'+chapter),'Missing application help anchor '+chapter);
 }
}
assert.match(doc,/version\.js\?v=0\.5\.32/);
assert.match(doc,/does not switch appliances or reproduce an electricity invoice/);
assert.match(doc,/återskapar inte din elfaktura/);
assert.match(doc,/electricity <strong>price<\/strong>/);
assert.match(doc,/el<strong>pris<\/strong>/);
assert.match(doc,/automatic calibration/i);
assert.match(doc,/automatisk kalibrering/i);
assert.match(doc,/manual support/i);
assert.match(doc,/manuellt elstöd/i);
assert.match(doc,/preliminary.*2026/i);
assert.match(doc,/Preliminär elstödsuppskattning 2026/);
assert.match(doc,/equal split|split equally|divided equally/i);
assert.match(doc,/delas lika mellan/);
assert.doesNotMatch(doc,/Värme Planner|v0\.1\.9|SQLite|v46|immediately below Overview/i);
for(const s of doc.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(s[1]);
console.log('PASS: bilingual documentation groups, 17 matching chapters, numbering, unique IDs, help anchors, terminology, calibration, support and inline syntax');
const help=f('context-help.js');
new vm.Script(help);
const topicIds=[...help.matchAll(/^ '([a-z][a-z-]+)':\[/gm)].map(m=>m[1]);
assert.ok(topicIds.length>=30,'Expected broad contextual coverage');
for(const topic of topicIds)for(const lang of ['en','sv'])assert.ok(ids.includes(lang+'-'+topic),'Missing contextual help target '+lang+'-'+topic);
for(const [selector,topic] of [...help.matchAll(/^ \['([^']+)','([^']+)'\],?$/gm)].map(m=>[m[1],m[2]]))assert.ok(topicIds.includes(topic),'Unknown help topic for '+selector);
for(const id of ['sources-fixed','sources-cycle','sources-standby','sources-thermal','schedules-fixed','schedules-cycle','schedules-thermal','weather-rates','comparison-data'])for(const lang of ['en','sv']){
 const section=doc.split('id="'+lang+'-'+id+'"')[1].split(/<h[23]|<\/section>/)[0];
 assert.match(section,/example|exempel|illustrativ/i,lang+'-'+id+' should have a worked example');
}
assert.ok(workspace.includes('const help=(chapter,label="?"'));
const translations=JSON.parse(f('translations.json'));
assert.equal(translations.s_8a28268a66ff.sv,'Apparatens modelluppgifter');
assert.equal(translations.s_8a28268a66ff.en,'Appliance model details');
for(const name of ['dashboard.php','daily-dashboard.html']){
 const page=f(name);assert.match(page,/context-help\.css\?v=0\.5\.32/);assert.match(page,/context-help\.js\?v=0\.5\.32/);
}
console.log('PASS '+topicIds.length+' bilingual contextual topics, worked examples, ? labels and assets');
// Execute the actual contextual-help module with minimal DOM operations. Tests
// insertion, idempotency, preserved value, localization and dynamic rebuild.
class HelpNode {
 constructor(tag,text=''){this.tag=tag;this.nodeType=tag==='#text'?3:1;this.childNodes=[];this.dataset={};this.attrs={};this.className='';this.parentElement=null;this.data=text;this.textContent=text;this.classList={add:()=>{}};}
 append(...nodes){for(const node of nodes){if(node.parentElement){const a=node.parentElement.childNodes;a.splice(a.indexOf(node),1);}this.childNodes.push(node);node.parentElement=this;}}
 insertBefore(node,ref){this.append(node);this.childNodes.pop();this.childNodes.splice(this.childNodes.indexOf(ref),0,node);}
 setAttribute(k,v){this.attrs[k]=v;}
 hasAttribute(k){return k in this.attrs;}
 getAttribute(k){return this.attrs[k];}
 closest(s){return s==='label'?this.parentElement:null;}
 matches(s){return this.tag==='input'&&s.includes('standbyWatts')||this.tag==='h3'&&s.includes('data-help-topic')||this.className==='ep-context-help'&&s.includes('ep-context-help');}
 querySelector(s){if(s.includes('ep-context-help'))return this.childNodes.find(x=>x.className==='ep-context-help')||this.childNodes.find(x=>x.className==='ep-help-caption')?.childNodes.find(x=>x.className==='ep-context-help')||null;return null;}
 addEventListener(k,f){this.event=f;}
}
let current,heading,change,observe;
function standby(){const label=new HelpNode('label'),input=new HelpNode('input'),caption=new HelpNode('#text','Standby power (W)');input.type='number';input.value='12';input.labels=[label];label.append(caption,input);return input;}
current=standby();heading=new HelpNode('h3','Start');heading.dataset.helpTopic='schedules-cycle';
const context={
 document:{body:new HelpNode('body'),createElement:tag=>new HelpNode(tag),querySelectorAll:s=>s.includes('standbyWatts')?[current]:s==='[data-help-topic]'?[heading]:s==='a[data-doc-link]'?[current.parentElement.querySelector('ep-context-help'),heading.querySelector('ep-context-help')].filter(Boolean):[]},
 I18n:{language:'en',onChange:fn=>change=fn},
 MutationObserver:class{constructor(fn){observe=fn;}observe(){}},
 queueMicrotask:fn=>fn()
};
vm.createContext(context);vm.runInContext(help,context);
let first=current.parentElement.querySelector('ep-context-help');
assert.equal(first.textContent,'?');assert.equal(first.href,'documentation.html?lang=en#en-sources-standby');assert.equal(first.target,'_blank');assert.equal(first.getAttribute('aria-label'),'Help: Standby power');
assert.equal(current.value,'12');assert.ok(current.getAttribute('aria-labelledby'));
let clicked=false;first.event({stopPropagation:()=>{clicked=true;}});assert.ok(clicked);
context.I18n.language='sv';change();assert.equal(first.href,'documentation.html?lang=sv#sv-sources-standby');assert.equal(first.getAttribute('aria-label'),'Hjälp: Standbyeffekt');assert.equal(current.parentElement.querySelector('ep-context-help'),first);
assert.equal(heading.querySelector('ep-context-help').href,'documentation.html?lang=sv#sv-schedules-cycle');
heading.dataset.helpTopic='schedules-fixed';change();assert.equal(heading.querySelector('ep-context-help').href,'documentation.html?lang=sv#sv-schedules-fixed');
current=standby();observe([{target:current.parentElement,addedNodes:[current]}]);assert.notEqual(current.parentElement.querySelector('ep-context-help'),first);assert.equal(current.parentElement.querySelector('ep-context-help').href,'documentation.html?lang=sv#sv-sources-standby');assert.equal(current.value,'12');
console.log('PASS contextual link insertion, accessible label, language changes, idempotency, model-specific heading and field rebuild');
for(const lang of ['en','sv']){
 assert.ok(ids.includes(lang+'-accounts-privacy'));
 const privacy=doc.split('id="'+lang+'-accounts-privacy"')[1].split('</section>')[0];
 assert.match(privacy,/password|lösenord/i);assert.match(privacy,/backup|säkerhetskopior/i);assert.match(privacy,/profile|profil/i);
 const floor=doc.split('id="'+lang+'-thermal-background"')[1].split('<h3')[0];
 assert.ok(floor.includes(lang==='en'?'Adjacent indoor temperature':'Temperatur i angränsande utrymme'));
 assert.ok(floor.includes(lang==='en'?'Outdoor coupling':'Koppling till utetemperatur'));
 assert.doesNotMatch(floor,/ambient and exposure|omgivning och exponering/i);
}
assert.doesNotMatch(doc,/existing UI label|befintlig etikett|legacy preliminary|retained calculation|Apparatens modell uppgifter|Electricity mains/);
assert.match(f('index.php'),/data-doc-link="accounts-privacy"/);
assert.match(f('dashboard.php'),/id="myProfileLink" href="profile.php"/);
assert.equal(translations.s_a53200000001.sv,'Min profil');
console.log('PASS profile and landing privacy links, unified terminology, account-deletion disclosure.');
