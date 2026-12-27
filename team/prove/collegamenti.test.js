const { test } = require('node:test'); const A = require('node:assert/strict'); const fs = require('fs'), os = require('os'), path = require('path');
const { riparaCollegamenti } = require('../../lib/piattaforma');

test('Linux: dopo un aggiornamento si riparano solo i collegamenti al nostro file sparito', { skip: process.platform === 'win32' }, (t) => {
  const casa = fs.mkdtempSync(path.join(os.tmpdir(), 'as collega ')), app = path.join(casa, 'Le mie app'), menu = path.join(casa, '.local/share/applications'), auto = path.join(casa, '.config/autostart');
  t.after(() => fs.rmSync(casa, { recursive: true, force: true })); for (const d of [app, menu, auto]) fs.mkdirSync(d, { recursive: true });
  const nuovo = path.join(app, 'Account-Switcher-x86_64.AppImage'), v = (n) => path.join(app, `Account-Switcher-${n}-x86_64.AppImage`); fs.writeFileSync(nuovo, ''); fs.writeFileSync(v('1.0.0'), '');
  const m = { [path.join(auto, 'account-switcher.desktop')]: [`Exec="${v('1.1.0')}" --nascosto`, `Exec="${nuovo}" --nascosto`], [path.join(menu, 'a.desktop')]: [`TryExec=${v('1.1.1')}\nExec=${v('1.1.1').replace(/ /g, '\\ ')} %U`, `TryExec=${nuovo}\nExec=${nuovo.replace(/ /g, '\\ ')} %U`],
    [path.join(menu, 'esiste.desktop')]: [`Exec="${v('1.0.0')}"`], [path.join(menu, 'altrove.desktop')]: ['Exec=/opt/Account-Switcher-1.1.0-x86_64.AppImage'], [path.join(menu, 'altro.desktop')]: ['Exec=firefox'] };
  for (const [f, [x]] of Object.entries(m)) fs.writeFileSync(f, x);
  A.equal(riparaCollegamenti(nuovo, casa), 2); for (const [f, [x, y = x]] of Object.entries(m)) A.equal(fs.readFileSync(f, 'utf8'), y);
  A.equal(riparaCollegamenti(nuovo, casa), 0);
});
