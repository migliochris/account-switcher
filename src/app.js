// Interfaccia dell'Account Switcher. I dati veri sono in main.js (dati\account.json); qui vista, animazioni e moduli.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const COLORI = ['#1d1d1f', '#636366', '#aeaeb2', '#5b7be0', '#3a9d78', '#d97757', '#a77bd6', '#d9a13b', '#e0627a', '#4aa3c4'];
const NOMI_COLORI = ['Grafite', 'Grigio', 'Argento', 'Blu', 'Verde', 'Terracotta', 'Lavanda', 'Ambra', 'Rosa', 'Azzurro'];
let S = { account: [], servizi: {}, loghi: {}, aperti: [], chrome: false };
let scelto = localStorage.getItem('servizio') || 'chatgpt';
let modulo = null;
let firma = '';
const PAGINE = ['live', 'galleria', 'team']; // tessere che aprono una pagina invece di un elenco di account
const fineAbb = (a) => a.scadenza?.t || a.scadenzaManuale || null;
const eFinito = (a) => { if (a.persoPlus) return true; const f = fineAbb(a); return !!f && f <= Date.now(); };
const fineArch = (a) => (a.persoPlus && !(fineAbb(a) && fineAbb(a) <= a.persoPlus) ? a.persoPlus : fineAbb(a));
let vista = localStorage.getItem('vista') === 'compatta' ? 'compatta' : 'schede';
let archAperto = localStorage.getItem('archAperto') === '1';
let uid = 0;

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iniziali = (n) => (String(n).trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => [...p][0]).join('') || '?').toUpperCase();
const chiaro = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 170; };
const pulisciErrore = (e) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Fine abbonamento: quella letta dal sito, altrimenti quella scritta a mano nella scheda.
const fineAbbonamento = (a) => a.scadenza?.t || a.scadenzaManuale || null;
function contaRovescia(t) {
  const ms = t - Date.now();
  if (ms <= 0) return 'EXP';
  const h = ms / 3600000;
  return h < 1 ? `${Math.max(1, Math.ceil(ms / 60000))}M` : h <= 24 ? `${Math.ceil(h)}H` : `${Math.floor(h / 24)}D`;
}
function etichettaAvatar(a) {
  const t = fineAbbonamento(a);
  if (!t) return { testo: iniziali(a.nome), classe: 'senza-data', titolo: "Clicca per scrivere quando finisce l'abbonamento" };
  const ms = t - Date.now(), data = new Date(t).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const fonte = a.scadenza?.t ? `letta dal sito: «${a.scadenza.frase || ''}»` : 'scritta a mano';
  return { testo: contaRovescia(t), classe: `conta${ms <= 0 ? ' scaduto' : ms < 86400000 ? ' urgente' : ms < 3 * 86400000 ? ' presto' : ''}`, titolo: `${ms <= 0 ? 'Abbonamento finito' : 'Abbonamento finisce'} il ${data} (${fonte})` };
}
function avatarHtml(a) {
  const e = etichettaAvatar(a);
  return `<div class="avatar ${e.classe}" title="${esc(e.titolo)}" style="--c:${a.colore};--t:${chiaro(a.colore) ? '#1d1d1f' : '#fff'}">${anelloHtml(a)}<span class="av-txt">${esc(e.testo)}</span><span class="badge">${logo(a.servizio, { metallo: false })}</span></div>`;
}
function quando(t) {
  if (!t) return 'Mai usato';
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'Usato ora';
  if (s < 3600) return `Usato ${Math.round(s / 60)} min fa`;
  if (s < 86400) return `Usato ${Math.round(s / 3600)} h fa`;
  const g = Math.round(s / 86400);
  return g === 1 ? 'Usato ieri' : g < 30 ? `Usato ${g} giorni fa` : `Usato il ${new Date(t).toLocaleDateString('it-IT')}`;
}
let tToast;
function toast(msg, err) {
  const t = $('#toast'); t.textContent = msg; t.classList.toggle('err', !!err); t.classList.add('show');
  clearTimeout(tToast); tToast = setTimeout(() => t.classList.remove('show'), err ? 6000 : 3400);
}
const centro = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const coloriScoppio = (id) => { if (id === 'team') return ['#d97757', '#1d1d1f', '#34c759', '#ffffff', '#8e8e93']; if (id === 'galleria') return ['#1d1d1f', '#8e8e93', '#ffffff', '#c7c7cc', '#d97757']; if (id === 'live') return ['#d97757', '#1d1d1f', '#f4a786', '#8e8e93', '#ffffff']; const m = S.servizi[id]?.metallo || ['#1d1d1f', '#8e8e93', '#c7c7cc']; return S.servizi[id]?.sfondo ? [m[1], '#ffffff', '#fff1e8', m[2], m[0]] : [m[1], m[0], '#8e8e93', '#c7c7cc', '#d1d1d6']; };

// Sfondo del servizio: un cerchio di colore che si allarga dalla tessera cliccata e copre tutta la finestra
// (e si richiude verso la tessera quando torni a un servizio senza colore).
function tinta(id, da) {
  const s = S.servizi[id], el = $('#tinta'), body = document.body;
  const [x, y] = da ? centro(da) : [innerWidth / 2, 120];
  el.style.setProperty('--ox', `${x}px`); el.style.setProperty('--oy', `${y}px`);
  if (s?.sfondo) {
    el.style.setProperty('--t1', s.sfondo[0]); el.style.setProperty('--t2', s.sfondo[1]); el.style.setProperty('--t3', s.sfondo[2]);
    if (!da) el.classList.add('subito');
    el.classList.add('piena'); body.classList.add('colorato');
  } else {
    if (!da) el.classList.add('subito');
    el.classList.remove('piena'); body.classList.remove('colorato');
  }
  FX.tema(!!s?.sfondo, !da);
  if (!da) requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('subito')));
}

// Logo del servizio: tracciato ufficiale riempito con un "metallo" (sfumatura con una banda di luce che si sposta).
function logo(id, { metallo = true } = {}) {
  const L = S.loghi[id], s = S.servizi[id];
  if (!L) return `<svg viewBox="0 0 10 10"><text x="5" y="7" font-size="6" text-anchor="middle" font-weight="700">${esc(s?.sigla || '?')}</text></svg>`;
  const m = s.metallo || ['#000', '#333', '#bbb'];
  if (!metallo) return `<svg viewBox="${L.viewBox}"><g fill="${m[1]}">${L.d.map((d) => `<path d="${d}"/>`).join('')}</g></svg>`;
  const g = `met${++uid}`;
  return `<svg viewBox="${L.viewBox}"><defs><linearGradient id="${g}" class="metallo" x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
    <stop offset="0" stop-color="${m[0]}"/><stop offset=".38" stop-color="${m[1]}"/><stop offset=".5" stop-color="${m[2]}"/><stop offset=".62" stop-color="${m[1]}"/><stop offset="1" stop-color="${m[0]}"/>
  </linearGradient></defs><g fill="url(#${g})">${L.d.map((d) => `<path d="${d}"/>`).join('')}</g></svg>`;
}

// Icona della finestra dell'account: il suo bollino (PNG 64 px).
function avatarPng(a) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const f = g.createLinearGradient(8, 4, 56, 60);
  f.addColorStop(0, '#ffffff'); f.addColorStop(.18, a.colore); f.addColorStop(1, a.colore);
  g.fillStyle = f; g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill();
  g.fillStyle = chiaro(a.colore) ? '#1d1d1f' : '#fff'; g.font = '700 26px Inter, Segoe UI, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(iniziali(a.nome), 32, 34);
  return c.toDataURL('image/png');
}

