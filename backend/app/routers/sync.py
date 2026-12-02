"""Local Desktop <-> 24/7 Cloudflare Public Website Sync Bridge & Customer Leads Inbox.

Architecture:
- The Karmanjahni Desktop App (local office computer) is the source of truth: it runs the SQLite DB,
  CEO financials, FOB/margins, BoL tracking, and Full Real Hermes AI privately ($0/month server bill).
- Cloudflare Workers hosts the 24/7 public showroom website.
- Staff click "Push to Website" to publish ONLY public-safe vehicles (`show_on_website=True`) and public
  arrival previews (zero FOB, zero margins, zero supplier invoices, zero BoL secrets ever leave the PC).
- Staff click "Pull Leads" (or full 2-way Sync) to pull customer inquiries submitted on the Cloudflare
  website directly into the local SQLite database for staff & Hermes follow-up.
"""

from datetime import datetime, timezone
import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import is_ceo, record_audit, require_ceo, require_staff
from app.config import get_settings
from app.database import get_db
from app.models import CloudSyncConfig, CustomerInquiry, Shipment, User, Vehicle
from app.services.catalog_service import serialize_public_vehicle
from app.services.tracking_service import KARMANJAHNI_LOTS, serialize_shipment_map_item

router = APIRouter(prefix="/api/sync", tags=["cloud-sync"])

FORBIDDEN_PUBLIC_KEYS = {
    "fob_foreign_price",
    "freight_foreign_cost",
    "insurance_foreign_cost",
    "dealer_margin_pct",
    "dealer_margin_jmd",
    "supplier_name",
    "supplier_invoice_ref",
    "ceo_financials",
    "bill_of_lading",
    "vessel_imo",
    "container_no",
}


class SyncConfigUpdate(BaseModel):
    cloudflare_url: str | None = Field(default=None, max_length=255)
    sync_token: str | None = Field(default=None, max_length=128)
    auto_sync_enabled: bool | None = None


class InquiryUpdateRequest(BaseModel):
    status: str | None = Field(default=None, pattern="^(new|contacted|scheduled|closed)$")
    staff_notes: str | None = Field(default=None, max_length=2000)


def get_or_create_sync_config(db: Session) -> CloudSyncConfig:
    cfg = db.query(CloudSyncConfig).first()
    if not cfg:
        settings = get_settings()
        cfg = CloudSyncConfig(
            cloudflare_url=settings.cloudflare_sync_url.rstrip("/"),
            sync_token=settings.cloudflare_sync_token,
            auto_sync_enabled=True,
        )
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return cfg


def build_public_publish_payload(db: Session) -> dict:
    """Build strictly public-safe storefront snapshot (guaranteed zero CEO/internal secrets)."""
    vehicles = (
        db.query(Vehicle)
        .filter(
            Vehicle.is_deleted.is_(False),
            Vehicle.deposit_paid.is_(True),
            Vehicle.show_on_website.is_(True),
        )
        .order_by(Vehicle.is_featured.desc(), Vehicle.year.desc())
        .all()
    )

    public_vehicles = []
    public_shipments = []
    for v in vehicles:
        if v.shipment and v.shipment.is_deleted:
            continue
        pv = serialize_public_vehicle(db, v)
        # Hard privacy assertion before leaving the dealership computer
        leaked = FORBIDDEN_PUBLIC_KEYS.intersection(pv.keys())
        if leaked:
            raise RuntimeError(f"Privacy guard blocked outbound public sync: {leaked}")
        public_vehicles.append(pv)
        if v.shipment:
            ps = serialize_shipment_map_item(v.shipment, include_internal=False)
            leaked_s = FORBIDDEN_PUBLIC_KEYS.intersection(ps.keys())
            if leaked_s:
                raise RuntimeError(f"Privacy guard blocked outbound shipment sync: {leaked_s}")
            public_shipments.append(ps)

    return {
        "published_at": datetime.now(timezone.utc).isoformat(),
        "source": "karmanjahni-local-desktop",
        "vehicles": public_vehicles,
        "shipments": public_shipments,
        "lots": KARMANJAHNI_LOTS,
    }


def _serialize_config(db: Session, cfg: CloudSyncConfig, user: User) -> dict:
    total_active = db.query(Vehicle).filter(Vehicle.is_deleted.is_(False), Vehicle.deposit_paid.is_(True)).count()
    visible_count = (
        db.query(Vehicle)
        .filter(Vehicle.is_deleted.is_(False), Vehicle.deposit_paid.is_(True), Vehicle.show_on_website.is_(True))
        .count()
    )
    new_leads = db.query(CustomerInquiry).filter(CustomerInquiry.status == "new").count()
    total_leads = db.query(CustomerInquiry).count()
    return {
        "cloudflare_url": cfg.cloudflare_url,
        "sync_token_masked": (cfg.sync_token[:4] + "••••" + cfg.sync_token[-3:]) if len(cfg.sync_token) > 8 else "••••",
        "can_edit_config": is_ceo(user),
        "auto_sync_enabled": cfg.auto_sync_enabled,
        "last_push_at": cfg.last_push_at.isoformat() if cfg.last_push_at else None,
        "last_pull_at": cfg.last_pull_at.isoformat() if cfg.last_pull_at else None,
        "last_published_count": cfg.last_published_count,
        "last_pulled_leads_count": cfg.last_pulled_leads_count,
        "last_sync_status": cfg.last_sync_status,
        "last_sync_error": cfg.last_sync_error,
        "local_stats": {
            "total_active_vehicles": total_active,
            "visible_on_website": visible_count,
            "hidden_internal_only": max(0, total_active - visible_count),
            "new_leads_count": new_leads,
            "total_leads_count": total_leads,
        },
    }


