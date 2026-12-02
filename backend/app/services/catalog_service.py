"""Public & Staff Vehicle Catalog Service with strict view restriction.

Public visitors NEVER receive:
- Bill of Lading, container numbers, vessel IMO
- Supplier FOB purchase cost, freight, insurance, landed cost, dealer margin, or supplier name
"""

import json
from sqlalchemy.orm import Session

from app.auth import is_ceo
from app.models import Shipment, User, Vehicle
from app.services.pricing_engine import calculate_vehicle_pricing, serialize_pricing_for_user
from app.services.tracking_service import serialize_shipment_map_item


def _parse_json_list(raw: str | None) -> list:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def serialize_public_vehicle(db: Session, vehicle: Vehicle) -> dict:
    shipment = vehicle.shipment if vehicle.shipment and not vehicle.shipment.is_deleted else None
    availability = "Available Now"
    if shipment:
        if shipment.status in ("Arrived", "Cleared", "On Lot"):
            availability = "Available Now"
        elif shipment.status == "Delayed":
            availability = "Upcoming Arrival (Delayed)"
        else:
            availability = "Upcoming Arrival"

    try:
        breakdown = calculate_vehicle_pricing(db, vehicle)
        retail_jmd = float(breakdown.estimated_retail_jmd)
        tier_label = breakdown.duty_tier_label
    except ValueError:
        retail_jmd = None
        tier_label = None

    active_interruptions = (
        [
            {
                "title": i.title,
                "category": i.category,
                "severity": i.severity,
                "location_name": i.location_name,
                "estimated_delay_days": i.estimated_delay_days,
            }
            for i in shipment.interruptions
            if not i.is_resolved
        ]
        if shipment
        else []
    )

    return {
        "id": vehicle.id,
        "stock_code": vehicle.stock_code,
        "make": vehicle.make,
        "model": vehicle.model,
        "trim": vehicle.trim,
        "year": vehicle.year,
        "title": f"{vehicle.year} {vehicle.make} {vehicle.model}" + (f" {vehicle.trim}" if vehicle.trim else ""),
        "category": vehicle.category,
        "fuel_type": vehicle.fuel_type,
        "transmission": vehicle.transmission,
        "drive_type": vehicle.drive_type,
        "engine_cc": vehicle.engine_cc,
        "weight_kg": vehicle.weight_kg,
        "color": vehicle.color,
        "mileage_km": vehicle.mileage_km,
        "origin_country": vehicle.origin_country,
        "lot_location": vehicle.lot_location,
        "description": vehicle.description,
        "features": _parse_json_list(vehicle.features_json),
        "photo_urls": _parse_json_list(vehicle.photo_urls_json),
        "illustration_style": vehicle.illustration_style,
        "is_featured": vehicle.is_featured,
        "show_on_website": bool(getattr(vehicle, "show_on_website", True)),
        "estimated_retail_jmd": retail_jmd,
        "duty_tier_label": tier_label,
        "availability": availability,
        "shipment_status": shipment.status if shipment else "On Lot",
        "estimated_arrival": shipment.eta_date.isoformat() if shipment and shipment.eta_date else None,
        "shipment_progress_pct": shipment.progress_pct if shipment else 100.0,
        "active_interruptions": active_interruptions,
    }


