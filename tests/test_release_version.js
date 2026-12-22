'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const f=name=>fs.readFileSync(path.join(__dirname,'../public',name),'utf8');
const sandbox={document:{nodeType:9,childNodes:[],documentElement:{dataset:{language:'en'}},getElementById:()=>null,querySelector:q=>q.includes('schedule-ui-session')?{}:null,readyState:'loading',addEventListener:()=>{}},MutationObserver:class{observe(){}},HP_TRANSLATIONS:JSON.parse(f('translations.json'))};
sandbox.window=sandbox;sandbox.parent=sandbox;vm.createContext(sandbox);vm.runInContext(f('version.js'),sandbox);vm.runInContext(f('i18n.js'),sandbox);
const v=sandbox.ENERGY_PLANNER_VERSION;assert.equal(v,'1.1.0');
for(const lang of ['en','sv']){
 sandbox.I18n.apply(lang);
 assert.equal(sandbox.document.title,(lang==='sv'?'Energiplanerare':'Energy Planner')+' v'+v+' — '+(lang==='sv'?'Energihantering och analys för fastigheter':'Property energy management and analysis'));
 for(const [id,entry] of Object.entries(sandbox.HP_TRANSLATIONS))if(entry[lang].includes('{version}')){
  const actual=sandbox.I18n.resolve('\uE100'+id+'\uE101',lang);assert.ok(actual.includes('v'+v));assert.ok(!actual.includes('{version}'));
 }
}
assert.ok(!/v0\.5\.\d+(?![0-9])/.test(f('translations.json')));
for(const name of ['dashboard.php','daily-dashboard.html','documentation.html','index.php','workspace.js','analysis-tools.js','weather-calibration-worker.js']){const markers=[...f(name).matchAll(/\?v=(\d+\.\d+\.\d+)/g)];assert.ok(markers.length,name);assert.ok(markers.every(m=>m[1]===v),name+' has outdated asset version');}
console.log('PASS canonical version, English/Swedish title, header and report translation markers.');
