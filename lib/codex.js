// Codex per account. Ogni account ChatGPT può avere una sua cartella Codex (CODEX_HOME) in dati\codex\<id>:
// il login lo fa l'utente nel SUO browser normale con "codex login": Codex apre la pagina di OpenAI e riceve la risposta
// su localhost. Nel browser si sceglie l'account (lì l'utente è già dentro).
// Le sessioni di Claude chiamano Codex con <dati>\codex.ps1 (Linux: codex.sh), che sceglie da solo l'account in base
// all'utilizzo (dati\codex-account.json: account collegati con l'ultimo utilizzo letto; c'è sempre anche l'account
// principale dell'app Codex, C:\Users\<utente>\.codex).
// L'app Codex usa SEMPRE la sua cartella (C:\Users\<utente>\.codex), così le chat restano le stesse per tutti gli account
// (come quando l'utente esce e rientra con un altro account dentro Codex). Cambiare account = a Codex chiuso si sposta il
// file di login: quello dell'account che esce va in dati\codex\<id>\auth.json, quello che entra va in .codex\auth.json.
// I file si spostano e basta: l'app non li apre mai.
// L'app non legge mai auth.json: controlla solo che esista.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');
const PF = require('./piattaforma');

const HOME_APP = path.join(os.homedir(), '.codex');
// File di configurazione dell'app Codex da portare in ogni cartella (MCP, modelli, istruzioni). Mai auth.json.
const DA_COPIARE = ['config.toml', 'AGENTS.md', 'keybindings.json', 'hooks.json'];

// Codex: l'app desktop (Windows, Microsoft Store) oppure il Codex da riga di comando (Windows e Linux).
const trovaExe = PF.trovaCodex;
// Pid dei Codex avviati dallo switcher (lettura dell'utilizzo, login, titoli): non contano come "Codex aperto".
const mieiPid = new Set();
function avvia(d, args, opts) {
  const p = PF.avviaCodex(d, args, opts);
  if (p.pid) { mieiPid.add(p.pid); p.on('close', () => mieiPid.delete(p.pid)); }
  return p;
}

// Ganci (hooks) che Codex vede in una cartella e se l'utente li ha autorizzati. Non usa rete né utilizzo.
async function ganci(codexHome, cwd) {
  const x = await trovaExe(); if (!x) return [];
  return new Promise((ok, ko) => {
    const p = avvia(x, ['app-server'], { env: { CODEX_HOME: codexHome } }); let b = '';
    const fine = (fn, v) => { clearTimeout(t); p.kill(); fn(v); }, t = setTimeout(() => fine(ko, new Error('Codex non risponde')), 12000);
    const manda = (o) => p.stdin.write(JSON.stringify(o) + '\n');
    p.on('error', (e) => fine(ko, e)); p.stdin.on('error', () => {});
    p.stdout.on('data', (d) => {
      b += d; let i;
      while ((i = b.indexOf('\n')) >= 0) {
        let o; try { o = JSON.parse(b.slice(0, i)); } catch { o = {}; } b = b.slice(i + 1);
        if (o.id === 1) { manda({ method: 'initialized' }); manda({ id: 2, method: 'hooks/list', params: { cwds: [cwd] } }); }
        if (o.id === 2) return o.error ? fine(ko, new Error(o.error.message)) : fine(ok, (o.result?.data || []).flatMap((q) => q.hooks || []));
      }
    });
    manda({ id: 1, method: 'initialize', params: { clientInfo: { name: 'account-switcher', version: '1.0.0' } } });
  });
}

