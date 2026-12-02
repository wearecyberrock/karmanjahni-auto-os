"""Exhaustive math verification for Jamaica landed-cost pricing, duty brackets & loan EMI."""

from decimal import Decimal
import pytest

from app.services.pricing_engine import calculate_landed_cost, calculate_loan_payment


def test_exact_jamaica_landed_cost_math(client_and_db):
    _, SessionMaker = client_and_db
    with SessionMaker() as db:
        # Car 1500cc petrol: USD 10,000 FOB + 1,800 freight + 200 insurance = USD 12,000 CIF
        # Seed USD rate = 156.50 -> CIF_JMD = 1,878,000.00
        # Tier (Car 1001-2000cc): petrol CET 20%, SCT 20%, Env 0.5%, CAF 2500, GCT 15%, margin 14%
        b = calculate_landed_cost(
            db,
            fob_foreign=Decimal("10000"),
            freight_foreign=Decimal("1800"),
            insurance_foreign=Decimal("200"),
            currency="USD",
            category="car",
            fuel_type="petrol",
            engine_cc=1500,
            dealer_margin_pct=Decimal("14"),
        )
        assert b.cif_foreign == Decimal("12000.00")
        assert b.cif_jmd == Decimal("1878000.00")
        assert b.cet_jmd == Decimal("375600.00")
        assert b.sct_jmd == Decimal("450720.00")  # 20% of (1,878,000 + 375,600)
        assert b.env_levy_jmd == Decimal("9390.00")  # 0.5% of 1,878,000
        assert b.caf_jmd == Decimal("2500.00")
        # GCT base = 1,878,000 + 375,600 + 450,720 + 9,390 + 2,500 = 2,716,210.00 -> 15% = 407,431.50
        assert b.gct_jmd == Decimal("407431.50")
        assert b.total_customs_jmd == Decimal("1245641.50")
        assert b.total_landed_cost_jmd == Decimal("3123641.50")
        assert b.dealer_margin_jmd == Decimal("437309.81")
        assert b.estimated_retail_jmd == Decimal("3560951.31")


def test_legacy_1850kg_pickup_gap_is_fixed(client_and_db):
    _, SessionMaker = client_and_db
    with SessionMaker() as db:
        b = calculate_landed_cost(
            db,
            fob_foreign=Decimal("16000"),
            freight_foreign=Decimal("2000"),
            insurance_foreign=Decimal("200"),
            currency="USD",
            category="pickup",
            fuel_type="diesel",
            engine_cc=2400,
            weight_kg=1850,
        )
        assert "1,850 kg" in b.duty_tier_label
        assert b.estimated_retail_jmd > Decimal("0")


def test_electric_and_parts_support(client_and_db):
    _, SessionMaker = client_and_db
    with SessionMaker() as db:
        ev = calculate_landed_cost(
            db,
            fob_foreign=Decimal("19000"),
            freight_foreign=Decimal("1500"),
            insurance_foreign=Decimal("200"),
            currency="USD",
            category="car",
            fuel_type="electric",
            engine_cc=0,
        )
        assert ev.cet_pct == Decimal("10.00")
        assert ev.sct_pct == Decimal("0.00")
        assert ev.sct_jmd == Decimal("0.00")

        part = calculate_landed_cost(
            db,
            fob_foreign=Decimal("450"),
            freight_foreign=Decimal("60"),
            insurance_foreign=Decimal("10"),
            currency="USD",
            category="parts",
            fuel_type="petrol",
            engine_cc=0,
        )
        assert part.estimated_retail_jmd > Decimal("0")


def test_loan_emi_math():
    # J$4,000,000 price, J$800,000 down -> J$3,200,000 principal at 12% APR for 60 months
    # Monthly r = 0.01; EMI = 3,200,000 * (0.01 * 1.01^60) / (1.01^60 - 1) = 71,182.23
    res = calculate_loan_payment(Decimal("4000000"), Decimal("800000"), Decimal("12"), 60)
    assert res["loan_principal_jmd"] == 3200000.0
    assert res["monthly_payment_jmd"] == pytest.approx(71182.23, abs=0.05)

    # 0% APR promo case
    zero = calculate_loan_payment(Decimal("2400000"), Decimal("400000"), Decimal("0"), 40)
    assert zero["monthly_payment_jmd"] == 50000.0
    assert zero["total_interest_jmd"] == 0.0
