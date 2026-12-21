'use strict';
// Exercise the production disclosure module with a small deterministic DOM.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(__dirname+'/../public/'+f,'utf8');
class Node{
 constructor(tag,classes='',text=''){this.tagName=tag.toUpperCase();this.classes=new Set(classes.split(/\s+/).filter(Boolean));this.childNodes=[];this.parentElement=null;this.nodeType=1;this._text=text;this.attrs={};this.events={};this.dataset={};this.open=false;this.id='';
  this.classList={contains:k=>this.classes.has(k),add:k=>this.classes.add(k),remove:k=>this.classes.delete(k),toggle:(k,on)=>{if(on)this.classes.add(k);else this.classes.delete(k);}};}
 get className(){return [...this.classes].join(' ')}set className(s){this.classes=new Set(s.split(/\s+/).filter(Boolean));}
 get textContent(){return this._text+this.childNodes.map(n=>n.textContent).join('')}set textContent(v){this._text='';for(const n of this.childNodes)n.parentElement=null;this.childNodes=[];if(v){const n=new Node('#text','',v);n.nodeType=3;this.append(n);}}
 get children(){return this.childNodes.filter(n=>n.nodeType===1)}
 append(...nodes){for(const node of nodes){if(node.parentElement){let ar=node.parentElement.childNodes;ar.splice(ar.indexOf(node),1);}this.childNodes.push(node);node.parentElement=this;}}
 prepend(node){this.append(node);this.childNodes.unshift(this.childNodes.pop());}
 contains(node){return node===this||this.childNodes.some(c=>c.contains(node))}
 matches(s){if(s==='h2,h3,h4')return ['H2','H3','H4'].includes(this.tagName);if(s==='details')return this.tagName==='DETAILS';if(s==='.ws-view')return this.classes.has('ws-view');if(s.includes('.ws-view .panel'))return this.classes.has('panel')&&this.tagName!=='DETAILS'||this.classes.has('sd-group')||this.classes.has('ep-validation-sensitivity');return false;}
 closest(s){for(let n=this;n;n=n.parentElement)if(n.matches(s))return n;return null;}
 querySelectorAll(s){return this.children.flatMap(n=>[...(n.matches(s)?[n]:[]),...n.querySelectorAll(s)])}
 setAttribute(k,v){this.attrs[k]=v}addEventListener(k,f){this.events[k]=f}click(){this.events.click?.();}
}
const document=new Node('document');document.body=new Node('body');document.append(document.body);document.createElement=tag=>new Node(tag);
const view=new Node('section','ws-view');view.dataset.view='properties';document.body.append(view);
const panel=new Node('section','panel'),row=new Node('div','chart-head'),heading=new Node('h2'),toolbar=new Node('button'),input=new Node('input');heading.textContent='Climate';input.value='unsaved';row.append(heading,toolbar);panel.append(row,input);view.append(panel);
const backup=new Node('section','panel'),wrap=new Node('div'),backupHead=new Node('div'),backupTitle=new Node('h3'),list=new Node('div');backupTitle.textContent='Backups';backupHead.append(backupTitle);wrap.append(backupHead,list);backup.append(wrap);view.append(backup);
const native=new Node('details','panel');native.open=false;view.append(native);
const fallback=new Node('section','panel ep-review-panel'),reviewHeading=new Node('h3');reviewHeading.textContent='Review details';fallback.append(reviewHeading);view.append(fallback);
const primary=new Node('section','panel'),primaryTitle=new Node('h2');primaryTitle.textContent='Hourly temperature';primary.dataset.foldDefault='open';primary.append(primaryTitle);view.append(primary);
const hwView=new Node('section','ws-view');hwView.dataset.view='hw-live';document.body.append(hwView);
const hwPanel=new Node('section','panel hw-panel'),pair=new Node('div'),remoteTitle=new Node('h4'),canvas=new Node('canvas');hwPanel.dataset.foldDefault='open';pair.hidden=true;remoteTitle.textContent='Remote P1 meter';pair.append(remoteTitle);hwPanel.append(pair,canvas);hwView.append(hwPanel);
let observer,redraws=0;const window={dispatchEvent:()=>redraws++,addEventListener:()=>{}};
const context={document,window,I18n:{token:s=>s},requestAnimationFrame:f=>f(),Event:function(){},MutationObserver:class{constructor(f){observer=f}observe(){}}};vm.createContext(context);vm.runInContext(read('section-folds.js'),context);
const collapsed=p=>p.classList.contains('ep-panel-collapsed'),toggle=()=>heading.children[0];
assert.ok(collapsed(panel));assert.ok(collapsed(backup));assert.ok(collapsed(fallback));assert.ok(!collapsed(primary));assert.equal(primaryTitle.children[0].attrs['aria-expanded'],'true');assert.ok(!collapsed(hwPanel));assert.equal(hwPanel.children[0].children[0].textContent,'Live measurements');assert.equal(remoteTitle.textContent,'Remote P1 meter');assert.equal(canvas.parentElement,hwPanel);
assert.equal(toggle().textContent,'Climate');assert.equal(toggle().attrs['aria-expanded'],'false');assert.equal(toggle().type,'button');assert.ok(row.classList.contains('ep-fold-path'));assert.ok(!toolbar.classList.contains('ep-fold-path'));
assert.equal(input.parentElement,panel);assert.equal(input.value,'unsaved');assert.equal(native.open,false);
toggle().click();assert.ok(!collapsed(panel));assert.equal(toggle().attrs['aria-expanded'],'true');assert.ok(redraws);toggle().click();assert.ok(collapsed(panel));assert.equal(input.value,'unsaved');
window.EnergySections.reveal(input);assert.ok(!collapsed(panel));assert.equal(input.value,'unsaved');
assert.ok(wrap.classList.contains('ep-fold-path'));assert.ok(backupHead.classList.contains('ep-fold-path'));assert.ok(!list.classList.contains('ep-fold-path'));
heading.textContent='Klimat';observer([{target:heading,addedNodes:heading.childNodes}]);assert.equal(toggle().textContent,'Klimat');assert.equal(toggle().attrs['aria-expanded'],'true');
const result=new Node('section','panel'),rTitle=new Node('h3');rTitle.textContent='Annual comparison';result.dataset.foldDefault='open';result.append(rTitle);view.append(result);observer([{target:view,addedNodes:[result]}]);assert.ok(!collapsed(result));assert.equal(rTitle.children[0].attrs['aria-expanded'],'true');
const css=read('section-folds.css');assert.match(css,/--ep-disclosure-width:10px;--ep-disclosure-height:12px/);assert.match(css,/clip-path:polygon\(0 0,100% 50%,0 100%\)/);
for(const page of ['dashboard.php','daily-dashboard.html']){assert.ok(read(page).includes('section-folds.css?v=0.5.32'));assert.ok(read(page).includes('section-folds.js?v=0.5.32'));}
assert.match(read('dashboard.php'),/id="scheduleGraphic"><summary/);assert.match(read('dashboard.php'),/id="monthlyChartPanel" data-fold-default="open"/);assert.match(read('dashboard.php'),/id="dailyTemperaturePanel" data-fold-default="open"/);assert.match(read('daily-dashboard.html'),/id="hourlyTemperaturePanel" data-fold-default="open"/);assert.match(read('homewizard.js'),/panel.id='hwLivePanel';panel.dataset.foldDefault='open';panel.append\(E\('h3'/);assert.match(read('daily-dashboard.html'),/<body class="daily-document">/);
assert.match(read('configuration-review.js'),/EnergySections\?\.reveal\(field\|\|section\)/);
assert.match(read('homewizard.js'),/EnergySections\?\.reveal\(node\)/);
console.log('PASS closed defaults, accessible toggles, retained DOM and input values, nested header paths, direct reveal, dynamic panel/heading, shared triangle and assets.');
