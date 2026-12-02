"""Idempotent seed data for Karmanjahni Auto OS (Kingston, Jamaica)."""

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import json
from sqlalchemy.orm import Session

from app.auth import hash_password
from app.models import (
    CustomerInquiry,
    DutyTier,
    FxRate,
    HermesPlugin,
    HermesProvider,
    LocalGpsTracker,
    Shipment,
    ShipmentInterruption,
    User,
    Vehicle,
)
from app.services.tracking_service import get_corridor_waypoints, interpolate_along_route

# Continuous duty brackets — fixes legacy 1,850 kg pickup dead gap & adds SUV, Hybrid, EV, Parts
DEFAULT_DUTY_TIERS = [
    # Cars (engine CC)
    ("car", "Car: Up to 1,000 cc", 0, 1000, "20", "20", "10", "10", "10", "15", "0.5", "2500", "14"),
    ("car", "Car: 1,001 – 2,000 cc", 1001, 2000, "20", "20", "10", "10", "20", "15", "0.5", "2500", "14"),
    ("car", "Car: 2,001 – 2,200 cc", 2001, 2200, "20", "20", "15", "10", "30", "15", "0.5", "2500", "15"),
    ("car", "Car: 2,201 cc and above", 2201, None, "20", "20", "15", "10", "35", "15", "0.5", "2500", "15"),
    # SUVs (engine CC)
    ("suv", "SUV: Up to 2,000 cc", 0, 2000, "20", "20", "10", "10", "20", "15", "0.5", "2500", "15"),
    ("suv", "SUV: 2,001 – 3,000 cc", 2001, 3000, "20", "20", "15", "10", "30", "15", "0.5", "2500", "15"),
    ("suv", "SUV: 3,001 cc and above", 3001, None, "20", "20", "15", "10", "35", "15", "0.5", "2500", "16"),
    # Pickups (unladen weight kg — continuous, NO 1,850 kg gap!)
    ("pickup", "Pickup: Up to 1,850 kg unladen", 1, 1850, "10", "10", "10", "10", "10", "15", "0.5", "2500", "14"),
    ("pickup", "Pickup: 1,851 – 2,200 kg unladen", 1851, 2200, "20", "20", "15", "10", "20", "15", "0.5", "2500", "14"),
    ("pickup", "Pickup: Over 2,200 kg unladen", 2201, None, "20", "20", "15", "10", "30", "15", "0.5", "2500", "15"),
    # Trucks (unladen weight kg)
    ("truck", "Truck: Up to 2,000 kg", 1, 2000, "15", "10", "10", "10", "10", "15", "0.5", "3000", "13"),
    ("truck", "Truck: Over 2,000 kg", 2001, None, "10", "10", "10", "10", "5", "15", "0.5", "3500", "13"),
    # Buses
    ("bus", "Commercial / Passenger Bus", 0, None, "20", "15", "10", "10", "10", "15", "0.5", "3000", "14"),
    # Heavy Equipment
    ("heavy_equipment", "Heavy / Special-Purpose Equipment", 0, None, "10", "10", "10", "10", "0", "15", "0.5", "4000", "12"),
    # Auto Parts
    ("parts", "OEM Imported Auto Parts & Assemblies", 0, None, "20", "20", "20", "20", "0", "15", "0.5", "1500", "22"),
]

DEFAULT_FX_RATES = {
    "USD": Decimal("156.5000"),
    "JPY": Decimal("1.0450"),
    "THB": Decimal("4.5800"),
    "CAD": Decimal("112.4000"),
    "SGD": Decimal("116.8000"),
    "EUR": Decimal("170.2000"),
    "GBP": Decimal("198.5000"),
}

DEFAULT_USERS = [
    ("ceo_karmanjahni", "Karmanjahni CEO (Owner)", "ceo@karmanjahni.com", "owner", "KarmanjahniCEO2026!"),
    ("ops_randre", "Randre Fearon (Import Ops)", "ops@karmanjahni.com", "internal_staff", "KarmanjahniStaff2026!"),
    ("sales_maya", "Maya Campbell (Sales Advisor)", "sales@karmanjahni.com", "sales_staff", "KarmanjahniStaff2026!"),
    ("purchasing_tyrone", "Tyrone Palmer (Procurement)", "purchasing@karmanjahni.com", "purchasing_manager", "KarmanjahniStaff2026!"),
]

