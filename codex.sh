#!/usr/bin/env bash
# Codex con scelta AUTOMATICA dell'account (Linux/macOS). Si usa come il comando codex:
#   echo "$prompt" | "<cartella dati dello switcher>/codex.sh" exec --skip-git-repo-check -
#
# Account possibili: quello in ~/.codex e ogni account ChatGPT collegato a Codex nell'Account Switcher
# (<dati>/codex/<id>). Usa prima l'account attivo finché ha almeno il 5% rimasto nelle 5 ore (e il 2% nella
# settimana), poi quello con più utilizzo rimasto. Se un lavoro si ferma per limite raggiunto, lo rilancia una volta
# con l'account successivo. Su stderr scrive quale account usa. Non legge mai i dati di accesso.
set -u
CODEX="$(command -v codex || true)"
if [ -z "$CODEX" ]; then echo "codex.sh: comando codex non trovato (npm i -g @openai/codex)" >&2; exit 1; fi
QUI="$(cd "$(dirname "$0")" && pwd)"
if [ -f "$QUI/account.json" ]; then DATI="$QUI"; else DATI="$QUI/dati"; fi

# Ordine degli account (una riga per account: home<TAB>nome<TAB>rimasto5<TAB>rimastoSett), calcolato da codex-account.json.
ORDINE="$(python3 - "$DATI/codex-account.json" "$HOME/.codex" <<'PY'
import json, os, sys, time
reg_f, app_home = sys.argv[1], sys.argv[2]
try: reg = json.load(open(reg_f, encoding='utf-8'))
except Exception: reg = None
ora = time.time()
cand = []
def uso(r):
    p5 = ps = 0.0
    if r and r.get('letto') and ora - r['letto'] < 7200:
        if (r.get('reset5') or 0) > ora: p5 = float(r.get('cinque') or 0)
        if (r.get('resetS') or 0) > ora: ps = float(r.get('settimana') or 0)
    return p5, ps
pr = reg.get('principale') if reg else {}
hp = (pr or {}).get('home') or app_home
if not (reg and 'principale' in reg and reg['principale'] is None) and os.path.exists(os.path.join(hp, 'auth.json')):
    cand.append(('_app', 'account principale', hp) + uso(pr))
for a in (reg or {}).get('account', []) or []:
    h = a.get('home') or os.path.join(os.path.dirname(reg_f), 'codex', a['id'])
    if os.path.exists(os.path.join(h, 'auth.json')): cand.append((a['id'], a.get('nome') or a['id'], h) + uso(a))
if not cand: cand = [('_app', 'account di Codex', app_home, 0.0, 0.0)]
ok = [c for c in cand if c[3] < 95 and c[4] < 98]
primo = [c for c in ok if c[2] == app_home][:1] or [c for c in ok if c[0] == '_app'][:1]
altri = sorted([c for c in ok if c not in primo], key=lambda c: (c[3], c[4]))
ordine = primo + altri
if not ordine:
    ordine = sorted(cand, key=lambda c: c[3])[:1]
    print('Codex: tutti gli account sono al limite, provo comunque con quello che ha piu utilizzo rimasto', file=sys.stderr)
for c in ordine: print('\t'.join([c[2], c[1], str(round(100 - c[3])), str(round(100 - c[4]))]))
PY
)"
[ -z "$ORDINE" ] && ORDINE="$HOME/.codex	account di Codex	?	?"

# Il prompt da stdin serve anche al secondo tentativo: si tiene in un file temporaneo.
INPUT=""
if [ ! -t 0 ]; then INPUT="$(mktemp)"; cat > "$INPUT"; trap 'rm -f "$INPUT"' EXIT; fi
LOG="$(mktemp)"; trap 'rm -f "$INPUT" "$LOG"' EXIT

codice=1; i=0; n=$(printf '%s\n' "$ORDINE" | wc -l)
while IFS=$'\t' read -r home nome r5 rs; do
  i=$((i + 1))
  echo "Codex: $nome (rimasto 5 ore ${r5}%, settimana ${rs}%)" >&2
  if [ -n "$INPUT" ]; then CODEX_HOME="$home" "$CODEX" "$@" < "$INPUT" 2> >(tee "$LOG" >&2) | tee -a "$LOG"
  else CODEX_HOME="$home" "$CODEX" "$@" 2> >(tee "$LOG" >&2) | tee -a "$LOG"; fi
  codice=${PIPESTATUS[0]}
  if [ "$codice" -eq 0 ] || ! grep -qiE 'usage limit|rate limit|hit your limit|limit reached|quota exceeded|too many requests' "$LOG" || [ "$i" -ge "$n" ] || [ "$i" -ge 2 ]; then break; fi
  echo "Codex: limite raggiunto su $nome, rilancio con l'account successivo" >&2
  : > "$LOG"
done <<< "$ORDINE"
exit "$codice"
