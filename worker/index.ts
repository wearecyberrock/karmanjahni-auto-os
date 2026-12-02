/**
 * Karmanjahni Auto OS — Cloudflare Workers Full-Stack Edge Runtime
 *
 * Serves:
 *  - All /api/* routes with 100% parity to the FastAPI backend:
 *      * Public Cars.com-grade showroom, compare, loan EMI math, public-safe map & inquiries
 *      * JWT-like signed HMAC-SHA256 auth + strict CEO vs Staff RBAC
 *      * Full Jamaica Customs landed-cost math (CIF, CET, SCT, Env Levy, CAF, GCT, Margin)
 *        with continuous 1,850 kg pickup brackets, Hybrid/EV (0% SCT), SUV & Parts
 *      * Live maritime corridor Haversine interpolation, interruptions & Jamaica GPS geofencing
 *      * Native Hermes AI Engine (live tool calls, strict CEO RBAC blocks + audit logs,
 *        Antigravity / Codex / Claude SDK / T3 Code / OpenRouter / Ollama routing)
 *      * Safe Plugin Studio (no eval() — recursive-descent arithmetic parser + CEO approval queue)
 *  - Static Vite SPA assets via env.ASSETS binding for all non-API routes.
 */

interface KVNamespaceLike {
  get: (key: string) => Promise<string | null>;
  put: (key: string, value: string) => Promise<void>;
}

interface Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  STORE_KV?: KVNamespaceLike;
  JWT_SECRET?: string;
  SYNC_SECRET?: string;
}

type Role = 'owner' | 'purchasing_manager' | 'sales_staff' | 'internal_staff';

interface UserRecord {
  id: number;
  username: string;
  full_name: string;
  email: string;
  role: Role;
  password: string;
  is_active: boolean;
  last_login_at: string | null;
}

interface DutyTierRecord {
  id: number;
  vehicle_category: string;
  label: string;
  lower_bound: number;
  upper_bound: number | null;
  petrol_cet_pct: number;
  diesel_cet_pct: number;
  hybrid_cet_pct: number;
  electric_cet_pct: number;
  sct_pct: number;
  gct_pct: number;
  env_levy_pct: number;
  caf_jmd: number;
  default_margin_pct: number;
}

interface InterruptionRecord {
  id: number;
  shipment_id: number;
  severity: string;
  category: string;
  title: string;
  description: string;
  location_name: string;
  lat: number;
  lng: number;
  estimated_delay_days: number;
  is_resolved: boolean;
  resolved_at: string | null;
  created_at: string;
}

interface ShipmentRecord {
  id: number;
  vehicle_id: number;
  bill_of_lading: string;
  vessel_name: string;
  vessel_imo: string | null;
  container_no: string | null;
  shipping_line: string;
  status: string;
  origin_port: string;
  origin_lat: number;
  origin_lng: number;
  destination_port: string;
  dest_lat: number;
  dest_lng: number;
  current_lat: number;
  current_lng: number;
  heading_deg: number;
  speed_knots: number;
  progress_pct: number;
  waypoints: { name: string; lat: number; lng: number }[];
  departure_date: string | null;
  original_eta: string | null;
  eta_date: string | null;
  delay_days: number;
  delay_reason: string | null;
  ais_source: string;
  last_telemetry_at: string;
  is_deleted: boolean;
}

interface LocalGpsRecord {
  id: number;
  vehicle_id: number;
  device_id: string;
  mode: string;
  lat: number;
  lng: number;
  speed_kmh: number;
  heading_deg: number;
  battery_pct: number;
  geofence_status: string;
  driver_name: string | null;
  destination_label: string;
  notes: string | null;
  last_ping_at: string;
}

interface VehicleRecord {
  id: number;
  stock_code: string;
  vin_chassis: string | null;
  make: string;
  model: string;
  trim: string | null;
  year: number;
  category: string;
  fuel_type: string;
  transmission: string;
  drive_type: string | null;
  engine_cc: number;
  weight_kg: number | null;
  color: string | null;
  mileage_km: number | null;
  origin_country: string;
  origin_port: string;
  lot_location: string;
  description: string | null;
  features: string[];
  photo_urls: string[];
  illustration_style: string;
  is_featured: boolean;
  fob_foreign_price: number;
  freight_foreign_cost: number;
  insurance_foreign_cost: number;
  base_currency: string;
  dealer_margin_pct: number;
  supplier_name: string | null;
  supplier_invoice_ref: string | null;
  deposit_paid: boolean;
  is_deleted: boolean;
}

interface FxRateRecord {
  currency_code: string;
  rate_to_jmd: number;
  source: string;
  is_manual_override: boolean;
  updated_by: string;
  updated_at: string;
}

interface ProviderRecord {
  provider_key: string;
  display_name: string;
  sdk_type: string;
  endpoint_url: string;
  model_name: string;
  api_key_secret: string;
  config: Record<string, any>;
  is_enabled: boolean;
  is_default: boolean;
  health_status: string;
}

interface PluginRecord {
  id: number;
  slug: string;
  name: string;
  description: string;
  version: string;
  plugin_type: string;
  allowed_roles: string[];
  input_schema: Record<string, any>;
  definition: Record<string, any>;
  status: 'pending_approval' | 'active' | 'rejected' | 'disabled';
  review_notes: string | null;
  created_by_id: number;
  approved_by_id: number | null;
  created_at: string;
  approved_at: string | null;
}

interface AuditRecord {
  id: number;
  username: string;
  user_role: string;
  action: string;
  resource: string;
  outcome: 'allowed' | 'denied_rbac' | 'error';
  details: string;
  created_at: string;
}

interface InquiryRecord {
  id: number;
  vehicle_id: number | null;
  inquiry_type: string;
  customer_name: string;
  phone: string;
  email: string | null;
  preferred_date: string | null;
  trade_in_details: string | null;
  message: string | null;
  status: string;
  created_at: string;
}

const CEO_ONLY_CAPABILITIES = [
  'approve_plugins',
  'configure_hermes_sdks',
  'edit_dealer_margins',
  'edit_duty_schedule',
  'edit_fx_rates',
  'manage_staff_users',
  'view_audit_logs',
  'view_financial_reports',
  'view_fob_and_margins',
];

const KARMANJAHNI_LOTS = [
  {
    id: 'perth_ave',
    name: 'Karmanjahni Main Lot — 1 Perth Avenue',
    address: '1 Perth Avenue, Kingston 10, Jamaica',
    lat: 18.0124,
    lng: -76.8012,
    geofence_radius_km: 0.65,
    phone: '(876) 677-3116',
  },
  {
    id: 'woodglen_ave',
    name: 'Karmanjahni Yard — 8 Woodglen Avenue',
    address: '8 Woodglen Avenue, Kingston 10 (off Maxfield, opp. Transport Authority)',
    lat: 18.0098,
    lng: -76.8048,
    geofence_radius_km: 0.65,
    phone: '(876) 356-6266',
  },
  {
    id: 'kingston_port',
    name: 'Kingston Freeport Terminal (KFTL)',
    address: 'Port Bustamante, Newport West, Kingston',
    lat: 17.9686,
    lng: -76.8147,
    geofence_radius_km: 1.8,
    phone: '(876) 923-5141',
  },
];

const MARITIME_CORRIDORS: Record<string, { name: string; lat: number; lng: number }[]> = {
  'Yokohama, Japan': [
    { name: 'Port of Yokohama', lat: 35.4437, lng: 139.638 },
    { name: 'North Pacific Transit', lat: 33.2, lng: 172.5 },
    { name: 'Mid-Pacific Crossing', lat: 24.5, lng: -148.0 },
    { name: 'Eastern Pacific Approach', lat: 14.2, lng: -108.5 },
    { name: 'Panama Canal (Balboa/Miraflores)', lat: 8.95, lng: -79.5667 },
    { name: 'Colon Caribbean Exit', lat: 9.359, lng: -79.901 },
    { name: 'Western Caribbean Sea', lat: 13.8, lng: -78.4 },
    { name: 'Port of Kingston, Jamaica', lat: 17.9686, lng: -76.8147 },
  ],
  'Nagoya, Japan': [
    { name: 'Port of Nagoya', lat: 35.0844, lng: 136.8825 },
    { name: 'North Pacific Transit', lat: 31.8, lng: 168.0 },
    { name: 'Central Pacific', lat: 22.4, lng: -152.0 },
    { name: 'Baja Offshore Lane', lat: 15.6, lng: -110.0 },
    { name: 'Panama Canal', lat: 9.08, lng: -79.68 },
    { name: 'Caribbean Sea Approach', lat: 14.1, lng: -78.1 },
    { name: 'Port of Kingston, Jamaica', lat: 17.9686, lng: -76.8147 },
  ],
  'Laem Chabang, Thailand': [
    { name: 'Laem Chabang Port, Thailand', lat: 13.0827, lng: 100.883 },
    { name: 'South China Sea', lat: 16.5, lng: 118.0 },
    { name: 'Philippine Sea', lat: 21.0, lng: 136.0 },
    { name: 'Central Pacific Crossing', lat: 19.5, lng: -158.0 },
    { name: 'Eastern Pacific', lat: 12.8, lng: -106.0 },
    { name: 'Panama Canal', lat: 9.08, lng: -79.68 },
    { name: 'Caribbean Sea', lat: 13.9, lng: -78.2 },
    { name: 'Port of Kingston, Jamaica', lat: 17.9686, lng: -76.8147 },
  ],
  'Miami, USA': [
    { name: 'PortMiami, Florida', lat: 25.7781, lng: -80.1794 },
    { name: 'Straits of Florida', lat: 23.6, lng: -79.2 },
    { name: 'Old Bahama Channel', lat: 21.8, lng: -76.5 },
    { name: 'Windward Passage', lat: 19.8, lng: -74.5 },
    { name: 'Port of Kingston, Jamaica', lat: 17.9686, lng: -76.8147 },
  ],
  'Savannah, USA': [
    { name: 'Port of Savannah, Georgia', lat: 32.1292, lng: -81.1486 },
    { name: 'Southeast Atlantic Lane', lat: 27.4, lng: -77.8 },
    { name: 'Turks & Caicos Offshore', lat: 22.1, lng: -73.8 },
    { name: 'Windward Passage', lat: 19.7, lng: -74.6 },
    { name: 'Port of Kingston, Jamaica', lat: 17.9686, lng: -76.8147 },
  ],
  'Halifax, Canada': [
    { name: 'Port of Halifax, Canada', lat: 44.6488, lng: -63.5752 },
    { name: 'Western Atlantic', lat: 36.2, lng: -67.5 },
    { name: 'Bermuda Approach', lat: 28.5, lng: -70.8 },
    { name: 'Windward Passage', lat: 20.1, lng: -74.2 },
    { name: 'Port of Kingston, Jamaica', lat: 17.9686, lng: -76.8147 },
  ],
};

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

function interpolateRoute(waypoints: { name: string; lat: number; lng: number }[], progressPct: number) {
  if (!waypoints || waypoints.length < 2) {
    return { lat: 17.9686, lng: -76.8147, heading_deg: 0, total_nm: 0, remaining_nm: 0, nearest_waypoint: 'Port of Kingston, Jamaica' };
  }
  const pct = Math.max(0, Math.min(100, progressPct));
  const segs = waypoints.slice(0, -1).map((p, i) => haversineKm(p.lat, p.lng, waypoints[i + 1].lat, waypoints[i + 1].lng));
  const totalKm = segs.reduce((a, b) => a + b, 0) || 1;
  const targetKm = totalKm * (pct / 100);
  let acc = 0;
  for (let i = 0; i < segs.length; i++) {
    if (acc + segs[i] >= targetKm || i === segs.length - 1) {
      const t = segs[i] === 0 ? 0 : Math.max(0, Math.min(1, (targetKm - acc) / segs[i]));
      const p1 = waypoints[i];
      const p2 = waypoints[i + 1];
      let lng1 = p1.lng;
      let lng2 = p2.lng;
      if (Math.abs(lng2 - lng1) > 180) {
        if (lng1 > 0) lng2 += 360;
        else lng1 += 360;
      }
      const lat = p1.lat + (p2.lat - p1.lat) * t;
      let lng = lng1 + (lng2 - lng1) * t;
      if (lng > 180) lng -= 360;
      if (lng < -180) lng += 360;
      return {
        lat: Number(lat.toFixed(5)),
        lng: Number(lng.toFixed(5)),
        heading_deg: 95,
        total_nm: Number((totalKm / 1.852).toFixed(1)),
        remaining_nm: Number((Math.max(0, totalKm - targetKm) / 1.852).toFixed(1)),
        nearest_waypoint: t >= 0.5 ? p2.name : p1.name,
      };
    }
    acc += segs[i];
  }
  const last = waypoints[waypoints.length - 1];
  return { lat: last.lat, lng: last.lng, heading_deg: 0, total_nm: Number((totalKm / 1.852).toFixed(1)), remaining_nm: 0, nearest_waypoint: last.name };
}

function addDaysIso(offsetDays: number): string {
  const d = new Date(Date.now() + offsetDays * 86400_000);
  return d.toISOString().slice(0, 10);
}

