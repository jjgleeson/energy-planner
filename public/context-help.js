/* Presentation-only contextual documentation. Stable topic IDs, independent of translated labels. */
(()=>{'use strict';
const topics={
 'sources-general':['Appliance details and status','Apparatuppgifter och status'],
 'sources-power':['Electrical power and available power','Eleffekt och tillgänglig effekt'],
 'sources-model':['Choosing an energy model','Val av energimodell'],
 'sources-fixed':['Fixed power and standby baseline','Fast effekt och standby-baslast'],
 'sources-cycle':['Consumption per cycle','Förbrukning per cykel'],
 'sources-standby':['Standby power','Standbyeffekt'],
 'sources-thermal':['Thermal model and heating method','Termisk modell och värmemetod'],
 'schedules-thermal':['Thermal schedules','Termiska driftscheman'],
 'schedules-fixed':['Fixed-power schedules','Driftschema för fast effekt'],
 'schedules-cycle':['Cycle schedules','Cykelscheman'],
 'schedules-months':['Active months and repeat days','Aktiva månader och veckodagar'],
 'schedules-notes':['Schedule notes and high-tariff share','Schemaanteckningar och högtariffandel'],
 'spaces-basic':['Space details and combined spaces','Utrymmesuppgifter och kombinerade utrymmen'],
 'spaces-dimensions':['Dimensions and openings','Mått och öppningar'],
 'spaces-thermal':['Space and property thermal defaults','Termiska standardvärden för utrymme och fastighet'],
 'thermal-inputs':['Manual and calculated thermal parameters','Manuella och beräknade termiska parametrar'],
 'thermal-background':['Background temperature and floor heating','Grundtemperatur och golvvärme'],
 'thermal-cop':['COP curve','COP-kurva'],
 'weather-location':['Property location and electricity area','Fastighetens plats och elområde'],
 'weather-rates':['Rates, energy tax and VAT','Avgifter, energiskatt och moms'],
 'weather-tariff':['Tariff schedule and calendar','Tariffschema och kalender'],
 'weather-climate':['Climate settings and retrieval','Klimatinställningar och hämtning'],
 'daily-period':['Date period and manual support','Datumperiod och manuellt elstöd'],
 'comparison-scenarios':['Compare saved configurations','Jämför sparade konfigurationer'],
 'comparison-data':['Measurement scope and baseline','Mätdata och baslast'],
 'comparison-weather':['Historical weather and calibration','Historiskt väder och kalibrering'],
 'homewizard-connection':['Local and remote connection','Lokal anslutning och fjärranslutning'],
 'homewizard-export':['Historical measurement export','Export av historiska mätvärden'],
 'homewizard-register':['Phase and group register','Apparat- och fasregister'],
 'homewizard-verify':['Verify appliance phase','Verifiera apparatens fas'],
 'homewizard-live':['Interpret live measurements','Tolka realtidsmätvärden'],
 'files':['Import, export and backups','Import, export och säkerhetskopior'],
 'accounts':['Properties and configurations','Fastigheter och konfigurationer'],
 'results':['Monthly results and temperature','Månadsresultat och temperatur'],
 'daily':['Daily overview','Daglig översikt'],
 'schedules':['Operating schedules','Driftscheman']
};
const fields=[
 ['[data-k="name"],[data-k="modelDetails"],[data-k="roomId"],[data-k="status"],[data-category-slot] select','sources-general'],
 ['[data-k="power"],[data-k="duty"]','sources-power'],
 ['[data-k="modelKind"]','sources-model'],
 ['[data-k="method"]','sources-thermal'],
 ['[data-k="operatingWatts"]','sources-fixed'],
 ['[data-k="cycleKwh"],[data-k="cycleMinutes"]','sources-cycle'],
 ['[data-k="standbyWatts"]','sources-standby'],
 ['[data-k="thermalMode"],[data-k="loss"],[data-k="mass"],[data-k="scale"]','thermal-inputs'],
 ['[data-k="backgroundMode"],[data-k="backgroundTemp"],[data-k="gain"],[data-k="ambient"],[data-k="exposure"]','thermal-background'],
 ['[data-k="schedule"]','schedules-notes'],
 ['#roomName,#roomType,#roomLocationGroup','spaces-basic'],
 ['#roomLength,#roomWidth,#roomHeight,#roomDoors,#roomWindows','spaces-dimensions'],
 ['#roomAch,#roomThermalinsulation,#roomThermalconstruction,#roomThermalexposure,#roomThermalventilation','spaces-thermal'],
 ['[id^="propertyThermal"]:is(input,select)','spaces-thermal'],
 ['#property-postcode,#property-coords,#property-zone','weather-location'],
 ['#property-high,#property-low,#property-markup,#property-energyTax','weather-rates'],
 ['[data-t="year"],[data-t="start"],[data-t="end"],[data-t="exclusions"]','weather-tariff'],
 ['[data-w="daily"]','weather-climate'],
 ['#sdBgTemp','schedules-thermal'],
 ['#range,#elSupport','daily-period'],
 ['#cloudProperty,#cloudConfig','accounts'],
 ['#configImportFile','files']
];
const headings=[
 ['#roomTitle','spaces-basic'],
 ['#roomDimensionsSection > summary,#roomOpeningsSection > summary','spaces-dimensions'],
 ['#roomThermalSection > summary','spaces-thermal'],
 ['#propertyLocation h3','weather-location'],
 ['#propertyTariffCalendar > h3','weather-tariff'],
 ['#propertyThermalPanel h3','spaces-thermal'],
 ['#sdBackgroundHeading,#sdPeriodsHeading','schedules-thermal'],
 ['#sdMonthsHeading','schedules-months'],
 ['#esContinuousWrap','schedules-fixed'],
 ['#esMonthsHeading','schedules-months'],
 ['#monthlyChartPanel > h2,#monthlyChartPanel > h3,#dailyTemperaturePanel > h2,#dailyTemperaturePanel > h3','results'],
 ['#hourlyTemperaturePanel > h2,#hourlyTemperaturePanel > h3','daily'],
 ['#hwLivePanel > h3','homewizard-live'],
 ['#hwRegisterPanel > h3','homewizard-register'],
 ['#hw-verify-title','homewizard-verify'],
 ['#configImportTitle','files']
];
let sequence=0;
const language=()=>I18n.language==='sv'?'sv':'en';
function localize(a){const topic=a.dataset.docLink,l=language(),words=topics[topic];if(!words)return;
 const title=(l==='sv'?'Hjälp: ':'Help: ')+words[l==='sv'?1:0];
 a.href='documentation.html?lang='+l+'#'+l+'-'+topic;a.title=title;a.setAttribute('aria-label',title);
}
function link(topic){const a=document.createElement('a');a.className='ep-context-help';a.textContent='?';a.dataset.docLink=topic;a.target='_blank';a.rel='noopener';localize(a);
 // Opening help must not activate a neighboring disclosure or form control.
 a.addEventListener('click',e=>e.stopPropagation());return a;
}
function has(node){return node.querySelector(':scope > .ep-context-help, :scope > .ep-help-caption > .ep-context-help');}
function heading(node,topic){const existing=has(node);if(existing){if(existing.dataset.docLink!==topic){existing.dataset.docLink=topic;localize(existing);}return;}if(node.querySelector(':scope > .ws-help'))return;
 const a=link(topic);node.append(a);node.classList.add('ep-help-heading');
}
function field(control,topic){
 if(control.type==='checkbox'||control.type==='radio')return;
 const label=control.labels?.[0]||control.closest('label');if(!label||has(label))return;
 // Retain original label, input, event listeners, and localization text nodes.
 // Give the input an accessible name from the caption alone, not from the help link.
 const words=Array.from(label.childNodes).filter(n=>n.nodeType===3&&n.data.trim());
 if(!words.length)return;
 const row=document.createElement('span'),caption=document.createElement('span');
 row.className='ep-help-caption';caption.className='ep-help-text';caption.id='ep-help-caption-'+(++sequence);
 label.insertBefore(row,words[0]);for(const n of words)caption.append(n);
 row.append(caption,link(topic));
 if(!control.hasAttribute('aria-label')&&!control.hasAttribute('aria-labelledby'))control.setAttribute('aria-labelledby',caption.id);
}
function scan(){
 for(const [selector,topic] of fields)for(const el of document.querySelectorAll(selector))field(el,topic);
 for(const [selector,topic] of headings)for(const el of document.querySelectorAll(selector))heading(el,topic);
 // Dynamic panels explicitly mark their own semantic target rather than match translated text.
 for(const el of document.querySelectorAll('[data-help-topic]'))if(topics[el.dataset.helpTopic]){
  if(el.matches('input,select,textarea'))field(el,el.dataset.helpTopic);else heading(el,el.dataset.helpTopic);
 }
 // One COP link for the complete curve; one schedule link matched to its actual model.
 for(const group of document.querySelectorAll('#sections [data-fold-key]')){
  const a=group.querySelector('.ws-fold-head > a[data-doc-link]');if(!a)continue;
  const kind=group.closest('details')?.querySelector('[data-k="modelKind"]')?.value;
  const key=group.dataset.foldKey;
  const topic=key==='General'?'sources-general':key==='Energy model'?'sources-model':key==='Operating schedule'?(kind==='fixed'?'schedules-fixed':kind==='cycle'?'schedules-cycle':'schedules-thermal'):group.querySelector('[data-k="cop"]')?'thermal-cop':key==='Thermal characteristics'?'thermal-inputs':null;
  if(topic){a.dataset.docLink=topic;localize(a);}
 }
}
const relevant=[...fields,...headings].map(([selector])=>selector).concat("[data-help-topic]","#sections [data-fold-key]").join(",");
let pending=false;
function queue(){if(pending)return;pending=true;queueMicrotask(()=>{pending=false;scan();});}
scan();
new MutationObserver(changes=>{if(changes.some(c=>c.target.matches?.('[data-help-topic]')&&!has(c.target)||Array.from(c.addedNodes).some(n=>n.nodeType===1&&(n.matches(relevant)||n.querySelector(relevant)))))queue();}).observe(document.body,{childList:true,subtree:true});
I18n.onChange(()=>{for(const a of document.querySelectorAll('a[data-doc-link]'))localize(a);queue();});
})();
