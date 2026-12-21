'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'../public',f),'utf8');
const account=read('account.js'),workspace=read('workspace.js'),css=read('workspace.css'),php=read('dashboard.php');
const context={Intl,Number,Array,Map,JSON,zoneGeometry(r,rooms){
 const members=r.members?.length?r.members.map(id=>rooms.find(q=>q.id===id)):[r];
 if(members.some(q=>!q||![q.length,q.width,q.height].every(v=>Number.isFinite(v)&&v>0)))return null;
 return {area:members.reduce((a,q)=>a+q.length*q.width,0),volume:members.reduce((a,q)=>a+q.length*q.width*q.height,0)};
}};
vm.createContext(context);
vm.runInContext(account.slice(account.indexOf('function spaceMetrics('),account.indexOf('const spaceColumns=')),context);
const rooms=[
 {id:'a',name:'Kök',length:4,width:4,height:2.4,locationGroup:'Bottenvåning'},
 {id:'b',name:'Hall nere',length:2,width:3,height:2.4,locationGroup:'Bottenvåning'},
 {id:'c',name:'Garage',length:null,width:6,height:2.4},
 {id:'d',name:'Sovrum',length:4,width:4,height:2.3,locationGroup:'Övervåning'},
 {id:'g',name:'Kök + Hall nere',members:['a','b']},
 {id:'h',name:'Garage + Kök',members:['a','c']}
];
const apps=[{roomId:'a'},{roomId:'a'},{roomId:'b'},{roomId:'g'}];
const group=(q='',sort='name',desc=false)=>JSON.parse(JSON.stringify(context.roomRegisterGroups(rooms,apps,q,sort,desc,'sv')));
const before=JSON.stringify([rooms,apps]),all=group();
assert.deepEqual(all.map(g=>g.key),['physical:Bottenvåning','physical:Övervåning','physical:','combined']);
assert.deepEqual(all[0].rows.map(x=>x.r.id),['b','a']);
assert.equal(all[0].rows[1].area,16);
assert.equal(all[0].rows[1].appliances,2);
assert.equal(all[2].rows[0].area,null);
const combined=all[3].rows.find(r=>r.r.id==='g');assert.equal(combined.area,22);assert.equal(combined.appliances,1);assert.ok(Math.abs(combined.volume-52.8)<1e-8);
assert.equal(all[3].rows.find(r=>r.r.id==='h').area,null);
assert.deepEqual(group('bottenvåning').flatMap(g=>g.rows.map(x=>x.r.id)),['b','a']);
assert.deepEqual(group('hall nere').flatMap(g=>g.rows.map(x=>x.r.id)),['b','g']);
assert.deepEqual(group('', 'area',true)[0].rows.map(x=>x.r.id),['a','b']);
assert.deepEqual(group('','area',true)[3].rows.map(x=>x.r.id),['g','h']);
assert.deepEqual(group('','appliances',true)[0].rows.map(x=>x.r.id),['a','b']);
assert.equal(JSON.stringify([rooms,apps]),before,'no model or rooms are mutated by display sorting');
assert.match(php,/id="roomLocationGroup"/);
for(const id of ['roomDimensionsSection','roomOpeningsSection','roomThermalSection','roomApplianceSection','roomNotesSection'])assert.match(php,new RegExp('<details[^>]+id="'+id+'"'));
assert.match(account,/window\.EnergyOpenAppliance\?\.\(a\.monitorId\)/);
assert.match(account,/roomFormFingerprint\(\)!==roomFormBaseline/);
assert.match(account,/roomRemove'\)\.onclick=\(\)=>removeRoom/);
let open=false,expanded,focused=false,scrolled=false;
const menu={mobileMedia:{matches:true},navWrap:{classList:{toggle:(k,v)=>open=v,contains:()=>open},style:{setProperty(){}},scrollIntoView:()=>scrolled=true},mobileBar:{getBoundingClientRect:()=>({bottom:80})},mobileToggle:{setAttribute:(k,v)=>expanded=v,focus:()=>focused=true},window:{innerHeight:500},Math};
vm.createContext(menu);
vm.runInContext(workspace.slice(workspace.indexOf('function measureMobileMenu()'),workspace.indexOf('mobileToggle.onclick=')),menu);
menu.setMobileMenu(true);assert.equal(expanded,'true');assert.equal(open,true);assert.equal(scrolled,false);
menu.setMobileMenu(false,true);assert.equal(expanded,'false');assert.equal(focused,true);
menu.mobileMedia.matches=false;menu.setMobileMenu(true);assert.equal(open,false,'desktop menu preference not affected');
assert.match(workspace,/setMobileMenu\(false,navWrap.classList.contains\('ws-mobile-open'\)\)/);
assert.match(css,/\.ws-nav-wrap\{display:contents\}/);assert.match(css,/\.ws-nav-wrap\.ws-mobile-open \.ws-nav\{display:flex\}/);
console.log('PASS compact spaces, optional groups, combined geometry, direct appliance counts, search/sort, modal sections and mobile menu.');
