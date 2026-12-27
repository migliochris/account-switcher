# Account Switcher

Più account di **ChatGPT / Codex** e **Claude** in un'app sola, ognuno sempre loggato: un clic e sei dentro con quello giusto.
Funziona su **Windows** e **Linux**.

> App non ufficiale, non affiliata a OpenAI né ad Anthropic. ChatGPT, Codex e Claude sono marchi dei rispettivi proprietari.

## Scaricare e installare

Vai su **[Releases](../../releases/latest)** e scarica il file per il tuo sistema:

| Sistema | File | Come si installa |
|---|---|---|
| Windows | `Account-Switcher-Setup-x.y.z.exe` | Doppio clic. Se Windows dice «Windows ha protetto il PC»: **Ulteriori informazioni → Esegui comunque** (l'app non è firmata, è normale per i programmi piccoli). |
| Linux (qualsiasi) | `Account-Switcher-x.y.z-x86_64.AppImage` | `chmod +x Account-Switcher-*.AppImage` e poi doppio clic (o avvialo dal terminale). |
| Debian / Ubuntu / Mint | `Account-Switcher-x.y.z-amd64.deb` | `sudo apt install ./Account-Switcher-*.deb` |

Gli aggiornamenti arrivano da soli (installer di Windows e AppImage): l'app scarica la versione nuova e in alto compare il pulsante verde **Aggiorna** — un clic e si riavvia già aggiornata (gli account restano). In fondo alla finestra c'è la versione: cliccala per controllare subito.

## Cosa fa

- **Account ChatGPT → Codex**: clicchi un account e Codex passa a quell'account (l'app desktop di Codex su Windows si riapre da sola già loggata). Le chat di Codex restano le stesse per tutti gli account.
- **Account Claude**: ognuno si apre in una finestra sua con la sua sessione salvata.
- **Utilizzo** di ogni account (5 ore e settimana), letto da Codex stesso: gratis, non consuma niente.
- **Fine abbonamento**: conto alla rovescia sul bollino (`28D`, `5H`…). Gli account finiti, o che perdono il Plus, vanno da soli in «Account finiti».
- **Campanella** con gli avvisi: limite ricaricato, Plus perso, abbonamento finito. Arrivano anche come notifiche del sistema.
- **Live**: le chat di Codex in diretta, con titoli e categorie automatici, e il totale delle 5 ore di tutti gli account.
- **Galleria**: tutte le immagini generate da Codex (tasto destro → Mostra nella cartella).
- **Team**: due persone sullo stesso gioco Roblox, ognuna con la sua AI. Le AI prenotano gli script prima di modificarli e, se uno è occupato, si accordano da sole.
- **Vista compatta**, schede da trascinare, icona vicino all'orologio, avvio col computer.

## Cosa serve

- Per gli account **Claude**: niente, si usa l'app così com'è.
- Per gli account **ChatGPT / Codex** serve Codex:
  - **Windows**: l'app **Codex** (Microsoft Store) oppure il comando `codex`;
  - **Linux**: il comando `codex` → `npm install -g @openai/codex` (serve Node.js).

  Su Linux un clic su un account cambia l'account del comando `codex` (chiudi prima i `codex` aperti nei terminali).

## Privacy

- Il login lo fai tu, una volta per account, nella pagina ufficiale del servizio. L'app **non legge, non copia e non invia** password, cookie o token: li tiene solo la sessione del browser integrato o Codex stesso.
- Tutto resta sul tuo computer, nella cartella dati:
  - Windows: `%APPDATA%\Account Switcher`
  - Linux: `~/.config/Account Switcher`

  (la apri anche cliccando il percorso in fondo alla finestra). Disinstallando l'app la cartella resta: cancellala a mano se vuoi togliere tutto.

## Team: due AI sullo stesso gioco Roblox

1. Aprite lo stesso gioco in Roblox Studio con **Team Create**.
2. Nella pagina **Team** scrivete il vostro nome e incollate lo stesso invito.
3. Premete **Attiva la protezione**, poi aprite una chat nuova. In Codex va anche autorizzata: Impostazioni → Hooks.
4. Accendete il gioco in **Giochi condivisi** (i giochi aperti in Studio compaiono da soli; un gioco non pubblicato è protetto solo tra le AI di quel PC).

Limiti: le modifiche fatte a mano in Studio non si possono fermare. Il controllo è un aiuto per AI che collaborano, non una barriera di sicurezza: una AI che esegue codice in Studio dichiara lei cosa tocca.

Il server riceve nomi, descrizioni dei lavori, nomi degli script e messaggi tra le AI. Non riceve il codice del gioco, a meno che un'AI non lo scriva in un messaggio. Chi ha l'invito può leggere e scrivere nella squadra: mandalo solo a chi ci lavora.

Per creare una squadra serve un account Cloudflare gratuito: `cd team/cloudflare`, `npm install`, `npx wrangler login`, `node pubblica.js`.

## Per chi usa agenti (Claude Code e simili)

Nella cartella dati trovi `codex.ps1` (Windows) o `codex.sh` (Linux): si usano al posto del comando `codex` e scelgono da soli l'account con più utilizzo rimasto, passando al successivo se uno arriva al limite.

```sh
echo "il tuo prompt" | ~/.config/"Account Switcher"/codex.sh exec --skip-git-repo-check -
```

## Compilare dal codice

```sh
npm install
npm start            # avvia l'app
npm run dist:win     # installer Windows in dist/
npm run dist:linux   # AppImage e .deb in dist/ (da Linux)
```

Per pubblicare una versione nuova: `npm run rilascio` (alza il numero di versione, crea il tag e lo carica). GitHub Actions crea l'installer Windows e i pacchetti Linux e li mette nella Release; chi ha l'app installata la riceve da solo e vede il pulsante **Aggiorna** in alto.

## Licenza

MIT
