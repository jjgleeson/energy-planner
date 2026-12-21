'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(__dirname+'/../public/'+f,'utf8');
const account=read('account.js'),api=read('api.php'),dash=read('dashboard.php'),daily=read('daily-dashboard.html'),workspace=read('workspace.js');
let calls=[],messages=[],error=false;
const s={active:null,api:async(action,args)=>{calls.push({action,args});if(error)throw Error('offline');},status:(text,err)=>messages.push({text,err}),tr:(en,sv)=>en};
vm.createContext(s);vm.runInContext(account.slice(account.indexOf('function initialConfiguration('),account.indexOf('function setActive(')),s);
const catalogue={configs:[{id:1,property_id:1,modified_at:'2026-12-01'},{id:2,property_id:2,modified_at:'2026-12-20'},{id:3,property_id:1,modified_at:'2026-12-20'}],last_configuration_id:1};
assert.equal(s.initialConfiguration(catalogue).id,1); // remembered, even across properties and older modification date
assert.equal(s.initialConfiguration({...catalogue,last_configuration_id:null}).id,3);
assert.equal(s.initialConfiguration({...catalogue,last_configuration_id:99}).id,3);
assert.equal(s.initialConfiguration({configs:[],last_configuration_id:99}),null);
assert.match(account,/const chosen=initialConfiguration\(catalog\);if\(!dirty\(\)\)await load\(Number\(chosen.id\)\)/);
const load=account.slice(account.indexOf('async function load(id)'),account.indexOf('async function resolveEnergy('));
assert.ok(load.indexOf('applyConfiguration(r.snapshot)')<load.indexOf('await rememberActive()'));
const preview=account.slice(account.indexOf('async function resolveEnergy('),account.indexOf('function blankFor('));assert.doesNotMatch(preview,/rememberActive|configuration_select/);
assert.match(api,/last_configuration_id'=>last_configuration\(\$d,\$u\)/);
const readOnly=api.slice(api.indexOf("case 'load':"),api.indexOf("case 'create':"));assert.doesNotMatch(readOnly,/remember_configuration/);
assert.match(api,/case 'configuration_select':[^]*?remember_configuration\(\$d,\$u,\$id\)/);
assert.match(api,/\$newId=\(int\)\$d->lastInsertId\(\);remember_configuration/);
assert.match(api,/if\(\$action==='save'\)remember_configuration/);
const note=(source,id)=>source.match(new RegExp('<p[^>]*id="'+id+'">(.*?)<\\/p>'))[1];
assert.equal(note(dash,'dailySources'),note(daily,'standaloneDailySources')); // every translated clause and link preserved
assert.match(workspace,/daily\.append\(dailyFrame,\$\('scheduleGraphic'\),\$\('dailySources'\)\)/);
assert.match(daily,/if\(bridge\)\{\$\('standaloneDailySources'\)\.hidden=true/);
(async()=>{await s.rememberActive();assert.equal(calls.length,0);s.active={id:1};await s.rememberActive();assert.equal(calls.length,1);assert.equal(calls[0].action,'configuration_select');assert.equal(calls[0].args.id,1);error=true;await s.rememberActive();assert.equal(messages.length,1);assert.equal(messages[0].err,true);console.log('PASS account-scoped remembered configuration, fallback, read-only previews, explicit selection and errors, complete daily sources placement.');})().catch(err=>{console.error(err);process.exitCode=1;});
