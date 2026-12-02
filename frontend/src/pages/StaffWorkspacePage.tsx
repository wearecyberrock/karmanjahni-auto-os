import React, { useEffect, useState } from 'react';
import { Calculator, Car, Cloud, DollarSign, Laptop, Lock, Puzzle, Sparkles, Tablet, Wand2 } from 'lucide-react';
import { AuthUser, apiFetch } from '../api/client';
import { HermesConsole } from '../components/StaffCockpit/HermesConsole';
import { PluginStudio } from '../components/StaffCockpit/PluginStudio';
import { ProviderSetupPanel } from '../components/StaffCockpit/ProviderSetupPanel';
import { WebsiteSyncPanel } from '../components/StaffCockpit/WebsiteSyncPanel';
import {
  CeoFinancialsAndAuditPanel,
  InventoryAndShipmentsPanel,
  PricingAndFxPanel,
  SalesTabletShowcasePanel,
} from '../components/StaffCockpit/OperationsPanels';

interface Props {
  user: AuthUser;
}

type TabKey = 'hermes' | 'sync' | 'inventory' | 'tablet' | 'plugins' | 'pricing' | 'sdks' | 'ceo';

export const StaffWorkspacePage: React.FC<Props> = ({ user }) => {
  const [tab, setTab] = useState<TabKey>('hermes');
  const [runtime, setRuntime] = useState<string>('local-desktop');

  useEffect(() => {
    apiFetch<{ runtime?: string }>('/api/health')
      .then((h) => {
        if (h?.runtime) setRuntime(h.runtime);
      })
      .catch(() => {});
  }, []);

  const isCloudflareEdge = runtime === 'cloudflare-public-extension';

  return (
    <div className="container" style={{ paddingTop: 20, paddingBottom: 48 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div>
          <h1 className="display-font" style={{ margin: 0, fontSize: 'clamp(1.4rem, 4vw, 2rem)', color: 'var(--navy)' }}>
            Karmanjahni Operations &amp; Full Hermes Core
          </h1>
          <div style={{ fontSize: '0.86rem', color: 'var(--ink-muted)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 4 }}>
            <span>
              Signed in as <strong>{user.full_name}</strong> ({user.username})
            </span>
            <span className={`badge ${user.is_ceo ? 'badge-gold' : 'badge-sage'}`}>
              {user.is_ceo ? 'CEO / Owner Full Clearance' : `${user.role} (Full Ops + Hermes Unlocked)`}
            </span>
            <span className={`badge ${isCloudflareEdge ? 'badge-amber' : 'badge-sea'}`}>
              {isCloudflareEdge ? <Cloud size={12} /> : <Laptop size={12} />}
              {isCloudflareEdge ? 'Cloudflare Public Extension' : 'Local Desktop App · Full Hermes'}
            </span>
          </div>
        </div>
      </div>

      {isCloudflareEdge && (
        <div
          className="card"
          style={{
            padding: '12px 16px',
            marginBottom: 14,
            borderColor: 'var(--gold)',
            background: 'linear-gradient(135deg, #fffdf8, #f7ecd6)',
            fontSize: '0.84rem',
            color: 'var(--navy)',
          }}
        >
          <strong>Cloudflare Public Website Mode:</strong> Full local Hermes AI (Antigravity, Codex, Claude Code, T3 Code, Ollama, persistent SQLite DB &amp; CEO Vault) runs privately on the{' '}
          <strong>Karmanjahni Desktop App</strong> ($0/mo hosting). Use the Desktop App to publish cars to this 24/7 website and pull incoming customer leads.
        </div>
      )}

      {/* Horizontally scrollable touch-friendly pill tabs on mobile */}
      <div className="cockpit-tabs" style={{ marginBottom: 18 }}>
        <button type="button" id="tab-hermes" className={`tab-pill ${tab === 'hermes' ? 'active' : ''}`} onClick={() => setTab('hermes')}>
          <Sparkles size={15} /> Full Hermes AI
        </button>
        <button type="button" id="tab-sync" className={`tab-pill ${tab === 'sync' ? 'active' : ''}`} onClick={() => setTab('sync')}>
          <Cloud size={15} /> Website Sync &amp; Leads
        </button>
        <button type="button" id="tab-inventory" className={`tab-pill ${tab === 'inventory' ? 'active' : ''}`} onClick={() => setTab('inventory')}>
          <Car size={15} /> BoL, Vehicles &amp; Edit
        </button>
        <button type="button" id="tab-tablet" className={`tab-pill ${tab === 'tablet' ? 'active' : ''}`} onClick={() => setTab('tablet')}>
          <Tablet size={15} /> Lot Tablet (F-03)
        </button>
        <button type="button" id="tab-plugins" className={`tab-pill ${tab === 'plugins' ? 'active' : ''}`} onClick={() => setTab('plugins')}>
          <Puzzle size={15} /> Plugin Studio
        </button>
        <button type="button" id="tab-pricing" className={`tab-pill ${tab === 'pricing' ? 'active' : ''}`} onClick={() => setTab('pricing')}>
          <Calculator size={15} /> FX &amp; Duty Editor
        </button>
        <button type="button" id="tab-sdks" className={`tab-pill ${tab === 'sdks' ? 'active' : ''}`} onClick={() => setTab('sdks')}>
          <Wand2 size={15} /> Hermes Model &amp; OAuth Setup
        </button>
        <button type="button" id="tab-ceo" className={`tab-pill ${tab === 'ceo' ? 'active' : ''}`} onClick={() => setTab('ceo')}>
          {user.is_ceo ? <DollarSign size={15} /> : <Lock size={14} />} CEO Vault &amp; Audit
        </button>
      </div>

      {tab === 'hermes' && <HermesConsole user={user} />}
      {tab === 'sync' && <WebsiteSyncPanel user={user} runtime={runtime} />}
      {tab === 'inventory' && <InventoryAndShipmentsPanel user={user} />}
      {tab === 'tablet' && <SalesTabletShowcasePanel />}
      {tab === 'plugins' && <PluginStudio user={user} />}
      {tab === 'pricing' && <PricingAndFxPanel user={user} />}
      {tab === 'sdks' && <ProviderSetupPanel user={user} />}
      {tab === 'ceo' && <CeoFinancialsAndAuditPanel user={user} />}
    </div>
  );
};
