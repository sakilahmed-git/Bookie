# Bookie one-time setup (Windows PowerShell). Run from the repository root:  .\scripts\setup.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Write-Host "== Backend ==" -ForegroundColor Cyan
Set-Location "$root\backend"
if (-not (Test-Path .venv)) { py -3.12 -m venv .venv }
& .\.venv\Scripts\python.exe -m pip install --upgrade pip
& .\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
& .\.venv\Scripts\python.exe -m spacy download en_core_web_sm
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
Write-Host "== Frontend ==" -ForegroundColor Cyan
Set-Location "$root\frontend"
npm install
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
Set-Location $root
Write-Host "`nSetup complete. Start Bookie with:  .\scripts\start.ps1" -ForegroundColor Green
