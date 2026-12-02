"""Tests for Local Desktop <-> 24/7 Cloudflare Public Website two-way sync, visibility controls, and privacy guard."""

from unittest.mock import MagicMock, patch
from app.routers.sync import FORBIDDEN_PUBLIC_KEYS, build_public_publish_payload


def _login(client, username: str, password: str) -> str:
    res = client.post("/api/auth/login", json={"username": username, "password": password})
    assert res.status_code == 200
    return res.json()["access_token"]


def test_vehicle_website_visibility_toggle_and_privacy_guard(client_and_db):
    client, db_session = client_and_db
    staff_tok = _login(client, "sales_maya", "KarmanjahniStaff2026!")
    ceo_tok = _login(client, "ceo_karmanjahni", "KarmanjahniCEO2026!")

    # Count initial public vehicles
    pub_before = client.get("/api/public/vehicles").json()["vehicles"]
    assert len(pub_before) >= 2
    target_id = pub_before[0]["id"]

    # Hide one vehicle from the public website (keep internal/office-only)
    hide_res = client.patch(
        f"/api/staff/vehicles/{target_id}/visibility",
        json={"show_on_website": False},
        headers={"Authorization": f"Bearer {staff_tok}"},
    )
    assert hide_res.status_code == 200
    assert hide_res.json()["show_on_website"] is False

    # Verify hidden vehicle disappears from both /api/public/vehicles and outbound Cloudflare payload
    pub_after = client.get("/api/public/vehicles").json()["vehicles"]
    assert all(v["id"] != target_id for v in pub_after)

    with db_session() as db:
        outbound = build_public_publish_payload(db)
    assert all(v["id"] != target_id for v in outbound["vehicles"])
    for v in outbound["vehicles"]:
        assert not FORBIDDEN_PUBLIC_KEYS.intersection(v.keys())
    for s in outbound["shipments"]:
        assert not FORBIDDEN_PUBLIC_KEYS.intersection(s.keys())

    # Sync config edit is CEO-only
    staff_cfg_edit = client.put(
        "/api/sync/config",
        json={"cloudflare_url": "https://example.workers.dev"},
        headers={"Authorization": f"Bearer {staff_tok}"},
    )
    assert staff_cfg_edit.status_code == 403

    ceo_cfg_edit = client.put(
        "/api/sync/config",
        json={"cloudflare_url": "https://karmanjahni.poweredbyagentsar.workers.dev", "sync_token": "test-bridge-secret"},
        headers={"Authorization": f"Bearer {ceo_tok}"},
    )
    assert ceo_cfg_edit.status_code == 200


def test_two_way_cloudflare_push_and_pull_leads_deduplication(client):
    staff_tok = _login(client, "sales_maya", "KarmanjahniStaff2026!")
    headers = {"Authorization": f"Bearer {staff_tok}"}

    fake_remote_leads = [
        {
            "id": 901,
            "external_ref": "cf-inq-live-901",
            "vehicle_id": None,
            "vehicle_stock_code": "KJ-205",
            "vehicle_title": "2023 Toyota Hilux Revo Rocco 4x4",
            "inquiry_type": "test_drive",
            "customer_name": "Devon Campbell",
            "phone": "876-555-0199",
            "email": "devon@example.jm",
            "preferred_date": "2026-12-05",
            "trade_in_details": "2018 Honda Fit",
            "message": "Interested in viewing at 1 Perth Ave on Friday.",
            "status": "new",
            "acknowledged": False,
        }
    ]

    def fake_post(url, json=None, headers=None):
        resp = MagicMock()
        resp.status_code = 200
        if url.endswith("/api/sync/publish"):
            # Assert outbound payload has zero CEO secrets
            for v in json["vehicles"]:
                assert not FORBIDDEN_PUBLIC_KEYS.intersection(v.keys())
            resp.json.return_value = {"ok": True, "kv_persisted": True, "published_vehicles": len(json["vehicles"])}
        else:
            resp.json.return_value = {"ok": True, "acknowledged_count": 1}
        return resp

    def fake_get(url, headers=None):
        resp = MagicMock()
        resp.status_code = 200
        resp.json.return_value = {"count": len(fake_remote_leads), "inquiries": fake_remote_leads}
        return resp

    mock_client = MagicMock()
    mock_client.__enter__.return_value = mock_client
    mock_client.post.side_effect = fake_post
    mock_client.get.side_effect = fake_get

    with patch("app.routers.sync.httpx.Client", return_value=mock_client):
        res1 = client.post("/api/sync/full", headers=headers)
        assert res1.status_code == 200
        data1 = res1.json()
        assert data1["ok"] is True
        assert data1["push"]["published_vehicles"] >= 1
        assert data1["pull"]["new_leads_imported"] == 1

        # Second pull with same external_ref must deduplicate (0 new imported)
        res2 = client.post("/api/sync/pull", headers=headers)
        assert res2.status_code == 200
        assert res2.json()["new_leads_imported"] == 0

    # Lead appears in local inbox with cloudflare_website badge and can be updated
    inbox = client.get("/api/sync/inquiries", headers=headers).json()["inquiries"]
    devon = next(i for i in inbox if i["external_ref"] == "cf-inq-live-901")
    assert devon["source_channel"] == "cloudflare_website"
    assert devon["status"] == "new"

    upd = client.patch(
        f"/api/sync/inquiries/{devon['id']}",
        json={"status": "scheduled", "staff_notes": "Booked 2pm Friday"},
        headers=headers,
    )
    assert upd.status_code == 200
    assert upd.json()["status"] == "scheduled"
