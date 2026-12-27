// Il blocco e gli strumenti, come li chiamano Claude Code e Codex (processi veri, Studio finto).
const test = require('node:test'), A = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const { percorso, analizza } = require('../percorsi');
const JS = path.join(__dirname, '..', 'agente.js'), CODICE = 'codice-di-prova-lungo-abbastanza';

test('percorsi', () => {
  for (const [a, b] of [['game.ServerScriptService.A', 'ServerScriptService.A'], ['game:GetService("StarterGui").Shop["Buy"]', 'StarterGui.Shop.Buy'], [' ServerStorage/X ', 'ServerStorage.X'], ['`StarterGui.Shop`', 'StarterGui.Shop']]) A.deepEqual(percorso(a), { p: b, ramo: false });
  A.deepEqual(percorso('game.StarterGui.Shop.*'), { p: 'StarterGui.Shop', ramo: true }); A.equal(percorso('game'), null); A.equal(percorso(''), null);
});
test('luau: legge o scrive?', () => {
  for (const c of ['return #workspace:GetDescendants()', 'local s = game.X.Source\nprint(s)', 'if a.Source == b then print(1) end', '-- x.Source = 1\nreturn 1', 'local t = {} t.count = 2 return t', '--[[ x:Destroy() ]] return 1']) A.equal(analizza(c).scrive, false, c);
  for (const c of ['s.Source = "x"', 's.Source ..= "x"', 's["Source"] = "x"', 'game:GetService("ScriptEditorService"):UpdateSourceAsync(s, f)', 'x:Destroy()', 'local p = Instance.new("Part")', 'gui.Frame.Visible = false', 'm:PivotTo(cf)', 'gui.Size += UDim2.new()']) A.equal(analizza(c).scrive, true, c);
  A.deepEqual(analizza('-- TEAM: game.SSS.A, SSS.B\nx.Source = "1"').risorse, [{ p: 'SSS.A', ramo: false }, { p: 'SSS.B', ramo: false }]);
  A.deepEqual(analizza('-- TEAM: StarterGui.Shop\nx:Destroy()').risorse, [{ p: 'StarterGui.Shop', ramo: true }]);
  A.deepEqual(analizza('-- TEAM: nessuno\nlocal p = Instance.new("Part")').risorse, []);
});

