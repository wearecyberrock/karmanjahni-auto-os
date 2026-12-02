"""Isolated pytest fixtures for Karmanjahni Auto OS."""

from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import create_app
from app.seed import seed_database


@pytest.fixture()
def client_and_db(tmp_path: Path):
    db_file = tmp_path / "test_karmanjahni.db"
    engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False}, future=True)
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    Base.metadata.create_all(bind=engine)

    with TestingSessionLocal() as db:
        seed_database(db)

    app = create_app()

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as client:
        yield client, TestingSessionLocal


@pytest.fixture()
def client(client_and_db):
    return client_and_db[0]


def login_headers(client: TestClient, username: str, password: str) -> dict[str, str]:
    resp = client.post("/api/auth/login", json={"username": username, "password": password})
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def ceo_headers(client: TestClient) -> dict[str, str]:
    return login_headers(client, "ceo_karmanjahni", "KarmanjahniCEO2026!")


@pytest.fixture()
def staff_headers(client: TestClient) -> dict[str, str]:
    return login_headers(client, "sales_maya", "KarmanjahniStaff2026!")
