import React from 'react';
import { AlertTriangle, Check, Fuel, Gauge, GitCompare, MapPin, Ship } from 'lucide-react';
import { PublicVehicle, formatJmd } from '../api/client';
import { WatercolorVehicleArt } from './WatercolorVehicleArt';

interface Props {
  vehicle: PublicVehicle;
  isCompared: boolean;
  onToggleCompare: (id: number) => void;
  onSelect: (vehicle: PublicVehicle) => void;
}

export const VehicleCard: React.FC<Props> = ({ vehicle, isCompared, onToggleCompare, onSelect }) => {
  const isAvailable = vehicle.availability === 'Available Now';
  const isDelayed = vehicle.active_interruptions.length > 0 || vehicle.availability.includes('Delayed');

  return (
    <article className="vehicle-card">
      <div
        className="vehicle-media"
        onClick={() => onSelect(vehicle)}
        style={{ cursor: 'pointer' }}
      >
        <WatercolorVehicleArt
          styleKey={vehicle.illustration_style}
          photoUrls={vehicle.photo_urls}
          alt={vehicle.title}
        />
        <div style={{ position: 'absolute', top: 10, left: 10, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {isAvailable ? (
            <span className="badge badge-sage" style={{ background: 'rgba(255,253,248,0.94)' }}>
              <Check size={13} /> On Lot
            </span>
          ) : isDelayed ? (
            <span className="badge badge-terracotta" style={{ background: 'rgba(255,253,248,0.95)' }}>
              <AlertTriangle size={13} /> Transit Alert
            </span>
          ) : (
            <span className="badge badge-sea" style={{ background: 'rgba(255,253,248,0.94)' }}>
              <Ship size={13} /> Incoming · {Math.round(vehicle.shipment_progress_pct)}%
            </span>
          )}
        </div>
        <span
          className="mono"
          style={{
            position: 'absolute',
            bottom: 8,
            right: 10,
            fontSize: '0.72rem',
            fontWeight: 600,
            padding: '2px 8px',
            borderRadius: 999,
            background: 'rgba(15, 30, 61, 0.82)',
            color: '#FFFDF8',
          }}
        >
          {vehicle.stock_code}
        </span>
      </div>

      <div className="vehicle-body">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div>
            <h3
              style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'var(--navy)', cursor: 'pointer' }}
              onClick={() => onSelect(vehicle)}
            >
              {vehicle.title}
            </h3>
            <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
              <MapPin size={13} /> {vehicle.origin_country} Import · {vehicle.lot_location}
            </div>
          </div>
        </div>

        <div className="vehicle-price">{formatJmd(vehicle.estimated_retail_jmd)}</div>

        <div className="spec-chips">
          <span className="spec-chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Fuel size={12} /> {vehicle.fuel_type}
          </span>
          <span className="spec-chip">{vehicle.transmission.toUpperCase()}</span>
          {vehicle.engine_cc > 0 && <span className="spec-chip">{vehicle.engine_cc.toLocaleString()} cc</span>}
          {vehicle.mileage_km != null && (
            <span className="spec-chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Gauge size={12} /> {vehicle.mileage_km.toLocaleString()} km
            </span>
          )}
        </div>

        {!isAvailable && vehicle.estimated_arrival && (
          <div style={{ fontSize: '0.78rem', color: isDelayed ? 'var(--terracotta)' : 'var(--sea-deep)', fontWeight: 600 }}>
            ETA Kingston: {vehicle.estimated_arrival}
            {isDelayed && vehicle.active_interruptions[0] ? ` · ${vehicle.active_interruptions[0].title}` : ''}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginTop: 'auto', paddingTop: 6 }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ flex: 1 }}
            onClick={() => onSelect(vehicle)}
          >
            View &amp; Calculate
          </button>
          <button
            type="button"
            className={`btn btn-sm ${isCompared ? 'btn-gold' : 'btn-outline'}`}
            onClick={() => onToggleCompare(vehicle.id)}
            title="Compare vehicle"
            aria-label={`Compare ${vehicle.title}`}
          >
            <GitCompare size={15} />
          </button>
        </div>
      </div>
    </article>
  );
};
