"""People are charged once, only for something they received."""
import hashlib
import hmac
import json
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

import pytest
from sqlalchemy import select, update

import seed_data
from app.agents import graph, lawyer_agent
from app.api.v1 import issues, lawyers, research
from app.core import limits
from app.core.config import settings
from app.core.limiter import client_ip
from app.models.case import Case
from app.models.credit_transaction import CreditTransaction
from app.models.lawyer import Lawyer
from app.models.subscription import Payment, Subscription
from app.models.usage import MonthlyUsage
from app.models.user import User

CASE = {"title": "t", "description": "d", "case_type": "Civil", "jurisdiction": "Delhi", "court_level": "District Court"}


@pytest.fixture
def user(client, new_email):
    from tests.conftest import Api
    r = client.post("/api/v1/auth/register", json={"email": new_email(), "password": "long-enough-1", "full_name": "x"})
    return Api(client, r.json())


@pytest.fixture
def spent(run_db):
    """(units of quota used, credits left)"""
    def go(user, feature):
        async def read(db):
            used = (await db.execute(
                select(getattr(MonthlyUsage, feature)).where(MonthlyUsage.user_id == user.user["id"]))).scalar_one_or_none()
            credits = (await db.execute(select(User.credit_balance).where(User.id == user.user["id"]))).scalar_one()
            return used or 0, credits
        return run_db(read)
    return go


@pytest.fixture
def ai_down(monkeypatch):
    async def failed(state, db=None):
        return {**state, "failed": True}

    async def boom(*_, **__):
        raise RuntimeError("secret provider detail")

    monkeypatch.setattr(research, "legal_research_node", failed)
    monkeypatch.setattr(lawyers, "lawyer_matching_node", failed)
    monkeypatch.setattr(issues, "navigate_issue", boom)
    monkeypatch.setattr(graph, "get_claude_response", boom)


FAILING = {
    "research": ("/research/search", {"query": "bail"}, 503),
    "lawyer_matches": ("/lawyers/match", {"case_description": "x"}, 503),
    "issue": ("/issues/analyze", {"message": "x"}, 200),  # a stream, so the error is inside it
    "chat": ("/chat/message", {"message": "x"}, 503),
}


@pytest.mark.parametrize("name", list(FAILING))
def test_failed_ai_costs_nothing(user, ai_down, spent, name):
    path, body, status = FAILING[name]
    for _ in range(12):  # more than quota and credits together would allow for most features
        r = user.post(path, body)
        assert r.status_code == status, r.text
        assert "haven't been charged" in r.text and "secret" not in r.text
    assert spent(user, name if name in ("research", "lawyer_matches") else "ai_queries") == (0, 3)


def test_failed_chat_socket_message_costs_nothing(client, user, ai_down, spent):
    with client.websocket_connect(f"/api/v1/chat/ws/s?token={user.token}") as ws:
        ws.send_text(json.dumps({"message": "  "}))  # blank: ignored and free
        ws.send_text(json.dumps({"message": "hi"}))
        assert ws.receive_json()["type"] == "typing"
        reply = ws.receive_json()
        assert reply["type"] == "error" and "haven't been charged" in reply["content"]
    assert spent(user, "ai_queries") == (0, 3)


def test_successful_requests_are_still_charged(user, spent):
    assert user.post("/research/search", {"query": "bail"}).status_code == 200
    assert spent(user, "research") == (1, 3)
    assert user.post("/chat/message", {"message": "hi"}).status_code == 200
    assert spent(user, "ai_queries") == (1, 3)


def test_free_plan_has_three_ai_queries_then_credits(user, spent):
    free = next(p for p in user.get("/payments/plans").json()["plans"] if p["id"] == "free")
    assert free["limits"]["ai_queries"] == 3 and free["features"][0] == "3 AI queries/month"
    assert [user.post("/issues/analyze", {"message": "x"}).status_code for _ in range(7)] == [200] * 6 + [402]
    assert spent(user, "ai_queries") == (3, 0)


@pytest.fixture
def wallet(run_db):
    """(credits, paid chat messages left)"""
    def go(user):
        async def read(db):
            return tuple((await db.execute(
                select(User.credit_balance, User.chat_messages_left).where(User.id == user.user["id"]))).one())
        return run_db(read)
    return go


@pytest.fixture
def set_user(run_db):
    def go(user, **values):
        async def write(db):
            await db.execute(update(User).where(User.id == user.user["id"]).values(**values))
        run_db(write)
    return go


def chat(user, **extra):
    return user.post("/chat/message", {"message": "hi", **extra})


def use_up_free_chats(user):
    assert [chat(user, use_credit=True).status_code for _ in range(3)] == [200] * 3