// ---------- servizi (tessere con logo) ----------
// Icona Galleria: tre foto a ventaglio, quella davanti con un'immagine (montagna e sole).
const GAL_ICO = `<svg class="gal-ico" viewBox="16 20 88 82" aria-hidden="true">
  <defs><linearGradient id="gal-a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4a786"/><stop offset="1" stop-color="#d97757"/></linearGradient>
  <linearGradient id="gal-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3a3c"/><stop offset="1" stop-color="#1d1d1f"/></linearGradient></defs>
  <g class="f1"><rect x="26" y="30" width="56" height="56" rx="11" fill="#d1d1d6" transform="rotate(-14 54 58)"/></g>
  <g class="f2"><rect x="38" y="30" width="56" height="56" rx="11" fill="#8e8e93" transform="rotate(10 66 58)"/></g>
  <g class="f3"><rect x="30" y="34" width="60" height="58" rx="12" fill="url(#gal-b)"/>
    <circle cx="74" cy="52" r="7" fill="url(#gal-a)"/>
    <path d="M36 84 L54 62 L66 76 L74 68 L86 84 Z" fill="#fff" opacity=".92"/></g>
</svg>`;
const LIVE_ICO = `<div class="live-ico"><svg viewBox="0 0 64 64">
  <defs><linearGradient id="lvA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#48484a"/><stop offset="1" stop-color="#0b0b0c"/></linearGradient>
  <linearGradient id="lvB" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4a786"/><stop offset=".55" stop-color="#d97757"/><stop offset="1" stop-color="#b9532f"/></linearGradient></defs>
  <g class="b1"><path d="M9 6h28a7 7 0 0 1 7 7v15a7 7 0 0 1-7 7H21l-9 7v-7H9a7 7 0 0 1-7-7V13a7 7 0 0 1 7-7z" fill="url(#lvA)"/><g class="lv-logo" data-logo="chatgpt" transform="translate(13 10.5) scale(.82)"></g></g>
  <g class="b2"><path d="M27 23h28a7 7 0 0 1 7 7v15a7 7 0 0 1-7 7h-3v7l-9-7H27a7 7 0 0 1-7-7V30a7 7 0 0 1 7-7z" fill="url(#lvB)"/><g class="lv-logo" data-logo="claude" transform="translate(31 27.5) scale(.82)"></g></g>
</svg></div>`;
// Icona Team: due persone affiancate (una grafite, una terracotta) con il segno di spunta dell'accordo.
const TEAM_ICO = `<svg class="team-ico" viewBox="0 0 64 64" aria-hidden="true">
  <defs><linearGradient id="tmA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#48484a"/><stop offset="1" stop-color="#0b0b0c"/></linearGradient>
  <linearGradient id="tmB" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4a786"/><stop offset=".55" stop-color="#d97757"/><stop offset="1" stop-color="#b9532f"/></linearGradient></defs>
  <g class="p1"><circle cx="21" cy="19" r="10" fill="url(#tmA)"/><path d="M3 54c0-12 7.500-20 18-20s18 8 18 20z" fill="url(#tmA)"/></g>
  <g class="p2"><circle cx="43" cy="19" r="10" fill="url(#tmB)"/><path d="M25 54c0-12 7.500-20 18-20s18 8 18 20z" fill="url(#tmB)"/></g>
  <g class="p3"><circle cx="32" cy="50" r="10.500" fill="#fff"/><circle cx="32" cy="50" r="8" fill="#34c759"/><path d="M28.200 50.200l2.700 2.700 5-5.300" fill="none" stroke="#fff" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/></g>
</svg>`;
function riempiLogoLive(box) {
  for (const g of $$('.lv-logo', box)) {
    const L = S.loghi[g.dataset.logo]; if (!L) continue;
    const [, , w, h] = L.viewBox.split(/\s+/).map(Number);
    g.innerHTML = `<svg width="20" height="20" viewBox="${L.viewBox}"><g fill="#fff">${L.d.map((d) => `<path d="${d}"/>`).join('')}</g></svg>`;
  }
}
function disegnaServizi() {
  const box = $('#servizi');
  const ids = Object.keys(S.servizi);
  if (box.dataset.ids !== ids.join()) {
    box.dataset.ids = ids.join();
    box.innerHTML = ids.map((id) => `<button class="tile" data-serv="${id}" role="tab">
      <div class="tile-carta" data-tilt="14"><div class="logo-box"><div class="logo-gira"><div class="logo-rot">${logo(id)}</div></div></div></div>
      <div class="tile-nome"><b>${esc(S.servizi[id].nome)}</b><small></small></div></button>`).join('')
      + `<button class="tile tile-live" data-serv="live" role="tab"><div class="tile-carta" data-tilt="14"><div class="logo-box"><div class="logo-gira"><div class="logo-rot">${LIVE_ICO}</div></div></div>
        <span class="live-dots" aria-hidden="true"><i></i><i></i><i></i></span><b class="live-nuove" hidden></b></div>
      <div class="tile-nome"><b>Live</b><small>Claude ↔ Codex</small></div></button>`
      + `<button class="tile tile-gal" data-serv="galleria" role="tab"><div class="tile-carta" data-tilt="14"><div class="logo-box"><div class="logo-gira"><div class="logo-rot">${GAL_ICO}</div></div></div></div>
      <div class="tile-nome"><b>Galleria</b><small>Immagini di Sol</small></div></button>`
      + `<button class="tile tile-team" data-serv="team" role="tab"><div class="tile-carta" data-tilt="14"><div class="logo-box"><div class="logo-gira"><div class="logo-rot">${TEAM_ICO}</div></div></div></div>
      <div class="tile-nome"><b>Team</b><small>Lavora con un amico</small></div></button>` + '<i class="puntino"></i>';
    riempiLogoLive(box);
    window.LIVE?.aggiornaTile(); window.TEAM?.aggiornaTile();
  }
  box.classList.add('scelto');
  for (const t of $$('.tile', box)) {
    t.classList.toggle('attivo', t.dataset.serv === scelto);
    t.setAttribute('aria-selected', t.dataset.serv === scelto);
    if (PAGINE.includes(t.dataset.serv)) continue;
    const n = S.account.filter((a) => a.servizio === t.dataset.serv && !eFinito(a)).length;
    const ap = S.account.filter((a) => a.servizio === t.dataset.serv && S.aperti.includes(a.id)).length;
    t.querySelector('small').textContent = n ? `${n} account${ap ? ` · ${ap} apert${ap === 1 ? 'o' : 'i'}` : ''}` : 'Nessun account';
    t.classList.toggle('attivo', t.dataset.serv === scelto);
    t.setAttribute('aria-selected', t.dataset.serv === scelto);
  }
  requestAnimationFrame(spostaPuntino);
}
function spostaPuntino() {
  const t = $(`.tile[data-serv="${scelto}"] .tile-carta`), p = $('.puntino'); if (!t || !p) return;
  const box = $('#servizi').getBoundingClientRect(), r = t.getBoundingClientRect(), k = box.width / ($('#servizi').offsetWidth || box.width) || 1;
  p.style.transform = `translateX(${(r.left - box.left + r.width / 2) / k - 3}px)`;
}
$('#servizi').addEventListener('click', (e) => {
  const t = e.target.closest('.tile'); if (!t) return;
  const g = t.querySelector('.logo-gira'); g.classList.remove('gira'); void g.offsetWidth; g.classList.add('gira');
  const [x, y] = centro(t.querySelector('.tile-carta'));
  FX.scoppio(x, y, coloriScoppio(t.dataset.serv), t.dataset.serv === scelto ? .7 : 1.1);
  if (t.dataset.serv !== scelto) scegli(t.dataset.serv);
});
$('#servizi').addEventListener('animationend', (e) => e.target.classList.remove('gira'));
async function scegli(id) {
  scelto = id; localStorage.setItem('servizio', id);
  tinta(id, $(`.tile[data-serv="${id}"] .tile-carta`));
  disegnaServizi();
  $$('#account > *').forEach((c, i) => { c.style.animationDelay = `${i * 20}ms`; c.classList.add('esce'); });
  await sleep(200);
  disegnaElenco(true);
  codexBarra();
}

