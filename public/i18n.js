/* Energy Planner presentation localization. Only explicitly marked application strings are resolved. */
(()=>{'use strict';
const version=window.ENERGY_PLANNER_VERSION;
const entries=Object.fromEntries(Object.entries(window.HP_TRANSLATIONS||{}).map(([id,e])=>[id,Object.fromEntries(Object.entries(e).map(([lang,value])=>[lang,value.replaceAll("{version}",version)]))])), ids=new Map(Object.entries(entries).map(([id,e])=>[e.en,id]));
const pattern=/\uE100(s_[0-9a-f]{12})\uE101/g;
const token=en=>ids.has(en)?'\uE100'+ids.get(en)+'\uE101':en;
const valid=l=>l==='sv'||l==='en';
let language=document.documentElement.dataset.language||'sv';try{if(window.parent!==window&&window.parent.I18n)language=window.parent.I18n.language;}catch{}if(!valid(language))language='sv';
const bindings=new WeakMap(), attributes=['title','aria-label','placeholder','alt','data-label'];
const callbacks=new Set();
const has=s=>typeof s==='string'&&s.includes('\uE100');
function resolve(s,lang=language){return String(s??'').replace(pattern,(all,id)=>entries[id]?.[lang]??all);}
const escapeHTML=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function html(s){return String(s).replace(pattern,(all,id)=>entries[id]?escapeHTML(entries[id][language]):all);}
function state(node){let b=bindings.get(node);if(!b){b=new Map();bindings.set(node,b);}return b;}
function binding(node,key,value,write){let b=bindings.get(node)?.get(key);if(!b||value!==b.last){if(!has(value)){bindings.get(node)?.delete(key);return;}b={raw:value,last:null};state(node).set(key,b);}const translated=resolve(b.raw);b.last=translated;if(value!==translated)write(translated);}
function bindNow(node){if(!node)return;if(node.nodeType===3){if(!node.parentElement?.closest('script,style,textarea'))binding(node,'text',node.data,v=>node.data=v);return;}if(node.nodeType!==1&&node.nodeType!==9&&node.nodeType!==11)return;
 if(node.nodeType===1){if(node.matches('script,style,textarea'))return;for(const attr of attributes){const value=node.getAttribute(attr);if(value!==null)binding(node,attr,value,v=>node.setAttribute(attr,v));}if(node.matches('a[data-doc-link]')){const chapter=node.dataset.docLink;const href='documentation.html?lang='+language+(chapter?'#'+language+'-'+chapter:'');if(node.getAttribute('href')!==href)node.setAttribute('href',href);}}
 for(const c of node.childNodes)bindNow(c);
}
function rawText(node){if(!node)return '';if(node.nodeType===3){const b=bindings.get(node)?.get('text');return b&&node.data===b.last?b.raw:node.data;}return [...node.childNodes].map(rawText).join('');}
function rawAttr(node,key){const v=node.getAttribute(key);const b=bindings.get(node)?.get(key);return b&&v===b.last?b.raw:v;}
function english(node){return resolve(rawText(node),'en');}
function apply(l){if(!valid(l))return;language=l;document.documentElement.lang=l==='sv'?'sv':'en-GB';document.documentElement.dataset.language=l;bindNow(document);if(document.getElementById('loginLanguage')||document.querySelector('meta[name="schedule-ui-session"]'))document.title=(l==='sv'?'Energiplanerare':'Energy Planner')+' v'+version+' — '+(l==='sv'?'Energihantering och analys för fastigheter':'Property energy management and analysis');const selector=document.getElementById('languageSelect');if(selector)selector.value=l;for(const cb of callbacks)cb(l);}
function onChange(fn){callbacks.add(fn);return()=>callbacks.delete(fn);}
// Error strings are authored by the existing API. Keep the API contract unchanged and localize its known messages only.
function serverError(s){if(typeof s!=='string')return s;if(ids.has(s))return token(s);let m=s.match(/^Appliance #(\d+): (.*)$/);if(m)return token('Appliance #')+m[1]+': '+token(m[2]);m=s.match(/^Invalid rate: (.*)$/);if(m)return token('Invalid rate:')+' '+m[1];m=s.match(/^Appliance (\d+): (.*)$/);if(m)return token('Appliance')+' '+m[1]+': '+token(m[2]);return s;}
window.I18n={get language(){return language;},token,resolve,html,bindNow,rawText,rawAttr,english,apply,onChange,serverError};
// All labels are source-marked. The observer only binds those markers; it does not search for English words.
const observer=new MutationObserver(records=>{for(const r of records){if(r.type==='childList'){for(const n of r.addedNodes)bindNow(n);}else if(r.type==='characterData'){bindNow(r.target);}else if(r.type==='attributes'){const k=r.attributeName;const v=r.target.getAttribute(k);if(v!==null)binding(r.target,k,v,t=>r.target.setAttribute(k,t));}}});
observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attributes});
function init(){apply(language);const sel=document.getElementById('languageSelect');if(!sel)return;
 if(document.getElementById('loginLanguage')){const input=document.getElementById('loginLanguage');const sync=()=>{const demo=document.getElementById('demoLanguage');if(demo)demo.value=sel.value;for(const a of document.querySelectorAll('a[data-login-mode]')){const url=new URL(a.getAttribute('href'),document.baseURI);if(input.value)url.searchParams.set('lang',input.value);else url.searchParams.delete('lang');a.href=url.pathname+url.search+url.hash;}};sync();sel.addEventListener('change',()=>{input.value=sel.value;apply(sel.value);sync();});return;}
 const csrf=document.querySelector('meta[name="csrf-token"]')?.content;if(!csrf)return;
 sel.addEventListener('change',async()=>{const old=language,next=sel.value;if(!valid(next)||next===old)return;sel.disabled=true;apply(next);try{const res=await fetch('api.php',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({action:'language_set',language:next}),cache:'no-store'});const body=await res.json();if(!res.ok||body.language!==next)throw Error('Preference not saved');}catch(e){apply(old);alert(resolve(token('Save language preference failed. Try again.')));}finally{sel.disabled=false;}});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
