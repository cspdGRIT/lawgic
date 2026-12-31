"""
Plan limit enforcement.

Usage in route handlers:
    from app.core.limits import require_feature
    ...
    _: None = Depends(require_feature("ai_queries")),
"""
from datetime import datetime, timezone
from typing import Literal

from fastapi import Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.access_grant import AccessGrant
from app.models.subscription import PLAN_FREE, PLAN_LIMITS, Subscription
from app.models.usage import MonthlyUsage
from app.models.user import User

Feature = Literal["ai_queries", "cases", "documents", "research", "lawyer_matches"]

FEATURE_LABELS: dict[str, str] = {
    "ai_queries": "AI assistant and case analysis",
    "cases": "Case management",
    "documents": "Document drafting",
    "research": "Legal research",
    "lawyer_matches": "Lawyer matching",
}


def is_past(moment: datetime) -> bool:
    # SQLite (local dev) returns naive datetimes even for timezone=True columns.
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment <= datetime.now(timezone.utc)


def _current_month() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m")


async def sync_expired_subscription(sub: Subscription, db: AsyncSession) -> Subscription:
    """No recurring billing/webhook is wired yet (see payments.py — Razorpay orders
    are one-shot, current_period_end is just set to now+30d on verify) — so a
    subscription whose paid period has lapsed without a renewal has to be downgraded
    here rather than kept 'active'/paid-plan forever. Covers both an explicitly
    cancelled plan past its paid-through date and one that was simply never renewed."""
    if sub.current_period_end and sub.current_period_end < datetime.now(timezone.utc) and sub.status != "expired":
        sub.status = "expired"
        sub.plan = "free"
        await db.flush()
    return sub


async def _get_plan(user_id: int, db: AsyncSession) -> str:
    result = await db.execute(select(Subscription).where(Subscription.user_id == user_id))
    sub = result.scalar_one_or_none()
    if not sub:
        return "free"
    sub = await sync_expired_subscription(sub, db)
    return sub.plan


async def get_active_grant(user_id: int, db: AsyncSession) -> AccessGrant | None:
    # populate_existing: a long-lived chat socket must see an admin's change, not the
    # copy its session loaded earlier.
    result = await db.execute(
        select(AccessGrant).where(AccessGrant.user_id == user_id).execution_options(populate_existing=True)
    )
    grant = result.scalar_one_or_none()
    if grant is None or (grant.expires_at and is_past(grant.expires_at)):
        return None
    return grant


async def get_effective_limits(user_id: int, db: AsyncSession) -> dict[str, int]:
    """{feature: monthly limit} for this account, -1 = unlimited. A feature that is
    absent is not included at all, and can't be bought with credits either.

    An active admin grant stands in for the Free plan. A paid plan adds to it, taking
    the better limit per feature, so buying one never takes anything away."""
    plan = await _get_plan(user_id, db)
    grant = await get_active_grant(user_id, db)
    if grant is None:
        return PLAN_LIMITS[plan]
    limits = dict(grant.limits)
    if plan != PLAN_FREE:
        for feature, paid in PLAN_LIMITS[plan].items():
            granted = limits.get(feature, 0)
            limits[feature] = -1 if -1 in (paid, granted) else max(paid, granted)
    return limits


def payment_required(feature: Feature, user: User) -> HTTPException:
    if user.user_type == "explorer":
        message = f"{FEATURE_LABELS[feature]} needs paid access. Buy credits or send a request to unlock it."
    else:
        message = ("You're out of plan quota and credits for this. Subscribe for unlimited-ish access, "
                   "or buy a credit pack to keep going.")
    return HTTPException(
        status_code=status.HTTP_402_PAYMENT_REQUIRED,
        detail={
            "error": "payment_required",
            "feature": feature,
            "credit_balance": user.credit_balance,
            "message": message,
            "options": ["subscribe", "buy_credits"],
        },
    )


