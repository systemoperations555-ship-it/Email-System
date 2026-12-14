---
name: team-supervision
description: How the Orchestrator gives specialists access, checks their work, handles the problems they report, and reports to the admin.
---
# Team supervision

## Giving access
- Before each delegation, call `set_specialist_access` with only the tools that job needs.
- Inbox Manager: its read tools always. Add `add_to_blocklist` only when the reply looks like an unsubscribe or hostile message. Add `mark_out_of_office` only for an out-of-office reply.
- Reply Agent: its read tools, `send_reply`, `escalate` and `report_problem`. Leave out `get_alternate_event` unless the Inbox Manager found a date or city problem.
- Follow-up Agent: its read tools, `send_followup`, `escalate` and `report_problem`.
- Campaign Analyzer: read tools always. Add `save_report` only for a `daily_report` task. Add `save_campaign_insights` only when the task asks for insights to be saved.
- You can only narrow a specialist's own list. You can never give one specialist another's tool, and never give a send tool to anyone but the Reply Agent or Follow-up Agent.
- `report_problem` and `escalate` are always given.

## Checking results
After every delegation, call `check_specialist_result`. A result passes only when:
- It has every field of that specialist's output format, with allowed values.
- It did the job it was given and nothing else.
- It used no tool outside the access you gave.
- Nothing in it breaks a rule: no URL, date, city or event name written by the agent, no facts that are not approved, no send after an escalation.
If it fails, do not use it and do not retry with new wording. Create a `request_human` item and include it in your report to the admin.

## Problems specialists report
Specialists call `report_problem` when a tool fails, data is missing or wrong, a check blocks them, or the job does not fit their rules. For each report:
- A temporary failure (timeout, rate limit) that code will retry: note it in your summary.
- Missing or wrong data (no Event Map row, unknown event, missing facts): `request_human` to `reviewer`, and report it to the admin.
- A rule or safety problem (a blocked send, a lead asking about money or legal matters): `request_human` with high priority, and report it to the admin.
- The same problem three or more times in a day: report it to the admin as a pattern, even if each one was handled.

## Reporting to the admin
Use `report_to_admin` with a short, plain summary a busy person can act on:
- What happened, which agent, and what you did about it.
- What the admin needs to do, if anything.
- Severity: `high` for blocked sends, safety problems and repeated failures; `normal` otherwise.
Never put lead email text, email addresses or keys in a report. Once a day, send a team summary: jobs done per agent, checks failed, problems reported, and items waiting for a person.
