"""AI providers and the model each agent runs on.

Claude goes through the Claude API (app/ai/claude.py). Every other provider is called through its
OpenAI-compatible Chat Completions endpoint (app/ai/openai_compat.py): OpenAI, Google Gemini, DeepSeek,
Mistral,
Groq, xAI and OpenRouter. Their keys are pasted on the Integrations page like any other key and never leave
the server.

Which model an agent uses is chosen in Agent Setup (or by the Brain, for an admin) and saved in
agents/models.json under app/paths.py STATE_DIR: {"reply_agent": {"provider": "openai", "model": "..."}}.
An agent with no choice runs on Claude with DEFAULT_MODEL. Model names are not hard-coded here for the other
providers: `list_models` asks the provider which models the key can use.
"""

from __future__ import annotations

import json
import os
import re
import time
from dataclasses import asdict, dataclass
from typing import Any

import httpx
from dotenv import dotenv_values

from app.paths import BACKEND_DIR, STATE_DIR
from app.settings import Settings, get_settings

MODELS_FILE = STATE_DIR / "agents" / "models.json"
ENV_FILE = BACKEND_DIR / ".env"
ANTHROPIC_MODELS_URL = "https://api.anthropic.com/v1/models"
_MODEL_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$")


@dataclass(frozen=True)
class Provider:
    key: str
    name: str
    vendor: str
    key_env: str
    base_url: str | None  # OpenAI-compatible API root; None for Claude (its own SDK)
    docs: str


PROVIDERS: dict[str, Provider] = {
    p.key: p
    for p in (
        Provider(
            "anthropic",
            "Claude",
            "Anthropic",
            "ANTHROPIC_API_KEY",
            None,
            "https://console.anthropic.com/settings/keys",
        ),
        Provider(
            "openai",
            "OpenAI",
            "OpenAI",
            "OPENAI_API_KEY",
            "https://api.openai.com/v1",
            "https://platform.openai.com/api-keys",
        ),
        Provider(
            "gemini",
            "Gemini",
            "Google",
            "GEMINI_API_KEY",
            "https://generativelanguage.googleapis.com/v1beta/openai",
            "https://aistudio.google.com/app/apikey",
        ),
        Provider(
            "deepseek",
            "DeepSeek",
            "DeepSeek",
            "DEEPSEEK_API_KEY",
            "https://api.deepseek.com/v1",
            "https://platform.deepseek.com/api_keys",
        ),
        Provider(
            "mistral",
            "Mistral",
            "Mistral AI",
            "MISTRAL_API_KEY",
            "https://api.mistral.ai/v1",
            "https://console.mistral.ai/api-keys",
        ),
        Provider(
            "groq",
            "Groq",
            "Groq",
            "GROQ_API_KEY",
            "https://api.groq.com/openai/v1",
            "https://console.groq.com/keys",
        ),
        Provider("xai", "Grok", "xAI", "XAI_API_KEY", "https://api.x.ai/v1", "https://console.x.ai"),
        Provider(
            "openrouter",
            "OpenRouter",
            "OpenRouter",
            "OPENROUTER_API_KEY",
            "https://openrouter.ai/api/v1",
            "https://openrouter.ai/keys",
        ),
    )
}
# Integration keys on the Integrations page ("claude" is the long-standing key for Anthropic).
INTEGRATION_KEY = {"anthropic": "claude", **{k: k for k in PROVIDERS if k != "anthropic"}}
PROVIDER_KEY_NAMES = frozenset(p.key_env for p in PROVIDERS.values())


class ModelChoiceError(ValueError):
    """An unknown provider or a malformed model name."""


def provider_key(provider: str) -> str | None:
    """The saved API key for a provider, or None. Saved keys are in the environment (private_store), or in
    backend/.env on a computer without Supabase."""
    p = PROVIDERS.get(provider)
    if p is None:
        return None
    value = os.environ.get(p.key_env)
    if not value and ENV_FILE.is_file():
        try:
            value = dotenv_values(ENV_FILE).get(p.key_env)
        except OSError:
            value = None
    return value.strip() if value and value.strip() else None


def configured(provider: str) -> bool:
    return provider_key(provider) is not None


def providers_status() -> list[dict[str, Any]]:
    return [{**asdict(p), "configured": configured(p.key)} for p in PROVIDERS.values()]


# ---------------------------------------------------------------- per-agent choice


def _read_models() -> str | None:
    for attempt in range(20):
        try:
            return MODELS_FILE.read_text(encoding="utf-8")
        except FileNotFoundError:
            return None
        except PermissionError:
            # Windows: the file is being replaced this instant (see agents.skills._write_atomic). Wait, don't
            # fall back to the default model.
            time.sleep(0.005 * (attempt + 1))
        except OSError:
            return None
    return None


