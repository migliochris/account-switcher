// Server Team su questo PC: stesse regole di quello su Cloudflare, per le prove o se si preferisce non usare Cloudflare.
//   TEAM_CODICE=<codice lungo> node team/server-locale.js [porta] [file dove salvare]
// Ascolta solo su questo computer (127.0.0.1).
const http = require('http');
const fs = require('fs');
const crypto = require('crypto');
const R = require('./regole');

const sha = (t) => crypto.createHash('sha256').update(String(t)).digest();
function avvia({ codice, porta = 0, file = null }) {
  if (!codice || codice.length < 20) throw new Error('Serve un codice di almeno 20 caratteri');
  let stato = R.nuovo();
  if (file) { try { stato = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* primo avvio */ } }
  const atteso = sha(codice);
  const srv = http.createServer((req, res) => {
    const manda = (c, o) => { res.writeHead(c, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(o)); };
    const dato = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1] || '';
    if (!crypto.timingSafeEqual(sha(dato), atteso)) return manda(401, { errore: 'Codice squadra sbagliato' });
    if (req.method !== 'POST') return manda(405, { errore: 'Solo POST' });
    let b = '', troppo = false;
    req.on('data', (x) => { b += x; if (b.length > 64000 && !troppo) { troppo = true; manda(413, { errore: 'Troppo lungo' }); req.destroy(); } });
    req.on('end', () => {
      if (troppo) return;
      try {
        const { risposta, salva } = R.esegui(stato, JSON.parse(b));
        if (salva && file) { fs.writeFileSync(file + '.tmp', JSON.stringify(stato)); fs.renameSync(file + '.tmp', file); }
        manda(200, risposta);
      } catch (e) { manda(400, { errore: e.message }); }
    });
  });
  return new Promise((ok, ko) => { srv.once('error', ko); srv.listen(porta, '127.0.0.1', () => ok({ srv, url: `http://127.0.0.1:${srv.address().port}`, stato: () => stato })); });
}
module.exports = { avvia };
if (require.main === module) avvia({ codice: process.env.TEAM_CODICE, porta: Number(process.argv[2] || 8799), file: process.argv[3] || null }).then((s) => console.log('Team in ascolto su', s.url), (e) => { console.error(e.message); process.exit(1); });
