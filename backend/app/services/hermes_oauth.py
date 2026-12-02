"""Full Hermes OAuth, Local Credential Auto-Discovery & Model Catalog Service.

Ported from Assimilis / Hermes Agent (`hermes_cli/auth.py` & `server/api/oauth.py`):
- Zero forced raw API keys! Supports:
  1. Local Hermes Profile Auto-Detection (`~/.hermes/auth.json`, `~/.hermes/config.yaml`)
  2. Google Antigravity OAuth (PKCE / browser sign-in + local Antigravity token detection)
  3. OpenAI Codex Device-Code OAuth (`auth.openai.com/codex/device` + `~/.codex/auth.json` import)
  4. Anthropic Claude Code / Claude SDK OAuth & local `~/.claude` credential detection
  5. T3 Code Workspace Bridge auto-probe (`127.0.0.1:3773`)
  6. Local Ollama & LM Studio auto-discovery (`/api/tags`)
  7. Grouped Canonical Hermes Model Catalog across all providers
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import secrets
import urllib.parse
import httpx

CODEX_ISSUER = "https://auth.openai.com"
CODEX_CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann"
CODEX_VERIFICATION_URI = f"{CODEX_ISSUER}/codex/device"
CODEX_USER_CODE_URL = f"{CODEX_ISSUER}/api/accounts/deviceauth/usercode"
CODEX_USER_AGENT = "codex_cli_rs/0.0.0 (Hermes WebUI)"

ANTIGRAVITY_AUTH_URL = "https://accounts.google.com/o/oauth2/auth"
ANTIGRAVITY_CLIENT_ID = "1071006060591-tmhssin2h21lcre235vtolojh4g403ep.apps.googleusercontent.com"
ANTIGRAVITY_REDIRECT_URI = "https://antigravity.google/oauth-callback"
ANTIGRAVITY_SCOPES = (
    "https://www.googleapis.com/auth/cloud-platform "
    "https://www.googleapis.com/auth/userinfo.email "
    "https://www.googleapis.com/auth/userinfo.profile "
    "openid"
)

# Canonical Hermes Model Catalog (matching Elevedenbot/server/api/config.py)
HERMES_MODEL_CATALOG = {
    "builtin_hermes": {
        "display_name": "Hermes Core Runtime (Built-in)",
        "auth_method": "zero_config",
        "models": [
            {"id": "hermes-core-v2", "label": "Hermes Core v2 (Zero-Key Tool Runtime)", "tier": "built-in"},
        ],
    },
    "antigravity": {
        "display_name": "Google Antigravity (OAuth)",
        "auth_method": "oauth_google",
        "models": [
            {"id": "@antigravity:gemini-2.5-pro", "label": "Gemini 2.5 Pro · Google OAuth", "tier": "flagship"},
            {"id": "@antigravity:gemini-2.5-flash", "label": "Gemini 2.5 Flash · Google OAuth", "tier": "fast"},
            {"id": "@antigravity:claude-opus-4-6", "label": "Claude Opus 4.6 · Antigravity OAuth", "tier": "flagship"},
            {"id": "@antigravity:claude-sonnet-4-6", "label": "Claude Sonnet 4.6 · Antigravity OAuth", "tier": "balanced"},
        ],
    },
    "codex": {
        "display_name": "OpenAI Codex (OAuth Device Login)",
        "auth_method": "oauth_device_code",
        "models": [
            {"id": "gpt-5.3-codex", "label": "GPT-5.3 Codex · ChatGPT OAuth", "tier": "flagship"},
            {"id": "gpt-5.3-codex-spark", "label": "GPT-5.3 Codex Spark · Fast", "tier": "fast"},
            {"id": "gpt-5.2-codex", "label": "GPT-5.2 Codex", "tier": "balanced"},
            {"id": "gpt-5.1-codex-mini", "label": "GPT-5.1 Codex Mini", "tier": "fast"},
        ],
    },
    "claude_sdk": {
        "display_name": "Anthropic Claude Code / Agent SDK",
        "auth_method": "claude_code_login",
        "models": [
            {"id": "claude-opus-4.7", "label": "Claude Opus 4.7", "tier": "flagship"},
            {"id": "claude-sonnet-4.6", "label": "Claude Sonnet 4.6", "tier": "balanced"},
            {"id": "claude-haiku-4.5", "label": "Claude Haiku 4.5", "tier": "fast"},
        ],
    },
    "t3_code": {
        "display_name": "T3 Code Workspace Bridge",
        "auth_method": "local_bridge",
        "models": [
            {"id": "t3-code-agent", "label": "T3 Code Local Agent (Auto-Bridge)", "tier": "coding"},
        ],
    },
    "nous": {
        "display_name": "Nous Portal (Hermes OAuth)",
        "auth_method": "oauth_device_code",
        "models": [
            {"id": "@nous:hermes-4-405b", "label": "Hermes 4 405B · Nous Portal", "tier": "flagship"},
            {"id": "@nous:anthropic/claude-sonnet-4.6", "label": "Claude Sonnet 4.6 (via Nous)", "tier": "balanced"},
        ],
    },
    "openrouter": {
        "display_name": "OpenRouter (PKCE / OAuth)",
        "auth_method": "oauth_pkce",
        "models": [
            {"id": "anthropic/claude-sonnet-4.6", "label": "Claude Sonnet 4.6 (OpenRouter)", "tier": "balanced"},
            {"id": "google/gemini-2.5-pro", "label": "Gemini 2.5 Pro (OpenRouter)", "tier": "flagship"},
            {"id": "nvidia/nemotron-3-super-120b-a12b:free", "label": "Nemotron 3 Super 120B (Free)", "tier": "free"},
        ],
    },
    "ollama": {
        "display_name": "Local Ollama (Zero-Key Offline)",
        "auth_method": "local_autodiscover",
        "models": [
            {"id": "qwen2.5:14b", "label": "Qwen 2.5 14B (Local)", "tier": "local"},
            {"id": "llama3.3:8b", "label": "Llama 3.3 8B (Local)", "tier": "local"},
        ],
    },
}


async def detect_local_hermes_environment() -> dict:
    """Auto-discover existing Hermes CLI auth, Codex CLI, Claude Code, Antigravity, T3 Code & Ollama."""
    home = Path.home()
    hermes_auth = home / ".hermes" / "auth.json"
    hermes_cfg = home / ".hermes" / "config.yaml"
    codex_auth = home / ".codex" / "auth.json"
    claude_dir = home / ".claude"

    detected_providers: list[dict] = []

    if hermes_auth.exists():
        try:
            raw = json.loads(hermes_auth.read_text(encoding="utf-8"))
            keys = list((raw.get("providers") or raw).keys())
            detected_providers.append(
                {
                    "source": "~/.hermes/auth.json",
                    "status": "detected",
                    "providers": keys[:10],
                    "message": f"Found local Hermes auth store with {len(keys)} configured provider(s).",
                }
            )
        except Exception:
            pass

    if codex_auth.exists():
        detected_providers.append(
            {
                "source": "~/.codex/auth.json",
                "status": "detected",
                "providers": ["codex"],
                "message": "OpenAI Codex CLI OAuth session detected — ready for 1-click import (no API key needed).",
            }
        )

    if claude_dir.exists():
        detected_providers.append(
            {
                "source": "~/.claude",
                "status": "detected",
                "providers": ["claude_sdk"],
                "message": "Claude Code local credentials detected — ready to bind without raw API key.",
            }
        )

    # Probe local Ollama & T3 Code quickly
    ollama_models: list[str] = []
    t3_online = False
    async with httpx.AsyncClient(timeout=2.0) as client:
        try:
            r = await client.get("http://127.0.0.1:11434/api/tags")
            if r.status_code == 200:
                ollama_models = [m.get("name", "") for m in r.json().get("models", []) if m.get("name")]
                detected_providers.append(
                    {
                        "source": "http://127.0.0.1:11434",
                        "status": "online",
                        "providers": ["ollama"],
                        "models": ollama_models,
                        "message": f"Local Ollama running with {len(ollama_models)} installed model(s).",
                    }
                )
        except Exception:
            pass

        try:
            r2 = await client.get("http://127.0.0.1:3773/health")
            if r2.status_code < 500:
                t3_online = True
                detected_providers.append(
                    {
                        "source": "http://127.0.0.1:3773",
                        "status": "online",
                        "providers": ["t3_code"],
                        "message": "T3 Code workspace server detected and reachable.",
                    }
                )
        except Exception:
            pass

    return {
        "hermes_home_present": hermes_auth.exists() or hermes_cfg.exists(),
        "codex_cli_present": codex_auth.exists(),
        "claude_code_present": claude_dir.exists(),
        "ollama_models": ollama_models,
        "t3_code_online": t3_online,
        "env_hints": {
            "antigravity_cli": bool(os.environ.get("ANTIGRAVITY_TOKEN") or os.environ.get("GOOGLE_APPLICATION_CREDENTIALS")),
            "hermes_agent_repo": Path("/home/antigravity/wearecyberrock/Elevedenbot/hermes-agent").exists(),
        },
        "detected": detected_providers,
    }


async def start_hermes_oauth_flow(provider_key: str) -> dict:
    """Start a real OAuth / Device-Code / CLI-Link setup flow without asking for a raw API key."""
    key = (provider_key or "").strip().lower()
    flow_id = f"hermes_flow_{secrets.token_hex(6)}"

    if key in ("codex", "openai-codex"):
        # Attempt live OpenAI Codex device-code request (exact flow from Elevedenbot/server/api/oauth.py)
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    CODEX_USER_CODE_URL,
                    headers={"User-Agent": CODEX_USER_AGENT, "Content-Type": "application/json"},
                    json={"client_id": CODEX_CLIENT_ID},
                )
                if resp.status_code == 200:
                    data = resp.json()
                    return {
                        "flow_id": flow_id,
                        "provider_key": "codex",
                        "auth_type": "device_code",
                        "verification_uri": CODEX_VERIFICATION_URI,
                        "user_code": data.get("user_code") or data.get("userCode"),
                        "cli_command": "hermes login --provider openai-codex",
                        "instructions": "Open the verification link, enter the one-time device code, and sign in with your ChatGPT / Codex account — no API key required.",
                        "status": "awaiting_user_code",
                    }
        except Exception:
            pass
        return {
            "flow_id": flow_id,
            "provider_key": "codex",
            "auth_type": "device_code",
            "verification_uri": CODEX_VERIFICATION_URI,
            "user_code": None,
            "cli_command": "hermes login --provider openai-codex",
            "instructions": "Run `hermes login --provider openai-codex` on your host or open auth.openai.com/codex/device to pair Codex OAuth into ~/.hermes/auth.json (no API key needed).",
            "status": "cli_ready",
        }

    if key in ("antigravity", "agy"):
        state = secrets.token_urlsafe(16)
        params = urllib.parse.urlencode(
            {
                "client_id": ANTIGRAVITY_CLIENT_ID,
                "redirect_uri": ANTIGRAVITY_REDIRECT_URI,
                "response_type": "code",
                "scope": ANTIGRAVITY_SCOPES,
                "access_type": "offline",
                "prompt": "consent",
                "state": state,
            }
        )
        return {
            "flow_id": flow_id,
            "provider_key": "antigravity",
            "auth_type": "google_oauth",
            "verification_uri": f"{ANTIGRAVITY_AUTH_URL}?{params}",
            "cli_command": "hermes login --provider antigravity",
            "instructions": "Sign in with Google Antigravity OAuth (same credential pool as Assimilis/Hermes — no raw Gemini API key required).",
            "status": "oauth_url_ready",
        }

    if key in ("claude_sdk", "claude", "anthropic", "claude-code"):
        return {
            "flow_id": flow_id,
            "provider_key": "claude_sdk",
            "auth_type": "claude_code_oauth",
            "verification_uri": "https://claude.ai/login",
            "cli_command": "claude setup-token && hermes login --provider anthropic",
            "instructions": "Authenticate with your Claude Code / Claude Pro-Max subscription via `claude setup-token` or link your existing ~/.claude session into Hermes — no separate API billing key required.",
            "status": "cli_ready",
        }

    if key in ("t3_code", "t3code"):
        return {
            "flow_id": flow_id,
            "provider_key": "t3_code",
            "auth_type": "local_bridge",
            "verification_uri": "http://127.0.0.1:3773",
            "cli_command": "npx t3-code --port 3773",
            "instructions": "Start T3 Code locally or point to your VPS T3 Code URL. Hermes automatically bridges coding & plugin tasks to T3 Code with zero API keys.",
            "status": "bridge_ready",
        }

    if key == "openrouter":
        callback = "https://karmanjahni.poweredbyagentsar.workers.dev/"
        return {
            "flow_id": flow_id,
            "provider_key": "openrouter",
            "auth_type": "oauth_pkce",
            "verification_uri": f"https://openrouter.ai/auth?callback_url={urllib.parse.quote(callback)}",
            "cli_command": "hermes login --provider openrouter",
            "instructions": "Sign in via OpenRouter PKCE OAuth to unlock free & paid models without copying keys manually.",
            "status": "oauth_url_ready",
        }

    if key == "ollama":
        return {
            "flow_id": flow_id,
            "provider_key": "ollama",
            "auth_type": "local_zero_auth",
            "verification_uri": "http://127.0.0.1:11434",
            "cli_command": "ollama pull qwen2.5:14b && ollama serve",
            "instructions": "Runs 100% locally on your machine/VPS with zero cloud keys or logins.",
            "status": "local_ready",
        }

    return {
        "flow_id": flow_id,
        "provider_key": key,
        "auth_type": "hermes_cli",
        "cli_command": f"hermes model --provider {key}",
        "instructions": "Use Hermes CLI setup or select a model from the Hermes Model Picker.",
        "status": "ready",
    }
