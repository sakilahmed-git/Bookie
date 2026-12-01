"""Optional OpenAI-compatible LLM client. Settings come from the DB (Settings screen) with env fallback."""
from __future__ import annotations

import json
import re
from typing import Any
from urllib.parse import urlparse

import httpx

import config
import db


class LLMError(RuntimeError):
    pass


def get_settings() -> dict[str, Any]:
    stored = {r["key"]: r["value"] for r in db.rows("SELECT key, value FROM settings WHERE key LIKE 'llm.%'")}
    env = config.ENV_LLM
    key = stored.get("llm.api_key", env["api_key"]).strip()
    source = "settings" if stored.get("llm.api_key") else ("environment" if env["api_key"] else "none")
    enabled = stored.get("llm.enabled", "1") == "1"
    return {
        "api_key": key,
        "base_url": stored.get("llm.base_url", env["base_url"]).rstrip("/"),
        "model": stored.get("llm.model", env["model"]),
        "timeout": float(stored.get("llm.timeout", env["timeout"])),
        "enabled": enabled,
        "key_source": source,
    }


def save_settings(base_url: str | None, model: str | None, api_key: str | None, enabled: bool | None,
                  clear_key: bool = False) -> None:
    def put(k: str, v: str) -> None:
        db.execute("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (k, v))

    if base_url:
        parsed = urlparse(base_url)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("Base URL must start with http:// or https://")
        put("llm.base_url", base_url.rstrip("/"))
    if model:
        put("llm.model", model.strip())
    if api_key:
        put("llm.api_key", api_key.strip())
    if clear_key:
        db.execute("DELETE FROM settings WHERE key='llm.api_key'")
    if enabled is not None:
        put("llm.enabled", "1" if enabled else "0")


def public_status() -> dict[str, Any]:
    s = get_settings()
    key = s["api_key"]
    masked = f"{key[:3]}…{key[-4:]}" if len(key) > 10 else ("••••" if key else "")
    active = bool(key) and s["enabled"]
    return {
        "configured": bool(key), "enabled": s["enabled"], "active": active,
        "mode": "llm" if active else "extractive",
        "base_url": s["base_url"], "model": s["model"], "key_hint": masked, "key_source": s["key_source"],
    }


def is_active() -> bool:
    return public_status()["active"]


def chat(messages: list[dict[str, str]], temperature: float = 0.2, json_mode: bool = False,
         max_tokens: int | None = None) -> str:
    s = get_settings()
    if not s["api_key"] or not s["enabled"]:
        raise LLMError("No LLM configured.")
    body: dict[str, Any] = {"model": s["model"], "temperature": temperature, "messages": messages}
    if json_mode:
        body["response_format"] = {"type": "json_object"}
    if max_tokens:
        body["max_tokens"] = max_tokens
    try:
        r = httpx.post(f"{s['base_url']}/chat/completions",
                       headers={"Authorization": f"Bearer {s['api_key']}", "Content-Type": "application/json"},
                       json=body, timeout=s["timeout"])
        if r.status_code == 400 and json_mode:  # provider without json_mode support
            body.pop("response_format", None)
            r = httpx.post(f"{s['base_url']}/chat/completions",
                           headers={"Authorization": f"Bearer {s['api_key']}", "Content-Type": "application/json"},
                           json=body, timeout=s["timeout"])
        if r.status_code == 401:
            raise LLMError("The provider rejected the API key (401).")
        if r.status_code == 404:
            raise LLMError("Endpoint or model not found (404). Check base URL and model name.")
        if r.status_code == 429:
            raise LLMError("Rate limit or quota reached (429).")
        r.raise_for_status()
        content = r.json()["choices"][0]["message"]["content"]
    except LLMError:
        raise
    except httpx.TimeoutException as exc:
        raise LLMError("The provider timed out.") from exc
    except httpx.HTTPError as exc:
        raise LLMError(f"Could not reach the provider: {exc.__class__.__name__}.") from exc
    except (KeyError, IndexError, ValueError) as exc:
        raise LLMError("Unexpected response format from provider.") from exc
    if not isinstance(content, str) or not content.strip():
        raise LLMError("The provider returned an empty answer.")
    return content.strip()


def chat_json(system: str, user: str, max_tokens: int = 2500) -> Any:
    raw = chat([{"role": "system", "content": system}, {"role": "user", "content": user}],
               temperature=0.2, json_mode=True, max_tokens=max_tokens)
    raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw.strip())
    try:
        return json.loads(raw)
    except ValueError:
        m = re.search(r"[\[{].*[\]}]", raw, re.S)
        if m:
            try:
                return json.loads(m.group(0))
            except ValueError:
                pass
    raise LLMError("The model did not return valid JSON.")


def test_connection() -> dict[str, Any]:
    out = chat([{"role": "user", "content": "Reply with the single word: ready"}], max_tokens=8)
    return {"ok": True, "reply": out[:40]}
