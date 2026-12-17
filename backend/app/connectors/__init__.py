"""Small HTTP clients for the services the Brain and the approval queue use: Instantly, Luma, Google Sheets.

Keys come from settings (backend/.env) and never leave this process: the Claude subprocess calls these only
through in-process tools, and its own environment has every secret blanked.
"""

from __future__ import annotations

from urllib.parse import quote


class ConnectorError(RuntimeError):
    """A service is not connected, or answered with an error. The message is safe to show."""


def path_id(value: object) -> str:
    """An ID (from the model, a queued action or a person) as exactly one URL path segment.

    Without this, an ID like "../accounts" walks out of /campaigns/ to another endpoint of the same API, with
    the same key. "/" is encoded and "." / ".." are refused, so the request stays where the tool means it."""
    text = str(value).strip()
    if text in ("", ".", ".."):
        raise ConnectorError(f"{text or 'An empty value'!r} is not a valid ID.")
    return quote(text, safe="")
