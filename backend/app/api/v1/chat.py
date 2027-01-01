import json
import logging
import uuid
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends, Query, HTTPException
from pydantic import BaseModel
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.access import pay_for_chat, refund_chat
from app.core.limits import get_effective_limits
from app.core.security import get_current_user, get_current_user_from_token
from app.models.user import User
from app.models.message import Message
from app.agents.graph import app_graph
from app.agents.state import AgentState
from app.services.llm import AI_UNAVAILABLE

logger = logging.getLogger(__name__)
router = APIRouter()


INTENT_FEATURES = {
    "document_generation": "documents",
    "legal_research": "research",
    "lawyer_matching": "lawyer_matches",
}


async def _blocked_intents(user: User, db: AsyncSession) -> list[str]:
    if user.user_type == "admin":
        return []
    limits = await get_effective_limits(user.id, db)
    return [intent for intent, feature in INTENT_FEATURES.items() if feature not in limits]


async def _run_agents(state: AgentState) -> AgentState | None:
    """None if the AI didn't answer, in which case the message must not be charged for."""
    try:
        final_state = await app_graph.ainvoke(state)
    except Exception:
        logger.exception("chat failed")
        return None
    if final_state.get("failed"):
        logger.error("chat failed: %s", final_state.get("agent_logs"))
        return None
    return final_state


class ChatRequest(BaseModel):
    message: str
    session_id: Optional[str] = None
    use_credit: bool = False  # the user agreed to spend a credit if this message needs one


@router.websocket("/ws/{session_id}")
async def websocket_chat(
    websocket: WebSocket,
    session_id: str,
    token: str = Query(...),
    db: AsyncSession = Depends(get_db),
):
    user = None
    try:
        user = await get_current_user_from_token(token, db)
    except Exception:
        await websocket.close(code=4001)
        return

    await websocket.accept()

    try:
        while True:
            data = await websocket.receive_text()
            # Re-read per message: an admin may have deactivated the account since connecting.
            await db.refresh(user)
            if not user.is_active:
                await websocket.close(code=4001)
                return
            try:
                payload = json.loads(data)
                user_message = payload.get("message", "")
                use_credit = payload.get("use_credit") is True
            except json.JSONDecodeError:
                user_message = data
                use_credit = False

            if not user_message.strip():
                continue

            refusal = None
            try:
                charge = await pay_for_chat(user, use_credit, db)
                blocked_intents = await _blocked_intents(user, db)
            except Exception as e:
                detail = getattr(e, "detail", e)
                refusal = {"content": detail.get("message") if isinstance(detail, dict) else str(detail)}
                if isinstance(detail, dict) and detail.get("error") == "chat_credit_needed":
                    refusal["offer"] = {
                        "message": user_message,
                        "credit_balance": detail["credit_balance"],
                        "messages_per_credit": detail["messages_per_credit"],
                    }
            finally:
                # get_db only commits when the socket closes; without this the usage row
                # stays locked and this user's other requests wait on the open chat.
                await db.commit()
            if refusal is not None:
                await websocket.send_text(json.dumps({"type": "error", **refusal}))
                continue

            # Save user message
            msg = Message(
                user_id=user.id,
                session_id=session_id,
                role="user",
                content=user_message,
            )
            db.add(msg)
            await db.commit()

            # Send typing indicator
            await websocket.send_text(json.dumps({"type": "typing", "content": ""}))

            # Run through LangGraph
            initial_state: AgentState = {
                "messages": [],
                "user_query": user_message,
                "intent": "general",
                "case_context": {},
                "research_results": [],
                "generated_document": None,
                "lawyer_matches": [],
                "final_response": "",
                "confidence_score": 0.0,
                "agent_logs": [],
                "language_target": "",
                "blocked_intents": blocked_intents,
            }

            final_state = await _run_agents(initial_state)
            if final_state is None:
                await refund_chat(user, charge, db)
                await db.commit()
                await websocket.send_text(json.dumps({"type": "error", "content": AI_UNAVAILABLE}))
                continue

            try:
                response_text = final_state.get("final_response", "I'm here to help with your legal questions.")
                confidence = final_state.get("confidence_score", 0.8)
                agent_logs = final_state.get("agent_logs", [])
                intent = final_state.get("intent", "general")

                # Determine agent name from intent
                agent_names = {
                    "case_analysis": "Case Analysis Agent",
                    "document_generation": "Document Drafting Agent",
                    "legal_research": "Legal Research Agent",
                    "translation": "Translation Agent",
                    "lawyer_matching": "Lawyer Matching Agent",
                    "general": "Lawgic AI",
                }
                agent_name = agent_names.get(intent, "Lawgic AI")

                # Stream response tokens
                words = response_text.split()
                for i, word in enumerate(words):
                    chunk = word + (" " if i < len(words) - 1 else "")
                    await websocket.send_text(json.dumps({"type": "token", "content": chunk}))

                # Send done signal
                await websocket.send_text(json.dumps({
                    "type": "done",
                    "agent": agent_name,
                    "confidence_score": confidence,
                    "agent_logs": agent_logs,
                }))

                # Save assistant message
                assistant_msg = Message(
                    user_id=user.id,
                    session_id=session_id,
                    role="assistant",
                    content=response_text,
                    agent_used=agent_name,
                    confidence_score=confidence,
                )
                db.add(assistant_msg)
                await db.commit()

            except WebSocketDisconnect:
                raise
            except Exception:
                logger.exception("chat reply failed")
                await websocket.send_text(json.dumps({"type": "error", "content": "Something went wrong. Please try again."}))

    except WebSocketDisconnect:
        pass


