"""Visit counts, and the numbers on the admin Growth page."""
from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from typing import Literal, get_args

from sqlalchemy import func, select
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.access_request import AccessRequest
from app.models.case import Case
from app.models.daily_count import DailyCount
from app.models.document import Document
from app.models.message import Message
from app.models.subscription import Payment
from app.models.user import USERNAME_DOMAIN, User

INDIA = timezone(timedelta(hours=5, minutes=30))

# "visit" is one browser tab arriving. The rest are public pages opened in that tab, and
# cheque-dates is someone entering a date in the calculator (the date itself isn't sent).
Event = Literal["visit", "home", "cheque-bounce", "cheque-dates", "sections", "rights", "law-students", "register"]


def india_today() -> date:
    return datetime.now(INDIA).date()


def _india_day(moment: datetime) -> date:
    if moment.tzinfo is None:  # SQLite drops the timezone; everything is stored in UTC
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(INDIA).date()


def _starts(day: date) -> datetime:
    return datetime.combine(day, time(), INDIA).astimezone(timezone.utc)


async def add_count(event: Event, db: AsyncSession) -> None:
    """One statement, so visits at the same moment can't overwrite each other."""
    dialect = postgresql if db.get_bind().dialect.name == "postgresql" else sqlite
    row = dialect.insert(DailyCount).values(day=india_today(), event=event, count=1)
    await db.execute(row.on_conflict_do_update(
        index_elements=["day", "event"], set_={"count": DailyCount.count + 1}))


# Customers only: admins, and test accounts an admin made with a plain username, are left out.
_customer = (User.user_type != "admin") & ~User.email.endswith(USERNAME_DOMAIN)


async def _period(first: date, last: date, db: AsyncSession) -> dict:
    start, end = _starts(first), _starts(last + timedelta(days=1))

    def within(column):
        return (column >= start) & (column < end)

    pages = dict.fromkeys(get_args(Event), 0)
    visits_by_day: dict[date, int] = defaultdict(int)
    for row in (await db.execute(select(DailyCount).where(DailyCount.day.between(first, last)))).scalars():
        if row.event in pages:
            pages[row.event] += row.count
        if row.event == "visit":
            visits_by_day[row.day] = row.count

    signups_by_day: dict[date, int] = defaultdict(int)
    explorers = 0
    for user_type, created in await db.execute(
        select(User.user_type, User.created_at).where(_customer, within(User.created_at))
    ):
        if user_type == "explorer":
            explorers += 1
        else:
            signups_by_day[_india_day(created)] += 1

    first_document = (
        select(func.min(Document.created_at).label("at"))
        .join(User, User.id == Document.user_id).where(_customer).group_by(Document.user_id).subquery()
    )
    first_drafts = (await db.execute(
        select(func.count()).select_from(first_document).where(within(first_document.c.at)))).scalar_one()

    days_used: dict[int, set[date]] = defaultdict(set)
    for model in (Document, Case, Message):
        for user_id, created in await db.execute(
            select(model.user_id, model.created_at).join(User, User.id == model.user_id)
            .where(_customer, within(model.created_at))
        ):
            days_used[user_id].add(_india_day(created))

    paid: dict[int, float] = defaultdict(float)
    for user_id, paise in await db.execute(
        select(Payment.user_id, Payment.amount_paise).join(User, User.id == Payment.user_id)
        .where(_customer, Payment.status == "paid", within(Payment.created_at))
    ):
        paid[user_id] += paise / 100
    for user_id, rupees in await db.execute(
        select(AccessRequest.user_id, AccessRequest.amount_rupees).join(User, User.id == AccessRequest.user_id)
        .where(_customer, AccessRequest.kind == "payment", AccessRequest.status == "approved",
               within(AccessRequest.created_at))
    ):
        paid[user_id] += rupees

    return {
        "visits": pages.pop("visit"),
        "signups": sum(signups_by_day.values()),
        "explorers": explorers,
        "first_drafts": first_drafts,
        "came_back": sum(len(days) > 1 for days in days_used.values()),
        "paid": len(paid),
        "rupees": round(sum(paid.values())),
        "pages": pages,
        "days": [
            {"day": day, "visits": visits_by_day[day], "signups": signups_by_day[day]}
            for day in (first + timedelta(days=i) for i in range((last - first).days + 1))
        ],
    }


async def growth(days: int, db: AsyncSession) -> dict:
    """The last `days` days including today, and the same number of days before them."""
    last = india_today()
    first = last - timedelta(days=days - 1)
    before = await _period(first - timedelta(days=days), first - timedelta(days=1), db)
    counting_since = (await db.execute(select(func.min(DailyCount.day)))).scalar_one()
    del before["days"]
    return {**await _period(first, last, db), "before": before, "counting_since": counting_since}
