import React, { useState } from 'react';
import { Download, Smartphone, Sparkles, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { triggerHaptic } from './MotionPrimitives';

export function PWAInstallButton({
  variant = 'header',
}: {
  variant?: 'header' | 'card' | 'banner';
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [dismissedBanner, setDismissedBanner] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem('gusgus_pwa_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });

  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    triggerHaptic(12);
    await install();
  };

  const handleDismissBanner = () => {
    triggerHaptic(8);
    setDismissedBanner(true);
    try {
      window.sessionStorage.setItem('gusgus_pwa_banner_dismissed', '1');
    } catch {
      // Ignorar si sessionStorage no está disponible
    }
  };

  if (isInstallable) {
    if (variant === 'banner') {
      if (dismissedBanner) return null;
      return (
        <div className="relative overflow-hidden rounded-[22px] bg-gradient-to-r from-[#4C021F] via-[#79052F] to-[#991B1B] text-white p-4 sm:p-5 shadow-lg shadow-[#79052F]/20 border border-[#FDE68A]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <button
            type="button"
            onClick={handleDismissBanner}
            aria-label="Cerrar aviso de instalación"
            className="absolute top-2.5 right-2.5 min-h-[36px] min-w-[36px] rounded-xl text-white/75 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-3.5 pr-8 sm:pr-0">
            <div className="h-12 w-12 rounded-2xl bg-white p-1 shadow-md border border-[#FDE68A]/60 shrink-0 overflow-hidden">
              <img
                src="/pwa-192x192.png"
                alt="Icono GusGus"
                className="w-full h-full object-contain rounded-xl"
              />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-white flex items-center gap-1.5">
                <span>Instalar GusGus</span>
                <Sparkles className="w-4 h-4 text-[#FDE68A] shrink-0" />
              </p>
              <p className="text-xs text-[#FDE68A]/95 leading-snug mt-0.5">
                Úsala como app en tu teléfono con inicio instantáneo y pantalla completa.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleInstallClick}
            className="min-h-[44px] px-4 py-2.5 rounded-[14px] bg-white text-[#79052F] hover:bg-[#FCF7F4] text-xs font-extrabold flex items-center justify-center gap-2 shadow-md transition-transform active:scale-[0.98] shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Instalar GusGus</span>
          </button>
        </div>
      );
    }

    if (variant === 'card') {
      return (
        <div className="rounded-[22px] bg-gradient-to-r from-[#4C021F] via-[#79052F] to-[#991B1B] p-4 sm:p-5 text-white shadow-lg shadow-[#79052F]/20 border border-[#FDE68A]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-12 w-12 rounded-2xl bg-white p-1 shadow-md shrink-0 overflow-hidden">
              <img
                src="/pwa-192x192.png"
                alt="GusGus App"
                className="w-full h-full object-contain rounded-xl"
              />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold truncate">Instalar GusGus</p>
              <p className="text-xs text-[#FDE68A]/90 truncate">
                Acceso directo en Android y Chrome en modo app
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleInstallClick}
            className="min-h-[46px] px-5 rounded-[15px] bg-white text-[#79052F] hover:bg-[#FCF7F4] text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Instalar GusGus</span>
          </button>
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={handleInstallClick}
        className="min-h-[44px] px-3 sm:px-3.5 rounded-2xl bg-gradient-to-r from-[#D97706] to-[#B45309] hover:brightness-105 text-white border border-[#FDE68A]/60 text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer shrink-0"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="whitespace-nowrap">Instalar GusGus</span>
      </button>
    );
  }

  if (isIOS) {
    if (variant === 'banner' && dismissedBanner) {
      return null;
    }

    return (
      <>
        {variant === 'banner' ? (
          <div className="relative overflow-hidden rounded-[22px] bg-gradient-to-r from-[#4C021F] via-[#79052F] to-[#991B1B] text-white p-4 shadow-lg border border-[#FDE68A]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleDismissBanner}
              aria-label="Cerrar aviso de instalación"
              className="absolute top-2.5 right-2.5 min-h-[36px] min-w-[36px] rounded-xl text-white/75 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-3 pr-8 sm:pr-0">
              <div className="h-11 w-11 rounded-2xl bg-white p-1 shrink-0 overflow-hidden">
                <img
                  src="/pwa-192x192.png"
                  alt="GusGus"
                  className="w-full h-full object-contain rounded-xl"
                />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-extrabold">Instalar GusGus en tu iPhone</p>
                <p className="text-xs text-[#FDE68A]/90">Agrégala a tu pantalla de inicio en Safari</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="min-h-[44px] px-4 rounded-[14px] bg-white text-[#79052F] text-xs font-extrabold flex items-center justify-center gap-2 shrink-0 cursor-pointer"
            >
              <Smartphone className="w-4 h-4" />
              <span>Instalar GusGus</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className={
              variant === 'card'
                ? 'w-full min-h-[52px] px-5 rounded-[18px] bg-[#F8EFF3] border border-[#79052F]/15 text-[#79052F] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer'
                : 'min-h-[44px] px-3 rounded-2xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer'
            }
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Instalar GusGus</span>
          </button>
        )}

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-[24px] bg-white p-6 shadow-2xl space-y-4 text-[#1E0A12]">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/pwa-192x192.png"
                    alt="GusGus"
                    className="h-9 w-9 rounded-xl object-contain"
                  />
                  <h3 className="text-base font-extrabold">Instalar GusGus</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Cerrar"
                  className="h-9 w-9 rounded-full bg-[#F8EFF3] text-[#79052F] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2 text-xs text-[#5E414C] leading-relaxed list-decimal pl-4">
                <li>
                  Toca el botón <strong>Compartir</strong> en la barra inferior de Safari.
                </li>
                <li>
                  Desliza hacia abajo y elige <strong>Agregar a inicio</strong>.
                </li>
                <li>
                  Confirma tocando <strong>Agregar</strong> para abrir GusGus como aplicación.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-[#79052F] text-white text-xs font-bold cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-5 left-4 z-50 flex items-center gap-2 rounded-xl bg-[#79052F] px-3.5 py-2 text-xs font-bold text-white shadow-lg border border-white/15">
      <WifiOff className="w-3.5 h-3.5 text-[#FFD3E3]" />
      <span>Sin conexión — revisa tu internet antes de operar</span>
    </div>
  );
}
