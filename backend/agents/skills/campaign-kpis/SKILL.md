---
name: campaign-kpis
description: The metrics that matter for F&F cold email campaigns, how each is defined, and healthy ranges to compare against.
---
# Campaign KPIs

Definitions (always state the time window and the campaign):
- **Reply rate** = replies ÷ leads contacted.
- **Positive rate** = replies with intent `interested_send_link` or `question_about_event` ÷ all replies.
- **Links sent** = replies and follow-ups that carried an invite link.
- **Registrations** = Luma guests matched to a lead from the campaign (UTM match or email match).
- **Link-to-registration rate** = registrations ÷ links sent.
- **Review edit rate** = approved drafts a reviewer edited ÷ approved drafts.
- **Blocks by check** = guarded-send checks that failed, grouped by check (V1–V12).
- **Bounce rate** and **unsubscribe rate** = per leads contacted.
- **Cost per reply** and **cost per registration** = agent cost ÷ replies or registrations.

Rough health bands for cold outreach (flag outside them, do not treat as targets):
- Reply rate under 1% → copy or list problem. Above 5% is strong.
- Bounce rate above 3% → list quality problem; above 5% is urgent.
- Unsubscribe rate above 1% → targeting problem.
- Review edit rate above 30% → drafts need prompt or skill work.

Rules: use only numbers from `query_metric`, `get_campaign_analytics` and `get_event_registrations`. Never estimate a number. If data is missing or stale, say so. Small samples (under about 50 leads) get a warning.
