'use strict';
const A=require('../public/analysis-engine.js'),assert=require('node:assert/strict');
const model=Array(12).fill(100);
let passed=0;
function test(label,fn){fn();passed++;console.log('PASS',label);}
test('missing months excluded and observed zero preserved',()=>{const r=A.calibrate({model,measurement:[0,'','',...Array(9).fill('')],baseline:'',year:2026});assert.deepEqual(r.valid,[0]);assert.equal(r.observed,0);assert.equal(r.modeled,100);assert.equal(r.diff,-100);assert.equal(r.mae,100);});
test('leap-year non-heating baseline',()=>{const m=Array(12).fill('');m[1]=390;const r=A.calibrate({model,measurement:m,baseline:10,year:2024});assert.equal(r.adjusted[1],100);assert.equal(r.mae,0);});
test('impossible negative adjusted reading excluded',()=>{const m=Array(12).fill('');m[0]=100;const r=A.calibrate({model,measurement:m,baseline:5,year:2026});assert.equal(r.adjusted[0],-55);assert.equal(r.valid.length,0);assert.equal(r.mae,null);});
test('signed residual and mean absolute error',()=>{const m=Array(12).fill('');m[0]=80;m[1]=130;const r=A.calibrate({model,measurement:m,baseline:'',year:2026});assert.equal(r.diff,10);assert.equal(r.mae,25);assert.equal(r.modeled,200);});
test('CSV accepts Swedish decimal comma and gaps',()=>{const r=A.parseMonthlyCSV('\uFEFFmonth;kwh\r\n1;160,5\r\n3;0');assert.equal(r.next[0],'160.5');assert.equal(r.next[1],'');assert.equal(r.next[2],'0');});
test('CSV export roundtrip preserves measurement year and baseline',()=>{const r=A.parseMonthlyCSV('month;measured_kWh;baseline_kWh_per_day;measurement_year\n1;200;2;2026\n2;;2;2026');assert.equal(r.savedBase,'2');assert.equal(r.savedYear,2026);assert.equal(r.next[1],'');});
test('reject duplicate month and invalid reading',()=>{assert.throws(()=>A.parseMonthlyCSV('month;kwh\n1;10\n1;20'),/value/);assert.throws(()=>A.parseMonthlyCSV('month;kwh\n13;10'),/value/);assert.throws(()=>A.parseMonthlyCSV('month;kwh\n1;-10'),/value/);});
test('reject conflicting metadata or wrong format',()=>{assert.throws(()=>A.parseMonthlyCSV('month;measured_kwh;baseline_kwh_per_day;measurement_year\n1;200;2;2026\n2;220;3;2026'),/conflicting/);assert.throws(()=>A.parseMonthlyCSV('timestamp,power\n2026-01-01,10'),/header/);});
test('network charges use property öre rates and monthly tariff allocation',()=>{
 const m={highMonths:Array(12).fill(60),lowMonths:Array(12).fill(40)};
 let r=A.networkCosts(m,{high:80,low:20,tariffVat:true});assert.equal(r.total,840);assert.deepEqual(r.months,Array(12).fill(70));
 r=A.networkCosts(m,{high:80,low:20,tariffVat:false});assert.equal(r.total,672);assert.deepEqual(r.months,Array(12).fill(56));
 // A schedule can shift energy to off-peak without changing total energy.
 const shifted={highMonths:Array(12).fill(20),lowMonths:Array(12).fill(80)};
 assert.equal(A.networkCosts(shifted,{high:80,low:20,tariffVat:true}).total-840,-360);
});
test('unknown network charge cannot silently become zero; explicit zero is valid',()=>{
 const m={highMonths:Array(12).fill(1),lowMonths:Array(12).fill(1)};
 for(const daily of [{},{high:'',low:0},{high:null,low:0},{high:-1,low:0},{high:0,low:undefined}])assert.equal(A.networkCosts(m,daily),null);
 assert.equal(A.networkCosts(m,{high:0,low:0}).total,0);
 assert.equal(A.networkCosts(m,{high:0,low:100}).total,15);
});
test('whole-property comparison matches only completed months with weather',()=>{
 const r=A.calibrate({model:[30,null,100,...Array(9).fill(null)],measurement:[650,200,125,...Array(9).fill(null)],baseline:20,year:2026,completed:[0,1]});
 assert.deepEqual(r.valid,[0]);assert.equal(r.matchedMeasured,650);assert.equal(r.matchedEstimated,650);assert.equal(r.wape,0);assert.equal(r.biasPercent,0);
});
test('whole-property residual percentage uses measured denominator and absolute errors do not cancel',()=>{
 const r=A.calibrate({model:[100,100,...Array(10).fill(null)],measurement:[80,130,...Array(10).fill(null)],baseline:null,year:2025,completed:[0,1]});
 assert.ok(Math.abs(r.wape-50/210*100)<1e-8);assert.ok(Math.abs(r.biasPercent-10/210*100)<1e-8);
});
console.log(passed+' analysis tests passed.');
