import React, { useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, Clock, Package, Ticket, XCircle } from 'lucide-react';
import { Deal } from '../types';
import { formatDateTime, formatSoles, getDealStatusLabel } from '../lib/api';
import { SkeletonCard } from './MotionPrimitives';
import {
  FestivePanelBanner,
} from './FestiveDecor';

const STEPS_ORDER = [
  'pendiente_pago',
  'comprobante_enviado',
  'pago_verificado',
  'enviado',
  'recibido',
  'completado',
];

function getProgressPercent(status: string): number {
  if (status === 'disponible') return 8;
  const idx = STEPS_ORDER.indexOf(status);
  if (idx === -1) return 100;
  return Math.round(((idx + 1) / STEPS_ORDER.length) * 100);
}

export function DealsListView({
  deals,
  loading,
  festiveMode = true,
  onSelectDeal,
}: {
  deals: Deal[];
  loading: boolean;
  festiveMode?: boolean;
  onSelectDeal: (dealId: string) => void;
}) {
  const [tab, setTab] = useState<'todos' | 'compras' | 'ventas'>('todos');

  const filtered = deals.filter((d) => {
    if (tab === 'compras') return d.role === 'comprador';
    if (tab === 'ventas') return d.role === 'vendedor';
    return true;
  });

  return (
    <div className="space-y-5">
      <FestivePanelBanner
        active={festiveMode}
        title="Tus tratos protegidos"
        subtitle="Cada compra y venta con custodia segura y pruebas reales"
        icon="gift"
      />

      {/* Pestañas */}
      <div
        className={`bg-white rounded-[20px] p-1.5 shadow-[0_4px_18px_-6px_rgba(90,4,38,0.08)] grid grid-cols-3 gap-1.5 ${
          festiveMode ? 'border border-[#D97706]/25' : ''
        }`}
      >
        {(
          [
            { id: 'todos', label: 'Todos' },
            { id: 'compras', label: 'Compras' },
            { id: 'ventas', label: 'Ventas' },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[44px] rounded-[14px] text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                active
                  ? festiveMode
                    ? 'bg-gradient-to-r from-[#79052F] via-[#79052F] to-[#B91C1C] text-white border border-[#FDE68A]/35'
                    : 'bg-gradient-to-r from-[#79052F] to-[#5A0426] text-white'
                  : 'text-[#6B4E58] hover:bg-[#F8EFF3]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-3">
          <SkeletonCard rows={3} />
          <SkeletonCard rows={3} />
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-[24px] p-8 text-center shadow-[0_6px_24px_-6px_rgba(90,4,38,0.08)] space-y-3">
          <img
            src="/src/assets/images/empty_deals_1796417416994.jpg"
            alt="Sin tratos en esta vista"
            referrerPolicy="no-referrer"
            className="w-32 h-32 mx-auto rounded-2xl object-cover"
          />
          <h3 className="text-base font-extrabold text-[#1E0A12]">No hay tratos en esta pestaña</h3>
          <p className="text-sm text-[#6B4E58] max-w-sm mx-auto">
            Tus compras y ventas protegidas aparecerán aquí con su línea de tiempo y pruebas
            fotográficas.
          </p>
        </div>
      ) : (
        <motion.div
          initial="hidden"
          animate="show"
          variants={{
            hidden: {},
            show: { transition: { staggerChildren: 0.04 } },
          }}
          className="space-y-3"
        >
          {filtered.map((deal) => {
            const isCompleted = deal.status === 'completado';
            const isStopped = ['cancelado', 'expirado', 'devuelto'].includes(deal.status);
            const pct = getProgressPercent(deal.status);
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
                className={`relative overflow-hidden w-full bg-white rounded-[22px] p-5 shadow-[0_6px_22px_-6px_rgba(90,4,38,0.08)] hover:bg-[#FDF9FB] transition-colors text-left space-y-3 cursor-pointer ${
                  festiveMode ? 'border border-[#D97706]/25' : ''
                }`}
              >
                <div className="relative z-10 flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {deal.photos[0] ? (
                      <img
                        src={deal.photos[0]}
                        alt={deal.title}
                        referrerPolicy="no-referrer"
                        className={`h-12 w-12 rounded-2xl object-cover shrink-0 bg-[#F8EFF3] ${
                          festiveMode ? 'ring-2 ring-[#D97706]/30' : ''
                        }`}
                      />
                    ) : (
                      <div className="h-12 w-12 rounded-2xl bg-[#F8EFF3] text-[#79052F] flex items-center justify-center shrink-0">
                        {deal.kind === 'entrada' ? (
                          <Ticket className="w-5 h-5" />
                        ) : (
                          <Package className="w-5 h-5" />
                        )}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-mono-tabular font-bold text-[#79052F]">
                        {deal.code} · {deal.role === 'vendedor' ? 'Venta' : 'Compra'} ·{' '}
                        {deal.kind === 'entrada' ? 'Entrada' : 'Producto'}
                      </p>
                      <h3 className="text-base font-extrabold text-[#1E0A12] truncate">
                        {deal.title}
                      </h3>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-base font-extrabold text-[#1E0A12] tabular-nums">
                      {isCompleted
                        ? formatSoles(0)
                        : formatSoles(deal.confirmedDepositAmount ?? deal.amount)}
                    </p>
                    <p className="text-[11px] text-[#7A5D67]">{formatDateTime(deal.updatedAt)}</p>
                  </div>
                </div>

                {/* Barra de progreso en línea de tiempo */}
                <div className="relative z-10 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={`inline-flex items-center gap-1.5 font-semibold ${
                        isCompleted ? 'text-[#059669]' : 'text-[#4E333D]'
                      }`}
                    >
                      {isCompleted ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#059669]" />
                      ) : isStopped ? (
                        <XCircle className="w-3.5 h-3.5 text-[#DC2626]" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-[#D97706]" />
                      )}
                      {getDealStatusLabel(deal.status)}
                    </span>
                    <span className="text-[11px] font-medium text-[#7A5D67] tabular-nums">
                      {isCompleted
                        ? 'En garantía: S/ 0.00'
                        : ['pago_verificado', 'enviado', 'recibido', 'en_disputa'].includes(
                              deal.status
                            )
                          ? `Llegó: ${formatSoles(deal.confirmedDepositAmount ?? deal.buyerTotal)}`
                          : `${pct}%`}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#F8EFF3] overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full transition-all ${
                        isCompleted
                          ? 'bg-[#059669]'
                          : isStopped
                            ? 'bg-[#DC2626]'
                            : festiveMode
                              ? 'bg-gradient-to-r from-[#79052F] via-[#B91C1C] to-[#D97706]'
                              : 'bg-gradient-to-r from-[#79052F] to-[#FF3D81]'
                      }`}
                    />
                  </div>
                </div>
              </motion.button>
            );
          })}
        </motion.div>
      )}
    </div>
  );
}
