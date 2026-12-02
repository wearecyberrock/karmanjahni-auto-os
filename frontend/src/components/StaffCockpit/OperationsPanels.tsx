import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Calculator,
  Camera,
  ChevronLeft,
  ChevronRight,
  DollarSign,
  Edit3,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Ship,
  Tablet,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { AuthUser, apiFetch, formatJmd } from '../../api/client';
import { WatercolorVehicleArt } from '../WatercolorVehicleArt';

// Compress uploaded image files cleanly to crisp JPEG data URLs so uploads work on both FastAPI and Cloudflare Workers!
async function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxW = 960;
        const scale = Math.min(1, maxW / img.width);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const SHIPMENT_STATUSES = [
  'Booked',
  'At Origin Port',
  'In Transit',
  'Transshipment',
  'Delayed',
  'Arrived',
  'Customs Clearance',
  'Cleared',
  'On Lot',
];

export const InventoryAndShipmentsPanel: React.FC<{ user: AuthUser }> = ({ user }) => {
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [archived, setArchived] = useState<any[]>([]);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [showArchive, setShowArchive] = useState(false);

  // F-01 Dedicated Bill of Lading Search State
  const [bolQuery, setBolQuery] = useState('');
  const [bolResult, setBolResult] = useState<any>(null);
  const [bolError, setBolError] = useState('');

  // F-02 Add Vehicle Form State
  const [stockCode, setStockCode] = useState('KJ-210');
  const [make, setMake] = useState('Toyota');
  const [model, setModel] = useState('Yaris Cross');
  const [trim, setTrim] = useState('Hybrid Z');
  const [year, setYear] = useState(2023);
  const [category, setCategory] = useState('suv');
  const [fuelType, setFuelType] = useState('hybrid');
  const [transmission, setTransmission] = useState('automatic');
  const [engineCc, setEngineCc] = useState(1490);
  const [weightKg, setWeightKg] = useState('');
  const [color, setColor] = useState('Wine Red');
  const [mileageKm, setMileageKm] = useState('22500');
  const [featuresCsv, setFeaturesCsv] = useState('Sunroof, Keyless Entry, Alloy Rims, Reverse Camera');
  const [description, setDescription] = useState('');
  const [bol, setBol] = useState('BOL-210');
  const [originCountry, setOriginCountry] = useState('Japan');
  const [originPort, setOriginPort] = useState('Yokohama, Japan');
  const [etaDate, setEtaDate] = useState('');
  const [fobPrice, setFobPrice] = useState('14500');
  const [depositPaid, setDepositPaid] = useState(false); // SRS F-02 SR-2: Staff must explicitly confirm!
  const [newPhotos, setNewPhotos] = useState<string[]>([]);
  const [newPhotoUrlInput, setNewPhotoUrlInput] = useState('');

  // Edit Vehicle Modal State
  const [editingVehicle, setEditingVehicle] = useState<any | null>(null);
  const [editPhotoUrlInput, setEditPhotoUrlInput] = useState('');

  // F-06 Edit Shipment Status & ETA Modal State
  const [editingShipment, setEditingShipment] = useState<any | null>(null);

  const load = async () => {
    const [vRes, aRes] = await Promise.all([
      apiFetch<{ vehicles: any[] }>('/api/staff/vehicles'),
      apiFetch<{ archived: any[] }>('/api/staff/archived').catch(() => ({ archived: [] })),
    ]);
    setVehicles(vRes.vehicles || []);
    setArchived(aRes.archived || []);
  };

  useEffect(() => {
    load();
  }, []);

  // F-01 Lookup by Bill of Lading
  const handleBolSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setBolError('');
    setBolResult(null);
    const clean = bolQuery.trim().toUpperCase();
    if (!clean) {
      setBolError('Shipment not found. Please enter a Bill of Lading number (e.g., BOL-000, BOL-001, BOL-205).');
      return;
    }
    try {
      const data = await apiFetch(`/api/tracking/bol/${encodeURIComponent(clean)}`);
      setBolResult(data);
    } catch (err: any) {
      setBolError(err.message || 'Shipment not found.');
    }
  };

  const handlePhotoFiles = async (files: FileList | null, target: 'new' | 'edit') => {
    if (!files || files.length === 0) return;
    try {
      const encoded: string[] = [];
      for (const f of Array.from(files).slice(0, 6)) {
        encoded.push(await compressImageFile(f));
      }
      if (target === 'new') {
        setNewPhotos((prev) => [...prev, ...encoded]);
      } else if (editingVehicle) {
        setEditingVehicle({
          ...editingVehicle,
          photo_urls: [...(editingVehicle.photo_urls || []), ...encoded],
        });
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    setErrorMsg('');
    if (!depositPaid) {
      setErrorMsg('Deposit confirmation is required before saving an active vehicle record (SRS F-02 SR-2). Check "Deposit Paid" to continue.');
      return;
    }
    try {
      await apiFetch('/api/staff/vehicles', {
        method: 'POST',
        body: JSON.stringify({
          stock_code: stockCode,
          make,
          model,
          trim: trim || null,
          year: Number(year),
          category,
          fuel_type: fuelType,
          transmission,
          engine_cc: Number(engineCc),
          weight_kg: weightKg ? Number(weightKg) : null,
          color: color || null,
          mileage_km: mileageKm ? Number(mileageKm) : null,
          features: featuresCsv.split(',').map((s) => s.trim()).filter(Boolean),
          description: description || null,
          photo_urls: newPhotos,
          deposit_paid: depositPaid,
          bill_of_lading: bol,
          origin_country: originCountry,
          origin_port: originPort,
          eta_date: etaDate || null,
          fob_foreign_price: Number(fobPrice),
        }),
      });
      setNotice(`Logged ${stockCode} (${bol}) with ${newPhotos.length} photo(s) into Kingston import tracker.`);
      setShowAdd(false);
      setNewPhotos([]);
      setDepositPaid(false);
      load();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleSaveEditVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVehicle) return;
    setErrorMsg('');
    try {
      const payload: any = {
        make: editingVehicle.make,
        model: editingVehicle.model,
        trim: editingVehicle.trim,
        year: Number(editingVehicle.year),
        category: editingVehicle.category,
        fuel_type: editingVehicle.fuel_type,
        transmission: editingVehicle.transmission,
        engine_cc: Number(editingVehicle.engine_cc),
        weight_kg: editingVehicle.weight_kg ? Number(editingVehicle.weight_kg) : null,
        color: editingVehicle.color,
        mileage_km: editingVehicle.mileage_km !== '' && editingVehicle.mileage_km != null ? Number(editingVehicle.mileage_km) : null,
        lot_location: editingVehicle.lot_location,
        description: editingVehicle.description,
        features: Array.isArray(editingVehicle.features)
          ? editingVehicle.features
          : String(editingVehicle.features || '').split(',').map((s) => s.trim()).filter(Boolean),
        photo_urls: editingVehicle.photo_urls || [],
        is_featured: Boolean(editingVehicle.is_featured),
      };
      if (user.is_ceo && editingVehicle.ceo_financials) {
        payload.fob_foreign_price = Number(editingVehicle.ceo_financials.fob_foreign_price);
        payload.freight_foreign_cost = Number(editingVehicle.ceo_financials.freight_foreign_cost);
        payload.insurance_foreign_cost = Number(editingVehicle.ceo_financials.insurance_foreign_cost);
        payload.dealer_margin_pct = Number(editingVehicle.ceo_financials.dealer_margin_pct);
        payload.supplier_name = editingVehicle.ceo_financials.supplier_name;
      }
      await apiFetch(`/api/staff/vehicles/${editingVehicle.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setNotice(`Saved changes to ${editingVehicle.stock_code}.`);
      setEditingVehicle(null);
      load();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleSaveShipmentUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingShipment) return;
    try {
      const updated = await apiFetch(`/api/tracking/bol/${encodeURIComponent(editingShipment.bill_of_lading)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: editingShipment.status,
          eta_date: editingShipment.eta_date || null,
          delay_reason: editingShipment.delay_reason || null,
          progress_pct: Number(editingShipment.progress_pct),
        }),
      });
      setNotice(`Updated ${editingShipment.bill_of_lading} → ${updated.status} (ETA: ${updated.eta_date || 'None'}).`);
      if (bolResult && bolResult.bill_of_lading === editingShipment.bill_of_lading) {
        setBolResult(updated);
      }
      setEditingShipment(null);
      load();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleArchiveVehicle = async (v: any) => {
    try {
      await apiFetch(`/api/staff/vehicles/${v.id}`, { method: 'DELETE' });
      setNotice(`Archived ${v.stock_code} (soft-deleted — can be restored anytime).`);
      load();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleRestoreBol = async (bolCode: string) => {
    try {
      await apiFetch(`/api/staff/archived/${encodeURIComponent(bolCode)}/restore`, { method: 'POST' });
      setNotice(`Restored ${bolCode} back to active inventory!`);
      load();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* F-01 Dedicated Bill of Lading Instant Tracker */}
      <div className="watercolor-wash-panel card-pad">
        <h2 className="display-font" style={{ margin: '0 0 8px', fontSize: '1.15rem', color: 'var(--navy)' }}>
          F-01 Bill of Lading Instant Shipment Tracker
        </h2>
        <form onSubmit={handleBolSearch} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ position: 'relative', flex: '1 1 220px' }}>
            <Search size={16} style={{ position: 'absolute', left: 12, top: 14, color: 'var(--ink-subtle)' }} />
            <input
              id="staff-bol-search"
              className="input mono"
              style={{ paddingLeft: 36 }}
              placeholder="Enter Bill of Lading (e.g., BOL-000, BOL-001, BOL-205)..."
              value={bolQuery}
              onChange={(e) => setBolQuery(e.target.value)}
            />
          </div>
          <button type="submit" id="staff-bol-search-btn" className="btn btn-primary btn-sm">
            Track BoL
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => { setBolQuery('BOL-205'); }}>
            Try Delayed (BOL-205)
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => { setBolQuery('BOL-000'); }}>
            Try In Transit (BOL-000)
          </button>
        </form>

        {bolError && (
          <div className="rbac-alert-box" style={{ marginTop: 10 }}>
            {bolError}
          </div>
        )}

        {bolResult && (
          <div
            className="card card-pad"
            style={{
              marginTop: 12,
              background: bolResult.status === 'Delayed' || bolResult.has_interruption ? 'var(--terracotta-wash)' : '#fffdf8',
              border: bolResult.status === 'Delayed' || bolResult.has_interruption ? '1.5px solid var(--terracotta)' : '1px solid var(--border)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <span className="mono" style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--navy)' }}>
                  {bolResult.bill_of_lading}
                </span>{' '}
                — <strong>{bolResult.vehicle_title}</strong> ({bolResult.stock_code})
              </div>
              <span
                className={`badge ${
                  bolResult.status === 'Delayed' || bolResult.has_interruption
                    ? 'badge-terracotta'
                    : ['Arrived', 'Cleared', 'On Lot'].includes(bolResult.status)
                    ? 'badge-sage'
                    : 'badge-sea'
                }`}
                style={{ fontSize: '0.84rem', padding: '5px 12px' }}
              >
                {bolResult.status === 'Delayed' && <AlertTriangle size={14} />}
                {bolResult.status} · {Math.round(bolResult.progress_pct)}%
              </span>
            </div>
            <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 14 }}>
              <span><strong>Vessel:</strong> {bolResult.vessel_name} ({bolResult.shipping_line})</span>
              <span><strong>Origin:</strong> {bolResult.origin_port}</span>
              <span><strong>ETA Kingston:</strong> {bolResult.eta_date || 'Not set'}</span>
              <span><strong>Position:</strong> Near {bolResult.nearest_waypoint} ({bolResult.remaining_nm} nm left)</span>
            </div>
            {bolResult.delay_reason && (
              <div style={{ marginTop: 6, fontSize: '0.84rem', color: 'var(--terracotta)', fontWeight: 700 }}>
                ⚠ Delay Reason: {bolResult.delay_reason} (+{bolResult.delay_days} day(s))
              </div>
            )}
          </div>
        )}
      </div>

      {/* Action Header */}
      <div className="card card-pad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 className="display-font" style={{ margin: 0, fontSize: '1.2rem' }}>
            F-02 / F-06 Inventory, Photos, Edit &amp; Shipment Admin ({vehicles.length})
          </h2>
          <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
            Log vehicles with multi-photo uploads, edit specs/images, update shipment status &amp; ETA, or restore archived units.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" id="toggle-add-vehicle-btn" className="btn btn-primary btn-sm" onClick={() => setShowAdd((v) => !v)}>
            <Plus size={15} /> Log New Vehicle &amp; Photos
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowArchive((v) => !v)}>
            <Archive size={15} /> Archived ({archived.length})
          </button>
        </div>
      </div>

      {notice && <div className="badge badge-sage" style={{ padding: '8px 12px', alignSelf: 'flex-start' }}>{notice}</div>}
      {errorMsg && <div className="rbac-alert-box">{errorMsg}</div>}

      {/* F-02 Log New Vehicle + Multi-Photo Upload + Deposit Paid Confirmation */}
      {showAdd && (
        <form onSubmit={handleAdd} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h3 className="display-font" style={{ margin: 0 }}>Log Purchased Vehicle &amp; Shipment (F-02)</h3>
          <div className="grid-3">
            <div className="field">
              <label>Stock Code *</label>
              <input className="input mono" required value={stockCode} onChange={(e) => setStockCode(e.target.value)} />
            </div>
            <div className="field">
              <label>Bill of Lading *</label>
              <input className="input mono" required value={bol} onChange={(e) => setBol(e.target.value)} />
            </div>
            <div className="field">
              <label>Make *</label>
              <input className="input" required value={make} onChange={(e) => setMake(e.target.value)} />
            </div>
            <div className="field">
              <label>Model *</label>
              <input className="input" required value={model} onChange={(e) => setModel(e.target.value)} />
            </div>
            <div className="field">
              <label>Trim</label>
              <input className="input" value={trim} onChange={(e) => setTrim(e.target.value)} />
            </div>
            <div className="field">
              <label>Year *</label>
              <input className="input" type="number" required value={year} onChange={(e) => setYear(Number(e.target.value))} />
            </div>
            <div className="field">
              <label>Category *</label>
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
              <label>Fuel Type *</label>
              <select className="select" value={fuelType} onChange={(e) => setFuelType(e.target.value)}>
                <option value="petrol">Petrol</option>
                <option value="diesel">Diesel</option>
                <option value="hybrid">Hybrid</option>
                <option value="electric">Electric (EV)</option>
              </select>
            </div>
            <div className="field">
              <label>Transmission *</label>
              <select className="select" value={transmission} onChange={(e) => setTransmission(e.target.value)}>
                <option value="automatic">Automatic</option>
                <option value="cvt">CVT</option>
                <option value="manual">Manual</option>
              </select>
            </div>
            <div className="field">
              <label>Engine CC</label>
              <input className="input" type="number" value={engineCc} onChange={(e) => setEngineCc(Number(e.target.value))} />
            </div>
            <div className="field">
              <label>Unladen Weight (kg — req. Pickup/Truck)</label>
              <input className="input" type="number" placeholder="e.g., 1850 or 2000" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
            </div>
            <div className="field">
              <label>Color</label>
              <input className="input" value={color} onChange={(e) => setColor(e.target.value)} />
            </div>
            <div className="field">
              <label>Mileage (km)</label>
              <input className="input" type="number" value={mileageKm} onChange={(e) => setMileageKm(e.target.value)} />
            </div>
            <div className="field">
              <label>Origin Country</label>
              <input className="input" value={originCountry} onChange={(e) => setOriginCountry(e.target.value)} />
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
              <label>Initial ETA Date</label>
              <input className="input" type="date" value={etaDate} onChange={(e) => setEtaDate(e.target.value)} />
            </div>
            <div className="field">
              <label>Base FOB (USD)</label>
              <input className="input" type="number" value={fobPrice} onChange={(e) => setFobPrice(e.target.value)} />
            </div>
            <div className="field">
              <label>Features (comma separated)</label>
              <input className="input" value={featuresCsv} onChange={(e) => setFeaturesCsv(e.target.value)} />
            </div>
          </div>

          <div className="field">
            <label>Description</label>
            <textarea className="textarea" style={{ minHeight: 62 }} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Highlight condition, auction grade, sunroof, rims..." />
          </div>

          {/* Multi-Photo Uploader (Phone Camera / File Picker + Image URL) */}
          <div className="card card-pad" style={{ background: 'var(--paper)' }}>
            <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Camera size={16} color="var(--sea)" /> Vehicle Photos ({newPhotos.length} attached)
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
                <Camera size={14} /> Upload Photos / Camera
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  style={{ display: 'none' }}
                  onChange={(e) => handlePhotoFiles(e.target.files, 'new')}
                />
              </label>
              <input
                className="input"
                style={{ flex: '1 1 200px', minHeight: 38 }}
                placeholder="Or paste image URL and click Add..."
                value={newPhotoUrlInput}
                onChange={(e) => setNewPhotoUrlInput(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  if (newPhotoUrlInput.trim()) {
                    setNewPhotos((p) => [...p, newPhotoUrlInput.trim()]);
                    setNewPhotoUrlInput('');
                  }
                }}
              >
                Add URL
              </button>
            </div>
            {newPhotos.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                {newPhotos.map((src, idx) => (
                  <div key={idx} style={{ position: 'relative', width: 92, height: 68, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border)' }}>
                    <img src={src} alt={`Upload ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    <button
                      type="button"
                      onClick={() => setNewPhotos((p) => p.filter((_, i) => i !== idx))}
                      style={{ position: 'absolute', top: 2, right: 2, background: 'rgba(15,30,61,0.85)', color: '#fff', border: 'none', borderRadius: 99, width: 20, height: 20, cursor: 'pointer', fontSize: 11 }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SRS F-02 SR-2 Required Deposit Paid Checkbox */}
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '12px 14px',
              borderRadius: 12,
              background: depositPaid ? 'var(--sage-wash)' : 'var(--amber-wash)',
              border: `1px solid ${depositPaid ? 'var(--sage)' : 'var(--amber)'}`,
              fontWeight: 700,
              fontSize: '0.88rem',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              id="deposit-paid-checkbox"
              checked={depositPaid}
              onChange={(e) => setDepositPaid(e.target.checked)}
              style={{ width: 20, height: 20 }}
            />
            Confirm Deposit Paid (Required by SRS F-02 SR-2 before activating inventory &amp; shipment tracking)
          </label>

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" id="save-new-vehicle-btn" className="btn btn-gold">
              Save Vehicle, Photos &amp; Start Tracking
            </button>
            <button type="button" className="btn btn-outline" onClick={() => setShowAdd(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Archived Shipments & Restore Drawer */}
      {showArchive && (
        <div className="card card-pad" style={{ background: 'var(--paper)' }}>
          <h3 className="display-font" style={{ margin: '0 0 10px' }}>Archived (Soft-Deleted) Shipments ({archived.length})</h3>
          {archived.length === 0 ? (
            <div style={{ fontSize: '0.86rem', color: 'var(--ink-muted)' }}>No archived shipments right now.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {archived.map((a) => (
                <div key={a.bill_of_lading} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 10, borderRadius: 10, background: 'var(--paper-card)', border: '1px solid var(--border)' }}>
                  <div>
                    <strong className="mono">{a.bill_of_lading}</strong> · {a.vehicle_title} ({a.stock_code})
                  </div>
                  <button type="button" className="btn btn-sea btn-sm" onClick={() => handleRestoreBol(a.bill_of_lading)}>
                    <RotateCcw size={13} /> Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Active Inventory & Shipment Admin Table */}
      <div className="card card-pad table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Stock / BoL</th>
              <th>Vehicle &amp; Photos</th>
              <th>Status &amp; ETA (F-06)</th>
              <th>Est. Retail (JMD)</th>
              {user.is_ceo && <th>CEO FOB / Margin</th>}
              <th>Actions</th>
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
                    {v.category} · {v.fuel_type} · {v.color || 'Std'} · {v.photo_urls?.length || 0} photo(s)
                  </div>
                </td>
                <td>
                  <span className={`badge ${v.shipment?.status === 'Delayed' || v.shipment?.has_interruption ? 'badge-terracotta' : 'badge-sea'}`}>
                    <Ship size={11} /> {v.shipment?.status || 'On Lot'} ({Math.round(v.shipment?.progress_pct ?? 100)}%)
                  </span>
                  <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: 2 }}>
                    ETA: {v.shipment?.eta_date || 'On Lot'}
                  </div>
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
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setEditingVehicle({ ...v, features: (v.features || []).join(', ') })}
                    >
                      <Edit3 size={13} /> Edit / Photos
                    </button>
                    {v.shipment?.bill_of_lading && (
                      <button
                        type="button"
                        className="btn btn-sea btn-sm"
                        onClick={() =>
                          setEditingShipment({
                            bill_of_lading: v.shipment.bill_of_lading,
                            vehicle_title: v.title,
                            status: v.shipment.status,
                            eta_date: v.shipment.eta_date || '',
                            delay_reason: v.shipment.delay_reason || '',
                            progress_pct: v.shipment.progress_pct ?? 50,
                          })
                        }
                      >
                        Status / ETA
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => handleArchiveVehicle(v)}
                      title="Soft-delete / Archive"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Full Vehicle Edit + Photo Manager Modal */}
      {editingVehicle && (
        <div className="modal-backdrop" onClick={() => setEditingVehicle(null)}>
          <form className="modal-sheet" onClick={(e) => e.stopPropagation()} onSubmit={handleSaveEditVehicle} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="display-font" style={{ margin: 0 }}>Edit Vehicle — {editingVehicle.stock_code}</h2>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditingVehicle(null)}><X size={16} /></button>
            </div>

            <div className="grid-3">
              <div className="field">
                <label>Make</label>
                <input className="input" value={editingVehicle.make} onChange={(e) => setEditingVehicle({ ...editingVehicle, make: e.target.value })} />
              </div>
              <div className="field">
                <label>Model</label>
                <input className="input" value={editingVehicle.model} onChange={(e) => setEditingVehicle({ ...editingVehicle, model: e.target.value })} />
              </div>
              <div className="field">
                <label>Trim</label>
                <input className="input" value={editingVehicle.trim || ''} onChange={(e) => setEditingVehicle({ ...editingVehicle, trim: e.target.value })} />
              </div>
              <div className="field">
                <label>Year</label>
                <input className="input" type="number" value={editingVehicle.year} onChange={(e) => setEditingVehicle({ ...editingVehicle, year: e.target.value })} />
              </div>
              <div className="field">
                <label>Category</label>
                <select className="select" value={editingVehicle.category} onChange={(e) => setEditingVehicle({ ...editingVehicle, category: e.target.value })}>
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
                <select className="select" value={editingVehicle.fuel_type} onChange={(e) => setEditingVehicle({ ...editingVehicle, fuel_type: e.target.value })}>
                  <option value="petrol">Petrol</option>
                  <option value="diesel">Diesel</option>
                  <option value="hybrid">Hybrid</option>
                  <option value="electric">Electric</option>
                </select>
              </div>
              <div className="field">
                <label>Transmission</label>
                <select className="select" value={editingVehicle.transmission} onChange={(e) => setEditingVehicle({ ...editingVehicle, transmission: e.target.value })}>
                  <option value="automatic">Automatic</option>
                  <option value="cvt">CVT</option>
                  <option value="manual">Manual</option>
                </select>
              </div>
              <div className="field">
                <label>Engine CC</label>
                <input className="input" type="number" value={editingVehicle.engine_cc} onChange={(e) => setEditingVehicle({ ...editingVehicle, engine_cc: e.target.value })} />
              </div>
              <div className="field">
                <label>Weight (kg)</label>
                <input className="input" type="number" value={editingVehicle.weight_kg || ''} onChange={(e) => setEditingVehicle({ ...editingVehicle, weight_kg: e.target.value })} />
              </div>
              <div className="field">
                <label>Color</label>
                <input className="input" value={editingVehicle.color || ''} onChange={(e) => setEditingVehicle({ ...editingVehicle, color: e.target.value })} />
              </div>
              <div className="field">
                <label>Mileage (km)</label>
                <input className="input" type="number" value={editingVehicle.mileage_km ?? ''} onChange={(e) => setEditingVehicle({ ...editingVehicle, mileage_km: e.target.value })} />
              </div>
              <div className="field">
                <label>Lot Location</label>
                <input className="input" value={editingVehicle.lot_location || ''} onChange={(e) => setEditingVehicle({ ...editingVehicle, lot_location: e.target.value })} />
              </div>
            </div>

            <div className="field">
              <label>Features (comma separated)</label>
              <input className="input" value={editingVehicle.features || ''} onChange={(e) => setEditingVehicle({ ...editingVehicle, features: e.target.value })} />
            </div>
            <div className="field">
              <label>Description</label>
              <textarea className="textarea" value={editingVehicle.description || ''} onChange={(e) => setEditingVehicle({ ...editingVehicle, description: e.target.value })} />
            </div>

            {user.is_ceo && editingVehicle.ceo_financials && (
              <div className="card card-pad" style={{ background: 'var(--gold-wash)' }}>
                <div style={{ fontWeight: 700, fontSize: '0.84rem', marginBottom: 8 }}>CEO Financial Controls (Hidden from Staff)</div>
                <div className="grid-4">
                  <div className="field">
                    <label>FOB ({editingVehicle.ceo_financials.base_currency})</label>
                    <input className="input" type="number" value={editingVehicle.ceo_financials.fob_foreign_price} onChange={(e) => setEditingVehicle({ ...editingVehicle, ceo_financials: { ...editingVehicle.ceo_financials, fob_foreign_price: e.target.value } })} />
                  </div>
                  <div className="field">
                    <label>Freight</label>
                    <input className="input" type="number" value={editingVehicle.ceo_financials.freight_foreign_cost} onChange={(e) => setEditingVehicle({ ...editingVehicle, ceo_financials: { ...editingVehicle.ceo_financials, freight_foreign_cost: e.target.value } })} />
                  </div>
                  <div className="field">
                    <label>Insurance</label>
                    <input className="input" type="number" value={editingVehicle.ceo_financials.insurance_foreign_cost} onChange={(e) => setEditingVehicle({ ...editingVehicle, ceo_financials: { ...editingVehicle.ceo_financials, insurance_foreign_cost: e.target.value } })} />
                  </div>
                  <div className="field">
                    <label>Margin (%)</label>
                    <input className="input" type="number" step="0.5" value={editingVehicle.ceo_financials.dealer_margin_pct} onChange={(e) => setEditingVehicle({ ...editingVehicle, ceo_financials: { ...editingVehicle.ceo_financials, dealer_margin_pct: e.target.value } })} />
                  </div>
                </div>
              </div>
            )}

            {/* Photo Gallery Manager inside Edit Modal */}
            <div className="card card-pad" style={{ background: 'var(--paper)' }}>
              <div style={{ fontWeight: 700, fontSize: '0.86rem', marginBottom: 8 }}>
                Manage Photos ({(editingVehicle.photo_urls || []).length})
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
                  <Camera size={14} /> Add Photo Files
                  <input type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={(e) => handlePhotoFiles(e.target.files, 'edit')} />
                </label>
                <input className="input" style={{ flex: '1 1 180px', minHeight: 38 }} placeholder="Or paste photo URL..." value={editPhotoUrlInput} onChange={(e) => setEditPhotoUrlInput(e.target.value)} />
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    if (editPhotoUrlInput.trim()) {
                      setEditingVehicle({ ...editingVehicle, photo_urls: [...(editingVehicle.photo_urls || []), editPhotoUrlInput.trim()] });
                      setEditPhotoUrlInput('');
                    }
                  }}
                >
                  Add URL
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {(editingVehicle.photo_urls || []).map((src: string, idx: number) => (
                  <div key={idx} style={{ position: 'relative', width: 96, height: 70, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border)' }}>
                    <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    <button
                      type="button"
                      onClick={() =>
                        setEditingVehicle({
                          ...editingVehicle,
                          photo_urls: (editingVehicle.photo_urls || []).filter((_: any, i: number) => i !== idx),
                        })
                      }
                      style={{ position: 'absolute', top: 2, right: 2, background: 'rgba(15,30,61,0.88)', color: '#fff', border: 'none', borderRadius: 99, width: 20, height: 20, cursor: 'pointer', fontSize: 11 }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn btn-primary"><Save size={15} /> Save Vehicle Changes</button>
              <button type="button" className="btn btn-outline" onClick={() => setEditingVehicle(null)}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      {/* F-06 Shipment Status & ETA Update Modal */}
      {editingShipment && (
        <div className="modal-backdrop" onClick={() => setEditingShipment(null)}>
          <form className="modal-sheet" style={{ maxWidth: 520, display: 'flex', flexDirection: 'column', gap: 12 }} onClick={(e) => e.stopPropagation()} onSubmit={handleSaveShipmentUpdate}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="display-font" style={{ margin: 0 }}>Update Shipment {editingShipment.bill_of_lading}</h2>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditingShipment(null)}><X size={16} /></button>
            </div>
            <div style={{ fontSize: '0.86rem', color: 'var(--ink-muted)' }}>{editingShipment.vehicle_title}</div>

            <div className="field">
              <label>Transit Status (F-06 SR-1)</label>
              <select className="select" value={editingShipment.status} onChange={(e) => setEditingShipment({ ...editingShipment, status: e.target.value })}>
                {SHIPMENT_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
              </select>
            </div>

            <div className="field">
              <label>Estimated Arrival Date — ETA (F-06 SR-2)</label>
              <input className="input" type="date" value={editingShipment.eta_date} onChange={(e) => setEditingShipment({ ...editingShipment, eta_date: e.target.value })} />
            </div>

            <div className="field">
              <label>Voyage Progress ({Math.round(editingShipment.progress_pct)}%)</label>
              <input type="range" min={0} max={100} value={editingShipment.progress_pct} onChange={(e) => setEditingShipment({ ...editingShipment, progress_pct: Number(e.target.value) })} />
            </div>

            <div className="field">
              <label>Delay Reason (shown when status is Delayed)</label>
              <input className="input" placeholder="e.g., Tropical storm advisory or port congestion" value={editingShipment.delay_reason} onChange={(e) => setEditingShipment({ ...editingShipment, delay_reason: e.target.value })} />
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn btn-primary"><Save size={15} /> Commit Shipment Update</button>
              <button type="button" className="btn btn-outline" onClick={() => setEditingShipment(null)}>Cancel</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// --- F-03 Mobile / Tablet Lot Sales Showcase ---
export const SalesTabletShowcasePanel: React.FC = () => {
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [photoIdx, setPhotoIdx] = useState(0);

  useEffect(() => {
    apiFetch<{ vehicles: any[] }>('/api/public/vehicles').then((d) => setVehicles(d.vehicles || []));
  }, []);

  const current = vehicles[activeIdx];
  const photos: string[] = current?.photo_urls || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card card-pad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 className="display-font" style={{ margin: 0, fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: 7 }}>
            <Tablet size={18} color="var(--sea)" /> F-03 Sales Lot Tablet Showcase (Customer-Safe)
          </h2>
          <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
            Touch-friendly gallery, mileage, features &amp; JMD retail for standing on the Kingston lot with walk-in buyers — zero FOB/margin exposure.
          </div>
        </div>
      </div>

      {/* Horizontal vehicle picker strip */}
      <div className="cockpit-tabs">
        {vehicles.map((v, idx) => (
          <button
            key={v.id}
            type="button"
            className={`tab-pill ${idx === activeIdx ? 'active' : ''}`}
            onClick={() => {
              setActiveIdx(idx);
              setPhotoIdx(0);
            }}
          >
            {v.year} {v.make} {v.model}
          </button>
        ))}
      </div>

      {current && (
        <div className="card card-pad grid-2" style={{ alignItems: 'start', gap: 20 }}>
          <div>
            <div style={{ position: 'relative', borderRadius: 16, overflow: 'hidden', border: '1px solid var(--border)', aspectRatio: '16/10', background: 'var(--paper)' }}>
              {photos.length > 0 ? (
                <img src={photos[photoIdx % photos.length]} alt={current.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <WatercolorVehicleArt styleKey={current.illustration_style} alt={current.title} />
              )}
              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setPhotoIdx((p) => (p - 1 + photos.length) % photos.length)}
                    style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', background: 'rgba(15,30,61,0.8)', color: '#fff', border: 'none', borderRadius: 99, width: 38, height: 38, cursor: 'pointer', display: 'grid', placeItems: 'center' }}
                    aria-label="Previous photo"
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhotoIdx((p) => (p + 1) % photos.length)}
                    style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'rgba(15,30,61,0.8)', color: '#fff', border: 'none', borderRadius: 99, width: 38, height: 38, cursor: 'pointer', display: 'grid', placeItems: 'center' }}
                    aria-label="Next photo"
                  >
                    <ChevronRight size={20} />
                  </button>
                </>
              )}
            </div>
            {photos.length > 1 && (
              <div style={{ display: 'flex', gap: 8, marginTop: 10, overflowX: 'auto' }}>
                {photos.map((src, i) => (
                  <img
                    key={i}
                    src={src}
                    alt=""
                    onClick={() => setPhotoIdx(i)}
                    style={{
                      width: 72,
                      height: 50,
                      objectFit: 'cover',
                      borderRadius: 8,
                      cursor: 'pointer',
                      border: i === photoIdx ? '2.5px solid var(--gold)' : '1px solid var(--border)',
                    }}
                  />
                ))}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <span className="badge badge-sage">{current.availability}</span>{' '}
              <span className="badge badge-navy mono">{current.stock_code}</span>
              <h3 className="display-font" style={{ margin: '8px 0 4px', fontSize: '1.65rem', color: 'var(--navy)' }}>
                {current.title}
              </h3>
              <div className="mono" style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--navy)' }}>
                {formatJmd(current.estimated_retail_jmd)}
              </div>
            </div>

            <div className="grid-2" style={{ gap: 8 }}>
              <div className="card" style={{ padding: 10, background: 'var(--paper)' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>Mileage</div>
                <strong className="mono">{current.mileage_km ? `${current.mileage_km.toLocaleString()} km` : 'Verified'}</strong>
              </div>
              <div className="card" style={{ padding: 10, background: 'var(--paper)' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>Color / Trim</div>
                <strong>{current.color || 'Standard'}</strong>
              </div>
              <div className="card" style={{ padding: 10, background: 'var(--paper)' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>Engine &amp; Fuel</div>
                <strong>{current.engine_cc ? `${current.engine_cc.toLocaleString()} cc` : 'EV'} · {current.fuel_type}</strong>
              </div>
              <div className="card" style={{ padding: 10, background: 'var(--paper)' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>Arrival / Lot</div>
                <strong>{current.estimated_arrival ? `ETA ${current.estimated_arrival}` : current.lot_location}</strong>
              </div>
            </div>

            <div>
              <div style={{ fontWeight: 700, fontSize: '0.84rem', marginBottom: 6 }}>Highlights &amp; Equipment</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {(current.features || []).map((f: string) => (
                  <span key={f} className="badge badge-gold">{f}</span>
                ))}
              </div>
            </div>

            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--ink-muted)' }}>{current.description}</p>
          </div>
        </div>
      )}
    </div>
  );
};

// --- F-05 Editable FX Rates + Editable Duty Schedule + CEO Landed-Cost Simulator ---
export const PricingAndFxPanel: React.FC<{ user: AuthUser }> = ({ user }) => {
  const [rates, setRates] = useState<any[]>([]);
  const [rateEdits, setRateEdits] = useState<Record<string, string>>({});
  const [tiers, setTiers] = useState<any[]>([]);
  const [editingTier, setEditingTier] = useState<any | null>(null);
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
    const rm: Record<string, string> = {};
    (fxRes.rates || []).forEach((r) => (rm[r.currency_code] = String(r.rate_to_jmd)));
    setRateEdits(rm);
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

  const saveFxRate = async (code: string) => {
    try {
      await apiFetch(`/api/pricing/fx-rates/${code}`, {
        method: 'PUT',
        body: JSON.stringify({ rate_to_jmd: Number(rateEdits[code]), is_manual_override: true }),
      });
      setNotice(`Saved ${code} rate → J$${rateEdits[code]} (all showroom estimates recalculated immediately!).`);
      load();
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const saveTier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTier) return;
    try {
      await apiFetch(`/api/pricing/duty-tiers/${editingTier.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          petrol_cet_pct: Number(editingTier.petrol_cet_pct),
          diesel_cet_pct: Number(editingTier.diesel_cet_pct),
          hybrid_cet_pct: Number(editingTier.hybrid_cet_pct),
          electric_cet_pct: Number(editingTier.electric_cet_pct),
          sct_pct: Number(editingTier.sct_pct),
          gct_pct: Number(editingTier.gct_pct),
          env_levy_pct: Number(editingTier.env_levy_pct),
          caf_jmd: Number(editingTier.caf_jmd),
          default_margin_pct: Number(editingTier.default_margin_pct ?? 14),
        }),
      });
      setNotice(`Updated duty tier "${editingTier.label}".`);
      setEditingTier(null);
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
      {notice && <div className="badge badge-sea" style={{ padding: '8px 12px', alignSelf: 'flex-start' }}>{notice}</div>}

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card card-pad">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2 className="display-font" style={{ margin: 0, fontSize: '1.15rem' }}>F-05 Live FX Rates → JMD</h2>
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
                  {user.is_ceo && <th>Save</th>}
                </tr>
              </thead>
              <tbody>
                {rates.map((r) => (
                  <tr key={r.currency_code}>
                    <td className="mono"><strong>{r.currency_code}</strong></td>
                    <td className="mono">
                      {user.is_ceo ? (
                        <input
                          className="input mono"
                          style={{ minHeight: 34, width: 112, padding: '4px 8px' }}
                          type="number"
                          step="0.01"
                          value={rateEdits[r.currency_code] ?? r.rate_to_jmd}
                          onChange={(e) => setRateEdits({ ...rateEdits, [r.currency_code]: e.target.value })}
                        />
                      ) : (
                        `J$${r.rate_to_jmd.toFixed(4)}`
                      )}
                    </td>
                    <td><span className="badge badge-navy">{r.source}</span></td>
                    {user.is_ceo && (
                      <td>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => saveFxRate(r.currency_code)}>
                          <Save size={13} />
                        </button>
                      </td>
                    )}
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
                    <option value="heavy_equipment">Heavy Equipment</option>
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

      {/* Editable Jamaica Customs Schedule Table */}
      <div className="card card-pad table-wrap">
        <h3 style={{ margin: '0 0 10px', fontSize: '1rem' }}>F-05 Editable Jamaica Customs Duty Schedule (1,850 kg Fixed · EV/Hybrid/Parts Enabled)</h3>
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
              {user.is_ceo && <th>Edit</th>}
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
                {user.is_ceo && (
                  <td>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditingTier({ ...t })}>
                      <Edit3 size={13} />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editingTier && (
        <div className="modal-backdrop" onClick={() => setEditingTier(null)}>
          <form className="modal-sheet" style={{ maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 12 }} onClick={(e) => e.stopPropagation()} onSubmit={saveTier}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="display-font" style={{ margin: 0 }}>Edit Duty Bracket — {editingTier.label}</h3>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditingTier(null)}><X size={15} /></button>
            </div>
            <div className="grid-3">
              <div className="field"><label>Petrol CET %</label><input className="input" type="number" step="0.5" value={editingTier.petrol_cet_pct} onChange={(e) => setEditingTier({ ...editingTier, petrol_cet_pct: e.target.value })} /></div>
              <div className="field"><label>Diesel CET %</label><input className="input" type="number" step="0.5" value={editingTier.diesel_cet_pct} onChange={(e) => setEditingTier({ ...editingTier, diesel_cet_pct: e.target.value })} /></div>
              <div className="field"><label>Hybrid CET %</label><input className="input" type="number" step="0.5" value={editingTier.hybrid_cet_pct} onChange={(e) => setEditingTier({ ...editingTier, hybrid_cet_pct: e.target.value })} /></div>
              <div className="field"><label>EV CET %</label><input className="input" type="number" step="0.5" value={editingTier.electric_cet_pct} onChange={(e) => setEditingTier({ ...editingTier, electric_cet_pct: e.target.value })} /></div>
              <div className="field"><label>SCT %</label><input className="input" type="number" step="0.5" value={editingTier.sct_pct} onChange={(e) => setEditingTier({ ...editingTier, sct_pct: e.target.value })} /></div>
              <div className="field"><label>GCT %</label><input className="input" type="number" step="0.5" value={editingTier.gct_pct} onChange={(e) => setEditingTier({ ...editingTier, gct_pct: e.target.value })} /></div>
              <div className="field"><label>Env Levy %</label><input className="input" type="number" step="0.1" value={editingTier.env_levy_pct} onChange={(e) => setEditingTier({ ...editingTier, env_levy_pct: e.target.value })} /></div>
              <div className="field"><label>CAF (JMD)</label><input className="input" type="number" value={editingTier.caf_jmd} onChange={(e) => setEditingTier({ ...editingTier, caf_jmd: e.target.value })} /></div>
              <div className="field"><label>Default Margin %</label><input className="input" type="number" step="0.5" value={editingTier.default_margin_pct ?? 14} onChange={(e) => setEditingTier({ ...editingTier, default_margin_pct: e.target.value })} /></div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn btn-primary"><Save size={15} /> Save Duty Tier</button>
              <button type="button" className="btn btn-outline" onClick={() => setEditingTier(null)}>Cancel</button>
            </div>
          </form>
        </div>
      )}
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
