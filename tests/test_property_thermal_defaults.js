"use strict";
const assert=require("node:assert/strict"), fs=require("node:fs"), vm=require("node:vm");
const dash=fs.readFileSync(__dirname+"/../public/dashboard.php","utf8");
const ws=fs.readFileSync(__dirname+"/../public/workspace.js","utf8");
const css=fs.readFileSync(__dirname+"/../public/workspace.css","utf8");
const dict=JSON.parse(fs.readFileSync(__dirname+"/../public/translations.json","utf8"));
const s=vm.createContext({PLANNER_DEFAULTS:JSON.parse(fs.readFileSync(__dirname+"/../private/defaults.json","utf8"))});
vm.runInContext(dash.slice(dash.indexOf("const THERMAL_OPTIONS="),dash.indexOf("function roomMembers("))+";globalThis.clean=cleanThermalDefaults;globalThis.defaults=THERMAL_DEFAULTS;",s);
const old={insulation:"normal",construction:"medium",exposure:"normal",ventilation:"mechanical"};
assert.equal(s.clean(old).ventilation,"mechanical");
assert.equal(s.clean(old).airChanges,.5);assert.equal(s.clean(old).heatRecovery,70);
assert.equal(s.clean({...old,airChanges:0,heatRecovery:0}).airChanges,0);
assert.equal(s.clean({...old,airChanges:0,heatRecovery:0}).heatRecovery,0);
assert.equal(s.clean({...old,airChanges:21,heatRecovery:101}).airChanges,.5);
assert.equal(s.clean({...old,airChanges:21,heatRecovery:101}).heatRecovery,70);
for(const value of ["natural","f","ft","fx","ftx","hybrid","mixed","unknown","mechanical"]){
 assert.equal(s.clean({...old,ventilation:value}).ventilation,value);
 for(const ui of [dash,ws])assert.ok(ui.includes('<option value="'+value+'">'));
}
assert.ok(ws.includes('id="propertyThermalairChanges"')&&ws.includes('id="propertyThermalheatRecovery"'));
assert.equal(dict.s_8ff5c1e3668d.en,"Add VAT (25%) to charts and calculations");
assert.ok(css.includes("min-width:var(--matrix-min-width")&&css.includes("table-layout:fixed")&&css.includes("white-space:normal;overflow-wrap:anywhere"));
assert.ok(dash.includes("active.length*68"));
console.log("PASS legacy settings, explicit zero, all new ventilation codes, bilingual property UI, VAT label and wrapping matrix CSS.");
