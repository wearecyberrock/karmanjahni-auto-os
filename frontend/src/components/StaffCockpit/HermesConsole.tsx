import React, { useEffect, useState } from 'react';
import { Lock, Send, ShieldCheck, Sparkles, Terminal, Wrench } from 'lucide-react';
import { AuthUser, apiFetch } from '../../api/client';

interface Props {
  user: AuthUser;
}

interface ChatMsg {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  tool_calls?: any[];
  rbac_notes?: string[];
}

export const HermesConsole: React.FC<Props> = ({ user }) => {
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 0,
      role: 'assistant',
      content: user.is_ceo
        ? `Welcome back, ${user.full_name}. Hermes Core is mounted with full CEO clearance (inventory, live maritime/GPS telemetry, FOB & margin ledgers, FX/duty edits, SDK routing & plugin approvals).`
        : `Welcome, ${user.full_name}. Hermes Operations is active for your ${user.role} clearance (inventory, BoL tracking, interruptions, quotes & plugin drafting). CEO financials, FOB costs, margins, FX overrides & SDK keys remain locked by server RBAC.`,
    },
  ]);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [tools, setTools] = useState<any[]>([]);
  const [providers, setProviders] = useState<any[]>([]);
  const [selectedProvider, setSelectedProvider] = useState('builtin_hermes');

  const loadMeta = async () => {
    try {
      const [tRes, pRes] = await Promise.all([
        apiFetch<{ tools: any[] }>('/api/hermes/tools'),
        apiFetch<{ providers: any[] }>('/api/hermes/providers'),
      ]);
      setTools(tRes.tools || []);
      setProviders(pRes.providers || []);
      const def = (pRes.providers || []).find((p) => p.is_default);
      if (def) setSelectedProvider(def.provider_key);
    } catch {
      // handled gracefully
    }
  };

  useEffect(() => {
    loadMeta();
  }, [user]);

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;
    setInput('');
    const tempId = Date.now();
    setMessages((prev) => [...prev, { id: tempId, role: 'user', content }]);
    setSending(true);
    try {
      const res = await apiFetch('/api/hermes/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: content,
          session_id: sessionId,
          provider_key: selectedProvider,
        }),
      });
      setSessionId(res.session_id);
      setMessages((prev) => [...prev, res.message]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { id: Date.now() + 1, role: 'assistant', content: `Error: ${err.message}` },
      ]);
    } finally {
      setSending(false);
    }
  };

  const quickPrompts = user.is_ceo
    ? [
        'Show CEO financial summary and margins',
        'List all active interruptions',
        'Track BOL-205',
        'Run plugin:delayed_fleet_watchdog',
        'View audit logs',
      ]
    : [
        'Track BOL-205',
        'List active interruptions',
        'Generate customer quote for KJ-101',
        'Run plugin:delayed_fleet_watchdog',
        'Show FOB purchase costs and profit margins', // Demonstrates live RBAC block!
      ];

  return (
    <div className="hermes-shell">
      <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 className="display-font" style={{ margin: 0, fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={19} color="var(--gold-deep)" /> Native Hermes Agent Console
            </h2>
            <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
              Role: <strong>{user.is_ceo ? 'CEO / Owner (Unrestricted)' : `${user.role} (CEO Data Blocked)`}</strong>
            </div>
          </div>

          <select
            className="select"
            style={{ width: 'auto', minWidth: 195, minHeight: 38 }}
            value={selectedProvider}
            onChange={(e) => setSelectedProvider(e.target.value)}
            aria-label="Hermes SDK Provider"
          >
            {providers
              .filter((p) => p.is_enabled)
              .map((p) => (
                <option key={p.provider_key} value={p.provider_key}>
                  {p.display_name}
                </option>
              ))}
          </select>
        </div>

        {/* Quick prompts */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {quickPrompts.map((qp) => (
            <button
              key={qp}
              type="button"
              className="btn btn-outline btn-sm"
              style={{ fontSize: '0.78rem' }}
              onClick={() => sendMessage(qp)}
            >
              {qp}
            </button>
          ))}
        </div>

        {/* Conversation feed */}
        <div className="chat-feed" id="hermes-chat-feed">
          {messages.map((m) => (
            <div key={m.id} className={`chat-bubble ${m.role}`}>
              <div>{m.content}</div>
              {m.rbac_notes && m.rbac_notes.length > 0 && (
                <div className="rbac-alert-box" style={{ marginTop: 10 }}>
                  {m.rbac_notes.map((n, i) => (
                    <div key={i}>{n}</div>
                  ))}
                </div>
              )}
              {m.tool_calls && m.tool_calls.length > 0 && (
                <details style={{ marginTop: 8, fontSize: '0.78rem' }}>
                  <summary style={{ cursor: 'pointer', color: 'var(--sea-deep)', fontWeight: 700 }}>
                    <Terminal size={12} style={{ display: 'inline', marginRight: 4 }} />
                    Hermes executed {m.tool_calls.length} live tool(s)
                  </summary>
                  <pre
                    className="mono"
                    style={{
                      marginTop: 6,
                      padding: 8,
                      borderRadius: 8,
                      background: 'var(--paper-wash)',
                      overflowX: 'auto',
                      fontSize: '0.72rem',
                    }}
                  >
                    {JSON.stringify(m.tool_calls, null, 2)}
                  </pre>
                </details>
              )}
            </div>
          ))}
        </div>

        {/* Prompt input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          style={{ display: 'flex', gap: 8 }}
        >
          <input
            id="hermes-prompt-input"
            className="input"
            placeholder="Ask Hermes to track BoL, log delay, calculate quote, run plugin..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
          />
          <button type="submit" id="hermes-send-btn" className="btn btn-primary" disabled={sending}>
            <Send size={16} />
          </button>
        </form>
      </div>

      {/* Right Rail: Mounted Tools & RBAC Status */}
      <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h3 style={{ margin: 0, fontSize: '0.98rem', display: 'flex', alignItems: 'center', gap: 6 }}>
          <Wrench size={16} color="var(--sea)" /> Mounted Hermes Tools ({tools.length})
        </h3>
        <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
          Server-enforced permissions — locked tools cannot run even via prompt injection.
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7, maxHeight: 460, overflowY: 'auto' }}>
          {tools.map((t) => (
            <div
              key={t.name}
              style={{
                padding: '8px 10px',
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: t.locked_for_user ? 'var(--terracotta-wash)' : 'var(--paper)',
                opacity: t.locked_for_user ? 0.8 : 1,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <span className="mono" style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--navy)' }}>
                  {t.name}
                </span>
                {t.locked_for_user ? (
                  <span className="badge badge-terracotta"><Lock size={11} /> CEO</span>
                ) : (
                  <span className="badge badge-sage"><ShieldCheck size={11} /> Ready</span>
                )}
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: 2 }}>{t.description}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
