import React from 'react';
import { ArrowRight, Calculator, Compass, ShieldCheck, Ship } from 'lucide-react';
import { PublicVehicle } from '../api/client';
import { Kingston3DWatercolorHero } from '../components/Kingston3DWatercolorHero';
import { VehicleCard } from '../components/VehicleCard';

interface Props {
  featuredVehicles: PublicVehicle[];
  compareIds: number[];
  onToggleCompare: (id: number) => void;
  onSelectVehicle: (v: PublicVehicle) => void;
  onExploreShowroom: (initialQuery?: string) => void;
  onOpenLiveMap: () => void;
}

export const HomePage: React.FC<Props> = ({
  featuredVehicles,
  compareIds,
  onToggleCompare,
  onSelectVehicle,
  onExploreShowroom,
  onOpenLiveMap,
}) => {
  return (
    <div>
      <Kingston3DWatercolorHero
        onExploreShowroom={onExploreShowroom}
        onOpenLiveMap={onOpenLiveMap}
      />

      {/* Featured Showroom Section */}
      <section className="container" style={{ paddingBottom: 42 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
          <div>
            <h2 className="display-font" style={{ margin: 0, fontSize: 'clamp(1.4rem, 3.6vw, 2rem)', color: 'var(--navy)' }}>
              Featured Kingston Arrivals
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.92rem', color: 'var(--ink-muted)' }}>
              Verified vehicles on our Kingston 10 lots and live vessels en route to Port Bustamante.
            </p>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => onExploreShowroom('')}>
            Browse All Inventory <ArrowRight size={15} />
          </button>
        </div>

        <div className="vehicle-grid">
          {featuredVehicles.slice(0, 6).map((v) => (
            <VehicleCard
              key={v.id}
              vehicle={v}
              isCompared={compareIds.includes(v.id)}
              onToggleCompare={onToggleCompare}
              onSelect={onSelectVehicle}
            />
          ))}
        </div>
      </section>

      {/* Editorial Watercolor Maritime Highlight */}
      <section className="container" style={{ paddingBottom: 56 }}>
        <div className="watercolor-wash-panel card-pad">
          <div className="grid-2" style={{ alignItems: 'center', gap: 24 }}>
            <div style={{ borderRadius: 16, overflow: 'hidden', border: '1px solid var(--border)' }}>
              <img
                src="/art/harbour-ship.jpg"
                alt="Watercolor cargo carrier entering Kingston Harbour"
                style={{ width: '100%', height: 'auto' }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h2 className="display-font" style={{ margin: 0, fontSize: 'clamp(1.35rem, 3.4vw, 1.95rem)', color: 'var(--navy)' }}>
                Transparent from Auction Yard to Kingston Harbour
              </h2>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: '0.95rem' }}>
                Unlike static car listing sites, Karmanjahni Auto OS tracks every vessel across the Pacific, Panama Canal, and Windward Passage — surfacing real port, storm, or customs delays immediately alongside exact Jamaica Customs duty math.
              </p>
              <div className="grid-2" style={{ gap: 10 }}>
                <div className="card" style={{ padding: 12 }}>
                  <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}>
                    <Ship size={15} color="var(--sea)" /> Live Sea-Lane Telemetry
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', marginTop: 3 }}>
                    Real vessel positions &amp; interruption alerts before arrival.
                  </div>
                </div>
                <div className="card" style={{ padding: 12 }}>
                  <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}>
                    <Calculator size={15} color="var(--gold-deep)" /> Verified JMD Math
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', marginTop: 3 }}>
                    Full CIF, CET, SCT, GCT, EV incentives &amp; monthly loan EMI.
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
                <button type="button" className="btn btn-primary" onClick={onOpenLiveMap}>
                  <Compass size={16} /> Open Live Tracking Map
                </button>
                <button type="button" className="btn btn-outline" onClick={() => onExploreShowroom('')}>
                  <ShieldCheck size={16} /> Compare Vehicles
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
