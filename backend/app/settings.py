"""Application settings. Every default is deliberately safe: nothing reaches a real lead unless
OUTBOUND_SEND_ENABLED is true AND the campaign mode is `auto` (or a reviewer approves in `review` mode)."""

from __future__ import annotations

import re
from datetime import time
from enum import StrEnum
from functools import lru_cache
from typing import Annotated, Literal

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class CampaignMode(StrEnum):
    shadow = "shadow"
    review = "review"
    auto = "auto"


class RolloverPolicy(StrEnum):
    human = "human"
    next_same_city_type = "next_same_city_type"
    none = "none"


class InvestorLinkPolicy(StrEnum):
    handoff_human = "handoff_human"
    send_link = "send_link"


EmailList = Annotated[list[str], NoDecode]
_WINDOW = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$")


def _split_csv(value: object) -> object:
    if isinstance(value, str):
        return [part.strip().lower() for part in value.split(",") if part.strip()]
    return value


class Settings(BaseSettings):
    # Empty values (e.g. "ANTHROPIC_API_KEY=" in .env) count as unset, so a blank line never looks configured.
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore", env_ignore_empty=True)

    # Environment
    ENVIRONMENT: str = "local"
    WORKSPACE_ID: str = "fnf"
    LOG_LEVEL: str = "INFO"
    SENTRY_DSN: SecretStr | None = None

    # Secrets (required in staging/production; optional locally so tests can run without them)
    ANTHROPIC_API_KEY: SecretStr | None = None
    INSTANTLY_API_KEY: SecretStr | None = None
    LUMA_API_KEY: SecretStr | None = None
    # Slack app bot token (xoxb-...), pasted on the Integrations page.
    SLACK_BOT_TOKEN: SecretStr | None = None
    DATABASE_URL: str = "postgresql+asyncpg://ff:ff@localhost:5432/ff_agents"
    # Where team-shared Brain memory, chats, activity and approvals live. auto: Supabase when DATABASE_URL
    # points at Supabase, else JSON files in backend/data/.
    SHARED_STORE: Literal["auto", "supabase", "local"] = "auto"
    WEBHOOK_SHARED_SECRET: SecretStr | None = None
    # Made by the server when reply alerts are turned on (app/api/reply_alerts.py); Instantly sends it back.
    INSTANTLY_WEBHOOK_SECRET: SecretStr | None = None
    GOOGLE_OAUTH_CLIENT_ID: str | None = None
    GOOGLE_OAUTH_CLIENT_SECRET: SecretStr | None = None
    # Where Google sends you back after "Connect with Google" (Gmail, Calendar, Sheets). Add this exact address to the OAuth client's
    # "Authorized redirect URIs" in Google Cloud.
    GOOGLE_OAUTH_REDIRECT_URI: str = "http://localhost:8000/api/google/callback"
    SESSION_SECRET: SecretStr | None = None
    # Supabase project for checking the web app's sign-in (app/auth.py). The URL is worked out from a Supabase
    # DATABASE_URL when unset; the anon key is public and the web app also sends it with each request.
    SUPABASE_URL: str | None = None
    SUPABASE_ANON_KEY: str | None = None

    # External APIs
    INSTANTLY_BASE_URL: str = "https://api.instantly.ai/api/v2"
    LUMA_BASE_URL: str = "https://public-api.luma.com"
    HTTP_TIMEOUT_SECONDS: float = 20.0

    # Outbound safety
    OUTBOUND_SEND_ENABLED: bool = False
    DEFAULT_CAMPAIGN_MODE: CampaignMode = CampaignMode.shadow
    LINK_CUTOFF_HOURS: int = Field(24, ge=0)
    EVENT_MAP_WARN_HOURS: int = Field(72, ge=0)
    DEFAULT_ROLLOVER_POLICY: RolloverPolicy = RolloverPolicy.human
    DEFAULT_ALLOW_CITY_SWITCH: bool = False
    INVESTOR_LINK_POLICY: InvestorLinkPolicy = InvestorLinkPolicy.handoff_human
    MAX_AUTO_MESSAGES_PER_LEAD: int = Field(2, ge=0)
    FOLLOWUP_AFTER_HOURS: int = Field(48, ge=1)
    REPLY_DEBOUNCE_SECONDS: int = Field(180, ge=0)
    SEND_DELAY_MIN_SECONDS: int = Field(240, ge=0)
    SEND_DELAY_MAX_SECONDS: int = Field(900, ge=0)
    SEND_WINDOW_LOCAL: str = "08:00-20:00"

    # Sync
    LUMA_SYNC_MINUTES: int = Field(15, ge=1)
    LUMA_MAX_STALENESS_MINUTES: int = Field(30, ge=1)
    INSTANTLY_CAMPAIGN_SYNC_MINUTES: int = Field(15, ge=1)
    RECONCILE_MINUTES: int = Field(10, ge=1)

    # Agent limits
    MAX_DELEGATIONS_PER_TASK: int = Field(4, ge=1)
    HEAD_MAX_TURNS: int = Field(10, ge=1)
    HEAD_MAX_BUDGET_USD: float = Field(0.30, gt=0)
    SPECIALIST_MAX_TURNS: int = Field(12, ge=1)
    SPECIALIST_MAX_BUDGET_USD: float = Field(0.50, gt=0)
    TASK_MAX_BUDGET_USD: float = Field(1.50, gt=0)
    DEFAULT_MODEL: str = "claude-opus-5-5"
    WORKER_AGENT_SLOTS: int = Field(4, ge=1)

    # Review queue
    REVIEW_SLA_HOURS: int = Field(2, ge=1)
    REVIEW_ESCALATE_HOURS: int = Field(6, ge=1)

    # Access and domains (required in staging/production)
    SENDING_DOMAIN_ALLOWLIST: EmailList = Field(default_factory=list)
    ADMIN_EMAILS: EmailList = Field(default_factory=list)
    APPROVER_EMAILS: EmailList = Field(default_factory=list)
    EDITOR_EMAILS: EmailList = Field(default_factory=list)
    REVIEWER_EMAILS: EmailList = Field(default_factory=list)
    VIEWER_EMAILS: EmailList = Field(default_factory=list)

    # Optional alerts
    ALERT_EMAILS: EmailList = Field(default_factory=list)
    SMTP_HOST: str | None = None
    SMTP_PORT: int = 587
    SMTP_USERNAME: str | None = None
    SMTP_PASSWORD: SecretStr | None = None
    SMTP_FROM: str | None = None
    SMTP_STARTTLS: bool = True

    # Optional embeddings (Milestone 12)
    VOYAGE_API_KEY: SecretStr | None = None
    SIMILAR_REPLIES_USE_EMBEDDINGS: bool = False

    # CORS for the React admin app
    ADMIN_APP_ORIGINS: EmailList = Field(default_factory=lambda: ["http://localhost:5174"])

    _split = field_validator(
        "SENDING_DOMAIN_ALLOWLIST",
        "ADMIN_EMAILS",
        "APPROVER_EMAILS",
        "EDITOR_EMAILS",
        "REVIEWER_EMAILS",
        "VIEWER_EMAILS",
        "ALERT_EMAILS",
        "ADMIN_APP_ORIGINS",
        mode="before",
    )(_split_csv)

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def _clean_database_url(cls, value: object) -> object:
        """Forgive what gets copied along with the address: spaces, quotes, the `DATABASE_URL=` prefix."""
        if not isinstance(value, str):
            return value
        v = value.strip()
        if v.upper().startswith("DATABASE_URL="):
            v = v.split("=", 1)[1].strip()
        if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
            v = v[1:-1].strip()
        return v

    @field_validator("SEND_WINDOW_LOCAL")
    @classmethod
    def _check_window(cls, value: str) -> str:
        if not _WINDOW.match(value):
            raise ValueError("SEND_WINDOW_LOCAL must look like HH:MM-HH:MM")
        return value

    @model_validator(mode="after")
    def _check_consistency(self) -> Settings:
        if self.SEND_DELAY_MIN_SECONDS > self.SEND_DELAY_MAX_SECONDS:
            raise ValueError("SEND_DELAY_MIN_SECONDS must be <= SEND_DELAY_MAX_SECONDS")
        if self.EVENT_MAP_WARN_HOURS < self.LINK_CUTOFF_HOURS:
            raise ValueError("EVENT_MAP_WARN_HOURS must be >= LINK_CUTOFF_HOURS")
        if self.ENVIRONMENT in {"staging", "production"}:
            missing = [
                name
                for name in (
                    "ANTHROPIC_API_KEY",
                    "INSTANTLY_API_KEY",
                    "LUMA_API_KEY",
                    "WEBHOOK_SHARED_SECRET",
                    "GOOGLE_OAUTH_CLIENT_ID",
                    "GOOGLE_OAUTH_CLIENT_SECRET",
                    "SESSION_SECRET",
                )
                if getattr(self, name) is None
            ]
            if not self.SENDING_DOMAIN_ALLOWLIST:
                missing.append("SENDING_DOMAIN_ALLOWLIST")
            if not self.ADMIN_EMAILS:
                missing.append("ADMIN_EMAILS")
            if missing:
                raise ValueError(f"Missing required settings for {self.ENVIRONMENT}: {', '.join(missing)}")
        return self

    @property
    def send_window(self) -> tuple[time, time]:
        start, end = self.SEND_WINDOW_LOCAL.split("-")
        return time.fromisoformat(start), time.fromisoformat(end)

    @property
    def sync_database_url(self) -> str:
        """Plain psycopg-style URL (Procrastinate and Alembic offline mode)."""
        return self.DATABASE_URL.replace("+asyncpg", "")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
