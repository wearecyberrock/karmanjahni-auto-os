"""Karmanjahni Auto OS — Full relational database schema.

Upgrades the COMP2140 5-table schema to a 13-table operational database covering:
- Strict RBAC staff/CEO accounts & immutable audit logs
- Rich vehicle inventory with separated CEO-only cost/margin/supplier columns
- Maritime ocean shipments with live AIS coordinates, route waypoints & interruption logs
- Local Jamaica GPS fleet/lot/test-drive telemetry & geofencing
- Full Jamaica Customs landed-cost duty schedule (no 1,850kg dead gap, Hybrid/EV/Parts supported)
- Live FX rates with CEO manual override tracking
- Customer inquiries, test-drive bookings & trade-in requests
- Native Hermes agent sessions, messages, multi-SDK providers & CEO-approved Plugin Studio
"""

from datetime import date, datetime, timezone
from decimal import Decimal
from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    username: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    # Roles: owner (CEO) | purchasing_manager | sales_staff | internal_staff
    role: Mapped[str] = mapped_column(String(32), nullable=False, default="internal_staff")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Vehicle(Base):
    __tablename__ = "vehicles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    stock_code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    vin_chassis: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    make: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    model: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    trim: Mapped[str | None] = mapped_column(String(80), nullable=True)
    year: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    # Categories: car | suv | pickup | truck | bus | heavy_equipment | parts
    category: Mapped[str] = mapped_column(String(40), nullable=False, default="car", index=True)
    # Fuel types: petrol | diesel | hybrid | electric
    fuel_type: Mapped[str] = mapped_column(String(20), nullable=False, default="petrol")
    # Transmissions: automatic | manual | cvt
    transmission: Mapped[str] = mapped_column(String(20), nullable=False, default="automatic")
    drive_type: Mapped[str | None] = mapped_column(String(20), nullable=True, default="2WD")
    weight_kg: Mapped[int | None] = mapped_column(Integer, nullable=True)
    engine_cc: Mapped[int] = mapped_column(Integer, nullable=False, default=1500)
    color: Mapped[str | None] = mapped_column(String(50), nullable=True)
    mileage_km: Mapped[int | None] = mapped_column(Integer, nullable=True)
    features_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    photo_urls_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    illustration_style: Mapped[str] = mapped_column(String(40), nullable=False, default="suv_gold")
    origin_country: Mapped[str] = mapped_column(String(60), nullable=False, default="Japan")
    origin_port: Mapped[str] = mapped_column(String(80), nullable=False, default="Yokohama, Japan")
    lot_location: Mapped[str] = mapped_column(String(120), nullable=False, default="1 Perth Ave, Kingston 10")
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_featured: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    show_on_website: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    # STRICT CEO-ONLY FINANCIAL FIELDS — NEVER exposed to public or non-CEO staff (including via Hermes!)
    fob_foreign_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    freight_foreign_cost: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=Decimal("1850.00"))
    insurance_foreign_cost: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=Decimal("220.00"))
    base_currency: Mapped[str] = mapped_column(String(10), nullable=False, default="USD")
    dealer_margin_pct: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False, default=Decimal("14.00"))
    supplier_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    supplier_invoice_ref: Mapped[str | None] = mapped_column(String(80), nullable=True)
    deposit_paid: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    # Soft delete
    is_deleted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    shipment: Mapped["Shipment | None"] = relationship("Shipment", back_populates="vehicle", uselist=False)
    gps_tracker: Mapped["LocalGpsTracker | None"] = relationship("LocalGpsTracker", back_populates="vehicle", uselist=False)