async function banco(t) {
  const s = await require('../server-locale').avvia({ codice: CODICE });
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'team-prova-'));
  t.after(() => { s.srv.closeAllConnections(); s.srv.close(); fs.rmSync(base, { recursive: true, force: true }); });
  const pc = (nome, extra = {}, capo) => {
    const dir = path.join(base, nome); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ attivo: true, url: s.url, codice: CODICE, persona: nome, giochi: { 777: 'Gioco di prova' }, ...extra }));
    const env = { ...process.env, TEAM_DIR: dir, TEAM_ATTESA_MS: '1500', TEAM_PASSO_MS: '100' }; delete env.CLAUDE_CODE_SESSION_ID; Object.assign(env, capo ? { CLAUDE_CODE_SESSION_ID: capo } : {});
    const corri = (args, dentro) => new Promise((ok) => { const p = spawn(process.execPath, [JS, ...args], { env }); let o = ''; p.stdout.on('data', (x) => { o += x; }); p.on('close', () => ok(o)); p.stdin.end(dentro); });
    return (sessione, tipo = 'claude') => {
      const g = async (evento, tool, input, extra2 = {}) => { const o = await corri(['gancio', tipo], JSON.stringify({ session_id: sessione, hook_event_name: evento, tool_name: tool, tool_input: input, model: tipo === 'codex' ? 'gpt-6.3-astra' : 'claude-opus-5-6', ...extra2 })); return o ? JSON.parse(o) : null; };
      const st = (x) => `mcp__Roblox_Studio__${x}`;
      return {
        pre: async (x, i) => (await g('PreToolUse', st(x), { studio_id: nome, ...i }))?.hookSpecificOutput || {}, post: async (x, i, r) => (await g('PostToolUse', st(x), { studio_id: nome, ...i }, { tool_response: r }))?.hookSpecificOutput || {},
        studi: (gioco = 777) => g('PostToolUse', st('list_roblox_studios'), {}, { tool_response: [{ type: 'text', text: JSON.stringify({ studios: [{ id: nome, name: `Prova (placeId: ${gioco})`, placeId: gioco }] }) }] }),
        elenco: (x) => g('PostToolUse', st('list_roblox_studios'), {}, x),
        fine: (x) => g('Stop', undefined, undefined, x),
        team: async (n, a = {}) => {
          const i = (await g('PreToolUse', `mcp__team__${n}`, a)).hookSpecificOutput.updatedInput;
          const p = spawn(process.execPath, [JS, 'mcp'], { env }); let o = '';
          const m = (id, method, params) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
          return new Promise((ok) => { p.stdout.on('data', (x) => { o += x; for (const r of o.split('\n').slice(0, -1)) { const z = JSON.parse(r); if (z.id === 2) { p.stdin.end(); ok(z.result.content[0].text); } } }); m(1, 'initialize', {}); m(2, 'tools/call', { name: n, arguments: i }); });
        },
      };
    };
  };
  return { s, pc };
}
test('file sul PC, Studio occupato in Play, gioco mai salvato', async (t) => {
  const { qualeGioco, ricorda } = require('../percorsi'), f = qualeGioco({ id: 'a', name: 'Prova.rbxl', file: 'Prova.rbxl' });
  A.match(f.gioco, /^pc-[0-9a-f]{12}$/); A.equal(f.nome, 'Prova'); A.equal(qualeGioco({ id: 'a', name: 'Prova.rbxl', responsive: false }).gioco, f.gioco);
  A.equal(qualeGioco({ id: 'b', name: 'Knock (placeId: 55)', responsive: false }).gioco, '55'); A.equal(qualeGioco({ id: 'c', name: 'Place1' }).gioco, null);
  const v = {}; ricorda(v, [{ id: 'b', name: 'K', placeId: 55 }]); ricorda(v, [{ id: 'b', name: 'K' }]); A.equal(v.b.gioco, '55');
  const { pc } = await banco(t), apri = pc('Chris', { giochi: {}, locali: { [f.gioco]: 'Prova' } }), uno = apri('sess-uno-00001'), due = apri('sess-due-00001', 'codex');
  const l = { tool_response: [{ type: 'text', text: JSON.stringify({ studios: [{ id: 'Chris', name: 'Prova.rbxl', file: 'Prova.rbxl' }] }) }] };
  await uno.elenco(l); await due.elenco(l);
  A.notEqual((await uno.pre('multi_edit', { file_path: 'SSS.A' })).permissionDecision, 'deny'); nega(await due.pre('multi_edit', { file_path: 'SSS.A' }), /OCCUPATO/);
});
test('Astra avviata da Claude è la stessa AI; quella dell\'amico no', async (t) => {
  const { pc } = await banco(t), claude = pc('Chris')('1ea591e4-7f2d-4fed-ba8b-0aea7ed54704'), astra = pc('Chris', {}, '1ea591e4-7f2d-4fed-ba8b-0aea7ed54704')('codex-sess-1', 'codex');
  const suo = pc('Marco')('claude-marco-01'), sua = pc('Marco', {}, 'claude-marco-01')('codex-sess-2', 'codex'), f = { file_path: 'SSS.Script' };
  await claude.studi(); await suo.studi(); await astra.studi(); await sua.studi();
  A.match(await claude.team('prenota', { lavoro: 'armi', risorse: ['SSS.Script'] }), /PRENOTATI/);
  A.notEqual((await astra.pre('multi_edit', f)).permissionDecision, 'deny'); await astra.post('multi_edit', f, 'ok');
  nega(await sua.pre('multi_edit', f), /Claude di Chris/); nega(await suo.pre('multi_edit', f), /Claude di Chris/);
  A.equal(await astra.fine({ stop_hook_active: false }), null); nega(await suo.pre('multi_edit', f), /OCCUPATO/); // Astra ha finito, Claude no
  await claude.fine({ stop_hook_active: false }); nega(await suo.pre('multi_edit', f), /rileggilo/); A.notEqual((await sua.pre('multi_edit', f)).permissionDecision, 'deny');
});
test('collegamento vecchio di Studio (run_code, senza elenco dei giochi)', async (t) => {
  const { pc } = await banco(t), chris = pc('Chris')('sess-chris-0002'), zop = pc('Zop')('sess-zop-00002'), S = 'return "TEAM-GIOCO " .. string.format("%.0f", game.PlaceId)';
  const corri = async (command, r) => { const p = await zop.pre('run_code', { studio_id: undefined, command }); return p.permissionDecision === 'deny' ? p : zop.post('run_code', { studio_id: undefined, command }, [{ type: 'text', text: r }]); };
  const scrivi = '-- TEAM: SSS.Prova\ngame.SSS.Prova.Source = "x"';
  await chris.studi(); await chris.team('prenota', { lavoro: 'danni', risorse: ['SSS.Prova'] });
  A.match(await zop.team('prenota', { lavoro: 'scudo', risorse: ['SSS.Prova'] }), /TEAM-GIOCO/); // dice come farsi riconoscere
  nega(await corri(scrivi, ''), /TEAM-GIOCO/); // gioco sconosciuto: fermo
  A.match((await corri(S, '[RETURNED RESULTS] TEAM-GIOCO 777\n')).additionalContext, /Gioco di prova[\s\S]*Claude di Chris/);
  nega(await corri(scrivi, ''), /OCCUPATO/); nega(await corri('game.SSS.Prova.Source = "x"', ''), /-- TEAM/); nega(await corri(scrivi.replace('SSS.Prova\n', 'nessuno\n'), ''), /prima riga/);
  nega(await zop.pre('set_property', { studio_id: undefined, instancePath: 'game.SSS.Prova' }), /OCCUPATO/); nega(await zop.pre('delete_object', { studio_id: undefined, x: 1 }), /Percorso non riconosciuto/);
  A.deepEqual(await zop.pre('run_code', { studio_id: undefined, command: 'print(game.SSS.Prova.Source)' }), {}); A.deepEqual(await zop.pre('get_console_output', { studio_id: undefined }), {});
  await chris.post('multi_edit', { file_path: 'SSS.Prova' }, 'ok'); await chris.fine({ stop_hook_active: false });
  nega(await corri(scrivi, ''), /rileggilo/); A.notEqual((await corri(scrivi, 'fatto')).permissionDecision, 'deny');
  nega(await chris.pre('multi_edit', { file_path: 'SSS.Prova' }), /Claude di Zop/);
  A.equal(await zop.fine({ stop_hook_active: false }), null); // messaggio dopo: il gioco è ancora noto, e a fine turno si libera di nuovo
  A.match(await zop.team('prenota', { lavoro: 'altro', risorse: ['SSS.Prova'] }), /PRENOTATI/); nega(await chris.pre('multi_edit', { file_path: 'SSS.Prova' }), /Claude di Zop/);
  await zop.fine({ stop_hook_active: false }); A.doesNotMatch((await chris.pre('multi_edit', { file_path: 'SSS.Prova' })).permissionDecisionReason || '', /OCCUPATO/);
  // un gioco non condiviso resta libero
  await corri(S, 'TEAM-GIOCO 999'); A.deepEqual(await zop.pre('run_code', { studio_id: undefined, command: 'game.SSS.Prova.Source = "x"' }), {});
});
const nega = (x, re) => { A.equal(x.permissionDecision, 'deny'); A.match(x.permissionDecisionReason, re); };

