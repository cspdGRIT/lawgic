"""Old and new criminal law: the section map, the notes given to the AI, and the content."""
import json
import re
from pathlib import Path

import pytest

from app.agents import case_agent, document_agent, graph, issue_navigator, research_agent
from app.api.v1.education import COURSES
from app.services.law_versions import CURRENT_LAW, SECTIONS, current_section, date_note, section_notes

ROOT = Path(__file__).parents[2]


def test_website_copy_of_the_map_matches():
    assert json.loads((ROOT / "frontend/src/data/sectionMap.json").read_text("utf-8")) == SECTIONS


@pytest.mark.parametrize("law,old,new", [
    ("IPC", "302", ["103(1)"]), ("IPC", "376", ["64"]), ("IPC", "420", ["318(4)"]), ("IPC", "498A", ["85", "86"]),
    ("IPC", "34", ["3(5)"]), ("IPC", "120B", ["61(2)"]), ("IPC", "307", ["109"]), ("IPC", "304A", ["106(1)"]),
    ("IPC", "506", ["351(2) and 351(3)"]), ("IPC", "377", []), ("CrPC", "41A", ["35(3) to 35(6)"]),
    ("CrPC", "125", ["144"]), ("CrPC", "154(3)", ["173(4)"]), ("CrPC", "156(3)", ["175(3)"]), ("CrPC", "167(2)", ["187"]),
    ("CrPC", "313", ["351"]), ("CrPC", "437", ["480"]), ("CrPC", "438", ["482"]), ("CrPC", "439", ["483"]),
    ("CrPC", "482", ["528"]), ("IEA", "65B", ["63"]), ("IEA", "27", ["23, proviso"]), ("IEA", "106", ["109"]),
])
def test_sections(law, old, new):
    assert current_section(law, old)["new"] == new


@pytest.mark.parametrize("text,expected", [
    ("What is Section 302 IPC?", ["103(1) BNS"]),
    ("charged u/s 420, 406 and 34 of the Indian Penal Code", ["318(4) BNS", "316(2) BNS", "3(5) BNS"]),
    ("IPC 307", ["109 BNS"]), ("my wife filed a 498a case", ["85 and 86 BNS"]),
    ("notice under Section 41A Cr.P.C.", ["35(3) to 35(6) BNSS"]),
    ("Code of Criminal Procedure, 1973, Section 438", ["482 BNSS"]),
    ("certificate under 65B Evidence Act", ["63 BSA"]),
])
def test_notes_name_the_current_section(text, expected):
    notes = section_notes(text)
    for section in expected:
        assert f"Section {section}" in notes
    assert notes.count("\n- ") == len(expected)


@pytest.mark.parametrize("text", ["", "My landlord won't return ₹50,000", "Section 138 NI Act", "Section 103 BNS", "I live at 302 MG Road"])
def test_no_notes_without_an_old_section(text):
    assert section_notes(text) == ""


def test_date_decides_the_law():
    assert "cite the IPC" in date_note("2024-06-30") and "cite the BNS" in date_note("2024-07-01")
    assert "cite the IPC" in date_note("30/06/2024") and date_note("last month") == date_note(None) == ""


def test_every_ai_role_is_told_the_current_law():
    from app.services.claude import SYSTEM_PROMPT
    for prompt in (SYSTEM_PROMPT, case_agent.CASE_ANALYSIS_SYSTEM, research_agent.RESEARCH_SYSTEM,
                   document_agent.DOCUMENT_SYSTEM, issue_navigator.ISSUE_NAV_SYSTEM):
        assert CURRENT_LAW in prompt


def _capture(monkeypatch, module, reply="ok"):
    sent = []

    async def llm(messages, system=None, **_):
        sent.append(messages[0]["content"])
        return reply

    monkeypatch.setattr(module, "get_claude_response", llm)
    return sent


@pytest.mark.anyio
async def test_prompts_carry_the_notes(monkeypatch):
    sent = _capture(monkeypatch, document_agent)
    form = {"sections_charged": "420, 34 IPC", "incident_date": "2024-03-05"}
    await document_agent.document_generation_node({"case_context": {"template_id": "bail_application", "form_data": form}})
    assert "318(4) BNS" in sent[0] and "cite the IPC" in sent[0] and "480 and 483" in sent[0]
    sent = _capture(monkeypatch, research_agent)
    await research_agent.legal_research_node({"user_query": "302 IPC"})
    assert "103(1) BNS" in sent[0]
    sent = _capture(monkeypatch, graph)
    await graph.general_response_node({"user_query": "302 IPC"})
    assert "103(1) BNS" in sent[0]
    sent = _capture(monkeypatch, case_agent, "{}")
    await case_agent.case_analysis_node({"case_context": {"description": "Booked under 307 IPC"}})
    assert "109 BNS" in sent[0]


@pytest.fixture
def anyio_backend():
    return "asyncio"


def test_old_numbers_never_stand_alone():
    """Any old section in the content must sit next to the current one."""
    lessons = [l["content"] for c in COURSES for l in c["lessons"]]
    quizzes = [q["question"] for c in COURSES for q in c["quiz"]]
    templates = [t["applicable_law"] + " " + t["description"] for t in document_agent.TEMPLATES.values()]
    entries = [e["full_text"] for e in research_agent.KNOWLEDGE_BASE]
    for text in lessons + quizzes + templates + entries:
        if re.search(r"\b(IPC|CrPC)\b", text):
            assert re.search(r"\b(BNSS?|Sanhita)\b", text), text[:120]
    everything = " ".join(lessons + quizzes + entries)
    for wrong in ("₹1-10 crore", "Not yet fully implemented", "not maintainable", "100+ workers"):
        assert wrong not in everything


def test_quiz_answers():
    quiz = {q["question"]: q["options"][q["correct"]] for c in COURSES for q in c["quiz"]}
    assert quiz["Under which Section of the BNSS must police register an FIR?"] == "Section 173"
    assert quiz["Anticipatory bail is provided under which Section of the BNSS?"] == "Section 482"
    assert quiz["A consumer complaint goes directly to the National Commission when the price paid is:"] == "Above ₹2 crore"
    assert quiz["Up to what price paid can a complaint go to the DCDRC (District Consumer Commission)?"] == "₹50 lakh"
    assert quiz["Factories, mines and plantations with how many workers need government permission for retrenchment?"] == "300+"


def test_research_finds_old_and_new_numbers():
    for query in ("Section 103 BNS murder", "302 ipc"):
        assert research_agent.search_knowledge_base(query)[0]["id"] == "bns_103"
    assert research_agent.search_knowledge_base("Section 85 BNS cruelty by husband")[0]["id"] == "bns_85"
    assert research_agent.search_knowledge_base("41A notice")[0]["id"] == "bnss_35"
