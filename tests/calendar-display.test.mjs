import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync('index.html','utf8');
const ctx=vm.createContext({esc:String});
vm.runInContext(html.slice(html.indexOf('var TL_DAY_CODES='),html.indexOf('function normalizeSchoolLabel'))+
 html.slice(html.indexOf('function absenceDetail('),html.indexOf('/* Marquage des journées favorites')),ctx);
assert.ok(Object.keys(ctx.TL_DAY_CODES).length>=20);
for(const [code,info] of Object.entries(ctx.TL_DAY_CODES)){
 assert.equal(ctx.absenceCode({status:code}),code);
 const label=code==='RR'?'Récupération':info.label;
 assert.ok(ctx.absenceDetail(info).includes('<div class="absence-title">'+code+'</div><div class="absence-sub">'+label+'</div>'),code);
}
assert.equal(ctx.absenceCode({status:'R',start:'05:10'}),'');
assert.ok(html.includes('esc(code||summary(r))'));
assert.doesNotMatch(html,/Mode TL|data-theme-mode="tl"|data-mode="tl"/);
assert.ok(html.includes("document.getElementById('swipeArea').prepend(banner)"));
assert.match(html,/\.as-festive-label\{[^}]*white-space:nowrap/);
console.log(Object.keys(ctx.TL_DAY_CODES).length,'codes verified');
