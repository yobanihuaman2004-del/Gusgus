import React, { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  FileBarChart2,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { UserBalances, WalletMovement } from '../types';
import { apiRequest, formatDateTime, formatSoles } from '../lib/api';
import { SkeletonCard, TactileButton } from './MotionPrimitives';
import {
  FestiveHollyCorner,
  FestivePanelBanner,
} from './FestiveDecor';

const TYPE_LABELS: Record<WalletMovement['tipo'], string> = {
  garantia_comprador: 'Garantía comprador',
  garantia_vendedor: 'Garantía vendedor',
  cobrado_vendedor: 'Desembolso cobrado',
  comision: 'Comisión GusGus',
  devolucion: 'Devolución aprobada',
};

export function MovementsView({
  movements,
  balances,
  loading,
  festiveMode = true,
}: {
  movements: WalletMovement[];
  balances: UserBalances;
  loading: boolean;
  festiveMode?: boolean;
}) {
  const [salesReport, setSalesReport] = useState<any>(null);
  const [summaryText, setSummaryText] = useState('');
  const [loadingBriefing, setLoadingBriefing] = useState(false);
  const [briefingError, setBriefingError] = useState('');

  useEffect(() => {
    apiRequest('/api/reports/my-sales')
      .then((res) => setSalesReport(res))
      .catch(() => {});
  }, [movements.length]);

  const handleGenerateSummary = async () => {
    setBriefingError('');
    setLoadingBriefing(true);
    try {
      const res = await apiRequest<{ reportText: string }>('/api/reports/my-summary', {
        method: 'POST',
      });
      setSummaryText(res.reportText);
    } catch (err: any) {
      setBriefingError(err.message || 'No se pudo generar el resumen con GUSS.');
    } finally {
      setLoadingBriefing(false);
    }
  };

  const handleDownloadCsv = () => {
    const rows = salesReport?.sales || [];
    const lines = [
      ['Codigo', 'Titulo', 'Tipo', 'Monto_Soles', 'Comision_Soles', 'Neto_Vendedor', 'Estado', 'Fecha'].join(','),
      ...rows.map((s: any) =>
        [
          s.code,
          `"${String(s.title || '').replace(/"/g, '""')}"`,
          s.kind,
          Number(s.amount || 0).toFixed(2),
          Number(s.sellerFee || 0).toFixed(2),
          Number(s.sellerNet || 0).toFixed(2),
          s.status,
          s.createdAt,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mis-ventas-gusgus.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <FestivePanelBanner
        active={festiveMode}
        icon="bell"
        title="Saldo protegido y movimientos"
        subtitle="Resumen de garantías, giros protegidos y desembolsos en Soles"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div
          className={`relative overflow-hidden bg-white rounded-[22px] p-5 shadow-[0_6px_24px_-6px_rgba(90,4,38,0.08)] ${
            festiveMode ? 'border border-[#D97706]/25 border-t-[3px] border-t-[#79052F]' : ''
          }`}
        >
          <FestiveHollyCorner active={festiveMode} />
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#7A5D67]">Dinero retenido en garantía</p>
          </div>
          <p className="mt-1.5 text-3xl font-extrabold text-[#79052F] tabular-nums">
            {formatSoles(balances.enGarantia)}
          </p>
          <p className="mt-1 text-[11px] text-[#6B4E58]">
            Vuelve a S/ 0.00 cuando el administrador desembolsa el trato
          </p>
        </div>
        <div
          className={`relative overflow-hidden bg-white rounded-[22px] p-5 shadow-[0_6px_24px_-6px_rgba(90,4,38,0.08)] ${
            festiveMode ? 'border border-[#D97706]/25 border-t-[3px] border-t-[#B91C1C]' : ''
          }`}
        >
          <FestiveHollyCorner active={festiveMode} />
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#7A5D67]">Total desembolsado</p>
          </div>
          <p className="mt-1.5 text-3xl font-extrabold text-[#1E0A12] tabular-nums">
            {formatSoles(balances.cobrado)}
          </p>
          <p className="mt-1 text-[11px] text-[#6B4E58]">
            Historial acumulado transferido a tu cuenta
          </p>
        </div>
      </div>

      {/* Reporte personal de ventas con GUSS */}
      <section
        className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4 ${
          festiveMode ? 'border border-[#D97706]/25' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 ${
                festiveMode
                  ? 'bg-[#FCF7F4] border border-[#D97706]/25 text-[#B91C1C]'
                  : 'bg-[#F8EFF3] text-[#79052F]'
              }`}
            >
              <FileBarChart2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#1E0A12]">
                Reporte de tus ventas · GUSS
              </h2>
              <p className="text-xs text-[#6B4E58]">
                Resumen automático de tus ventas, comisiones y giros protegidos
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <TactileButton
              variant="secondary"
              onClick={handleDownloadCsv}
              className="min-h-[42px] py-2 text-xs"
            >
              <Download className="w-4 h-4" />
              <span>Exportar CSV</span>
            </TactileButton>
            <TactileButton
              neonGlow
              onClick={handleGenerateSummary}
              disabled={loadingBriefing}
              className="min-h-[42px] py-2 text-xs"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{loadingBriefing ? 'Generando...' : 'Resumen con GUSS'}</span>
            </TactileButton>
          </div>
        </div>

        {salesReport?.summary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-[#F8EFF3] rounded-[16px] p-3.5">
              <p className="text-[#7A5D67]">Ventas totales</p>
              <p className="text-xl font-extrabold text-[#1E0A12] tabular-nums mt-0.5">
                {salesReport.summary.totalVentas}
              </p>
            </div>
            <div className="bg-[#F8EFF3] rounded-[16px] p-3.5">
              <p className="text-[#7A5D67]">Completadas</p>
              <p className="text-xl font-extrabold text-[#059669] tabular-nums mt-0.5">
                {salesReport.summary.completadas}
              </p>
            </div>
            <div className="bg-[#F8EFF3] rounded-[16px] p-3.5">
              <p className="text-[#7A5D67]">Por enviar</p>
              <p className="text-xl font-extrabold text-[#D97706] tabular-nums mt-0.5">
                {salesReport.summary.pendientesEnvio}
              </p>
            </div>
            <div className="bg-[#F8EFF3] rounded-[16px] p-3.5">
              <p className="text-[#7A5D67]">Neto cobrado</p>
              <p className="text-xl font-extrabold text-[#79052F] tabular-nums mt-0.5">
                {formatSoles(salesReport.summary.netoCobrado)}
              </p>
            </div>
          </div>
        )}

        {briefingError && (
          <div className="rounded-[14px] bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs text-[#991B1B]">
            {briefingError}
          </div>
        )}

        {summaryText && (
          <div className="rounded-[18px] bg-[#F8EFF3] p-4 text-xs sm:text-sm text-[#1E0A12] leading-relaxed whitespace-pre-wrap">
            {summaryText}
          </div>
        )}
      </section>

      <section
        className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4 ${
          festiveMode ? 'border border-[#D97706]/25' : ''
        }`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {festiveMode && <Sparkles className="w-4 h-4 text-[#D97706] shrink-0" />}
            <h2 className="text-base font-extrabold text-[#1E0A12]">
              Historial verificable de movimientos
            </h2>
          </div>
          <span className="text-xs text-[#7A5D67]">Calculado en servidor</span>
        </div>

        {loading ? (
          <SkeletonCard rows={4} />
        ) : movements.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Lock className="w-8 h-8 text-[#79052F]/40 mx-auto" />
            <p className="text-sm font-bold text-[#1E0A12]">Sin movimientos registrados</p>
            <p className="text-xs text-[#6B4E58]">
              Los movimientos se registran cuando el administrador verifica un pago o realiza un
              desembolso.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#F4E6EC]">
            {movements.map((m) => {
              const isPositive = m.monto >= 0;
              return (
                <div key={m.id} className="py-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 ${
                        m.tipo === 'devolucion'
                          ? 'bg-[#FFF7ED] text-[#EA580C]'
                          : isPositive
                            ? 'bg-[#ECFDF5] text-[#059669]'
                            : 'bg-[#F8EFF3] text-[#79052F]'
                      }`}
                    >
                      {m.tipo === 'devolucion' ? (
                        <RotateCcw className="w-4 h-4" />
                      ) : isPositive ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#1E0A12] truncate">
                        {TYPE_LABELS[m.tipo] || m.tipo}
                      </p>
                      <p className="text-xs text-[#6B4E58] truncate">
                        <span className="font-mono-tabular font-semibold text-[#79052F]">
                          {m.code}
                        </span>
                        {' · '}
                        {m.title}
                        {m.operacion ? ` · Op: ${m.operacion}` : ''}
                      </p>
                      <p className="text-[11px] text-[#8C6E79]">{formatDateTime(m.created_at)}</p>
                    </div>
                  </div>
                  <p
                    className={`text-sm font-extrabold tabular-nums shrink-0 ${
                      isPositive ? 'text-[#059669]' : 'text-[#79052F]'
                    }`}
                  >
                    {isPositive ? '+' : ''}
                    {formatSoles(m.monto)}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
