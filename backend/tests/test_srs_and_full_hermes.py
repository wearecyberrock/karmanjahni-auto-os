"""SRS COMP2140 Full Feature Parity + Full Hermes Memory/Skills/Cron/OAuth Tests."""


def test_f02_deposit_paid_gate_and_full_vehicle_edit_and_archive_restore(client, staff_headers, ceo_headers):
    # F-02 TS-4: deposit_paid=False MUST be blocked with 400!
    r_block = client.post(
        "/api/staff/vehicles",
        headers=staff_headers,
        json={
            "stock_code": "KJ-990",
            "make": "Toyota",
            "model": "Tacoma",
            "year": 2023,
            "category": "pickup",
            "fuel_type": "petrol",
            "engine_cc": 3456,
            "weight_kg": 1950,
            "bill_of_lading": "BOL-990",
            "deposit_paid": False,
        },
    )
    assert r_block.status_code == 400
    assert "Deposit confirmation" in r_block.json()["detail"]

    # F-02 TS-1: Create with deposit_paid=True + photos
    r_ok = client.post(
        "/api/staff/vehicles",
        headers=staff_headers,
        json={
            "stock_code": "KJ-991",
            "make": "Toyota",
            "model": "Tacoma",
            "year": 2023,
            "category": "pickup",
            "fuel_type": "petrol",
            "engine_cc": 3456,
            "weight_kg": 1950,
            "color": "Wine Red",
            "features": ["Sunroof", "Keyless Entry", "Alloy Rims"],
            "photo_urls": ["/art/watercolor-suv.jpg"],
            "bill_of_lading": "BOL-991",
            "deposit_paid": True,
        },
    )
    assert r_ok.status_code == 201
    vid = r_ok.json()["id"]
    assert r_ok.json()["photo_urls"] == ["/art/watercolor-suv.jpg"]

    # Edit vehicle specs & add second photo
    r_edit = client.put(
        f"/api/staff/vehicles/{vid}",
        headers=staff_headers,
        json={
            "color": "Midnight Blue",
            "mileage_km": 19400,
            "photo_urls": ["/art/watercolor-suv.jpg", "/art/harbour-ship.jpg"],
        },
    )
    assert r_edit.status_code == 200
    assert r_edit.json()["color"] == "Midnight Blue"
    assert len(r_edit.json()["photo_urls"]) == 2

    # Soft delete -> appears in archived -> restore -> active again
    assert client.delete(f"/api/staff/vehicles/{vid}", headers=staff_headers).status_code == 200
    arch = client.get("/api/staff/archived", headers=staff_headers).json()["archived"]
    assert any(a["bill_of_lading"] == "BOL-991" for a in arch)

    r_rest = client.post("/api/staff/archived/BOL-991/restore", headers=staff_headers)
    assert r_rest.status_code == 200
    assert r_rest.json()["restored"] is True

    # F-01 lookup finds restored BoL immediately
    assert client.get("/api/tracking/bol/BOL-991", headers=staff_headers).status_code == 200


def test_full_hermes_memory_skills_cron_mcp_and_oauth_setup(client, staff_headers, ceo_headers):
    # Staff has full access to Memory, Skills, Cron, Model Catalog & Delegation
    assert len(client.get("/api/hermes/memory", headers=staff_headers).json()["memories"]) >= 3
    assert len(client.get("/api/hermes/skills", headers=staff_headers).json()["skills"]) >= 5
    assert len(client.get("/api/hermes/cron", headers=staff_headers).json()["jobs"]) >= 3
    assert "antigravity" in client.get("/api/hermes/models", headers=staff_headers).json()["catalog"]

    # Staff can save memory via Hermes chat
    r_mem = client.post(
        "/api/hermes/chat",
        headers=staff_headers,
        json={"message": "Remember VIP buyer Marcus wants a Wine Red 2023 Hilux with sunroof"},
    )
    assert r_mem.status_code == 200
    assert "Saved to Hermes Memory" in r_mem.json()["message"]["content"]

    # Staff can run Instagram / WhatsApp Skill via Hermes chat
    r_skill = client.post(
        "/api/hermes/chat",
        headers=staff_headers,
        json={"message": "Write an Instagram caption for KJ-101"},
    )
    assert r_skill.status_code == 200
    assert "karmanjahni" in r_skill.json()["message"]["content"].lower()

    # CEO can start zero-API-key OAuth flow for Antigravity & T3 Code
    r_ag = client.post("/api/hermes/oauth/start/antigravity", headers=ceo_headers)
    assert r_ag.status_code == 200
    assert "accounts.google.com" in r_ag.json()["verification_uri"]

    r_t3 = client.post("/api/hermes/oauth/start/t3_code", headers=ceo_headers)
    assert r_t3.status_code == 200
    assert r_t3.json()["auth_type"] == "local_bridge"
