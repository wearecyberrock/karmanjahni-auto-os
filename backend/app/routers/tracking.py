"""Live Maritime & Jamaica Local GPS Tracking + Interruption Management Router."""

from datetime import date, datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import record_audit, require_staff
from app.database import get_db
from app.models import LocalGpsTracker, Shipment, ShipmentInterruption, User, Vehicle
from app.services.tracking_service import (
    KARMANJAHNI_LOTS,
    VALID_SHIPMENT_STATUSES,
    is_valid_bol,
    log_interruption,
    resolve_interruption,
    serialize_shipment_map_item,
    update_local_gps,
    update_vessel_telemetry,
)

router = APIRouter(prefix="/api/tracking", tags=["tracking"])


class ShipmentStatusUpdateRequest(BaseModel):
    status: str
    eta_date: date | None = None
    delay_reason: str | None = None
    progress_pct: float | None = Field(default=None, ge=0, le=100)
    speed_knots: float | None = Field(default=None, ge=0, le=45)


class InterruptionCreateRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=160)
    description: str = Field(..., min_length=3)
    category: str = Field(default="port_congestion")
    severity: str = Field(default="warning")
    location_name: str | None = None
    lat: float | None = None
    lng: float | None = None
    estimated_delay_days: int = Field(default=2, ge=0, le=90)


class VesselTelemetryPush(BaseModel):
    lat: float | None = None
    lng: float | None = None
    progress_pct: float | None = Field(default=None, ge=0, le=100)
    speed_knots: float | None = Field(default=None, ge=0, le=45)
    heading_deg: float | None = Field(default=None, ge=0, le=360)
    ais_source: str = Field(default="ais_live")


class LocalGpsPush(BaseModel):
    lat: float
    lng: float
    speed_kmh: float = Field(default=0.0, ge=0, le=200)
    heading_deg: float = Field(default=0.0, ge=0, le=360)
    mode: str | None = None
    driver_name: str | None = None
    destination_label: str | None = None
    notes: str | None = None