def test_chat_never_spends_a_credit_without_asking(user, wallet):
    use_up_free_chats(user)
    assert wallet(user) == (3, 0)  # free questions go first, even if the user agreed to pay
    r = chat(user)
    assert r.status_code == 402
    assert r.json()["detail"] == {
        "error": "chat_credit_needed", "credit_balance": 3, "messages_per_credit": 10,
        "message": "You've used this month's questions. 1 credit gives you 10 more messages, and you have 3.",
    }
    assert wallet(user) == (3, 0)


def test_one_credit_buys_ten_chat_messages(user, wallet, run_db):
    use_up_free_chats(user)
    assert chat(user, use_credit=True).status_code == 200
    assert wallet(user) == (2, 9)
    assert [chat(user).status_code for _ in range(10)] == [200] * 9 + [402]
    assert wallet(user) == (2, 0)
    status = user.get("/access/status").json()
    assert (status["credit_balance"], status["chat_messages_left"]) == (2, 0)

    async def ledger(db):
        return (await db.execute(
            select(CreditTransaction.delta, CreditTransaction.reason, CreditTransaction.feature, CreditTransaction.balance_after)
            .where(CreditTransaction.user_id == user.user["id"]).order_by(CreditTransaction.id))).all()
    assert [tuple(r) for r in run_db(ledger)][1:] == [(-1, "spend", "chat", 2)]


def test_chat_without_credits_is_refused(user, wallet, set_user):
    use_up_free_chats(user)
    set_user(user, credit_balance=0)
    r = chat(user, use_credit=True)
    assert r.status_code == 402 and "no credits left" in r.json()["detail"]["message"]
    assert wallet(user) == (0, 0)


def test_chat_socket_offers_then_spends_a_credit(client, user, wallet, set_user):
    use_up_free_chats(user)
    with client.websocket_connect(f"/api/v1/chat/ws/s?token={user.token}") as ws:
        def say(**payload):
            ws.send_text(json.dumps(payload))
            while (reply := ws.receive_json())["type"] not in ("done", "error"):
                pass
            return reply
        reply = say(message="my question")
        assert reply["type"] == "error"
        assert reply["offer"] == {"message": "my question", "credit_balance": 3, "messages_per_credit": 10}
        assert say(message="x", use_credit="yes")["type"] == "error"  # only a real true counts as agreeing
        assert wallet(user) == (3, 0)
        assert say(message="my question", use_credit=True)["type"] == "done"
        assert wallet(user) == (2, 9)
        assert say(message="next")["type"] == "done"
        assert wallet(user) == (2, 8)
        set_user(user, chat_messages_left=0)
        assert say(message="more")["offer"]["credit_balance"] == 2  # asks again for the next credit


@pytest.mark.parametrize("before", [(3, 0), (3, 4)])
def test_failed_paid_chat_gives_everything_back(client, user, ai_down, wallet, set_user, run_db, before):
    async def no_quota(db):
        db.add(MonthlyUsage(user_id=user.user["id"], month=limits._current_month(), ai_queries=3))
    run_db(no_quota)
    set_user(user, credit_balance=before[0], chat_messages_left=before[1])
    with client.websocket_connect(f"/api/v1/chat/ws/s?token={user.token}") as ws:
        ws.send_text(json.dumps({"message": "hi", "use_credit": True}))
        assert ws.receive_json()["type"] == "typing"
        assert "haven't been charged" in ws.receive_json()["content"]
    assert wallet(user) == before
    assert chat(user, use_credit=True).status_code == 503
    assert wallet(user) == before


def test_simultaneous_chats_buy_only_once(user, wallet):
    use_up_free_chats(user)
    with ThreadPoolExecutor(6) as pool:
        codes = list(pool.map(lambda _: chat(user, use_credit=True).status_code, range(6)))
    assert codes == [200] * 6
    assert wallet(user) == (2, 4)


def test_document_is_charged_once(user, spent):
    template = user.get("/documents/templates").json()[0]["id"]
    user.post("/documents/generate", {"template_id": template, "form_data": {}})
    doc = user.get("/documents/").json()[0]
    assert doc["unlocked"] is False
    for _ in range(9):
        r = user.post(f"/documents/{doc['id']}/unlock")
        assert r.status_code == 200 and r.json()["unlocked"] is True
    assert spent(user, "documents") == (1, 3)


