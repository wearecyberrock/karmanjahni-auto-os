"""Public customer-facing API endpoints (strictly customer-safe — zero BoL, FOB, or margins)."""

from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import CustomerInquiry, Shipment, Vehicle
from app.services.catalog_service import search_public_catalog, serialize_public_vehicle
from app.services.pricing_engine import calculate_loan_payment
from app.services.tracking_service import KARMANJAHNI_LOTS, serialize_shipment_map_item

router = APIRouter(prefix="/api/public", tags=["public"])


class LoanCalcRequest(BaseModel):
    vehicle_price_jmd: Decimal = Field(..., gt=0)
    down_payment_jmd: Decimal = Field(default=Decimal("0"), ge=0)
    annual_interest_rate_pct: Decimal = Field(default=Decimal("10.5"), ge=0, le=60)
    term_months: int = Field(default=60, ge=6, le=120)


class InquiryCreateRequest(BaseModel):
    vehicle_id: int | None = None
    inquiry_type: str = Field(default="test_drive")
    customer_name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., min_length=7, max_length=40)
    email: str | None = Field(default=None, max_length=160)
    preferred_date: str | None = None
    trade_in_details: str | None = None
    message: str | None = None


@router.get("/brand")
def get_brand_info():
    return {
        "company_name": "Karmanjahni Company Limited",
        "tagline": "We make owning a car possible",
        "services": ["WE BUY", "WE SELL", "WE TRADE", "Direct Imports", "Financing Support", "Inspections"],
        "hours": "Mon – Fri, 9:00 AM – 5:00 PM",
        "phones": ["(876) 356-6266", "(876) 677-3116"],
        "whatsapp": "18763566266",
        "instagram": "@karmanjahni_ja",
        "tiktok": "@karmanjahni_ja",
        "locations": KARMANJAHNI_LOTS[:2],
        "import_origins": ["Japan", "Thailand", "United States", "Canada"],
    }


@router.get("/vehicles")
def list_public_vehicles(
    q: str = "",
    category: str = "",
    fuel_type: str = "",
    transmission: str = "",
    section: str = "",
    min_year: int | None = None,
    max_year: int | None = None,
    min_price_jmd: float | None = None,
    max_price_jmd: float | None = None,
    sort: str = "featured",
    db: Session = Depends(get_db),
):
    items = search_public_catalog(
        db,
        q=q,
        category=category,
        fuel_type=fuel_type,
        transmission=transmission,
        section=section,
        min_year=min_year,
        max_year=max_year,
        min_price_jmd=min_price_jmd,
        max_price_jmd=max_price_jmd,
        sort=sort,
    )
    return {"count": len(items), "vehicles": items}


@router.get("/vehicles/{vehicle_id}")
def get_public_vehicle_detail(vehicle_id: int, db: Session = Depends(get_db)):
    vehicle = (
        db.query(Vehicle)
        .filter(Vehicle.id == vehicle_id, Vehicle.is_deleted.is_(False), Vehicle.deposit_paid.is_(True))
        .first()
    )
    if not vehicle or (vehicle.shipment and vehicle.shipment.is_deleted):
        raise HTTPException(status_code=404, detail="Vehicle not found.")
    return serialize_public_vehicle(db, vehicle)


@router.get("/compare")
def compare_vehicles(ids: str = Query(..., description="Comma-separated vehicle IDs"), db: Session = Depends(get_db)):
    try:
        id_list = [int(x.strip()) for x in ids.split(",") if x.strip()][:4]
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid vehicle ID list.") from exc
    vehicles = (
        db.query(Vehicle)
        .filter(Vehicle.id.in_(id_list), Vehicle.is_deleted.is_(False), Vehicle.deposit_paid.is_(True))
        .all()
    )
    return {"vehicles": [serialize_public_vehicle(db, v) for v in vehicles]}


@router.post("/loan-calculator")
def run_loan_calculator(payload: LoanCalcRequest):
    try:
        return calculate_loan_payment(
            vehicle_price_jmd=payload.vehicle_price_jmd,
            down_payment_jmd=payload.down_payment_jmd,
            annual_interest_rate_pct=payload.annual_interest_rate_pct,
            term_months=payload.term_months,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/map-preview")
def get_public_map_preview(db: Session = Depends(get_db)):
    """Public-safe live arrival map (shows ocean routes & interruptions WITHOUT internal BoL/IMO/containers)."""
    shipments = (
        db.query(Shipment)
        .join(Vehicle, Shipment.vehicle_id == Vehicle.id)
        .filter(Shipment.is_deleted.is_(False), Vehicle.is_deleted.is_(False), Vehicle.deposit_paid.is_(True))
        .all()
    )
    return {
        "lots": KARMANJAHNI_LOTS,
        "shipments": [serialize_shipment_map_item(s, include_internal=False) for s in shipments],
    }


@router.post("/inquiries", status_code=201)
def create_inquiry(payload: InquiryCreateRequest, db: Session = Depends(get_db)):
    inquiry = CustomerInquiry(
        vehicle_id=payload.vehicle_id,
        inquiry_type=payload.inquiry_type,
        customer_name=payload.customer_name.strip(),
        phone=payload.phone.strip(),
        email=payload.email.strip() if payload.email else None,
        preferred_date=payload.preferred_date,
        trade_in_details=payload.trade_in_details,
        message=payload.message,
        status="new",
    )
    db.add(inquiry)
    db.commit()
    db.refresh(inquiry)
    return {
        "id": inquiry.id,
        "status": inquiry.status,
        "message": "Thank you! A Karmanjahni advisor in Kingston will contact you shortly.",
    }
