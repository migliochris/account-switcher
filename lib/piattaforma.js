// Differenze tra Windows e Linux in un posto solo: dove stanno i dati, dove si trova Codex, come si avvia,
// se c'è l'app desktop di Codex, Chrome, avvio automatico col computer.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile, execFileSync, spawn } = require('child_process');

const WIN = process.platform === 'win32';
const LINUX = process.platform === 'linux';

// ---------- dati ----------
// AS_DATI (prove) > cartella "dati" accanto al codice (installazione a mano, come sul PC di chi l'ha creata)
// > cartella dell'utente del sistema: %APPDATA%\Account Switcher su Windows, ~/.config/Account Switcher su Linux.
function cartellaDati(app, root) {
  if (process.env.AS_DATI) return process.env.AS_DATI;
  const accanto = path.join(root, 'dati');
  if (!root.includes('.asar') && fs.existsSync(accanto)) return accanto;
  return path.join(app.getPath('appData'), 'Account Switcher');
}

// ---------- PATH completo (su Linux un'app avviata dal menu non ha il PATH del terminale: nvm, ~/.local/bin…) ----------
let pathShell = null;
function pathCompleto() {
  if (pathShell != null) return pathShell;
  pathShell = process.env.PATH || '';
  if (!WIN) {
    try {
      const sh = process.env.SHELL || '/bin/bash';
      const out = execFileSync(sh, ['-lic', 'echo "__P__$PATH"'], { encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] });
      const m = /__P__(.*)/.exec(out); if (m && m[1].trim()) pathShell = m[1].trim();
    } catch { /* resta il PATH dell'app */ }
    const extra = [path.join(os.homedir(), '.local', 'bin'), path.join(os.homedir(), '.npm-global', 'bin'), '/usr/local/bin', '/usr/bin', '/snap/bin'];
    pathShell = [...new Set([...pathShell.split(':'), ...extra])].filter(Boolean).join(':');
  }
  return pathShell;
}
const envCon = (extra) => ({ ...process.env, PATH: pathCompleto(), ...extra });

// ---------- Codex ----------
// Descrittore: { cmd, pre: [argomenti prima], env: {}, app: bool (app desktop di Codex su Windows) }
let codex;
function cercaInPath(nome) {
  const dirs = pathCompleto().split(WIN ? ';' : ':');
  const nomi = WIN ? [`${nome}.exe`, `${nome}.cmd`] : [nome];
  for (const d of dirs) for (const n of nomi) { const p = path.join(d, n); try { if (fs.statSync(p).isFile()) return p; } catch { /* no */ } }
  return null;
}
function daNpm(shim) {
  // codex.cmd di npm: dentro c'è node + @openai/codex/bin/codex.js. Si avvia lo script con Electron in modalità Node
  // (così non serve una shell e gli argomenti con spazi arrivano intatti).
  const js = path.join(path.dirname(shim), 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
  return fs.existsSync(js) ? { cmd: process.execPath, pre: [js], env: { ELECTRON_RUN_AS_NODE: '1' }, app: false } : null;
}
function trovaCodex() {
  if (codex && fs.existsSync(codex.pre[0] || codex.cmd)) return Promise.resolve(codex);
  return new Promise((ok) => {
    const fine = (d) => { codex = d; ok(d); };
    const daPath = () => {
      const p = cercaInPath('codex');
      if (!p) return null;
      if (WIN && /\.cmd$/i.test(p)) return daNpm(p);
      return { cmd: p, pre: [], env: {}, app: false };
    };
    if (!WIN) return fine(daPath());
    // Windows: prima l'app desktop di Codex (Microsoft Store), che contiene codex.exe; poi il Codex da riga di comando.
    execFile('powershell.exe', ['-NoProfile', '-Command', "(Get-AppxPackage -Name 'OpenAI.Codex').InstallLocation"], { windowsHide: true, timeout: 20000 }, (err, out) => {
      const dir = !err && out.trim() ? out.trim().split(/\r?\n/)[0] : null;
      const p = dir ? path.join(dir, 'app', 'resources', 'codex.exe') : null;
      if (p && fs.existsSync(p)) return fine({ cmd: p, pre: [], env: {}, app: true });
      fine(daPath());
    });
  });
}
// Avvia Codex con gli argomenti dati (spawn, niente shell).
function avviaCodex(d, args, opts = {}) {
  return spawn(d.cmd, [...d.pre, ...args], { windowsHide: true, ...opts, env: envCon({ ...d.env, ...(opts.env || {}) }) });
}

// Processi di Codex aperti (per non cambiare il login mentre Codex lo sta usando). esclusi = pid avviati dallo switcher.
function processiCodex(esclusi = new Set()) {
  return new Promise((ok) => {
    if (WIN) {
      execFile('powershell.exe', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"Name='codex.exe'\" | ForEach-Object { \"$($_.ProcessId) $($_.ParentProcessId)\" }"], { windowsHide: true, timeout: 20000 }, (e, out) => ok(filtra(e ? '' : out)));
    } else {
      execFile('ps', ['-eo', 'pid=,ppid=,comm='], { timeout: 10000 }, (e, out) => ok(filtra(e ? '' : out.split('\n').filter((r) => /\scodex$/.test(r.trim())).join('\n'))));
    }
    function filtra(out) {
      return out.split(/\r?\n/).map((r) => r.trim().split(/\s+/).map(Number)).filter(([p, pp]) => p && !esclusi.has(p) && !esclusi.has(pp)).length;
    }
  });
}

