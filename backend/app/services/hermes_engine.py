"""Native Hermes AI Backend for Karmanjahni Auto OS.

Designed as if Hermes was born inside Karmanjahni Auto OS:
- Staff & CEO ONLY (public visitors can never access Hermes)
- Hard RBAC enforcement inside every tool executor (staff CANNOT coax Hermes into revealing
  supplier FOB purchase costs, profit margins, financial reports, FX/duty edits, audit logs,
  SDK keys, or approving plugins — every blocked attempt is logged to audit_logs!)
- Multi-SDK provider routing:
    * builtin_hermes (zero-config deterministic tool runner — works out of the box!)
    * antigravity (Antigravity / Gemini OpenAI-compatible gateway)
    * codex (OpenAI Codex / GPT API)
    * claude_sdk (Anthropic Claude Messages API with native tool_use)
    * t3_code (T3 Code local/remote coding workspace bridge)
    * openrouter / ollama
- Automatically mounts every CEO-approved HermesPlugin as a callable Hermes tool!
"""

from datetime import datetime, timezone
from decimal import Decimal
import json
import re
import httpx
from sqlalchemy.orm import Session

from app.auth import is_ceo, record_audit
from app.models import (
    AuditLog,
    CustomerInquiry,
    DutyTier,
    FxRate,
    HermesMessage,
    HermesPlugin,
    HermesProvider,
    HermesSession,
    LocalGpsTracker,
    Shipment,
    ShipmentInterruption,
    User,
    Vehicle,
)
from app.services.catalog_service import search_public_catalog
from app.services.plugin_runtime import execute_plugin, slugify_plugin
from app.services.pricing_engine import calculate_loan_payment, calculate_vehicle_pricing, serialize_pricing_for_user
from app.services.tracking_service import (
    is_valid_bol,
    log_interruption,
    serialize_shipment_map_item,
    VALID_SHIPMENT_STATUSES,
)

# Tool registry metadata exposed to UI & LLM tool-calling schemas
CORE_TOOLS = [
    {
        "name": "search_inventory",
        "description": "Search Karmanjahni vehicles by keyword, category, fuel type, or availability.",
        "ceo_only": False,
        "parameters": {"q": "string", "category": "string", "section": "available|upcoming|all"},
    },
    {
        "name": "track_shipment_by_bol",
        "description": "Track an ocean import shipment by Bill of Lading including live coordinates, ETA, and active interruptions.",
        "ceo_only": False,
        "parameters": {"bill_of_lading": "string"},
    },
    {
        "name": "get_live_map_summary",
        "description": "Summarize all active ocean vessels, active interruptions, and Jamaica local GPS trackers.",
        "ceo_only": False,
        "parameters": {},
    },
    {
        "name": "list_active_interruptions",
        "description": "List all unresolved maritime and customs interruptions affecting Karmanjahni shipments.",
        "ceo_only": False,
        "parameters": {},
    },
    {
        "name": "log_shipment_interruption",
        "description": "Log a new maritime, port, weather, or customs interruption on a shipment and recalculate ETA.",
        "ceo_only": False,
        "parameters": {
            "bill_of_lading": "string",
            "title": "string",
            "description": "string",
            "category": "weather|port_congestion|customs_hold|canal_delay|mechanical|documentation",
            "severity": "info|warning|critical",
            "estimated_delay_days": "integer",
        },
    },
    {
        "name": "calculate_customer_quote",
        "description": "Calculate a customer-safe JMD retail estimate and monthly financing options for a vehicle.",
        "ceo_only": False,
        "parameters": {"stock_code": "string", "down_payment_pct": "number", "term_months": "integer"},
    },
    {
        "name": "list_customer_inquiries",
        "description": "List recent customer test drives, callbacks, and trade-in inquiries.",
        "ceo_only": False,
        "parameters": {},
    },
    {
        "name": "sync_website_and_leads",
        "description": "Push public-safe vehicles to the 24/7 Cloudflare website and pull new customer inquiries into the local desktop app.",
        "ceo_only": False,
        "parameters": {"action": "full|push|pull"},
    },
    {
        "name": "draft_hermes_plugin",
        "description": "Draft a new Hermes plugin (submitted for CEO approval before activation).",
        "ceo_only": False,
        "parameters": {"name": "string", "description": "string", "plugin_type": "metric_formula|alert_rule|template_query|prompt_skill", "formula": "string"},
    },
    {
        "name": "memory_search",
        "description": "Recall persistent Karmanjahni dealership memories, SOPs, bank rates & port procedures.",
        "ceo_only": False,
        "parameters": {"query": "string"},
    },
    {
        "name": "memory_save",
        "description": "Save a new persistent fact or dealership SOP into Hermes cross-session memory.",
        "ceo_only": False,
        "parameters": {"title": "string", "content": "string", "category": "string"},
    },
    {
        "name": "skills_list",
        "description": "List all available Hermes Skills (Customs, WhatsApp Closer, Storm Response, Instagram Writer, Trade-In).",
        "ceo_only": False,
        "parameters": {},
    },
    {
        "name": "skill_run",
        "description": "Execute a Hermes Skill against live Karmanjahni inventory or shipment context.",
        "ceo_only": False,
        "parameters": {"slug": "string", "stock_code": "string"},
    },
    {
        "name": "cron_list_and_run",
        "description": "Inspect or trigger scheduled autonomous Hermes watchdogs & daily digests.",
        "ceo_only": False,
        "parameters": {},
    },
    {
        "name": "delegate_fleet_audit",
        "description": "Delegate a multi-step sub-agent audit across delayed vessels, interruptions & pending buyer leads.",
        "ceo_only": False,
        "parameters": {},
    },
    {
        "name": "hermes_model_setup_guide",
        "description": "Run Hermes OAuth / Local Auto-Setup wizard for Antigravity, OpenAI Codex, Claude Code, T3 Code, Nous & Ollama (no raw API keys needed).",
        "ceo_only": False,
        "parameters": {"provider": "string"},
    },
    # --- CEO ONLY TOOLS ---
    {
        "name": "get_ceo_financial_summary",
        "description": "[CEO ONLY] Full inventory valuation, total FOB exposure, landed customs cost, and projected net profit margins.",
        "ceo_only": True,
        "parameters": {},
    },
    {
        "name": "get_vehicle_cost_and_margin",
        "description": "[CEO ONLY] Inspect exact FOB purchase price, supplier, freight, insurance, CET/SCT/GCT breakdown, and dealer margin for a vehicle.",
        "ceo_only": True,
        "parameters": {"stock_code": "string"},
    },
    {
        "name": "update_fx_rate",
        "description": "[CEO ONLY] Override an FX currency rate to JMD.",
        "ceo_only": True,
        "parameters": {"currency_code": "string", "rate_to_jmd": "number"},
    },
    {
        "name": "approve_hermes_plugin",
        "description": "[CEO ONLY] Approve and activate a pending Hermes plugin by slug.",
        "ceo_only": True,
        "parameters": {"slug": "string"},
    },
    {
        "name": "view_audit_logs",
        "description": "[CEO ONLY] Inspect recent security, RBAC denial, and operational audit logs.",
        "ceo_only": True,
        "parameters": {"limit": "integer"},
    },
]


