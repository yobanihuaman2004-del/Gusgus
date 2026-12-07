import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AdminCustody,
  AppNotification,
  AppScreen,
  AppSettings,
  Deal,
  DealKind,
  UserBalances,
  UserProfile,
  WalletMovement,
} from './types';
import { apiRequest, clearPersistedAuthArtifacts, isStrictAdmin, setAuthToken } from './lib/api';
import { SplashOnboarding } from './components/SplashOnboarding';
import { AuthViews } from './components/AuthViews';
import { AppShell } from './components/AppShell';
import { HomeView } from './components/HomeView';
import { CreateDealView } from './components/CreateDealView';
import { CodeLookupView } from './components/CodeLookupView';
import { PaymentView } from './components/PaymentView';
import { DealsListView } from './components/DealsListView';
import { DealDetailView } from './components/DealDetailView';
import { MovementsView } from './components/MovementsView';
import { GussChatView } from './components/GussChatView';
import { NotificationsView } from './components/NotificationsView';
import { ProfileView } from './components/ProfileView';
import { AdminPanelView } from './components/AdminPanelView';
import { OfflineIndicator } from './components/PWAComponents';

const DEFAULT_SETTINGS: AppSettings = {
  banco: 'BCP - Banco de Crédito del Perú',
  titular: 'GusGus Custodia Perú',
  cci: '',
  qrUrl: null,
  commissionRate: 0.1,
  updatedAt: new Date().toISOString(),
};

