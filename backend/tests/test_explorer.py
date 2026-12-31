"""Explorers look around for free, pay or ask to use anything, and can't touch other accounts."""
import secrets

import pytest

from app.models.user import User
from tests.conftest import Api

PASSWORD = secrets.token_urlsafe(12)
OFFER = {"plan": None, "features": {"research": 2}, "user_type": "client", "access_days": 30}


@pytest.fixture
def explore(client, new_email):
    def go(email=None, phone="98765 43210"):
        r = client.post("/api/v1/auth/explore", json={"email": email or new_email(), "phone": phone})
        assert r.status_code == 201, r.text
        return Api(client, r.json())
    return go


def ask(who, **extra):
    return who.post("/access/requests", {"kind": "access", "full_name": "Asha", "password": PASSWORD, **extra})


def queue(admin):
    return {r["id"]: r for r in admin.get("/access/admin/requests?status=pending").json()}


def test_every_feature_asks_for_payment(client, explore):
    e = explore()
    assert e.user["user_type"] == "explorer" and e.user["has_login"] is False
    case = {"title": "t", "description": "d", "case_type": "Civil", "jurisdiction": "Delhi", "court_level": "High Court"}
    calls = [
        e.post("/issues/analyze", {"message": "x"}), e.post("/chat/message", {"message": "x"}),
        e.post("/research/search", {"query": "x"}), e.post("/lawyers/match", {"case_description": "x"}),
        e.get("/lawyers/"), e.get("/lawyers/1"), e.post("/cases/", case), e.post("/cases/1/analyze"),
        e.post("/documents/generate", {"template_id": "legal_notice", "form_data": {}}), e.post("/documents/1/unlock"),
    ]
    assert [r.status_code for r in calls] == [402] * len(calls)
    assert all(r.json()["detail"]["error"] == "payment_required" for r in calls)
    with client.websocket_connect(f"/api/v1/chat/ws/s?token={e.token}") as ws:
        ws.send_text('{"message": "hi"}')
        assert "needs paid access" in ws.receive_json()["content"]


def test_looking_around_is_free(explore):
    e = explore()
    for path in ("/access/status", "/cases/", "/documents/", "/documents/templates", "/education/courses",
                 "/payments/plans", "/payments/subscription"):
        assert e.get(path).status_code == 200, path
    status = e.get("/access/status").json()
    assert status["user_type"] == "explorer" and status["included_features"] == [] and status["credit_balance"] == 0
    assert e.get("/access/admin/requests").status_code == 403


def test_typed_details_never_open_an_account(client, explore, customer, new_email):
    taken = client.post("/api/v1/auth/explore", json={"email": customer.user["email"], "phone": "9876543210"})
    assert taken.status_code == 409
    email = new_email()
    first, second = explore(email), explore(email)
    assert first.user["id"] != second.user["id"]
    # Nor do they stop the real owner from signing up.
    r = client.post("/api/v1/auth/register", json={"email": email, "password": PASSWORD, "full_name": "Owner"})
    assert r.status_code == 201
    assert ask(first).status_code == 409  # and the explorer can't claim it afterwards


@pytest.mark.parametrize("phone", ["", "12345", "letters", "1" * 16])
def test_phone_must_look_real(client, new_email, phone):
    assert client.post("/api/v1/auth/explore", json={"email": new_email(), "phone": phone}).status_code == 422


def test_unverified_phone_is_not_a_sign_in(explore, run_db):
    e = explore(phone="98111 22233")

    async def stored(db):
        u = await db.get(User, e.user["id"])
        return u.phone, u.contact_phone
    assert run_db(stored) == (None, "+919811122233")  # OTP sign-in looks at `phone`


def test_request_reaches_admin_and_unlocks_what_they_offer(explore, admin, login, new_email):
    email = new_email()
    e = explore(email)
    assert ask(e, full_name=" ").status_code == 422
    assert ask(e, password="short").status_code == 422
    assert ask(e, interest="pack:free-money").status_code == 400
    r = ask(e, interest="plan:pro", note="help")
    assert r.status_code == 201, r.text
    assert ask(e).status_code == 400  # one at a time

    seen = queue(admin)[r.json()["id"]]
    assert seen["kind"] == "access" and seen["user_email"] == email and seen["user_phone"] == "+919876543210"
    assert seen["interest_label"].startswith("Pro plan (₹499") and seen["note"] == "help" and seen["credits"] == 0
    assert login(email, PASSWORD).post("/research/search", {"query": "x"}).status_code == 402  # not yet

    approve = f"/access/admin/requests/{r.json()['id']}/approve"
    assert e.post(approve, OFFER).status_code == 403
    assert admin.post(approve).status_code in (400, 422)  # must say what to give
    assert admin.post(approve, OFFER).status_code == 200
    assert admin.post(approve, OFFER).status_code == 400

    back = login(email, PASSWORD)
    assert back.user["user_type"] == "client"
    assert [back.post("/research/search", {"query": "x"}).status_code for _ in range(3)] == [200, 200, 402]
    assert back.post("/documents/generate", {"template_id": "legal_notice", "form_data": {}}).status_code == 403


def test_can_be_approved_as_a_lawyer(explore, admin, login, new_email):
    email = new_email()
    request = ask(explore(email)).json()["id"]
    offer = {"plan": "pro", "features": None, "user_type": "lawyer", "access_days": None}
    assert admin.post(f"/access/admin/requests/{request}/approve", offer).status_code == 200
    assert login(email, PASSWORD).user["user_type"] == "lawyer"


def test_reported_payment_turns_explorer_into_client(explore, admin, login, new_email):
    email = new_email()
    e = explore(email)
    paid = {"kind": "payment", "pack": "single", "utr_reference": "123"}
    assert e.post("/access/requests", paid).status_code == 422  # needs a way back in first
    r = e.post("/access/requests", {**paid, "full_name": "Asha", "password": PASSWORD})
    assert r.status_code == 201 and r.json()["amount_rupees"] == 49
    assert client_approve(admin, r.json()["id"]).status_code == 200
    back = login(email, PASSWORD)
    assert back.user["user_type"] == "client" and back.get("/access/status").json()["credit_balance"] == 1


def client_approve(admin, request_id):
    # As the page sends it: no body at all.
    return admin.client.post(f"/api/v1/access/admin/requests/{request_id}/approve", headers=admin.headers)


def test_rejected_explorer_can_ask_again_without_a_new_password(explore, admin):
    e = explore()
    first = ask(e).json()["id"]
    assert admin.post(f"/access/admin/requests/{first}/reject").status_code == 200
    assert e.post("/access/requests", {"kind": "access"}).status_code == 201
    assert e.post("/research/search", {"query": "x"}).status_code == 402


def test_existing_customer_can_ask_and_keeps_their_role(customer, admin):
    request = customer.post("/access/requests", {"kind": "access", "interest": "plan:firm", "password": "ignored-pass"})
    assert request.status_code == 201
    approve = f"/access/admin/requests/{request.json()['id']}/approve"
    assert admin.post(approve, {**OFFER, "user_type": "lawyer"}).status_code == 400
    assert admin.post(approve, OFFER).status_code == 200
    assert customer.get("/auth/me").json()["user_type"] == "client"


def test_explorer_cannot_pay_online_before_having_a_login(explore):
    assert explore().post("/payments/create-order", {"plan": "pro"}).status_code == 403


def test_nobody_can_register_as_admin_or_explorer(client, new_email):
    for kind in ("admin", "explorer"):
        r = client.post("/api/v1/auth/register", json={
            "email": new_email(), "password": PASSWORD, "full_name": "x", "user_type": kind})
        assert r.status_code == 422
