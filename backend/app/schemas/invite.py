import re
from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator, validate_email

from app.core.limits import Feature
from app.models.subscription import PLAN_LIMITS

UNLIMITED = -1
MAX_MONTHLY_LIMIT = 10_000
MIN_PASSWORD_LENGTH = 8  # same floor as public registration (schemas/auth.py)


class AccessOffer(BaseModel):
    """Either a whole plan or a hand-picked set of features with monthly limits."""
    plan: Optional[Literal["free", "pro", "firm"]] = None
    features: Optional[dict[Feature, int]] = None  # {feature: monthly limit}, -1 = unlimited
    user_type: Literal["client", "lawyer"] = "client"
    access_days: Optional[int] = Field(default=30, ge=1, le=365)  # null = no end date

    @model_validator(mode="after")
    def _check(self):
        if (self.plan is None) == (not self.features):
            raise ValueError("Choose either a plan or at least one feature")
        for feature, limit in (self.features or {}).items():
            if limit != UNLIMITED and not 1 <= limit <= MAX_MONTHLY_LIMIT:
                raise ValueError(f"{feature}: monthly limit must be 1-{MAX_MONTHLY_LIMIT}, or -1 for unlimited")
        if not self.limits():
            raise ValueError("Lawyer matching is only available to client accounts")
        return self

    def limits(self) -> dict[str, int]:
        chosen = dict(PLAN_LIMITS[self.plan] if self.plan else self.features)
        if self.user_type == "lawyer":
            chosen.pop("lawyer_matches", None)  # require_client refuses lawyers anyway
        return chosen


class CreateInviteRequest(AccessOffer):
    note: Optional[str] = Field(default=None, max_length=200)
    max_uses: int = Field(default=1, ge=1, le=500)
    expires_in_days: int = Field(default=7, ge=1, le=90)


class InviteResponse(BaseModel):
    id: int
    note: Optional[str] = None
    user_type: str
    plan: Optional[str] = None
    limits: dict[str, int]
    access_days: Optional[int] = None
    max_uses: int
    use_count: int
    expires_at: datetime
    revoked_at: Optional[datetime] = None
    created_at: datetime
    status: str  # active | used_up | expired | revoked

    model_config = ConfigDict(from_attributes=True)


class CreatedInviteResponse(InviteResponse):
    token: str  # returned once; only its hash is stored


class InviteTokenBody(BaseModel):
    token: str = Field(min_length=1, max_length=200)


class InviteOfferResponse(BaseModel):
    user_type: str
    plan: Optional[str] = None
    limits: dict[str, int]
    access_days: Optional[int] = None
    expires_at: datetime


class AcceptInviteRequest(InviteTokenBody):
    email: EmailStr
    password: str = Field(min_length=MIN_PASSWORD_LENGTH)
    full_name: str = Field(min_length=1, max_length=255)


class CreateTestUserRequest(AccessOffer):
    login: str = Field(max_length=255)  # an email address, or a plain username
    full_name: str = Field(min_length=1, max_length=255)
    password: Optional[str] = Field(default=None, min_length=MIN_PASSWORD_LENGTH)  # omitted = generated

    @field_validator("login")
    @classmethod
    def _login(cls, v: str) -> str:
        v = v.strip()
        if "@" in v:
            return validate_email(v)[1]
        v = v.lower()
        if not re.fullmatch(r"[a-z0-9][a-z0-9._-]{2,31}", v):
            raise ValueError("Username must be 3-32 letters, digits, dots, dashes or underscores")
        return v


class ManagedUserResponse(BaseModel):
    id: int
    login: str
    full_name: str
    user_type: str
    is_active: bool
    plan: Optional[str] = None
    limits: dict[str, int]
    access_expires_at: Optional[datetime] = None
    invite_link_id: Optional[int] = None
    created_at: datetime


class CreatedUserResponse(ManagedUserResponse):
    password: str  # returned once so the admin can hand it over
