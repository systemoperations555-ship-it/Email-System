---
name: handoff-routing
description: How to choose the route for a classified reply and who a hand-off goes to.
---
# Hand-off routing

| Intent | Route | Hand-off to |
|---|---|---|
| `interested_send_link`, `question_about_event`, `cant_make_date`, `different_city`, `already_registered`, `not_raising_not_fit` | `reply_agent` | |
| `referral` | `human` | `reviewer` |
| `investor_or_sponsor` | `human` | investor → `investor` (Jeff); sponsor, partner or press → `sponsor_press` (Ian) |
| `pricing_or_commercial` | `human` | `sponsor_press` (Ian) |
| `unsubscribe`, `hostile`, `out_of_office` | `none` | |
| `other` | `human` | `reviewer` |

Override to `human` / `reviewer` when confidence is below 0.8, when the Event Map row status in the context is not `OK` and the lead wants to attend, or when the lead is already marked do-not-contact.
