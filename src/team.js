// Pagina Team: chi sta lavorando su cosa nel gioco condiviso e la chat tra le AI. I dati arrivano da lib/team.js.
window.TEAM = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let T = null, visibile = false, firma = '', firmaChat = '', occupato = false;
  const box = () => $('#team');
  const ora = (t) => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  const corto = (r) => { const ramo = /\.\*$/.test(r), p = r.replace(/\.\*$/, '').split('.'); return `<b>${esc(p.pop())}</b>${ramo ? '<em>e tutto il contenuto</em>' : ''}<small>${esc(p.join(' › '))}</small>`; };
  const claude = (nome) => /^Claude/.test(nome || '');
  const faccia = (nome) => `<span class="t-faccia${claude(nome) ? ' cl' : ''}">${logo(claude(nome) ? 'claude' : 'chatgpt', { metallo: false })}</span>`;
  const mio = (nome) => T && nome?.endsWith(` di ${T.persona}`);

  async function fai(fn, bene) {
    if (occupato) return; occupato = true; box().classList.add('t-lavora');
    try { await fn(); if (bene) toast(bene); } catch (e) { toast(pulisciErrore(e), true); }
    occupato = false; box().classList.remove('t-lavora'); T = await window.api.teamStato(); disegna(true);
  }

  // ---------- prima volta ----------
  const ingresso = () => `<form class="t-entra" id="t-entra" autocomplete="off">
      <div class="t-duo">${faccia('Claude')}<i></i>${faccia('Astra')}</div>
      <h1>Lavorate in due, senza pestarvi i piedi</h1>
      <p>Le vostre AI prenotano gli script prima di toccarli. Se uno è occupato si mettono d'accordo da sole, e qui vedi cosa si dicono.</p>
      <label class="campo"><span class="etichetta">Il tuo nome</span><input id="t-nome" maxlength="30" placeholder="Come ti vede il tuo amico"></label>
      <label class="campo"><span class="etichetta">Invito della squadra</span><input id="t-invito" placeholder="team1.…" spellcheck="false"></label>
      <button class="btn nero" type="submit">Entra nella squadra</button></form>`;

  // ---------- colonna a sinistra ----------
  function persone(q) {
    const l = q.agenti.map((a) => ({ ...a, nome: `${a.tipo} di ${a.persona}`, blocchi: q.blocchi.filter((b) => b.agente === a.id), coda: q.coda.filter((c) => c.agente === a.id) })).filter((a) => a.blocchi.length || a.coda.length || a.lavoro);
    if (!l.length) return '<div class="t-vuoto"><b>Nessuna AI al lavoro</b>Appena una inizia a modificare un gioco condiviso la vedi qui.</div>';
    return l.map((a) => `<div class="t-ai${mio(a.nome) ? ' mia' : ''}">${faccia(a.nome)}<div class="t-ai-txt"><b>${esc(a.nome)}</b><small>${esc(a.lavoro || a.blocchi[0]?.lavoro || 'Al lavoro')}</small></div>
      ${a.blocchi.map((b) => `<div class="t-cosa" title="${esc(b.risorsa)}"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg><span>${corto(b.risorsa)}</span><i>${b.minuti < 1 ? 'ora' : `${b.minuti} min`}</i><button data-sblocca="${b.id}" title="Togli questa prenotazione">Sblocca</button></div>`).join('')}
      ${a.coda.map((c) => `<div class="t-cosa attesa" title="${esc(c.risorsa)}"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/></svg><span>${corto(c.risorsa)}</span><i>in attesa</i></div>`).join('')}</div>`).join('');
  }
  const STATI = { ok: ['ok', 'Protetto'], no: ['no', 'Da attivare'], autorizza: ['att', 'Da autorizzare'] };
  function questoPc() {
    const p = T.pc, r = (n, s) => (s ? `<div class="t-riga"><span>${n}</span><i class="t-st ${STATI[s][0]}">${STATI[s][1]}</i></div>` : '');
    const manca = p.claude === 'no' || p.codex === 'no';
    return `<h4>Questo PC</h4>${r('Claude', p.claude)}${r('Codex', p.codex)}
      ${manca ? '<button class="btn nero t-largo" data-t="attiva">Attiva la protezione</button><p class="t-nota">Aggiunge il controllo Team alle impostazioni di Claude Code e Codex, tenendo una copia di quelle di prima.</p>' : ''}
      ${p.codex === 'autorizza' ? '<p class="t-nota forte">In Codex apri <b>Impostazioni → Hooks</b> e autorizza i tre controlli di Team. Finché non lo fai, Astra non viene fermata.</p>' : ''}
      ${!manca ? `<button class="t-riga t-int" data-t="pausa" role="switch" aria-checked="${T.attivo}"><span>Protezione</span><i class="t-sw${T.attivo ? ' on' : ''}"></i></button>${T.attivo ? '' : '<p class="t-nota forte">In pausa: le tue AI modificano senza controllare le altre.</p>'}` : ''}`;
  }
  const giochi = () => {
    const r = (g) => { const sotto = [g.aperto ? 'Aperto in Studio' : T.studio ? 'Chiuso' : '', !g.id ? 'salvalo per attivarlo' : g.locale ? 'non pubblicato' : ''].filter(Boolean).join(' · ');
      return `<button class="t-riga t-int t-gioco" ${g.id ? `data-gioco="${esc(g.id)}"` : 'disabled'} role="switch" aria-checked="${g.condiviso}"><span title="${esc(g.nome)}">${esc(g.nome)}${sotto ? `<small class="${g.aperto ? 'ok' : ''}">${esc(sotto)}</small>` : ''}</span><i class="t-sw${g.condiviso ? ' on' : ''}"></i></button>`; };
    return `<h4>Giochi condivisi</h4>${T.giochi.map(r).join('')}
      ${T.giochi.some((g) => g.locale) ? '<p class="t-nota">Un gioco non pubblicato è protetto solo tra le tue AI. Per lavorarci con il tuo amico pubblicalo su Roblox.</p>' : ''}
      ${T.giochi.some((g) => g.aperto) ? '' : `<p class="t-nota">${T.studio ? 'Apri un gioco in Roblox Studio: compare qui da solo.' : 'Apri un gioco in Roblox Studio e chiedi alla tua AI quali giochi sono aperti: compare qui. Quelli condivisi dalla squadra arrivano da soli.'}</p>`}`;
  };

  // ---------- chat ----------
  function chat(q) {
    const l = [...q.messaggi.filter((m) => m.da !== 'Team' || m.tipo === 'risposta'), ...q.modifiche.map((m) => ({ t: m.t, tipo: 'modifica', da: m.chi, risorsa: m.risorsa, testo: m.riassunto }))].sort((a, b) => a.t - b.t);
    if (!l.length) return '<div class="t-vuoto grande"><b>Ancora nessuna conversazione</b>Quando due AI vogliono la stessa parte del gioco, qui leggi come si accordano.</div>';
    let g = '';
    return l.map((m) => {
      const d = new Date(m.t).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }), giorno = d !== g ? `<div class="t-giorno">${esc(d)}</div>` : ''; g = d;
      if (m.tipo === 'modifica') return `${giorno}<div class="t-fatto"><i></i>${esc(m.da)} ha modificato <b>${esc(m.risorsa.replace(/\.\*$/, '').split('.').pop())}</b>${m.testo ? `: ${esc(m.testo)}` : ''}<span>${ora(m.t)}</span></div>`;
      const et = { richiesta: 'Passa una richiesta', risposta: 'Risponde', attesa: 'In attesa', decisione: 'Serve una vostra decisione' }[m.tipo];
      return `${giorno}<div class="t-msg${mio(m.da) ? ' mia' : ''}${m.tipo === 'decisione' ? ' decisione' : ''}">${faccia(m.da)}<div class="t-bolla"><div class="t-chi"><b>${esc(m.da)}</b> a ${esc(m.a)}<span>${ora(m.t)}</span></div>${et || m.risorsa ? `<div class="t-et">${esc([et, m.risorsa].filter(Boolean).join(' · '))}</div>` : ''}<p>${esc(m.testo)}</p>${m.esito ? `<i class="t-esito ${m.esito === 'fatta' ? 'ok' : ''}">${esc(m.esito[0].toUpperCase() + m.esito.slice(1))}</i>` : ''}</div></div>`;
    }).join('');
  }

  function disegna(forza) {
    if (!visibile || !T) return;
    const f = JSON.stringify([T, new Date().getMinutes()]).replace(/"(ora|visto)":\d+/g, '');
    if (!forza && f === firma) return; firma = f;
    if (!T.dentro) { if (!$('#t-entra')) { box().innerHTML = ingresso(); $('#t-nome').focus(); } firmaChat = ''; return; }
    if (!$('.t-chat', box())) box().innerHTML = '<aside class="l-lista t-lato"></aside><div class="l-vista"><div class="t-top"></div><div class="t-chat"></div></div>';
    // Se su questo PC manca qualcosa (o è in pausa) lo si dice in cima, non in fondo.
    const tranquillo = T.attivo && ![T.pc.claude, T.pc.codex].some((x) => x && x !== 'ok');
    const q = T.quadro, lato = $('.t-lato', box()), y = lato.scrollTop;
    lato.innerHTML = `<div class="l-testa"><div><b>${tranquillo ? 'Al lavoro adesso' : 'La tua squadra'}</b><small>${T.errore ? esc(T.errore) : 'Aggiornato in diretta'}</small></div></div>
      ${tranquillo ? '' : questoPc()}${tranquillo ? '' : '<h4>Al lavoro adesso</h4>'}${q ? persone(q) : `<div class="t-vuoto">${T.errore ? 'Riprovo da solo tra poco.' : 'Carico…'}</div>`}${giochi()}${tranquillo ? questoPc() : ''}`;
    lato.scrollTop = y;
    $('.t-top', box()).innerHTML = `<div><b>Le AI si parlano</b><small>Entrato come ${esc(T.persona)}</small></div><button class="btn" data-t="invito">Copia invito</button><button class="btn rosso-t" data-t="esci">Esci</button>`;
    const c = $('.t-chat', box()), h = q ? chat(q) : '';
    if (h !== firmaChat) { const giu = !firmaChat || c.scrollHeight - c.scrollTop - c.clientHeight < 80; firmaChat = h; c.innerHTML = h; if (giu) c.scrollTop = c.scrollHeight; }
    aggiornaTile();
  }
  function aggiornaTile() {
    const s = $('.tile[data-serv="team"] small'); if (!s || !T) return;
    const n = T.quadro ? new Set(T.quadro.blocchi.map((b) => b.agente)).size : 0;
    s.textContent = !T.dentro ? 'Lavora con un amico' : T.errore ? 'Non collegato' : !T.attivo ? 'In pausa' : n ? `${n} AI al lavoro` : 'Nessuno al lavoro';
  }

  document.addEventListener('submit', (e) => { if (e.target.id !== 't-entra') return; e.preventDefault(); const d = { persona: $('#t-nome').value, invito: $('#t-invito').value }; fai(() => window.api.teamEntra(d), 'Sei nella squadra'); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('#team button'); if (!b) return;
    if (b.dataset.sblocca) return fai(() => window.api.teamSblocca(Number(b.dataset.sblocca)), 'Prenotazione tolta');
    if (b.dataset.gioco) { const g = T.giochi.find((x) => x.id === b.dataset.gioco); return fai(() => window.api.teamGioco(g.id, g.nome, !g.condiviso), g.condiviso ? 'Controllo spento per questo gioco' : g.locale ? 'Protetto tra le tue AI' : 'Gioco condiviso con la squadra'); }
    const t = b.dataset.t;
    if (t === 'attiva') fai(() => window.api.teamAttiva(), 'Fatto. Vale per le chat che apri da adesso');
    if (t === 'pausa') fai(() => window.api.teamPausa(T.attivo), T.attivo ? 'Protezione in pausa' : 'Protezione attiva');
    if (t === 'invito') fai(() => window.api.teamInvito(), 'Invito copiato: mandalo solo al tuo amico');
    if (t === 'esci') { if (b.dataset.sicuro) fai(() => window.api.teamEsci(), 'Sei uscito dalla squadra'); else { b.dataset.sicuro = 1; b.textContent = 'Esco davvero?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sicuro; b.textContent = 'Esci'; } }, 3500); } }
  });
  window.api.suTeam((s) => { T = s; if (!occupato) disegna(); aggiornaTile(); });
  window.api.teamStato().then((s) => { T = s; disegna(); aggiornaTile(); });

  return {
    aggiornaTile,
    mostra() {
      if (visibile) return; visibile = true; firma = ''; box().hidden = false; document.body.classList.add('pagina-team'); window.api.teamVisibile(true); setTimeout(() => window.spostaPuntino?.(), 650);
      box().classList.remove('entra'); void box().offsetWidth; box().classList.add('entra'); disegna(true);
    },
    nascondi() { if (!visibile) return; visibile = false; box().hidden = true; document.body.classList.remove('pagina-team'); window.api.teamVisibile(false); },
  };
})();