class Shipment(Base):
    __tablename__ = "shipments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(Integer, ForeignKey("vehicles.id"), nullable=False, unique=True)
    # INTERNAL STAFF + CEO ONLY (never exposed to public)
    bill_of_lading: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    vessel_name: Mapped[str] = mapped_column(String(120), nullable=False, default="MV Caribbean Highway")
    vessel_imo: Mapped[str | None] = mapped_column(String(32), nullable=True)
    container_no: Mapped[str | None] = mapped_column(String(40), nullable=True)
    shipping_line: Mapped[str] = mapped_column(String(80), nullable=False, default="NYK RoRo")

    # Status: Booked | At Origin Port | In Transit | Transshipment | Delayed | Arrived | Customs Clearance | Cleared | On Lot
    status: Mapped[str] = mapped_column(String(40), nullable=False, default="In Transit", index=True)
    origin_port: Mapped[str] = mapped_column(String(80), nullable=False, default="Yokohama, Japan")
    origin_lat: Mapped[float] = mapped_column(Float, nullable=False, default=35.4437)
    origin_lng: Mapped[float] = mapped_column(Float, nullable=False, default=139.6380)
    destination_port: Mapped[str] = mapped_column(String(80), nullable=False, default="Port of Kingston, Jamaica")
    dest_lat: Mapped[float] = mapped_column(Float, nullable=False, default=17.9686)
    dest_lng: Mapped[float] = mapped_column(Float, nullable=False, default=-76.8147)

    # Live telemetry / interpolated coordinates along great-circle sea lane
    current_lat: Mapped[float] = mapped_column(Float, nullable=False, default=18.0)
    current_lng: Mapped[float] = mapped_column(Float, nullable=False, default=-76.8)
    heading_deg: Mapped[float] = mapped_column(Float, nullable=False, default=90.0)
    speed_knots: Mapped[float] = mapped_column(Float, nullable=False, default=16.5)
    progress_pct: Mapped[float] = mapped_column(Float, nullable=False, default=50.0)
    route_waypoints_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")

    departure_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    original_eta: Mapped[date | None] = mapped_column(Date, nullable=True)
    eta_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    delay_days: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    delay_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    ais_source: Mapped[str] = mapped_column(String(40), nullable=False, default="sea_lane_telemetry")
    last_telemetry_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    is_deleted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    vehicle: Mapped["Vehicle"] = relationship("Vehicle", back_populates="shipment")
    interruptions: Mapped[list["ShipmentInterruption"]] = relationship(
        "ShipmentInterruption", back_populates="shipment", cascade="all, delete-orphan"
    )


class ShipmentInterruption(Base):
    __tablename__ = "shipment_interruptions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    shipment_id: Mapped[int] = mapped_column(Integer, ForeignKey("shipments.id"), nullable=False, index=True)
    severity: Mapped[str] = mapped_column(String(20), nullable=False, default="warning")  # info | warning | critical
    # weather | port_congestion | customs_hold | canal_delay | mechanical | documentation | geofence
    category: Mapped[str] = mapped_column(String(40), nullable=False, default="port_congestion")
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    location_name: Mapped[str] = mapped_column(String(120), nullable=False)
    lat: Mapped[float] = mapped_column(Float, nullable=False)
    lng: Mapped[float] = mapped_column(Float, nullable=False)
    estimated_delay_days: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_resolved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    shipment: Mapped["Shipment"] = relationship("Shipment", back_populates="interruptions")


class LocalGpsTracker(Base):
    __tablename__ = "local_gps_trackers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(Integer, ForeignKey("vehicles.id"), nullable=False, unique=True)
    device_id: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    # lot_parked | test_drive | delivery | inspection | port_transfer
    mode: Mapped[str] = mapped_column(String(32), nullable=False, default="lot_parked")
    lat: Mapped[float] = mapped_column(Float, nullable=False, default=18.0124)
    lng: Mapped[float] = mapped_column(Float, nullable=False, default=-76.8012)
    speed_kmh: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    heading_deg: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    battery_pct: Mapped[int] = mapped_column(Integer, nullable=False, default=96)
    # inside_lot | authorized_route | geofence_alert
    geofence_status: Mapped[str] = mapped_column(String(32), nullable=False, default="inside_lot")
    driver_name: Mapped[str | None] = mapped_column(String(80), nullable=True)
    destination_label: Mapped[str] = mapped_column(String(120), nullable=False, default="1 Perth Ave, Kingston 10")
    notes: Mapped[str | None] = mapped_column(String(255), nullable=True)
    last_ping_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    vehicle: Mapped["Vehicle"] = relationship("Vehicle", back_populates="gps_tracker")


