import React from 'react';
import { Bell, CheckCheck, ChevronRight, ShieldAlert, Sparkles, UserCheck } from 'lucide-react';
import { AppNotification } from '../types';
import { formatDateTime } from '../lib/api';
import { TactileButton } from './MotionPrimitives';
import { FestivePanelBanner } from './FestiveDecor';

export function NotificationsView({
  notifications,
  unreadCount,
  festiveMode = true,
  onMarkAllRead,
  onSelectNotification,
}: {
  notifications: AppNotification[];
  unreadCount: number;
  festiveMode?: boolean;
  onMarkAllRead: () => void;
  onSelectNotification: (n: AppNotification) => void;
}) {
  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <FestivePanelBanner
        active={festiveMode}
        icon="bell"
        title="Centro de notificaciones"
        subtitle="Avisos de tus tratos protegidos, cuentas y alertas de seguridad"
      />

      <div
        className={`bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4 ${
          festiveMode ? 'border border-[#D97706]/25' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-[#1E0A12]">
              Notificaciones recientes
            </h2>
            <p className="text-xs text-[#6B4E58]">
              {unreadCount > 0
                ? `${unreadCount} sin leer`
                : 'Todas tus notificaciones están al día'}
            </p>
          </div>
          {unreadCount > 0 && (
            <TactileButton
              variant="secondary"
              onClick={onMarkAllRead}
              className="min-h-[42px] py-2 text-xs"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Marcar todas como leídas</span>
            </TactileButton>
          )}
        </div>

        {notifications.length === 0 ? (
          <div className="py-10 text-center space-y-2.5">
            <div className="h-12 w-12 rounded-2xl bg-[#FCF7F4] border border-[#79052F]/12 text-[#79052F] flex items-center justify-center mx-auto">
              <Bell className="w-5 h-5" />
            </div>
            <p className="text-sm font-bold text-[#1E0A12]">No tienes notificaciones todavía</p>
            <p className="text-xs text-[#6B4E58] max-w-sm mx-auto">
              Aquí verás actualizaciones instantáneas cuando acepten tus tratos, confirmen pagos o
              envíen pedidos.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {notifications.map((n) => {
              const Icon =
                n.kind === 'seguridad'
                  ? ShieldAlert
                  : n.kind === 'cuenta'
                    ? UserCheck
                    : Sparkles;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onSelectNotification(n)}
                  className={`w-full rounded-[18px] p-4 flex items-start justify-between gap-3 text-left transition-colors cursor-pointer ${
                    n.isRead
                      ? 'bg-[#FCF7F4] hover:bg-[#F8EFF3]'
                      : 'bg-white border border-[#B91C1C]/30 shadow-sm hover:bg-[#FFF9F9]'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                        n.kind === 'seguridad'
                          ? 'bg-[#FEF2F2] text-[#B91C1C]'
                          : 'bg-[#F8EFF3] text-[#79052F]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {!n.isRead && (
                          <span className="h-2 w-2 rounded-full bg-[#B91C1C] shrink-0" />
                        )}
                        <p className="text-xs sm:text-sm font-extrabold text-[#1E0A12] truncate">
                          {n.title}
                        </p>
                      </div>
                      <p className="text-xs text-[#5E414C] mt-0.5 leading-relaxed">{n.body}</p>
                      <p className="text-[11px] text-[#8C6E79] mt-1">
                        {formatDateTime(n.createdAt)}
                      </p>
                    </div>
                  </div>
                  {n.dealId && (
                    <ChevronRight className="w-4 h-4 text-[#79052F] shrink-0 mt-1" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