// ---------- elenco account ----------
function disegnaElenco(forza) {
  if (typeof LIVE === 'undefined' || typeof GAL === 'undefined' || typeof TEAM === 'undefined') return; // live.js, galleria.js e team.js non ancora caricati
  if (scelto === 'team') { LIVE.nascondi(); GAL.nascondi(); TEAM.mostra(); return; }
  TEAM.nascondi();
  if (scelto === 'live') { GAL.nascondi(); LIVE.mostra(); return; }
  if (scelto === 'galleria') { LIVE.nascondi(); GAL.mostra(); return; }
  LIVE.nascondi(); GAL.nascondi();
  const s = S.servizi[scelto];
  const lista = S.account.filter((a) => a.servizio === scelto && !eFinito(a));
  disegnaArchivio(S.account.filter((a) => a.servizio === scelto && eFinito(a)));
  $('#account').classList.toggle('compatta', vista === 'compatta');
  $$('[data-vista]').forEach((b) => b.classList.toggle('on', b.dataset.vista === vista));
  const f = scelto + '|' + lista.map((a) => a.id).join();
  const nuovo = forza || f !== firma;
  firma = f;
  const ap = lista.filter((a) => S.aperti.includes(a.id)).length;
  const testa = $('.testa');
  $('#titolo').innerHTML = lista.length ? `Account <span>${esc(s.nome)}</span>` : `Il primo account <span>${esc(s.nome)}</span>`;
  $('#sotto').textContent = lista.length
    ? (scelto === 'chatgpt' ? (S.piattaforma?.codex === false ? 'Clicca un account: si apre ChatGPT con quell\'account (installa Codex per usarlo anche lì)' : S.piattaforma?.codexApp === false ? 'Clicca un account: Codex passa a quell\'account' : 'Clicca un account: si riapre la tua app Codex con quell\'account') : ap ? `${ap} ${ap === 1 ? 'finestra aperta' : 'finestre aperte'} · clicca un account per entrare` : 'Clicca un account: si apre già loggato')
    : 'Aggiungilo, fai il login una volta nella sua finestra e resta salvato. Niente più codici via email.';
  if (nuovo) { testa.classList.remove('cambia'); void testa.offsetWidth; testa.classList.add('cambia'); }

  if (!nuovo) { // aggiorna solo le parti che cambiano, senza rifare le schede (le animazioni in corso restano)
    for (const a of lista) {
      const c = $(`.card[data-id="${a.id}"]`); if (!c) continue;
      c.style.setProperty('--c', a.colore);
      c.querySelector('.nome').textContent = a.nome;
      c.querySelector('.nota').textContent = a.nota || '';
      const av = c.querySelector('.avatar'), ea = etichettaAvatar(a);
      av.style.setProperty('--c', a.colore); av.style.setProperty('--t', chiaro(a.colore) ? '#1d1d1f' : '#fff');
      av.querySelector('.av-txt').textContent = ea.testo; av.className = `avatar ${ea.classe}`; av.title = ea.titolo;
      const an = av.querySelector('.anello'), nuovo = anelloHtml(a);
      if (an && nuovo) { const t = document.createElement('div'); t.innerHTML = nuovo; const n = t.firstChild; an.setAttribute('class', n.getAttribute('class')); an.querySelector('.a-arco').setAttribute('style', n.querySelector('.a-arco').getAttribute('style')); }
      else if (!an && nuovo) av.insertAdjacentHTML('afterbegin', nuovo); else if (an && !nuovo) an.remove();
      c.classList.toggle('consigliata', consigliato()?.id === a.id);
      controllaRicarica(a);
      c.querySelector('.stato').outerHTML = statoHtml(a);
      const u = c.querySelector('.uso'), h = firmaUso(a);
      if (u && u.dataset.f !== h) u.outerHTML = usoHtml(a);
      const cr = c.querySelector('.codex-riga'), hc = firmaCodex(a);
      if (cr && cr.dataset.f !== hc) cr.outerHTML = codexHtml(a);
    }
    return;
  }
  const cons = consigliato()?.id;
  lista.forEach((a) => rimastoPrima.set(a.id, rimasto(a.uso?.cinque)));
  $('#account').innerHTML = lista.map((a, i) => `<div class="card entra${a.id === cons ? ' consigliata' : ''}" role="button" tabindex="0" data-id="${a.id}" data-tilt="5" style="--c:${a.colore};animation-delay:${60 + i * 55}ms">
      <span class="pill-consigliata">Consigliato ora</span>
      ${avatarHtml(a)}
      <div class="info"><div class="nome">${esc(a.nome)}</div><div class="nota">${esc(a.nota || '')}</div>${statoHtml(a)}</div>
      <button class="vai" data-apri="${a.id}" tabindex="-1"><span>Apri</span><svg viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6"/></svg></button>
      ${usoHtml(a)}${codexHtml(a)}
      <button class="menu-btn" data-modifica="${a.id}" title="Modifica" tabindex="-1"><svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button>
    </div>`).join('') + `<button class="nuova entra" id="nuova" style="animation-delay:${60 + lista.length * 55}ms">
      <span class="piu"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></span>
      <span><b>Aggiungi account</b><small>${esc(s.nome)} · login una volta sola</small></span></button>`;
}
// ---------- utilizzo: limite 5 ore e limite settimanale ----------
const firmaUso = (a) => JSON.stringify([a.uso || null, S.inLettura?.includes(a.id), rimasto(a.uso?.cinque), rimasto(a.uso?.settimana), consigliato()?.id === a.id]);
function traTempo(ms) {
  const m = Math.max(0, Math.ceil(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  if (h < 24) return r && h < 6 ? `${h} h ${r} min` : `${h} h`;
  return `${Math.round(h / 24)} g`;
}
function azzera(b, settimana) {
  if (b?.reset) {
    if (b.reset <= Date.now()) return 'di nuovo pieno';
    if (!settimana) { const m = Math.ceil((b.reset - Date.now()) / 60000); return `↻ ${m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`}`; }
    return b.reset - Date.now() > 86400000
      ? new Date(b.reset).toLocaleDateString('it-IT', { weekday: 'short' }) + ' ' + new Date(b.reset).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })
      : `tra ${traTempo(b.reset - Date.now())}`;
  }
  return b?.resetTesto ? b.resetTesto.replace(/^(resets?|si azzera)\s*/i, '') : '';
}
// Quanto RIMANE di un limite (0-100). Se l'ora di azzeramento è passata è di nuovo tutto disponibile.
const rimasto = (b) => (b?.pct == null ? null : b.reset && b.reset <= Date.now() ? 100 : Math.max(0, 100 - b.pct));
function barra(nome, b, settimana, vecchio) {
  // Come nell'app Codex: si mostra quanto RIMANE (barra piena = tutto disponibile).
  const r = rimasto(b);
  const liv = r == null ? '' : r <= 5 ? ' pieno' : r <= 20 ? ' alto' : '';
  return `<div class="riga-uso${liv}${vecchio ? ' vecchio' : ''}" style="--p:${r ?? 0}" title="${r == null ? '' : `${Math.round(r)}% rimasto (${Math.round(b.pct)}% usato)`}">
    <span class="et">${nome}</span><span class="traccia"><i></i></span><b>${r == null ? '—' : Math.round(r) + '%'}</b><small title="${settimana ? '' : 'Torna al 100% tra questo tempo'}" data-reset="${b?.reset || ''}" data-sett="${settimana ? 1 : ''}">${esc(azzera(b, settimana))}</small></div>`;
}
function usoHtml(a) {
  const s = S.servizi[a.servizio], u = a.uso || {}, legge = S.inLettura?.includes(a.id);
  if (!s?.uso) return '';
  const f = esc(firmaUso(a));
  const quandoLetto = u.errore === 'login' ? 'accesso scaduto' : u.errore ? 'non aggiornato' : lettoTesto(u.letto);
  const ricarica = `<button class="mini" data-ricarica="${a.id}" data-letto-t="${u.errore ? '' : u.letto || ''}" title="Aggiorna l'utilizzo${quandoLetto ? ` (${esc(quandoLetto)})` : ''}"><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4.5h-4.5"/></svg></button>`;
  const pagina = a.servizio === 'chatgpt' ? '' : `<button class="mini testo" data-pagina="${a.id}" title="Apri la pagina Utilizzo">Pagina ↗</button>`;
  const avviso = (t, conPagina) => `<div class="uso solo" data-f="${f}"><span class="uso-msg">${t}</span>${conPagina ? pagina : ''}${legge ? '<span class="gira-mini"></span>' : ''}</div>`;
  if (u.errore === 'codex') return avviso('Aprilo in Codex e accedi: poi qui vedi l\'utilizzo');
  if (u.errore === 'mai' && !u.cinque) return avviso('Fai il login la prima volta: poi qui vedi l\'utilizzo');
  if (u.errore === 'chrome') return avviso('Con Chrome l\'utilizzo non si legge da qui', true);
  if (!u.cinque && !u.settimana) {
    if (legge) return `<div class="uso carica" data-f="${f}">${barra('5 ore', null)}${barra('Settimana', null, true)}</div>`;
    if (u.errore === 'login') return avviso('Accesso scaduto: aprilo e rifai il login');
    if (u.errore) return avviso(`Utilizzo non disponibile ${ricarica}`, true);
    return avviso(`Utilizzo non ancora letto ${ricarica}`);
  }
  const vecchio = !!u.errore;
  return `<div class="uso${legge ? ' carica' : ''}" data-f="${f}">
    ${barra('5 ore', u.cinque, false, vecchio)}${barra('Settimana', u.settimana, true, vecchio)}
    ${graficoHtml(u.giorni, ricarica + pagina) || `<div class="uso-piede">${ricarica}${pagina}</div>`}
    ${u.errore ? `<div class="uso-avviso">${u.errore === 'login' ? 'Accesso scaduto' : 'Non aggiornato'}</div>` : ''}
  </div>`;
}
// Consumo degli ultimi 7 giorni (token, da Codex): una serie, barre sottili, oggi più scuro, valore al passaggio del mouse.
const numeroBreve = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} mld` : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} mln` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(Math.round(n))).replace('.', ',');
function graficoHtml(giorni, pulsanti = '') {
  if (!Array.isArray(giorni) || !giorni.length) return '';
  const mappa = new Map(giorni.map((g) => [g.d, g.t]));
  const sette = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    sette.push({ k, t: mappa.get(k) || 0, nome: i === 0 ? 'oggi' : i === 1 ? 'ieri' : d.toLocaleDateString('it-IT', { weekday: 'short' }) });
  }
  const max = Math.max(...sette.map((g) => g.t), 1), tot = sette.reduce((s, g) => s + g.t, 0), oggi = sette[6].t;
  return `<div class="grafico" title="">
    <div class="g-testa"><span>Oggi <b>${numeroBreve(oggi)}</b> token</span><span class="g-dx">7 giorni ${numeroBreve(tot)}${pulsanti}</span></div>
    <div class="g-barre">${sette.map((g, i) => `<span class="g-col${i === 6 ? ' oggi' : ''}" data-tip="${esc(g.nome)}: ${numeroBreve(g.t)} token"><i style="--h:${Math.max(g.t ? 6 : 0, Math.round((g.t / max) * 100))}%"></i><small>${esc(g.nome.length > 4 ? g.nome.slice(0, 3) : g.nome)}</small></span>`).join('')}</div>
  </div>`;
}
// Account consigliato da usare adesso: tra quelli con margine (5 ore > 5%, settimana > 2%), prima quello
// il cui abbonamento finisce prima (va usato prima che scada), poi quello con più 5 ore rimaste.
function consigliato() {
  const l = S.account.filter((a) => a.servizio === scelto && a.uso && rimasto(a.uso.cinque) != null)
    .filter((a) => rimasto(a.uso.cinque) > 5 && (rimasto(a.uso.settimana) ?? 100) > 2 && !(fineAbbonamento(a) && fineAbbonamento(a) <= Date.now()));
  if (l.length < 2) return l[0] && S.account.filter((a) => a.servizio === scelto).length > 1 ? l[0] : null;
  return l.sort((x, y) => (fineAbbonamento(x) || 9e15) - (fineAbbonamento(y) || 9e15) || rimasto(y.uso.cinque) - rimasto(x.uso.cinque))[0];
}
// Anello intorno al bollino: quanto resta delle 5 ore.
function anelloHtml(a) {
  const r = rimasto(a.uso?.cinque);
  if (r == null) return '';
  const C = 2 * Math.PI * 31;
  return `<svg class="anello${r <= 5 ? ' pieno' : r <= 20 ? ' alto' : ''}" viewBox="0 0 70 70" aria-hidden="true"><circle class="a-fondo" cx="35" cy="35" r="31"/><circle class="a-arco" cx="35" cy="35" r="31" style="stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${(C * (1 - r / 100)).toFixed(1)}"/></svg>`;
}
// Effetto quando un limite si ricarica (il rimasto sale di colpo).
const rimastoPrima = new Map();
function controllaRicarica(a) {
  const r = rimasto(a.uso?.cinque), p = rimastoPrima.get(a.id);
  rimastoPrima.set(a.id, r);
  if (r == null || p == null || r - p < 30) return;
  requestAnimationFrame(() => {
    const c = $(`.card[data-id="${a.id}"]`); if (!c) return;
    c.classList.remove('ricaricata'); void c.offsetWidth; c.classList.add('ricaricata');
    const [x, y] = centro(c.querySelector('.avatar'));
    FX.scoppio(x, y, ['#34c759', '#ffffff', '#a8e6b8', a.colore, '#d1f5da'], 1.2);
    toast(`«${a.nome}» di nuovo al ${Math.round(r)}%`);
  });
}
const lettoTesto = (t) => (!t ? '' : Date.now() - t < 60000 ? 'aggiornato ora' : `aggiornato ${traTempo(Date.now() - t)} fa`);
function aggiornaTempi() {
  $$('[data-letto]').forEach((e) => { e.textContent = lettoTesto(Number(e.dataset.letto)); });
  $$('[data-letto-t]').forEach((e) => { if (e.dataset.lettoT) e.title = `Aggiorna l'utilizzo (${lettoTesto(Number(e.dataset.lettoT))})`; });
  $$('small[data-reset]').forEach((e) => { if (e.dataset.reset) e.textContent = azzera({ reset: Number(e.dataset.reset) }, !!e.dataset.sett); });
}