def get_available_tools_for_user(db: Session, user: User) -> list[dict]:
    """Return tools annotated with lock status so UI clearly shows Staff vs CEO boundaries."""
    ceo = is_ceo(user)
    tools = []
    for t in CORE_TOOLS:
        tools.append({**t, "locked_for_user": bool(t["ceo_only"] and not ceo), "source": "core"})

    active_plugins = db.query(HermesPlugin).filter(HermesPlugin.status == "active").all()
    for p in active_plugins:
        allowed_roles = json.loads(p.allowed_roles_json or "[]")
        locked = (not ceo) and (user.role not in allowed_roles)
        tools.append(
            {
                "name": f"plugin:{p.slug}",
                "description": f"[Plugin v{p.version}] {p.description}",
                "ceo_only": allowed_roles == ["owner"],
                "locked_for_user": locked,
                "parameters": json.loads(p.input_schema_json or "{}"),
                "source": "plugin",
            }
        )
    return tools


def execute_hermes_tool(db: Session, user: User, tool_name: str, args: dict | None = None) -> dict:
    """Execute a Hermes tool with hard server-side RBAC checks and audit logging."""
    params = args or {}
    ceo = is_ceo(user)

    # Check dynamic plugin invocation
    if tool_name.startswith("plugin:"):
        slug = tool_name.split(":", 1)[1]
        plugin = db.query(HermesPlugin).filter(HermesPlugin.slug == slug).first()
        if not plugin:
            return {"ok": False, "error": f"Plugin '{slug}' not found."}
        try:
            res = execute_plugin(db, plugin, user, params)
            record_audit(db, user, f"hermes_tool:{tool_name}", slug, outcome="allowed", details=params)
            return {"ok": True, "data": res}
        except PermissionError as exc:
            record_audit(db, user, f"hermes_tool:{tool_name}", slug, outcome="denied_rbac", details={"reason": str(exc)})
            return {"ok": False, "rbac_blocked": True, "error": str(exc)}

    tool_meta = next((t for t in CORE_TOOLS if t["name"] == tool_name), None)
    if tool_meta is None:
        return {"ok": False, "error": f"Unknown Hermes tool '{tool_name}'."}

    if tool_meta["ceo_only"] and not ceo:
        msg = (
            f"ACCESS BLOCKED BY RBAC: Tool '{tool_name}' accesses CEO-only data "
            f"(FOB purchase costs, profit margins, FX/duty edits, audit logs, or plugin approvals). "
            f"Your role is '{user.role}'. This attempt has been logged."
        )
        record_audit(db, user, f"hermes_tool:{tool_name}", "ceo_restricted", outcome="denied_rbac", details=params)
        return {"ok": False, "rbac_blocked": True, "error": msg}

    # --- Execute permitted tools ---
    if tool_name == "search_inventory":
        items = search_public_catalog(
            db,
            q=str(params.get("q") or ""),
            category=str(params.get("category") or ""),
            section=str(params.get("section") or ""),
        )
        record_audit(db, user, "hermes_tool:search_inventory", "vehicles", details=params)
        return {"ok": True, "data": {"count": len(items), "vehicles": items[:12]}}

    if tool_name == "track_shipment_by_bol":
        bol = str(params.get("bill_of_lading") or "").strip().upper()
        if not is_valid_bol(bol):
            return {"ok": False, "error": "Invalid Bill of Lading format."}
        shipment = db.query(Shipment).filter(Shipment.bill_of_lading == bol, Shipment.is_deleted.is_(False)).first()
        if not shipment:
            return {"ok": False, "error": f"No active shipment found for BoL '{bol}'."}
        record_audit(db, user, "hermes_tool:track_shipment_by_bol", bol)
        return {"ok": True, "data": serialize_shipment_map_item(shipment, include_internal=True)}

    if tool_name == "get_live_map_summary":
        shipments = db.query(Shipment).filter(Shipment.is_deleted.is_(False)).all()
        gps_units = db.query(LocalGpsTracker).all()
        ocean_list = [serialize_shipment_map_item(s, include_internal=True) for s in shipments]
        delayed = [s for s in ocean_list if s["has_interruption"] or s["status"] == "Delayed"]
        gps_alerts = [g for g in gps_units if g.geofence_status == "geofence_alert"]
        record_audit(db, user, "hermes_tool:get_live_map_summary", "map")
        return {
            "ok": True,
            "data": {
                "total_ocean_shipments": len(ocean_list),
                "delayed_or_interrupted": len(delayed),
                "local_gps_tracked": len(gps_units),
                "gps_geofence_alerts": len(gps_alerts),
                "shipments": [
                    {
                        "bol": s["bill_of_lading"],
                        "vehicle": s["vehicle_title"],
                        "status": s["status"],
                        "progress_pct": s["progress_pct"],
                        "eta": s["eta_date"],
                        "nearest_waypoint": s["nearest_waypoint"],
                        "interruptions": len(s["active_interruptions"]),
                    }
                    for s in ocean_list
                ],
            },
        }

    if tool_name == "list_active_interruptions":
        interruptions = (
            db.query(ShipmentInterruption)
            .filter(ShipmentInterruption.is_resolved.is_(False))
            .order_by(ShipmentInterruption.created_at.desc())
            .all()
        )
        record_audit(db, user, "hermes_tool:list_active_interruptions", "interruptions")
        return {
            "ok": True,
            "data": {
                "count": len(interruptions),
                "interruptions": [
                    {
                        "id": i.id,
                        "bol": i.shipment.bill_of_lading,
                        "vehicle": f"{i.shipment.vehicle.year} {i.shipment.vehicle.make} {i.shipment.vehicle.model}",
                        "severity": i.severity,
                        "category": i.category,
                        "title": i.title,
                        "location": i.location_name,
                        "delay_days": i.estimated_delay_days,
                    }
                    for i in interruptions
                ],
            },
        }

    if tool_name == "log_shipment_interruption":
        bol = str(params.get("bill_of_lading") or "").strip().upper()
        shipment = db.query(Shipment).filter(Shipment.bill_of_lading == bol, Shipment.is_deleted.is_(False)).first()
        if not shipment:
            return {"ok": False, "error": f"Shipment '{bol}' not found."}
        intr = log_interruption(
            db,
            shipment,
            title=str(params.get("title") or "Transit Delay Reported"),
            description=str(params.get("description") or "Logged via Hermes Operations Console"),
            category=str(params.get("category") or "port_congestion"),
            severity=str(params.get("severity") or "warning"),
            estimated_delay_days=int(params.get("estimated_delay_days", 2)),
            created_by_id=user.id,
        )
        record_audit(db, user, "hermes_tool:log_shipment_interruption", bol, details={"interruption_id": intr.id})
        return {
            "ok": True,
            "data": {
                "interruption_id": intr.id,
                "bol": bol,
                "new_status": shipment.status,
                "new_eta": shipment.eta_date.isoformat() if shipment.eta_date else None,
                "total_delay_days": shipment.delay_days,
            },
        }

    if tool_name == "calculate_customer_quote":
        code = str(params.get("stock_code") or "").strip().upper()
        vehicle = db.query(Vehicle).filter(Vehicle.stock_code == code, Vehicle.is_deleted.is_(False)).first()
        if not vehicle:
            vehicle = db.query(Vehicle).filter(Vehicle.is_deleted.is_(False)).first()
        if not vehicle:
            return {"ok": False, "error": "No active vehicle found to quote."}
        breakdown = calculate_vehicle_pricing(db, vehicle)
        safe_pricing = serialize_pricing_for_user(breakdown, user)
        down_pct = Decimal(str(params.get("down_payment_pct", 20)))
        term = int(params.get("term_months", 60))
        down_jmd = breakdown.estimated_retail_jmd * down_pct / Decimal("100")
        loan = calculate_loan_payment(breakdown.estimated_retail_jmd, down_jmd, Decimal("10.5"), term)
        record_audit(db, user, "hermes_tool:calculate_customer_quote", vehicle.stock_code)
        return {
            "ok": True,
            "data": {
                "vehicle": f"{vehicle.year} {vehicle.make} {vehicle.model}",
                "stock_code": vehicle.stock_code,
                "pricing": safe_pricing,
                "financing_estimate": loan,
            },
        }

    if tool_name == "list_customer_inquiries":
        inquiries = db.query(CustomerInquiry).order_by(CustomerInquiry.created_at.desc()).limit(10).all()
        record_audit(db, user, "hermes_tool:list_customer_inquiries", "inquiries")
        return {
            "ok": True,
            "data": {
                "count": len(inquiries),
                "inquiries": [
                    {
                        "id": q.id,
                        "type": q.inquiry_type,
                        "customer": q.customer_name,
                        "phone": q.phone,
                        "status": q.status,
                        "message": q.message,
                    }
                    for q in inquiries
                ],
            },
        }

    if tool_name == "draft_hermes_plugin":
        name = str(params.get("name") or "Custom Dealership Helper")
        slug = slugify_plugin(name)
        existing = db.query(HermesPlugin).filter(HermesPlugin.slug == slug).first()
        if existing:
            slug = f"{slug}_{int(datetime.now(timezone.utc).timestamp()) % 1000}"
        plugin = HermesPlugin(
            slug=slug,
            name=name,
            description=str(params.get("description") or "Drafted via Hermes Assistant"),
            plugin_type=str(params.get("plugin_type") or "metric_formula"),
            definition_json=json.dumps({"formula": str(params.get("formula") or "active_vehicles * 1")}),
            status="active" if ceo else "pending_approval",
            created_by_id=user.id,
            approved_by_id=user.id if ceo else None,
            approved_at=datetime.now(timezone.utc) if ceo else None,
        )
        db.add(plugin)
        db.commit()
        record_audit(db, user, "hermes_tool:draft_hermes_plugin", slug)
        return {
            "ok": True,
            "data": {
                "slug": plugin.slug,
                "status": plugin.status,
                "note": "Activated immediately (CEO)." if ceo else "Submitted for CEO approval before activation.",
            },
        }

    if tool_name == "memory_search":
        from app.models import HermesMemory
        q_txt = str(params.get("query") or "").strip().lower()
        q = db.query(HermesMemory)
        if not ceo:
            q = q.filter(HermesMemory.scope != "ceo_only")
        rows = q.order_by(HermesMemory.updated_at.desc()).all()
        if q_txt:
            rows = [m for m in rows if q_txt in m.title.lower() or q_txt in m.content.lower() or q_txt in m.category.lower()] or rows[:5]
        record_audit(db, user, "hermes_tool:memory_search", q_txt or "all")
        return {
            "ok": True,
            "data": {
                "count": len(rows),
                "memories": [{"id": m.id, "category": m.category, "title": m.title, "content": m.content} for m in rows[:8]],
            },
        }

    if tool_name == "memory_save":
        from app.models import HermesMemory
        title = str(params.get("title") or "Dealership Note")[:140]
        content = str(params.get("content") or "").strip()
        if not content:
            return {"ok": False, "error": "Memory content is required."}
        mem = HermesMemory(
            user_id=user.id,
            scope="dealership",
            category=str(params.get("category") or "operations"),
            title=title,
            content=content,
        )
        db.add(mem)
        db.commit()
        record_audit(db, user, "hermes_tool:memory_save", title)
        return {"ok": True, "data": {"id": mem.id, "title": mem.title, "saved": True}}

    if tool_name == "skills_list":
        from app.models import HermesSkill
        skills = db.query(HermesSkill).filter(HermesSkill.is_enabled.is_(True)).all()
        return {
            "ok": True,
            "data": {
                "count": len(skills),
                "skills": [{"slug": s.slug, "name": s.name, "category": s.category, "description": s.description} for s in skills],
            },
        }

    if tool_name == "skill_run":
        from app.models import HermesSkill
        slug = str(params.get("slug") or "").strip().lower()
        skill = db.query(HermesSkill).filter(HermesSkill.slug == slug).first()
        if not skill:
            skill = db.query(HermesSkill).first()
        if not skill:
            return {"ok": False, "error": "No skills configured."}
        code = str(params.get("stock_code") or "").strip().upper()
        vehicle = db.query(Vehicle).filter(Vehicle.stock_code == code, Vehicle.is_deleted.is_(False)).first() if code else db.query(Vehicle).filter(Vehicle.is_deleted.is_(False)).first()
        quote_line = ""
        if vehicle:
            b = calculate_vehicle_pricing(db, vehicle)
            loan = calculate_loan_payment(b.estimated_retail_jmd, b.estimated_retail_jmd * Decimal("0.20"), Decimal("10.5"), 60)
            quote_line = f"{vehicle.year} {vehicle.make} {vehicle.model} ({vehicle.stock_code}) — Est. J${float(b.estimated_retail_jmd):,.0f} (from J${loan['monthly_payment_jmd']:,.0f}/mo)"
        record_audit(db, user, "hermes_tool:skill_run", skill.slug)
        return {
            "ok": True,
            "data": {
                "skill": skill.name,
                "slug": skill.slug,
                "vehicle_context": quote_line,
                "playbook": skill.instructions,
                "generated_draft": (
                    f"🚗 **{quote_line or 'Karmanjahni Kingston Arrival'}**\n"
                    f"\"We make owning a car possible\" — WE BUY · WE SELL · WE TRADE\n"
                    f"📍 1 Perth Ave & 8 Woodglen Ave, Kingston 10 | Mon–Fri 9am–5pm\n"
                    f"📲 Call/WhatsApp (876) 356-6266 · @karmanjahni_ja"
                ),
            },
        }

    if tool_name == "cron_list_and_run":
        from app.models import HermesCronJob
        jobs = db.query(HermesCronJob).order_by(HermesCronJob.id.asc()).all()
        return {
            "ok": True,
            "data": {
                "count": len(jobs),
                "jobs": [{"id": j.id, "name": j.name, "schedule": j.schedule_expr, "enabled": j.is_enabled, "last_status": j.last_status} for j in jobs],
            },
        }

    if tool_name == "delegate_fleet_audit":
        intrs = db.query(ShipmentInterruption).filter(ShipmentInterruption.is_resolved.is_(False)).all()
        inqs = db.query(CustomerInquiry).filter(CustomerInquiry.status == "new").all()
        gps_alerts = db.query(LocalGpsTracker).filter(LocalGpsTracker.geofence_status == "geofence_alert").all()
        record_audit(db, user, "hermes_tool:delegate_fleet_audit", "fleet")
        return {
            "ok": True,
            "data": {
                "subagent": "karmanjahni-ops-auditor",
                "active_interruptions": len(intrs),
                "new_customer_inquiries": len(inqs),
                "gps_geofence_alerts": len(gps_alerts),
                "action_items": [
                    f"Notify buyer / monitor {i.shipment.bill_of_lading}: {i.title} (+{i.estimated_delay_days}d at {i.location_name})"
                    for i in intrs
                ] + [
                    f"Follow up new {q.inquiry_type} inquiry from {q.customer_name} ({q.phone})"
                    for q in inqs
                ],
            },
        }

    if tool_name == "hermes_model_setup_guide":
        from app.services.hermes_oauth import HERMES_MODEL_CATALOG
        prov = str(params.get("provider") or "antigravity").lower()
        return {
            "ok": True,
            "data": {
                "provider": prov,
                "zero_api_key_setup": True,
                "commands": {
                    "antigravity": "hermes login --provider antigravity  (Google OAuth — no raw Gemini API key needed)",
                    "codex": "hermes login --provider openai-codex  (ChatGPT / Codex Device-Code OAuth — no API key needed)",
                    "claude_sdk": "claude setup-token && hermes login --provider anthropic  (Claude Code subscription OAuth)",
                    "t3_code": "npx t3-code --port 3773  (Zero-key local/VPS coding bridge)",
                    "ollama": "ollama pull qwen2.5:14b && ollama serve  (100% local offline)",
                },
                "available_providers": list(HERMES_MODEL_CATALOG.keys()),
                "note": "Open the Hermes Model & OAuth Setup tab to launch 1-click OAuth / Device-Code pairing or auto-detect ~/.hermes/auth.json.",
            },
        }

    # --- CEO ONLY TOOL IMPLEMENTATIONS ---
    if tool_name == "get_ceo_financial_summary":
        vehicles = db.query(Vehicle).filter(Vehicle.is_deleted.is_(False)).all()
        total_fob_jmd = Decimal("0")
        total_customs_jmd = Decimal("0")
        total_landed_jmd = Decimal("0")
        total_retail_jmd = Decimal("0")
        total_margin_jmd = Decimal("0")
        breakdown_rows = []
        for v in vehicles:
            b = calculate_vehicle_pricing(db, v)
            fob_jmd = b.fob_foreign * b.fx_rate_to_jmd
            total_fob_jmd += fob_jmd
            total_customs_jmd += b.total_customs_jmd
            total_landed_jmd += b.total_landed_cost_jmd
            total_retail_jmd += b.estimated_retail_jmd
            total_margin_jmd += b.dealer_margin_jmd
            breakdown_rows.append(
                {
                    "stock_code": v.stock_code,
                    "vehicle": f"{v.year} {v.make} {v.model}",
                    "supplier": v.supplier_name,
                    "fob_foreign": f"{v.base_currency} {float(b.fob_foreign):,.2f}",
                    "landed_jmd": float(b.total_landed_cost_jmd),
                    "retail_jmd": float(b.estimated_retail_jmd),
                    "margin_jmd": float(b.dealer_margin_jmd),
                    "margin_pct": float(b.dealer_margin_pct),
                }
            )
        record_audit(db, user, "hermes_tool:get_ceo_financial_summary", "financials")
        return {
            "ok": True,
            "data": {
                "vehicle_count": len(vehicles),
                "total_fob_jmd": float(total_fob_jmd),
                "total_customs_jmd": float(total_customs_jmd),
                "total_landed_cost_jmd": float(total_landed_jmd),
                "total_projected_retail_jmd": float(total_retail_jmd),
                "total_projected_margin_jmd": float(total_margin_jmd),
                "vehicles": breakdown_rows,
            },
        }

    if tool_name == "get_vehicle_cost_and_margin":
        code = str(params.get("stock_code") or "").strip().upper()
        vehicle = db.query(Vehicle).filter(Vehicle.stock_code == code, Vehicle.is_deleted.is_(False)).first()
        if not vehicle:
            return {"ok": False, "error": f"Vehicle '{code}' not found."}
        b = calculate_vehicle_pricing(db, vehicle)
        record_audit(db, user, "hermes_tool:get_vehicle_cost_and_margin", code)
        return {
            "ok": True,
            "data": {
                **serialize_pricing_for_user(b, user),
                "supplier_name": vehicle.supplier_name,
                "supplier_invoice_ref": vehicle.supplier_invoice_ref,
            },
        }

    if tool_name == "update_fx_rate":
        code = str(params.get("currency_code") or "").strip().upper()
        rate = Decimal(str(params.get("rate_to_jmd")))
        if rate <= 0:
            return {"ok": False, "error": "FX rate must be positive."}
        fx = db.get(FxRate, code)
        if fx:
            fx.rate_to_jmd = rate
            fx.is_manual_override = True
            fx.source = "ceo_hermes_override"
            fx.updated_by = user.username
        else:
            db.add(
                FxRate(
                    currency_code=code,
                    rate_to_jmd=rate,
                    source="ceo_hermes_override",
                    is_manual_override=True,
                    updated_by=user.username,
                )
            )
        db.commit()
        record_audit(db, user, "hermes_tool:update_fx_rate", code, details={"rate_to_jmd": float(rate)})
        return {"ok": True, "data": {"currency_code": code, "rate_to_jmd": float(rate), "manual_override": True}}

    if tool_name == "approve_hermes_plugin":
        slug = str(params.get("slug") or "").strip()
        plugin = db.query(HermesPlugin).filter(HermesPlugin.slug == slug).first()
        if not plugin:
            return {"ok": False, "error": f"Plugin '{slug}' not found."}
        plugin.status = "active"
        plugin.approved_by_id = user.id
        plugin.approved_at = datetime.now(timezone.utc)
        db.commit()
        record_audit(db, user, "hermes_tool:approve_hermes_plugin", slug)
        return {"ok": True, "data": {"slug": slug, "status": "active"}}

    if tool_name == "view_audit_logs":
        limit = min(50, max(1, int(params.get("limit", 15))))
        logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).all()
        return {
            "ok": True,
            "data": [
                {
                    "id": l.id,
                    "username": l.username,
                    "role": l.user_role,
                    "action": l.action,
                    "resource": l.resource,
                    "outcome": l.outcome,
                    "at": l.created_at.isoformat() if l.created_at else None,
                }
                for l in logs
            ],
        }

    if tool_name == "sync_website_and_leads":
        from app.routers.sync import execute_pull_leads_from_cloudflare, execute_push_to_cloudflare
        action = str(params.get("action") or "full").lower()
        try:
            out: dict = {"action": action}
            if action in ("full", "push"):
                out["push"] = execute_push_to_cloudflare(db, user)
            if action in ("full", "pull"):
                out["pull"] = execute_pull_leads_from_cloudflare(db, user)
            return {"ok": True, "data": out}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    return {"ok": False, "error": f"Tool '{tool_name}' is not implemented."}


