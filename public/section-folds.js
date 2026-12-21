/* Presentation-only section disclosure. Existing controls and DOM identities are retained. */
(()=>{'use strict';
const selector='.ws-view .panel:not(details), #scheduleDialog .sd-group, .ep-validation-sensitivity, body.daily-document .panel';
const headings='h2,h3,h4';
const records=new WeakMap();
let sequence=0;
const fallbackTitles={
 'space-register-panel':['Space register','Utrymmesregister'],
 'hw-live':['Live measurements','Realtidsmätningar'],
 'hw-register':['Registered appliances','Registrerade apparater']
};
function fallback(panel){
 const key=panel.classList.contains('hw-panel')?panel.closest('.ws-view')?.dataset.view:Object.keys(fallbackTitles).find(k=>panel.classList.contains(k));
 return fallbackTitles[key];
}
function visibleWithin(node,panel){
 // The entire view may be hidden by navigation; only exclude hidden content
 // within this panel (e.g. the hidden HomeWizard pairing form).
 for(let p=node;p&&p!==panel;p=p.parentElement)if(p.hidden)return false;
 return true;
}
function titleFor(panel){
 // Only use a heading owned by this section, not one inside a nested section.
 let title=Array.from(panel.querySelectorAll(headings)).find(h=>h.closest(selector)===panel&&!h.classList.contains('ws-visually-hidden')&&visibleWithin(h,panel)&&!(h.closest('details')&&panel.contains(h.closest('details'))));
 if(!title||fallback(panel)&&title.parentElement!==panel){
  const words=fallback(panel);if(!words)return null;
  title=document.createElement('h3');
  title.textContent=I18n.token(words[0]);panel.prepend(title);
 }
 return title;
}
function setOpen(panel,open){
 const rec=records.get(panel);if(!rec)return;
 panel.classList.toggle('ep-panel-collapsed',!open);
 rec.button.setAttribute('aria-expanded',String(open));
 if(open)requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));
}
function decorate(panel){
 if(panel.id==='reviewFallback'||panel.classList.contains('cloud-panel'))return;
 const title=titleFor(panel);if(!title)return;
 let rec=records.get(panel);
 if(rec?.title===title&&rec.button.parentElement===title)return;
 const opened=rec?!panel.classList.contains('ep-panel-collapsed'):panel.dataset.foldDefault==='open';
 if(rec&&rec.title!==title){for(const node of rec.path)node.classList.remove('ep-fold-path');rec.title.classList.remove('ep-fold-title');}
 const path=[];for(let n=title;n&&n!==panel;n=n.parentElement){n.classList.add('ep-fold-path');path.push(n);}
 title.classList.add('ep-fold-title');panel.classList.add('ep-foldable-panel');
 const button=document.createElement('button');button.type='button';button.className='ep-section-toggle';
 // The heading remains a real heading, and the button's name is its original text.
 button.id='ep-section-toggle-'+(++sequence);
 button.append(...Array.from(title.childNodes).filter(n=>!n.matches?.("a[data-doc-link]")));title.prepend(button);
 records.set(panel,{title,button,path});
 button.addEventListener('click',()=>setOpen(panel,panel.classList.contains('ep-panel-collapsed')));
 setOpen(panel,opened);
}
function scan(root=document){
 if(root.matches?.(selector))decorate(root);
 for(const panel of root.querySelectorAll?.(selector)||[])decorate(panel);
}
function reveal(node){
 // Review editor links and browser validation must be able to open a closed ancestor.
 for(let p=node;p;p=p.parentElement){
  if(p.tagName==='DETAILS')p.open=true;
  if(records.has(p))setOpen(p,true);
 }
}
window.EnergySections={reveal,scan};
scan();
// Dynamic analysis results, language rebuilds and refreshed labels receive the same treatment.
new MutationObserver(changes=>{
 for(const change of changes){
  const target=change.target;
  const panel=target.closest?.(selector);
  if(panel&&(!records.has(panel)||records.get(panel).button.parentElement!==records.get(panel).title))decorate(panel);
  for(const node of change.addedNodes)if(node.nodeType===1)scan(node);
 }
}).observe(document.body,{childList:true,subtree:true});
document.addEventListener('invalid',e=>reveal(e.target),true);
window.addEventListener('beforeprint',()=>document.body.classList.add('ep-print-sections'));
window.addEventListener('afterprint',()=>document.body.classList.remove('ep-print-sections'));
})();