test('il caso dei due amici, dall\'inizio alla fine', async (t) => {
  const { pc } = await banco(t), marco = pc('Marco')('sess-marco-0001', 'codex'), chris = pc('Chris')('sess-chris-0001');
  nega(await chris.pre('multi_edit', { file_path: 'game.SSS.Script2' }), /list_roblox_studios/);
  await marco.studi(); const x = await chris.studi(); A.match(x.hookSpecificOutput.additionalContext, /più persone/);
  A.match(await marco.team('prenota', { lavoro: 'cambio i danni', risorse: ['SSS.Script2'] }), /PRENOTATI per te: SSS.Script2/);
  A.notEqual((await marco.pre('multi_edit', { file_path: 'SSS.Script2' })).permissionDecision, 'deny');
  nega(await chris.pre('multi_edit', { file_path: 'game.SSS.Script2' }), /Astra di Marco[\s\S]*cambio i danni[\s\S]*passa_richiesta/);
  nega(await chris.pre('execute_luau', { datamodel_type: 'Edit', code: '-- TEAM: SSS.Script2\ngame.SSS.Script2.Source = ""' }), /OCCUPATO/);
  A.match(await chris.team('passa_richiesta', { risorsa: 'SSS.Script2', richiesta: 'aggiungi lo scudo' }), /mandata a Astra di Marco/);
  const f = await marco.fine({ stop_hook_active: false }); A.equal(f.decision, 'block'); A.match(f.reason, /RICHIESTA n\.\d+ da Claude di Chris[\s\S]*scudo/);
  await marco.post('multi_edit', { file_path: 'SSS.Script2' }, 'ok');
  A.match(await marco.team('rispondi', { id: Number(/n\.(\d+)/.exec(f.reason)[1]), esito: 'fatta', testo: 'scudo messo' }), /mandata/);
  A.match(await chris.team('aspetta'), /FATTA\. scudo messo/);
  A.equal(await marco.fine({ stop_hook_active: true }), null);
  nega(await chris.pre('multi_edit', { file_path: 'SSS.Script2' }), /rileggilo/);
  A.notEqual((await chris.pre('multi_edit', { file_path: 'SSS.Script2' })).permissionDecision, 'deny');
});
test('codice in Studio, prove in gioco, letture, giochi non condivisi', async (t) => {
  const { pc } = await banco(t), a = pc('Anna')('sess-anna-00001');
  await a.studi();
  nega(await a.pre('execute_luau', { code: 'workspace.X:Destroy()' }), /-- TEAM:/); nega(await a.pre('execute_luau', { code: '-- TEAM: nessuno\nx.Source = "1"' }), /elencali/); nega(await a.pre('subagent', {}), /senza dire cosa tocca/);
  A.deepEqual(await a.pre('execute_luau', { code: 'return 1' }), {}); A.deepEqual(await a.pre('execute_luau', { datamodel_type: 'Server', code: 'workspace.X:Destroy()' }), {}); A.deepEqual(await a.pre('script_read', { file_path: 'X' }), {});
  await a.studi(999); A.deepEqual(await a.pre('multi_edit', { file_path: 'SSS.A' }), {});
});
test('server spento: ferma le modifiche condivise e lo spiega; in pausa: lascia fare', async (t) => {
  const { pc } = await banco(t), a = pc('Anna', { url: 'http://127.0.0.1:9' })('sess-anna-00002'), b = pc('Bruno', { attivo: false })('sess-bruno-0001');
  await a.studi(); nega(await a.pre('multi_edit', { file_path: 'SSS.A' }), /pausa/); A.equal(await a.fine({}), null);
  await b.studi(); A.deepEqual(await b.pre('multi_edit', { file_path: 'SSS.A' }), {});
});
test('senza ganci gli strumenti lo dicono', async (t) => {
  const { pc } = await banco(t); pc('Anna'); const { strumento } = require('../agente');
  A.match(await strumento('stato', {}), /spento/);
});
