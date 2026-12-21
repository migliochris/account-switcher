// Pagina «Live»: la chat tra Claude e Codex (Astra / Sol) in diretta. I dati arrivano da lib/chat.js, che legge
// i file che Codex salva sul PC: niente rete, nessun utilizzo. Qui solo vista e animazioni.
const LIVE = (() => {
  let chat = [], attiva = null, offset = null, segui = true, visibile = false, lavora = false, modello = 'Codex';
  let gruppo = null, nGruppi = 0, inCorso = false, primoGiro = true, incollato = true; // incollato = la chat resta in fondo
  const passi = new Map(); // id gruppo -> passi (si disegnano solo quando il gruppo si apre)
  // Chat lette: id -> ultimo aggiornamento visto. La prima volta tutte quelle che ci sono già contano come lette.
  let letti = null;
  try { letti = JSON.parse(localStorage.getItem('liveLetti') || 'null'); } catch { letti = null; }
  const salvaLetti = () => { const tieni = {}; for (const c of chat) if (letti[c.id]) tieni[c.id] = letti[c.id]; letti = tieni; localStorage.setItem('liveLetti', JSON.stringify(letti)); };
  const staGuardando = (id) => visibile && id === attiva && document.hasFocus() && !document.hidden;
  const nonLetta = (c) => c.ultimo > (letti?.[c.id] || 0) + 1500 && !staGuardando(c.id);
  function segnaLetta(id) { const c = chat.find((x) => x.id === id); if (!c || !letti) return; if ((letti[id] || 0) < c.ultimo) { letti[id] = c.ultimo; salvaLetti(); } }
  function leggiTutte() { for (const c of chat) letti[c.id] = c.ultimo; salvaLetti(); disegnaLista(); aggiornaTile(); }
  const msg = () => $('#l-msg');

  // ---------- piccoli pezzi ----------
  const marchio = (id) => { const L = S.loghi?.[id]; return L ? `<svg viewBox="${L.viewBox}"><g fill="#fff">${L.d.map((d) => `<path d="${d}"/>`).join('')}</g></svg>` : ''; };
  const chi = (m) => String(m || 'Codex').split(' ')[0];
  const classeModello = (m) => (/^sol/i.test(m || '') ? 'sol' : 'astra');
  const av = (tipo) => `<div class="av ${tipo}">${marchio(tipo === 'claude' ? 'claude' : 'chatgpt')}</div>`;
  const ora = (t) => (t ? new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : '');
  const durata = (s) => (s == null ? '' : s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);
  const token = (n) => (n == null ? '' : n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} mln token` : n >= 1000 ? `${Math.round(n / 1000)}k token` : `${n} token`);
  const cartella = (p) => String(p || '').replace(/^file:\/\/\//, '').split(/[\\/]/).filter(Boolean).slice(-2).join('\\');
  const quandoBreve = (t) => { const d = Date.now() - t; return d < 60000 ? 'ora' : d < 3600000 ? `${Math.floor(d / 60000)} min fa` : new Date(t).toDateString() === new Date().toDateString() ? ora(t) : new Date(t).toLocaleDateString('it-IT', { weekday: 'short' }) + ' ' + ora(t); };
  const ICO_LAVORO = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>';
  const FRECCIA = '<svg class="lav-freccia" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';

  // Markdown essenziale: blocchi di codice, `codice`, **grassetto**, titoli, elenchi; i link diventano testo.
  function md(t) {
    return String(t || '').split('```').map((p, i) => (i % 2 ? `<pre class="l-pre">${esc(p.replace(/^[\w-]*\r?\n/, ''))}</pre>` : righe(p))).join('');
  }
  function righe(p) {
    return esc(p).split(/\r?\n/).map((l) => {
      const x = l.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\([^)]*\)/g, '<u>$1</u>');
      if (/^#{1,6}\s/.test(l)) return `<div class="l-h">${x.replace(/^#{1,6}\s/, '')}</div>`;
      if (/^\s*[-*•]\s/.test(l)) return `<div class="l-li">${x.replace(/^\s*[-*•]\s/, '')}</div>`;
      return x.trim() ? `<div>${x}</div>` : '<div class="l-vuoto"></div>';
    }).join('');
  }

  // ---------- elenco delle chat ----------
  let chiuse = {}; try { chiuse = JSON.parse(localStorage.getItem('liveChiuse')) || {}; } catch { /* niente */ }
  function disegnaLista() {
    const box = $('#l-chat'); if (!box) return;
    if (!chat.length) { box.innerHTML = '<div class="l-niente"><b>Nessuna chat</b>Quando una sessione di Claude chiama Codex, la vedi qui in diretta.</div>'; return; }
    const h = JSON.stringify([chat, attiva, chat.map(nonLetta)]);
    if (box.dataset.f === h) return;
    const nuovo = !box.dataset.f;
    box.dataset.f = h;
    // Raggruppate per categoria (scritta da Codex con il titolo): prima il gruppo con la chat più recente.
    const gruppi = new Map();
    for (const c of chat) { const k = c.categoria || ''; if (!gruppi.has(k)) gruppi.set(k, []); gruppi.get(k).push(c); }
    let i = 0;
    box.innerHTML = [...gruppi].map(([cat, l]) => {
      const chiusa = !!chiuse[cat] && !l.some((c) => c.id === attiva || c.lavora);
      const testa = `<button class="l-cat${chiusa ? ' chiusa' : ''}" data-cat="${esc(cat)}"><span>${cat ? esc(cat) : 'Titolo in arrivo…'}</span><small>${l.length}</small>${l.some(nonLetta) ? '<i class="l-cat-nuovo"></i>' : ''}<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>`;
      return testa + `<div class="l-gruppo${chiusa ? ' chiusa' : ''}"><div>` + l.map((c) => `<button class="l-item${c.id === attiva ? ' attiva' : ''}${nuovo ? ' entra' : ''}${c.lavora ? ' scrive' : ''}${c.categoria ? '' : ' senza-tit'}" data-chat="${c.id}" style="animation-delay:${(i++) * 30}ms" title="${esc(c.titoloOrig || c.titolo)}">
      <span class="l-av">${av(classeModello(c.modello))}${nonLetta(c) ? '<i class="l-nuovo"></i>' : ''}<span class="live-dots"><i></i><i></i><i></i></span></span>
      <span class="l-txt"><b>${esc(c.titolo)}</b><small>${esc(c.modello)} · ${esc(quandoBreve(c.ultimo))}${c.account ? ` · ${esc(c.account)}` : ''}</small></span>
      </button>`).join('') + '</div></div>';
    }).join('');
    $('#l-leggi').hidden = !chat.some(nonLetta);
  }

  // ---------- intestazione della chat aperta ----------
  function disegnaTop(info) {
    const c = chat.find((x) => x.id === attiva) || {};
    const m = info?.modello || c.modello || modello;
    $('#l-top').innerHTML = `<div class="l-top-tit">${av(classeModello(m))}<div class="l-tit"><b>${esc(c.titolo || 'Chat')}</b>
        <div class="l-chips"><span class="chip forte">Claude ↔ ${esc(m)}</span>${c.account ? `<span class="chip">Account ${esc(c.account)}</span>` : ''}${c.cartella ? `<span class="chip" title="${esc(c.cartella)}">${esc(cartella(c.cartella))}</span>` : ''}<span class="chip" id="l-token">${esc(token(info?.token ?? c.token))}</span></div></div>
      <span class="l-stato${lavora ? ' on' : ''}" id="l-stato">${lavora ? '<i class="l-punto"></i>Sta lavorando' : 'In pausa'}</span></div>`;
  }
  function aggiornaStato(tok) {
    const s = $('#l-stato'); if (s) { s.className = `l-stato${lavora ? ' on' : ''}`; s.innerHTML = lavora ? '<i class="l-punto"></i>Sta lavorando' : 'In pausa'; }
    if (tok != null) { const t = $('#l-token'); if (t) t.textContent = token(tok); }
    // Mentre lavora: nel pannello Azioni aperto compare il passo in corso (cerchio che gira), altrimenti i tre puntini.
    const box = msg(); if (!box) return;
    const inAzioni = lavora && gruppo && gruppo.el === [...box.children].filter((x) => x.id !== 'l-scrive').pop();
    $$('.az-ora', box).forEach((x) => { if (!inAzioni || !gruppo.el.contains(x)) x.remove(); });
    if (inAzioni && !gruppo.el.querySelector('.az-ora')) gruppo.el.querySelector('.az-lista').insertAdjacentHTML('beforeend', `<div class="az-passo az-ora entra"><div class="az-riga"><span class="az-cerchio"></span><span class="az-testo">Sta lavorando al prossimo passo…</span></div></div>`);
    const sc = $('#l-scrive');
    if (lavora && !inAzioni && !sc) box.insertAdjacentHTML('beforeend', `<div class="m m-astra m-scrive entra" id="l-scrive">${av(classeModello(modello))}<div class="m-corpo"><div class="m-bolla scrive"><i></i><i></i><i></i><span>${esc(chi(modello))} sta lavorando…</span></div></div></div>`);
    else if ((!lavora || inAzioni) && sc) sc.remove();
    else if (sc) box.appendChild(sc);
  }

  // ---------- messaggi ----------
  // Le azioni di Astra (comandi, file, strumenti, ricerche, immagini guardate) vanno in un pannello «Azioni»,
  // come la lista dei passi di Claude: spunta = fatto, cerchio che gira = sta lavorando, croce = non riuscito.
  const RAGGRUPPA = new Set(['cmd', 'file', 'tool', 'web', 'vede', 'pensa', 'riassunto', 'altro']);
  const VISIBILI = 8;
  const base = (p) => String(p || '').split(/[\\/]/).pop();
  const STRUMENTI = {
    execute_luau: 'Esegue codice in Roblox Studio', screen_capture: 'Fa uno screenshot di Studio', get_console_output: 'Legge la console di Studio',
    start_stop_play: 'Avvia o ferma il Play in Studio', user_mouse_input: 'Clicca in Studio', user_keyboard_input: 'Preme dei tasti in Studio',
    get_roblox_skill: 'Legge una guida Roblox', list_roblox_skills: 'Guarda le guide Roblox', list_roblox_studios: 'Cerca Roblox Studio aperto',
    http_get: 'Legge la documentazione Roblox', upload_image: 'Carica un\'immagine su Roblox', get_best_practices: 'Legge le buone pratiche Roblox',
    get_studio_state: 'Controlla lo stato di Studio', video_capture: 'Registra un video di Studio', get_permissions: 'Controlla i permessi',
    open_cloud_invoke: 'Usa Open Cloud di Roblox', js: 'Esegue JavaScript', script_read: 'Legge uno script', multi_edit: 'Modifica degli script',
    search_game_tree: 'Cerca nel gioco', inspect_instance: 'Guarda un oggetto del gioco', insert_asset: 'Inserisce un modello', generate_mesh: 'Genera un modello 3D',
  };
  function spiegaComando(v) {
    const c = String(v.cmd || ''), l = c.toLowerCase();
    const file = v.nome || base((/['"]([^'"\r\n]+\.[a-z0-9]{2,5})['"]/i.exec(c) || [])[1]);
    const con = (s) => (file ? `${s} ${file}` : s);
    if (v.azione === 'read') return con('Legge');
    if (v.azione === 'list_files') return `Guarda i file in ${base(v.dove) || 'cartella'}`;
    if (v.azione === 'search') return `Cerca «${v.cerca || ''}»`;
    if (/^\s*start-sleep/.test(l)) { const s = /(\d+)/.exec(l); return `Aspetta ${s ? s[1] : 'qualche'} secondi`; }
    if (/^\s*get-date\b/.test(l)) return 'Guarda data e ora';
    if (/python|\bpy\s/.test(l)) return /pil|image\.|numpy|ndimage/.test(l) ? 'Elabora immagini con Python' : 'Esegue uno script Python';
    if (/system\.drawing/.test(l)) return 'Controlla le immagini';
    if (/get-content|\bcat\b|\btype\b/.test(l)) return con('Legge');
    if (/set-content|out-file|add-content|writealltext|writeallbytes/.test(l)) return con('Scrive');
    if (/copy-item|\bcp\b|\bcopy\b/.test(l)) return con('Copia');
    if (/move-item|\bmv\b|\bmove\b|rename-item/.test(l)) return con('Sposta');
    if (/remove-item|\brm\b|\bdel\b/.test(l)) return con('Elimina');
    if (/new-item.*directory|mkdir/.test(l)) return 'Crea una cartella';
    if (/select-string|\brg\b|grep|findstr/.test(l)) return 'Cerca nel testo dei file';
    if (/get-childitem|\bls\b|\bdir\b|test-path/.test(l)) return 'Guarda i file';
    if (/get-command/.test(l)) return 'Controlla quali programmi ci sono';
    if (/^\s*get-date\b/.test(l)) return 'Guarda data e ora';
    const pausa = /start-sleep\s+(?:-s(?:econds)?\s+)?(\d+)/.exec(l); if (pausa) return `Aspetta ${pausa[1]} secondi`;
    if (/get-process|tasklist/.test(l)) return 'Controlla i programmi aperti';
    if (/stop-process|taskkill/.test(l)) return 'Chiude un programma';
    if (/start-process/.test(l)) return 'Avvia un programma';
    if (/convertfrom-json|convertto-json/.test(l)) return con('Legge i dati di');
    if (/invoke-webrequest|curl|wget/.test(l)) return 'Scarica da internet';
    if (/\bgit\b/.test(l)) return 'Usa git';
    if (/\bnpm\b|\bnode\b/.test(l)) return 'Esegue Node';
    return 'Esegue un comando';
  }
  function spiega(v) {
    switch (v.tipo) {
      case 'cmd': return [spiegaComando(v), v.cmd];
      case 'file': {
        const n = v.file.length, k = v.file[0]?.k;
        const verbo = (x) => (x === 'add' ? 'Crea' : x === 'delete' ? 'Elimina' : 'Modifica');
        return [n === 1 ? `${verbo(k)} ${base(v.file[0].p)}` : `${v.file.every((f) => f.k === k) ? verbo(k) : 'Modifica'} ${n} file`, v.file.map((f) => base(f.p)).join(', ')];
      }
      case 'tool': return [STRUMENTI[v.nome] || `${v.server}: ${String(v.nome).replace(/_/g, ' ')}`, v.args && v.args !== '{}' ? v.args : `${v.server} · ${v.nome}`];
      case 'web': return [`Cerca sul web «${v.query}»`, ''];
      case 'vede': return [`Guarda l'immagine ${base(v.percorso)}`, ''];
      case 'riassunto': return ['Riassume la chat per poter continuare', ''];
      default: return [String(v.nome || 'Passo').replace(/_/g, ' '), ''];
    }
  }
  function passoHtml(v, i, anim) {
    const [testo, sotto] = spiega(v);
    const dettaglio = v.tipo === 'cmd' ? v.uscita : v.tipo === 'tool' ? v.uscita : v.tipo === 'file' ? v.file.map((f) => `${f.k}  ${f.p}`).join('\n') : '';
    return `<div class="az-passo${v.ok === false ? ' ko' : ''}${anim ? ' entra' : ''}" data-i="${i}"><button class="az-riga"><span class="az-cerchio"></span>
      <span class="az-testo">${esc(testo)}${sotto ? `<small>${esc(String(sotto).split('\n')[0])}</small>` : ''}</span>
      ${v.secondi ? `<span class="az-dur">${esc(durata(v.secondi))}</span>` : ''}${v.codice != null && Number(v.codice) !== 0 ? `<span class="az-ko">errore ${esc(v.codice)}</span>` : ''}</button>
      ${v.tipo === 'vede' ? `<img class="p-img" data-img="${esc(v.percorso)}" alt="">` : String(dettaglio || '').trim() ? `<pre class="az-uscita" hidden>${esc(String(dettaglio).trim())}</pre>` : ''}</div>`;
  }
  function contaPassi(g) {
    const n = passi.get(g.id).length;
    g.el.querySelector('.az-conta').textContent = `${n} ${n === 1 ? 'passo' : 'passi'}`;
    const nasc = g.tutti ? 0 : Math.max(0, n - VISIBILI), b = g.el.querySelector('.az-prima');
    b.hidden = !nasc; b.textContent = `Mostra ${nasc} ${nasc === 1 ? 'passo precedente' : 'passi precedenti'}`;
  }
  function aggiungiAlGruppo(v, anim) {
    if (v.tipo === 'pensa') return;
    if (!gruppo) {
      const id = `g${++nGruppi}`;
      msg().insertAdjacentHTML('beforeend', `<div class="m m-astra m-azioni${anim ? ' entra' : ''}" data-g="${id}"><div class="av vuoto"></div><div class="m-corpo"><div class="az">
        <div class="az-testa"><span class="az-tit">Azioni di ${esc(chi(modello))}</span><span class="az-conta"></span></div>
        <button class="az-prima" hidden></button><div class="az-lista"></div></div></div></div>`);
      gruppo = { id, el: msg().lastElementChild, tutti: false };
      passi.set(id, []);
    }
    const lista = passi.get(gruppo.id); lista.push(v);
    const box = gruppo.el.querySelector('.az-lista');
    box.querySelector('.az-ora')?.remove();
    box.insertAdjacentHTML('beforeend', passoHtml(v, lista.length - 1, anim));
    if (!gruppo.tutti) while (box.querySelectorAll('.az-passo').length > VISIBILI) box.querySelector('.az-passo').remove();
    contaPassi(gruppo);
  }

  function aggiungi(voci, anim) {
    const box = msg(); if (!box) return;
    const inFondo = incollato;
    const html = [];
    const scarica = () => { if (html.length) { box.insertAdjacentHTML('beforeend', html.join('')); html.length = 0; } };
    const e = anim ? ' entra' : '';
    for (const v of voci) {
      if (RAGGRUPPA.has(v.tipo)) { scarica(); aggiungiAlGruppo(v, anim); continue; }
      gruppo = null;
      if (v.tipo === 'inizio') { lavora = true; html.push(`<div class="m-div${e}"><span>Nuovo compito · ${ora(v.t)}</span></div>`); continue; }
      if (v.tipo === 'fine') { lavora = false; html.push(`<div class="m-div fine${e}"><svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg><span>${v.fermato ? 'Interrotto' : 'Finito'}${v.secondi ? ` in ${durata(v.secondi)}` : ''} · ${ora(v.t)}</span></div>`); continue; }
      if (v.tipo === 'errore') { html.push(`<div class="m-div errore${e}"><span>${esc(v.testo)}</span></div>`); continue; }
      if (v.tipo === 'claude') {
        const lunga = v.testo.length > 900 || v.testo.split('\n').length > 16;
        html.push(`<div class="m m-claude${e}">${av('claude')}<div class="m-corpo"><div class="m-nome">Claude<time>${ora(v.t)}</time></div>
          <div class="m-bolla${lunga ? ' lunga' : ''}">${md(v.testo)}</div>${lunga ? '<button class="m-tutto">Mostra tutto</button>' : ''}
          ${v.immagini.length ? `<div class="m-thumbs">${v.immagini.map((p) => `<img data-img="${esc(p)}" alt="">`).join('')}</div>` : ''}</div></div>`);
        continue;
      }
      if (v.tipo === 'astra') {
        html.push(`<div class="m m-astra${v.fase === 'commento' ? ' commento' : ''}${e}">${av(classeModello(modello))}<div class="m-corpo">${v.fase === 'commento' ? '' : `<div class="m-nome">${esc(chi(modello))}<time>${ora(v.t)}</time></div>`}
          <div class="m-bolla">${md(v.testo)}</div></div></div>`);
        continue;
      }
      if (v.tipo === 'img') {
        html.push(`<div class="m m-astra${e}">${av(classeModello(modello))}<div class="m-corpo"><div class="m-nome">${esc(chi(modello))}<time>${ora(v.t)}</time><span class="m-tag">Immagine generata</span></div>
          ${v.percorso && v.ok ? `<figure class="m-figura carica" data-img="${esc(v.percorso)}" data-lato="grande"><img alt=""></figure>` : `<div class="m-bolla">Immagine non riuscita${v.errore ? `: ${esc(String(v.errore))}` : ''}</div>`}
          ${v.prompt ? `<details class="m-prompt"><summary>Prompt</summary>${esc(v.prompt)}</details>` : ''}</div></div>`);
        continue;
      }
    }
    scarica();
    caricaImmagini(box);
    aggiornaStato();
    if (!anim || inFondo) { incollato = true; requestAnimationFrame(() => fondo(anim)); }
    else if (voci.length) $('#l-giu').hidden = false;
  }

  function fondo(morbido) { const b = msg(); if (b) b.scrollTo({ top: b.scrollHeight, behavior: morbido ? 'smooth' : 'auto' }); }
  // Anteprime: le chiede a main.js (solo immagini comparse nelle chat), con effetto di comparsa.
  function caricaImmagini(radice) {
    for (const el of $$('[data-img]:not([data-ok])', radice)) {
      el.dataset.ok = '1';
      const img = el.tagName === 'IMG' ? el : el.querySelector('img');
      window.api.chatImg(el.dataset.img, el.dataset.lato).then((r) => {
        if (!r) { el.classList.add('manca'); el.classList.remove('carica'); return; }
        img.onload = () => requestAnimationFrame(() => { el.classList.remove('carica'); if (incollato) fondo(false); });
        img.src = r.url;
      }).catch(() => el.classList.add('manca'));
    }
  }

  // ---------- aprire una chat e seguirla ----------
  async function apri(id) {
    attiva = id; offset = null; gruppo = null; passi.clear(); lavora = false;
    segnaLetta(id);
    const c = chat.find((x) => x.id === id); modello = c?.modello || 'Codex';
    disegnaLista(); disegnaTop();
    const box = msg(); box.classList.add('cambia'); box.innerHTML = ''; $('#l-giu').hidden = true; incollato = true;
    try {
      const r = await window.api.chatLeggi(id, null);
      if (attiva !== id) return;
      if (r.modello) modello = r.modello;
      offset = r.offset;
      if (r.troncato) box.insertAdjacentHTML('beforeend', '<div class="m-div"><span>Messaggi più vecchi non mostrati (chat molto lunga)</span></div>');
      aggiungi(r.voci, false);
      if (r.lavora != null) lavora = r.lavora && !!c?.lavora;
      disegnaTop(r); aggiornaStato(r.token);
    } catch (err) { box.innerHTML = `<div class="m-div errore"><span>${esc(pulisciErrore(err))}</span></div>`; }
    box.classList.remove('cambia');
  }
  async function giro() {
    if (!visibile || !attiva || offset == null || inCorso) return;
    inCorso = true;
    try {
      const id = attiva, r = await window.api.chatLeggi(id, offset);
      if (id !== attiva || offset == null) return;
      offset = r.offset;
      if (r.modello && r.modello !== modello) modello = r.modello;
      if (r.voci.length) aggiungi(r.voci, true);
      aggiornaStato(r.token);
    } catch { /* il file può essere in scrittura: si riprova al prossimo giro */ } finally { inCorso = false; }
  }
  // Riepilogo di oggi in cima all'elenco: compiti, immagini generate, tempo di lavoro.
  let oggiPrima = '';
  async function aggiornaOggi() {
    let o; try { o = await window.api.chatOggi(); } catch { return; }
    const h = Math.floor(o.secondi / 3600), m = Math.round((o.secondi % 3600) / 60);
    const tempo = o.secondi < 60 ? `${Math.round(o.secondi)} s` : h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
    const firma = JSON.stringify([o.compiti, o.immagini, tempo, o.lavora]);
    if (firma === oggiPrima) return;
    const primo = !oggiPrima; oggiPrima = firma;
    $('#l-oggi').innerHTML = `<div class="lo-testa">Oggi${o.lavora ? ` <span class="lo-vivo">${o.lavora} al lavoro</span>` : ''}</div>
      <div class="lo-dati">
        <div><b>${o.compiti}</b><small>compiti</small></div>
        <div><b>${o.immagini}</b><small>immagini</small></div>
        <div><b>${tempo}</b><small>di lavoro</small></div>
      </div>`;
    if (!primo) $('#l-oggi').classList.remove('cambia'), void $('#l-oggi').offsetWidth, $('#l-oggi').classList.add('cambia');
  }
  window.api.suTitoli?.(() => { $('#l-chat').dataset.f = ''; aggiornaElenco(); });
  async function aggiornaElenco() {
    if (visibile) aggiornaOggi();
    try { chat = await window.api.chatElenco(); } catch { return; }
    if (!letti) { letti = {}; for (const c of chat) letti[c.id] = c.ultimo; salvaLetti(); }
    if (attiva && staGuardando(attiva)) segnaLetta(attiva);
    aggiornaTile();
    if (!visibile) return;
    disegnaLista();
    const viva = chat.find((c) => c.lavora);
    if (segui && viva && viva.id !== attiva) { apri(viva.id); return; }
    if (!attiva || !chat.some((c) => c.id === attiva)) { if (chat[0]) apri(chat[0].id); else { attiva = null; $('#l-top').innerHTML = ''; msg().innerHTML = ''; } }
    else { const c = chat.find((x) => x.id === attiva); if (c && !c.lavora && lavora && Date.now() - c.ultimo > 15 * 60000) { lavora = false; aggiornaStato(); } }
  }
  function aggiornaTile() {
    const t = $('.tile[data-serv="live"]'); if (!t) return;
    const n = chat.filter((c) => c.lavora).length, nuove = chat.filter(nonLetta).length;
    t.classList.toggle('vivo', n > 0); t.classList.toggle('nuove', nuove > 0);
    const b = t.querySelector('.live-nuove');
    if (b) { const prima = b.hidden ? 0 : Number(b.textContent); b.hidden = !nuove; b.textContent = nuove > 9 ? '9+' : String(nuove); if (nuove > prima) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); } }
    $('#l-leggi') && ($('#l-leggi').hidden = !nuove);
    t.querySelector('small').textContent = n ? `${n} ${n === 1 ? 'chat' : 'chat'} al lavoro` : chat.length ? 'Claude ↔ Codex' : 'Nessuna chat';
  }

  // ---------- eventi ----------
  document.addEventListener('click', (e) => {
    const cg = e.target.closest('.l-cat');
    if (cg) { const k = cg.dataset.cat; chiuse[k] = !chiuse[k]; localStorage.setItem('liveChiuse', JSON.stringify(chiuse)); cg.classList.toggle('chiusa', chiuse[k]); cg.nextElementSibling.classList.toggle('chiusa', chiuse[k]); $('#l-chat').dataset.f = ''; return; }
    const it = e.target.closest('.l-item'); if (it) { segui = it.dataset.chat === chat.find((c) => c.lavora)?.id; $('#l-segui').classList.toggle('on', segui); if (it.dataset.chat !== attiva) apri(it.dataset.chat); return; }
    if (e.target.closest('#l-leggi')) { leggiTutte(); const [x, y] = centro($('#l-leggi')); FX.scoppio(x, y, coloriScoppio('live'), .6); return; }
    if (e.target.closest('#l-segui')) { segui = !segui; $('#l-segui').classList.toggle('on', segui); if (segui) aggiornaElenco(); return; }
    if (e.target.closest('#l-giu')) { incollato = true; msg().scrollTo({ top: msg().scrollHeight, behavior: 'smooth' }); $('#l-giu').hidden = true; return; }
    const tutto = e.target.closest('.m-tutto'); if (tutto) { const b = tutto.previousElementSibling; const ap = b.classList.toggle('lunga'); tutto.textContent = ap ? 'Mostra tutto' : 'Mostra meno'; return; }
    const pr = e.target.closest('.az-prima');
    if (pr) {
      const el = pr.closest('.m-azioni'), id = el.dataset.g, box = el.querySelector('.az-lista'), ora = box.querySelector('.az-ora');
      box.innerHTML = (passi.get(id) || []).map((v, i) => passoHtml(v, i, false)).join(''); if (ora) box.appendChild(ora);
      caricaImmagini(box);
      const g = gruppo?.id === id ? gruppo : { id, el }; g.tutti = true; contaPassi(g); return;
    }
    const pt = e.target.closest('.az-riga'); if (pt) { const u = pt.nextElementSibling; if (u?.classList.contains('az-uscita')) { u.hidden = !u.hidden; pt.parentElement.classList.toggle('aperto', !u.hidden); } else if (u?.classList.contains('p-img')) u.classList.toggle('su'); return; }
    const im = e.target.closest('.m-figura, .m-thumbs img, .p-img');
    if (im && im.dataset.img && !im.classList.contains('carica')) { luce(im.dataset.img); return; }
    const lb = e.target.closest('[data-luce]');
    if (lb) { const p = $('#l-luce').dataset.p; if (lb.dataset.luce === 'apri') window.api.chatApriImg(p); else if (lb.dataset.luce === 'cartella') window.api.chatCartella(p); else chiudiLuce(); return; }
    if (e.target.id === 'l-luce') chiudiLuce();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#l-luce').hidden) chiudiLuce(); }, true);
  // Si stacca dal fondo SOLO se sei tu a scorrere (rotella, trascinamento, tasti): gli scorrimenti fatti dall'app,
  // anche quelli morbidi a metà strada, non contano. Qualunque cosa arrivi nella chat (messaggi, passi, immagini
  // che finiscono di caricare) la riporta in fondo finché resta incollata.
  let toccata = 0;
  for (const ev of ['wheel', 'pointerdown', 'touchstart', 'keydown']) $('#l-msg').addEventListener(ev, () => { toccata = Date.now(); }, { passive: true });
  $('#l-msg').addEventListener('scroll', () => {
    const b = msg(), giu = b.scrollHeight - b.scrollTop - b.clientHeight < 140;
    if (giu) { incollato = true; $('#l-giu').hidden = true; } else if (Date.now() - toccata < 1200) incollato = false;
  }, { passive: true });
  let attesa = 0;
  const restaGiu = () => { if (!incollato || attesa) return; attesa = requestAnimationFrame(() => { attesa = 0; if (incollato) fondo(true); }); };
  new MutationObserver(restaGiu).observe($('#l-msg'), { childList: true, subtree: true, characterData: true });
  if (window.ResizeObserver) { const ro = new ResizeObserver(restaGiu); new MutationObserver(() => { for (const c of $('#l-msg').children) ro.observe(c); }).observe($('#l-msg'), { childList: true }); }
  $('#l-msg').addEventListener('load', restaGiu, true);

  async function luce(p) {
    const l = $('#l-luce'), img = l.querySelector('img');
    l.dataset.p = p; img.removeAttribute('src'); l.hidden = false; l.classList.add('carica');
    const r = await window.api.chatImg(p, 'grande');
    if (r) { img.onload = () => l.classList.remove('carica'); img.src = r.url; l.querySelector('.l-luce-info').textContent = `${r.w} × ${r.h} · ${String(p).split(/[\\/]/).pop()}`; }
  }
  function chiudiLuce() { const l = $('#l-luce'); l.classList.add('via'); setTimeout(() => { l.hidden = true; l.classList.remove('via'); }, 220); }

  // ---------- mostra / nascondi la pagina ----------
  function mostra() {
    if (visibile) return;
    visibile = true;
    document.body.classList.add('pagina-live');
    const l = $('#live'); l.hidden = false; l.classList.remove('entra'); void l.offsetWidth; l.classList.add('entra');
    $('#l-chat').dataset.f = '';
    setTimeout(spostaPuntino, 650);
    if (attiva && !primoGiro) { disegnaLista(); apri(attiva); } else aggiornaElenco();
    primoGiro = false;
  }
  function nascondi() {
    if (!visibile) return;
    visibile = false;
    document.body.classList.remove('pagina-live');
    $('#live').hidden = true; $('#l-luce').hidden = true;
    setTimeout(spostaPuntino, 650);
  }
  addEventListener('focus', () => { if (attiva && visibile) { segnaLetta(attiva); disegnaLista(); aggiornaTile(); } });
  setInterval(giro, 1200);
  setInterval(aggiornaElenco, 4000);
  aggiornaElenco();
  return { mostra, nascondi, aggiornaTile, luce };
})();
