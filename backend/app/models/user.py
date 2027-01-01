from datetime import datetime, timezone
from sqlalchemy import String, Boolean, DateTime, Integer
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


# Accounts are keyed by email. A plain username ("admin") is stored as an address on this
# reserved domain, the same trick phone sign-ups use with @phone.lawgic.local. Email
# validation rejects .local, so nobody can claim one through public registration.
USERNAME_DOMAIN = "@users.lawgic.local"

# Explorers only typed an email and phone; nobody checked they own them. Until they set a
# password the address sits in contact_email and `email` holds a placeholder here, so an
# explorer can neither take over an account nor stop the real owner from registering.
EXPLORER_DOMAIN = "@explorer.lawgic.local"


def login_to_email(login: str) -> str:
    return login if "@" in login else f"{login.lower()}{USERNAME_DOMAIN}"


def display_login(email: str) -> str:
    return email.removesuffix(USERNAME_DOMAIN)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # client | lawyer | admin | explorer (looks around; every feature asks for payment)
    user_type: Mapped[str] = mapped_column(String(20), nullable=False, default="client")
    # Unverified, and never used to find an account at sign-in.
    contact_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    contact_phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # pending | approved | rejected — legacy: "approved" is a permanent bypass of the
    # subscription-or-credit gate (see core/access.py), kept for accounts that went
    # through the old blanket-approval flow. New accounts no longer need this — they're
    # gated per-action by subscription quota or credit_balance instead.
    access_status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending")
    # Pay-per-outcome balance — one credit = one paid action (issue analysis, document
    # unlock, lawyer match, research search) once subscription quota runs out. Granted
    # by trial signup, by an admin-approved UPI purchase, or (once wired) an automated
    # Razorpay top-up.
    credit_balance: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # Chat messages already paid for with a credit (see core/access.py). They don't expire.
    chat_messages_left: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    @property
    def has_login(self) -> bool:
        """False for an explorer who can't sign back in yet."""
        return not self.email.endswith(EXPLORER_DOMAIN)