function crea(dati) {
  const DIR = path.join(dati, 'codex');
  const REGISTRO = path.join(dati, 'codex-account.json');
  const FILE_APP = path.join(dati, 'codex-app.json');
  // Quale account ha il login dentro .codex: '_app' = account principale, altrimenti id dello switcher.
  const inApp = () => { try { return JSON.parse(fs.readFileSync(FILE_APP, 'utf8')).id || '_app'; } catch { return '_app'; } };
  const parcheggio = (id) => path.join(DIR, id === '_app' ? '_principale' : id);
  // Cartella Codex con cui quell'account lavora adesso: .codex se è quello dentro l'app, altrimenti la sua.
  const home = (id) => (inApp() === id ? HOME_APP : parcheggio(id));
  const collegato = (id) => fs.existsSync(path.join(home(id), 'auth.json'));

  function copiaConfig(dest) {
    fs.mkdirSync(dest, { recursive: true });
    for (const f of DA_COPIARE) {
      const s = path.join(HOME_APP, f);
      try { if (fs.existsSync(s)) fs.copyFileSync(s, path.join(dest, f)); } catch { /* file in uso: resta la copia precedente */ }
    }
    // Codex ricorda i ganci (hooks) autorizzati dall'utente con il percorso del file. Qui il file è la copia identica: vale la
    // STESSA autorizzazione (stessa impronta). Se nell'account principale non è autorizzato, non lo è nemmeno qui.
    try {
      const c = path.join(dest, 'config.toml'), t = fs.readFileSync(c, 'utf8'), da = path.join(HOME_APP, 'hooks.json') + ':', a = path.join(dest, 'hooks.json') + ':';
      const doppie = (x) => x.replace(/\\/g, '\\\\'), n = t.replaceAll(doppie(da), doppie(a)).replaceAll(da, a);
      if (n !== t) fs.writeFileSync(c, n);
    } catch { /* senza config.toml */ }
  }

  // Cartelle che restano UNICHE per tutti gli account: le chat (si riprendono con qualsiasi account) e le immagini.
  // Nella cartella di un account parcheggiato sono collegamenti (junction) a quelle di .codex.
  // Anche la sandbox di Windows è UNA sola: con una sandbox per cartella ognuna rifà le password degli utenti
  // CodexSandbox, l'altra resta con quelle vecchie, la rifà a sua volta e Windows chiede ogni volta il permesso (UAC).
  const SANDBOX = process.platform === 'win32' ? ['.sandbox', '.sandbox-bin', '.sandbox-secrets'] : [];
  const CONDIVISE = ['sessions', 'archived_sessions', 'generated_images', ...SANDBOX];
  const eLink = (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };
  // Una sandbox propria già creata in un parcheggio si mette da parte (nome .vecchia, non si cancella) e al suo posto
  // va il collegamento a quella di .codex. Se è in uso (Codex aperto su quella cartella) si riprova la volta dopo.
  function condividiSandbox(dir) {
    for (const n of SANDBOX) {
      const dove = path.join(dir, n), cosa = path.join(HOME_APP, n);
      if (eLink(dove) || !fs.existsSync(cosa)) continue;
      try {
        if (fs.existsSync(dove)) { const v = `${dove}.vecchia`; if (fs.existsSync(v)) continue; fs.renameSync(dove, v); }
        fs.symlinkSync(cosa, dove, 'junction');
      } catch { /* in uso: si riprova al prossimo giro */ }
    }
  }
  function condividiSandboxTutti() {
    let nomi = []; try { nomi = fs.readdirSync(DIR); } catch { return; }
    for (const n of nomi) { const d = path.join(DIR, n); try { if (fs.statSync(d).isDirectory()) condividiSandbox(d); } catch { /* niente */ } }
  }
  function preparaParcheggio(id) {
    const dir = parcheggio(id);
    copiaConfig(dir);
    condividiSandbox(dir);
    for (const n of CONDIVISE) {
      const dove = path.join(dir, n), cosa = path.join(HOME_APP, n);
      if (fs.existsSync(dove) || eLink(dove)) continue; // c'è già (collegamento o cartella vecchia): non si tocca
      fs.mkdirSync(cosa, { recursive: true });
      try { fs.symlinkSync(cosa, dove, 'junction'); } catch { /* senza collegamento quell'account usa una cartella sua */ }
    }
  }
  // Toglie i collegamenti (solo il collegamento, mai le chat a cui puntano).
  function togliCollegamenti(dir) {
    for (const n of CONDIVISE) {
      const p = path.join(dir, n);
      if (eLink(p)) { try { fs.unlinkSync(p); } catch { fs.rmdirSync(p); } }
    }
    return CONDIVISE.every((n) => !eLink(path.join(dir, n)));
  }

  const registro = () => { try { return JSON.parse(fs.readFileSync(REGISTRO, 'utf8')) || {}; } catch { return {}; } };
  // Registro per codex.ps1: account collegati, con l'utilizzo letto dalla pagina Utilizzo (percentuale USATA,
  // azzeramento in secondi, quando è stato letto). codex.ps1 lo unisce a quello dei file di sessione.
  function scriviRegistro(lista, usoPrincipale, principaleDoppio) {
    condividiSandboxTutti();
    const sec = (ms) => (ms ? Math.round(ms / 1000) : 0);
    const p = usoPrincipale;
    const v = {
      principale: principaleDoppio ? null : { home: (inApp() !== '_app' && collegato('_app') && preparaParcheggio('_app'), home('_app')), ...(p && p.letto ? { cinque: p.cinque?.pct ?? 0, reset5: sec(p.cinque?.reset), settimana: p.settimana?.pct ?? 0, resetS: sec(p.settimana?.reset), letto: sec(p.letto) } : {}) },
      account: lista.filter((a) => a.servizio === 'chatgpt' && collegato(a.id)).map((a) => {
        if (inApp() !== a.id) preparaParcheggio(a.id);
        const u = a.uso && !a.uso.errore && a.uso.letto ? a.uso : null;
        return { id: a.id, nome: a.nome, home: home(a.id), ...(u ? { cinque: u.cinque?.pct ?? 0, reset5: sec(u.cinque?.reset), settimana: u.settimana?.pct ?? 0, resetS: sec(u.settimana?.reset), letto: sec(u.letto) } : {}) };
      }),
    };
    const s = JSON.stringify(v, null, 2);
    let prima = ''; try { prima = fs.readFileSync(REGISTRO, 'utf8'); } catch { /* primo */ }
    if (s !== prima) fs.writeFileSync(REGISTRO, s);
  }

  // ---- app Codex con un account ----
  // Senza app desktop (Linux, o Windows con solo il Codex da riga di comando) cambiare account = spostare il login,
  // e serve che nessun Codex sia aperto (un Codex aperto riscriverebbe il login vecchio).
  const ps = (cmd) => new Promise((ok, ko) => execFile('powershell.exe', ['-NoProfile', '-Command', cmd], { windowsHide: true, timeout: 30000 }, (e, out) => (e ? ko(e) : ok(out.trim()))));
  const APP_ID = 'OpenAI.Codex_2p2nqsd0c76g0!App';
  async function appAperta() {
    const d = await trovaExe();
    if (!d?.app) return (await PF.processiCodex(mieiPid)) > 0;
    const n = await ps("@(Get-Process ChatGPT -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*\\OpenAI.Codex_*' }).Count");
    return Number(n) > 0;
  }
  async function chiudiApp() {
    // Solo dopo la conferma dell'utente: prima chiusura normale, poi (se resta aperta) forzata.
    // Il Codex da riga di comando non si chiude da qui: lo chiude l'utente nel suo terminale.
    const d = await trovaExe();
    if (!d?.app) throw new Error('Codex è aperto in un terminale: chiudilo (Ctrl+C) e riprova');
    await ps("Get-Process ChatGPT -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*\\OpenAI.Codex_*' -and $_.MainWindowHandle -ne 0 } | ForEach-Object { [void]$_.CloseMainWindow() }");
    for (let i = 0; i < 16; i++) { await new Promise((r) => setTimeout(r, 500)); if (!(await appAperta())) return; }
    await ps("Get-Process ChatGPT -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*\\OpenAI.Codex_*' } | Stop-Process -Force");
    for (let i = 0; i < 10; i++) { await new Promise((r) => setTimeout(r, 500)); if (!(await appAperta())) return; }
    throw new Error('Codex non si è chiuso: chiudilo tu e riprova');
  }
  async function accountApp() { return inApp(); }
  // Sposta un file senza leggerlo (anche tra C: e D:).
  function sposta(da, a) {
    fs.mkdirSync(path.dirname(a), { recursive: true });
    try { fs.renameSync(da, a); } catch { fs.copyFileSync(da, a); fs.rmSync(da, { force: true }); }
  }
  // A Codex CHIUSO: mette nella cartella di Codex il login di <id> e parcheggia quello che c'era.
  function cambiaLogin(id) {
    const ora = inApp();
    if (ora === id) return;
    const dentro = path.join(HOME_APP, 'auth.json');
    if (fs.existsSync(dentro)) { preparaParcheggio(ora); sposta(dentro, path.join(parcheggio(ora), 'auth.json')); }
    const fuori = path.join(parcheggio(id), 'auth.json');
    if (fs.existsSync(fuori)) sposta(fuori, dentro); // la prima volta non c'è: Codex mostra il suo login
    fs.writeFileSync(FILE_APP, JSON.stringify({ id, cambiato: new Date().toISOString() }, null, 2));
  }
  async function apriApp(id) {
    const d = await trovaExe();
    if (!d) throw new Error('Codex non è installato su questo computer');
    if (!d.app) {
      if (await appAperta()) throw new Error('Prima va chiuso Codex');
      cambiaLogin(id);
      return { soloLogin: true };
    }
    // Toglie le variabili della versione precedente (cartella separata per account), se c'erano.
    await ps("foreach ($n in 'CODEX_HOME','CODEX_ELECTRON_USER_DATA_PATH') { $v = [Environment]::GetEnvironmentVariable($n,'User'); if ($v -and $v -like '*Account-Switcher*') { [Environment]::SetEnvironmentVariable($n, $null, 'User') } }");
    if (await appAperta()) throw new Error('Prima va chiuso Codex');
    cambiaLogin(id);
    spawn('explorer.exe', [`shell:AppsFolder\\${APP_ID}`], { detached: true, stdio: 'ignore' }).unref();
    return { app: true };
  }

  // Login dal browser: avvisa con { url } appena Codex stampa la pagina (che apre da solo nel browser predefinito),
  // poi con { fatto } o { errore }.
  const inCorso = new Map();
  async function collega(acc, avvisa) {
    if (inCorso.has(acc.id)) return;
    const x = await trovaExe();
    if (!x) throw new Error('Codex non è installato su questo computer (serve l\'app Codex o il comando codex)');
    if (inApp() !== acc.id) preparaParcheggio(acc.id);
    const p = avvia(x, ['login'], { env: { CODEX_HOME: home(acc.id), NO_COLOR: '1' } });
    inCorso.set(acc.id, p);
    let testo = '', mandato = false;
    const leggi = (b) => {
      testo += b.toString().replace(/\x1b\[[0-9;]*m/g, '');
      const url = /(https:\/\/auth\.openai\.com\/\S+)/.exec(testo)?.[1];
      if (url && !mandato) { mandato = true; avvisa({ url }); }
    };
    p.stdout.on('data', leggi); p.stderr.on('data', leggi);
    const tempo = setTimeout(() => p.kill(), 15 * 60 * 1000);
    p.on('close', (c) => {
      clearTimeout(tempo); inCorso.delete(acc.id);
      if (collegato(acc.id)) avvisa({ fatto: true });
      else avvisa({ errore: c === null ? 'Login annullato o scaduto' : (testo.split('\n').map((r) => r.trim()).filter(Boolean).pop() || 'Login non riuscito').slice(0, 160) });
    });
  }
  function annulla(id) { const p = inCorso.get(id); if (p) p.kill(); }
  function scollega(id) {
    annulla(id);
    if (inApp() === id) throw new Error('È l\'account dentro Codex: prima riapri Codex con un altro account');
    const dir = parcheggio(id);
    if (!fs.existsSync(dir)) return true;
    // Prima i collegamenti alle chat (così non si cancella niente di .codex), poi la cartella dell'account.
    if (!togliCollegamenti(dir)) throw new Error('Non riesco a togliere i collegamenti alle chat: non cancello niente');
    fs.rmSync(dir, { recursive: true, force: true });
    return !fs.existsSync(dir);
  }

  return { home, inApp, cambiaLogin, collegato, scriviRegistro, collega, annulla, scollega, appAperta, chiudiApp, accountApp, apriApp, inCorso: () => [...inCorso.keys()], DIR, condividiSandboxTutti };
}

// Utilizzo VERO di un account, chiesto a Codex stesso ("codex app-server", metodo account/rateLimits/read).
// Codex usa il suo login per chiederlo a OpenAI: l'app riceve solo percentuali, orari, piano ed email dell'account.
async function limiti(codexHome) {
  const x = await trovaExe();
  if (!x) throw new Error('Codex non è installato');
  return new Promise((ok, ko) => {
    const p = avvia(x, ['app-server'], { env: { CODEX_HOME: codexHome } });
    let buf = '', ris = {}, finito = false;
    const fine = (err) => {
      if (finito) return; finito = true; clearTimeout(t);
      try { p.kill(); } catch { /* già chiuso */ }
      if (err) return ko(err);
      const r = ris.limiti?.rateLimitsByLimitId?.codex || ris.limiti?.rateLimits;
      if (!r) return ko(Object.assign(new Error(ris.errore || 'Codex non ha dato l\'utilizzo'), { login: /auth|login|token|401/i.test(ris.errore || '') }));
      const blocco = (b) => (b ? { pct: Math.max(0, Math.min(100, b.usedPercent ?? 0)), reset: b.resetsAt ? b.resetsAt * 1000 : null } : null);
      ok({ cinque: blocco(r.primary), settimana: blocco(r.secondary), letto: Date.now(), fonte: 'codex', piano: r.planType || ris.limiti?.rateLimits?.planType || null, email: ris.email || null, utente: ris.utente || null, giorni: ris.giorni || null });
    };
    const t = setTimeout(() => {
      fine(new Error('Codex non risponde'));
      if (path.resolve(codexHome).toLowerCase() !== path.resolve(HOME_APP).toLowerCase()) {
        setTimeout(() => { for (const f of ['state_5.sqlite', 'state_5.sqlite-shm', 'state_5.sqlite-wal']) fs.rmSync(path.join(codexHome, f), { force: true }); }, 3000);
      }
    }, 5 * 60 * 1000);
    p.on('error', fine);
    p.on('close', () => fine());
    p.stdout.on('data', (b) => {
      buf += b.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const riga = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        let m; try { m = JSON.parse(riga); } catch { continue; }
        if (m.id === 2) { if (m.error) ris.errore = m.error.message || JSON.stringify(m.error); else ris.limiti = m.result; }
        if (m.id === 3) { ris.email = m.result?.account?.email || null; ris.utente = m.result?.userId || null; ris.fatto3 = true; if (ris.fatto4) fine(); else setTimeout(() => fine(), 4000); }
        if (m.id === 4) {
          // Consumo per giorno (token): ultimi 14 giorni, i giorni senza lavoro valgono 0.
          const b = m.result?.dailyUsageBuckets;
          if (Array.isArray(b)) ris.giorni = b.map((x) => ({ d: String(x.startDate).slice(0, 10), t: Number(x.tokens) || 0 })).slice(-14);
          ris.fatto4 = true; if (ris.fatto3) fine();
        }
      }
    });
    const manda = (o) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');
    manda({ id: 1, method: 'initialize', params: { clientInfo: { name: 'account-switcher', version: '1.0' } } });
    manda({ method: 'initialized' });
    manda({ id: 2, method: 'account/rateLimits/read' });
    manda({ id: 3, method: 'account/read', params: {} });
    manda({ id: 4, method: 'account/usage/read', params: {} });
  });
}

