"""Staff & CEO Vehicle Inventory, Photo Upload, Inquiries & CEO Financials Router."""

from datetime import date, datetime, timezone
from decimal import Decimal
import json
from pathlib import Path
import secrets
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import is_ceo, record_audit, require_ceo, require_staff
from app.config import get_settings
from app.database import get_db
from app.models import CustomerInquiry, Shipment, User, Vehicle
from app.services.catalog_service import serialize_staff_vehicle
from app.services.pricing_engine import calculate_vehicle_pricing
from app.services.tracking_service import get_corridor_waypoints, interpolate_along_route, is_valid_bol

router = APIRouter(prefix="/api/staff", tags=["staff_inventory"])

ALLOWED_IMG_EXT = {".jpg", ".jpeg", ".png", ".webp"}


class VehicleCreateRequest(BaseModel):
    stock_code: str = Field(..., min_length=3, max_length=32)
    make: str = Field(..., min_length=1, max_length=80)
    model: str = Field(..., min_length=1, max_length=100)
    trim: str | None = None
    year: int = Field(..., ge=1990, le=2030)
    category: str = Field(default="car")
    fuel_type: str = Field(default="petrol")
    transmission: str = Field(default="automatic")
    drive_type: str = Field(default="2WD")
    engine_cc: int = Field(default=1500, ge=0)
    weight_kg: int | None = Field(default=None, ge=1)
    color: str | None = None
    mileage_km: int | None = Field(default=None, ge=0)
    origin_country: str = Field(default="Japan")
    origin_port: str = Field(default="Yokohama, Japan")
    lot_location: str = Field(default="In Transit → Port of Kingston")
    description: str | None = None
    features: list[str] = Field(default_factory=list)
    photo_urls: list[str] = Field(default_factory=list)
    deposit_paid: bool = Field(default=True)
    show_on_website: bool = Field(default=True)
    bill_of_lading: str = Field(..., min_length=4, max_length=48)
    vessel_name: str = Field(default="MV Caribbean Highway")
    shipping_line: str = Field(default="NYK RoRo")
    departure_date: date | None = None
    eta_date: date | None = None
    # Cost inputs (if regular staff logs a vehicle, default FOB can be placeholder updated by CEO)
    fob_foreign_price: Decimal = Field(default=Decimal("10000.00"), ge=0)
    freight_foreign_cost: Decimal = Field(default=Decimal("1800.00"), ge=0)
    insurance_foreign_cost: Decimal = Field(default=Decimal("200.00"), ge=0)
    base_currency: str = Field(default="USD")
    dealer_margin_pct: Decimal = Field(default=Decimal("14.00"), ge=0, le=100)
    supplier_name: str | None = None
    supplier_invoice_ref: str | None = None


class VehicleUpdateRequest(BaseModel):
    make: str | None = None
    model: str | None = None
    trim: str | None = None
    year: int | None = Field(default=None, ge=1990, le=2030)
    category: str | None = None
    fuel_type: str | None = None
    transmission: str | None = None
    drive_type: str | None = None
    engine_cc: int | None = Field(default=None, ge=0)
    weight_kg: int | None = Field(default=None, ge=1)
    color: str | None = None
    mileage_km: int | None = Field(default=None, ge=0)
    origin_country: str | None = None
    origin_port: str | None = None
    lot_location: str | None = None
    description: str | None = None
    features: list[str] | None = None
    photo_urls: list[str] | None = None
    is_featured: bool | None = None
    show_on_website: bool | None = None
    deposit_paid: bool | None = None
    # CEO-only financial fields (ignored/blocked if non-CEO)
    fob_foreign_price: Decimal | None = Field(default=None, ge=0)
    freight_foreign_cost: Decimal | None = Field(default=None, ge=0)
    insurance_foreign_cost: Decimal | None = Field(default=None, ge=0)
    base_currency: str | None = None
    dealer_margin_pct: Decimal | None = Field(default=None, ge=0, le=100)
    supplier_name: str | None = None
    supplier_invoice_ref: str | None = None


class VisibilityToggleRequest(BaseModel):
    show_on_website: bool


