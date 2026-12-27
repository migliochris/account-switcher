// Team: la parte dell'app. Impostazioni della squadra, quadro in diretta e attivazione del blocco in Claude Code e Codex.
// Il blocco vero e gli strumenti delle AI sono in team/agente.js, copiato in <dati>/team insieme a config.json.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { qualeGioco, ricorda } = require('../team/percorsi');

const NOSTRO = /[\\/]team[\\/]team\.(cmd|sh)"? gancio (claude|codex)/; // riconosce i ganci messi da questa app
const leggiJson = (f, vuoto) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return vuoto; } };
// Per i file di Claude e Codex: se esiste ma non si legge, ci si ferma invece di sovrascriverlo.
function leggiAltrui(f) { if (!fs.existsSync(f)) return {}; try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { throw new Error(`Non riesco a leggere ${f}: non l'ho toccato`); } }
function scrivi(f, t) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`; fs.writeFileSync(tmp, typeof t === 'string' ? t : JSON.stringify(t, null, 2)); fs.renameSync(tmp, f);
}

function leggiInvito(t) {
  const m = /team1\.([A-Za-z0-9_-]+)/.exec(String(t || '')); let d = null;
  if (m) { try { d = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')); } catch { /* sotto */ } }
  if (!d || typeof d.u !== 'string' || typeof d.c !== 'string' || d.c.length < 20) throw new Error('Invito non valido: copialo tutto, comincia con «team1.»');
  const u = new URL(d.u);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && u.hostname === '127.0.0.1')) throw new Error('Invito non valido: il server deve essere https');
  return { url: u.href.replace(/\/$/, ''), codice: d.c };
}
const faiInvito = (url, codice) => 'team1.' + Buffer.from(JSON.stringify({ u: url, c: codice })).toString('base64url');

function crea({ dati, sorgenti, home = os.homedir(), exe = (process.platform === 'linux' && process.env.APPIMAGE) || process.execPath, codex = null, osserva = require('./studio').osserva, avvisa = () => {}, cambiato = () => {} }) {
  const DIR = path.join(dati, 'team'), CONF = path.join(DIR, 'config.json'), WIN = process.platform === 'win32';
  const LANCIO = path.join(DIR, WIN ? 'team.cmd' : 'team.sh'), AGENTE = path.join(DIR, 'agente.js');
  const F = { claude: path.join(home, '.claude', 'settings.json'), claudeMcp: path.join(home, '.claude.json'), codex: path.join(home, '.codex', 'config.toml'), codexGanci: path.join(home, '.codex', 'hooks.json') };
  let quadro = null, errore = null, veloce = false, timer = null, inCorso = false, aperti = null;
  const config = () => leggiJson(CONF, {});
  const salva = (x) => { const c = { ...config(), ...x }; scrivi(CONF, c); return c; };
  const dentro = (c = config()) => !!(c.url && c.codice && c.persona);

  // File usati dai ganci: ricopiati a ogni avvio, così si aggiornano con l'app.
  // AppImage: process.execPath sta in una cartella temporanea che cambia a ogni avvio, quindi si usa il file .AppImage. Il suo avvio
  // può aggiungere --no-sandbox davanti a tutto (e come Node non parte): se lo trova già in fondo non lo aggiunge.
  function prepara() {
    fs.mkdirSync(DIR, { recursive: true });
    for (const f of ['agente.js', 'percorsi.js']) { const n = fs.readFileSync(path.join(sorgenti, f), 'utf8'); let v = null; try { v = fs.readFileSync(path.join(DIR, f), 'utf8'); } catch { /* primo */ } if (n !== v) scrivi(path.join(DIR, f), n); }
    const t = WIN ? `@echo off\r\n${/[^\x20-\x7e]/.test(exe) ? 'chcp 65001 >nul\r\n' : ''}set ELECTRON_RUN_AS_NODE=1\r\n"${exe}" "%~dp0agente.js" %*\r\n` : `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec "${exe}" "$(dirname "$0")/agente.js" "$@"${/\.AppImage$/i.test(exe) || exe === process.env.APPIMAGE ? ' --no-sandbox' : ''}\n`;
    let v = null; try { v = fs.readFileSync(LANCIO, 'utf8'); } catch { /* primo */ }
    if (t !== v) { scrivi(LANCIO, t); if (!WIN) fs.chmodSync(LANCIO, 0o755); }
  }

  async function chiedi(d, c = config()) {
    let r, j;
    try { r = await fetch(c.url, { method: 'POST', headers: { authorization: `Bearer ${c.codice}` }, body: JSON.stringify(d), signal: AbortSignal.timeout(9000) }); j = await r.json(); } catch { throw new Error('Il server Team non risponde'); }
    if (!r.ok || j.errore) throw new Error(j.errore || `Errore ${r.status} del server`);
    return j;
  }

  // ---------- giochi aperti in Studio, in diretta mentre la pagina è aperta ----------
  const occhio = osserva((l) => {
    const prima = JSON.stringify(aperti); aperti = l && l.map(qualeGioco);
    if (l?.length) { // li ricorda anche per il blocco: così un'AI già aperta viene controllata subito
      const f = path.join(DIR, 'studio.json'), v = leggiJson(f, {}), k = (x) => JSON.stringify(Object.entries(x).map(([id, s]) => [id, s.gioco])), era = k(v);
      ricorda(v, l); if (k(v) !== era) scrivi(f, v);
    }
    if (JSON.stringify(aperti) !== prima) cambiato();
  });

  // ---------- quadro in diretta ----------
  async function giro() {
    clearTimeout(timer); if (inCorso) return;
    inCorso = true;
    if (dentro()) {
      try {
        const c = config(); quadro = await chiedi({ azione: 'quadro' }, c); errore = null;
        if (JSON.stringify(quadro.giochi) !== JSON.stringify(c.giochi || {})) salva({ giochi: quadro.giochi });
        // Messaggi per le persone: un avviso ciascuno, anche a pagina chiusa.
        const ultimo = quadro.messaggi.at(-1)?.id || 0, visto = c.visto ?? ultimo;
        for (const m of quadro.messaggi) if (m.id > visto && m.tipo === 'decisione') avvisa(`${m.da} chiede una decisione`, m.testo.slice(0, 220));
        if (ultimo !== c.visto) salva({ visto: ultimo });
      } catch (e) { errore = e.message; }
    } else { quadro = null; errore = null; }
    inCorso = false; cambiato(); if (veloce) leggiFiducia();
    timer = setTimeout(giro, veloce ? 3500 : 30000);
  }

  // ---------- attivazione in Claude Code e Codex ----------
  // Codex su Windows passa il comando a PowerShell: un percorso tra virgolette vuole "&" davanti, se no il gancio fallisce e la
  // modifica passa. Claude Code può usare Git Bash o PowerShell a seconda del PC: con "args" non usa nessuna shell.
  const comandoCodex = `${WIN ? '& ' : ''}"${LANCIO.replace(/\\/g, '/')}" gancio codex`;
  const chiama = (chi) => ({ type: 'command', ...(chi === 'codex' ? { command: comandoCodex } : WIN ? { command: 'cmd.exe', args: ['/d', '/c', LANCIO, 'gancio', 'claude'] } : { command: LANCIO, args: ['gancio', 'claude'] }), timeout: 20 });
  const nostro = (x) => NOSTRO.test([x.command, ...(x.args || [])].join(' '));
  const MATCH = 'mcp__([Rr]oblox[\\w-]*|team)__.*';
  const ganci = (chi) => { const g = (m) => ({ ...(m ? { matcher: m } : {}), hooks: [chiama(chi)] }); return { PreToolUse: g(MATCH), PostToolUse: g(MATCH), Stop: g() }; };
  function togliGanci(h = {}) {
    const o = {};
    for (const [ev, l] of Object.entries(h)) {
      const r = (Array.isArray(l) ? l : []).map((g) => ({ ...g, hooks: (g.hooks || []).filter((x) => !nostro(x)) })).filter((g) => g.hooks.length);
      if (r.length) o[ev] = r;
    }
    return o;
  }
  const metti = (h, chi) => { const o = togliGanci(h); for (const [ev, g] of Object.entries(ganci(chi))) o[ev] = [...(o[ev] || []), g]; return o; };
  const copia = (f) => { if (fs.existsSync(f)) { fs.mkdirSync(path.join(DIR, 'copie'), { recursive: true }); fs.copyFileSync(f, path.join(DIR, 'copie', `${path.basename(f)}.${Date.now()}`)); } };
  const cambia = (f, fn) => { const prima = leggiAltrui(f), testo = JSON.stringify(prima), dopo = fn(JSON.parse(testo)); if (JSON.stringify(dopo) !== testo) { copia(f); scrivi(f, dopo); } };
  // config.toml di Codex: un blocco nostro tra due segni, il resto non si tocca.
  const INIZIO = '# >>> Team (Account Switcher)', FINE = '# <<< Team (Account Switcher)';
  const senzaBlocco = (t) => t.replace(new RegExp(`\\n*${INIZIO.replace(/[()]/g, '\\$&')}[\\s\\S]*?${FINE.replace(/[()]/g, '\\$&')}\\n?`, 'g'), '\n');
  const blocco = () => [INIZIO, '[mcp_servers.team]', `command = ${JSON.stringify(MCP.command)}`, `args = ${JSON.stringify(MCP.args)}`, 'tool_timeout_sec = 300', 'default_tools_approval_mode = "approve"', ...(WIN ? ['', '[mcp_servers.team.env]', 'ELECTRON_RUN_AS_NODE = "1"'] : []), FINE, ''].join('\n');
  function toml(fn) { let t = ''; try { t = fs.readFileSync(F.codex, 'utf8'); } catch { /* nuovo */ } const n = fn(t); if (n !== t) { copia(F.codex); scrivi(F.codex, n); } }

  // Strumenti Team (MCP): su Windows direttamente il programma, altrove il lancio qui sopra, che resta giusto dopo gli aggiornamenti.
  const MCP = WIN ? { command: exe, args: [AGENTE, 'mcp'], env: { ELECTRON_RUN_AS_NODE: '1' } } : { command: LANCIO, args: ['mcp'], env: {} };
  const nostroMcp = (x) => x?.args?.[0] === AGENTE || x?.command === LANCIO;
  const haClaude = () => fs.existsSync(path.join(home, '.claude')), haCodex = () => fs.existsSync(path.join(home, '.codex'));
  function attiva() {
    prepara();
    if (haClaude()) {
      cambia(F.claude, (s) => ({ ...s, hooks: metti(s.hooks, 'claude') }));
      cambia(F.claudeMcp, (s) => ({ ...s, mcpServers: { ...(s.mcpServers || {}), team: { type: 'stdio', ...MCP } } }));
    }
    if (haCodex()) {
      cambia(F.codexGanci, (s) => ({ ...s, hooks: metti(s.hooks, 'codex') }));
      toml((t) => { const s = senzaBlocco(t); if (/^\s*\[mcp_servers\.team\]/m.test(s)) throw new Error('In Codex c\'è già uno strumento chiamato «team»: non lo sovrascrivo'); return `${s.replace(/\s*$/, '')}\n\n${blocco()}`; });
    }
    salva({ attivo: true }); leggiFiducia(true);
  }
  function disattiva() {
    if (fs.existsSync(F.claude)) cambia(F.claude, (s) => { const h = togliGanci(s.hooks); const o = { ...s, hooks: h }; if (!Object.keys(h).length) delete o.hooks; return o; });
    if (fs.existsSync(F.claudeMcp)) cambia(F.claudeMcp, (s) => { if (nostroMcp(s.mcpServers?.team)) delete s.mcpServers.team; return s; });
    if (fs.existsSync(F.codexGanci)) cambia(F.codexGanci, (s) => ({ ...s, hooks: togliGanci(s.hooks) }));
    if (fs.existsSync(F.codex)) toml((t) => (t.includes(INIZIO) ? senzaBlocco(t) : t));
  }
  const installato = (f, chi) => { const h = leggiJson(f, {}).hooks || {}; return ['PreToolUse', 'PostToolUse', 'Stop'].every((ev) => (h[ev] || []).some((g) => (g.hooks || []).some((x) => JSON.stringify(x) === JSON.stringify(chiama(chi))))); };
  // Codex fa partire i ganci solo dopo che l'utente li ha autorizzati (Impostazioni → Hooks). Lo dice Codex stesso
  // (codex app-server, hooks/list: gratis, senza login); qui si legge soltanto.
  let fiducia = null, chiesta = 0;
  async function leggiFiducia(forza) {
    if (!codex || !installato(F.codexGanci, 'codex') || (!forza && Date.now() - chiesta < 20000)) return;
    chiesta = Date.now();
    try {
      const l = (await codex.ganci(path.dirname(F.codexGanci), home)).filter((h) => h.command === comandoCodex);
      const v = l.length >= 3 && l.every((h) => h.enabled && ['trusted', 'managed'].includes(h.trustStatus));
      if (v !== fiducia) { fiducia = v; cambiato(); }
    } catch { fiducia = null; }
  }

  // Prima quelli aperti in Studio adesso, poi quelli condivisi anche se chiusi.
  function giochi(c) {
    const m = new Map(), si = { ...c.giochi, ...c.locali };
    const visti = aperti || Object.values(leggiJson(path.join(DIR, 'studio.json'), {})).filter((s) => s.gioco).sort((a, b) => b.t - a.t).slice(0, 6);
    for (const s of visti) m.set(s.gioco || `? ${s.nome}`, { id: s.gioco, nome: s.nome || s.gioco || 'Gioco senza nome', aperto: !!aperti, locale: !!s.locale, condiviso: !!si[s.gioco] });
    for (const [id, nome] of Object.entries(si)) if (!m.has(id)) m.set(id, { id, nome, aperto: false, locale: !!c.locali?.[id], condiviso: true });
    return [...m.values()];
  }
  function stato() {
    const c = config();
    return {
      dentro: dentro(c), persona: c.persona || '', attivo: !!c.attivo, quadro, errore, giochi: giochi(c), studio: !!aperti,
      pc: { claude: haClaude() ? (installato(F.claude, 'claude') && !!leggiJson(F.claudeMcp, {}).mcpServers?.team ? 'ok' : 'no') : null, codex: haCodex() ? (installato(F.codexGanci, 'codex') ? (fiducia ? 'ok' : 'autorizza') : 'no') : null },
    };
  }
  async function entra({ invito, persona }) {
    const p = String(persona || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 30); if (!p) throw new Error('Scrivi il tuo nome');
    const x = leggiInvito(invito), q = await chiedi({ azione: 'quadro' }, x);
    if (q.agenti.some((a) => a.persona.toLowerCase() === p.toLowerCase()) && config().persona !== p) throw new Error(`Nella squadra c'è già qualcuno che si chiama ${p}: usa un nome diverso`);
    salva({ ...x, persona: p, giochi: q.giochi, visto: q.messaggi.at(-1)?.id || 0 }); await giro();
  }
  function esci() { disattiva(); fs.rmSync(CONF, { force: true }); quadro = null; giro(); }

  return {
    stato, giro, prepara, entra, esci, attiva, disattiva,
    visibile: (v) => { if (veloce === !!v) return; veloce = !!v; if (veloce) { occhio.accendi(); giro(); } else occhio.spegni(); },
    pausa: (p) => { salva({ attivo: !p }); cambiato(); },
    invito: () => { const c = config(); return dentro(c) ? faiInvito(c.url, c.codice) : null; },
    gioco: async (id, nome, condiviso) => {
      if (String(id).startsWith('pc-')) { const l = { ...config().locali }; if (condiviso) l[id] = String(nome).slice(0, 80); else delete l[id]; salva({ locali: l }); return cambiato(); } // file sul PC: non riguarda la squadra
      const r = await chiedi({ azione: 'gioco', id: String(id), nome, condiviso }); salva({ giochi: r.giochi }); await giro(); },
    sblocca: async (id) => { await chiedi({ azione: 'sblocca', id, persona: config().persona }); await giro(); },
    ferma: () => { clearTimeout(timer); occhio.spegni(); }, file: F,
  };
}
module.exports = { crea, leggiInvito, faiInvito };
