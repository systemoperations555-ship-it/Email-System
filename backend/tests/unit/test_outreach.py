"""Email Outreach routes (app/api/outreach.py): Inbox, Follow-ups, Sequences & A/B, Deliverability.

Instantly is faked; any real HTTP call is blocked."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.api import outreach as o
from app.connectors import ConnectorError, instantly
from app.settings import get_settings

SECRET = "sk-test-not-a-real-key"
NOW = datetime.now(UTC)


def iso(days_ago: float) -> str:
    return (NOW - timedelta(days=days_ago)).isoformat().replace("+00:00", "Z")


def email(
    i: str, thread: str, days_ago: float, text: str, *, ue: int = 2, subject: str = "Re: hi", **kw: Any
) -> dict:
    return {
        "id": i,
        "thread_id": thread,
        "ue_type": ue,
        "timestamp_email": iso(days_ago),
        "subject": subject,
        "body": {"text": text},
        "lead": f"{thread}@acme.com",
        "from_address_email": f"{thread}@acme.com",
        "from_address_json": [{"address": f"{thread}@acme.com", "name": kw.pop("name", "")}],
        "campaign_id": "c1",
        "eaccount": "me@send.com",
        "step": "0_1_0",
        "is_unread": kw.pop("unread", 0),
    }


QUOTED = (
    "Sounds interesting, send me more info.\n\nOn Mon, Dec 1, 2026 at 9:00 AM John <j@x.com>\nwrote:\n> old"
)
RECEIVED = [
    email("r1", "t1", 1, QUOTED, name="Dana Lee", unread=1),
    email("r2", "t2", 2, "I am out of the office until Monday.", subject="Automatic reply: hi"),
    email("r3", "t3", 3, "Can we book a call next week?"),
    email("r4", "t1", 5, "Earlier message in the same thread"),
    email("r5", "t4", 4, "STOP"),
    email("r6", "t5", 60, "I'm on leave", subject="Out of Office"),
]
MANUAL = [email("m1", "t3", 2.5, "Sure, here is my calendar.", ue=3)]


@pytest.fixture
def fake(monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    """Fake Instantly: pages of received and manual emails, a thread search, campaigns and mark-read."""
    state: dict[str, Any] = {"received": list(RECEIVED), "manual": list(MANUAL), "calls": [], "fail": None}

    async def email_page(params: dict[str, Any], retries: int = 2) -> Any:
        state["calls"].append({**params, "retries": retries})
        if state["fail"]:
            raise ConnectorError(state["fail"])
        if str(params.get("search", "")).startswith("thread:"):
            tid = params["search"].split(":", 1)[1]
            rows = [e for e in state["received"] + state["manual"] if e["thread_id"] == tid]
            rows.append(email("s1", tid, 9, "Hi {{firstName}}, our pitch.", ue=1, subject="hi"))
            return {"items": rows}
        rows = sorted(state[params["email_type"]], key=lambda e: e["timestamp_email"], reverse=True)
        start = int(params.get("starting_after") or 0)
        nxt = str(start + 2) if start + 2 < len(rows) else None
        return {
            "items": rows[start : start + 2],
            "next_starting_after": nxt,
        }  # two a page, to exercise paging

    async def list_campaigns(**_: Any) -> Any:
        return {"items": [{"id": "c1", "name": "lookalike 1"}]}

    async def get_email(i: str) -> Any:
        return next((e for e in state["received"] + state["manual"] if e["id"] == i), {})

    async def mark_thread_read(tid: str) -> Any:
        state["calls"].append({"read": tid})
        return {}

    monkeypatch.setattr(instantly, "email_page", email_page)
    monkeypatch.setattr(instantly, "list_campaigns", list_campaigns)
    monkeypatch.setattr(instantly, "get_email", get_email)
    monkeypatch.setattr(instantly, "mark_thread_read", mark_thread_read)
    blocked = httpx.MockTransport(lambda _r: httpx.Response(503, text="blocked in tests"))
    real = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: real(**{**kw, "transport": blocked}))
    o.forget()
    monkeypatch.setattr(o, "_names", (0.0, {}))
    return state


def _client(monkeypatch: pytest.MonkeyPatch, *, key: bool = True, send: bool = False) -> TestClient:
    monkeypatch.setenv("INSTANTLY_API_KEY", SECRET)
    monkeypatch.setenv("OUTBOUND_SEND_ENABLED", "true" if send else "false")
    get_settings.cache_clear()
    if not key:  # the real backend/.env may hold a key: hide it from this module
        monkeypatch.setattr(
            o, "get_settings", lambda: SimpleNamespace(INSTANTLY_API_KEY=None, OUTBOUND_SEND_ENABLED=False)
        )
    from app.api.main import create_app

    return TestClient(create_app())


# ---------------------------------------------------------------- text and sorting


def test_to_text_drops_quotes_and_reads_html() -> None:
    assert (
        o.to_text({"text": "Yes please\n\nOn Tue, Nov 3, 2026 at 11:54 AM Lisa <l@x.com>\nwrote:\n> pitch"})
        == "Yes please"
    )
    assert o.to_text({"text": "", "html": "<style>p{}</style><p>Hi &amp; bye</p><br>ok"}) == "Hi & bye\n\nok"
    assert o.to_text({"text": "Fine\n-----Original Message-----\nFrom: me"}) == "Fine"
    assert o.to_text(None) == "" and o.preview("a  b\n c") == "a b c"
    assert o.preview("x" * 400).endswith("…") and len(o.preview("x" * 400)) == o.PREVIEW


@pytest.mark.parametrize(
    ("subject", "text", "want"),
    [
        ("Automatic reply: hi", "I am out of the office until Monday.", "out_of_office"),
        ("Re: hi", "I'm no longer with Acme. Please contact Bo.", "wrong_person"),
        ("Re: hi", "I don\u2019t work there anymore", "wrong_person"),
        ("Re: hi", "This email is no longer monitored.", "wrong_person"),
        ("Re: hi", "STOP", "not_interested"),
        ("Re: hi", "Please remove", "not_interested"),
        ("Re: hi", "Not interested, thanks.", "not_interested"),
        ("Request received", "We have received your request and will get back to you shortly.", "auto_reply"),
        ("Re: hi", "Can we book a call next week?", "meeting_requested"),
        ("Re: hi", "Happy to jump on a quick call.", "meeting_requested"),
        ("Re: hi", "Please call us at 800-555-1234 for an appt on delivery.", "other"),
        ("Re: hi", "Our marketing teams handle this.", "other"),
        ("Re: hi", "Sure, send me more info", "interested"),
        ("Re: hi", "Do you have a website?", "question"),
        ("Re: hi", "We are mainly in Canada at the moment.", "other"),
    ],
)
def test_classify(subject: str, text: str, want: str) -> None:
    assert o.classify(subject, text) == want


def test_hook_skips_the_greeting() -> None:
    assert (
        o.hook_of("Hi {{firstName}},\n\nSaw your store traffic dip.\nMore") == "Saw your store traffic dip."
    )
    assert o.hook_of("") == ""


# ---------------------------------------------------------------- conversations and saving


def test_build_threads_groups_and_marks_answered() -> None:
    received = [o.compact(e) for e in RECEIVED]
    manual = [o.compact(e) for e in MANUAL]
    out = o.build_threads(received, manual, {"c1": "lookalike 1"})
    assert [t["received_at"] for t in out] == sorted((t["received_at"] for t in out), reverse=True)
    rows = {t["id"]: t for t in out}
    t1 = rows["t1"]
    assert t1["email_id"] == "r1" and t1["replies"] == 2 and t1["unread"] is True
    assert t1["name"] == "Dana Lee" and t1["campaign"] == "lookalike 1" and t1["category"] == "interested"
    assert "wrote:" not in t1["preview"] and t1["answered"] is False
    assert rows["t3"]["answered"] is True  # we replied after their message
    assert rows["t2"]["category"] == "out_of_office"


async def test_sync_reads_only_new_pages(fake: dict[str, Any]) -> None:
    first = await o.synced("received")
    assert [e["id"] for e in first] == ["r1", "r2", "r3", "r5", "r4", "r6"]
    assert len(fake["calls"]) == 3  # 6 emails, 2 a page
    fake["calls"].clear()
    assert await o.synced("received") == first and fake["calls"] == []  # within MIN_SYNC_S: no call
    fake["received"].append(email("r7", "t6", 0.1, "Yes, keen"))
    second = await o.synced("received", force=True)
    assert second[0]["id"] == "r7" and len(second) == 7
    assert len(fake["calls"]) == 1  # the first page held an email seen before: stop there


async def test_new_reply_alert_makes_every_instance_read_again(fake: dict[str, Any]) -> None:
    await o.synced("received")
    fake["calls"].clear()
    await o.mark_stale()
    await o.synced("received")
    assert len(fake["calls"]) == 1


# ---------------------------------------------------------------- routes


def test_inbox_needs_instantly(monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]) -> None:
    r = _client(monkeypatch, key=False).get("/api/outreach/inbox")
    assert r.status_code == 409 and "Integrations" in r.json()["detail"]


def test_inbox_lists_every_conversation(monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]) -> None:
    c = _client(monkeypatch)
    r = c.get("/api/outreach/inbox")
    body = r.json()
    assert body["received"] == 6
    ids = [t["id"] for t in body["threads"]]
    assert ids[0] == "t1" and set(ids) == {"t1", "t2", "t3", "t4", "t5"}
    by = {t["id"]: t for t in body["threads"]}
    assert by["t2"]["category"] == "out_of_office" and by["t4"]["category"] == "not_interested"
    # Each row carries its newest reply in full (up to ROW_TEXT), so the Inbox shows it the moment it opens.
    assert all(t["text"] and len(t["text"]) <= o.ROW_TEXT for t in body["threads"])
    assert all(t["preview"].rstrip("…") in " ".join(t["text"].split()) for t in body["threads"])
    assert SECRET not in r.text


def test_inbox_reports_instantly_errors(monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]) -> None:
    fake["fail"] = "Instantly is busy (too many requests this minute). Try again in a minute."
    r = _client(monkeypatch).get("/api/outreach/inbox")
    assert r.status_code == 502 and "busy" in r.json()["detail"]  # nothing saved yet to show instead


def test_a_busy_instantly_shows_the_saved_inbox_at_once(
    monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]
) -> None:
    c = _client(monkeypatch)
    first = c.get("/api/outreach/inbox").json()
    fake["fail"] = "Instantly is busy (too many requests this minute). Try again in a minute."
    fake["calls"].clear()
    o.forget()
    monkeypatch.setattr(o, "_names", (0.0, {}))  # a new server instance
    r = c.get("/api/outreach/inbox?refresh=true")
    assert r.status_code == 200
    assert [t["id"] for t in r.json()["threads"]] == [t["id"] for t in first["threads"]]
    assert {t["campaign"] for t in r.json()["threads"]} == {t["campaign"] for t in first["threads"]}
    # Answered from the saved copy without waiting out Instantly's per-minute limit.
    assert fake["calls"] and all(call["retries"] == 0 for call in fake["calls"])
    # ...and the next reads within MIN_SYNC_S don't ask Instantly again.
    fake["calls"].clear()
    o.forget()
    assert c.get("/api/outreach/inbox").status_code == 200
    assert fake["calls"] == []


def test_team_labels_are_shared_and_validated(monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]) -> None:
    c = _client(monkeypatch)
    assert c.put("/api/outreach/inbox/state/t2", json={"category": "interested"}).status_code == 200
    assert c.put("/api/outreach/inbox/state/t4", json={"archived": True}).status_code == 200
    assert c.put("/api/outreach/inbox/state/t1", json={"done": True}).status_code == 200
    assert c.put("/api/outreach/inbox/state/t1", json={"category": "bogus"}).status_code == 422
    assert c.put("/api/outreach/inbox/state/bad%20id!", json={}).status_code == 422
    by = {t["id"]: t for t in c.get("/api/outreach/inbox").json()["threads"]}
    assert by["t2"]["category"] == "interested" and by["t2"]["auto_category"] == "out_of_office"
    assert by["t2"]["category_set"] and by["t4"]["archived"] is True and by["t1"]["done"] is True
    c.put("/api/outreach/inbox/state/t2", json={"category": ""})
    by = {t["id"]: t for t in c.get("/api/outreach/inbox").json()["threads"]}
    assert by["t2"]["category"] == "out_of_office" and not by["t2"]["category_set"]


def test_thread_is_read_once_then_saved(monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]) -> None:
    c = _client(monkeypatch)
    c.get("/api/outreach/inbox")
    fake["calls"].clear()
    msgs = c.get("/api/outreach/inbox/thread/t1").json()
    assert [m["direction"] for m in msgs] == ["out", "in", "in"]  # oldest first: our pitch, then both replies
    assert msgs[-1]["text"].startswith("Sounds interesting") and "wrote:" not in msgs[-1]["text"]
    assert len(fake["calls"]) == 1
    assert c.get("/api/outreach/inbox/thread/t1").json() == msgs and len(fake["calls"]) == 1
    assert c.get("/api/outreach/inbox/thread/bad id").status_code == 422


def test_opening_a_conversation_uses_the_inbox_list_in_memory(
    monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]
) -> None:
    c = _client(monkeypatch)
    c.get("/api/outreach/inbox")
    msgs = c.get("/api/outreach/inbox/thread/t1").json()
    reads: list[str] = []
    real_get = o.SNAPSHOTS.get

    async def counted(doc_id: str) -> Any:
        reads.append(doc_id)
        return await real_get(doc_id)

    monkeypatch.setattr(o.SNAPSHOTS, "get", counted)
    fake["calls"].clear()
    assert c.get("/api/outreach/inbox/thread/t1").json() == msgs
    assert reads == [] and fake["calls"] == []  # no saved-email read, no Instantly call
    # A newer reply in the list means the saved conversation is out of date: it is fetched again.
    fake["received"].append(email("r9", "t1", 0.01, "One more thing"))
    c.get("/api/outreach/inbox?refresh=true")
    fake["calls"].clear()
    assert c.get("/api/outreach/inbox/thread/t1").json()[-1]["text"].startswith("One more thing")
    assert len(fake["calls"]) == 1


def test_thread_falls_back_to_saved_replies_when_instantly_is_busy(
    monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]
) -> None:
    c = _client(monkeypatch)
    c.get("/api/outreach/inbox")
    fake["fail"] = "Instantly is busy"
    assert [m["direction"] for m in c.get("/api/outreach/inbox/thread/t3").json()] == ["in", "reply"]
    assert c.get("/api/outreach/inbox/thread/nothing-here").status_code == 502


def test_mark_read(monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]) -> None:
    c = _client(monkeypatch)
    assert c.get("/api/outreach/inbox").json()["threads"][0]["unread"] is True
    assert c.post("/api/outreach/inbox/thread/t1/read").json() == {"ok": True}
    assert {"read": "t1"} in fake["calls"]
    assert c.get("/api/outreach/inbox").json()["threads"][0]["unread"] is False


def test_a_lead_email_in_the_manual_list_is_not_our_reply() -> None:
    received = [o.compact(e) for e in RECEIVED]
    # Instantly's "manual" list also holds the lead's emails (ue_type 2): they must not count as answers.
    manual = [o.compact(e) for e in [*MANUAL, email("x1", "t1", 0.5, "lead again", ue=2)]]
    rows = {t["id"]: t for t in o.build_threads(received, manual, {})}
    assert rows["t1"]["answered"] is False and rows["t1"]["our_reply_at"] is None
    assert rows["t3"]["answered"] is True


def test_answered_in_instantly_counts_as_read() -> None:
    received = [o.compact(e) for e in [email("r9", "t9", 2, "Call me?", unread=1)]]
    manual = [o.compact(email("m9", "t9", 1, "Sure, calling.", ue=3))]  # sent from Instantly's Unibox
    row = o.build_threads(received, manual, {})[0]
    assert row["answered"] is True and row["unread"] is False


def test_read_marks_made_in_instantly_reach_the_inbox(
    monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]
) -> None:
    c = _client(monkeypatch)
    rows = {t["id"]: t for t in c.get("/api/outreach/inbox").json()["threads"]}
    assert rows["t1"]["unread"] is True and rows["t2"]["unread"] is False
    monkeypatch.setattr(o, "UNREAD_SYNC_S", 0.0)
    fake["received"] = [
        {**e, "is_unread": 0 if e["id"] == "r1" else 1 if e["id"] == "r2" else e["is_unread"]}
        for e in fake["received"]
    ]  # opened t1 in Instantly, marked t2 unread there
    o.forget()
    rows = {t["id"]: t for t in c.get("/api/outreach/inbox").json()["threads"]}
    assert rows["t1"]["unread"] is False and rows["t2"]["unread"] is True
    assert any(call.get("is_unread") == "true" for call in fake["calls"])


def test_mark_unread_marks_the_leads_newest_email(
    monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]
) -> None:
    marked: list[tuple[str, bool]] = []

    async def set_email_unread(i: str, unread: bool) -> Any:
        marked.append((i, unread))
        return {}

    monkeypatch.setattr(instantly, "set_email_unread", set_email_unread)
    c = _client(monkeypatch)
    c.post("/api/outreach/inbox/thread/t1/read")
    assert c.post("/api/outreach/inbox/thread/t1/unread").json() == {"ok": True}
    assert marked == [("r1", True)]  # r1 is the newer of t1's two emails
    t1 = next(t for t in c.get("/api/outreach/inbox").json()["threads"] if t["id"] == "t1")
    assert t1["unread"] is True
    assert c.post("/api/outreach/inbox/thread/nothing-here/unread").status_code == 404


def test_reply_is_refused_and_never_queued_while_sending_is_off(
    monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]
) -> None:
    c = _client(monkeypatch, send=False)
    r = c.post("/api/outreach/inbox/reply", json={"email_id": "r1", "body": "Here you go."})
    assert r.status_code == 409 and "Sending is switched off" in r.json()["detail"]
    assert c.get("/api/approvals").json() == []  # nothing waits in the Approval Center
    # Only an email a lead sent can be answered, and an empty reply is refused.
    assert c.post("/api/outreach/inbox/reply", json={"email_id": "m1", "body": "x"}).status_code == 422
    assert c.post("/api/outreach/inbox/reply", json={"email_id": "r1", "body": ""}).status_code == 422


def test_reply_is_sent_at_once_without_the_approval_center(
    monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]
) -> None:
    sent: list[dict] = []

    async def reply_to_email(account: str, reply_to: str, subject: str, body: str) -> Any:
        sent.append({"sending_account": account, "reply_to_uuid": reply_to, "subject": subject, "body": body})
        return {"id": "out1"}

    monkeypatch.setattr(instantly, "reply_to_email", reply_to_email)
    c = _client(monkeypatch, send=True)
    c.get("/api/outreach/inbox")  # the received emails are saved

    async def no_lookup(_id: str) -> Any:
        raise AssertionError("Send read the email from Instantly although a saved copy exists")

    monkeypatch.setattr(instantly, "get_email", no_lookup)
    r = c.post("/api/outreach/inbox/reply", json={"email_id": "r3", "body": "Tuesday works."})
    assert r.json()["status"] == "done", r.json()
    assert sent == [
        {
            "sending_account": "me@send.com",
            "reply_to_uuid": "r3",
            "subject": "Re: hi",
            "body": "Tuesday works.",
        }
    ]
    assert c.get("/api/approvals").json() == []
    assert any("sent from the Inbox" in a["summary"] for a in c.get("/api/activity").json())


def test_a_reply_instantly_refuses_says_why(monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]) -> None:
    async def reply_to_email(*_: Any) -> Any:
        raise ConnectorError("Instantly said no")

    monkeypatch.setattr(instantly, "reply_to_email", reply_to_email)
    c = _client(monkeypatch, send=True)
    r = c.post("/api/outreach/inbox/reply", json={"email_id": "r3", "body": "Tuesday works."}).json()
    assert r == {"status": "failed", "result": "Instantly said no"}


# ---------------------------------------------------------------- follow-ups


def test_followup_for_each_kind_of_reply() -> None:
    base = {"id": "t", "email_id": "e", "lead": "a@b.com", "received_at": iso(1), "subject": "Re: hi"}
    hot = o.followup_for({**base, "category": "interested"}, NOW)
    assert hot["status"] == "needs_attention" and hot["priority"] == "high" and hot["id"].startswith("fu_")
    assert o.followup_for({**base, "category": "question"}, NOW)["status"] == "pending"
    ooo = o.followup_for({**base, "category": "out_of_office"}, NOW)
    assert ooo["status"] == "scheduled" and ooo["nextAt"] > NOW.isoformat()
    for cat in ("not_interested", "wrong_person", "auto_reply"):
        assert o.followup_for({**base, "category": cat}, NOW) is None
    assert o.followup_for({**base, "category": "out_of_office", "received_at": iso(40)}, NOW) is None
    assert o.followup_for({**base, "category": "interested", "archived": True}, NOW) is None
    assert (
        o.followup_for({**base, "category": "interested", "received_at": "bad"}, NOW)["status"]
        == "needs_attention"
    )


def test_followups_sync_creates_keeps_edits_and_closes(
    monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]
) -> None:
    c = _client(monkeypatch)
    # t1 interested and t2 out of office need one; t3 is answered, t4 said stop, t5's out-of-office is old.
    assert c.post("/api/outreach/followups/sync").json() == {"created": 2, "updated": 0, "closed": 0}
    assert c.post("/api/outreach/followups/sync").json() == {"created": 0, "updated": 0, "closed": 0}
    rows = {r["thread"]: r for r in asyncio.run(o.FOLLOWUPS.list())}
    assert rows["t1"]["status"] == "needs_attention" and rows["t2"]["status"] == "scheduled"
    # Someone edits the row, then marks the conversation done in the Inbox: the follow-up closes.
    asyncio.run(o.FOLLOWUPS.put({**rows["t1"], "action": "Call Dana", "status": "pending"}))
    c.put("/api/outreach/inbox/state/t1", json={"done": True})
    assert c.post("/api/outreach/followups/sync").json()["closed"] == 1
    row = asyncio.run(o.FOLLOWUPS.get(rows["t1"]["id"]))
    assert row["status"] == "completed" and row["action"] == "Call Dana"


def test_followups_sync_keeps_edits_until_the_lead_writes_again(
    monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]
) -> None:
    c = _client(monkeypatch)
    c.post("/api/outreach/followups/sync")
    row = next(r for r in asyncio.run(o.FOLLOWUPS.list()) if r["thread"] == "t2")
    asyncio.run(o.FOLLOWUPS.put({**row, "action": "Ping on Monday", "sync_key": "old"}))
    c.post("/api/outreach/followups/sync")
    assert asyncio.run(o.FOLLOWUPS.get(row["id"]))["action"] == "Ping on Monday"
    fake["received"].append(email("r8", "t2", 0.01, "Back now. Can you send pricing?"))
    o.forget()
    c.post("/api/outreach/followups/sync?refresh=true")
    fresh = asyncio.run(o.FOLLOWUPS.get(row["id"]))
    assert fresh["status"] == "needs_attention" and fresh["action"].startswith("Reply to")


async def test_sync_after_reply_never_raises(fake: dict[str, Any]) -> None:
    fake["fail"] = "Instantly is busy"
    await o.sync_after_reply()  # logged, not raised


# ---------------------------------------------------------------- sequences and accounts

CAMPAIGN = {
    "status": 1,
    "sequences": [
        {
            "steps": [
                {
                    "delay": 0,
                    "variants": [
                        {
                            "subject": "quick q",
                            "body": "<p>Hi {{firstName}},</p><p>Saw your traffic dip.</p>",
                        },
                        {
                            "subject": "idea",
                            "body": "<p>Hey,</p><p>One idea for you.</p>",
                            "v_disabled": True,
                        },
                    ],
                },
                {
                    "delay": 3,
                    "delay_unit": "days",
                    "variants": [{"subject": "", "body": "<p>Bumping this.</p>"}],
                },
            ]
        }
    ],
}
STEPS = [
    {"step": "0", "variant": "0", "sent": 500, "unique_replies": 10, "unique_replies_automatic": 4},
    {"step": "0", "variant": "1", "sent": 480, "unique_replies": 2},
    {"step": "1", "variant": "0", "sent": 400, "unique_replies": 3},
    {"step": None, "variant": None, "sent": 9},
]


def test_sequence_of_joins_copy_and_numbers() -> None:
    seq = o.sequence_of("c1", "lookalike 1", CAMPAIGN, STEPS)
    a, b = seq["steps"][0]["variants"]
    assert (a["variant"], a["hook"], a["sent"], a["replies"], a["auto_replies"]) == (
        "A",
        "Saw your traffic dip.",
        500,
        10,
        4,
    )
    assert b["variant"] == "B" and b["disabled"] is True and b["replies"] == 2
    follow = seq["steps"][1]
    assert follow["step"] == 2 and follow["delay"] == 3 and follow["variants"][0]["body"] == "Bumping this."
    assert o.sequence_of("c2", "empty", {}, {"result": []})["steps"] == []


def test_sequences_route(monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]) -> None:
    async def get_campaign(cid: str) -> Any:
        if cid == "broken":
            raise ConnectorError("Instantly answered 404")
        return CAMPAIGN

    async def steps(_cid: str) -> Any:
        return STEPS

    async def list_campaigns(**_: Any) -> Any:
        return {"items": [{"id": "c1", "name": "lookalike 1"}, {"id": "broken", "name": "gone"}]}

    monkeypatch.setattr(instantly, "get_campaign", get_campaign)
    monkeypatch.setattr(instantly, "campaign_steps", steps)
    monkeypatch.setattr(instantly, "list_campaigns", list_campaigns)
    body = _client(monkeypatch).get("/api/outreach/sequences").json()
    assert [c["name"] for c in body["campaigns"]] == ["lookalike 1"] and body["missing"] == 1


def test_accounts_route(monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]) -> None:
    good = {"email": "a@x.com", "status": 1, "warmup_status": 1, "stat_warmup_score": 98, "daily_limit": 30}
    bad = {
        "email": "b@y.com",
        "status": -1,
        "tracking_domain_name": "t.y.com",
        "tracking_domain_status": "bad",
    }
    pages = {None: {"items": [good], "next_starting_after": "p2"}, "p2": {"items": [bad, {"no": "email"}]}}

    async def list_accounts(starting_after: Any = None, limit: int = 100) -> Any:
        return pages[starting_after]

    monkeypatch.setattr(instantly, "list_accounts", list_accounts)
    rows = _client(monkeypatch).get("/api/outreach/accounts").json()["accounts"]
    assert [(r["email"], r["ok"], r["status"]) for r in rows] == [
        ("a@x.com", True, "Active"),
        ("b@y.com", False, "Connection error"),
    ]
    assert rows[0]["warmup_on"] and rows[0]["warmup_score"] == 98 and rows[1]["tracking_ok"] is False


# ---------------------------------------------------------------- the Instantly connector


async def test_instantly_waits_and_retries_when_rate_limited(monkeypatch: pytest.MonkeyPatch) -> None:
    answers = [httpx.Response(429, headers={"retry-after": "0"}), httpx.Response(200, json={"items": []})]
    seen: list[httpx.Request] = []
    real = httpx.AsyncClient

    def handler(r: httpx.Request) -> httpx.Response:
        seen.append(r)
        return answers.pop(0)

    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))
    monkeypatch.setattr(instantly, "MAX_WAIT_S", 0.0)
    monkeypatch.setenv("INSTANTLY_API_KEY", SECRET)
    get_settings.cache_clear()
    assert await instantly.email_page({"email_type": "received", "limit": 500}) == {"items": []}
    assert len(seen) == 2 and seen[0].url.params["limit"] == "100"

    always = httpx.MockTransport(lambda _r: httpx.Response(429))
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: real(transport=always, **kw))
    with pytest.raises(ConnectorError, match="busy"):
        await instantly.mark_thread_read("t1")
    assert (
        instantly._retry_after(httpx.Response(429, headers={"retry-after": "soon"})) == 0.0
    )  # capped by MAX_WAIT_S


# ---------------------------------------------------------------- one campaign's analysis


def test_settings_of_reads_the_schedule() -> None:
    camp = {
        "campaign_schedule": {
            "schedules": [
                {
                    "timing": {"from": "09:00", "to": "17:00"},
                    "days": {"0": False, "1": True, "2": True, "6": False},
                    "timezone": "America/Detroit",
                }
            ]
        },
        "email_list": ["a@x.com", "b@x.com"],
        "daily_limit": 300,
        "stop_on_reply": True,
        "open_tracking": False,
    }
    s = o.settings_of(camp)
    assert s["hours"] == "09:00-17:00" and s["days"] == ["Mon", "Tue"] and s["inboxes"] == 2
    assert s["daily_limit"] == 300 and s["stop_on_reply"] is True and s["open_tracking"] is False
    empty = o.settings_of({})
    assert empty["days"] is None and empty["hours"] is None and empty["inboxes"] is None


def test_campaign_daily_route(monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]) -> None:
    seen: list[dict] = []

    async def daily(**kw: Any) -> Any:
        seen.append(kw)
        today = NOW.date().isoformat()
        return [
            {"date": today, "sent": 40, "unique_replies": 2, "new_leads_contacted": 30},
            {"date": "1999-01-01"},
        ]

    monkeypatch.setattr(instantly, "daily_analytics", daily)
    c = _client(monkeypatch)
    body = c.get("/api/outreach/campaign/c1/daily").json()
    assert seen[0]["campaign_id"] == "c1"
    assert [(d["sent"], d["replies"], d["new_contacted"]) for d in body["days"]] == [(40, 2, 30)]
    c.get("/api/outreach/campaign/c1/daily")
    assert len(seen) == 1  # cached
    assert c.get("/api/outreach/campaign/bad id!/daily").status_code == 422


# ---------------------------------------------------------------- the Brain reads the Inbox


async def test_brain_reads_sorted_replies_and_follow_ups(
    monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]
) -> None:
    import json

    from app.brain import tools as brain_tools

    monkeypatch.setenv("INSTANTLY_API_KEY", SECRET)
    get_settings.cache_clear()
    tools = {t.name: t for t in brain_tools.build_tools()}

    async def run(name: str, args: dict[str, Any]) -> Any:
        out = await tools[name].handler(args)
        assert not out.get("is_error"), out
        return json.loads(out["content"][0]["text"])

    data = await run("inbox_replies", {})
    assert data["conversations"] == 5 and data["by_category"]["out_of_office"] == 2
    assert data["by_campaign"]["lookalike 1"]["interested"] == 1
    waiting = await run("inbox_replies", {"needs_reply": True})
    assert [r["lead"] for r in waiting["rows"]] == ["t1@acme.com"]  # t3 was answered, t4 said stop
    await o.sync_followups((await o.inbox())["threads"])
    fu = await run("follow_ups", {})
    assert fu["open"] == 2 and {r["status"] for r in fu["rows"]} == {"needs_attention", "scheduled"}


def test_invite_links_are_read_once_an_hour_and_kept_when_instantly_is_busy(
    monkeypatch: pytest.MonkeyPatch, fake: dict[str, Any]
) -> None:
    calls = {"n": 0, "fail": False}

    async def sequences(refresh: bool = False) -> Any:
        calls["n"] += 1
        if calls["fail"]:
            raise o.HTTPException(502, "Instantly is busy")
        steps = [{"variants": [{"subject": "Invite", "body": "https://luma.com/sfvcrp012027?utm=x"}]}]
        return {"campaigns": [{"id": "c1", "steps": steps}, {"id": "c2", "steps": []}]}

    monkeypatch.setattr(o, "sequences", sequences)
    assert asyncio.run(o.invite_links()) == {"c1": "https://luma.com/sfvcrp012027"}
    assert asyncio.run(o.invite_links()) == {"c1": "https://luma.com/sfvcrp012027"} and calls["n"] == 1
    calls["fail"] = True
    assert asyncio.run(o.invite_links(refresh=True)) == {"c1": "https://luma.com/sfvcrp012027"}  # last copy
    r = _client(monkeypatch).get("/api/outreach/invite-links")
    assert r.json() == {"links": {"c1": "https://luma.com/sfvcrp012027"}}
