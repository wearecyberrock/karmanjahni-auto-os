import React, { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, ExternalLink, Lock, Radar, RefreshCw, Terminal, Wand2 } from 'lucide-react';
import { AuthUser, apiFetch } from '../../api/client';

interface Props {
  user: AuthUser;
}

export const ProviderSetupPanel: React.FC<Props> = ({ user }) => {
  const [providers, setProviders] = useState<any[]>([]);
  const [catalog, setCatalog] = useState<Record<string, any>>({});
  const [localEnv, setLocalEnv] = useState<any>(null);
  const [activeOauthFlow, setActiveOauthFlow] = useState<any>(null);
  const [selectedModels, setSelectedModels] = useState<Record<string, string>>({});
  const [customEndpoints, setCustomEndpoints] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const [detecting, setDetecting] = useState(false);

  const load = async () => {
    const [pRes, mRes] = await Promise.all([
      apiFetch<{ providers: any[] }>('/api/hermes/providers'),
      apiFetch<{ catalog: Record<string, any> }>('/api/hermes/models'),
    ]);
    setProviders(pRes.providers || []);
    setCatalog(mRes.catalog || {});
    const modMap: Record<string, string> = {};
    const epMap: Record<string, string> = {};
    (pRes.providers || []).forEach((p) => {
      modMap[p.provider_key] = p.model_name;
      epMap[p.provider_key] = p.endpoint_url;
    });
    setSelectedModels(modMap);
    setCustomEndpoints(epMap);
  };

  useEffect(() => {
    load();
  }, []);

  const detectLocal = async () => {
    setDetecting(true);
    try {
      const res = await apiFetch('/api/hermes/detect-local');
      setLocalEnv(res);
      setNotice(`Scanned host: ${res.detected?.length || 0} local Hermes / CLI / Ollama / T3 Code integration(s) detected.`);
    } catch (err: any) {
      setNotice(err.message);
    } finally {
      setDetecting(false);
    }
  };

  const startOauth = async (providerKey: string) => {
    setNotice('');
    try {
      const flow = await apiFetch(`/api/hermes/oauth/start/${providerKey}`, { method: 'POST' });
      setActiveOauthFlow(flow);
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const activateProviderModel = async (providerKey: string, makeDefault: boolean) => {
    try {
      await apiFetch(`/api/hermes/providers/${providerKey}`, {
        method: 'PUT',
        body: JSON.stringify({
          model_name: selectedModels[providerKey],
          endpoint_url: customEndpoints[providerKey],
          is_enabled: true,
          is_default: makeDefault,
        }),
      });
      setNotice(`Updated ${providerKey} → ${selectedModels[providerKey]}${makeDefault ? ' (Default)' : ''}.`);
      load();
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Zero-API-Key Hermes Auto-Discovery Header */}
      <div className="watercolor-wash-panel card-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 className="display-font" style={{ margin: '0 0 4px', fontSize: '1.3rem', display: 'flex', alignItems: 'center', gap: 8, color: 'var(--navy)' }}>
              <Wand2 size={20} color="var(--gold-deep)" /> Hermes Full Model &amp; OAuth Setup
            </h2>
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-muted)', maxWidth: 700 }}>
              No raw API keys required. Sign in directly with <strong>Google Antigravity OAuth</strong>, <strong>OpenAI Codex Device Login</strong>, <strong>Claude Code</strong>, <strong>T3 Code Bridge</strong>, <strong>Nous Portal</strong>, or local <strong>Ollama</strong> — or auto-detect your existing <code>~/.hermes/auth.json</code> profile.
            </p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={detectLocal} disabled={detecting}>
            <Radar size={15} /> {detecting ? 'Scanning...' : 'Auto-Detect Local Hermes / CLI'}
          </button>
        </div>

        {notice && <div className="badge badge-sea" style={{ marginTop: 12, padding: '8px 12px' }}>{notice}</div>}

        {localEnv && (
          <div className="card" style={{ marginTop: 12, padding: 12, background: 'var(--paper-card)' }}>
            <div style={{ fontWeight: 700, fontSize: '0.84rem', marginBottom: 6 }}>Host Auto-Discovery Results</div>
            {localEnv.detected && localEnv.detected.length > 0 ? (
              localEnv.detected.map((d: any, i: number) => (
                <div key={i} style={{ fontSize: '0.82rem', marginBottom: 4 }}>
                  <span className="badge badge-sage">{d.status}</span> <code className="mono">{d.source}</code> — {d.message}
                </div>
              ))
            ) : (
              <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                No local CLI credentials found on this edge host yet — click any OAuth / Device Login button below to connect without raw API keys!
              </div>
            )}
          </div>
        )}

        {/* Active OAuth / Device-Code Flow Card */}
        {activeOauthFlow && (
          <div
            className="card card-pad"
            style={{
              marginTop: 12,
              background: '#fffdf8',
              border: '1.5px solid var(--gold)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <strong style={{ color: 'var(--navy)' }}>
                Hermes OAuth Flow Ready: {activeOauthFlow.provider_key} ({activeOauthFlow.auth_type})
              </strong>
              <span className="badge badge-gold">{activeOauthFlow.status}</span>
            </div>
            <p style={{ margin: '6px 0 10px', fontSize: '0.86rem', color: 'var(--ink-muted)' }}>
              {activeOauthFlow.instructions}
            </p>
            {activeOauthFlow.user_code && (
              <div style={{ marginBottom: 10 }}>
                Device Code:{' '}
                <span className="mono" style={{ fontSize: '1.15rem', fontWeight: 800, padding: '4px 10px', background: 'var(--gold-wash)', borderRadius: 8 }}>
                  {activeOauthFlow.user_code}
                </span>
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              {activeOauthFlow.verification_uri && (
                <a href={activeOauthFlow.verification_uri} target="_blank" rel="noreferrer" className="btn btn-gold btn-sm">
                  <ExternalLink size={14} /> Open Sign-In Page
                </a>
              )}
              {activeOauthFlow.cli_command && (
                <code className="mono" style={{ fontSize: '0.78rem', padding: '6px 10px', background: 'var(--paper-wash)', borderRadius: 8 }}>
                  <Terminal size={12} style={{ display: 'inline', marginRight: 5 }} />
                  {activeOauthFlow.cli_command}
                </code>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Grouped Hermes Provider & Model Picker Grid */}
      <div className="grid-2">
        {providers.map((p) => {
          const catEntry = catalog[p.provider_key];
          const models = catEntry?.models || [{ id: p.model_name, label: p.model_name, tier: 'standard' }];
          const authBadge =
            p.sdk_type === 'builtin'
              ? 'Zero Config'
              : p.sdk_type === 'antigravity'
              ? 'Google OAuth'
              : p.sdk_type === 'codex'
              ? 'Device OAuth'
              : p.sdk_type === 'claude_sdk'
              ? 'Claude Login'
              : p.sdk_type === 't3_code'
              ? 'Local Bridge'
              : p.sdk_type === 'ollama'
              ? 'Local Offline'
              : 'OAuth / PKCE';

          return (
            <div key={p.provider_key} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div>
                  <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Cpu size={15} color="var(--sea)" /> {p.display_name}
                  </strong>
                  <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', marginTop: 2 }}>
                    Auth: <strong>{authBadge}</strong>
                  </div>
                </div>
                <span className={`badge ${p.is_default ? 'badge-gold' : 'badge-sage'}`}>
                  {p.is_default ? 'Active Default' : p.health_status}
                </span>
              </div>

              <div className="field">
                <label>Hermes Model Picker</label>
                <select
                  className="select"
                  value={selectedModels[p.provider_key] || p.model_name}
                  onChange={(e) => setSelectedModels({ ...selectedModels, [p.provider_key]: e.target.value })}
                  disabled={!user.is_ceo}
                >
                  {models.map((m: any) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.id})
                    </option>
                  ))}
                </select>
              </div>

              {user.is_ceo ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 2 }}>
                  {p.sdk_type !== 'builtin' && (
                    <button type="button" className="btn btn-gold btn-sm" onClick={() => startOauth(p.provider_key)}>
                      <ExternalLink size={14} /> Connect via {authBadge}
                    </button>
                  )}
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => activateProviderModel(p.provider_key, true)}>
                    <CheckCircle2 size={14} /> Use Model as Default
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => apiFetch(`/api/hermes/providers/${p.provider_key}/test`, { method: 'POST' }).then((r: any) => setNotice(`${p.provider_key}: ${r.message}`))}
                  >
                    <RefreshCw size={13} /> Ping
                  </button>
                </div>
              ) : (
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Lock size={13} /> Only CEO can link OAuth accounts or switch default dealership model.
                </div>
              )}

              {user.is_ceo && p.sdk_type !== 'builtin' && (
                <details style={{ fontSize: '0.78rem', marginTop: 2 }}>
                  <summary style={{ cursor: 'pointer', color: 'var(--ink-muted)' }}>Advanced custom bridge URL (optional)</summary>
                  <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                    <input
                      className="input mono"
                      value={customEndpoints[p.provider_key] || ''}
                      onChange={(e) => setCustomEndpoints({ ...customEndpoints, [p.provider_key]: e.target.value })}
                      placeholder="Custom endpoint URL"
                    />
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => activateProviderModel(p.provider_key, false)}>
                      Save
                    </button>
                  </div>
                </details>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
