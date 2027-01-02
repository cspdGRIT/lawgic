"""Admin-only: test users and invite links. Mounted under /api/v1/access/admin next to
the existing access-request review endpoints; the router-level require_admin means a
new endpoint here can't be left open by accident.

Writes commit explicitly: get_db commits only after the response has gone out, which
would leave a moment where the admin sees "deactivated" but the account still works."""

import secrets
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access import require_admin
from app.core.database import get_db
from app.core.limits import is_past
from app.core.security import hash_password, hash_refresh_token, revoke_all_refresh_tokens
from app.models.access_grant import AccessGrant, InviteLink
from app.models.user import User, display_login, login_to_email
from app.schemas.invite import (
    AccessOffer,
    CreatedInviteResponse,
    CreatedUserResponse,
    CreateInviteRequest,
    CreateTestUserRequest,
    InviteResponse,
    ManagedUserResponse,
)
from app.services.stats import growth

router = APIRouter(dependencies=[Depends(require_admin)])


def invite_status(link: InviteLink) -> str:
    if link.revoked_at:
        return "revoked"
    if link.use_count >= link.max_uses:
        return "used_up"
    if is_past(link.expires_at):
        return "expired"
    return "active"


def _invite_fields(link: InviteLink) -> dict:
    fields = {name: getattr(link, name) for name in InviteResponse.model_fields if name != "status"}
    return {**fields, "status": invite_status(link)}


def _user_fields(user: User, grant: AccessGrant) -> dict:
    return dict(
        id=user.id, login=display_login(user.email), full_name=user.full_name, user_type=user.user_type,
        is_active=user.is_active, plan=grant.plan, limits=grant.limits, access_expires_at=grant.expires_at,
        invite_link_id=grant.invite_link_id, created_at=user.created_at,
    )


def access_end(access_days: int | None) -> datetime | None:
    return datetime.now(timezone.utc) + timedelta(days=access_days) if access_days else None


async def _managed_user(user_id: int, db: AsyncSession) -> tuple[User, AccessGrant]:
    """Only accounts created by an admin or an invite link are manageable here — never
    admins or ordinary self-registered customers."""
    row = (await db.execute(
        select(User, AccessGrant)
        .join(AccessGrant, AccessGrant.user_id == User.id)
        .where(User.id == user_id, User.user_type != "admin")
    )).first()
    if not row:
        raise HTTPException(status_code=404, detail="User not found")
    return row[0], row[1]


# ── Growth ─────────────────────────────────────────────────────────────────────

@router.get("/growth")
async def get_growth(days: Literal["7", "30", "90"] = "30", db: AsyncSession = Depends(get_db)):
    return await growth(int(days), db)


# ── Test users ────────────────────────────────────────────────────────────────

@router.get("/users", response_model=list[ManagedUserResponse])
async def list_managed_users(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(User, AccessGrant)
        .join(AccessGrant, AccessGrant.user_id == User.id)
        .where(User.user_type != "admin")
        .order_by(User.created_at.desc())
        .limit(500)
    )
    return [_user_fields(user, grant) for user, grant in result.all()]


@router.post("/users", response_model=CreatedUserResponse, status_code=status.HTTP_201_CREATED)
async def create_test_user(
    body: CreateTestUserRequest,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    password = body.password or secrets.token_urlsafe(12)
    user = User(
        email=login_to_email(body.login),
        password_hash=hash_password(password),
        full_name=body.full_name,
        user_type=body.user_type,
    )
    db.add(user)
    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(status_code=400, detail="That email or username is already taken")
    grant = AccessGrant(
        user_id=user.id, plan=body.plan, limits=body.limits(),
        expires_at=access_end(body.access_days), granted_by_user_id=admin.id,
    )
    db.add(grant)
    await db.commit()
    return {**_user_fields(user, grant), "password": password}


@router.put("/users/{user_id}/access", response_model=ManagedUserResponse)
async def change_user_access(
    user_id: int,
    body: AccessOffer,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    user, grant = await _managed_user(user_id, db)
    user.user_type = body.user_type
    grant.plan = body.plan
    grant.limits = body.limits()
    grant.expires_at = access_end(body.access_days)
    grant.granted_by_user_id = admin.id
    await db.commit()
    return _user_fields(user, grant)


@router.post("/users/{user_id}/deactivate", response_model=ManagedUserResponse)
async def deactivate_user(user_id: int, db: AsyncSession = Depends(get_db)):
    user, grant = await _managed_user(user_id, db)
    user.is_active = False
    await revoke_all_refresh_tokens(user.id, db)
    await db.commit()
    return _user_fields(user, grant)


@router.post("/users/{user_id}/activate", response_model=ManagedUserResponse)
async def activate_user(user_id: int, db: AsyncSession = Depends(get_db)):
    user, grant = await _managed_user(user_id, db)
    user.is_active = True
    await db.commit()
    return _user_fields(user, grant)


# ── Invite links ──────────────────────────────────────────────────────────────

@router.get("/invites", response_model=list[InviteResponse])
async def list_invites(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(InviteLink).order_by(InviteLink.created_at.desc()).limit(500))
    return [_invite_fields(link) for link in result.scalars().all()]


@router.post("/invites", response_model=CreatedInviteResponse, status_code=status.HTTP_201_CREATED)
async def create_invite(
    body: CreateInviteRequest,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    token = secrets.token_urlsafe(32)
    link = InviteLink(
        token_hash=hash_refresh_token(token),
        note=body.note,
        user_type=body.user_type,
        plan=body.plan,
        limits=body.limits(),
        access_days=body.access_days,
        max_uses=body.max_uses,
        use_count=0,
        expires_at=datetime.now(timezone.utc) + timedelta(days=body.expires_in_days),
        created_by_user_id=admin.id,
    )
    db.add(link)
    await db.commit()
    return {**_invite_fields(link), "token": token}


@router.post("/invites/{invite_id}/revoke", response_model=InviteResponse)
async def revoke_invite(invite_id: int, db: AsyncSession = Depends(get_db)):
    """Stops new signups. People who already joined keep their access — deactivate
    them individually to end it."""
    link = await db.get(InviteLink, invite_id)
    if not link:
        raise HTTPException(status_code=404, detail="Invite link not found")
    if not link.revoked_at:
        link.revoked_at = datetime.now(timezone.utc)
        await db.commit()
    return _invite_fields(link)
