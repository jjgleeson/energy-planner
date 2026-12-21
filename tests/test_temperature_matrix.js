'use strict';
// Execute production rendering, both with real calculations and the 21 daily
// values from the reported spreadsheet discrepancy. No changes to the solver.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const T=require('../public/thermal-engine.js');
const src=fs.readFileSync(__dirname+'/../public/dashboard.php','utf8').match(/^function renderMatrix\(\).*$/m)[0];
const {context,cases}=require('./thermal-regression.json');
const fixture=[28.9,31,33.3,35.7,38.2,40.9,43.5,46.3,49.3,52.4,55.7,59,62.5,66.2,70.1,74.3,76.6,78.9,81.2,83.5,85.8];
const num=s=>Number(s.replace(/\s/g,'').replace(',','.'));
for(const locale of ['en-GB','sv-SE']){
 const data=cases.slice(0,3).map((c,i)=>({...c.r,name:'Appliance '+i,status:'active'}));
 for(const synthetic of [true,false]){
  const el={style:{setProperty(){}}},source=synthetic?[data[0]]:data;
  const {language}= {language:locale==='sv-SE'?'sv':'en'};
  const simSingle=(r,scenario)=>synthetic?{a:[fixture[-scenario.temp]*7]}:T.simSingle(r,context,scenario);
  const env={data:source,EnergyThermal:T,ready:()=>true,simSingle,esc:s=>s,fmt:v=>v.toLocaleString(locale,{maximumFractionDigits:1}),I18n:{language},$:()=>el};
  vm.runInNewContext(src+'\nrenderMatrix();',env);
  const rows=[...el.innerHTML.matchAll(/<tr><td>([^<]+)<\/td>(.*?)<\/tr>/g)];
  assert.equal(rows.length,21);
  rows.forEach(([,temperature,html],i)=>{
    assert.equal(temperature,-i+'°C');
    const exact=source.reduce((n,r)=>n+simSingle(r,{month:0,temp:-i}).a[0]/7,0);
    const cells=[...html.matchAll(/<td class="matrix-total">([^<]+)<\/td>/g)].map(m=>num(m[1]));
    assert.equal(cells.length,2);
    assert.ok(Math.abs(cells[0]-exact)<=0.050000001);
    assert.ok(Math.abs(cells[1]-exact/24)<=0.005000001);
    assert.ok(Math.abs(cells[1]*24-cells[0])<=0.170000001); // independent display rounding
  });
 }
}
console.log('PASS 21 temperature rows in English and Swedish: daily totals, hourly totals, real solver and reported values.');
