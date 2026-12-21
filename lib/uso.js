// Utilizzo di un account (limite delle 5 ore e limite settimanale), letto con la sessione di quell'account.
// L'app non tocca mai cookie o token: chiede i dati alla pagina/servizio dentro la sessione dell'account,
// esattamente come farebbe la sua pagina "Utilizzo", e tiene solo le percentuali e l'ora di azzeramento.
//
// Claude:  le stesse richieste della pagina claude.ai/settings/usage (organizzazione -> utilizzo).
// ChatGPT: i limiti 5 ore / settimana esistono per Codex: si apre in una finestra invisibile la pagina
//          chatgpt.com/codex/settings/usage e si leggono le percentuali scritte sulla pagina.
// Sono pagine interne dei servizi: se cambiano, la scheda mostra "non disponibile" invece di numeri sbagliati.
const { BrowserWindow } = require('electron');

const num = (v) => (typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(100, v)) : null);

async function claude(ses) {
  const get = async (url) => {
    const r = await ses.fetch(url, { headers: { accept: 'application/json' }, cache: 'no-store' });
    if (r.status === 401 || r.status === 403) { const e = new Error('login'); e.login = true; throw e; }
    if (!r.ok) throw new Error(`risposta ${r.status}`);
    return r.json();
  };
  const orgs = await get('https://claude.ai/api/organizations');
  if (!Array.isArray(orgs) || !orgs.length) { const e = new Error('login'); e.login = true; throw e; }
  const org = orgs.find((o) => (o.capabilities || []).includes('chat')) || orgs[0];
  const u = await get(`https://claude.ai/api/organizations/${encodeURIComponent(org.uuid)}/usage`);
  const blocco = (b) => (b && typeof b === 'object' ? { pct: num(b.utilization), reset: b.resets_at ? Date.parse(b.resets_at) || null : null } : null);
  const res = { cinque: blocco(u.five_hour), settimana: blocco(u.seven_day) };
  if (!res.cinque && !res.settimana) throw new Error('nessun limite per questo piano');
  return res;
}

// Dal testo della pagina: per ogni etichetta prende la prima percentuale che segue.
// "73% remaining/left/rimanente" diventa 27% usato.
function leggiTesto(t) {
  const righe = t.split('\n').map((x) => x.trim()).filter(Boolean);
  const cerca = (re) => {
    const i = righe.findIndex((r) => re.test(r));
    if (i < 0) return null;
    let fine = righe.findIndex((r, j) => j > i && /weekly|week|settiman|\b5[\s-]?(h|hour|hours|ore)\b/i.test(r));
    if (fine < 0 || fine > i + 8) fine = i + 8;
    const finestra = righe.slice(i, fine).join(' \n ');
    const m = /(\d{1,3}(?:[.,]\d+)?)\s*%\s*([a-zà-ù]+)?/i.exec(finestra);
    if (!m) return null;
    let pct = parseFloat(m[1].replace(',', '.'));
    if (/remain|left|rimanen|restant|disponib/i.test(m[2] || '') || /remain|left|rimanen|restant|disponib/i.test(finestra.slice(m.index + m[0].length, m.index + m[0].length + 14))) pct = 100 - pct;
    const r = /(reset[s]?|si azzera|azzera|ripristin)[^\n]*/i.exec(finestra);
    return { pct: num(pct), resetTesto: r ? r[0].slice(0, 60) : null };
  };
  return { cinque: cerca(/\b5[\s-]?(h|hour|hours|ore)\b|cinque ore/i), settimana: cerca(/weekly|week|settiman/i) };
}

function chatgpt(ses, url) {
  return new Promise((ok, ko) => {
    const w = new BrowserWindow({ show: false, width: 1100, height: 900, webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    w.webContents.setAudioMuted(true);
    let fine = false;
    const chiudi = (err, val) => { if (fine) return; fine = true; clearInterval(giro); clearTimeout(tempo); if (!w.isDestroyed()) w.destroy(); err ? ko(err) : ok(val); };
    const tempo = setTimeout(() => chiudi(new Error('la pagina non ha risposto')), 30000);
    let prove = 0;
    const giro = setInterval(async () => {
      if (w.isDestroyed()) return;
      prove++;
      try {
        const u = w.webContents.getURL();
        if (/\/auth\/|\/login|log-in|auth\.openai\.com/i.test(u)) { const e = new Error('login'); e.login = true; chiudi(e); return; }
        const t = await w.webContents.executeJavaScript('document.body ? document.body.innerText : ""');
        const r = leggiTesto(t);
        if ((r.cinque && r.cinque.pct != null) || (r.settimana && r.settimana.pct != null)) chiudi(null, r);
        else if (prove > 24) chiudi(new Error('percentuali non trovate sulla pagina'));
      } catch { /* pagina ancora in caricamento */ }
    }, 1000);
    w.loadURL(url).catch(() => {});
  });
}

async function leggi(servizio, ses) {
  const c = servizio.uso;
  if (!c) throw new Error('non previsto per questo servizio');
  if (c.tipo === 'claude') return claude(ses);
  if (c.tipo === 'pagina') return chatgpt(ses, c.dati);
  throw new Error('tipo sconosciuto');
}

module.exports = { leggi, leggiTesto };
