# Codex per le sessioni di Claude, con scelta AUTOMATICA dell'account.
# Si usa come codex.exe, da PowerShell:
#   $q | & '<cartella dati dello switcher>\codex.ps1' exec --skip-git-repo-check -m gpt-6.2-sol -s workspace-write -C <cartella> -
#
# Account possibili: quello dell'app Codex (C:\Users\<utente>\.codex) e ogni account ChatGPT collegato a Codex
# nell'Account Switcher (<dati>\codex\<id>). Usa l'account principale finché ha almeno il 5%
# rimasto nelle 5 ore (e il 2% nella settimana); poi passa da solo a quello con più utilizzo rimasto.
# Se un lavoro si ferma per limite raggiunto, lo rilancia una volta con l'account successivo.
# Su stderr scrive quale account usa. Non legge né mostra mai i dati di accesso (controlla solo che auth.json esista).
$ErrorActionPreference = 'Stop'
# Testo in UTF-8 verso e da codex.exe: con la codifica di Windows PowerShell 5.1 (ASCII) le lettere accentate
# e le virgolette «» “” arrivavano ad Astra/Sol come '?'.
$utf8 = New-Object System.Text.UTF8Encoding $false
$OutputEncoding = $utf8
try { [Console]::OutputEncoding = $utf8; [Console]::InputEncoding = $utf8 } catch { }
# Codex: quello dell'app desktop (Microsoft Store) oppure il comando codex installato con npm.
$x = $null
$pkg = Get-AppxPackage -Name 'OpenAI.Codex' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($pkg) { $x = Join-Path $pkg.InstallLocation 'app\resources\codex.exe'; if (-not (Test-Path $x)) { $x = $null } }
if (-not $x) { $cmd = Get-Command codex -CommandType Application, ExternalScript -ErrorAction SilentlyContinue | Select-Object -First 1; if ($cmd) { $x = $cmd.Source } }
if (-not $x) { [Console]::Error.WriteLine('codex.ps1: Codex non trovato (app Codex o comando codex)'); exit 1 }
# Dati dello switcher: questo script sta nella cartella dati (programma installato) oppure accanto a "dati".
$dati = if (Test-Path (Join-Path $PSScriptRoot 'account.json')) { $PSScriptRoot } else { Join-Path $PSScriptRoot 'dati' }
$appHome = Join-Path $HOME '.codex'

function Read-Uso([string]$codexHome) {
  # Ultimo "rate_limits" scritto da Codex nei file di sessione di quella cartella (il più alto tra i file dell'ultima ora).
  $files = @()
  for ($g = 0; $g -lt 8; $g++) {
    $d = (Get-Date).AddDays(-$g)
    $dir = Join-Path $codexHome ('sessions\{0:yyyy}\{0:MM}\{0:dd}' -f $d)
    if (Test-Path $dir) { $files += Get-ChildItem $dir -Filter 'rollout-*.jsonl' -File }
  }
  if (-not $files) { return $null }
  $files = $files | Sort-Object LastWriteTime -Descending
  $limite = $files[0].LastWriteTime.AddHours(-1)
  $re = '"rate_limits":\{(?:"limit_id":"codex",)?(?:"limit_name":[^,]*,)?"primary":\{"used_percent":([\d.]+),"window_minutes":\d+,"resets_at":(\d+)\},"secondary":\{"used_percent":([\d.]+),"window_minutes":\d+,"resets_at":(\d+)\}'
  $ora = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
  $meglio = $null
  foreach ($f in ($files | Where-Object { $_.LastWriteTime -ge $limite } | Select-Object -First 12)) {
    try {
      $fs = [IO.File]::Open($f.FullName, 'Open', 'Read', 'ReadWrite')
      $n = [Math]::Min($fs.Length, 400000); $fs.Seek(-$n, 'End') | Out-Null
      $buf = New-Object byte[] $n; [void]$fs.Read($buf, 0, $n); $fs.Close()
      $ms = [regex]::Matches([Text.Encoding]::UTF8.GetString($buf), $re)
      if ($ms.Count -eq 0) { continue }
      $m = $ms[$ms.Count - 1]
      $p = [double]$m.Groups[1].Value; if ([long]$m.Groups[2].Value -lt $ora) { $p = 0 }
      $s = [double]$m.Groups[3].Value; if ([long]$m.Groups[4].Value -lt $ora) { $s = 0 }
      if (-not $meglio -or $p -gt $meglio.cinque) { $meglio = [pscustomobject]@{ cinque = $p; settimana = $s } }
    } catch { }
  }
  return $meglio
}