// ---------- Codex per account: quale account usano le sessioni di Claude quando chiamano Codex ----------
const codici = new Map(); // id -> pagina di login di Codex aperta nel browser
// Senza Codex installato un account ChatGPT si apre sul sito, in una finestra con la sua sessione.
const conCodex = (a) => a.servizio === 'chatgpt' && S.piattaforma?.codex !== false;
const firmaCodex = (a) => JSON.stringify([a.uso?.email, S.codex?.collegati.includes(a.id), S.codex?.inApp === a.id, S.codex?.ora === a.id, S.codex?.inLogin.includes(a.id), codici.get(a.id) || null]);
const ICO_CODEX = '<svg viewBox="0 0 24 24"><path d="M4 6l5 6-5 6M12 18h8"/></svg>';
const ICO_X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const nomeCodex = (id) => (id === '_app' ? (S.account.find((a) => a.id === S.codex?.doppio)?.nome || 'account principale') : id === 'altro' ? 'un\'altra cartella' : S.account.find((a) => a.id === id)?.nome || '—');
function codexHtml(a) {
  if (!conCodex(a)) return '';
  const f = esc(firmaCodex(a)), coll = S.codex?.collegati.includes(a.id), cod = codici.get(a.id);
  if (S.codex?.inLogin.includes(a.id) || cod) {
    return `<div class="codex-riga login" data-f="${f}"><span class="cx-ico">${ICO_CODEX}</span>
      <span class="cx-testo" title="Nel browser scegli l'account «${esc(a.nome)}» e conferma: qui si collega da solo">${cod ? 'Accedi nel browser…' : 'Apro il browser…'}</span>
      ${cod ? `<button class="mini testo" data-web-login="${a.id}" title="Riapri la pagina di login nel browser">Riapri ↗</button>` : '<span class="gira-mini"></span>'}
      <button class="mini testo" data-cx-annulla="${a.id}">Annulla</button></div>`;
  }
  return `<div class="codex-riga vuota" data-f="${f}"></div>`;
}
function codexBarra() {
  const b = $('#codex-barra');
  if (scelto !== 'chatgpt') { b.hidden = true; return; }
  b.hidden = false;
  const ora = S.codex?.ora || '_app', inApp = S.codex?.inApp || '_app';
  const u = ora === '_app' ? S.codex?.app : S.account.find((a) => a.id === ora)?.uso;
  const p = (x) => (x?.pct == null ? '—' : Math.round(Math.max(0, 100 - (x.reset && x.reset < Date.now() ? 0 : x.pct))) + '%');
  const h = JSON.stringify([ora, inApp, nomeCodex(ora), nomeCodex(inApp), p(u?.cinque), p(u?.settimana)]);
  if (b.dataset.f === h) return;
  b.dataset.f = h;
  b.innerHTML = `<span class="cx-ico">${ICO_CODEX}</span>
    <span title="Quando le sessioni di Claude chiamano Codex scelgono da sole: l'account principale finché ha almeno il 5% rimasto, poi quello con più utilizzo rimasto">Claude usa Codex in automatico · ora con</span>
    <b>${esc(nomeCodex(ora))}</b>
    <span class="cx-uso${(u?.cinque?.pct ?? 0) >= 95 ? ' pieno' : ''}">rimasto: 5 ore ${p(u?.cinque)} · settimana ${p(u?.settimana)}</span>
    <span class="cx-sep"></span><span>App Codex:</span><b>${esc(nomeCodex(inApp))}</b>
    ${inApp !== '_app' && S.codex?.principale ? '<button class="mini testo" data-cx-apri="_app">Riapri con il principale</button>' : ''}`;
}

function statoHtml(a) {
  const on = S.aperti.includes(a.id);
  let testo = on ? '<i class="vivo"></i>Finestra aperta' : esc(quando(a.usato)), badge = '';
  if (conCodex(a)) {
    const coll = S.codex?.collegati.includes(a.id);
    if (!coll && !S.codex?.inLogin.includes(a.id)) testo = 'Mai aperto in Codex';
    if (S.codex?.inApp === a.id) badge += `<span class="badge-on" title="L'app Codex è aperta con questo account${a.uso?.email ? ' · ' + esc(a.uso.email) : ''}">In Codex</span>`;
    if (S.codex?.ora === a.id) badge += '<span class="badge-claude" title="Le sessioni di Claude usano questo account per Codex">Claude</span>';
  }
  return `<div class="stato${on ? ' on' : ''}">${testo}${a.modo === 'chrome' ? '<span class="chrome">Chrome</span>' : ''}${badge}</div>`;
}
function disegna() { const pd = $('#piede-dati'); if (pd && S.dati && pd.textContent !== S.dati) pd.textContent = S.dati; disegnaServizi(); disegnaElenco(false); codexBarra(); aggiornaTempi(); disegnaCampanella(); disegnaTotale(); }

function onda(el, x, y) {
  const r = el.getBoundingClientRect(), o = document.createElement('i');
  o.className = 'onda'; o.style.left = `${x - r.left}px`; o.style.top = `${y - r.top}px`;
  el.appendChild(o); setTimeout(() => o.remove(), 750);
}
async function apri(id, x, y, web) {
  const a = S.account.find((q) => q.id === id); if (!a) return;
  if (conCodex(a)) return apriCodex(id, x, y); // ChatGPT = la tua app Codex con questo account, mai il sito
  const c = $(`.card[data-id="${id}"]`), v = c?.querySelector('.vai');
  if (c) {
    if (x == null) [x, y] = centro(c);
    onda(c, x, y);
    c.classList.add('premuta'); setTimeout(() => c.classList.remove('premuta'), 130);
    FX.scoppio(x, y, [a.colore, ...coloriScoppio(a.servizio)], .9);
    v?.classList.add('carica');
  }
  try {
    const r = await window.api.apri(id, avatarPng(a));
    if (v) { v.classList.remove('carica'); v.classList.add('fatto'); setTimeout(() => v.classList.remove('fatto'), 900); }
    if (r === 'chrome') toast(`${a.nome} si apre in Chrome, con il suo profilo`);
    else if (r === 'aperto' && !a.usato) toast(`Prima volta: fai il login di «${a.nome}» nella finestra. Poi resta salvato.`);
  } catch (e) { v?.classList.remove('carica'); toast(pulisciErrore(e), true); }
}
$('#account').addEventListener('click', (e) => {
  const wb = e.target.closest('[data-web]'); if (wb) { apri(wb.dataset.web, e.clientX, e.clientY, true); return; }
  const cp = e.target.closest('[data-copia]'); if (cp) { navigator.clipboard.writeText(cp.dataset.copia); toast('Codice copiato'); return; }
  const cc = e.target.closest('[data-cx-collega]');
  if (cc) { const a = S.account.find((x) => x.id === cc.dataset.cxCollega); FX.scoppio(e.clientX, e.clientY, coloriScoppio('chatgpt'), .5); window.api.codexCollega(a.id, avatarPng(a)).catch((err) => toast(pulisciErrore(err), true)); return; }
  const wl = e.target.closest('[data-web-login]'); if (wl) { window.api.apriWeb(codici.get(wl.dataset.webLogin)); return; }
  const ca = e.target.closest('[data-cx-annulla]'); if (ca) { codici.delete(ca.dataset.cxAnnulla); window.api.codexAnnulla(ca.dataset.cxAnnulla); disegna(); return; }
  const cs = e.target.closest('[data-cx-scollega]'); if (cs) { chiediScollega(cs.dataset.cxScollega); return; }
  const rc = e.target.closest('[data-ricarica]'); if (rc) { window.api.aggiornaUso(rc.dataset.ricarica); return; }
  const pg = e.target.closest('[data-pagina]'); if (pg) { const a = S.account.find((x) => x.id === pg.dataset.pagina); window.api.apriUso(a.id, avatarPng(a)); return; }
  if (e.target.closest('.uso, .codex-riga')) return;
  if (e.target.closest('#nuova')) { const [x, y] = [e.clientX, e.clientY]; FX.scoppio(x, y, coloriScoppio(scelto), .6); apriModulo(null); return; }
  const m = e.target.closest('[data-modifica]'); if (m) { apriModulo(m.dataset.modifica); return; }
  const c = e.target.closest('.card'); if (c) apri(c.dataset.id, e.clientX, e.clientY);
});
$('#account').addEventListener('contextmenu', (e) => { const c = e.target.closest('.card'); if (c) { e.preventDefault(); apriModulo(c.dataset.id); } });
$('#account').addEventListener('keydown', (e) => { const c = e.target.closest('.card'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); apri(c.dataset.id); } });
$('#account').addEventListener('animationend', (e) => { if (e.animationName === 'entra') { e.target.classList.remove('entra'); e.target.style.animationDelay = ''; } });

