"""Dual access model for the four paid actions (issue analysis, document unlock,
lawyer match, research search): subscription quota first, then pay-per-outcome
credits, in that order — so a paying subscriber never sees a credit paywall while
they still have quota, and someone without a subscription can still pay per use.
Applied per-endpoint (not router-wide) since only these four are paid; everything
else (browsing, case creation, education) stays free.

Chat works the same way, except that a credit buys several messages and is only spent
when the user has agreed to it (pay_for_chat)."""

from typing import Literal

from fastapi import Depends, HTTPException, status
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.credits import CHAT_MESSAGES_PER_CREDIT, spend_credit
from app.core.database import get_db
from app.core.limits import Feature, ensure_included, payment_required, release_quota, try_consume_quota
from app.core.security import get_current_user
from app.models.credit_transaction import CreditTransaction
from app.models.user import User


async def try_pay(user: User, feature: Feature, db: AsyncSession) -> bool:
    """Non-raising core of the dual access model — admin/legacy bypass, then
    subscription quota, then credits. Used both by the hard-gate dependency below and
    by preview-then-pay endpoints (cases.py, documents.py) that need a bool, not an
    exception, since they still owe the caller a free teaser either way.

    The one thing it does raise is 403 for a feature an admin grant leaves out: that
    isn't a payment problem, and credits must not buy around it."""
    if user.user_type == "admin":
        return True
    await ensure_included(feature, user, db)
    if user.access_status == "approved":  # legacy blanket-approval bypass
        return True
    if await try_consume_quota(feature, user.id, db):
        return True
    return await spend_credit(user, feature, db)


def require_quota_or_credit(feature: Feature):
    """FastAPI dependency factory. Use as: Depends(require_quota_or_credit("documents"))"""

    async def _check(
        current_user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> User:
        if await try_pay(current_user, feature, db):
            return current_user

        raise payment_required(feature, current_user)

    return _check


ChatCharge = Literal["free", "quota", "message", "credit"]


async def _take_paid_message(user: User, db: AsyncSession) -> bool:
    result = await db.execute(
        update(User)
        .where(User.id == user.id, User.chat_messages_left > 0)
        .values(chat_messages_left=User.chat_messages_left - 1)
        .execution_options(synchronize_session=False)
    )
    return result.rowcount == 1


async def _move_credit(user: User, credits: int, messages: int, reason: str, condition, db: AsyncSession) -> bool:
    """Swaps a credit for chat messages or back, in one conditional UPDATE, so two tabs
    can't both do it."""
    result = await db.execute(
        update(User)
        .where(User.id == user.id, condition)
        .values(credit_balance=User.credit_balance + credits, chat_messages_left=User.chat_messages_left + messages)
        .returning(User.credit_balance)
        .execution_options(synchronize_session=False)
    )
    row = result.first()
    if row is None:
        return False
    db.add(CreditTransaction(user_id=user.id, delta=credits, reason=reason, feature="chat", balance_after=row[0]))
    return True


async def pay_for_chat(user: User, use_credit: bool, db: AsyncSession) -> ChatCharge:
    """Charges for one chat message: monthly quota, then messages already bought, then a
    credit if the user agreed to spend one. Raises 402 with an offer otherwise. Returns
    what was used, for refund_chat."""
    if user.user_type == "admin":
        return "free"
    await ensure_included("ai_queries", user, db)
    charge: ChatCharge | None = None
    if await try_consume_quota("ai_queries", user.id, db):
        charge = "quota"
    elif await _take_paid_message(user, db):
        charge = "message"
    elif use_credit:
        can_buy = (User.credit_balance > 0) & (User.chat_messages_left == 0)
        if await _move_credit(user, -1, CHAT_MESSAGES_PER_CREDIT - 1, "spend", can_buy, db):
            charge = "credit"
        elif await _take_paid_message(user, db):  # another tab has just bought some
            charge = "message"
    await db.flush()
    await db.refresh(user)
    if charge:
        return charge

    if user.credit_balance:
        message = (f"You've used this month's questions. 1 credit gives you {CHAT_MESSAGES_PER_CREDIT} more "
                   f"messages, and you have {user.credit_balance}.")
    else:
        message = ("You've used this month's questions and have no credits left. "
                   f"1 credit gives you {CHAT_MESSAGES_PER_CREDIT} more messages.")
    raise HTTPException(
        status_code=status.HTTP_402_PAYMENT_REQUIRED,
        detail={
            "error": "chat_credit_needed",
            "message": message,
            "credit_balance": user.credit_balance,
            "messages_per_credit": CHAT_MESSAGES_PER_CREDIT,
        },
    )


async def refund_chat(user: User, charge: ChatCharge, db: AsyncSession) -> None:
    """Undoes a committed pay_for_chat after the AI failed to answer."""
    if charge == "quota":
        await release_quota("ai_queries", user, db)
    elif charge in ("message", "credit"):
        unused = CHAT_MESSAGES_PER_CREDIT - 1
        if charge == "credit" and await _move_credit(
            user, 1, -unused, "refund", User.chat_messages_left >= unused, db
        ):
            return
        await db.execute(
            update(User).where(User.id == user.id)
            .values(chat_messages_left=User.chat_messages_left + 1)
            .execution_options(synchronize_session=False)
        )


async def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.user_type != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")
    return current_user


async def require_client(current_user: User = Depends(get_current_user)) -> User:
    """Rejects lawyer accounts before any payment dependency runs, so a lawyer hitting
    a client-only endpoint (issue triage, lawyer matching) never gets charged for the
    request that's about to be refused."""
    if current_user.user_type == "lawyer":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This feature is for clients seeking representation.")
    return current_user
