// Account Switcher: più account di ChatGPT, Claude (e altri servizi in lib/servizi.js), ognuno sempre loggato.
// Ogni account ha una sessione sua (partizione Electron persistente in dati\app\Partitions\acc-<id>, oppure un profilo
// di Chrome in dati\chrome\<id>): il login lo fai tu una volta nella finestra del servizio, poi resta salvato.
// L'app non legge, copia o esporta mai password, cookie o token: se ne occupa solo la sessione del browser.
const { app, BrowserWindow, ipcMain, shell, session, nativeImage, Menu, clipboard, Notification, Tray } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const SERVIZI = require('./lib/servizi');
const icona = require('./lib/icona');
const uso = require('./lib/uso');
const codexLib = require('./lib/codex');
const chatLib = require('./lib/chat');
const scadenzaLib = require('./lib/scadenza');
const galleriaLib = require('./lib/galleria');
const PF = require('./lib/piattaforma');

const ROOT = __dirname;
// Dove stanno account e sessioni: lib/piattaforma.js (AS_DATI per le prove; "dati" accanto al codice se c'è;
// altrimenti la cartella dell'utente del sistema). Nel programma installato non c'è niente di nessuno.
const DATI = PF.cartellaDati(app, ROOT);
fs.mkdirSync(DATI, { recursive: true });
app.setPath('userData', path.join(DATI, 'app'));
const AUMID_DEV = (() => { try { return fs.readFileSync(path.join(DATI, 'aumid.txt'), 'utf8').trim() || null; } catch { return null; } })();
let codexDesc; // come si avvia Codex qui (lib/piattaforma.js), undefined finché non si sa
// Installato con l'installer (electron-builder) oppure avviato a mano dal codice.
const INSTALLATO = app.isPackaged && !process.defaultApp;
const FILE = path.join(DATI, 'account.json');
const PENDENTI = path.join(DATI, 'da-eliminare.json');
const CHROME_DIR = path.join(DATI, 'chrome');
const CX = codexLib.crea(DATI);
const CHAT = chatLib.crea(); // pagina Live: chat Claude <-> Codex lette dai file sul PC, senza rete
let usoCodexApp = null; // utilizzo dell'account principale dell'app Codex (C:\Users\<utente>\.codex)
let codexInApp = '_app'; // con quale account è (o si riapre) l'app Codex: '_app' = principale, altrimenti id
// Quale account useranno ora le sessioni (stessa regola di codex.ps1): il principale finché ha margine, poi quello con più margine.
// L'account "principale" (quello che c'era in Codex prima dello switcher) può essere lo stesso di una scheda: allora non conta a parte.
function principaleDoppio(l) {
  const u = usoCodexApp?.utente;
  return u ? l.find((a) => a.servizio === 'chatgpt' && a.uso?.utente === u) || null : null;
}
function prossimoCodex(l) {
  const c = [...(CX.collegato('_app') && !principaleDoppio(l) ? [{ id: '_app', uso: usoCodexApp }] : []), ...l.filter((a) => a.servizio === 'chatgpt' && CX.collegato(a.id)).map((a) => ({ id: a.id, uso: a.uso }))];
  const pct = (b) => (b && b.reset && b.reset < Date.now() ? 0 : b?.pct ?? 0);
  const ok = c.filter((x) => pct(x.uso?.cinque) < 95 && pct(x.uso?.settimana) < 98);
  if (ok.some((x) => x.id === codexInApp)) return codexInApp; // prima l'account aperto nell'app Codex
  if (ok.some((x) => x.id === '_app')) return '_app';
  ok.sort((a, b) => pct(a.uso?.cinque) - pct(b.uso?.cinque));
  return ok[0]?.id || '_app';
}

if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null;
const aperte = new Map(); // id account -> BrowserWindow

// ---------- account.json ----------
function leggi() {
  try { const d = JSON.parse(fs.readFileSync(FILE, 'utf8')); return Array.isArray(d.account) ? d.account : []; } catch { return []; }
}
function scrivi(lista) {
  fs.mkdirSync(DATI, { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ versione: 1, account: lista }, null, 2));
  fs.renameSync(tmp, FILE);
}
function aggiorna(id, fn) {
  const l = leggi(); const a = l.find((x) => x.id === id);
  if (!a) return null;
  fn(a); scrivi(l); return a;
}
const partizione = (id) => `persist:acc-${id}`;
const cartellaPartizione = (id) => path.join(app.getPath('userData'), 'Partitions', `acc-${id}`);

// Loghi dei servizi (assets/loghi/*.svg): si passano all'interfaccia come viewBox + tracciati.
const LOGHI = {};
for (const [id, s] of Object.entries(SERVIZI)) {
  try {
    const t = fs.readFileSync(path.join(ROOT, 'assets', 'loghi', s.logo), 'utf8');
    LOGHI[id] = { viewBox: /viewBox="([^"]+)"/.exec(t)[1], d: [...t.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]) };
  } catch { /* senza logo: l'interfaccia usa la sigla */ }
}
// Account con l'abbonamento finito: vanno nell'archivio e Claude non li usa più per Codex.
// Anche un account che ha perso il Plus (Codex lo vede come «free») finisce nell'archivio.
const finito = (a) => { if (a.persoPlus) return true; const f = a.scadenza?.t || a.scadenzaManuale; return !!f && f <= Date.now(); };

