import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, MapPin, Compass, ShieldCheck } from 'lucide-react';

interface Props {
  onExploreShowroom: (initialQuery?: string) => void;
  onOpenLiveMap: () => void;
}

const MILESTONES = [
  { threshold: 0.0, label: 'Global Sourcing', sub: 'Japan · Thailand · US · Canada' },
  { threshold: 0.28, label: 'Ocean Transit', sub: 'Live AIS sea-lane tracking' },
  { threshold: 0.62, label: 'Port of Kingston', sub: 'Duty & customs verified' },
  { threshold: 0.85, label: 'Kingston 10 Lot', sub: '1 Perth Ave & 8 Woodglen Ave' },
];

export const WatercolorScrollHero: React.FC<Props> = ({ onExploreShowroom, onOpenLiveMap }) => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [progress, setProgress] = useState(0.08);
  const [searchText, setSearchText] = useState('');

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setProgress(0.35);
      return;
    }

    let raf = 0;
    const update = () => {
      raf = 0;
      const maxScroll = Math.max(360, window.innerHeight * 0.72);
      const raw = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      // Blend gentle scroll-driven travel from 6% -> 84% of the coastal road
      setProgress(0.06 + raw * 0.86);
    };

    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  // Follow the gentle ascending curve of the painted coastal highway
  const carLeftPct = Math.min(72, Math.max(2, progress * 70));
  const carBottomPct = 3 + progress * 14;
  const carTiltDeg = -6 + progress * 3;
  const carScale = 1 - progress * 0.14;
  const parallaxX = -(progress * 18);

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    onExploreShowroom(searchText.trim());
  };

  return (
    <section ref={sectionRef} className="hero-scroll-section">
      <div className="container">
        <div className="hero-stage">
          <div className="hero-art-frame">
            <div className="hero-editorial-overlay">
              <h1 className="hero-title">We make owning a car possible in Kingston.</h1>
              <p className="hero-subtitle">
                Direct pre-owned imports from Japan, Thailand, the US &amp; Canada — with real Jamaica duty math, live ocean &amp; Kingston GPS tracking, and transparent JMD pricing.
              </p>

              <form
                onSubmit={handleQuickSearch}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  maxWidth: 520,
                  marginBottom: 12,
                }}
              >
                <input
                  id="hero-quick-search"
                  className="input"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search Hilux, RAV4, Hybrid, Fit..."
                  style={{ flex: '1 1 190px', background: 'rgba(255,253,248,0.96)' }}
                />
                <button type="submit" className="btn btn-primary" id="hero-search-btn">
                  Find Cars <ArrowRight size={16} />
                </button>
              </form>

              <div className="hero-cta-row">
                <button
                  type="button"
                  className="btn btn-gold btn-sm"
                  id="hero-open-map-btn"
                  onClick={onOpenLiveMap}
                >
                  <Compass size={15} /> Live Import &amp; Interruption Map
                </button>
                <a
                  href="https://wa.me/18763566266?text=Hi%20Karmanjahni%2C%20I%27d%20like%20to%20inquire%20about%20available%20vehicles."
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-outline btn-sm"
                >
                  <MapPin size={15} /> WhatsApp (876) 356-6266
                </a>
              </div>
            </div>

            {/* Dedicated unobstructed watercolor coastal driving stage (stacked on mobile, full-bleed on desktop) */}
            <div className="hero-scenic-canvas">
              <img
                src="/art/kingston-backdrop.jpg"
                alt="2D watercolor illustration of Kingston coastal highway and Blue Mountains"
                className="hero-backdrop-img"
                style={{ transform: `scale(1.06) translate3d(${parallaxX}px, 0, 0)` }}
              />
              <div className="hero-sky-veil" />

              <div
                className="driving-car-layer"
                aria-hidden="true"
                style={{
                  transform: `translate3d(${carLeftPct}%, 0, 0) rotate(${carTiltDeg}deg) scale(${carScale})`,
                  left: `${carLeftPct * 0.48}%`,
                  bottom: `${carBottomPct}%`,
                }}
              >
                <div className="road-dust" style={{ opacity: progress > 0.08 ? 0.9 : 0.35 }} />
                <img
                  src="/art/watercolor-suv-cutout.png"
                  alt=""
                  className="driving-car-img"
                />
              </div>
            </div>
          </div>

          {/* Interactive Journey Ribbon synced to scroll */}
          <div className="journey-ribbon">
            {MILESTONES.map((m) => {
              const reached = progress >= m.threshold;
              return (
                <div key={m.label} className={`journey-step ${reached ? 'reached' : ''}`}>
                  <span className="journey-dot" />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, lineHeight: 1.2 }}>{m.label}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {m.sub}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Clean mobile-friendly trust strip */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginTop: 14,
            padding: '0 4px',
            fontSize: '0.84rem',
            color: 'var(--ink-muted)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <ShieldCheck size={16} color="var(--sage)" />
            <strong>WE BUY · WE SELL · WE TRADE</strong> — Mon–Fri 9am–5pm
          </span>
          <span>1 Perth Ave &amp; 8 Woodglen Ave, Kingston 10 · @karmanjahni_ja</span>
        </div>
      </div>
    </section>
  );
};
