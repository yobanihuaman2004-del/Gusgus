import React from 'react';
import { motion } from 'motion/react';
import {
  ArrowUpRight,
  BadgeCheck,
  Bot,
  Briefcase,
  CheckCircle2,
  Clock,
  Gift,
  KeyRound,
  PlusCircle,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Ticket,
  XCircle,
} from 'lucide-react';
import { AdminCustody, AppScreen, Deal, UserBalances, UserProfile } from '../types';
import { formatDateTime, formatSoles, getDealStatusLabel, isStrictAdmin } from '../lib/api';
import { SkeletonCard, TactileButton } from './MotionPrimitives';
import { PWAInstallButton } from './PWAComponents';
import { FestiveHollyCorner } from './FestiveDecor';

export function HomeView({
  user,
  balances,
  custodia,
  deals,
  loading,
  festiveMode = true,
  onNavigate,
  onOpenCreateKind,
  onSelectDeal,
}: {
  user: UserProfile;
  balances: UserBalances;
  custodia: AdminCustody | null;
  deals: Deal[];
  loading: boolean;
  festiveMode?: boolean;
  onNavigate: (screen: AppScreen) => void;
  onOpenCreateKind: (kind: 'producto' | 'entrada') => void;
  onSelectDeal: (dealId: string) => void;
}) {
  const recentDeals = deals.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Saludo y estado de cuenta */}
      <div
        className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          festiveMode ? 'border border-[#D97706]/30 shadow-[0_12px_32px_-10px_rgba(121,5,47,0.12)]' : ''
        }`}
      >
        <FestiveHollyCorner active={festiveMode} />
        <div className="relative z-10 flex items-center gap-4">
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.name}
              referrerPolicy="no-referrer"
              className={`h-14 w-14 rounded-2xl object-cover shrink-0 ${
                festiveMode ? 'border-2 border-[#D97706]/45' : 'border border-[#79052F]/15'
              }`}
            />
          ) : (
            <div
              className={`h-14 w-14 rounded-2xl text-white flex items-center justify-center text-lg font-extrabold shrink-0 ${
                festiveMode
                  ? 'bg-gradient-to-br from-[#79052F] via-[#5A0426] to-[#B91C1C]'
                  : 'bg-gradient-to-br from-[#79052F] to-[#5A0426]'
              }`}
            >
              {user.name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p
              className={`text-xs font-semibold flex items-center gap-1.5 ${
                festiveMode ? 'text-[#B91C1C]' : 'text-[#7A5D67]'
              }`}
            >
              {festiveMode && <Sparkles className="w-3.5 h-3.5 text-[#D97706] shrink-0" />}
              <span>{festiveMode ? 'Edición Navidad · Compra y vende seguro' : 'Hola de nuevo'}</span>
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#1E0A12] truncate">
              {user.name}
            </h2>
            <div className="mt-1 flex items-center gap-1.5 text-xs">
              <BadgeCheck
                className={`w-4 h-4 ${user.verified ? 'text-[#79052F]' : 'text-[#9E7E89]'}`}
              />
              <span className={user.verified ? 'font-semibold text-[#79052F]' : 'text-[#7A5D67]'}>
                {user.verified ? 'Vendedor verificado' : 'Identidad sin verificar'}
              </span>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-xs text-[#6B4E58] pr-4 sm:pr-8">
          <ShieldCheck className={`w-4 h-4 shrink-0 ${festiveMode ? 'text-[#B91C1C]' : 'text-[#79052F]'}`} />
          <span>
            {festiveMode ? 'Custodia protegida en Soles (S/)' : 'Pagos protegidos en Soles (S/)'}
          </span>
        </div>
      </div>

      {/* Opción estética de instalación PWA cuando Chrome permite instalar */}
      <PWAInstallButton variant="banner" />

      {/* Tarjetas de saldo */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div
          className={`relative overflow-hidden bg-white rounded-[22px] p-5 shadow-[0_6px_24px_-6px_rgba(90,4,38,0.08)] ${
            festiveMode ? 'border border-[#79052F]/15 border-t-[3px] border-t-[#79052F]' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#7A5D67]">Saldo en garantía (protegido)</p>
            {festiveMode ? (
              <Gift className="w-4 h-4 text-[#B91C1C] shrink-0" />
            ) : (
              <Snowflake className="w-3.5 h-3.5 text-[#79052F]/45" />
            )}
          </div>
          <p className="mt-2 text-3xl font-extrabold text-[#79052F] tabular-nums">
            {formatSoles(balances.enGarantia)}
          </p>
          <p className="mt-1.5 text-xs text-[#6B4E58]">
            Dinero confirmado por el administrador (vuelve a S/ 0.00 al desembolsar)
          </p>
        </div>

        <div
          className={`relative overflow-hidden bg-white rounded-[22px] p-5 shadow-[0_6px_24px_-6px_rgba(90,4,38,0.08)] ${
            festiveMode ? 'border border-[#D97706]/25 border-t-[3px] border-t-[#B91C1C]' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#7A5D67]">Desembolsado (cobrado)</p>
            {festiveMode ? (
              <Sparkles className="w-4 h-4 text-[#D97706] shrink-0" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-[#D97706]/75" />
            )}
          </div>
          <p className="mt-2 text-3xl font-extrabold tabular-nums text-[#1E0A12]">
            {formatSoles(balances.cobrado)}
          </p>
          <p className="mt-1.5 text-xs text-[#6B4E58]">
            Total transferido al finalizar tus ventas completadas
          </p>
        </div>
      </div>

      {/* Tarjeta Custodia GusGus (solo Admin) */}
      {isStrictAdmin(user) && custodia && (
        <div
          className={`relative overflow-hidden rounded-[24px] p-5 sm:p-6 text-white shadow-xl shadow-[#79052F]/20 ${
            festiveMode
              ? 'bg-gradient-to-br from-[#4C021F] via-[#79052F] to-[#991B1B] border border-[#FDE68A]/40'
              : 'bg-gradient-to-br from-[#79052F] to-[#5A0426]'
          }`}
        >
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-3">
              {festiveMode && (
                <div className="h-10 w-10 rounded-2xl bg-white/15 border border-[#FDE68A]/40 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5 text-[#FDE68A]" />
                </div>
              )}
              <div>
                <p
                  className={`text-xs font-semibold flex items-center gap-1.5 ${
                    festiveMode ? 'text-[#FDE68A]' : 'text-[#FFD3E3]'
                  }`}
                >
                  <span>Panel exclusivo del administrador · NORT II</span>
                </p>
                <h3 className="text-lg font-extrabold">Custodia GusGus</h3>
              </div>
            </div>
            <TactileButton
              variant="secondary"
              onClick={() => onNavigate('admin')}
              className="min-h-[42px] px-4 py-2 text-xs"
            >
              <span>Abrir panel</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </TactileButton>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-white/15">
            <div>
              <p className="text-xs text-[#FFD3E3]">Dinero en custodia</p>
              <p className="text-2xl font-extrabold tabular-nums mt-0.5">
                {formatSoles(custodia.enCustodia)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#FFD3E3]">Comisiones ganadas</p>
              <p className="text-2xl font-extrabold tabular-nums mt-0.5">
                {formatSoles(custodia.comisionesGanadas)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#FFD3E3]">Total desembolsado</p>
              <p className="text-2xl font-extrabold tabular-nums mt-0.5">
                {formatSoles(custodia.totalDesembolsado)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Dos botones principales */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <TactileButton
          neonGlow
          onClick={() => onOpenCreateKind('producto')}
          className={`min-h-[64px] text-base justify-between px-6 rounded-[22px] ${
            festiveMode ? 'border border-[#FDE68A]/45' : ''
          }`}
        >
          <span className="flex items-center gap-3">
            <PlusCircle className="w-5 h-5" />
            <span>Crear trato (Compro o Vendo)</span>
          </span>
          <ArrowUpRight className="w-4 h-4 opacity-85" />
        </TactileButton>

        <TactileButton
          variant="outline"
          onClick={() => onNavigate('code-lookup')}
          className={`min-h-[64px] text-base justify-between px-6 rounded-[22px] shadow-[0_6px_20px_-6px_rgba(90,4,38,0.08)] ${
            festiveMode ? 'border-[#D97706]/35' : ''
          }`}
        >
          <span className="flex items-center gap-3">
            <KeyRound className={`w-5 h-5 ${festiveMode ? 'text-[#B91C1C]' : 'text-[#79052F]'}`} />
            <span>Tengo un código GG</span>
          </span>
          <ArrowUpRight className="w-4 h-4 text-[#79052F]" />
        </TactileButton>
      </div>

      {/* Accesos rápidos */}
      <div className="grid grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onOpenCreateKind('entrada')}
          className={`relative overflow-hidden bg-white rounded-[20px] p-4 shadow-[0_4px_18px_-6px_rgba(90,4,38,0.07)] hover:bg-[#FDF7FA] transition-colors text-left min-h-[90px] flex flex-col justify-between cursor-pointer ${
            festiveMode ? 'border border-[#D97706]/25' : ''
          }`}
        >
          <div className="h-9 w-9 rounded-xl bg-[#FDF2F4] flex items-center justify-center">
            <Ticket className="w-5 h-5 text-[#B91C1C]" strokeWidth={1.9} />
          </div>
          <span className="text-xs sm:text-sm font-bold text-[#1E0A12] mt-2">Entradas</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('deals')}
          className={`relative overflow-hidden bg-white rounded-[20px] p-4 shadow-[0_4px_18px_-6px_rgba(90,4,38,0.07)] hover:bg-[#FDF7FA] transition-colors text-left min-h-[90px] flex flex-col justify-between cursor-pointer ${
            festiveMode ? 'border border-[#79052F]/20' : ''
          }`}
        >
          <div className="h-9 w-9 rounded-xl bg-[#F8EFF3] flex items-center justify-center">
            <Briefcase className="w-5 h-5 text-[#79052F]" strokeWidth={1.9} />
          </div>
          <span className="text-xs sm:text-sm font-bold text-[#1E0A12] mt-2">Mis tratos</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('guss-chat')}
          className={`relative overflow-hidden bg-white rounded-[20px] p-4 shadow-[0_4px_18px_-6px_rgba(90,4,38,0.07)] hover:bg-[#FDF7FA] transition-colors text-left min-h-[90px] flex flex-col justify-between cursor-pointer ${
            festiveMode ? 'border border-[#D97706]/25' : ''
          }`}
        >
          <div className="h-9 w-9 rounded-xl bg-[#FFFBEB] flex items-center justify-center">
            <Bot className="w-5 h-5 text-[#D97706]" strokeWidth={1.9} />
          </div>
          <span className="text-xs sm:text-sm font-bold text-[#1E0A12] mt-2">Chat GUSS</span>
        </button>
      </div>

      {/* Tratos recientes */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-[#1E0A12]">Tratos recientes</h3>
          {deals.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('deals')}
              className="min-h-[44px] px-2 text-xs font-semibold text-[#79052F] hover:text-[#FF3D81] cursor-pointer"
            >
              Ver todos
            </button>
          )}
        </div>

        {loading ? (
          <div className="space-y-3">
            <SkeletonCard rows={2} />
            <SkeletonCard rows={2} />
          </div>
        ) : recentDeals.length === 0 ? (
          <div className="bg-white rounded-[24px] p-6 shadow-[0_6px_24px_-6px_rgba(90,4,38,0.08)] flex flex-col sm:flex-row items-center gap-5">
            <img
              src="/src/assets/images/empty_deals_1796417416994.jpg"
              alt="Sin tratos registrados"
              referrerPolicy="no-referrer"
              className="w-28 h-28 rounded-2xl object-cover shrink-0"
            />
            <div className="text-center sm:text-left">
              <h4 className="text-base font-bold text-[#1E0A12]">Aún no tienes tratos</h4>
              <p className="mt-1 text-sm text-[#6B4E58] max-w-md">
                Cuando acuerdes una compra o venta por fuera, crea tu primer trato o ingresa el
                código GG-XXXXXXXX de tu vendedor.
              </p>
            </div>
          </div>
        ) : (
          <motion.div
            initial="hidden"
            animate="show"
            variants={{
              hidden: {},
              show: { transition: { staggerChildren: 0.04 } },
            }}
            className="space-y-2.5"
          >
            {recentDeals.map((deal) => {
              const isCompleted = deal.status === 'completado';
              const isStopped = ['cancelado', 'expirado', 'devuelto'].includes(deal.status);
              return (
                <motion.button
                  key={deal.id}
                  type="button"
                  variants={{
                    hidden: { opacity: 0, y: 10 },
                    show: { opacity: 1, y: 0 },
                  }}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => onSelectDeal(deal.id)}
                  className={`w-full bg-white rounded-[20px] p-4 shadow-[0_4px_18px_-6px_rgba(90,4,38,0.07)] hover:bg-[#FDF9FB] transition-colors flex items-center justify-between gap-3 text-left cursor-pointer ${
                    festiveMode ? 'border border-[#D97706]/20' : ''
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 ${
                        isCompleted
                          ? 'bg-[#ECFDF5] text-[#059669]'
                          : isStopped
                            ? 'bg-[#FEF2F2] text-[#DC2626]'
                            : 'bg-[#FFF7ED] text-[#EA580C]'
                      }`}
                    >
                      {isCompleted ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : isStopped ? (
                        <XCircle className="w-5 h-5" />
                      ) : (
                        <Clock className="w-5 h-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#1E0A12] truncate">{deal.title}</p>
                      <p className="text-xs text-[#6B4E58] truncate">
                        <span className="font-mono-tabular font-semibold text-[#79052F]">
                          {deal.code}
                        </span>
                        {' · '}
                        {deal.role === 'vendedor' ? 'Venta' : 'Compra'}
                        {' · '}
                        {formatDateTime(deal.updatedAt)}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-extrabold text-[#1E0A12] tabular-nums">
                      {isCompleted
                        ? formatSoles(0)
                        : formatSoles(deal.confirmedDepositAmount ?? deal.amount)}
                    </p>
                    <p
                      className={`text-[11px] font-semibold ${
                        isCompleted ? 'text-[#059669]' : 'text-[#7A5D67]'
                      }`}
                    >
                      {getDealStatusLabel(deal.status)}
                    </p>
                  </div>
                </motion.button>
              );
            })}
          </motion.div>
        )}
      </section>
    </div>
  );
}