// ---------- Chrome (solo per gli account che entrano con Google) ----------
function trovaChrome() {
  if (WIN) {
    const c = [
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ];
    return c.find((p) => p && fs.existsSync(p)) || null;
  }
  for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'brave-browser']) { const p = cercaInPath(n); if (p) return p; }
  return null;
}

// ---------- avvio automatico col computer ----------
// Windows: registro di avvio di Electron. Linux: file .desktop in ~/.config/autostart (Electron lì non lo gestisce).
function avvioLinuxFile() { return path.join(os.homedir(), '.config', 'autostart', 'account-switcher.desktop'); }
function eseguibileLinux() { return process.env.APPIMAGE || process.execPath; }
function avvioAttivo(app, argsWin) {
  if (WIN) return app.getLoginItemSettings({ path: process.execPath, args: argsWin }).openAtLogin;
  if (LINUX) return fs.existsSync(avvioLinuxFile());
  return app.getLoginItemSettings().openAtLogin;
}
function impostaAvvio(app, acceso, argsWin) {
  if (WIN) return app.setLoginItemSettings({ openAtLogin: acceso, path: process.execPath, args: argsWin });
  if (LINUX) {
    const f = avvioLinuxFile();
    try {
      if (!acceso) { fs.rmSync(f, { force: true }); return; }
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, ['[Desktop Entry]', 'Type=Application', 'Name=Account Switcher', `Exec="${eseguibileLinux()}" --nascosto`, 'X-GNOME-Autostart-enabled=true', 'Terminal=false', ''].join('\n'));
    } catch { /* niente avvio automatico */ }
    return;
  }
  app.setLoginItemSettings({ openAtLogin: acceso, args: ['--nascosto'] });
}

// AppImage: fino alla 1.1.1 il nome conteneva la versione, e ogni aggiornamento cancellava il file vecchio lasciando rotti icone e
// avvio automatico. Qui si correggono solo i collegamenti (.desktop) che puntano a un nostro AppImage della stessa cartella che non c'è più.
function riparaCollegamenti(attuale = process.env.APPIMAGE, casa = os.homedir()) {
  if (!attuale) return 0;
  const dir = path.dirname(attuale); let n = 0;
  for (const d of ['.config/autostart', '.local/share/applications', 'Desktop', 'Scrivania']) {
    let nomi = []; try { nomi = fs.readdirSync(path.join(casa, d)).filter((x) => x.endsWith('.desktop')); } catch { continue; }
    for (const x of nomi) {
      const f = path.join(casa, d, x);
      try {
        const t = fs.readFileSync(f, 'utf8');
        const v = t.replace(/^((?:Try)?Exec=)(.*)$/gm, (r, k, c) => k + c.replace(/Account-Switcher-\d+\.\d+\.\d+-[\w]+\.AppImage/g, (nome, i) => {
          const prima = c.slice(0, i).replace(/\\ /g, ' '); // il collegamento deve indicare proprio la cartella del programma
          return prima.endsWith(dir + '/') && !fs.existsSync(path.join(dir, nome)) ? path.basename(attuale) : nome;
        }));
        if (v !== t) { fs.writeFileSync(f, v); n++; }
      } catch { /* non leggibile: si lascia com'è */ }
    }
  }
  return n;
}

module.exports = { riparaCollegamenti, WIN, LINUX, cartellaDati, trovaCodex, avviaCodex, processiCodex, trovaChrome, avvioAttivo, impostaAvvio, pathCompleto };
