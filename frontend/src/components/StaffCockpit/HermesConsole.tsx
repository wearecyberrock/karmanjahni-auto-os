import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Brain,
  Clock,
  Lock,
  Play,
  Plus,
  Send,
  Server,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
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

type SubView = 'chat' | 'memory' | 'skills' | 'cron' | 'mcp';

export const HermesConsole: React.FC<Props> = ({ user }) => {
  const [subView, setSubView] = useState<SubView>('chat');
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 0,
      role: 'assistant',
      content: user.is_ceo
        ? `Full Hermes Agent active for ${user.full_name} (CEO). All toolsets mounted: Dealership Ops, Live Maritime/GPS, Memory, Skills, Scheduled Cron Watchdogs, Sub-Agent Delegation, Plugin Studio, MCP Connectors, OAuth/Model Setup, and CEO Financial Vault.`
        : `Full Hermes Agent active for ${user.full_name} (${user.role}). You have full access to Inventory, BoL Tracking, Interruptions, Quotes, Memory, Skills, Automations, Delegation, and Plugin Drafting. Only CEO financial secrets (FOB costs, supplier margins, FX/duty edits, audit logs) remain shielded by RBAC.`,
    },
  ]);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const [tools, setTools] = useState<any[]>([]);
  const [providers, setProviders] = useState<any[]>([]);
  const [selectedProvider, setSelectedProvider] = useState('builtin_hermes');

  // Full Hermes sub-systems
  const [memories, setMemories] = useState<any[]>([]);
  const [memTitle, setMemTitle] = useState('');
  const [memCategory, setMemCategory] = useState('operations');
  const [memContent, setMemContent] = useState('');

  const [skills, setSkills] = useState<any[]>([]);
  const [skillName, setSkillName] = useState('');
  const [skillDesc, setSkillDesc] = useState('');
  const [skillInstr, setSkillInstr] = useState('');

  const [cronJobs, setCronJobs] = useState<any[]>([]);
  const [cronName, setCronName] = useState('');
  const [cronExpr, setCronExpr] = useState('0 9 * * 1-5');
  const [cronPrompt, setCronPrompt] = useState('');

  const [mcpServers, setMcpServers] = useState<any[]>([]);
  const [mcpName, setMcpName] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');
  const [notice, setNotice] = useState('');

  const loadAll = async () => {
    try {
      const [tRes, pRes, mRes, sRes, cRes, mcpRes] = await Promise.all([
        apiFetch<{ tools: any[] }>('/api/hermes/tools'),
        apiFetch<{ providers: any[] }>('/api/hermes/providers'),
        apiFetch<{ memories: any[] }>('/api/hermes/memory'),
        apiFetch<{ skills: any[] }>('/api/hermes/skills'),
        apiFetch<{ jobs: any[] }>('/api/hermes/cron'),
        apiFetch<{ servers: any[] }>('/api/hermes/mcp'),
      ]);
      setTools(tRes.tools || []);
      setProviders(pRes.providers || []);
      setMemories(mRes.memories || []);
      setSkills(sRes.skills || []);
      setCronJobs(cRes.jobs || []);
      setMcpServers(mcpRes.servers || []);
      const def = (pRes.providers || []).find((p) => p.is_default);
      if (def) setSelectedProvider(def.provider_key);
    } catch {
      // handled gracefully
    }
  };

  useEffect(() => {
    loadAll();
  }, [user]);

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;
    setSubView('chat');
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
      loadAll();
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { id: Date.now() + 1, role: 'assistant', content: `Error: ${err.message}` },
      ]);
    } finally {
      setSending(false);
    }
  };

  const addMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/hermes/memory', {
      method: 'POST',
      body: JSON.stringify({ title: memTitle, category: memCategory, content: memContent }),
    });
    setMemTitle('');
    setMemContent('');
    setNotice('Saved to Hermes persistent memory.');
    loadAll();
  };

  const removeMemory = async (id: number) => {
    await apiFetch(`/api/hermes/memory/${id}`, { method: 'DELETE' });
    loadAll();
  };

  const addSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/hermes/skills', {
      method: 'POST',
      body: JSON.stringify({ name: skillName, description: skillDesc, instructions: skillInstr }),
    });
    setSkillName('');
    setSkillDesc('');
    setSkillInstr('');
    setNotice('Created new Hermes Skill.');
    loadAll();
  };

  const addCron = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/hermes/cron', {
      method: 'POST',
      body: JSON.stringify({ name: cronName, schedule_expr: cronExpr, task_prompt: cronPrompt }),
    });
    setCronName('');
    setCronPrompt('');
    setNotice('Scheduled new Hermes automation.');
    loadAll();
  };

  const triggerCron = async (id: number) => {
    setNotice('Running Hermes scheduled job...');
    const res = await apiFetch(`/api/hermes/cron/${id}/run`, { method: 'POST' });
    setNotice(`Cron job #${id} completed!`);
    setMessages((prev) => [
      ...prev,
      { id: Date.now(), role: 'assistant', content: `[Cron Run #${id}]\n${res.output}` },
    ]);
    loadAll();
  };

  const addMcp = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/hermes/mcp', {
        method: 'POST',
        body: JSON.stringify({ name: mcpName, endpoint_url: mcpUrl, description: 'External MCP connector' }),
      });
      setMcpName('');
      setMcpUrl('');
      setNotice('Connected MCP Server.');
      loadAll();
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const quickPrompts = user.is_ceo
    ? [
        'Run a full fleet audit across interruptions and buyer leads',
        'Show CEO financial summary and margins',
        'Write an Instagram caption for KJ-101',
        'Track BOL-205',
        '/setup antigravity',
        'Show dealership memory',
      ]
    : [
        'Run a full fleet audit across interruptions and buyer leads',
        'Write an Instagram caption for KJ-101',
        'Track BOL-205',
        'Generate customer quote for KJ-101',
        'Remember Kingston Port broker closes at 4:30pm Fridays',
        'Show FOB purchase costs and profit margins',
      ];

  const unlockedCount = tools.filter((t) => !t.locked_for_user).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Full Hermes Workspace Sub-Navigation */}
      <div className="card" style={{ padding: '10px 14px', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div className="cockpit-tabs" style={{ paddingBottom: 0 }}>
          <button type="button" className={`btn btn-sm ${subView === 'chat' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setSubView('chat')}>
            <Sparkles size={14} /> Agent Chat
          </button>
          <button type="button" className={`btn btn-sm ${subView === 'memory' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setSubView('memory')}>
            <Brain size={14} /> Memory ({memories.length})
          </button>
          <button type="button" className={`btn btn-sm ${subView === 'skills' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setSubView('skills')}>
            <BookOpen size={14} /> Skills ({skills.length})
          </button>
          <button type="button" className={`btn btn-sm ${subView === 'cron' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setSubView('cron')}>
            <Clock size={14} /> Automations ({cronJobs.length})
          </button>
          <button type="button" className={`btn btn-sm ${subView === 'mcp' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setSubView('mcp')}>
            <Server size={14} /> MCP ({mcpServers.length})
          </button>
        </div>

        <select
          className="select"
          style={{ width: 'auto', minWidth: 205, minHeight: 36 }}
          value={selectedProvider}
          onChange={(e) => setSelectedProvider(e.target.value)}
          aria-label="Active Hermes Provider"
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

      {notice && <div className="badge badge-sea" style={{ padding: '8px 12px', alignSelf: 'flex-start' }}>{notice}</div>}

      {subView === 'chat' && (
        <div className="hermes-shell">
          <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h2 className="display-font" style={{ margin: 0, fontSize: '1.2rem' }}>
                  Full Hermes Operations Engine
                </h2>
                <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                  {unlockedCount} active tools · Memory, Skills, Cron, Delegation &amp; Live Telemetry enabled
                </div>
              </div>
              <span className={`badge ${user.is_ceo ? 'badge-gold' : 'badge-sage'}`}>
                {user.is_ceo ? 'CEO Full Access' : `${user.role} · Ops Unlocked`}
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {quickPrompts.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ fontSize: '0.77rem' }}
                  onClick={() => sendMessage(qp)}
                >
                  {qp}
                </button>
              ))}
            </div>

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
                placeholder="Ask Hermes anything: track BoL, run skill, remember a fact, /setup antigravity, audit fleet..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={sending}
              />
              <button type="submit" id="hermes-send-btn" className="btn btn-primary" disabled={sending}>
                <Send size={16} />
              </button>
            </form>
          </div>

          {/* Right Rail: Full Toolset Inventory */}
          <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Wrench size={16} color="var(--sea)" /> Active Hermes Toolsets ({unlockedCount}/{tools.length})
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, maxHeight: 470, overflowY: 'auto' }}>
              {tools.map((t) => (
                <div
                  key={t.name}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: t.locked_for_user ? 'var(--paper-wash)' : 'var(--paper)',
                    opacity: t.locked_for_user ? 0.68 : 1,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span className="mono" style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--navy)' }}>
                      {t.name}
                    </span>
                    {t.locked_for_user ? (
                      <span className="badge badge-terracotta"><Lock size={10} /> CEO</span>
                    ) : (
                      <span className="badge badge-sage"><ShieldCheck size={10} /> Active</span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)', marginTop: 2 }}>{t.description}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subView === 'memory' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <form onSubmit={addMemory} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 className="display-font" style={{ margin: 0 }}>Add Persistent Hermes Memory</h3>
            <input className="input" required placeholder="Fact title (e.g., Preferred Customs Broker)" value={memTitle} onChange={(e) => setMemTitle(e.target.value)} />
            <select className="select" value={memCategory} onChange={(e) => setMemCategory(e.target.value)}>
              <option value="operations">Operations</option>
              <option value="showroom">Showroom</option>
              <option value="financing">Financing</option>
              <option value="customs">Customs</option>
              <option value="vip_buyers">VIP Buyers</option>
            </select>
            <textarea className="textarea" required placeholder="Details Hermes should remember across sessions..." value={memContent} onChange={(e) => setMemContent(e.target.value)} />
            <button type="submit" className="btn btn-primary btn-sm"><Plus size={14} /> Save to Memory</button>
          </form>

          <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 className="display-font" style={{ margin: 0 }}>Dealership Knowledge Graph ({memories.length})</h3>
            {memories.map((m) => (
              <div key={m.id} style={{ padding: 12, borderRadius: 12, background: 'var(--paper)', border: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{m.title}</strong>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span className="badge badge-sea">{m.category}</span>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => removeMemory(m.id)} aria-label="Delete memory">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                <p style={{ margin: '6px 0 0', fontSize: '0.84rem', color: 'var(--ink-muted)' }}>{m.content}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {subView === 'skills' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <form onSubmit={addSkill} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 className="display-font" style={{ margin: 0 }}>Create New Hermes Skill</h3>
            <input className="input" required placeholder="Skill Name (e.g., Fitness Inspection Prep)" value={skillName} onChange={(e) => setSkillName(e.target.value)} />
            <input className="input" required placeholder="One-line description" value={skillDesc} onChange={(e) => setSkillDesc(e.target.value)} />
            <textarea className="textarea" required placeholder="Step-by-step instructions Hermes should follow..." value={skillInstr} onChange={(e) => setSkillInstr(e.target.value)} />
            <button type="submit" className="btn btn-primary btn-sm"><Plus size={14} /> Save Skill</button>
          </form>

          <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 className="display-font" style={{ margin: 0 }}>Installed Hermes Skills ({skills.length})</h3>
            {skills.map((s) => (
              <div key={s.id} style={{ padding: 12, borderRadius: 12, background: 'var(--paper)', border: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong>{s.name}</strong>
                  <span className="badge badge-navy">{s.category}</span>
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', marginTop: 4 }}>{s.description}</div>
                <button
                  type="button"
                  className="btn btn-gold btn-sm"
                  style={{ marginTop: 8 }}
                  onClick={() => sendMessage(`Run skill ${s.slug} for KJ-101`)}
                >
                  <Play size={13} /> Run in Hermes
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subView === 'cron' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <form onSubmit={addCron} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 className="display-font" style={{ margin: 0 }}>Schedule Autonomous Hermes Job</h3>
            <input className="input" required placeholder="Job Name (e.g., Friday Arrival Summary)" value={cronName} onChange={(e) => setCronName(e.target.value)} />
            <input className="input mono" required placeholder="Cron expression (e.g., 0 8 * * 1-5)" value={cronExpr} onChange={(e) => setCronExpr(e.target.value)} />
            <textarea className="textarea" required placeholder="Prompt Hermes should execute on schedule..." value={cronPrompt} onChange={(e) => setCronPrompt(e.target.value)} />
            <button type="submit" className="btn btn-primary btn-sm"><Plus size={14} /> Create Automation</button>
          </form>

          <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 className="display-font" style={{ margin: 0 }}>Scheduled Watchdogs ({cronJobs.length})</h3>
            {cronJobs.map((j) => (
              <div key={j.id} style={{ padding: 12, borderRadius: 12, background: 'var(--paper)', border: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong>{j.name}</strong>
                  <span className="badge badge-sea mono">{j.schedule_expr}</span>
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', marginTop: 4 }}>{j.task_prompt}</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => triggerCron(j.id)}>
                    <Play size={13} /> Run Now
                  </button>
                  <span className="badge badge-sage">{j.last_status}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subView === 'mcp' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 className="display-font" style={{ margin: 0 }}>Connected MCP Servers ({mcpServers.length})</h3>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
              Connect external ERP, Accounting, WhatsApp Business, or AIS maritime feeds via Model Context Protocol.
            </p>
            {mcpServers.map((m) => (
              <div key={m.id} style={{ padding: 12, borderRadius: 12, background: 'var(--paper)', border: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{m.name}</strong>
                  <span className="badge badge-sage">{m.status}</span>
                </div>
                <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--ink-muted)', marginTop: 3 }}>{m.endpoint_url}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', marginTop: 3 }}>{m.description}</div>
              </div>
            ))}
          </div>

          <form onSubmit={addMcp} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 className="display-font" style={{ margin: 0 }}>Attach External MCP Server {user.is_ceo ? '' : '(CEO Only)'}</h3>
            {!user.is_ceo ? (
              <div className="rbac-alert-box">Only CEO can register external MCP server endpoints.</div>
            ) : (
              <>
                <input className="input" required placeholder="Server Name (e.g., WhatsApp Business MCP)" value={mcpName} onChange={(e) => setMcpName(e.target.value)} />
                <input className="input mono" required placeholder="https://mcp.example.com/sse" value={mcpUrl} onChange={(e) => setMcpUrl(e.target.value)} />
                <button type="submit" className="btn btn-primary btn-sm"><Plus size={14} /> Connect MCP</button>
              </>
            )}
          </form>
        </div>
      )}
    </div>
  );
};
