// Mette online il server Team sul TUO account Cloudflare e crea l'invito. Prima: npx wrangler login (lo fai tu nel browser).
//   node pubblica.js            crea la squadra e pubblica   (rilanciato: aggiorna il server, stesso invito)
//   node pubblica.js --nuovo    cambia il codice: l'invito vecchio smette di funzionare
// L'invito resta in <dati dell'app>/team/invito.txt, mai nel repository. Su Cloudflare va solo l'impronta del codice.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { spawnSync } = require('child_process');
const { faiInvito, leggiInvito } = require('../../lib/team');
const FILE = path.join(process.env.AS_DATI || path.join(__dirname, '..', '..', 'dati'), 'team', 'invito.txt');
const WR = path.join(__dirname, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const wr = (args, input) => { const r = spawnSync(process.execPath, [WR, ...args], { cwd: __dirname, input, encoding: 'utf8', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } }); if (r.status !== 0) { console.error(r.stdout + r.stderr); process.exit(1); } return r.stdout + r.stderr; };
(async () => {
  if (!fs.existsSync(WR)) { console.error('Prima: npm install in questa cartella'); process.exit(1); }
  let codice = null; if (!process.argv.includes('--nuovo')) { try { codice = leggiInvito(fs.readFileSync(FILE, 'utf8')).codice; } catch { /* prima volta */ } }
  codice ||= crypto.randomBytes(32).toString('base64url');
  const url = /https:\/\/[\w.-]+\.workers\.dev/.exec(wr(['deploy']))?.[0];
  if (!url) { console.error('Pubblicato, ma non trovo l\'indirizzo workers.dev'); process.exit(1); }
  wr(['secret', 'put', 'SQUADRE'], crypto.createHash('sha256').update(codice).digest('hex'));
  fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, faiInvito(url, codice) + '\n');
  for (let i = 0; i < 20; i++) {
    const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${codice}` }, body: '{"azione":"quadro"}' }).catch(() => null);
    if (r?.ok) { console.log(`Server acceso: ${url}\nInvito salvato in ${FILE}`); return; }
    await new Promise((ok) => setTimeout(ok, 3000));
  }
  console.error(`Pubblicato su ${url}, ma non risponde ancora: riprova tra qualche minuto`); process.exit(1);
})();
