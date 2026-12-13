# Сторож фермы: раз в час проверяет, что диспетчер и мост офиса живы; если нет — запускает.
# Пауза вручную: файл farm/AUTO_STOP (сторож его уважает).
$root = Split-Path (Split-Path $PSScriptRoot)
$log = Join-Path $root 'farm\runs\watchdog.log'
function Log($m) { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date).ToString('s'), $m) -Encoding utf8 }
function Alive($pat) { [bool](Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -match $pat }) }
if (Test-Path (Join-Path $root 'farm\AUTO_STOP')) { Log 'AUTO_STOP стоит — не трогаю'; exit 0 }
# Зависший диспетчер: процесс жив, но пульс (farm\runs\auto.heartbeat, раз в минуту) старше 15 минут — снимаем и перезапускаем.
$hb = Join-Path $root 'farm\runs\auto.heartbeat'
if ((Test-Path $hb) -and (Alive 'scripts[\/]farm[\/]auto\.mjs') -and ((Get-Date) - (Get-Item $hb).LastWriteTime).TotalMinutes -gt 15) {
  Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -match 'scripts[\/]farm[\/]auto\.mjs' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Log 'диспетчер завис (нет пульса 15 минут) — снят'
}
if (-not (Alive 'scripts[\/]farm[\/]auto\.mjs')) {
  Remove-Item (Join-Path $root 'farm\.auto.lock') -ErrorAction SilentlyContinue
  Start-Process node.exe -ArgumentList 'scripts/farm/auto.mjs' -WorkingDirectory $root -WindowStyle Hidden
  Log 'диспетчер не работал — запущен'
} else { Log 'диспетчер жив' }
if (-not (Alive 'office-bridge\.mjs')) {
  Start-Process node.exe -ArgumentList 'scripts/farm/office-bridge.mjs' -WorkingDirectory $root -WindowStyle Hidden
  Log 'мост офиса не работал — запущен'
}
# задачи, заблокированные только из-за грязного репозитория, — обратно в очередь
$f = Join-Path $root 'farm\backlog.json'
try {
  $b = Get-Content $f -Raw -Encoding utf8 | ConvertFrom-Json
  $n = 0
  foreach ($t in $b.tasks) { if ($t.status -eq 'blocked' -and "$($t.note)" -match 'незакоммиченные изменения') { $t.status = 'todo'; $t | Add-Member -NotePropertyName attempts -NotePropertyValue 0 -Force; $n++ } }
  if ($n -gt 0) { $tmp = "$f.tmp"; [IO.File]::WriteAllText($tmp, ($b | ConvertTo-Json -Depth 20), (New-Object Text.UTF8Encoding $false)); Move-Item $tmp $f -Force; Log "вернул в очередь задач: $n" }
} catch { Log "backlog занят: $($_.Exception.Message)" }
