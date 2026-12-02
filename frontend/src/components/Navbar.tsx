import React from 'react';
import { Car, Compass, Home, Lock, PhoneCall, Sparkles, LogOut } from 'lucide-react';
import { AuthUser } from '../api/client';

export type AppRoute = 'home' | 'showroom' | 'map' | 'staff';

interface Props {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  user: AuthUser | null;
  onLogout: () => void;
  compareCount: number;
}

export const Navbar: React.FC<Props> = ({ activeRoute, onNavigate, user, onLogout, compareCount }) => {
  return (
    <>
      <header className="topbar">
        <div className="container topbar-inner">
          <div
            className="brand-lockup"
            onClick={() => onNavigate('home')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && onNavigate('home')}
          >
            <img src="/art/karmanjahni-logo.jpg" alt="Karmanjahni Company Limited" className="brand-crest" />
            <div className="brand-text">
              <span className="brand-name">Karmanjahni</span>
              <span className="brand-sub">Kingston, Jamaica</span>
            </div>
          </div>

          <nav className="desktop-nav" aria-label="Main navigation">
            <button
              type="button"
              id="nav-home"
              className={`nav-link ${activeRoute === 'home' ? 'active' : ''}`}
              onClick={() => onNavigate('home')}
            >
              <Home size={16} /> Home
            </button>
            <button
              type="button"
              id="nav-showroom"
              className={`nav-link ${activeRoute === 'showroom' ? 'active' : ''}`}
              onClick={() => onNavigate('showroom')}
            >
              <Car size={16} /> Showroom {compareCount > 0 ? `(${compareCount})` : ''}
            </button>
            <button
              type="button"
              id="nav-map"
              className={`nav-link ${activeRoute === 'map' ? 'active' : ''}`}
              onClick={() => onNavigate('map')}
            >
              <Compass size={16} /> Live Tracking Map
            </button>
            <button
              type="button"
              id="nav-staff"
              className={`nav-link ${activeRoute === 'staff' ? 'active' : ''}`}
              onClick={() => onNavigate('staff')}
            >
              {user ? <Sparkles size={16} /> : <Lock size={15} />}
              {user ? `Hermes Ops (${user.is_ceo ? 'CEO' : 'Staff'})` : 'Staff & Hermes'}
            </button>
          </nav>

          <div className="topbar-actions">
            <a
              href="tel:+18763566266"
              className="btn btn-outline btn-sm"
              aria-label="Call Karmanjahni"
            >
              <PhoneCall size={15} />
              <span className="desktop-only">(876) 356-6266</span>
              <span className="mobile-only">Call</span>
            </a>
            {user && (
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={onLogout}
                title="Sign out"
                id="nav-logout-btn"
              >
                <LogOut size={15} />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile thumb-friendly bottom navigation bar */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <button
          type="button"
          className={`mobile-tab ${activeRoute === 'home' ? 'active' : ''}`}
          onClick={() => onNavigate('home')}
        >
          <Home size={20} />
          <span>Home</span>
        </button>
        <button
          type="button"
          className={`mobile-tab ${activeRoute === 'showroom' ? 'active' : ''}`}
          onClick={() => onNavigate('showroom')}
        >
          <Car size={20} />
          <span>Cars{compareCount > 0 ? ` (${compareCount})` : ''}</span>
        </button>
        <button
          type="button"
          className={`mobile-tab ${activeRoute === 'map' ? 'active' : ''}`}
          onClick={() => onNavigate('map')}
        >
          <Compass size={20} />
          <span>Live Map</span>
        </button>
        <button
          type="button"
          className={`mobile-tab ${activeRoute === 'staff' ? 'active' : ''}`}
          onClick={() => onNavigate('staff')}
        >
          {user ? <Sparkles size={20} /> : <Lock size={20} />}
          <span>{user ? 'Hermes' : 'Staff'}</span>
        </button>
      </nav>
    </>
  );
};
