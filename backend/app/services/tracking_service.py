"""Live maritime import tracking, interruption engine & local Jamaica GPS tracking.

Real geodesic (Haversine) distance & waypoint interpolation across major auto-import
shipping corridors into Port of Kingston, Jamaica (17.9686, -76.8147), plus live
Jamaica lot / test-drive / delivery GPS telemetry and geofence monitoring around
Karmanjahni's two Kingston 10 locations:
  - 1 Perth Avenue, Kingston 10 (18.0124, -76.8012)
  - 8 Woodglen Avenue, Kingston 10 (18.0098, -76.8048)
"""

from datetime import date, datetime, timedelta, timezone
import json
import math
import re
from sqlalchemy.orm import Session

from app.models import LocalGpsTracker, Shipment, ShipmentInterruption, Vehicle

KINGSTON_PORT = {"name": "Port of Kingston, Jamaica", "lat": 17.9686, "lng": -76.8147}

KARMANJAHNI_LOTS = [
    {
        "id": "perth_ave",
        "name": "Karmanjahni Main Lot — 1 Perth Avenue",
        "address": "1 Perth Avenue, Kingston 10, Jamaica",
        "lat": 18.0124,
        "lng": -76.8012,
        "geofence_radius_km": 0.65,
        "phone": "(876) 677-3116",
    },
    {
        "id": "woodglen_ave",
        "name": "Karmanjahni Yard — 8 Woodglen Avenue",
        "address": "8 Woodglen Avenue, Kingston 10 (off Maxfield, opp. Transport Authority)",
        "lat": 18.0098,
        "lng": -76.8048,
        "geofence_radius_km": 0.65,
        "phone": "(876) 356-6266",
    },
    {
        "id": "kingston_port",
        "name": "Kingston Freeport Terminal (KFTL)",
        "address": "Port Bustamante, Newport West, Kingston",
        "lat": 17.9686,
        "lng": -76.8147,
        "geofence_radius_km": 1.8,
        "phone": "(876) 923-5141",
    },
]

# Real maritime sea-lane waypoints from Karmanjahni's import origins to Kingston
MARITIME_CORRIDORS: dict[str, list[dict]] = {
    "Yokohama, Japan": [
        {"name": "Port of Yokohama", "lat": 35.4437, "lng": 139.6380},
        {"name": "North Pacific Transit", "lat": 33.2000, "lng": 172.5000},
        {"name": "Mid-Pacific Crossing", "lat": 24.5000, "lng": -148.0000},
        {"name": "Eastern Pacific Approach", "lat": 14.2000, "lng": -108.5000},
        {"name": "Panama Canal (Balboa/Miraflores)", "lat": 8.9500, "lng": -79.5667},
        {"name": "Colon / Cristobal Caribbean Exit", "lat": 9.3590, "lng": -79.9010},
        {"name": "Western Caribbean Sea", "lat": 13.8000, "lng": -78.4000},
        {"name": "Port of Kingston, Jamaica", "lat": 17.9686, "lng": -76.8147},
    ],
    "Nagoya, Japan": [
        {"name": "Port of Nagoya", "lat": 35.0844, "lng": 136.8825},
        {"name": "North Pacific Transit", "lat": 31.8000, "lng": 168.0000},
        {"name": "Central Pacific", "lat": 22.4000, "lng": -152.0000},
        {"name": "Baja Offshore Lane", "lat": 15.6000, "lng": -110.0000},
        {"name": "Panama Canal", "lat": 9.0800, "lng": -79.6800},
        {"name": "Caribbean Sea Approach", "lat": 14.1000, "lng": -78.1000},
        {"name": "Port of Kingston, Jamaica", "lat": 17.9686, "lng": -76.8147},
    ],
    "Laem Chabang, Thailand": [
        {"name": "Laem Chabang Port, Thailand", "lat": 13.0827, "lng": 100.8830},
        {"name": "South China Sea", "lat": 16.5000, "lng": 118.0000},
        {"name": "Philippine Sea", "lat": 21.0000, "lng": 136.0000},
        {"name": "Central Pacific Crossing", "lat": 19.5000, "lng": -158.0000},
        {"name": "Eastern Pacific", "lat": 12.8000, "lng": -106.0000},
        {"name": "Panama Canal", "lat": 9.0800, "lng": -79.6800},
        {"name": "Caribbean Sea", "lat": 13.9000, "lng": -78.2000},
        {"name": "Port of Kingston, Jamaica", "lat": 17.9686, "lng": -76.8147},
    ],
    "Miami, USA": [
        {"name": "PortMiami, Florida", "lat": 25.7781, "lng": -80.1794},
        {"name": "Straits of Florida", "lat": 23.6000, "lng": -79.2000},
        {"name": "Old Bahama Channel", "lat": 21.8000, "lng": -76.5000},
        {"name": "Windward Passage", "lat": 19.8000, "lng": -74.5000},
        {"name": "Port of Kingston, Jamaica", "lat": 17.9686, "lng": -76.8147},
    ],
    "Savannah, USA": [
        {"name": "Port of Savannah, Georgia", "lat": 32.1292, "lng": -81.1486},
        {"name": "Southeast Atlantic Lane", "lat": 27.4000, "lng": -77.8000},
        {"name": "Turks & Caicos Offshore", "lat": 22.1000, "lng": -73.8000},
        {"name": "Windward Passage", "lat": 19.7000, "lng": -74.6000},
        {"name": "Port of Kingston, Jamaica", "lat": 17.9686, "lng": -76.8147},
    ],
    "Halifax, Canada": [
        {"name": "Port of Halifax, Canada", "lat": 44.6488, "lng": -63.5752},
        {"name": "Western Atlantic", "lat": 36.2000, "lng": -67.5000},
        {"name": "Bermuda Approach", "lat": 28.5000, "lng": -70.8000},
        {"name": "Windward Passage", "lat": 20.1000, "lng": -74.2000},
        {"name": "Port of Kingston, Jamaica", "lat": 17.9686, "lng": -76.8147},
    ],
}

