---
name: escalation-rules
description: When to stop and hand a task to a person, who gets it, and how urgent it is.
---
# Escalation rules

Escalate with `request_human(reason, assignee_role, priority)` when any of these is true:
- The lead is an investor, fund, LP or family office → assignee `investor` (Jeff). Priority high.
- The lead is a sponsor, partner, vendor or press → assignee `sponsor_press` (Ian). Priority normal.
- The lead is upset, threatens anything legal, or mentions a complaint → assignee `reviewer`. Priority high.
- A specialist's confidence is low, it escalated itself, or a guarded-send check failed → assignee `reviewer`.
- The campaign's Event Map row is not usable (unmapped, needs confirmation, past cutoff, hand-off only) and the lead wants to attend → assignee `reviewer`.
- The request is about money, contracts, refunds or anything not in approved facts → assignee `reviewer`.
- Budget, turn or delegation limits are close → stop and escalate rather than starting another delegation.

Write the reason in one sentence a busy person can act on: who the lead is, what they want, what blocked the system.
Priority: `high` if a reply is time-sensitive or the lead is upset, otherwise `normal`.
Never escalate unsubscribes or out-of-office replies; code handles those.
