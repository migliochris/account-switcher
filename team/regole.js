// Team: le regole del server (chi ha prenotato cosa, code d'attesa, messaggi tra le AI).
// Funzioni pure su un oggetto "stato": le usano sia il server Cloudflare sia quello locale, e le prove.
// Qui non passa mai codice del gioco: solo nomi di script/oggetti, descrizioni dei lavori e messaggi.

const MIN = 60000;
const DURATA = 20 * MIN;          // una prenotazione scade se l'AI non dà segni di vita per questo tempo
const TIENI_MODIFICHE = 24 * 60 * MIN;
const MAX_MESSAGGI = 200, MAX_TESTO = 1500, MAX_RISORSE = 40;

const nuovo = () => ({ v: 1, seq: 0, agenti: {}, blocchi: [], coda: [], messaggi: [], modifiche: [], giochi: {} });
const testo = (t, max = MAX_TESTO) => String(t ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, max);
const chi = (a) => (a ? `${a.tipo} di ${a.persona}` : 'qualcuno');

// Una risorsa è { p: 'ServerScriptService.Server', ramo: false }. ramo = quell'oggetto e tutto quello che contiene.
function siToccano(a, b) {
  const x = a.p.toLowerCase(), y = b.p.toLowerCase();
  return x === y || (a.ramo && y.startsWith(x + '.')) || (b.ramo && x.startsWith(y + '.'));
}
const copre = (mio, r) => { const x = mio.p.toLowerCase(), y = r.p.toLowerCase(); return (x === y && (mio.ramo || !r.ramo)) || (mio.ramo && y.startsWith(x + '.')); };
const scrivi = (r) => r.p + (r.ramo ? '.*' : '');

function manda(s, ora, m) {
  const x = { id: ++s.seq, t: ora, tipo: 'messaggio', da: null, daNome: 'Team', a: null, gioco: null, risorsa: null, letto: false, ...m, testo: testo(m.testo) };
  s.messaggi.push(x);
  if (s.messaggi.length > MAX_MESSAGGI) s.messaggi.splice(0, s.messaggi.length - MAX_MESSAGGI);
  return x;
}

// Dà le risorse rimaste libere al primo della coda che le può prendere.
function servi(s, ora) {
  for (const q of [...s.coda]) {
    if (s.blocchi.some((b) => b.gioco === q.gioco && b.agente !== q.agente && siToccano(b, q))) continue;
    // Chi è arrivato prima in coda sulla stessa risorsa ha la precedenza.
    if (s.coda.some((k) => k !== q && k.n < q.n && k.gioco === q.gioco && k.agente !== q.agente && siToccano(k, q))) continue;
    s.coda.splice(s.coda.indexOf(q), 1);
    prendi(s, ora, q.agente, q.gioco, q, q.lavoro);
    manda(s, ora, { tipo: 'libero', a: q.agente, gioco: q.gioco, risorsa: scrivi(q), testo: `${scrivi(q)} si è liberato ed è ora prenotato per te. Rileggilo prima di modificarlo: può essere cambiato.` });
  }
}
function prendi(s, ora, agente, gioco, r, lavoro) {
  const mio = s.blocchi.find((b) => b.agente === agente && b.gioco === gioco && b.p.toLowerCase() === r.p.toLowerCase());
  if (mio) { mio.ramo = mio.ramo || !!r.ramo; if (lavoro) mio.lavoro = lavoro; return mio; }
  const b = { id: ++s.seq, gioco, p: r.p, ramo: !!r.ramo, agente, lavoro: lavoro || '', dal: ora };
  s.blocchi.push(b);
  return b;
}
function lascia(s, ora, agente, quali = () => true) {
  const via = s.blocchi.filter((b) => b.agente === agente && quali(b));
  s.blocchi = s.blocchi.filter((b) => !via.includes(b));
  return via;
}
// Le richieste passate a un'AI che smette senza farle tornano indietro a chi le aveva fatte.
function rimbalza(s, ora, agente, quali = () => true) {
  for (const m of s.messaggi) {
    if (m.tipo !== 'richiesta' || m.a !== agente || m.esito || !quali(m)) continue;
    m.esito = 'non fatta'; m.letto = true;
    manda(s, ora, { tipo: 'risposta', a: m.da, gioco: m.gioco, risorsa: m.risorsa, rif: m.id, testo: `${chi(s.agenti[agente])} ha finito SENZA fare la tua richiesta su ${m.risorsa}. Prenota tu e falla.` });
  }
}

