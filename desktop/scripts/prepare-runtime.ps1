$ErrorActionPreference = "Stop"
$Root = Resolve-Path "$PSScriptRoot\..\.."
Write-Host "==> Setting up Karmanjahni Auto OS Desktop Runtime in $Root"

Write-Host "1/3 Creating Python venv & installing backend dependencies..."
python -m venv "$Root\backend\.venv"
& "$Root\backend\.venv\Scripts\pip.exe" install --upgrade pip
& "$Root\backend\.venv\Scripts\pip.exe" install -r "$Root\backend\requirements.txt"

Write-Host "2/3 Building frontend SPA..."
npm --prefix "$Root\frontend" install
npm --prefix "$Root\frontend" run build

Write-Host "3/3 Installing Electron Desktop dependencies..."
npm --prefix "$Root\desktop" install

Write-Host ""
Write-Host "Ready! Launch the Desktop App with:"
Write-Host "  npm --prefix desktop start"
Write-Host "Or build a Windows .exe installer:"
Write-Host "  npm --prefix desktop run dist:win"