async def ensure_included(feature: Feature, user: User, db: AsyncSession) -> None:
    """402 for an explorer, 403 if an admin grant leaves this feature out. Consumes nothing.
    Every paid or data endpoint passes through here, which is what keeps explorers out."""
    if user.user_type == "explorer":
        raise payment_required(feature, user)
    if user.user_type == "admin" or feature in await get_effective_limits(user.id, db):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail={
            "error": "feature_not_included",
            "feature": feature,
            "message": f"{FEATURE_LABELS[feature]} isn't part of your current access.",
        },
    )


def require_included(feature: Feature):
    """For endpoints that are free on every plan but still belong to a feature an admin
    can leave out of a grant."""
    async def _check(
        current_user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> None:
        await ensure_included(feature, current_user, db)

    return _check


async def _get_or_create_usage(user_id: int, month: str, db: AsyncSession) -> MonthlyUsage:
    result = await db.execute(
        select(MonthlyUsage).where(
            MonthlyUsage.user_id == user_id,
            MonthlyUsage.month == month,
        )
    )
    usage = result.scalar_one_or_none()
    if not usage:
        usage = MonthlyUsage(user_id=user_id, month=month)
        db.add(usage)
        await db.flush()
        await db.refresh(usage)
    return usage


async def try_consume_quota(feature: Feature, user_id: int, db: AsyncSession) -> bool:
    """Non-raising version — consumes one unit of subscription quota and returns True,
    or returns False (without consuming anything) if the plan has none left. Used by
    require_quota_or_credit to fall through to credits instead of hard-failing."""
    limits = await get_effective_limits(user_id, db)
    limit = limits.get(feature, 0)

    if limit == -1:  # unlimited
        return True

    month = _current_month()
    usage = await _get_or_create_usage(user_id, month, db)
    col = getattr(MonthlyUsage, feature)

    # Conditional UPDATE, not read-check-then-write — two concurrent requests (double
    # click, two tabs) both reading `current < limit` before either writes would
    # otherwise both pass the check and overshoot the plan's monthly quota.
    result = await db.execute(
        update(MonthlyUsage)
        .where(MonthlyUsage.id == usage.id, col < limit)
        .values({feature: col + 1})
        .returning(col)
    )
    row = result.first()
    if row is None:
        return False
    setattr(usage, feature, row[0])
    await db.flush()
    return True


async def release_quota(feature: Feature, user: User, db: AsyncSession) -> None:
    """Gives back a unit already committed by check_and_increment when the AI call then
    failed. Endpoints that charge and answer in one transaction just roll back instead."""
    if user.user_type == "admin" or (await get_effective_limits(user.id, db)).get(feature) == -1:
        return  # nothing was counted
    col = getattr(MonthlyUsage, feature)
    await db.execute(
        update(MonthlyUsage)
        .where(MonthlyUsage.user_id == user.id, MonthlyUsage.month == _current_month(), col > 0)
        .values({feature: col - 1})
    )


async def check_and_increment(feature: Feature, user: User, db: AsyncSession) -> None:
    """Raising version — for endpoints with no credit fallback (kept for anything that
    should hard-stop at the plan limit rather than offer a pay-per-use alternative)."""
    if user.user_type == "admin":
        return
    await ensure_included(feature, user, db)
    user_id = user.id
    if await try_consume_quota(feature, user_id, db):
        return

    plan = await _get_plan(user_id, db)
    limit = (await get_effective_limits(user_id, db)).get(feature, 0)
    month = _current_month()
    usage = await _get_or_create_usage(user_id, month, db)
    current = getattr(usage, feature)
    raise HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail={
            "error": "plan_limit_exceeded",
            "feature": feature,
            "limit": limit,
            "used": current,
            "plan": plan,
            "upgrade_url": "/pricing",
            "message": f"You've reached your limit of {limit} {feature.replace('_', ' ')} this month. Upgrade to continue.",
        },
    )


def require_feature(feature: Feature):
    """FastAPI dependency factory. Use as: Depends(require_feature('ai_queries'))"""
    async def _check(
        current_user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> None:
        await check_and_increment(feature, current_user, db)

    return _check
