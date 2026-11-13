# stop.ps1 — Detiene API y Web.

$root = "F:\PROYECTO KAJA"

foreach ($name in @(".api.pid", ".web.pid")) {
    $pidFile = "$root\$name"
    if (Test-Path $pidFile) {
        $pid = [int](Get-Content $pidFile)
        try {
            Stop-Process -Id $pid -Force -ErrorAction Stop
            Write-Host "Detenido PID $pid ($name)"
        } catch {
            Write-Host "PID $pid no encontrado ($name)"
        }
        Remove-Item $pidFile -Force
    }
}

# Matar cualquier node residual en los puertos
Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "*node.exe" } | ForEach-Object {
    # Only kill if it's our process (check command line)
    $cmd = (Get-CimInstance Win32_Process -Filter "ProcessId=$($_.Id)").CommandLine
    if ($cmd -like "*apps\api*" -or $cmd -like "*apps\web*") {
        Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
        Write-Host "Detenido proceso residual: $($_.Id)"
    }
}

Write-Host "Listo."
