"""Create or update the admin account from ADMIN_LOGIN / ADMIN_PASSWORD.

Runs on every start (start.sh) and does nothing while ADMIN_PASSWORD is unset. The
environment is the source of truth: change ADMIN_PASSWORD and restart to rotate it,
which also signs out existing admin sessions. Outside local development a weak
password is refused."""
import asyncio
import os
import sys

from sqlalchemy import select

from app.core.config import settings
from app.core.database import async_session, create_tables
from app.core.security import hash_password, revoke_all_refresh_tokens, verify_password
from app.models.user import User, login_to_email

MIN_PRODUCTION_LENGTH = 14


def is_local() -> bool:
    # Render sets RENDER on every service, so a deploy that forgot ENVIRONMENT=production
    # still gets the strict rule.
    return settings.ENVIRONMENT == "development" and not os.environ.get("RENDER")


def password_problem(password: str, login: str, local: bool) -> str | None:
    if local:
        return None if len(password) >= 8 else "must be at least 8 characters"
    if len(password) < MIN_PRODUCTION_LENGTH:
        return f"must be at least {MIN_PRODUCTION_LENGTH} characters outside local development"
    if len(set(password)) < 8:
        return "repeats too few characters"
    lowered = password.lower()
    if any(word in lowered for word in ("password", "admin", "lawgic", login.split("@")[0].lower())):
        return "must not contain the login, 'admin', 'password' or 'lawgic'"
    return None


async def seed_admin(login: str, password: str, local: bool) -> str:
    problem = password_problem(password, login, local)
    if problem:
        raise ValueError(f"ADMIN_PASSWORD {problem}")

    async with async_session() as db:
        email = login_to_email(login)
        user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
        if user is None:
            db.add(User(email=email, password_hash=hash_password(password), full_name="Admin", user_type="admin"))
            outcome = "created"
        elif user.user_type != "admin":
            # Never silently hand admin rights to an account somebody else registered.
            raise ValueError(f"ADMIN_LOGIN '{login}' already belongs to a non-admin account")
        elif verify_password(password, user.password_hash):
            return "unchanged"
        else:
            user.password_hash = hash_password(password)
            await revoke_all_refresh_tokens(user.id, db)
            outcome = "password updated"
        await db.commit()
        return outcome


async def main() -> int:
    if not settings.ADMIN_PASSWORD:
        print("Admin seed: ADMIN_PASSWORD not set, skipping.")
        return 0
    await create_tables()
    try:
        outcome = await seed_admin(settings.ADMIN_LOGIN.strip(), settings.ADMIN_PASSWORD, is_local())
    except ValueError as e:
        print(f"Admin seed REFUSED: {e}", file=sys.stderr)
        return 1
    print(f"Admin seed: '{settings.ADMIN_LOGIN}' {outcome}.")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
