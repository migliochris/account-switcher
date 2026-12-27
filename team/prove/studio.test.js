const { test } = require('node:test'); const A = require('node:assert/strict'); const fs = require('fs'), os = require('os'), path = require('path');
const { osserva } = require('../../lib/studio');

test('i giochi aperti si aggiornano da soli e il connettore si riavvia se cade', { skip: process.platform !== 'win32' }, async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'team studio ')); const elenco = path.join(d, 'l.json'), bat = path.join(d, 'mcp.bat');
  fs.writeFileSync(path.join(d, 'f.js'), `const fs=require('fs');let b='';process.stdin.on('data',(x)=>{b+=x;let i;while((i=b.indexOf('\\n'))>=0){const o=JSON.parse(b.slice(0,i));b=b.slice(i+1);if(!o.id)continue;const l=fs.readFileSync(${JSON.stringify(elenco)},'utf8');if(l==='cadi')process.exit(1);console.log(JSON.stringify({id:o.id,result:o.id===1?{}:{content:[{type:'text',text:l}]}}));}});process.stdin.on('end',()=>{fs.writeFileSync(${JSON.stringify(path.join(d, 'chiuso'))},'1');process.exit(0)});`);
  fs.writeFileSync(bat, `@"${process.execPath}" "%~dp0f.js"\r\n`);
  const metti = (...n) => fs.writeFileSync(elenco, JSON.stringify({ studios: n.map((x) => ({ id: x, name: x })) })); let ora;
  const o = osserva((l) => { ora = l && l.map((s) => s.id).join(); }, { ogni: 60, bat });
  t.after(() => { o.spegni(); fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
  const finche = async (v, ms = 4000) => { const f = Date.now() + ms; while (ora !== v && Date.now() < f) await new Promise((r) => setTimeout(r, 20)); A.equal(ora, v); };
  metti('Uno'); o.accendi(); await finche('Uno'); metti('Uno', 'Due'); await finche('Uno,Due'); metti('Due'); await finche('Due'); metti(); await finche('');
  fs.writeFileSync(elenco, 'cadi'); await finche(null); metti('Tre'); await finche('Tre', 9000);
  o.spegni(); const f = Date.now() + 3000; while (!fs.existsSync(path.join(d, 'chiuso')) && Date.now() < f) await new Promise((r) => setTimeout(r, 20)); A.ok(fs.existsSync(path.join(d, 'chiuso')));
});
