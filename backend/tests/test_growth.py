"""Visit counts keep no personal details, and the Growth numbers count the right people."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import delete, inspect, update

from app.core.database import engine
from app.models.access_request import AccessRequest
from app.models.daily_count import DailyCount
from app.models.document import Document
from app.models.message import Message
from app.models.subscription import Payment
from app.models.user import User
from app.services import stats

NUMBERS = ("signups", "explorers", "first_drafts", "came_back", "paid", "rupees")


@pytest.fixture
def growth(admin):
    def go(days=30):
        r = admin.get(f"/access/admin/growth?days={days}")
        assert r.status_code == 200, r.text
        return r.json()
    return go


@pytest.fixture
def change(growth):
    """What an action adds to the numbers, since other tests share the database."""
    before = growth()
    return lambda: {n: d for n in NUMBERS if (d := growth()[n] - before[n])}


def test_counts_add_up_even_at_the_same_moment(client, run_db, growth):
    run_db(lambda db: db.execute(delete(DailyCount)))
    with ThreadPoolExecutor(8) as pool:
        codes = list(pool.map(lambda _: client.post("/api/v1/stats/visit").status_code, range(24)))
    assert codes == [204] * 24
    client.post("/api/v1/stats/cheque-bounce")
    now = growth(7)
    assert now["visits"] == 24 and now["pages"]["cheque-bounce"] == 1 and now["pages"]["home"] == 0
    assert "visit" not in now["pages"]
    assert len(now["days"]) == 7 and now["days"][-1]["visits"] == 24
    assert now["counting_since"] == now["days"][-1]["day"] == str(stats.india_today())
    assert now["before"]["visits"] == 0


def test_earlier_days_fall_in_the_right_period(run_db, growth):
    today = stats.india_today()

    async def add(db):
        await db.execute(delete(DailyCount))
        for ago, count in ((0, 1), (6, 2), (7, 4), (13, 8), (14, 16)):
            db.add(DailyCount(day=today - timedelta(days=ago), event="visit", count=count))
    run_db(add)
    now = growth(7)
    assert (now["visits"], now["before"]["visits"]) == (3, 12)
    assert growth(30)["visits"] == 31


def test_unknown_events_and_periods_are_refused(client, admin):
    assert client.post("/api/v1/stats/anything-else").status_code == 422
    assert admin.get("/access/admin/growth?days=5000").status_code == 422


def test_only_totals_are_stored(client):
    async def columns():
        async with engine.connect() as c:
            return await c.run_sync(lambda s: {x["name"] for x in inspect(s).get_columns("daily_counts")})
    assert client.portal.call(columns) == {"day", "event", "count"}


def test_only_admins_see_growth(client, customer):
    assert client.get("/api/v1/access/admin/growth").status_code in (401, 403)
    assert customer.get("/access/admin/growth").status_code == 403


def test_customers_are_counted_and_test_accounts_are_not(change, admin, client, new_email):
    made = admin.post("/access/admin/users", {
        "login": "growthtester", "full_name": "T", "user_type": "client", "features": {"documents": 1}})
    assert made.status_code == 201, made.text
    assert change() == {}
    assert client.post("/api/v1/auth/explore", json={"email": new_email(), "phone": "9876543210"}).is_success
    assert change() == {"explorers": 1}
    assert client.post("/api/v1/auth/register", json={
        "email": new_email(), "password": "long-enough-1", "full_name": "N"}).is_success
    assert change() == {"explorers": 1, "signups": 1}


def test_drafts_returns_and_payments(run_db, customer, growth):
    before, me, now = growth(), customer.user["id"], datetime.now(timezone.utc)

    def doc(at):
        return Document(user_id=me, title="t", document_type="x", content="c", created_at=at)

    def diff():
        after = growth()
        return {n: d for n in NUMBERS if (d := after[n] - before[n])}

    async def one(db):
        db.add_all([doc(now), doc(now)])
    run_db(one)
    assert diff() == {"first_drafts": 1}  # two drafts, one person, one day

    async def later(db):
        db.add(Message(user_id=me, session_id="s", role="user", content="q", created_at=now - timedelta(days=2)))
        db.add(Payment(user_id=me, razorpay_order_id="growth-1", plan="pro", amount_paise=49900, status="paid"))
        db.add(Payment(user_id=me, razorpay_order_id="growth-2", plan="pro", amount_paise=49900, status="created"))
        db.add(AccessRequest(user_id=me, kind="payment", status="approved", amount_rupees=199))
        db.add(AccessRequest(user_id=me, kind="payment", status="pending", amount_rupees=49))
        db.add(AccessRequest(user_id=me, kind="access", status="approved", amount_rupees=0))
    run_db(later)
    assert diff() == {"first_drafts": 1, "came_back": 1, "paid": 1, "rupees": 698}

    # An older first draft belongs to the earlier period.
    async def older(db):
        db.add(doc(now - timedelta(days=40)))
    run_db(older)
    assert "first_drafts" not in diff()
    assert growth()["before"]["first_drafts"] == before["before"]["first_drafts"] + 1


def test_days_are_india_days(monkeypatch, run_db, customer, growth):
    """20:00 UTC is already the next day in India."""
    evening = datetime.combine(stats.india_today() - timedelta(days=3), datetime.min.time(), timezone.utc).replace(hour=20)
    want = str(evening.date() + timedelta(days=1))
    count = lambda: next(d["signups"] for d in growth(7)["days"] if d["day"] == want)
    before = count()
    run_db(lambda db: db.execute(update(User).where(User.id == customer.user["id"]).values(created_at=evening)))
    assert count() == before + 1
