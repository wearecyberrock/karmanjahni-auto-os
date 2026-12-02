import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  ExternalLink,
  Eye,
  EyeOff,
  Inbox,
  Laptop,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { AuthUser, apiFetch } from '../../api/client';

interface SyncConfigData {
  cloudflare_url: string;
  sync_token_masked: string;
  can_edit_config: boolean;
  auto_sync_enabled: boolean;
  last_push_at: string | null;
  last_pull_at: string | null;
  last_published_count: number;
  last_pulled_leads_count: number;
  last_sync_status: string;
  last_sync_error: string | null;
  local_stats: {
    total_active_vehicles: number;
    visible_on_website: number;
    hidden_internal_only: number;
    new_leads_count: number;
    total_leads_count: number;
  };
}

interface StaffVehicleLite {
  id: number;
  stock_code: string;
  title: string;
  availability: string;
  estimated_retail_jmd: number | null;
  show_on_website?: boolean;
  photo_urls?: string[];
}

interface LeadItem {
  id: number;
  vehicle_id: number | null;
  vehicle_label: string | null;
  inquiry_type: string;
  customer_name: string;
  phone: string;
  email: string | null;
  preferred_date: string | null;
  trade_in_details: string | null;
  message: string | null;
  status: string;
  source_channel: string;
  staff_notes: string | null;
  created_at: string | null;
}

interface Props {
  user: AuthUser;
  runtime: string;
}

