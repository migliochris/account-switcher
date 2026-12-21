// Pagina «Live»: le chat tra Claude e Codex (Astra/Sol) lette dai file che Codex salva da solo sul PC
// (C:\Users\<utente>\.codex\sessions\AAAA\MM\GG\rollout-*.jsonl). Solo lettura: niente rete, nessun utilizzo.
// I file possono essere enormi (le immagini generate ci finiscono dentro in base64): si leggono a blocchi,
// si saltano le righe che non servono e, per una chat aperta, si leggono solo i byte nuovi.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { fileURLToPath } = require('url');

const SESS = path.join(os.homedir(), '.codex', 'sessions');
const GIORNI = 4; // chat degli ultimi giorni mostrate nell'elenco
const MAX_APRI = 40 * 1024 * 1024; // di una chat aperta si leggono al massimo gli ultimi 40 MB
const TIPI_EVENTO = new Set(['item_completed', 'task_started', 'task_complete', 'thread_settings_applied', 'token_count', 'error', 'stream_error', 'turn_aborted', 'warning']);
const IMG = /\.(png|jpe?g|webp|gif)$/i;

// Legge le righe complete da `da` in poi; passa a onRiga solo quelle che interessano (decide dai primi 400 byte).
// Ritorna l'offset subito dopo l'ultima riga completa. onRiga può ritornare false per fermarsi.
async function scorri(file, da, onRiga, { allinea = false, max = Infinity, filtro = interessa } = {}) {
  const fh = await fs.promises.open(file, 'r');
  try {
    const { size } = await fh.stat();
    const buf = Buffer.allocUnsafe(1 << 20);
    let pos = da, fine = da, parti = [], lung = 0, salta = allinea && da > 0, deciso = salta;
    while (pos < size && pos - da < max) {
      const { bytesRead } = await fh.read(buf, 0, Math.min(buf.length, size - pos), pos);
      if (!bytesRead) break;
      const b = buf.subarray(0, bytesRead);
      let i = 0;
      while (i < bytesRead) {
        const nl = b.indexOf(10, i), stop = nl === -1 ? bytesRead : nl;
        if (!salta) {
          parti.push(Buffer.from(b.subarray(i, stop))); lung += stop - i;
          if (!deciso && (lung >= 400 || nl !== -1)) {
            deciso = true;
            if (!filtro(Buffer.concat(parti).subarray(0, 400).toString('utf8'))) { salta = true; parti = []; lung = 0; }
          }
        }
        if (nl === -1) break;
        const riga = !salta && parti.length ? Buffer.concat(parti).toString('utf8') : null;
        parti = []; lung = 0; salta = false; deciso = false;
        fine = pos + nl + 1; i = nl + 1;
        if (riga && onRiga(riga) === false) return fine;
      }
      pos += bytesRead;
    }
    return fine;
  } finally { await fh.close(); }
}
function interessa(testa) {
  if (testa.includes('"type":"session_meta"') || testa.includes('"type":"turn_context"')) return true;
  const m = /"type":"event_msg","payload":\{"type":"([a-z_]+)"/.exec(testa);
  return !!m && TIPI_EVENTO.has(m[1]);
}
function leggiJson(riga) {
  // via le immagini in base64 prima di leggere la riga: possono essere diversi MB
  if (riga.length > 50000) riga = riga.replace(/"(result|data|image_url|url|content)":"(data:[^"]{200,}|[A-Za-z0-9+/=]{2000,})"/g, '"$1":""');
  try { return JSON.parse(riga); } catch { return null; }
}

const corto = (t, n) => { t = String(t ?? ''); return t.length > n ? t.slice(0, n) + '…' : t; };
const coda = (t, n) => { t = String(t ?? ''); return t.length > n ? '…' + t.slice(-n) : t; };
const nomeModello = (m) => {
  const x = /gpt-(\d+(?:\.\d+)?)-([a-z]+)/i.exec(m || '');
  return x ? `${x[2][0].toUpperCase()}${x[2].slice(1)} ${x[1]}` : (m || 'Codex');
};
const percorsoDa = (p) => { try { return String(p).startsWith('file:') ? fileURLToPath(p) : String(p); } catch { return String(p); } };

