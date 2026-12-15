"""The team-shared list store (local-file mode; Supabase mode runs the same API against public.app_store)."""

from __future__ import annotations

from app.shared_store import Collection, use_cloud


async def test_tests_never_use_the_cloud() -> None:
    assert use_cloud() is False


async def test_newest_first_capped_and_replaced_by_id() -> None:
    c = Collection("t", "t.json", cap=2)
    for i in range(3):
        await c.put({"id": f"r{i}", "created": f"2026-01-0{i + 1}"})
    assert [r["id"] for r in await c.list()] == ["r2", "r1"]
    await c.put({"id": "r1", "created": "2026-01-09", "x": 1})
    assert [r["id"] for r in await c.list()] == ["r1", "r2"] and (await c.get("r1"))["x"] == 1
    assert await c.delete("r1") and not await c.delete("r1")
    await c.clear()
    assert await c.list() == []


async def test_claim_wins_only_once() -> None:
    c = Collection("t", "t2.json", cap=10)
    await c.put({"id": "a", "status": "pending", "created": "2026-01-01"})
    assert (await c.claim("a", "status", "pending", "running"))["status"] == "running"
    assert await c.claim("a", "status", "pending", "running") is None