export const WebsiteSyncPanel: React.FC<Props> = ({ user, runtime }) => {
  const isCloudflareEdge = runtime === 'cloudflare-public-extension';
  const [config, setConfig] = useState<SyncConfigData | null>(null);
  const [vehicles, setVehicles] = useState<StaffVehicleLite[]>([]);
  const [leads, setLeads] = useState<LeadItem[]>([]);
  const [leadFilter, setLeadFilter] = useState<string>('all');
  const [cfUrl, setCfUrl] = useState('');
  const [syncToken, setSyncToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadAll = async () => {
    try {
      const [cfg, vehRes, leadRes] = await Promise.all([
        apiFetch<SyncConfigData>('/api/sync/config'),
        apiFetch<{ vehicles: StaffVehicleLite[] }>('/api/staff/vehicles'),
        apiFetch<{ inquiries: LeadItem[] }>('/api/sync/inquiries'),
      ]);
      setConfig(cfg);
      setCfUrl(cfg.cloudflare_url);
      setVehicles(vehRes.vehicles || []);
      setLeads(leadRes.inquiries || []);
    } catch (e: any) {
      setBanner({ kind: 'err', text: e?.message || 'Failed to load website sync status.' });
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleToggleVisibility = async (v: StaffVehicleLite) => {
    const nextVal = !(v.show_on_website ?? true);
    try {
      await apiFetch(`/api/staff/vehicles/${v.id}/visibility`, {
        method: 'PATCH',
        body: JSON.stringify({ show_on_website: nextVal }),
      });
      setVehicles((prev) => prev.map((x) => (x.id === v.id ? { ...x, show_on_website: nextVal } : x)));
      setBanner({
        kind: 'ok',
        text: `${v.stock_code} is now ${nextVal ? 'VISIBLE on the public website' : 'HIDDEN (office-only)'}. Click "Sync Website Now" to publish.`,
      });
      loadAll();
    } catch (e: any) {
      setBanner({ kind: 'err', text: e?.message || 'Could not update visibility.' });
    }
  };

  const handleSyncAction = async (mode: 'full' | 'push' | 'pull') => {
    setBusy(true);
    setBanner(null);
    try {
      const res: any = await apiFetch(`/api/sync/${mode}`, { method: 'POST' });
      if (mode === 'full') {
        setBanner({
          kind: 'ok',
          text: `Two-Way Sync Complete! Published ${res.push.published_vehicles} public vehicles to Cloudflare & pulled ${res.pull.new_leads_imported} new customer lead(s).`,
        });
      } else if (mode === 'push') {
        setBanner({
          kind: 'ok',
          text: `Published ${res.published_vehicles} public vehicles & ${res.published_shipments} arrival routes to ${res.cloudflare_url}.`,
        });
      } else {
        setBanner({
          kind: 'ok',
          text: `Pulled ${res.new_leads_imported} new customer lead(s) from the live Cloudflare website (${res.total_remote_seen} total remote).`,
        });
      }
      await loadAll();
    } catch (e: any) {
      setBanner({ kind: 'err', text: e?.message || 'Sync failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      await apiFetch('/api/sync/config', {
        method: 'PUT',
        body: JSON.stringify({
          cloudflare_url: cfUrl.trim(),
          sync_token: syncToken.trim() || undefined,
        }),
      });
      setSyncToken('');
      setBanner({ kind: 'ok', text: 'Cloudflare website sync pairing saved.' });
      await loadAll();
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'Failed to save sync settings.' });
    } finally {
      setBusy(false);
    }
  };

  const handleLeadStatus = async (lead: LeadItem, status: string) => {
    try {
      await apiFetch(`/api/sync/inquiries/${lead.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setLeads((prev) => prev.map((x) => (x.id === lead.id ? { ...x, status } : x)));
    } catch (e: any) {
      setBanner({ kind: 'err', text: e?.message || 'Could not update lead status.' });
    }
  };

  const filteredLeads = leadFilter === 'all' ? leads : leads.filter((l) => l.status === leadFilter);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Architecture Banner */}
      <div
        className="card card-pad"
        style={{
          background: isCloudflareEdge
            ? 'linear-gradient(135deg, #fffdf8 0%, #f5ebd4 100%)'
            : 'linear-gradient(135deg, #f3faf6 0%, #fffdf8 100%)',
          borderColor: isCloudflareEdge ? 'var(--gold)' : 'var(--sage)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 14 }}>
          <div style={{ maxWidth: 680 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              {isCloudflareEdge ? <Cloud size={18} color="var(--gold-deep)" /> : <Laptop size={18} color="var(--sage)" />}
              <strong style={{ color: 'var(--navy)', fontSize: '1.04rem' }}>
                {isCloudflareEdge
                  ? '24/7 Cloudflare Public Website Extension (Synced from Local Desktop App)'
                  : 'Local Desktop OS ↔ 24/7 Cloudflare Public Website Bridge'}
              </strong>
            </div>
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-muted)', lineHeight: 1.5 }}>
              {isCloudflareEdge
                ? 'This public website runs 24/7 on Cloudflare Free Tier so Kingston shoppers can browse vehicles and submit leads even when the office computer is closed. Run the Karmanjahni Desktop App on the dealership PC for Full Real Hermes AI (Antigravity, Codex, Claude Code, T3 Code, Ollama), CEO Financial Vault, and 1-click website publishing.'
                : 'Your office computer runs the full database, CEO financials, and Full Real Hermes AI privately ($0/month hosting). Use the sync controls below to publish ONLY public-safe cars to Cloudflare and pull incoming customer inquiries straight into your office inbox.'}
            </p>
          </div>

          {!isCloudflareEdge && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                id="sync-full-btn"
                disabled={busy}
                onClick={() => handleSyncAction('full')}
              >
                <RefreshCw size={15} className={busy ? 'spin' : ''} />
                {busy ? 'Syncing...' : 'Sync Website & Pull Leads'}
              </button>
              <button
                type="button"
                className="btn btn-gold btn-sm"
                disabled={busy}
                onClick={() => handleSyncAction('push')}
              >
                <CloudUpload size={15} /> Push Catalog Only
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={busy}
                onClick={() => handleSyncAction('pull')}
              >
                <CloudDownload size={15} /> Pull Leads Only
              </button>
            </div>
          )}
        </div>

        {/* Privacy Guarantee Strip */}
        <div
          style={{
            marginTop: 14,
            paddingTop: 12,
            borderTop: '1px solid var(--border)',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 14,
            fontSize: '0.8rem',
            color: 'var(--ink-muted)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--sage)', fontWeight: 700 }}>
            <ShieldCheck size={15} /> Hard Privacy Filter Active:
          </span>
          <span>Pushes: Photos, Specs, Public JMD Estimate, Public Arrival Status</span>
          <span style={{ color: 'var(--terracotta)', fontWeight: 600 }}>
            Never Leaves Office PC: FOB Cost · Supplier Invoices · Profit Margins · BoL Numbers · Hermes OAuth/AI
          </span>
        </div>
      </div>

      {banner && (
        <div
          className="card"
          style={{
            padding: '12px 16px',
            borderColor: banner.kind === 'ok' ? 'var(--sage)' : 'var(--terracotta)',
            background: banner.kind === 'ok' ? 'var(--sage-wash)' : 'var(--terracotta-wash)',
            color: banner.kind === 'ok' ? 'var(--sage)' : 'var(--terracotta)',
            fontWeight: 600,
            fontSize: '0.88rem',
          }}
        >
          {banner.text}
        </div>
      )}

      {/* Telemetry Summary Cards */}
      {config && (
        <div className="grid-4" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
          <div className="card card-pad">
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>Shown on Public Website</div>
            <div style={{ fontSize: '1.55rem', fontWeight: 800, color: 'var(--navy)' }}>
              {config.local_stats.visible_on_website}{' '}
              <span style={{ fontSize: '0.84rem', fontWeight: 500, color: 'var(--ink-muted)' }}>
                / {config.local_stats.total_active_vehicles} active
              </span>
            </div>
          </div>
          <div className="card card-pad">
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>Hidden (Office-Only)</div>
            <div style={{ fontSize: '1.55rem', fontWeight: 800, color: 'var(--amber)' }}>
              {config.local_stats.hidden_internal_only}
            </div>
          </div>
          <div className="card card-pad">
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>New Customer Leads</div>
            <div style={{ fontSize: '1.55rem', fontWeight: 800, color: 'var(--sea-deep)' }}>
              {config.local_stats.new_leads_count}{' '}
              <span style={{ fontSize: '0.84rem', fontWeight: 500, color: 'var(--ink-muted)' }}>
                ({config.local_stats.total_leads_count} total)
              </span>
            </div>
          </div>
          <div className="card card-pad">
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>Last Website Sync</div>
            <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--navy)', marginTop: 4 }}>
              {config.last_push_at ? new Date(config.last_push_at).toLocaleString() : 'Ready to publish'}
            </div>
            <a
              href={config.cloudflare_url}
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: '0.76rem', color: 'var(--sea-deep)', display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4 }}
            >
              Open Live Site <ExternalLink size={12} />
            </a>
          </div>
        </div>
      )}

      {/* 1. Control What Staff Show on the Public Website */}
      <div className="card card-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div>
            <h2 className="display-font" style={{ margin: 0, fontSize: '1.2rem', color: 'var(--navy)' }}>
              Control What Appears on the Public Website
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
              Toggle individual vehicles ON/OFF for public shoppers, then click <strong>Sync Website &amp; Pull Leads</strong>.
            </p>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
          {vehicles.map((v) => {
            const visible = v.show_on_website ?? true;
            return (
              <div
                key={v.id}
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: '12px 14px',
                  background: visible ? '#fffdf8' : '#f4f0e8',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--navy)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {v.title}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                    {v.stock_code} · {v.availability}
                    {v.estimated_retail_jmd ? ` · J$${Math.round(v.estimated_retail_jmd).toLocaleString()}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${visible ? 'btn-sea' : 'btn-outline'}`}
                  onClick={() => handleToggleVisibility(v)}
                  title={visible ? 'Shown on Cloudflare website — click to hide' : 'Hidden from website — click to show'}
                >
                  {visible ? <Eye size={14} /> : <EyeOff size={14} />}
                  {visible ? 'Live' : 'Hidden'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Incoming Customer Leads from Cloudflare Website */}
      <div className="card card-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Inbox size={19} color="var(--sea-deep)" />
            <div>
              <h2 className="display-font" style={{ margin: 0, fontSize: '1.2rem', color: 'var(--navy)' }}>
                Customer Leads &amp; Website Inquiries
              </h2>
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                Test drives, trade-ins, and financing inquiries submitted by shoppers on the public Cloudflare website.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {['all', 'new', 'contacted', 'scheduled', 'closed'].map((st) => (
              <button
                key={st}
                type="button"
                className={`btn btn-sm ${leadFilter === st ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setLeadFilter(st)}
              >
                {st.charAt(0).toUpperCase() + st.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {filteredLeads.length === 0 ? (
          <div style={{ padding: 20, textAlign: 'center', color: 'var(--ink-muted)', fontSize: '0.88rem' }}>
            No customer inquiries in this view yet. Click <strong>Pull Leads</strong> to fetch new requests from Cloudflare.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {filteredLeads.map((lead) => {
              const waDigits = lead.phone.replace(/\D/g, '');
              const waHref = `https://wa.me/${waDigits.startsWith('1') ? waDigits : '1876' + waDigits.slice(-7)}?text=${encodeURIComponent(
                `Hi ${lead.customer_name}, this is Karmanjahni Company Limited in Kingston following up on your ${lead.inquiry_type.replace('_', ' ')} request${lead.vehicle_label ? ` for the ${lead.vehicle_label}` : ''}.`
              )}`;
              return (
                <div
                  key={lead.id}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                    padding: 14,
                    background: '#fffdf8',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <div style={{ flex: '1 1 280px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                      <strong style={{ color: 'var(--navy)' }}>{lead.customer_name}</strong>
                      <span className={`badge ${lead.source_channel === 'cloudflare_website' ? 'badge-sea' : 'badge-navy'}`}>
                        {lead.source_channel === 'cloudflare_website' ? 'Cloudflare Website' : 'Local Office'}
                      </span>
                      <span className="badge badge-gold">{lead.inquiry_type.replace('_', ' ')}</span>
                      <span className={`badge ${lead.status === 'new' ? 'badge-amber' : 'badge-sage'}`}>
                        {lead.status}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                      📞 {lead.phone} {lead.email ? `· ✉️ ${lead.email}` : ''} {lead.vehicle_label ? `· 🚗 ${lead.vehicle_label}` : ''}
                    </div>
                    {lead.message && <p style={{ margin: '6px 0 0', fontSize: '0.85rem' }}>{lead.message}</p>}
                    {lead.trade_in_details && (
                      <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                        <strong>Trade-in:</strong> {lead.trade_in_details}
                      </p>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <a href={waHref} target="_blank" rel="noreferrer" className="btn btn-gold btn-sm">
                      <MessageSquare size={14} /> WhatsApp
                    </a>
                    <select
                      className="select"
                      style={{ minHeight: 36, width: 'auto', padding: '4px 10px', fontSize: '0.82rem' }}
                      value={lead.status}
                      onChange={(e) => handleLeadStatus(lead, e.target.value)}
                    >
                      <option value="new">New</option>
                      <option value="contacted">Contacted</option>
                      <option value="scheduled">Scheduled</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. CEO Cloudflare Bridge Pairing Settings */}
      {!isCloudflareEdge && user.is_ceo && (
        <form onSubmit={handleSaveConfig} className="card card-pad">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <CheckCircle2 size={17} color="var(--sage)" />
            <h3 style={{ margin: 0, fontSize: '1rem', color: 'var(--navy)' }}>
              CEO Cloudflare Extension Pairing
            </h3>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <div className="field">
              <label>Public Cloudflare Website URL</label>
              <input
                className="input"
                value={cfUrl}
                onChange={(e) => setCfUrl(e.target.value)}
                placeholder="https://karmanjahni.poweredbyagentsar.workers.dev"
              />
            </div>
            <div className="field">
              <label>Sync Pairing Secret (matches Cloudflare SYNC_SECRET · current: {config?.sync_token_masked})</label>
              <input
                className="input"
                type="password"
                value={syncToken}
                onChange={(e) => setSyncToken(e.target.value)}
                placeholder="Leave blank to keep existing token"
              />
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
              Save Pairing Settings
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
