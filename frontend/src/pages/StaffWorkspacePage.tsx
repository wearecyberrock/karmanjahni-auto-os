import React, { useState } from 'react';
import { Calculator, Car, Cpu, DollarSign, Lock, Puzzle, Sparkles } from 'lucide-react';
import { AuthUser } from '../api/client';
import { HermesConsole } from '../components/StaffCockpit/HermesConsole';
import { PluginStudio } from '../components/StaffCockpit/PluginStudio';
import { ProviderSetupPanel } from '../components/StaffCockpit/ProviderSetupPanel';
import {
  CeoFinancialsAndAuditPanel,
  InventoryAndShipmentsPanel,
  PricingAndFxPanel,
} from '../components/StaffCockpit/OperationsPanels';

interface Props {
  user: AuthUser;
}

type TabKey = 'hermes' | 'inventory' | 'plugins' | 'pricing' | 'sdks' | 'ceo';

export const StaffWorkspacePage: React.FC<Props> = ({ user }) => {
  const [tab, setTab] = useState<TabKey>('hermes');

  return (
    <div className="container" style={{ paddingTop: 20, paddingBottom: 48 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div>
          <h1 className="display-font" style={{ margin: 0, fontSize: 'clamp(1.4rem, 4vw, 2rem)', color: 'var(--navy)' }}>
            Karmanjahni Operations &amp; Hermes Core
          </h1>
          <div style={{ fontSize: '0.86rem', color: 'var(--ink-muted)' }}>
            Signed in as <strong>{user.full_name}</strong> ({user.username}) ·{' '}
            <span className={`badge ${user.is_ceo ? 'badge-gold' : 'badge-navy'}`}>
              {user.is_ceo ? 'CEO / Owner Clearance' : `${user.role} (RBAC Guarded)`}
            </span>
          </div>
        </div>
      </div>

      {/* Horizontally scrollable touch-friendly pill tabs on mobile */}
      <div className="cockpit-tabs" style={{ marginBottom: 18 }}>
        <button type="button" id="tab-hermes" className={`tab-pill ${tab === 'hermes' ? 'active' : ''}`} onClick={() => setTab('hermes')}>
          <Sparkles size={15} /> Hermes AI
        </button>
        <button type="button" id="tab-inventory" className={`tab-pill ${tab === 'inventory' ? 'active' : ''}`} onClick={() => setTab('inventory')}>
          <Car size={15} /> Inventory &amp; BoL
        </button>
        <button type="button" id="tab-plugins" className={`tab-pill ${tab === 'plugins' ? 'active' : ''}`} onClick={() => setTab('plugins')}>
          <Puzzle size={15} /> Plugin Studio
        </button>
        <button type="button" id="tab-pricing" className={`tab-pill ${tab === 'pricing' ? 'active' : ''}`} onClick={() => setTab('pricing')}>
          <Calculator size={15} /> FX &amp; Duty Math
        </button>
        <button type="button" id="tab-sdks" className={`tab-pill ${tab === 'sdks' ? 'active' : ''}`} onClick={() => setTab('sdks')}>
          {user.is_ceo ? <Cpu size={15} /> : <Lock size={14} />} SDKs (Antigravity / Codex / Claude / T3)
        </button>
        <button type="button" id="tab-ceo" className={`tab-pill ${tab === 'ceo' ? 'active' : ''}`} onClick={() => setTab('ceo')}>
          {user.is_ceo ? <DollarSign size={15} /> : <Lock size={14} />} CEO Vault &amp; Audit
        </button>
      </div>

      {tab === 'hermes' && <HermesConsole user={user} />}
      {tab === 'inventory' && <InventoryAndShipmentsPanel user={user} />}
      {tab === 'plugins' && <PluginStudio user={user} />}
      {tab === 'pricing' && <PricingAndFxPanel user={user} />}
      {tab === 'sdks' && <ProviderSetupPanel user={user} />}
      {tab === 'ceo' && <CeoFinancialsAndAuditPanel user={user} />}
    </div>
  );
};
