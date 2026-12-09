---
name: ooo-handling
description: How to handle out-of-office and auto-replies, including reading the return date.
---
# Out-of-office handling

- Auto-replies, holiday notices, "away until", parental leave and "no longer with the company" are `out_of_office`.
- If a return date is given, call `mark_out_of_office(until_date)` with that date in ISO form. If no date is given, do not invent one; route `none`.
- "No longer with the company" with a new contact named: intent `referral`, record the new contact in `lead_facts`, route `human`.
- Never reply to an auto-reply. Route `none`.
- If the auto-reply also contains a real human message, classify the human part instead.
