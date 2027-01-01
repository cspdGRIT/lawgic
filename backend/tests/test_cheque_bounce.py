"""The cheque bounce kit: date rules, amounts, and the two drafts."""
import asyncio
from datetime import date
from decimal import Decimal

import pytest

from app.agents import document_agent
from app.services.cheque_bounce import (
    BUILDERS, COMPLAINT_FIELDS, NOTICE_FIELDS, build_complaint, build_notice, filing_window, format_amount,
    notice_deadline, parse_amount, payment_deadline,
)

# notice received -> last day to pay, first and last day to file
WINDOWS = [
    ("1995-09-29", "1995-10-14", "1995-10-15", "1995-11-15"),  # the dates in Saketh India v. India Securities
    ("2026-12-10", "2026-12-25", "2026-12-26", "2027-01-26"),
    ("2027-01-14", "2027-01-29", "2027-01-30", "2027-02-28"),  # a month ending in a shorter month
    ("2028-01-15", "2028-01-30", "2028-01-31", "2028-02-29"),
]
d = date.fromisoformat

FORM = {
    "sender_name": "Asha Traders", "complainant_name": "Asha Traders", "sender_address": "1 Test Road, Hyderabad",
    "complainant_address": "1 Test Road, Hyderabad", "drawer_name": "Ravi Kumar", "drawer_address": "2 Test Lane, Hyderabad",
    "debt_details": "Goods sold under invoice 12 for ₹2,50,000", "cheque_number": "000123", "cheque_date": "2026-10-05",
    "cheque_amount": "₹2,50,000/-", "bank_name": "Test Bank, Abids", "dishonour_date": "2026-11-02",
    "memo_received_date": "2026-11-03", "dishonour_reason": "Funds insufficient", "presentation_date": "2026-10-31",
    "notice_sent_date": "2026-11-20", "notice_received_date": "2026-11-24", "notice_tracking": "Speed post ET1",
    "payee_bank": "Test Bank, Ameerpet", "court_name": "Judicial Magistrate of First Class, Hyderabad",
    "drawer_contact": "ravi@example.com", "drawer_account_number": "0001",
}


@pytest.mark.parametrize("received,pay,first,last", WINDOWS)
def test_filing_window(received, pay, first, last):
    assert payment_deadline(d(received)) == d(pay)
    assert filing_window(d(received)) == (d(first), d(last))


def test_notice_deadline_leaves_out_the_first_day():
    # Information received 23 December 2006: a notice on 22 January 2007 was the 30th day.
    assert notice_deadline(d("2006-12-23")) == d("2007-01-22")


@pytest.mark.parametrize("text,amount,shown", [
    ("₹2,50,000/-", "250000", "Rs. 2,50,000/- (Rupees two lakh fifty thousand only)"),
    ("Rs. 10000000", "10000000", "Rs. 1,00,00,000/- (Rupees one crore only)"),
    ("999", "999", "Rs. 999/- (Rupees nine hundred ninety-nine only)"),
    ("1500.50", "1500.50", "Rs. 1,500.50 (Rupees one thousand five hundred and fifty paise only)"),
    ("12,34,56,789", "123456789", "Rs. 12,34,56,789/- (Rupees twelve crore thirty-four lakh fifty-six thousand seven hundred eighty-nine only)"),
])
def test_amounts(text, amount, shown):
    assert parse_amount(text) == Decimal(amount)
    assert format_amount(parse_amount(text)) == shown


@pytest.mark.parametrize("text", ["", None, "0", "two lakh", "-5", "1.234", "2.5 lakh"])
def test_amounts_that_are_not_plain_numbers(text):
    assert parse_amount(text) is None


def test_notice():
    text = build_notice(FORM, d("2026-11-10"))
    top, body = text.split("-" * 40)
    assert "Last day to send this notice: 3 December 2026." in top and "Still to fill in" not in top
    assert body.count("Rs. 2,50,000/- (Rupees two lakh fifty thousand only)") == 3
    assert "within fifteen days of receiving this notice" in body
    assert "Section 141" not in body
    assert "₹" not in text and "None" not in text


def test_late_notice_and_old_cheque_are_flagged():
    assert "The last day to send this notice was 3 December 2026" in build_notice(FORM, d("2026-12-04"))
    assert "given within thirty days" not in build_notice(FORM, d("2026-12-04"))
    on_time = build_notice(FORM, d("2026-12-03"))
    assert "Last day to send this notice: 3 December 2026" in on_time and "given within thirty days" in on_time
    assert "more than three months" in build_notice({**FORM, "cheque_date": "2026-07-01"}, d("2026-11-10"))


def test_company_cheque_names_the_people_responsible():
    form = {**FORM, "people_responsible": "Meena Rao, Director"}
    assert "Also to:\nMeena Rao, Director" in build_notice(form) and "Section 141" in build_notice(form)
    text = build_complaint(form, d("2026-12-15"))
    assert "2. Meena Rao, Director" in text and "READ WITH SECTIONS 141 AND 142" in text
    assert "\n9. Accused No. 1 is a company" in text and "\n11. No other complaint" in text


def test_complaint():
    text = build_complaint(FORM, d("2026-12-15"))
    top, body = text.split("-" * 40)
    assert "Last day to file: 10 January 2027" in top and "Still to fill in" not in top
    assert body.strip().startswith("SYNOPSIS")
    assert "Date of accrual: 10 December 2026" in body and "filed within one month" in body
    assert "Section 142(2)(a)" in body and "Test Bank, Ameerpet" in body
    assert "\n9. This Court has jurisdiction" in body and "READ WITH SECTIONS 142" not in body


def test_complaint_early_late_and_unserved():
    assert "Don't file yet. The accused has until 9 December 2026" in build_complaint(FORM, d("2026-12-09"))
    assert "Don't file yet" not in build_complaint(FORM, d("2026-12-10"))
    assert "application to condone" not in build_complaint(FORM, d("2027-01-10"))
    late = build_complaint(FORM, d("2027-01-11"))
    assert "application to condone" in late and "asks the Court to condone" in late and "filed within one month" not in late
    assert "Add the date the accused received" in build_complaint({**FORM, "notice_received_date": ""})
    assert "A complaint based on a late notice" in build_complaint({**FORM, "notice_sent_date": "2026-12-04"})


def test_cheque_not_deposited_goes_to_the_drawers_bank():
    text = build_complaint({**FORM, "deposit_method": "Presented another way"})
    assert "Section 142(2)(b)" in text and "Section 142(2)(a)" not in text


def test_blank_and_odd_forms_still_give_a_draft():
    for build in BUILDERS.values():
        text = build({})
        assert "Still to fill in" in text and "[CHEQUE NUMBER]" in text and "None" not in text
        assert build({"cheque_date": "last week", "cheque_amount": 5000, "notice_received_date": None})
    assert "notice sent date is before the memo received" in build_complaint({**FORM, "notice_sent_date": "2026-11-01"})


def test_templates_are_filled_in_without_ai(monkeypatch):
    async def no_ai(*_, **__):
        raise AssertionError("AI was called")
    monkeypatch.setattr(document_agent, "get_claude_response", no_ai)
    for template_id, fields in (("cheque_bounce_138", NOTICE_FIELDS), ("cheque_bounce_complaint", COMPLAINT_FIELDS)):
        assert document_agent.get_template(template_id)["fields"] == fields
        state = {"case_context": {"template_id": template_id, "form_data": FORM}}
        result = asyncio.run(document_agent.document_generation_node(state))
        assert "000123" in result["generated_document"] and not result.get("failed")
