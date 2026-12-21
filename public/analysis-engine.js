/* Pure measurement reconciliation and CSV decoding. Inputs never mutate the model. */
(function(root,factory){const engine=factory();if(typeof module==='object'&&module.exports)module.exports=engine;else root.EnergyAnalysisModel=engine;})(typeof globalThis==='object'?globalThis:this,()=>{
'use strict';
const sum=a=>a.reduce((s,v)=>s+v,0);
const optionalNonNegative=s=>s!==''&&s!==null&&s!==undefined&&Number.isFinite(Number(s))&&Number(s)>=0?Number(s):null;
function calibrate({model,measurement,baseline,year,completed=null}){
 if(!Array.isArray(model)||model.length!==12||model.some(v=>v!==null&&(!Number.isFinite(v)||v<0))||!Array.isArray(measurement)||measurement.length!==12||!Number.isInteger(year)||year<1900||year>2200)throw Error('Invalid calibration inputs.');
 const entered=measurement.map(optionalNonNegative),subtract=optionalNonNegative(baseline),days=Array.from({length:12},(_,i)=>new Date(Date.UTC(year,i+1,0)).getUTCDate());
 const adjusted=entered.map((m,i)=>m===null?null:subtract===null?m:m-subtract*days[i]);
 const valid=adjusted.map((m,i)=>Number.isFinite(m)&&m>=0&&Number.isFinite(model[i])&&(!completed||completed.includes(i))?i:null).filter(i=>i!==null);
 const modeled=sum(valid.map(i=>model[i])),observed=sum(valid.map(i=>adjusted[i]));
 const baselineMonths=days.map(d=>subtract===null?null:subtract*d),estimated=model.map((m,i)=>m===null?null:m+(baselineMonths[i]??0)),matchedMeasured=sum(valid.map(i=>entered[i])),matchedEstimated=sum(valid.map(i=>estimated[i])),absError=sum(valid.map(i=>Math.abs(entered[i]-estimated[i])));
 return {entered,subtract,adjusted,valid,modeled,observed,diff:observed-modeled,mae:valid.length?absError/valid.length:null,baselineMonths,estimated,matchedMeasured,matchedEstimated,biasPercent:valid.length&&matchedMeasured>0?(matchedMeasured-matchedEstimated)/matchedMeasured*100:null,wape:valid.length&&matchedMeasured>0?absError/matchedMeasured*100:null};
}
function parseMonthlyCSV(text){
 const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/);const next=Array(12).fill('');
 if(lines.length<2||lines.length>13)throw Error('rows');
 const delimiter=lines[0].includes(';')?';':',',header=lines[0].split(delimiter).map(s=>s.trim().toLowerCase());
 if(header[0]!=='month'||!['kwh','measured_kwh'].includes(header[1]))throw Error('header');
 const seen=new Set();let savedBase=null,savedYear=null;
 for(const l of lines.slice(1)){
  const fields=l.split(delimiter),m=Number(fields[0]),raw=fields[1]?.trim()??'',v=raw===''?'':Number(raw.replace(',','.'));
  if(!Number.isInteger(m)||m<1||m>12||seen.has(m)||(v!==''&&(!Number.isFinite(v)||v<0)))throw Error('value');
  seen.add(m);next[m-1]=v===''?'':String(v);
  if(header[2]==='baseline_kwh_per_day'){const x=fields[2]?.trim()??'';if(x!==''&&(!Number.isFinite(Number(x))||Number(x)<0))throw Error('baseline');if(savedBase!==null&&savedBase!==x)throw Error('conflicting-baseline');savedBase=x;}
  if(header[3]==='measurement_year'){const y=Number(fields[3]);if(!Number.isInteger(y)||y<1900||y>2200||(savedYear!==null&&savedYear!==y))throw Error('year');savedYear=y;}
 }
 return {next,savedBase,savedYear};
}
// Property rates are stored in öre/kWh, excluding VAT; match the daily dashboard.
function networkCosts(model,daily){
 const high=daily?.high,low=daily?.low;
 if(!Number.isFinite(high)||high<0||!Number.isFinite(low)||low<0)return null;
 const factor=(daily?.tariffVat===false?1:1.25)/100;
 const months=model.highMonths.map((v,i)=>(v*high+model.lowMonths[i]*low)*factor);
 return {months,total:sum(months)};
}
return Object.freeze({calibrate,parseMonthlyCSV,networkCosts});
});
