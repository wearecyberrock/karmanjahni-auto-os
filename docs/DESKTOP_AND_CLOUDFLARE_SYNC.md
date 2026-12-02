# Karmanjahni Auto OS — Local Desktop App + 24/7 Cloudflare Public Website Extension

## Architecture Overview ($0/Month Hosting)

1. **Karmanjahni Desktop App (`desktop/` — Electron + Local FastAPI + Full Hermes AI)**
   - Runs privately on the dealership office computer (Windows `.exe`, macOS `.dmg`, or Linux `.AppImage`).
   - Stores the SQLite database & vehicle photos locally in the OS app-data folder (`app.getPath('userData')`).
   - Runs **Full Real Hermes AI** natively with zero API-key lock-in: detects `~/.hermes/auth.json`, `~/.codex/auth.json`, `~/.claude`, Google Antigravity OAuth, OpenAI Codex Device Login, Claude Code, local Ollama, and T3 Code.
   - **CEO Financial Vault** (FOB purchase prices, supplier invoices, profit margins, Bill of Lading numbers, staff accounts, audit logs) **never leaves the dealership computer**.

2. **24/7 Public Website (`https://karmanjahni.poweredbyagentsar.workers.dev` — Cloudflare Workers Free Tier)**
   - Stays online 24/7 even when the Kingston office computer is turned off.
   - Serves the 3D watercolor Kingston highway showroom, public vehicle search/compare, JMD loan calculator, public arrival map, and customer inquiry/test-drive/trade-in forms.

3. **Two-Way Sync Bridge (`Website Sync & Leads` tab in Desktop App)**
   - **Push (Desktop → Cloudflare):** Staff toggle `Live / Hidden` (`show_on_website`) per vehicle and click **Sync Website & Pull Leads**. A hard privacy filter strips all FOB, margin, supplier, and BoL fields before pushing to `POST /api/sync/publish`.
   - **Pull (Cloudflare → Desktop):** Customer inquiries submitted on the public website queue on Cloudflare and sync straight into the office Desktop App's SQLite inbox (`GET /api/sync/inquiries` + `POST /api/sync/inquiries/ack`) with zero duplicates.

---

## Quick Start: Run or Build the Desktop App

### macOS / Linux
```bash
chmod +x desktop/scripts/prepare-runtime.sh
./desktop/scripts/prepare-runtime.sh

# Launch the Desktop App directly
npm --prefix desktop start

# Build installable packages (.dmg on macOS / .AppImage & .deb on Linux)
npm --prefix desktop run dist
```

### Windows (PowerShell)
```powershell
.\desktop\scripts\prepare-runtime.ps1

# Launch the Desktop App directly
npm --prefix desktop start

# Build Windows .exe installer + portable binary
npm --prefix desktop run dist:win
```

Installers are written to `desktop/dist-installers/`.

---

## Optional: Permanent Free-Tier Cloudflare KV Persistence (Recommended)

Out of the box, the Cloudflare Worker sync bridge works immediately with zero extra bindings (using edge memory cache). To ensure published vehicles and queued customer leads survive Worker cold starts permanently on **Cloudflare's Free Tier**:

1. In Cloudflare Dashboard → **Storage & Databases → KV**, create a namespace named `KARMANJAHNI_STORE`.
2. In your Worker (`karmanjahni`) → **Settings → Bindings**, bind that KV namespace with variable name:
   - **`STORE_KV`**
3. In **Settings → Variables and Secrets**, add a secret named:
   - **`SYNC_SECRET`** (choose any strong passphrase)
4. In the Karmanjahni Desktop App (signed in as CEO) → **Website Sync & Leads → CEO Cloudflare Extension Pairing**, paste that exact `SYNC_SECRET` and click **Save Pairing Settings**.
