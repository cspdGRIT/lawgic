"""Which criminal law applies, old or new, and what an old section is called now.

The IPC, CrPC and Evidence Act were replaced on 1 July 2024. Old cases still use them, so
Lawgic keeps both versions: the current section first, the earlier one beside it.

Section numbers come from the comparison tables published by the Central Academy for Police
Training, Bhopal. frontend/src/data/sectionMap.json is a copy of data/section_map.json.
"""
import json
import re
from datetime import date, datetime
from pathlib import Path

NEW_LAWS_FROM = date(2024, 7, 1)
NEW_LAW = {"IPC": "BNS", "CrPC": "BNSS", "IEA": "BSA"}
OLD_NAME = {"IPC": "IPC", "CrPC": "CrPC", "IEA": "Evidence Act"}

SECTIONS: list[dict] = json.loads((Path(__file__).parent.parent / "data" / "section_map.json").read_text("utf-8"))
_BY_OLD = {(s["law"], s["old"].upper()): s for s in SECTIONS}

CURRENT_LAW = """CURRENT LAW (follow this over anything you remember):
- On 1 July 2024 the Bharatiya Nyaya Sanhita, 2023 (BNS) replaced the Indian Penal Code (IPC), the Bharatiya Nagarik Suraksha Sanhita, 2023 (BNSS) replaced the Code of Criminal Procedure (CrPC), and the Bharatiya Sakshya Adhiniyam, 2023 (BSA) replaced the Indian Evidence Act.
- Cite the current section first and the earlier one in brackets, e.g. "Section 103(1) BNS (earlier Section 302 IPC)". Section numbers changed, so never reuse an old number with a new Act. If you are not sure of a number, name the Act and the subject and say the number needs checking.
- Offences: the date of the incident decides. Before 1 July 2024, the IPC still applies to the offence. On or after it, the BNS applies. If the date matters and you don't know it, ask for it, or give both.
- Procedure: the CrPC continues only for investigations, trials, appeals and applications already pending on 1 July 2024. New applications, including bail, are generally made under the BNSS even if the FIR is older. High Courts have differed on this, so say an advocate should confirm it for an older FIR.
- FIR: Section 173 BNSS, at any police station, or electronically if signed within three days. If refused, write to the Superintendent of Police under Section 173(4), and then apply to the Magistrate under Section 175(3).
- Labour: the Code on Wages, 2019, Industrial Relations Code, 2020, Code on Social Security, 2020 and Occupational Safety, Health and Working Conditions Code, 2020 took effect on 21 November 2025 and replaced 29 Acts, including the Industrial Disputes, Minimum Wages, Payment of Wages, Payment of Gratuity and Maternity Benefit Acts. Use the older Acts only for earlier disputes. State rules are still being finalised in some states, including Telangana, so say local rules need checking.
- Consumer complaints, by the price paid: District Commission up to ₹50 lakh, State Commission above ₹50 lakh and up to ₹2 crore, National Commission above ₹2 crore.
- Income tax: the Income-tax Act, 2025 applies from 1 April 2026."""

_LAW_WORDS = (
    (r"I\.?\s?P\.?\s?C\b\.?|Indian Penal Code", "IPC"),
    (r"Cr\.?\s?P\.?\s?C\b\.?|Code of Criminal Procedure|Criminal Procedure Code", "CrPC"),
    (r"(?:Indian )?Evidence Act|I\.?E\.?A\b\.?", "IEA"),
)
_SECTION = r"\d{1,3}[A-Z]{0,2}(?:\s?\(\w{1,2}\))*"
_JOIN = r"\s*(?:,|/|&|\band\b|\bor\b|\bread with\b|\br/w\b)\s*"
_LIST = rf"{_SECTION}(?:{_JOIN}(?:sections?\s+)?{_SECTION})*"
# Unmistakable without the name of the Act.
_KNOWN_ALONE = {"498A": "IPC", "304B": "IPC", "354A": "IPC", "354D": "IPC", "41A": "CrPC", "65B": "IEA"}


def current_section(law: str, old: str) -> dict | None:
    """The entry for an old section, falling back from a sub-section to its section."""
    old = re.sub(r"\s", "", old).upper()
    return _BY_OLD.get((law, old)) or _BY_OLD.get((law, old.split("(")[0]))


def _mentions(text: str) -> list[tuple[str, str]]:
    found = []
    for words, law in _LAW_WORDS:
        before = rf"({_LIST})\s*(?:,\s*)?(?:of\s+)?(?:the\s+)?(?:{words})"
        after = rf"(?:{words})(?:,?\s*(?:18|19)\d\d)?\s*[,:-]?\s*(?:under\s+)?(?:sections?|sec\.?|s\.|u/s)?\s*({_LIST})"
        for pattern in (before, after):
            for match in re.finditer(pattern, text, re.I):
                found += [(law, s) for s in re.findall(_SECTION, match.group(1), re.I)]
    for section in re.findall(r"\b\d{2,3}[A-Z]\b", text, re.I):
        if section.upper() in _KNOWN_ALONE:
            found.append((_KNOWN_ALONE[section.upper()], section))
    return found


def describe(entry: dict) -> str:
    old = f"Section {entry['old']} {OLD_NAME[entry['law']]}"
    if not entry["new"]:
        return f"{old} ({entry['title']}): {entry['note']}"
    new = " and ".join(entry["new"])
    return f"{old} is now Section {new} {NEW_LAW[entry['law']]} ({entry['title']})"


def section_notes(text: str) -> str:
    """Exact new numbers for any old sections named in the text, to put in an AI prompt."""
    seen: dict[tuple, str] = {}
    for law, section in _mentions(text or ""):
        entry = current_section(law, section)
        if entry:
            seen[(entry["law"], entry["old"])] = describe(entry)
    if not seen:
        return ""
    return "\n\nOld sections mentioned, with their current numbers (from the official comparison table):\n" + "\n".join(
        f"- {line}" for line in list(seen.values())[:20]
    )


def date_note(value: str | None) -> str:
    """Which law covers an offence on this date. Empty if the date can't be read."""
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y", "%d %B %Y", "%d %b %Y", "%B %d, %Y", "%d/%m/%y", "%d-%m-%y"):
        try:
            day = datetime.strptime((value or "").strip(), fmt).date()
            break
        except ValueError:
            continue
    else:
        return ""
    shown = f"{day.day} {day:%B %Y}"
    if day < NEW_LAWS_FROM:
        return f"\n\nThe incident was on {shown}, before 1 July 2024: cite the IPC for the offences, with the BNS number in brackets."
    return f"\n\nThe incident was on {shown}, on or after 1 July 2024: cite the BNS for the offences, not the IPC."
