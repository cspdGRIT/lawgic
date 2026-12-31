import logging
import re
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.credits import grant_trial_credits
from app.core.database import get_db
from app.core.limiter import limiter
from app.core.security import (
    REFRESH_COOKIE,
    create_access_token,
    create_refresh_token_record,
    get_current_user,
    hash_password,
    refresh_cookie_kwargs,
    revoke_all_refresh_tokens,
    rotate_refresh_token,
    verify_password,
)
from app.models.otp import PhoneOTP
from app.models.user import EXPLORER_DOMAIN, User
from app.schemas.auth import (
    ExploreRequest,
    LoginRequest,
    OTPRequestBody,
    OTPVerifyBody,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from app.services.sms import send_otp_sms

logger = logging.getLogger(__name__)
router = APIRouter()


class GoogleAuthRequest(BaseModel):
    token: str


def _normalize_phone(raw: str) -> str:
    """+91-prefixed E.164-ish form. Defaults bare 10-digit numbers to India (+91)
    since that's this app's market — adjust here if you expand elsewhere."""
    digits = re.sub(r"[^\d+]", "", raw)
    if not digits.startswith("+"):
        digits = f"+91{digits}" if len(digits) == 10 else f"+{digits}"
    if len(digits) < 8:
        raise HTTPException(status_code=422, detail="Enter a valid mobile number")
    return digits


# ── helpers ───────────────────────────────────────────────────────────────────

def _access_token(user_id: int) -> str:
    return create_access_token(
        data={"sub": str(user_id)},
        expires_delta=timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
    )


async def _auth_response(user: User, response: Response, db: AsyncSession) -> TokenResponse:
    access = _access_token(user.id)
    refresh_raw = await create_refresh_token_record(user.id, db)
    response.set_cookie(**refresh_cookie_kwargs(refresh_raw))
    return TokenResponse(access_token=access, user=UserResponse.model_validate(user))


# ── Register ──────────────────────────────────────────────────────────────────

@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/hour")
async def register(request: Request, body: RegisterRequest, response: Response, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.email == body.email))
    if result.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Email already registered")

    user = User(
        email=body.email,
        password_hash=hash_password(body.password),
        full_name=body.full_name,
        phone=body.phone,
        user_type=body.user_type,
    )
    db.add(user)
    await db.flush()
    await db.refresh(user)
    await grant_trial_credits(user, db)
    return await _auth_response(user, response, db)


# ── Explore ───────────────────────────────────────────────────────────────────

@router.post("/explore", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("20/hour")
async def explore(request: Request, body: ExploreRequest, response: Response, db: AsyncSession = Depends(get_db)):
    """Look around with just an email and phone. Always a new account: these details aren't
    proof of identity, so they must never open one that already exists."""
    digits = re.sub(r"\D", "", body.phone)
    if not 10 <= len(digits) <= 15:
        raise HTTPException(status_code=422, detail="Enter a valid mobile number")
    taken = await db.execute(select(User.id).where(User.email == body.email))
    if taken.first():
        raise HTTPException(status_code=409, detail="This email already has a login. Please sign in instead.")

    user = User(
        email=f"{secrets.token_hex(12)}{EXPLORER_DOMAIN}",
        password_hash=hash_password(secrets.token_urlsafe(32)),
        full_name="Explorer",
        contact_email=body.email,
        contact_phone=_normalize_phone(body.phone),
        user_type="explorer",
    )
    db.add(user)
    await db.flush()
    await db.refresh(user)
    session = await _auth_response(user, response, db)
    # get_db commits only after the response is sent; the browser uses this token at once.
    await db.commit()
    return session


# ── Login ─────────────────────────────────────────────────────────────────────

@router.post("/login", response_model=TokenResponse)
@limiter.limit("10/minute")
async def login(request: Request, body: LoginRequest, response: Response, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.email == body.email))
    user = result.scalar_one_or_none()

    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if not user.is_active:
        raise HTTPException(status_code=400, detail="Account is deactivated")

    return await _auth_response(user, response, db)


# ── Refresh ───────────────────────────────────────────────────────────────────

@router.post("/refresh", response_model=TokenResponse)
async def refresh_token(
    response: Response,
    refresh: str | None = Cookie(default=None, alias=REFRESH_COOKIE),
    db: AsyncSession = Depends(get_db),
):
    if not refresh:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="No refresh token")

    new_raw, user_id = await rotate_refresh_token(refresh, db)

    from app.models.user import User
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    access = _access_token(user.id)
    response.set_cookie(**refresh_cookie_kwargs(new_raw))
    return TokenResponse(access_token=access, user=UserResponse.model_validate(user))


# ── Logout ────────────────────────────────────────────────────────────────────

@router.post("/logout")
async def logout(
    response: Response,
    refresh: str | None = Cookie(default=None, alias=REFRESH_COOKIE),
    db: AsyncSession = Depends(get_db),
):
    if refresh:
        try:
            from app.models.token import RefreshToken
            from app.core.security import hash_refresh_token
            h = hash_refresh_token(refresh)
            result = await db.execute(select(RefreshToken).where(RefreshToken.token_hash == h))
            rec = result.scalar_one_or_none()
            if rec:
                rec.revoked = True
                await db.flush()
        except Exception:
            pass
    response.set_cookie(**refresh_cookie_kwargs("", clear=True))
    return {"success": True}


