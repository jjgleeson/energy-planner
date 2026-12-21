/* Energy Planner HomeWizard views: same-origin authenticated API. */
(() => {
'use strict';
const live=document.querySelector('#view-hw-live'),register=document.querySelector('#view-hw-register');
if(!live||!register)return;
const tr=(en,sv)=>I18n.language==='sv'?sv:en;
const csrf=document.querySelector('meta[name=csrf-token]').content;
const demo=document.querySelector('meta[name=energy-demo]')?.content==='1';
const E=(tag,text='',cls='')=>{const x=document.createElement(tag);x.textContent=text;if(cls)x.className=cls;return x;};
const btn=(text,fn)=>{const b=E('button',text);b.type='button';b.onclick=fn;return b;};
const input=(type='text')=>{const x=E('input');x.type=type;return x;};
const select=(options,value)=>{const x=E('select');for(const [v,t] of options)x.add(new Option(t,v));x.value=value;return x;};
const scope=()=>window.EnergyHomeWizardScope?.()||{};
const key=s=>[s.property_id,s.configuration_id,s.configuration_revision].join(':');
let historyAccess=null,connectionSource=null,remoteId=null,remoteName=null;const phaseErrors=new Map();let phaseSavedMessage=false;
let mode='W',seriesOn=[true,true,true,true],history=[],latest=null,base=null,liveState='disconnected',scopeKey='',regKey='',reg=null,filter='',sort='name',descending=false,liveBusy=false,regBusy=false,connected=false,regError='',liveError='',baselineKey='',liveView=null,regView=null;
const phases=['Unknown','None','L1','L2','L3','L1 + L2','L1 + L3','L2 + L3','3 phases'];
const catLabel=c=>c?.[I18n.language]||c?.en||tr('Uncategorised','Okategoriserad');
const phaseLabel=p=>p==='Unknown'?tr('Unknown','Okänd'):p==='None'?tr('None','Ingen'):p==='3 phases'?tr('3 phases','3 faser'):p;
const colors=['#dc4b55','#2fa56b','#478ff2','#9e83d6'];
let phaseSummary=null,summaryKey='',summaryConnection='',summaryBusy=false,summaryDue=0,groupBusy=false,groupError='',verifyDialog=null;
const phaseMembers=p=>p==='3 phases'?['L1','L2','L3']:['L1','L2','L3','L1 + L2','L1 + L3','L2 + L3'].includes(p)?p.split(' + '):[];
const timeLabel=t=>Number.isFinite(Number(t))&&t!==null?new Date(Number(t)*1000).toLocaleString(I18n.language==='sv'?'sv-SE':'en-GB',{timeZone:'Europe/Stockholm',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}):'—';

const fmt=(n,d=0)=>Number.isFinite(n)?n.toLocaleString(I18n.language==='sv'?'sv-SE':'en-GB',{maximumFractionDigits:d,minimumFractionDigits:d}):'—';
async function req(action,args={},s=scope()){
 if(!s.ready||!s.property_id)throw Error(tr('Select a saved property first.','Välj en sparad fastighet först.'));
 const res=await fetch('api.php',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({action,property_id:s.property_id,configuration_id:s.configuration_id||0,...args})});
 let data;try{data=await res.json();}catch{throw Error(tr('Server response unavailable.','Serverns svar är inte tillgängligt.'));}
 if(!res.ok)throw Error(I18n.serverError(data.error||'Request failed'));return data;
}
async function downloadRemote(device,from,to,seconds,captured=scope()){
 const k=key(captured),res=await fetch('api.php',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({action:'remote_export',property_id:captured.property_id,device_id:device,start:from,end:to,seconds})});
 if(!res.ok)throw Error(I18n.serverError((await res.json()).error||'Export failed'));
 if(!res.headers.get('Content-Type')?.startsWith('text/csv'))throw Error('Invalid export response.');
 const blob=await res.blob();if(key(scope())!==k)throw Error(tr('Property changed.','Fastigheten ändrades.'));
 const url=URL.createObjectURL(blob),a=E('a');a.href=url;a.download='homewizard-remote-'+from+'_'+to+'-'+seconds+'s.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const css=E('style');css.textContent=`
.hw-panel{display:grid;gap:12px}.hw-flex{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.hw-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.hw-metric{border:1px solid var(--line);border-radius:8px;padding:12px;min-width:0;border-top:3px solid var(--line)}.hw-metric strong{display:block;font-size:clamp(17px,2.4vw,25px);font-variant-numeric:tabular-nums}.hw-metric small{display:block;color:var(--muted)}.hw-canvas{width:100%;height:280px;display:block}.hw-status{min-height:1.5em;color:var(--muted);font-size:13px}.hw-status.error{color:#d25555}.hw-legend[aria-pressed=false]{opacity:.45;text-decoration:line-through}.hw-table{overflow:auto}.hw-table table{min-width:740px;width:100%;border-collapse:collapse}.hw-table th,.hw-table td{padding:7px;text-align:left;border-bottom:1px solid var(--line);vertical-align:middle}.hw-table select,.hw-table input{max-width:180px;width:100%}.hw-table th button{font-weight:bold;white-space:nowrap}.hw-controls label{display:grid;gap:3px}.hw-controls input{min-width:220px}.hw-controls button{white-space:nowrap}.hw-help{font-size:13px;color:var(--muted)}.hw-phase-actions{display:flex;gap:5px;flex-wrap:wrap}.hw-pair{border:1px solid var(--line);padding:12px;border-radius:8px}.hw-pair code{overflow-wrap:anywhere;white-space:normal}.hw-label{font-size:12px;color:var(--muted)}@media(max-width:680px){.hw-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.hw-canvas{height:240px}}

.hw-phase-details{margin-top:7px;padding-top:6px;border-top:1px solid var(--line);font-size:12px;line-height:1.45;font-variant-numeric:tabular-nums}.hw-summary-note{font-size:12px;color:var(--muted);margin:0}.hw-group-input{min-width:0!important;max-width:95px!important;padding:5px!important}.ep-phase-table table{min-width:620px}.ep-phase-table td:last-child{width:auto;min-width:0}.ep-phase-table td:nth-child(4),.ep-phase-table td:nth-child(5){white-space:nowrap}.ep-phase-table td:nth-child(6){width:15%}.ep-appliance-link{border:0;background:transparent;color:var(--accent);font:inherit;text-align:left;padding:0;text-decoration:underline;text-underline-offset:2px;cursor:pointer;white-space:normal}.hw-verify-dialog{width:min(510px,calc(100vw - 32px));max-height:85vh;overflow:auto;background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:12px;padding:18px}.hw-verify-dialog::backdrop{background:#0007}.hw-verify-dialog h3{margin:0 0 12px}.hw-verify-dialog .hw-flex{margin:8px 0}.hw-verify-dialog select{max-width:100%;width:100%}.hw-verify-dialog .hw-metrics{grid-template-columns:repeat(3,minmax(0,1fr))}.hw-verify-dialog .hw-metric{padding:8px}.hw-verify-dialog .hw-metric strong{font-size:17px}.hw-verify-dialog p{margin:8px 0}
@media(max-width:680px){.ep-phase-table table{min-width:0}.ep-phase-table td:nth-child(6){width:auto}}
`;document.head.append(css);
function values(row){
 if(!row)return [null,null,null,null];
 if(mode==='W')return [row.power_l1_w,row.power_l2_w,row.power_l3_w,row.power_w].map(v=>Number.isFinite(v)?v:null);
 let a=[row.current_l1_a,row.current_l2_a,row.current_l3_a].map(v=>Number.isFinite(v)?v:null);
 return [...a,a.every(Number.isFinite)?a.reduce((x,y)=>x+y,0):null];
}
function buildLive(){
 const oldVisible=liveView?.pair?.hidden===false;liveView?.panel.remove();
 const panel=E('div','','panel hw-panel');panel.id='hwLivePanel';panel.dataset.foldDefault='open';panel.append(E('h3',tr('Live measurements','Realtidsmätningar')));live.append(panel);
 const top=E('div','','hw-flex'),status=E('span','','hw-status');
 const connect=btn(tr('Connect to HomeWizard','Anslut till HomeWizard'),()=>{pair.hidden=!pair.hidden;});
 const disconnect=btn(tr('Disconnect','Koppla från'),async()=>{if(!confirm(tr('Disconnect this property? Local logging continues; a remote connector token is revoked.','Koppla från fastigheten? Lokal loggning fortsätter; en fjärranslutningsnyckel återkallas.')))return;try{if(connectionSource==='remote')await req('remote_revoke',{device_id:remoteId});else await req('hw_disconnect');base=null;await poll(true);}catch(e){liveError=e.message;paintLive();}});
 top.append(status,connect,disconnect);panel.append(top);
 const pair=E('div','','hw-pair');pair.dataset.helpTopic='homewizard-connection';pair.hidden=!oldVisible;
 pair.append(E('strong',tr('Connect a local P1 meter','Anslut en lokal P1-mätare')),E('p',tr('On the server, install/configure the HomeWizard logger if needed, then create a one-time connection code using the administrator command below. No HomeWizard account password is needed.','Installera/konfigurera HomeWizard-loggern på servern vid behov. Skapa sedan en engångskod med administratörskommandot nedan. Inget HomeWizard-lösenord behövs.')));
 pair.append(E('code','sudo python3 /usr/local/share/energy-planner/ops/connect_homewizard.py'));
 const pairBar=E('div','','hw-flex'),code=input('password');code.autocomplete='off';code.placeholder=tr('One-time connection code','Engångskod');code.maxLength=32;code.setAttribute('aria-label',code.placeholder);
 const submit=btn(tr('Connect','Anslut'),async()=>{submit.disabled=true;const s=scope();try{await req('hw_connect',{code:code.value.trim()},s);code.value='';pair.hidden=true;liveError='';await poll(true);}catch(e){liveError=e.message;paintLive();}finally{submit.disabled=false;}});pairBar.append(code,submit);pair.append(pairBar);panel.append(pair);
 const remoteBox=E('section','','ep-connection-card');remoteBox.append(E('h4',tr('Remote P1 meter','P1-mätare på annan plats')),E('p',tr('Run a small connector on a computer on the meter’s local network. It sends readings over HTTPS; no router port forwarding or HomeWizard account credentials are needed.','Kör en liten anslutningsklient på en dator i mätarens lokala nätverk. Den skickar mätvärden via HTTPS; ingen portvidarebefordran eller inloggning till HomeWizard behövs.'),'hw-help'));
 const remoteButton=btn(tr('Create remote connection','Skapa fjärranslutning'),async()=>{
  const captured=scope(),k=key(captured),name=prompt(tr('Name the connection','Namnge anslutningen'), 'HomeWizard P1');if(!name?.trim())return;
  remoteButton.disabled=true;try{
   const r=await req('remote_create',{name:name.trim()},captured);if(key(scope())!==k)return;
   const box=E('div','','ep-token-box'),secret=E('input');secret.readOnly=true;secret.value=r.token;secret.setAttribute('aria-label',tr('Connector token','Anslutningsnyckel'));
   const url=new URL('ingest.php',location.href).href;
   const copy=btn(tr('Copy token','Kopiera nyckel'),async()=>{try{await navigator.clipboard.writeText(secret.value);copy.textContent=tr('Copied','Kopierad');}catch{secret.select();}});
   const file=E('a',tr('Download Python connector','Hämta Python-klient'));file.href='remote-connector.py';file.download='remote-connector.py';
   box.append(E('strong',tr('Save this token now — it is shown only once.','Spara nyckeln nu – den visas bara en gång.')),secret,copy,file,E('code',url),E('code','python3 remote-connector.py setup'),E('code','python3 remote-connector.py run'),E('p',tr('On Windows, use python instead of python3. Keep the configuration file private.','På Windows, använd python istället för python3. Håll konfigurationsfilen privat.'),'hw-help'),btn(tr('Done','Klar'),()=>{box.remove();poll(true);}));
   // The pairing panel is hidden on connected status, so place the token outside it.
   panel.insertBefore(box,metrics);pair.hidden=true;
  }catch(e){liveError=e.message;paintLive();}finally{remoteButton.disabled=false;}
 });
 remoteBox.append(remoteButton);pair.append(remoteBox);
 const metrics=E('div','','hw-metrics'),cards=[];
 ['L1','L2','L3',tr('Total','Totalt')].forEach((label,i)=>{const box=E('div','','hw-metric');box.style.borderTopColor=colors[i];box.append(E('span',label,'hw-label'),E('strong','—'),E('small','—','hw-live-value'));if(i<3){const details=E('div','','hw-phase-details');details.append(E('small','—','hw-phase-rating'),E('small','—','hw-phase-history'));box.append(details);}metrics.append(box);cards.push(box);});panel.append(metrics);
 const summaryNote=E('p','','hw-summary-note');panel.append(summaryNote);
 const tools=E('div','','hw-flex');
 for(const m of ['W','A']){const b=btn(m==='W'?tr('Watts','Watt'):tr('Amps','Ampere'),()=>{mode=m;paintLive();});b.dataset.mode=m;tools.append(b);}
 const baseline=btn(tr('Capture baseline','Spara baslinje'),()=>{if(!latest||liveState!=='live')return;base=structuredClone(latest);baselineKey=scopeKey;paintLive();});
 const clear=btn(tr('Clear baseline','Rensa baslinje'),()=>{base=null;paintLive();});tools.append(baseline,clear);panel.append(tools);
 const legend=E('div','','hw-flex');['L1','L2','L3',tr('Total','Totalt')].forEach((n,i)=>{const b=btn(n,()=>{seriesOn[i]=!seriesOn[i];paintLive();});b.style.color=colors[i];b.className='hw-legend';legend.append(b);});panel.append(legend);
 const canvas=E('canvas','','hw-canvas');canvas.setAttribute('role','img');canvas.setAttribute('aria-label',tr('Live phase chart, last 15 minutes','Fasdiagram i realtid, senaste 15 minuterna'));panel.append(canvas);
 const footer=E('div','','hw-help');panel.append(footer);
 const exp=E('section','','hw-pair'),expTitle=E('strong',tr('Export historical measurements','Exportera historiska mätvärden'));expTitle.dataset.helpTopic='homewizard-export';
 const expToggle=btn(tr('Export data','Exportera data'),()=>{exp.hidden=!exp.hidden;});
 tools.append(expToggle);exp.hidden=true;panel.append(exp);exp.append(expTitle);
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const start=input('date'),end=input('date');start.value=end.value=day;start.max=end.max=day;
 const resolution=select([['1','1 s'],['10','10 s'],['30','30 s'],['60','1 min'],['300','5 min'],['900','15 min'],['3600','1 h'],['86400','1 '+tr('day','dygn')]],'10');
 const field=(label,node)=>{const l=E('label',label);l.append(node);node.dataset.helpTopic='homewizard-export';return l;};
 const form=E('form','','hw-flex hw-controls'),go=E('button',tr('Export ZIP','Exportera ZIP'));go.type='submit';
 form.append(field(tr('From (inclusive)','Från (inklusive)'),start),field(tr('To (inclusive)','Till (inklusive)'),end),field(tr('Resolution','Upplösning'),resolution),go);
 const expStatus=E('p','','hw-status'),accessInfo=E('p','','hw-help');
 const exportHelp=E('p',tr('ZIP with CSV and metadata. Dates use Stockholm time. 1 s retains all original poll records (up to 7 days). Longer intervals use means, observed peaks and last energy-counter values (up to 31 days). Missing readings are not filled.','ZIP med CSV och metadata. Datum enligt Stockholmstid. 1 s behåller ursprungliga pollningar (högst 7 dagar). Längre intervall använder medelvärden, observerade toppar och senaste energimätarvärden (högst 31 dagar). Saknade mätvärden fylls inte i.'),'hw-help');exp.append(accessInfo,form,exportHelp,expStatus);
 form.onsubmit=async e=>{
   e.preventDefault();const captured=scope(),k=key(captured),r=Number(resolution.value);if(!captured.ready||!connected||go.disabled)return;
   go.disabled=true;expStatus.classList.remove('error');expStatus.textContent=tr('Preparing export…','Förbereder export…');
   try{
    if(!start.value||!end.value||start.value>end.value)throw Error(tr('Select a valid date range.','Välj giltigt datumintervall.'));
    const from=start.value,to=end.value;
    if(connectionSource==='remote'){
      if(r===1)throw Error(tr('Remote measurements have a 10-second resolution.','Fjärrmätningar har 10 sekunders upplösning.'));
      await downloadRemote(remoteId,from,to,r,captured);
      expStatus.textContent=tr('CSV downloaded.','CSV hämtad.');return;
    }
    const job=await req('hw_export_start',{start:from,end:to,seconds:r},captured);
    let status;
    for(let i=0;i<600;i++){
      await new Promise(resolve=>setTimeout(resolve,1500));
      if(key(scope())!==k)throw Error(tr('Property changed. Start a new export.','Fastigheten ändrades. Starta en ny export.'));
      status=await req('hw_export_status',{job:job.job},captured);
      if(status.state==='ready')break;
      if(status.state==='error')throw Error(status.error||tr('Export failed.','Export misslyckades.'));
      if(status.progress?.[1])expStatus.textContent=tr('Preparing days: ','Förbereder dagar: ')+status.progress.join('/');
    }
    if(status?.state!=='ready')throw Error(tr('Export timed out. Choose a smaller date range.','Exporten tog för lång tid. Välj kortare datumintervall.'));
    if(key(scope())!==k)throw Error(tr('Property changed.','Fastigheten ändrades.'));
    const res=await fetch('api.php',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({action:'hw_export_download',property_id:captured.property_id,job:job.job})});
    if(!res.ok)throw Error((await res.json()).error||'Export failed');
    if(!res.headers.get('Content-Type')?.startsWith('application/zip'))throw Error(tr('Invalid export response.','Ogiltigt exportsvar.'));
    const blob=await res.blob(),length=Number(res.headers.get('Content-Length'));if(length&&blob.size!==length)throw Error(tr('Incomplete export. Retry.','Ofullständig export. Försök igen.'));
    if(key(scope())!==k)throw Error(tr('Property changed.','Fastigheten ändrades.'));
    const url=URL.createObjectURL(blob),a=E('a');a.href=url;a.download='homewizard-'+from+'_'+to+'-'+r+'s.zip';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    expStatus.textContent=tr('Export ready · rows: ','Export klar · rader: ')+status.count;
   }catch(err){expStatus.textContent=err.message;expStatus.classList.add('error');}
   finally{go.disabled=false;}
 };

 const archive=E('details','','ep-connection-card');archive.hidden=demo;archive.append(E('summary',tr('Previous remote connections','Tidigare fjärranslutningar')),E('p',tr('Download remaining data from revoked remote connectors. History is available for up to 30 days.','Hämta kvarvarande data från återkallade fjärranslutningar. Historiken är tillgänglig i upp till 30 dagar.'),'hw-help'));
 const devices=select([['',tr('Select connector','Välj anslutning')]],''),archiveStatus=E('p','','hw-status'),af=E('form','','hw-flex hw-controls'),afrom=input('date'),ato=input('date'),ar=select([['10','10 s'],['30','30 s'],['60','1 min'],['300','5 min'],['900','15 min'],['3600','1 h'],['86400','1 '+tr('day','dygn')]],'60');
 afrom.value=ato.value=day;afrom.max=ato.max=day;
 const archiveGo=E('button',tr('Export CSV','Exportera CSV'));archiveGo.type='submit';archiveGo.disabled=true;
 af.append(field(tr('Connector','Anslutning'),devices),field(tr('From','Från'),afrom),field(tr('To','Till'),ato),field(tr('Resolution','Upplösning'),ar),archiveGo);
 archive.append(af,archiveStatus);devices.onchange=()=>archiveGo.disabled=!devices.value;
 archive.ontoggle=async()=>{if(!archive.open)return;const captured=scope(),k=key(captured);try{const r=await req('remote_list',{},captured);if(key(scope())!==k)return;devices.replaceChildren(new Option(tr('Select connector','Välj anslutning'),''),...r.devices.filter(x=>x.revoked_at!==null).map(x=>new Option(x.name+' · '+new Date(x.revoked_at*1000).toLocaleDateString(I18n.language==='sv'?'sv-SE':'en-GB'),x.id)));archiveGo.disabled=true;archiveStatus.textContent=devices.options.length>1?'':tr('No previous remote connectors.','Inga tidigare fjärranslutningar.');}catch(e){archiveStatus.textContent=e.message;}};
 af.onsubmit=async e=>{e.preventDefault();if(!devices.value||afrom.value>ato.value)return;archiveGo.disabled=true;try{await downloadRemote(devices.value,afrom.value,ato.value,Number(ar.value));archiveStatus.textContent=tr('CSV downloaded.','CSV hämtad.');}catch(e){archiveStatus.textContent=e.message;}finally{archiveGo.disabled=false;}};
 panel.append(archive);
 const observer=new ResizeObserver(()=>draw());observer.observe(canvas);liveView?.observer?.disconnect();
 liveView={panel,status,connect,disconnect,pair,cards,summaryNote,tools,legend,baseline,clear,canvas,footer,observer,expToggle,exp,accessInfo,resolution,go,exportHelp,archive};paintLive();
}
function paintLive(){
 if(!liveView)return;
 const v=liveView,labels={live:tr('Live','Realtid'),stale:tr('Stale data','Föråldrade värden'),meter_error:tr('Meter unavailable','Mätaren svarar inte'),no_data:tr('Waiting for data','Väntar på mätdata'),disconnected:tr('No HomeWizard connected','Ingen HomeWizard ansluten')};
 v.status.textContent=liveError||((labels[liveState]||liveState)+(connectionSource==='remote'?' · '+(remoteName||'Remote'):connectionSource==='local'?' · '+tr('Local logger','Lokal loggning'):''));v.status.classList.toggle('error',!!liveError||['stale','meter_error'].includes(liveState));
 if(demo)v.status.textContent=tr('Demo: simulated readings — no real meter connected.','Demo: simulerade värden – ingen verklig mätare ansluten.');
 v.exportHelp.textContent=connectionSource==='remote'?tr('CSV only. 10-second observations, up to 31 selected days within the rolling 30-day history. Longer intervals contain means, observed maxima and last energy counters.','Endast CSV. Mätvärden var 10:e sekund, upp till 31 valda dygn inom rullande 30 dagars historik. Längre intervall innehåller medelvärden, observerade maxvärden och sista energiräknare.'):tr('ZIP with CSV and metadata. Dates use Stockholm time. 1 s retains all original poll records (up to 7 days). Longer intervals use means, observed peaks and last energy-counter values (up to 31 days).','ZIP med CSV och metadata. Datum i Stockholmstid. 1 s behåller alla ursprungliga mätvärden (upp till 7 dygn). Längre intervall innehåller medelvärden, observerade maxvärden och sista energiräknare (upp till 31 dygn).');
 v.go.textContent=connectionSource==='remote'?tr('Export CSV','Exportera CSV'):tr('Export ZIP','Exportera ZIP');v.resolution.options[0].disabled=connectionSource==='remote';if(connectionSource==='remote'&&v.resolution.value==='1')v.resolution.value='10';
 v.connect.hidden=connected||demo;v.disconnect.hidden=!connected;v.expToggle.disabled=!connected;if(!connected)v.exp.hidden=true;if(connected)v.pair.hidden=true;
 v.accessInfo.textContent=connectionSource==='remote'?tr('Remote connector · 10-second readings · 30-day server history · CSV export','Fjärranslutning · mätning var 10:e sekund · 30 dagars serverhistorik · CSV-export'):historyAccess===0?tr('All stored history is authorized for this property.','All sparad historik är behörig för denna fastighet.'):Number.isFinite(historyAccess)?tr('Authorized from: ','Behörig från: ')+new Date(historyAccess*1000).toLocaleString(I18n.language==='sv'?'sv-SE':'en-GB',{timeZone:'Europe/Stockholm'}):'';
 const vals=values(latest),bv=values(base);
 v.cards.forEach((card,i)=>{card.querySelector('strong').textContent=fmt(vals[i],mode==='A'?1:0)+' '+mode;
 const extra=i<3&&latest?fmt(latest['voltage_l'+(i+1)+'_v'],1)+' V · '+fmt(latest['current_l'+(i+1)+'_a'],1)+' A':'';
 card.querySelector('.hw-live-value').textContent=base&&Number.isFinite(vals[i])&&Number.isFinite(bv[i])?'Δ '+fmt(vals[i]-bv[i],mode==='A'?1:0)+' '+mode:extra;});
 v.tools.querySelectorAll('[data-mode]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.mode===mode)));
 Array.from(v.legend.children).forEach((x,i)=>x.setAttribute('aria-pressed',String(seriesOn[i])));
 v.baseline.disabled=liveState!=='live'||!latest;v.clear.disabled=!base;
 v.footer.textContent=(latest?new Date(latest.t*1000).toLocaleTimeString(I18n.language==='sv'?'sv-SE':'en-GB',{timeZone:'Europe/Stockholm',hour12:false})+' · ':'')+(demo?tr('Simulated example · last 15 minutes · not measured data. In Amps, Total is the arithmetic sum.','Simulerat exempel · senaste 15 minuterna · inte uppmätta värden. I ampere är totalen den aritmetiska summan.'):tr('Last 15 minutes · refreshed every 5 s · measured readings, no interpolation. In Amps, Total is the arithmetic sum, not a fuse threshold.','Senaste 15 minuterna · uppdateras var 5:e sekund · uppmätta värden, ingen interpolering. I ampere är totalen den aritmetiska summan, inte en säkringsgräns.'));
 paintPhaseSummary();draw();
}
function draw(){
 if(!liveView||live.hidden)return;const c=liveView.canvas,w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;
 const dpr=window.devicePixelRatio||1;c.width=w*dpr;c.height=h*dpr;const ctx=c.getContext('2d');ctx.scale(dpr,dpr);const style=getComputedStyle(document.body),fg=style.getPropertyValue('--muted'),grid=style.getPropertyValue('--line');
 const l=56,t=12,r=w-12,b=h-30,now=Date.now()/1000,start=now-900;
 const vals=history.map(q=>values(q)),flat=vals.flatMap(a=>a.filter((v,i)=>seriesOn[i]&&Number.isFinite(v))),m=Math.max(mode==='A'?25:1000,...flat),min=Math.min(0,...flat),step=mode==='A'?5:Math.max(500,Math.ceil(m/4/500)*500),max=Math.max(step,Math.ceil(m/step)*step),bottom=Math.floor(min/step)*step;
 const X=x=>l+(x-start)/900*(r-l),Y=y=>b-(y-bottom)/(max-bottom)*(b-t);ctx.font='12px system-ui';ctx.lineWidth=1;ctx.textAlign='right';ctx.fillStyle=fg;
 for(let y=bottom;y<=max;y+=step){const q=Y(y);ctx.strokeStyle=grid;ctx.beginPath();ctx.moveTo(l,q);ctx.lineTo(r,q);ctx.stroke();ctx.fillText(fmt(y),l-7,q+4);}
 ctx.textAlign='center';for(let i=0;i<6;i++){const ts=start+i*180,x=X(ts);ctx.fillText(new Date(ts*1000).toLocaleTimeString(I18n.language==='sv'?'sv-SE':'en-GB', {timeZone:'Europe/Stockholm',hour:'2-digit',minute:'2-digit',hour12:false}),x,b+19);}
 ctx.save();ctx.beginPath();ctx.rect(l,t,r-l,b-t);ctx.clip();
 if(seriesOn[3]){
  ctx.save();ctx.fillStyle=colors[3];ctx.globalAlpha=.16;let segment=[];
  const fill=()=>{if(segment.length<2){segment=[];return;}ctx.beginPath();ctx.moveTo(X(segment[0][0]),Y(0));for(const [ts,v] of segment)ctx.lineTo(X(ts),Y(v));ctx.lineTo(X(segment.at(-1)[0]),Y(0));ctx.closePath();ctx.fill();segment=[];};
  for(let i=0;i<history.length;i++){const ts=history[i].t,v=vals[i][3];if(!Number.isFinite(v)){fill();continue;}if(segment.length&&ts-segment.at(-1)[0]>30)fill();segment.push([ts,v]);}fill();ctx.restore();
 }
 if(mode==='A')for(const a of [16,20,25]){ctx.setLineDash([6,5]);ctx.strokeStyle='#e99a46';ctx.beginPath();ctx.moveTo(l,Y(a));ctx.lineTo(r,Y(a));ctx.stroke();ctx.setLineDash([]);ctx.fillStyle='#e99a46';ctx.textAlign='right';ctx.fillText(a+' A',r-4,Y(a)-4);}
 for(let k=0;k<3;k++){if(!seriesOn[k])continue;ctx.strokeStyle=colors[k];ctx.lineWidth=2;ctx.setLineDash(k===1?[6,3]:k===2?[2,3]:[]);ctx.beginPath();let prev=null;for(let i=0;i<history.length;i++){const q=history[i],v=vals[i][k];if(!Number.isFinite(v)){prev=null;continue;}if(prev===null||q.t-prev>30)ctx.moveTo(X(q.t),Y(v));else ctx.lineTo(X(q.t),Y(v));prev=q.t;}ctx.stroke();}
 ctx.restore();
}
async function poll(force=false){
 if(live.hidden&&!force)return;if(liveBusy)return;const s=scope(),k=key(s);
 if(demo){const now=Math.floor(Date.now()/5000)*5,make=t=>{const wave=(a,b)=>Math.round(a+b*Math.sin(t/43)),event=Math.floor(t/150)%4===1?1450:0,p=[wave(210,24)+event,wave(620,54),wave(180,22)+event];return {t,power_w:p.reduce((a,b)=>a+b,0),...Object.fromEntries(p.flatMap((w,i)=>[['power_l'+(i+1)+'_w',w],['current_l'+(i+1)+'_a',w/230],['voltage_l'+(i+1)+'_v',230]]))};};history=Array.from({length:181},(_,i)=>make(now-900+i*5));latest=history.at(-1);connected=false;liveState='live';liveError='';if(scopeKey!==k){scopeKey=k;base=null;}paintLive();return;}

 if(!s.ready||!s.property_id){connected=false;history=[];latest=null;liveState='disconnected';liveError=tr('Select a property first.','Välj en fastighet först.');paintLive();return;}
 if(scopeKey!==k){scopeKey=k;history=[];latest=null;base=null;connected=false;historyAccess=null;connectionSource=null;remoteId=null;remoteName=null;liveView?.panel.querySelectorAll('.ep-token-box').forEach(el=>el.remove());if(liveView?.archive)liveView.archive.open=false;}
 liveBusy=true;try{
 const x=await req('hw_status',{},s);if(key(scope())!==k)return;connected=x.connected;connectionSource=x.source;remoteId=x.device_id||null;remoteName=x.name||null;historyAccess=x.history_from!==null&&x.history_from!==undefined?Number(x.history_from):x.connected_at?Date.parse(x.connected_at.replace(" ","T")+"Z")/1000:null;
 const v=connected?await req('hw_live',{},s):{status:'disconnected',latest:null,history:[]};if(key(scope())!==k)return;
 latest=v.latest||null;history=Array.isArray(v.history)?v.history:[];liveState=v.status||'no_data';liveError='';
 }catch(e){liveError=e.message;liveState='stale';}finally{liveBusy=false;paintLive();if(key(scope())===k&&!live.hidden)loadPhaseSummary(force);}
}
const phaseSaver=EnergyPhaseAutosave.create(async job=>req('hw_set_phase',{id:job.id,phase:job.phase,expected_phase:job.expected_phase},job.context),event=>{
 if(event.scope!==regKey||key(scope())!==regKey)return;
 const row=reg?.rows.find(r=>r.id===event.id);
 if(row&&event.phase!==undefined){if(row.phase!==event.phase)row.verification=null;row.phase=event.phase;}
 if(event.status==='error'){phaseErrors.set(event.id,event.error);phaseSavedMessage=false;}
 else{phaseErrors.delete(event.id);if(event.status==='saved')phaseSavedMessage=true;}
 updateRegisterStatus();
 updatePhaseControl(event.id);paintPhaseSummary();
});
function connectionKey(){return JSON.stringify([connected,connectionSource,remoteId,historyAccess]);}
function paintPhaseSummary(){
 if(!liveView)return;const s=scope(),k=key(s),ready=!!s.ready&&!!s.property_id;
 const registerReady=ready&&regKey===k&&!!reg&&!regError;
 const rows=registerReady?reg.rows:[];
 const x=ready&&summaryKey===k&&summaryConnection===connectionKey()&&connected?phaseSummary:null;
 ['L1','L2','L3'].forEach((p,i)=>{
  const assigned=rows.filter(r=>phaseMembers(r.phase).includes(p)),known=assigned.filter(r=>Number.isFinite(r.rated_w)&&r.rated_w>=0),rated=known.reduce((a,r)=>a+r.rated_w/phaseMembers(r.phase).length,0),incomplete=known.length!==assigned.length;
  const power=known.length?fmt(rated)+' W'+(incomplete?'*':''):assigned.length?'—':'0 W';
  const details=liveView.cards[i].querySelector('.hw-phase-rating'),historic=liveView.cards[i].querySelector('.hw-phase-history'),stat=x?.stats?.[i];
  details.textContent=(registerReady?assigned.length:'—')+' '+tr('appliances','apparater')+' · '+tr('Rated','Märkeffekt')+' '+(registerReady?power:'—');
  historic.textContent=tr('Max','Max')+' '+fmt(stat?.max,1)+' A · '+tr('Avg','Medel')+' '+fmt(stat?.avg,1)+' A';
  historic.title=stat?fmt(stat.count)+' '+tr('valid observations','giltiga mätvärden'):'';
 });
 const note=[tr('Rated power: configured maximum electrical power, assumed equally split between assigned phases (not verified load distribution). * Partial sum; — no known power. Not measured simultaneous load.','Märkeffekt: angiven maximal eleffekt, antas vara jämnt fördelad mellan tilldelade faser (inte verifierad lastfördelning). * Ofullständig summa; — ingen känd effekt. Inte uppmätt samtidig belastning.')];
 const unknown=rows.filter(r=>r.phase!=='None'&&!phaseMembers(r.phase).length).length;
 if(registerReady&&unknown)note.push(tr('Appliances with unassigned phase: ','Apparater med okänd fas: ')+fmt(unknown));
 if(demo)note.push(tr('Demo: no measured phase statistics.','Demo: ingen uppmätt fasstatistik.'));
 else if(!ready)note.push(tr('Select a saved property.','Välj en sparad fastighet.'));
 else if(!connected)note.push(tr('No meter connected.','Ingen mätare ansluten.'));
 else if(x?.state==='ready'){
  note.push(tr('Last 7 days, available observations','Senaste 7 dygnen, tillgängliga mätvärden')+(x.first!==null&&x.first!==undefined?' · '+timeLabel(x.first)+' – '+timeLabel(x.last):' · '+tr('No data','Inga mätvärden')));
 }else if(x?.state==='disconnected')note.push(tr('No meter connected.','Ingen mätare ansluten.'));
 else if(x?.state==='unavailable')note.push(tr('Phase statistics unavailable.','Fasstatistik ej tillgänglig.'));
 else note.push(tr('Loading phase statistics…','Hämtar fasstatistik…'));
 if(ready&&regError&&regKey===k)note.push(tr('Appliance register unavailable.','Apparatregistret ej tillgängligt.'));
 liveView.summaryNote.textContent=note.join(' · ');
}
async function loadPhaseSummary(force=false){
 if(live.hidden||demo)return;const s=scope(),k=key(s),c=connectionKey();
 if(!s.ready||!s.property_id||!connected||scopeKey!==k)return;
 if(k!==summaryKey||c!==summaryConnection){summaryKey=k;summaryConnection=c;phaseSummary=null;summaryDue=0;paintPhaseSummary();}
 if(summaryBusy||(!force&&Date.now()<summaryDue))return;
 summaryBusy=true;
 const valid=()=>key(scope())===k&&summaryKey===k&&summaryConnection===c&&connectionKey()===c;
 try{const x=await req('hw_phase_summary',{},s);if(!valid())return;phaseSummary=x.state==='pending'&&phaseSummary?.state==='ready'?phaseSummary:x;summaryDue=Date.now()+(x.state==='pending'?5000:60000);}
 catch{if(valid()){phaseSummary={state:'unavailable'};summaryDue=Date.now()+60000;}}
 finally{summaryBusy=false;paintPhaseSummary();}
}
function exportRegister(){
 if(!reg||key(scope())!==regKey||groupBusy||phaseSaver.count(regKey))return;
 const quote=(v,isText=true)=>{let t=String(v??'');if(isText&&/^[\s]*[=+@-]/.test(t))t="'"+t;return '"'+t.replaceAll('"','""')+'"';};
 const header=['Appliance','Room','Category','Phase','Rated power (W)','Group number'],sv=['Apparat','Utrymme','Kategori','Fas','Märkeffekt (W)','Gruppnummer'];
 const lines=[(I18n.language==='sv'?sv:header).map(t=>quote(t)).join(';'),...reg.rows.map(r=>[quote(r.name),quote(r.room),quote(catLabel(r.category)),quote(phaseLabel(r.phase)),quote(Number.isFinite(r.rated_w)?String(r.rated_w).replace('.',I18n.language==='sv'?',':'.'):'',false),quote(r.group_number)].join(';'))];
 const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'})),a=E('a');a.href=url;a.download='apparat-och-fasregister.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function openVerification(){
 const captured=scope(),k=key(captured);if(!reg||k!==regKey||demo||verifyDialog||phaseSaver.count(k)||groupBusy)return;
 const dialog=E('dialog','','hw-verify-dialog');verifyDialog=dialog;dialog.setAttribute('aria-labelledby','hw-verify-title');
 const title=E('h3',tr('Verify appliance phase','Verifiera apparatens fas'));title.id='hw-verify-title';dialog.append(title);
 const info=E('p',tr('Select an appliance, capture a baseline, then turn the appliance on or off using its normal controls. Wait until the load has stabilised and capture again. Other household loads can affect the result. Confirm the phase yourself.','Välj en apparat, spara en baslinje och slå sedan på eller av apparaten med dess vanliga reglage. Vänta tills lasten stabiliserats och mät igen. Andra laster i huset kan påverka resultatet. Bekräfta fasen själv.'),'hw-help');
 const appliance=select([['',tr('Select appliance','Välj apparat')],...reg.rows.filter(r=>r.phase!=='None').map(r=>[r.id,r.name+(r.room?' – '+r.room:'')])],'');appliance.setAttribute('aria-label',tr('Appliance','Apparat'));
 const previous=E('p','','hw-help'),state=E('p','','hw-status'),delta=E('div','','hw-metrics');
 const selectedPhase=select([['',tr('Confirm phase','Bekräfta fas')],...phases.filter(p=>phaseMembers(p).length).map(p=>[p,phaseLabel(p)])],'');selectedPhase.setAttribute('aria-label',tr('Confirmed phase','Bekräftad fas'));
 let before=null,after=null,expected='Unknown',busy=false;
 const selected=()=>reg?.rows.find(r=>r.id===appliance.value);
 function render(){
  const r=selected();previous.textContent=r?.verification?tr('Last confirmed: ','Senast bekräftad: ')+phaseLabel(r.verification.phase)+' · '+timeLabel(r.verification.confirmed_at):r?tr('Registered phase: ','Registrerad fas: ')+phaseLabel(r.phase):'';
  delta.replaceChildren();
  if(before&&after)['L1','L2','L3'].forEach((p,i)=>{
   const diff=f=>Number.isFinite(before[f])&&Number.isFinite(after[f])?after[f]-before[f]:null;
   const w=diff('power_l'+(i+1)+'_w'),a=diff('current_l'+(i+1)+'_a'),signed=(n,d=0)=>Number.isFinite(n)?(n>0?'+':'')+fmt(n,d):'—';
   const card=E('div','','hw-metric');card.style.borderTopColor=colors[i];card.append(E('small',p),E('strong',signed(w)+' W'),E('small',signed(a,1)+' A'));delta.append(card);
  });
  const comparable=before&&after&&[1,2,3].some(i=>['power_l'+i+'_w','current_l'+i+'_a'].some(f=>Number.isFinite(before[f])&&Number.isFinite(after[f])));
  appliance.disabled=busy;capture.disabled=busy||!r;measure.disabled=busy||!before;selectedPhase.disabled=busy||!comparable;save.disabled=busy||!comparable||!selectedPhase.value||!r;
 }
 async function take(isAfter){
  busy=true;state.textContent=tr('Reading meter…','Läser mätaren…');render();
  try{
   if(key(scope())!==k)throw Error(tr('Property or configuration changed.','Fastigheten eller konfigurationen ändrades.'));
   const x=await req('hw_live',{},captured),sample=x.history?.at(-1);if(key(scope())!==k||!dialog.open)return;
   if(x.status!=='live'||!sample||Date.now()/1000-sample.t>35)throw Error(tr('No fresh meter reading. Connect HomeWizard and retry.','Ingen aktuell mätning. Anslut HomeWizard och försök igen.'));
   if(isAfter){if(!before||sample.t<=before.t)throw Error(tr('Wait for a new meter reading and try again.','Vänta på ett nytt mätvärde och försök igen.'));after=sample;selectedPhase.value='';state.textContent=tr('Before: ','Före: ')+timeLabel(before.t)+' · '+tr('After: ','Efter: ')+timeLabel(after.t);}
   else{before=sample;after=null;selectedPhase.value='';state.textContent=tr('Baseline captured: ','Baslinje sparad: ')+timeLabel(before.t);}
  }catch(e){state.textContent=e.message;}finally{busy=false;render();}
 }
 const capture=btn(tr('Capture baseline','Spara baslinje'),()=>take(false)),measure=btn(tr('Measure again','Mät igen'),()=>take(true));
 const save=btn(tr('Confirm and save','Bekräfta och spara'),async()=>{
  if(!before||!after||!selectedPhase.value||busy||key(scope())!==k)return;
  busy=true;render();
  try{const x=await req('hw_verify_phase',{id:appliance.value,phase:selectedPhase.value,expected_phase:expected,before:before.t,after:after.t},captured);if(key(scope())!==k||!dialog.open)return;const r=selected();if(r){r.phase=x.phase;r.verification=x.verification;}phaseSavedMessage=true;dialog.close();paintRegister();}
  catch(e){state.textContent=e.message;}finally{busy=false;if(dialog.open)render();}
 });
 const close=btn(tr('Close','Stäng'),()=>dialog.close());
 const actions=E('div','','hw-flex'),confirm=E('div','','hw-flex');actions.append(capture,measure);confirm.append(save,close);
 dialog.append(info,appliance,previous,actions,state,delta,selectedPhase,confirm);
 appliance.onchange=()=>{before=after=null;expected=selected()?.phase||'Unknown';selectedPhase.value='';state.textContent='';render();};selectedPhase.onchange=render;
 dialog.addEventListener('close',()=>{dialog.remove();if(verifyDialog===dialog)verifyDialog=null;});
 document.body.append(dialog);dialog.showModal();render();
}
function buildRegister(){
 regView?.panel.remove();const panel=E('div','','panel hw-panel');panel.id='hwRegisterPanel';panel.dataset.foldDefault='open';panel.append(E('h3',tr('Registered appliances','Registrerade apparater')));register.append(panel);
 const hint=E('p',tr('Names, rooms and categories come from the shared property appliance register. Edit them in Appliances. Phase and group changes are saved automatically.','Namn, utrymmen och kategorier hämtas från fastighetens gemensamma apparatregister. Ändra dem under Apparater. Fas- och gruppändringar sparas automatiskt.'),'hw-help');panel.append(hint);
 const controls=E('div','','hw-flex hw-controls'),search=input('search');search.placeholder=tr('Search appliance, room, category or phase…','Sök apparat, utrymme, kategori eller fas…');search.value=filter;search.setAttribute('aria-label',search.placeholder);search.oninput=()=>{filter=search.value;paintRegister();};
 const refresh=btn(tr('Retry','Försök igen'),()=>loadRegister(true));refresh.hidden=true;
 const manage=btn(tr('Manage appliances','Hantera apparater'),()=>document.querySelector('[data-view-target="sources"]')?.click());
 const verify=btn(tr('Verify phase','Verifiera fas'),openVerification),csv=btn(tr('Export CSV','Exportera CSV'),exportRegister);controls.append(search,refresh,manage,verify,csv);panel.append(controls);const status=E('div','','hw-status ep-phase-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');panel.append(status);const body=E('div','','hw-table ep-phase-table');panel.append(body);
 regView={panel,controls,search,refresh,status,body,verify,csv};paintRegister();
}
function updateRegisterStatus(){
 if(!regView)return;const v=regView,s=scope(),pending=phaseSaver.count(regKey);
 const count=reg?.rows.length||0,assigned=reg?.rows.filter(r=>phaseMembers(r.phase).length).length||0,none=reg?.rows.filter(r=>r.phase==='None').length||0;
 const summary=reg?count+' '+tr('appliances','apparater')+' · '+assigned+' '+tr('phase assigned','fas tilldelad')+(none?' · '+none+' '+tr('no electrical phase','ingen elektrisk fas'):''):'';
 const extra=groupBusy?tr('Saving group number…','Sparar gruppnummer…'):pending?tr('Saving phase changes…','Sparar fasändringar…'):phaseErrors.size?tr('A phase change was not saved. Reload the register and retry.','En fasändring sparades inte. Läs in registret igen och försök igen.'):phaseSavedMessage?tr('Phase saved','Fas sparad'):tr('Automatic saving','Automatisk sparning');
 v.status.textContent=regError||groupError||(reg?[summary,extra,s.dirty?tr('Unsaved appliance edits are not reflected here.','Osparade apparatändringar visas inte här ännu.'):''].filter(Boolean).join(' · '):'');
 v.status.classList.toggle('error',!!regError||!!groupError||phaseErrors.size>0);v.refresh.hidden=!(regError||groupError||phaseErrors.size);v.refresh.disabled=!!pending||groupBusy||regBusy;v.verify.disabled=!reg?.rows.some(r=>r.phase!=='None')||!!pending||groupBusy||regBusy||demo||!!regError||phaseErrors.size>0;v.csv.disabled=!reg?.rows.length||!!pending||groupBusy||regBusy||!!regError||phaseErrors.size>0;
}
function updatePhaseControl(id){
 if(!regView||!reg)return;const row=reg.rows.find(r=>r.id===id);if(!row)return;
 const sel=regView.body.querySelector('[data-phase-id="'+id+'"]'),note=regView.body.querySelector('[data-phase-status="'+id+'"]'),pending=phaseSaver.lookup(regKey,id);
 if(sel){sel.value=pending?.desired??row.phase;sel.disabled=phaseErrors.has(id);sel.setAttribute('aria-invalid',String(phaseErrors.has(id)));}
 if(note){note.textContent=pending?tr('Saving…','Sparar…'):phaseErrors.has(id)?tr('Not saved — retry','Ej sparad – försök igen'):'';note.classList.toggle('cloud-error',phaseErrors.has(id));note.title=phaseErrors.get(id)||'';}
}
function paintRegister(){
 if(!regView)return;const v=regView;updateRegisterStatus();paintPhaseSummary();
 const focus=document.activeElement?.dataset?.phaseId;
 v.body.replaceChildren();if(!reg)return;
 const table=E('table'),head=E('thead'),hr=E('tr');
 for(const [k,label] of [['name',tr('Appliance','Apparat')],['room',tr('Room','Utrymme')],['category',tr('Category','Kategori')],['phase',tr('Phase','Fas')],['rated_w',tr('Rated power','Märkeffekt')],['group_number',tr('Group number','Gruppnummer')]]){
  const th=E('th');th.scope='col';th.setAttribute('aria-sort',sort===k?(descending?'descending':'ascending'):'none');
  th.append(btn(label+(sort===k?(descending?' ↓':' ↑'):''),()=>{if(sort===k)descending=!descending;else{sort=k;descending=false;}paintRegister();}));hr.append(th);
 }
 head.append(hr);table.append(head);
 const sortValue=r=>sort==='category'?catLabel(r.category):r[sort]??'';
 const rows=reg.rows.filter(r=>[r.name,r.room,r.phase,phaseLabel(r.phase),catLabel(r.category),r.group_number].join(' ').toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase())).sort((a,b)=>(sort==='rated_w'?(a.rated_w??-1)-(b.rated_w??-1):String(sortValue(a)).localeCompare(String(sortValue(b)),I18n.language==='sv'?'sv-SE':'en-GB',{numeric:true}))*(descending?-1:1));
 const tbody=E('tbody');for(const r of rows){
  const row=E('tr'),name=E('td'),link=btn(r.name,()=>{if(!window.EnergyOpenAppliance?.(r.id)){regError=tr('Appliance not found in the current configuration. Save or reload it first.','Apparaten saknas i aktuell konfiguration. Spara eller läs in den först.');updateRegisterStatus();}});link.className='ep-appliance-link';name.append(link);row.append(name,E('td',r.room||'—'),E('td',catLabel(r.category),'ep-phase-category'));Array.from(row.children).forEach((cell,j)=>cell.dataset.label=[tr('Appliance','Apparat'),tr('Room','Utrymme'),tr('Category','Kategori')][j]);
  const phase=select(phases.map(p=>[p,phaseLabel(p)]),r.phase);phase.dataset.phaseId=r.id;phase.setAttribute('aria-label',r.name+' · '+tr('Phase','Fas'));
  const ptd=E('td'),note=E('small','','ep-phase-row-status');note.dataset.phaseStatus=r.id;ptd.dataset.label=tr('Phase','Fas');ptd.append(phase,note);row.append(ptd);
  const watts=E('td',Number.isFinite(r.rated_w)?fmt(r.rated_w,Number.isInteger(r.rated_w)?0:1)+' W':'—');watts.dataset.label=tr('Rated power','Märkeffekt');watts.title=tr('Configured maximum / selected electrical power in Appliances; not a verified nameplate value.','Maximal / vald eleffekt i Apparater; inte verifierat märkskyltvärde.');
  const gtd=E('td'),group=input();gtd.dataset.label=tr('Group number','Gruppnummer');group.className='hw-group-input';group.dataset.groupId=r.id;group.value=r.group_number||'';group.maxLength=40;group.placeholder='—';group.setAttribute('aria-label',r.name+' · '+gtd.dataset.label);
  group.onchange=async()=>{const captured=scope(),k=key(captured),value=group.value.trim();if(k!==regKey||groupBusy){group.value=r.group_number||'';return;}groupBusy=true;groupError='';regView.body.querySelectorAll('[data-group-id]').forEach(x=>x.disabled=true);updateRegisterStatus();try{const x=await req('hw_set_group',{id:r.id,group_number:value,expected_group_number:r.group_number||''},captured);if(key(scope())!==k||regKey!==k)return;r.group_number=x.group_number;group.value=r.group_number;}catch(e){if(key(scope())===k){groupError=e.message;group.value=r.group_number||'';}}finally{groupBusy=false;regView?.body.querySelectorAll('[data-group-id]').forEach(x=>x.disabled=false);updateRegisterStatus();if(k===regKey&&!groupError)paintRegister();}};
  gtd.append(group);row.append(watts,gtd);tbody.append(row);
  phase.onchange=()=>{const captured=scope(),k=key(captured);if(k!==regKey||!captured.ready){phase.value=r.phase;return;}phaseSavedMessage=false;phaseSaver.change(k,r.id,r.phase,phase.value,captured);};
 }
 table.append(tbody);if(!rows.length)v.body.append(E('p',filter?tr('No matching appliances.','Inga matchande apparater.'):tr('No saved appliances. Add them in Appliances.','Inga sparade apparater. Lägg till dem i Apparater.'),'ep-empty'));else v.body.append(table);
 for(const r of rows)updatePhaseControl(r.id);
 if(focus)v.body.querySelector('[data-phase-id="'+focus+'"]')?.focus({preventScroll:true});
}
async function loadRegister(force=false){
 if(register.hidden&&live.hidden&&!force)return;if(regBusy)return;const s=scope(),k=key(s);
 if(!s.ready||!s.property_id){if(!s.property_id){reg=null;regError=tr('Select a property first.','Välj en fastighet först.');paintRegister();}return;}
 if(k===regKey&&(phaseSaver.count(k)||groupBusy||(!force&&document.activeElement?.dataset?.groupId)))return;
 
 if(k!==regKey){reg=null;phaseErrors.clear();phaseSavedMessage=false;groupError='';regKey=k;verifyDialog?.close();buildRegister();}else regKey=k;
 regBusy=true;updateRegisterStatus();
 try{const x=await req('hw_register',{},s);if(key(scope())!==k||groupBusy||phaseSaver.count(k)||(!force&&document.activeElement?.dataset?.groupId))return;if(!force&&reg&&!regError&&JSON.stringify(reg)===JSON.stringify(x))return;reg=x;regError='';if(force)groupError='';phaseErrors.clear();phaseSavedMessage=false;paintRegister();}
 catch(e){if(key(scope())===k){regError=e.message;paintRegister();}}
 finally{regBusy=false;updateRegisterStatus();focusReviewField();}
}
let reviewTarget=null;
function focusReviewField(){if(!reviewTarget||register.hidden||reviewTarget.key!==key(scope())||regKey!==reviewTarget.key||regBusy)return;const node=regView?.body.querySelector((reviewTarget.field==='group'?'[data-group-id="':'[data-phase-id="')+reviewTarget.id+'"]');if(node){reviewTarget=null;window.EnergySections?.reveal(node);node.scrollIntoView({block:'center'});node.focus({preventScroll:true});}}
function activate(id){if(id==='hw-live'){loadRegister(true);poll(true);requestAnimationFrame(draw);}if(id==='hw-register')loadRegister(true);}
window.EnergyHomeWizard={activate,openField:(id,field)=>{if(!/^[a-f0-9]{32}$/.test(id))return;reviewTarget={id,field,key:key(scope())};filter='';if(regView)regView.search.value='';document.querySelector('[data-view-target="hw-register"]')?.click();if(regKey===key(scope())&&reg){paintRegister();focusReviewField();}}};
buildLive();buildRegister();I18n.onChange(()=>{verifyDialog?.close();buildLive();buildRegister();});
setInterval(()=>{if(!live.hidden)poll();if(!live.hidden||!register.hidden)loadRegister();},5000);
if(!live.hidden||!register.hidden)loadRegister(true);if(!live.hidden)poll(true);
})();
