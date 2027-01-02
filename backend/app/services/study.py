"""Answers for the Law Students tab, grounded in Lawgic's own study notes.

data/law_school.json holds the notes (frontend/src/data/lawSchool.json is a copy). The
subjects follow Osmania University's 2024-25 LL.B. (3-YDC) syllabus."""
import json
import math
import re
from collections import Counter
from pathlib import Path

from app.services.law_versions import CURRENT_LAW, section_notes
from app.services.llm import get_llm_response

SCHOOL: dict = json.loads((Path(__file__).parent.parent / "data" / "law_school.json").read_text("utf-8"))
SUBJECTS: dict[str, dict] = {s["id"]: s for s in SCHOOL["subjects"]}

SYSTEM = f"""You are Lawgic's study helper for students of the three-year LL.B. (General and Honours) in India.

- Answer questions about law and legal study only. If asked anything else, say briefly that you only help with law studies.
- Use the study notes below first. You may add well-settled law, but never invent a case, year, section number or quotation. If you are not sure of one, leave it out or say it needs checking in the bare Act.
- For a concept, give the definition with its section, then the essentials, one or two cases and a simple example.
- For a practice question, give a structure the student can write from: introduction, law, cases, application, conclusion. For a problem question: issue, rule, application, conclusion.
- If asked what is important for the exam, use the past exam counts below, say which years they cover, and say that they do not predict the next paper.
- Be clear and brief, normally under 350 words. Write plain text with short paragraphs or lines starting with "- ". No Markdown symbols, headings or tables.
- Reply in the language of the question.
- This is study help. If the student describes a real dispute of their own, suggest speaking to an advocate.

{CURRENT_LAW}"""

_COMMON = set("""a an and are as at be by can do does explain discuss define distinguish between difference the of in on for
from give example how i if is it its law me my of or section act state that this to under what when which who why with write note""".split())


def _words(text: str) -> list[str]:
    """Lower-case words, with a plural "s" dropped so "torts" finds "tort"."""
    return [w[:-1] if len(w) > 3 and w.endswith("s") else w
            for w in re.findall(r"[a-z]+|\d+", text.lower()) if w not in _COMMON]


def _build_index() -> list[tuple[str, int, Counter]]:
    index = []
    for subject in SCHOOL["subjects"]:
        for number, unit in enumerate(subject["units"]):
            title = f"{subject['title']} {subject['subtitle'] or ''} {unit['title']}"
            index.append((subject["id"], number, Counter(_words(f"{title} {title} {unit['text']}"))))
        cases = " ".join(f"{c['name']} {c['point']}" for c in subject["cases"])
        index.append((subject["id"], -1, Counter(_words(cases))))
    return index


_INDEX = _build_index()
_FOUND_IN = Counter(word for _, _, words in _INDEX for word in words)


def find_notes(question: str, subject_id: str | None = None, limit: int = 4) -> list[tuple[str, int]]:
    """(subject id, unit index) of the notes closest to the question; -1 means its cases."""
    asked = set(_words(question))
    scored = []
    for sid, number, words in _INDEX:
        score = sum(math.log(1 + len(_INDEX) / _FOUND_IN[w]) * (1 + math.log(words[w])) for w in asked if w in words)
        if sid == subject_id:
            score = score * 2 + 0.1
        if score:
            scored.append((score, sid, number))
    scored.sort(key=lambda s: -s[0])
    best = scored[0][0] if scored else 0
    found = [(sid, number) for score, sid, number in scored[:limit] if score >= best * 0.6]
    if subject_id and all(sid != subject_id for sid, _ in found):  # always use the page they are reading
        found = [next((sid, n) for _, sid, n in scored if sid == subject_id), *found[:limit - 1]]
    return found


def _notes_text(found: list[tuple[str, int]]) -> str:
    parts = []
    for sid in dict.fromkeys(sid for sid, _ in found):
        subject = SUBJECTS[sid]
        lines = [f"## {subject['title']}"]
        if subject["update"]:
            lines.append(f"Current law: {subject['update']}")
        lines += [f"{subject['units'][n]['title']}: {subject['units'][n]['text']}" for s, n in found if s == sid and n >= 0]
        lines += [f"Case: {c['name']}: {c['point']}" for c in subject["cases"]]
        if past := subject["past"]:
            total = len(past["papers"])
            asked = "; ".join(f"{t['topic']} ({len(t['asked'])})" for t in past["topics"])
            lines.append(f"Past Osmania University exams read: {total}, {past['papers'][0]['when']} to "
                         f"{past['papers'][-1]['when']}. Topics and the number of those exams that asked them: {asked}")
        parts.append("\n".join(lines))
    return "\n\n".join(parts) or "(No matching notes.)"


def _sources(found: list[tuple[str, int]]) -> list[dict]:
    """What the notes came from, for links under the answer."""
    return [
        {"subject": sid, "title": SUBJECTS[sid]["title"], "unit": n + 1, "unit_title": SUBJECTS[sid]["units"][n]["title"]}
        for sid, n in found if n >= 0
    ]


async def answer(question: str, subject_id: str | None, history: list[dict]) -> tuple[str, list[dict]]:
    found = find_notes(question, subject_id)
    earlier = [h["content"] for h in history if h["role"] == "user"]
    if earlier and len(_words(question)) < 4:  # "give an example" only makes sense with what came before
        found = find_notes(f"{earlier[-1]} {question}", subject_id)
    system = f"{SYSTEM}\n\nSTUDY NOTES\n{_notes_text(found)}"
    text = await get_llm_response([*history, {"role": "user", "content": question + section_notes(question)}], system=system)
    if not (text or "").strip():
        raise RuntimeError("empty answer")
    return text.strip(), _sources(found)
