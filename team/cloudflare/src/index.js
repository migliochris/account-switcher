// Server Team su Cloudflare: un Worker controlla il codice squadra, un Durable Object per squadra tiene lo stato.
// Il codice non è salvato qui: nel segreto SQUADRE ci sono solo le sue impronte SHA-256 (separate da virgola).
import { DurableObject } from 'cloudflare:workers';
import R from '../../regole.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const impronta = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');

export default {
  async fetch(req, env) {
    const codice = /^Bearer (.+)$/.exec(req.headers.get('authorization') || '')?.[1];
    const ammesse = String(env.SQUADRE || '').split(',').map((x) => x.trim()).filter(Boolean);
    const h = codice ? await impronta(codice) : '';
    if (!h || !ammesse.includes(h)) return json({ errore: 'Codice squadra sbagliato' }, 401);
    if (req.method !== 'POST') return json({ errore: 'Solo POST' }, 405);
    const corpo = await req.text();
    if (corpo.length > 64000) return json({ errore: 'Troppo lungo' }, 413);
    try { return json(await env.SQUADRA.getByName(h).esegui(corpo)); }
    catch (e) { return json({ errore: 'Errore del server Team' }, 500); }
  },
};

export class Squadra extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => { const t = await ctx.storage.get('stato'); this.stato = t ? JSON.parse(t) : R.nuovo(); });
  }
  // Tutto in un passo solo, senza await in mezzo: due richieste insieme non possono prendere la stessa cosa.
  esegui(corpo) {
    try {
      const { risposta, salva } = R.esegui(this.stato, JSON.parse(corpo));
      if (salva) this.ctx.storage.put('stato', JSON.stringify(this.stato));
      return risposta;
    } catch (e) { return { errore: e.message }; }
  }
}
