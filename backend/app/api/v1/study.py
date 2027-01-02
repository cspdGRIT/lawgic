"""The question-and-answer bot on the Law Students tab. Reading the notes needs no account
or request; a question costs the same as a message in the AI Assistant."""
import logging
import uuid
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access import pay_for_chat, refund_chat
from app.core.database import get_db
from app.core.limiter import limiter
from app.core.security import get_current_user
from app.models.message import Message
from app.models.user import User
from app.services import study
from app.services.llm import AI_UNAVAILABLE

logger = logging.getLogger(__name__)
router = APIRouter()


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=6000)


class Question(BaseModel):
    question: str = Field(min_length=3, max_length=1000)
    subject: Optional[str] = None
    history: list[Turn] = Field(default=[], max_length=6)
    use_credit: bool = False  # the student agreed to spend a credit if this question needs one

    @field_validator("question")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if len(value.strip()) < 3:
            raise ValueError("Please type a question")
        return value.strip()

    @field_validator("subject")
    @classmethod
    def _known(cls, value: Optional[str]) -> Optional[str]:
        if value is not None and value not in study.SUBJECTS:
            raise ValueError("Unknown subject")
        return value


@router.post("/ask")
@limiter.limit("20/minute")
async def ask(
    request: Request,
    body: Question,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    charge = await pay_for_chat(user, body.use_credit, db)
    await db.commit()  # don't hold the usage row locked while the AI writes
    try:
        text, sources = await study.answer(body.question, body.subject, [t.model_dump() for t in body.history])
    except Exception:
        logger.exception("study answer failed")
        await refund_chat(user, charge, db)
        await db.commit()
        raise HTTPException(status_code=503, detail=AI_UNAVAILABLE)
    session = f"study-{uuid.uuid4()}"
    db.add(Message(user_id=user.id, session_id=session, role="user", content=body.question))
    db.add(Message(user_id=user.id, session_id=session, role="assistant", content=text, agent_used="Study Helper"))
    await db.commit()
    return {"answer": text, "sources": sources}
