"""Cheque bounce notice and complaint (Section 138, Negotiable Instruments Act, 1881).

Written from fixed wording, not by AI: a notice that demands anything but the exact cheque
amount is invalid (Kaveri Plastics v. Mahdoom Bawa, 2025 INSC 1133), and the complaint must
open with the synopsis set out in Sanjabij Tari v. Kishore S. Borcar, 2025 INSC 1158.

The date rules are repeated in frontend/src/lib/chequeDates.ts for the public calculator.
"""
import calendar
import re
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation

NOTICE_DAYS = 30
PAYMENT_DAYS = 15
CHEQUE_VALID_MONTHS = 3
DEPOSITED = "Deposited in my bank account"

NOTICE_FIELDS = [
    "sender_name", "sender_address", "drawer_name", "drawer_address", "people_responsible", "debt_details",
    "cheque_number", "cheque_date", "cheque_amount", "bank_name", "dishonour_date", "memo_received_date",
    "dishonour_reason",
]
COMPLAINT_FIELDS = [
    "court_name", "complainant_name", "complainant_address", "drawer_name", "drawer_address", "drawer_contact",
    "people_responsible", "debt_details", "cheque_number", "cheque_date", "cheque_amount", "bank_name",
    "drawer_account_number", "deposit_method", "payee_bank", "presentation_date", "dishonour_date",
    "memo_received_date", "dishonour_reason", "notice_sent_date", "notice_tracking", "notice_received_date",
    "reply_details",
]


# ---- Dates. The day something happens is not counted (Econ Antri v. Rom Industries, 2013).

def add_months(day: date, months: int) -> date:
    year, month = divmod(day.year * 12 + day.month - 1 + months, 12)
    return date(year, month + 1, min(day.day, calendar.monthrange(year, month + 1)[1]))


def notice_deadline(memo_received: date) -> date:
    return memo_received + timedelta(days=NOTICE_DAYS)


def payment_deadline(notice_received: date) -> date:
    return notice_received + timedelta(days=PAYMENT_DAYS)


def filing_window(notice_received: date) -> tuple[date, date]:
    """First and last day to file. The right to complain arises the day after the payment
    period ends, and the month is counted from that day."""
    first = payment_deadline(notice_received) + timedelta(days=1)
    return first, add_months(first, 1)


def _today() -> date:
    return datetime.now(timezone(timedelta(hours=5, minutes=30))).date()  # India; the server runs on UTC


def _date(value) -> date | None:
    try:
        return date.fromisoformat(str(value or "").strip()[:10])
    except ValueError:
        return None


def _show(day: date) -> str:
    return f"{day.day} {day:%B %Y}"


# ---- Amounts

_ONES = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen "
         "seventeen eighteen nineteen").split()
_TENS = "- - twenty thirty forty fifty sixty seventy eighty ninety".split()


