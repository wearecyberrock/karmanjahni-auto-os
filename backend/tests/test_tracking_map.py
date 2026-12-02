"""Tests for live maritime route interpolation, interruptions, ETA impact & Jamaica GPS geofencing."""

from app.services.tracking_service import get_corridor_waypoints, interpolate_along_route


def test_maritime_corridor_interpolation():
    pts = get_corridor_waypoints("Yokohama, Japan")
    start = interpolate_along_route(pts, 0)
    mid = interpolate_along_route(pts, 50)
    end = interpolate_along_route(pts, 100)
    assert abs(start["lat"] - 35.4437) < 0.01
    assert abs(end["lat"] - 17.9686) < 0.01
    assert end["remaining_nm"] == 0.0
    assert start["total_nm"] > 7000
    assert 0 < mid["remaining_nm"] < start["total_nm"]


def test_log_and_resolve_interruption_updates_status_and_eta(client, staff_headers):
    # BOL-000 starts In Transit with 0 delay days
    before = client.get("/api/tracking/bol/BOL-000", headers=staff_headers).json()
    assert before["status"] == "In Transit"
    assert before["delay_days"] == 0

    created = client.post(
        "/api/tracking/bol/BOL-000/interruptions",
        headers=staff_headers,
        json={
            "title": "Customs X-Ray Container Hold",
            "description": "Routine container inspection queued at Port Bustamante.",
            "category": "customs_hold",
            "severity": "warning",
            "location_name": "Port of Kingston",
            "estimated_delay_days": 3,
        },
    )
    assert created.status_code == 201
    body = created.json()
    intr_id = body["interruption_id"]
    assert body["shipment"]["status"] == "Delayed"
    assert body["shipment"]["delay_days"] == 3

    resolved = client.post(f"/api/tracking/interruptions/{intr_id}/resolve", headers=staff_headers)
    assert resolved.status_code == 200
    assert resolved.json()["shipment"]["status"] == "In Transit"
    assert resolved.json()["shipment"]["delay_days"] == 0


def test_local_jamaica_gps_geofencing(client, staff_headers):
    # Inside 1 Perth Ave lot
    r1 = client.post(
        "/api/tracking/gps/KJ-GPS-101/ping",
        headers=staff_headers,
        json={"lat": 18.0124, "lng": -76.8012, "speed_kmh": 0, "mode": "lot_parked"},
    )
    assert r1.status_code == 200
    assert r1.json()["geofence_status"] == "inside_lot"

    # Authorized Kingston test drive
    r2 = client.post(
        "/api/tracking/gps/KJ-GPS-101/ping",
        headers=staff_headers,
        json={"lat": 18.0350, "lng": -76.7850, "speed_kmh": 42, "mode": "test_drive", "driver_name": "Maya"},
    )
    assert r2.status_code == 200
    assert r2.json()["geofence_status"] == "authorized_route"

    # Way outside Kingston (Montego Bay) -> geofence_alert!
    r3 = client.post(
        "/api/tracking/gps/KJ-GPS-101/ping",
        headers=staff_headers,
        json={"lat": 18.4762, "lng": -77.8939, "speed_kmh": 75, "mode": "test_drive"},
    )
    assert r3.status_code == 200
    assert r3.json()["geofence_status"] == "geofence_alert"


def test_bol_sql_injection_rejected(client, staff_headers):
    r = client.get("/api/tracking/bol/'; DROP TABLE shipments;--", headers=staff_headers)
    assert r.status_code == 400
