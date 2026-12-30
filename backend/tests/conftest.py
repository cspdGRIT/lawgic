"""Runs the real app against a throwaway database with the AI calls stubbed out.
Set TEST_DATABASE_URL to an empty Postgres database to run the same tests there."""
import os
import secrets
import tempfile

os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL") or (
    f"sqlite+aiosqlite:///{tempfile.mkdtemp()}/test.db"
)
os.environ["ENVIRONMENT"] = "development"
os.environ["ADMIN_PASSWORD"] = ""

import pytest
from fastapi.testclient import TestClient

from app.agents import graph
from app.api.v1 import cases, documents, issues, lawyers, research
from app.core.database import async_session, engine
from app.core.limiter import limiter
from app.main import app
from seed_admin import seed_admin

ADMIN_PASSWORD = secrets.token_urlsafe(16)
engine.echo = False


@pytest.fixture(scope="session")
def client():
    limiter.enabled = False
    with TestClient(app) as c:
        c.portal.call(seed_admin, "admin", ADMIN_PASSWORD, True)
        yield c


@pytest.fixture(autouse=True)
def fake_ai(monkeypatch):
    async def case_node(state, db=None):
        return {**state, "case_context": {"ai_analysis": {"summary": "s", "next_steps": ["n"]}},
                "final_response": "analysis", "confidence_score": 0.9}

    async def doc_node(state, db=None):
        return {**state, "generated_document": "word " * 400}

    async def passthrough(state, db=None):
        return {**state, "final_response": "ok"}

    async def navigate(message, city, db=None):
        return {"case_title": "T", "matched_lawyers": [{"id": 1}], "document_template_id": "legal_notice"}

    monkeypatch.setattr(cases, "case_analysis_node", case_node)
    monkeypatch.setattr(documents, "document_generation_node", doc_node)
    monkeypatch.setattr(lawyers, "lawyer_matching_node", passthrough)
    monkeypatch.setattr(research, "legal_research_node", passthrough)
    monkeypatch.setattr(issues, "navigate_issue", navigate)

    # Chat: a query of "intent:<name>" is classified as <name>; anything else is general.
    async def llm(messages, system=None, **_):
        text = messages[0]["content"]
        if system == graph.INTENT_SYSTEM:
            return text.split("intent:")[1].split()[0] if "intent:" in text else "general"
        return "general answer"

    monkeypatch.setattr(graph, "get_claude_response", llm)


@pytest.fixture
def run_db(client):
    """Run an async function(session) against the app's own database and commit."""
    def run(fn):
        async def go():
            async with async_session() as db:
                out = await fn(db)
                await db.commit()
                return out
        return client.portal.call(go)
    return run


class Api:
    def __init__(self, client, session):
        self.client, self.token, self.user = client, session["access_token"], session["user"]
        self.headers = {"Authorization": f"Bearer {self.token}"}

    def get(self, path):
        return self.client.get(f"/api/v1{path}", headers=self.headers)

    def post(self, path, body=None):
        return self.client.post(f"/api/v1{path}", json=body or {}, headers=self.headers)

    def put(self, path, body):
        return self.client.put(f"/api/v1{path}", json=body, headers=self.headers)


@pytest.fixture
def login(client):
    def go(login, password):
        r = client.post("/api/v1/auth/login", json={"email": login, "password": password})
        assert r.status_code == 200, r.text
        return Api(client, r.json())
    return go


@pytest.fixture
def admin(login):
    return login("admin", ADMIN_PASSWORD)


@pytest.fixture
def new_email():
    return lambda: f"{secrets.token_hex(6)}@example.com"


@pytest.fixture
def customer(client, new_email):
    """An ordinary self-registered account."""
    r = client.post("/api/v1/auth/register", json={
        "email": new_email(), "password": secrets.token_urlsafe(9), "full_name": "Customer"})
    assert r.status_code == 201, r.text
    return Api(client, r.json())


@pytest.fixture
def join(client, admin, new_email):
    """Create an invite with the given offer and join through it."""
    def go(**offer):
        invite = admin.post("/access/admin/invites", offer)
        assert invite.status_code == 201, invite.text
        r = client.post("/api/v1/access/invites/accept", json={
            "token": invite.json()["token"], "email": new_email(),
            "password": secrets.token_urlsafe(9), "full_name": "Invitee"})
        assert r.status_code == 201, r.text
        return Api(client, r.json())
    return go
