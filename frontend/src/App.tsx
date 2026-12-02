import React, { useEffect, useState } from 'react';
import { AuthUser, PublicVehicle, apiFetch, getToken, setToken } from './api/client';
import { AppRoute, Navbar } from './components/Navbar';
import { LiveMapView } from './components/LiveMapView';
import { VehicleDetailModal } from './components/VehicleDetailModal';
import { HomePage } from './pages/HomePage';
import { ShowroomPage } from './pages/ShowroomPage';
import { StaffLoginPage } from './pages/StaffLoginPage';
import { StaffWorkspacePage } from './pages/StaffWorkspacePage';

export default function App() {
  const isElectronDesktop = typeof window !== 'undefined' && Boolean((window as any).karmanjahniDesktop?.isDesktop);
  const [route, setRoute] = useState<AppRoute>(isElectronDesktop ? 'staff' : 'home');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [featuredVehicles, setFeaturedVehicles] = useState<PublicVehicle[]>([]);
  const [selectedVehicle, setSelectedVehicle] = useState<PublicVehicle | null>(null);
  const [showroomQuery, setShowroomQuery] = useState('');
  const [compareIds, setCompareIds] = useState<number[]>([]);

  useEffect(() => {
    apiFetch<{ vehicles: PublicVehicle[] }>('/api/public/vehicles?sort=featured')
      .then((d) => setFeaturedVehicles(d.vehicles || []))
      .catch(() => {});

    if (getToken()) {
      apiFetch<AuthUser>('/api/auth/me')
        .then(setUser)
        .catch(() => {
          setToken(null);
          setUser(null);
        });
    }
  }, []);

  const handleToggleCompare = (id: number) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : prev
    );
  };

  const handleExploreShowroom = (initialQuery = '') => {
    setShowroomQuery(initialQuery);
    setRoute('showroom');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (next: AppRoute) => {
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    setRoute('home');
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Navbar
        activeRoute={route}
        onNavigate={handleNavigate}
        user={user}
        onLogout={handleLogout}
        compareCount={compareIds.length}
      />

      <main style={{ flex: 1 }}>
        {route === 'home' && (
          <HomePage
            featuredVehicles={featuredVehicles}
            compareIds={compareIds}
            onToggleCompare={handleToggleCompare}
            onSelectVehicle={setSelectedVehicle}
            onExploreShowroom={handleExploreShowroom}
            onOpenLiveMap={() => handleNavigate('map')}
          />
        )}

        {route === 'showroom' && (
          <ShowroomPage
            initialQuery={showroomQuery}
            compareIds={compareIds}
            onToggleCompare={handleToggleCompare}
            onClearCompare={() => setCompareIds([])}
            onSelectVehicle={setSelectedVehicle}
          />
        )}

        {route === 'map' && <LiveMapView user={user} />}

        {route === 'staff' &&
          (user ? (
            <StaffWorkspacePage user={user} />
          ) : (
            <StaffLoginPage onLoginSuccess={(u) => setUser(u)} />
          ))}
      </main>

      <footer
        style={{
          borderTop: '1px solid var(--border)',
          background: 'var(--paper-card)',
          padding: '24px 0',
          marginTop: 28,
        }}
      >
        <div
          className="container"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            fontSize: '0.84rem',
            color: 'var(--ink-muted)',
          }}
        >
          <div>
            <strong style={{ color: 'var(--navy)' }}>Karmanjahni Company Limited</strong> — Kingston, Jamaica · 1 Perth Ave &amp; 8 Woodglen Ave, Kingston 10
          </div>
          <div>
            Call / WhatsApp (876) 356-6266 · (876) 677-3116 · @karmanjahni_ja
          </div>
        </div>
      </footer>

      <VehicleDetailModal vehicle={selectedVehicle} onClose={() => setSelectedVehicle(null)} />
    </div>
  );
}