class FxRate(Base):
    __tablename__ = "fx_rates"

    currency_code: Mapped[str] = mapped_column(String(10), primary_key=True)
    rate_to_jmd: Mapped[Decimal] = mapped_column(Numeric(12, 4), nullable=False)
    source: Mapped[str] = mapped_column(String(64), nullable=False, default="boj_seed")
    is_manual_override: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    updated_by: Mapped[str | None] = mapped_column(String(80), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class DutyTier(Base):
    """Upgraded Jamaica Customs duty schedule supporting Petrol, Diesel, Hybrid, Electric, Parts & continuous weights."""

    __tablename__ = "duty_tiers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    label: Mapped[str] = mapped_column(String(100), nullable=False)
    # car | suv | pickup | truck | bus | heavy_equipment | parts
    vehicle_category: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    lower_bound: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    upper_bound: Mapped[int | None] = mapped_column(Integer, nullable=True)
    petrol_cet_pct: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False, default=Decimal("20.00"))
    diesel_cet_pct: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False, default=Decimal("20.00"))
    hybrid_cet_pct: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False, default=Decimal("10.00"))
    electric_cet_pct: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False, default=Decimal("10.00"))
    sct_pct: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False, default=Decimal("15.00"))
    gct_pct: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False, default=Decimal("15.00"))
    env_levy_pct: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False, default=Decimal("0.50"))
    caf_jmd: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=Decimal("2500.00"))
    default_margin_pct: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False, default=Decimal("14.00"))


class CustomerInquiry(Base):
    __tablename__ = "customer_inquiries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    vehicle_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("vehicles.id"), nullable=True)
    inquiry_type: Mapped[str] = mapped_column(String(32), nullable=False, default="test_drive")  # test_drive | callback | trade_in | financing
    customer_name: Mapped[str] = mapped_column(String(120), nullable=False)
    phone: Mapped[str] = mapped_column(String(40), nullable=False)
    email: Mapped[str | None] = mapped_column(String(160), nullable=True)
    preferred_date: Mapped[str | None] = mapped_column(String(40), nullable=True)
    trade_in_details: Mapped[str | None] = mapped_column(Text, nullable=True)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="new")  # new | contacted | scheduled | closed
    source_channel: Mapped[str] = mapped_column(String(32), nullable=False, default="local")  # local | cloudflare_website
    external_ref: Mapped[str | None] = mapped_column(String(80), unique=True, nullable=True, index=True)
    vehicle_label: Mapped[str | None] = mapped_column(String(140), nullable=True)
    staff_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class HermesProvider(Base):
    """CEO-configured AI / Coding SDK providers for Hermes (Antigravity, Codex, Claude SDK, T3 Code, etc.)."""

    __tablename__ = "hermes_providers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    provider_key: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    display_name: Mapped[str] = mapped_column(String(80), nullable=False)
    sdk_type: Mapped[str] = mapped_column(String(40), nullable=False)  # antigravity | codex | claude_sdk | t3_code | openrouter | ollama | builtin
    endpoint_url: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    model_name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    api_key_secret: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    config_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    is_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_default: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    health_status: Mapped[str] = mapped_column(String(32), nullable=False, default="ready")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class HermesSession(Base):
    __tablename__ = "hermes_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False, default="New Hermes Session")
    provider_key: Mapped[str] = mapped_column(String(40), nullable=False, default="builtin_hermes")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    messages: Mapped[list["HermesMessage"]] = relationship(
        "HermesMessage", back_populates="session", cascade="all, delete-orphan"
    )