// ---------- inclinazione 3D e riflessi che seguono il mouse ----------
let sotto = null;
const metalli = new Map(); // gradiente -> { x, y, tx, ty }
addEventListener('mousemove', (e) => {
  const el = e.target.closest?.('[data-tilt]');
  if (sotto && sotto !== el) { sotto.style.setProperty('--rx', '0deg'); sotto.style.setProperty('--ry', '0deg'); }
  sotto = el;
  if (!el) return;
  const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, k = Number(el.dataset.tilt);
  el.style.setProperty('--rx', `${((.5 - y) * k).toFixed(2)}deg`); el.style.setProperty('--ry', `${((x - .5) * k).toFixed(2)}deg`);
  el.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`); el.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
});
// Il logo: banda di luce che scorre piano da sola; col mouse sopra segue il mouse e il logo ruota un po'.
let tm = 0, primaM = 0;
function giroMetallo(ora) {
  requestAnimationFrame(giroMetallo);
  if (document.hidden || (!document.hasFocus() && tm > 0)) return;
  const dt = Math.min(.05, (ora - primaM) / 1000 || 0); primaM = ora; tm += dt;
  $$('.tile').forEach((t, i) => {
    const gr = t.querySelector('.metallo'), rot = t.querySelector('.logo-rot'); if (!gr) return;
    let st = metalli.get(t); if (!st) { st = { x: 0, rot: 0 }; metalli.set(t, st); }
    const hover = t.matches(':hover'), carta = t.querySelector('.tile-carta');
    let tx, tr;
    if (hover) {
      const gx = parseFloat(carta.style.getPropertyValue('--gx')) / 100 || .5, gy = parseFloat(carta.style.getPropertyValue('--gy')) / 100 || .5;
      tx = (gx + gy - 1) * .9; tr = (gx - .5) * 28 + Math.sin(tm * 1.4) * 4;
    } else {
      const fase = (tm * .35 + i * .5) % 2.4; // passa la luce, poi una pausa
      tx = fase < 1.2 ? -1 + fase / 1.2 * 2 : 1; tr = Math.sin(tm * .6 + i) * 3;
    }
    st.x = hover ? st.x + (tx - st.x) * Math.min(1, dt * 10) : tx; st.rot += (tr - st.rot) * Math.min(1, dt * 6);
    gr.setAttribute('gradientTransform', `translate(${st.x.toFixed(3)} ${st.x.toFixed(3)})`);
    rot.style.setProperty('--rot', `${st.rot.toFixed(2)}deg`);
  });
}
requestAnimationFrame(giroMetallo);

// ---------- fogli: uno solo alla volta ----------
function mostraFoglio(id) {
  $('#velo').hidden = !id;
  $$('.foglio').forEach((p) => { p.hidden = p.id !== id; });
}
function apriModulo(id) {
  const a = id ? S.account.find((x) => x.id === id) : null;
  const sv = a ? a.servizio : S.servizi[scelto] ? scelto : 'chatgpt';
  const usati = new Set(S.account.map((x) => x.colore));
  modulo = { id: a?.id, servizio: sv, colore: a ? a.colore : (COLORI.find((c) => !usati.has(c)) || COLORI[0]), modo: a ? a.modo : 'integrata' };
  $('#f-kicker').textContent = a ? 'Modifica account' : 'Nuovo account';
  $('#f-titolo').textContent = a ? a.nome : 'Aggiungi un account';
  $('#f-salva').textContent = a ? 'Salva' : 'Aggiungi';
  $('#f-elimina').hidden = !a;
  $('#f-scollega').hidden = !(a && conCodex(a) && S.codex?.collegati.includes(a.id));
  $('#f-nome').value = a ? a.nome : '';
  $('#f-nota').value = a ? a.nota || '' : '';
  modulo.scad = a?.scadenzaManuale || null;
  $('#f-scad').value = modulo.scad ? valoreData(modulo.scad) : '';
  $('#f-scad-info').textContent = a?.scadenza?.t ? `letta dal sito: ${new Date(a.scadenza.t).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })} (vale questa)` : a?.scadenza?.errore === 'login' ? 'il sito non è loggato in questa finestra: scrivila qui' : 'si legge da sola dal sito; se non la trova scrivila qui';
  $('#f-servizi').innerHTML = '<i class="cursore"></i>' + Object.entries(S.servizi).map(([k, s]) => `<button type="button" class="seg" data-serv="${k}" ${a && k !== a.servizio ? 'disabled' : ''}>${logo(k, { metallo: false })}${esc(s.nome)}</button>`).join('');
  $('#f-colori').innerHTML = COLORI.map((c, i) => `<button type="button" class="colore" data-col="${c}" style="--c:${c}" title="${NOMI_COLORI[i]}"></button>`).join('');
  mostraFoglio('modulo');
  aggiornaModulo();
  setTimeout(() => $('#f-nome').focus(), 80);
}
function aggiornaModulo() {
  $$('#f-servizi .seg').forEach((b) => b.classList.toggle('attivo', b.dataset.serv === modulo.servizio));
  const att = $('#f-servizi .seg.attivo'), cur = $('#f-servizi .cursore');
  if (att) { cur.style.width = `${att.offsetWidth}px`; cur.style.transform = `translateX(${att.offsetLeft}px)`; }
  $$('#f-colori .colore').forEach((b) => b.classList.toggle('attivo', b.dataset.col === modulo.colore));
  $$('#f-modi .modo').forEach((b) => { b.classList.toggle('attivo', b.dataset.modo === modulo.modo); b.disabled = b.dataset.modo === 'chrome' && !S.chrome; });
  const av = $('#f-avatar');
  av.style.setProperty('--c', modulo.colore); av.style.setProperty('--t', chiaro(modulo.colore) ? '#1d1d1f' : '#fff');
  av.innerHTML = `${esc(iniziali($('#f-nome').value || S.servizi[modulo.servizio].nome))}<span class="badge">${logo(modulo.servizio, { metallo: false })}</span>`;
}
$('#f-servizi').addEventListener('click', (e) => { const b = e.target.closest('[data-serv]'); if (!b || b.disabled) return; modulo.servizio = b.dataset.serv; aggiornaModulo(); });
$('#f-colori').addEventListener('click', (e) => {
  const b = e.target.closest('[data-col]'); if (!b) return;
  modulo.colore = b.dataset.col; aggiornaModulo();
  const av = $('#f-avatar'); av.style.transform = 'scale(1.12) rotate(-6deg)'; setTimeout(() => { av.style.transform = ''; }, 160);
});
$('#f-modi').addEventListener('click', (e) => { const b = e.target.closest('[data-modo]'); if (!b || b.disabled) return; modulo.modo = b.dataset.modo; aggiornaModulo(); });
$('#f-nome').addEventListener('input', aggiornaModulo);
// Clic sul bollino senza data: si apre la scheda direttamente sul campo «Fine abbonamento».
document.addEventListener('click', (e) => {
  const av = e.target.closest('.card .avatar.senza-data'); if (!av) return;
  e.stopPropagation(); e.preventDefault();
  apriModulo(av.closest('.card').dataset.id);
  setTimeout(() => { const f = $('#f-scad'); f.focus(); f.closest('.scad-riga').classList.add('evidenza'); setTimeout(() => f.closest('.scad-riga').classList.remove('evidenza'), 1400); }, 150);
}, true);
const valoreData = (t) => { const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
$$('.pill-scad').forEach((b) => b.addEventListener('click', () => {
  const g = Number(b.dataset.scad);
  $('#f-scad').value = g ? valoreData(Date.now() + g * 86400000) : '';
  b.classList.remove('premuto'); void b.offsetWidth; b.classList.add('premuto');
}));
$('#f-annulla').addEventListener('click', () => mostraFoglio(null));
$('#modulo').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nome = $('#f-nome').value.trim();
  if (!nome) { $('#f-nome').focus(); toast('Scrivi un nome per l\'account', true); return; }
  const sc = $('#f-scad').value ? new Date($('#f-scad').value).getTime() : null;
  const d = { nome, nota: $('#f-nota').value, colore: modulo.colore, modo: modulo.modo, scadenzaManuale: Number.isFinite(sc) ? sc : null };
  const [x, y] = centro($('#f-salva'));
  try {
    if (modulo.id) { await window.api.modifica({ id: modulo.id, ...d }); toast('Salvato'); }
    else {
      if (modulo.servizio !== scelto) { scelto = modulo.servizio; localStorage.setItem('servizio', scelto); }
      await window.api.aggiungi({ servizio: modulo.servizio, ...d });
      toast(`«${nome}» aggiunto: cliccalo e fai il login la prima volta`);
    }
    FX.scoppio(x, y, [modulo.colore, ...coloriScoppio(modulo.servizio)], 1);
    mostraFoglio(null);
  } catch (err) { toast(pulisciErrore(err), true); }
});
let confermaPer = 'elimina';
function chiediChiudiCodex(id) {
  modulo = { id };
  confermaPer = 'codex';
  $('#c-kicker').textContent = 'App Codex';
  $('#c-titolo').innerHTML = 'Riaprire Codex con <span id="c-nome"></span>?';
  $('#c-nome').textContent = id === '_app' ? 'l\'account principale' : `«${nomeCodex(id)}»`;
  $('#c-testo').innerHTML = 'Codex è aperto: lo chiudo e lo riapro con questo account. Se in Codex sta lavorando a qualcosa, quel lavoro si ferma. Le chat restano salvate.';
  $('#c-cartella').textContent = S.codex?.collegati.includes(id) || id === '_app' ? 'Cambia solo l\'account: le chat di Codex restano tutte.' : 'La prima volta Codex ti chiede di accedere con questo account. Le chat restano tutte.';
  $('#c-ok').textContent = 'Chiudi e riapri';
  mostraFoglio('conferma');
}
function chiediScollega(id) {
  const a = S.account.find((x) => x.id === id); if (!a) return;
  modulo = { id };
  confermaPer = 'scollega';
  $('#c-kicker').textContent = 'Scollega Codex';
  $('#c-titolo').innerHTML = `Scollegare Codex da <span id="c-nome"></span>?`;
  $('#c-nome').textContent = `«${a.nome}»`;
  $('#c-testo').innerHTML = 'Cancelli il login di Codex di questo account su questo PC: per usarlo di nuovo dovrai riaccedere. Le chat di Codex non si toccano.';
  $('#c-cartella').textContent = `Si cancella dati\\codex\\${a.id}\\auth.json (solo il login).`;
  $('#c-ok').textContent = 'Scollega';
  mostraFoglio('conferma');
}
$('#f-elimina').addEventListener('click', () => {
  const a = S.account.find((x) => x.id === modulo.id); if (!a) return;
  confermaPer = 'elimina';
  $('#c-kicker').textContent = 'Elimina account';
  $('#c-titolo').innerHTML = 'Eliminare <span id="c-nome"></span>?';
  $('#c-testo').innerHTML = 'Lo togli dall\'app e cancelli la sua sessione salvata su questo PC, quindi esci dall\'account. L\'account sul sito <b>non</b> viene toccato: potrai riaggiungerlo e rifare il login.';
  $('#c-ok').textContent = 'Elimina';
  $('#c-nome').textContent = `«${a.nome}»`;
  $('#c-cartella').textContent = `Si cancella la cartella dati\\${a.modo === 'chrome' ? `chrome\\${a.id}` : `app\\Partitions\\acc-${a.id}`}${S.codex?.collegati.includes(a.id) ? ` e dati\\codex\\${a.id} (il suo login di Codex)` : ''}${S.aperti.includes(a.id) ? '; si chiude la sua finestra aperta.' : '.'}`;
  mostraFoglio('conferma');
});
$('#c-annulla').addEventListener('click', () => (confermaPer === 'elimina' ? apriModulo(modulo.id) : mostraFoglio(null)));
$('#c-ok').addEventListener('click', async () => {
  const a = S.account.find((x) => x.id === modulo.id);
  if (confermaPer === 'codex') { mostraFoglio(null); toast('Chiudo Codex…'); apriCodex(modulo.id, null, null, true); return; }
  if (confermaPer === 'scollega') { mostraFoglio(null); try { await window.api.codexScollega(modulo.id); toast(`Codex scollegato da «${a?.nome}»`); } catch (err) { toast(pulisciErrore(err), true); } return; }
  const c = $(`.card[data-id="${modulo.id}"]`);
  try {
    mostraFoglio(null);
    if (c) { const [x, y] = centro(c); c.classList.add('esce'); FX.scoppio(x, y, ['#ff3b30', '#8e8e93', '#c7c7cc'], .8); await sleep(200); }
    await window.api.elimina(modulo.id);
    toast(`«${a?.nome || 'Account'}» eliminato`);
  } catch (err) { toast(pulisciErrore(err), true); }
});
$('#velo').addEventListener('mousedown', (e) => { if (e.target.id === 'velo') mostraFoglio(null); });

// ---------- comandi ----------
$$('[data-win]').forEach((b) => b.addEventListener('click', () => window.api.finestra(b.dataset.win)));
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#velo').hidden) { mostraFoglio(null); return; }
  if (!$('#velo').hidden || e.ctrlKey || e.altKey || e.target.closest('input')) return;
  const ids = [...Object.keys(S.servizi), ...PAGINE], lista = S.account.filter((a) => a.servizio === scelto && !eFinito(a));
  if (/^[1-9]$/.test(e.key)) { const a = lista[Number(e.key) - 1]; if (a) apri(a.id); }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const n = ids[(ids.indexOf(scelto) + (e.key === 'ArrowLeft' ? -1 : 1) + ids.length) % ids.length];
    $(`.tile[data-serv="${n}"]`)?.click();
  } else if (e.key === 'n' || e.key === 'N') apriModulo(null);
});
addEventListener('resize', spostaPuntino);
const fermo = () => document.body.classList.toggle('fermo', !document.hasFocus() || document.hidden);
addEventListener('focus', fermo); addEventListener('blur', fermo); document.addEventListener('visibilitychange', fermo);
setInterval(() => { if (document.hasFocus()) disegna(); }, 60000);

// Apri l'app Codex con un account (anche dalla barra in alto: '_app' = account principale)
async function apriCodex(id, x, y, chiudiPrima) {
  const c = $(`.card[data-id="${id}"]`);
  if (c && x == null) [x, y] = centro(c);
  try {
    const r = await window.api.codexApri(id, !!chiudiPrima);
    if (r?.occupato) return;
    if (r?.aperta) { chiediChiudiCodex(id); return; }
    if (c) { onda(c, x, y); c.classList.add('premuta'); setTimeout(() => c.classList.remove('premuta'), 130); }
    if (x != null) FX.scoppio(x, y, coloriScoppio('chatgpt'), 1);
    if (r?.soloLogin) {
      // Senza app desktop di Codex: il login di Codex ora è quello di questo account (vale per il comando codex).
      if (r.primaVolta) { toast(`Accedi a Codex con «${nomeCodex(id)}»: si apre il login nel browser`); window.api.codexCollega(id).catch((err) => toast(pulisciErrore(err), true)); }
      else { riepilogoApertura(id, 'Codex ora usa'); }
      return;
    }
    if (r?.primaVolta) toast(`Si apre Codex: la prima volta accedi con l'account di «${nomeCodex(id)}» (il login si apre nel browser)`);
    else riepilogoApertura(id);
  } catch (err) { toast(pulisciErrore(err), true); }
}
// Riepilogo lampo (circa 1,6 s) mentre Codex si riapre: account, quanto resta, fine abbonamento, consumo di oggi.
function riepilogoApertura(id, intro = 'Apro Codex con') {
  const a = S.account.find((x) => x.id === id);
  if (!a) { toast(`Apro Codex con ${id === '_app' ? 'l\'account principale' : `«${nomeCodex(id)}»`}`); return; }
  const u = a.uso || {}, r5 = rimasto(u.cinque), rs = rimasto(u.settimana), fine = fineAbbonamento(a);
  const oggiK = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const oggi = Array.isArray(u.giorni) ? u.giorni.find((g) => g.d === oggiK)?.t || 0 : null;
  const dato = (v, n, cls = '') => `<div class="ap-dato ${cls}"><b>${v}</b><small>${n}</small></div>`;
  const livello = (r) => (r == null ? '' : r <= 5 ? 'rosso' : r <= 20 ? 'arancio' : '');
  document.querySelector('.apertura')?.remove();
  const el = document.createElement('div');
  el.className = 'apertura';
  el.innerHTML = `<div class="ap-carta">
      <div class="ap-av">${avatarHtml(a)}</div>
      <div class="ap-testo"><small>${intro}</small><b>${esc(a.nome)}</b></div>
      <div class="ap-dati">
        ${dato(r5 == null ? '—' : Math.round(r5) + '%', '5 ore', livello(r5))}
        ${dato(rs == null ? '—' : Math.round(rs) + '%', 'settimana', livello(rs))}
        ${fine ? dato(contaRovescia(fine), 'abbonamento', fine - Date.now() < 3 * 864e5 ? 'arancio' : '') : ''}
        ${oggi != null ? dato(numeroBreve(oggi), 'token oggi') : ''}
      </div>
      <i class="ap-tempo"></i>
    </div>`;
  document.body.appendChild(el);
  const via = () => { if (!el.isConnected) return; el.classList.add('via'); setTimeout(() => el.remove(), 320); };
  el.addEventListener('click', via);
  setTimeout(via, 1600);
}
document.addEventListener('click', (e) => {
  const u = e.target.closest('[data-cx-apri]'); if (!u) return;
  e.stopPropagation();
  apriCodex(u.dataset.cxApri, e.clientX, e.clientY);
}, true);
window.api.suCodexLogin((m) => {
  const a = S.account.find((x) => x.id === m.id);
  if (m.url) { codici.set(m.id, m.url); toast(`Si è aperto il browser: entra con l'account di «${a?.nome}» e conferma`); }
  if (m.fatto) { codici.delete(m.id); toast(`Codex collegato a «${a?.nome}»: ora Claude può usarlo e cliccando la scheda apri Codex con questo account`); }
  if (m.errore) { codici.delete(m.id); toast(`Codex: ${m.errore}`, true); }
  disegna();
});
window.api.suStato((s) => { S = s; if (!S.servizi[scelto] && !PAGINE.includes(scelto)) scelto = Object.keys(S.servizi)[0]; disegna(); });
const primoStato = () => window.api.stato().then((s) => { S = s; if (!S.servizi[scelto] && !PAGINE.includes(scelto)) scelto = Object.keys(S.servizi)[0]; tinta(scelto, null); disegnaServizi(); disegnaElenco(true); codexBarra(); disegnaCampanella(); disegnaTotale(); if (S.dati) $('#piede-dati').textContent = S.dati; fermo(); });
// Dopo che tutti gli script (live.js, galleria.js) sono caricati.
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', primoStato); else primoStato();


