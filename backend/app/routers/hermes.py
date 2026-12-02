"""Native Hermes Operations Agent & Multi-SDK Provider Setup Router (Staff + CEO ONLY)."""

from datetime import datetime, timezone
import json
from fastapi import APIRouter, Depends, HTTPException
import httpx
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import is_ceo, record_audit, require_ceo, require_staff
from app.database import get_db
from app.models import HermesProvider, HermesSession, User
from app.services.hermes_engine import get_available_tools_for_user, run_hermes_turn

router = APIRouter(prefix="/api/hermes", tags=["hermes"])


class HermesChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    session_id: int | None = None
    provider_key: str | None = None
    explicit_tool: str | None = None
    explicit_args: dict | None = None


class ProviderConfigureRequest(BaseModel):
    endpoint_url: str | None = None
    model_name: str | None = None
    api_key_secret: str | None = None
    is_enabled: bool | None = None
    is_default: bool | None = None
    config: dict | None = None


def _mask_secret(secret: str) -> str:
    if not secret:
        return ""
    if len(secret) <= 8:
        return "••••••••"
    return f"{secret[:4]}••••{secret[-4:]}"


@router.get("/tools")
def list_hermes_tools(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    tools = get_available_tools_for_user(db, user)
    return {
        "user_role": user.role,
        "is_ceo": is_ceo(user),
        "tools": tools,
    }


@router.get("/sessions")
def list_hermes_sessions(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    sessions = (
        db.query(HermesSession)
        .filter(HermesSession.user_id == user.id)
        .order_by(HermesSession.updated_at.desc())
        .limit(20)
        .all()
    )
    return {
        "sessions": [
            {
                "id": s.id,
                "title": s.title,
                "provider_key": s.provider_key,
                "updated_at": s.updated_at.isoformat() if s.updated_at else None,
            }
            for s in sessions
        ]
    }


@router.get("/sessions/{session_id}")
def get_hermes_session(session_id: int, user: User = Depends(require_staff), db: Session = Depends(get_db)):
    sess = db.get(HermesSession, session_id)
    if not sess or (sess.user_id != user.id and not is_ceo(user)):
        raise HTTPException(status_code=404, detail="Hermes session not found.")
    return {
        "id": sess.id,
        "title": sess.title,
        "provider_key": sess.provider_key,
        "messages": [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "tool_calls": json.loads(m.tool_calls_json or "[]"),
                "rbac_notes": json.loads(m.rbac_notes_json or "[]"),
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in sess.messages
        ],
    }


@router.post("/chat")
async def chat_with_hermes(
    payload: HermesChatRequest,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
):
    sess = None
    if payload.session_id:
        sess = db.get(HermesSession, payload.session_id)
        if sess and sess.user_id != user.id:
            sess = None
    if sess is None:
        sess = HermesSession(
            user_id=user.id,
            title=payload.message.strip()[:64] or "New Hermes Session",
            provider_key=payload.provider_key or "builtin_hermes",
        )
        db.add(sess)
        db.commit()
        db.refresh(sess)

    return await run_hermes_turn(
        db,
        user,
        sess,
        payload.message,
        provider_key=payload.provider_key,
        explicit_tool=payload.explicit_tool,
        explicit_args=payload.explicit_args,
    )


@router.get("/providers")
def list_hermes_providers(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    providers = db.query(HermesProvider).order_by(HermesProvider.id.asc()).all()
    ceo = is_ceo(user)
    return {
        "can_configure": ceo,
        "providers": [
            {
                "provider_key": p.provider_key,
                "display_name": p.display_name,
                "sdk_type": p.sdk_type,
                "endpoint_url": p.endpoint_url if ceo or p.sdk_type == "builtin" else "(CEO restricted)",
                "model_name": p.model_name,
                "has_api_key": bool(p.api_key_secret),
                "api_key_masked": _mask_secret(p.api_key_secret) if ceo else "",
                "is_enabled": p.is_enabled,
                "is_default": p.is_default,
                "health_status": p.health_status,
                "config": json.loads(p.config_json or "{}"),
            }
            for p in providers
        ],
    }


@router.put("/providers/{provider_key}")
def configure_hermes_provider(
    provider_key: str,
    payload: ProviderConfigureRequest,
    ceo: User = Depends(require_ceo),
    db: Session = Depends(get_db),
):
    """CEO-only 1-click setup for Antigravity, Codex, Claude SDK, T3 Code, OpenRouter & Ollama."""
    provider = db.query(HermesProvider).filter(HermesProvider.provider_key == provider_key).first()
    if not provider:
        raise HTTPException(status_code=404, detail=f"Provider '{provider_key}' not found.")
    if payload.endpoint_url is not None:
        provider.endpoint_url = payload.endpoint_url.strip()
    if payload.model_name is not None:
        provider.model_name = payload.model_name.strip()
    if payload.api_key_secret is not None:
        provider.api_key_secret = payload.api_key_secret.strip()
    if payload.is_enabled is not None:
        provider.is_enabled = payload.is_enabled
    if payload.config is not None:
        provider.config_json = json.dumps(payload.config)
    if payload.is_default:
        db.query(HermesProvider).update({HermesProvider.is_default: False})
        provider.is_default = True
    provider.updated_at = datetime.now(timezone.utc)
    db.commit()
    record_audit(db, ceo, "configure_hermes_provider", provider_key, details={"model": provider.model_name, "is_default": provider.is_default})
    return {
        "provider_key": provider.provider_key,
        "display_name": provider.display_name,
        "model_name": provider.model_name,
        "has_api_key": bool(provider.api_key_secret),
        "is_enabled": provider.is_enabled,
        "is_default": provider.is_default,
    }


@router.post("/providers/{provider_key}/test")
async def test_hermes_provider(
    provider_key: str,
    ceo: User = Depends(require_ceo),
    db: Session = Depends(get_db),
):
    provider = db.query(HermesProvider).filter(HermesProvider.provider_key == provider_key).first()
    if not provider:
        raise HTTPException(status_code=404, detail="Provider not found.")
    if provider.sdk_type == "builtin":
        provider.health_status = "ready"
        db.commit()
        return {"provider_key": provider_key, "status": "ready", "message": "Built-in Hermes Core Runtime is active."}

    if not provider.endpoint_url:
        return {"provider_key": provider_key, "status": "misconfigured", "message": "Endpoint URL is empty."}

    # Quick reachability check (does not burn expensive tokens)
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.options(provider.endpoint_url)
            provider.health_status = "reachable" if resp.status_code < 500 else "degraded"
    except Exception as exc:
        provider.health_status = "offline"
        db.commit()
        return {
            "provider_key": provider_key,
            "status": "offline",
            "message": f"Endpoint not reachable yet ({exc.__class__.__name__}). Hermes will safely fall back to Built-in Core until connected.",
        }
    db.commit()
    return {
        "provider_key": provider_key,
        "status": provider.health_status,
        "has_api_key": bool(provider.api_key_secret),
        "message": f"{provider.display_name} endpoint responded cleanly.",
    }
