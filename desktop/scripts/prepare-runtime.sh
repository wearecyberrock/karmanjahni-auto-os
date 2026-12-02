#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
echo "==> Setting up Karmanjahni Auto OS Desktop Runtime in $ROOT"

echo "1/3 Creating Python venv & installing backend dependencies..."
python3 -m venv "$ROOT/backend/.venv"
"$ROOT/backend/.venv/bin/pip" install --upgrade pip
"$ROOT/backend/.venv/bin/pip" install -r "$ROOT/backend/requirements.txt"

echo "2/3 Building frontend SPA..."
npm --prefix "$ROOT/frontend" install
npm --prefix "$ROOT/frontend" run build

echo "3/3 Installing Electron Desktop dependencies..."
npm --prefix "$ROOT/desktop" install

echo ""
echo "Ready! Launch the Desktop App with:"
echo "  npm --prefix desktop start"
echo "Or build an installer (.exe / .dmg / .AppImage):"
echo "  npm --prefix desktop run dist"