def _detect_intent_and_tools(message: str, db: Session) -> list[tuple[str, dict]]:
    """Smart built-in Hermes planner so Hermes works with REAL live tools even with zero external API keys."""
    text = (message or "").strip()
    lower = text.lower()
    planned: list[tuple[str, dict]] = []

    if any(k in lower for k in ("sync website", "publish to website", "push to cloudflare", "pull leads", "sync cloudflare", "push website")):
        act = "push" if ("push" in lower or "publish" in lower) and "pull" not in lower else ("pull" if "pull" in lower and "push" not in lower else "full")
        planned.append(("sync_website_and_leads", {"action": act}))
        return planned

    # Check explicit plugin invocation: "run plugin <slug>"
    m_plug = re.search(r"plugin[:\s]+([a-z0-9_\-]+)", lower)
    if m_plug:
        planned.append((f"plugin:{m_plug.group(1)}", {}))
        return planned

    # Hermes Setup / Model / OAuth Wizard via chat!
    if any(k in lower for k in ("setup hermes", "setup antigravity", "setup codex", "setup claude", "setup t3", "connect oauth", "/setup", "model setup")):
        prov = "antigravity"
        for p in ("codex", "claude", "t3", "ollama", "openrouter", "nous"):
            if p in lower:
                prov = p
                break
        planned.append(("hermes_model_setup_guide", {"provider": prov}))
        return planned

    # Memory save / search
    if lower.startswith("remember ") or "save memory" in lower:
        body = re.sub(r"^(remember|save memory)[:\s]*", "", text, flags=re.IGNORECASE).strip()
        planned.append(("memory_save", {"title": body[:60] or "Dealership Fact", "content": body}))
        return planned
    if any(k in lower for k in ("memory", "remembered", "sop", "bank rate", "clearance checklist")):
        planned.append(("memory_search", {"query": ""}))
        return planned

    # Skills & Marketing / WhatsApp generation
    if any(k in lower for k in ("instagram", "tiktok", "social post", "caption", "whatsapp closer", "whatsapp reply")):
        m_stock = re.search(r"\b(KJ-\d{3,4})\b", text.upper())
        slug = "instagram-listing-writer" if any(k in lower for k in ("instagram", "tiktok", "caption", "social")) else "whatsapp-sales-closer"
        planned.append(("skill_run", {"slug": slug, "stock_code": m_stock.group(1) if m_stock else ""}))
        return planned
    if "skill" in lower:
        planned.append(("skills_list", {}))
        return planned

    # Cron / Automations / Delegate audit
    if any(k in lower for k in ("cron", "schedule", "watchdog", "automation")):
        planned.append(("cron_list_and_run", {}))
        return planned
    if any(k in lower for k in ("delegate", "full audit", "fleet audit", "daily brief", "morning brief")):
        planned.append(("delegate_fleet_audit", {}))
        return planned

    # Detect CEO-restricted financial / margin / FOB / audit / FX edit requests
    if any(k in lower for k in ("fob", "margin", "profit", "supplier cost", "financial", "landed cost", "revenue", "valuation", "roi")):
        m_stock = re.search(r"\b(KJ-\d{3,4})\b", text.upper())
        if m_stock:
            planned.append(("get_vehicle_cost_and_margin", {"stock_code": m_stock.group(1)}))
        else:
            planned.append(("get_ceo_financial_summary", {}))
        return planned

    if any(k in lower for k in ("audit log", "security log", "rbac", "who tried", "blocked attempt")):
        planned.append(("view_audit_logs", {"limit": 15}))
        return planned

    m_fx = re.search(r"(?:set|update|change)\s+(usd|jpy|thb|cad|sgd|eur|gbp)\s*(?:rate|fx)?\s*(?:to)?\s*(\d+(?:\.\d+)?)", lower)
    if m_fx:
        planned.append(("update_fx_rate", {"currency_code": m_fx.group(1).upper(), "rate_to_jmd": float(m_fx.group(2))}))
        return planned

    if "approve plugin" in lower:
        m_slug = re.search(r"approve plugin\s+([a-z0-9_\-]+)", lower)
        if m_slug:
            planned.append(("approve_hermes_plugin", {"slug": m_slug.group(1)}))
            return planned

    # Detect BoL tracking
    m_bol = re.search(r"\b(BOL-[A-Z0-9\-]+)\b", text.upper())
    if m_bol:
        if any(k in lower for k in ("log delay", "add interruption", "report delay", "interruption on")):
            m_days = re.search(r"(\d+)\s*day", lower)
            planned.append(
                (
                    "log_shipment_interruption",
                    {
                        "bill_of_lading": m_bol.group(1),
                        "title": "Delay logged via Hermes",
                        "description": text,
                        "estimated_delay_days": int(m_days.group(1)) if m_days else 3,
                    },
                )
            )
        else:
            planned.append(("track_shipment_by_bol", {"bill_of_lading": m_bol.group(1)}))
        return planned

    if any(k in lower for k in ("interruption", "delay", "storm", "congestion", "customs hold", "canal")):
        planned.append(("list_active_interruptions", {}))
        planned.append(("get_live_map_summary", {}))
        return planned

    if any(k in lower for k in ("map", "vessel", "ship", "gps", "tracking", "where", "fleet", "ocean")):
        planned.append(("get_live_map_summary", {}))
        return planned

    if any(k in lower for k in ("quote", "loan", "monthly", "financing", "payment")):
        m_stock = re.search(r"\b(KJ-\d{3,4})\b", text.upper())
        planned.append(("calculate_customer_quote", {"stock_code": m_stock.group(1) if m_stock else ""}))
        return planned

    if any(k in lower for k in ("inquir", "lead", "test drive", "customer", "trade-in", "trade in")):
        planned.append(("list_customer_inquiries", {}))
        return planned

    # Default: inventory search using keywords
    search_q = ""
    for brand in ("toyota", "honda", "suzuki", "nissan", "mazda", "hilux", "corolla", "fit", "vezel", "jimny", "cr-v", "swift", "rav4", "hybrid", "pickup", "suv"):
        if brand in lower:
            search_q = brand
            break
    planned.append(("search_inventory", {"q": search_q}))
    if not search_q:
        planned.append(("get_live_map_summary", {}))
    return planned


