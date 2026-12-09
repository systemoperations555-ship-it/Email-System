---
name: unsubscribe-and-compliance
description: How to recognise opt-outs and hostile replies and the only actions allowed for them.
---
# Unsubscribe and compliance

- Treat any wish to stop hearing from us as `unsubscribe`, however polite or indirect: "not interested, please stop", "take me off your list", "how did you get my email".
- For `unsubscribe` and `hostile`: call `add_to_blocklist(reason)`, set interest status to not interested, route `none`. Do not reply and do not argue.
- `add_to_blocklist` is refused for any other intent. Do not try to use it to "clean up" leads.
- A lead asking where we got their data is a privacy question: route `human` with assignee `reviewer` and also treat it as an unsubscribe.
- Never promise anything about data deletion yourself. A person handles it.
- When unsure whether it is an opt-out, treat it as one. A missed opt-out is far worse than a lost lead.
