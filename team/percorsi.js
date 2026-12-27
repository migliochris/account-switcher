// Team: capire quali oggetti di Studio tocca una chiamata (percorsi e codice Luau).

// 'game:GetService("StarterGui").Shop["Buy"]' -> { p: 'StarterGui.Shop.Buy', ramo: false };  'StarterGui.Shop.*' -> ramo: true
function percorso(t) {
  let s = String(t ?? '').trim().replace(/^[`"']+|[`"',;]+$/g, '');
  s = s.replace(/game\s*:\s*GetService\s*\(\s*["']([^"']+)["']\s*\)/gi, '$1').replace(/\s*\[\s*["']([^"']+)["']\s*\]/g, '.$1');
  s = s.replace(/[\\/]+/g, '.').replace(/^game\./i, '').replace(/\s*\.\s*/g, '.');
  const ramo = /\.\*+$/.test(s);
  s = s.replace(/\.\*+$/, '').replace(/^\.+|\.+$/g, '');
  return s && s.toLowerCase() !== 'game' ? { p: s, ramo } : null;
}

const NIENTE = /^(nessuno|niente|none|nothing)$/i;
// Codice eseguito in Studio: scrive qualcosa nel gioco? E cosa ha dichiarato di toccare ("-- TEAM: percorso, percorso")?
function analizza(codice) {
  const c = String(codice ?? ''), dichiarate = []; let intestazione = false;
  for (const m of c.matchAll(/^[ \t]*--[ \t]*TEAM[ \t]*:[ \t]*(.+)$/gim)) {
    intestazione = true;
    for (const x of m[1].split(',')) { if (NIENTE.test(x.trim())) continue; const p = percorso(x); if (p) dichiarate.push(p); }
  }
  const nudo = c.replace(/--\[(=*)\[[\s\S]*?\]\1\]/g, ' ').replace(/--[^\n]*/g, ' ');
  const script = /\.\s*Source\s*(?:\.\.)?=(?!=)|\[\s*["']Source["']\s*\]\s*=(?!=)|UpdateSourceAsync/.test(nudo);
  const oggetti = /[:.]\s*(?:Destroy|ClearAllChildren|Remove|Clone|PivotTo|ScaleTo|MoveTo|BulkMoveTo|SetPrimaryPartCFrame|SetAttribute|AddTag|RemoveTag|Undo|Redo)\b|Instance\s*\.\s*(?:new|fromExisting)|[\w\])]\s*\.\s*[A-Z]\w*\s*(?:[-+*/]|\.\.)?=(?!=)|\b(?:FillBlock|FillBall|FillRegion|WriteVoxels|FillCylinder|FillWedge)\b|:\s*(?:Insert|GetObjects|LoadAsset)\b/.test(nudo);
  // Chi crea o distrugge oggetti tocca anche quello che c'è dentro.
  const l = dichiarate.map((r) => ({ p: r.p, ramo: r.ramo || (oggetti && !script) }));
  return { scrive: script || oggetti, script, intestazione, risorse: l };
}

// Quale gioco è una finestra di Studio. Il numero del gioco è uguale per tutti; un file sul PC non ce l'ha, quindi gli si dà un
// nome che vale solo su questo PC. Mentre Studio è occupato manca placeId, ma il numero resta scritto nel nome.
function qualeGioco(s) {
  const n = String(s?.name || ''), id = s?.placeId || /\(placeId:\s*(\d+)\)\s*$/.exec(n)?.[1], nome = n.replace(/\s*\(placeId:.*\)\s*$/, '');
  if (id && String(id) !== '0') return { gioco: String(id), nome };
  const file = s?.file || (/\.rbxlx?$/i.test(nome) ? nome : null);
  if (!file) return { gioco: null, nome };
  return { gioco: 'pc-' + require('crypto').createHash('sha256').update(`${require('os').hostname()}|${String(file).toLowerCase()}`).digest('hex').slice(0, 12), nome: nome.replace(/\.rbxlx?$/i, ''), locale: true };
}
// Aggiorna l'elenco delle finestre già viste (studio.json). Un gioco conosciuto non si dimentica se Studio per un momento non dice il numero.
function ricorda(visti, studi, ora = Date.now()) {
  return studi.filter((s) => s?.id).map((s) => { const q = qualeGioco(s), prima = visti[s.id]; return (visti[s.id] = { ...(q.gioco || !prima?.gioco ? q : { gioco: prima.gioco, nome: prima.nome, ...(prima.locale ? { locale: true } : {}) }), t: ora }); });
}
module.exports = { percorso, analizza, qualeGioco, ricorda };
