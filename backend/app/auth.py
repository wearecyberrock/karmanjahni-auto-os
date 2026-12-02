"""Authentication, JWT tokens, and strict CEO vs Staff RBAC enforcement.

Security invariant:
- Public visitors have ZERO access to Hermes, BoL numbers, supplier FOB costs, margins, or staff endpoints.
- Regular staff (sales_staff, internal_staff, purchasing_manager) can use Hermes for operations
  (inventory search, shipment tracking, interruption logging, public JMD retail quotes, lead follow-ups,
  and drafting plugins), but are HARD-BLOCKED at the service & tool layer from:
    1. Supplier FOB purchase costs, freight/insurance supplier invoices, profit margins & financial reports
    2. FX rate overrides, duty schedule edits & dealer markup rules
    3. Staff user management, audit logs & Hermes SDK/API key configuration
    4. Approving/activating plugins (staff can draft; CEO approves)
- CEO (role == 'owner') has full unrestricted access.
"""

from datetime import datetime, timedelta, timezone
import json
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session
from werkzeug.security import check_password_hash, generate_password_hash

from app.config import get_settings
from app.database import get_db
from app.models import AuditLog, User

CEO_ROLE = "owner"
STAFF_ROLES = {"owner", "purchasing_manager", "sales_staff", "internal_staff"}

# Capabilities strictly restricted to CEO/Owner across REST routes AND Hermes tools
CEO_ONLY_CAPABILITIES = {
    "view_fob_and_margins",
    "view_financial_reports",
    "edit_fx_rates",
    "edit_duty_schedule",
    "edit_dealer_margins",
    "manage_staff_users",
    "view_audit_logs",
    "configure_hermes_sdks",
    "approve_plugins",
}

security = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return generate_password_hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    return check_password_hash(password_hash, password)


def is_ceo(user: User | None) -> bool:
    return user is not None and user.role == CEO_ROLE and user.is_active


def is_staff(user: User | None) -> bool:
    return user is not None and user.role in STAFF_ROLES and user.is_active


def has_capability(user: User, capability: str) -> bool:
    if not is_staff(user):
        return False
    if capability in CEO_ONLY_CAPABILITIES:
        return is_ceo(user)
    return True


def record_audit(
    db: Session,
    user: User | None,
    action: str,
    resource: str,
    outcome: str = "allowed",
    details: dict | None = None,
) -> None:
    log = AuditLog(
        user_id=user.id if user else None,
        username=user.username if user else "anonymous",
        user_role=user.role if user else "public",
        action=action,
        resource=resource,
        outcome=outcome,
        details_json=json.dumps(details or {}, default=str),
    )
    db.add(log)
    db.commit()


def create_access_token(user: User) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "username": user.username,
        "role": user.role,
        "exp": now + timedelta(minutes=settings.jwt_expire_minutes),
        "iat": now,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_token(token: str) -> dict:
    settings = get_settings()
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
        ) from exc


def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: Session = Depends(get_db),
) -> User | None:
    if credentials is None or not credentials.credentials:
        return None
    payload = decode_token(credentials.credentials)
    user_id = int(payload["sub"])
    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account inactive or not found.")
    return user


def require_staff(user: User | None = Depends(get_optional_user)) -> User:
    if not is_staff(user):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Staff or CEO authentication is required.",
        )
    assert user is not None
    return user


def require_ceo(
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> User:
    if not is_ceo(user):
        record_audit(db, user, "ceo_route_access", "ceo_restricted", outcome="denied_rbac")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CEO (Owner) privileges required. This data/action is restricted from staff.",
        )
    return user