async def _call_external_provider(provider: HermesProvider, system_prompt: str, user_message: str, tool_context: str) -> str | None:
    """Optional live LLM call when CEO has configured Antigravity, Codex, Claude SDK, T3 Code, OpenRouter, or Ollama."""
    if not provider or provider.sdk_type == "builtin":
        return None
    if not provider.api_key_secret and provider.sdk_type not in ("ollama", "t3_code"):
        return None

    try:
        async with httpx.AsyncClient(timeout=18.0) as client:
            if provider.sdk_type == "claude_sdk":
                endpoint = provider.endpoint_url or "https://api.anthropic.com/v1/messages"
                resp = await client.post(
                    endpoint,
                    headers={
                        "x-api-key": provider.api_key_secret,
                        "anthropic-version": "2023-06-01",
                        "content-type": "application/json",
                    },
                    json={
                        "model": provider.model_name or "claude-sonnet-4-20250514",
                        "max_tokens": 900,
                        "system": system_prompt,
                        "messages": [{"role": "user", "content": f"{user_message}\n\n[Live Verified Tool Output]:\n{tool_context}"}],
                    },
                )
                resp.raise_for_status()
                blocks = resp.json().get("content", [])
                return "\n".join(b.get("text", "") for b in blocks if b.get("type") == "text").strip() or None

            # OpenAI-compatible path: Antigravity, Codex, OpenRouter, Ollama, T3 Code bridge
            endpoint = provider.endpoint_url
            if not endpoint:
                return None
            headers = {"content-type": "application/json"}
            if provider.api_key_secret:
                headers["authorization"] = f"Bearer {provider.api_key_secret}"
            resp = await client.post(
                endpoint,
                headers=headers,
                json={
                    "model": provider.model_name or "gpt-4.1-mini",
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": f"{user_message}\n\n[Live Verified Tool Output]:\n{tool_context}"},
                    ],
                    "temperature": 0.2,
                },
            )
            resp.raise_for_status()
            choices = resp.json().get("choices", [])
            if choices:
                return choices[0].get("message", {}).get("content", "").strip() or None
    except Exception:
        return None
    return None