// Un elemento della chat -> una voce per la pagina (testo già accorciato dove serve).
function voce(it, t) {
  switch (it.type) {
    case 'UserMessage': {
      const c = it.content || [];
      return { tipo: 'claude', t, testo: c.filter((x) => x.type === 'text').map((x) => x.text).join('\n').trim(), immagini: c.filter((x) => x.type === 'local_image' && x.path).map((x) => x.path) };
    }
    case 'AgentMessage':
      return { tipo: 'astra', t, fase: it.phase === 'commentary' ? 'commento' : 'risposta', testo: (it.content || []).map((x) => x.text || '').join('').trim() };
    case 'CommandExecution': {
      const cmd = it.parsed_cmd?.[0]?.cmd || (Array.isArray(it.command) ? it.command[it.command.length - 1] : it.command);
      const pc = it.parsed_cmd?.[0] || {};
      return { tipo: 'cmd', t, cmd: corto(cmd, 1500), azione: pc.type || null, nome: pc.name || null, dove: pc.path || null, cerca: pc.query || null, uscita: coda(it.aggregated_output, 2500), codice: it.exit_code, ok: it.status !== 'failed' && (it.exit_code == null || Number(it.exit_code) === 0), secondi: it.duration?.secs };
    }
    case 'FileChange':
      return { tipo: 'file', t, ok: it.status !== 'failed', file: Object.entries(it.changes || {}).slice(0, 30).map(([p, c]) => ({ p, k: c?.type || 'update' })) };
    case 'McpToolCall': {
      let r = it.result; try { if (typeof r === 'object') r = (r.content || []).map((c) => c.text || (c.type === 'image' ? '[immagine]' : '')).join('\n'); } catch { r = ''; }
      return { tipo: 'tool', t, server: it.server, nome: it.tool, args: corto(typeof it.arguments === 'string' ? it.arguments : JSON.stringify(it.arguments ?? ''), 1200), uscita: corto(r || it.error?.message || '', 2000), ok: it.status !== 'failed' };
    }
    case 'Extension':
      if (it.kind === 'image_gen.generation') return { tipo: 'img', t, prompt: corto(it.revisedPrompt, 1200), percorso: it.savedPath || null, ok: it.status === 'completed', errore: it.failure || null };
      if (it.kind === 'web.search') return { tipo: 'web', t, query: corto(it.query || it.action?.query, 300) };
      return { tipo: 'altro', t, nome: it.kind || 'Estensione' };
    case 'ImageView': return { tipo: 'vede', t, percorso: percorsoDa(it.path) };
    case 'Reasoning': return { tipo: 'pensa', t };
    case 'ContextCompaction': return { tipo: 'riassunto', t };
    default: return { tipo: 'altro', t, nome: it.type };
  }
}

