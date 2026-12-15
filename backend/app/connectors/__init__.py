"""Small HTTP clients for the services the Brain and the approval queue use: Instantly, Luma, Google Sheets.

Keys come from settings (backend/.env) and never leave this process: the Claude subprocess calls these only
through in-process tools, and its own environment has every secret blanked.
"""

from __future__ import annotations


class ConnectorError(RuntimeError):
    """A service is not connected, or answered with an error. The message is safe to show."""