def test_unlock_without_funds_leaves_it_locked(user, run_db):
    template = user.get("/documents/templates").json()[0]["id"]
    user.post("/documents/generate", {"template_id": template, "form_data": {}})
    doc = user.get("/documents/").json()[0]["id"]
    case = user.post("/cases/", CASE).json()["id"]

    async def broke(db):
        await db.execute(update(User).where(User.id == user.user["id"]).values(credit_balance=0))
        await db.execute(update(MonthlyUsage).where(MonthlyUsage.user_id == user.user["id"]).values(documents=5, ai_queries=3))
        await db.execute(update(Case).where(Case.id == case).values(ai_analysis='{"summary": "s"}'))
    run_db(broke)
    for path in (f"/documents/{doc}/unlock", f"/cases/{case}/unlock"):
        r = user.post(path)
        assert r.status_code == 402 and r.json()["detail"]["error"] == "payment_required"
    assert user.get(f"/documents/{doc}").json()["unlocked"] is False
    assert user.get(f"/cases/{case}").json()["analysis_unlocked"] is False


def test_case_analysis_is_charged_once(user, run_db, spent):
    case = user.post("/cases/", CASE).json()["id"]

    async def analysed(db):
        await db.execute(update(Case).where(Case.id == case).values(ai_analysis='{"summary": "s"}'))
    run_db(analysed)
    assert [user.post(f"/cases/{case}/unlock").status_code for _ in range(3)] == [200] * 3
    assert spent(user, "ai_queries") == (1, 3)


def test_one_payment_buys_one_period(user, run_db, monkeypatch):
    monkeypatch.setattr(settings, "RAZORPAY_KEY_SECRET", "test-only")
    order = f"order_{user.user['id']}"
    signature = hmac.new(b"test-only", f"{order}|pay_1".encode(), hashlib.sha256).hexdigest()
    body = {"razorpay_order_id": order, "razorpay_payment_id": "pay_1", "razorpay_signature": signature}

    async def add_order(db):
        db.add(Payment(user_id=user.user["id"], razorpay_order_id=order, plan="pro", amount_paise=49900))
    run_db(add_order)
    assert user.post("/payments/verify", body).json()["plan"] == "pro"

    async def month_passes(db):
        # Drop the period end rather than age it: SQLite can't compare it with "now".
        await db.execute(update(Subscription).where(Subscription.user_id == user.user["id"]).values(current_period_end=None))
    run_db(month_passes)
    again = user.post("/payments/verify", body)
    assert again.status_code == 200 and again.json()["valid_until"] is None  # not extended


# ── Lawyers ───────────────────────────────────────────────────────────────────

def test_only_checked_lawyers_are_listed(user, run_db):
    def profile(name, **flags):
        return Lawyer(full_name=name, bar_council_number=name, specializations="[]", practice_areas="[]", city="Delhi",
                      state="Delhi", languages="[]", bio="", court_levels="[]", **flags)

    async def add(db):
        rows = [profile("checked", verified=True), profile("unchecked"), profile("hidden", verified=True, available=False)]
        db.add_all(rows)
        await db.flush()
        return [r.id for r in rows]
    ids = run_db(add)
    try:
        assert [l["full_name"] for l in user.get("/lawyers/").json()] == ["checked"]
        assert [user.get(f"/lawyers/{i}").status_code for i in ids] == [200, 404, 404]
    finally:
        async def remove(db):
            for i in ids:
                await db.delete(await db.get(Lawyer, i))
        run_db(remove)


def test_no_lawyers_means_no_invented_ones_and_no_charge(user, spent, monkeypatch):
    monkeypatch.setattr(lawyers, "lawyer_matching_node", lawyer_agent.lawyer_matching_node)
    r = user.post("/lawyers/match", {"case_description": "cheque bounce"}).json()
    assert r["matches"] == [] and "15100" in r["summary"]
    assert spent(user, "lawyer_matches") == (0, 3)
    assert "15100" in user.post("/chat/message", {"message": "intent:lawyer_matching"}).json()["response"]


def test_sample_lawyers_stay_local(client, monkeypatch):
    import asyncio
    monkeypatch.setenv("RENDER", "true")
    with pytest.raises(SystemExit, match="invented"):
        asyncio.run(seed_data.seed())


# ── Rate limits ───────────────────────────────────────────────────────────────

def test_rate_limit_counts_each_visitor(monkeypatch):
    def request(**headers):
        return SimpleNamespace(headers=headers, client=SimpleNamespace(host="10.0.0.1"))
    forged = {"cf-connecting-ip": "203.0.113.7"}
    assert client_ip(request(**forged)) == "10.0.0.1"  # nothing in front of us to vouch for it
    monkeypatch.setenv("RENDER", "true")
    assert client_ip(request(**forged)) == "203.0.113.7"
    assert client_ip(request()) == "10.0.0.1"
