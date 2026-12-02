"""Full Jamaica Customs landed-cost pricing engine & loan amortization calculator.

Upgrades the COMP2140 formula with:
- Real CIF = FOB + Freight + Insurance
- CET (Import Duty) by category, engine CC / weight kg, and fuel type (petrol, diesel, hybrid, electric)
- SCT (Special Consumption Tax), Environmental Levy, CAF (Customs Administration Fee), GCT (15%)
- Dealer margin & final JMD retail price
- Fixes the legacy 1,850 kg pickup dead gap (continuous brackets) and supports SUVs, Hybrid, EV, Parts
- Strict RBAC projection: non-CEO staff & public NEVER see FOB, freight, insurance, landed cost, or margins
"""

from dataclasses import asdict, dataclass
from decimal import Decimal, ROUND_HALF_UP
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.auth import is_ceo
from app.models import DutyTier, FxRate, User, Vehicle

TWO_DP = Decimal("0.01")
HUNDRED = Decimal("100")


def _q2(val: Decimal) -> Decimal:
    return val.quantize(TWO_DP, rounding=ROUND_HALF_UP)


@dataclass
class LandedCostBreakdown:
    vehicle_id: int | None
    stock_code: str | None
    currency: str
    fx_rate_to_jmd: Decimal
    duty_tier_id: int
    duty_tier_label: str
    fuel_type: str
    category: str

    # CEO-only internal cost components
    fob_foreign: Decimal
    freight_foreign: Decimal
    insurance_foreign: Decimal
    cif_foreign: Decimal
    cif_jmd: Decimal
    cet_pct: Decimal
    cet_jmd: Decimal
    sct_pct: Decimal
    sct_jmd: Decimal
    env_levy_pct: Decimal
    env_levy_jmd: Decimal
    caf_jmd: Decimal
    gct_pct: Decimal
    gct_jmd: Decimal
    total_customs_jmd: Decimal
    total_landed_cost_jmd: Decimal
    dealer_margin_pct: Decimal
    dealer_margin_jmd: Decimal

    # Public & Staff safe final quote
    estimated_retail_jmd: Decimal
    effective_duty_burden_pct: Decimal


def find_duty_tier(
    db: Session,
    category: str,
    engine_cc: int,
    weight_kg: int | None,
) -> DutyTier:
    norm_cat = (category or "car").strip().lower()
    if norm_cat in ("car", "suv"):
        size = int(engine_cc or 0)
        if size < 0:
            raise ValueError("Engine CC cannot be negative.")
    elif norm_cat in ("pickup", "truck"):
        if not weight_kg or int(weight_kg) <= 0:
            raise ValueError("Unladen weight (kg) is required for pickup and truck duty calculations.")
        size = int(weight_kg)
    else:
        size = 0

    tiers = (
        db.query(DutyTier)
        .filter(
            DutyTier.vehicle_category == norm_cat,
            DutyTier.lower_bound <= size,
            or_(DutyTier.upper_bound.is_(None), DutyTier.upper_bound >= size),
        )
        .order_by(DutyTier.lower_bound.asc())
        .all()
    )
    if not tiers:
        raise ValueError(f"No duty bracket matched category='{norm_cat}', size={size}.")
    return tiers[0]


def _cet_for_fuel(tier: DutyTier, fuel_type: str) -> Decimal:
    ft = (fuel_type or "petrol").strip().lower()
    if ft == "petrol":
        return Decimal(str(tier.petrol_cet_pct))
    if ft == "diesel":
        return Decimal(str(tier.diesel_cet_pct))
    if ft == "hybrid":
        return Decimal(str(tier.hybrid_cet_pct))
    if ft == "electric":
        return Decimal(str(tier.electric_cet_pct))
    raise ValueError(f"Unsupported fuel type '{fuel_type}'. Use petrol, diesel, hybrid, or electric.")


