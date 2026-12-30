"""Public side of admin-issued invite links: see what's on offer, then join.
The token travels in the request body, never the URL, so it stays out of access logs."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.admin import access_end, invite_status
from app.api.v1.auth import _auth_response
from app.core.database import get_db
from app.core.limiter import limiter
from app.core.security import hash_password, hash_refresh_token
from app.models.access_grant import AccessGrant, InviteLink
from app.models.user import User
from app.schemas.auth import TokenResponse
from app.schemas.invite import AcceptInviteRequest, InviteOfferResponse, InviteTokenBody

router = APIRouter()

_UNUSABLE = {
    "revoked": "This invite link has been withdrawn.",
    "used_up": "This invite link has already been used.",
    "expired": "This invite link has expired.",
}


async def _usable_invite(token: str, db: AsyncSession) -> InviteLink:
    result = await db.execute(select(InviteLink).where(InviteLink.token_hash == hash_refresh_token(token)))
    link = result.scalar_one_or_none()
    if not link:
        raise HTTPException(status_code=404, detail="This invite link isn't valid.")
    state = invite_status(link)
    if state != "active":
        raise HTTPException(status_code=status.HTTP_410_GONE, detail=_UNUSABLE[state])
    return link


@router.post("/lookup", response_model=InviteOfferResponse)
@limiter.limit("60/minute")
async def lookup_invite(request: Request, body: InviteTokenBody, db: AsyncSession = Depends(get_db)):
    link = await _usable_invite(body.token, db)
    return InviteOfferResponse(
        user_type=link.user_type, plan=link.plan, limits=link.limits,
        access_days=link.access_days, expires_at=link.expires_at,
    )


@router.post("/accept", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("20/hour")
async def accept_invite(
    request: Request, body: AcceptInviteRequest, response: Response, db: AsyncSession = Depends(get_db)
):
    link = await _usable_invite(body.token, db)
    taken = await db.execute(select(User.id).where(User.email == body.email))
    if taken.first():
        raise HTTPException(status_code=400, detail="Email already registered")

    # Conditional UPDATE, not read-check-then-write — two people opening a single-use
    # link at once must not both get in, and a revoke that lands in between must win.
    # Anything that fails below rolls this back with the rest of the transaction.
    claimed = await db.execute(
        update(InviteLink)
        .where(
            InviteLink.id == link.id,
            InviteLink.use_count < InviteLink.max_uses,
            InviteLink.revoked_at.is_(None),
            InviteLink.expires_at > datetime.now(timezone.utc),
        )
        .values(use_count=InviteLink.use_count + 1)
        .execution_options(synchronize_session=False)
    )
    if claimed.rowcount == 0:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="This invite link is no longer available.")

    # No trial credits, unlike public signup: the account gets exactly what was offered.
    user = User(
        email=body.email,
        password_hash=hash_password(body.password),
        full_name=body.full_name,
        user_type=link.user_type,
    )
    db.add(user)
    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(status_code=400, detail="Email already registered")
    db.add(AccessGrant(
        user_id=user.id, plan=link.plan, limits=link.limits, expires_at=access_end(link.access_days),
        invite_link_id=link.id, granted_by_user_id=link.created_by_user_id,
    ))
    session = await _auth_response(user, response, db)
    # get_db commits only after the response is sent; the browser uses this token at once.
    await db.commit()
    return session
