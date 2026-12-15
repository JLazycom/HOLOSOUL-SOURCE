$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
Write-Host "HOLOSOUL STARTUP" -ForegroundColor Cyan
try {
if (-not (Get-Command node.exe -ErrorAction SilentlyContinue)) { throw "Node.js not found. Install Node.js LTS." }
if (-not (Test-Path ".\node_modules")) { & npm.cmd install; if ($LASTEXITCODE -ne 0) { throw "npm install failed" } }
& npm.cmd run dev
if ($LASTEXITCODE -ne 0) { throw "Server stopped with an error." }
} catch { Write-Host $_.Exception.Message -ForegroundColor Red }
Read-Host "Press Enter to close"
