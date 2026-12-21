/* Exercise the merged live-card summary independently of browser availability. */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../public/homewizard.js'),'utf8');
const section=src.slice(src.indexOf('function connectionKey(){'),src.indexOf('function exportRegister(){'));
assert.ok(!src.includes('hw-phase-summary'));
assert.match(src,/if\(i<3\)\{const details=E\('div','','hw-phase-details'\)/);
assert.match(src,/if\(id==='hw-live'\)\{loadRegister\(true\);poll\(true\);requestAnimationFrame\(draw\);\}/);
assert.match(src,/if\(!live.hidden\|\|!register.hidden\)loadRegister\(\)/);
assert.match(src,/if\(key\(scope\(\)\)===k&&!live.hidden\)loadPhaseSummary\(force\)/);
const cards=Array.from({length:3},()=>{const fields={'.hw-phase-rating':{},'.hw-phase-history':{}};return{fields,querySelector:k=>fields[k]};});
let selected={ready:true,property_id:1,configuration_id:2,configuration_revision:3},calls=0,response;
const key=s=>[s.property_id,s.configuration_id,s.configuration_revision].join(':');
response={state:'ready',first:10,last:20,stats:[{count:5,max:7.2,avg:3.8},{count:4,max:9,avg:5.2},{count:0,max:null,avg:null}]};
const c={Date,JSON,Number,live:{hidden:false},liveView:{cards,summaryNote:{}},tr:en=>en,demo:false,key,scope:()=>selected,scopeKey:key(selected),regKey:key(selected),regError:'',
 reg:{rows:[{phase:'L1',rated_w:1000},{phase:'L1',rated_w:null},{phase:'L1 + L2',rated_w:2000},{phase:'L3',rated_w:800},{phase:'3 phases',rated_w:6000},{phase:'None',rated_w:500},{phase:'Unknown',rated_w:500}]},
 connected:true,connectionSource:'local',remoteId:null,historyAccess:0,summaryKey:'',summaryConnection:'',phaseSummary:null,summaryBusy:false,summaryDue:0,
 phaseMembers:p=>p==='3 phases'?['L1','L2','L3']:['None','Unknown'].includes(p)?[]:p.split(' + '),
 fmt:(v,d=0)=>Number.isFinite(v)?v.toFixed(d):'—',timeLabel:t=>String(t),
 req:async(action,args,s)=>{calls++;assert.equal(action,'hw_phase_summary');assert.equal(s.property_id,selected.property_id);return response;}};
vm.createContext(c);vm.runInContext(section,c);
(async()=>{
 await c.loadPhaseSummary(true);
 assert.equal(cards[0].fields['.hw-phase-rating'].textContent,'4 appliances · Rated 4000 W*');
 assert.equal(cards[1].fields['.hw-phase-rating'].textContent,'2 appliances · Rated 3000 W');
 assert.equal(cards[2].fields['.hw-phase-rating'].textContent,'2 appliances · Rated 2800 W');
 assert.equal(cards[0].fields['.hw-phase-history'].textContent,'Max 7.2 A · Avg 3.8 A');
 assert.equal(cards[0].fields['.hw-phase-history'].title,'5 valid observations');
 assert.match(c.liveView.summaryNote.textContent,/Last 7 days, available observations · 10 – 20/);
 assert.match(c.liveView.summaryNote.textContent,/assumed equally split between assigned phases/);
 assert.match(c.liveView.summaryNote.textContent,/Appliances with unassigned phase: 1/);
 const saved=c.reg.rows;c.reg.rows=[{phase:'L1 + L3',rated_w:1200},{phase:'L2',rated_w:null}];c.paintPhaseSummary();
 assert.equal(cards[0].fields['.hw-phase-rating'].textContent,'1 appliances · Rated 600 W');
 assert.equal(cards[1].fields['.hw-phase-rating'].textContent,'1 appliances · Rated —');
 assert.equal(cards[2].fields['.hw-phase-rating'].textContent,'1 appliances · Rated 600 W');c.reg.rows=saved;c.paintPhaseSummary();
 await c.loadPhaseSummary();assert.equal(calls,1,'honors cache');
 c.live.hidden=true;await c.loadPhaseSummary(true);assert.equal(calls,1,'no requests while register or another view is visible');
 c.live.hidden=false;c.connected=false;c.paintPhaseSummary();assert.match(cards[0].fields['.hw-phase-history'].textContent,/Max — A/);assert.match(c.liveView.summaryNote.textContent,/No meter connected/);
 c.connected=true;selected={...selected,property_id:5};c.paintPhaseSummary();assert.match(cards[0].fields['.hw-phase-rating'].textContent,/^— appliances/);assert.match(cards[0].fields['.hw-phase-history'].textContent,/Max — A/);
 await c.loadPhaseSummary(true);assert.equal(calls,1,'waits for new scoped live status');
 c.scopeKey=key(selected);c.connectionSource='remote';c.remoteId=42;response={state:'pending'};await c.loadPhaseSummary();assert.equal(calls,2);assert.match(c.liveView.summaryNote.textContent,/Loading phase statistics/);
 console.log('PASS merged live summary, saved configured power, measured history, cache, visibility and property scope.');
})().catch(e=>{console.error(e);process.exitCode=1;});