function pulisci(s, ora) {
  let cambiato = false;
  for (const [id, a] of Object.entries(s.agenti)) {
    if (ora - a.visto <= DURATA) continue;
    const via = lascia(s, ora, id), n = s.coda.length;
    s.coda = s.coda.filter((q) => q.agente !== id);
    if (via.length || n !== s.coda.length) { rimbalza(s, ora, id); cambiato = true; }
    if (ora - a.visto > TIENI_MODIFICHE) { delete s.agenti[id]; cambiato = true; }
  }
  const m = s.modifiche.length;
  s.modifiche = s.modifiche.filter((x) => ora - x.t < TIENI_MODIFICHE).slice(-400);
  if (cambiato) servi(s, ora);
  return cambiato || m !== s.modifiche.length;
}

// Aspettando "vuole", l'agente chiuderebbe un cerchio (A aspetta B che aspetta A)?
function stallo(s, agente, gioco, r) {
  const visti = new Set(), da = s.blocchi.filter((b) => b.gioco === gioco && b.agente !== agente && siToccano(b, r)).map((b) => b.agente);
  while (da.length) {
    const x = da.pop();
    if (x === agente) return true;
    if (visti.has(x)) continue;
    visti.add(x);
    for (const q of s.coda.filter((k) => k.agente === x)) for (const b of s.blocchi) if (b.gioco === q.gioco && b.agente !== x && siToccano(b, q)) da.push(b.agente);
  }
  return false;
}

const vedi = (s, ora) => (b) => ({ id: b.id, gioco: b.gioco, risorsa: scrivi(b), agente: b.agente, chi: chi(s.agenti[b.agente]), lavoro: b.lavoro || s.agenti[b.agente]?.lavoro || 'non descritto', minuti: Math.round((ora - b.dal) / MIN) });
function posta(s, id) {
  const l = s.messaggi.filter((m) => m.a === id && !m.letto);
  l.forEach((m) => { m.letto = true; });
  return l.map((m) => ({ id: m.id, tipo: m.tipo, da: m.daNome, daId: m.da, testo: m.testo, risorsa: m.risorsa, rif: m.rif }));
}

// Cambiato da un altro mentre questa AI era già al lavoro: quello che ha letto può essere vecchio (si dice una volta sola).
function cambiati(s, ora, io, gioco, r) {
  const l = s.modifiche.filter((m) => m.gioco === gioco && m.agente !== io.id && m.t >= io.dal && !m.visti.includes(io.id) && siToccano(m, r));
  return l.map((m) => { m.visti.push(io.id); return { risorsa: scrivi(m), chi: m.chi, minuti: Math.round((ora - m.t) / MIN), riassunto: m.riassunto || '' }; });
}

function risorse(l) {
  if (!Array.isArray(l) || !l.length) throw new Error('Indica almeno uno script o un oggetto');
  if (l.length > MAX_RISORSE) throw new Error(`Al massimo ${MAX_RISORSE} risorse alla volta: prenota solo quello che ti serve`);
  return l.map((r) => { const p = testo(r?.p, 300); if (!p) throw new Error('Percorso vuoto'); return { p, ramo: !!r.ramo }; });
}

