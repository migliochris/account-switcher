const test = require('node:test'), A = require('node:assert');
const R = require('../regole');
const c = { id: 'c1', persona: 'Chris', tipo: 'Claude' }, m = { id: 'm1', persona: 'Marco', tipo: 'Astra' }, z = { id: 'z1', persona: 'Zoe', tipo: 'Claude' };
const G = '100', r = (p, ramo = false) => ({ p, ramo });
function banco() { const s = R.nuovo(); let t = 1e6; const f = (azione, agente, d = {}) => R.esegui(s, { azione, agente, gioco: G, ...d }, t).risposta; f.s = s; f.avanti = (ms) => { t += ms; }; return f; }

test('una risorsa sola a chi arriva primo, le altre restano libere', () => {
  const f = banco();
  A.deepEqual(f('prenota', m, { lavoro: 'danni', risorse: [r('SSS.Script2')] }).presi, ['SSS.Script2']);
  const x = f('prenota', c, { lavoro: 'scudo', risorse: [r('SSS.Script1'), r('sss.script2')] });
  A.deepEqual(x.presi, ['SSS.Script1']); A.equal(x.occupati[0].da[0].chi, 'Astra di Marco'); A.equal(x.occupati[0].da[0].lavoro, 'danni');
});
test('rami, fratelli e giochi diversi', () => {
  const f = banco();
  f('prenota', m, { risorse: [r('StarterGui.Shop', true)] });
  A.equal(f('prenota', c, { risorse: [r('StarterGui.Shop.Buy')] }).occupati.length, 1);
  A.equal(f('prenota', c, { risorse: [r('StarterGui', true)] }).occupati.length, 1);
  A.equal(f('prenota', c, { risorse: [r('StarterGui.Shop2')] }).occupati.length, 0);
  A.equal(f('prenota', c, { gioco: '200', risorse: [r('StarterGui.Shop')] }).occupati.length, 0);
  // Uno script e un modulo dentro di lui sono due cose diverse.
  A.equal(f('prenota', m, { risorse: [r('SP.Client')] }).occupati.length, 0); A.equal(f('prenota', c, { risorse: [r('SP.Client.Hud')] }).occupati.length, 0);
});
test('coda: passa al primo in attesa, che deve rileggere', () => {
  const f = banco();
  f('ciao', c); f('prenota', m, { risorse: [r('A')] });
  A.ok(f('aspetta', c, { risorsa: r('A') }).attendi); A.ok(f('aspetta', z, { risorsa: r('A') }).attendi);
  A.equal(f('ciao', m).messaggi.length, 2);
  f.avanti(1000); f('modificato', m, { risorse: [r('A')] }); f('libera', m, { riassunto: 'danni a 20' });
  const x = f('aspetta', c, { risorsa: r('A') }); A.ok(x.tuo); A.equal(x.messaggi[0].tipo, 'libero'); A.equal(x.rileggi[0].riassunto, 'danni a 20');
  A.equal(f('prenota', c, { risorse: [r('A')] }).rileggi.length, 0);
  A.ok(f('aspetta', z, { risorsa: r('A') }).attendi); f('fine', c); f('fine', c, { ancora: true }); A.ok(f('aspetta', z, { risorsa: r('A') }).tuo);
});
test('chi arriva dopo non scavalca la coda', () => {
  const f = banco();
  f('prenota', m, { risorse: [r('A.B')] }); f('aspetta', c, { risorsa: r('A', true) });
  A.equal(f('prenota', z, { risorse: [r('A.C')] }).occupati.length, 1);
});
test('stallo riconosciuto e risolvibile', () => {
  const f = banco();
  f('prenota', c, { risorse: [r('A')] }); f('prenota', m, { risorse: [r('B')] });
  A.ok(f('aspetta', c, { risorsa: r('B') }).attendi); A.ok(f('aspetta', m, { risorsa: r('A') }).stallo);
  f('libera', m); A.ok(f('aspetta', c, { risorsa: r('B') }).tuo);
});
test('richiesta passata: risposta, oppure torna indietro se non fatta', () => {
  const f = banco();
  f('prenota', m, { risorse: [r('A')] });
  const id = f('passa', c, { risorsa: r('A'), richiesta: 'aggiungi lo scudo' }).mandata;
  const x = f('fine', m); A.ok(x.continua); A.equal(x.aperte[0].id, id);
  f('rispondi', m, { id, esito: 'fatta', testo: 'riga 10' }); A.match(f('ciao', c).messaggi[0].testo, /FATTA/);
  f('passa', c, { risorsa: r('A'), richiesta: 'altro' }); f('fine', m, { ancora: true });
  A.match(f('ciao', c).messaggi[0].testo, /SENZA/); A.equal(f.s.blocchi.length, 0);
  A.ok(f('passa', c, { risorsa: r('A'), richiesta: 'x' }).libero);
  A.throws(() => f('rispondi', c, { id, esito: 'fatta' }));
});
test('PC spento: scade, ma non finché l\'AI lavora', () => {
  const f = banco();
  f('prenota', m, { risorse: [r('A')] }); f.avanti(R.DURATA - 1); f('ciao', m); f.avanti(R.DURATA - 1);
  A.equal(f('prenota', c, { risorse: [r('A')] }).occupati.length, 1); f.avanti(2);
  A.equal(f('prenota', c, { risorse: [r('A')] }).presi.length, 1);
});
test('ingressi strani rifiutati', () => {
  const f = banco();
  for (const d of [{}, { risorse: [] }, { risorse: [{}] }, { gioco: '', risorse: [r('A')] }]) A.throws(() => f('prenota', c, d));
  for (const a of ['constructor', '__proto__', 'boh', '']) A.throws(() => R.esegui(f.s, { azione: a, agente: c }));
});