class HermesMessage(Base):
    __tablename__ = "hermes_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    session_id: Mapped[int] = mapped_column(Integer, ForeignKey("hermes_sessions.id"), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(20), nullable=False)  # user | assistant | system
    content: Mapped[str] = mapped_column(Text, nullable=False)
    tool_calls_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    rbac_notes_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    session: Mapped["HermesSession"] = relationship("HermesSession", back_populates="messages")


class HermesPlugin(Base):
    """Dynamic Hermes plugins created by staff/CEO; require CEO approval before activation."""

    __tablename__ = "hermes_plugins"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    version: Mapped[str] = mapped_column(String(20), nullable=False, default="1.0.0")
    # template_query | metric_formula | alert_rule | webhook_action | prompt_skill
    plugin_type: Mapped[str] = mapped_column(String(40), nullable=False, default="metric_formula")
    # Which roles may invoke this plugin once active: ["owner"] or ["owner", "purchasing_manager", "sales_staff", "internal_staff"]
    allowed_roles_json: Mapped[str] = mapped_column(Text, nullable=False, default='["owner","internal_staff","sales_staff","purchasing_manager"]')
    input_schema_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    definition_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    # draft | pending_approval | active | rejected | disabled
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending_approval", index=True)
    created_by_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"), nullable=False)
    approved_by_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id"), nullable=True)
    review_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id"), nullable=True)
    username: Mapped[str] = mapped_column(String(80), nullable=False, default="system")
    user_role: Mapped[str] = mapped_column(String(32), nullable=False, default="system")
    action: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    resource: Mapped[str] = mapped_column(String(120), nullable=False)
    outcome: Mapped[str] = mapped_column(String(32), nullable=False, default="allowed")  # allowed | denied_rbac | error
    details_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class HermesMemory(Base):
    """Persistent Hermes cross-session memory facts & dealership knowledge."""

    __tablename__ = "hermes_memories"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id"), nullable=True)
    scope: Mapped[str] = mapped_column(String(32), nullable=False, default="dealership")  # dealership | personal | ceo_only
    category: Mapped[str] = mapped_column(String(48), nullable=False, default="operations")
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class HermesSkill(Base):
    """Reusable Hermes Skills (SKILL.md-style operational playbooks runnable in Hermes)."""

    __tablename__ = "hermes_skills"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    category: Mapped[str] = mapped_column(String(48), nullable=False, default="dealership")
    description: Mapped[str] = mapped_column(Text, nullable=False)
    instructions: Mapped[str] = mapped_column(Text, nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_by_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class HermesCronJob(Base):
    """Scheduled autonomous Hermes jobs & watchdogs."""

    __tablename__ = "hermes_cron_jobs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    schedule_expr: Mapped[str] = mapped_column(String(64), nullable=False, default="0 8 * * *")
    task_prompt: Mapped[str] = mapped_column(Text, nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_status: Mapped[str] = mapped_column(String(32), nullable=False, default="scheduled")
    last_output: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class HermesMcpServer(Base):
    """External MCP server connectors (ERP, WhatsApp, Accounting, AIS Feed)."""

    __tablename__ = "hermes_mcp_servers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    transport: Mapped[str] = mapped_column(String(32), nullable=False, default="streamable-http")
    endpoint_url: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    is_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="ready")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class CloudSyncConfig(Base):
    """Stores pairing settings & sync telemetry between the local Desktop App and the 24/7 Cloudflare Public Website."""

    __tablename__ = "cloud_sync_config"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    cloudflare_url: Mapped[str] = mapped_column(
        String(255), nullable=False, default="https://karmanjahni.poweredbyagentsar.workers.dev"
    )
    sync_token: Mapped[str] = mapped_column(String(128), nullable=False, default="kj-local-bridge-2026")
    auto_sync_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    last_push_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_pull_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_published_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_pulled_leads_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_sync_status: Mapped[str] = mapped_column(String(32), nullable=False, default="not_synced_yet")
    last_sync_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