# Account disponibili: lo switcher scrive in codex-account.json dove sta il login di ciascuno adesso
# (quello aperto nell'app Codex è in C:\Users\<utente>\.codex, gli altri in dati\codex\<id>).
$reg = $null
$fReg = Join-Path $dati 'codex-account.json'
if (Test-Path $fReg) { try { $reg = Get-Content $fReg -Raw -Encoding UTF8 | ConvertFrom-Json } catch { } }
$hp = if ($reg -and $reg.principale -and $reg.principale.home) { $reg.principale.home } else { $appHome }
$cand = @()
if (-not ($reg -and $reg.PSObject.Properties['principale'] -and $null -eq $reg.principale) -and (Test-Path (Join-Path $hp 'auth.json'))) { $cand += [pscustomobject]@{ id = '_app'; nome = 'account principale'; home = $hp } }
if ($reg -and $reg.account) {
  foreach ($a in $reg.account) {
    $h = if ($a.home) { $a.home } else { Join-Path $dati "codex\$($a.id)" }
    if (Test-Path (Join-Path $h 'auth.json')) { $cand += [pscustomobject]@{ id = $a.id; nome = $a.nome; home = $h } }
  }
}
if (-not $cand) { $cand = @([pscustomobject]@{ id = '_app'; nome = 'account di Codex'; home = $appHome }) }
foreach ($c in $cand) {
  $u = Read-Uso $c.home
  if ($reg) { $u = $null } # le chat sono in comune tra gli account: vale l'utilizzo che lo switcher chiede a Codex per ognuno
  $p5 = if ($u) { $u.cinque } else { 0 }; $pS = if ($u) { $u.settimana } else { 0 }
  # Utilizzo letto dallo switcher sulla pagina Utilizzo (se recente e non ancora azzerato): vale il più alto dei due.
  $r = if ($c.id -eq '_app') { if ($reg) { $reg.principale } } elseif ($reg -and $reg.account) { $reg.account | Where-Object { $_.id -eq $c.id } | Select-Object -First 1 }
  $ora = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
  if ($r -and $r.letto -and ($ora - $r.letto) -lt 7200) {
    if ($r.reset5 -gt $ora -and $r.cinque -gt $p5) { $p5 = [double]$r.cinque }
    if ($r.resetS -gt $ora -and $r.settimana -gt $pS) { $pS = [double]$r.settimana }
  }
  $c | Add-Member cinque $p5
  $c | Add-Member settimana $pS
  $c | Add-Member ok (($c.cinque -lt 95) -and ($c.settimana -lt 98))
}
# Prima l'account aperto nell'app Codex (come quando Claude chiamava codex.exe da solo), se ha margine.
$primo = $cand | Where-Object { $_.home -eq $appHome -and $_.ok } | Select-Object -First 1
if (-not $primo) { $primo = $cand | Where-Object { $_.id -eq '_app' -and $_.ok } | Select-Object -First 1 }
$altri = @($cand | Where-Object { $_.ok -and $_.id -ne $primo.id } | Sort-Object cinque, settimana)
$ordine = @(); if ($primo) { $ordine += $primo }; $ordine += $altri
if (-not $ordine) {
  $ordine = @($cand | Sort-Object cinque | Select-Object -First 1)
  [Console]::Error.WriteLine('Codex: tutti gli account sono al limite, provo comunque con quello che ha piu utilizzo rimasto')
}

$OutputEncoding = New-Object System.Text.UTF8Encoding $false
$righe = if ($MyInvocation.ExpectingInput) { @($input) } else { $null }
$ErrorActionPreference = 'Continue'
$codice = 1
for ($i = 0; $i -lt [Math]::Min($ordine.Count, 2); $i++) {
  $c = $ordine[$i]
  $env:CODEX_HOME = $c.home
  [Console]::Error.WriteLine(("Codex: {0} (rimasto 5 ore {1:0}%, settimana {2:0}%)" -f $c.nome, (100 - $c.cinque), (100 - $c.settimana)))
  # stdout e stderr di Codex passano subito (stderr pulito, senza le righe di errore di PowerShell) e restano per il controllo del limite.
  $testo = New-Object System.Text.StringBuilder
  $scorri = {
    process {
      if ($_ -is [System.Management.Automation.ErrorRecord]) { $s = $_.Exception.Message; [Console]::Error.WriteLine($s) } else { $s = "$_"; $_ }
      [void]$testo.AppendLine($s)
    }
  }
  if ($righe) { $righe | & $x @args 2>&1 | & $scorri } else { & $x @args 2>&1 | & $scorri }
  $codice = $LASTEXITCODE
  $limite = $testo.ToString() -match '(?i)usage limit|rate limit|hit your limit|limit reached|quota exceeded|too many requests'
  if ($codice -eq 0 -or -not $limite -or $i + 1 -ge $ordine.Count) { break }
  [Console]::Error.WriteLine("Codex: limite raggiunto su $($c.nome), rilancio con $($ordine[$i + 1].nome)")
}
exit $codice
