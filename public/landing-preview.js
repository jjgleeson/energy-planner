/* Accessible, progressively enhanced full-size landing illustrations. */
(()=>{'use strict';
 const dialog=document.getElementById('landingPreview');
 if(!dialog||typeof dialog.showModal!=='function')return;
 const image=document.getElementById('landingPreviewImage'),caption=document.getElementById('landingPreviewTitle'),full=document.getElementById('landingPreviewFull'),close=document.getElementById('landingPreviewClose');
 let trigger=null;
 document.querySelectorAll('a[data-landing-preview]').forEach(link=>link.addEventListener('click',e=>{
  // Retain normal browser behaviour for opening a separate tab/window.
  if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;
  const thumb=link.querySelector('img');if(!thumb)return;
  e.preventDefault();trigger=link;image.src=link.href;image.alt=thumb.alt;caption.textContent=thumb.alt;full.href=link.href;
  dialog.showModal();close.focus();
 }));
 close.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
 // The native dialog also accepts Escape and traps keyboard focus.
 dialog.addEventListener('close',()=>{image.removeAttribute('src');image.alt='';caption.textContent='';full.removeAttribute('href');if(trigger?.isConnected)trigger.focus();trigger=null;});
})();