export default function App() {
  // Inicio de sesión obligatorio al abrir la app (la guía se abre bajo demanda desde "¿Cómo funciona?")
  const [introDone, setIntroDone] = useState<boolean>(true);
  const [festiveMode, setFestiveMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('gusgus_festive_mode');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [user, setUser] = useState<UserProfile | null>(null);
  const [balances, setBalances] = useState<UserBalances>({ enGarantia: 0, cobrado: 0 });
  const [custodia, setCustodia] = useState<AdminCustody | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [movements, setMovements] = useState<WalletMovement[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadingData, setLoadingData] = useState(false);

  const [screen, setScreen] = useState<AppScreen>('home');
  const [createKind, setCreateKind] = useState<DealKind>('producto');
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null);
  const [inspectedDeal, setInspectedDeal] = useState<Deal | null>(null);
  const [cameFromAdmin, setCameFromAdmin] = useState(false);
  const [urlInitialCode, setUrlInitialCode] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('codigo') || '').toUpperCase();
  });

  // Limpiar cualquier rastro previo de sesión en almacenamiento del navegador:
  // al abrir GusGus siempre se solicita correo electrónico y contraseña sin auto-login.
  useEffect(() => {
    clearPersistedAuthArtifacts();
  }, []);

  const refreshAll = useCallback(async () => {
    setLoadingData(true);
    try {
      const [meRes, dealsRes, movRes, settingsRes, notifRes] = await Promise.all([
        apiRequest<{ user: UserProfile; balances: UserBalances; custodia: AdminCustody | null }>(
          '/api/auth/me'
        ),
        apiRequest<{ deals: Deal[] }>('/api/deals'),
        apiRequest<{ movements: WalletMovement[]; balances: UserBalances }>('/api/movements'),
        apiRequest<AppSettings>('/api/settings'),
        apiRequest<{ notifications: AppNotification[]; unreadCount: number }>('/api/notifications'),
      ]);
      setUser(meRes.user);
      setBalances(meRes.balances);
      setCustodia(meRes.custodia);
      setDeals(dealsRes.deals);
      setMovements(movRes.movements);
      setSettings(settingsRes);
      setNotifications(notifRes.notifications || []);
      setUnreadCount(notifRes.unreadCount || 0);
    } catch (err: any) {
      if (err?.status === 401) {
        setAuthToken(null);
        setUser(null);
      }
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      refreshAll();
    }
  }, [user?.id, refreshAll]);

  useEffect(() => {
    if (user && urlInitialCode) {
      setScreen('code-lookup');
    }
  }, [user, urlInitialCode]);

  const resetLocalSessionState = () => {
    setAuthToken(null);
    setUser(null);
    setDeals([]);
    setMovements([]);
    setNotifications([]);
    setUnreadCount(0);
    setBalances({ enGarantia: 0, cobrado: 0 });
    setCustodia(null);
    setSelectedDealId(null);
    setInspectedDeal(null);
    setScreen('home');
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Continuar cierre
    }
    resetLocalSessionState();
  };

  const handleMarkAllNotificationsRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Ignorar fallo transitorio
    }
  };

  const handleSelectNotification = async (n: AppNotification) => {
    if (!n.isRead) {
      try {
        await apiRequest(`/api/notifications/${n.id}/read`, { method: 'POST' });
        setNotifications((prev) =>
          prev.map((item) => (item.id === n.id ? { ...item, isRead: true } : item))
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // Ignorar fallo transitorio
      }
    }
    if (n.dealId) {
      const existsInDeals = deals.some((d) => d.id === n.dealId);
      if (existsInDeals) {
        setSelectedDealId(n.dealId);
        setScreen('deal-detail');
      } else {
        setScreen('deals');
      }
    } else if (n.kind === 'seguridad' && isStrictAdmin(user)) {
      setScreen('admin');
    }
  };

  const toggleFestiveMode = useCallback(() => {
    setFestiveMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('gusgus_festive_mode', String(next));
      } catch {
        // Ignorar si almacenamiento no está disponible
      }
      return next;
    });
  }, []);

  if (!introDone) {
    return (
      <SplashOnboarding
        festiveMode={festiveMode}
        onFinish={() => {
          setIntroDone(true);
        }}
      />
    );
  }

  if (!user) {
    return (
      <>
        <OfflineIndicator />
        <AuthViews
          festiveMode={festiveMode}
          onToggleFestive={toggleFestiveMode}
          onAuthenticated={(loggedUser) => {
            setUser(loggedUser);
          }}
          onShowOnboarding={() => setIntroDone(false)}
        />
      </>
    );
  }

  const activeDeal =
    deals.find((d) => d.id === selectedDealId) ||
    (inspectedDeal?.id === selectedDealId ? inspectedDeal : null);

  const screenTitles: Record<AppScreen, string> = {
    home: 'Inicio',
    deals: 'Mis tratos',
    'create-deal': 'Crear trato',
    'code-lookup': 'Tengo un código',
    'deal-detail': activeDeal ? `Trato ${activeDeal.code}` : 'Detalle de trato',
    payment: 'Pago protegido',
    movements: 'Saldo y movimientos',
    'guss-chat': 'Chat con GUSS',
    notifications: 'Notificaciones',
    profile: 'Mi perfil',
    admin: 'Panel de administrador',
  };

  const canGoBack = [
    'create-deal',
    'code-lookup',
    'deal-detail',
    'payment',
    'notifications',
    'admin',
  ].includes(screen);

  const handleBack = () => {
    if (screen === 'payment') setScreen('deal-detail');
    else if (screen === 'deal-detail') {
      if (cameFromAdmin && isStrictAdmin(user)) {
        setCameFromAdmin(false);
        setScreen('admin');
      } else {
        setScreen('deals');
      }
    } else setScreen('home');
  };

  return (
    <>
      <OfflineIndicator />
      <AppShell
        user={user}
        screen={screen}
        title={screenTitles[screen]}
        canGoBack={canGoBack}
        onBack={handleBack}
        unreadNotifications={unreadCount}
        festiveMode={festiveMode}
        onToggleFestive={toggleFestiveMode}
        onNavigate={(next) => {
          if (next === 'admin' && !isStrictAdmin(user)) return;
          if (next !== 'deal-detail') setCameFromAdmin(false);
          if (next === 'code-lookup') setUrlInitialCode('');
          setScreen(next);
        }}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={`${screen}-${selectedDealId || ''}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            {screen === 'home' && (
              <HomeView
                user={user}
                balances={balances}
                custodia={custodia}
                deals={deals}
                loading={loadingData}
                festiveMode={festiveMode}
                onNavigate={(next) => setScreen(next)}
                onOpenCreateKind={(kind) => {
                  setCreateKind(kind);
                  setScreen('create-deal');
                }}
                onSelectDeal={(id) => {
                  setSelectedDealId(id);
                  setScreen('deal-detail');
                }}
              />
            )}

            {screen === 'create-deal' && (
              <CreateDealView
                user={user}
                settings={settings}
                initialKind={createKind}
                festiveMode={festiveMode}
                onCreated={(deal) => {
                  setDeals((prev) => [deal, ...prev]);
                  setSelectedDealId(deal.id);
                }}
                onGoToProfile={() => setScreen('profile')}
                onOpenDealDetail={(id) => {
                  setSelectedDealId(id);
                  setScreen('deal-detail');
                }}
              />
            )}

            {screen === 'code-lookup' && (
              <CodeLookupView
                user={user}
                initialCode={urlInitialCode}
                festiveMode={festiveMode}
                onAccepted={(deal) => {
                  setUrlInitialCode('');
                  setDeals((prev) => [deal, ...prev.filter((d) => d.id !== deal.id)]);
                  setSelectedDealId(deal.id);
                  setScreen(deal.role === 'comprador' ? 'payment' : 'deal-detail');
                }}
                onGoToProfile={() => setScreen('profile')}
              />
            )}

            {screen === 'deals' && (
              <DealsListView
                deals={deals}
                loading={loadingData}
                festiveMode={festiveMode}
                onSelectDeal={(id) => {
                  setCameFromAdmin(false);
                  setSelectedDealId(id);
                  setScreen('deal-detail');
                }}
              />
            )}

            {screen === 'deal-detail' && activeDeal && (
              <DealDetailView
                deal={activeDeal}
                user={user}
                festiveMode={festiveMode}
                onUpdated={(updated) => {
                  setDeals((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
                  if (inspectedDeal?.id === updated.id) setInspectedDeal(updated);
                  refreshAll();
                }}
                onGoToPayment={() => setScreen('payment')}
              />
            )}

            {screen === 'payment' && activeDeal && (
              <PaymentView
                deal={activeDeal}
                settings={settings}
                festiveMode={festiveMode}
                onProofUploaded={(updated) => {
                  setDeals((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
                  setScreen('deal-detail');
                  refreshAll();
                }}
              />
            )}

            {screen === 'movements' && (
              <MovementsView
                movements={movements}
                balances={balances}
                loading={loadingData}
                festiveMode={festiveMode}
              />
            )}

            {screen === 'guss-chat' && <GussChatView festiveMode={festiveMode} />}

            {screen === 'notifications' && (
              <NotificationsView
                notifications={notifications}
                unreadCount={unreadCount}
                festiveMode={festiveMode}
                onMarkAllRead={handleMarkAllNotificationsRead}
                onSelectNotification={handleSelectNotification}
              />
            )}

            {screen === 'profile' && (
              <ProfileView
                user={user}
                unreadNotifications={unreadCount}
                festiveMode={festiveMode}
                onToggleFestive={toggleFestiveMode}
                onUpdatedUser={(u) => setUser(u)}
                onNavigate={(next) => setScreen(next)}
                onLogout={handleLogout}
                onAccountDeleted={resetLocalSessionState}
              />
            )}

            {screen === 'admin' && isStrictAdmin(user) && (
              <AdminPanelView
                settings={settings}
                festiveMode={festiveMode}
                onSettingsUpdated={(s) => setSettings(s)}
                onDealsChanged={refreshAll}
                onSelectDeal={(deal) => {
                  setInspectedDeal(deal);
                  setSelectedDealId(deal.id);
                  setCameFromAdmin(true);
                  setScreen('deal-detail');
                }}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </AppShell>
    </>
  );
}
