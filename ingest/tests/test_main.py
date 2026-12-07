from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_is_public():
    assert client.get("/health").json() == {"status": "ok"}


def test_version_requires_token(monkeypatch):
    monkeypatch.setenv("INGEST_TOKEN", "secret-token")
    assert client.get("/version").status_code == 401
    assert client.get("/version", headers={"Authorization": "Bearer wrong"}).status_code == 401
    ok = client.get("/version", headers={"Authorization": "Bearer secret-token"})
    assert ok.status_code == 200


def test_unset_token_rejects_everything(monkeypatch):
    monkeypatch.delenv("INGEST_TOKEN", raising=False)
    assert client.get("/version", headers={"Authorization": "Bearer "}).status_code == 401
