'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'../public'),read=n=>fs.readFileSync(path.join(root,n),'utf8'),s=read('index.php'),dict=JSON.parse(read('translations.json'));
const translate=(str,lang)=>str.replace(/\uE100(s_[0-9a-f]{12})\uE101/g,(all,k)=>{assert.ok(dict[k]&&dict[k][lang],`Missing ${lang} translation ${k}`);return dict[k][lang];});
const features=[...s.matchAll(/<article class="feature">([\s\S]*?)<\/article>/g)].map(m=>m[1]);
assert.equal(features.length,4);
for(const lang of ['en','sv']){
 const t=translate(s,lang);assert.ok(!t.includes('\uE100'));
 const heads=features.map(f=>translate(f,lang).match(/<h3>([^<]+)<\/h3>/)[1]);
 assert.deepEqual(heads,lang==='en'?['Energy modelling and costs','Planning and scenarios','Live electricity monitoring','Property and appliance management']:['Energimodellering och kostnader','Planering och scenarier','Elmätning i realtid','Fastighets- och apparathantering']);
 for(const f of features){assert.equal([...f.matchAll(new RegExp(`data-preview-lang="${lang}"`,'g'))].length,1);}
 assert.ok(t.includes(lang==='en'?'simplified or advanced energy modelling':'förenklad eller avancerad energimodellering'));
 assert.ok(!t.includes(lang==='en'?'the demo uses simulated readings':'demon visar simulerade värden'));
 assert.ok(t.includes(lang==='en'?'Modelled consumption and costs are estimates. Connected meters provide measured data.':'Modellerad förbrukning och kostnad är uppskattningar. Anslutna mätare ger mätdata.'));
 for(const n of ['index.php','dashboard.php'])assert.ok(read(n).includes(lang==='en'?'Property energy management and analysis':'Energihantering och analys för fastigheter'));
}
const imageRefs=[...s.matchAll(/<img\b[^>]*\bsrc="([^"?]+)\?v=0\.5\.32"/g)];assert.equal(imageRefs.length,9);for(const m of imageRefs)assert.ok(fs.statSync(path.join(root,m[1])).size>0,m[1]);
assert.equal([...s.matchAll(/<img\b[^>]*>/g)].length,10);
assert.equal([...s.matchAll(/<a\b[^>]*data-landing-preview\b/g)].length,9);assert.ok(s.includes('id="landingPreview"'));assert.ok(s.includes('landing-preview.js?v=0.5.32'));assert.ok(s.includes('id="demoForm"'));assert.ok(s.includes('form="demoForm"'));assert.ok(s.includes('name="csrf"'));assert.ok(s.includes('name="password"'));assert.ok(s.includes('name="remember"'));assert.ok(s.includes('registration_enabled()'));assert.ok(s.includes('id="loginLanguage"'));
assert.ok(s.includes('html[data-language="sv"] [data-preview-lang="en"]'));assert.ok(s.includes('html[data-language="en"] [data-preview-lang="sv"]'));
assert.ok(!s.includes('\uE100s_55dd04322cd5\uE101'));
assert.ok(read('report.js').includes('\uE100s_55dd04322cd5\uE101'));
assert.ok(read('daily-dashboard.html').includes('\uE100s_55dd04322cd5\uE101'));
assert.ok(dict.s_55dd04322cd5.en.includes('not actual measured electricity consumption'));
console.log('PASS landing page: both languages, four domain features, all local images, preserved authentication controls, scoped model disclaimer and product identity.');
