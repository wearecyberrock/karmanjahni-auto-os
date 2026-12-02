import React, { useEffect, useState } from 'react';
import { Calculator, DollarSign, Lock, Plus, RefreshCw, ShieldAlert, Ship, Users } from 'lucide-react';
import { AuthUser, apiFetch, formatJmd } from '../../api/client';

export const InventoryAndShipmentsPanel: React.FC<{ user: AuthUser }> = ({ user }) => {
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [notice, setNotice] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  // Add vehicle form
  const [stockCode, setStockCode] = useState('KJ-210');
  const [make, setMake] = useState('Toyota');
  const [model, setModel] = useState('Yaris Cross');
  const [year, setYear] = useState(2023);
  const [category, setCategory] = useState('suv');
  const [fuelType, setFuelType] = useState('hybrid');
  const [engineCc, setEngineCc] = useState(1490);
  const [weightKg, setWeightKg] = useState('');
  const [bol, setBol] = useState('BOL-210');
  const [originPort, setOriginPort] = useState('Yokohama, Japan');
  const [fobPrice, setFobPrice] = useState('14500');

  const load = async () => {
    const res = await apiFetch<{ vehicles: any[] }>('/api/staff/vehicles');
    setVehicles(res.vehicles || []);
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    try {
      await apiFetch('/api/staff/vehicles', {
        method: 'POST',
        body: JSON.stringify({
          stock_code: stockCode,
          make,
          model,
          year: Number(year),
          category,
          fuel_type: fuelType,
          engine_cc: Number(engineCc),
          weight_kg: weightKg ? Number(weightKg) : null,
          bill_of_lading: bol,
          origin_port: originPort,
          fob_foreign_price: Number(fobPrice),
        }),
      });
      setNotice(`Logged ${stockCode} (${bol}) into Kingston import tracker.`);
      setShowAdd(false);
      load();
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const quickStatus = async (bolCode: string, status: string, progress_pct?: number) => {
    try {
      await apiFetch(`/api/tracking/bol/${bolCode}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, progress_pct }),
      });
      setNotice(`Updated ${bolCode} → ${status}.`);
      load();
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card card-pad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 className="display-font" style={{ margin: 0, fontSize: '1.2rem' }}>
            Inventory &amp; Bill of Lading Operations ({vehicles.length})
          </h2>
          <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
            {user.is_ceo
              ? 'CEO View: Full FOB costs, margins & supplier references visible.'
              : 'Staff View: Customer-safe JMD retail & shipment controls active (FOB/margins hidden).'}
          </div>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowAdd((v) => !v)}>
          <Plus size={15} /> Log Vehicle &amp; BoL
        </button>
      </div>

      {notice && <div className="badge badge-sea" style={{ padding: '8px 12px' }}>{notice}</div>}

      {showAdd && (
        <form onSubmit={handleAdd} className="card card-pad grid-3">
          <div className="field">
            <label>Stock Code</label>
            <input className="input" required value={stockCode} onChange={(e) => setStockCode(e.target.value)} />
          </div>
          <div className="field">
            <label>Bill of Lading</label>
            <input className="input" required value={bol} onChange={(e) => setBol(e.target.value)} />
          </div>
          <div className="field">
            <label>Make</label>
            <input className="input" required value={make} onChange={(e) => setMake(e.target.value)} />
          </div>
          <div className="field">
            <label>Model</label>
            <input className="input" required value={model} onChange={(e) => setModel(e.target.value)} />
          </div>
          <div className="field">
            <label>Year</label>
            <input className="input" type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} />
          </div>
          <div className="field">
            <label>Category</label>
            <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="car">Car</option>
              <option value="suv">SUV</option>
              <option value="pickup">Pickup</option>
              <option value="truck">Truck</option>
              <option value="bus">Bus</option>
              <option value="heavy_equipment">Heavy Equipment</option>
              <option value="parts">Parts</option>
            </select>
          </div>
          <div className="field">
            <label>Fuel Type</label>
            <select className="select" value={fuelType} onChange={(e) => setFuelType(e.target.value)}>
              <option value="petrol">Petrol</option>
              <option value="diesel">Diesel</option>
              <option value="hybrid">Hybrid</option>
              <option value="electric">Electric</option>
            </select>
          </div>
          <div className="field">
            <label>Engine CC</label>
            <input className="input" type="number" value={engineCc} onChange={(e) => setEngineCc(Number(e.target.value))} />
          </div>
          <div className="field">
            <label>Unladen Weight (kg, req. Pickup/Truck)</label>
            <input className="input" type="number" placeholder="e.g., 1850" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
          </div>
          <div className="field">
            <label>Origin Port</label>
            <select className="select" value={originPort} onChange={(e) => setOriginPort(e.target.value)}>
              <option value="Yokohama, Japan">Yokohama, Japan</option>
              <option value="Nagoya, Japan">Nagoya, Japan</option>
              <option value="Laem Chabang, Thailand">Laem Chabang, Thailand</option>
              <option value="Miami, USA">Miami, USA</option>
              <option value="Savannah, USA">Savannah, USA</option>
              <option value="Halifax, Canada">Halifax, Canada</option>
            </select>
          </div>
          <div className="field">
            <label>Base FOB (USD)</label>
            <input className="input" type="number" value={fobPrice} onChange={(e) => setFobPrice(e.target.value)} />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="submit" className="btn btn-gold" style={{ width: '100%' }}>
              Save Vehicle &amp; Start Tracking
            </button>
          </div>
        </form>
      )}

      <div className="card card-pad table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Stock / BoL</th>
              <th>Vehicle</th>
              <th>Status &amp; Progress</th>
              <th>Est. Retail (JMD)</th>
              {user.is_ceo && <th>CEO FOB &amp; Margin</th>}
              <th>Quick Status</th>
            </tr>
          </thead>
          <tbody>
            {vehicles.map((v) => (
              <tr key={v.id}>
                <td className="mono">
                  <strong>{v.stock_code}</strong>
                  <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>{v.shipment?.bill_of_lading || '—'}</div>
                </td>
                <td>
                  <strong>{v.title}</strong>
                  <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                    {v.category} · {v.fuel_type} · {v.origin_country}
                  </div>
                </td>
                <td>
                  <span className={`badge ${v.shipment?.has_interruption ? 'badge-terracotta' : 'badge-sea'}`}>
                    <Ship size={11} /> {v.shipment?.status || 'On Lot'} ({Math.round(v.shipment?.progress_pct ?? 100)}%)
                  </span>
                </td>
                <td className="mono"><strong>{formatJmd(v.estimated_retail_jmd)}</strong></td>
                {user.is_ceo && (
                  <td className="mono" style={{ fontSize: '0.78rem' }}>
                    {v.ceo_financials
                      ? `${v.ceo_financials.base_currency} ${v.ceo_financials.fob_foreign_price.toLocaleString()} · +${v.ceo_financials.dealer_margin_pct}%`
                      : '—'}
                  </td>
                )}
                <td>
                  {v.shipment?.bill_of_lading && (
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => quickStatus(v.shipment.bill_of_lading, 'In Transit', Math.min(95, (v.shipment.progress_pct || 0) + 10))}
                      >
                        +10%
                      </button>
                      <button
                        type="button"
                        className="btn btn-sea btn-sm"
                        onClick={() => quickStatus(v.shipment.bill_of_lading, 'Cleared', 100)}
                      >
                        Cleared
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const PricingAndFxPanel: React.FC<{ user: AuthUser }> = ({ user }) => {
  const [rates, setRates] = useState<any[]>([]);
  const [tiers, setTiers] = useState<any[]>([]);
  const [notice, setNotice] = useState('');

  // CEO simulator inputs
  const [simFob, setSimFob] = useState(18500);
  const [simFreight, setSimFreight] = useState(2100);
  const [simIns, setSimIns] = useState(250);
  const [simCat, setSimCat] = useState('pickup');
  const [simFuel, setSimFuel] = useState('diesel');
  const [simCc, setSimCc] = useState(2755);
  const [simWeight, setSimWeight] = useState(1850);
  const [simResult, setSimResult] = useState<any>(null);

  const load = async () => {
    const [fxRes, tierRes] = await Promise.all([
      apiFetch<{ rates: any[] }>('/api/pricing/fx-rates'),
      apiFetch<{ tiers: any[] }>('/api/pricing/duty-tiers'),
    ]);
    setRates(fxRes.rates || []);
    setTiers(tierRes.tiers || []);
  };

  useEffect(() => {
    load();
  }, []);

  const syncFx = async () => {
    try {
      const res = await apiFetch('/api/pricing/fx-rates/sync', { method: 'POST' });
      setNotice(`FX Sync: ${res.status} (${res.updated?.length || 0} updated).`);
      load();
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const runSim = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch('/api/pricing/simulate', {
        method: 'POST',
        body: JSON.stringify({
          fob_foreign: simFob,
          freight_foreign: simFreight,
          insurance_foreign: simIns,
          currency: 'USD',
          category: simCat,
          fuel_type: simFuel,
          engine_cc: simCc,
          weight_kg: simWeight,
        }),
      });
      setSimResult(res);
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {notice && <div className="badge badge-sea" style={{ padding: '8px 12px' }}>{notice}</div>}

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card card-pad">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2 className="display-font" style={{ margin: 0, fontSize: '1.15rem' }}>Active FX Rates → JMD</h2>
            {user.is_ceo && (
              <button type="button" className="btn btn-outline btn-sm" onClick={syncFx}>
                <RefreshCw size={14} /> Live Sync
              </button>
            )}
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Currency</th>
                  <th>Rate to JMD</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {rates.map((r) => (
                  <tr key={r.currency_code}>
                    <td className="mono"><strong>{r.currency_code}</strong></td>
                    <td className="mono">J${r.rate_to_jmd.toFixed(4)}</td>
                    <td><span className="badge badge-navy">{r.source}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* CEO Landed-Cost Simulator */}
        <div className="card card-pad">
          <h2 className="display-font" style={{ margin: '0 0 10px', fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 7 }}>
            <Calculator size={17} color="var(--gold-deep)" /> Jamaica Landed-Cost Simulator
          </h2>
          {!user.is_ceo ? (
            <div className="rbac-alert-box">
              <Lock size={15} style={{ display: 'inline', marginRight: 6 }} />
              FOB/CIF landed-cost &amp; margin simulation is restricted to CEO (Owner).
            </div>
          ) : (
            <form onSubmit={runSim} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="grid-3">
                <div className="field">
                  <label>FOB (USD)</label>
                  <input className="input" type="number" value={simFob} onChange={(e) => setSimFob(Number(e.target.value))} />
                </div>
                <div className="field">
                  <label>Freight (USD)</label>
                  <input className="input" type="number" value={simFreight} onChange={(e) => setSimFreight(Number(e.target.value))} />
                </div>
                <div className="field">
                  <label>Insurance</label>
                  <input className="input" type="number" value={simIns} onChange={(e) => setSimIns(Number(e.target.value))} />
                </div>
                <div className="field">
                  <label>Category</label>
                  <select className="select" value={simCat} onChange={(e) => setSimCat(e.target.value)}>
                    <option value="car">Car</option>
                    <option value="suv">SUV</option>
                    <option value="pickup">Pickup</option>
                    <option value="truck">Truck</option>
                    <option value="bus">Bus</option>
                    <option value="parts">Parts</option>
                  </select>
                </div>
                <div className="field">
                  <label>Fuel</label>
                  <select className="select" value={simFuel} onChange={(e) => setSimFuel(e.target.value)}>
                    <option value="petrol">Petrol</option>
                    <option value="diesel">Diesel</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="electric">Electric</option>
                  </select>
                </div>
                <div className="field">
                  <label>{simCat === 'pickup' || simCat === 'truck' ? 'Weight (kg)' : 'Engine (cc)'}</label>
                  <input
                    className="input"
                    type="number"
                    value={simCat === 'pickup' || simCat === 'truck' ? simWeight : simCc}
                    onChange={(e) =>
                      simCat === 'pickup' || simCat === 'truck'
                        ? setSimWeight(Number(e.target.value))
                        : setSimCc(Number(e.target.value))
                    }
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-primary btn-sm">Compute Full Jamaica Customs &amp; Margin</button>

              {simResult && (
                <div style={{ padding: 12, borderRadius: 12, background: 'var(--paper)', fontSize: '0.84rem' }} className="mono">
                  <div>Bracket: <strong>{simResult.duty_tier_label}</strong></div>
                  <div>CIF: {formatJmd(simResult.cif_jmd)} | CET ({simResult.cet_pct}%): {formatJmd(simResult.cet_jmd)}</div>
                  <div>SCT ({simResult.sct_pct}%): {formatJmd(simResult.sct_jmd)} | GCT ({simResult.gct_pct}%): {formatJmd(simResult.gct_jmd)}</div>
                  <div>Env Levy + CAF: {formatJmd(simResult.env_levy_jmd + simResult.caf_jmd)}</div>
                  <div style={{ marginTop: 6, color: 'var(--navy)', fontWeight: 700 }}>
                    Landed Cost: {formatJmd(simResult.total_landed_cost_jmd)} · Margin ({simResult.dealer_margin_pct}%): {formatJmd(simResult.dealer_margin_jmd)} → Retail: {formatJmd(simResult.estimated_retail_jmd)}
                  </div>
                </div>
              )}
            </form>
          )}
        </div>
      </div>

      {/* Continuous Jamaica Duty Schedule Table */}
      <div className="card card-pad table-wrap">
        <h3 style={{ margin: '0 0 10px', fontSize: '1rem' }}>Upgraded Jamaica Customs Schedule (1,850 kg Gap Fixed · EV/Hybrid/Parts Enabled)</h3>
        <table className="data-table">
          <thead>
            <tr>
              <th>Bracket</th>
              <th>Petrol CET</th>
              <th>Diesel CET</th>
              <th>Hybrid CET</th>
              <th>EV CET</th>
              <th>SCT</th>
              <th>GCT</th>
              <th>CAF (JMD)</th>
            </tr>
          </thead>
          <tbody>
            {tiers.map((t) => (
              <tr key={t.id}>
                <td><strong>{t.label}</strong></td>
                <td className="mono">{t.petrol_cet_pct}%</td>
                <td className="mono">{t.diesel_cet_pct}%</td>
                <td className="mono">{t.hybrid_cet_pct}%</td>
                <td className="mono">{t.electric_cet_pct}%</td>
                <td className="mono">{t.sct_pct}%</td>
                <td className="mono">{t.gct_pct}%</td>
                <td className="mono">{formatJmd(t.caf_jmd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const CeoFinancialsAndAuditPanel: React.FC<{ user: AuthUser }> = ({ user }) => {
  const [financials, setFinancials] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);

  useEffect(() => {
    if (!user.is_ceo) return;
    Promise.all([
      apiFetch('/api/staff/ceo/financials'),
      apiFetch<{ logs: any[] }>('/api/auth/audit-logs?limit=25'),
      apiFetch<{ users: any[] }>('/api/auth/staff'),
    ])
      .then(([f, l, u]) => {
        setFinancials(f);
        setLogs(l.logs || []);
        setStaff(u.users || []);
      })
      .catch(() => {});
  }, [user]);

  if (!user.is_ceo) {
    return (
      <div className="card card-pad">
        <div className="rbac-alert-box" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <ShieldAlert size={22} />
          <div>
            <strong>CEO-Only Vault Locked:</strong> Supplier FOB purchase prices, gross profit margins, staff administration, and security audit logs are strictly blocked from non-CEO staff.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {financials && (
        <>
          <div className="grid-4">
            <div className="card card-pad">
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>Total FOB Exposure</div>
              <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--navy)' }}>
                {formatJmd(financials.summary.fob_jmd)}
              </div>
            </div>
            <div className="card card-pad">
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>Total Customs &amp; Taxes</div>
              <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--sea-deep)' }}>
                {formatJmd(financials.summary.customs_jmd)}
              </div>
            </div>
            <div className="card card-pad">
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>Projected Retail Value</div>
              <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--navy)' }}>
                {formatJmd(financials.summary.retail_jmd)}
              </div>
            </div>
            <div className="card card-pad" style={{ background: 'var(--gold-wash)' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--gold-deep)', fontWeight: 700 }}>Projected Gross Margin</div>
              <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--navy)' }}>
                {formatJmd(financials.summary.margin_jmd)}
              </div>
            </div>
          </div>

          <div className="card card-pad table-wrap">
            <h3 style={{ margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: 7 }}>
              <DollarSign size={17} color="var(--gold-deep)" /> Unit-by-Unit CEO Profit &amp; Supplier Ledger
            </h3>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Stock</th>
                  <th>Vehicle</th>
                  <th>Supplier</th>
                  <th>FOB</th>
                  <th>Landed (JMD)</th>
                  <th>Retail (JMD)</th>
                  <th>Gross Margin</th>
                </tr>
              </thead>
              <tbody>
                {financials.vehicles.map((v: any) => (
                  <tr key={v.vehicle_id}>
                    <td className="mono"><strong>{v.stock_code}</strong></td>
                    <td>{v.title}</td>
                    <td>{v.supplier_name || '—'}</td>
                    <td className="mono">{v.currency} {v.fob_foreign.toLocaleString()}</td>
                    <td className="mono">{formatJmd(v.total_landed_cost_jmd)}</td>
                    <td className="mono">{formatJmd(v.estimated_retail_jmd)}</td>
                    <td className="mono" style={{ color: 'var(--sage)', fontWeight: 700 }}>
                      {formatJmd(v.dealer_margin_jmd)} ({v.dealer_margin_pct}%)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card card-pad table-wrap">
          <h3 style={{ margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Users size={16} /> Staff Accounts ({staff.length})
          </h3>
          <table className="data-table">
            <thead>
              <tr>
                <th>Username</th>
                <th>Role</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {staff.map((u) => (
                <tr key={u.id}>
                  <td className="mono"><strong>{u.username}</strong></td>
                  <td><span className={`badge ${u.is_ceo ? 'badge-gold' : 'badge-navy'}`}>{u.role}</span></td>
                  <td><span className={`badge ${u.is_active ? 'badge-sage' : 'badge-terracotta'}`}>{u.is_active ? 'Active' : 'Disabled'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card card-pad table-wrap">
          <h3 style={{ margin: '0 0 10px' }}>Security &amp; RBAC Audit Trail</h3>
          <table className="data-table">
            <thead>
              <tr>
                <th>Outcome</th>
                <th>User</th>
                <th>Action</th>
                <th>Resource</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td>
                    <span className={`badge ${l.outcome === 'denied_rbac' ? 'badge-terracotta' : 'badge-sage'}`}>
                      {l.outcome}
                    </span>
                  </td>
                  <td className="mono">{l.username}</td>
                  <td className="mono">{l.action}</td>
                  <td className="mono">{l.resource}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