# ── Me ────────────────────────────────────────────────────────────────────────

@router.get("/me", response_model=UserResponse)
async def get_me(current_user: User = Depends(get_current_user)):
    return UserResponse.model_validate(current_user)


# ── Google OAuth ──────────────────────────────────────────────────────────────

@router.post("/google", response_model=TokenResponse)
async def google_auth(request: GoogleAuthRequest, response: Response, db: AsyncSession = Depends(get_db)):
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=501, detail="Google OAuth not configured")
    try:
        from google.auth.transport import requests as google_requests
        from google.oauth2 import id_token
        id_info = id_token.verify_oauth2_token(
            request.token, google_requests.Request(), settings.GOOGLE_CLIENT_ID
        )
    except Exception as e:
        logger.warning(f"Google ID token verification failed: {e}")
        raise HTTPException(status_code=401, detail="Invalid Google token")

    email = id_info.get("email", "")
    full_name = id_info.get("name", email.split("@")[0])

    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if not user:
        user = User(
            email=email,
            password_hash=hash_password(secrets.token_urlsafe(32)),
            full_name=full_name,
            user_type="client",
            is_active=True,
        )
        db.add(user)
        await db.flush()
        await db.refresh(user)
        await grant_trial_credits(user, db)

    return await _auth_response(user, response, db)


# ── Mobile OTP login ────────────────────────────────────────────────────────
# Passwordless: request a code, verify it, and the account is created on first
# success (same pattern as Google auth above) or logged into on repeat visits.

@router.post("/otp/request", status_code=status.HTTP_200_OK)
@limiter.limit("5/hour")
async def request_otp(request: Request, body: OTPRequestBody, db: AsyncSession = Depends(get_db)):
    phone = _normalize_phone(body.phone)
    now = datetime.now(timezone.utc)

    result = await db.execute(
        select(PhoneOTP).where(PhoneOTP.phone == phone).order_by(PhoneOTP.created_at.desc()).limit(1)
    )
    last = result.scalar_one_or_none()
    if last:
        last_created = last.created_at
        if last_created.tzinfo is None:
            last_created = last_created.replace(tzinfo=timezone.utc)
        elapsed = (now - last_created).total_seconds()
        if elapsed < settings.OTP_RESEND_COOLDOWN_SECONDS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Please wait {int(settings.OTP_RESEND_COOLDOWN_SECONDS - elapsed)}s before requesting another code",
            )

    otp = f"{secrets.randbelow(10 ** settings.OTP_LENGTH):0{settings.OTP_LENGTH}d}"
    record = PhoneOTP(
        phone=phone,
        otp_hash=hash_password(otp),
        expires_at=now + timedelta(minutes=settings.OTP_EXPIRE_MINUTES),
    )
    db.add(record)
    await db.flush()

    await send_otp_sms(phone, otp)

    return {"success": True, "expires_in": settings.OTP_EXPIRE_MINUTES * 60}


@router.post("/otp/verify", response_model=TokenResponse)
@limiter.limit("20/hour")
async def verify_otp(request: Request, body: OTPVerifyBody, response: Response, db: AsyncSession = Depends(get_db)):
    phone = _normalize_phone(body.phone)
    now = datetime.now(timezone.utc)

    result = await db.execute(
        select(PhoneOTP)
        .where(PhoneOTP.phone == phone, PhoneOTP.consumed == False)  # noqa: E712
        .order_by(PhoneOTP.created_at.desc())
        .limit(1)
    )
    record = result.scalar_one_or_none()

    if not record:
        raise HTTPException(status_code=400, detail="No pending code for this number. Request a new one.")

    expires_at = record.expires_at if record.expires_at.tzinfo else record.expires_at.replace(tzinfo=timezone.utc)
    if expires_at < now:
        raise HTTPException(status_code=400, detail="Code expired. Request a new one.")
    if record.attempts >= settings.OTP_MAX_ATTEMPTS:
        raise HTTPException(status_code=429, detail="Too many attempts. Request a new code.")

    record.attempts += 1
    if not verify_password(body.otp, record.otp_hash):
        await db.flush()
        raise HTTPException(status_code=401, detail="Incorrect code")

    record.consumed = True
    await db.flush()

    result = await db.execute(select(User).where(User.phone == phone))
    user = result.scalar_one_or_none()
    if not user:
        user = User(
            email=f"{phone.lstrip('+')}@phone.lawgic.local",
            password_hash=hash_password(secrets.token_urlsafe(32)),
            full_name=body.full_name or "Lawgic User",
            phone=phone,
            user_type="client",
            is_active=True,
        )
        db.add(user)
        await db.flush()
        await db.refresh(user)
        await grant_trial_credits(user, db)
    elif not user.is_active:
        raise HTTPException(status_code=400, detail="Account is deactivated")

    return await _auth_response(user, response, db)
