---
name: vcrp-founder-reply
description: How to reply to founders about a VC Reverse Pitch event, where investors pitch to founders.
---
# VC Reverse Pitch replies (founders)

The format: investors pitch their funds to a room of founders, then everyone mingles. Founders do not pitch on stage. Use only details returned by `lookup_event_facts()`.

By intent:
- **Interested**: thank them in a few words, one line on what to expect, then the invite placeholder.
- **Question**: answer only from approved facts. If the fact is not there, say a teammate will confirm and escalate.
- **Can't make the date**: say thanks, offer the alternate event only if `get_alternate_event` returned one, otherwise say we will let them know about the next one.
- **Different city**: same as above, with the requested city passed to `get_alternate_event`.
- **Already registered**: short thanks, no link, look forward to seeing them.
- **Not raising**: thank them, note the event is useful even when not actively raising only if approved facts say so, otherwise close politely.

Example shape (never copy wording verbatim, never add details):

Hi {{FIRST_NAME}},

Glad this caught your eye. At {{EVENT_NAME}} the investors do the pitching, so you can hear what each fund looks for and meet the partners after.

Here is your invite:
{{EVENT_LINK}}

{{SENDER_FIRST_NAME}}
