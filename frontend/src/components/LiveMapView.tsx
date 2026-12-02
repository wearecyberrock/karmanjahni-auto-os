import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { AlertTriangle, CheckCircle2, Compass, MapPin, Navigation, Plus, RefreshCw, Ship } from 'lucide-react';
import { AuthUser, KarmanjahniLot, LocalGpsUnit, MapShipment, apiFetch } from '../api/client';

interface Props {
  user: AuthUser | null;
}

export const LiveMapView: React.FC<Props> = ({ user }) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [mode, setMode] = useState<'ocean' | 'jamaica'>('ocean');
  const [shipments, setShipments] = useState<MapShipment[]>([]);
  const [gpsUnits, setGpsUnits] = useState<LocalGpsUnit[]>([]);
  const [lots, setLots] = useState<KarmanjahniLot[]>([]);
  const [selectedBol, setSelectedBol] = useState<string>('');
  const [loading, setLoading] = useState(true);

  // Staff live interruption quick-log form
  const [showLogForm, setShowLogForm] = useState(false);
  const [intrBol, setIntrBol] = useState('');
  const [intrTitle, setIntrTitle] = useState('');
  const [intrDesc, setIntrDesc] = useState('');
  const [intrCategory, setIntrCategory] = useState('port_congestion');
  const [intrSeverity, setIntrSeverity] = useState('warning');
  const [intrDelay, setIntrDelay] = useState(2);
  const [statusNotice, setStatusNotice] = useState('');

  const loadMapData = async () => {
    setLoading(true);
    try {
      if (user) {
        const data = await apiFetch('/api/tracking/live-map');
        setShipments(data.shipments || []);
        setGpsUnits(data.local_gps || []);
        setLots(data.lots || []);
        if (!intrBol && data.shipments?.length) {
          setIntrBol(data.shipments[0].bill_of_lading || '');
        }
      } else {
        const data = await apiFetch('/api/public/map-preview');
        setShipments(data.shipments || []);
        setLots(data.lots || []);
        setGpsUnits([]);
      }
    } catch (e: any) {
      setStatusNotice(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMapData();
  }, [user]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: [18.5, -78.0],
      zoom: 4,
      scrollWheelZoom: true,
      worldCopyJump: true,
    });
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Re-render markers & routes whenever data or mode changes
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;
    group.clearLayers();

    // Always mark Karmanjahni Kingston Lots & Port Bustamante
    lots.forEach((lot) => {
      const icon = L.divIcon({
        className: 'kj-lot-pin',
        html: `<div style="background:#0F1E3D;color:#FAF6EE;border:2px solid #D99B26;border-radius:999px;padding:3px 9px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 4px 12px rgba(15,30,61,0.35);">★ ${lot.id === 'kingston_port' ? 'Port of Kingston' : lot.name.split('—')[1]?.trim() || lot.name}</div>`,
        iconSize: [140, 26],
        iconAnchor: [70, 13],
      });
      L.marker([lot.lat, lot.lng], { icon })
        .bindPopup(`<strong>${lot.name}</strong><br/>${lot.address}<br/>${lot.phone}`)
        .addTo(group);

      if (mode === 'jamaica') {
        L.circle([lot.lat, lot.lng], {
          radius: lot.id === 'kingston_port' ? 1400 : 650,
          color: '#D99B26',
          fillColor: '#D99B26',
          fillOpacity: 0.12,
          weight: 1.5,
        }).addTo(group);
      }
    });

    if (mode === 'ocean') {
      shipments.forEach((s) => {
        if (s.waypoints && s.waypoints.length >= 2) {
          // Avoid ugly horizontal line across antimeridian by splitting if jump > 180 deg
          const segments: [number, number][][] = [[]];
          s.waypoints.forEach((pt, idx) => {
            if (idx > 0 && Math.abs(pt.lng - s.waypoints[idx - 1].lng) > 180) {
              segments.push([]);
            }
            segments[segments.length - 1].push([pt.lat, pt.lng]);
          });
          segments.forEach((seg) => {
            if (seg.length >= 2) {
              L.polyline(seg, {
                color: s.has_interruption ? '#C84B31' : '#1F6E7A',
                weight: selectedBol && s.bill_of_lading === selectedBol ? 4 : 2.2,
                dashArray: s.progress_pct >= 99 ? undefined : '6 6',
                opacity: 0.78,
              }).addTo(group);
            }
          });
        }

        const color = s.has_interruption ? '#C84B31' : s.progress_pct >= 99 ? '#2B7A57' : '#1F6E7A';
        const shipIcon = L.divIcon({
          className: 'kj-ship-pin',
          html: `<div style="background:${color};color:#FFFDF8;border:2px solid #FFFDF8;border-radius:12px;padding:4px 9px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 4px 14px rgba(15,30,61,0.32);">${s.has_interruption ? '⚠' : '🚢'} ${s.stock_code}</div>`,
          iconSize: [86, 26],
          iconAnchor: [43, 13],
        });

        L.marker([s.current_lat, s.current_lng], { icon: shipIcon })
          .bindPopup(
            `<strong>${s.vehicle_title}</strong> (${s.stock_code})<br/>
             Status: <b>${s.status}</b> (${s.progress_pct}%)<br/>
             ${s.bill_of_lading ? `BoL: <code>${s.bill_of_lading}</code> · ${s.vessel_name}<br/>` : ''}
             Near: ${s.nearest_waypoint}<br/>
             Remaining: ${s.remaining_nm} nm · ETA: ${s.eta_date || 'On Lot'}`
          )
          .addTo(group);

        // Interruption alert pins right at incident coordinates
        s.active_interruptions.forEach((intr) => {
          const intrIcon = L.divIcon({
            className: 'kj-intr-pin',
            html: `<div style="background:#C84B31;color:#fff;border:2px solid #FAF6EE;border-radius:999px;width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;box-shadow:0 0 0 6px rgba(200,75,49,0.28);">!</div>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14],
          });
          L.marker([intr.lat, intr.lng], { icon: intrIcon })
            .bindPopup(
              `<strong style="color:#C84B31;">⚠ ${intr.title}</strong><br/>
               ${s.vehicle_title} (${s.stock_code})<br/>
               Location: ${intr.location_name}<br/>
               Impact: +${intr.estimated_delay_days} day(s)<br/>
               <small>${intr.description}</small>`
            )
            .addTo(group);
        });
      });

      map.setView([16.5, -79.0], 4, { animate: true });
    } else {
      // Local Jamaica GPS Mode
      gpsUnits.forEach((g) => {
        const bg = g.geofence_status === 'geofence_alert' ? '#C84B31' : g.mode === 'test_drive' ? '#D99B26' : '#2B7A57';
        const fg = g.mode === 'test_drive' ? '#0F1E3D' : '#FFFDF8';
        const gpsIcon = L.divIcon({
          className: 'kj-gps-pin',
          html: `<div style="background:${bg};color:${fg};border:2px solid #FFFDF8;border-radius:12px;padding:4px 9px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 4px 12px rgba(15,30,61,0.3);">🚗 ${g.stock_code} · ${Math.round(g.speed_kmh)} km/h</div>`,
          iconSize: [125, 26],
          iconAnchor: [62, 13],
        });
        L.marker([g.lat, g.lng], { icon: gpsIcon })
          .bindPopup(
            `<strong>${g.vehicle_title}</strong> (${g.device_id})<br/>
             Mode: <b>${g.mode.replace('_', ' ')}</b><br/>
             Geofence: <b>${g.geofence_status}</b><br/>
             Speed: ${g.speed_kmh} km/h · Battery: ${g.battery_pct}%<br/>
             ${g.driver_name ? `Driver: ${g.driver_name}<br/>` : ''}
             Dest: ${g.destination_label}`
          )
          .addTo(group);
      });

      map.setView([18.005, -76.803], 13, { animate: true });
    }
  }, [shipments, gpsUnits, lots, mode, selectedBol]);

  const handleLogInterruption = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/tracking/bol/${intrBol}/interruptions`, {
        method: 'POST',
        body: JSON.stringify({
          title: intrTitle,
          description: intrDesc,
          category: intrCategory,
          severity: intrSeverity,
          estimated_delay_days: intrDelay,
        }),
      });
      setStatusNotice(`Logged live interruption on ${intrBol} and recalculated ETA.`);
      setShowLogForm(false);
      setIntrTitle('');
      setIntrDesc('');
      loadMapData();
    } catch (err: any) {
      setStatusNotice(err.message);
    }
  };

  const handleResolve = async (id: number) => {
    try {
      await apiFetch(`/api/tracking/interruptions/${id}/resolve`, { method: 'POST' });
      setStatusNotice('Interruption marked resolved and ETA restored.');
      loadMapData();
    } catch (err: any) {
      setStatusNotice(err.message);
    }
  };

  const allInterruptions = shipments.flatMap((s) =>
    s.active_interruptions.map((i) => ({ ...i, stock_code: s.stock_code, vehicle_title: s.vehicle_title, bol: s.bill_of_lading }))
  );

  return (
    <div className="container" style={{ paddingTop: 20, paddingBottom: 40 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <div>
          <h1 className="display-font" style={{ margin: 0, fontSize: 'clamp(1.45rem, 4vw, 2.15rem)', color: 'var(--navy)' }}>
            Live Vehicle &amp; Interruption Map
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '0.9rem', color: 'var(--ink-muted)' }}>
            Real maritime corridors (Japan · Thailand · US · Canada → Port of Kingston) &amp; Kingston local lot/GPS tracking.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            id="map-mode-ocean"
            className={`btn btn-sm ${mode === 'ocean' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setMode('ocean')}
          >
            <Ship size={15} /> Ocean Imports ({shipments.length})
          </button>
          <button
            type="button"
            id="map-mode-jamaica"
            className={`btn btn-sm ${mode === 'jamaica' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setMode('jamaica')}
          >
            <Navigation size={15} /> Kingston Lots &amp; GPS {user ? `(${gpsUnits.length})` : ''}
          </button>
          <button type="button" className="btn btn-sm btn-outline" onClick={loadMapData} title="Refresh telemetry">
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      {statusNotice && (
        <div className="badge badge-sea" style={{ marginBottom: 12, padding: '8px 14px', display: 'inline-flex' }}>
          {statusNotice}
        </div>
      )}

      <div className="map-shell">
        <div>
          <div ref={mapContainerRef} className="leaflet-map-box" id="live-leaflet-map" />
          {!user && mode === 'jamaica' && (
            <div className="card card-pad" style={{ marginTop: 12, fontSize: '0.86rem', color: 'var(--ink-muted)' }}>
              <strong>Public View:</strong> Showing Karmanjahni Kingston 10 showroom lots &amp; Port of Kingston. Live test-drive &amp; transporter GPS pins require Staff/CEO login.
            </div>
          )}
        </div>

        {/* Side / Mobile Stack Feed: Interruptions & Active Vehicles */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Active Interruptions Card */}
          <div className="card card-pad">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h2 style={{ margin: 0, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 6, color: 'var(--terracotta)' }}>
                <AlertTriangle size={17} /> Live Interruptions ({allInterruptions.length})
              </h2>
              {user && (
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={() => setShowLogForm((v) => !v)}
                  id="map-log-interruption-btn"
                >
                  <Plus size={14} /> Log
                </button>
              )}
            </div>

            {showLogForm && user && (
              <form onSubmit={handleLogInterruption} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12, padding: 12, background: 'var(--paper)', borderRadius: 12 }}>
                <select className="select" value={intrBol} onChange={(e) => setIntrBol(e.target.value)}>
                  {shipments.map((s) => (
                    <option key={s.shipment_id} value={s.bill_of_lading}>
                      {s.bill_of_lading} — {s.vehicle_title}
                    </option>
                  ))}
                </select>
                <input className="input" required placeholder="Interruption title (e.g., Berth Congestion)" value={intrTitle} onChange={(e) => setIntrTitle(e.target.value)} />
                <textarea className="textarea" required placeholder="Details..." value={intrDesc} onChange={(e) => setIntrDesc(e.target.value)} style={{ minHeight: 60 }} />
                <div className="grid-2">
                  <select className="select" value={intrCategory} onChange={(e) => setIntrCategory(e.target.value)}>
                    <option value="canal_delay">Canal Delay</option>
                    <option value="weather">Weather / Storm</option>
                    <option value="port_congestion">Port Congestion</option>
                    <option value="customs_hold">Customs Hold</option>
                    <option value="mechanical">Mechanical</option>
                  </select>
                  <input className="input" type="number" min={0} max={60} value={intrDelay} onChange={(e) => setIntrDelay(Number(e.target.value))} placeholder="Delay days" />
                </div>
                <button type="submit" className="btn btn-danger btn-sm">Log Interruption &amp; Shift ETA</button>
              </form>
            )}

            {allInterruptions.length === 0 ? (
              <div style={{ fontSize: '0.86rem', color: 'var(--sage)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle2 size={16} /> All shipping corridors clear!
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {allInterruptions.map((intr) => (
                  <div
                    key={intr.id}
                    style={{
                      padding: 12,
                      borderRadius: 12,
                      background: 'var(--terracotta-wash)',
                      border: '1px solid rgba(200,75,49,0.28)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                      <strong style={{ fontSize: '0.88rem', color: 'var(--terracotta)' }}>{intr.title}</strong>
                      <span className="badge badge-terracotta">+{intr.estimated_delay_days}d</span>
                    </div>
                    <div style={{ fontSize: '0.8rem', fontWeight: 600, marginTop: 3 }}>
                      {intr.vehicle_title} ({intr.bol || intr.stock_code})
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginTop: 2 }}>
                      {intr.location_name} — {intr.description}
                    </div>
                    {user && (
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        style={{ marginTop: 8 }}
                        onClick={() => handleResolve(intr.id)}
                      >
                        Mark Resolved
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Tracked Units List */}
          <div className="card card-pad" style={{ maxHeight: 380, overflowY: 'auto' }}>
            <h2 style={{ margin: '0 0 10px', fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Compass size={17} color="var(--sea)" />
              {mode === 'ocean' ? 'Tracked Ocean Shipments' : 'Kingston Local GPS Units'}
            </h2>

            {loading ? (
              <div style={{ fontSize: '0.88rem', color: 'var(--ink-muted)' }}>Syncing live coordinates...</div>
            ) : mode === 'ocean' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {shipments.map((s) => (
                  <button
                    key={s.shipment_id}
                    type="button"
                    onClick={() => {
                      setSelectedBol(s.bill_of_lading || s.stock_code);
                      mapRef.current?.flyTo([s.current_lat, s.current_lng], 6, { duration: 0.8 });
                    }}
                    style={{
                      textAlign: 'left',
                      padding: 11,
                      borderRadius: 12,
                      border: '1px solid var(--border)',
                      background: selectedBol === (s.bill_of_lading || s.stock_code) ? 'var(--gold-wash)' : 'var(--paper)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong style={{ fontSize: '0.88rem', color: 'var(--navy)' }}>{s.vehicle_title}</strong>
                      <span className={`badge ${s.has_interruption ? 'badge-terracotta' : s.progress_pct >= 99 ? 'badge-sage' : 'badge-sea'}`}>
                        {s.status}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginTop: 3 }}>
                      {s.bill_of_lading ? `${s.bill_of_lading} · ` : ''}{s.origin_port} → Kingston ({s.progress_pct}%)
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--sea-deep)', marginTop: 2 }}>
                      Near {s.nearest_waypoint} · {s.remaining_nm} nm left
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {gpsUnits.length === 0 ? (
                  <div style={{ fontSize: '0.86rem', color: 'var(--ink-muted)' }}>
                    Sign in as Staff or CEO to inspect live test-drive &amp; delivery GPS units.
                  </div>
                ) : (
                  gpsUnits.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => mapRef.current?.flyTo([g.lat, g.lng], 15, { duration: 0.7 })}
                      style={{
                        textAlign: 'left',
                        padding: 11,
                        borderRadius: 12,
                        border: '1px solid var(--border)',
                        background: 'var(--paper)',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: '0.88rem', color: 'var(--navy)' }}>{g.vehicle_title}</strong>
                        <span className={`badge ${g.geofence_status === 'geofence_alert' ? 'badge-terracotta' : 'badge-sage'}`}>
                          {g.mode.replace('_', ' ')}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginTop: 3 }}>
                        <MapPin size={12} style={{ display: 'inline' }} /> {g.destination_label} · {Math.round(g.speed_kmh)} km/h
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
