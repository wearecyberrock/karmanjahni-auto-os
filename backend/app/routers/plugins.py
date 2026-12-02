"""Hermes Plugin Studio Router — Staff can draft & test; CEO approves & activates."""

from datetime import datetime, timezone
import json
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import is_ceo, record_audit, require_ceo, require_staff
from app.database import get_db
from app.models import HermesPlugin, User
from app.services.plugin_runtime import execute_plugin, slugify_plugin

router = APIRouter(prefix="/api/plugins", tags=["plugins"])

VALID_PLUGIN_TYPES = {"metric_formula", "alert_rule", "template_query", "prompt_skill", "webhook_action"}


class PluginCreateRequest(BaseModel):
    name: str = Field(..., min_length=3, max_length=120)
    description: str = Field(..., min_length=4, max_length=600)
    version: str = Field(default="1.0.0", max_length=20)
    plugin_type: str = Field(default="metric_formula")
    allowed_roles: list[str] = Field(default_factory=lambda: ["owner", "sales_staff", "internal_staff", "purchasing_manager"])
    input_schema: dict = Field(default_factory=dict)
    definition: dict = Field(default_factory=dict)


class PluginReviewRequest(BaseModel):
    decision: str = Field(..., description="approve | reject | disable")
    review_notes: str | None = None


class PluginRunRequest(BaseModel):
    params: dict = Field(default_factory=dict)
    preview: bool = False


def _serialize_plugin(p: HermesPlugin) -> dict:
    return {
        "id": p.id,
        "slug": p.slug,
        "name": p.name,
        "description": p.description,
        "version": p.version,
        "plugin_type": p.plugin_type,
        "allowed_roles": json.loads(p.allowed_roles_json or "[]"),
        "input_schema": json.loads(p.input_schema_json or "{}"),
        "definition": json.loads(p.definition_json or "{}"),
        "status": p.status,
        "review_notes": p.review_notes,
        "created_by_id": p.created_by_id,
        "approved_by_id": p.approved_by_id,
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "approved_at": p.approved_at.isoformat() if p.approved_at else None,
    }


@router.get("")
def list_plugins(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    plugins = db.query(HermesPlugin).order_by(HermesPlugin.created_at.desc()).all()
    return {
        "can_approve": is_ceo(user),
        "plugins": [_serialize_plugin(p) for p in plugins],
    }


@router.post("", status_code=201)
def create_plugin(payload: PluginCreateRequest, user: User = Depends(require_staff), db: Session = Depends(get_db)):
    if payload.plugin_type not in VALID_PLUGIN_TYPES:
        raise HTTPException(status_code=400, detail=f"plugin_type must be one of {sorted(VALID_PLUGIN_TYPES)}.")
    slug = slugify_plugin(payload.name)
    if db.query(HermesPlugin).filter(HermesPlugin.slug == slug).first():
        slug = f"{slug}_{int(datetime.now(timezone.utc).timestamp()) % 1000}"

    ceo = is_ceo(user)
    plugin = HermesPlugin(
        slug=slug,
        name=payload.name.strip(),
        description=payload.description.strip(),
        version=payload.version.strip(),
        plugin_type=payload.plugin_type,
        allowed_roles_json=json.dumps(payload.allowed_roles),
        input_schema_json=json.dumps(payload.input_schema),
        definition_json=json.dumps(payload.definition),
        status="active" if ceo else "pending_approval",
        created_by_id=user.id,
        approved_by_id=user.id if ceo else None,
        approved_at=datetime.now(timezone.utc) if ceo else None,
    )
    db.add(plugin)
    db.commit()
    db.refresh(plugin)
    record_audit(db, user, "create_plugin", plugin.slug, details={"status": plugin.status})
    return _serialize_plugin(plugin)


@router.post("/{slug}/review")
def review_plugin(
    slug: str,
    payload: PluginReviewRequest,
    ceo: User = Depends(require_ceo),
    db: Session = Depends(get_db),
):
    plugin = db.query(HermesPlugin).filter(HermesPlugin.slug == slug).first()
    if not plugin:
        raise HTTPException(status_code=404, detail="Plugin not found.")
    if payload.decision == "approve":
        plugin.status = "active"
        plugin.approved_by_id = ceo.id
        plugin.approved_at = datetime.now(timezone.utc)
    elif payload.decision == "reject":
        plugin.status = "rejected"
    elif payload.decision == "disable":
        plugin.status = "disabled"
    else:
        raise HTTPException(status_code=400, detail="Decision must be approve, reject, or disable.")
    plugin.review_notes = payload.review_notes
    db.commit()
    record_audit(db, ceo, f"plugin_{payload.decision}", slug, details={"notes": payload.review_notes})
    return _serialize_plugin(plugin)


@router.post("/{slug}/run")
def run_plugin(
    slug: str,
    payload: PluginRunRequest,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
):
    plugin = db.query(HermesPlugin).filter(HermesPlugin.slug == slug).first()
    if not plugin:
        raise HTTPException(status_code=404, detail="Plugin not found.")
    try:
        output = execute_plugin(db, plugin, user, payload.params, preview=payload.preview)
    except PermissionError as exc:
        record_audit(db, user, "run_plugin", slug, outcome="denied_rbac", details={"reason": str(exc)})
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    record_audit(db, user, "run_plugin", slug, details={"preview": payload.preview})
    return output