// ---------- notifiche (campanella in alto): salvate in dati/notifiche.json ----------
const FILE_NOTIFICHE = path.join(DATI, 'notifiche.json');
let notifiche = [];
try { notifiche = JSON.parse(fs.readFileSync(FILE_NOTIFICHE, 'utf8')); if (!Array.isArray(notifiche)) notifiche = []; } catch { notifiche = []; }
const salvaNotifiche = () => { try { fs.writeFileSync(FILE_NOTIFICHE, JSON.stringify(notifiche.slice(0, 80), null, 1)); } catch { /* riprova alla prossima */ } };
function notifica(tipo, titolo, testo, account = null, windows = true) {
  notifiche.unshift({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, t: Date.now(), tipo, titolo, testo, account, letta: false });
  notifiche = notifiche.slice(0, 80); salvaNotifiche();
  if (windows && !process.env.AS_SHOT && Notification.isSupported()) {
    const n = new Notification({ title: titolo, body: testo, icon: path.join(__dirname, 'assets', 'icon.png') });
    n.on('click', () => mostraFinestra({ notifiche: true }));
    n.show();
  }
  push();
}
ipcMain.handle('notificheLette', () => { let c = false; notifiche.forEach((n) => { if (!n.letta) { n.letta = true; c = true; } }); if (c) { salvaNotifiche(); push(); } });
ipcMain.handle('notificheSvuota', () => { notifiche = []; salvaNotifiche(); push(); });
function stato() {
  const tutti = leggi(), l = tutti.filter((a) => !finito(a));
  try { CX.scriviRegistro(l, principaleDoppio(l) ? null : usoCodexApp, !!principaleDoppio(l)); } catch { /* riprova al prossimo aggiornamento */ }
  aggiornaVassoio(tutti);
  return {
    account: tutti, notifiche, dati: DATI, piattaforma: { os: process.platform, codexApp: codexDesc === undefined ? null : !!codexDesc?.app, codex: codexDesc === undefined ? null : !!codexDesc }, servizi: SERVIZI, loghi: LOGHI, aperti: [...aperte.keys()], chrome: !!trovaChrome(), inLettura: [...inLettura],
    codex: { collegati: l.filter((a) => CX.collegato(a.id)).map((a) => a.id), inLogin: CX.inCorso(), app: usoCodexApp, inApp: codexInApp, ora: prossimoCodex(l), doppio: principaleDoppio(l)?.id || null, principale: CX.collegato('_app') && !principaleDoppio(l) },
  };
}
function push() { if (win && !win.isDestroyed()) win.webContents.send('stato', stato()); }

// ---------- cartelle da togliere (se al momento dell'eliminazione erano in uso) ----------
function eliminaCartella(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); return !fs.existsSync(dir); } catch { return false; }
}
function pulisciPendenti() {
  let l = [];
  try { l = JSON.parse(fs.readFileSync(PENDENTI, 'utf8')); } catch { return; }
  const resto = l.filter((d) => d.startsWith(DATI) && !eliminaCartella(d));
  if (resto.length) fs.writeFileSync(PENDENTI, JSON.stringify(resto, null, 2)); else fs.rmSync(PENDENTI, { force: true });
}
function rimandaEliminazione(dir) {
  let l = [];
  try { l = JSON.parse(fs.readFileSync(PENDENTI, 'utf8')); } catch { /* nessuna */ }
  if (!l.includes(dir)) l.push(dir);
  fs.writeFileSync(PENDENTI, JSON.stringify(l, null, 2));
}

// ---------- Chrome (per gli account che entrano con Google) ----------
let chromeTrovato;
function trovaChrome() { if (chromeTrovato === undefined) chromeTrovato = PF.trovaChrome(); return chromeTrovato; }
function apriInChrome(a, s) {
  const exe = trovaChrome();
  if (!exe) throw new Error('Chrome non trovato: scegli "Finestra integrata" per questo account.');
  const dir = path.join(CHROME_DIR, a.id);
  fs.mkdirSync(dir, { recursive: true });
  spawn(exe, [`--user-data-dir=${dir}`, `--app=${s.url}`, '--no-first-run', '--no-default-browser-check'], { detached: true, stdio: 'ignore' }).unref();
}

// ---------- finestra di un account ----------
const nelServizio = (u, s) => {
  try { const h = new URL(u).hostname; return s.domini.some((d) => h === d || h.endsWith('.' + d)); } catch { return false; }
};
const sessioniPronte = new Set();
function preparaSessione(a, s) {
  const ses = session.fromPartition(partizione(a.id));
  if (sessioniPronte.has(a.id)) return ses;
  sessioniPronte.add(a.id);
  const ok = new Set(['media', 'clipboard-read', 'clipboard-sanitized-write', 'notifications', 'fullscreen', 'pointerLock']);
  ses.setPermissionRequestHandler((wc, perm, cb, det) => cb(ok.has(perm) && nelServizio(det.requestingUrl || wc.getURL(), s)));
  try { ses.setSpellCheckerLanguages(['it-IT', 'en-US']); } catch { /* lingue non disponibili */ }
  return ses;
}
function menuContestuale(w) {
  w.webContents.on('context-menu', (_e, p) => {
    const voci = [];
    if (p.misspelledWord) {
      for (const s of p.dictionarySuggestions.slice(0, 5)) voci.push({ label: s, click: () => w.webContents.replaceMisspelling(s) });
      if (voci.length) voci.push({ type: 'separator' });
    }
    if (p.linkURL) voci.push({ label: 'Apri link nel browser', click: () => shell.openExternal(p.linkURL) }, { label: 'Copia link', click: () => clipboard.writeText(p.linkURL) }, { type: 'separator' });
    if (p.isEditable) voci.push({ label: 'Taglia', role: 'cut' }, { label: 'Copia', role: 'copy' }, { label: 'Incolla', role: 'paste' }, { label: 'Seleziona tutto', role: 'selectAll' });
    else if (p.selectionText) voci.push({ label: 'Copia', role: 'copy' });
    if (p.mediaType === 'image') voci.push({ label: 'Copia immagine', click: () => w.webContents.copyImageAt(p.x, p.y) });
    if (voci.length && voci[voci.length - 1].type !== 'separator') voci.push({ type: 'separator' });
    voci.push({ label: 'Indietro', enabled: w.webContents.navigationHistory.canGoBack(), click: () => w.webContents.navigationHistory.goBack() }, { label: 'Ricarica', click: () => w.webContents.reload() });
    Menu.buildFromTemplate(voci).popup({ window: w });
  });
}
const MENU_ACCOUNT = Menu.buildFromTemplate([
  { label: 'Pagina', submenu: [
    { label: 'Indietro', accelerator: 'Alt+Left', click: (_m, w) => w?.webContents.navigationHistory.goBack() },
    { label: 'Avanti', accelerator: 'Alt+Right', click: (_m, w) => w?.webContents.navigationHistory.goForward() },
    { role: 'reload', label: 'Ricarica' }, { role: 'forceReload', label: 'Ricarica da zero', accelerator: 'Ctrl+Shift+R' },
    { type: 'separator' },
    { role: 'zoomIn', label: 'Ingrandisci', accelerator: 'Ctrl+=' }, { role: 'zoomOut', label: 'Riduci' }, { role: 'resetZoom', label: 'Zoom normale' },
    { role: 'togglefullscreen', label: 'Schermo intero' },
  ] },
  { label: 'Modifica', submenu: [{ role: 'undo', label: 'Annulla' }, { role: 'redo', label: 'Ripeti' }, { type: 'separator' }, { role: 'cut', label: 'Taglia' }, { role: 'copy', label: 'Copia' }, { role: 'paste', label: 'Incolla' }, { role: 'selectAll', label: 'Seleziona tutto' }] },
]);

