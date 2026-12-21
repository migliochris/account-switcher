// Servizi che l'app sa aprire. Per aggiungerne uno basta una voce qui sotto (id breve, senza spazi):
//   nome     come compare nell'app
//   url      pagina che si apre quando clicchi l'account
//   colore   colore della scheda e del pulsante
//   sigla    lettere nel bollino quando l'account non ha iniziali proprie
//   logo     file SVG in assets/loghi (un solo colore: l'app lo colora con il riflesso)
//   metallo  tre colori del riflesso sul logo: scuro, base, luce
//   sfondo   (facoltativo) tre colori: scegliendo il servizio tutta la finestra si colora così, testi in bianco
//   uso      (facoltativo) come leggere l'utilizzo 5 ore / settimana (vedi lib/uso.js); pagina = la pagina Utilizzo del sito
//   scadenza (facoltativo) pagine dell'account dove il sito scrive quando finisce o si rinnova l'abbonamento
//   domini   siti che restano nella finestra dell'account (login compresi); gli altri link vanno nel browser
// Esempio per il futuro:
//   gemini: { nome: 'Gemini', url: 'https://gemini.google.com/app', colore: '#4f8bff', sigla: 'G', logo: 'gemini.svg', metallo: ['#1a3a8a', '#4f8bff', '#cfe0ff'], domini: ['gemini.google.com', 'accounts.google.com'] },
const LOGIN_COMUNI = ['login.microsoftonline.com', 'login.live.com', 'account.live.com', 'appleid.apple.com', 'accounts.google.com', 'challenges.cloudflare.com'];

module.exports = {
  chatgpt: {
    nome: 'ChatGPT',
    url: 'https://chatgpt.com/',
    colore: '#10a37f',
    sigla: 'GPT',
    logo: 'chatgpt.svg',
    metallo: ['#050505', '#2c2c2e', '#b8b8be'],
    // ChatGPT mostra i limiti 5 ore / settimana solo per Codex.
    uso: { tipo: 'pagina', dati: 'https://chatgpt.com/codex/settings/usage', pagina: 'https://chatgpt.com/codex/settings/usage', nota: 'Codex' },
    scadenza: ['https://chatgpt.com/#settings/Account', 'https://chatgpt.com/#settings/Subscription'],
    domini: ['chatgpt.com', 'openai.com', 'oaistatic.com', 'oaiusercontent.com', ...LOGIN_COMUNI],
  },
  claude: {
    nome: 'Claude',
    url: 'https://claude.ai/new',
    colore: '#d97757',
    sigla: 'C',
    logo: 'claude.svg',
    metallo: ['#b5562f', '#d97757', '#ffe3d6'],
    sfondo: ['#f6b393', '#e2825b', '#bf5733'],
    uso: { tipo: 'claude', pagina: 'https://claude.ai/settings/usage' },
    scadenza: ['https://claude.ai/settings/billing'],
    domini: ['claude.ai', 'anthropic.com', 'claude.com', ...LOGIN_COMUNI],
  },
};