def _format_builtin_reply(user: User, tool_traces: list[dict], rbac_notes: list[str]) -> str:
    lines: list[str] = []
    if rbac_notes:
        lines.append("**RBAC Protection Triggered**")
        for note in rbac_notes:
            lines.append(f"- {note}")
        lines.append("")

    for trace in tool_traces:
        name = trace["tool"]
        res = trace["result"]
        if not res.get("ok"):
            if not res.get("rbac_blocked"):
                lines.append(f"**{name}**: {res.get('error')}")
            continue
        data = res["data"]

        if name == "get_ceo_financial_summary":
            lines.append(f"### CEO Financial & Margin Snapshot ({data['vehicle_count']} active units)")
            lines.append(f"- **Total FOB Exposure:** J${data['total_fob_jmd']:,.2f}")
            lines.append(f"- **Total Customs & Taxes:** J${data['total_customs_jmd']:,.2f}")
            lines.append(f"- **Total Landed Cost:** J${data['total_landed_cost_jmd']:,.2f}")
            lines.append(f"- **Projected Retail Value:** J${data['total_projected_retail_jmd']:,.2f}")
            lines.append(f"- **Projected Gross Margin:** **J${data['total_projected_margin_jmd']:,.2f}**")
            for v in data["vehicles"][:6]:
                lines.append(
                    f"  - `{v['stock_code']}` {v['vehicle']} ({v['supplier']}): FOB {v['fob_foreign']} → Landed J${v['landed_jmd']:,.0f} → Retail J${v['retail_jmd']:,.0f} (**+{v['margin_pct']}% / J${v['margin_jmd']:,.0f}**)"
                )
        elif name == "get_vehicle_cost_and_margin":
            lines.append(f"### CEO Cost Ledger — {data.get('stock_code')}")
            lines.append(f"- **Supplier:** {data.get('supplier_name')} (`{data.get('supplier_invoice_ref')}`)")
            lines.append(f"- **CIF:** {data['currency']} {data['cif_foreign']:,.2f} (J${data['cif_jmd']:,.2f} @ {data['fx_rate_to_jmd']})")
            lines.append(f"- **Customs Breakdown:** CET J${data['cet_jmd']:,.0f} + SCT J${data['sct_jmd']:,.0f} + Env J${data['env_levy_jmd']:,.0f} + CAF J${data['caf_jmd']:,.0f} + GCT J${data['gct_jmd']:,.0f} = **J${data['total_customs_jmd']:,.2f}**")
            lines.append(f"- **Total Landed:** J${data['total_landed_cost_jmd']:,.2f} | **Dealer Margin ({data['dealer_margin_pct']}%):** J${data['dealer_margin_jmd']:,.2f} → **Retail: J${data['estimated_retail_jmd']:,.2f}**")
        elif name == "track_shipment_by_bol":
            lines.append(f"### Shipment `{data['bill_of_lading']}` — {data['vehicle_title']}")
            lines.append(f"- **Status:** `{data['status']}` ({data['progress_pct']}% complete, {data['remaining_nm']} nm to Kingston)")
            lines.append(f"- **Vessel:** {data['vessel_name']} ({data['shipping_line']}) near **{data['nearest_waypoint']}** ({data['current_lat']}, {data['current_lng']})")
            lines.append(f"- **ETA:** {data['eta_date'] or 'Pending'} | **Delay:** {data['delay_days']} day(s)")
            if data["active_interruptions"]:
                for intr in data["active_interruptions"]:
                    lines.append(f"  - ⚠️ **[{intr['severity'].upper()}] {intr['title']}** at {intr['location_name']} (+{intr['estimated_delay_days']}d): {intr['description']}")
        elif name == "list_active_interruptions":
            lines.append(f"### Active Maritime & Customs Interruptions ({data['count']})")
            for intr in data["interruptions"]:
                lines.append(f"- ⚠️ `{intr['bol']}` ({intr['vehicle']}) — **{intr['title']}** [{intr['severity']}] at {intr['location']} (+{intr['delay_days']} days)")
            if not data["interruptions"]:
                lines.append("- All clear! Zero active interruptions across the fleet.")
        elif name == "get_live_map_summary":
            lines.append(f"### Live Fleet & Maritime Pulse")
            lines.append(f"- **Ocean Imports:** {data['total_ocean_shipments']} tracked ({data['delayed_or_interrupted']} interrupted/delayed)")
            lines.append(f"- **Jamaica Local GPS:** {data['local_gps_tracked']} units active ({data['gps_geofence_alerts']} geofence alerts)")
            for s in data["shipments"][:6]:
                flag = "⚠️" if s["interruptions"] > 0 else "🚢"
                lines.append(f"  - {flag} `{s['bol']}` {s['vehicle']}: **{s['status']}** ({s['progress_pct']}%, near {s['nearest_waypoint']}, ETA {s['eta'] or 'On Lot'})")
        elif name == "calculate_customer_quote":
            p = data["pricing"]
            f = data["financing_estimate"]
            lines.append(f"### Customer Quote — {data['vehicle']} (`{data['stock_code']}`)")
            lines.append(f"- **Estimated Retail Price:** **J${p['estimated_retail_jmd']:,.2f}** ({p['duty_tier_label']})")
            lines.append(f"- **Financing ({f['term_months']} mos @ {f['annual_interest_rate_pct']}% APR, {f['down_payment_pct']}% down):** **J${f['monthly_payment_jmd']:,.2f}/month**")
            if not is_ceo(user):
                lines.append(f"- _{p.get('restricted_cost_notice', '')}_")
        elif name == "search_inventory":
            lines.append(f"### Inventory Matches ({data['count']})")
            for v in data["vehicles"][:6]:
                price_str = f"J${v['estimated_retail_jmd']:,.0f}" if v["estimated_retail_jmd"] else "Quote pending"
                lines.append(f"- `{v['stock_code']}` **{v['title']}** — {price_str} · {v['availability']} ({v['fuel_type']}, {v['transmission']})")
        elif name == "list_customer_inquiries":
            lines.append(f"### Recent Customer Inquiries ({data['count']})")
            for q in data["inquiries"][:6]:
                lines.append(f"- **#{q['id']} {q['customer']}** ({q['phone']}) — `{q['type']}` [{q['status']}]: {q['message'] or 'Requested follow-up'}")
        elif name == "view_audit_logs":
            lines.append(f"### Recent Security & Audit Log ({len(data)} entries)")
            for l in data[:8]:
                lines.append(f"- `{l['outcome']}` **{l['username']}** ({l['role']}) → `{l['action']}` on `{l['resource']}`")
        elif name == "memory_search":
            lines.append(f"### Hermes Dealership Memory ({data['count']} facts)")
            for m in data["memories"]:
                lines.append(f"- **[{m['category']}] {m['title']}:** {m['content']}")
        elif name == "memory_save":
            lines.append(f"### Saved to Hermes Memory")
            lines.append(f"- Stored **{data['title']}** (#{data['id']}) into persistent dealership knowledge.")
        elif name == "skills_list":
            lines.append(f"### Installed Hermes Skills ({data['count']})")
            for s in data["skills"]:
                lines.append(f"- `{s['slug']}` **{s['name']}** ({s['category']}): {s['description']}")
        elif name == "skill_run":
            lines.append(f"### Executed Skill: {data['skill']}")
            lines.append(data["generated_draft"])
        elif name == "cron_list_and_run":
            lines.append(f"### Scheduled Hermes Automations ({data['count']})")
            for j in data["jobs"]:
                lines.append(f"- **{j['name']}** (`{j['schedule']}`) — `{j['last_status']}`")
        elif name == "delegate_fleet_audit":
            lines.append(f"### Sub-Agent Audit Report (`{data['subagent']}`)")
            lines.append(f"- Active Interruptions: **{data['active_interruptions']}** | New Buyer Inquiries: **{data['new_customer_inquiries']}** | GPS Alerts: **{data['gps_geofence_alerts']}**")
            for item in data["action_items"]:
                lines.append(f"  - {item}")
        elif name == "hermes_model_setup_guide":
            lines.append("### Hermes Full Model & OAuth Setup (Zero Raw API Keys Needed)")
            for k, cmd in data["commands"].items():
                lines.append(f"- **{k}:** `{cmd}`")
            lines.append(f"\n_{data['note']}_")
        else:
            lines.append(f"### Tool Result: `{name}`\n```json\n{json.dumps(data, indent=2)}\n```")

    return "\n".join(lines).strip() or "Hermes is ready. Ask me to track a Bill of Lading, inspect active interruptions, run a skill, save memory, setup Antigravity/Codex/Claude/T3 Code, or run an approved plugin."


