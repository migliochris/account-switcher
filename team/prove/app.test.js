// Attivazione su una cartella utente finta: aggiunge, non rompe quello che c'era, si toglie del tutto.
const test = require('node:test'), A = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const { crea, faiInvito, leggiInvito } = require('../../lib/team');
// TEAM_EXE / TEAM_APPIMAGE: il programma costruito, per provare anche quello.
const EXE = process.env.TEAM_EXE || process.env.TEAM_APPIMAGE;
test('attiva e disattiva senza rovinare le impostazioni esistenti', async (t) => {
  const b = fs.mkdtempSync(path.join(os.tmpdir(), 'team app ')), home = path.join(b, 'casa'); t.after(() => fs.rmSync(b, { recursive: true, force: true }));
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true }); fs.mkdirSync(path.join(home, '.codex'));
  const s0 = { model: 'x', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'mio.sh' }] }] } }, m0 = { mcpServers: { altro: { command: 'y' } }, z: 1 }, c0 = 'model = "a"\n\n[mcp_servers.x]\ncommand = "b"\n';
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify(s0)); fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify(m0)); fs.writeFileSync(path.join(home, '.codex', 'config.toml'), c0);
  const T = crea({ dati: path.join(b, 'dati'), sorgenti: path.join(__dirname, '..'), home, ...(EXE ? { exe: EXE } : {}) }); t.after(() => T.ferma());
  const j = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  T.attiva(); T.attiva();
  A.equal(j(T.file.claude).hooks.Stop.length, 2); A.equal(j(T.file.claude).hooks.PreToolUse.length, 1); A.equal(j(T.file.claude).model, 'x');
  A.ok(j(T.file.claudeMcp).mcpServers.team && j(T.file.claudeMcp).mcpServers.altro); A.equal(fs.readFileSync(T.file.codex, 'utf8').split('[mcp_servers.team]').length, 2);
  A.deepEqual(T.stato().pc, { claude: 'ok', codex: 'autorizza' });
  const re = new RegExp(j(T.file.claude).hooks.PreToolUse[0].matcher); for (const n of ['mcp__Roblox_Studio__multi_edit', 'mcp__roblox-studio__execute_luau', 'mcp__team__stato']) A.match(n, re); A.doesNotMatch('mcp__blender__look', re);
  // I comandi installati partono davvero, da una cartella con spazi, come li lanciano Claude Code (senza shell) e Codex (PowerShell).
  const { spawnSync } = require('child_process'), dentro = JSON.stringify({ session_id: 'prova-1234', hook_event_name: 'PreToolUse', tool_name: 'mcp__team__stato', tool_input: { testo: 'perché «sì»' } });
  fs.writeFileSync(path.join(b, 'dati', 'team', 'config.json'), JSON.stringify({ attivo: true, url: 'http://127.0.0.1:9', codice: 'x', persona: 'Anna' }));
  const hc = j(T.file.claude).hooks.PreToolUse[0].hooks[0], hx = j(T.file.codexGanci).hooks.PreToolUse[0].hooks[0];
  for (const r of [spawnSync(hc.command, hc.args, { input: dentro, encoding: 'utf8' }), process.platform === 'win32' ? spawnSync('powershell.exe', ['-NoProfile', '-Command', hx.command], { input: dentro, encoding: 'utf8' }) : spawnSync('sh', ['-c', hx.command], { input: dentro, encoding: 'utf8' })]) {
    A.equal(r.status, 0, r.stderr); const u = JSON.parse(r.stdout).hookSpecificOutput.updatedInput; A.equal(u._agente.persona, 'Anna'); A.equal(u.testo, 'perché «sì»');
  }
  const m = j(T.file.claudeMcp).mcpServers.team, e = spawnSync(m.command, m.args, { env: { ...process.env, ...m.env }, input: '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}\n{"jsonrpc":"2.0","id":2,"method":"tools/list"}\n', encoding: 'utf8', timeout: 20000 });
  A.equal(JSON.parse(e.stdout.trim().split('\n')[1]).result.tools.length, 7, e.stderr);
  T.disattiva(); A.deepEqual(j(T.file.claude), s0); A.deepEqual(j(T.file.claudeMcp), m0); A.equal(fs.readFileSync(T.file.codex, 'utf8').trim(), c0.trim()); A.deepEqual(j(T.file.codexGanci).hooks, {});
  fs.writeFileSync(T.file.claude, '{rotto'); A.throws(() => T.attiva(), /non l'ho toccato/); A.equal(fs.readFileSync(T.file.claude, 'utf8'), '{rotto');
});
test('inviti', () => {
  const c = 'x'.repeat(32); A.deepEqual(leggiInvito('ecco: ' + faiInvito('https://a.workers.dev', c)), { url: 'https://a.workers.dev', codice: c });
  for (const x of ['', 'ciao', 'team1.zz', faiInvito('http://male.it', c), faiInvito('https://a.b', 'corto')]) A.throws(() => leggiInvito(x));
});
