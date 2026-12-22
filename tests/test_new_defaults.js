'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=f=>fs.readFileSync(__dirname+'/../'+f,'utf8');
const defaults=JSON.parse(read('private/defaults.json'));
assert.equal(defaults.property.daily.energyTax,36);
assert.equal(defaults.property.daily.tariffVat,true);
assert.deepEqual(defaults.property.tariff.months,Array(12).fill(false));
assert.deepEqual(defaults.property.tariff.weekdays,Array(7).fill(false));
assert.equal(defaults.property.weather.temps.length,12);
assert.equal(defaults.categories.length,8);
const dash=read('public/dashboard.php'), account=read('public/account.js');
const ctx=vm.createContext({PLANNER_DEFAULTS:defaults,structuredClone});
const base=dash.slice(dash.indexOf('const base='),dash.indexOf('let roomCatalogue'));
const clean=dash.slice(dash.indexOf('function cleanDailySettings'),dash.indexOf('let data=[]'));
vm.runInContext(base+clean+';globalThis.make=base;globalThis.clean=cleanDailySettings;',ctx);
const a=ctx.make('one'),b=ctx.make('two');a.months[0]=false;a.scheduleBackground.temp=9;
assert.equal(b.months[0],true);assert.equal(b.scheduleBackground.temp,5);assert.equal(b.status,'inactive');assert.equal(b.modelKind,'none');
for(const rate of [0,36,45.2])for(const mode of [true,false]){
 const result=ctx.clean({energyTax:rate,taxIsManual:mode,postcode:'13647'});
 assert.equal(result.energyTax,rate);assert.equal('taxIsManual' in result,false);
}
assert.equal('energyTax' in ctx.clean({taxIsManual:false}),false);
const daily=read('public/daily-dashboard.html');
const fn=daily.slice(daily.indexOf('function netCost'),daily.indexOf('function heatModel'));
const c=vm.createContext({bridge:{tariffFraction:()=>0},isPeakHour:()=>false,$:()=>({value:'all'}),tz:'Europe/Stockholm',Intl,Date});
vm.runInContext(daily.slice(daily.indexOf('const stockholmFormatter='),daily.indexOf('const fetchJSON=async')),c);
vm.runInContext(fn+';globalThis.make=makeData;',c);
const days=['2026-12-31','2027-01-01'],prices=new Map(days.map(d=>[d+'T00',100])),weather=new Map();
for(const rate of [0,36,44.5]){
 for(const vat of [false,true]){
  const rows=c.make(weather,prices,days,20,10,5,rate,vat,0);
  for(const i of [0,24]){assert.equal(rows[i].tax,rate*(vat?1.25:1));assert.equal(rows[i].total,(115+rate)*(vat?1.25:1));}
 }
}
assert.equal(c.make(weather,prices,days,20,10,5,null,true)[0].total,null);
assert.doesNotMatch(daily,/taxIsManual|baseTaxByYear|regionalDeduction/);
assert.doesNotMatch(read('public/property-settings.js'),/taxIsManual|delete dailySettings.energyTax/);
assert.match(account,/state.settings\|\|structuredClone\(PLANNER_DEFAULTS.property\)/);
assert.match(read('public/index.php'),/energy_settings\(new_property_settings\(\)\)/);
assert.match(read('public/api.php'),/energy_settings\(new_property_settings\(\)\)/);
assert.match(read('private/categories.php'),/planner_defaults\(\)\['categories'\]/);
console.log('PASS central new-record defaults, independent templates, saved and zero tax, fixed cross-year rate and missing-rate costs.');