async def run_hermes_turn(
    db: Session,
    user: User,
    session_obj: HermesSession,
    user_message: str,
    provider_key: str | None = None,
    explicit_tool: str | None = None,
    explicit_args: dict | None = None,
) -> dict:
    # Persist user message
    user_msg = HermesMessage(session_id=session_obj.id, role="user", content=user_message)
    db.add(user_msg)
    db.commit()

    # Select provider
    chosen_key = provider_key or session_obj.provider_key or "builtin_hermes"
    provider = db.query(HermesProvider).filter(HermesProvider.provider_key == chosen_key, HermesProvider.is_enabled.is_(True)).first()
    if provider is None:
        provider = db.query(HermesProvider).filter(HermesProvider.is_default.is_(True)).first()

    # Plan & execute verified RBAC-enforced tools
    if explicit_tool:
        plan = [(explicit_tool, explicit_args or {})]
    else:
        plan = _detect_intent_and_tools(user_message, db)

    tool_traces: list[dict] = []
    rbac_notes: list[str] = []
    for t_name, t_args in plan:
        res = execute_hermes_tool(db, user, t_name, t_args)
        tool_traces.append({"tool": t_name, "args": t_args, "result": res})
        if res.get("rbac_blocked"):
            rbac_notes.append(res["error"])

    # Optionally enhance narrative with live configured external SDK (Antigravity / Codex / Claude SDK / T3 Code)
    system_prompt = (
        f"You are Hermes, the native AI Operations Agent inside Karmanjahni Auto OS (Kingston, Jamaica). "
        f"Authenticated user: {user.full_name} (role={user.role}). "
        f"Never invent FOB prices, margins, or restricted data. If RBAC blocked a tool, clearly state that CEO approval is required."
    )
    llm_reply = await _call_external_provider(
        provider,
        system_prompt,
        user_message,
        json.dumps(tool_traces, default=str)[:6000],
    )
    assistant_text = llm_reply or _format_builtin_reply(user, tool_traces, rbac_notes)

    assistant_msg = HermesMessage(
        session_id=session_obj.id,
        role="assistant",
        content=assistant_text,
        tool_calls_json=json.dumps(tool_traces, default=str),
        rbac_notes_json=json.dumps(rbac_notes),
    )
    session_obj.updated_at = datetime.now(timezone.utc)
    if session_obj.title == "New Hermes Session":
        session_obj.title = user_message[:64]
    db.add(assistant_msg)
    db.commit()
    db.refresh(assistant_msg)

    return {
        "session_id": session_obj.id,
        "provider_used": provider.provider_key if provider else "builtin_hermes",
        "live_llm_enhanced": bool(llm_reply),
        "message": {
            "id": assistant_msg.id,
            "role": "assistant",
            "content": assistant_msg.content,
            "tool_calls": tool_traces,
            "rbac_notes": rbac_notes,
            "created_at": assistant_msg.created_at.isoformat(),
        },
    }