const AZIONI = {
  // Segno di vita: messaggi non letti e chi sta lavorando nello stesso gioco.
  ciao(s, d, ora, io) {
    return { altri: s.blocchi.filter((b) => b.agente !== io.id && (!d.gioco || b.gioco === d.gioco)).map(vedi(s, ora)), miei: s.blocchi.filter((b) => b.agente === io.id).map(vedi(s, ora)), messaggi: posta(s, io.id) };
  },
  prenota(s, d, ora, io) {
    const gioco = testo(d.gioco, 40), l = risorse(d.risorse), presi = [], occupati = [], rileggi = [];
    if (!gioco) throw new Error('Manca il gioco');
    if (d.lavoro) io.lavoro = testo(d.lavoro, 400);
    for (const r of l) {
      if (s.blocchi.some((b) => b.agente === io.id && b.gioco === gioco && copre(b, r))) { presi.push(scrivi(r)); }
      else {
        const altri = s.blocchi.filter((b) => b.agente !== io.id && b.gioco === gioco && siToccano(b, r));
        // Se qualcuno è già in coda, non lo si scavalca.
        const prima = altri.length ? [] : s.coda.filter((q) => q.agente !== io.id && q.gioco === gioco && siToccano(q, r));
        if (altri.length || prima.length) { occupati.push({ risorsa: scrivi(r), da: (altri.length ? altri : prima).map(vedi(s, ora)) }); continue; }
        prendi(s, ora, io.id, gioco, r, d.lavoro ? testo(d.lavoro, 400) : '');
        presi.push(scrivi(r));
      }
      rileggi.push(...cambiati(s, ora, io, gioco, r));
    }
    return { presi, occupati, rileggi, messaggi: posta(s, io.id) };
  },
  modificato(s, d, ora, io) {
    for (const r of risorse(d.risorse)) {
      s.modifiche = s.modifiche.filter((m) => !(m.gioco === d.gioco && m.agente === io.id && m.p.toLowerCase() === r.p.toLowerCase()));
      s.modifiche.push({ gioco: testo(d.gioco, 40), p: r.p, ramo: r.ramo, agente: io.id, chi: chi(io), t: ora, visti: [], riassunto: '' });
    }
    return { messaggi: posta(s, io.id) };
  },
  libera(s, d, ora, io) {
    const l = d.risorse?.length ? risorse(d.risorse) : null;
    const quali = (b) => !l || l.some((r) => r.p.toLowerCase() === b.p.toLowerCase());
    const via = lascia(s, ora, io.id, quali);
    s.coda = s.coda.filter((q) => !(q.agente === io.id && (!l || l.some((r) => r.p.toLowerCase() === q.p.toLowerCase()))));
    const rias = testo(d.riassunto, 400);
    if (rias) for (const m of s.modifiche) if (m.agente === io.id && via.some((b) => b.gioco === m.gioco && siToccano(b, m))) m.riassunto = rias;
    rimbalza(s, ora, io.id, (m) => via.some((b) => b.gioco === m.gioco && siToccano(b, { p: m.risorsa.replace(/\.\*$/, ''), ramo: /\.\*$/.test(m.risorsa) })));
    servi(s, ora);
    return { liberati: via.map(scrivi), messaggi: posta(s, io.id) };
  },
  // Un giro di attesa. Senza risorsa: aspetta solo messaggi.
  aspetta(s, d, ora, io) {
    if (d.risorsa) {
      const r = risorse([d.risorsa])[0], gioco = testo(d.gioco, 40);
      if (s.blocchi.some((b) => b.agente === io.id && b.gioco === gioco && copre(b, r))) return { tuo: true, risorsa: scrivi(r), rileggi: cambiati(s, ora, io, gioco, r), messaggi: posta(s, io.id) };
      let q = s.coda.find((k) => k.agente === io.id && k.gioco === gioco && k.p.toLowerCase() === r.p.toLowerCase());
      if (!q) {
        if (stallo(s, io.id, gioco, r)) return { stallo: true, risorsa: scrivi(r), da: s.blocchi.filter((b) => b.gioco === gioco && b.agente !== io.id && siToccano(b, r)).map(vedi(s, ora)), miei: s.blocchi.filter((b) => b.agente === io.id).map(scrivi), messaggi: posta(s, io.id) };
        q = { n: ++s.seq, agente: io.id, gioco, p: r.p, ramo: r.ramo, lavoro: io.lavoro || '', dal: ora };
        s.coda.push(q);
        for (const b of s.blocchi.filter((x) => x.gioco === gioco && x.agente !== io.id && siToccano(x, r))) manda(s, ora, { tipo: 'attesa', a: b.agente, da: io.id, daNome: chi(io), gioco, risorsa: scrivi(b), testo: `Sto aspettando ${scrivi(b)} per: ${io.lavoro || 'un lavoro non descritto'}. Appena non ti serve più, liberalo.` });
        servi(s, ora);
        if (!s.coda.includes(q)) return { tuo: true, risorsa: scrivi(r), rileggi: cambiati(s, ora, io, gioco, r), messaggi: posta(s, io.id) };
      }
      return { attendi: true, risorsa: scrivi(r), da: s.blocchi.filter((b) => b.gioco === gioco && b.agente !== io.id && siToccano(b, r)).map(vedi(s, ora)), messaggi: posta(s, io.id) };
    }
    return { attendi: true, messaggi: posta(s, io.id) };
  },
  messaggio(s, d, ora, io) {
    const t = testo(d.testo); if (!t) throw new Error('Messaggio vuoto');
    if (d.a === 'persone') { manda(s, ora, { tipo: 'decisione', a: 'persone', da: io.id, daNome: chi(io), gioco: d.gioco || null, testo: t }); return { mandato: true }; }
    const x = s.agenti[d.a];
    if (!x || x.id === io.id) throw new Error('Destinatario sconosciuto: usa l\'id che vedi in "stato", oppure "persone" per i due utenti');
    manda(s, ora, { a: x.id, da: io.id, daNome: chi(io), gioco: d.gioco || null, testo: t });
    return { mandato: true, messaggi: posta(s, io.id) };
  },
  passa(s, d, ora, io) {
    const r = risorse([d.risorsa])[0], gioco = testo(d.gioco, 40), t = testo(d.richiesta);
    if (!t) throw new Error('Descrivi la modifica da fare');
    const b = s.blocchi.find((x) => x.gioco === gioco && x.agente !== io.id && siToccano(x, r));
    if (!b) return { libero: true, messaggi: posta(s, io.id) };
    const m = manda(s, ora, { tipo: 'richiesta', a: b.agente, da: io.id, daNome: chi(io), gioco, risorsa: scrivi(r), testo: t });
    return { mandata: m.id, a: chi(s.agenti[b.agente]), messaggi: posta(s, io.id) };
  },
  rispondi(s, d, ora, io) {
    const m = s.messaggi.find((x) => x.id === Number(d.id) && x.tipo === 'richiesta' && x.a === io.id);
    if (!m) throw new Error('Richiesta non trovata');
    if (!['accettata', 'fatta', 'rifiutata'].includes(d.esito)) throw new Error('Esito: accettata, fatta o rifiutata');
    if (d.esito !== 'accettata') m.esito = d.esito;
    manda(s, ora, { tipo: 'risposta', a: m.da, da: io.id, daNome: chi(io), gioco: m.gioco, risorsa: m.risorsa, rif: m.id, testo: `Richiesta su ${m.risorsa}: ${d.esito.toUpperCase()}. ${testo(d.testo, 1000)}` });
    return { mandato: true, messaggi: posta(s, io.id) };
  },
  // L'AI sta per finire il turno. Se ha posta o cose in sospeso glielo si dice una volta; poi si libera tutto.
  fine(s, d, ora, io) {
    const messaggi = posta(s, io.id), aperte = s.messaggi.filter((m) => m.tipo === 'richiesta' && m.a === io.id && !m.esito).map((m) => ({ id: m.id, da: m.daNome, risorsa: m.risorsa, testo: m.testo }));
    const attese = s.coda.filter((q) => q.agente === io.id).map(scrivi);
    if (!d.ancora && (messaggi.length || aperte.length || attese.length)) return { continua: true, messaggi, aperte, attese };
    const via = lascia(s, ora, io.id);
    s.coda = s.coda.filter((q) => q.agente !== io.id);
    rimbalza(s, ora, io.id);
    io.lavoro = '';
    servi(s, ora);
    return { liberati: via.map(scrivi) };
  },
};

