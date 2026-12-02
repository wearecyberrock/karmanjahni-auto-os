"""Jamaica Landed-Cost Pricing, FX Rates & Duty Schedule Router (CEO-gated writes)."""

from datetime import datetime, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import is_ceo, record_audit, require_ceo, require_staff
from app.database import get_db
from app.models import DutyTier, FxRate, User
from app.services.fx_sync import sync_live_fx_rates
from app.services.pricing_engine import calculate_landed_cost, serialize_pricing_for_user

router = APIRouter(prefix="/api/pricing", tags=["pricing"])


class FxRateUpdateRequest(BaseModel):
    rate_to_jmd: Decimal = Field(..., gt=0)
    is_manual_override: bool = True


class DutyTierUpdateRequest(BaseModel):
    petrol_cet_pct: Decimal = Field(..., ge=0, le=200)
    diesel_cet_pct: Decimal = Field(..., ge=0, le=200)
    hybrid_cet_pct: Decimal = Field(..., ge=0, le=200)
    electric_cet_pct: Decimal = Field(..., ge=0, le=200)
    sct_pct: Decimal = Field(..., ge=0, le=200)
    gct_pct: Decimal = Field(..., ge=0, le=100)
    env_levy_pct: Decimal = Field(..., ge=0, le=20)
    caf_jmd: Decimal = Field(..., ge=0)
    default_margin_pct: Decimal = Field(..., ge=0, le=100)


class SimulatePricingRequest(BaseModel):
    fob_foreign: Decimal = Field(..., ge=0)
    freight_foreign: Decimal = Field(default=Decimal("1800"), ge=0)
    insurance_foreign: Decimal = Field(default=Decimal("200"), ge=0)
    currency: str = Field(default="USD")
    category: str = Field(default="car")
    fuel_type: str = Field(default="petrol")
    engine_cc: int = Field(default=1500, ge=0)
    weight_kg: int | None = None
    dealer_margin_pct: Decimal | None = None


@router.get("/fx-rates")
def list_fx_rates(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    rates = db.query(FxRate).order_by(FxRate.currency_code.asc()).all()
    return {
        "can_edit": is_ceo(user),
        "rates": [
            {
                "currency_code": r.currency_code,
                "rate_to_jmd": float(r.rate_to_jmd),
                "source": r.source,
                "is_manual_override": r.is_manual_override,
                "updated_by": r.updated_by,
                "updated_at": r.updated_at.isoformat() if r.updated_at else None,
            }
            for r in rates
        ],
    }


@router.post("/fx-rates/sync")
async def trigger_fx_sync(ceo: User = Depends(require_ceo), db: Session = Depends(get_db)):
    result = await sync_live_fx_rates(db, updated_by=ceo.username)
    record_audit(db, ceo, "sync_live_fx_rates", "fx_rates", details=result)
    return result


@router.put("/fx-rates/{currency_code}")
def update_fx_rate(
    currency_code: str,
    payload: FxRateUpdateRequest,
    ceo: User = Depends(require_ceo),
    db: Session = Depends(get_db),
):
    code = currency_code.strip().upper()
    fx = db.get(FxRate, code)
    if fx:
        fx.rate_to_jmd = payload.rate_to_jmd
        fx.is_manual_override = payload.is_manual_override
        fx.source = "ceo_manual" if payload.is_manual_override else "boj_seed"
        fx.updated_by = ceo.username
        fx.updated_at = datetime.now(timezone.utc)
    else:
        fx = FxRate(
            currency_code=code,
            rate_to_jmd=payload.rate_to_jmd,
            is_manual_override=payload.is_manual_override,
            source="ceo_manual",
            updated_by=ceo.username,
        )
        db.add(fx)
    db.commit()
    record_audit(db, ceo, "update_fx_rate", code, details={"rate_to_jmd": float(payload.rate_to_jmd)})
    return {"currency_code": fx.currency_code, "rate_to_jmd": float(fx.rate_to_jmd), "is_manual_override": fx.is_manual_override}


@router.get("/duty-tiers")
def list_duty_tiers(user: User = Depends(require_staff), db: Session = Depends(get_db)):
    tiers = db.query(DutyTier).order_by(DutyTier.vehicle_category.asc(), DutyTier.lower_bound.asc()).all()
    ceo = is_ceo(user)
    return {
        "can_edit": ceo,
        "tiers": [
            {
                "id": t.id,
                "vehicle_category": t.vehicle_category,
                "label": t.label,
                "lower_bound": t.lower_bound,
                "upper_bound": t.upper_bound,
                "petrol_cet_pct": float(t.petrol_cet_pct),
                "diesel_cet_pct": float(t.diesel_cet_pct),
                "hybrid_cet_pct": float(t.hybrid_cet_pct),
                "electric_cet_pct": float(t.electric_cet_pct),
                "sct_pct": float(t.sct_pct),
                "gct_pct": float(t.gct_pct),
                "env_levy_pct": float(t.env_levy_pct),
                "caf_jmd": float(t.caf_jmd),
                **({"default_margin_pct": float(t.default_margin_pct)} if ceo else {}),
            }
            for t in tiers
        ],
    }


@router.put("/duty-tiers/{tier_id}")
def update_duty_tier(
    tier_id: int,
    payload: DutyTierUpdateRequest,
    ceo: User = Depends(require_ceo),
    db: Session = Depends(get_db),
):
    tier = db.get(DutyTier, tier_id)
    if not tier:
        raise HTTPException(status_code=404, detail="Duty tier not found.")
    tier.petrol_cet_pct = payload.petrol_cet_pct
    tier.diesel_cet_pct = payload.diesel_cet_pct
    tier.hybrid_cet_pct = payload.hybrid_cet_pct
    tier.electric_cet_pct = payload.electric_cet_pct
    tier.sct_pct = payload.sct_pct
    tier.gct_pct = payload.gct_pct
    tier.env_levy_pct = payload.env_levy_pct
    tier.caf_jmd = payload.caf_jmd
    tier.default_margin_pct = payload.default_margin_pct
    db.commit()
    record_audit(db, ceo, "update_duty_tier", str(tier_id), details={"label": tier.label})
    return {"id": tier.id, "label": tier.label, "updated": True}


@router.post("/simulate")
def simulate_landed_cost(
    payload: SimulatePricingRequest,
    ceo: User = Depends(require_ceo),
    db: Session = Depends(get_db),
):
    """CEO-only full landed-cost & margin simulator."""
    try:
        breakdown = calculate_landed_cost(
            db,
            fob_foreign=payload.fob_foreign,
            freight_foreign=payload.freight_foreign,
            insurance_foreign=payload.insurance_foreign,
            currency=payload.currency,
            category=payload.category,
            fuel_type=payload.fuel_type,
            engine_cc=payload.engine_cc,
            weight_kg=payload.weight_kg,
            dealer_margin_pct=payload.dealer_margin_pct,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return serialize_pricing_for_user(breakdown, ceo)
