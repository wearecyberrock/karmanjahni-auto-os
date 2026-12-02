import React, { useEffect, useState } from 'react';
import { CheckCircle2, Play, Plus, Puzzle, XCircle } from 'lucide-react';
import { AuthUser, apiFetch } from '../../api/client';

interface Props {
  user: AuthUser;
}

export const PluginStudio: React.FC<Props> = ({ user }) => {
  const [plugins, setPlugins] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [pluginType, setPluginType] = useState('metric_formula');
  const [formula, setFormula] = useState('round(retail_jmd * 0.20, 2)');
  const [templateText, setTemplateText] = useState('Hi {{customer_name}}, your {{vehicle_title}} update from Karmanjahni Kingston!');
  const [notice, setNotice] = useState('');
  const [runOutput, setRunOutput] = useState<any>(null);

  const load = async () => {
    const res = await apiFetch<{ plugins: any[] }>('/api/plugins');
    setPlugins(res.plugins || []);
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    let definition: any = {};
    let input_schema: any = {};
    if (pluginType === 'metric_formula') {
      definition = { formula, default_params: { retail_jmd: 4500000 }, unit: 'JMD' };
      input_schema = { retail_jmd: 'number' };
    } else if (pluginType === 'alert_rule') {
      definition = { min_delay_days: 1, check_gps_geofence: true };
      input_schema = { min_delay_days: 'integer' };
    } else if (pluginType === 'template_query') {
      definition = { category: 'suv' };
      input_schema = { category: 'string' };
    } else {
      definition = { template: templateText };
      input_schema = { customer_name: 'string', vehicle_title: 'string' };
    }

    try {
      const created = await apiFetch('/api/plugins', {
        method: 'POST',
        body: JSON.stringify({ name, description, plugin_type: pluginType, definition, input_schema }),
      });
      setNotice(
        created.status === 'active'
          ? `Plugin '${created.slug}' created and activated immediately for Hermes!`
          : `Plugin '${created.slug}' drafted and queued for CEO approval.`
      );
      setName('');
      setDescription('');
      load();
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const handleReview = async (slug: string, decision: 'approve' | 'reject' | 'disable') => {
    try {
      await apiFetch(`/api/plugins/${slug}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setNotice(`Plugin '${slug}' marked ${decision}.`);
      load();
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const handleRun = async (slug: string, preview: boolean) => {
    try {
      const out = await apiFetch(`/api/plugins/${slug}/run`, {
        method: 'POST',
        body: JSON.stringify({ params: { customer_name: 'Andre', vehicle_title: '2022 RAV4 Hybrid' }, preview }),
      });
      setRunOutput(out);
    } catch (err: any) {
      setRunOutput({ error: err.message });
    }
  };

  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      {/* Create New Plugin Form */}
      <form onSubmit={handleCreate} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
        <h2 className="display-font" style={{ margin: 0, fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: 7 }}>
          <Plus size={18} color="var(--gold-deep)" /> Build a New Hermes Plugin
        </h2>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
          {user.is_ceo
            ? 'CEO plugins activate immediately and mount as live Hermes tools.'
            : 'Staff-authored plugins enter the CEO approval queue before going live in Hermes.'}
        </p>

        <div className="field">
          <label>Plugin Name</label>
          <input className="input" required placeholder="e.g., Kingston Stamp Duty Estimator" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label>Description</label>
          <input className="input" required placeholder="What should Hermes use this tool for?" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="field">
          <label>Plugin Runtime Type</label>
          <select className="select" value={pluginType} onChange={(e) => setPluginType(e.target.value)}>
            <option value="metric_formula">Safe Math Formula (AST-Sandboxed)</option>
            <option value="alert_rule">Fleet / Delay / Geofence Alert Scanner</option>
            <option value="template_query">RBAC-Filtered Inventory Query</option>
            <option value="prompt_skill">Structured WhatsApp / Advisor Skill Template</option>
          </select>
        </div>

        {pluginType === 'metric_formula' && (
          <div className="field">
            <label>Formula Expression (supports retail_jmd, active_vehicles, open_interruptions, round/min/max)</label>
            <input className="input mono" value={formula} onChange={(e) => setFormula(e.target.value)} />
          </div>
        )}

        {pluginType === 'prompt_skill' && (
          <div className="field">
            <label>Message / Skill Template</label>
            <textarea className="textarea" value={templateText} onChange={(e) => setTemplateText(e.target.value)} />
          </div>
        )}

        <button type="submit" className="btn btn-primary">
          <Puzzle size={16} /> {user.is_ceo ? 'Create & Activate Plugin' : 'Draft & Submit for CEO Approval'}
        </button>

        {notice && <div className="badge badge-sea" style={{ padding: '8px 12px' }}>{notice}</div>}
      </form>

      {/* Installed & Pending Plugins */}
      <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 className="display-font" style={{ margin: 0, fontSize: '1.2rem' }}>
          Plugin Registry &amp; Approval Queue ({plugins.length})
        </h2>

        {plugins.map((p) => (
          <div key={p.id} style={{ padding: 12, borderRadius: 12, background: 'var(--paper)', border: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div>
                <strong>{p.name}</strong>{' '}
                <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>plugin:{p.slug}</span>
              </div>
              <span
                className={`badge ${
                  p.status === 'active'
                    ? 'badge-sage'
                    : p.status === 'pending_approval'
                    ? 'badge-amber'
                    : 'badge-terracotta'
                }`}
              >
                {p.status.replace('_', ' ')}
              </span>
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', marginTop: 4 }}>{p.description}</div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => handleRun(p.slug, p.status !== 'active')}
              >
                <Play size={13} /> {p.status === 'active' ? 'Run Live' : 'Test Preview'}
              </button>
              {user.is_ceo && p.status !== 'active' && (
                <button type="button" className="btn btn-sea btn-sm" onClick={() => handleReview(p.slug, 'approve')}>
                  <CheckCircle2 size={13} /> Approve
                </button>
              )}
              {user.is_ceo && p.status === 'active' && (
                <button type="button" className="btn btn-outline btn-sm" onClick={() => handleReview(p.slug, 'disable')}>
                  <XCircle size={13} /> Disable
                </button>
              )}
            </div>
          </div>
        ))}

        {runOutput && (
          <pre
            className="mono"
            style={{
              margin: 0,
              padding: 12,
              borderRadius: 12,
              background: 'var(--navy)',
              color: '#FAF6EE',
              overflowX: 'auto',
              fontSize: '0.78rem',
            }}
          >
            {JSON.stringify(runOutput, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
};