function apriIntegrata(a, s, avatar, url) {
  const ses = preparaSessione(a, s);
  const b = a.finestra || {};
  const w = new BrowserWindow({
    width: b.width || 1240, height: b.height || 860, x: b.x, y: b.y, minWidth: 520, minHeight: 420,
    title: `${a.nome} · ${s.nome}`, backgroundColor: '#ffffff', autoHideMenuBar: true, show: false,
    icon: avatar || undefined,
    webPreferences: { session: ses, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true },
  });
  w.setMenu(MENU_ACCOUNT); w.setMenuBarVisibility(false);
  if (b.massima) w.maximize();
  if (avatar) w.setOverlayIcon(avatar, a.nome);
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (nelServizio(url, s)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#ffffff', icon: avatar || undefined } };
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  menuContestuale(w);
  // Il titolo resta "Account · Servizio" (quello della pagina cambia a ogni chat).
  w.on('page-title-updated', (e) => e.preventDefault());
  w.once('ready-to-show', () => w.show());
  const salva = () => {
    if (w.isDestroyed() || w.isMinimized()) return;
    const massima = w.isMaximized();
    aggiorna(a.id, (x) => { x.finestra = { ...(massima ? x.finestra : w.getNormalBounds()), massima }; });
  };
  w.on('close', salva);
  w.on('closed', () => { aperte.delete(a.id); push(); setTimeout(() => aggiornaUso(a.id), 1500); setTimeout(() => aggiornaScadenza(a.id), 2500); });
  w.loadURL(url || s.url);
  aperte.set(a.id, w);
  return w;
}

// ---------- finestra principale ----------
function crea() {
  // Programma installato: icone e collegamenti li ha già messi l'installer. Avviato dal codice su Windows:
  // lib/icona.js crea l'icona e i collegamenti (menu Start) con l'AppUserModelID giusto.
  let ico;
  if (INSTALLATO || !PF.WIN) {
    if (PF.WIN) app.setAppUserModelId('com.accountswitcher.app');
    ico = path.join(ROOT, 'assets', PF.WIN ? 'icon.ico' : 'icon.png');
  } else {
    ico = icona.setup({
      root: ROOT, app, shell, nativeImage, aumid: AUMID_DEV,
      collegamenti: [
        { lnk: path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Account Switcher.lnk'), crea: true },
        { lnk: path.join(app.getPath('desktop'), 'Account Switcher.lnk'), crea: false },
      ],
    });
  }
  win = new BrowserWindow({
    width: 1180, height: 760, minWidth: 900, minHeight: 600,
    frame: false, backgroundColor: '#f4f5f7', show: false, title: 'Account Switcher', icon: ico,
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, sandbox: false },
  });
  win.setMenu(null);
  win.loadFile(path.join(ROOT, 'src', 'index.html'));
  win.once('ready-to-show', () => (process.env.AS_SHOT ? win.showInactive() : nascosto ? null : win.show())); // le prove non rubano il primo piano
  win.on('closed', () => { win = null; });
  // La X non chiude: lo switcher resta acceso vicino all'orologio (notifiche, utilizzo, Live). Si esce dal menu dell'icona.
  win.on('close', (e) => {
    if (esci || process.env.AS_SHOT || !vassoio) return;
    e.preventDefault(); win.hide();
    if (!avvisatoVassoio) {
      avvisatoVassoio = true;
      try { fs.writeFileSync(path.join(DATI, 'vassoio-avvisato'), '1'); } catch { /* niente */ }
      if (Notification.isSupported()) new Notification({ title: 'Account Switcher resta acceso', body: 'Lo trovi vicino all\'orologio. Per chiuderlo davvero: tasto destro sull\'icona → Esci.', icon: path.join(ROOT, 'assets', 'icon.png') }).show();
    }
  });
  // Per i controlli: AS_SHOT=percorso.png [AS_JS=codice] salva una cattura della finestra ed esce.
  if (process.env.AS_SHOT) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      if (process.env.AS_JS) await win.webContents.executeJavaScript(process.env.AS_JS);
      setTimeout(async () => {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(process.env.AS_SHOT, img.toPNG());
        if (process.env.AS_SHOT_ACC) {
          const w = [...aperte.values()][0];
          if (w) { const i2 = await w.webContents.capturePage(); fs.writeFileSync(process.env.AS_SHOT_ACC, i2.toPNG()); }
        }
        app.quit();
      }, Number(process.env.AS_WAIT || 900));
    }, 1200));
  }
}