// ---------- archivio: account con l'abbonamento finito ----------
const dataBreve = (t) => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
function disegnaArchivio(fin) {
  const box = $('#archivio');
  if (!fin.length) { box.hidden = true; box.innerHTML = ''; box.dataset.f = ''; return; }
  box.hidden = false;
  fin.sort((x, y) => fineArch(y) - fineArch(x));
  const f = JSON.stringify([fin.map((a) => [a.id, a.nome, a.colore, fineArch(a), a.creato, !!a.persoPlus]), archAperto]);
  if (box.dataset.f === f) return;
  box.dataset.f = f;
  box.innerHTML = `<button class="arch-testa${archAperto ? '' : ' chiusa'}" id="arch-testa"><span>Account finiti</span><small>${fin.length}</small><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>
    <div class="arch-lista${archAperto ? '' : ' chiusa'}"><div>${fin.map((a) => {
      const fine = fineArch(a), dal = a.creato || null, giorni = dal ? Math.max(1, Math.round((fine - dal) / 864e5)) : null;
      return `<div class="arch-riga" data-id="${a.id}">
        <div class="avatar arch-av" style="--c:${a.colore};--t:${chiaro(a.colore) ? '#1d1d1f' : '#fff'}"><span class="av-txt">${esc(iniziali(a.nome))}</span><span class="badge">${logo(a.servizio, { metallo: false })}</span></div>
        <div class="arch-info"><b>${esc(a.nome)}</b><small>${dal ? `dal ${dataBreve(dal)} ` : ''}al ${dataBreve(fine)}${giorni ? ` · ${giorni} ${giorni === 1 ? 'giorno' : 'giorni'}` : ''}</small></div>
        ${a.persoPlus ? '<span class="arch-tag" title="Codex vede questo account come gratuito. Se torna Plus, rientra da solo tra gli attivi.">Senza Plus</span>' : `<button class="pill-btn" data-rinnova="${a.id}" title="Hai rinnovato? Scrivi la nuova fine dell'abbonamento">Rinnova</button>`}
        <button class="menu-btn arch-menu" data-arch-modifica="${a.id}" title="Modifica o elimina"><svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button>
      </div>`;
    }).join('')}</div></div>`;
}
$('#archivio').addEventListener('click', (e) => {
  if (e.target.closest('#arch-testa')) {
    archAperto = !archAperto; localStorage.setItem('archAperto', archAperto ? '1' : '0');
    $('#arch-testa').classList.toggle('chiusa', !archAperto); $('.arch-lista').classList.toggle('chiusa', !archAperto);
    $('#archivio').dataset.f = ''; return;
  }
  const r = e.target.closest('[data-rinnova]');
  if (r) {
    apriModulo(r.dataset.rinnova);
    setTimeout(() => { const f = $('#f-scad'); f.focus(); f.closest('.scad-riga').classList.add('evidenza'); setTimeout(() => f.closest('.scad-riga').classList.remove('evidenza'), 1400); }, 150);
    return;
  }
  const m = e.target.closest('[data-arch-modifica]'); if (m) apriModulo(m.dataset.archModifica);
});
$('#f-scollega').addEventListener('click', () => { const id = modulo?.id; mostraFoglio(null); if (id) setTimeout(() => chiediScollega(id), 260); });

