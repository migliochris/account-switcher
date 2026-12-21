'use strict';
// Galleria: tutte le immagini generate da Codex (Sol) in C:\Users\<utente>\.codex\generated_images\<chat>\*.png.
// Le miniature (360 px, JPEG) si fanno la prima volta che servono e restano su D: (dati\miniature), così la
// galleria si apre subito anche con migliaia di immagini. Si leggono solo file dentro quella cartella.
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const RADICE = path.join(os.homedir(), '.codex', 'generated_images');
const IMG = /\.(png|jpe?g|webp)$/i;

function crea({ cartellaMiniature }) {
  let cache = null, letto = 0;

  function elenco() {
    if (cache && Date.now() - letto < 4000) return cache;
    const out = [];
    let dirs = [];
    try { dirs = fs.readdirSync(RADICE, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch { /* nessuna immagine */ }
    for (const d of dirs) {
      const dir = path.join(RADICE, d.name);
      let nomi = []; try { nomi = fs.readdirSync(dir); } catch { continue; }
      for (const n of nomi) {
        if (!IMG.test(n)) continue;
        const p = path.join(dir, n);
        try { const st = fs.statSync(p); out.push({ p, t: st.mtimeMs, kb: Math.round(st.size / 1024), chat: d.name }); } catch { /* sparita */ }
      }
    }
    out.sort((a, b) => b.t - a.t);
    cache = out; letto = Date.now();
    return out;
  }

  const nota = (p) => { const k = path.resolve(String(p)); return IMG.test(k) && k.toLowerCase().startsWith(RADICE.toLowerCase() + path.sep); };

  function miniatura(p, nativeImage) {
    if (!nota(p)) return null;
    let st; try { st = fs.statSync(p); } catch { return null; }
    const h = crypto.createHash('sha1').update(`${path.resolve(p).toLowerCase()}|${st.mtimeMs}`).digest('hex').slice(0, 20);
    const f = path.join(cartellaMiniature, `${h}.jpg`);
    try { return 'data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64'); } catch { /* da fare */ }
    const img = nativeImage.createFromPath(p);
    if (img.isEmpty()) return null;
    const { width, height } = img.getSize();
    const lato = 360;
    const r = width > lato || height > lato ? img.resize(width >= height ? { width: lato, quality: 'good' } : { height: lato, quality: 'good' }) : img;
    const jpg = r.toJPEG(82);
    try { fs.mkdirSync(cartellaMiniature, { recursive: true }); fs.writeFileSync(f, jpg); } catch { /* resta solo in memoria */ }
    return 'data:image/jpeg;base64,' + jpg.toString('base64');
  }

  return { elenco, miniatura, nota, RADICE };
}

module.exports = { crea, RADICE };
