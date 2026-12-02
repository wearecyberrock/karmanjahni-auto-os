import React, { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, Lock, RefreshCw, Save } from 'lucide-react';
import { AuthUser, apiFetch } from '../../api/client';

interface Props {
  user: AuthUser;
}

export const ProviderSetupPanel: React.FC<Props> = ({ user }) => {
  const [providers, setProviders] = useState<any[]>([]);
  const [edits, setEdits] = useState<Record<string, any>>({});
  const [notice, setNotice] = useState('');

  const load = async () => {
    const res = await apiFetch<{ providers: any[] }>('/api/hermes/providers');
    setProviders(res.providers || []);
    const init: Record<string, any> = {};
    (res.providers || []).forEach((p) => {
      init[p.provider_key] = {
        endpoint_url: p.endpoint_url,
        model_name: p.model_name,
        api_key_secret: '',
        is_enabled: p.is_enabled,
        is_default: p.is_default,
      };
    });
    setEdits(init);
  };

  useEffect(() => {
    load();
  }, []);

  if (!user.is_ceo) {
    return (
      <div className="card card-pad">
        <div className="rbac-alert-box" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Lock size={20} />
          <div>
            <strong>CEO Clearance Required:</strong> Configuring Antigravity, Codex, Claude SDK, T3 Code endpoints &amp; API keys is strictly restricted to the CEO (Owner).
          </div>
        </div>
      </div>
    );
  }

  const saveProvider = async (key: string) => {
    const e = edits[key];
    try {
      const payload: any = {
        endpoint_url: e.endpoint_url,
        model_name: e.model_name,
        is_enabled: e.is_enabled,
        is_default: e.is_default,
      };
      if (e.api_key_secret) payload.api_key_secret = e.api_key_secret;
      await apiFetch(`/api/hermes/providers/${key}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setNotice(`Saved configuration for ${key}.`);
      load();
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const testProvider = async (key: string) => {
    try {
      const res = await apiFetch(`/api/hermes/providers/${key}/test`, { method: 'POST' });
      setNotice(`${key}: ${res.status} — ${res.message}`);
      load();
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card card-pad">
        <h2 className="display-font" style={{ margin: '0 0 4px', fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Cpu size={19} color="var(--gold-deep)" /> 1-Click SDK &amp; Agent Bridge Setup
        </h2>
        <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-muted)' }}>
          Connect Antigravity, OpenAI Codex, Anthropic Claude SDK, T3 Code, OpenRouter, or local Ollama. Built-in Hermes Core stays active as a zero-key fallback at all times.
        </p>
        {notice && <div className="badge badge-sea" style={{ marginTop: 10, padding: '8px 12px' }}>{notice}</div>}
      </div>

      <div className="grid-2">
        {providers.map((p) => {
          const e = edits[p.provider_key] || {};
          return (
            <div key={p.provider_key} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  <strong>{p.display_name}</strong>
                  <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>{p.sdk_type}</div>
                </div>
                <span className={`badge ${p.is_default ? 'badge-gold' : p.has_api_key || p.sdk_type === 'builtin' ? 'badge-sage' : 'badge-navy'}`}>
                  {p.is_default ? 'Default' : p.health_status}
                </span>
              </div>

              {p.config?.setup_hint && (
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>{p.config.setup_hint}</div>
              )}

              <div className="field">
                <label>Endpoint URL</label>
                <input
                  className="input mono"
                  value={e.endpoint_url || ''}
                  onChange={(ev) => setEdits({ ...edits, [p.provider_key]: { ...e, endpoint_url: ev.target.value } })}
                />
              </div>
              <div className="field">
                <label>Model ID</label>
                <input
                  className="input mono"
                  value={e.model_name || ''}
                  onChange={(ev) => setEdits({ ...edits, [p.provider_key]: { ...e, model_name: ev.target.value } })}
                />
              </div>
              {p.sdk_type !== 'builtin' && (
                <div className="field">
                  <label>API Key / Token {p.has_api_key ? `(Saved: ${p.api_key_masked})` : ''}</label>
                  <input
                    type="password"
                    className="input mono"
                    placeholder="Paste new key to save or leave blank to keep"
                    value={e.api_key_secret || ''}
                    onChange={(ev) => setEdits({ ...edits, [p.provider_key]: { ...e, api_key_secret: ev.target.value } })}
                  />
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => saveProvider(p.provider_key)}>
                  <Save size={14} /> Save
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    setEdits({ ...edits, [p.provider_key]: { ...e, is_default: true } });
                    apiFetch(`/api/hermes/providers/${p.provider_key}`, {
                      method: 'PUT',
                      body: JSON.stringify({ is_default: true }),
                    }).then(load);
                  }}
                >
                  <CheckCircle2 size={14} /> Set Default
                </button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => testProvider(p.provider_key)}>
                  <RefreshCw size={14} /> Test
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