@router.get("/config")
def get_sync_config(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    cfg = get_or_create_sync_config(db)
    return _serialize_config(db, cfg, user)


@router.put("/config")
def update_sync_config(payload: SyncConfigUpdate, user: User = Depends(require_ceo), db: Session = Depends(get_db)):
    cfg = get_or_create_sync_config(db)
    if payload.cloudflare_url is not None:
        url = payload.cloudflare_url.strip().rstrip("/")
        if not (url.startswith("https://") or url.startswith("http://")):
            raise HTTPException(status_code=400, detail="Cloudflare URL must start with https:// or http://")
        cfg.cloudflare_url = url
    if payload.sync_token is not None and payload.sync_token.strip():
        cfg.sync_token = payload.sync_token.strip()
    if payload.auto_sync_enabled is not None:
        cfg.auto_sync_enabled = payload.auto_sync_enabled
    db.commit()
    db.refresh(cfg)
    record_audit(db, user, "update_cloud_sync_config", cfg.cloudflare_url)
    return _serialize_config(db, cfg, user)


@router.get("/preview-payload")
def preview_public_payload(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    """Preview the exact public-safe JSON that will be pushed to Cloudflare (proves zero secrets leave the PC)."""
    payload = build_public_publish_payload(db)
    return {
        "vehicles_count": len(payload["vehicles"]),
        "shipments_count": len(payload["shipments"]),
        "redacted_fields_never_sent": sorted(FORBIDDEN_PUBLIC_KEYS),
        "sample_vehicle_keys": sorted(payload["vehicles"][0].keys()) if payload["vehicles"] else [],
    }


def execute_push_to_cloudflare(db: Session, user: User) -> dict:
    cfg = get_or_create_sync_config(db)
    payload = build_public_publish_payload(db)
    endpoint = f"{cfg.cloudflare_url.rstrip('/')}/api/sync/publish"
    try:
        with httpx.Client(timeout=18.0) as client:
            resp = client.post(
                endpoint,
                json=payload,
                headers={
                    "X-Karmanjahni-Sync-Token": cfg.sync_token,
                    "Content-Type": "application/json",
                },
            )
        if resp.status_code >= 400:
            detail = resp.text[:240]
            cfg.last_sync_status = "error"
            cfg.last_sync_error = f"Cloudflare rejected push ({resp.status_code}): {detail}"
            db.commit()
            raise HTTPException(status_code=502, detail=cfg.last_sync_error)
        remote = resp.json()
    except HTTPException:
        raise
    except Exception as exc:
        cfg.last_sync_status = "offline"
        cfg.last_sync_error = f"Could not reach {cfg.cloudflare_url}: {exc}"
        db.commit()
        raise HTTPException(status_code=502, detail=cfg.last_sync_error) from exc

    cfg.last_push_at = datetime.now(timezone.utc)
    cfg.last_published_count = len(payload["vehicles"])
    cfg.last_sync_status = "synced"
    cfg.last_sync_error = None
    db.commit()
    record_audit(
        db,
        user,
        "push_to_cloudflare_website",
        cfg.cloudflare_url,
        details={"published_vehicles": len(payload["vehicles"]), "published_shipments": len(payload["shipments"])},
    )
    return {
        "ok": True,
        "cloudflare_url": cfg.cloudflare_url,
        "published_vehicles": len(payload["vehicles"]),
        "published_shipments": len(payload["shipments"]),
        "kv_persisted": remote.get("kv_persisted", False),
        "published_at": cfg.last_push_at.isoformat(),
    }


def execute_pull_leads_from_cloudflare(db: Session, user: User) -> dict:
    cfg = get_or_create_sync_config(db)
    endpoint = f"{cfg.cloudflare_url.rstrip('/')}/api/sync/inquiries"
    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(
                endpoint,
                headers={"X-Karmanjahni-Sync-Token": cfg.sync_token},
            )
            if resp.status_code >= 400:
                cfg.last_sync_status = "error"
                cfg.last_sync_error = f"Cloudflare pull failed ({resp.status_code}): {resp.text[:200]}"
                db.commit()
                raise HTTPException(status_code=502, detail=cfg.last_sync_error)
            data = resp.json()
    except HTTPException:
        raise
    except Exception as exc:
        cfg.last_sync_status = "offline"
        cfg.last_sync_error = f"Could not reach {cfg.cloudflare_url}: {exc}"
        db.commit()
        raise HTTPException(status_code=502, detail=cfg.last_sync_error) from exc

    remote_leads = data.get("inquiries", [])
    imported_refs: list[str] = []
    imported_count = 0

    for item in remote_leads:
        ext_ref = str(item.get("external_ref") or f"cf-inq-{item.get('id')}")
        existing = db.query(CustomerInquiry).filter(CustomerInquiry.external_ref == ext_ref).first()
        if existing:
            imported_refs.append(ext_ref)
            continue

        veh_id = None
        if item.get("vehicle_stock_code"):
            v = db.query(Vehicle).filter(Vehicle.stock_code == item["vehicle_stock_code"]).first()
            if v:
                veh_id = v.id
        elif item.get("vehicle_id"):
            v = db.get(Vehicle, int(item["vehicle_id"]))
            if v:
                veh_id = v.id

        lead = CustomerInquiry(
            vehicle_id=veh_id,
            inquiry_type=str(item.get("inquiry_type") or "test_drive"),
            customer_name=str(item.get("customer_name") or "Website Visitor").strip(),
            phone=str(item.get("phone") or "").strip(),
            email=item.get("email"),
            preferred_date=item.get("preferred_date"),
            trade_in_details=item.get("trade_in_details"),
            message=item.get("message"),
            status="new",
            source_channel="cloudflare_website",
            external_ref=ext_ref,
            vehicle_label=item.get("vehicle_title") or item.get("vehicle_stock_code"),
        )
        db.add(lead)
        imported_count += 1
        imported_refs.append(ext_ref)

    db.commit()

    # Acknowledge pulled leads back to Cloudflare so they are marked received
    if imported_refs:
        try:
            with httpx.Client(timeout=10.0) as client:
                client.post(
                    f"{cfg.cloudflare_url.rstrip('/')}/api/sync/inquiries/ack",
                    json={"external_refs": imported_refs},
                    headers={"X-Karmanjahni-Sync-Token": cfg.sync_token},
                )
        except Exception:
            pass

    cfg.last_pull_at = datetime.now(timezone.utc)
    cfg.last_pulled_leads_count = imported_count
    cfg.last_sync_status = "synced"
    cfg.last_sync_error = None
    db.commit()
    record_audit(
        db,
        user,
        "pull_cloudflare_leads",
        cfg.cloudflare_url,
        details={"new_leads_imported": imported_count, "remote_total": len(remote_leads)},
    )
    return {
        "ok": True,
        "new_leads_imported": imported_count,
        "total_remote_seen": len(remote_leads),
        "pulled_at": cfg.last_pull_at.isoformat(),
    }


@router.post("/push")
def push_to_cloudflare(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    return execute_push_to_cloudflare(db, user)


@router.post("/pull")
def pull_from_cloudflare(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    return execute_pull_leads_from_cloudflare(db, user)


@router.post("/full")
def full_two_way_sync(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    """One-click two-way sync: publish selected vehicles to Cloudflare AND pull new customer leads."""
    push_res = execute_push_to_cloudflare(db, user)
    pull_res = execute_pull_leads_from_cloudflare(db, user)
    return {"ok": True, "push": push_res, "pull": pull_res}


@router.get("/inquiries")
def list_inquiries(status: str = "", user: User = Depends(require_staff), db: Session = Depends(get_db)):
    query = db.query(CustomerInquiry).order_by(CustomerInquiry.created_at.desc())
    if status and status != "all":
        query = query.filter(CustomerInquiry.status == status)
    items = query.limit(100).all()
    results = []
    for inq in items:
        veh_title = inq.vehicle_label
        if not veh_title and inq.vehicle_id:
            v = db.get(Vehicle, inq.vehicle_id)
            if v:
                veh_title = f"{v.year} {v.make} {v.model} ({v.stock_code})"
        results.append(
            {
                "id": inq.id,
                "vehicle_id": inq.vehicle_id,
                "vehicle_label": veh_title,
                "inquiry_type": inq.inquiry_type,
                "customer_name": inq.customer_name,
                "phone": inq.phone,
                "email": inq.email,
                "preferred_date": inq.preferred_date,
                "trade_in_details": inq.trade_in_details,
                "message": inq.message,
                "status": inq.status,
                "source_channel": inq.source_channel,
                "external_ref": inq.external_ref,
                "staff_notes": inq.staff_notes,
                "created_at": inq.created_at.isoformat() if inq.created_at else None,
            }
        )
    return {"count": len(results), "inquiries": results}


@router.patch("/inquiries/{inquiry_id}")
def update_inquiry(
    inquiry_id: int,
    payload: InquiryUpdateRequest,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
):
    inq = db.get(CustomerInquiry, inquiry_id)
    if not inq:
        raise HTTPException(status_code=404, detail="Customer inquiry not found.")
    if payload.status is not None:
        inq.status = payload.status
    if payload.staff_notes is not None:
        inq.staff_notes = payload.staff_notes
    db.commit()
    db.refresh(inq)
    record_audit(db, user, "update_inquiry", f"inquiry:{inq.id}", details={"status": inq.status})
    return {"id": inq.id, "status": inq.status, "staff_notes": inq.staff_notes}
