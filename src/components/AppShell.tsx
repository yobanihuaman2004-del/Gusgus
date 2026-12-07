import React from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Bell,
  Bot,
  Briefcase,
  History,
  Home,
  Shield,
  Snowflake,
  Sparkles,
  User,
} from 'lucide-react';
import { AppScreen, UserProfile } from '../types';
import { isStrictAdmin } from '../lib/api';
import { triggerHaptic } from './MotionPrimitives';
import { PWAInstallButton } from './PWAComponents';
import {
  FestiveGarlandAccent,
  FestiveToggleButton,
  SnowfallOverlay,
} from './FestiveDecor';

interface AppShellProps {
  user: UserProfile;
  screen: AppScreen;
  title: string;
  canGoBack?: boolean;
  onBack?: () => void;
  onNavigate: (screen: AppScreen) => void;
  unreadNotifications?: number;
  festiveMode?: boolean;
  onToggleFestive?: () => void;
  children: React.ReactNode;
}

export function AppShell({
  user,
  screen,
  title,
  canGoBack = false,
  onBack,
  onNavigate,
  unreadNotifications = 0,
  festiveMode = true,
  onToggleFestive,
  children,
}: AppShellProps) {
  const navItems: {
    id: AppScreen;
    label: string;
    icon: React.ComponentType<any>;
  }[] = [
    { id: 'home', label: 'Inicio', icon: Home },
    { id: 'deals', label: 'Mis tratos', icon: Briefcase },
    { id: 'guss-chat', label: 'Chat GUSS', icon: Bot },
    { id: 'movements', label: 'Saldos', icon: History },
    { id: 'profile', label: 'Perfil', icon: User },
  ];

  const activeTabId: AppScreen =
    screen === 'create-deal' || screen === 'code-lookup'
      ? 'home'
      : screen === 'deal-detail' || screen === 'payment'
        ? 'deals'
        : screen === 'admin' || screen === 'notifications'
          ? 'profile'
          : screen;

  return (
    <div
      className={`min-h-screen w-full flex flex-col lg:flex-row relative overflow-x-hidden ${
        festiveMode
          ? 'bg-gradient-to-b from-[#4C021F] via-[#79052F] to-[#5A0426]'
          : 'bg-gradient-to-b from-[#79052F] to-[#5A0426]'
      }`}
    >
      <SnowfallOverlay active={festiveMode} />

      {/* Desktop Sidebar Rail */}
      <aside className="relative z-10 hidden lg:flex lg:w-64 xl:w-72 shrink-0 flex-col justify-between p-6 text-white">
        <div>
          <div className="flex items-center gap-3 mb-8">
            <div
              className={`h-12 w-12 rounded-2xl bg-white p-1 overflow-hidden shadow-md shrink-0 ${
                festiveMode ? 'ring-2 ring-[#FDE68A]/85' : ''
              }`}
            >
              <img
                src="/pwa-192x192.png"
                alt="Logo GusGus"
                className="w-full h-full object-contain rounded-xl"
              />
            </div>
            <div>
              <span className="text-xl font-extrabold tracking-tight flex items-center gap-1.5 leading-none">
                <span>GusGus</span>
                {festiveMode && <Sparkles className="w-4 h-4 text-[#FDE68A] animate-twinkle" />}
              </span>
              <span
                className={`text-xs flex items-center gap-1 mt-1 ${
                  festiveMode ? 'text-[#FDE68A]' : 'text-[#FFD3E3]'
                }`}
              >
                {festiveMode ? 'Navidad · Compra · Vende · Confía' : 'Compra · Vende · Confía'}
              </span>
            </div>
          </div>

          <nav className="space-y-1.5" aria-label="Navegación principal">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTabId === item.id && screen !== 'notifications' && screen !== 'admin';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    onNavigate(item.id);
                  }}
                  className={`relative w-full min-h-[46px] px-4 rounded-[16px] flex items-center gap-3 text-sm font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? festiveMode
                        ? 'text-[#79052F]'
                        : 'text-[#79052F]'
                      : 'text-white/85 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="desktop-nav-pill"
                      transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                      className={`absolute inset-0 rounded-[16px] shadow-md ${
                        festiveMode ? 'bg-[#FCF7F4] border border-[#D97706]/35' : 'bg-[#F8EFF3]'
                      }`}
                    />
                  )}
                  <Icon
                    className={`w-4 h-4 relative z-10 ${
                      isActive && festiveMode ? 'text-[#B91C1C]' : ''
                    }`}
                    strokeWidth={2}
                  />
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                onNavigate('notifications');
              }}
              className={`relative w-full min-h-[46px] px-4 rounded-[16px] flex items-center justify-between gap-3 text-sm font-semibold transition-colors cursor-pointer ${
                screen === 'notifications'
                  ? 'text-[#79052F]'
                  : 'text-white/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              {screen === 'notifications' && (
                <motion.span
                  layoutId="desktop-nav-pill"
                  transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                  className={`absolute inset-0 rounded-[16px] shadow-md ${
                    festiveMode ? 'bg-[#FCF7F4] border border-[#D97706]/35' : 'bg-[#F8EFF3]'
                  }`}
                />
              )}
              <span className="relative z-10 flex items-center gap-3">
                <Bell className="w-4 h-4" strokeWidth={2} />
                <span>Notificaciones</span>
              </span>
              {unreadNotifications > 0 && (
                <span className="relative z-10 min-w-[22px] h-5 px-1.5 rounded-full bg-[#B91C1C] text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotifications}
                </span>
              )}
            </button>

            {isStrictAdmin(user) && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  onNavigate('admin');
                }}
                className={`relative w-full min-h-[46px] px-4 rounded-[16px] flex items-center gap-3 text-sm font-semibold transition-colors cursor-pointer ${
                  screen === 'admin'
                    ? 'text-[#79052F]'
                    : 'text-[#FDE68A] hover:bg-white/10 hover:text-white'
                }`}
              >
                {screen === 'admin' && (
                  <motion.span
                    layoutId="desktop-nav-pill"
                    transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                    className={`absolute inset-0 rounded-[16px] shadow-md ${
                      festiveMode ? 'bg-[#FCF7F4] border border-[#D97706]/35' : 'bg-[#F8EFF3]'
                    }`}
                  />
                )}
                <Shield className="w-4 h-4 relative z-10" strokeWidth={2} />
                <span className="relative z-10">Admin · NORT II</span>
              </button>
            )}
          </nav>
        </div>

        <div className="pt-4 border-t border-white/15 flex items-center gap-3">
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="h-10 w-10 rounded-full object-cover border border-white/30"
            />
          ) : (
            <div className="h-10 w-10 rounded-full bg-white/15 flex items-center justify-center text-sm font-bold">
              {user.name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{user.name}</p>
            <p className="text-xs text-[#FFD3E3] truncate">{user.email}</p>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        {/* Compact Burgundy Top Header */}
        <header className="px-4 sm:px-6 lg:px-8 pt-4 pb-5 text-white flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            {canGoBack ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  onBack?.();
                }}
                aria-label="Volver"
                className="min-h-[44px] min-w-[44px] rounded-2xl bg-white/12 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : (
              <div
                className={`h-10 w-10 rounded-xl bg-white p-0.5 overflow-hidden shrink-0 lg:hidden ${
                  festiveMode ? 'ring-2 ring-[#FDE68A]/85' : ''
                }`}
              >
                <img
                  src="/pwa-192x192.png"
                  alt="GusGus"
                  className="w-full h-full object-contain rounded-lg"
                />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight truncate flex items-center gap-1.5">
                <span className="truncate">{title}</span>
                {festiveMode && <Snowflake className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />}
              </h1>
              <p
                className={`text-[11px] lg:hidden truncate ${
                  festiveMode ? 'text-[#FDE68A]' : 'text-[#FFD3E3]'
                }`}
              >
                {festiveMode ? 'GusGus Navidad · Compra · Vende · Confía' : 'GusGus · Compra · Vende · Confía'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onToggleFestive && (
              <FestiveToggleButton active={festiveMode} onToggle={onToggleFestive} />
            )}

            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                onNavigate('notifications');
              }}
              aria-label="Notificaciones"
              className="relative min-h-[44px] min-w-[44px] rounded-2xl bg-white/12 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <Bell className="w-4 h-4 text-white" />
              {unreadNotifications > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#B91C1C] border border-white text-[10px] font-extrabold text-white flex items-center justify-center tabular-nums">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>

            <PWAInstallButton variant="header" />

            {isStrictAdmin(user) && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  onNavigate('admin');
                }}
                className="lg:hidden min-h-[44px] px-3 rounded-2xl bg-white/15 hover:bg-white/25 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Shield className="w-4 h-4 text-[#FDE68A]" />
                <span>Admin</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                onNavigate('profile');
              }}
              aria-label="Mi perfil"
              className="lg:hidden min-h-[44px] min-w-[44px] rounded-full overflow-hidden border border-white/25 bg-white/15 flex items-center justify-center cursor-pointer"
            >
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 object-cover"
                />
              ) : (
                <span className="text-xs font-bold">{user.name.slice(0, 2).toUpperCase()}</span>
              )}
            </button>
          </div>
        </header>

        {/* Rounded Light Sheet */}
        <main
          className={`flex-1 rounded-t-[28px] lg:rounded-tl-[32px] lg:rounded-tr-none px-4 sm:px-6 lg:px-8 pt-4 pb-24 lg:pb-10 shadow-2xl ${
            festiveMode ? 'bg-[#FCF7F4]' : 'bg-[#F8EFF3]'
          }`}
        >
          <div className="max-w-5xl mx-auto">
            <FestiveGarlandAccent active={festiveMode} />
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Barra inferior"
        className={`lg:hidden fixed bottom-0 left-0 right-0 z-40 backdrop-blur-md border-t px-2 ${
          festiveMode
            ? 'bg-[#FFFDFB]/95 border-[#D97706]/25 shadow-[0_-6px_20px_-6px_rgba(121,5,47,0.12)]'
            : 'bg-white/95 border-[#79052F]/10'
        }`}
      >
        <div className="grid grid-cols-5 items-center h-16 max-w-lg mx-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTabId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  onNavigate(item.id);
                }}
                className="relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer"
              >
                {isActive && (
                  <motion.span
                    layoutId="bottom-tab-indicator"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className={`absolute top-0 w-10 h-1 rounded-b-full ${
                      festiveMode
                        ? 'bg-gradient-to-r from-[#79052F] via-[#B91C1C] to-[#D97706]'
                        : 'bg-[#FF3D81]'
                    }`}
                  />
                )}
                <Icon
                  className={`w-5 h-5 transition-colors ${
                    isActive
                      ? festiveMode
                        ? 'text-[#B91C1C]'
                        : 'text-[#79052F]'
                      : 'text-[#8C6E79]'
                  }`}
                  strokeWidth={isActive ? 2.2 : 1.7}
                />
                <span
                  className={`text-[10px] tracking-tight whitespace-nowrap ${
                    isActive
                      ? 'font-extrabold text-[#79052F]'
                      : 'font-medium text-[#8C6E79]'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
