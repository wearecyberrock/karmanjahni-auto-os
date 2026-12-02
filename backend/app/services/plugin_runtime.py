"""Safe Hermes Plugin Runtime & Studio Engine.

Allows staff & CEO to author extensible plugins without writing unsafe eval code:
- metric_formula: AST-sandboxed arithmetic formula evaluated against safe params & inventory counts
- alert_rule: Live scanner over shipments/interruptions/GPS trackers matching threshold conditions
- template_query: Declarative filtered inventory/shipment report generator (respects RBAC!)
- prompt_skill: Structured operational skill prompt run with live dealership context

Governance:
- Staff can draft plugins (status='pending_approval') and test them in preview mode.
- ONLY CEO (role == 'owner') can approve/activate, reject, or disable plugins.
- Active plugins automatically register as callable Hermes tools!
"""

import ast
import json
import operator
import re
from sqlalchemy.orm import Session

from app.auth import is_ceo
from app.models import HermesPlugin, LocalGpsTracker, Shipment, ShipmentInterruption, User, Vehicle
from app.services.catalog_service import serialize_public_vehicle

SAFE_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
    ast.USub: operator.neg,
    ast.UAdd: operator.pos,
}

SAFE_FUNCS = {
    "round": lambda v, n=0: round(v, int(n)),
    "min": min,
    "max": max,
    "abs": abs,
}


def slugify_plugin(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", (name or "").strip().lower()).strip("_")
    return slug[:64] or "custom_plugin"


def safe_eval_formula(expression: str, variables: dict[str, float]) -> float:
    """Strictly evaluate arithmetic AST expressions without builtins, attributes, or imports."""
    tree = ast.parse(expression, mode="eval")

    def _eval(node):
        if isinstance(node, ast.Expression):
            return _eval(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
            return float(node.value)
        if isinstance(node, ast.Name):
            if node.id in variables:
                return float(variables[node.id])
            raise ValueError(f"Unknown variable '{node.id}' in plugin formula.")
        if isinstance(node, ast.BinOp) and type(node.op) in SAFE_OPS:
            return SAFE_OPS[type(node.op)](_eval(node.left), _eval(node.right))
        if isinstance(node, ast.UnaryOp) and type(node.op) in SAFE_OPS:
            return SAFE_OPS[type(node.op)](_eval(node.operand))
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in SAFE_FUNCS:
            args = [_eval(a) for a in node.args]
            return float(SAFE_FUNCS[node.func.id](*args))
        raise ValueError("Unsupported operation in plugin formula. Only arithmetic and round/min/max/abs are allowed.")

    return round(float(_eval(tree)), 4)


def execute_plugin(db: Session, plugin: HermesPlugin, user: User, params: dict | None = None, preview: bool = False) -> dict:
    if not preview and plugin.status != "active":
        raise PermissionError(f"Plugin '{plugin.slug}' is '{plugin.status}' and must be approved by the CEO before execution.")

    allowed_roles = json.loads(plugin.allowed_roles_json or "[]")
    if not is_ceo(user) and user.role not in allowed_roles:
        raise PermissionError(f"Your role '{user.role}' is not permitted to run plugin '{plugin.slug}'.")

    defn = json.loads(plugin.definition_json or "{}")
    args = params or {}

    if plugin.plugin_type == "metric_formula":
        formula = str(defn.get("formula") or "0")
        defaults = defn.get("default_params") or {}
        merged_vars: dict[str, float] = {}
        # Populate safe live operational counters (never CEO-only FOB/margin totals unless CEO)
        active_vehicles = db.query(Vehicle).filter(Vehicle.is_deleted.is_(False)).count()
        active_shipments = db.query(Shipment).filter(Shipment.is_deleted.is_(False)).count()
        open_interruptions = db.query(ShipmentInterruption).filter(ShipmentInterruption.is_resolved.is_(False)).count()
        merged_vars.update(
            {
                "active_vehicles": float(active_vehicles),
                "active_shipments": float(active_shipments),
                "open_interruptions": float(open_interruptions),
            }
        )
        for k, v in {**defaults, **args}.items():
            try:
                merged_vars[str(k)] = float(v)
            except (TypeError, ValueError):
                pass
        result_val = safe_eval_formula(formula, merged_vars)
        return {
            "plugin": plugin.slug,
            "type": plugin.plugin_type,
            "formula": formula,
            "inputs_used": {k: v for k, v in merged_vars.items() if k in formula},
            "result": result_val,
            "unit": defn.get("unit", ""),
        }

    if plugin.plugin_type == "alert_rule":
        min_delay = int(args.get("min_delay_days", defn.get("min_delay_days", 1)))
        include_gps = bool(defn.get("check_gps_geofence", True))
        alerts = []
        shipments = db.query(Shipment).filter(Shipment.is_deleted.is_(False)).all()
        for s in shipments:
            if s.delay_days >= min_delay or s.status == "Delayed":
                alerts.append(
                    {
                        "source": "ocean_shipment",
                        "bill_of_lading": s.bill_of_lading,
                        "vehicle": f"{s.vehicle.year} {s.vehicle.make} {s.vehicle.model}",
                        "delay_days": s.delay_days,
                        "reason": s.delay_reason or "Status flagged Delayed",
                    }
                )
        if include_gps:
            for g in db.query(LocalGpsTracker).filter(LocalGpsTracker.geofence_status == "geofence_alert").all():
                alerts.append(
                    {
                        "source": "jamaica_gps",
                        "device_id": g.device_id,
                        "vehicle": f"{g.vehicle.year} {g.vehicle.make} {g.vehicle.model}",
                        "status": g.geofence_status,
                        "driver": g.driver_name,
                    }
                )
        return {
            "plugin": plugin.slug,
            "type": plugin.plugin_type,
            "matched_count": len(alerts),
            "alerts": alerts,
        }

    if plugin.plugin_type == "template_query":
        category = args.get("category") or defn.get("category")
        status_filter = args.get("status") or defn.get("status")
        q = db.query(Vehicle).filter(Vehicle.is_deleted.is_(False))
        if category:
            q = q.filter(Vehicle.category == str(category).lower())
        rows = []
        for v in q.all():
            if status_filter and (not v.shipment or v.shipment.status.lower() != str(status_filter).lower()):
                continue
            item = serialize_public_vehicle(db, v)
            rows.append(
                {
                    "stock_code": item["stock_code"],
                    "title": item["title"],
                    "category": item["category"],
                    "availability": item["availability"],
                    "estimated_retail_jmd": item["estimated_retail_jmd"],
                }
            )
        return {
            "plugin": plugin.slug,
            "type": plugin.plugin_type,
            "count": len(rows),
            "items": rows,
        }

    # prompt_skill / webhook_action (dry-run safe structured output)
    template = str(defn.get("template") or plugin.description)
    rendered = template
    for k, v in args.items():
        rendered = rendered.replace(f"{{{{{k}}}}}", str(v))
    return {
        "plugin": plugin.slug,
        "type": plugin.plugin_type,
        "output": rendered,
        "note": "Executed via Karmanjahni Hermes Plugin Runtime.",
    }