// ---------- vista compatta ----------
$$('[data-vista]').forEach((b) => b.addEventListener('click', () => {
  if (vista === b.dataset.vista) return;
  vista = b.dataset.vista; localStorage.setItem('vista', vista);
  $$('#account > *').forEach((c, i) => { c.style.animationDelay = `${i * 15}ms`; c.classList.add('esce'); });
  setTimeout(() => disegnaElenco(true), 180);
  const [x, y] = centro(b); FX.scoppio(x, y, coloriScoppio(scelto), .45);
}));
// In vista compatta i dettagli (grafico, quando si ricarica) compaiono in un riquadro sopra la scheda col mouse.
let popTimer = 0, popId = null;
function chiudiPop() { clearTimeout(popTimer); popId = null; const p = $('.pop-uso'); if (p) { p.classList.add('via'); setTimeout(() => p.remove(), 180); } }
$('#account').addEventListener('mouseover', (e) => {
  if (vista !== 'compatta' || document.body.classList.contains('trascino')) return;
  const c = e.target.closest('.card'); if (!c || c.dataset.id === popId) return;
  chiudiPop(); popId = c.dataset.id;
  popTimer = setTimeout(() => {
    const a = S.account.find((x) => x.id === c.dataset.id); if (!a || !c.isConnected || !c.matches(':hover')) return;
    const html = usoHtml(a); if (!html) return;
    const p = document.createElement('div'); p.className = 'pop-uso';
    p.innerHTML = `<div class="pop-testa"><b>${esc(a.nome)}</b>${a.nota ? `<small>${esc(a.nota)}</small>` : ''}</div>${html}`;
    document.body.appendChild(p);
    const r = c.getBoundingClientRect(), h = p.offsetHeight, w = p.offsetWidth;
    const sotto = r.bottom + 10 + h < innerHeight;
    p.style.left = `${Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2))}px`;
    p.style.top = `${sotto ? r.bottom + 10 : r.top - h - 10}px`;
    p.classList.add(sotto ? 'giu' : 'su');
  }, 380);
});
$('#account').addEventListener('mouseleave', chiudiPop);
$('#account').addEventListener('mouseout', (e) => { const c = e.target.closest('.card'); if (c && !c.contains(e.relatedTarget)) chiudiPop(); });

// ---------- schede da trascinare ----------
// Tieni premuto e trascina una scheda: le altre si spostano per farle posto; l'ordine resta salvato.
let tr = null, nonCliccare = 0;
const tutteCard = () => $$('#account > .card');
$('#account').addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const c = e.target.closest('.card');
  if (!c || e.target.closest('button, a, input, .uso')) return;
  tr = { c, x0: e.clientX, y0: e.clientY, id: e.pointerId, attivo: false };
});
function avviaTrascino() {
  const c = tr.c, r = c.getBoundingClientRect();
  tr.attivo = true; tr.gx = tr.x0 - r.left; tr.gy = tr.y0 - r.top;
  chiudiPop();
  c.classList.add('trascinata'); document.body.classList.add('trascino');
  try { c.setPointerCapture(tr.id); } catch { /* niente */ }
}
function posizioneBase(c) { const b = $('#account').getBoundingClientRect(); return { x: b.left + c.offsetLeft, y: b.top + c.offsetTop }; }
function muoviTrascino(e) {
  const c = tr.c, base = posizioneBase(c);
  c.style.setProperty('--dx', `${e.clientX - tr.gx - base.x}px`); c.style.setProperty('--dy', `${e.clientY - tr.gy - base.y}px`);
  const altra = tutteCard().find((x) => x !== c && (() => { const r = x.getBoundingClientRect(); return e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; })());
  if (!altra || altra === tr.ultima) return;
  tr.ultima = altra; setTimeout(() => { if (tr) tr.ultima = null; }, 260);
  const l = tutteCard(), prima = new Map(l.filter((x) => x !== c).map((x) => [x, x.getBoundingClientRect()]));
  if (l.indexOf(c) < l.indexOf(altra)) altra.after(c); else altra.before(c);
  for (const [x, r0] of prima) {
    const r1 = x.getBoundingClientRect(), dx = r0.left - r1.left, dy = r0.top - r1.top;
    if (dx || dy) x.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 320, easing: 'cubic-bezier(.2,.9,.3,1.15)' });
  }
  const b2 = posizioneBase(c);
  c.style.setProperty('--dx', `${e.clientX - tr.gx - b2.x}px`); c.style.setProperty('--dy', `${e.clientY - tr.gy - b2.y}px`);
}
addEventListener('pointermove', (e) => {
  if (!tr || e.pointerId !== tr.id) return;
  if (!tr.attivo) { if (Math.hypot(e.clientX - tr.x0, e.clientY - tr.y0) < 7) return; avviaTrascino(); }
  muoviTrascino(e);
});
function fineTrascino() {
  if (!tr) return;
  const t = tr; tr = null;
  if (!t.attivo) return;
  const c = t.c;
  nonCliccare = Date.now();
  c.classList.add('posa'); c.style.setProperty('--dx', '0px'); c.style.setProperty('--dy', '0px');
  setTimeout(() => { c.classList.remove('trascinata', 'posa'); c.style.removeProperty('--dx'); c.style.removeProperty('--dy'); }, 330);
  document.body.classList.remove('trascino');
  const ordine = tutteCard().map((x) => x.dataset.id);
  firma = scelto + '|' + ordine.join(); // il nuovo ordine è già sullo schermo: niente ridisegno
  S.account.sort((x, y) => { const i = ordine.indexOf(x.id), j = ordine.indexOf(y.id); return (i < 0 ? 1e9 : i) - (j < 0 ? 1e9 : j); });
  window.api.ordina(S.account.map((a) => a.id)).catch(() => {});
}
addEventListener('pointerup', fineTrascino);
addEventListener('pointercancel', fineTrascino);
$('#account').addEventListener('click', (e) => { if (Date.now() - nonCliccare < 350) { e.stopPropagation(); e.preventDefault(); } }, true);

// ---------- dall'icona vicino all'orologio ----------
window.api.suVai?.((m) => {
  if (m?.pagina) $(`.tile[data-serv="${m.pagina}"]`)?.click();
  if (m?.codex) {
    if (scelto !== 'chatgpt') $('.tile[data-serv="chatgpt"]')?.click();
    setTimeout(() => apriCodex(m.codex), scelto === 'chatgpt' ? 50 : 450);
  }
});


