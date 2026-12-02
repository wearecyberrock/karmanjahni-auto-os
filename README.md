# Karmanjahni Auto OS

An agent-native automotive dealership, live maritime & Jamaica GPS tracking, Jamaica Customs landed-cost pricing engine, and RBAC-gated **Hermes AI** operations platform for **Karmanjahni Company Limited** (Kingston, Jamaica) — upgraded from [`wearecyberrock/software-enginneering-project-comp2140`](https://github.com/wearecyberrock/software-enginneering-project-comp2140).

## Highlights

- **2D Watercolor Editorial First Impression (Mobile-First):** Scroll-driven hand-painted watercolor SUV driving along a Kingston coastal highway toward the Blue Mountains, with a dedicated thumb-friendly mobile bottom bar, slide-up filter sheets, and zero horizontal overflow on phones.
- **Live Vehicle & Interruption Map:**
  - **Ocean Import Corridors:** Real geodesic sea-lane interpolation (Japan, Thailand, USA, Canada → Panama Canal / Windward Passage → Port of Kingston) with live interruption alerts (canal delays, tropical squalls, port congestion, customs holds) that automatically recalculate ETAs.
  - **Kingston Lots & Local GPS:** Tracks Karmanjahni's two Kingston 10 lots (**1 Perth Avenue** and **8 Woodglen Avenue**), Port Bustamante, live test drives, and geofence alerts.
- **Full Jamaica Landed-Cost & Loan Math:**
  - Computes real `CIF = FOB + Freight + Insurance`, **CET**, **SCT**, **Environmental Levy**, **CAF**, **GCT (15%)**, **Dealer Margin**, and **Estimated Retail (JMD)**, plus exact monthly loan **EMI** amortization.
  - Fixes the legacy COMP2140 `1,850 kg` pickup dead bracket gap and adds **Hybrid**, **Electric (EV 0% SCT)**, **SUV**, and **Parts** support + live FX sync.
- **Native Hermes AI Backend + Plugin Studio + 1-Click SDKs:**
  - Embedded Hermes agent with real dealership tools, session history, and multi-SDK routing (**Built-in Hermes Core**, **Antigravity**, **OpenAI Codex**, **Anthropic Claude SDK**, **T3 Code**, **OpenRouter**, **Ollama**).
  - **Strict Server-Side RBAC:** Public visitors cannot access Hermes or internal BoL/cost data. Regular staff can use Hermes for operations & drafting plugins, while **CEO (Owner)** exclusively controls supplier FOB prices, profit margins, financial reports, FX/duty edits, staff accounts, audit logs, SDK API keys, and plugin approvals.
  - **Plugin Studio:** Staff can author AST-sandboxed formulas, alert scanners, inventory queries, and advisor skills; CEO approves and mounts them directly into Hermes.

## Quick Start

### 1. Backend (FastAPI + SQLAlchemy + Hermes)
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (React 19 + TypeScript + Vite)
```bash
cd frontend
npm install
npm run dev
```

Or build the frontend (`npm run build`) and serve everything from FastAPI on `http://127.0.0.1:8000`.

### Local Demo Accounts

| Role | Username | Password | Hermes Clearance |
| :--- | :--- | :--- | :--- |
| **CEO / Owner** | `ceo_karmanjahni` | `KarmanjahniCEO2026!` | Full access (FOB, margins, FX/duty edits, SDKs, plugin approvals, audit log) |
| **Sales Staff** | `sales_maya` | `KarmanjahniStaff2026!` | Ops Hermes, showroom/quotes, tracking, plugin drafts (CEO data blocked) |
| **Import Ops** | `ops_randre` | `KarmanjahniStaff2026!` | Ops Hermes, BoL tracking, interruptions, GPS (CEO data blocked) |
| **Purchasing** | `purchasing_tyrone` | `KarmanjahniStaff2026!` | Ops Hermes & inventory entry (CEO financials/SDKs blocked) |

## Tests

```bash
cd backend
.venv/bin/pytest -v
```