def calculate_landed_cost(
    db: Session,
    *,
    fob_foreign: Decimal,
    freight_foreign: Decimal,
    insurance_foreign: Decimal,
    currency: str,
    category: str,
    fuel_type: str,
    engine_cc: int,
    weight_kg: int | None = None,
    dealer_margin_pct: Decimal | None = None,
    vehicle_id: int | None = None,
    stock_code: str | None = None,
) -> LandedCostBreakdown:
    fob = Decimal(str(fob_foreign))
    freight = Decimal(str(freight_foreign))
    insurance = Decimal(str(insurance_foreign))

    if fob < 0 or freight < 0 or insurance < 0:
        raise ValueError("FOB, freight, and insurance values cannot be negative.")

    fx = db.get(FxRate, (currency or "USD").strip().upper())
    if fx is None:
        raise ValueError(f"Exchange rate for '{currency}' not found.")
    fx_rate = Decimal(str(fx.rate_to_jmd))
    if fx_rate <= 0:
        raise ValueError("Exchange rate must be positive.")

    tier = find_duty_tier(db, category, engine_cc, weight_kg)
    cet_pct = _cet_for_fuel(tier, fuel_type)

    # EVs enjoy 0% SCT under Jamaica's green mobility incentive schedule
    sct_pct = Decimal("0.00") if fuel_type.strip().lower() == "electric" else Decimal(str(tier.sct_pct))
    env_levy_pct = Decimal(str(tier.env_levy_pct))
    gct_pct = Decimal(str(tier.gct_pct))
    caf_jmd = _q2(Decimal(str(tier.caf_jmd)))
    margin_pct = Decimal(str(dealer_margin_pct if dealer_margin_pct is not None else tier.default_margin_pct))

    cif_foreign = _q2(fob + freight + insurance)
    cif_jmd = _q2(cif_foreign * fx_rate)

    cet_jmd = _q2(cif_jmd * cet_pct / HUNDRED)
    sct_jmd = _q2((cif_jmd + cet_jmd) * sct_pct / HUNDRED)
    env_levy_jmd = _q2(cif_jmd * env_levy_pct / HUNDRED)
    gct_taxable_base = cif_jmd + cet_jmd + sct_jmd + env_levy_jmd + caf_jmd
    gct_jmd = _q2(gct_taxable_base * gct_pct / HUNDRED)

    total_customs_jmd = _q2(cet_jmd + sct_jmd + env_levy_jmd + caf_jmd + gct_jmd)
    total_landed_cost_jmd = _q2(cif_jmd + total_customs_jmd)
    dealer_margin_jmd = _q2(total_landed_cost_jmd * margin_pct / HUNDRED)
    estimated_retail_jmd = _q2(total_landed_cost_jmd + dealer_margin_jmd)

    effective_duty_burden_pct = (
        _q2((total_customs_jmd / cif_jmd) * HUNDRED) if cif_jmd > 0 else Decimal("0.00")
    )

    return LandedCostBreakdown(
        vehicle_id=vehicle_id,
        stock_code=stock_code,
        currency=fx.currency_code,
        fx_rate_to_jmd=fx_rate,
        duty_tier_id=tier.id,
        duty_tier_label=tier.label,
        fuel_type=fuel_type.strip().lower(),
        category=category.strip().lower(),
        fob_foreign=_q2(fob),
        freight_foreign=_q2(freight),
        insurance_foreign=_q2(insurance),
        cif_foreign=cif_foreign,
        cif_jmd=cif_jmd,
        cet_pct=cet_pct,
        cet_jmd=cet_jmd,
        sct_pct=sct_pct,
        sct_jmd=sct_jmd,
        env_levy_pct=env_levy_pct,
        env_levy_jmd=env_levy_jmd,
        caf_jmd=caf_jmd,
        gct_pct=gct_pct,
        gct_jmd=gct_jmd,
        total_customs_jmd=total_customs_jmd,
        total_landed_cost_jmd=total_landed_cost_jmd,
        dealer_margin_pct=margin_pct,
        dealer_margin_jmd=dealer_margin_jmd,
        estimated_retail_jmd=estimated_retail_jmd,
        effective_duty_burden_pct=effective_duty_burden_pct,
    )


def calculate_vehicle_pricing(db: Session, vehicle: Vehicle) -> LandedCostBreakdown:
    return calculate_landed_cost(
        db,
        fob_foreign=vehicle.fob_foreign_price,
        freight_foreign=vehicle.freight_foreign_cost,
        insurance_foreign=vehicle.insurance_foreign_cost,
        currency=vehicle.base_currency,
        category=vehicle.category,
        fuel_type=vehicle.fuel_type,
        engine_cc=vehicle.engine_cc,
        weight_kg=vehicle.weight_kg,
        dealer_margin_pct=vehicle.dealer_margin_pct,
        vehicle_id=vehicle.id,
        stock_code=vehicle.stock_code,
    )


def serialize_pricing_for_user(breakdown: LandedCostBreakdown, user: User | None) -> dict:
    """Hard RBAC projection: ONLY CEO sees FOB, CIF, customs cost, landed cost, and dealer margins."""
    if is_ceo(user):
        raw = asdict(breakdown)
        return {k: (float(v) if isinstance(v, Decimal) else v) for k, v in raw.items()}

    return {
        "vehicle_id": breakdown.vehicle_id,
        "stock_code": breakdown.stock_code,
        "duty_tier_label": breakdown.duty_tier_label,
        "fuel_type": breakdown.fuel_type,
        "category": breakdown.category,
        "estimated_retail_jmd": float(breakdown.estimated_retail_jmd),
        "restricted_cost_notice": "FOB, CIF, customs outlay, and dealer margin details are restricted to CEO.",
    }


def calculate_loan_payment(
    vehicle_price_jmd: Decimal,
    down_payment_jmd: Decimal = Decimal("0"),
    annual_interest_rate_pct: Decimal = Decimal("10.5"),
    term_months: int = 60,
) -> dict:
    """Exact standard EMI monthly payment & amortization summary in JMD."""
    price = Decimal(str(vehicle_price_jmd))
    down = Decimal(str(down_payment_jmd))
    apr = Decimal(str(annual_interest_rate_pct))

    if price <= 0:
        raise ValueError("Vehicle price must be positive.")
    if down < 0 or down >= price:
        raise ValueError("Down payment must be between 0 and less than the vehicle price.")
    if apr < 0 or apr > Decimal("60"):
        raise ValueError("Annual interest rate must be between 0% and 60%.")
    if term_months < 6 or term_months > 120:
        raise ValueError("Loan term must be between 6 and 120 months.")

    principal = _q2(price - down)
    if apr == 0:
        monthly = _q2(principal / Decimal(term_months))
    else:
        r = (apr / HUNDRED) / Decimal("12")
        factor = (Decimal("1") + r) ** term_months
        monthly = _q2(principal * (r * factor) / (factor - Decimal("1")))

    total_payments = _q2(monthly * Decimal(term_months))
    total_interest = _q2(max(Decimal("0.00"), total_payments - principal))
    total_cost_including_down = _q2(total_payments + down)
    down_pct = _q2((down / price) * HUNDRED)

    return {
        "vehicle_price_jmd": float(_q2(price)),
        "down_payment_jmd": float(_q2(down)),
        "down_payment_pct": float(down_pct),
        "loan_principal_jmd": float(principal),
        "annual_interest_rate_pct": float(apr),
        "term_months": term_months,
        "monthly_payment_jmd": float(monthly),
        "total_interest_jmd": float(total_interest),
        "total_payable_jmd": float(total_cost_including_down),
    }