// ---------- Campanella: avvisi dello switcher (Plus perso, abbonamento finito, limite ricaricato) ----------
const ICO_NOTIF = {
  plus: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 12h7"/></svg>',
  fine: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
  libero: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/></svg>',
  ok: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.2l2.4 2.4 4.6-4.8"/></svg>',
};
const quandoNt = (t) => {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'adesso'; if (s < 3600) return `${Math.floor(s / 60)} min fa`; if (s < 86400) return `${Math.floor(s / 3600)} h fa`;
  return new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
};
let notifAperto = false;
function disegnaCampanella() {
  const l = S.notifiche || [], n = l.filter((x) => !x.letta).length, b = $('#camp-n'), c = $('#campanella');
  if (!b) return;
  const prima = Number(b.dataset.n || 0);
  b.hidden = !n; b.textContent = n > 9 ? '9+' : String(n); b.dataset.n = n;
  if (n > prima) { c.classList.remove('suona'); void c.offsetWidth; c.classList.add('suona'); }
  if (notifAperto) disegnaNotifiche();
}
function disegnaNotifiche() {
  const l = S.notifiche || [];
  $('#notif').innerHTML = `<div class="nt-testa"><b>Notifiche</b>${l.length ? '<button class="nt-svuota" id="nt-svuota">Svuota</button>' : ''}</div>
    <div class="nt-lista">${l.length ? l.map((x) => `<button class="nt-voce t-${x.tipo}${x.letta ? '' : ' nt-nuova'}" data-nt-acc="${x.account || ''}">
      <span class="nt-ico">${ICO_NOTIF[x.tipo] || ICO_NOTIF.ok}</span>
      <span class="nt-txt"><b>${esc(x.titolo)}</b><small>${esc(x.testo)}</small></span>
      <time>${quandoNt(x.t)}</time></button>`).join('') : '<div class="nt-vuota"><b>Tutto tranquillo</b>Qui ti avviso se un account perde il Plus, finisce l\'abbonamento o si ricarica.</div>'}</div>`;
}
function apriNotifiche(apri = !notifAperto) {
  notifAperto = apri;
  const p = $('#notif');
  if (apri) {
    disegnaNotifiche(); p.hidden = false; p.classList.remove('via');
    $('#campanella').classList.add('on');
    if ((S.notifiche || []).some((x) => !x.letta)) setTimeout(() => window.api.notificheLette(), 1500);
  } else {
    $('#campanella').classList.remove('on');
    p.classList.add('via'); setTimeout(() => { if (!notifAperto) p.hidden = true; }, 160);
  }
}
$('#campanella').addEventListener('click', (e) => { e.stopPropagation(); apriNotifiche(); });
document.addEventListener('click', (e) => {
  if (!notifAperto) return;
  if (e.target.closest('#nt-svuota')) { window.api.notificheSvuota(); return; }
  const v = e.target.closest('.nt-voce');
  if (v) {
    const a = S.account.find((q) => q.id === v.dataset.ntAcc);
    apriNotifiche(false);
    if (a) {
      const t = $(`.tile[data-serv="${a.servizio}"]`); if (t && scelto !== a.servizio) t.click();
      setTimeout(() => {
        if (eFinito(a) && !archAperto) $('#arch-testa')?.click();
        const el = $(`.arch-riga[data-id="${a.id}"]`) || $(`.card[data-id="${a.id}"]`);
        if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.remove('evidenzia'); void el.offsetWidth; el.classList.add('evidenzia'); }
      }, 450);
    }
    return;
  }
  if (!e.target.closest('#notif')) apriNotifiche(false);
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && notifAperto) apriNotifiche(false); });
window.api.suVai?.((v) => { if (v?.notifiche) setTimeout(() => apriNotifiche(true), 300); });

// ---------- Live: utilizzo di 5 ore rimasto, sommato su tutti gli account che Claude può usare ----------
let totPrima = null;
function disegnaTotale() {
  const box = $('#l-tot'); if (!box || !S.account) return;
  const conti = S.account.filter((a) => a.servizio === 'chatgpt' && !eFinito(a) && S.codex?.collegati?.includes(a.id) && a.uso && rimasto(a.uso.cinque) != null)
    .map((a) => ({ nome: a.nome, uso: a.uso }));
  if (S.codex?.principale && S.codex.app?.cinque) conti.unshift({ nome: 'Principale', uso: S.codex.app });
  if (!conti.length) { box.innerHTML = ''; return; }
  const ora = Date.now();
  const righe = conti.map((c) => {
    const sett = rimasto(c.uso.settimana);
    const r = sett != null && sett <= 2 ? 0 : rimasto(c.uso.cinque);
    const b = c.uso.cinque;
    return { nome: c.nome, r, ricarica: r < 100 && b?.reset > ora ? b.reset : null, settFinita: sett != null && sett <= 2 };
  });
  const tot = righe.reduce((s, x) => s + x.r, 0), max = righe.length * 100, frac = tot / max;
  const liv = frac <= .08 ? ' rosso' : frac <= .3 ? ' arancio' : '';
  const prossima = righe.filter((x) => x.ricarica && !x.settFinita).sort((x, y) => x.ricarica - y.ricarica)[0];
  const tra = prossima ? (() => { const m = Math.max(1, Math.round((prossima.ricarica - ora) / 60000)); return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m} min`; })() : null;
  const firma = JSON.stringify([Math.round(tot), righe.map((x) => [x.nome, Math.round(x.r)]), tra]);
  if (box.dataset.f === firma) return;
  box.dataset.f = firma;
  const C = 2 * Math.PI * 21;
  box.className = `l-tot${liv}`;
  box.innerHTML = `<div class="lt-anello" title="${Math.round(tot)}% rimasto su ${max}% (${righe.length} account)">
      <svg viewBox="0 0 50 50"><circle class="lt-fondo" cx="25" cy="25" r="21"/><circle class="lt-pieno" cx="25" cy="25" r="21" style="stroke-dasharray:${C};stroke-dashoffset:${C * (1 - frac)}"/></svg>
      <b id="lt-num">${Math.round(totPrima ?? tot)}%</b></div>
    <div class="lt-txt"><div class="lt-testa">5 ore, tutti gli account <i class="lt-vivo" title="Si aggiorna da solo"></i></div>
      <div class="lt-conti">${righe.map((x) => `<span title="${esc(x.nome)}${x.settFinita ? ' · settimana finita' : ''}"><em style="--p:${x.r}"></em>${esc(x.nome.replace(/^Account\s+/i, 'A'))} ${Math.round(x.r)}%</span>`).join('')}</div>
      <small>${tra ? `si ricarica ${esc(prossima.nome)} tra ${tra}` : `su ${max}% · ${righe.length} account`}</small></div>`;
  // il numero scorre dal valore di prima a quello nuovo
  const da = totPrima ?? tot, a = tot, el = $('#lt-num'), t0 = performance.now();
  totPrima = tot;
  if (Math.round(da) !== Math.round(a)) {
    box.classList.add('cambia');
    const passo = (t) => { const k = Math.min(1, (t - t0) / 700), e = 1 - (1 - k) ** 3; if (el.isConnected) el.textContent = `${Math.round(da + (a - da) * e)}%`; if (k < 1) requestAnimationFrame(passo); else box.classList.remove('cambia'); };
    requestAnimationFrame(passo);
  }
}
// Con la Live aperta l'utilizzo si rilegge ogni minuto (lo chiede Codex: gratis), e il totale si ridisegna
// ogni 15 secondi così le ricariche compaiono appena scatta l'ora.
setInterval(() => { if (document.body.classList.contains('pagina-live') && !document.hidden) window.api.aggiornaUso(); }, 60000);
setInterval(disegnaTotale, 15000);

$('#piede-dati')?.addEventListener('click', () => window.api.cartella());


// ---------- Aggiornamenti: pulsante in alto (scarica da solo, poi «Aggiorna» = riavvio già aggiornato) ----------
let AGG = null;
function disegnaAgg() {
  if (!AGG) return;
  const b = $('#agg'), v = $('#versione');
  const mostra = AGG.stato === 'scarico' || AGG.stato === 'pronto';
  b.hidden = !mostra;
  b.classList.toggle('pronto', AGG.stato === 'pronto');
  b.style.setProperty('--p', AGG.pct || 0);
  $('#agg-testo').textContent = AGG.stato === 'pronto' ? `Aggiorna alla ${AGG.nuova}` : `Scarico la ${AGG.nuova} · ${AGG.pct || 0}%`;
  b.title = AGG.stato === 'pronto' ? 'Riavvia lo switcher con la versione nuova (gli account restano)' : 'Sto scaricando la versione nuova';
  if (!v) return;
  if (!AGG.attivo) { v.textContent = `v${AGG.versione}`; v.title = 'Versione avviata dal codice: gli aggiornamenti automatici ci sono nel programma installato'; v.classList.remove('link'); return; }
  const stato = { controllo: 'controllo…', aggiornato: 'aggiornata', errore: 'non riesco a controllare', scarico: `scarico la ${AGG.nuova}…`, pronto: `${AGG.nuova} pronta`, fermo: '' }[AGG.stato] || '';
  v.textContent = `v${AGG.versione}${stato ? ` · ${stato}` : ''}`;
  v.title = 'Clic: controlla se c\'è una versione nuova';
  v.classList.add('link');
}
$('#agg').addEventListener('click', async (e) => {
  if (AGG?.stato !== 'pronto') return;
  const r = e.currentTarget.getBoundingClientRect();
  FX.scoppio(r.left + r.width / 2, r.top + r.height / 2, coloriScoppio('chatgpt'), .7);
  $('#agg-testo').textContent = 'Riavvio…';
  await window.api.aggInstalla();
});
$('#versione').addEventListener('click', async () => { if (!AGG?.attivo) return; AGG = await window.api.aggControlla(); disegnaAgg(); });
window.api.suAggiornamento((s) => { const prima = AGG?.stato; AGG = s; disegnaAgg(); if (s.stato === 'pronto' && prima !== 'pronto') toast(`Versione ${s.nuova} pronta: premi «Aggiorna» in alto`); });
window.api.aggStato().then((s) => { AGG = s; disegnaAgg(); });
