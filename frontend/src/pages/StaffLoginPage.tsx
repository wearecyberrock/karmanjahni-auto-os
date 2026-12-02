import React, { useState } from 'react';
import { Lock, ShieldAlert, Sparkles } from 'lucide-react';
import { AuthUser, apiFetch, setToken } from '../api/client';

interface Props {
  onLoginSuccess: (user: AuthUser) => void;
}

export const StaffLoginPage: React.FC<Props> = ({ onLoginSuccess }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ access_token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setToken(res.access_token);
      onLoginSuccess(res.user);
    } catch (err: any) {
      setError(err.message || 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (u: string, p: string) => {
    setUsername(u);
    setPassword(p);
  };

  return (
    <div className="container" style={{ paddingTop: 28, paddingBottom: 56, maxWidth: 520 }}>
      <div className="watercolor-wash-panel card-pad">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <img src="/art/karmanjahni-logo.jpg" alt="Karmanjahni" className="brand-crest" />
          <div>
            <h1 className="display-font" style={{ margin: 0, fontSize: '1.5rem', color: 'var(--navy)' }}>
              Staff &amp; CEO Command Login
            </h1>
            <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
              Hermes AI Operations · Live Telemetry · RBAC Protected
            </div>
          </div>
        </div>

        <div
          style={{
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--sea-wash)',
            fontSize: '0.82rem',
            color: 'var(--sea-deep)',
            marginBottom: 16,
            display: 'flex',
            gap: 8,
            alignItems: 'flex-start',
          }}
        >
          <Sparkles size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            Hermes AI is restricted exclusively to Karmanjahni staff &amp; CEO. Supplier FOB costs, profit margins, FX overrides, SDK keys, and plugin approvals are hard-locked to the CEO role.
          </span>
        </div>

        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="field">
            <label htmlFor="staff-username">Username</label>
            <input
              id="staff-username"
              className="input"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="ceo_karmanjahni or sales_maya"
            />
          </div>
          <div className="field">
            <label htmlFor="staff-password">Password</label>
            <input
              id="staff-password"
              type="password"
              className="input"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
            />
          </div>

          {error && (
            <div className="rbac-alert-box" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldAlert size={16} /> {error}
            </div>
          )}

          <button type="submit" id="staff-login-submit" className="btn btn-primary" disabled={loading}>
            <Lock size={16} /> {loading ? 'Verifying...' : 'Sign In to Karmanjahni OS'}
          </button>
        </form>

        {/* Quick demo credential buttons for testing CEO vs Staff RBAC */}
        <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 8, textTransform: 'uppercase' }}>
            Local Demo Accounts (Tap to Fill)
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              id="fill-ceo-btn"
              className="btn btn-gold btn-sm"
              onClick={() => quickFill('ceo_karmanjahni', 'KarmanjahniCEO2026!')}
            >
              CEO / Owner (Full Access)
            </button>
            <button
              type="button"
              id="fill-staff-btn"
              className="btn btn-outline btn-sm"
              onClick={() => quickFill('sales_maya', 'KarmanjahniStaff2026!')}
            >
              Sales Staff (RBAC Restricted)
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => quickFill('ops_randre', 'KarmanjahniStaff2026!')}
            >
              Import Ops Staff
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
