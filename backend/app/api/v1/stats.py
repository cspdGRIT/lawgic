"""Public endpoint that adds one to a daily total. It takes no body and keeps nothing about
the visitor."""
from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.limiter import limiter
from app.services.stats import Event, add_count

router = APIRouter()


@router.post("/{event}", status_code=204)
@limiter.limit("60/minute")
async def count(request: Request, event: Event, db: AsyncSession = Depends(get_db)) -> None:
    await add_count(event, db)
