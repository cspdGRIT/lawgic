import json
import secrets
import time
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select, update
from starlette.websockets import WebSocketDisconnect

from app.agents.document_agent import get_all_templates
from app.core.security import hash_refresh_token
from app.models.access_grant import AccessGrant, InviteLink
from app.models.subscription import Subscription
from app.models.user import User
from seed_admin import password_problem, seed_admin

CASE = {"title": "t", "description": "d", "case_type": "civil", "jurisdiction": "Delhi", "court_level": "District"}
PAST = datetime.now(timezone.utc) - timedelta(days=1)


def generate(api):
    return api.post("/documents/generate", {"template_id": get_all_templates()[0]["id"], "form_data": {}})


# One request per way into each feature.
CALLS = {
    "ai_queries": [
        lambda a: a.post("/chat/message", {"message": "hi"}),
        lambda a: a.post("/issues/analyze", {"message": "my landlord kept my deposit", "city": "Delhi"}),
    ],
    "cases": [lambda a: a.post("/cases/", CASE)],
    "documents": [
        generate,
        lambda a: a.post("/documents/", {"title": "t", "document_type": "x", "content": "c"}),
    ],
    "research": [lambda a: a.post("/research/search", {"query": "bail"})],
    "lawyer_matches": [
        lambda a: a.post("/lawyers/match", {"case_description": "x"}),
        lambda a: a.get("/lawyers/"),
    ],
}


def assert_refused(response, feature):
    assert response.status_code == 403, response.text
    assert response.json()["detail"]["error"] == "feature_not_included"
    assert response.json()["detail"]["feature"] == feature


# ── Admin ─────────────────────────────────────────────────────────────────────

def test_admin_is_never_stopped_by_quotas(admin):
    for feature, calls in CALLS.items():
        for call in calls:
            for _ in range(12):  # past every Free limit
                r = call(admin)
                assert r.status_code in (200, 201), (feature, r.text)


ADMIN_ENDPOINTS = [
    ("get", "/users"), ("post", "/users"), ("put", "/users/1/access"),
    ("post", "/users/1/deactivate"), ("post", "/users/1/activate"),
    ("get", "/growth"), ("get", "/invites"), ("post", "/invites"), ("post", "/invites/1/revoke"),
    ("get", "/requests"), ("post", "/requests/1/approve"), ("post", "/requests/1/reject"),
]


def test_admin_endpoint_list_is_complete(client):
    prefix = "/api/v1/access/admin"
    actual = {(m, p.removeprefix(prefix)) for p, ops in client.app.openapi()["paths"].items()
              if p.startswith(prefix) for m in ops}
    listed = {(m, p.replace("/users/1", "/users/{user_id}").replace("/invites/1", "/invites/{invite_id}")
               .replace("/requests/1", "/requests/{request_id}")) for m, p in ADMIN_ENDPOINTS}
    assert actual == listed


@pytest.mark.parametrize("method,path", ADMIN_ENDPOINTS)
def test_admin_endpoints_reject_everyone_else(client, customer, join, method, path):
    url = f"/api/v1/access/admin{path}"
    invitee = join(plan="firm")
    assert client.request(method, url).status_code == 401
    assert client.request(method, url, headers=customer.headers).status_code == 403
    assert client.request(method, url, headers=invitee.headers).status_code == 403


def test_public_signup_cannot_claim_admin(client):
    body = {"password": "long-enough-1", "full_name": "x"}
    assert client.post("/api/v1/auth/register", json={**body, "email": "admin@users.lawgic.local"}).status_code == 422
    assert client.post("/api/v1/auth/register", json={**body, "email": "admin"}).status_code == 422
    as_admin = {**body, "email": "a@example.com", "user_type": "admin"}
    assert client.post("/api/v1/auth/register", json=as_admin).status_code == 422


def test_admin_cannot_manage_admins_or_ordinary_customers(admin, customer):
    for user_id in (admin.user["id"], customer.user["id"]):
        assert admin.post(f"/access/admin/users/{user_id}/deactivate").status_code == 404
        assert admin.put(f"/access/admin/users/{user_id}/access", {"plan": "free"}).status_code == 404


# ── Feature enforcement ───────────────────────────────────────────────────────

@pytest.mark.parametrize("granted", list(CALLS))
def test_invitee_gets_exactly_the_granted_feature(join, granted):
    user = join(features={granted: 5})
    assert user.get("/access/status").json()["included_features"] == [granted]
    for feature, calls in CALLS.items():
        for call in calls:
            r = call(user)
            if feature == granted:
                assert r.status_code in (200, 201), r.text
            else:
                assert_refused(r, feature)


def test_case_analysis_needs_the_ai_feature(join):
    user = join(features={"cases": 5})
    case_id = user.post("/cases/", CASE).json()["id"]
    assert_refused(user.post(f"/cases/{case_id}/analyze"), "ai_queries")