DEFAULT_PROVIDERS = [
    (
        "builtin_hermes",
        "Hermes Core Runtime (Built-in)",
        "builtin",
        "internal://hermes-core",
        "hermes-deterministic-v2",
        True,
        True,
        {"description": "Zero-key native Karmanjahni Hermes tool runner with full RBAC & plugin execution."},
    ),
    (
        "antigravity",
        "Antigravity Model Gateway",
        "antigravity",
        "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        "gemini-2.5-pro",
        True,
        False,
        {"setup_hint": "Paste your Antigravity / Gemini API key or Assimilis gateway URL."},
    ),
    (
        "codex",
        "OpenAI Codex SDK",
        "codex",
        "https://api.openai.com/v1/chat/completions",
        "gpt-5-codex",
        True,
        False,
        {"setup_hint": "Connect OpenAI Codex / GPT API key for agentic coding & ops automation."},
    ),
    (
        "claude_sdk",
        "Anthropic Claude Agent SDK",
        "claude_sdk",
        "https://api.anthropic.com/v1/messages",
        "claude-sonnet-4-20250514",
        True,
        False,
        {"setup_hint": "Paste your Anthropic API key for native Claude SDK tool use."},
    ),
    (
        "t3_code",
        "T3 Code Workspace Bridge",
        "t3_code",
        "http://127.0.0.1:3773/v1/chat/completions",
        "t3-code-agent",
        True,
        False,
        {"setup_hint": "Connect local or VPS T3 Code server for live plugin/code generation."},
    ),
    (
        "openrouter",
        "OpenRouter Multi-Model",
        "openrouter",
        "https://openrouter.ai/api/v1/chat/completions",
        "anthropic/claude-3.7-sonnet",
        True,
        False,
        {"setup_hint": "Route to 100+ models via OpenRouter."},
    ),
    (
        "ollama",
        "Local Ollama (Offline GPU/CPU)",
        "ollama",
        "http://127.0.0.1:11434/v1/chat/completions",
        "qwen2.5:14b",
        True,
        False,
        {"setup_hint": "Run 100% locally with zero cloud dependency."},
    ),
]