@router.get("/vehicles")
def list_staff_vehicles(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    vehicles = db.query(Vehicle).filter(Vehicle.is_deleted.is_(False)).order_by(Vehicle.id.desc()).all()
    return {
        "count": len(vehicles),
        "is_ceo": is_ceo(user),
        "vehicles": [serialize_staff_vehicle(db, v, user) for v in vehicles],
    }


@router.post("/vehicles", status_code=201)
def create_vehicle(payload: VehicleCreateRequest, user: User = Depends(require_staff), db: Session = Depends(get_db)):
    # SRS F-02 SR-2 & AC-2: Require deposit paid confirmation before saving an active vehicle record
    if not payload.deposit_paid:
        raise HTTPException(
            status_code=400,
            detail="Deposit confirmation is required before saving an active vehicle record (SRS F-02 SR-2).",
        )
    bol = payload.bill_of_lading.strip().upper()
    if not is_valid_bol(bol):
        raise HTTPException(status_code=400, detail="Invalid Bill of Lading format (alphanumeric/hyphens only).")
    if db.query(Vehicle).filter(Vehicle.stock_code == payload.stock_code.strip().upper()).first():
        raise HTTPException(status_code=409, detail="Stock code already exists.")
    if db.query(Shipment).filter(Shipment.bill_of_lading == bol).first():
        raise HTTPException(status_code=409, detail="Bill of Lading already exists.")

    margin = payload.dealer_margin_pct if is_ceo(user) else Decimal("14.00")

    vehicle = Vehicle(
        stock_code=payload.stock_code.strip().upper(),
        make=payload.make.strip(),
        model=payload.model.strip(),
        trim=payload.trim,
        year=payload.year,
        category=payload.category.strip().lower(),
        fuel_type=payload.fuel_type.strip().lower(),
        transmission=payload.transmission.strip().lower(),
        drive_type=payload.drive_type,
        engine_cc=payload.engine_cc,
        weight_kg=payload.weight_kg,
        color=payload.color,
        mileage_km=payload.mileage_km,
        origin_country=payload.origin_country,
        origin_port=payload.origin_port,
        lot_location=payload.lot_location,
        description=payload.description,
        features_json=json.dumps(payload.features),
        photo_urls_json=json.dumps(payload.photo_urls),
        show_on_website=payload.show_on_website,
        fob_foreign_price=payload.fob_foreign_price,
        freight_foreign_cost=payload.freight_foreign_cost,
        insurance_foreign_cost=payload.insurance_foreign_cost,
        base_currency=payload.base_currency.strip().upper(),
        dealer_margin_pct=margin,
        supplier_name=payload.supplier_name if is_ceo(user) else None,
        supplier_invoice_ref=payload.supplier_invoice_ref if is_ceo(user) else None,
        deposit_paid=True,
    )
    db.add(vehicle)
    db.flush()

    waypoints = get_corridor_waypoints(payload.origin_port)
    interp = interpolate_along_route(waypoints, 15.0)
    shipment = Shipment(
        vehicle_id=vehicle.id,
        bill_of_lading=bol,
        vessel_name=payload.vessel_name,
        shipping_line=payload.shipping_line,
        status="In Transit",
        origin_port=payload.origin_port,
        origin_lat=waypoints[0]["lat"],
        origin_lng=waypoints[0]["lng"],
        current_lat=interp["lat"],
        current_lng=interp["lng"],
        heading_deg=interp["heading_deg"],
        speed_knots=16.5,
        progress_pct=15.0,
        route_waypoints_json=json.dumps(waypoints),
        departure_date=payload.departure_date or date.today(),
        original_eta=payload.eta_date,
        eta_date=payload.eta_date,
    )
    db.add(shipment)
    db.commit()
    db.refresh(vehicle)
    record_audit(db, user, "create_vehicle", vehicle.stock_code, details={"bol": bol, "photos": len(payload.photo_urls)})
    return serialize_staff_vehicle(db, vehicle, user)


@router.put("/vehicles/{vehicle_id}")
def update_vehicle(
    vehicle_id: int,
    payload: VehicleUpdateRequest,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
):
    vehicle = db.get(Vehicle, vehicle_id)
    if not vehicle or vehicle.is_deleted:
        raise HTTPException(status_code=404, detail="Vehicle not found.")

    for attr in (
        "make", "model", "trim", "year", "drive_type", "engine_cc", "weight_kg",
        "color", "mileage_km", "origin_country", "origin_port", "lot_location",
        "description", "is_featured", "show_on_website", "deposit_paid",
    ):
        val = getattr(payload, attr)
        if val is not None:
            setattr(vehicle, attr, val.strip() if isinstance(val, str) else val)

    if payload.category is not None:
        vehicle.category = payload.category.strip().lower()
    if payload.fuel_type is not None:
        vehicle.fuel_type = payload.fuel_type.strip().lower()
    if payload.transmission is not None:
        vehicle.transmission = payload.transmission.strip().lower()
    if payload.features is not None:
        vehicle.features_json = json.dumps(payload.features)
    if payload.photo_urls is not None:
        vehicle.photo_urls_json = json.dumps(payload.photo_urls)

    # CEO-only financial fields
    if is_ceo(user):
        if payload.fob_foreign_price is not None:
            vehicle.fob_foreign_price = payload.fob_foreign_price
        if payload.freight_foreign_cost is not None:
            vehicle.freight_foreign_cost = payload.freight_foreign_cost
        if payload.insurance_foreign_cost is not None:
            vehicle.insurance_foreign_cost = payload.insurance_foreign_cost
        if payload.base_currency is not None:
            vehicle.base_currency = payload.base_currency.strip().upper()
        if payload.dealer_margin_pct is not None:
            vehicle.dealer_margin_pct = payload.dealer_margin_pct
        if payload.supplier_name is not None:
            vehicle.supplier_name = payload.supplier_name
        if payload.supplier_invoice_ref is not None:
            vehicle.supplier_invoice_ref = payload.supplier_invoice_ref

    vehicle.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(vehicle)
    record_audit(db, user, "update_vehicle", vehicle.stock_code)
    return serialize_staff_vehicle(db, vehicle, user)


@router.patch("/vehicles/{vehicle_id}/visibility")
def toggle_vehicle_website_visibility(
    vehicle_id: int,
    payload: VisibilityToggleRequest,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
):
    vehicle = db.get(Vehicle, vehicle_id)
    if not vehicle or vehicle.is_deleted:
        raise HTTPException(status_code=404, detail="Vehicle not found.")
    vehicle.show_on_website = bool(payload.show_on_website)
    vehicle.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(vehicle)
    record_audit(
        db,
        user,
        "toggle_website_visibility",
        vehicle.stock_code,
        details={"show_on_website": vehicle.show_on_website},
    )
    return {"id": vehicle.id, "stock_code": vehicle.stock_code, "show_on_website": vehicle.show_on_website}


@router.get("/archived")
def list_archived_shipments(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    archived = (
        db.query(Shipment)
        .join(Vehicle, Shipment.vehicle_id == Vehicle.id)
        .filter((Shipment.is_deleted.is_(True)) | (Vehicle.is_deleted.is_(True)))
        .order_by(Shipment.deleted_at.desc())
        .all()
    )
    return {
        "archived": [
            {
                "bill_of_lading": s.bill_of_lading,
                "stock_code": s.vehicle.stock_code,
                "vehicle_title": f"{s.vehicle.year} {s.vehicle.make} {s.vehicle.model}",
                "status": s.status,
                "deleted_at": s.deleted_at.isoformat() if s.deleted_at else None,
            }
            for s in archived
        ]
    }


@router.post("/archived/{bol}/restore")
def restore_archived_shipment(bol: str, user: User = Depends(require_staff), db: Session = Depends(get_db)):
    clean = bol.strip().upper()
    shipment = db.query(Shipment).filter(Shipment.bill_of_lading == clean).first()
    if not shipment or (not shipment.is_deleted and not shipment.vehicle.is_deleted):
        raise HTTPException(status_code=404, detail="Archived shipment not found.")
    shipment.is_deleted = False
    shipment.deleted_at = None
    shipment.vehicle.is_deleted = False
    shipment.vehicle.deleted_at = None
    db.commit()
    record_audit(db, user, "restore_archived_shipment", clean)
    return {"restored": True, "bill_of_lading": clean, "stock_code": shipment.vehicle.stock_code}


@router.post("/vehicles/{vehicle_id}/photos")
async def upload_vehicle_photo(
    vehicle_id: int,
    file: UploadFile = File(...),
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
):
    vehicle = db.get(Vehicle, vehicle_id)
    if not vehicle or vehicle.is_deleted:
        raise HTTPException(status_code=404, detail="Vehicle not found.")
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_IMG_EXT:
        raise HTTPException(status_code=400, detail="Only JPG, PNG, and WEBP images are allowed.")

    settings = get_settings()
    uploads_path = Path(settings.uploads_dir)
    uploads_path.mkdir(parents=True, exist_ok=True)
    safe_name = f"veh_{vehicle.id}_{secrets.token_hex(6)}{ext}"
    content = await file.read()
    if len(content) > 8 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image exceeds 8MB limit.")
    (uploads_path / safe_name).write_bytes(content)

    photos = json.loads(vehicle.photo_urls_json or "[]")
    url = f"/uploads/{safe_name}"
    photos.append(url)
    vehicle.photo_urls_json = json.dumps(photos)
    db.commit()
    record_audit(db, user, "upload_vehicle_photo", vehicle.stock_code, details={"url": url})
    return {"url": url, "photo_urls": photos}


@router.delete("/vehicles/{vehicle_id}")
def soft_delete_vehicle(vehicle_id: int, user: User = Depends(require_staff), db: Session = Depends(get_db)):
    vehicle = db.get(Vehicle, vehicle_id)
    if not vehicle or vehicle.is_deleted:
        raise HTTPException(status_code=404, detail="Vehicle not found.")
    vehicle.is_deleted = True
    vehicle.deleted_at = datetime.now(timezone.utc)
    if vehicle.shipment:
        vehicle.shipment.is_deleted = True
        vehicle.shipment.deleted_at = datetime.now(timezone.utc)
    db.commit()
    record_audit(db, user, "soft_delete_vehicle", vehicle.stock_code)
    return {"status": "archived", "stock_code": vehicle.stock_code}


@router.get("/inquiries")
def list_inquiries(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    rows = db.query(CustomerInquiry).order_by(CustomerInquiry.created_at.desc()).limit(100).all()
    return {
        "inquiries": [
            {
                "id": r.id,
                "vehicle_id": r.vehicle_id,
                "inquiry_type": r.inquiry_type,
                "customer_name": r.customer_name,
                "phone": r.phone,
                "email": r.email,
                "preferred_date": r.preferred_date,
                "trade_in_details": r.trade_in_details,
                "message": r.message,
                "status": r.status,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }


@router.patch("/inquiries/{inquiry_id}")
def update_inquiry_status(inquiry_id: int, status: str, user: User = Depends(require_staff), db: Session = Depends(get_db)):
    inq = db.get(CustomerInquiry, inquiry_id)
    if not inq:
        raise HTTPException(status_code=404, detail="Inquiry not found.")
    if status not in ("new", "contacted", "scheduled", "closed"):
        raise HTTPException(status_code=400, detail="Invalid inquiry status.")
    inq.status = status
    db.commit()
    record_audit(db, user, "update_inquiry_status", str(inquiry_id), details={"status": status})
    return {"id": inq.id, "status": inq.status}


@router.get("/ceo/financials")
def get_ceo_financials(ceo: User = Depends(require_ceo), db: Session = Depends(get_db)):
    """STRICT CEO-ONLY financial ledger: FOB costs, customs outlay, landed cost, and projected gross margin."""
    vehicles = db.query(Vehicle).filter(Vehicle.is_deleted.is_(False)).all()
    rows = []
    totals = {
        "fob_jmd": Decimal("0"),
        "freight_ins_jmd": Decimal("0"),
        "customs_jmd": Decimal("0"),
        "landed_jmd": Decimal("0"),
        "margin_jmd": Decimal("0"),
        "retail_jmd": Decimal("0"),
    }
    for v in vehicles:
        b = calculate_vehicle_pricing(db, v)
        fob_jmd = b.fob_foreign * b.fx_rate_to_jmd
        fi_jmd = (b.freight_foreign + b.insurance_foreign) * b.fx_rate_to_jmd
        totals["fob_jmd"] += fob_jmd
        totals["freight_ins_jmd"] += fi_jmd
        totals["customs_jmd"] += b.total_customs_jmd
        totals["landed_jmd"] += b.total_landed_cost_jmd
        totals["margin_jmd"] += b.dealer_margin_jmd
        totals["retail_jmd"] += b.estimated_retail_jmd
        rows.append(
            {
                "vehicle_id": v.id,
                "stock_code": v.stock_code,
                "title": f"{v.year} {v.make} {v.model}",
                "supplier_name": v.supplier_name,
                "supplier_invoice_ref": v.supplier_invoice_ref,
                "currency": b.currency,
                "fob_foreign": float(b.fob_foreign),
                "cif_jmd": float(b.cif_jmd),
                "total_customs_jmd": float(b.total_customs_jmd),
                "total_landed_cost_jmd": float(b.total_landed_cost_jmd),
                "dealer_margin_pct": float(b.dealer_margin_pct),
                "dealer_margin_jmd": float(b.dealer_margin_jmd),
                "estimated_retail_jmd": float(b.estimated_retail_jmd),
                "effective_duty_burden_pct": float(b.effective_duty_burden_pct),
            }
        )
    return {
        "summary": {k: float(v.quantize(Decimal("0.01"))) for k, v in totals.items()},
        "vehicle_count": len(rows),
        "vehicles": rows,
    }
