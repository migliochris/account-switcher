// Particelle: polvere grigia che galleggia dietro (si scansa dal mouse, fili sottili tra le vicine)
// e scoppi di particelle sopra a ogni clic (FX.scoppio). Ferme quando la finestra non è in primo piano.
(() => {
  const dietro = document.getElementById('fx');
  const sopra = document.createElement('canvas'); sopra.className = 'fx-sopra'; document.body.appendChild(sopra);
  const cd = dietro.getContext('2d'), cs = sopra.getContext('2d');
  const calmo = matchMedia('(prefers-reduced-motion: reduce)');
  let W = 0, H = 0, P = [], B = [], O = [], prima = 0, t = 0;
  // Colore di polvere e fili: grigio sul bianco, crema sui fondi colorati (FX.tema). Passa piano da uno all'altro.
  const col = { ora: [110, 114, 124], meta: [110, 114, 124] };
  const rgb = () => col.ora.map(Math.round).join(',');
  const m = { x: -999, y: -999, px: 0, py: 0 };
  const caso = (a, b) => a + Math.random() * (b - a);
  const polvere = () => {
    const z = Math.random() ** 1.6;
    return { x: caso(0, W), y: caso(0, H), z, r: .8 + z * 2.4, vx: caso(-6, 6), vy: -caso(3, 12) * (.4 + z), a: .18 + z * .38, f: caso(0, 7), ox: 0, oy: 0 };
  };
  function misura() {
    const q = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    for (const [cv, c] of [[dietro, cd], [sopra, cs]]) { cv.width = W * q; cv.height = H * q; c.setTransform(q, 0, 0, q, 0, 0); }
    P = Array.from({ length: Math.min(130, Math.round(W * H / 9000)) }, polvere);
  }
  // Scoppio: particelle che schizzano e ricadono, più un anello che si allarga.
  function scoppio(x, y, colori = ['#1d1d1f', '#8e8e93', '#c7c7cc'], forza = 1) {
    if (calmo.matches) return;
    const n = Math.round(30 * forza);
    for (let i = 0; i < n; i++) {
      const ang = caso(0, Math.PI * 2), v = caso(140, 520) * forza;
      const max = caso(.55, 1.15);
      B.push({ x, y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v - caso(40, 160), r: caso(1.4, 4.2), col: colori[i % colori.length], vita: max, max, rot: caso(0, 6), vr: caso(-10, 10), q: Math.random() < .35 });
    }
    O.push({ x, y, t: 0, max: 70 * forza + 30 });
  }
  function disegnaDietro() {
    cd.clearRect(0, 0, W, H);
    // fili tra le particelle vicine
    cd.lineWidth = 1;
    for (let i = 0; i < P.length; i++) {
      const a = P[i];
      for (let j = i + 1; j < P.length; j++) {
        const b = P[j], dx = a.x + a.ox - b.x - b.ox, dy = a.y + a.oy - b.y - b.oy, d2 = dx * dx + dy * dy;
        if (d2 < 7000) {
          cd.strokeStyle = `rgba(${rgb()},${(1 - d2 / 7000) * .12 * Math.min(a.z, b.z) * 2})`;
          cd.beginPath(); cd.moveTo(a.x + a.ox, a.y + a.oy); cd.lineTo(b.x + b.ox, b.y + b.oy); cd.stroke();
        }
      }
    }
    for (const p of P) {
      const tw = .75 + .25 * Math.sin(t * 1.6 + p.f);
      cd.fillStyle = `rgba(${rgb()},${p.a * tw * (col.ora[0] > 200 ? 1.5 : 1)})`;
      cd.beginPath(); cd.arc(p.x + p.ox + m.px * 18 * p.z, p.y + p.oy + m.py * 12 * p.z, p.r, 0, Math.PI * 2); cd.fill();
    }
  }
  function disegnaSopra() {
    cs.clearRect(0, 0, W, H);
    for (const o of O) {
      const k = o.t / .6;
      cs.strokeStyle = `rgba(29,29,31,${(1 - k) * .16})`; cs.lineWidth = 1.5 * (1 - k) + .4;
      cs.beginPath(); cs.arc(o.x, o.y, 8 + o.max * (1 - (1 - k) ** 3), 0, Math.PI * 2); cs.stroke();
    }
    for (const b of B) {
      const a = Math.min(1, b.vita / b.max * 1.6);
      cs.globalAlpha = a; cs.fillStyle = b.col;
      if (b.q) { cs.save(); cs.translate(b.x, b.y); cs.rotate(b.rot); cs.fillRect(-b.r, -b.r * .5, b.r * 2, b.r); cs.restore(); }
      else { cs.beginPath(); cs.arc(b.x, b.y, b.r * (.5 + .5 * a), 0, Math.PI * 2); cs.fill(); }
    }
    cs.globalAlpha = 1;
  }
  function muovi(dt) {
    t += dt;
    for (let i = 0; i < 3; i++) col.ora[i] += (col.meta[i] - col.ora[i]) * Math.min(1, dt * 2.5);
    m.px += ((m.x < 0 ? 0 : m.x / W - .5) - m.px) * Math.min(1, dt * 3);
    m.py += ((m.y < 0 ? 0 : m.y / H - .5) - m.py) * Math.min(1, dt * 3);
    for (const p of P) {
      p.x += (p.vx + Math.sin(t * .5 + p.f) * 4) * dt; p.y += p.vy * dt;
      if (p.y < -10) { p.y = H + 10; p.x = caso(0, W); }
      if (p.x < -10) p.x = W + 10; else if (p.x > W + 10) p.x = -10;
      // si scansano dal mouse e poi tornano
      const dx = p.x + p.ox - m.x, dy = p.y + p.oy - m.y, d = Math.hypot(dx, dy);
      if (d < 130 && d > .1) { const f = (1 - d / 130) * 260 * dt; p.ox += dx / d * f; p.oy += dy / d * f; }
      p.ox *= 1 - Math.min(1, dt * 2.2); p.oy *= 1 - Math.min(1, dt * 2.2);
    }
    for (const b of B) { b.vx *= 1 - 2.2 * dt; b.vy = b.vy * (1 - 2.2 * dt) + 520 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.vr * dt; b.vita -= dt; }
    B = B.filter((b) => b.vita > 0);
    for (const o of O) o.t += dt;
    O = O.filter((o) => o.t < .6);
  }
  const vivo = () => !document.hidden && (document.hasFocus() || B.length || O.length);
  function giro(ora) {
    requestAnimationFrame(giro);
    if (ora - prima < 15) return;
    const dt = Math.min(.05, (ora - prima) / 1000); prima = ora;
    if (!vivo()) return;
    if (!calmo.matches) { muovi(dt); disegnaDietro(); }
    disegnaSopra();
  }
  addEventListener('mousemove', (e) => { m.x = e.clientX; m.y = e.clientY; });
  document.addEventListener('mouseleave', () => { m.x = -999; m.y = -999; });
  addEventListener('resize', misura);
  misura(); disegnaDietro(); requestAnimationFrame(giro);
  window.FX = { scoppio, tema: (chiaro, subito) => { col.meta = chiaro ? [255, 246, 238] : [110, 114, 124]; if (subito) { col.ora = [...col.meta]; disegnaDietro(); } } };
})();