def seed_database(db: Session) -> None:
    # 1. Users
    for username, full_name, email, role, pwd in DEFAULT_USERS:
        if not db.query(User).filter(User.username == username).first():
            db.add(
                User(
                    username=username,
                    full_name=full_name,
                    email=email,
                    role=role,
                    password_hash=hash_password(pwd),
                    is_active=True,
                )
            )
    db.flush()

    # 2. FX Rates
    for code, rate in DEFAULT_FX_RATES.items():
        if db.get(FxRate, code) is None:
            db.add(FxRate(currency_code=code, rate_to_jmd=rate, source="boj_seed", updated_by="seed"))

    # 3. Duty Tiers
    if db.query(DutyTier).count() == 0:
        for cat, label, low, high, p_cet, d_cet, h_cet, e_cet, sct, gct, env, caf, margin in DEFAULT_DUTY_TIERS:
            db.add(
                DutyTier(
                    vehicle_category=cat,
                    label=label,
                    lower_bound=low,
                    upper_bound=high,
                    petrol_cet_pct=Decimal(p_cet),
                    diesel_cet_pct=Decimal(d_cet),
                    hybrid_cet_pct=Decimal(h_cet),
                    electric_cet_pct=Decimal(e_cet),
                    sct_pct=Decimal(sct),
                    gct_pct=Decimal(gct),
                    env_levy_pct=Decimal(env),
                    caf_jmd=Decimal(caf),
                    default_margin_pct=Decimal(margin),
                )
            )

    # 4. Hermes Providers
    for key, name, sdk_type, url, model, enabled, is_def, cfg in DEFAULT_PROVIDERS:
        if not db.query(HermesProvider).filter(HermesProvider.provider_key == key).first():
            db.add(
                HermesProvider(
                    provider_key=key,
                    display_name=name,
                    sdk_type=sdk_type,
                    endpoint_url=url,
                    model_name=model,
                    is_enabled=enabled,
                    is_default=is_def,
                    config_json=json.dumps(cfg),
                    health_status="ready",
                )
            )

    db.flush()
    today = date.today()

    # 5. Vehicles, Ocean Shipments, Live Interruptions, Local Jamaica GPS
    if db.query(Vehicle).count() == 0:
        fleet_specs = [
            {
                "stock_code": "KJ-101",
                "vin_chassis": "JTMW13FV20D089142",
                "make": "Toyota",
                "model": "RAV4",
                "trim": "Hybrid XLE",
                "year": 2022,
                "category": "suv",
                "fuel_type": "hybrid",
                "transmission": "cvt",
                "drive_type": "AWD",
                "engine_cc": 2487,
                "weight_kg": 1680,
                "color": "Amber Gold Metallic",
                "mileage_km": 31400,
                "origin_country": "Japan",
                "origin_port": "Yokohama, Japan",
                "lot_location": "1 Perth Ave, Kingston 10",
                "illustration_style": "suv_gold",
                "photo_urls": ["/art/watercolor-suv.jpg"],
                "features": ["Hybrid Synergy Drive", "360° Camera", "Apple CarPlay", "Push-Button Start", "Toyota Safety Sense", "Alloy Rims"],
                "description": "Immaculate Grade 4.5 Japanese import RAV4 Hybrid inspected and ready on our Perth Avenue lot. Smooth Kingston commuter with outstanding fuel economy.",
                "is_featured": True,
                "fob": Decimal("17800.00"),
                "freight": Decimal("1950.00"),
                "insurance": Decimal("240.00"),
                "currency": "USD",
                "margin": Decimal("14.50"),
                "supplier": "Tokyo Auto Export KK",
                "invoice": "INV-JP-2026-881",
                "shipment": {
                    "bol": "BOL-101",
                    "vessel": "MV Glovis Sun",
                    "imo": "IMO9702417",
                    "container": "NYKU-482910",
                    "line": "NYK RoRo",
                    "status": "On Lot",
                    "progress": 100.0,
                    "speed": 0.0,
                    "dep_offset": -38,
                    "eta_offset": -4,
                },
                "gps": {
                    "device_id": "KJ-GPS-101",
                    "mode": "lot_parked",
                    "lat": 18.0124,
                    "lng": -76.8012,
                    "speed": 0.0,
                    "driver": None,
                    "dest": "1 Perth Ave, Kingston 10",
                    "notes": "Front showroom bay #2",
                },
            },
            {
                "stock_code": "KJ-205",
                "vin_chassis": "MR0HA3CD400441209",
                "make": "Toyota",
                "model": "Hilux",
                "trim": "Revo Rocco 4x4",
                "year": 2023,
                "category": "pickup",
                "fuel_type": "diesel",
                "transmission": "automatic",
                "drive_type": "4WD",
                "engine_cc": 2755,
                "weight_kg": 2000,
                "color": "Attitude Silver",
                "mileage_km": 24800,
                "origin_country": "Thailand",
                "origin_port": "Laem Chabang, Thailand",
                "lot_location": "In Transit → Port of Kingston",
                "illustration_style": "pickup_silver",
                "photo_urls": ["/art/harbour-ship.jpg"],
                "features": ["2.8L Turbo Diesel", "4x4 Diff Lock", "Leather Trim", "Tow Package", "Reverse Camera", "Bed Liner"],
                "description": "Heavy-duty Thai-built Hilux Revo 4x4 diesel automatic — built for Jamaican terrain from Kingston to Mandeville hills.",
                "is_featured": True,
                "fob": Decimal("18500.00"),
                "freight": Decimal("2300.00"),
                "insurance": Decimal("280.00"),
                "currency": "USD",
                "margin": Decimal("14.00"),
                "supplier": "Siam Direct Motors Bangkok",
                "invoice": "INV-TH-2026-412",
                "shipment": {
                    "bol": "BOL-205",
                    "vessel": "MV Morning Chorus",
                    "imo": "IMO9675559",
                    "container": "EUKO-773120",
                    "line": "EUKOR Car Carriers",
                    "status": "Delayed",
                    "progress": 76.0,
                    "speed": 4.2,
                    "dep_offset": -24,
                    "eta_offset": 9,
                    "interruption": {
                        "severity": "critical",
                        "category": "canal_delay",
                        "title": "Panama Canal Neopanamax Lock Queue",
                        "description": "Vessel holding in Balboa anchorage awaiting northbound transit slot due to water-level draft restrictions.",
                        "location_name": "Panama Canal (Balboa Anchorage)",
                        "lat": 8.9500,
                        "lng": -79.5667,
                        "delay_days": 4,
                    },
                },
            },
            {
                "stock_code": "KJ-102",
                "vin_chassis": "NRE210-6034811",
                "make": "Toyota",
                "model": "Corolla",
                "trim": "Hybrid Touring",
                "year": 2021,
                "category": "car",
                "fuel_type": "hybrid",
                "transmission": "cvt",
                "drive_type": "FWD",
                "engine_cc": 1798,
                "weight_kg": 1370,
                "color": "Pearl White",
                "mileage_km": 42100,
                "origin_country": "Japan",
                "origin_port": "Nagoya, Japan",
                "lot_location": "1 Perth Ave, Kingston 10",
                "illustration_style": "sedan_pearl",
                "photo_urls": [],
                "features": ["1.8L Hybrid", "Lane Keep Assist", "Smart Key", "LED Headlamps", "Dual-Zone AC"],
                "description": "Ultra-reliable Japanese Corolla Hybrid cleared at Port of Kingston and serviced on our Perth Avenue lot.",
                "is_featured": True,
                "fob": Decimal("11200.00"),
                "freight": Decimal("1750.00"),
                "insurance": Decimal("180.00"),
                "currency": "USD",
                "margin": Decimal("13.50"),
                "supplier": "Nagoya Auction Direct",
                "invoice": "INV-JP-2026-790",
                "shipment": {
                    "bol": "BOL-002",
                    "vessel": "MV Jupiter Spirit",
                    "imo": "IMO9441817",
                    "container": "MOLU-310944",
                    "line": "MOL RoRo",
                    "status": "Arrived",
                    "progress": 100.0,
                    "speed": 0.0,
                    "dep_offset": -34,
                    "eta_offset": -2,
                },
                "gps": {
                    "device_id": "KJ-GPS-102",
                    "mode": "test_drive",
                    "lat": 18.0276,
                    "lng": -76.7942,
                    "speed": 38.4,
                    "driver": "Maya Campbell (Sales)",
                    "dest": "Constant Spring Rd Test Drive Loop",
                    "notes": "Customer test drive departed 14:20",
                },
            },
            {
                "stock_code": "KJ-103",
                "vin_chassis": "GR3-1055281",
                "make": "Honda",
                "model": "Fit",
                "trim": "e:HEV Home",
                "year": 2022,
                "category": "car",
                "fuel_type": "hybrid",
                "transmission": "automatic",
                "drive_type": "FWD",
                "engine_cc": 1496,
                "weight_kg": 1180,
                "color": "Caribbean Ocean Blue",
                "mileage_km": 28900,
                "origin_country": "Japan",
                "origin_port": "Yokohama, Japan",
                "lot_location": "In Transit → Port of Kingston",
                "illustration_style": "hatch_blue",
                "photo_urls": [],
                "features": ["e:HEV Hybrid", "Magic Seats", "Honda Sensing", "Reverse Camera", "Bluetooth Audio"],
                "description": "Jamaica's favourite compact hatchback in the refined new-generation e:HEV Hybrid trim. Reserve before arrival for priority inspection.",
                "is_featured": True,
                "fob": Decimal("9400.00"),
                "freight": Decimal("1650.00"),
                "insurance": Decimal("160.00"),
                "currency": "USD",
                "margin": Decimal("14.00"),
                "supplier": "USS Yokohama Direct",
                "invoice": "INV-JP-2026-904",
                "shipment": {
                    "bol": "BOL-000",
                    "vessel": "MV Hoegh Trigger",
                    "imo": "IMO9684988",
                    "container": "HOEG-992104",
                    "line": "Höegh Autoliners",
                    "status": "In Transit",
                    "progress": 87.0,
                    "speed": 17.8,
                    "dep_offset": -26,
                    "eta_offset": 4,
                },
            },
            {
                "stock_code": "KJ-104",
                "vin_chassis": "2HGFE2F59NH512904",
                "make": "Honda",
                "model": "Civic",
                "trim": "Touring Sedan",
                "year": 2022,
                "category": "car",
                "fuel_type": "petrol",
                "transmission": "cvt",
                "drive_type": "FWD",
                "engine_cc": 1498,
                "weight_kg": 1340,
                "color": "Sonic Slate",
                "mileage_km": 36200,
                "origin_country": "United States",
                "origin_port": "Miami, USA",
                "lot_location": "In Transit → Port of Kingston",
                "illustration_style": "sedan_navy",
                "photo_urls": [],
                "features": ["1.5L VTEC Turbo", "Bose Audio", "Sunroof", "Wireless CarPlay", "Blind Spot Monitor"],
                "description": "Clean-title Miami export Civic Touring with full service records and Bose premium audio.",
                "is_featured": False,
                "fob": Decimal("15400.00"),
                "freight": Decimal("1150.00"),
                "insurance": Decimal("190.00"),
                "currency": "USD",
                "margin": Decimal("13.50"),
                "supplier": "South Florida Auto Exports LLC",
                "invoice": "INV-US-2026-331",
                "shipment": {
                    "bol": "BOL-001",
                    "vessel": "MV Caribbean Express",
                    "imo": "IMO9514223",
                    "container": "SEAB-551820",
                    "line": "Seaboard Marine",
                    "status": "Delayed",
                    "progress": 64.0,
                    "speed": 9.5,
                    "dep_offset": -5,
                    "eta_offset": 5,
                    "interruption": {
                        "severity": "warning",
                        "category": "weather",
                        "title": "Windward Passage Tropical Squall Advisory",
                        "description": "Captain reduced speed to 9.5 knots through Windward Passage due to 3.5m swells; berth rescheduled at KFTL.",
                        "location_name": "Windward Passage",
                        "lat": 19.8000,
                        "lng": -74.5000,
                        "delay_days": 2,
                    },
                },
            },
            {
                "stock_code": "KJ-106",
                "vin_chassis": "JB74W-219403",
                "make": "Suzuki",
                "model": "Jimny",
                "trim": "Sierra JC 4WD",
                "year": 2023,
                "category": "suv",
                "fuel_type": "petrol",
                "transmission": "automatic",
                "drive_type": "4WD",
                "engine_cc": 1462,
                "weight_kg": 1090,
                "color": "Jungle Olive",
                "mileage_km": 12400,
                "origin_country": "Japan",
                "origin_port": "Yokohama, Japan",
                "lot_location": "8 Woodglen Ave, Kingston 10",
                "illustration_style": "suv_olive",
                "photo_urls": [],
                "features": ["ALLGRIP PRO 4WD", "LED Headlights", "Hill Descent Control", "Cruise Control", "Touchscreen Display"],
                "description": "Low-mileage Jimny Sierra JC ready for Blue Mountain trails and Kingston streets alike.",
                "is_featured": True,
                "fob": Decimal("14900.00"),
                "freight": Decimal("1700.00"),
                "insurance": Decimal("200.00"),
                "currency": "USD",
                "margin": Decimal("15.00"),
                "supplier": "Tokyo Auto Export KK",
                "invoice": "INV-JP-2026-918",
                "shipment": {
                    "bol": "BOL-106",
                    "vessel": "MV Glovis Sun",
                    "imo": "IMO9702417",
                    "container": "NYKU-482919",
                    "line": "NYK RoRo",
                    "status": "Cleared",
                    "progress": 100.0,
                    "speed": 0.0,
                    "dep_offset": -36,
                    "eta_offset": -3,
                },
                "gps": {
                    "device_id": "KJ-GPS-106",
                    "mode": "lot_parked",
                    "lat": 18.0098,
                    "lng": -76.8048,
                    "speed": 0.0,
                    "driver": None,
                    "dest": "8 Woodglen Ave, Kingston 10",
                    "notes": "Opposite Transport Authority lot",
                },
            },
            {
                "stock_code": "KJ-107",
                "vin_chassis": "5YJ3E1EA8NF228910",
                "make": "Tesla",
                "model": "Model 3",
                "trim": "RWD Standard Range",
                "year": 2022,
                "category": "car",
                "fuel_type": "electric",
                "transmission": "automatic",
                "drive_type": "RWD",
                "engine_cc": 0,
                "weight_kg": 1752,
                "color": "Midnight Metallic",
                "mileage_km": 29500,
                "origin_country": "Canada",
                "origin_port": "Halifax, Canada",
                "lot_location": "Port of Kingston (Customs Clearance)",
                "illustration_style": "ev_teal",
                "photo_urls": [],
                "features": ["100% Electric — Low Jamaica EV Duty", "Autopilot", "Glass Roof", "15-inch Touchscreen", "Mobile Connector Included"],
                "description": "Benefits from Jamaica's preferential 10% EV import duty & 0% SCT schedule. Currently clearing Port Bustamante.",
                "is_featured": True,
                "fob": Decimal("19200.00"),
                "freight": Decimal("1650.00"),
                "insurance": Decimal("250.00"),
                "currency": "USD",
                "margin": Decimal("14.00"),
                "supplier": "Atlantic EV Export Halifax",
                "invoice": "INV-CA-2026-104",
                "shipment": {
                    "bol": "BOL-107",
                    "vessel": "MV Atlantic Star",
                    "imo": "IMO9670573",
                    "container": "ACLU-882011",
                    "line": "ACL RoRo",
                    "status": "Customs Clearance",
                    "progress": 98.0,
                    "speed": 0.0,
                    "dep_offset": -14,
                    "eta_offset": 1,
                },
                "gps": {
                    "device_id": "KJ-GPS-107",
                    "mode": "port_transfer",
                    "lat": 17.9712,
                    "lng": -76.8130,
                    "speed": 14.0,
                    "driver": "D. Brown (Customs Broker)",
                    "dest": "Port Bustamante → 1 Perth Ave",
                    "notes": "Awaiting final Jamaica Customs release gate pass",
                },
            },
            {
                "stock_code": "KJ-108",
                "vin_chassis": "TRH200-0319822",
                "make": "Toyota",
                "model": "HiAce",
                "trim": "DX Commuter 15-Seater",
                "year": 2021,
                "category": "bus",
                "fuel_type": "diesel",
                "transmission": "automatic",
                "drive_type": "RWD",
                "engine_cc": 2755,
                "weight_kg": 2150,
                "color": "Classic White",
                "mileage_km": 61200,
                "origin_country": "Japan",
                "origin_port": "Yokohama, Japan",
                "lot_location": "In Transit → Port of Kingston",
                "illustration_style": "bus_white",
                "photo_urls": [],
                "features": ["15-Passenger Seating", "Rear Dual AC", "Turbo Diesel Reliability", "Sliding Door", "Commercial Ready"],
                "description": "Tour-operator and shuttle-ready Toyota HiAce diesel commuter bus en route from Yokohama.",
                "is_featured": False,
                "fob": Decimal("16800.00"),
                "freight": Decimal("2450.00"),
                "insurance": Decimal("240.00"),
                "currency": "USD",
                "margin": Decimal("13.50"),
                "supplier": "Tokyo Auto Export KK",
                "invoice": "INV-JP-2026-955",
                "shipment": {
                    "bol": "BOL-108",
                    "vessel": "MV Hoegh Trigger",
                    "imo": "IMO9684988",
                    "container": "HOEG-992108",
                    "line": "Höegh Autoliners",
                    "status": "In Transit",
                    "progress": 52.0,
                    "speed": 18.1,
                    "dep_offset": -16,
                    "eta_offset": 15,
                },
            },
        ]

        ceo_user = db.query(User).filter(User.role == "owner").first()

        for spec in fleet_specs:
            v = Vehicle(
                stock_code=spec["stock_code"],
                vin_chassis=spec["vin_chassis"],
                make=spec["make"],
                model=spec["model"],
                trim=spec["trim"],
                year=spec["year"],
                category=spec["category"],
                fuel_type=spec["fuel_type"],
                transmission=spec["transmission"],
                drive_type=spec["drive_type"],
                engine_cc=spec["engine_cc"],
                weight_kg=spec["weight_kg"],
                color=spec["color"],
                mileage_km=spec["mileage_km"],
                origin_country=spec["origin_country"],
                origin_port=spec["origin_port"],
                lot_location=spec["lot_location"],
                illustration_style=spec["illustration_style"],
                photo_urls_json=json.dumps(spec["photo_urls"]),
                features_json=json.dumps(spec["features"]),
                description=spec["description"],
                is_featured=spec["is_featured"],
                fob_foreign_price=spec["fob"],
                freight_foreign_cost=spec["freight"],
                insurance_foreign_cost=spec["insurance"],
                base_currency=spec["currency"],
                dealer_margin_pct=spec["margin"],
                supplier_name=spec["supplier"],
                supplier_invoice_ref=spec["invoice"],
                deposit_paid=True,
            )
            db.add(v)
            db.flush()

            s_spec = spec["shipment"]
            waypoints = get_corridor_waypoints(spec["origin_port"])
            interp = interpolate_along_route(waypoints, s_spec["progress"])
            orig_eta = today + timedelta(days=s_spec["eta_offset"])
            delay_d = s_spec.get("interruption", {}).get("delay_days", 0)

            s = Shipment(
                vehicle_id=v.id,
                bill_of_lading=s_spec["bol"],
                vessel_name=s_spec["vessel"],
                vessel_imo=s_spec["imo"],
                container_no=s_spec["container"],
                shipping_line=s_spec["line"],
                status=s_spec["status"],
                origin_port=spec["origin_port"],
                origin_lat=waypoints[0]["lat"],
                origin_lng=waypoints[0]["lng"],
                current_lat=interp["lat"],
                current_lng=interp["lng"],
                heading_deg=interp["heading_deg"],
                speed_knots=s_spec["speed"],
                progress_pct=s_spec["progress"],
                route_waypoints_json=json.dumps(waypoints),
                departure_date=today + timedelta(days=s_spec["dep_offset"]),
                original_eta=orig_eta,
                eta_date=orig_eta + timedelta(days=delay_d),
                delay_days=delay_d,
                delay_reason=s_spec.get("interruption", {}).get("title"),
            )
            db.add(s)
            db.flush()

            if "interruption" in s_spec:
                intr = s_spec["interruption"]
                db.add(
                    ShipmentInterruption(
                        shipment_id=s.id,
                        severity=intr["severity"],
                        category=intr["category"],
                        title=intr["title"],
                        description=intr["description"],
                        location_name=intr["location_name"],
                        lat=intr["lat"],
                        lng=intr["lng"],
                        estimated_delay_days=intr["delay_days"],
                        created_by_id=ceo_user.id if ceo_user else None,
                    )
                )

            if "gps" in spec:
                g = spec["gps"]
                db.add(
                    LocalGpsTracker(
                        vehicle_id=v.id,
                        device_id=g["device_id"],
                        mode=g["mode"],
                        lat=g["lat"],
                        lng=g["lng"],
                        speed_kmh=g["speed"],
                        driver_name=g["driver"],
                        destination_label=g["dest"],
                        notes=g["notes"],
                        geofence_status="inside_lot" if g["mode"] == "lot_parked" else "authorized_route",
                    )
                )

    # 6. Starter Customer Inquiries
    if db.query(CustomerInquiry).count() == 0:
        first_v = db.query(Vehicle).filter(Vehicle.stock_code == "KJ-101").first()
        db.add_all(
            [
                CustomerInquiry(
                    vehicle_id=first_v.id if first_v else None,
                    inquiry_type="test_drive",
                    customer_name="Andre Williams",
                    phone="876-555-0192",
                    email="andre.w@example.com",
                    preferred_date=(today + timedelta(days=2)).isoformat(),
                    message="Interested in viewing the 2022 RAV4 Hybrid at 1 Perth Ave with NCB financing.",
                    status="new",
                ),
                CustomerInquiry(
                    vehicle_id=None,
                    inquiry_type="trade_in",
                    customer_name="Shanice Brown",
                    phone="876-555-0148",
                    trade_in_details="2017 Honda Fit GP5, 82,000 km, clean Kingston title",
                    message="Looking to trade in towards an incoming 2022 Honda Fit e:HEV.",
                    status="contacted",
                ),
            ]
        )

    # 7. Starter Hermes Plugins (2 active CEO-approved + 1 pending staff draft)
    if db.query(HermesPlugin).count() == 0:
        ceo = db.query(User).filter(User.role == "owner").first()
        staff = db.query(User).filter(User.role == "sales_staff").first()
        if ceo:
            db.add_all(
                [
                    HermesPlugin(
                        slug="delayed_fleet_watchdog",
                        name="Delayed Fleet & Geofence Watchdog",
                        description="Scans all ocean shipments and local Jamaica GPS trackers for delays or geofence alerts.",
                        version="1.0.0",
                        plugin_type="alert_rule",
                        allowed_roles_json=json.dumps(["owner", "internal_staff", "sales_staff", "purchasing_manager"]),
                        input_schema_json=json.dumps({"min_delay_days": "integer"}),
                        definition_json=json.dumps({"min_delay_days": 1, "check_gps_geofence": True}),
                        status="active",
                        created_by_id=ceo.id,
                        approved_by_id=ceo.id,
                        approved_at=datetime.now(timezone.utc),
                    ),
                    HermesPlugin(
                        slug="jamaica_deposit_estimator",
                        name="Kingston Deposit & Insurance Helper",
                        description="Calculates recommended deposit (20%) + estimated first-year comprehensive coverage budget.",
                        version="1.1.0",
                        plugin_type="metric_formula",
                        allowed_roles_json=json.dumps(["owner", "sales_staff", "internal_staff", "purchasing_manager"]),
                        input_schema_json=json.dumps({"retail_jmd": "number", "deposit_pct": "number"}),
                        definition_json=json.dumps(
                            {
                                "formula": "round((retail_jmd * deposit_pct / 100) + (retail_jmd * 0.045), 2)",
                                "default_params": {"retail_jmd": 4500000, "deposit_pct": 20},
                                "unit": "JMD",
                            }
                        ),
                        status="active",
                        created_by_id=ceo.id,
                        approved_by_id=ceo.id,
                        approved_at=datetime.now(timezone.utc),
                    ),
                    HermesPlugin(
                        slug="whatsapp_arrival_alert_draft",
                        name="WhatsApp Arrival Message Generator",
                        description="Drafts a friendly Karmanjahni WhatsApp update when a reserved vehicle clears Port Bustamante.",
                        version="0.9.0",
                        plugin_type="prompt_skill",
                        allowed_roles_json=json.dumps(["owner", "sales_staff"]),
                        input_schema_json=json.dumps({"customer_name": "string", "vehicle_title": "string"}),
                        definition_json=json.dumps(
                            {
                                "template": "Hi {{customer_name}}! Great news from Karmanjahni Company Limited (1 Perth Ave, Kingston 10) — your {{vehicle_title}} has cleared Kingston port and is ready for inspection. Call/WhatsApp (876) 356-6266 to book your slot!"
                            }
                        ),
                        status="pending_approval",
                        created_by_id=staff.id if staff else ceo.id,
                    ),
                ]
            )

    # 8. Starter Hermes Memories, Skills, Cron Automations & MCP Connectors
    from app.models import HermesCronJob, HermesMcpServer, HermesMemory, HermesSkill

    ceo_u = db.query(User).filter(User.role == "owner").first()
    if db.query(HermesMemory).count() == 0:
        db.add_all(
            [
                HermesMemory(
                    user_id=ceo_u.id if ceo_u else None,
                    scope="dealership",
                    category="showroom",
                    title="Kingston 10 Lot Locations & Hours",
                    content="Karmanjahni Company Limited operates at 1 Perth Avenue, Kingston 10 and 8 Woodglen Avenue, Kingston 10 (off Maxfield, opposite Transport Authority). Open Mon–Fri 9am–5pm. WhatsApp/Call: (876) 356-6266 / (876) 677-3116.",
                ),
                HermesMemory(
                    user_id=ceo_u.id if ceo_u else None,
                    scope="dealership",
                    category="financing",
                    title="Jamaica Local Bank Financing Partners",
                    content="Customers commonly finance via NCB, Scotiabank Jamaica, JN Bank, and Sagicor Bank (typical 10%–20% down payment, 9.5%–11.5% APR, up to 84 months for 2021+ vehicles).",
                ),
                HermesMemory(
                    user_id=ceo_u.id if ceo_u else None,
                    scope="dealership",
                    category="customs",
                    title="Port Bustamante Clearance Checklist",
                    content="Before releasing a vehicle to Perth Ave: verify Bill of Lading, Certificate of Title / Export Cert, JCA ASYCUDA entry, CET/SCT/GCT receipt, and Transport Authority fitness inspection.",
                ),
            ]
        )

    if db.query(HermesSkill).count() == 0:
        db.add_all(
            [
                HermesSkill(
                    slug="jamaica-customs-clearance",
                    name="Jamaica Customs & Duty Clearance Playbook",
                    category="customs",
                    description="Step-by-step Port Bustamante clearance & duty bracket verification for Japan, Thailand, US & Canada imports.",
                    instructions="1. Verify vehicle category, fuel type (petrol/diesel/hybrid/electric), engine CC or unladen weight kg.\n2. Confirm active FX rate and continuous duty bracket (no 1,850 kg gap).\n3. Check for open port/canal interruptions and verify ETA before quoting delivery date to buyer.",
                    created_by_id=ceo_u.id if ceo_u else None,
                ),
                HermesSkill(
                    slug="whatsapp-sales-closer",
                    name="WhatsApp Sales & Test-Drive Closer",
                    category="sales",
                    description="Crafts warm Jamaican dealership WhatsApp replies with verified JMD retail quote, monthly loan EMI, and Perth Ave test-drive booking.",
                    instructions="Always quote verified customer-safe JMD retail + 60-month monthly financing estimate, highlight standout features (sunroof, keyless entry, alloy rims, color), and invite the buyer to 1 Perth Ave or 8 Woodglen Ave. NEVER include FOB cost or dealer margin.",
                    created_by_id=ceo_u.id if ceo_u else None,
                ),
                HermesSkill(
                    slug="storm-delay-response",
                    name="Storm & Canal Interruption Response Protocol",
                    category="logistics",
                    description="Audits delayed vessels, logs interruption impact on ETA, and prepares proactive buyer updates.",
                    instructions="1. Run list_active_interruptions and get_live_map_summary.\n2. Identify every buyer affected by canal/storm delays.\n3. Draft calm, transparent ETA updates with current vessel waypoint and revised arrival date.",
                    created_by_id=ceo_u.id if ceo_u else None,
                ),
                HermesSkill(
                    slug="instagram-listing-writer",
                    name="Instagram & TikTok (@karmanjahni_ja) Listing Generator",
                    category="marketing",
                    description="Writes high-converting @karmanjahni_ja captions highlighting color, rims, sunroof, mileage, and JMD financing.",
                    instructions="Highlight Karmanjahni's slogan 'We make owning a car possible — WE BUY · WE SELL · WE TRADE', feature standout trim/color/mileage, include JMD price & monthly estimate, and end with WhatsApp (876) 356-6266 & Kingston 10 address.",
                    created_by_id=ceo_u.id if ceo_u else None,
                ),
                HermesSkill(
                    slug="trade-in-appraiser",
                    name="Kingston Trade-In Intake & Follow-up",
                    category="sales",
                    description="Structures trade-in appraisal questions (year, mileage, fitness/valuation, accident history) and matches available Karmanjahni upgrades.",
                    instructions="Collect vehicle make/model/year, mileage, transmission, condition, and current valuation report; suggest 2–3 matching Karmanjahni units on lot or incoming.",
                    created_by_id=ceo_u.id if ceo_u else None,
                ),
            ]
        )

    if db.query(HermesCronJob).count() == 0:
        db.add_all(
            [
                HermesCronJob(
                    name="Storm & Maritime Interruption Watchdog",
                    schedule_expr="0 */4 * * *",
                    task_prompt="List active interruptions and summarize delayed vessels heading to Port of Kingston.",
                    is_enabled=True,
                    last_status="ready",
                    created_by_id=ceo_u.id if ceo_u else None,
                ),
                HermesCronJob(
                    name="Morning Customer Lead & Test-Drive Digest",
                    schedule_expr="0 8 * * 1-5",
                    task_prompt="List all customer inquiries and prepare morning follow-up actions for Kingston sales staff.",
                    is_enabled=True,
                    last_status="ready",
                    created_by_id=ceo_u.id if ceo_u else None,
                ),
                HermesCronJob(
                    name="Daily Jamaica FX Rate Watch",
                    schedule_expr="30 8 * * 1-5",
                    task_prompt="Check active inventory quotes and alert CEO if FX rates need refreshing.",
                    is_enabled=True,
                    last_status="ready",
                    created_by_id=ceo_u.id if ceo_u else None,
                ),
            ]
        )

    if db.query(HermesMcpServer).count() == 0:
        db.add_all(
            [
                HermesMcpServer(
                    name="Jamaica Customs & FX Bridge (MCP)",
                    transport="streamable-http",
                    endpoint_url="internal://karmanjahni-fx-customs-mcp",
                    description="Built-in live FX & Jamaica Customs landed-cost MCP tool bridge.",
                    is_enabled=True,
                    status="connected",
                ),
                HermesMcpServer(
                    name="AIS Maritime & Kingston GPS Telemetry (MCP)",
                    transport="streamable-http",
                    endpoint_url="internal://karmanjahni-ais-gps-mcp",
                    description="Real-time vessel corridor interpolation, interruption alerts, and Kingston geofence telemetry.",
                    is_enabled=True,
                    status="connected",
                ),
            ]
        )

    db.commit()