@router.post("/message")
async def chat_message(
    request: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Non-streaming REST endpoint for chat."""
    await pay_for_chat(current_user, request.use_credit, db)
    session_id = request.session_id or str(uuid.uuid4())

    initial_state: AgentState = {
        "messages": [],
        "user_query": request.message,
        "intent": "general",
        "case_context": {},
        "research_results": [],
        "generated_document": None,
        "lawyer_matches": [],
        "final_response": "",
        "confidence_score": 0.0,
        "agent_logs": [],
        "language_target": "",
        "blocked_intents": await _blocked_intents(current_user, db),
    }

    final_state = await _run_agents(initial_state)
    if final_state is None:
        raise HTTPException(status_code=503, detail=AI_UNAVAILABLE)  # raising also undoes the charge
    response_text = final_state.get("final_response", "I'm here to help with your legal questions.")

    # Save messages
    user_msg = Message(user_id=current_user.id, session_id=session_id, role="user", content=request.message)
    db.add(user_msg)

    agent_names = {
        "case_analysis": "Case Analysis Agent",
        "document_generation": "Document Drafting Agent",
        "legal_research": "Legal Research Agent",
        "translation": "Translation Agent",
        "lawyer_matching": "Lawyer Matching Agent",
        "general": "Lawgic AI",
    }
    agent_name = agent_names.get(final_state.get("intent", "general"), "Lawgic AI")

    assistant_msg = Message(
        user_id=current_user.id,
        session_id=session_id,
        role="assistant",
        content=response_text,
        agent_used=agent_name,
        confidence_score=final_state.get("confidence_score", 0.8),
    )
    db.add(assistant_msg)
    await db.flush()

    return {
        "response": response_text,
        "session_id": session_id,
        "agent": agent_name,
        "confidence_score": final_state.get("confidence_score", 0.8),
    }


@router.get("/history/{session_id}")
async def get_chat_history(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from sqlalchemy import select
    result = await db.execute(
        select(Message)
        .where(Message.user_id == current_user.id, Message.session_id == session_id)
        .order_by(Message.created_at.asc())
    )
    messages = result.scalars().all()
    return [
        {
            "id": m.id,
            "role": m.role,
            "content": m.content,
            "agent_used": m.agent_used,
            "confidence_score": m.confidence_score,
            "created_at": m.created_at.isoformat(),
        }
        for m in messages
    ]
