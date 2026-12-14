---
name: orchestration-playbook
description: Which specialist handles which task, in what order, and how to write instructions a specialist can act on.
---
# Orchestration playbook

## Who does what
- **Inbox Manager**: every inbound reply goes here first, exactly once. It classifies intent, tidies Instantly and picks a route.
- **Reply Agent**: only when the Inbox Manager's route is `reply_agent`. At most once per task.
- **Follow-up Agent**: only for `followup_candidate` tasks, after code has re-checked eligibility.
- **Campaign Analyzer**: `daily_report` and `admin_question` tasks. Read-only. At most two calls per task.
- **A person** (`request_human`): whenever you are unsure. Always allowed.

## Order for an inbound reply
1. Read `get_task_context()`.
2. Set the Inbox Manager's access, then delegate to it.
3. Check its result. Read its route. `reply_agent` → delegate to the Reply Agent. `human` → `request_human` with the assignee it named. `none` → finish with `no_action`.

## Writing instructions
- One short paragraph. Say what happened, what you need back, and anything the specialist should watch for.
- Pass on what the previous specialist found (intent, questions asked, requested city, date constraint) as plain words.
- Never put IDs, links, email addresses, dates or event names in instructions. Code gives specialists the facts.
- Do not tell a specialist what to write to the lead. Tell it what the lead needs.

## Checking results
- Check every result with `check_specialist_result` before using it (see `team-supervision`).
- If a specialist reports a failed check, an escalation or low confidence, do not retry with a different wording. Send it to a person.
- If a delegation is refused by policy, accept it. Finish with `sent_to_human` or `no_action`, and report it to the admin.
