// Prove via rete. Senza variabili avvia il server locale; con TEAM_URL e TEAM_CODICE prova un server già acceso (wrangler dev o Cloudflare).
const test = require('node:test'), A = require('node:assert'), crypto = require('crypto');
test('server: codice, corsa tra 40 richieste insieme, errori', async (t) => {
  let url = process.env.TEAM_URL, codice = process.env.TEAM_CODICE;
  if (!url) { codice = crypto.randomBytes(24).toString('base64url'); const s = await require('../server-locale').avvia({ codice }); url = s.url; t.after(() => { s.srv.closeAllConnections(); s.srv.close(); }); }
  const manda = async (d, c = codice) => { const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${c}` }, body: JSON.stringify(d) }); return { st: r.status, ...(await r.json()) }; };
  const gioco = 'prova' + crypto.randomBytes(4).toString('hex'), ag = (i) => ({ id: `${gioco}-${i}`, persona: `P${i}`, tipo: 'Claude' });
  A.equal((await manda({ azione: 'quadro' }, 'codice-sbagliato-ma-abbastanza-lungo')).st, 401);
  A.equal((await fetch(url)).status, 401);
  const l = await Promise.all([...Array(40)].map((_, i) => manda({ azione: 'prenota', agente: ag(i), gioco, risorse: [{ p: 'SSS.Script2' }] })));
  A.equal(l.filter((x) => x.presi?.length).length, 1); A.equal(l.filter((x) => x.occupati?.length).length, 39);
  A.ok((await manda({ azione: 'boh', agente: ag(1) })).errore);
  const vince = l.findIndex((x) => x.presi?.length);
  A.deepEqual((await manda({ azione: 'fine', agente: ag(vince), ancora: true })).liberati, ['SSS.Script2']);
});
