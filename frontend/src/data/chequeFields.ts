// Labels and help for the two cheque bounce forms. Field names match
// backend/app/services/cheque_bounce.py.
export const DEPOSIT_OPTIONS = ['Deposited in my bank account', 'Presented another way']

export const CHEQUE_FIELDS: Record<string, { label: string; help?: string; options?: string[] }> = {
  sender_name: { label: 'Your name', help: 'The person or business the cheque was made out to.' },
  sender_address: { label: 'Your address' },
  complainant_name: { label: 'Your name', help: 'The person or business the cheque was made out to.' },
  complainant_address: { label: 'Your address' },
  drawer_name: { label: 'Who gave the cheque', help: 'For a company or firm, write its name here.' },
  drawer_address: { label: 'Their address' },
  drawer_contact: { label: 'Their email, mobile and WhatsApp', help: 'The court uses these to send the summons. You confirm them in a sworn statement.' },
  people_responsible: { label: 'Directors or partners (company or firm cheques only)', help: 'Names and addresses of those who ran the business or signed the cheque. Leave blank for a person’s own cheque.' },
  debt_details: { label: 'What the money was owed for', help: 'For example: goods supplied under invoice 12 dated 4 August 2026.' },
  cheque_number: { label: 'Cheque number' },
  cheque_date: { label: 'Date on the cheque' },
  cheque_amount: { label: 'Cheque amount (₹)', help: 'Exactly the amount on the cheque. Don’t add interest or costs: a different figure can make the notice invalid.' },
  bank_name: { label: 'Their bank and branch', help: 'The bank printed on the cheque.' },
  drawer_account_number: { label: 'Their account number', help: 'Printed on the cheque.' },
  deposit_method: { label: 'How you presented the cheque', help: 'This decides which court hears the case.', options: DEPOSIT_OPTIONS },
  payee_bank: { label: 'Your bank and branch', help: 'Where you hold the account the cheque was deposited in.' },
  presentation_date: { label: 'Date you deposited or presented it' },
  dishonour_date: { label: 'Date on the bank’s return memo' },
  memo_received_date: { label: 'Date the bank told you it bounced', help: 'The 30 days to send the notice run from this date.' },
  dishonour_reason: { label: 'Reason on the return memo', help: 'For example: Funds insufficient.' },
  notice_sent_date: { label: 'Date you sent the notice' },
  notice_tracking: { label: 'Post receipt or tracking number' },
  notice_received_date: { label: 'Date they received the notice', help: 'From the tracking record or acknowledgement.' },
  reply_details: { label: 'Their reply to the notice, if any' },
  court_name: { label: 'Court', help: 'For example: Judicial Magistrate of First Class, Hyderabad.' },
}