// Utilizzo di Codex letto dai suoi file di sessione (rate_limits): primary = 5 ore, secondary = settimana.
// Con più lavori insieme si prende il valore più alto tra i file toccati nell'ultima ora.
function usoDaSessioni(codexHome) {
  const base = path.join(codexHome, 'sessions');
  const files = [];
  const giorni = 8;
  for (let g = 0; g < giorni; g++) {
    const d = new Date(Date.now() - g * 86400000);
    const dir = path.join(base, String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'));
    let nomi = [];
    try { nomi = fs.readdirSync(dir); } catch { continue; }
    for (const n of nomi) if (n.startsWith('rollout-') && n.endsWith('.jsonl')) { const f = path.join(dir, n); try { files.push({ f, t: fs.statSync(f).mtimeMs }); } catch { /* niente */ } }
  }
  if (!files.length) return null;
  files.sort((a, b) => b.t - a.t);
  const recenti = files.filter((x) => x.t > files[0].t - 3600000).slice(0, 12);
  let migliore = null;
  for (const { f, t } of recenti) {
    const r = ultimoLimite(f);
    if (!r) continue;
    if (!migliore || (r.primary?.used_percent ?? 0) > (migliore.r.primary?.used_percent ?? 0)) migliore = { r, t };
  }
  if (!migliore) return null;
  const blocco = (b) => {
    if (!b) return null;
    const reset = b.resets_at ? b.resets_at * 1000 : null;
    return { pct: reset && reset < Date.now() ? 0 : Math.max(0, Math.min(100, b.used_percent ?? 0)), reset };
  };
  return { cinque: blocco(migliore.r.primary), settimana: blocco(migliore.r.secondary), letto: migliore.t, fonte: 'sessioni' };
}
function ultimoLimite(f) {
  try {
    const fd = fs.openSync(f, 'r'), size = fs.fstatSync(fd).size, n = Math.min(size, 400000);
    const buf = Buffer.alloc(n); fs.readSync(fd, buf, 0, n, size - n); fs.closeSync(fd);
    const t = buf.toString('utf8');
    let i = t.lastIndexOf('"rate_limits":{');
    while (i >= 0) {
      const s = i + '"rate_limits":'.length;
      let prof = 0, j = s;
      for (; j < t.length; j++) { if (t[j] === '{') prof++; else if (t[j] === '}' && --prof === 0) break; }
      try { const o = JSON.parse(t.slice(s, j + 1)); if (o && (o.primary || o.secondary) && (!o.limit_id || o.limit_id === 'codex')) return o; } catch { /* pezzo tagliato */ }
      i = t.lastIndexOf('"rate_limits":{', i - 1);
    }
  } catch { /* file in uso */ }
  return null;
}

module.exports = { crea, usoDaSessioni, limiti, trovaExe, avvia, HOME_APP, ganci };