const nuovoId = () => crypto.randomBytes(5).toString('hex');
const pulito = (t, max) => String(t || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max);
const COLORE = /^#[0-9a-f]{6}$/i;

ipcMain.handle('stato', () => stato());
ipcMain.on('finestra', (_e, cosa) => {
  if (!win) return;
  if (cosa === 'min') win.minimize();
  else if (cosa === 'max') (win.isMaximized() ? win.unmaximize() : win.maximize());
  else if (cosa === 'close') win.close();
});
ipcMain.handle('aggiungi', (_e, d) => {
  if (!SERVIZI[d.servizio]) throw new Error('Servizio sconosciuto');
  const nome = pulito(d.nome, 40);
  if (!nome) throw new Error('Scrivi un nome per l\'account');
  const l = leggi();
  const a = {
    id: nuovoId(), servizio: d.servizio, nome, nota: pulito(d.nota, 60),
    colore: COLORE.test(d.colore) ? d.colore : SERVIZI[d.servizio].colore,
    modo: d.modo === 'chrome' ? 'chrome' : 'integrata', creato: Date.now(), usato: 0,
    scadenzaManuale: Number.isFinite(d.scadenzaManuale) && d.scadenzaManuale > 0 ? d.scadenzaManuale : null,
  };
  l.push(a); scrivi(l); push();
  return a;
});
ipcMain.handle('modifica', (_e, d) => {
  const a = aggiorna(d.id, (x) => {
    if (d.nome !== undefined) { const n = pulito(d.nome, 40); if (n) x.nome = n; }
    if (d.nota !== undefined) x.nota = pulito(d.nota, 60);
    if (COLORE.test(d.colore || '')) x.colore = d.colore;
    if (d.modo === 'chrome' || d.modo === 'integrata') x.modo = d.modo;
    if (d.scadenzaManuale !== undefined) x.scadenzaManuale = Number.isFinite(d.scadenzaManuale) && d.scadenzaManuale > 0 ? d.scadenzaManuale : null;
  });
  const w = aperte.get(d.id);
  if (a && w && !w.isDestroyed()) w.setTitle(`${a.nome} · ${SERVIZI[a.servizio].nome}`);
  push();
  return a;
});
ipcMain.handle('ordina', (_e, ids) => {
  const l = leggi(); const pos = new Map(ids.map((id, i) => [id, i]));
  l.sort((x, y) => (pos.get(x.id) ?? 1e9) - (pos.get(y.id) ?? 1e9));
  scrivi(l); push();
});
ipcMain.handle('elimina', async (_e, id) => {
  const l = leggi(); const a = l.find((x) => x.id === id);
  if (!a) return;
  const w = aperte.get(id);
  if (w && !w.isDestroyed()) { w.destroy(); aperte.delete(id); }
  // Sessione dell'account: si svuota (esce dal servizio) e poi si toglie la cartella.
  // Se in questa esecuzione è stata usata, la cartella resta bloccata fino alla chiusura dell'app: si toglie al prossimo avvio.
  if (sessioniPronte.has(id)) {
    try { const ses = session.fromPartition(partizione(id)); await ses.clearStorageData(); await ses.clearCache(); } catch { /* niente */ }
  }
  try { CX.scollega(id); } catch (e) { throw new Error(String(e.message || e)); }
  for (const dir of [cartellaPartizione(id), path.join(CHROME_DIR, id)]) {
    if (fs.existsSync(dir) && !eliminaCartella(dir)) rimandaEliminazione(dir);
  }
  scrivi(l.filter((x) => x.id !== id)); push();
});
ipcMain.handle('apri', (_e, id, avatarPng) => {
  const a = aggiorna(id, (x) => { x.usato = Date.now(); });
  if (!a) throw new Error('Account non trovato');
  const s = SERVIZI[a.servizio];
  if (a.modo === 'chrome') { apriInChrome(a, s); push(); return 'chrome'; }
  const w = aperte.get(id);
  if (w && !w.isDestroyed()) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); push(); return 'gia'; }
  let img = null;
  if (typeof avatarPng === 'string' && avatarPng.startsWith('data:image/png;base64,')) img = nativeImage.createFromDataURL(avatarPng);
  apriIntegrata(a, s, img);
  push();
  return 'aperto';
});
// ---------- utilizzo (5 ore / settimana) ----------
const inLettura = new Set();
let coda = Promise.resolve();
function aggiornaUso(id) {
  const a = leggi().find((x) => x.id === id);
  const s = a && SERVIZI[a.servizio];
  if (!a || !s?.uso || inLettura.has(id)) return;
  // ChatGPT: l'utilizzo di Codex lo chiede Codex stesso con il login di quell'account (niente sito).
  if (a.servizio === 'chatgpt') {
    if (!CX.collegato(id)) { aggiorna(id, (x) => { if (x.uso?.errore !== 'codex') x.uso = { errore: 'codex' }; }); push(); return; }
    inLettura.add(id); push();
    coda = coda.then(async () => {
      try {
        const r = await codexLib.limiti(CX.home(id));
        // Il piano lo dice Codex: «free» = il Plus è finito (o è stato tolto). L'account va in archivio da solo,
        // e torna tra gli attivi se il piano ridiventa a pagamento.
        let evento = null;
        aggiorna(id, (x) => {
          x.uso = r;
          const gratis = r.piano === 'free';
          if (gratis && !x.persoPlus) { x.persoPlus = Date.now(); evento = 'perso'; }
          else if (r.piano && !gratis && x.persoPlus) { delete x.persoPlus; evento = 'tornato'; }
        });
        if (evento === 'perso') notifica('plus', `${a.nome} non ha più il Plus`, 'Codex lo vede come account gratuito: l\'ho spostato in Account finiti e Claude non lo usa più.', id);
        else if (evento === 'tornato') notifica('ok', `${a.nome} ha di nuovo il Plus`, 'L\'ho rimesso tra gli account attivi.', id);
      }
      catch (e) {
        const r = codexLib.usoDaSessioni(CX.home(id));
        aggiorna(id, (x) => { x.uso = r ? { ...r, errore: 'vecchio' } : { cinque: x.uso?.cinque, settimana: x.uso?.settimana, letto: x.uso?.letto, errore: e.login ? 'login' : 'errore', msg: String(e.message || e).slice(0, 120) }; });
      } finally { inLettura.delete(id); push(); }
    });
    return;
  }
  // Claude: si legge dalla sessione salvata dell'account (con Chrome la sessione è di Chrome e l'app non la tocca).
  if (a.modo === 'chrome') { aggiorna(id, (x) => { x.uso = { errore: 'chrome' }; }); push(); return; }
  if (!fs.existsSync(cartellaPartizione(id))) { aggiorna(id, (x) => { if (!x.uso?.cinque) x.uso = { errore: 'mai' }; }); push(); return; }
  inLettura.add(id); push();
  coda = coda.then(async () => {
    try {
      const r = await uso.leggi(s, preparaSessione(a, s));
      aggiorna(id, (x) => { x.uso = { ...r, letto: Date.now() }; });
    } catch (e) {
      aggiorna(id, (x) => { x.uso = { cinque: x.uso?.cinque, settimana: x.uso?.settimana, letto: x.uso?.letto, errore: e.login ? 'login' : 'errore', msg: String(e.message || e).slice(0, 120) }; });
    } finally { inLettura.delete(id); push(); }
  });
}
// Fine dell'abbonamento: la frase «si rinnova / termina il …» sulla pagina dell'account, nella sua sessione.
// Si legge all'avvio, ogni 6 ore e quando si chiude la finestra dell'account. Se la sessione web non è loggata
// resta la data scritta a mano nella scheda (scadenzaManuale).
const inScadenza = new Set();
function aggiornaScadenza(id) {
  const a = leggi().find((x) => x.id === id);
  const s = a && SERVIZI[a.servizio];
  if (!a || !s?.scadenza || a.modo === 'chrome' || inScadenza.has(id) || !fs.existsSync(cartellaPartizione(id))) return;
  inScadenza.add(id);
  coda = coda.then(async () => {
    try {
      const r = await scadenzaLib.leggi(preparaSessione(a, s), s.scadenza);
      aggiorna(id, (x) => { x.scadenza = { t: r.t, frase: r.frase, letto: Date.now() }; });
    } catch (e) {
      aggiorna(id, (x) => { x.scadenza = { ...(x.scadenza?.t ? { t: x.scadenza.t, frase: x.scadenza.frase } : {}), letto: Date.now(), errore: e.login ? 'login' : 'non trovata' }; });
    } finally { inScadenza.delete(id); push(); }
  });
}
const aggiornaScadenze = () => leggi().forEach((a) => aggiornaScadenza(a.id));
ipcMain.handle('aggiornaScadenza', (_e, id) => (id ? aggiornaScadenza(id) : aggiornaScadenze()));

