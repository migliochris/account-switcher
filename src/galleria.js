// Pagina Galleria: tutte le immagini generate da Sol (cartella generated_images di Codex), divise per giorno.
// Miniature caricate solo quando entrano in vista; un clic le apre grandi (stessa finestra della Live).
window.GAL = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let tutte = [], filtro = 'tutte', mostrate = 0, visibile = false, firma = '';
  const PASSO = 90;

  const giorno = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  function nomeGiorno(g) {
    const oggi = giorno(Date.now());
    if (g === oggi) return 'Oggi';
    if (g === oggi - 864e5) return 'Ieri';
    return new Date(g).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  }
  const filtrate = () => (filtro === 'oggi' ? tutte.filter((x) => giorno(x.t) === giorno(Date.now()))
    : filtro === 'sett' ? tutte.filter((x) => Date.now() - x.t < 7 * 864e5) : tutte);

  const osserva = new IntersectionObserver((voci) => {
    for (const v of voci) {
      if (!v.isIntersecting) continue;
      const el = v.target; osserva.unobserve(el);
      window.api.galMini(el.dataset.p).then((url) => {
        if (!url) { el.classList.add('rotta'); return; }
        const img = el.querySelector('img'); img.onload = () => el.classList.add('pronta'); img.src = url;
      }).catch(() => el.classList.add('rotta'));
    }
  }, { root: null, rootMargin: '600px 0px' });
  const fine = new IntersectionObserver((v) => { if (v.some((x) => x.isIntersecting)) altre(); }, { rootMargin: '900px 0px' });

  function cella(x) {
    const ora = new Date(x.t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    return `<button class="g-img" data-p="${esc(x.p)}" title="${esc(x.titolo || 'Immagine di Sol')} · ${ora}"><img alt="" draggable="false">
      <span class="g-info"><b>${esc(x.titolo || 'Immagine di Sol')}</b><small>${ora}${x.categoria ? ' · ' + esc(x.categoria) : ''}</small></span></button>`;
  }
  // Aggiunge altre PASSO immagini in fondo, con i titoli dei giorni.
  function altre() {
    const l = filtrate(); if (mostrate >= l.length) return;
    const box = $('#g-griglia');
    let html = '', prima = mostrate ? giorno(l[mostrate - 1].t) : null;
    const fino = Math.min(l.length, mostrate + PASSO);
    for (let i = mostrate; i < fino; i++) {
      const g = giorno(l[i].t);
      if (g !== prima) {
        const n = l.filter((x) => giorno(x.t) === g).length;
        html += `<h3 class="g-giorno"><span>${esc(nomeGiorno(g))}</span><small>${n}</small></h3>`;
        prima = g;
      }
      html += cella(l[i]);
    }
    $('#g-fondo')?.remove();
    box.insertAdjacentHTML('beforeend', html + (fino < l.length ? '<i id="g-fondo"></i>' : ''));
    for (const el of box.querySelectorAll('.g-img:not([data-o])')) { el.dataset.o = '1'; osserva.observe(el); }
    if ($('#g-fondo')) fine.observe($('#g-fondo'));
    mostrate = fino;
  }
  function disegna(forza) {
    const l = filtrate();
    const f = filtro + '|' + l.length + '|' + (l[0]?.p || '');
    if (!forza && f === firma) return;
    firma = f;
    const oggi = tutte.filter((x) => giorno(x.t) === giorno(Date.now())).length;
    $('#g-conta').textContent = `${tutte.length} immagini · ${oggi} oggi`;
    for (const b of document.querySelectorAll('[data-gfiltro]')) b.classList.toggle('on', b.dataset.gfiltro === filtro);
    $('#g-griglia').innerHTML = l.length ? '' : '<div class="g-vuota"><b>Nessuna immagine</b>Quando Sol genera un\'immagine, la trovi qui.</div>';
    mostrate = 0; altre();
  }
  async function carica(forza) {
    try { tutte = await window.api.galElenco(); } catch { return; }
    if (visibile) disegna(forza);
  }
  function mostra() {
    if (visibile) return;
    visibile = true;
    document.body.classList.add('pagina-gal');
    const g = $('#galleria'); g.hidden = false; g.classList.remove('entra'); void g.offsetWidth; g.classList.add('entra');
    setTimeout(() => window.spostaPuntino?.(), 650);
    carica(true);
  }
  function nascondi() {
    if (!visibile) return;
    visibile = false;
    document.body.classList.remove('pagina-gal');
    $('#galleria').hidden = true;
    setTimeout(() => window.spostaPuntino?.(), 650);
  }
  document.addEventListener('click', (e) => {
    const f = e.target.closest('[data-gfiltro]');
    if (f) { filtro = f.dataset.gfiltro; disegna(true); return; }
    const c = e.target.closest('.g-img');
    if (c && visibile) LIVE.luce(c.dataset.p);
  });
  // Tasto destro su un'immagine: piccolo menu (Mostra nella cartella, Apri, Apri grande).
  function chiudiMenu() { const m = $('.g-menu'); if (m) { m.classList.add('via'); setTimeout(() => m.remove(), 150); } }
  document.addEventListener('contextmenu', (e) => {
    const c = e.target.closest('.g-img'); if (!c || !visibile) return;
    e.preventDefault(); chiudiMenu();
    const m = document.createElement('div');
    m.className = 'g-menu'; m.dataset.p = c.dataset.p;
    m.innerHTML = `<button data-gm="cartella"><svg viewBox="0 0 24 24"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2h6.5A2.5 2.5 0 0 1 21 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z"/></svg>Mostra nella cartella</button>
      <button data-gm="grande"><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>Apri in grande</button>
      <button data-gm="apri"><svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>Apri con Windows</button>`;
    document.body.appendChild(m);
    const w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = `${Math.min(e.clientX, innerWidth - w - 8)}px`;
    m.style.top = `${Math.min(e.clientY, innerHeight - h - 8)}px`;
    c.classList.add('menu-su');
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.g-menu [data-gm]');
    if (b) {
      const p = b.closest('.g-menu').dataset.p;
      if (b.dataset.gm === 'cartella') window.api.chatCartella(p);
      else if (b.dataset.gm === 'apri') window.api.chatApriImg(p);
      else LIVE.luce(p);
    }
    if ($('.g-menu')) { chiudiMenu(); document.querySelectorAll('.g-img.menu-su').forEach((x) => x.classList.remove('menu-su')); if (b || !e.target.closest('.g-menu')) { e.stopPropagation(); } }
  }, true);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') chiudiMenu(); });
  addEventListener('blur', chiudiMenu);
  document.addEventListener('scroll', chiudiMenu, true);
  setInterval(() => { if (visibile) carica(false); }, 8000);
  return { mostra, nascondi };
})();
