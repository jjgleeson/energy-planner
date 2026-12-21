/* Coalescing per-appliance writes. Independent appliances do not overwrite each
 * other; every request carries the last acknowledged phase and captured scope. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.EnergyPhaseAutosave=api;})(typeof globalThis==='object'?globalThis:this,()=>{
'use strict';
function create(send,onEvent){
 const pending=new Map(),index=(scope,id)=>JSON.stringify([scope,id]);
 function lookup(scope,id){return pending.get(index(scope,id))||null;}
 function count(scope){return Array.from(pending.values()).filter(v=>v.scope===scope).length;}
 function change(scope,id,saved,desired,context){
  const k=index(scope,id),job=pending.get(k);
  if(job){job.desired=desired;onEvent({scope,id,status:'saving',desired});return;}
  if(saved===desired)return;
  const j={scope,id,saved,desired,context};pending.set(k,j);onEvent({scope,id,status:'saving',desired});void drain(k,j);
 }
 async function drain(k,j){
  try{
   while(j.desired!==j.saved){
    const target=j.desired,result=await send({scope:j.scope,id:j.id,phase:target,expected_phase:j.saved,context:j.context});
    if(result.id!==j.id||result.phase!==target)throw Error('Invalid phase acknowledgement.');
    j.saved=result.phase;onEvent({scope:j.scope,id:j.id,status:'ack',phase:j.saved,desired:j.desired});
   }
   pending.delete(k);onEvent({scope:j.scope,id:j.id,status:'saved',phase:j.saved});
  }catch(e){pending.delete(k);onEvent({scope:j.scope,id:j.id,status:'error',phase:j.saved,error:e.message||String(e)});}
 }
 return {change,lookup,count};
}
return {create};
});
