"""Live FX rate synchronization service with safe fallback to stored BOJ/seed rates."""

from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
import httpx
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import FxRate

TRACKED_CURRENCIES = ("USD", "JPY", "THB", "CAD", "SGD", "EUR", "GBP")


async def sync_live_fx_rates(db: Session, updated_by: str = "fx_sync") -> dict:
    """Fetch live USD->JMD and cross rates from open.er-api.com; preserve CEO manual overrides."""
    settings = get_settings()
    updated = []
    skipped_overrides = []
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(settings.fx_api_url)
            resp.raise_for_status()
            payload = resp.json()
        rates = payload.get("rates") or {}
        usd_to_jmd = Decimal(str(rates["JMD"]))
        for code in TRACKED_CURRENCIES:
            existing = db.get(FxRate, code)
            if existing and existing.is_manual_override:
                skipped_overrides.append(code)
                continue
            if code == "USD":
                to_jmd = usd_to_jmd
            elif code in rates and Decimal(str(rates[code])) > 0:
                to_jmd = usd_to_jmd / Decimal(str(rates[code]))
            else:
                continue
            to_jmd = to_jmd.quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
            if existing:
                existing.rate_to_jmd = to_jmd
                existing.source = "live_er_api"
                existing.updated_by = updated_by
                existing.updated_at = datetime.now(timezone.utc)
            else:
                db.add(
                    FxRate(
                        currency_code=code,
                        rate_to_jmd=to_jmd,
                        source="live_er_api",
                        is_manual_override=False,
                        updated_by=updated_by,
                    )
                )
            updated.append({"currency": code, "rate_to_jmd": float(to_jmd)})
        db.commit()
        return {
            "status": "synced",
            "updated": updated,
            "skipped_manual_overrides": skipped_overrides,
        }
    except Exception as exc:
        return {
            "status": "fallback_cached",
            "error": str(exc),
            "updated": [],
            "skipped_manual_overrides": skipped_overrides,
        }
