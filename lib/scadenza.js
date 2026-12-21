// Fine dell'abbonamento di un account (quando scade o si rinnova), letta dalla pagina dell'account sul sito,
// nella sessione salvata di quell'account: una finestra nascosta apre la pagina e si legge solo il TESTO
// (la frase «si rinnova il… / termina il…»). Niente password, cookie o token: li usa solo la sessione del sito.
const { BrowserWindow } = require('electron');

const MESI = {
  jan: 0, january: 0, gen: 0, gennaio: 0, feb: 1, february: 1, febbraio: 1, mar: 2, march: 2, marzo: 2,
  apr: 3, april: 3, aprile: 3, may: 4, mag: 4, maggio: 4, jun: 5, june: 5, giu: 5, giugno: 5,
  jul: 6, july: 6, lug: 6, luglio: 6, aug: 7, august: 7, ago: 7, agosto: 7, sep: 8, sept: 8, september: 8, set: 8, settembre: 8,
  oct: 9, october: 9, ott: 9, ottobre: 9, nov: 10, november: 10, novembre: 10, dec: 11, december: 11, dic: 11, dicembre: 11,
};
const NOME_MESE = Object.keys(MESI).sort((a, b) => b.length - a.length).join('|');
const PAROLE = /renew|rinnov|cancel|annull|scad|expir|ends?\b|ending|termin|until|fino al|billing|fattur|addebit|prossim|next|access|accesso|valid/i;

// Tutte le date in una riga di testo -> millisecondi (fine di quella giornata, ora locale).
function date(riga) {
  const out = [];
  const giorno = (a, m, g) => { if (m < 0 || m > 11 || g < 1 || g > 31 || a < 2020 || a > 2100) return; out.push(new Date(a, m, g, 23, 59, 0).getTime()); };
  let m;
  const r1 = new RegExp(`\\b(${NOME_MESE})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})`, 'gi'); // January 18, 2027
  while ((m = r1.exec(riga))) giorno(+m[3], MESI[m[1].toLowerCase()], +m[2]);
  const r2 = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:di\\s+)?(${NOME_MESE})\\.?,?\\s+(\\d{4})`, 'gi'); // 18 gennaio 2027
  while ((m = r2.exec(riga))) giorno(+m[3], MESI[m[2].toLowerCase()], +m[1]);
  const r3 = /\b(\d{4})-(\d{2})-(\d{2})\b/g; // 2027-01-18
  while ((m = r3.exec(riga))) giorno(+m[1], +m[2] - 1, +m[3]);
  const r4 = /\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/g; // 18/01/2027 (giorno/mese; se il primo numero è > 12 è sicuro)
  while ((m = r4.exec(riga))) { const a = +m[1], b = +m[2]; if (b > 12) giorno(+m[3], a - 1, b); else giorno(+m[3], b - 1, a); }
  return out;
}

// Dal testo della pagina: la data vicina a parole come «rinnova», «termina», «renews», «cancel»…
function leggiTesto(testo) {
  const righe = String(testo || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const ieri = Date.now() - 86400000;
  let meglio = null;
  righe.forEach((r, i) => {
    const vicino = [r, righe[i + 1] || '', righe[i - 1] || ''];
    if (!PAROLE.test(vicino.join(' '))) return;
    for (const t of date(r)) {
      if (t < ieri) continue;
      if (!meglio || t < meglio.t) meglio = { t, frase: (PAROLE.test(r) ? r : `${righe[i - 1] || ''} ${r}`).slice(0, 140) };
    }
  });
  return meglio;
}

// Apre la pagina (o le pagine, una dopo l'altra) dell'account e aspetta la frase con la data.
function leggi(ses, pagine) {
  return new Promise((ok, ko) => {
    const w = new BrowserWindow({ show: false, width: 1200, height: 900, webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    w.webContents.setAudioMuted(true);
    let fine = false, prove = 0, n = 0, ultimo = '';
    const chiudi = (err, val) => { if (fine) return; fine = true; clearInterval(giro); clearTimeout(tempo); if (!w.isDestroyed()) w.destroy(); err ? ko(err) : ok(val); };
    const tempo = setTimeout(() => chiudi(Object.assign(new Error('data non trovata sulla pagina'), { testo: ultimo.slice(0, 600) })), 25000 * pagine.length);
    const giro = setInterval(async () => {
      if (w.isDestroyed()) return;
      prove++;
      try {
        const u = w.webContents.getURL();
        if (/\/auth\/|\/login|log-in|auth\.openai\.com|\/logout/i.test(u)) { chiudi(Object.assign(new Error('login'), { login: true })); return; }
        const t = await w.webContents.executeJavaScript('document.body ? document.body.innerText : ""');
        ultimo = t;
        if (/\b(log in|sign up|accedi|registrati)\b/i.test(t) && !/\b(log out|esci|logout|settings|impostazioni)\b/i.test(t) && prove > 4) { chiudi(Object.assign(new Error('login'), { login: true })); return; }
        const r = leggiTesto(t);
        if (r) { chiudi(null, r); return; }
        if (prove % 10 === 0 && n + 1 < pagine.length) { n++; w.loadURL(pagine[n]).catch(() => {}); }
      } catch { /* pagina ancora in caricamento */ }
    }, 1000);
    w.loadURL(pagine[0]).catch(() => {});
  });
}

module.exports = { leggi, leggiTesto, date };