// Account principale dell'app Codex: utilizzo chiesto a Codex (se non risponde, dai suoi file di sessione).
async function aggiornaPrincipale() {
  if (!CX.collegato('_app')) { push(); return; }
  try { usoCodexApp = await codexLib.limiti(CX.home('_app')); } catch { if (CX.inApp() === '_app') usoCodexApp = codexLib.usoDaSessioni(codexLib.HOME_APP) || usoCodexApp; }
  push();
}
const aggiornaTutti = () => { aggiornaPrincipale(); CX.accountApp().then((v) => { if (v !== codexInApp) { codexInApp = v; push(); } }); leggi().forEach((a) => aggiornaUso(a.id)); push(); };
ipcMain.handle('aggiornaUso', (_e, id) => (id ? aggiornaUso(id) : aggiornaTutti()));
ipcMain.handle('apriUso', (_e, id, avatarPng) => {
  const a = leggi().find((x) => x.id === id); const s = a && SERVIZI[a.servizio];
  if (!s?.uso?.pagina) return;
  if (a.modo === 'chrome') { apriInChrome(a, { ...s, url: s.uso.pagina }); return; }
  const w = aperte.get(id);
  if (w && !w.isDestroyed()) { w.loadURL(s.uso.pagina); if (w.isMinimized()) w.restore(); w.show(); w.focus(); return; }
  let img = null;
  if (typeof avatarPng === 'string' && avatarPng.startsWith('data:image/png;base64,')) img = nativeImage.createFromDataURL(avatarPng);
  apriIntegrata(a, s, img, s.uso.pagina); push();
});
// ---------- Codex per account (lo usano le sessioni di Claude tramite codex.ps1) ----------
const avatarImg = (png) => (typeof png === 'string' && png.startsWith('data:image/png;base64,') ? nativeImage.createFromDataURL(png) : null);
ipcMain.handle('codexCollega', async (_e, id, avatarPng) => {
  const a = leggi().find((x) => x.id === id); if (!a) return;
  await CX.collega(a, (msg) => {
    if (msg.fatto) aggiornaUso(id);
    if (win && !win.isDestroyed()) win.webContents.send('codexLogin', { id, ...msg });
    push();
  });
  push();
});
ipcMain.handle('codexAnnulla', (_e, id) => { CX.annulla(id); });
// Riapre nel browser normale la pagina di login di Codex (se l'utente l'ha chiusa).
ipcMain.handle('apriWeb', (_e, url) => { if (/^https:\/\/auth\.openai\.com\//.test(String(url))) shell.openExternal(url); });
// Apre la TUA app Codex con un account ('_app' = principale). Se Codex è già aperto serve la conferma per chiuderlo.
// La prima volta con un account la cartella è vuota: Codex mostra il suo login (si fa nel browser, come sempre).
let apertura = false;
ipcMain.handle('codexApri', async (_e, id, chiudiPrima) => {
  if (apertura) return { occupato: true };
  apertura = true;
  try {
    if (await CX.appAperta()) {
      if (!chiudiPrima) return { aperta: true };
      await CX.chiudiApp();
    }
    if (!(await codexLib.trovaExe())) throw new Error('Codex non è installato su questo computer. Installa l\'app Codex oppure il comando codex (npm i -g @openai/codex) e riprova.');
    const modo = await CX.apriApp(id);
    codexInApp = id;
    if (id !== '_app') {
      aggiorna(id, (x) => { x.usato = new Date().toISOString(); });
      if (!CX.collegato(id)) { let n = 0; const iv = setInterval(() => { if (CX.collegato(id)) { clearInterval(iv); aggiornaUso(id); push(); } else if (++n > 90) clearInterval(iv); }, 10000); }
    }
    push();
    return { ok: true, primaVolta: id !== '_app' && !CX.collegato(id), soloLogin: !!modo?.soloLogin };
  } finally { apertura = false; }
});
// ---------- avviso quando un account si libera ----------
// Quando passa l'ora di azzeramento di un limite che era quasi finito, notifica di Windows e rilettura dell'utilizzo.
const avvisati = new Set();
const rimastoEff = (b) => (b?.pct == null ? null : b.reset && b.reset <= Date.now() ? 100 : 100 - b.pct);
function controllaLiberi() {
  const ora = Date.now();
  // Abbonamento appena finito (data passata da meno di un giorno): avviso una volta sola.
  for (const a of leggi()) {
    const f = a.scadenza?.t || a.scadenzaManuale;
    if (!f || f > ora || ora - f > 864e5 || a.avvisoFine === f || a.persoPlus) continue;
    aggiorna(a.id, (x) => { x.avvisoFine = f; });
    notifica('fine', `${a.nome}: abbonamento finito`, 'L\'ho spostato in Account finiti. Se lo rinnovi, aggiorna la data con «Rinnova».', a.id);
  }
  for (const a of leggi()) {
    for (const k of ['cinque', 'settimana']) {
      const b = a.uso?.[k];
      if (!b?.reset || b.reset > ora || ora - b.reset > 30 * 60000) continue; // appena azzerato
      if (100 - (b.pct ?? 0) > 40) continue;                                 // non era quasi finito
      if (k === 'cinque' && (rimastoEff(a.uso.settimana) ?? 100) <= 5) continue; // la settimana è comunque finita
      const chiave = `${a.id}:${k}:${b.reset}`;
      if (avvisati.has(chiave)) continue;
      avvisati.add(chiave);
      notifica('libero', `${a.nome} è di nuovo disponibile`, k === 'cinque' ? 'Il limite di 5 ore si è ricaricato: puoi usarlo di nuovo.' : 'Il limite settimanale si è ricaricato.', a.id);
      aggiornaUso(a.id);
    }
  }
  push();
}

// ---------- pagina Live ----------
const nomeDaUtente = (u) => (u ? leggi().find((a) => a.servizio === 'chatgpt' && a.uso?.utente === u)?.nome || null : null);
const TITOLI = require('./lib/titoli').crea({ file: path.join(DATI, 'titoli-chat.json'), cartella: path.join(DATI, 'titoli'), trovaExe: codexLib.trovaExe, avvia: codexLib.avvia, homeApp: codexLib.HOME_APP });
// Titolo e categoria scritti da Codex (lib/titoli.js); le chat ancora senza si titolano in sottofondo.
ipcMain.handle('chatElenco', async () => {
  const l = await CHAT.elenco(nomeDaUtente);
  const senza = l.filter((c) => !TITOLI.di(c.id));
  if (senza.length && !process.env.AS_SHOT) TITOLI.titola(senza).then((fatto) => { if (fatto && win) win.webContents.send('titoli'); }).catch(() => {});
  return l.map(({ testo, ...c }) => { const t = TITOLI.di(c.id); return t ? { ...c, inizio: c.inizio, titoloOrig: c.titolo, titolo: t.titolo || c.titolo, categoria: t.categoria || null } : c; });
});
ipcMain.handle('chatOggi', () => CHAT.oggi());
// ---------- galleria (immagini generate da Sol) ----------
const GAL = galleriaLib.crea({ cartellaMiniature: path.join(DATI, 'miniature') });
ipcMain.handle('galElenco', () => GAL.elenco().map((x) => ({ ...x, titolo: TITOLI.di(x.chat)?.titolo || null, categoria: TITOLI.di(x.chat)?.categoria || null })));
ipcMain.handle('galMini', (_e, p) => GAL.miniatura(String(p), nativeImage));
ipcMain.handle('chatLeggi', (_e, id, da) => CHAT.leggi(String(id), Number.isFinite(da) ? da : null));
ipcMain.handle('chatImg', (_e, p, lato) => CHAT.immagine(p, nativeImage, lato === 'grande' ? 2200 : 720, GAL.nota(p)));
ipcMain.handle('chatApriImg', (_e, p) => { if (CHAT.immagineNota(p) || GAL.nota(p)) shell.openPath(String(p)); });
ipcMain.handle('chatCartella', (_e, p) => { if (CHAT.immagineNota(p) || GAL.nota(p)) shell.showItemInFolder(String(p)); });
ipcMain.handle('codexScollega', (_e, id) => { CX.scollega(id); aggiornaUso(id); push(); });
ipcMain.handle('chiudi', (_e, id) => { const w = aperte.get(id); if (w && !w.isDestroyed()) w.close(); });
ipcMain.handle('cartella', () => shell.openPath(DATI));

// ---------- pagina Team (lib/team.js): due persone, le AI si prenotano gli script e si parlano ----------
// AS_CASA = cartella dell'utente finta, per provare l'attivazione senza toccare le impostazioni vere di Claude e Codex.
const TEAM = require('./lib/team').crea({
  dati: DATI, sorgenti: path.join(ROOT, 'team'), home: process.env.AS_CASA || undefined, codex: codexLib,
  avvisa: (titolo, testo) => notifica('team', titolo, testo),
  cambiato: () => { if (win && !win.isDestroyed()) win.webContents.send('team', TEAM.stato()); },
});
ipcMain.handle('teamStato', () => TEAM.stato());
ipcMain.handle('teamEntra', (_e, d) => TEAM.entra(d || {}));
ipcMain.handle('teamEsci', () => TEAM.esci());
ipcMain.handle('teamAttiva', () => TEAM.attiva());
ipcMain.handle('teamPausa', (_e, p) => TEAM.pausa(!!p));
ipcMain.handle('teamInvito', () => { const i = TEAM.invito(); if (!i) throw new Error('Non sei in una squadra'); clipboard.writeText(i); });
ipcMain.handle('teamGioco', (_e, id, nome, si) => TEAM.gioco(id, nome, !!si));
ipcMain.handle('teamSblocca', (_e, id) => TEAM.sblocca(id));
ipcMain.on('teamVisibile', (_e, v) => TEAM.visibile(v));

// ---------- icona vicino all'orologio ----------
let vassoio = null, esci = false, avvisatoVassoio = false, firmaVassoio = '';
const nascosto = process.argv.includes('--nascosto'); // avvio con Windows: solo l'icona
// Solo il programma vero (installato, o runtime\Account Switcher.exe, o l'AppImage) si registra all'avvio del computer.
const exeVero = INSTALLATO || /account switcher\.exe$/i.test(process.execPath) || (PF.LINUX && !!process.env.APPIMAGE);
const ARGS_AVVIO = INSTALLATO ? ['--nascosto'] : [ROOT, '--nascosto'];
const NOME_AVVIO = PF.WIN ? 'Avvia con Windows' : 'Avvia all\'accesso';
function mostraFinestra(pagina) {
  if (!win) crea();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
  if (pagina) win.webContents.send('vai', pagina);
}
function aggiornaVassoio(l) {
  if (!vassoio) return;
  const rim = (b) => (b?.pct == null ? null : b.reset && b.reset <= Date.now() ? 100 : Math.round(100 - b.pct));
  const vivi = l.filter((a) => a.servizio === 'chatgpt' && !finito(a));
  const riga = (a) => { const r5 = rim(a.uso?.cinque), rs = rim(a.uso?.settimana); return r5 == null ? a.nome : `${a.nome}: 5 ore ${r5}% · settimana ${rs ?? '—'}%`; };
  const suggerimento = ['Account Switcher', ...vivi.map(riga)].join('\n').slice(0, 127);
  const avvio = exeVero ? PF.avvioAttivo(app, ARGS_AVVIO) : false;
  const firma = JSON.stringify([suggerimento, codexInApp, avvio, aggiornamentoPronto]);
  if (firma === firmaVassoio) return;
  firmaVassoio = firma;
  vassoio.setToolTip(suggerimento);
  vassoio.setContextMenu(Menu.buildFromTemplate([
    { label: 'Apri Account Switcher', click: () => mostraFinestra(), type: 'normal' },
    { type: 'separator' },
    { label: 'Apri Codex con…', enabled: false },
    ...vivi.map((a) => ({ label: `   ${riga(a)}${codexInApp === a.id ? '   ✓' : ''}`, click: () => mostraFinestra({ codex: a.id }) })),
    { type: 'separator' },
    { label: 'Live', click: () => mostraFinestra({ pagina: 'live' }) },
    { label: 'Galleria', click: () => mostraFinestra({ pagina: 'galleria' }) },
    { label: 'Team', click: () => mostraFinestra({ pagina: 'team' }) },
    { type: 'separator' },
    { label: NOME_AVVIO, type: 'checkbox', checked: avvio, enabled: exeVero,
      click: (m) => { PF.impostaAvvio(app, m.checked, ARGS_AVVIO); firmaVassoio = ''; aggiornaVassoio(leggi()); } },
    ...(aggiornamentoPronto ? [{ label: `Installa l'aggiornamento ${aggiornamentoPronto} e riavvia`, click: () => { esci = true; aggiornatore?.quitAndInstall(); } }] : []),
    { label: 'Esci', click: () => { esci = true; app.quit(); } },
  ]));
}
function creaVassoio() {
  if (process.env.AS_SHOT) return;
  const img = nativeImage.createFromPath(path.join(ROOT, 'assets', 'icon.png')).resize({ width: 32, height: 32, quality: 'best' });
  vassoio = new Tray(img);
  vassoio.on('click', () => (win && win.isVisible() && win.isFocused() ? win.hide() : mostraFinestra()));
  avvisatoVassoio = fs.existsSync(path.join(DATI, 'vassoio-avvisato'));
  // La prima volta (programma vero) si accende l'avvio con Windows; poi decide la spunta nel menu.
  const segno = path.join(DATI, 'avvio-impostato');
  if (exeVero && !fs.existsSync(segno)) {
    PF.impostaAvvio(app, true, ARGS_AVVIO);
    try { fs.writeFileSync(segno, '1'); } catch { /* niente */ }
  }
  aggiornaVassoio(leggi());
}
app.on('before-quit', () => { esci = true; });

// ---------- aggiornamenti automatici (solo il programma installato, dalle Release di GitHub) ----------
// electron-builder mette app-update.yml nel programma quando nel progetto è indicato dove pubblicare.
// Stato mostrato nell'app: pulsante «Aggiorna» in alto e versione in fondo alla finestra.
let aggiornatore = null, aggiornamentoPronto = null;
const AGG = { versione: app.getVersion(), attivo: false, stato: 'fermo', nuova: null, pct: 0, controllato: 0 };
const pushAgg = () => { if (win && !win.isDestroyed()) win.webContents.send('aggiornamento', AGG); };
function controllaAggiornamenti() {
  if (!INSTALLATO || process.env.AS_SHOT || !fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))) return;
  try { aggiornatore = require('electron-updater').autoUpdater; } catch { return; }
  AGG.attivo = true;
  aggiornatore.autoDownload = true;
  aggiornatore.autoInstallOnAppQuit = true;
  aggiornatore.on('checking-for-update', () => { AGG.stato = 'controllo'; pushAgg(); });
  aggiornatore.on('update-not-available', () => { AGG.stato = 'aggiornato'; AGG.controllato = Date.now(); pushAgg(); });
  aggiornatore.on('update-available', (i) => { AGG.stato = 'scarico'; AGG.nuova = i.version; AGG.pct = 0; pushAgg(); });
  aggiornatore.on('download-progress', (p) => { AGG.stato = 'scarico'; AGG.pct = Math.round(p.percent || 0); pushAgg(); });
  aggiornatore.on('error', () => { AGG.stato = 'errore'; AGG.controllato = Date.now(); pushAgg(); /* niente rete o niente release: si riprova più tardi */ });
  aggiornatore.on('update-downloaded', (i) => {
    aggiornamentoPronto = i.version; AGG.stato = 'pronto'; AGG.nuova = i.version; AGG.pct = 100; pushAgg();
    firmaVassoio = ''; aggiornaVassoio(leggi());
    notifica('ok', `Aggiornamento ${i.version} pronto`, 'Premi «Aggiorna» in alto nella finestra: lo switcher si riavvia già aggiornato. Altrimenti si installa quando esci.');
  });
  const controlla = () => aggiornatore.checkForUpdates().catch(() => {});
  setTimeout(controlla, 8000);
  setInterval(controlla, 3 * 3600 * 1000);
}
ipcMain.handle('aggStato', () => AGG);
ipcMain.handle('aggControlla', () => { if (aggiornatore && !['scarico', 'pronto'].includes(AGG.stato)) aggiornatore.checkForUpdates().catch(() => {}); return AGG; });
ipcMain.handle('aggInstalla', () => { if (AGG.stato !== 'pronto' || !aggiornatore) return false; esci = true; setImmediate(() => { app.releaseSingleInstanceLock(); /* se no la versione nuova può partire prima che questa sia chiusa, e uscire subito */ aggiornatore.quitAndInstall(false, true); }); return true; });

app.on('second-instance', () => mostraFinestra());
app.whenReady().then(() => {
  pulisciPendenti();
  codexLib.trovaExe().then((d) => { codexDesc = d || null; push(); });
  // Script per gli agenti (Claude, altri) che chiamano Codex con la scelta automatica dell'account: nel programma
  // installato si copiano nella cartella dati, dove trovano codex-account.json.
  if (path.resolve(DATI) !== path.resolve(ROOT, 'dati')) {
    const f = PF.WIN ? 'codex.ps1' : 'codex.sh';
    try {
      const nuovo = fs.readFileSync(path.join(ROOT, f));
      const dest = path.join(DATI, f);
      let vecchio = null; try { vecchio = fs.readFileSync(dest); } catch { /* primo avvio */ }
      if (!vecchio || !vecchio.equals(nuovo)) { fs.writeFileSync(dest, nuovo); if (!PF.WIN) fs.chmodSync(dest, 0o755); }
    } catch (e) { console.error('script codex:', e.message); }
  }
  usoCodexApp = CX.inApp() === '_app' ? codexLib.usoDaSessioni(codexLib.HOME_APP) : null;
  CX.accountApp().then((v) => { codexInApp = v; push(); });
  crea();
  creaVassoio();
  try { TEAM.prepara(); } catch (e) { console.error('team:', e.message); }
  TEAM.giro();
  if (PF.LINUX) PF.riparaCollegamenti();
  controllaAggiornamenti();
  // L'utilizzo dell'account principale si legge dai file di Codex: costa poco, ogni minuto.
  setInterval(() => { const u = codexLib.usoDaSessioni(codexLib.HOME_APP); if (JSON.stringify(u) !== JSON.stringify(usoCodexApp)) { usoCodexApp = u; push(); } }, 60000);
  if (!process.env.AS_SHOT) setInterval(controllaLiberi, 30000);
  if (!process.env.AS_SHOT) { setTimeout(aggiornaTutti, 3000); setInterval(aggiornaTutti, 5 * 60 * 1000); setTimeout(aggiornaScadenze, 20000); setInterval(aggiornaScadenze, 6 * 3600 * 1000); }
  // Primo avvio: collegamento sul Desktop (poi resta solo se lo tieni).
  const segno = path.join(app.getPath('userData'), 'desktop-creato');
  if (!INSTALLATO && PF.WIN && !fs.existsSync(segno) && !process.env.AS_SHOT) {
    try {
      icona.setup({ root: ROOT, app, shell, nativeImage, aumid: AUMID_DEV, collegamenti: [{ lnk: path.join(app.getPath('desktop'), 'Account Switcher.lnk'), crea: true }] });
      fs.writeFileSync(segno, String(Date.now()));
    } catch (e) { console.error(e); }
  }
});
// La finestra principale si può chiudere anche con account aperti: l'app esce quando non resta nessuna finestra.
app.on('window-all-closed', () => { if (!vassoio || esci) app.quit(); });
