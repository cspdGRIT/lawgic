import json
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.agents.state import AgentState
from app.services.claude import get_claude_response
from app.services.llm import AI_UNAVAILABLE
from app.core.database import async_session
from app.models.lawyer import Lawyer

NO_LAWYERS = (
    "We don't have any verified advocates listed yet. You may qualify for a free lawyer through "
    "legal aid: use the Free Legal Aid Check, or call the NALSA helpline on 15100."
)

MATCHING_SYSTEM = """You are a senior legal consultant at Lawgic who matches clients with the best lawyers for their cases.

When recommending lawyers, consider:
1. Specialization alignment with case type
2. Court level expertise (district, high court, supreme court)
3. Language compatibility
4. Budget appropriateness
5. Location convenience
6. Years of experience and success rate

For each recommended lawyer, provide a clear, specific reason why they are the best match for this particular case. Be specific about why their background matches the client's needs."""


async def lawyer_matching_node(state: AgentState, db: AsyncSession = None) -> AgentState:
    """Match lawyers to case requirements using AI."""
    logs = list(state.get("agent_logs", []))
    case_ctx = state.get("case_context") or {}
    user_query = state.get("user_query", "")

    case_type = case_ctx.get("case_type", "")
    jurisdiction = case_ctx.get("jurisdiction", "")
    budget = case_ctx.get("budget_per_hour", None)
    preferred_language = case_ctx.get("preferred_language", "English")

    logs.append("lawyer_agent: Searching for matching lawyers")

    lawyers_data = []
    try:
        query = select(Lawyer).where(Lawyer.available == True).where(Lawyer.verified == True)
        if db:
            lawyers = (await db.execute(query)).scalars().all()
        else:  # the chat graph calls this node without a session
            async with async_session() as own_db:
                lawyers = (await own_db.execute(query)).scalars().all()

        for lawyer in lawyers:
            practice_areas = json.loads(lawyer.practice_areas) if lawyer.practice_areas else []
            specializations = json.loads(lawyer.specializations) if lawyer.specializations else []
            languages = json.loads(lawyer.languages) if lawyer.languages else []

            area_match = case_type.lower() in [a.lower() for a in practice_areas] if case_type else True
            budget_match = budget is None or lawyer.hourly_rate <= int(budget)

            lawyers_data.append({
                "id": lawyer.id,
                "full_name": lawyer.full_name,
                "specializations": specializations,
                "practice_areas": practice_areas,
                "city": lawyer.city,
                "state": lawyer.state,
                "years_experience": lawyer.years_experience,
                "hourly_rate": lawyer.hourly_rate,
                "consultation_fee": lawyer.consultation_fee,
                "rating": lawyer.rating,
                "review_count": lawyer.review_count,
                "languages": languages,
                "bio": lawyer.bio,
                "area_match": area_match,
                "budget_match": budget_match,
            })
    except Exception as e:
        logs.append(f"lawyer_agent: DB error - {str(e)}")

    # Never fill the gap with invented people: somebody would try to hire them.
    if not lawyers_data:
        return {**state, "lawyer_matches": [], "final_response": NO_LAWYERS, "confidence_score": 1.0, "agent_logs": logs}

    prompt = f"""I need to match a client with the best lawyers for their legal matter.

Client's Case Details:
- Case Type: {case_type or "General"}
- Jurisdiction: {jurisdiction or "India"}
- Budget (per hour): ₹{budget if budget else "Flexible"}
- Preferred Language: {preferred_language}
- Description: {user_query}

Available Lawyers:
{json.dumps(lawyers_data[:15], indent=2)}

Select the TOP 5 most suitable lawyers and explain specifically why each is a good match. Consider specialization, experience, location, language, and budget.

Respond with JSON array:
[{{"lawyer_id": <id>, "match_score": <0.0-1.0>, "match_reason": "<specific reason>", "strengths": ["strength1", "strength2"]}}]

Return ONLY the JSON array."""

    messages = [{"role": "user", "content": prompt}]
    try:
        import re
        response = await get_claude_response(messages, system=MATCHING_SYSTEM)
        json_match = re.search(r'\[.*\]', response, re.DOTALL)
        if json_match:
            matches = json.loads(json_match.group())
        else:
            matches = json.loads(response)

        # Enrich with lawyer data
        lawyer_lookup = {l["id"]: l for l in lawyers_data}
        enriched_matches = []
        for m in matches[:5]:
            lawyer = lawyer_lookup.get(m.get("lawyer_id"))
            if lawyer:
                enriched_matches.append({**lawyer, **m})

        logs.append(f"lawyer_agent: Matched {len(enriched_matches)} lawyers")

        response_text = f"**Top {len(enriched_matches)} Lawyer Matches for Your Case:**\n\n"
        for i, m in enumerate(enriched_matches, 1):
            response_text += f"**{i}. {m['full_name']}** — {m['city']}, {m['state']}\n"
            response_text += f"   Specialization: {', '.join(m.get('specializations', []))}\n"
            response_text += f"   Rating: {m['rating']}/5.0 ({m['review_count']} reviews) | ₹{m['hourly_rate']:,}/hr\n"
            response_text += f"   Why this match: {m.get('match_reason', 'Strong alignment with your case type')}\n\n"

        return {
            **state,
            "lawyer_matches": enriched_matches,
            "final_response": response_text,
            "confidence_score": 0.82,
            "agent_logs": logs,
        }
    except Exception as e:
        logs.append(f"lawyer_agent: Error - {str(e)}")
        # No made-up scores or reasons in place of a real match.
        return {**state, "lawyer_matches": [], "final_response": AI_UNAVAILABLE, "failed": True, "agent_logs": logs}
