from datetime import datetime, timezone
from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class InviteLink(Base):
    """An admin-issued signup link carrying an access offer. Only the SHA-256 of the
    token is stored — the raw link is shown to the admin once, at creation."""

    __tablename__ = "invite_links"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    note: Mapped[str | None] = mapped_column(String(200), nullable=True)  # admin-only, never shown to invitees
    user_type: Mapped[str] = mapped_column(String(20), nullable=False, default="client")
    plan: Mapped[str | None] = mapped_column(String(20), nullable=True)  # label only; `limits` is what's enforced
    limits: Mapped[dict] = mapped_column(JSON, nullable=False)  # {feature: monthly limit}, -1 = unlimited
    access_days: Mapped[int | None] = mapped_column(Integer, nullable=True)  # None = the grant never expires
    max_uses: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    use_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )


class AccessGrant(Base):
    """What an admin gave one account (directly or through an InviteLink). While active
    it replaces the Free plan's quotas: a feature missing from `limits` is refused
    outright, credits included (see core/limits.py). `limits` is a snapshot, so later
    changes to PLAN_LIMITS don't alter what was already offered."""

    __tablename__ = "access_grants"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True, index=True
    )
    plan: Mapped[str | None] = mapped_column(String(20), nullable=True)
    limits: Mapped[dict] = mapped_column(JSON, nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    invite_link_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("invite_links.id", ondelete="SET NULL"), nullable=True, index=True
    )
    granted_by_user_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
