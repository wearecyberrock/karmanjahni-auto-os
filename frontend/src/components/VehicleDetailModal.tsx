import React, { useEffect, useState } from 'react';
import { AlertTriangle, Calculator, CheckCircle2, MessageCircle, Ship, X } from 'lucide-react';
import { PublicVehicle, apiFetch, formatJmd } from '../api/client';
import { WatercolorVehicleArt } from './WatercolorVehicleArt';

interface Props {
  vehicle: PublicVehicle | null;
  onClose: () => void;
}

export const VehicleDetailModal: React.FC<Props> = ({ vehicle, onClose }) => {
  const [photoIdx, setPhotoIdx] = useState(0);
  const [downPct, setDownPct] = useState(20);
  const [apr, setApr] = useState(10.5);
  const [months, setMonths] = useState(60);
  const [loanResult, setLoanResult] = useState<any>(null);

  const [inqType, setInqType] = useState('test_drive');
  const [custName, setCustName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [submittedMsg, setSubmittedMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setPhotoIdx(0);
    if (!vehicle || !vehicle.estimated_retail_jmd) return;
    const downJmd = Math.round((vehicle.estimated_retail_jmd * downPct) / 100);
    apiFetch('/api/public/loan-calculator', {
      method: 'POST',
      body: JSON.stringify({
        vehicle_price_jmd: vehicle.estimated_retail_jmd,
        down_payment_jmd: downJmd,
        annual_interest_rate_pct: apr,
        term_months: months,
      }),
    })
      .then(setLoanResult)
      .catch(() => {});
  }, [vehicle, downPct, apr, months]);

  if (!vehicle) return null;
  const photos = vehicle.photo_urls || [];

  const submitInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/public/inquiries', {
        method: 'POST',
        body: JSON.stringify({
          vehicle_id: vehicle.id,
          inquiry_type: inqType,
          customer_name: custName,
          phone,
          message,
        }),
      });
      setSubmittedMsg(res.message);
      setCustName('');
      setPhone('');
      setMessage('');
    } catch (err: any) {
      setSubmittedMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const whatsappHref = `https://wa.me/18763566266?text=${encodeURIComponent(
    `Hi Karmanjahni! I'm interested in the ${vehicle.title} (${vehicle.stock_code}) listed at ${formatJmd(vehicle.estimated_retail_jmd)}.`
  )}`;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={vehicle.title}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 14 }}>
          <div>
            <span className="badge badge-navy mono">{vehicle.stock_code}</span>
            <h2 className="display-font" style={{ margin: '6px 0 2px', fontSize: '1.5rem', color: 'var(--navy)' }}>
              {vehicle.title}
            </h2>
            <div style={{ fontSize: '0.88rem', color: 'var(--ink-muted)' }}>
              {vehicle.origin_country} Import · {vehicle.lot_location}
            </div>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="grid-2" style={{ marginBottom: 18 }}>
          <div>
            <div style={{ position: 'relative', borderRadius: 14, overflow: 'hidden', border: '1px solid var(--border)', aspectRatio: '16/10' }}>
              {photos.length > 0 ? (
                <img src={photos[photoIdx % photos.length]} alt={vehicle.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <WatercolorVehicleArt styleKey={vehicle.illustration_style} alt={vehicle.title} />
              )}
              {photos.length > 1 && (
                <div style={{ position: 'absolute', bottom: 8, right: 8, display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => setPhotoIdx((p) => (p - 1 + photos.length) % photos.length)}
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => setPhotoIdx((p) => (p + 1) % photos.length)}
                  >
                    ›
                  </button>
                </div>
              )}
            </div>
            {photos.length > 1 && (
              <div style={{ display: 'flex', gap: 6, marginTop: 8, overflowX: 'auto' }}>
                {photos.map((src, i) => (
                  <img
                    key={i}
                    src={src}
                    alt=""
                    onClick={() => setPhotoIdx(i)}
                    style={{
                      width: 64,
                      height: 44,
                      objectFit: 'cover',
                      borderRadius: 6,
                      cursor: 'pointer',
                      border: i === photoIdx ? '2px solid var(--gold)' : '1px solid var(--border)',
                    }}
                  />
                ))}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <div style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: 'var(--ink-muted)', fontWeight: 700 }}>
                Estimated Drive-Away Retail (JMD)
              </div>
              <div className="mono" style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--navy)' }}>
                {formatJmd(vehicle.estimated_retail_jmd)}
              </div>
              {vehicle.duty_tier_label && (
                <div style={{ fontSize: '0.8rem', color: 'var(--sea-deep)', fontWeight: 600 }}>
                  Jamaica Customs Bracket: {vehicle.duty_tier_label}
                </div>
              )}
            </div>

            <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--ink-muted)' }}>{vehicle.description}</p>

            <div className="spec-chips">
              <span className="spec-chip">{vehicle.category.toUpperCase()}</span>
              <span className="spec-chip">{vehicle.fuel_type}</span>
              <span className="spec-chip">{vehicle.transmission}</span>
              {vehicle.drive_type && <span className="spec-chip">{vehicle.drive_type}</span>}
              {vehicle.engine_cc > 0 && <span className="spec-chip">{vehicle.engine_cc.toLocaleString()} cc</span>}
              {vehicle.weight_kg && <span className="spec-chip">{vehicle.weight_kg.toLocaleString()} kg</span>}
              {vehicle.mileage_km != null && <span className="spec-chip">{vehicle.mileage_km.toLocaleString()} km</span>}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 'auto' }}>
              <a href={whatsappHref} target="_blank" rel="noreferrer" className="btn btn-gold" style={{ flex: 1 }}>
                <MessageCircle size={17} /> WhatsApp Advisor
              </a>
            </div>
          </div>
        </div>

        {/* Shipment progress + interruptions */}
        <div className="card card-pad" style={{ marginBottom: 16, background: 'var(--paper)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            <span style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Ship size={16} color="var(--sea)" /> Arrival Status: {vehicle.shipment_status}
            </span>
            <span className="mono" style={{ fontSize: '0.84rem', fontWeight: 600 }}>
              {Math.round(vehicle.shipment_progress_pct)}% {vehicle.estimated_arrival ? `· ETA ${vehicle.estimated_arrival}` : ''}
            </span>
          </div>
          <div style={{ height: 8, borderRadius: 99, background: 'var(--paper-wash-deep)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${vehicle.shipment_progress_pct}%`, background: 'var(--sea)', borderRadius: 99 }} />
          </div>
          {vehicle.active_interruptions.length > 0 && (
            <div className="rbac-alert-box" style={{ marginTop: 10 }}>
              {vehicle.active_interruptions.map((intr, idx) => (
                <div key={idx} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <AlertTriangle size={15} />
                  <span>
                    {intr.title} ({intr.location_name}) — est. +{intr.estimated_delay_days} day(s)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Real JMD Loan / Payment Calculator */}
        {vehicle.estimated_retail_jmd && (
          <div className="card card-pad" style={{ marginBottom: 16 }}>
            <h3 style={{ margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 7, fontSize: '1rem' }}>
              <Calculator size={17} color="var(--gold-deep)" /> Jamaica Monthly Financing Estimator
            </h3>
            <div className="grid-3" style={{ marginBottom: 12 }}>
              <div className="field">
                <label>Down Payment ({downPct}%)</label>
                <input type="range" min={10} max={50} step={5} value={downPct} onChange={(e) => setDownPct(Number(e.target.value))} />
              </div>
              <div className="field">
                <label>Interest Rate ({apr}% APR)</label>
                <input type="range" min={6} max={18} step={0.5} value={apr} onChange={(e) => setApr(Number(e.target.value))} />
              </div>
              <div className="field">
                <label>Term ({months} months)</label>
                <select className="select" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
                  <option value={36}>36 months (3 yrs)</option>
                  <option value={48}>48 months (4 yrs)</option>
                  <option value={60}>60 months (5 yrs)</option>
                  <option value={72}>72 months (6 yrs)</option>
                  <option value={84}>84 months (7 yrs)</option>
                </select>
              </div>
            </div>
            {loanResult && (
              <div className="grid-3" style={{ background: 'var(--paper)', padding: 12, borderRadius: 12 }}>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>Est. Monthly Payment</div>
                  <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--navy)' }}>
                    {formatJmd(loanResult.monthly_payment_jmd)}/mo
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>Down Payment</div>
                  <div className="mono" style={{ fontWeight: 700 }}>{formatJmd(loanResult.down_payment_jmd)}</div>
                </div>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>Loan Principal</div>
                  <div className="mono" style={{ fontWeight: 700 }}>{formatJmd(loanResult.loan_principal_jmd)}</div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Features + Inquiry Form */}
        <div className="grid-2">
          <div>
            <h4 style={{ margin: '0 0 8px' }}>Key Equipment &amp; Features</h4>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {vehicle.features.map((f) => (
                <span key={f} className="badge badge-navy">{f}</span>
              ))}
            </div>
          </div>

          <form onSubmit={submitInquiry} className="card card-pad" style={{ background: 'var(--paper)' }}>
            <h4 style={{ margin: '0 0 10px' }}>Book Test Drive / Reserve / Trade-In</h4>
            {submittedMsg ? (
              <div className="badge badge-sage" style={{ padding: '10px 12px', display: 'flex', gap: 8 }}>
                <CheckCircle2 size={16} /> {submittedMsg}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                <select className="select" value={inqType} onChange={(e) => setInqType(e.target.value)}>
                  <option value="test_drive">Book Test Drive (Kingston 10)</option>
                  <option value="financing">Financing Pre-Check</option>
                  <option value="trade_in">Trade-In Appraisal</option>
                  <option value="callback">Callback / Reserve Incoming Unit</option>
                </select>
                <input
                  className="input"
                  required
                  placeholder="Your Name"
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                />
                <input
                  className="input"
                  required
                  placeholder="Phone / WhatsApp (876-...)"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
                <textarea
                  className="textarea"
                  placeholder="Preferred day, bank, or trade-in vehicle details..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  style={{ minHeight: 68 }}
                />
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? 'Sending...' : 'Send to Karmanjahni Sales'}
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
