import React, { useEffect, useState } from 'react';
import { GitCompare, Search, SlidersHorizontal, X } from 'lucide-react';
import { PublicVehicle, apiFetch, formatJmd } from '../api/client';
import { VehicleCard } from '../components/VehicleCard';

interface Props {
  initialQuery?: string;
  compareIds: number[];
  onToggleCompare: (id: number) => void;
  onClearCompare: () => void;
  onSelectVehicle: (v: PublicVehicle) => void;
}

export const ShowroomPage: React.FC<Props> = ({
  initialQuery = '',
  compareIds,
  onToggleCompare,
  onClearCompare,
  onSelectVehicle,
}) => {
  const [q, setQ] = useState(initialQuery);
  const [section, setSection] = useState('all');
  const [category, setCategory] = useState('all');
  const [fuelType, setFuelType] = useState('all');
  const [transmission, setTransmission] = useState('all');
  const [maxPrice, setMaxPrice] = useState('');
  const [sort, setSort] = useState('featured');

  const [vehicles, setVehicles] = useState<PublicVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareVehicles, setCompareVehicles] = useState<PublicVehicle[]>([]);

  useEffect(() => {
    setQ(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (section !== 'all') params.set('section', section);
    if (category !== 'all') params.set('category', category);
    if (fuelType !== 'all') params.set('fuel_type', fuelType);
    if (transmission !== 'all') params.set('transmission', transmission);
    if (maxPrice) params.set('max_price_jmd', maxPrice);
    params.set('sort', sort);

    setLoading(true);
    apiFetch<{ vehicles: PublicVehicle[] }>(`/api/public/vehicles?${params.toString()}`)
      .then((d) => setVehicles(d.vehicles || []))
      .finally(() => setLoading(false));
  }, [q, section, category, fuelType, transmission, maxPrice, sort]);

  useEffect(() => {
    if (!compareOpen || compareIds.length === 0) return;
    apiFetch<{ vehicles: PublicVehicle[] }>(`/api/public/compare?ids=${compareIds.join(',')}`)
      .then((d) => setCompareVehicles(d.vehicles || []))
      .catch(() => {});
  }, [compareOpen, compareIds]);

  const resetFilters = () => {
    setQ('');
    setSection('all');
    setCategory('all');
    setFuelType('all');
    setTransmission('all');
    setMaxPrice('');
    setSort('featured');
  };

  const FilterControls = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="field">
        <label>Availability</label>
        <select className="select" value={section} onChange={(e) => setSection(e.target.value)}>
          <option value="all">All Inventory</option>
          <option value="available">Available Now (Kingston Lots)</option>
          <option value="upcoming">Upcoming Ocean Arrivals</option>
        </select>
      </div>
      <div className="field">
        <label>Body / Category</label>
        <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="all">All Categories</option>
          <option value="car">Sedan / Hatchback</option>
          <option value="suv">SUV / Crossover</option>
          <option value="pickup">Pickup Truck</option>
          <option value="bus">Commercial Bus</option>
          <option value="truck">Truck</option>
          <option value="heavy_equipment">Heavy Equipment</option>
        </select>
      </div>
      <div className="field">
        <label>Fuel Type</label>
        <select className="select" value={fuelType} onChange={(e) => setFuelType(e.target.value)}>
          <option value="all">All Fuel Types</option>
          <option value="hybrid">Hybrid</option>
          <option value="petrol">Petrol</option>
          <option value="diesel">Diesel</option>
          <option value="electric">100% Electric (EV)</option>
        </select>
      </div>
      <div className="field">
        <label>Transmission</label>
        <select className="select" value={transmission} onChange={(e) => setTransmission(e.target.value)}>
          <option value="all">Any Transmission</option>
          <option value="automatic">Automatic</option>
          <option value="cvt">CVT</option>
          <option value="manual">Manual</option>
        </select>
      </div>
      <div className="field">
        <label>Max Budget (JMD)</label>
        <select className="select" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)}>
          <option value="">Any Budget</option>
          <option value="3500000">Under J$3.5M</option>
          <option value="5000000">Under J$5.0M</option>
          <option value="7000000">Under J$7.0M</option>
          <option value="10000000">Under J$10.0M</option>
        </select>
      </div>
      <button type="button" className="btn btn-outline btn-sm" onClick={resetFilters}>
        Reset Filters
      </button>
    </div>
  );

  return (
    <div className="container" style={{ paddingTop: 20, paddingBottom: 48 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, marginBottom: 16 }}>
        <div>
          <h1 className="display-font" style={{ margin: 0, fontSize: 'clamp(1.45rem, 4vw, 2.2rem)', color: 'var(--navy)' }}>
            Karmanjahni Showroom
          </h1>
          <p style={{ margin: '4px 0 0', color: 'var(--ink-muted)', fontSize: '0.9rem' }}>
            {vehicles.length} verified vehicles · Instant Jamaica landed-cost pricing &amp; live vessel ETA
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', width: '100%', maxWidth: 520 }}>
          <div style={{ position: 'relative', flex: '1 1 200px' }}>
            <Search size={16} style={{ position: 'absolute', left: 12, top: 14, color: 'var(--ink-subtle)' }} />
            <input
              id="showroom-search-input"
              className="input"
              style={{ paddingLeft: 36 }}
              placeholder="Search make, model, hybrid, stock #..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn btn-outline mobile-only"
            onClick={() => setMobileFilterOpen(true)}
            id="mobile-filter-trigger"
          >
            <SlidersHorizontal size={16} /> Filters
          </button>
          <select
            className="select"
            style={{ width: 'auto', minWidth: 148 }}
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort vehicles"
          >
            <option value="featured">Sort: Featured</option>
            <option value="price_asc">Price: Low → High</option>
            <option value="price_desc">Price: High → Low</option>
            <option value="year_desc">Newest Year</option>
            <option value="mileage_asc">Lowest Mileage</option>
          </select>
        </div>
      </div>

      {/* Compare bar when user selects vehicles */}
      {compareIds.length > 0 && (
        <div
          className="card"
          style={{
            padding: '10px 16px',
            marginBottom: 16,
            background: 'var(--gold-wash)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <span style={{ fontWeight: 700, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 6 }}>
            <GitCompare size={16} /> {compareIds.length} vehicle(s) selected for side-by-side comparison
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setCompareOpen(true)}>
              Compare Now
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={onClearCompare}>
              Clear
            </button>
          </div>
        </div>
      )}

      <div className="showroom-layout">
        {/* Desktop Filter Rail */}
        <aside className="card card-pad desktop-only" style={{ position: 'sticky', top: 86 }}>
          <h2 style={{ margin: '0 0 14px', fontSize: '1rem', color: 'var(--navy)' }}>Refine Vehicles</h2>
          {FilterControls}
        </aside>

        {/* Results */}
        <div>
          {loading ? (
            <div className="card card-pad">Loading Kingston inventory...</div>
          ) : vehicles.length === 0 ? (
            <div className="card card-pad" style={{ textAlign: 'center' }}>
              <p style={{ margin: '0 0 12px' }}>No vehicles matched your current filter combination.</p>
              <button type="button" className="btn btn-primary btn-sm" onClick={resetFilters}>
                Show All Vehicles
              </button>
            </div>
          ) : (
            <div className="vehicle-grid">
              {vehicles.map((v) => (
                <VehicleCard
                  key={v.id}
                  vehicle={v}
                  isCompared={compareIds.includes(v.id)}
                  onToggleCompare={onToggleCompare}
                  onSelect={onSelectVehicle}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Bottom-Sheet Filter Drawer */}
      {mobileFilterOpen && (
        <div className="modal-backdrop" onClick={() => setMobileFilterOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 className="display-font" style={{ margin: 0, fontSize: '1.25rem' }}>Filter Inventory</h2>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setMobileFilterOpen(false)}>
                <X size={16} /> Done
              </button>
            </div>
            {FilterControls}
          </div>
        </div>
      )}

      {/* Side-by-Side Comparison Modal */}
      {compareOpen && (
        <div className="modal-backdrop" onClick={() => setCompareOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 className="display-font" style={{ margin: 0 }}>Side-by-Side Comparison</h2>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setCompareOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Spec</th>
                    {compareVehicles.map((v) => (
                      <th key={v.id}>{v.title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>Est. Price (JMD)</strong></td>
                    {compareVehicles.map((v) => (
                      <td key={v.id} className="mono"><strong>{formatJmd(v.estimated_retail_jmd)}</strong></td>
                    ))}
                  </tr>
                  <tr>
                    <td>Availability</td>
                    {compareVehicles.map((v) => <td key={v.id}>{v.availability}</td>)}
                  </tr>
                  <tr>
                    <td>Fuel / Engine</td>
                    {compareVehicles.map((v) => <td key={v.id}>{v.fuel_type} · {v.engine_cc ? `${v.engine_cc}cc` : 'EV'}</td>)}
                  </tr>
                  <tr>
                    <td>Transmission</td>
                    {compareVehicles.map((v) => <td key={v.id}>{v.transmission.toUpperCase()}</td>)}
                  </tr>
                  <tr>
                    <td>Mileage</td>
                    {compareVehicles.map((v) => <td key={v.id}>{v.mileage_km ? `${v.mileage_km.toLocaleString()} km` : '—'}</td>)}
                  </tr>
                  <tr>
                    <td>Origin</td>
                    {compareVehicles.map((v) => <td key={v.id}>{v.origin_country}</td>)}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