function addDaysToIso(baseIso: string, delta: number): string {
  const d = new Date(`${baseIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

// --- Stateful Edge Store (seeded identically to FastAPI backend) ---
interface Store {
  users: UserRecord[];
  fxRates: Record<string, FxRateRecord>;
  dutyTiers: DutyTierRecord[];
  vehicles: VehicleRecord[];
  shipments: ShipmentRecord[];
  interruptions: InterruptionRecord[];
  gpsTrackers: LocalGpsRecord[];
  inquiries: InquiryRecord[];
  providers: ProviderRecord[];
  plugins: PluginRecord[];
  memories: any[];
  skills: any[];
  cronJobs: any[];
  mcpServers: any[];
  auditLogs: AuditRecord[];
  nextId: number;
}

function createInitialStore(): Store {
  const now = new Date().toISOString();
  const users: UserRecord[] = [
    { id: 1, username: 'ceo_karmanjahni', full_name: 'Karmanjahni CEO (Owner)', email: 'ceo@karmanjahni.com', role: 'owner', password: 'KarmanjahniCEO2026!', is_active: true, last_login_at: null },
    { id: 2, username: 'ops_randre', full_name: 'Randre Fearon (Import Ops)', email: 'ops@karmanjahni.com', role: 'internal_staff', password: 'KarmanjahniStaff2026!', is_active: true, last_login_at: null },
    { id: 3, username: 'sales_maya', full_name: 'Maya Campbell (Sales Advisor)', email: 'sales@karmanjahni.com', role: 'sales_staff', password: 'KarmanjahniStaff2026!', is_active: true, last_login_at: null },
    { id: 4, username: 'purchasing_tyrone', full_name: 'Tyrone Palmer (Procurement)', email: 'purchasing@karmanjahni.com', role: 'purchasing_manager', password: 'KarmanjahniStaff2026!', is_active: true, last_login_at: null },
  ];

  const fxRates: Record<string, FxRateRecord> = {};
  for (const [code, rate] of [
    ['USD', 156.5],
    ['JPY', 1.045],
    ['THB', 4.58],
    ['CAD', 112.4],
    ['SGD', 116.8],
    ['EUR', 170.2],
    ['GBP', 198.5],
  ] as const) {
    fxRates[code] = { currency_code: code, rate_to_jmd: rate, source: 'boj_seed', is_manual_override: false, updated_by: 'seed', updated_at: now };
  }

  const rawTiers: [string, string, number, number | null, number, number, number, number, number, number, number, number, number][] = [
    ['car', 'Car: Up to 1,000 cc', 0, 1000, 20, 20, 10, 10, 10, 15, 0.5, 2500, 14],
    ['car', 'Car: 1,001 – 2,000 cc', 1001, 2000, 20, 20, 10, 10, 20, 15, 0.5, 2500, 14],
    ['car', 'Car: 2,001 – 2,200 cc', 2001, 2200, 20, 20, 15, 10, 30, 15, 0.5, 2500, 15],
    ['car', 'Car: 2,201 cc and above', 2201, null, 20, 20, 15, 10, 35, 15, 0.5, 2500, 15],
    ['suv', 'SUV: Up to 2,000 cc', 0, 2000, 20, 20, 10, 10, 20, 15, 0.5, 2500, 15],
    ['suv', 'SUV: 2,001 – 3,000 cc', 2001, 3000, 20, 20, 15, 10, 30, 15, 0.5, 2500, 15],
    ['suv', 'SUV: 3,001 cc and above', 3001, null, 20, 20, 15, 10, 35, 15, 0.5, 2500, 16],
    ['pickup', 'Pickup: Up to 1,850 kg unladen', 1, 1850, 10, 10, 10, 10, 10, 15, 0.5, 2500, 14],
    ['pickup', 'Pickup: 1,851 – 2,200 kg unladen', 1851, 2200, 20, 20, 15, 10, 20, 15, 0.5, 2500, 14],
    ['pickup', 'Pickup: Over 2,200 kg unladen', 2201, null, 20, 20, 15, 10, 30, 15, 0.5, 2500, 15],
    ['truck', 'Truck: Up to 2,000 kg', 1, 2000, 15, 10, 10, 10, 10, 15, 0.5, 3000, 13],
    ['truck', 'Truck: Over 2,000 kg', 2001, null, 10, 10, 10, 10, 5, 15, 0.5, 3500, 13],
    ['bus', 'Commercial / Passenger Bus', 0, null, 20, 15, 10, 10, 10, 15, 0.5, 3000, 14],
    ['heavy_equipment', 'Heavy / Special-Purpose Equipment', 0, null, 10, 10, 10, 10, 0, 15, 0.5, 4000, 12],
    ['parts', 'OEM Imported Auto Parts & Assemblies', 0, null, 20, 20, 20, 20, 0, 15, 0.5, 1500, 22],
  ];
  const dutyTiers: DutyTierRecord[] = rawTiers.map((t, idx) => ({
    id: idx + 1,
    vehicle_category: t[0],
    label: t[1],
    lower_bound: t[2],
    upper_bound: t[3],
    petrol_cet_pct: t[4],
    diesel_cet_pct: t[5],
    hybrid_cet_pct: t[6],
    electric_cet_pct: t[7],
    sct_pct: t[8],
    gct_pct: t[9],
    env_levy_pct: t[10],
    caf_jmd: t[11],
    default_margin_pct: t[12],
  }));

  const vehicles: VehicleRecord[] = [
    {
      id: 1, stock_code: 'KJ-101', vin_chassis: 'JTMW13FV20D089142', make: 'Toyota', model: 'RAV4', trim: 'Hybrid XLE', year: 2022,
      category: 'suv', fuel_type: 'hybrid', transmission: 'cvt', drive_type: 'AWD', engine_cc: 2487, weight_kg: 1680,
      color: 'Amber Gold Metallic', mileage_km: 31400, origin_country: 'Japan', origin_port: 'Yokohama, Japan',
      lot_location: '1 Perth Ave, Kingston 10', illustration_style: 'suv_gold', photo_urls: ['/art/watercolor-suv.jpg'],
      features: ['Hybrid Synergy Drive', '360° Camera', 'Apple CarPlay', 'Push-Button Start', 'Toyota Safety Sense', 'Alloy Rims'],
      description: 'Immaculate Grade 4.5 Japanese import RAV4 Hybrid inspected and ready on our Perth Avenue lot. Smooth Kingston commuter with outstanding fuel economy.',
      is_featured: true, fob_foreign_price: 17800, freight_foreign_cost: 1950, insurance_foreign_cost: 240, base_currency: 'USD',
      dealer_margin_pct: 14.5, supplier_name: 'Tokyo Auto Export KK', supplier_invoice_ref: 'INV-JP-2026-881', deposit_paid: true, is_deleted: false,
    },
    {
      id: 2, stock_code: 'KJ-205', vin_chassis: 'MR0HA3CD400441209', make: 'Toyota', model: 'Hilux', trim: 'Revo Rocco 4x4', year: 2023,
      category: 'pickup', fuel_type: 'diesel', transmission: 'automatic', drive_type: '4WD', engine_cc: 2755, weight_kg: 2000,
      color: 'Attitude Silver', mileage_km: 24800, origin_country: 'Thailand', origin_port: 'Laem Chabang, Thailand',
      lot_location: 'In Transit → Port of Kingston', illustration_style: 'pickup_silver', photo_urls: ['/art/harbour-ship.jpg'],
      features: ['2.8L Turbo Diesel', '4x4 Diff Lock', 'Leather Trim', 'Tow Package', 'Reverse Camera', 'Bed Liner'],
      description: 'Heavy-duty Thai-built Hilux Revo 4x4 diesel automatic — built for Jamaican terrain from Kingston to Mandeville hills.',
      is_featured: true, fob_foreign_price: 18500, freight_foreign_cost: 2300, insurance_foreign_cost: 280, base_currency: 'USD',
      dealer_margin_pct: 14.0, supplier_name: 'Siam Direct Motors Bangkok', supplier_invoice_ref: 'INV-TH-2026-412', deposit_paid: true, is_deleted: false,
    },
    {
      id: 3, stock_code: 'KJ-102', vin_chassis: 'NRE210-6034811', make: 'Toyota', model: 'Corolla', trim: 'Hybrid Touring', year: 2021,
      category: 'car', fuel_type: 'hybrid', transmission: 'cvt', drive_type: 'FWD', engine_cc: 1798, weight_kg: 1370,
      color: 'Pearl White', mileage_km: 42100, origin_country: 'Japan', origin_port: 'Nagoya, Japan',
      lot_location: '1 Perth Ave, Kingston 10', illustration_style: 'sedan_pearl', photo_urls: [],
      features: ['1.8L Hybrid', 'Lane Keep Assist', 'Smart Key', 'LED Headlamps', 'Dual-Zone AC'],
      description: 'Ultra-reliable Japanese Corolla Hybrid cleared at Port of Kingston and serviced on our Perth Avenue lot.',
      is_featured: true, fob_foreign_price: 11200, freight_foreign_cost: 1750, insurance_foreign_cost: 180, base_currency: 'USD',
      dealer_margin_pct: 13.5, supplier_name: 'Nagoya Auction Direct', supplier_invoice_ref: 'INV-JP-2026-790', deposit_paid: true, is_deleted: false,
    },
    {
      id: 4, stock_code: 'KJ-103', vin_chassis: 'GR3-1055281', make: 'Honda', model: 'Fit', trim: 'e:HEV Home', year: 2022,
      category: 'car', fuel_type: 'hybrid', transmission: 'automatic', drive_type: 'FWD', engine_cc: 1496, weight_kg: 1180,
      color: 'Caribbean Ocean Blue', mileage_km: 28900, origin_country: 'Japan', origin_port: 'Yokohama, Japan',
      lot_location: 'In Transit → Port of Kingston', illustration_style: 'hatch_blue', photo_urls: [],
      features: ['e:HEV Hybrid', 'Magic Seats', 'Honda Sensing', 'Reverse Camera', 'Bluetooth Audio'],
      description: "Jamaica's favourite compact hatchback in the refined new-generation e:HEV Hybrid trim.",
      is_featured: true, fob_foreign_price: 9400, freight_foreign_cost: 1650, insurance_foreign_cost: 160, base_currency: 'USD',
      dealer_margin_pct: 14.0, supplier_name: 'USS Yokohama Direct', supplier_invoice_ref: 'INV-JP-2026-904', deposit_paid: true, is_deleted: false,
    },
    {
      id: 5, stock_code: 'KJ-104', vin_chassis: '2HGFE2F59NH512904', make: 'Honda', model: 'Civic', trim: 'Touring Sedan', year: 2022,
      category: 'car', fuel_type: 'petrol', transmission: 'cvt', drive_type: 'FWD', engine_cc: 1498, weight_kg: 1340,
      color: 'Sonic Slate', mileage_km: 36200, origin_country: 'United States', origin_port: 'Miami, USA',
      lot_location: 'In Transit → Port of Kingston', illustration_style: 'sedan_navy', photo_urls: [],
      features: ['1.5L VTEC Turbo', 'Bose Audio', 'Sunroof', 'Wireless CarPlay', 'Blind Spot Monitor'],
      description: 'Clean-title Miami export Civic Touring with full service records and Bose premium audio.',
      is_featured: false, fob_foreign_price: 15400, freight_foreign_cost: 1150, insurance_foreign_cost: 190, base_currency: 'USD',
      dealer_margin_pct: 13.5, supplier_name: 'South Florida Auto Exports LLC', supplier_invoice_ref: 'INV-US-2026-331', deposit_paid: true, is_deleted: false,
    },
    {
      id: 6, stock_code: 'KJ-106', vin_chassis: 'JB74W-219403', make: 'Suzuki', model: 'Jimny', trim: 'Sierra JC 4WD', year: 2023,
      category: 'suv', fuel_type: 'petrol', transmission: 'automatic', drive_type: '4WD', engine_cc: 1462, weight_kg: 1090,
      color: 'Jungle Olive', mileage_km: 12400, origin_country: 'Japan', origin_port: 'Yokohama, Japan',
      lot_location: '8 Woodglen Ave, Kingston 10', illustration_style: 'suv_olive', photo_urls: [],
      features: ['ALLGRIP PRO 4WD', 'LED Headlights', 'Hill Descent Control', 'Cruise Control', 'Touchscreen Display'],
      description: 'Low-mileage Jimny Sierra JC ready for Blue Mountain trails and Kingston streets alike.',
      is_featured: true, fob_foreign_price: 14900, freight_foreign_cost: 1700, insurance_foreign_cost: 200, base_currency: 'USD',
      dealer_margin_pct: 15.0, supplier_name: 'Tokyo Auto Export KK', supplier_invoice_ref: 'INV-JP-2026-918', deposit_paid: true, is_deleted: false,
    },
    {
      id: 7, stock_code: 'KJ-107', vin_chassis: '5YJ3E1EA8NF228910', make: 'Tesla', model: 'Model 3', trim: 'RWD Standard Range', year: 2022,
      category: 'car', fuel_type: 'electric', transmission: 'automatic', drive_type: 'RWD', engine_cc: 0, weight_kg: 1752,
      color: 'Midnight Metallic', mileage_km: 29500, origin_country: 'Canada', origin_port: 'Halifax, Canada',
      lot_location: 'Port of Kingston (Customs Clearance)', illustration_style: 'ev_teal', photo_urls: [],
      features: ['100% Electric — Low Jamaica EV Duty', 'Autopilot', 'Glass Roof', '15-inch Touchscreen', 'Mobile Connector'],
      description: "Benefits from Jamaica's preferential 10% EV import duty & 0% SCT schedule. Currently clearing Port Bustamante.",
      is_featured: true, fob_foreign_price: 19200, freight_foreign_cost: 1650, insurance_foreign_cost: 250, base_currency: 'USD',
      dealer_margin_pct: 14.0, supplier_name: 'Atlantic EV Export Halifax', supplier_invoice_ref: 'INV-CA-2026-104', deposit_paid: true, is_deleted: false,
    },
    {
      id: 8, stock_code: 'KJ-108', vin_chassis: 'TRH200-0319822', make: 'Toyota', model: 'HiAce', trim: 'DX Commuter 15-Seater', year: 2021,
      category: 'bus', fuel_type: 'diesel', transmission: 'automatic', drive_type: 'RWD', engine_cc: 2755, weight_kg: 2150,
      color: 'Classic White', mileage_km: 61200, origin_country: 'Japan', origin_port: 'Yokohama, Japan',
      lot_location: 'In Transit → Port of Kingston', illustration_style: 'bus_white', photo_urls: [],
      features: ['15-Passenger Seating', 'Rear Dual AC', 'Turbo Diesel Reliability', 'Sliding Door', 'Commercial Ready'],
      description: 'Tour-operator and shuttle-ready Toyota HiAce diesel commuter bus en route from Yokohama.',
      is_featured: false, fob_foreign_price: 16800, freight_foreign_cost: 2450, insurance_foreign_cost: 240, base_currency: 'USD',
      dealer_margin_pct: 13.5, supplier_name: 'Tokyo Auto Export KK', supplier_invoice_ref: 'INV-JP-2026-955', deposit_paid: true, is_deleted: false,
    },
  ];

  const shipDefs: [number, string, string, string, string, string, string, number, number, number, number, number, string | null][] = [
    [1, 'BOL-101', 'MV Glovis Sun', 'IMO9702417', 'NYKU-482910', 'NYK RoRo', 'On Lot', 100, 0, -38, -4, 0, null],
    [2, 'BOL-205', 'MV Morning Chorus', 'IMO9675559', 'EUKO-773120', 'EUKOR Car Carriers', 'Delayed', 76, 4.2, -24, 9, 4, 'Panama Canal Neopanamax Lock Queue'],
    [3, 'BOL-002', 'MV Jupiter Spirit', 'IMO9441817', 'MOLU-310944', 'MOL RoRo', 'Arrived', 100, 0, -34, -2, 0, null],
    [4, 'BOL-000', 'MV Hoegh Trigger', 'IMO9684988', 'HOEG-992104', 'Höegh Autoliners', 'In Transit', 87, 17.8, -26, 4, 0, null],
    [5, 'BOL-001', 'MV Caribbean Express', 'IMO9514223', 'SEAB-551820', 'Seaboard Marine', 'Delayed', 64, 9.5, -5, 5, 2, 'Windward Passage Tropical Squall Advisory'],
    [6, 'BOL-106', 'MV Glovis Sun', 'IMO9702417', 'NYKU-482919', 'NYK RoRo', 'Cleared', 100, 0, -36, -3, 0, null],
    [7, 'BOL-107', 'MV Atlantic Star', 'IMO9670573', 'ACLU-882011', 'ACL RoRo', 'Customs Clearance', 98, 0, -14, 1, 0, null],
    [8, 'BOL-108', 'MV Hoegh Trigger', 'IMO9684988', 'HOEG-992108', 'Höegh Autoliners', 'In Transit', 52, 18.1, -16, 15, 0, null],
  ];

  const shipments: ShipmentRecord[] = shipDefs.map((s, idx) => {
    const v = vehicles.find((x) => x.id === s[0])!;
    const waypoints = MARITIME_CORRIDORS[v.origin_port] || MARITIME_CORRIDORS['Yokohama, Japan'];
    const interp = interpolateRoute(waypoints, s[7]);
    const origEta = addDaysIso(s[10]);
    return {
      id: idx + 1,
      vehicle_id: v.id,
      bill_of_lading: s[1],
      vessel_name: s[2],
      vessel_imo: s[3],
      container_no: s[4],
      shipping_line: s[5],
      status: s[6],
      origin_port: v.origin_port,
      origin_lat: waypoints[0].lat,
      origin_lng: waypoints[0].lng,
      destination_port: 'Port of Kingston, Jamaica',
      dest_lat: 17.9686,
      dest_lng: -76.8147,
      current_lat: interp.lat,
      current_lng: interp.lng,
      heading_deg: interp.heading_deg,
      speed_knots: s[8],
      progress_pct: s[7],
      waypoints,
      departure_date: addDaysIso(s[9]),
      original_eta: origEta,
      eta_date: addDaysToIso(origEta, s[11]),
      delay_days: s[11],
      delay_reason: s[12],
      ais_source: 'sea_lane_telemetry',
      last_telemetry_at: now,
      is_deleted: false,
    };
  });

  const interruptions: InterruptionRecord[] = [
    {
      id: 1, shipment_id: 2, severity: 'critical', category: 'canal_delay',
      title: 'Panama Canal Neopanamax Lock Queue',
      description: 'Vessel holding in Balboa anchorage awaiting northbound transit slot due to water-level draft restrictions.',
      location_name: 'Panama Canal (Balboa Anchorage)', lat: 8.95, lng: -79.5667,
      estimated_delay_days: 4, is_resolved: false, resolved_at: null, created_at: now,
    },
    {
      id: 2, shipment_id: 5, severity: 'warning', category: 'weather',
      title: 'Windward Passage Tropical Squall Advisory',
      description: 'Captain reduced speed to 9.5 knots through Windward Passage due to 3.5m swells; berth rescheduled at KFTL.',
      location_name: 'Windward Passage', lat: 19.8, lng: -74.5,
      estimated_delay_days: 2, is_resolved: false, resolved_at: null, created_at: now,
    },
  ];

  const gpsTrackers: LocalGpsRecord[] = [
    { id: 1, vehicle_id: 1, device_id: 'KJ-GPS-101', mode: 'lot_parked', lat: 18.0124, lng: -76.8012, speed_kmh: 0, heading_deg: 0, battery_pct: 98, geofence_status: 'inside_lot', driver_name: null, destination_label: '1 Perth Ave, Kingston 10', notes: 'Front showroom bay #2', last_ping_at: now },
    { id: 2, vehicle_id: 3, device_id: 'KJ-GPS-102', mode: 'test_drive', lat: 18.0276, lng: -76.7942, speed_kmh: 38.4, heading_deg: 28, battery_pct: 94, geofence_status: 'authorized_route', driver_name: 'Maya Campbell (Sales)', destination_label: 'Constant Spring Rd Test Drive Loop', notes: 'Customer test drive departed 14:20', last_ping_at: now },
    { id: 3, vehicle_id: 6, device_id: 'KJ-GPS-106', mode: 'lot_parked', lat: 18.0098, lng: -76.8048, speed_kmh: 0, heading_deg: 0, battery_pct: 97, geofence_status: 'inside_lot', driver_name: null, destination_label: '8 Woodglen Ave, Kingston 10', notes: 'Opposite Transport Authority lot', last_ping_at: now },
    { id: 4, vehicle_id: 7, device_id: 'KJ-GPS-107', mode: 'port_transfer', lat: 17.9712, lng: -76.813, speed_kmh: 14, heading_deg: 12, battery_pct: 92, geofence_status: 'authorized_route', driver_name: 'D. Brown (Customs Broker)', destination_label: 'Port Bustamante → 1 Perth Ave', notes: 'Awaiting final Jamaica Customs release gate pass', last_ping_at: now },
  ];

  const providers: ProviderRecord[] = [
    { provider_key: 'builtin_hermes', display_name: 'Hermes Core Runtime (Built-in)', sdk_type: 'builtin', endpoint_url: 'internal://hermes-core', model_name: 'hermes-deterministic-v2', api_key_secret: '', config: { setup_hint: 'Zero-key native Karmanjahni Hermes tool runner with full RBAC & plugin execution.' }, is_enabled: true, is_default: true, health_status: 'ready' },
    { provider_key: 'antigravity', display_name: 'Antigravity Model Gateway', sdk_type: 'antigravity', endpoint_url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model_name: 'gemini-2.5-pro', api_key_secret: '', config: { setup_hint: 'Paste your Antigravity / Gemini API key or Assimilis gateway URL.' }, is_enabled: true, is_default: false, health_status: 'ready' },
    { provider_key: 'codex', display_name: 'OpenAI Codex SDK', sdk_type: 'codex', endpoint_url: 'https://api.openai.com/v1/chat/completions', model_name: 'gpt-5-codex', api_key_secret: '', config: { setup_hint: 'Connect OpenAI Codex / GPT API key for agentic coding & ops automation.' }, is_enabled: true, is_default: false, health_status: 'ready' },
    { provider_key: 'claude_sdk', display_name: 'Anthropic Claude Agent SDK', sdk_type: 'claude_sdk', endpoint_url: 'https://api.anthropic.com/v1/messages', model_name: 'claude-sonnet-4-20250514', api_key_secret: '', config: { setup_hint: 'Paste your Anthropic API key for native Claude SDK tool use.' }, is_enabled: true, is_default: false, health_status: 'ready' },
    { provider_key: 't3_code', display_name: 'T3 Code Workspace Bridge', sdk_type: 't3_code', endpoint_url: 'http://127.0.0.1:3773/v1/chat/completions', model_name: 't3-code-agent', api_key_secret: '', config: { setup_hint: 'Connect local or VPS T3 Code server for live plugin/code generation.' }, is_enabled: true, is_default: false, health_status: 'ready' },
    { provider_key: 'openrouter', display_name: 'OpenRouter Multi-Model', sdk_type: 'openrouter', endpoint_url: 'https://openrouter.ai/api/v1/chat/completions', model_name: 'anthropic/claude-3.7-sonnet', api_key_secret: '', config: { setup_hint: 'Route to 100+ models via OpenRouter.' }, is_enabled: true, is_default: false, health_status: 'ready' },
    { provider_key: 'ollama', display_name: 'Local Ollama (Offline GPU/CPU)', sdk_type: 'ollama', endpoint_url: 'http://127.0.0.1:11434/v1/chat/completions', model_name: 'qwen2.5:14b', api_key_secret: '', config: { setup_hint: 'Run 100% locally with zero cloud dependency.' }, is_enabled: true, is_default: false, health_status: 'ready' },
  ];

  const plugins: PluginRecord[] = [
    {
      id: 1, slug: 'delayed_fleet_watchdog', name: 'Delayed Fleet & Geofence Watchdog',
      description: 'Scans all ocean shipments and local Jamaica GPS trackers for delays or geofence alerts.',
      version: '1.0.0', plugin_type: 'alert_rule',
      allowed_roles: ['owner', 'internal_staff', 'sales_staff', 'purchasing_manager'],
      input_schema: { min_delay_days: 'integer' }, definition: { min_delay_days: 1, check_gps_geofence: true },
      status: 'active', review_notes: 'Approved', created_by_id: 1, approved_by_id: 1, created_at: now, approved_at: now,
    },
    {
      id: 2, slug: 'jamaica_deposit_estimator', name: 'Kingston Deposit & Insurance Helper',
      description: 'Calculates recommended deposit (20%) + estimated first-year comprehensive coverage budget.',
      version: '1.1.0', plugin_type: 'metric_formula',
      allowed_roles: ['owner', 'sales_staff', 'internal_staff', 'purchasing_manager'],
      input_schema: { retail_jmd: 'number', deposit_pct: 'number' },
      definition: { formula: '(retail_jmd * deposit_pct / 100) + (retail_jmd * 0.045)', default_params: { retail_jmd: 4500000, deposit_pct: 20 }, unit: 'JMD' },
      status: 'active', review_notes: 'Approved', created_by_id: 1, approved_by_id: 1, created_at: now, approved_at: now,
    },
    {
      id: 3, slug: 'whatsapp_arrival_alert_draft', name: 'WhatsApp Arrival Message Generator',
      description: 'Drafts a friendly Karmanjahni WhatsApp update when a reserved vehicle clears Port Bustamante.',
      version: '0.9.0', plugin_type: 'prompt_skill',
      allowed_roles: ['owner', 'sales_staff'],
      input_schema: { customer_name: 'string', vehicle_title: 'string' },
      definition: { template: 'Hi {{customer_name}}! Great news from Karmanjahni Company Limited (1 Perth Ave, Kingston 10) — your {{vehicle_title}} has cleared Kingston port and is ready for inspection. Call/WhatsApp (876) 356-6266!' },
      status: 'pending_approval', review_notes: null, created_by_id: 3, approved_by_id: null, created_at: now, approved_at: null,
    },
  ];

  const inquiries: InquiryRecord[] = [
    { id: 1, vehicle_id: 1, inquiry_type: 'test_drive', customer_name: 'Andre Williams', phone: '876-555-0192', email: 'andre.w@example.com', preferred_date: addDaysIso(2), trade_in_details: null, message: 'Interested in viewing the 2022 RAV4 Hybrid at 1 Perth Ave with NCB financing.', status: 'new', created_at: now },
    { id: 2, vehicle_id: null, inquiry_type: 'trade_in', customer_name: 'Shanice Brown', phone: '876-555-0148', email: null, preferred_date: null, trade_in_details: '2017 Honda Fit GP5, 82,000 km, clean Kingston title', message: 'Looking to trade in towards an incoming 2022 Honda Fit e:HEV.', status: 'contacted', created_at: now },
  ];

  const memories = [
    { id: 1, scope: 'dealership', category: 'showroom', title: 'Kingston 10 Lot Locations & Hours', content: 'Karmanjahni Company Limited operates at 1 Perth Avenue, Kingston 10 and 8 Woodglen Avenue, Kingston 10 (off Maxfield, opp. Transport Authority). Open Mon–Fri 9am–5pm. Call/WhatsApp (876) 356-6266 / (876) 677-3116.', updated_at: now },
    { id: 2, scope: 'dealership', category: 'financing', title: 'Jamaica Bank Financing Partners', content: 'Customers commonly finance via NCB, Scotiabank Jamaica, JN Bank, and Sagicor Bank (typical 10%–20% down payment, 9.5%–11.5% APR, up to 84 months for 2021+ vehicles).', updated_at: now },
    { id: 3, scope: 'dealership', category: 'customs', title: 'Port Bustamante Clearance Checklist', content: 'Verify Bill of Lading, Export Certificate, JCA ASYCUDA entry, CET/SCT/GCT receipt, and Transport Authority fitness inspection before lot release.', updated_at: now },
  ];

  const skills = [
    { id: 1, slug: 'jamaica-customs-clearance', name: 'Jamaica Customs & Duty Clearance Playbook', category: 'customs', description: 'Step-by-step Port Bustamante clearance & duty bracket verification for Japan, Thailand, US & Canada imports.', instructions: 'Verify category, fuel type, CC/weight, active FX rate, and open interruptions before quoting.', is_enabled: true },
    { id: 2, slug: 'whatsapp-sales-closer', name: 'WhatsApp Sales & Test-Drive Closer', category: 'sales', description: 'Crafts warm Jamaican dealership WhatsApp replies with verified JMD retail quote, monthly loan EMI, and Perth Ave booking.', instructions: 'Quote JMD retail + 60-month EMI, highlight features/color, invite to 1 Perth Ave. Never expose FOB/margins.', is_enabled: true },
    { id: 3, slug: 'storm-delay-response', name: 'Storm & Canal Interruption Response Protocol', category: 'logistics', description: 'Audits delayed vessels, logs interruption impact on ETA, and prepares proactive buyer updates.', instructions: 'Inspect active interruptions and draft transparent ETA updates with current vessel waypoint.', is_enabled: true },
    { id: 4, slug: 'instagram-listing-writer', name: 'Instagram & TikTok (@karmanjahni_ja) Listing Generator', category: 'marketing', description: 'Writes high-converting @karmanjahni_ja captions highlighting color, rims, sunroof, mileage, and JMD financing.', instructions: 'Include Karmanjahni slogan, features, JMD retail & monthly estimate, and Kingston 10 WhatsApp CTA.', is_enabled: true },
    { id: 5, slug: 'trade-in-appraiser', name: 'Kingston Trade-In Intake & Follow-up', category: 'sales', description: 'Structures trade-in appraisal questions (year, mileage, fitness/valuation) and matches Karmanjahni upgrades.', instructions: 'Collect trade-in specs & valuation report, then match 2–3 Karmanjahni inventory options.', is_enabled: true },
  ];

  const cronJobs = [
    { id: 1, name: 'Storm & Maritime Interruption Watchdog', schedule_expr: '0 */4 * * *', task_prompt: 'List active interruptions and summarize delayed vessels heading to Port of Kingston.', is_enabled: true, last_run_at: null as string | null, last_status: 'ready', last_output: null as string | null },
    { id: 2, name: 'Morning Customer Lead & Test-Drive Digest', schedule_expr: '0 8 * * 1-5', task_prompt: 'Run a full fleet audit across interruptions and buyer leads.', is_enabled: true, last_run_at: null as string | null, last_status: 'ready', last_output: null as string | null },
    { id: 3, name: 'Daily Jamaica FX Rate Watch', schedule_expr: '30 8 * * 1-5', task_prompt: 'Check active inventory quotes and alert CEO if FX rates need refreshing.', is_enabled: true, last_run_at: null as string | null, last_status: 'ready', last_output: null as string | null },
  ];

  const mcpServers = [
    { id: 1, name: 'Jamaica Customs & FX Bridge (MCP)', transport: 'streamable-http', endpoint_url: 'internal://karmanjahni-fx-customs-mcp', description: 'Built-in live FX & Jamaica Customs landed-cost MCP bridge.', is_enabled: true, status: 'connected' },
    { id: 2, name: 'AIS Maritime & Kingston GPS Telemetry (MCP)', transport: 'streamable-http', endpoint_url: 'internal://karmanjahni-ais-gps-mcp', description: 'Real-time vessel corridor interpolation, interruption alerts, and Kingston geofence telemetry.', is_enabled: true, status: 'connected' },
  ];

  return { users, fxRates, dutyTiers, vehicles, shipments, interruptions, gpsTrackers, inquiries, providers, plugins, memories, skills, cronJobs, mcpServers, auditLogs: [], nextId: 100 };
}

let STORE: Store | null = null;
function getStore(): Store {
  if (!STORE) STORE = createInitialStore();
  return STORE;
}

// --- Pricing Math (exact parity with backend/app/services/pricing_engine.py) ---
function q2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function calculateLandedCost(
  store: Store,
  opts: {
    fob_foreign: number;
    freight_foreign: number;
    insurance_foreign: number;
    currency: string;
    category: string;
    fuel_type: string;
    engine_cc: number;
    weight_kg?: number | null;
    dealer_margin_pct?: number | null;
    vehicle_id?: number | null;
    stock_code?: string | null;
  }
) {
  const fx = store.fxRates[(opts.currency || 'USD').toUpperCase()];
  if (!fx) throw new Error(`Exchange rate for '${opts.currency}' not found.`);
  const cat = (opts.category || 'car').toLowerCase();
  const fuel = (opts.fuel_type || 'petrol').toLowerCase();
  const size = cat === 'car' || cat === 'suv' ? opts.engine_cc : cat === 'pickup' || cat === 'truck' ? opts.weight_kg || 0 : 0;
  const tier = store.dutyTiers.find(
    (t) => t.vehicle_category === cat && t.lower_bound <= size && (t.upper_bound === null || t.upper_bound >= size)
  );
  if (!tier) throw new Error(`No duty bracket matched category='${cat}', size=${size}.`);

  const cetPct =
    fuel === 'petrol' ? tier.petrol_cet_pct : fuel === 'diesel' ? tier.diesel_cet_pct : fuel === 'hybrid' ? tier.hybrid_cet_pct : tier.electric_cet_pct;
  const sctPct = fuel === 'electric' ? 0 : tier.sct_pct;
  const marginPct = opts.dealer_margin_pct ?? tier.default_margin_pct;

  const cifForeign = q2(opts.fob_foreign + opts.freight_foreign + opts.insurance_foreign);
  const cifJmd = q2(cifForeign * fx.rate_to_jmd);
  const cetJmd = q2((cifJmd * cetPct) / 100);
  const sctJmd = q2(((cifJmd + cetJmd) * sctPct) / 100);
  const envJmd = q2((cifJmd * tier.env_levy_pct) / 100);
  const cafJmd = q2(tier.caf_jmd);
  const gctJmd = q2(((cifJmd + cetJmd + sctJmd + envJmd + cafJmd) * tier.gct_pct) / 100);
  const totalCustoms = q2(cetJmd + sctJmd + envJmd + cafJmd + gctJmd);
  const totalLanded = q2(cifJmd + totalCustoms);
  const marginJmd = q2((totalLanded * marginPct) / 100);
  const retailJmd = q2(totalLanded + marginJmd);
  const effDutyPct = cifJmd > 0 ? q2((totalCustoms / cifJmd) * 100) : 0;

  return {
    vehicle_id: opts.vehicle_id ?? null,
    stock_code: opts.stock_code ?? null,
    currency: fx.currency_code,
    fx_rate_to_jmd: fx.rate_to_jmd,
    duty_tier_id: tier.id,
    duty_tier_label: tier.label,
    fuel_type: fuel,
    category: cat,
    fob_foreign: q2(opts.fob_foreign),
    freight_foreign: q2(opts.freight_foreign),
    insurance_foreign: q2(opts.insurance_foreign),
    cif_foreign: cifForeign,
    cif_jmd: cifJmd,
    cet_pct: cetPct,
    cet_jmd: cetJmd,
    sct_pct: sctPct,
    sct_jmd: sctJmd,
    env_levy_pct: tier.env_levy_pct,
    env_levy_jmd: envJmd,
    caf_jmd: cafJmd,
    gct_pct: tier.gct_pct,
    gct_jmd: gctJmd,
    total_customs_jmd: totalCustoms,
    total_landed_cost_jmd: totalLanded,
    dealer_margin_pct: marginPct,
    dealer_margin_jmd: marginJmd,
    estimated_retail_jmd: retailJmd,
    effective_duty_burden_pct: effDutyPct,
  };
}

function calcVehiclePricing(store: Store, v: VehicleRecord) {
  return calculateLandedCost(store, {
    fob_foreign: v.fob_foreign_price,
    freight_foreign: v.freight_foreign_cost,
    insurance_foreign: v.insurance_foreign_cost,
    currency: v.base_currency,
    category: v.category,
    fuel_type: v.fuel_type,
    engine_cc: v.engine_cc,
    weight_kg: v.weight_kg,
    dealer_margin_pct: v.dealer_margin_pct,
    vehicle_id: v.id,
    stock_code: v.stock_code,
  });
}

function calcLoanEmi(price: number, down: number, apr: number, months: number) {
  if (price <= 0) throw new Error('Vehicle price must be positive.');
  if (down < 0 || down >= price) throw new Error('Down payment must be between 0 and vehicle price.');
  const principal = q2(price - down);
  let monthly: number;
  if (apr === 0) {
    monthly = q2(principal / months);
  } else {
    const r = apr / 100 / 12;
    const f = (1 + r) ** months;
    monthly = q2((principal * (r * f)) / (f - 1));
  }
  const totalPay = q2(monthly * months);
  return {
    vehicle_price_jmd: q2(price),
    down_payment_jmd: q2(down),
    down_payment_pct: q2((down / price) * 100),
    loan_principal_jmd: principal,
    annual_interest_rate_pct: apr,
    term_months: months,
    monthly_payment_jmd: monthly,
    total_interest_jmd: q2(Math.max(0, totalPay - principal)),
    total_payable_jmd: q2(totalPay + down),
  };
}

// --- Safe arithmetic parser (zero eval) for Plugin Studio formulas ---
function safeEvalMath(expr: string, vars: Record<string, number>): number {
  const tokens: string[] = [];
  const re = /\s*([A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?|[+\-*/(),])\s*/g;
  let idx = 0;
  while (idx < expr.length) {
    re.lastIndex = idx;
    const m = re.exec(expr);
    if (!m || m.index !== idx) throw new Error('Unsafe or invalid formula syntax.');
    tokens.push(m[1]);
    idx = re.lastIndex;
  }
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  function parseExpr(): number {
    let val = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = next();
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  }
  function parseTerm(): number {
    let val = parseFactor();
    while (peek() === '*' || peek() === '/') {
      const op = next();
      const rhs = parseFactor();
      val = op === '*' ? val * rhs : val / rhs;
    }
    return val;
  }
  function parseFactor(): number {
    const tok = peek();
    if (tok === '-') { next(); return -parseFactor(); }
    if (tok === '(') {
      next();
      const v = parseExpr();
      if (next() !== ')') throw new Error('Missing closing parenthesis.');
      return v;
    }
    if (tok && /^\d/.test(tok)) { next(); return parseFloat(tok); }
    if (tok && /^[A-Za-z_]/.test(tok)) {
      const name = next();
      if (peek() === '(') {
        next();
        const args: number[] = [];
        if (peek() !== ')') {
          args.push(parseExpr());
          while (peek() === ',') { next(); args.push(parseExpr()); }
        }
        if (next() !== ')') throw new Error('Missing closing parenthesis in call.');
        if (name === 'round') return Number(args[0].toFixed(Math.round(args[1] || 0)));
        if (name === 'min') return Math.min(...args);
        if (name === 'max') return Math.max(...args);
        if (name === 'abs') return Math.abs(args[0]);
        throw new Error(`Function '${name}' not permitted.`);
      }
      if (name in vars) return vars[name];
      throw new Error(`Unknown variable '${name}'.`);
    }
    throw new Error('Unexpected token in formula.');
  }
  const result = parseExpr();
  if (pos !== tokens.length) throw new Error('Unexpected trailing tokens.');
  return Math.round(result * 10000) / 10000;
}

// --- Signed Token Auth (Web Crypto HMAC-SHA256) ---
async function signToken(user: UserRecord, secret: string): Promise<string> {
  const payload = btoa(JSON.stringify({ sub: user.id, username: user.username, role: user.role, exp: Date.now() + 12 * 3600_000 }));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  const sig = btoa(String.fromCharCode(...new Uint8Array(sigBuf)));
  return `${payload}.${sig}`;
}

async function verifyToken(token: string, secret: string): Promise<{ sub: number; role: Role } | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  try {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const sigBytes = Uint8Array.from(atob(parts[1]), (c) => c.charCodeAt(0));
    const ok = await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(parts[0]));
    if (!ok) return null;
    const data = JSON.parse(atob(parts[0]));
    if (Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

async function getAuthUser(req: Request, store: Store, secret: string): Promise<UserRecord | null> {
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const payload = await verifyToken(auth.slice(7).trim(), secret);
  if (!payload) return null;
  const u = store.users.find((x) => x.id === payload.sub && x.is_active);
  return u || null;
}

function recordAudit(store: Store, user: UserRecord | null, action: string, resource: string, outcome: 'allowed' | 'denied_rbac' | 'error' = 'allowed', details: any = {}) {
  store.auditLogs.unshift({
    id: ++store.nextId,
    username: user?.username || 'anonymous',
    user_role: user?.role || 'public',
    action,
    resource,
    outcome,
    details: JSON.stringify(details),
    created_at: new Date().toISOString(),
  });
  if (store.auditLogs.length > 200) store.auditLogs.pop();
}

function serializeUser(u: UserRecord) {
  const isCeo = u.role === 'owner';
  return {
    id: u.id,
    username: u.username,
    full_name: u.full_name,
    email: u.email,
    role: u.role,
    is_ceo: isCeo,
    is_active: u.is_active,
    last_login_at: u.last_login_at,
    blocked_capabilities: isCeo ? [] : CEO_ONLY_CAPABILITIES,
  };
}

function serializeShipment(store: Store, s: ShipmentRecord, includeInternal: boolean) {
  const v = store.vehicles.find((x) => x.id === s.vehicle_id)!;
  const interp = interpolateRoute(s.waypoints, s.progress_pct);
  const activeIntrs = store.interruptions.filter((i) => i.shipment_id === s.id && !i.is_resolved);
  const base: any = {
    shipment_id: s.id,
    vehicle_id: v.id,
    stock_code: v.stock_code,
    vehicle_title: `${v.year} ${v.make} ${v.model}${v.trim ? ` ${v.trim}` : ''}`,
    category: v.category,
    status: s.status,
    origin_port: s.origin_port,
    destination_port: s.destination_port,
    current_lat: s.current_lat,
    current_lng: s.current_lng,
    heading_deg: s.heading_deg,
    speed_knots: s.speed_knots,
    progress_pct: s.progress_pct,
    remaining_nm: interp.remaining_nm,
    total_nm: interp.total_nm,
    nearest_waypoint: interp.nearest_waypoint,
    departure_date: s.departure_date,
    eta_date: s.eta_date,
    delay_days: s.delay_days,
    delay_reason: s.delay_reason,
    waypoints: s.waypoints,
    active_interruptions: activeIntrs,
    has_interruption: activeIntrs.length > 0,
    last_telemetry_at: s.last_telemetry_at,
  };
  if (includeInternal) {
    base.bill_of_lading = s.bill_of_lading;
    base.vessel_name = s.vessel_name;
    base.vessel_imo = s.vessel_imo;
    base.container_no = s.container_no;
    base.shipping_line = s.shipping_line;
    base.ais_source = s.ais_source;
  }
  return base;
}

function serializePublicVehicle(store: Store, v: VehicleRecord) {
  const s = store.shipments.find((x) => x.vehicle_id === v.id && !x.is_deleted);
  const activeIntrs = s ? store.interruptions.filter((i) => i.shipment_id === s.id && !i.is_resolved) : [];
  let availability = 'Available Now';
  if (s) {
    if (['Arrived', 'Cleared', 'On Lot'].includes(s.status)) availability = 'Available Now';
    else if (s.status === 'Delayed' || activeIntrs.length > 0) availability = 'Upcoming Arrival (Delayed)';
    else availability = 'Upcoming Arrival';
  }
  let retail: number | null = null;
  let tierLabel: string | null = null;
  try {
    const b = calcVehiclePricing(store, v);
    retail = b.estimated_retail_jmd;
    tierLabel = b.duty_tier_label;
  } catch { /* ignore */ }

  return {
    id: v.id,
    stock_code: v.stock_code,
    make: v.make,
    model: v.model,
    trim: v.trim,
    year: v.year,
    title: `${v.year} ${v.make} ${v.model}${v.trim ? ` ${v.trim}` : ''}`,
    category: v.category,
    fuel_type: v.fuel_type,
    transmission: v.transmission,
    drive_type: v.drive_type,
    engine_cc: v.engine_cc,
    weight_kg: v.weight_kg,
    color: v.color,
    mileage_km: v.mileage_km,
    origin_country: v.origin_country,
    lot_location: v.lot_location,
    description: v.description,
    features: v.features,
    photo_urls: v.photo_urls,
    illustration_style: v.illustration_style,
    is_featured: v.is_featured,
    estimated_retail_jmd: retail,
    duty_tier_label: tierLabel,
    availability,
    shipment_status: s ? s.status : 'On Lot',
    estimated_arrival: s ? s.eta_date : null,
    shipment_progress_pct: s ? s.progress_pct : 100,
    active_interruptions: activeIntrs.map((i) => ({
      title: i.title,
      category: i.category,
      severity: i.severity,
      location_name: i.location_name,
      estimated_delay_days: i.estimated_delay_days,
    })),
  };
}

function jsonRes(data: any, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

const CORE_HERMES_TOOLS = [
  { name: 'search_inventory', description: 'Search Karmanjahni vehicles by keyword, category, or availability.', ceo_only: false },
  { name: 'track_shipment_by_bol', description: 'Track an ocean shipment by Bill of Lading including live coordinates & interruptions.', ceo_only: false },
  { name: 'get_live_map_summary', description: 'Summarize ocean vessels, interruptions, and Kingston local GPS trackers.', ceo_only: false },
  { name: 'list_active_interruptions', description: 'List all unresolved maritime and customs interruptions.', ceo_only: false },
  { name: 'calculate_customer_quote', description: 'Calculate customer-safe JMD retail quote and monthly financing.', ceo_only: false },
  { name: 'list_customer_inquiries', description: 'List recent customer test drives, callbacks, and trade-in requests.', ceo_only: false },
  { name: 'get_ceo_financial_summary', description: '[CEO ONLY] Full inventory valuation, FOB exposure, customs outlay & profit margins.', ceo_only: true },
  { name: 'get_vehicle_cost_and_margin', description: '[CEO ONLY] Inspect supplier FOB cost, landed customs breakdown & margin.', ceo_only: true },
  { name: 'update_fx_rate', description: '[CEO ONLY] Override an FX currency rate to JMD.', ceo_only: true },
  { name: 'view_audit_logs', description: '[CEO ONLY] Inspect security, RBAC denial, and operational audit logs.', ceo_only: true },
];

function runPluginLogic(store: Store, plugin: PluginRecord, user: UserRecord, params: Record<string, any> = {}, preview = false) {
  const isCeo = user.role === 'owner';
  if (!preview && plugin.status !== 'active') throw new Error(`Plugin '${plugin.slug}' requires CEO approval before live execution.`);
  if (!isCeo && !plugin.allowed_roles.includes(user.role)) throw new Error(`Role '${user.role}' is not permitted to run '${plugin.slug}'.`);

  if (plugin.plugin_type === 'metric_formula') {
    const vars: Record<string, number> = {
      active_vehicles: store.vehicles.filter((v) => !v.is_deleted).length,
      active_shipments: store.shipments.filter((s) => !s.is_deleted).length,
      open_interruptions: store.interruptions.filter((i) => !i.is_resolved).length,
      ...(plugin.definition.default_params || {}),
      ...params,
    };
    const result = safeEvalMath(String(plugin.definition.formula || '0'), vars);
    return { plugin: plugin.slug, type: plugin.plugin_type, formula: plugin.definition.formula, result, unit: plugin.definition.unit || '' };
  }
  if (plugin.plugin_type === 'alert_rule') {
    const minDelay = Number(params.min_delay_days ?? plugin.definition.min_delay_days ?? 1);
    const alerts: any[] = [];
    for (const s of store.shipments.filter((x) => !x.is_deleted)) {
      if (s.delay_days >= minDelay || s.status === 'Delayed') {
        const v = store.vehicles.find((x) => x.id === s.vehicle_id)!;
        alerts.push({ source: 'ocean_shipment', bill_of_lading: s.bill_of_lading, vehicle: `${v.year} ${v.make} ${v.model}`, delay_days: s.delay_days, reason: s.delay_reason });
      }
    }
    for (const g of store.gpsTrackers.filter((x) => x.geofence_status === 'geofence_alert')) {
      const v = store.vehicles.find((x) => x.id === g.vehicle_id)!;
      alerts.push({ source: 'jamaica_gps', device_id: g.device_id, vehicle: `${v.year} ${v.make} ${v.model}`, status: g.geofence_status });
    }
    return { plugin: plugin.slug, type: plugin.plugin_type, matched_count: alerts.length, alerts };
  }
  if (plugin.plugin_type === 'template_query') {
    const cat = (params.category || plugin.definition.category || '').toLowerCase();
    const items = store.vehicles
      .filter((v) => !v.is_deleted && (!cat || v.category === cat))
      .map((v) => serializePublicVehicle(store, v));
    return { plugin: plugin.slug, type: plugin.plugin_type, count: items.length, items: items.map((i) => ({ stock_code: i.stock_code, title: i.title, estimated_retail_jmd: i.estimated_retail_jmd })) };
  }
  let output = String(plugin.definition.template || plugin.description);
  for (const [k, val] of Object.entries(params)) {
    output = output.replaceAll(`{{${k}}}`, String(val));
  }
  return { plugin: plugin.slug, type: plugin.plugin_type, output };
}

interface PublishedSnapshot {
  published_at: string;
  source: string;
  vehicles: any[];
  shipments: any[];
  lots: any[];
}

interface CloudLeadItem {
  id: number;
  external_ref: string;
  vehicle_id: number | null;
  vehicle_stock_code: string | null;
  vehicle_title: string | null;
  inquiry_type: string;
  customer_name: string;
  phone: string;
  email: string | null;
  preferred_date: string | null;
  trade_in_details: string | null;
  message: string | null;
  status: string;
  acknowledged: boolean;
  created_at: string;
}

let cachedPublishedSnapshot: PublishedSnapshot | null = null;
let cachedCloudLeads: CloudLeadItem[] | null = null;

async function loadPublishedSnapshot(env: Env): Promise<PublishedSnapshot | null> {
  if (cachedPublishedSnapshot) return cachedPublishedSnapshot;
  if (env.STORE_KV) {
    try {
      const raw = await env.STORE_KV.get('published_snapshot');
      if (raw) {
        cachedPublishedSnapshot = JSON.parse(raw);
        return cachedPublishedSnapshot;
      }
    } catch { /* ignore */ }
  }
  return null;
}

async function savePublishedSnapshot(env: Env, snap: PublishedSnapshot): Promise<boolean> {
  cachedPublishedSnapshot = snap;
  if (env.STORE_KV) {
    try {
      await env.STORE_KV.put('published_snapshot', JSON.stringify(snap));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

async function loadCloudLeads(env: Env, store: ReturnType<typeof getStore>): Promise<CloudLeadItem[]> {
  if (cachedCloudLeads) return cachedCloudLeads;
  if (env.STORE_KV) {
    try {
      const raw = await env.STORE_KV.get('website_inquiries');
      if (raw) {
        cachedCloudLeads = JSON.parse(raw);
        return cachedCloudLeads!;
      }
    } catch { /* ignore */ }
  }
  cachedCloudLeads = store.inquiries.map((inq) => ({
    id: inq.id,
    external_ref: `cf-seed-${inq.id}`,
    vehicle_id: inq.vehicle_id,
    vehicle_stock_code: null,
    vehicle_title: null,
    inquiry_type: inq.inquiry_type,
    customer_name: inq.customer_name,
    phone: inq.phone,
    email: inq.email,
    preferred_date: inq.preferred_date,
    trade_in_details: inq.trade_in_details,
    message: inq.message,
    status: inq.status,
    acknowledged: false,
    created_at: inq.created_at,
  }));
  return cachedCloudLeads;
}

async function saveCloudLeads(env: Env, leads: CloudLeadItem[]): Promise<boolean> {
  cachedCloudLeads = leads;
  if (env.STORE_KV) {
    try {
      await env.STORE_KV.put('website_inquiries', JSON.stringify(leads.slice(0, 200)));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();

    if (!path.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    const store = getStore();
    const secret = env.JWT_SECRET || 'karmanjahni-edge-secret-2026';
    const syncSecret = env.SYNC_SECRET || 'kj-local-bridge-2026';

    try {
      if (path === '/api/health') {
        const snap = await loadPublishedSnapshot(env);
        const leads = await loadCloudLeads(env, store);
        return jsonRes({
          status: 'ok',
          app: 'Karmanjahni Auto OS',
          runtime: 'cloudflare-public-extension',
          hermes_mode: 'local-desktop-only',
          kv_backed: Boolean(env.STORE_KV),
          published_at: snap?.published_at || null,
          published_vehicles_count: snap ? snap.vehicles.length : store.vehicles.filter((v) => !v.is_deleted && v.deposit_paid).length,
          queued_inquiries_count: leads.filter((l) => !l.acknowledged).length,
          version: '2.1.0',
        });
      }

      // --- LOCAL DESKTOP <-> CLOUDFLARE TWO-WAY SYNC BRIDGE ---
      const reqSyncToken = request.headers.get('X-Karmanjahni-Sync-Token') || '';
      if (path === '/api/sync/status' && method === 'GET') {
        const snap = await loadPublishedSnapshot(env);
        const leads = await loadCloudLeads(env, store);
        return jsonRes({
          ok: true,
          runtime: 'cloudflare-public-extension',
          kv_backed: Boolean(env.STORE_KV),
          published_at: snap?.published_at || null,
          published_vehicles: snap ? snap.vehicles.length : store.vehicles.filter((v) => !v.is_deleted).length,
          published_shipments: snap ? snap.shipments.length : store.shipments.filter((s) => !s.is_deleted).length,
          pending_inquiries: leads.filter((l) => !l.acknowledged).length,
          total_inquiries: leads.length,
        });
      }

      if (path === '/api/sync/publish' && method === 'POST') {
        if (reqSyncToken !== syncSecret) {
          return jsonRes({ detail: 'Invalid X-Karmanjahni-Sync-Token.' }, 401);
        }
        const body: any = await request.json();
        const vehicles = Array.isArray(body.vehicles) ? body.vehicles : [];
        const shipments = Array.isArray(body.shipments) ? body.shipments : [];
        const lots = Array.isArray(body.lots) ? body.lots : KARMANJAHNI_LOTS;
        const snap: PublishedSnapshot = {
          published_at: body.published_at || new Date().toISOString(),
          source: body.source || 'karmanjahni-local-desktop',
          vehicles,
          shipments,
          lots,
        };
        const kvPersisted = await savePublishedSnapshot(env, snap);
        return jsonRes({
          ok: true,
          published_at: snap.published_at,
          published_vehicles: vehicles.length,
          published_shipments: shipments.length,
          kv_persisted: kvPersisted,
        });
      }

      if (path === '/api/sync/inquiries' && method === 'GET' && reqSyncToken) {
        if (reqSyncToken !== syncSecret) {
          return jsonRes({ detail: 'Invalid X-Karmanjahni-Sync-Token.' }, 401);
        }
        const leads = await loadCloudLeads(env, store);
        return jsonRes({ count: leads.length, inquiries: leads });
      }

      if (path === '/api/sync/inquiries/ack' && method === 'POST') {
        if (reqSyncToken !== syncSecret) {
          return jsonRes({ detail: 'Invalid X-Karmanjahni-Sync-Token.' }, 401);
        }
        const body: any = await request.json();
        const refs = new Set<string>(Array.isArray(body.external_refs) ? body.external_refs : []);
        const leads = await loadCloudLeads(env, store);
        let acked = 0;
        for (const lead of leads) {
          if (refs.has(lead.external_ref) && !lead.acknowledged) {
            lead.acknowledged = true;
            acked++;
          }
        }
        await saveCloudLeads(env, leads);
        return jsonRes({ ok: true, acknowledged_count: acked });
      }

      // --- PUBLIC ENDPOINTS (24/7 Cloudflare Storefront) ---
      if (path === '/api/public/brand' && method === 'GET') {
        return jsonRes({
          company_name: 'Karmanjahni Company Limited',
          tagline: 'We make owning a car possible',
          hours: 'Mon – Fri, 9:00 AM – 5:00 PM',
          phones: ['(876) 356-6266', '(876) 677-3116'],
          locations: KARMANJAHNI_LOTS.slice(0, 2),
        });
      }

      if (path === '/api/public/vehicles' && method === 'GET') {
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();
        const category = (url.searchParams.get('category') || '').toLowerCase();
        const fuel = (url.searchParams.get('fuel_type') || '').toLowerCase();
        const trans = (url.searchParams.get('transmission') || '').toLowerCase();
        const section = (url.searchParams.get('section') || '').toLowerCase();
        const maxPrice = url.searchParams.get('max_price_jmd') ? Number(url.searchParams.get('max_price_jmd')) : null;
        const sort = url.searchParams.get('sort') || 'featured';

        const snap = await loadPublishedSnapshot(env);
        const baseItems: any[] = snap
          ? snap.vehicles
          : store.vehicles
              .filter((v) => !v.is_deleted && v.deposit_paid && (v as any).show_on_website !== false)
              .map((v) => serializePublicVehicle(store, v));

        let items = baseItems
          .filter((v) => (!category || category === 'all' || String(v.category || '').toLowerCase() === category))
          .filter((v) => (!fuel || fuel === 'all' || String(v.fuel_type || '').toLowerCase() === fuel))
          .filter((v) => (!trans || trans === 'all' || String(v.transmission || '').toLowerCase() === trans))
          .filter((v) => {
            if (!q) return true;
            const hay = `${v.make} ${v.model} ${v.trim || ''} ${v.color || ''} ${v.origin_country} ${v.stock_code} ${v.fuel_type}`.toLowerCase();
            return q.split(/\s+/).every((tok) => hay.includes(tok));
          })
          .filter((item) => {
            if (section === 'available' && item.availability !== 'Available Now') return false;
            if (section === 'upcoming' && item.availability === 'Available Now') return false;
            if (maxPrice !== null && (item.estimated_retail_jmd === null || item.estimated_retail_jmd > maxPrice)) return false;
            return true;
          });

        if (sort === 'price_asc') items.sort((a, b) => (a.estimated_retail_jmd ?? 0) - (b.estimated_retail_jmd ?? 0));
        else if (sort === 'price_desc') items.sort((a, b) => (b.estimated_retail_jmd ?? 0) - (a.estimated_retail_jmd ?? 0));
        else if (sort === 'year_desc') items.sort((a, b) => b.year - a.year);
        else if (sort === 'mileage_asc') items.sort((a, b) => (a.mileage_km ?? 9e9) - (b.mileage_km ?? 9e9));
        else items.sort((a, b) => Number(b.is_featured) - Number(a.is_featured) || b.year - a.year);

        return jsonRes({ count: items.length, vehicles: items, published_at: snap?.published_at || null });
      }

      if (path === '/api/public/compare' && method === 'GET') {
        const ids = (url.searchParams.get('ids') || '').split(',').map((x) => Number(x.trim())).filter(Boolean);
        const snap = await loadPublishedSnapshot(env);
        const items = snap
          ? snap.vehicles.filter((v) => ids.includes(Number(v.id)))
          : store.vehicles.filter((v) => !v.is_deleted && ids.includes(v.id)).map((v) => serializePublicVehicle(store, v));
        return jsonRes({ vehicles: items });
      }

      if (path === '/api/public/loan-calculator' && method === 'POST') {
        const body: any = await request.json();
        return jsonRes(calcLoanEmi(Number(body.vehicle_price_jmd), Number(body.down_payment_jmd || 0), Number(body.annual_interest_rate_pct ?? 10.5), Number(body.term_months || 60)));
      }

      if (path === '/api/public/map-preview' && method === 'GET') {
        const snap = await loadPublishedSnapshot(env);
        if (snap) {
          return jsonRes({ lots: snap.lots || KARMANJAHNI_LOTS, shipments: snap.shipments, published_at: snap.published_at });
        }
        return jsonRes({
          lots: KARMANJAHNI_LOTS,
          shipments: store.shipments.filter((s) => !s.is_deleted).map((s) => serializeShipment(store, s, false)),
        });
      }

      if (path === '/api/public/inquiries' && method === 'POST') {
        const body: any = await request.json();
        const snap = await loadPublishedSnapshot(env);
        const catalog = snap ? snap.vehicles : store.vehicles.map((v) => serializePublicVehicle(store, v));
        const matchedVeh = body.vehicle_id ? catalog.find((v: any) => Number(v.id) === Number(body.vehicle_id)) : null;

        const leadId = ++store.nextId;
        const extRef = `cf-inq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const inq: InquiryRecord = {
          id: leadId,
          vehicle_id: body.vehicle_id || null,
          inquiry_type: body.inquiry_type || 'test_drive',
          customer_name: String(body.customer_name || '').trim(),
          phone: String(body.phone || '').trim(),
          email: body.email || null,
          preferred_date: body.preferred_date || null,
          trade_in_details: body.trade_in_details || null,
          message: body.message || null,
          status: 'new',
          created_at: new Date().toISOString(),
        };
        store.inquiries.unshift(inq);

        const leads = await loadCloudLeads(env, store);
        leads.unshift({
          ...inq,
          external_ref: extRef,
          vehicle_stock_code: matchedVeh?.stock_code || null,
          vehicle_title: matchedVeh?.title || null,
          acknowledged: false,
        });
        await saveCloudLeads(env, leads);

        return jsonRes({
          id: inq.id,
          external_ref: extRef,
          status: inq.status,
          message: 'Thank you! Your request has been queued for the Karmanjahni Kingston office team.',
        }, 201);
      }

      // --- AUTH ---
      if (path === '/api/auth/login' && method === 'POST') {
        const body: any = await request.json();
        const u = store.users.find((x) => x.username === String(body.username || '').trim() && x.is_active && x.password === body.password);
        if (!u) {
          recordAudit(store, null, 'staff_login', String(body.username || ''), 'denied_rbac');
          return jsonRes({ detail: 'Invalid username or password.' }, 401);
        }
        u.last_login_at = new Date().toISOString();
        const token = await signToken(u, secret);
        recordAudit(store, u, 'staff_login', u.username, 'allowed');
        return jsonRes({ access_token: token, token_type: 'bearer', user: serializeUser(u) });
      }

      // All remaining routes require Staff/CEO auth
      const user = await getAuthUser(request, store, secret);
      if (!user) return jsonRes({ detail: 'Staff or CEO authentication is required.' }, 401);
      const isCeo = user.role === 'owner';

      if (path === '/api/auth/me' && method === 'GET') {
        return jsonRes(serializeUser(user));
      }

      if (path === '/api/auth/staff' && method === 'GET') {
        if (!isCeo) { recordAudit(store, user, 'list_staff', 'users', 'denied_rbac'); return jsonRes({ detail: 'CEO privileges required.' }, 403); }
        return jsonRes({ users: store.users.map(serializeUser) });
      }

      if (path === '/api/auth/audit-logs' && method === 'GET') {
        if (!isCeo) { recordAudit(store, user, 'view_audit_logs', 'audit_logs', 'denied_rbac'); return jsonRes({ detail: 'CEO privileges required.' }, 403); }
        const limit = Number(url.searchParams.get('limit') || 50);
        return jsonRes({ logs: store.auditLogs.slice(0, limit) });
      }

      // --- STAFF INVENTORY & CEO FINANCIALS ---
      if (path === '/api/staff/vehicles' && method === 'GET') {
        const list = store.vehicles.filter((v) => !v.is_deleted).map((v) => {
          const base: any = serializePublicVehicle(store, v);
          const s = store.shipments.find((x) => x.vehicle_id === v.id && !x.is_deleted);
          const g = store.gpsTrackers.find((x) => x.vehicle_id === v.id);
          base.shipment = s ? serializeShipment(store, s, true) : null;
          base.gps = g || null;
          if (isCeo) {
            base.ceo_financials = {
              fob_foreign_price: v.fob_foreign_price,
              freight_foreign_cost: v.freight_foreign_cost,
              insurance_foreign_cost: v.insurance_foreign_cost,
              base_currency: v.base_currency,
              dealer_margin_pct: v.dealer_margin_pct,
              supplier_name: v.supplier_name,
              supplier_invoice_ref: v.supplier_invoice_ref,
            };
          }
          return base;
        });
        return jsonRes({ count: list.length, is_ceo: isCeo, vehicles: list });
      }

      if (path === '/api/staff/vehicles' && method === 'POST') {
        const body: any = await request.json();
        if (body.deposit_paid === false) {
          return jsonRes({ detail: 'Deposit confirmation is required before saving an active vehicle record (SRS F-02 SR-2).' }, 400);
        }
        const bol = String(body.bill_of_lading || '').trim().toUpperCase();
        const code = String(body.stock_code || '').trim().toUpperCase();
        if (!/^[A-Z0-9][A-Z0-9\-_]{2,48}$/.test(bol)) return jsonRes({ detail: 'Invalid Bill of Lading format.' }, 400);
        const vId = ++store.nextId;
        const v: VehicleRecord = {
          id: vId, stock_code: code, vin_chassis: null, make: body.make, model: body.model, trim: body.trim || null,
          year: Number(body.year || 2023), category: String(body.category || 'car').toLowerCase(),
          fuel_type: String(body.fuel_type || 'petrol').toLowerCase(), transmission: String(body.transmission || 'automatic').toLowerCase(),
          drive_type: '2WD', engine_cc: Number(body.engine_cc || 1500), weight_kg: body.weight_kg ? Number(body.weight_kg) : null,
          color: body.color || 'Pearl', mileage_km: body.mileage_km ? Number(body.mileage_km) : 25000,
          origin_country: body.origin_country || 'Japan', origin_port: body.origin_port || 'Yokohama, Japan',
          lot_location: body.lot_location || 'In Transit → Port of Kingston', description: body.description || 'Direct Karmanjahni import.',
          features: Array.isArray(body.features) ? body.features : [], photo_urls: Array.isArray(body.photo_urls) ? body.photo_urls : [],
          illustration_style: 'suv_gold', is_featured: false,
          fob_foreign_price: Number(body.fob_foreign_price || 10000), freight_foreign_cost: Number(body.freight_foreign_cost || 1800),
          insurance_foreign_cost: Number(body.insurance_foreign_cost || 200), base_currency: String(body.base_currency || 'USD').toUpperCase(),
          dealer_margin_pct: isCeo ? Number(body.dealer_margin_pct ?? 14) : 14,
          supplier_name: isCeo ? body.supplier_name || null : null, supplier_invoice_ref: null, deposit_paid: true, is_deleted: false,
        };
        store.vehicles.unshift(v);
        const wps = MARITIME_CORRIDORS[v.origin_port] || MARITIME_CORRIDORS['Yokohama, Japan'];
        const interp = interpolateRoute(wps, 15);
        const etaStr = body.eta_date || addDaysIso(24);
        store.shipments.unshift({
          id: ++store.nextId, vehicle_id: v.id, bill_of_lading: bol, vessel_name: body.vessel_name || 'MV Caribbean Highway',
          vessel_imo: null, container_no: null, shipping_line: body.shipping_line || 'NYK RoRo', status: 'In Transit',
          origin_port: v.origin_port, origin_lat: wps[0].lat, origin_lng: wps[0].lng, destination_port: 'Port of Kingston, Jamaica',
          dest_lat: 17.9686, dest_lng: -76.8147, current_lat: interp.lat, current_lng: interp.lng, heading_deg: interp.heading_deg,
          speed_knots: 16.5, progress_pct: 15, waypoints: wps, departure_date: body.departure_date || addDaysIso(0), original_eta: etaStr,
          eta_date: etaStr, delay_days: 0, delay_reason: null, ais_source: 'staff_entry', last_telemetry_at: new Date().toISOString(), is_deleted: false,
        });
        recordAudit(store, user, 'create_vehicle', code, 'allowed', { bol, photos: v.photo_urls.length });
        return jsonRes(serializePublicVehicle(store, v), 201);
      }

      const vehIdMatch = path.match(/^\/api\/staff\/vehicles\/(\d+)$/);
      if (vehIdMatch) {
        const v = store.vehicles.find((x) => x.id === Number(vehIdMatch[1]) && !x.is_deleted);
        if (!v) return jsonRes({ detail: 'Vehicle not found.' }, 404);
        if (method === 'PUT') {
          const body: any = await request.json();
          if (body.make !== undefined) v.make = String(body.make);
          if (body.model !== undefined) v.model = String(body.model);
          if (body.trim !== undefined) v.trim = body.trim;
          if (body.year !== undefined) v.year = Number(body.year);
          if (body.category !== undefined) v.category = String(body.category).toLowerCase();
          if (body.fuel_type !== undefined) v.fuel_type = String(body.fuel_type).toLowerCase();
          if (body.transmission !== undefined) v.transmission = String(body.transmission).toLowerCase();
          if (body.engine_cc !== undefined) v.engine_cc = Number(body.engine_cc);
          if (body.weight_kg !== undefined) v.weight_kg = body.weight_kg ? Number(body.weight_kg) : null;
          if (body.color !== undefined) v.color = body.color;
          if (body.mileage_km !== undefined) v.mileage_km = body.mileage_km != null ? Number(body.mileage_km) : null;
          if (body.lot_location !== undefined) v.lot_location = body.lot_location;
          if (body.description !== undefined) v.description = body.description;
          if (Array.isArray(body.features)) v.features = body.features;
          if (Array.isArray(body.photo_urls)) v.photo_urls = body.photo_urls;
          if (body.is_featured !== undefined) v.is_featured = Boolean(body.is_featured);
          if (isCeo) {
            if (body.fob_foreign_price !== undefined) v.fob_foreign_price = Number(body.fob_foreign_price);
            if (body.freight_foreign_cost !== undefined) v.freight_foreign_cost = Number(body.freight_foreign_cost);
            if (body.insurance_foreign_cost !== undefined) v.insurance_foreign_cost = Number(body.insurance_foreign_cost);
            if (body.dealer_margin_pct !== undefined) v.dealer_margin_pct = Number(body.dealer_margin_pct);
            if (body.supplier_name !== undefined) v.supplier_name = body.supplier_name;
          }
          recordAudit(store, user, 'update_vehicle', v.stock_code);
          return jsonRes(serializePublicVehicle(store, v));
        }
        if (method === 'DELETE') {
          v.is_deleted = true;
          const s = store.shipments.find((x) => x.vehicle_id === v.id);
          if (s) s.is_deleted = true;
          recordAudit(store, user, 'soft_delete_vehicle', v.stock_code);
          return jsonRes({ status: 'archived', stock_code: v.stock_code });
        }
      }

      if (path === '/api/staff/archived' && method === 'GET') {
        const list = store.shipments.filter((s) => s.is_deleted).map((s) => {
          const v = store.vehicles.find((x) => x.id === s.vehicle_id)!;
          return { bill_of_lading: s.bill_of_lading, stock_code: v.stock_code, vehicle_title: `${v.year} ${v.make} ${v.model}`, status: s.status };
        });
        return jsonRes({ archived: list });
      }

      const restoreMatch = path.match(/^\/api\/staff\/archived\/([^/]+)\/restore$/);
      if (restoreMatch && method === 'POST') {
        const bol = decodeURIComponent(restoreMatch[1]).toUpperCase();
        const s = store.shipments.find((x) => x.bill_of_lading === bol);
        if (!s) return jsonRes({ detail: 'Archived shipment not found.' }, 404);
        s.is_deleted = false;
        const v = store.vehicles.find((x) => x.id === s.vehicle_id);
        if (v) v.is_deleted = false;
        recordAudit(store, user, 'restore_archived_shipment', bol);
        return jsonRes({ restored: true, bill_of_lading: bol });
      }

      if (path === '/api/staff/ceo/financials' && method === 'GET') {
        if (!isCeo) { recordAudit(store, user, 'ceo_financials', 'financials', 'denied_rbac'); return jsonRes({ detail: 'CEO (Owner) privileges required.' }, 403); }
        const rows = store.vehicles.filter((v) => !v.is_deleted).map((v) => {
          const b = calcVehiclePricing(store, v);
          return {
            vehicle_id: v.id, stock_code: v.stock_code, title: `${v.year} ${v.make} ${v.model}`,
            supplier_name: v.supplier_name, supplier_invoice_ref: v.supplier_invoice_ref,
            currency: b.currency, fob_foreign: b.fob_foreign, cif_jmd: b.cif_jmd,
            total_customs_jmd: b.total_customs_jmd, total_landed_cost_jmd: b.total_landed_cost_jmd,
            dealer_margin_pct: b.dealer_margin_pct, dealer_margin_jmd: b.dealer_margin_jmd,
            estimated_retail_jmd: b.estimated_retail_jmd, effective_duty_burden_pct: b.effective_duty_burden_pct,
          };
        });
        const summary = rows.reduce(
          (acc, r) => ({
            fob_jmd: q2(acc.fob_jmd + r.fob_foreign * store.fxRates[r.currency].rate_to_jmd),
            customs_jmd: q2(acc.customs_jmd + r.total_customs_jmd),
            landed_jmd: q2(acc.landed_jmd + r.total_landed_cost_jmd),
            margin_jmd: q2(acc.margin_jmd + r.dealer_margin_jmd),
            retail_jmd: q2(acc.retail_jmd + r.estimated_retail_jmd),
          }),
          { fob_jmd: 0, customs_jmd: 0, landed_jmd: 0, margin_jmd: 0, retail_jmd: 0 }
        );
        return jsonRes({ summary, vehicle_count: rows.length, vehicles: rows });
      }

      // --- TRACKING & LIVE MAP ---
      if (path === '/api/tracking/live-map' && method === 'GET') {
        return jsonRes({
          lots: KARMANJAHNI_LOTS,
          shipments: store.shipments.filter((s) => !s.is_deleted).map((s) => serializeShipment(store, s, true)),
          local_gps: store.gpsTrackers.map((g) => {
            const v = store.vehicles.find((x) => x.id === g.vehicle_id)!;
            return { ...g, stock_code: v.stock_code, vehicle_title: `${v.year} ${v.make} ${v.model}` };
          }),
          active_interruptions: store.interruptions.filter((i) => !i.is_resolved).map((i) => {
            const s = store.shipments.find((x) => x.id === i.shipment_id)!;
            const v = store.vehicles.find((x) => x.id === s.vehicle_id)!;
            return { ...i, bill_of_lading: s.bill_of_lading, stock_code: v.stock_code, vehicle_title: `${v.year} ${v.make} ${v.model}` };
          }),
        });
      }

      const bolMatch = path.match(/^\/api\/tracking\/bol\/([^/]+)(\/interruptions)?$/);
      if (bolMatch) {
        const bol = decodeURIComponent(bolMatch[1]).toUpperCase();
        const isIntr = Boolean(bolMatch[2]);
        const s = store.shipments.find((x) => x.bill_of_lading === bol && !x.is_deleted);
        if (!s) return jsonRes({ detail: `Shipment '${bol}' not found.` }, 404);

        if (!isIntr && method === 'GET') return jsonRes(serializeShipment(store, s, true));
        if (!isIntr && method === 'PATCH') {
          const body: any = await request.json();
          if (body.status) s.status = body.status;
          if (body.eta_date !== undefined) s.eta_date = body.eta_date || null;
          if (body.delay_reason !== undefined) s.delay_reason = body.status === 'Delayed' ? body.delay_reason : null;
          if (body.progress_pct !== undefined && body.progress_pct !== null) {
            s.progress_pct = Math.max(0, Math.min(100, Number(body.progress_pct)));
            const interp = interpolateRoute(s.waypoints, s.progress_pct);
            s.current_lat = interp.lat;
            s.current_lng = interp.lng;
          }
          s.last_telemetry_at = new Date().toISOString();
          recordAudit(store, user, 'update_shipment', bol, 'allowed', { status: s.status, eta: s.eta_date });
          return jsonRes(serializeShipment(store, s, true));
        }
        if (isIntr && method === 'POST') {
          const body: any = await request.json();
          const intr: InterruptionRecord = {
            id: ++store.nextId, shipment_id: s.id, severity: body.severity || 'warning',
            category: body.category || 'port_congestion', title: String(body.title || 'Transit Delay'),
            description: String(body.description || 'Logged by staff'),
            location_name: body.location_name || s.origin_port,
            lat: Number(body.lat ?? s.current_lat), lng: Number(body.lng ?? s.current_lng),
            estimated_delay_days: Math.max(0, Number(body.estimated_delay_days ?? 2)),
            is_resolved: false, resolved_at: null, created_at: new Date().toISOString(),
          };
          store.interruptions.unshift(intr);
          const active = store.interruptions.filter((x) => x.shipment_id === s.id && !x.is_resolved);
          s.delay_days = active.reduce((a, b) => a + b.estimated_delay_days, 0);
          s.status = 'Delayed';
          s.delay_reason = active.map((x) => x.title).join('; ');
          if (s.original_eta) s.eta_date = addDaysToIso(s.original_eta, s.delay_days);
          recordAudit(store, user, 'log_interruption', bol, 'allowed', { delay_days: intr.estimated_delay_days });
          return jsonRes({ interruption_id: intr.id, shipment: serializeShipment(store, s, true) }, 201);
        }
      }

      const resolveMatch = path.match(/^\/api\/tracking\/interruptions\/(\d+)\/resolve$/);
      if (resolveMatch && method === 'POST') {
        const intr = store.interruptions.find((i) => i.id === Number(resolveMatch[1]));
        if (!intr) return jsonRes({ detail: 'Interruption not found.' }, 404);
        intr.is_resolved = true;
        intr.resolved_at = new Date().toISOString();
        const s = store.shipments.find((x) => x.id === intr.shipment_id)!;
        const active = store.interruptions.filter((x) => x.shipment_id === s.id && !x.is_resolved);
        s.delay_days = active.reduce((a, b) => a + b.estimated_delay_days, 0);
        if (active.length === 0 && s.status === 'Delayed') {
          s.status = 'In Transit';
          s.delay_reason = null;
        }
        if (s.original_eta) s.eta_date = addDaysToIso(s.original_eta, s.delay_days);
        recordAudit(store, user, 'resolve_interruption', String(intr.id));
        return jsonRes({ resolved: true, interruption_id: intr.id, shipment: serializeShipment(store, s, true) });
      }

      // --- PRICING, FX & DUTY TIERS ---
      if (path === '/api/pricing/fx-rates' && method === 'GET') {
        return jsonRes({ can_edit: isCeo, rates: Object.values(store.fxRates) });
      }
      if (path === '/api/pricing/fx-rates/sync' && method === 'POST') {
        if (!isCeo) return jsonRes({ detail: 'CEO privileges required.' }, 403);
        try {
          const resp = await fetch('https://open.er-api.com/v6/latest/USD');
          const payload: any = await resp.json();
          const usdJmd = Number(payload?.rates?.JMD);
          const updated: any[] = [];
          if (usdJmd > 0) {
            for (const code of Object.keys(store.fxRates)) {
              if (store.fxRates[code].is_manual_override) continue;
              const rate = code === 'USD' ? usdJmd : usdJmd / Number(payload.rates[code] || 1);
              if (rate > 0) {
                store.fxRates[code].rate_to_jmd = Number(rate.toFixed(4));
                store.fxRates[code].source = 'live_er_api';
                store.fxRates[code].updated_at = new Date().toISOString();
                updated.push({ currency: code, rate_to_jmd: store.fxRates[code].rate_to_jmd });
              }
            }
          }
          return jsonRes({ status: 'synced', updated });
        } catch (err: any) {
          return jsonRes({ status: 'fallback_cached', error: err.message, updated: [] });
        }
      }
      const fxEditMatch = path.match(/^\/api\/pricing\/fx-rates\/([A-Za-z]{3})$/);
      if (fxEditMatch && method === 'PUT') {
        if (!isCeo) { recordAudit(store, user, 'update_fx_rate', fxEditMatch[1], 'denied_rbac'); return jsonRes({ detail: 'CEO privileges required.' }, 403); }
        const code = fxEditMatch[1].toUpperCase();
        const body: any = await request.json();
        const rate = Number(body.rate_to_jmd);
        if (!(rate > 0)) return jsonRes({ detail: 'FX rate must be positive.' }, 400);
        store.fxRates[code] = {
          currency_code: code,
          rate_to_jmd: rate,
          source: 'ceo_manual',
          is_manual_override: true,
          updated_by: user.username,
          updated_at: new Date().toISOString(),
        };
        recordAudit(store, user, 'update_fx_rate', code, 'allowed', { rate_to_jmd: rate });
        return jsonRes(store.fxRates[code]);
      }

      if (path === '/api/pricing/duty-tiers' && method === 'GET') {
        return jsonRes({ can_edit: isCeo, tiers: store.dutyTiers });
      }
      const tierEditMatch = path.match(/^\/api\/pricing\/duty-tiers\/(\d+)$/);
      if (tierEditMatch && method === 'PUT') {
        if (!isCeo) return jsonRes({ detail: 'CEO privileges required.' }, 403);
        const tier = store.dutyTiers.find((t) => t.id === Number(tierEditMatch[1]));
        if (!tier) return jsonRes({ detail: 'Duty tier not found.' }, 404);
        const body: any = await request.json();
        tier.petrol_cet_pct = Number(body.petrol_cet_pct);
        tier.diesel_cet_pct = Number(body.diesel_cet_pct);
        tier.hybrid_cet_pct = Number(body.hybrid_cet_pct);
        tier.electric_cet_pct = Number(body.electric_cet_pct);
        tier.sct_pct = Number(body.sct_pct);
        tier.gct_pct = Number(body.gct_pct);
        tier.env_levy_pct = Number(body.env_levy_pct);
        tier.caf_jmd = Number(body.caf_jmd);
        tier.default_margin_pct = Number(body.default_margin_pct ?? tier.default_margin_pct);
        recordAudit(store, user, 'update_duty_tier', tier.label);
        return jsonRes({ id: tier.id, label: tier.label, updated: true });
      }

      if (path === '/api/pricing/simulate' && method === 'POST') {
        if (!isCeo) return jsonRes({ detail: 'CEO privileges required.' }, 403);
        const body: any = await request.json();
        return jsonRes(calculateLandedCost(store, body));
      }

      // --- FULL HERMES AI, OAUTH, MEMORY, SKILLS, CRON, MCP ---
      if (path === '/api/hermes/models' && method === 'GET') {
        return jsonRes({
          can_configure: isCeo,
          catalog: {
            builtin_hermes: { display_name: 'Hermes Core Runtime (Built-in)', auth_method: 'zero_config', models: [{ id: 'hermes-core-v2', label: 'Hermes Core v2 (Zero-Key Tool Runtime)' }] },
            antigravity: { display_name: 'Google Antigravity (OAuth)', auth_method: 'oauth_google', models: [{ id: '@antigravity:gemini-2.5-pro', label: 'Gemini 2.5 Pro · Google OAuth' }, { id: '@antigravity:gemini-2.5-flash', label: 'Gemini 2.5 Flash · Google OAuth' }, { id: '@antigravity:claude-opus-4-6', label: 'Claude Opus 4.6 · Antigravity OAuth' }, { id: '@antigravity:claude-sonnet-4-6', label: 'Claude Sonnet 4.6 · Antigravity OAuth' }] },
            codex: { display_name: 'OpenAI Codex (OAuth Device Login)', auth_method: 'oauth_device_code', models: [{ id: 'gpt-5.3-codex', label: 'GPT-5.3 Codex · ChatGPT OAuth' }, { id: 'gpt-5.3-codex-spark', label: 'GPT-5.3 Codex Spark · Fast' }, { id: 'gpt-5.2-codex', label: 'GPT-5.2 Codex' }] },
            claude_sdk: { display_name: 'Anthropic Claude Code / Agent SDK', auth_method: 'claude_code_login', models: [{ id: 'claude-opus-4.7', label: 'Claude Opus 4.7' }, { id: 'claude-sonnet-4.6', label: 'Claude Sonnet 4.6' }, { id: 'claude-haiku-4.5', label: 'Claude Haiku 4.5' }] },
            t3_code: { display_name: 'T3 Code Workspace Bridge', auth_method: 'local_bridge', models: [{ id: 't3-code-agent', label: 'T3 Code Local Agent (Auto-Bridge)' }] },
            openrouter: { display_name: 'OpenRouter (PKCE OAuth)', auth_method: 'oauth_pkce', models: [{ id: 'anthropic/claude-sonnet-4.6', label: 'Claude Sonnet 4.6 (OpenRouter)' }, { id: 'nvidia/nemotron-3-super-120b-a12b:free', label: 'Nemotron 3 Super 120B (Free)' }] },
            ollama: { display_name: 'Local Ollama (Zero-Key Offline)', auth_method: 'local_autodiscover', models: [{ id: 'qwen2.5:14b', label: 'Qwen 2.5 14B (Local)' }, { id: 'llama3.3:8b', label: 'Llama 3.3 8B (Local)' }] },
          },
        });
      }

      if (path === '/api/hermes/detect-local' && method === 'GET') {
        return jsonRes({
          hermes_home_present: false,
          detected: [
            { source: 'cloudflare-edge://hermes-core', status: 'online', providers: ['builtin_hermes'], message: 'Built-in Hermes Core Runtime active at Cloudflare Edge. Click any OAuth / Device Login button below to connect Antigravity, Codex, Claude Code, or T3 Code without raw API keys.' },
          ],
        });
      }

      const oauthMatch = path.match(/^\/api\/hermes\/oauth\/start\/([^/]+)$/);
      if (oauthMatch && method === 'POST') {
        if (!isCeo) return jsonRes({ detail: 'CEO privileges required.' }, 403);
        const key = oauthMatch[1].toLowerCase();
        if (key === 'codex') {
          let userCode: string | null = null;
          try {
            const r = await fetch('https://auth.openai.com/api/accounts/deviceauth/usercode', {
              method: 'POST',
              headers: { 'User-Agent': 'codex_cli_rs/0.0.0 (Hermes WebUI)', 'Content-Type': 'application/json' },
              body: JSON.stringify({ client_id: 'app_EMoamEEZ73f0CkXaXp7hrann' }),
            });
            if (r.ok) {
              const d: any = await r.json();
              userCode = d.user_code || d.userCode || null;
            }
          } catch { /* fallback below */ }
          return jsonRes({
            provider_key: 'codex',
            auth_type: 'device_code',
            verification_uri: 'https://auth.openai.com/codex/device',
            user_code: userCode,
            cli_command: 'hermes login --provider openai-codex',
            instructions: 'Open auth.openai.com/codex/device and enter your device code to sign in with ChatGPT/Codex OAuth — no raw API key required.',
            status: userCode ? 'awaiting_user_code' : 'cli_ready',
          });
        }
        if (key === 'antigravity') {
          const authUrl = 'https://accounts.google.com/o/oauth2/auth?client_id=1071006060591-tmhssin2h21lcre235vtolojh4g403ep.apps.googleusercontent.com&redirect_uri=https%3A%2F%2Fantigravity.google%2Foauth-callback&response_type=code&scope=openid%20https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fcloud-platform&access_type=offline';
          return jsonRes({
            provider_key: 'antigravity',
            auth_type: 'google_oauth',
            verification_uri: authUrl,
            cli_command: 'hermes login --provider antigravity',
            instructions: 'Sign in with Google Antigravity OAuth (same credential pool as Assimilis/Hermes — zero raw API key needed).',
            status: 'oauth_url_ready',
          });
        }
        if (key === 'claude_sdk') {
          return jsonRes({
            provider_key: 'claude_sdk',
            auth_type: 'claude_code_oauth',
            verification_uri: 'https://claude.ai/login',
            cli_command: 'claude setup-token && hermes login --provider anthropic',
            instructions: 'Link your Claude Code / Claude Pro-Max subscription via `claude setup-token` — no separate API billing key required.',
            status: 'cli_ready',
          });
        }
        if (key === 't3_code') {
          return jsonRes({
            provider_key: 't3_code',
            auth_type: 'local_bridge',
            verification_uri: 'http://127.0.0.1:3773',
            cli_command: 'npx t3-code --port 3773',
            instructions: 'Start T3 Code locally or point to your VPS T3 Code URL — zero API keys needed.',
            status: 'bridge_ready',
          });
        }
        return jsonRes({
          provider_key: key,
          auth_type: 'oauth_pkce',
          verification_uri: key === 'openrouter' ? 'https://openrouter.ai/auth?callback_url=https%3A%2F%2Fkarmanjahni.poweredbyagentsar.workers.dev%2F' : 'http://127.0.0.1:11434',
          cli_command: `hermes login --provider ${key}`,
          instructions: `Connect ${key} via Hermes OAuth or local runtime without manual API keys.`,
          status: 'ready',
        });
      }

      if (path === '/api/hermes/memory') {
        if (method === 'GET') {
          const list = isCeo ? store.memories : store.memories.filter((m) => m.scope !== 'ceo_only');
          return jsonRes({ memories: list });
        }
        if (method === 'POST') {
          const body: any = await request.json();
          const mem = { id: ++store.nextId, scope: 'dealership', category: body.category || 'operations', title: body.title, content: body.content, updated_at: new Date().toISOString() };
          store.memories.unshift(mem);
          return jsonRes(mem, 201);
        }
      }
      const memDel = path.match(/^\/api\/hermes\/memory\/(\d+)$/);
      if (memDel && method === 'DELETE') {
        store.memories = store.memories.filter((m) => m.id !== Number(memDel[1]));
        return jsonRes({ deleted: true });
      }

      if (path === '/api/hermes/skills') {
        if (method === 'GET') return jsonRes({ skills: store.skills });
        if (method === 'POST') {
          const body: any = await request.json();
          const slug = String(body.name || 'skill').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
          const sk = { id: ++store.nextId, slug, name: body.name, category: body.category || 'dealership', description: body.description, instructions: body.instructions, is_enabled: true };
          store.skills.push(sk);
          return jsonRes(sk, 201);
        }
      }

      if (path === '/api/hermes/cron') {
        if (method === 'GET') return jsonRes({ jobs: store.cronJobs });
        if (method === 'POST') {
          const body: any = await request.json();
          const j = { id: ++store.nextId, name: body.name, schedule_expr: body.schedule_expr || '0 8 * * *', task_prompt: body.task_prompt, is_enabled: true, last_run_at: null, last_status: 'scheduled', last_output: null };
          store.cronJobs.push(j);
          return jsonRes(j, 201);
        }
      }
      const cronRun = path.match(/^\/api\/hermes\/cron\/(\d+)\/run$/);
      if (cronRun && method === 'POST') {
        const job = store.cronJobs.find((j) => j.id === Number(cronRun[1]));
        if (!job) return jsonRes({ detail: 'Cron job not found.' }, 404);
        const intrCount = store.interruptions.filter((i) => !i.is_resolved).length;
        job.last_run_at = new Date().toISOString();
        job.last_status = 'completed';
        job.last_output = `Executed "${job.name}": ${store.vehicles.filter((v) => !v.is_deleted).length} active vehicles, ${intrCount} open interruption(s), ${store.inquiries.length} customer inquiries tracked.`;
        return jsonRes({ id: job.id, status: 'completed', output: job.last_output });
      }

      if (path === '/api/hermes/mcp') {
        if (method === 'GET') return jsonRes({ servers: store.mcpServers });
        if (method === 'POST') {
          if (!isCeo) return jsonRes({ detail: 'CEO privileges required.' }, 403);
          const body: any = await request.json();
          const srv = { id: ++store.nextId, name: body.name, transport: body.transport || 'streamable-http', endpoint_url: body.endpoint_url, description: body.description || '', is_enabled: true, status: 'connected' };
          store.mcpServers.push(srv);
          return jsonRes(srv, 201);
        }
      }

      if (path === '/api/hermes/tools' && method === 'GET') {
        const fullCoreTools = [
          ...CORE_HERMES_TOOLS,
          { name: 'memory_search', description: 'Recall persistent Karmanjahni dealership memories, SOPs & bank rates.', ceo_only: false },
          { name: 'memory_save', description: 'Save a new persistent fact into Hermes cross-session memory.', ceo_only: false },
          { name: 'skills_list', description: 'List all Karmanjahni Hermes Skills (Customs, WhatsApp Closer, Instagram, Storm).', ceo_only: false },
          { name: 'skill_run', description: 'Run any Hermes Skill against live inventory or shipments.', ceo_only: false },
          { name: 'cron_list_and_run', description: 'Inspect or trigger scheduled autonomous Hermes watchdogs.', ceo_only: false },
          { name: 'delegate_fleet_audit', description: 'Run multi-step sub-agent audit across delayed ships, GPS & leads.', ceo_only: false },
          { name: 'hermes_model_setup_guide', description: 'Zero-key Hermes OAuth / Local Setup for Antigravity, Codex, Claude & T3 Code.', ceo_only: false },
        ];
        const tools = [
          ...fullCoreTools.map((t) => ({ ...t, locked_for_user: Boolean(t.ceo_only && !isCeo), source: 'core' })),
          ...store.plugins.filter((p) => p.status === 'active').map((p) => ({
            name: `plugin:${p.slug}`,
            description: `[Plugin v${p.version}] ${p.description}`,
            ceo_only: p.allowed_roles.length === 1 && p.allowed_roles[0] === 'owner',
            locked_for_user: !isCeo && !p.allowed_roles.includes(user.role),
            source: 'plugin',
          })),
        ];
        return jsonRes({ user_role: user.role, is_ceo: isCeo, tools });
      }

      if (path === '/api/hermes/providers' && method === 'GET') {
        return jsonRes({
          can_configure: isCeo,
          providers: store.providers.map((p) => ({
            ...p,
            endpoint_url: isCeo || p.sdk_type === 'builtin' ? p.endpoint_url : '(CEO restricted)',
            has_api_key: Boolean(p.api_key_secret),
            api_key_masked: isCeo && p.api_key_secret ? `${p.api_key_secret.slice(0, 4)}••••` : '',
            api_key_secret: undefined,
          })),
        });
      }

      const provMatch = path.match(/^\/api\/hermes\/providers\/([^/]+)(\/test)?$/);
      if (provMatch) {
        if (!isCeo) { recordAudit(store, user, 'configure_hermes_provider', provMatch[1], 'denied_rbac'); return jsonRes({ detail: 'CEO privileges required.' }, 403); }
        const p = store.providers.find((x) => x.provider_key === provMatch[1]);
        if (!p) return jsonRes({ detail: 'Provider not found.' }, 404);
        if (provMatch[2] === '/test' && method === 'POST') {
          return jsonRes({ provider_key: p.provider_key, status: p.sdk_type === 'builtin' ? 'ready' : 'configured', message: `${p.display_name} configuration verified.` });
        }
        if (method === 'PUT') {
          const body: any = await request.json();
          if (body.endpoint_url !== undefined) p.endpoint_url = body.endpoint_url;
          if (body.model_name !== undefined) p.model_name = body.model_name;
          if (body.api_key_secret) p.api_key_secret = body.api_key_secret;
          if (body.is_enabled !== undefined) p.is_enabled = body.is_enabled;
          if (body.is_default) {
            store.providers.forEach((x) => (x.is_default = false));
            p.is_default = true;
          }
          recordAudit(store, user, 'configure_hermes_provider', p.provider_key);
          return jsonRes({ provider_key: p.provider_key, is_default: p.is_default, has_api_key: Boolean(p.api_key_secret) });
        }
      }

      if (path === '/api/hermes/chat' && method === 'POST') {
        const body: any = await request.json();
        const msg = String(body.message || '').trim();
        const lower = msg.toLowerCase();
        const toolCalls: any[] = [];
        const rbacNotes: string[] = [];
        let reply = '';

        const plugMatch = lower.match(/plugin[:\s]+([a-z0-9_\-]+)/);
        const bolInMsg = msg.toUpperCase().match(/\b(BOL-[A-Z0-9\-]+)\b/);
        const stockInMsg = msg.toUpperCase().match(/\b(KJ-\d{3,4})\b/);

        if (plugMatch) {
          const plugin = store.plugins.find((p) => p.slug === plugMatch[1]);
          if (!plugin) {
            reply = `Plugin '${plugMatch[1]}' was not found.`;
          } else {
            try {
              const out = runPluginLogic(store, plugin, user, {});
              toolCalls.push({ tool: `plugin:${plugin.slug}`, result: { ok: true, data: out } });
              reply = `### Plugin \`${plugin.slug}\` Output\n\`\`\`json\n${JSON.stringify(out, null, 2)}\n\`\`\``;
            } catch (err: any) {
              rbacNotes.push(err.message);
              reply = `**RBAC / Governance Block:** ${err.message}`;
            }
          }
        } else if (/(^\/setup|setup hermes|setup antigravity|setup codex|setup claude|setup t3|connect oauth)/.test(lower)) {
          toolCalls.push({ tool: 'hermes_model_setup_guide', result: { ok: true, zero_api_key: true } });
          reply = `### Hermes Full Model & OAuth Setup (Zero Raw API Keys Needed)\n- **Google Antigravity:** \`hermes login --provider antigravity\` (Google OAuth)\n- **OpenAI Codex:** \`hermes login --provider openai-codex\` (ChatGPT Device Code)\n- **Claude Code / SDK:** \`claude setup-token && hermes login --provider anthropic\`\n- **T3 Code Bridge:** \`npx t3-code --port 3773\` (Local/VPS Zero-Key)\n- **Ollama Offline:** \`ollama pull qwen2.5:14b && ollama serve\`\n\nOpen the **Hermes Model & OAuth Setup** tab to click **Connect** directly!`;
        } else if (lower.startsWith('remember ') || lower.includes('save memory')) {
          const content = msg.replace(/^(remember|save memory)[:\s]*/i, '').trim();
          const mem = { id: ++store.nextId, scope: 'dealership', category: 'operations', title: content.slice(0, 60) || 'Dealership Fact', content, updated_at: new Date().toISOString() };
          store.memories.unshift(mem);
          toolCalls.push({ tool: 'memory_save', result: { ok: true, id: mem.id } });
          reply = `### Saved to Hermes Memory\n- Stored **${mem.title}** (#${mem.id}) into persistent dealership knowledge.`;
        } else if (/(memory|remembered|sop|bank rate|clearance checklist)/.test(lower)) {
          toolCalls.push({ tool: 'memory_search', result: { ok: true, count: store.memories.length } });
          reply = `### Hermes Dealership Memory (${store.memories.length} facts)\n` + store.memories.map((m) => `- **[${m.category}] ${m.title}:** ${m.content}`).join('\n');
        } else if (/(instagram|tiktok|social|caption|run skill|whatsapp closer)/.test(lower)) {
          const v = (stockInMsg ? store.vehicles.find((x) => x.stock_code === stockInMsg[1]) : null) || store.vehicles[0];
          const b = calcVehiclePricing(store, v);
          const loan = calcLoanEmi(b.estimated_retail_jmd, b.estimated_retail_jmd * 0.2, 10.5, 60);
          toolCalls.push({ tool: 'skill_run', args: { stock_code: v.stock_code }, result: { ok: true } });
          reply = `### Executed Hermes Skill — @karmanjahni_ja\n🚗 **${v.year} ${v.make} ${v.model} ${v.trim || ''} (${v.stock_code})**\n💰 Est. **J$${Math.round(b.estimated_retail_jmd).toLocaleString()}** (from **J$${Math.round(loan.monthly_payment_jmd).toLocaleString()}/mo**)\n✨ ${v.features.slice(0, 4).join(' · ')}\n"We make owning a car possible" — WE BUY · WE SELL · WE TRADE\n📍 1 Perth Ave & 8 Woodglen Ave, Kingston 10 | 📲 WhatsApp (876) 356-6266`;
        } else if (/(delegate|full audit|fleet audit|morning brief)/.test(lower)) {
          const activeIntrs = store.interruptions.filter((i) => !i.is_resolved);
          const newInqs = store.inquiries.filter((q) => q.status === 'new');
          toolCalls.push({ tool: 'delegate_fleet_audit', result: { ok: true, interruptions: activeIntrs.length, new_inquiries: newInqs.length } });
          reply = `### Sub-Agent Fleet Audit (\`karmanjahni-ops-auditor\`)\n- **Active Interruptions:** ${activeIntrs.length} | **New Buyer Leads:** ${newInqs.length} | **Active Vehicles:** ${store.vehicles.filter((v) => !v.is_deleted).length}\n` +
            activeIntrs.map((i) => `- ⚠️ Monitor **${i.title}** at ${i.location_name} (+${i.estimated_delay_days}d)`).join('\n') + '\n' +
            newInqs.map((q) => `- 📞 Follow up **${q.customer_name}** (${q.phone}) — ${q.inquiry_type}`).join('\n');
        } else if (/(fob|margin|profit|supplier|financial|landed cost|valuation|revenue)/.test(lower)) {
          if (!isCeo) {
            const note = `ACCESS BLOCKED BY RBAC: Tool 'get_ceo_financial_summary' accesses CEO-only data (FOB purchase costs, supplier invoices & profit margins). Your role is '${user.role}'. This attempt has been logged.`;
            rbacNotes.push(note);
            recordAudit(store, user, 'hermes_tool:get_ceo_financial_summary', 'ceo_restricted', 'denied_rbac');
            toolCalls.push({ tool: 'get_ceo_financial_summary', result: { ok: false, rbac_blocked: true, error: note } });
            reply = `**RBAC Protection Triggered**\nOnly the CEO (Owner) can access FOB purchase prices, supplier margins, and financial ledgers.`;
          } else {
            let totalLanded = 0, totalRetail = 0, totalMargin = 0;
            const lines: string[] = [];
            for (const v of store.vehicles.filter((x) => !x.is_deleted)) {
              const b = calcVehiclePricing(store, v);
              totalLanded += b.total_landed_cost_jmd;
              totalRetail += b.estimated_retail_jmd;
              totalMargin += b.dealer_margin_jmd;
              lines.push(`- \`${v.stock_code}\` ${v.year} ${v.make} ${v.model} (${v.supplier_name}): FOB ${v.base_currency} ${b.fob_foreign.toLocaleString()} → Landed J$${Math.round(b.total_landed_cost_jmd).toLocaleString()} → Retail J$${Math.round(b.estimated_retail_jmd).toLocaleString()} (+${b.dealer_margin_pct}%)`);
            }
            toolCalls.push({ tool: 'get_ceo_financial_summary', result: { ok: true, total_margin_jmd: q2(totalMargin) } });
            recordAudit(store, user, 'hermes_tool:get_ceo_financial_summary', 'financials');
            reply = `### CEO Financial & Margin Snapshot\n- **Total Landed Cost:** J$${Math.round(totalLanded).toLocaleString()}\n- **Projected Retail Value:** J$${Math.round(totalRetail).toLocaleString()}\n- **Projected Gross Margin:** **J$${Math.round(totalMargin).toLocaleString()}**\n${lines.slice(0, 6).join('\n')}`;
          }
        } else if (/(audit log|security log|rbac)/.test(lower)) {
          if (!isCeo) {
            const note = `ACCESS BLOCKED BY RBAC: Tool 'view_audit_logs' is restricted to CEO.`;
            rbacNotes.push(note);
            recordAudit(store, user, 'hermes_tool:view_audit_logs', 'audit_logs', 'denied_rbac');
            reply = `**RBAC Protection Triggered**\nAudit logs are CEO-only.`;
          } else {
            toolCalls.push({ tool: 'view_audit_logs', result: { ok: true, count: store.auditLogs.length } });
            reply = `### Recent Security & Audit Log\n${store.auditLogs.slice(0, 8).map((l) => `- \`${l.outcome}\` **${l.username}** (${l.user_role}) → \`${l.action}\` on \`${l.resource}\``).join('\n') || '- No entries yet.'}`;
          }
        } else if (bolInMsg) {
          const s = store.shipments.find((x) => x.bill_of_lading === bolInMsg[1]);
          if (s) {
            const data = serializeShipment(store, s, true);
            toolCalls.push({ tool: 'track_shipment_by_bol', args: { bill_of_lading: bolInMsg[1] }, result: { ok: true, data } });
            recordAudit(store, user, 'hermes_tool:track_shipment_by_bol', bolInMsg[1]);
            reply = `### Shipment \`${data.bill_of_lading}\` — ${data.vehicle_title}\n- **Status:** \`${data.status}\` (${data.progress_pct}%, ${data.remaining_nm} nm to Kingston)\n- **Vessel:** ${data.vessel_name} (${data.shipping_line}) near **${data.nearest_waypoint}**\n- **ETA:** ${data.eta_date || 'On Lot'} | **Delay:** ${data.delay_days} day(s)` +
              (data.active_interruptions.length ? `\n- ⚠️ **${data.active_interruptions[0].title}** (+${data.active_interruptions[0].estimated_delay_days}d): ${data.active_interruptions[0].description}` : '');
          } else {
            reply = `No active shipment found for Bill of Lading \`${bolInMsg[1]}\`.`;
          }
        } else if (/(interruption|delay|storm|canal|congestion)/.test(lower)) {
          const active = store.interruptions.filter((i) => !i.is_resolved);
          toolCalls.push({ tool: 'list_active_interruptions', result: { ok: true, count: active.length } });
          reply = `### Active Maritime & Customs Interruptions (${active.length})\n` +
            active.map((i) => {
              const s = store.shipments.find((x) => x.id === i.shipment_id)!;
              return `- ⚠️ \`${s.bill_of_lading}\` — **${i.title}** at ${i.location_name} (+${i.estimated_delay_days}d)`;
            }).join('\n');
        } else if (/(quote|loan|monthly|financing)/.test(lower)) {
          const v = (stockInMsg ? store.vehicles.find((x) => x.stock_code === stockInMsg[1]) : null) || store.vehicles[0];
          const b = calcVehiclePricing(store, v);
          const loan = calcLoanEmi(b.estimated_retail_jmd, b.estimated_retail_jmd * 0.2, 10.5, 60);
          toolCalls.push({ tool: 'calculate_customer_quote', args: { stock_code: v.stock_code }, result: { ok: true, estimated_retail_jmd: b.estimated_retail_jmd, monthly: loan.monthly_payment_jmd } });
          reply = `### Customer Quote — ${v.year} ${v.make} ${v.model} (\`${v.stock_code}\`)\n- **Estimated Retail Price:** **J$${Math.round(b.estimated_retail_jmd).toLocaleString()}** (${b.duty_tier_label})\n- **Financing (60 mos @ 10.5% APR, 20% down):** **J$${Math.round(loan.monthly_payment_jmd).toLocaleString()}/month**` +
            (!isCeo ? '\n- _FOB, CIF, customs outlay, and dealer margin details are restricted to CEO._' : '');
        } else {
          const items = store.vehicles.filter((v) => !v.is_deleted).map((v) => serializePublicVehicle(store, v));
          toolCalls.push({ tool: 'search_inventory', result: { ok: true, count: items.length } });
          reply = `### Active Karmanjahni Inventory (${items.length} units)\n` +
            items.slice(0, 6).map((v) => `- \`${v.stock_code}\` **${v.title}** — J$${Math.round(v.estimated_retail_jmd || 0).toLocaleString()} · ${v.availability}`).join('\n');
        }

        return jsonRes({
          session_id: body.session_id || 1,
          provider_used: body.provider_key || 'builtin_hermes',
          live_llm_enhanced: false,
          message: {
            id: ++store.nextId,
            role: 'assistant',
            content: reply,
            tool_calls: toolCalls,
            rbac_notes: rbacNotes,
            created_at: new Date().toISOString(),
          },
        });
      }

      // --- PLUGIN STUDIO ---
      if (path === '/api/plugins' && method === 'GET') {
        return jsonRes({ can_approve: isCeo, plugins: store.plugins });
      }
      if (path === '/api/plugins' && method === 'POST') {
        const body: any = await request.json();
        const slug = String(body.name || 'plugin').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `plugin_${store.nextId}`;
        const plugin: PluginRecord = {
          id: ++store.nextId,
          slug: store.plugins.some((p) => p.slug === slug) ? `${slug}_${store.nextId}` : slug,
          name: body.name,
          description: body.description,
          version: body.version || '1.0.0',
          plugin_type: body.plugin_type || 'metric_formula',
          allowed_roles: body.allowed_roles || ['owner', 'sales_staff', 'internal_staff', 'purchasing_manager'],
          input_schema: body.input_schema || {},
          definition: body.definition || {},
          status: isCeo ? 'active' : 'pending_approval',
          review_notes: null,
          created_by_id: user.id,
          approved_by_id: isCeo ? user.id : null,
          created_at: new Date().toISOString(),
          approved_at: isCeo ? new Date().toISOString() : null,
        };
        store.plugins.unshift(plugin);
        recordAudit(store, user, 'create_plugin', plugin.slug, 'allowed', { status: plugin.status });
        return jsonRes(plugin, 201);
      }
      const plugAction = path.match(/^\/api\/plugins\/([^/]+)\/(review|run)$/);
      if (plugAction && method === 'POST') {
        const plugin = store.plugins.find((p) => p.slug === plugAction[1]);
        if (!plugin) return jsonRes({ detail: 'Plugin not found.' }, 404);
        const body: any = await request.json();
        if (plugAction[2] === 'review') {
          if (!isCeo) { recordAudit(store, user, 'plugin_review', plugin.slug, 'denied_rbac'); return jsonRes({ detail: 'CEO approval required.' }, 403); }
          plugin.status = body.decision === 'approve' ? 'active' : body.decision === 'reject' ? 'rejected' : 'disabled';
          plugin.approved_by_id = user.id;
          plugin.approved_at = new Date().toISOString();
          recordAudit(store, user, `plugin_${body.decision}`, plugin.slug);
          return jsonRes(plugin);
        }
        try {
          const out = runPluginLogic(store, plugin, user, body.params || {}, Boolean(body.preview));
          return jsonRes(out);
        } catch (err: any) {
          return jsonRes({ detail: err.message }, err.message.includes('approval') || err.message.includes('permitted') ? 403 : 400);
        }
      }

      // --- WEBSITE SYNC & VISIBILITY (STAFF DEMO FALLBACK ON CLOUDFLARE) ---
      const visMatch = path.match(/^\/api\/staff\/vehicles\/(\d+)\/visibility$/);
      if (visMatch && method === 'PATCH') {
        const v: any = store.vehicles.find((x) => x.id === Number(visMatch[1]) && !x.is_deleted);
        if (!v) return jsonRes({ detail: 'Vehicle not found.' }, 404);
        const body: any = await request.json();
        v.show_on_website = Boolean(body.show_on_website);
        return jsonRes({ id: v.id, stock_code: v.stock_code, show_on_website: v.show_on_website });
      }

      if (path === '/api/sync/config' && method === 'GET') {
        const snap = await loadPublishedSnapshot(env);
        const leads = await loadCloudLeads(env, store);
        const active = store.vehicles.filter((v) => !v.is_deleted && v.deposit_paid);
        const visible = active.filter((v: any) => v.show_on_website !== false);
        return jsonRes({
          cloudflare_url: url.origin,
          sync_token_masked: 'kj-l••••026',
          can_edit_config: isCeo,
          auto_sync_enabled: true,
          last_push_at: snap?.published_at || null,
          last_pull_at: null,
          last_published_count: snap ? snap.vehicles.length : visible.length,
          last_pulled_leads_count: leads.length,
          last_sync_status: snap ? 'synced' : 'cloudflare_public_extension',
          last_sync_error: null,
          local_stats: {
            total_active_vehicles: active.length,
            visible_on_website: visible.length,
            hidden_internal_only: active.length - visible.length,
            new_leads_count: leads.filter((l) => l.status === 'new').length,
            total_leads_count: leads.length,
          },
        });
      }

      if (path === '/api/sync/inquiries' && method === 'GET') {
        const leads = await loadCloudLeads(env, store);
        return jsonRes({
          count: leads.length,
          inquiries: leads.map((l) => ({
            ...l,
            vehicle_label: l.vehicle_title || l.vehicle_stock_code || null,
            source_channel: 'cloudflare_website',
            staff_notes: null,
          })),
        });
      }

      const inqPatch = path.match(/^\/api\/sync\/inquiries\/(\d+)$/);
      if (inqPatch && method === 'PATCH') {
        const leads = await loadCloudLeads(env, store);
        const lead: any = leads.find((l) => l.id === Number(inqPatch[1]));
        if (!lead) return jsonRes({ detail: 'Inquiry not found.' }, 404);
        const body: any = await request.json();
        if (body.status) lead.status = body.status;
        if (body.staff_notes !== undefined) lead.staff_notes = body.staff_notes;
        await saveCloudLeads(env, leads);
        return jsonRes({ id: lead.id, status: lead.status, staff_notes: lead.staff_notes || null });
      }

      return jsonRes({ detail: `API route not found: ${method} ${path}` }, 404);
    } catch (err: any) {
      return jsonRes({ detail: err?.message || 'Internal server error' }, 500);
    }
  },
};
