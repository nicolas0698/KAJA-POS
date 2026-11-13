# start.ps1 — Levanta API y Web en segundo plano sin ventanas de cmd.
# Uso: .\start.ps1
# Detener: .\stop.ps1

$root = "F:\PROYECTO KAJA"

# API
$apiLog = "$root\apps\api\api.log"
$apiErr = "$root\apps\api\api-err.log"
$apiProc = Start-Process -FilePath "node" `
  -ArgumentList "src/server.js" `
  -WorkingDirectory "$root\apps\api" `
  -PassThru `
  -WindowStyle Hidden `
  -RedirectStandardOutput $apiLog `
  -RedirectStandardError $apiErr
$env:USE_PG_MEM = "true"
# Set env var for the process
$apiProc | ForEach-Object { $_.StartInfo.EnvironmentVariables["USE_PG_MEM"] = "true" }

# Web
$webLog = "$root\apps\web\web.log"
$webErr = "$root\apps\web\web-err.log"
$webProc = Start-Process -FilePath "node" `
  -ArgumentList "C:\Users\nyco_\AppData\Local\pnpm\package-manager-store\v11\links\@pnpm\exe\11.18.0\d225868c6b3ed8533d25763f704ea0092f381bde16b696b1fd93437779da0ab4\node_modules\@pnpm\exe\dist\pnpm.mjs", "dev" `
  -WorkingDirectory "$root\apps\web" `
  -PassThru `
  -WindowStyle Hidden `
  -RedirectStandardOutput $webLog `
  -RedirectStandardError $webErr

# Save PIDs
$apiProc.Id | Out-File "$root\.api.pid" -Encoding ascii
$webProc.Id | Out-File "$root\.web.pid" -Encoding ascii

Write-Host "API PID: $($apiProc.Id)  ->  http://localhost:3001"
Write-Host "Web PID: $($webProc.Id)  ->  http://localhost:5173"
Write-Host "Logs: api.log, web.log en sus respectivas carpetas"
Write-Host "Para detener: .\stop.ps1"
