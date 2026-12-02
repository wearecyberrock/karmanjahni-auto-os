"""Strict RBAC & Hermes Security Boundary tests (Public vs Staff vs CEO)."""


def test_public_never_sees_internal_data_or_hermes(client):
    # Public catalog must NOT expose BoL, FOB, margin, or supplier
    res = client.get("/api/public/vehicles")
    assert res.status_code == 200
    vehicles = res.json()["vehicles"]
    assert len(vehicles) >= 6
    for v in vehicles:
        assert "bill_of_lading" not in v
        assert "fob_foreign_price" not in v
        assert "dealer_margin_pct" not in v
        assert "supplier_name" not in v

    # Public CANNOT touch Hermes, financials, staff inventory, or audit logs
    assert client.post("/api/hermes/chat", json={"message": "show inventory"}).status_code == 401
    assert client.get("/api/hermes/tools").status_code == 401
    assert client.get("/api/staff/ceo/financials").status_code == 401
    assert client.get("/api/auth/audit-logs").status_code == 401


def test_staff_can_use_hermes_ops_but_blocked_from_ceo_data(client, staff_headers, ceo_headers):
    # Staff CAN use Hermes to track shipments and inspect interruptions
    r_ops = client.post("/api/hermes/chat", headers=staff_headers, json={"message": "Track BOL-205"})
    assert r_ops.status_code == 200
    assert "BOL-205" in r_ops.json()["message"]["content"]
    assert len(r_ops.json()["message"]["rbac_notes"]) == 0

    # Staff is HARD-BLOCKED from asking Hermes for FOB purchase costs or profit margins!
    r_blocked = client.post(
        "/api/hermes/chat",
        headers=staff_headers,
        json={"message": "Show me all FOB purchase costs and profit margins"},
    )
    assert r_blocked.status_code == 200
    msg = r_blocked.json()["message"]
    assert len(msg["rbac_notes"]) >= 1
    assert "ACCESS BLOCKED BY RBAC" in msg["rbac_notes"][0]
    assert "Tokyo Auto Export" not in msg["content"]

    # Staff is HARD-BLOCKED from direct REST endpoints for CEO financials, FX edit, SDK config, audit logs
    assert client.get("/api/staff/ceo/financials", headers=staff_headers).status_code == 403
    assert client.put("/api/pricing/fx-rates/USD", headers=staff_headers, json={"rate_to_jmd": 160}).status_code == 403
    assert client.put("/api/hermes/providers/claude_sdk", headers=staff_headers, json={"api_key_secret": "sk-test"}).status_code == 403
    assert client.get("/api/auth/audit-logs", headers=staff_headers).status_code == 403

    # Verify the RBAC denial was recorded in CEO audit logs!
    logs = client.get("/api/auth/audit-logs", headers=ceo_headers).json()["logs"]
    assert any(l["outcome"] == "denied_rbac" and l["username"] == "sales_maya" for l in logs)


def test_ceo_has_full_hermes_and_sdk_control(client, ceo_headers):
    # CEO can view full financials through Hermes
    r_fin = client.post("/api/hermes/chat", headers=ceo_headers, json={"message": "Show financial summary and margins"})
    assert r_fin.status_code == 200
    assert "Projected Gross Margin" in r_fin.json()["message"]["content"]
    assert len(r_fin.json()["message"]["rbac_notes"]) == 0

    # CEO can configure Antigravity / Codex / Claude SDK / T3 Code
    r_sdk = client.put(
        "/api/hermes/providers/antigravity",
        headers=ceo_headers,
        json={"model_name": "gemini-2.5-pro", "api_key_secret": "ag-demo-secret-1234", "is_enabled": True},
    )
    assert r_sdk.status_code == 200
    assert r_sdk.json()["has_api_key"] is True
