'use strict';
// Titoli e categorie delle chat della pagina Live.
// Codex non dà un titolo alle chat avviate da Claude (resta l'inizio del messaggio): li scrive un modello piccolo
// di Codex (gpt-6-luna, ragionamento basso), una volta sola per chat, a gruppi. Circa 14 mila token a gruppo.
// La chiamata è --ephemeral (non lascia chat nella cartella sessions, quindi non compare nella Live)
// e --ignore-user-config (niente MCP né impostazioni dell'utente). Usa il login dell'app Codex.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const MODELLO = 'gpt-6-luna';
const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['chat'],
  properties: { chat: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['n', 'titolo', 'categoria'],
    properties: { n: { type: 'string' }, titolo: { type: 'string' }, categoria: { type: 'string' } } } } },
};

function crea({ file, cartella, trovaExe, avvia, homeApp }) {
  file = path.resolve(file); cartella = path.resolve(cartella);
  let dati = {};
  try { dati = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { /* primo avvio */ }
  const salva = () => { try { fs.writeFileSync(file, JSON.stringify(dati, null, 1)); } catch { /* riprova al prossimo */ } };
  let inCorso = false, pausaFino = 0;

  const categorie = () => [...new Set(Object.values(dati).map((x) => x.categoria).filter(Boolean))];
  const di = (id) => dati[id] || null;

  // chats: [{ id, testo }] senza titolo. Ne titola al massimo 12 per volta.
  async function titola(chats) {
    const da = chats.filter((c) => c.id && c.testo && !dati[c.id]).slice(0, 12);
    if (!da.length || inCorso || Date.now() < pausaFino) return false;
    const x = await trovaExe(); if (!x) return false;
    inCorso = true;
    try {
      fs.mkdirSync(cartella, { recursive: true });
      const schema = path.join(cartella, 'schema.json'), uscita = path.join(cartella, 'risposta.json');
      fs.writeFileSync(schema, JSON.stringify(SCHEMA));
      try { fs.rmSync(uscita, { force: true }); } catch { /* niente */ }
      const cat = categorie();
      const prompt = [
        'Queste sono richieste mandate a Codex (da una persona o da un altro assistente come Claude).',
        'Per ognuna scrivi:',
        '- titolo: 3-6 parole in italiano che dicono di cosa parla, come il titolo di una chat (niente virgolette, niente punto finale, niente nomi di modelli o assistenti come "Astra", "Claude", "Codex");',
        '- categoria: 1-2 parole in italiano per l\'argomento (es. Prestazioni, Animazioni, Interfaccia, Grafica, Test).',
        'Chat sullo stesso argomento devono avere ESATTAMENTE la stessa categoria.',
        cat.length ? `Categorie già usate (riusale identiche quando l'argomento è lo stesso): ${cat.join(', ')}.` : '',
        'Rispondi solo con il JSON richiesto, usando come n il numero della chat.',
        '',
        ...da.map((c, i) => `### Chat ${i + 1}\n${c.testo}`),
      ].join('\n');
      // Prima con il modello piccolo e veloce; se l'account non lo ha, con quello predefinito di Codex.
      const prova = (modello) => new Promise((ok) => {
        const p = avvia(x, ['exec', '--ephemeral', '--ignore-user-config', '--skip-git-repo-check', '-s', 'read-only', ...(modello ? ['-m', modello] : []),
          '-c', 'model_reasoning_effort="low"', '--output-schema', schema, '-o', uscita, '-C', cartella, '-'],
        { env: { CODEX_HOME: homeApp }, cwd: cartella });
        const t = setTimeout(() => { try { p.kill(); } catch { /* già chiuso */ } }, 120000);
        p.on('error', () => { clearTimeout(t); ok(false); });
        p.on('close', (code) => { clearTimeout(t); ok(code === 0); });
        p.stdout.resume(); p.stderr.resume();
        p.stdin.end(Buffer.from(prompt, 'utf8'));
      });
      const r = (await prova(MODELLO)) || (await prova(null));
      let risposta = null;
      try { risposta = JSON.parse(fs.readFileSync(uscita, 'utf8')); } catch { /* niente risposta */ }
      if (!r || !Array.isArray(risposta?.chat)) { pausaFino = Date.now() + 10 * 60000; return false; } // limite o errore: riprova tra 10 min
      for (const v of risposta.chat) {
        const c = da[Number(String(v.n).replace(/\D/g, '')) - 1]; if (!c) continue;
        const pulisci = (s, n) => String(s || '').replace(/["«»“”]/g, '').replace(/\.$/, '').trim().slice(0, n);
        dati[c.id] = { titolo: pulisci(v.titolo, 60), categoria: pulisci(v.categoria, 24), t: Date.now() };
      }
      salva();
      return true;
    } finally { inCorso = false; }
  }
  return { di, titola, categorie };
}

module.exports = { crea };