@router.get("/live-map")
def get_staff_live_map(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    shipments = (
        db.query(Shipment)
        .join(Vehicle, Shipment.vehicle_id == Vehicle.id)
        .filter(Shipment.is_deleted.is_(False), Vehicle.is_deleted.is_(False))
        .order_by(Shipment.updated_at.desc())
        .all()
    )
    gps_units = (
        db.query(LocalGpsTracker)
        .join(Vehicle, LocalGpsTracker.vehicle_id == Vehicle.id)
        .filter(Vehicle.is_deleted.is_(False))
        .all()
    )
    interruptions = (
        db.query(ShipmentInterruption)
        .join(Shipment, ShipmentInterruption.shipment_id == Shipment.id)
        .filter(Shipment.is_deleted.is_(False), ShipmentInterruption.is_resolved.is_(False))
        .order_by(ShipmentInterruption.created_at.desc())
        .all()
    )

    return {
        "lots": KARMANJAHNI_LOTS,
        "shipments": [serialize_shipment_map_item(s, include_internal=True) for s in shipments],
        "local_gps": [
            {
                "id": g.id,
                "vehicle_id": g.vehicle_id,
                "stock_code": g.vehicle.stock_code,
                "vehicle_title": f"{g.vehicle.year} {g.vehicle.make} {g.vehicle.model}",
                "device_id": g.device_id,
                "mode": g.mode,
                "lat": g.lat,
                "lng": g.lng,
                "speed_kmh": g.speed_kmh,
                "heading_deg": g.heading_deg,
                "battery_pct": g.battery_pct,
                "geofence_status": g.geofence_status,
                "driver_name": g.driver_name,
                "destination_label": g.destination_label,
                "notes": g.notes,
                "last_ping_at": g.last_ping_at.isoformat() if g.last_ping_at else None,
            }
            for g in gps_units
        ],
        "active_interruptions": [
            {
                "id": i.id,
                "shipment_id": i.shipment_id,
                "bill_of_lading": i.shipment.bill_of_lading,
                "stock_code": i.shipment.vehicle.stock_code,
                "vehicle_title": f"{i.shipment.vehicle.year} {i.shipment.vehicle.make} {i.shipment.vehicle.model}",
                "severity": i.severity,
                "category": i.category,
                "title": i.title,
                "description": i.description,
                "location_name": i.location_name,
                "lat": i.lat,
                "lng": i.lng,
                "estimated_delay_days": i.estimated_delay_days,
                "created_at": i.created_at.isoformat() if i.created_at else None,
            }
            for i in interruptions
        ],
    }


@router.get("/bol/{bol}")
def lookup_by_bol(bol: str, user: User = Depends(require_staff), db: Session = Depends(get_db)):
    clean = bol.strip().upper()
    if not is_valid_bol(clean):
        raise HTTPException(status_code=400, detail="Invalid Bill of Lading format.")
    shipment = (
        db.query(Shipment)
        .join(Vehicle, Shipment.vehicle_id == Vehicle.id)
        .filter(Shipment.bill_of_lading == clean, Shipment.is_deleted.is_(False), Vehicle.is_deleted.is_(False))
        .first()
    )
    if not shipment:
        raise HTTPException(status_code=404, detail=f"Shipment '{clean}' not found.")
    return serialize_shipment_map_item(shipment, include_internal=True)


@router.patch("/bol/{bol}")
def update_shipment(
    bol: str,
    payload: ShipmentStatusUpdateRequest,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
):
    clean = bol.strip().upper()
    if not is_valid_bol(clean):
        raise HTTPException(status_code=400, detail="Invalid Bill of Lading format.")
    if payload.status not in VALID_SHIPMENT_STATUSES:
        raise HTTPException(status_code=400, detail=f"Status must be one of {VALID_SHIPMENT_STATUSES}.")
    shipment = db.query(Shipment).filter(Shipment.bill_of_lading == clean, Shipment.is_deleted.is_(False)).first()
    if not shipment:
        raise HTTPException(status_code=404, detail=f"Shipment '{clean}' not found.")

    shipment.status = payload.status
    if payload.eta_date is not None:
        shipment.eta_date = payload.eta_date
        if shipment.original_eta is None:
            shipment.original_eta = payload.eta_date
    if payload.status == "Delayed":
        shipment.delay_reason = payload.delay_reason
    elif not [i for i in shipment.interruptions if not i.is_resolved]:
        shipment.delay_reason = None

    if payload.progress_pct is not None or payload.speed_knots is not None:
        update_vessel_telemetry(
            db,
            shipment,
            progress_pct=payload.progress_pct,
            speed_knots=payload.speed_knots,
            ais_source="staff_update",
        )
    else:
        shipment.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(shipment)

    record_audit(db, user, "update_shipment", clean, details={"status": shipment.status, "eta": str(shipment.eta_date)})
    return serialize_shipment_map_item(shipment, include_internal=True)


@router.post("/bol/{bol}/interruptions", status_code=201)
def create_shipment_interruption(
    bol: str,
    payload: InterruptionCreateRequest,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
):
    clean = bol.strip().upper()
    shipment = db.query(Shipment).filter(Shipment.bill_of_lading == clean, Shipment.is_deleted.is_(False)).first()
    if not shipment:
        raise HTTPException(status_code=404, detail=f"Shipment '{clean}' not found.")
    intr = log_interruption(
        db,
        shipment,
        title=payload.title,
        description=payload.description,
        category=payload.category,
        severity=payload.severity,
        location_name=payload.location_name,
        lat=payload.lat,
        lng=payload.lng,
        estimated_delay_days=payload.estimated_delay_days,
        created_by_id=user.id,
    )
    record_audit(db, user, "log_interruption", clean, details={"interruption_id": intr.id, "delay_days": intr.estimated_delay_days})
    return {
        "interruption_id": intr.id,
        "shipment": serialize_shipment_map_item(shipment, include_internal=True),
    }


@router.post("/interruptions/{interruption_id}/resolve")
def resolve_shipment_interruption(
    interruption_id: int,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
):
    intr = db.get(ShipmentInterruption, interruption_id)
    if not intr:
        raise HTTPException(status_code=404, detail="Interruption not found.")
    resolve_interruption(db, intr)
    record_audit(db, user, "resolve_interruption", str(interruption_id))
    return {
        "resolved": True,
        "interruption_id": intr.id,
        "shipment": serialize_shipment_map_item(intr.shipment, include_internal=True),
    }


@router.post("/bol/{bol}/telemetry")
def push_vessel_telemetry(
    bol: str,
    payload: VesselTelemetryPush,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
):
    clean = bol.strip().upper()
    shipment = db.query(Shipment).filter(Shipment.bill_of_lading == clean, Shipment.is_deleted.is_(False)).first()
    if not shipment:
        raise HTTPException(status_code=404, detail=f"Shipment '{clean}' not found.")
    updated = update_vessel_telemetry(
        db,
        shipment,
        lat=payload.lat,
        lng=payload.lng,
        progress_pct=payload.progress_pct,
        speed_knots=payload.speed_knots,
        heading_deg=payload.heading_deg,
        ais_source=payload.ais_source,
    )
    record_audit(db, user, "push_vessel_telemetry", clean, details={"progress_pct": updated.progress_pct})
    return serialize_shipment_map_item(updated, include_internal=True)


@router.post("/gps/{device_id}/ping")
def push_local_gps_ping(
    device_id: str,
    payload: LocalGpsPush,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
):
    tracker = db.query(LocalGpsTracker).filter(LocalGpsTracker.device_id == device_id).first()
    if not tracker:
        raise HTTPException(status_code=404, detail=f"GPS device '{device_id}' not found.")
    updated = update_local_gps(
        db,
        tracker,
        lat=payload.lat,
        lng=payload.lng,
        speed_kmh=payload.speed_kmh,
        heading_deg=payload.heading_deg,
        mode=payload.mode,
        driver_name=payload.driver_name,
        destination_label=payload.destination_label,
        notes=payload.notes,
    )
    record_audit(db, user, "push_local_gps", device_id, details={"geofence": updated.geofence_status})
    return {
        "device_id": updated.device_id,
        "lat": updated.lat,
        "lng": updated.lng,
        "speed_kmh": updated.speed_kmh,
        "mode": updated.mode,
        "geofence_status": updated.geofence_status,
        "last_ping_at": updated.last_ping_at.isoformat(),
    }
