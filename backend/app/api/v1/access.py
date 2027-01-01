from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.admin import access_end
from app.core.access import require_admin
from app.core.config import settings
from app.core.credits import CREDIT_PACKS, grant_credits
from app.core.database import get_db
from app.core.limits import FEATURE_LABELS, get_active_grant, get_effective_limits
from app.core.security import get_current_user, hash_password
from app.models.access_grant import AccessGrant
from app.models.access_request import AccessRequest
from app.models.subscription import PLAN_FIRM, PLAN_PRICE_INR, PLAN_PRO
from app.models.user import User, display_login
from app.schemas.access import (
    AccessRequestResponse,
    AccessRequestWithUser,
    AccessStatusResponse,
    PaymentInfoResponse,
    SubmitAccessRequestBody,
)
from app.schemas.invite import MIN_PASSWORD_LENGTH, AccessOffer
from app.services.upi import build_qr_data_uri, build_upi_uri

router = APIRouter()

# What an access request can be about -> how the admin sees it.
INTERESTS = {
    **{f"pack:{key}": f"{p['credits']} credit{'s' if p['credits'] > 1 else ''} (₹{p['price_rupees']})"
       for key, p in CREDIT_PACKS.items()},
    **{f"plan:{plan}": f"{plan.title()} plan (₹{PLAN_PRICE_INR[plan] // 100} a month)" for plan in (PLAN_PRO, PLAN_FIRM)},
}


# ── User-facing: check status, get payment info, submit a request ────────────────
# None of these require require_quota_or_credit — you have to be able to reach the
# purchase flow itself before you have anything to spend.

@router.get("/packs")
async def list_credit_packs():
    return CREDIT_PACKS


@router.get("/status", response_model=AccessStatusResponse)
async def get_access_status(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(AccessRequest)
        .where(AccessRequest.user_id == current_user.id)
        .order_by(AccessRequest.created_at.desc())
        .limit(1)
    )
    latest = result.scalar_one_or_none()
    is_admin = current_user.user_type == "admin"
    grant = None if is_admin else await get_active_grant(current_user.id, db)
    if current_user.user_type == "explorer":
        included = []
    else:
        included = FEATURE_LABELS if is_admin else await get_effective_limits(current_user.id, db)
    return AccessStatusResponse(
        user_type=current_user.user_type,
        access_status=current_user.access_status,
        credit_balance=current_user.credit_balance,
        chat_messages_left=current_user.chat_messages_left,
        latest_request=AccessRequestResponse.model_validate(latest) if latest else None,
        included_features=list(included),
        has_grant=grant is not None,
        grant_plan=grant.plan if grant else None,
        grant_expires_at=grant.expires_at if grant else None,
    )


@router.get("/payment-info", response_model=PaymentInfoResponse)
async def get_payment_info(
    pack: str = Query(default="starter"),
    current_user: User = Depends(get_current_user),
):
    if not settings.UPI_VPA:
        raise HTTPException(status_code=501, detail="Payment collection isn't configured yet — set UPI_VPA.")
    if pack not in CREDIT_PACKS:
        raise HTTPException(status_code=400, detail=f"Unknown pack '{pack}'. Choose one of: {list(CREDIT_PACKS)}")

    chosen = CREDIT_PACKS[pack]
    note = f"Lawgic {pack} pack user {current_user.id}"
    uri = build_upi_uri(note, chosen["price_rupees"])
    return PaymentInfoResponse(
        upi_id=settings.UPI_VPA,
        payee_name=settings.UPI_PAYEE_NAME,
        pack=pack,
        credits=chosen["credits"],
        amount_rupees=chosen["price_rupees"],
        upi_uri=uri,
        qr_data_uri=build_qr_data_uri(uri),
    )


async def _create_login(user: User, body: SubmitAccessRequestBody, db: AsyncSession) -> None:
    """An explorer who asks for access needs a way back in once it's approved, and email
    plus phone can't be it: anyone could type someone else's."""
    name, password = (body.full_name or "").strip(), body.password or ""
    if not name:
        raise HTTPException(status_code=422, detail="Enter your name")
    if len(password) < MIN_PASSWORD_LENGTH:
        raise HTTPException(status_code=422, detail=f"Choose a password of at least {MIN_PASSWORD_LENGTH} characters")
    user.full_name, user.password_hash, user.email = name, hash_password(password), user.contact_email
    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(status_code=409, detail="This email already has a login. Please sign in instead.")