def _words(n: int) -> str:
    for size, name in ((10_000_000, "crore"), (100_000, "lakh"), (1000, "thousand"), (100, "hundred")):
        if n >= size:
            rest = n % size
            return f"{_words(n // size)} {name}" + (f" {_words(rest)}" if rest else "")
    if n < 20:
        return _ONES[n]
    return _TENS[n // 10] + (f"-{_ONES[n % 10]}" if n % 10 else "")


def parse_amount(value) -> Decimal | None:
    text = re.sub(r"(?i)^\s*(?:₹|rs\.?|inr)|/-\s*$|[,\s]", "", str(value or ""))
    if not re.fullmatch(r"\d{1,13}(?:\.\d{1,2})?", text):
        return None
    try:
        amount = Decimal(text)
    except InvalidOperation:
        return None
    return amount if amount > 0 else None


def format_amount(amount: Decimal) -> str:
    rupees, paise = int(amount), int(amount * 100) % 100
    digits = str(rupees)
    head, tail = digits[:-3], digits[-3:]
    if head:
        tail = re.sub(r"(?<=\d)(?=(?:\d\d)+$)", ",", head) + "," + tail
    words = f"Rupees {_words(rupees)}" + (f" and {_words(paise)} paise" if paise else "") + " only"
    return f"Rs. {tail}{f'.{paise:02d}' if paise else '/-'} ({words})"


# ---- Drafts

class _Form:
    """Form values ready to print. A blank becomes a [PLACEHOLDER] and is listed at the top."""

    def __init__(self, data: dict):
        self.data = data
        self.blanks: list[str] = []

    def has(self, field: str) -> bool:
        return bool(str(self.data.get(field) or "").strip())

    def date(self, field: str) -> date | None:
        return _date(self.data.get(field))

    def __getitem__(self, field: str) -> str:
        if not self.has(field):
            name = field.replace("_", " ")
            if name not in self.blanks:
                self.blanks.append(name)
            return f"[{name.upper()}]"
        if field == "cheque_amount":
            amount = parse_amount(self.data[field])
            if amount:
                return format_amount(amount)
        if field.endswith("_date") and self.date(field):
            return _show(self.date(field))
        # The PDF font has no rupee sign.
        return re.sub(r"₹\s*", "Rs. ", str(self.data[field]).strip())


def _date_checks(form: _Form) -> list[str]:
    checks = []
    cheque, memo = form.date("cheque_date"), form.date("memo_received_date")
    presented = form.date("presentation_date") or form.date("dishonour_date")
    if cheque and presented and presented > add_months(cheque, CHEQUE_VALID_MONTHS):
        checks.append("The cheque seems to have been presented more than three months after its date. Banks treat "
                      "such a cheque as out of date, and Section 138 may not apply. Ask an advocate before going on.")
    order = [(name, form.date(f"{name.replace(' ', '_')}_date")) for name in
             ("cheque", "presentation", "dishonour", "memo received", "notice sent", "notice received")]
    known = [(name, day) for name, day in order if day]
    for (a, first), (b, second) in zip(known, known[1:]):
        if second < first:
            checks.append(f"The {b} date is before the {a} date. Check both.")
    if form.has("cheque_amount") and not parse_amount(form.data["cheque_amount"]):
        checks.append("The cheque amount isn't a plain number. Write it exactly as it is on the cheque.")
    sent = form.date("notice_sent_date")
    if memo and sent and sent > notice_deadline(memo):
        checks.append(f"The notice was sent after {_show(notice_deadline(memo))}, the last day allowed. A complaint "
                      "based on a late notice usually fails. If the cheque was still valid and was presented again, "
                      "a new 30 days may run from the later return. Ask an advocate.")
    return checks


def _top(title: str, checks: list[str], form: _Form) -> str:
    if form.blanks:
        checks = [*checks, "Still to fill in: " + ", ".join(form.blanks) + "."]
    lines = "\n".join(f"- {c}" for c in checks)
    return f"{title} (remove this part before use)\n{lines}\n\n{'-' * 40}\n\n"


def _parties(form: _Form) -> str:
    people = f"\n\nAlso to:\n{form['people_responsible']}" if form.has("people_responsible") else ""
    return f"{form['drawer_name']}\n{form['drawer_address']}{people}"


def build_notice(data: dict, today: date | None = None) -> str:
    form = _Form(data)
    today = today or _today()
    company = form.has("people_responsible")
    memo = form.date("memo_received_date")
    late = bool(memo and today > notice_deadline(memo))
    timing = ("[THIS NOTICE IS LATE. ASK AN ADVOCATE WHAT TO SAY HERE.]" if late else
              "This notice is given within thirty days of my receiving that information, as proviso (b) to Section 138 "
              "of the Negotiable Instruments Act, 1881 requires.")
    body = f"""LEGAL NOTICE
Under Section 138 of the Negotiable Instruments Act, 1881

By registered post with acknowledgement due / speed post

Date: [DATE OF SENDING]

From:
{form['sender_name']}
{form['sender_address']}

To:
{_parties(form)}

Subject: Demand for payment of {form['cheque_amount']}, the amount of dishonoured cheque No. {form['cheque_number']} dated {form['cheque_date']}

Sir/Madam,

1. You owe me a legally enforceable debt, which arose as follows: {form['debt_details'].rstrip('.')}.

2. To pay that debt, you issued cheque No. {form['cheque_number']} dated {form['cheque_date']} for {form['cheque_amount']}, drawn on {form['bank_name']}.

3. I presented the cheque for payment within its validity period. The bank returned it unpaid with a memo dated {form['dishonour_date']}, giving the reason: "{form['dishonour_reason']}". I received this information from the bank on {form['memo_received_date']}.

4. {timing}

5. I demand that you pay {form['cheque_amount']}, being the amount of the cheque, within fifteen days of receiving this notice.

6. If you do not pay within that time, you will have committed an offence under Section 138 of the Act. It is punishable with imprisonment of up to two years, or a fine of up to twice the cheque amount, or both. I will then file a complaint before the competent Magistrate{', against the company or firm and every person responsible for the conduct of its business under Section 141 of the Act,' if company else ''} without further notice to you.

7. This notice does not affect my other rights, including my right to recover the debt and any interest through a civil court. I have kept a copy of this notice.

Yours faithfully,



______________________
{form['sender_name']}

Enclosed: copy of the cheque and copy of the bank's return memo
"""
    checks = _date_checks(form)
    if memo:
        last = notice_deadline(memo)
        checks.insert(0, f"Last day to send this notice: {_show(last)}." if not late else
                      f"The last day to send this notice was {_show(last)}. A late notice usually can't support a "
                      "Section 138 complaint. Ask an advocate before sending it.")
    checks += [
        "Demand only the cheque amount. A different figure, even by mistake, can make the notice invalid.",
        "Send it by registered or speed post, and keep the receipt, the tracking record and a signed copy.",
        "Have an advocate check it before you send it.",
    ]
    return _top("CHECK BEFORE SENDING", checks, form) + body


def build_complaint(data: dict, today: date | None = None) -> str:
    form = _Form(data)
    today = today or _today()
    received = form.date("notice_received_date")
    first, last = filing_window(received) if received else (None, None)
    late = bool(last and today > last)
    company = form.has("people_responsible")
    deposited = str(data.get("deposit_method") or DEPOSITED) == DEPOSITED
    accrual = _show(first) if first else "[DATE THE RIGHT TO COMPLAIN AROSE]"
    people = form["people_responsible"] if company else "Not applicable"
    contact, amount = form["drawer_contact"], form["cheque_amount"]
    reply = form["reply_details"] if form.has("reply_details") else "No reply received"
    place = (f"Section 142(2)(a): the cheque was deposited for collection in the complainant's account at "
             f"{form['payee_bank']}, which is within the local limits of this Court" if deposited else
             f"Section 142(2)(b): the cheque was presented for payment otherwise than through an account, and the "
             f"drawer's account is at {form['bank_name']}, which is within the local limits of this Court")
    accused = f"1. {form['drawer_name']}\n{form['drawer_address']}" + (f"\n\n2. {people}" if company else "")
    responsible = (f"\n\n9. Accused No. 1 is a company or firm. The following were in charge of, and responsible for, "
                   f"the conduct of its business when the offence was committed, and are liable under Section 141 of "
                   f"the Act: {people}" if company else "")
    n = 10 if company else 9
    limitation = (
        f"The right to complain arose on {accrual}. The one-month period under Section 142(1)(b) of the Act "
        f"ended on {_show(last)}. A separate application explains the delay and asks the Court to condone it under "
        "the proviso to that section." if late else
        f"The right to complain arose on {accrual}. This complaint is filed within one month of that date, as "
        "Section 142(1)(b) of the Act requires.")

    body = f"""SYNOPSIS
Complaint under Section 138 of the Negotiable Instruments Act, 1881

I. Particulars of the parties
(i) Complainant: {form['complainant_name']}, {form['complainant_address']}
(ii) Accused: {form['drawer_name']}, {form['drawer_address']}
     If a company or firm, its managing director or partner, the signatory and the persons vicariously liable: {people}

II. Cheque details
(i) Cheque No.: {form['cheque_number']}
(ii) Date: {form['cheque_date']}
(iii) Amount: {amount}
(iv) Drawn on bank/branch: {form['bank_name']}
(v) Account No.: {form['drawer_account_number']}

III. Dishonour
(i) Date of presentation: {form['presentation_date']}
(ii) Date of return/dishonour memo: {form['dishonour_date']}
(iii) Branch where the cheque was dishonoured: {form['bank_name']}
(iv) Reason for dishonour: {form['dishonour_reason']}

IV. Statutory notice
(i) Date of notice: {form['notice_sent_date']}
(ii) Mode of service: Registered post / speed post [CORRECT IF DIFFERENT]
(iii) Date of dispatch and tracking No.: {form['notice_sent_date']}, {form['notice_tracking']}
(iv) Proof of delivery and date of delivery: {form['notice_received_date']}
(v) Whether served: {'Yes' if received else '[YES / NO]'}
(vi) If not, reasons: {'Not applicable' if received else '[REASONS]'}
(vii) Reply to the notice, if any: {reply}

V. Cause of action
(i) Date of accrual: {accrual}
(ii) Jurisdiction invoked under Section 142(2): {place}
(iii) Whether any other Section 138 complaint is pending between the same parties, and if so the court, date and year: [YES / NO, WITH DETAILS]

VI. Relief sought
(i) Summoning of the accused and trial under Section 138 of the Act: Yes
(ii) Whether interim compensation under Section 143A of the Act is sought: Yes

VII. Filed through: Complainant / Authorised representative


{'=' * 40}


IN THE COURT OF THE {form['court_name'].upper()}

Complaint No. ________ of ________

{form['complainant_name']}
{form['complainant_address']}
... Complainant

Versus

{accused}
... Accused

COMPLAINT UNDER SECTION 138 READ WITH {"SECTIONS 141 AND" if company else "SECTION"} 142 OF THE NEGOTIABLE INSTRUMENTS ACT, 1881, AND SECTION 223 OF THE BHARATIYA NAGARIK SURAKSHA SANHITA, 2023 (EARLIER SECTION 200, CrPC)

The complainant respectfully states:

1. The accused owes the complainant a legally enforceable debt, which arose as follows: {form['debt_details'].rstrip('.')}.

2. To pay that debt, the accused issued cheque No. {form['cheque_number']} dated {form['cheque_date']} for {amount}, drawn on {form['bank_name']}.

3. The complainant presented the cheque for payment on {form['presentation_date']}, within its validity period.

4. The bank returned the cheque unpaid with a memo dated {form['dishonour_date']}, giving the reason: "{form['dishonour_reason']}". The complainant received this information on {form['memo_received_date']}.

5. On {form['notice_sent_date']} the complainant sent the accused a written notice demanding the cheque amount ({form['notice_tracking']}).

6. The accused received the notice on {form['notice_received_date']}. {'The accused replied: ' + reply.rstrip('.') if form.has('reply_details') else 'The accused has not replied'}.

7. The accused did not pay the cheque amount within fifteen days of receiving the notice, and has therefore committed an offence under Section 138 of the Act.

8. {limitation}{responsible}

{n}. This Court has jurisdiction under {place}.

{n + 1}. No other complaint on this cheque has been filed or is pending before any court. [CORRECT IF DIFFERENT]

PRAYER

The complainant asks this Court to:

(a) take cognizance of the offence under Section 138 of the Negotiable Instruments Act, 1881, and summon, try and punish the accused according to law;

(b) direct the accused to pay interim compensation under Section 143A of the Act;

(c) award the complainant compensation out of the fine or otherwise under Section 395 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (earlier Section 357, CrPC); and

(d) pass any other order the Court finds just.

Place: ______________
Date: ______________


______________________
{form['complainant_name']}
Complainant

Through: ______________________ (Advocate)

VERIFICATION

I, {form['complainant_name']}, state that the contents of this complaint are true to my knowledge and belief, and that nothing material has been concealed.

Verified at ______________ on ______________.


______________________
Complainant


LIST OF DOCUMENTS

1. Original cheque No. {form['cheque_number']}
2. Bank's return memo dated {form['dishonour_date']}
3. Office copy of the notice dated {form['notice_sent_date']}
4. Postal receipt, and tracking record or acknowledgement
5. Reply to the notice, if any
6. Documents proving the debt, such as the agreement, invoices or bank statement
7. Complainant's evidence on affidavit under Section 145 of the Act [TO BE PREPARED]


{'=' * 40}


AFFIDAVIT OF THE ACCUSED'S CONTACT DETAILS

I, {form['complainant_name']}, of {form['complainant_address']}, solemnly affirm:

1. I am the complainant and know the facts of this case.

2. The accused can be served at: {form['drawer_address']}. E-mail, mobile and WhatsApp details: {contact}.

3. These details belong to the accused.

Affirmed at ______________ on ______________.


______________________
Deponent

[ATTESTATION BY NOTARY / OATH COMMISSIONER]
"""
    checks = _date_checks(form)
    if first and last:
        if today < first:
            checks.insert(0, f"Don't file yet. The accused has until {_show(payment_deadline(received))} to pay, and a "
                             f"complaint filed early is not valid. File from {_show(first)} to {_show(last)}.")
        elif late:
            checks.insert(0, f"The last day to file was {_show(last)}. The Court can accept a late complaint only if "
                             "you show good reason, so you also need an application to condone the delay.")
        else:
            checks.insert(0, f"Last day to file: {_show(last)}. Don't leave it to the last day.")
    elif form.has("notice_sent_date"):
        checks.insert(0, "Add the date the accused received the notice. Every later deadline depends on it. If the "
                         "notice was refused or came back unclaimed, ask an advocate which date to use.")
    checks += [
        "Have an advocate check this draft, the court and the list of documents before filing.",
        "Courts may have their own format, and filing may need extra forms.",
    ]
    return _top("CHECK BEFORE FILING", checks, form) + body


BUILDERS = {"cheque_bounce_138": build_notice, "cheque_bounce_complaint": build_complaint}