// Azioni della pagina Team (le persone).
const PERSONE = {
  quadro(s, d, ora) {
    return {
      ora, giochi: s.giochi, blocchi: s.blocchi.map(vedi(s, ora)), coda: s.coda.map((q) => ({ gioco: q.gioco, risorsa: scrivi(q), agente: q.agente, chi: chi(s.agenti[q.agente]), lavoro: q.lavoro, dal: q.dal })),
      agenti: Object.values(s.agenti).filter((a) => ora - a.visto < DURATA).map((a) => ({ id: a.id, persona: a.persona, tipo: a.tipo, lavoro: a.lavoro || '', visto: a.visto })),
      messaggi: s.messaggi.slice(-120).map((m) => ({ id: m.id, t: m.t, tipo: m.tipo, da: m.daNome, daId: m.da, a: m.a === 'persone' ? 'voi due' : chi(s.agenti[m.a]), testo: m.testo, risorsa: m.risorsa, gioco: m.gioco, esito: m.esito || null })),
      modifiche: s.modifiche.slice(-40).map((m) => ({ gioco: m.gioco, risorsa: scrivi(m), chi: m.chi, t: m.t, riassunto: m.riassunto })),
    };
  },
  gioco(s, d) {
    const id = testo(d.id, 40); if (!/^\d+$/.test(id)) throw new Error('Il gioco deve essere salvato su Roblox (serve il suo numero)');
    if (d.condiviso) s.giochi[id] = testo(d.nome, 80) || id; else delete s.giochi[id];
    return { giochi: s.giochi };
  },
  sblocca(s, d, ora) {
    const b = s.blocchi.find((x) => x.id === Number(d.id)); if (!b) return { ok: false };
    lascia(s, ora, b.agente, (x) => x === b);
    manda(s, ora, { a: b.agente, gioco: b.gioco, risorsa: scrivi(b), testo: `${testo(d.persona, 40) || 'Una persona'} ha tolto a mano la tua prenotazione su ${scrivi(b)}. Se ti serve ancora, prenotalo di nuovo.` });
    servi(s, ora);
    return { ok: true };
  },
};

// Unico ingresso. Ritorna { risposta, salva }: salva = lo stato è cambiato e va scritto.
function esegui(s, d, ora = Date.now()) {
  const pulito = pulisci(s, ora), az = String(d?.azione || '');
  if (Object.hasOwn(PERSONE, az)) return { risposta: PERSONE[az](s, d, ora), salva: pulito || az !== 'quadro' };
  if (!Object.hasOwn(AZIONI, az)) throw new Error('Azione sconosciuta');
  const id = String(d.agente?.id || ''); if (!/^[a-z0-9][\w-]{0,59}$/i.test(id)) throw new Error('Manca l\'agente');
  const io = s.agenti[id] || (s.agenti[id] = { id, dal: ora, lavoro: '' });
  io.persona = testo(d.agente.persona, 40) || 'Anonimo'; io.tipo = testo(d.agente.tipo, 30) || 'AI'; io.visto = ora;
  return { risposta: AZIONI[az](s, d, ora, io), salva: true };
}

module.exports = { nuovo, esegui, siToccano, DURATA };
