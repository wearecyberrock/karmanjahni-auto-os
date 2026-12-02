"""Authentication, current-user profile, CEO-only staff management & audit log endpoints."""

from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import (
    CEO_ONLY_CAPABILITIES,
    STAFF_ROLES,
    create_access_token,
    hash_password,
    is_ceo,
    record_audit,
    require_ceo,
    require_staff,
    verify_password,
)
from app.database import get_db
from app.models import AuditLog, User

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginRequest(BaseModel):
    username: str
    password: str


class CreateStaffRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=80)
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=160)
    role: str = Field(default="sales_staff")
    password: str = Field(..., min_length=8, max_length=128)


def _serialize_user(user: User) -> dict:
    ceo = is_ceo(user)
    return {
        "id": user.id,
        "username": user.username,
        "full_name": user.full_name,
        "email": user.email,
        "role": user.role,
        "is_ceo": ceo,
        "is_active": user.is_active,
        "last_login_at": user.last_login_at.isoformat() if user.last_login_at else None,
        "blocked_capabilities": [] if ceo else sorted(CEO_ONLY_CAPABILITIES),
    }


@router.post("/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == payload.username.strip(), User.is_active.is_(True)).first()
    if not user or not verify_password(payload.password, user.password_hash):
        record_audit(db, None, "staff_login", payload.username.strip(), outcome="denied_rbac")
        raise HTTPException(status_code=401, detail="Invalid username or password.")

    user.last_login_at = datetime.now(timezone.utc)
    db.commit()
    token = create_access_token(user)
    record_audit(db, user, "staff_login", user.username, outcome="allowed")
    return {"access_token": token, "token_type": "bearer", "user": _serialize_user(user)}


@router.get("/me")
def get_me(user: User = Depends(require_staff)):
    return _serialize_user(user)


@router.get("/staff")
def list_staff_users(ceo: User = Depends(require_ceo), db: Session = Depends(get_db)):
    users = db.query(User).order_by(User.id.asc()).all()
    return {"users": [_serialize_user(u) for u in users]}


@router.post("/staff", status_code=201)
def create_staff_user(payload: CreateStaffRequest, ceo: User = Depends(require_ceo), db: Session = Depends(get_db)):
    if payload.role not in STAFF_ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid role. Must be one of {sorted(STAFF_ROLES)}.")
    if db.query(User).filter((User.username == payload.username) | (User.email == payload.email)).first():
        raise HTTPException(status_code=409, detail="Username or email already exists.")
    new_user = User(
        username=payload.username.strip(),
        full_name=payload.full_name.strip(),
        email=payload.email.strip(),
        role=payload.role,
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    record_audit(db, ceo, "create_staff_user", new_user.username, details={"role": new_user.role})
    return _serialize_user(new_user)


@router.patch("/staff/{user_id}/toggle")
def toggle_staff_active(user_id: int, ceo: User = Depends(require_ceo), db: Session = Depends(get_db)):
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if target.id == ceo.id:
        raise HTTPException(status_code=400, detail="CEO cannot deactivate their own account.")
    target.is_active = not target.is_active
    db.commit()
    record_audit(db, ceo, "toggle_staff_active", target.username, details={"is_active": target.is_active})
    return _serialize_user(target)


@router.get("/audit-logs")
def get_audit_logs(limit: int = 50, ceo: User = Depends(require_ceo), db: Session = Depends(get_db)):
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(min(200, max(1, limit))).all()
    return {
        "logs": [
            {
                "id": l.id,
                "username": l.username,
                "user_role": l.user_role,
                "action": l.action,
                "resource": l.resource,
                "outcome": l.outcome,
                "details": l.details_json,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in logs
        ]
    }
