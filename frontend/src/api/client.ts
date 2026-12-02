export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  email: string;
  role: 'owner' | 'purchasing_manager' | 'sales_staff' | 'internal_staff';
  is_ceo: boolean;
  is_active: boolean;
  blocked_capabilities: string[];
}

export interface PublicVehicle {
  id: number;
  stock_code: string;
  make: string;
  model: string;
  trim?: string | null;
  year: number;
  title: string;
  category: string;
  fuel_type: string;
  transmission: string;
  drive_type?: string | null;
  engine_cc: number;
  weight_kg?: number | null;
  color?: string | null;
  mileage_km?: number | null;
  origin_country: string;
  lot_location: string;
  description?: string | null;
  features: string[];
  photo_urls: string[];
  illustration_style: string;
  is_featured: boolean;
  estimated_retail_jmd: number | null;
  duty_tier_label?: string | null;
  availability: string;
  shipment_status: string;
  estimated_arrival?: string | null;
  shipment_progress_pct: number;
  active_interruptions: {
    title: string;
    category: string;
    severity: string;
    location_name: string;
    estimated_delay_days: number;
  }[];
}

export interface MapShipment {
  shipment_id: number;
  vehicle_id: number;
  stock_code: string;
  vehicle_title: string;
  category: string;
  status: string;
  origin_port: string;
  destination_port: string;
  current_lat: number;
  current_lng: number;
  heading_deg: number;
  speed_knots: number;
  progress_pct: number;
  remaining_nm: number;
  total_nm: number;
  nearest_waypoint: string;
  departure_date?: string | null;
  eta_date?: string | null;
  delay_days: number;
  delay_reason?: string | null;
  waypoints: { name: string; lat: number; lng: number }[];
  active_interruptions: {
    id: number;
    severity: string;
    category: string;
    title: string;
    description: string;
    location_name: string;
    lat: number;
    lng: number;
    estimated_delay_days: number;
  }[];
  has_interruption: boolean;
  bill_of_lading?: string;
  vessel_name?: string;
  shipping_line?: string;
  container_no?: string;
}

export interface LocalGpsUnit {
  id: number;
  vehicle_id: number;
  stock_code: string;
  vehicle_title: string;
  device_id: string;
  mode: string;
  lat: number;
  lng: number;
  speed_kmh: number;
  heading_deg: number;
  battery_pct: number;
  geofence_status: string;
  driver_name?: string | null;
  destination_label: string;
  notes?: string | null;
  last_ping_at?: string | null;
}

export interface KarmanjahniLot {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  phone: string;
}

const TOKEN_KEY = 'karmanjahni_os_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const resp = await fetch(path, { ...options, headers });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.detail || `Request failed (${resp.status})`);
  }
  return data as T;
}

export function formatJmd(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Contact for Quote';
  return `J$${Math.round(value).toLocaleString('en-US')}`;
}