@router.post("/requests", response_model=AccessRequestResponse, status_code=status.HTTP_201_CREATED)
async def submit_access_request(
    body: SubmitAccessRequestBody,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if current_user.access_status == "approved":
        raise HTTPException(status_code=400, detail="Your account already has unlimited legacy access.")
    if body.kind == "payment" and body.pack not in CREDIT_PACKS:
        raise HTTPException(status_code=400, detail=f"Unknown pack '{body.pack}'. Choose one of: {list(CREDIT_PACKS)}")
    if body.kind == "access" and body.interest is not None and body.interest not in INTERESTS:
        raise HTTPException(status_code=400, detail="Unknown plan or credit pack")

    result = await db.execute(
        select(AccessRequest).where(
            AccessRequest.user_id == current_user.id, AccessRequest.status == "pending"
        )
    )
    if result.first():
        raise HTTPException(status_code=400, detail="You already have a request pending review.")

    if not current_user.has_login:
        await _create_login(current_user, body, db)

    paid = body.kind == "payment"
    # An access request carries no credits, so approving it can't hand any out by mistake.
    chosen = CREDIT_PACKS[body.pack] if paid else {"price_rupees": 0, "credits": 0}
    req = AccessRequest(
        user_id=current_user.id,
        kind=body.kind,
        interest=None if paid else body.interest,
        amount_rupees=chosen["price_rupees"],
        credits=chosen["credits"],
        utr_reference=body.utr_reference if paid else None,
        note=body.note,
    )
    db.add(req)
    await db.commit()
    await db.refresh(req)
    return req


# ── Admin: review queue ───────────────────────────────────────────────────────────

@router.get("/admin/requests", response_model=list[AccessRequestWithUser])
async def list_access_requests(
    request_status: Optional[str] = Query(default="pending", alias="status"),
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    query = select(AccessRequest, User).join(User, AccessRequest.user_id == User.id)
    if request_status:
        query = query.where(AccessRequest.status == request_status)
    query = query.order_by(AccessRequest.created_at.desc())
    result = await db.execute(query)

    out = []
    for req, user in result.all():
        out.append(
            AccessRequestWithUser(
                **AccessRequestResponse.model_validate(req).model_dump(),
                user_email=display_login(user.email),
                user_full_name=user.full_name,
                user_phone=user.contact_phone or user.phone,
                user_type=user.user_type,
                interest_label=INTERESTS.get(req.interest),
            )
        )
    return out


async def _apply_offer(user: User, offer: AccessOffer, admin: User, db: AsyncSession) -> None:
    if user.user_type == "explorer":
        user.user_type = offer.user_type
    elif user.user_type != offer.user_type:  # approving access doesn't change who they are
        raise HTTPException(status_code=400, detail=f"This is a {user.user_type} account")
    grant = (await db.execute(select(AccessGrant).where(AccessGrant.user_id == user.id))).scalar_one_or_none()
    if grant is None:
        grant = AccessGrant(user_id=user.id)
        db.add(grant)
    grant.plan, grant.limits = offer.plan, offer.limits()
    grant.expires_at, grant.granted_by_user_id = access_end(offer.access_days), admin.id
    await db.flush()


@router.post("/admin/requests/{request_id}/approve", response_model=AccessRequestResponse)
async def approve_access_request(
    request_id: int,
    offer: Optional[AccessOffer] = None,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """A payment adds its credits. An access request needs an `offer`: what to give them."""
    result = await db.execute(select(AccessRequest).where(AccessRequest.id == request_id))
    req = result.scalar_one_or_none()
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    if req.status != "pending":
        raise HTTPException(status_code=400, detail=f"Request already {req.status}")
    if req.kind == "access" and offer is None:
        raise HTTPException(status_code=400, detail="Choose what access to give")

    # Conditional UPDATE, not read-check-then-write — two concurrent approve calls for
    # the same request (two admin tabs, a retried request) could otherwise both read
    # status=="pending" and both grant credits, double-crediting the user. Only the
    # request that actually flips pending -> approved here proceeds to grant credits.
    now = datetime.now(timezone.utc)
    update_result = await db.execute(
        update(AccessRequest)
        .where(AccessRequest.id == request_id, AccessRequest.status == "pending")
        .values(status="approved", reviewed_by_user_id=admin.id, reviewed_at=now)
    )
    if update_result.rowcount == 0:
        raise HTTPException(status_code=400, detail="Request already reviewed")

    user_result = await db.execute(select(User).where(User.id == req.user_id))
    user = user_result.scalar_one_or_none()
    if user:
        if req.kind == "access":
            await _apply_offer(user, offer, admin, db)
        else:
            if user.user_type == "explorer":
                user.user_type = "client"
            await grant_credits(user, req.credits, reason="purchase", db=db)

    await db.commit()
    await db.refresh(req)
    return req


@router.post("/admin/requests/{request_id}/reject", response_model=AccessRequestResponse)
async def reject_access_request(
    request_id: int,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(AccessRequest).where(AccessRequest.id == request_id))
    req = result.scalar_one_or_none()
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    if req.status != "pending":
        raise HTTPException(status_code=400, detail=f"Request already {req.status}")

    req.status = "rejected"
    req.reviewed_by_user_id = admin.id
    req.reviewed_at = datetime.now(timezone.utc)
    await db.flush()
    await db.refresh(req)
    return req
