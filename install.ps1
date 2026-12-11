# Installs the extension for the current user and enables unsigned CEP extensions.
# Run from this folder:  powershell -ExecutionPolicy Bypass -File install.ps1
$dest = Join-Path $env:APPDATA "Adobe\CEP\extensions\com.tee.discord-rpc"
$items = "CSXS", "host", "icons", "libs", "index.html", "panel.css", "panel.js", "rpc.html", "rpc.js", "shared.js"

if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
New-Item -ItemType Directory -Force $dest | Out-Null
foreach ($i in $items) { Copy-Item (Join-Path $PSScriptRoot $i) $dest -Recurse -Force }

# The extension is not signed, so CEP only loads it with PlayerDebugMode on.
# CSXS.9 = CC 2019/2020, 10 = 2021, 11 = 2022-2024, 12 = 2025+
foreach ($v in 9..12) {
    $key = "HKCU:\Software\Adobe\CSXS.$v"
    New-Item -Path $key -Force | Out-Null
    Set-ItemProperty -Path $key -Name PlayerDebugMode -Value "1"
}

Write-Host "Instalado em $dest"
Write-Host "Reabra o app da Adobe e abra Janela > Extensoes > Discord Rich Presence."
