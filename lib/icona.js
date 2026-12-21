// Icona dell'app: da assets/icon.png crea assets/icon.ico (16-256 px, PNG dentro l'ICO) e aggiorna i
// collegamenti "Account Switcher.lnk" (Desktop e menu Start) perché puntino a electron.exe con questa icona e lo
// stesso AppUserModelID della finestra: così l'icona giusta compare anche quando l'app è aggiunta alla barra.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// AppUserModelID per l'avvio dal codice (il programma installato usa l'appId di electron-builder).
// Si può fissare in <dati>/aumid.txt (così un'installazione esistente tiene le sue icone fissate nella barra).
const AUMID_PREDEFINITO = 'com.accountswitcher.dev';
const SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];

function buildIco(pngPath, icoPath, nativeImage) {
  const src = nativeImage.createFromPath(pngPath);
  if (src.isEmpty()) throw new Error('assets/icon.png non è un\'immagine valida');
  const imgs = SIZES.map((s) => ({ s, png: src.resize({ width: s, height: s, quality: 'best' }).toPNG() }));
  const head = Buffer.alloc(6 + 16 * imgs.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(imgs.length, 4);
  let off = head.length;
  imgs.forEach(({ s, png }, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(s >= 256 ? 0 : s, e); head.writeUInt8(s >= 256 ? 0 : s, e + 1);
    head.writeUInt8(0, e + 2); head.writeUInt8(0, e + 3);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(png.length, e + 8); head.writeUInt32LE(off, e + 12);
    off += png.length;
  });
  fs.writeFileSync(icoPath, Buffer.concat([head, ...imgs.map((x) => x.png)]));
}

// Ritorna il percorso dell'icona da usare per la finestra (ico, altrimenti png), o undefined.
function setup({ root, app, shell, nativeImage, collegamenti, aumid }) {
  const AUMID = aumid || AUMID_PREDEFINITO;
  app.setAppUserModelId(AUMID);
  const png = path.join(root, 'assets', 'icon.png');
  if (!fs.existsSync(png)) return undefined;
  // Windows ricorda l'immagine di un'icona in base al percorso del file: ogni icona nuova ha quindi un nome nuovo
  // (assets/icone/icon-<impronta>.ico), così barra e collegamenti la cambiano subito. assets/icon.ico resta per l'exe.
  const hash = crypto.createHash('sha256').update(fs.readFileSync(png)).digest('hex');
  const cartella = path.join(root, 'assets', 'icone');
  const ico = path.join(cartella, `icon-${hash.slice(0, 10)}.ico`);
  if (!fs.existsSync(ico)) {
    try {
      fs.mkdirSync(cartella, { recursive: true });
      buildIco(png, ico, nativeImage);
      fs.copyFileSync(ico, path.join(root, 'assets', 'icon.ico'));
      for (const f of fs.readdirSync(cartella)) if (/^icon-[0-9a-f]{10}\.ico$/.test(f) && path.join(cartella, f) !== ico) fs.rmSync(path.join(cartella, f), { force: true });
    } catch (e) { console.error('icona:', e.message); }
  }
  // A ogni avvio: i collegamenti devono esistere (menu Start sempre, Desktop se l'utente lo tiene) e avere
  // questa icona e questo AppUserModelID. Senza il collegamento nel menu Start la barra mostra l'icona di Electron.
  // Il programma è runtime\Account Switcher.exe (scripts\crea-programma.py): nome e icona sono dentro l'exe.
  const exe = path.join(root, 'runtime', 'Account Switcher.exe');
  const voluto = { target: fs.existsSync(exe) ? exe : process.execPath, args: `"${root}"`, cwd: root, description: 'Account Switcher', icon: ico, iconIndex: 0, appUserModelId: AUMID };
  for (const { lnk, crea } of collegamenti) {
    try {
      const c = fs.existsSync(lnk);
      if (!c && !crea) continue;
      let ok = false;
      if (c) {
        const l = shell.readShortcutLink(lnk);
        ok = l.target?.toLowerCase() === voluto.target.toLowerCase() && l.args === voluto.args && l.icon?.toLowerCase() === ico.toLowerCase() && l.appUserModelId === AUMID;
      }
      if (!ok) { fs.mkdirSync(path.dirname(lnk), { recursive: true }); shell.writeShortcutLink(lnk, c ? 'replace' : 'create', voluto); }
    } catch (e) { console.error('collegamento:', lnk, e.message); }
  }
  // Le notifiche di Electron creano da sole "Electron.lnk" nel menu Start con lo stesso AppUserModelID e senza icona:
  // Windows prendeva il logo della barra da lì. Se ricompare, si toglie.
  try {
    const doppio = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Electron.lnk');
    if (fs.existsSync(doppio) && shell.readShortcutLink(doppio).target?.toLowerCase().startsWith(root.toLowerCase())) fs.unlinkSync(doppio);
  } catch (e) { console.error('collegamento doppio:', e.message); }
  return fs.existsSync(ico) ? ico : png;
}

module.exports = { setup, buildIco, AUMID: AUMID_PREDEFINITO };
