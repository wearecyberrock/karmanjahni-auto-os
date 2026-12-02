"""Tests for Hermes Plugin Studio draft -> CEO approval -> live execution & AST sandbox safety."""


def test_plugin_lifecycle_staff_draft_to_ceo_approval(client, staff_headers, ceo_headers):
    # Staff drafts a custom formula plugin
    r_create = client.post(
        "/api/plugins",
        headers=staff_headers,
        json={
            "name": "Port Storage Fee Estimator",
            "description": "Estimates Kingston port demurrage fee based on delay days.",
            "plugin_type": "metric_formula",
            "definition": {
                "formula": "round(delay_days * 18500 + 12000, 2)",
                "default_params": {"delay_days": 4},
                "unit": "JMD",
            },
        },
    )
    assert r_create.status_code == 201
    plugin = r_create.json()
    slug = plugin["slug"]
    assert plugin["status"] == "pending_approval"

    # Cannot run live before CEO approves
    assert client.post(f"/api/plugins/{slug}/run", headers=staff_headers, json={"params": {"delay_days": 3}}).status_code == 403

    # Staff CANNOT approve their own plugin
    assert client.post(f"/api/plugins/{slug}/review", headers=staff_headers, json={"decision": "approve"}).status_code == 403

    # CEO approves the plugin
    r_app = client.post(f"/api/plugins/{slug}/review", headers=ceo_headers, json={"decision": "approve", "review_notes": "Approved for ops"})
    assert r_app.status_code == 200
    assert r_app.json()["status"] == "active"

    # Now staff can run it directly AND through Hermes!
    r_run = client.post(f"/api/plugins/{slug}/run", headers=staff_headers, json={"params": {"delay_days": 3}})
    assert r_run.status_code == 200
    assert r_run.json()["result"] == 67500.0

    r_hermes = client.post("/api/hermes/chat", headers=staff_headers, json={"message": f"run plugin:{slug}"})
    assert r_hermes.status_code == 200
    assert "86000" in r_hermes.json()["message"]["content"]


def test_plugin_ast_sandbox_blocks_code_injection(client, ceo_headers):
    r_create = client.post(
        "/api/plugins",
        headers=ceo_headers,
        json={
            "name": "Bad Formula Test",
            "description": "Attempted injection",
            "plugin_type": "metric_formula",
            "definition": {"formula": "__import__('os').system('echo hacked')"},
        },
    )
    slug = r_create.json()["slug"]
    r_run = client.post(f"/api/plugins/{slug}/run", headers=ceo_headers, json={"params": {}})
    assert r_run.status_code == 400