def test_issue_navigator_does_not_leak_other_features(join):
    body = {"message": "my landlord kept my deposit", "city": "Delhi"}
    def analysis(user):
        lines = user.post("/issues/analyze", body).text.split("\n\n")
        return next(json.loads(l[6:]) for l in lines if '"done"' in l)["analysis"]
    limited = analysis(join(features={"ai_queries": 5}))
    assert limited["matched_lawyers"] == [] and limited["document_template_id"] is None
    assert analysis(join(plan="pro"))["matched_lawyers"]


def test_chat_is_not_a_way_around_missing_features(join):
    user = join(features={"ai_queries": 9})
    say = lambda text: user.post("/chat/message", {"message": text}).json()["response"]
    assert "isn't part of your current access" in say("intent:document_generation")
    assert "isn't part of your current access" in say("intent:lawyer_matching")
    assert say("intent:legal_research") == "general answer"


def test_limit_is_enforced_and_credits_cannot_buy_an_excluded_feature(join, run_db):
    user = join(features={"research": 2})
    search = CALLS["research"][0]
    assert [search(user).status_code for _ in range(3)] == [200, 200, 402]

    async def give_credits(db):
        await db.execute(update(User).where(User.id == user.user["id"]).values(credit_balance=3))
    run_db(give_credits)
    assert search(user).status_code == 200  # credits extend an included feature
    assert_refused(CALLS["lawyer_matches"][0](user), "lawyer_matches")
    assert user.get("/access/status").json()["credit_balance"] == 2


def test_no_trial_credits_for_invitees(join, customer):
    assert join(plan="free").get("/access/status").json()["credit_balance"] == 0
    assert customer.get("/access/status").json()["credit_balance"] == 3


def test_paid_plan_adds_to_a_grant(join, run_db):
    user = join(features={"documents": -1})

    async def pay(db):
        db.add(Subscription(user_id=user.user["id"], plan="pro", status="active"))
    run_db(pay)
    for calls in CALLS.values():
        assert calls[0](user).status_code in (200, 201)


def test_expired_grant_becomes_an_ordinary_free_account(join, run_db):
    user = join(features={"documents": 5})
    assert_refused(CALLS["research"][0](user), "research")

    async def expire(db):
        await db.execute(update(AccessGrant).where(AccessGrant.user_id == user.user["id"]).values(expires_at=PAST))
    run_db(expire)
    status = user.get("/access/status").json()
    assert status["has_grant"] is False and len(status["included_features"]) == 5
    assert CALLS["research"][0](user).status_code == 200


def test_ordinary_accounts_are_unchanged(customer):
    search = CALLS["research"][0]
    codes = [search(customer).status_code for _ in range(9)]
    assert codes == [200] * 8 + [402]  # 5 Free searches, then 3 trial credits


def test_lawyer_offers_leave_out_lawyer_matching(admin):
    r = admin.post("/access/admin/invites", {"plan": "pro", "user_type": "lawyer"})
    assert "lawyer_matches" not in r.json()["limits"]
    bad = {"features": {"lawyer_matches": 5}, "user_type": "lawyer"}
    assert admin.post("/access/admin/invites", bad).status_code == 422


# ── Invite links ──────────────────────────────────────────────────────────────

def accept(client, token, email):
    return client.post("/api/v1/access/invites/accept", json={
        "token": token, "email": email, "password": "long-enough-1", "full_name": "x"})


def test_invite_defaults_and_hashed_storage(admin, run_db):
    created = admin.post("/access/admin/invites", {"plan": "pro"}).json()
    assert created["max_uses"] == 1 and created["access_days"] == 30
    left = datetime.fromisoformat(created["expires_at"]) - datetime.now(timezone.utc)
    assert timedelta(days=6, hours=23) < left <= timedelta(days=7)
    assert len(created["token"]) >= 43

    async def stored(db):
        return (await db.execute(select(InviteLink.token_hash).where(InviteLink.id == created["id"]))).scalar_one()
    assert run_db(stored) == hash_refresh_token(created["token"]) != created["token"]
    assert all("token" not in i and "token_hash" not in i for i in admin.get("/access/admin/invites").json())


def test_offer_hides_the_private_note(client, admin):
    token = admin.post("/access/admin/invites", {"plan": "pro", "note": "secret"}).json()["token"]
    r = client.post("/api/v1/access/invites/lookup", json={"token": token})
    assert r.status_code == 200 and "secret" not in r.text


def test_use_limit(client, admin, new_email):
    token = admin.post("/access/admin/invites", {"plan": "pro", "max_uses": 2}).json()["token"]
    assert [accept(client, token, new_email()).status_code for _ in range(3)] == [201, 201, 410]


def test_failed_signup_does_not_burn_a_use(client, admin, customer, new_email):
    token = admin.post("/access/admin/invites", {"plan": "pro"}).json()["token"]
    assert accept(client, token, customer.user["email"]).status_code == 400
    assert accept(client, token, new_email()).status_code == 201