VALID_SHIPMENT_STATUSES = [
    "Booked",
    "At Origin Port",
    "In Transit",
    "Transshipment",
    "Delayed",
    "Arrived",
    "Customs Clearance",
    "Cleared",
    "On Lot",
]

BOL_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9\-_]{2,48}$")


def is_valid_bol(bol: str | None) -> bool:
    return bool(bol and BOL_PATTERN.match(bol.strip()))


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def km_to_nautical_miles(km: float) -> float:
    return round(km / 1.852, 1)


def compute_bearing(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lng2 - lng1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return round((math.degrees(math.atan2(y, x)) + 360) % 360, 1)


def get_corridor_waypoints(origin_port: str) -> list[dict]:
    if origin_port in MARITIME_CORRIDORS:
        return MARITIME_CORRIDORS[origin_port]
    for key, pts in MARITIME_CORRIDORS.items():
        if origin_port.lower() in key.lower() or key.lower() in origin_port.lower():
            return pts
    return MARITIME_CORRIDORS["Yokohama, Japan"]


def interpolate_along_route(waypoints: list[dict], progress_pct: float) -> dict:
    """Compute exact (lat, lng, heading_deg, remaining_nm, total_nm) along multi-segment sea lane."""
    if not waypoints or len(waypoints) < 2:
        return {
            "lat": KINGSTON_PORT["lat"],
            "lng": KINGSTON_PORT["lng"],
            "heading_deg": 0.0,
            "total_nm": 0.0,
            "remaining_nm": 0.0,
            "nearest_waypoint": KINGSTON_PORT["name"],
        }

    pct = max(0.0, min(100.0, float(progress_pct)))
    seg_lengths = [
        haversine_km(waypoints[i]["lat"], waypoints[i]["lng"], waypoints[i + 1]["lat"], waypoints[i + 1]["lng"])
        for i in range(len(waypoints) - 1)
    ]
    total_km = sum(seg_lengths) or 1.0
    target_km = total_km * (pct / 100.0)

    accum = 0.0
    for i, seg_km in enumerate(seg_lengths):
        if accum + seg_km >= target_km or i == len(seg_lengths) - 1:
            local_t = 0.0 if seg_km == 0 else max(0.0, min(1.0, (target_km - accum) / seg_km))
            p1, p2 = waypoints[i], waypoints[i + 1]
            # Handle antimeridian (Pacific crossing Japan -> Panama)
            lng1, lng2 = p1["lng"], p2["lng"]
            if abs(lng2 - lng1) > 180:
                if lng1 > 0:
                    lng2 += 360
                else:
                    lng1 += 360
            lat = p1["lat"] + (p2["lat"] - p1["lat"]) * local_t
            lng = lng1 + (lng2 - lng1) * local_t
            if lng > 180:
                lng -= 360
            elif lng < -180:
                lng += 360

            heading = compute_bearing(p1["lat"], p1["lng"], p2["lat"], p2["lng"])
            remaining_km = max(0.0, total_km - target_km)
            nearest = p2["name"] if local_t >= 0.5 else p1["name"]
            return {
                "lat": round(lat, 5),
                "lng": round(lng, 5),
                "heading_deg": heading,
                "total_nm": km_to_nautical_miles(total_km),
                "remaining_nm": km_to_nautical_miles(remaining_km),
                "nearest_waypoint": nearest,
            }
        accum += seg_km

    last = waypoints[-1]
    return {
        "lat": last["lat"],
        "lng": last["lng"],
        "heading_deg": 0.0,
        "total_nm": km_to_nautical_miles(total_km),
        "remaining_nm": 0.0,
        "nearest_waypoint": last["name"],
    }


def recalculate_shipment_delay(shipment: Shipment) -> None:
    """Recalculate delay_days, status, and eta_date from active unresolved interruptions."""
    active_interruptions = [i for i in shipment.interruptions if not i.is_resolved]
    total_delay = sum(max(0, int(i.estimated_delay_days)) for i in active_interruptions)
    shipment.delay_days = total_delay

    if active_interruptions:
        if shipment.status not in ("Arrived", "Cleared", "On Lot"):
            shipment.status = "Delayed"
        shipment.delay_reason = "; ".join(i.title for i in active_interruptions)[:255]
        if shipment.original_eta:
            shipment.eta_date = shipment.original_eta + timedelta(days=total_delay)
    else:
        if shipment.status == "Delayed":
            shipment.status = "In Transit"
        shipment.delay_reason = None
        if shipment.original_eta:
            shipment.eta_date = shipment.original_eta


def log_interruption(
    db: Session,
    shipment: Shipment,
    *,
    title: str,
    description: str,
    category: str = "port_congestion",
    severity: str = "warning",
    location_name: str | None = None,
    lat: float | None = None,
    lng: float | None = None,
    estimated_delay_days: int = 2,
    created_by_id: int | None = None,
) -> ShipmentInterruption:
    interruption = ShipmentInterruption(
        shipment_id=shipment.id,
        severity=severity,
        category=category,
        title=title.strip()[:160],
        description=description.strip(),
        location_name=(location_name or shipment.origin_port).strip()[:120],
        lat=float(lat if lat is not None else shipment.current_lat),
        lng=float(lng if lng is not None else shipment.current_lng),
        estimated_delay_days=max(0, int(estimated_delay_days)),
        created_by_id=created_by_id,
    )
    db.add(interruption)
    db.flush()
    db.refresh(shipment)
    recalculate_shipment_delay(shipment)
    shipment.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(interruption)
    return interruption


def resolve_interruption(db: Session, interruption: ShipmentInterruption) -> ShipmentInterruption:
    interruption.is_resolved = True
    interruption.resolved_at = datetime.now(timezone.utc)
    db.flush()
    shipment = interruption.shipment
    recalculate_shipment_delay(shipment)
    shipment.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(interruption)
    return interruption


def update_vessel_telemetry(
    db: Session,
    shipment: Shipment,
    *,
    lat: float | None = None,
    lng: float | None = None,
    progress_pct: float | None = None,
    speed_knots: float | None = None,
    heading_deg: float | None = None,
    ais_source: str = "ais_live",
) -> Shipment:
    waypoints = json.loads(shipment.route_waypoints_json or "[]") or get_corridor_waypoints(shipment.origin_port)
    if progress_pct is not None:
        interp = interpolate_along_route(waypoints, progress_pct)
        shipment.progress_pct = max(0.0, min(100.0, float(progress_pct)))
        shipment.current_lat = interp["lat"]
        shipment.current_lng = interp["lng"]
        shipment.heading_deg = heading_deg if heading_deg is not None else interp["heading_deg"]
    elif lat is not None and lng is not None:
        shipment.current_lat = float(lat)
        shipment.current_lng = float(lng)
        if heading_deg is not None:
            shipment.heading_deg = float(heading_deg)
        else:
            shipment.heading_deg = compute_bearing(shipment.current_lat, shipment.current_lng, shipment.dest_lat, shipment.dest_lng)
        total_km = max(1.0, haversine_km(shipment.origin_lat, shipment.origin_lng, shipment.dest_lat, shipment.dest_lng))
        rem_km = haversine_km(shipment.current_lat, shipment.current_lng, shipment.dest_lat, shipment.dest_lng)
        shipment.progress_pct = round(max(0.0, min(100.0, (1.0 - rem_km / total_km) * 100.0)), 1)

    if speed_knots is not None:
        shipment.speed_knots = max(0.0, float(speed_knots))
    shipment.ais_source = ais_source
    shipment.last_telemetry_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(shipment)
    return shipment


def evaluate_jamaica_geofence(lat: float, lng: float, mode: str) -> str:
    """Check whether a local vehicle is inside a Karmanjahni Kingston lot or authorized corridor."""
    for lot in KARMANJAHNI_LOTS:
        dist = haversine_km(lat, lng, lot["lat"], lot["lng"])
        if dist <= lot["geofence_radius_km"]:
            return "inside_lot"
    # Authorized Kingston / St. Andrew / Portmore / Spanish Town radius (~28 km from 1 Perth Ave)
    dist_kingston = haversine_km(lat, lng, 18.0124, -76.8012)
    if mode in ("test_drive", "delivery", "inspection", "port_transfer") and dist_kingston <= 28.0:
        return "authorized_route"
    return "geofence_alert"


def update_local_gps(
    db: Session,
    tracker: LocalGpsTracker,
    *,
    lat: float,
    lng: float,
    speed_kmh: float = 0.0,
    heading_deg: float = 0.0,
    mode: str | None = None,
    driver_name: str | None = None,
    destination_label: str | None = None,
    notes: str | None = None,
) -> LocalGpsTracker:
    tracker.lat = float(lat)
    tracker.lng = float(lng)
    tracker.speed_kmh = max(0.0, float(speed_kmh))
    tracker.heading_deg = float(heading_deg) % 360.0
    if mode:
        tracker.mode = mode
    if driver_name is not None:
        tracker.driver_name = driver_name
    if destination_label is not None:
        tracker.destination_label = destination_label
    if notes is not None:
        tracker.notes = notes
    tracker.geofence_status = evaluate_jamaica_geofence(tracker.lat, tracker.lng, tracker.mode)
    tracker.last_ping_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(tracker)
    return tracker


def serialize_shipment_map_item(shipment: Shipment, include_internal: bool = False) -> dict:
    vehicle = shipment.vehicle
    waypoints = json.loads(shipment.route_waypoints_json or "[]") or get_corridor_waypoints(shipment.origin_port)
    interp = interpolate_along_route(waypoints, shipment.progress_pct)
    active_interruptions = [
        {
            "id": i.id,
            "severity": i.severity,
            "category": i.category,
            "title": i.title,
            "description": i.description,
            "location_name": i.location_name,
            "lat": i.lat,
            "lng": i.lng,
            "estimated_delay_days": i.estimated_delay_days,
            "is_resolved": i.is_resolved,
            "created_at": i.created_at.isoformat() if i.created_at else None,
        }
        for i in shipment.interruptions
        if not i.is_resolved
    ]

    data = {
        "shipment_id": shipment.id,
        "vehicle_id": vehicle.id,
        "stock_code": vehicle.stock_code,
        "vehicle_title": f"{vehicle.year} {vehicle.make} {vehicle.model}" + (f" {vehicle.trim}" if vehicle.trim else ""),
        "category": vehicle.category,
        "status": shipment.status,
        "origin_port": shipment.origin_port,
        "destination_port": shipment.destination_port,
        "current_lat": shipment.current_lat,
        "current_lng": shipment.current_lng,
        "heading_deg": shipment.heading_deg,
        "speed_knots": shipment.speed_knots,
        "progress_pct": shipment.progress_pct,
        "remaining_nm": interp["remaining_nm"],
        "total_nm": interp["total_nm"],
        "nearest_waypoint": interp["nearest_waypoint"],
        "departure_date": shipment.departure_date.isoformat() if shipment.departure_date else None,
        "eta_date": shipment.eta_date.isoformat() if shipment.eta_date else None,
        "delay_days": shipment.delay_days,
        "delay_reason": shipment.delay_reason,
        "waypoints": waypoints,
        "active_interruptions": active_interruptions,
        "has_interruption": len(active_interruptions) > 0,
        "last_telemetry_at": shipment.last_telemetry_at.isoformat() if shipment.last_telemetry_at else None,
    }

    if include_internal:
        data.update(
            {
                "bill_of_lading": shipment.bill_of_lading,
                "vessel_name": shipment.vessel_name,
                "vessel_imo": shipment.vessel_imo,
                "container_no": shipment.container_no,
                "shipping_line": shipment.shipping_line,
                "ais_source": shipment.ais_source,
                "all_interruptions": [
                    {
                        "id": i.id,
                        "severity": i.severity,
                        "category": i.category,
                        "title": i.title,
                        "description": i.description,
                        "location_name": i.location_name,
                        "lat": i.lat,
                        "lng": i.lng,
                        "estimated_delay_days": i.estimated_delay_days,
                        "is_resolved": i.is_resolved,
                        "created_at": i.created_at.isoformat() if i.created_at else None,
                        "resolved_at": i.resolved_at.isoformat() if i.resolved_at else None,
                    }
                    for i in shipment.interruptions
                ],
            }
        )
    return data
