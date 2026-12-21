'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function element(extra={}){return {events:{},isConnected:true,addEventListener(k,f){this.events[k]=f;},focus(){this.focused=true;},removeAttribute(k){delete this[k];},...extra};}
const dialog=element({showModal(){this.open=true;},close(){this.open=false;this.events.close();}});
const image=element(),caption=element(),full=element(),close=element();
const link=element({href:'https://example.test/large.png',querySelector:()=>({alt:'Feature preview'})});
const ids={landingPreview:dialog,landingPreviewImage:image,landingPreviewTitle:caption,landingPreviewFull:full,landingPreviewClose:close};
const script=fs.readFileSync(__dirname+'/../public/landing-preview.js','utf8');
vm.runInNewContext(script,{document:{getElementById:k=>ids[k],querySelectorAll:()=>[link]}});
const click=(extra={})=>{let prevented=false;link.events.click({button:0,preventDefault(){prevented=true;},...extra});return prevented;};
assert.equal(click({ctrlKey:true}),false);assert.equal(dialog.open,undefined);
assert.equal(click(),true);assert.equal(dialog.open,true);assert.equal(image.src,link.href);assert.equal(caption.textContent,'Feature preview');assert.equal(full.href,link.href);assert.equal(close.focused,true);
dialog.events.click({target:image});assert.equal(dialog.open,true);
dialog.events.click({target:dialog});assert.equal(dialog.open,false);assert.equal(image.src,undefined);assert.equal(link.focused,true);
click();close.events.click();assert.equal(dialog.open,false);
click();dialog.close();assert.equal(dialog.open,false); // native dialog close (including Escape)
console.log('PASS preview full-size image, native close, backdrop, focus restoration and modified click.');
