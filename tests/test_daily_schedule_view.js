/* Weekday-only display and automatic retrieval policy; no external calls. */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'../public',f),'utf8');
const php=read('dashboard.php'),child=read('daily-dashboard.html'),workspace=read('workspace.js');
const slice=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
const source=slice(php,'let viewDay=-1, editing=null','function dayFragments(');
let fakeNow='2026-03-28T23:30:00Z'; // Sunday 29 March in Stockholm, before DST
class Clock extends Date{constructor(...a){super(...(a.length?a:[fakeNow]));}static now(){return +new Date(fakeNow);}}
const daySelect={value:'date'};let renders=0;
function parent(){
 const p={Date:Clock,Intl,document:{querySelector:()=>({content:'same'})},$:()=>daySelect,renderScheduleGraphic:()=>renders++};
 vm.createContext(p);vm.runInContext(source,p);return p;
}
let p=parent(),run=code=>vm.runInContext(code,p);
p.initializeScheduleDay();
assert.equal(run('viewDay'),0);assert.equal(daySelect.value,'0');
assert.equal(p.stockholmScheduleDate(new Date('2026-12-31T23:30:00Z')),'2027-01-01');
assert.equal(p.stockholmScheduleDate(new Date('2026-07-01T22:30:00Z')),'2026-07-02');
for(const [date,day] of [['2026-03-28',6],['2026-03-29',0],['2026-03-30',1],['2026-12-31',4],['2027-01-01',5],['2024-02-29',4]])assert.equal(p.scheduleWeekday(date),day,date);
for(const date of ['2026-02-29','2026-13-01','2026-04-31','','2026-3-1',null])assert.equal(p.scheduleWeekday(date),null);
p.selectScheduleMode('-1');assert.equal(run('viewDay'),-1);assert.equal(daySelect.value,'-1');
p.selectScheduleMode('3');assert.equal(run('viewDay'),3);
p.selectScheduleMode('date');assert.equal(run('viewDay'),3);
p.initializeScheduleDay();assert.equal(run('viewDay'),3); // no navigation or range override
p=parent();p.initializeScheduleDay();assert.equal(run('viewDay'),0);
const inputs={postcode:{value:'13647'},coords:{value:''},zone:{value:'SE3'},range:{value:'all'},retryData:{hidden:true}};
let starts=0,clears=0;
const c={Date:Clock,Intl,window:{parent:{EnergyDaily:{}}},document:{getElementById:id=>inputs[id]},I18n:{language:'sv'},clearResults:()=>clears++,update:()=>{starts++;vm.runInContext('fetching=true;lastFetchKey=fetchKey();lastAttempt=Date.now();lastFetchOK=false;',c)}};
vm.createContext(c);vm.runInContext(slice(child,"'use strict';","const fetchJSON=async"),c);
vm.runInContext(slice(child,'const DATA_MAX_AGE','let legendConfigName;'),c);
const cr=code=>vm.runInContext(code,c);
cr('ensureFresh()');assert.equal(starts,0);
cr('isActive=true;settingsKey="property1";ensureFresh()');assert.equal(starts,1);
cr('ensureFresh()');assert.equal(cr('pendingRefresh'),false);
cr('fetching=false;lastFetchOK=true;ensureFresh()');assert.equal(starts,1);
p.selectScheduleMode('-1');inputs.range.value='future';cr('ensureFresh()');assert.equal(starts,2);assert.equal(run('viewDay'),-1);
assert.equal(cr('displayedDays().length'),2);
inputs.range.value='past';cr('ensureFresh()');assert.equal(cr('pendingRefresh'),true);assert.equal(starts,2);
cr('fetching=false;pendingRefresh=false;ensureFresh(true)');assert.equal(starts,3);assert.equal(cr('displayedDays().length'),7);
cr('fetching=false;lastFetchOK=true;isActive=false;lastAttempt-=31*60*1000;ensureFresh()');assert.equal(starts,3);
cr('isActive=true;ensureFresh()');assert.equal(starts,4);
cr('fetching=false;lastFetchOK=false;ensureFresh()');assert.equal(starts,4);
cr('lastAttempt-=11*60*1000;ensureFresh()');assert.equal(starts,5);
cr('fetching=false;lastFetchOK=true');fakeNow='2026-03-29T22:01:00Z';cr('ensureFresh()');assert.equal(starts,6); // Stockholm midnight changes dates
assert.ok(workspace.includes("daily.append(dailyFrame,$('scheduleGraphic'),$('dailySources'))"));
assert.ok(!workspace.includes("view('schedules',"));
assert.ok(workspace.includes("if(id==='schedules')id='daily'"));
assert.match(php,/<details class="panel" id="scheduleGraphic">/);
const dayOptions=php.match(/<select id="scheduleDay">([\s\S]*?)<\/select>/)[1];assert.deepEqual([...dayOptions.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]),['-1','0','1','2','3','4','5','6']);
for(const id of ['dailyScheduleDate','dailyShowSchedule','resetDefaults','update'])assert.ok(!child.includes('id="'+id+'"'));
assert.match(child,/id="retryData"[^>]*hidden/);
assert.match(child,/'range'\)\.addEventListener\('change',[^\n]*ensureFresh\(true\)/);
assert.doesNotMatch(php,/id="reset"/);
assert.doesNotMatch(php,/const name=esc\(r.name\)\+scheduleLink/);
assert.ok(php.includes('days:viewDay===-1?[1,2,3,4,5,6,0]:[viewDay]'));
assert.ok(php.includes("ui:{dark:document.body.classList.contains('dark'),viewDay:-1}"));
console.log('PASS weekday-only schedule, Stockholm midnight/DST, independent range; automatic refresh activation, stale/failed intervals, queued changes and removed controls.');