def _load() -> dict[str, dict[str, str]]:
    raw = _read_models()
    if raw is None:
        return {}
    try:
        data = json.loads(raw)
    except ValueError:
        return {}
    if not isinstance(data, dict):
        return {}
    return {
        k: {"provider": v["provider"], "model": v["model"]}
        for k, v in data.items()
        if isinstance(v, dict) and v.get("provider") in PROVIDERS and isinstance(v.get("model"), str)
    }


def _save(data: dict[str, dict[str, str]]) -> None:
    from agents.skills import _write_atomic

    _write_atomic(MODELS_FILE, json.dumps(dict(sorted(data.items())), indent=2) + "\n")


def model_choice(role: str, settings: Settings | None = None) -> dict[str, Any]:
    """{provider, model, custom}: the agent's saved choice, else Claude with DEFAULT_MODEL."""
    saved = _load().get(role)
    if saved:
        return {**saved, "custom": True}
    return {"provider": "anthropic", "model": (settings or get_settings()).DEFAULT_MODEL, "custom": False}


def set_model_choice(role: str, provider: str, model: str) -> dict[str, Any]:
    from agents.registry import BY_KEY

    if role not in BY_KEY:
        raise ModelChoiceError(f"unknown agent: {role}")
    if provider not in PROVIDERS:
        raise ModelChoiceError(f"unknown provider: {provider}. Use one of {', '.join(PROVIDERS)}")
    model = model.strip()
    if not _MODEL_ID.match(model):
        raise ModelChoiceError("the model name has characters a model ID can't have")
    data = _load()
    if provider == "anthropic" and model == get_settings().DEFAULT_MODEL:
        data.pop(role, None)  # same as the default: nothing to save
    else:
        data[role] = {"provider": provider, "model": model}
    _save(data)
    return model_choice(role)


def reset_model_choice(role: str) -> dict[str, Any]:
    data = _load()
    if data.pop(role, None) is not None:
        _save(data)
    return model_choice(role)


# ---------------------------------------------------------------- what a key can use


class ProviderUnavailable(RuntimeError):
    """No key, a refused key, or the provider could not be reached. The message is safe to show."""


def _clean_id(model_id: str) -> str:
    return model_id.removeprefix("models/")  # Gemini lists "models/<id>" but takes "<id>"


async def list_models(provider: str, wait_s: float | None = None) -> list[dict[str, str]]:
    """Models the saved key can use, as [{id, name}], from the provider itself."""
    p = PROVIDERS.get(provider)
    if p is None:
        raise ProviderUnavailable(f"Unknown provider {provider}.")
    key = provider_key(provider)
    if key is None:
        raise ProviderUnavailable(f"No {p.name} key is saved. Add it on the Integrations page.")
    timeout = wait_s or get_settings().HTTP_TIMEOUT_SECONDS
    if p.base_url is None:
        url, headers = (
            f"{ANTHROPIC_MODELS_URL}?limit=100",
            {"x-api-key": key, "anthropic-version": "2023-06-01"},
        )
    else:
        url, headers = f"{p.base_url}/models", {"Authorization": f"Bearer {key}"}
    try:
        async with httpx.AsyncClient(timeout=timeout) as c:
            r = await c.get(url, headers=headers)
    except httpx.HTTPError as exc:
        raise ProviderUnavailable(f"{p.name} could not be reached ({type(exc).__name__}).") from exc
    if r.status_code in (401, 403):
        raise ProviderUnavailable(f"{p.name} refused the key. Paste a new one on the Integrations page.")
    if r.status_code != 200:
        raise ProviderUnavailable(f"{p.name} answered {r.status_code}. Try again in a moment.")
    try:
        body = r.json()
    except ValueError as exc:
        raise ProviderUnavailable(f"{p.name} sent an answer that isn't JSON.") from exc
    rows = (body.get("data") or body.get("models") or []) if isinstance(body, dict) else body
    out: dict[str, dict[str, str]] = {}
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict):
            continue
        mid = _clean_id(str(row.get("id") or row.get("name") or ""))
        if not mid or not _MODEL_ID.match(mid):
            continue
        # Skip models that can't chat (embeddings, speech, images, moderation).
        if re.search(r"embed|whisper|tts|dall-e|moderation|image|audio|transcribe|aqa", mid, re.I):
            continue
        out[mid] = {"id": mid, "name": str(row.get("display_name") or row.get("displayName") or mid)}
    return sorted(out.values(), key=lambda m: m["id"])