def serialize_staff_vehicle(db: Session, vehicle: Vehicle, user: User) -> dict:
    """Staff vehicle view: adds internal tracking & GPS. CEO-only adds FOB, margins & supplier."""
    base = serialize_public_vehicle(db, vehicle)
    shipment = vehicle.shipment if vehicle.shipment and not vehicle.shipment.is_deleted else None
    gps = vehicle.gps_tracker

    base["vin_chassis"] = vehicle.vin_chassis
    base["origin_port"] = vehicle.origin_port
    base["deposit_paid"] = vehicle.deposit_paid
    base["show_on_website"] = bool(getattr(vehicle, "show_on_website", True))
    base["shipment"] = serialize_shipment_map_item(shipment, include_internal=True) if shipment else None
    base["gps"] = (
        {
            "device_id": gps.device_id,
            "mode": gps.mode,
            "lat": gps.lat,
            "lng": gps.lng,
            "speed_kmh": gps.speed_kmh,
            "geofence_status": gps.geofence_status,
            "driver_name": gps.driver_name,
            "destination_label": gps.destination_label,
            "last_ping_at": gps.last_ping_at.isoformat() if gps.last_ping_at else None,
        }
        if gps
        else None
    )

    try:
        breakdown = calculate_vehicle_pricing(db, vehicle)
        base["pricing"] = serialize_pricing_for_user(breakdown, user)
    except ValueError as exc:
        base["pricing"] = {"error": str(exc)}

    if is_ceo(user):
        base["ceo_financials"] = {
            "fob_foreign_price": float(vehicle.fob_foreign_price),
            "freight_foreign_cost": float(vehicle.freight_foreign_cost),
            "insurance_foreign_cost": float(vehicle.insurance_foreign_cost),
            "base_currency": vehicle.base_currency,
            "dealer_margin_pct": float(vehicle.dealer_margin_pct),
            "supplier_name": vehicle.supplier_name,
            "supplier_invoice_ref": vehicle.supplier_invoice_ref,
        }
    return base


def search_public_catalog(
    db: Session,
    *,
    q: str = "",
    category: str = "",
    fuel_type: str = "",
    transmission: str = "",
    section: str = "",  # available | upcoming | all
    min_year: int | None = None,
    max_year: int | None = None,
    max_price_jmd: float | None = None,
    min_price_jmd: float | None = None,
    sort: str = "featured",  # featured | price_asc | price_desc | year_desc | mileage_asc
) -> list[dict]:
    query = db.query(Vehicle).filter(
        Vehicle.is_deleted.is_(False),
        Vehicle.deposit_paid.is_(True),
        Vehicle.show_on_website.is_(True),
    )

    if category and category != "all":
        query = query.filter(Vehicle.category == category.strip().lower())
    if fuel_type and fuel_type != "all":
        query = query.filter(Vehicle.fuel_type == fuel_type.strip().lower())
    if transmission and transmission != "all":
        query = query.filter(Vehicle.transmission == transmission.strip().lower())
    if min_year is not None:
        query = query.filter(Vehicle.year >= min_year)
    if max_year is not None:
        query = query.filter(Vehicle.year <= max_year)

    clean_q = (q or "").strip()
    if clean_q:
        for token in clean_q.split():
            like = f"%{token}%"
            query = query.filter(
                Vehicle.make.ilike(like)
                | Vehicle.model.ilike(like)
                | Vehicle.trim.ilike(like)
                | Vehicle.color.ilike(like)
                | Vehicle.origin_country.ilike(like)
                | Vehicle.stock_code.ilike(like)
            )

    vehicles = query.all()
    items = []
    for v in vehicles:
        if v.shipment and v.shipment.is_deleted:
            continue
        item = serialize_public_vehicle(db, v)
        if section == "available" and item["availability"] != "Available Now":
            continue
        if section == "upcoming" and item["availability"] == "Available Now":
            continue
        price = item["estimated_retail_jmd"]
        if min_price_jmd is not None and (price is None or price < min_price_jmd):
            continue
        if max_price_jmd is not None and (price is None or price > max_price_jmd):
            continue
        items.append(item)

    if sort == "price_asc":
        items.sort(key=lambda x: (x["estimated_retail_jmd"] is None, x["estimated_retail_jmd"] or 0))
    elif sort == "price_desc":
        items.sort(key=lambda x: (x["estimated_retail_jmd"] is None, -(x["estimated_retail_jmd"] or 0)))
    elif sort == "year_desc":
        items.sort(key=lambda x: -(x["year"] or 0))
    elif sort == "mileage_asc":
        items.sort(key=lambda x: (x["mileage_km"] is None, x["mileage_km"] or 0))
    else:
        items.sort(key=lambda x: (not x["is_featured"], x["availability"] != "Available Now", -x["year"]))

    return items
