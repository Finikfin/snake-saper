# Closes agents' headless browsers started without --mute-audio (the client hears the game through them).
# The user's own windows are never headless, so they are not touched.
# Runs every minute from the scheduled task SnakeMuteBrowsers.
Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe' OR Name='chrome-headless-shell.exe'" |
  Where-Object { $_.CommandLine -match '--headless' -and $_.CommandLine -notmatch '--type=' -and $_.CommandLine -notmatch '--mute-audio' } |
  ForEach-Object { & taskkill.exe /PID $_.ProcessId /T /F 2>$null | Out-Null }
