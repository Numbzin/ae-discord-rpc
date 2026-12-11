# Builds a signed ZXP into dist/.
#   $env:ZXP_SIGN = "C:\path\ZXPSignCmd.exe"; $env:ZXP_CERT = "C:\path\cert.p12"; $env:ZXP_PASS = "..."
#   powershell -ExecutionPolicy Bypass -File build-zxp.ps1
# ZXPSignCmd: https://github.com/Adobe-CEP/CEP-Resources/tree/master/ZXPSignCMD
# New certificate: ZXPSignCmd -selfSignedCert BR SP Name "ae-discord-rpc" <password> cert.p12 -validityDays 3650
$ErrorActionPreference = "Stop"
$version = ([xml](Get-Content (Join-Path $PSScriptRoot "CSXS\manifest.xml"))).ExtensionManifest.ExtensionBundleVersion
$stage = Join-Path $env:TEMP "ae-discord-rpc-stage"
$dist = Join-Path $PSScriptRoot "dist"
$out = Join-Path $dist "ae-discord-rpc-$version.zxp"

if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force $stage, $dist | Out-Null
foreach ($i in "CSXS", "host", "icons", "libs", "index.html", "panel.css", "panel.js", "rpc.html", "rpc.js", "shared.js") {
    Copy-Item (Join-Path $PSScriptRoot $i) $stage -Recurse
}
if (Test-Path $out) { Remove-Item $out }
& $env:ZXP_SIGN -sign $stage $out $env:ZXP_CERT $env:ZXP_PASS
if ($LASTEXITCODE) { throw "ZXPSignCmd failed" }
& $env:ZXP_SIGN -verify $out
Write-Host $out
