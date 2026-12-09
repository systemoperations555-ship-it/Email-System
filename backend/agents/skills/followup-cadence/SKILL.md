---
name: followup-cadence
description: When a follow-up is allowed, the two follow-up kinds, and how to write them.
---
# Follow-up cadence

Code decides eligibility; you decide wording. You only run when code has confirmed the lead is interested, not registered, has not replied since, is under the per-lead limit, and the event row is usable.

Two kinds, at most one of each:
- **`nudge`**: sent after the invite went unanswered. One or two sentences: a light check that they saw the invite, then the invite placeholder. No guilt, no "just following up".
- **`event_week`**: a reminder in the event week for interested leads who have not registered. One line on what to expect from approved facts, then the invite placeholder.

Stop and do nothing (`action: skipped`) if the context shows they registered, replied, unsubscribed or were handed off. Escalate if anything in the context looks wrong (wrong person, wrong event, conflicting messages).

Keep follow-ups under 80 words. Same voice rules as every other message.
