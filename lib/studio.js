// I giochi aperti adesso in Roblox Studio, chiesti a Studio stesso (il connettore ufficiale StudioMCP, sola lettura).
// Resta acceso solo mentre serve: chiudendo il suo ingresso il connettore si spegne da solo.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const BAT = process.env.AS_STUDIO || path.join(process.env.LOCALAPPDATA || '', 'Roblox', 'mcp.bat');

// cambiati(elenco) a ogni lettura; elenco = null se Studio non risponde o non è installato.
function osserva(cambiati, { ogni = 2000, bat = BAT } = {}) {
  let p = null, acceso = false, timer = null;
  function parti() {
    clearTimeout(timer); if (!acceso || p) return;
    if (process.platform !== 'win32' || !fs.existsSync(bat)) { cambiati(null); timer = setTimeout(parti, 15000); return; }
    const io = p = spawn('cmd.exe', ['/d', '/c', bat], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    let b = '', n = 1, attesa = null;
    const manda = (o) => { if (io.stdin.writable) io.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n'); };
    const guardia = () => { clearTimeout(attesa); attesa = setTimeout(() => { cambiati(null); io.stdin.end(); io.kill(); }, 15000); };
    const chiedi = () => { if (io !== p || !acceso) return; guardia(); manda({ id: ++n, method: 'tools/call', params: { name: 'list_roblox_studios', arguments: {} } }); };
    const fine = () => { clearTimeout(attesa); if (io !== p) return; p = null; if (acceso) { cambiati(null); clearTimeout(timer); timer = setTimeout(parti, 5000); } };
    io.on('error', fine); io.on('close', fine); io.stdin.on('error', () => {});
    io.stdout.setEncoding('utf8');
    io.stdout.on('data', (d) => {
      b += d; let i;
      while ((i = b.indexOf('\n')) >= 0) {
        let o; try { o = JSON.parse(b.slice(0, i)); } catch { o = {}; } b = b.slice(i + 1);
        if (o.id === 1) { manda({ method: 'notifications/initialized' }); chiedi(); }
        else if (o.id === n) {
          clearTimeout(attesa); let l = null; try { l = JSON.parse(o.result.content[0].text).studios; } catch { /* nessuno Studio aperto */ }
          if (acceso && io === p) { cambiati(Array.isArray(l) ? l : []); clearTimeout(timer); timer = setTimeout(chiedi, ogni); }
        }
      }
    });
    guardia(); manda({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'account-switcher', version: '1.0.0' } } });
  }
  return {
    accendi() { if (!acceso) { acceso = true; parti(); } },
    spegni() { acceso = false; clearTimeout(timer); if (p) { p.stdin.end(); p = null; } },
  };
}
module.exports = { osserva };
