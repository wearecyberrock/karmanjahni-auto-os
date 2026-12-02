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


# --- Full Hermes Capabilities: OAuth, Model Catalog, Local Detect, Memory, Skills, Cron, MCP ---

@router.get("/models")
def get_hermes_model_catalog(user: User = Depends(require_staff)):
    from app.services.hermes_oauth import HERMES_MODEL_CATALOG
    return {"catalog": HERMES_MODEL_CATALOG, "can_configure": is_ceo(user)}


@router.get("/detect-local")
async def detect_local_hermes(user: User = Depends(require_staff)):
    from app.services.hermes_oauth import detect_local_hermes_environment
    return await detect_local_hermes_environment()


@router.post("/oauth/start/{provider_key}")
async def start_oauth_for_provider(provider_key: str, ceo: User = Depends(require_ceo), db: Session = Depends(get_db)):
    from app.services.hermes_oauth import start_hermes_oauth_flow
    flow = await start_hermes_oauth_flow(provider_key)
    record_audit(db, ceo, "hermes_oauth_start", provider_key, details={"auth_type": flow.get("auth_type")})
    return flow


class MemoryCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=140)
    content: str = Field(..., min_length=2)
    category: str = Field(default="operations")
    scope: str = Field(default="dealership")


@router.get("/memory")
def list_hermes_memory(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    from app.models import HermesMemory
    q = db.query(HermesMemory)
    if not is_ceo(user):
        q = q.filter(HermesMemory.scope != "ceo_only")
    rows = q.order_by(HermesMemory.updated_at.desc()).all()
    return {
        "memories": [
            {
                "id": m.id,
                "scope": m.scope,
                "category": m.category,
                "title": m.title,
                "content": m.content,
                "updated_at": m.updated_at.isoformat() if m.updated_at else None,
            }
            for m in rows
        ]
    }


@router.post("/memory", status_code=201)
def create_hermes_memory(payload: MemoryCreateRequest, user: User = Depends(require_staff), db: Session = Depends(get_db)):
    from app.models import HermesMemory
    scope = payload.scope if (payload.scope != "ceo_only" or is_ceo(user)) else "dealership"
    mem = HermesMemory(
        user_id=user.id,
        scope=scope,
        category=payload.category.strip(),
        title=payload.title.strip(),
        content=payload.content.strip(),
    )
    db.add(mem)
    db.commit()
    db.refresh(mem)
    record_audit(db, user, "hermes_memory_save", mem.title)
    return {"id": mem.id, "title": mem.title, "scope": mem.scope, "category": mem.category, "content": mem.content}


@router.delete("/memory/{memory_id}")
def delete_hermes_memory(memory_id: int, user: User = Depends(require_staff), db: Session = Depends(get_db)):
    from app.models import HermesMemory
    mem = db.get(HermesMemory, memory_id)
    if not mem:
        raise HTTPException(status_code=404, detail="Memory not found.")
    if mem.scope == "ceo_only" and not is_ceo(user):
        raise HTTPException(status_code=403, detail="CEO clearance required.")
    db.delete(mem)
    db.commit()
    return {"deleted": True, "id": memory_id}


class SkillCreateRequest(BaseModel):
    name: str = Field(..., min_length=3, max_length=120)
    category: str = Field(default="dealership")
    description: str = Field(..., min_length=4)
    instructions: str = Field(..., min_length=4)


@router.get("/skills")
def list_hermes_skills(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    from app.models import HermesSkill
    rows = db.query(HermesSkill).order_by(HermesSkill.id.asc()).all()
    return {
        "skills": [
            {
                "id": s.id,
                "slug": s.slug,
                "name": s.name,
                "category": s.category,
                "description": s.description,
                "instructions": s.instructions,
                "is_enabled": s.is_enabled,
            }
            for s in rows
        ]
    }


@router.post("/skills", status_code=201)
def create_hermes_skill(payload: SkillCreateRequest, user: User = Depends(require_staff), db: Session = Depends(get_db)):
    from app.models import HermesSkill
    from app.services.plugin_runtime import slugify_plugin
    slug = slugify_plugin(payload.name).replace("_", "-")
    if db.query(HermesSkill).filter(HermesSkill.slug == slug).first():
        slug = f"{slug}-{int(datetime.now(timezone.utc).timestamp()) % 1000}"
    skill = HermesSkill(
        slug=slug,
        name=payload.name.strip(),
        category=payload.category.strip(),
        description=payload.description.strip(),
        instructions=payload.instructions.strip(),
        created_by_id=user.id,
    )
    db.add(skill)
    db.commit()
    db.refresh(skill)
    record_audit(db, user, "hermes_skill_create", slug)
    return {"id": skill.id, "slug": skill.slug, "name": skill.name, "category": skill.category, "description": skill.description, "instructions": skill.instructions}


class CronCreateRequest(BaseModel):
    name: str = Field(..., min_length=3, max_length=120)
    schedule_expr: str = Field(default="0 8 * * *")
    task_prompt: str = Field(..., min_length=4)


@router.get("/cron")
def list_hermes_cron(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    from app.models import HermesCronJob
    rows = db.query(HermesCronJob).order_by(HermesCronJob.id.asc()).all()
    return {
        "jobs": [
            {
                "id": j.id,
                "name": j.name,
                "schedule_expr": j.schedule_expr,
                "task_prompt": j.task_prompt,
                "is_enabled": j.is_enabled,
                "last_run_at": j.last_run_at.isoformat() if j.last_run_at else None,
                "last_status": j.last_status,
                "last_output": j.last_output,
            }
            for j in rows
        ]
    }


@router.post("/cron", status_code=201)
def create_hermes_cron(payload: CronCreateRequest, user: User = Depends(require_staff), db: Session = Depends(get_db)):
    from app.models import HermesCronJob
    job = HermesCronJob(
        name=payload.name.strip(),
        schedule_expr=payload.schedule_expr.strip(),
        task_prompt=payload.task_prompt.strip(),
        created_by_id=user.id,
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    record_audit(db, user, "hermes_cron_create", job.name)
    return {"id": job.id, "name": job.name, "schedule_expr": job.schedule_expr, "task_prompt": job.task_prompt, "is_enabled": job.is_enabled}


@router.post("/cron/{job_id}/run")
async def trigger_hermes_cron(job_id: int, user: User = Depends(require_staff), db: Session = Depends(get_db)):
    from app.models import HermesCronJob
    job = db.get(HermesCronJob, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Cron job not found.")
    sess = HermesSession(user_id=user.id, title=f"Cron: {job.name}", provider_key="builtin_hermes")
    db.add(sess)
    db.commit()
    db.refresh(sess)
    res = await run_hermes_turn(db, user, sess, job.task_prompt)
    job.last_run_at = datetime.now(timezone.utc)
    job.last_status = "completed"
    job.last_output = res["message"]["content"]
    db.commit()
    return {"id": job.id, "status": "completed", "output": job.last_output}


class McpCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    transport: str = Field(default="streamable-http")
    endpoint_url: str = Field(..., min_length=4, max_length=255)
    description: str = Field(default="")


@router.get("/mcp")
def list_hermes_mcp(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    from app.models import HermesMcpServer
    rows = db.query(HermesMcpServer).order_by(HermesMcpServer.id.asc()).all()
    return {
        "servers": [
            {
                "id": m.id,
                "name": m.name,
                "transport": m.transport,
                "endpoint_url": m.endpoint_url,
                "description": m.description,
                "is_enabled": m.is_enabled,
                "status": m.status,
            }
            for m in rows
        ]
    }


@router.post("/mcp", status_code=201)
def create_hermes_mcp(payload: McpCreateRequest, ceo: User = Depends(require_ceo), db: Session = Depends(get_db)):
    from app.models import HermesMcpServer
    srv = HermesMcpServer(
        name=payload.name.strip(),
        transport=payload.transport.strip(),
        endpoint_url=payload.endpoint_url.strip(),
        description=payload.description.strip(),
        status="connected",
    )
    db.add(srv)
    db.commit()
    db.refresh(srv)
    record_audit(db, ceo, "hermes_mcp_connect", srv.name)
    return {"id": srv.id, "name": srv.name, "endpoint_url": srv.endpoint_url, "status": srv.status}