function crea() {
  const teste = new Map(); // file -> { id, inizio, cwd, utente, modello, titolo, completa }
  const file = new Map(); // id chat -> percorso del file
  const immaginiNote = new Set(); // solo queste immagini si possono mostrare

  // Prima parte del file: chi l'ha avviata, modello e primo messaggio di Claude (il titolo).
  async function testa(f) {
    const v = teste.get(f);
    if (v?.completa) return v;
    const h = { id: null, origine: null, inizio: null, cwd: null, utente: null, modello: null, titolo: null };
    await scorri(f, 0, (r) => {
      const o = leggiJson(r); if (!o) return;
      const p = o.payload || {};
      if (o.type === 'session_meta') { h.id = p.id || p.session_id; h.origine = p.originator; h.inizio = Date.parse(p.timestamp || o.timestamp); h.cwd = p.cwd; h.utente = p.creator_user_id; if (h.origine !== 'codex_exec') return false; }
      if (p.type === 'thread_settings_applied' && !h.modello) h.modello = p.thread_settings?.model;
      if (o.type === 'turn_context' && !h.modello) h.modello = p.model;
      if (p.type === 'item_completed' && p.item?.type === 'UserMessage') {
        const testo = (p.item.content || []).filter((x) => x.type === 'text').map((x) => x.text).join('\n');
        const riga = testo.split(/\r?\n/).map((s) => s.replace(/^[#>*\-\s]+/, '').trim()).find((s) => s.length > 2);
        h.titolo = corto(riga || 'Chat', 90);
        h.testo = corto(testo.replace(/\s+/g, ' '), 1400);
        return false;
      }
    }, { max: 24 * 1024 * 1024 });
    h.completa = !!(h.titolo || h.origine !== 'codex_exec');
    teste.set(f, h);
    if (h.id) file.set(h.id, f);
    return h;
  }

  // Ultima parte: sta lavorando? token usati, modello attuale.
  const code = new Map(); // file -> { size, lavora, token, modello, fine }
  async function codaFile(f, size) {
    const c = code.get(f);
    if (c && c.size === size) return c;
    const r = { size, lavora: false, token: null, modello: null, fine: null };
    await scorri(f, Math.max(0, size - 768 * 1024), (riga) => {
      const o = leggiJson(riga); const p = o?.payload || {};
      if (p.type === 'task_started') r.lavora = true;
      if (p.type === 'task_complete' || p.type === 'turn_aborted') { r.lavora = false; r.fine = Date.parse(o.timestamp); }
      if (p.type === 'token_count' && p.info?.total_token_usage) r.token = p.info.total_token_usage.total_tokens;
      if (p.type === 'thread_settings_applied') r.modello = p.thread_settings?.model;
    }, { allinea: true });
    code.set(f, r);
    return r;
  }

  async function elenco(nomeAccount) {
    const cartelle = [];
    for (let g = 0; g < GIORNI; g++) {
      const d = new Date(Date.now() - g * 86400000);
      cartelle.push(path.join(SESS, String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')));
    }
    const tutti = [];
    for (const c of cartelle) {
      let nomi = []; try { nomi = fs.readdirSync(c); } catch { continue; }
      for (const n of nomi) {
        if (!/^rollout-.*\.jsonl$/.test(n)) continue;
        try { const st = fs.statSync(path.join(c, n)); tutti.push({ f: path.join(c, n), mtime: st.mtimeMs, size: st.size }); } catch { /* sparito */ }
      }
    }
    tutti.sort((a, b) => b.mtime - a.mtime);
    const out = [];
    for (const x of tutti) {
      if (out.length >= 30) break;
      const h = await testa(x.f).catch(() => null);
      if (!h || h.origine !== 'codex_exec' || !h.id) continue;
      const c = await codaFile(x.f, x.size).catch(() => ({}));
      const vivo = Date.now() - x.mtime < 15 * 60000;
      out.push({ id: h.id, titolo: h.titolo || 'Chat', testo: h.testo || '', modello: nomeModello(c.modello || h.modello), cartella: h.cwd, inizio: h.inizio, ultimo: x.mtime, lavora: !!c.lavora && vivo, token: c.token, account: nomeAccount?.(h.utente) || null });
    }
    return out;
  }

  // Apre una chat: voci dall'inizio (o dagli ultimi 40 MB) e l'offset da cui continuare.
  async function leggi(id, da) {
    let f = file.get(id);
    if (!f) { await elenco(); f = file.get(id); }
    if (!f) throw new Error('Chat non trovata');
    const size = fs.statSync(f).size;
    const prima = da == null;
    const inizio = prima ? Math.max(0, size - MAX_APRI) : da;
    const voci = [];
    let modello = null, token = null, lavora = null;
    const fine = await scorri(f, inizio, (r) => {
      const o = leggiJson(r); if (!o) return;
      const p = o.payload || {}, t = Date.parse(o.timestamp);
      if (p.type === 'item_completed' && p.item) {
        const v = voce(p.item, t);
        for (const k of [v.percorso, ...(v.immagini || [])]) if (k && IMG.test(k)) immaginiNote.add(path.resolve(k).toLowerCase());
        voci.push(v);
      } else if (p.type === 'task_started') { voci.push({ tipo: 'inizio', t }); lavora = true; }
      else if (p.type === 'task_complete') { voci.push({ tipo: 'fine', t, secondi: p.completed_at && p.started_at ? p.completed_at - p.started_at : null }); lavora = false; }
      else if (p.type === 'turn_aborted') { voci.push({ tipo: 'fine', t, fermato: true }); lavora = false; }
      else if (/error|warning/.test(p.type || '')) voci.push({ tipo: 'errore', t, testo: corto(p.message || p.error || p.type, 600) });
      else if (p.type === 'token_count' && p.info?.total_token_usage) token = p.info.total_token_usage.total_tokens;
      else if (p.type === 'thread_settings_applied') modello = p.thread_settings?.model;
      else if (o.type === 'turn_context' && p.model) modello = modello || p.model;
    }, { allinea: prima && inizio > 0 });
    return { id, voci, offset: fine, troncato: prima && inizio > 0, modello: modello ? nomeModello(modello) : null, token, lavora };
  }

  // Anteprima di un'immagine della chat (solo immagini comparse nelle chat lette).
  const anteprime = new Map();
  function immagine(p, nativeImage, lato = 720, permessa = false) {
    const k = path.resolve(String(p)).toLowerCase();
    if (!IMG.test(k) || (!immaginiNote.has(k) && !permessa)) return null;
    let st; try { st = fs.statSync(p); } catch { return null; }
    const chiave = `${k}|${st.mtimeMs}|${lato}`;
    if (anteprime.has(chiave)) return anteprime.get(chiave);
    const img = nativeImage.createFromPath(p);
    if (img.isEmpty()) return null;
    const { width, height } = img.getSize();
    const r = width > lato || height > lato ? img.resize(width >= height ? { width: lato, quality: 'good' } : { height: lato, quality: 'good' }) : img;
    const out = { url: r.toDataURL(), w: width, h: height };
    if (anteprime.size > 120) anteprime.delete(anteprime.keys().next().value);
    anteprime.set(chiave, out);
    return out;
  }
  const immagineNota = (p) => IMG.test(String(p)) && immaginiNote.has(path.resolve(String(p)).toLowerCase());

  // Riepilogo di oggi su tutte le chat di Claude con Codex: compiti, immagini generate, tempo di lavoro.
  // Si leggono solo le prime righe di ogni evento (le immagini dentro i file non si caricano) e solo i byte nuovi.
  const conti = new Map(); // file -> { offset, giorno, compiti, immagini, secondi, inizi:Set }
  async function oggi() {
    const d = new Date(), giorno = d.toDateString();
    const cartella = path.join(SESS, String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'));
    let nomi = []; try { nomi = fs.readdirSync(cartella); } catch { /* nessuna chat oggi */ }
    const tot = { compiti: 0, immagini: 0, secondi: 0, chat: 0, lavora: 0 };
    for (const n of nomi) {
      if (!/^rollout-.*\.jsonl$/.test(n)) continue;
      const f = path.join(cartella, n);
      const h = await testa(f).catch(() => null);
      if (!h || h.origine !== 'codex_exec') continue;
      let c = conti.get(f);
      if (!c || c.giorno !== giorno) { c = { offset: 0, giorno, compiti: 0, immagini: 0, secondi: 0, aperto: null }; conti.set(f, c); }
      c.offset = await scorri(f, c.offset, (r) => {
        const o = leggiJson(r); const p = o?.payload || {};
        const t = Date.parse(o?.timestamp);
        if (new Date(t).toDateString() !== giorno) return;
        if (p.type === 'task_started') { c.compiti++; c.aperto = t; }
        else if (p.type === 'task_complete' || p.type === 'turn_aborted') { if (c.aperto) c.secondi += (t - c.aperto) / 1000; c.aperto = null; }
        else if (p.type === 'item_completed') c.immagini++;
      }, { filtro: (testa) => /"payload":\{"type":"(task_started|task_complete|turn_aborted)"/.test(testa) || (testa.includes('"item_completed"') && testa.includes('"kind":"image_gen.generation"')) });
      tot.compiti += c.compiti; tot.immagini += c.immagini; tot.chat++;
      // Un compito senza fine conta come in corso solo se il file si è mosso negli ultimi 15 minuti; altrimenti finisce lì.
      let mt = Date.now(); try { mt = fs.statSync(f).mtimeMs; } catch { /* niente */ }
      const vivo = Date.now() - mt < 15 * 60000;
      tot.secondi += c.secondi + (c.aperto ? Math.max(0, ((vivo ? Date.now() : mt) - c.aperto) / 1000) : 0);
      if (c.aperto && vivo) tot.lavora++;
    }
    return tot;
  }

  return { elenco, leggi, immagine, immagineNota, oggi };
}

module.exports = { crea, SESS };