def test_revoked_expired_and_unknown_links(client, admin, new_email, run_db):
    revoked = admin.post("/access/admin/invites", {"plan": "pro"}).json()
    assert admin.post(f"/access/admin/invites/{revoked['id']}/revoke").json()["status"] == "revoked"
    expired = admin.post("/access/admin/invites", {"plan": "pro"}).json()

    async def expire(db):
        await db.execute(update(InviteLink).where(InviteLink.id == expired["id"]).values(expires_at=PAST))
    run_db(expire)
    assert accept(client, revoked["token"], new_email()).status_code == 410
    assert accept(client, expired["token"], new_email()).status_code == 410
    assert accept(client, "nope", new_email()).status_code == 404


@pytest.mark.parametrize("offer", [
    {}, {"features": {}}, {"plan": "pro", "features": {"cases": 1}}, {"plan": "enterprise"},
    {"features": {"admin": 1}}, {"features": {"cases": 0}}, {"plan": "pro", "max_uses": 0},
    {"plan": "pro", "user_type": "admin"}, {"plan": "pro", "expires_in_days": 91},
])
def test_bad_offers_are_rejected(admin, offer):
    assert admin.post("/access/admin/invites", offer).status_code == 422


# ── Test users ────────────────────────────────────────────────────────────────

def test_create_change_and_deactivate_test_user(client, admin, login):
    name = f"tester-{secrets.token_hex(4)}"
    made = admin.post("/access/admin/users", {"login": name, "full_name": "T", "features": {"cases": 2}}).json()
    assert made["login"] == name
    dup = admin.post("/access/admin/users", {"login": name.upper(), "full_name": "T", "plan": "free"})
    assert dup.status_code == 400

    user = login(name, made["password"])
    assert_refused(CALLS["research"][0](user), "research")
    r = admin.put(f"/access/admin/users/{made['id']}/access", {"features": {"research": 1}})
    assert r.status_code == 200
    assert CALLS["research"][0](user).status_code == 200
    assert_refused(CALLS["cases"][0](user), "cases")

    assert admin.post(f"/access/admin/users/{made['id']}/deactivate").status_code == 200
    assert user.get("/auth/me").status_code == 401
    creds = {"email": name, "password": made["password"]}
    assert client.post("/api/v1/auth/login", json=creds).status_code == 400
    admin.post(f"/access/admin/users/{made['id']}/activate")
    assert client.post("/api/v1/auth/login", json=creds).status_code == 200


def test_open_chat_socket_sees_changes_at_once(client, admin, join):
    user = join(features={"ai_queries": 50})
    url = f"/api/v1/chat/ws/{secrets.token_hex(4)}?token={user.token}"

    def ask(ws, text):
        ws.send_text(json.dumps({"message": text}))
        out = []
        while not out or out[-1]["type"] not in ("done", "error"):
            out.append(ws.receive_json())
        return out

    with client.websocket_connect(url) as ws:
        assert ask(ws, "hi")[-1]["type"] == "done"
        assert user.post("/chat/message", {"message": "hi"}).status_code == 200  # not blocked by the open socket
        admin.put(f"/access/admin/users/{user.user['id']}/access", {"features": {"cases": 1}})
        assert "isn't part of" in ask(ws, "hi")[-1]["content"]
        admin.post(f"/access/admin/users/{user.user['id']}/deactivate")
        ws.send_text("hi")
        with pytest.raises(WebSocketDisconnect):
            ws.receive_json()
        # The test client cancels the server task on exit; let it release its DB
        # connection first, or a later Postgres test picks up a dead one.
        time.sleep(0.5)


# ── Seeding the admin ─────────────────────────────────────────────────────────

STRONG = "Vq7#mTz2!kRw9xLp"


def test_production_refuses_weak_passwords():
    for weak in ("short1$", "abcdefgh1$", "password12345678", "MyAdmin$2026-xyz", "aaaaaaaaaaaaaaaa"):
        assert password_problem(weak, "admin", local=False), weak
    assert password_problem(STRONG, "admin", local=False) is None


def test_seed_refuses_to_promote_an_existing_customer(client, customer):
    with pytest.raises(ValueError, match="non-admin"):
        client.portal.call(seed_admin, customer.user["email"], STRONG, True)


def test_seed_rotates_the_password_and_ends_sessions(client):
    name = f"ops-{secrets.token_hex(4)}"
    assert client.portal.call(seed_admin, name, STRONG, False) == "created"
    assert client.portal.call(seed_admin, name, STRONG, False) == "unchanged"
    assert client.post("/api/v1/auth/login", json={"email": name, "password": STRONG}).status_code == 200
    assert client.portal.call(seed_admin, name, STRONG + "2", False) == "password updated"
    assert client.post("/api/v1/auth/refresh").status_code == 401
    assert client.post("/api/v1/auth/login", json={"email": name, "password": STRONG}).status_code == 401
