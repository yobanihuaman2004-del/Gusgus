import React, { useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileSearch,
  Flag,
  ImagePlus,
  Landmark,
  Lock,
  MapPin,
  Package,
  RefreshCw,
  ScanSearch,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Ticket,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { AiVerdict, Deal, ShipmentState, UserProfile } from '../types';
import {
  apiRequest,
  fileToCompressedDataUrl,
  formatDateTime,
  formatSoles,
  getDealStatusLabel,
  isStrictAdmin,
} from '../lib/api';
import { ActionSuccessOverlay, TactileButton } from './MotionPrimitives';
import {
  FestiveHollyCorner,
  FestivePanelBanner,
} from './FestiveDecor';

const FLOW_STEPS = [
  { key: 'pendiente_pago', label: 'Aceptado' },
  { key: 'comprobante_enviado', label: 'Comprobante' },
  { key: 'pago_verificado', label: 'En garantía' },
  { key: 'enviado', label: 'Enviado' },
  { key: 'recibido', label: 'Recibido' },
  { key: 'completado', label: 'Desembolsado' },
];

export function DealDetailView({
  deal,
  user,
  festiveMode = true,
  onUpdated,
  onGoToPayment,
}: {
  deal: Deal;
  user: UserProfile;
  festiveMode?: boolean;
  onUpdated: (deal: Deal) => void;
  onGoToPayment: () => void;
}) {
  const [shippingProof, setShippingProof] = useState<string | null>(null);
  const [carrier, setCarrier] = useState('');
  const [tracking, setTracking] = useState('');
  const [shippingNote, setShippingNote] = useState('');

  const [receivePhotos, setReceivePhotos] = useState<string[]>([]);

  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeNote, setDisputeNote] = useState('');
  const [disputePhotos, setDisputePhotos] = useState<string[]>([]);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');

  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [aiBusy, setAiBusy] = useState<'product' | 'shipping' | 'carrier' | null>(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [overlayTitle, setOverlayTitle] = useState<string | null>(null);

  const isSeller = deal.seller?.id === user.id;
  const isBuyer = deal.buyer?.id === user.id;

  const triggerSuccess = (title: string, updated: Deal) => {
    setOverlayTitle(title);
    setTimeout(() => {
      setOverlayTitle(null);
      onUpdated(updated);
    }, 950);
  };

  const handleShip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shippingProof) {
      setError('Debes subir la foto obligatoria del recibo o entrega.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ deal: Deal }>(`/api/deals/${deal.id}/ship`, {
        method: 'POST',
        body: { proofDataUrl: shippingProof, carrier, tracking, nota: shippingNote },
      });
      setShippingProof(null);
      setCarrier('');
      setTracking('');
      setShippingNote('');
      triggerSuccess(
        deal.kind === 'entrada' ? 'Entrada entregada' : 'Envío registrado',
        res.deal
      );
    } catch (err: any) {
      setError(err.message || 'No se pudo registrar el envío.');
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyzeProduct = async () => {
    setError('');
    setInfo('');
    setAiBusy('product');
    try {
      const res = await apiRequest<{ deal: Deal }>(`/api/deals/${deal.id}/analyze-product`, {
        method: 'POST',
      });
      onUpdated(res.deal);
      setInfo('Revisión visual del producto actualizada.');
    } catch (err: any) {
      setError(err.message || 'No se pudo ejecutar la revisión visual del producto.');
    } finally {
      setAiBusy(null);
    }
  };

  const handleAnalyzeShipping = async () => {
    setError('');
    setInfo('');
    setAiBusy('shipping');
    try {
      const res = await apiRequest<{ deal: Deal }>(`/api/deals/${deal.id}/analyze-shipping`, {
        method: 'POST',
      });
      onUpdated(res.deal);
      setInfo('Análisis OCR del documento de envío actualizado.');
    } catch (err: any) {
      setError(err.message || 'No se pudo analizar el comprobante de envío.');
    } finally {
      setAiBusy(null);
    }
  };

  const handleCheckCarrier = async () => {
    setError('');
    setInfo('');
    setAiBusy('carrier');
    try {
      const res = await apiRequest<{ deal: Deal; carrierResult?: { detail?: string } }>(
        `/api/deals/${deal.id}/check-carrier`,
        { method: 'POST' }
      );
      onUpdated(res.deal);
      setInfo(res.carrierResult?.detail || 'Estado del transportista actualizado.');
    } catch (err: any) {
      setError(err.message || 'No se pudo consultar al transportista.');
    } finally {
      setAiBusy(null);
    }
  };

  const handleReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (receivePhotos.length < 1) {
      setError('Sube al menos 1 foto obligatoria para confirmar.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ deal: Deal }>(`/api/deals/${deal.id}/receive`, {
        method: 'POST',
        body: { photosDataUrls: receivePhotos },
      });
      setReceivePhotos([]);
      triggerSuccess(
        deal.kind === 'entrada' ? 'Entrada confirmada' : 'Recepción confirmada',
        res.deal
      );
    } catch (err: any) {
      setError(err.message || 'No se pudo confirmar la recepción.');
    } finally {
      setLoading(false);
    }
  };

  const handleDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ deal: Deal }>(`/api/deals/${deal.id}/dispute`, {
        method: 'POST',
        body: { nota: disputeNote, photosDataUrls: disputePhotos },
      });
      setDisputeOpen(false);
      setDisputeNote('');
      setDisputePhotos([]);
      triggerSuccess('Disputa abierta', res.deal);
    } catch (err: any) {
      setError(err.message || 'No se pudo abrir la disputa.');
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ deal: Deal }>(`/api/deals/${deal.id}/cancel`, {
        method: 'POST',
      });
      triggerSuccess('Trato cancelado', res.deal);
    } catch (err: any) {
      setError(err.message || 'No se pudo cancelar.');
    } finally {
      setLoading(false);
    }
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest(`/api/deals/${deal.id}/report`, {
        method: 'POST',
        body: { reason: reportReason },
      });
      setInfo('Reporte enviado al administrador.');
      setReportReason('');
      setReportOpen(false);
    } catch (err: any) {
      setError(err.message || 'No se pudo reportar.');
    }
  };

  const shareUrl = `${window.location.origin}/?codigo=${encodeURIComponent(deal.code)}`;

  const handleShare = async () => {
    const text = `Trato GusGus ${deal.code}: ${deal.title} (${formatSoles(deal.amount)})\n${shareUrl}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `GusGus ${deal.code}`, text, url: shareUrl });
        return;
      } catch {
        // Fallback
      }
    }
    await navigator.clipboard.writeText(text);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const currentStepIdx = FLOW_STEPS.findIndex((s) => s.key === deal.status);

  return (
    <div className="space-y-5">
      <ActionSuccessOverlay
        visible={Boolean(overlayTitle)}
        title={overlayTitle || ''}
        subtitle="Línea de tiempo y pruebas actualizadas"
      />

      {/* Lightbox para fotos */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Cerrar imagen"
            className="absolute top-4 right-4 h-11 w-11 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Evidencia del trato"
            referrerPolicy="no-referrer"
            className="max-h-[88vh] max-w-full rounded-2xl object-contain"
          />
        </div>
      )}

      <FestivePanelBanner
        active={festiveMode}
        title={`Panel del trato ${deal.code}`}
        subtitle={`${deal.title} · Protegido por GusGus`}
        icon={deal.kind === 'entrada' ? 'bell' : 'gift'}
      />

      {/* Encabezado del trato */}
      <div
        className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4 ${
          festiveMode ? 'border border-[#D97706]/30' : ''
        }`}
      >
        <FestiveHollyCorner active={festiveMode} />
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-3 pr-8">
          <div className="flex items-start gap-3">
            {festiveMode && (
              <div className="h-11 w-11 rounded-2xl bg-[#FCF7F4] border border-[#D97706]/30 text-[#79052F] flex items-center justify-center shrink-0 mt-0.5">
                {deal.kind === 'entrada' ? (
                  <Ticket className="w-5 h-5 text-[#B91C1C]" />
                ) : (
                  <Package className="w-5 h-5 text-[#79052F]" />
                )}
              </div>
            )}
            <div>
              <p className="text-xs font-mono-tabular font-bold text-[#79052F]">
                {deal.code} · {deal.kind === 'entrada' ? 'Entrada' : 'Producto'} · Ref{' '}
                {deal.referenceCode}
              </p>
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#1E0A12] mt-1">{deal.title}</h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setReportOpen((v) => !v)}
              className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-[#7A5D67] hover:text-[#B91C1C] flex items-center gap-1.5 cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Reportar</span>
            </button>
          </div>
        </div>

        {/* Barra de pasos */}
        <div className="relative z-10 grid grid-cols-3 sm:grid-cols-6 gap-2 pt-2">
          {FLOW_STEPS.map((step, idx) => {
            const done = currentStepIdx >= idx || deal.status === 'completado';
            return (
              <div key={step.key} className="space-y-1">
                <div
                  className={`h-2 rounded-full ${
                    done
                      ? festiveMode
                        ? 'bg-gradient-to-r from-[#79052F] via-[#B91C1C] to-[#D97706]'
                        : 'bg-gradient-to-r from-[#79052F] to-[#FF3D81]'
                      : 'bg-[#F1E2E8]'
                  }`}
                />
                <p
                  className={`text-[11px] font-semibold truncate ${
                    done ? 'text-[#79052F]' : 'text-[#9E7E89]'
                  }`}
                >
                  {step.label}
                </p>
              </div>
            );
          })}
        </div>

        {reportOpen && (
          <form onSubmit={handleReport} className="bg-[#F8EFF3] rounded-[16px] p-4 space-y-3">
            <p className="text-xs font-bold text-[#1E0A12]">Reportar irregularidad en este trato</p>
            <input
              type="text"
              required
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Explica el motivo del reporte..."
              className="w-full min-h-[44px] px-3 rounded-xl bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
            />
            <TactileButton type="submit" variant="danger" className="min-h-[40px] py-2 text-xs">
              Enviar reporte
            </TactileButton>
          </form>
        )}

        {error && (
          <div className="rounded-[16px] bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs font-medium text-[#991B1B]">
            {error}
          </div>
        )}
        {info && (
          <div className="rounded-[16px] bg-[#ECFDF5] border border-[#A7F3D0] px-4 py-3 text-xs font-medium text-[#065F46]">
            {info}
          </div>
        )}
      </div>

      {/* Montos y participantes */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div
          className={`bg-white rounded-[22px] p-5 shadow-[0_6px_22px_-6px_rgba(90,4,38,0.08)] space-y-2 text-xs ${
            festiveMode ? 'border border-[#D97706]/25 border-t-[3px] border-t-[#B91C1C]' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold text-[#7A5D67]">Resumen financiero</p>
            {festiveMode && <Sparkles className="w-4 h-4 text-[#D97706] shrink-0" />}
          </div>
          <div className="flex justify-between">
            <span className="text-[#5E414C]">Monto acordado</span>
            <span className="font-bold tabular-nums">{formatSoles(deal.amount)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#5E414C]">Comisión total del trato</span>
            <span className="font-bold tabular-nums">{formatSoles(deal.commission)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#5E414C]">
              {isBuyer ? 'Total a depositar' : 'Neto vendedor'}
            </span>
            <span className="font-bold tabular-nums">
              {formatSoles(
                isBuyer
                  ? deal.confirmedDepositAmount ?? deal.buyerTotal
                  : deal.confirmedSellerNet ?? deal.sellerNet
              )}
            </span>
          </div>
          <div className="flex justify-between pt-2 border-t border-[#F2E4EA] text-sm font-extrabold text-[#79052F]">
            <span>Dinero en garantía</span>
            <span className="tabular-nums">
              {['pago_verificado', 'enviado', 'recibido', 'en_disputa'].includes(deal.status)
                ? formatSoles(deal.confirmedDepositAmount ?? deal.buyerTotal)
                : formatSoles(0)}
            </span>
          </div>
          <p className="text-[11px] font-semibold text-[#6B4E58] pt-1">
            {getDealStatusLabel(deal.status)}
          </p>
        </div>

        <div
          className={`bg-white rounded-[22px] p-5 shadow-[0_6px_22px_-6px_rgba(90,4,38,0.08)] space-y-3 lg:col-span-2 ${
            festiveMode ? 'border border-[#D97706]/25 border-t-[3px] border-t-[#79052F]' : ''
          }`}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-[#F8EFF3] rounded-[16px] p-3.5">
              <p className="text-[11px] text-[#7A5D67]">Vendedor</p>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-sm font-bold text-[#1E0A12]">
                  {deal.seller ? deal.seller.displayName : 'Pendiente por aceptar código'}
                </span>
                {deal.seller?.verified && <BadgeCheck className="w-4 h-4 text-[#79052F]" />}
              </div>
            </div>
            <div className="bg-[#F8EFF3] rounded-[16px] p-3.5">
              <p className="text-[11px] text-[#7A5D67]">Comprador</p>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-sm font-bold text-[#1E0A12]">
                  {deal.buyer ? deal.buyer.displayName : 'Pendiente por aceptar código'}
                </span>
                {deal.buyer?.verified && <BadgeCheck className="w-4 h-4 text-[#79052F]" />}
              </div>
            </div>
          </div>
          <p className="text-sm text-[#4E333D]">{deal.description}</p>
        </div>
      </div>

      {/* Cuentas privadas de cobro/devolución: estrictamente visible solo para yobanihuaman2004@gmail.com */}
      {isStrictAdmin(user) &&
        (deal.sellerPayoutAccounts !== undefined || deal.buyerPayoutAccounts !== undefined) && (
          <div className="bg-white rounded-[22px] p-5 shadow-[0_6px_22px_-6px_rgba(90,4,38,0.08)] space-y-3 border border-[#79052F]/15">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#79052F]">
              <Lock className="w-4 h-4" />
              <span>Cuentas bancarias y billeteras privadas (solo visible para el administrador)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="bg-[#F8EFF3] rounded-[16px] p-3.5 space-y-2">
                <p className="font-bold text-[#4E333D]">Cuentas del vendedor</p>
                {(deal.sellerPayoutAccounts || []).length === 0 ? (
                  <p className="text-[#7A5D67]">Sin cuentas registradas.</p>
                ) : (
                  (deal.sellerPayoutAccounts || []).map((acc) => (
                    <div key={acc.id} className="bg-white rounded-xl p-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {acc.qrUrl ? (
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(acc.qrUrl)}
                            className="h-9 w-9 rounded-lg bg-[#F8EFF3] p-0.5 shrink-0 cursor-pointer"
                          >
                            <img src={acc.qrUrl} alt={acc.institution} className="w-full h-full object-contain" />
                          </button>
                        ) : acc.accountType === 'billetera_digital' ? (
                          <Smartphone className="w-4 h-4 text-[#79052F] shrink-0" />
                        ) : (
                          <Landmark className="w-4 h-4 text-[#79052F] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="font-bold text-[#1E0A12] truncate">{acc.institution} · {acc.holderName}</p>
                          <p className="font-mono-tabular font-bold text-[#79052F] truncate">{acc.accountNumber}</p>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="bg-[#F8EFF3] rounded-[16px] p-3.5 space-y-2">
                <p className="font-bold text-[#4E333D]">Cuentas del comprador</p>
                {(deal.buyerPayoutAccounts || []).length === 0 ? (
                  <p className="text-[#7A5D67]">Sin cuentas registradas.</p>
                ) : (
                  (deal.buyerPayoutAccounts || []).map((acc) => (
                    <div key={acc.id} className="bg-white rounded-xl p-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {acc.qrUrl ? (
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(acc.qrUrl)}
                            className="h-9 w-9 rounded-lg bg-[#F8EFF3] p-0.5 shrink-0 cursor-pointer"
                          >
                            <img src={acc.qrUrl} alt={acc.institution} className="w-full h-full object-contain" />
                          </button>
                        ) : acc.accountType === 'billetera_digital' ? (
                          <Smartphone className="w-4 h-4 text-[#79052F] shrink-0" />
                        ) : (
                          <Landmark className="w-4 h-4 text-[#79052F] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="font-bold text-[#1E0A12] truncate">{acc.institution} · {acc.holderName}</p>
                          <p className="font-mono-tabular font-bold text-[#79052F] truncate">{acc.accountNumber}</p>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

      {/* Entrada: datos + archivo privado */}
      {deal.ticket && (
        <div className="bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4">
          <h3 className="text-base font-extrabold text-[#1E0A12]">Detalle de la entrada</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-[#F8EFF3] rounded-[14px] p-3">
              <p className="text-[#7A5D67]">Evento</p>
              <p className="font-bold text-[#1E0A12] mt-0.5">{deal.ticket.eventName}</p>
            </div>
            <div className="bg-[#F8EFF3] rounded-[14px] p-3">
              <p className="text-[#7A5D67]">Sector / Asiento</p>
              <p className="font-bold text-[#1E0A12] mt-0.5">{deal.ticket.sector}</p>
            </div>
            <div className="bg-[#F8EFF3] rounded-[14px] p-3">
              <p className="text-[#7A5D67] flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Fecha
              </p>
              <p className="font-bold text-[#1E0A12] mt-0.5">
                {formatDateTime(deal.ticket.eventDate)}
              </p>
            </div>
            <div className="bg-[#F8EFF3] rounded-[14px] p-3">
              <p className="text-[#7A5D67] flex items-center gap-1">
                <MapPin className="w-3 h-3" /> Lugar
              </p>
              <p className="font-bold text-[#1E0A12] mt-0.5">{deal.ticket.venue}</p>
            </div>
          </div>

          {deal.ticket.locked || !deal.ticket.ticketFileUrl ? (
            <div className="rounded-[18px] bg-gradient-to-br from-[#79052F]/12 to-[#5A0426]/20 p-6 text-center space-y-1.5">
              <Lock className="w-6 h-6 text-[#79052F] mx-auto" />
              <p className="text-xs font-extrabold text-[#79052F]">
                ARCHIVO / QR PROTEGIDO POR GUSGUS
              </p>
              <p className="text-xs text-[#4E333D]">
                Se desbloquea automáticamente cuando el administrador verifica el pago.
              </p>
            </div>
          ) : (
            <div className="rounded-[18px] bg-[#ECFDF5] border border-[#A7F3D0] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-[#065F46]">
                <ShieldCheck className="w-5 h-5 shrink-0" />
                <div>
                  <p className="font-bold">Entrada desbloqueada</p>
                  <p>Descarga o revisa el archivo / QR oficial verificado.</p>
                </div>
              </div>
              <a
                href={deal.ticket.ticketFileUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#059669] text-white text-xs font-bold"
              >
                <Download className="w-4 h-4" />
                <span>Abrir archivo / QR</span>
              </a>
            </div>
          )}
        </div>
      )}

      {/* Panel de 4 secciones: Verificación del Trato (Producto, Envío, Revisión y Confianza, Confirmación) */}
      <section
        className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-5 ${
          festiveMode ? 'border border-[#D97706]/25' : ''
        }`}
      >
        <FestiveHollyCorner active={festiveMode} />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pr-8">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#79052F] shrink-0" />
            <div>
              <h3 className="text-base font-extrabold text-[#1E0A12]">
                Verificación del Trato
              </h3>
              <p className="text-xs text-[#6B4E58]">
                Revisión objetiva de pruebas fotográficas, comprobante de envío y respaldo GusGus
              </p>
            </div>
          </div>
        </div>

        {/* A. PRODUCTO */}
        <div className="rounded-[20px] bg-[#FCF7F4] border border-[#F1E2E8] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ScanSearch className="w-4 h-4 text-[#79052F]" />
              <h4 className="text-xs font-extrabold text-[#79052F] tracking-wide uppercase">
                A. PRODUCTO
              </h4>
            </div>
            <div className="flex items-center gap-2">
              {deal.productAnalysis && (
                <VerdictBadge verdict={deal.productAnalysis.verdict} />
              )}
              <button
                type="button"
                disabled={aiBusy !== null}
                onClick={handleAnalyzeProduct}
                className="min-h-[34px] px-3 rounded-xl bg-white border border-[#79052F]/20 text-[11px] font-bold text-[#79052F] hover:bg-[#F8EFF3] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${aiBusy === 'product' ? 'animate-spin' : ''}`} />
                <span>
                  {aiBusy === 'product'
                    ? 'Analizando...'
                    : deal.productAnalysis
                      ? 'Reanalizar fotos'
                      : 'Analizar producto con IA'}
                </span>
              </button>
            </div>
          </div>

          {deal.photos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {deal.photos.map((url, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setLightboxUrl(url)}
                  className="h-20 w-20 rounded-xl overflow-hidden border border-[#79052F]/15 cursor-pointer"
                >
                  <img
                    src={url}
                    alt={`${deal.title} ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}

          {deal.productAnalysis ? (
            <div className="bg-white rounded-[14px] p-3.5 border border-[#F1E2E8] space-y-2 text-xs">
              <p className="font-bold text-[#1E0A12]">
                Producto detectado: {deal.productAnalysis.detectedProduct}
              </p>
              <p className="text-[#4E333D]">{deal.productAnalysis.motivo}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div className="bg-[#F8EFF3] rounded-xl px-3 py-2">
                  <span className="text-[#7A5D67]">Coincide con descripción: </span>
                  <strong className="text-[#1E0A12]">
                    {deal.productAnalysis.matchesDescription ? 'Sí' : 'Con observaciones'}
                  </strong>
                </div>
                <div className="bg-[#F8EFF3] rounded-xl px-3 py-2">
                  <span className="text-[#7A5D67]">Consistencia entre fotos: </span>
                  <strong className="text-[#1E0A12]">
                    {deal.productAnalysis.consistentAcrossPhotos ? 'Consistente' : 'Revisar diferencias'}
                  </strong>
                </div>
              </div>
              {deal.productAnalysis.colorModelFeatureDiffs.length > 0 && (
                <p className="text-[#991B1B]">
                  <strong>Diferencias detectadas:</strong>{' '}
                  {deal.productAnalysis.colorModelFeatureDiffs.join(' · ')}
                </p>
              )}
              {deal.productAnalysis.visibleDamages.length > 0 && (
                <p className="text-[#991B1B]">
                  <strong>Daños o defectos visibles:</strong>{' '}
                  {deal.productAnalysis.visibleDamages.join(' · ')}
                </p>
              )}
              {deal.productAnalysis.missingAngles.length > 0 && (
                <p className="text-[#92400E]">
                  <strong>Ángulos recomendados pendientes:</strong>{' '}
                  {deal.productAnalysis.missingAngles.join(' · ')}
                </p>
              )}
              {deal.productAnalysis.manipulationOrStockSigns.length > 0 && (
                <p className="text-[#991B1B]">
                  <strong>Señales visuales relevantes:</strong>{' '}
                  {deal.productAnalysis.manipulationOrStockSigns.join(' · ')}
                </p>
              )}
              <p className="text-[11px] text-[#7A5D67] italic pt-1 border-t border-[#F4E6EC]">
                {deal.productAnalysis.limitationsNote}
              </p>
            </div>
          ) : (
            <p className="text-xs text-[#6B4E58]">
              Aún no se ha ejecutado la revisión visual de las fotografías del producto. Pulsa
              &quot;Analizar producto con IA&quot; si deseas verificar consistencia visual y posibles
              diferencias.
            </p>
          )}
        </div>

        {/* B. ENVÍO */}
        <div className="rounded-[20px] bg-[#FCF7F4] border border-[#F1E2E8] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileSearch className="w-4 h-4 text-[#79052F]" />
              <h4 className="text-xs font-extrabold text-[#79052F] tracking-wide uppercase">
                B. ENVÍO Y SEGUIMIENTO
              </h4>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {deal.shipmentState && (
                <ShipmentStateBadge
                  state={deal.shipmentState}
                  label={deal.shipmentStateLabel || deal.shipmentState}
                />
              )}
              {deal.shippingProofUrl && (
                <>
                  <button
                    type="button"
                    disabled={aiBusy !== null}
                    onClick={handleAnalyzeShipping}
                    className="min-h-[34px] px-3 rounded-xl bg-white border border-[#79052F]/20 text-[11px] font-bold text-[#79052F] hover:bg-[#F8EFF3] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <ScanSearch className="w-3.5 h-3.5" />
                    <span>{aiBusy === 'shipping' ? 'Leyendo...' : 'Analizar boleta (OCR)'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={aiBusy !== null}
                    onClick={handleCheckCarrier}
                    className="min-h-[34px] px-3 rounded-xl bg-white border border-[#79052F]/20 text-[11px] font-bold text-[#79052F] hover:bg-[#F8EFF3] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>
                      {aiBusy === 'carrier' ? 'Consultando...' : 'Consultar transportista'}
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>

          {!deal.shippingProofUrl ? (
            <p className="text-xs text-[#6B4E58]">
              El vendedor aún no ha subido el comprobante de envío o entrega. Estado actual:{' '}
              <strong>{deal.shipmentStateLabel || 'Pendiente de envío'}</strong>.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-3 items-start">
                <button
                  type="button"
                  onClick={() => setLightboxUrl(deal.shippingProofUrl)}
                  className="h-24 w-24 rounded-xl overflow-hidden border border-[#79052F]/15 bg-white shrink-0 cursor-pointer"
                >
                  <img
                    src={deal.shippingProofUrl}
                    alt="Comprobante de envío"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
                <div className="flex-1 bg-white rounded-[14px] p-3.5 border border-[#F1E2E8] text-xs space-y-1.5 w-full">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#1E0A12]">
                      Transportista: {deal.shippingCarrier || 'No especificado'}
                    </span>
                    <span className="font-mono-tabular font-bold text-[#79052F]">
                      Tracking: {deal.shippingTracking || deal.shippingTrackingMasked || 'No registrado'}
                    </span>
                  </div>
                  {deal.carrierStatusDetail && (
                    <p className="text-[11px] text-[#5E414C]">{deal.carrierStatusDetail}</p>
                  )}
                  {deal.shipmentState === 'seguimiento_no_disponible' && (
                    <p className="text-[11px] font-semibold text-[#92400E] bg-[#FFFBEB] border border-[#FCD34D] rounded-lg px-2.5 py-1.5">
                      Seguimiento no disponible: Solo se realizó revisión visual/documental. La
                      API oficial del transportista no ha confirmado el envío.
                    </p>
                  )}
                </div>
              </div>

              {deal.shippingAnalysis && (
                <div className="bg-white rounded-[14px] p-3.5 border border-[#F1E2E8] space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#1E0A12]">Lectura OCR de boleta / guía</span>
                    <VerdictBadge verdict={deal.shippingAnalysis.verdict} />
                  </div>
                  <p className="text-[#4E333D]">{deal.shippingAnalysis.motivo}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                    <div className="bg-[#F8EFF3] rounded-xl px-3 py-2">
                      <span className="text-[#7A5D67]">Agencia OCR: </span>
                      <strong className="text-[#1E0A12]">
                        {deal.shippingAnalysis.carrierName || 'No visible'}
                      </strong>
                    </div>
                    <div className="bg-[#F8EFF3] rounded-xl px-3 py-2">
                      <span className="text-[#7A5D67]">Código visible: </span>
                      <strong className="font-mono-tabular text-[#1E0A12]">
                        {isStrictAdmin(user) && deal.shippingAnalysis.adminDetail?.trackingNumber
                          ? deal.shippingAnalysis.adminDetail.trackingNumber
                          : deal.shippingAnalysis.trackingNumberMasked || 'No visible'}
                      </strong>
                    </div>
                    <div className="bg-[#F8EFF3] rounded-xl px-3 py-2">
                      <span className="text-[#7A5D67]">Destinatario: </span>
                      <strong className="text-[#1E0A12]">
                        {isStrictAdmin(user) && deal.shippingAnalysis.adminDetail?.recipientDetected
                          ? deal.shippingAnalysis.adminDetail.recipientDetected
                          : deal.shippingAnalysis.recipientMasked || 'Protegido'}
                      </strong>
                    </div>
                  </div>
                  {deal.shippingAnalysis.contradictions.length > 0 && (
                    <p className="text-[#991B1B]">
                      <strong>Contradicciones detectadas:</strong>{' '}
                      {deal.shippingAnalysis.contradictions.join(' · ')}
                    </p>
                  )}
                  {deal.shippingAnalysis.alterationSigns.length > 0 && (
                    <p className="text-[#991B1B]">
                      <strong>Posibles alteraciones / ediciones:</strong>{' '}
                      {deal.shippingAnalysis.alterationSigns.join(' · ')}
                    </p>
                  )}
                  <p className="text-[11px] text-[#7A5D67] italic pt-1 border-t border-[#F4E6EC]">
                    {deal.shippingAnalysis.limitationsNote}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* C. REVISIÓN Y CONFIANZA */}
        {deal.verificationSummary && (
          <div className="rounded-[20px] bg-[#FCF7F4] border border-[#F1E2E8] p-4 space-y-3 text-xs">
            <h4 className="text-xs font-extrabold text-[#79052F] tracking-wide uppercase">
              C. REVISIÓN Y CONFIANZA
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-white rounded-[14px] p-3 border border-[#F1E2E8] space-y-1">
                <p className="font-bold text-[#065F46]">Pruebas recibidas</p>
                {deal.verificationSummary.receivedProofs.length === 0 ? (
                  <p className="text-[#7A5D67]">Ninguna todavía.</p>
                ) : (
                  <ul className="list-disc pl-4 text-[#4E333D] space-y-0.5">
                    {deal.verificationSummary.receivedProofs.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="bg-white rounded-[14px] p-3 border border-[#F1E2E8] space-y-1">
                <p className="font-bold text-[#92400E]">Pruebas pendientes</p>
                {deal.verificationSummary.pendingProofs.length === 0 ? (
                  <p className="text-[#065F46]">Todas las pruebas principales recibidas.</p>
                ) : (
                  <ul className="list-disc pl-4 text-[#4E333D] space-y-0.5">
                    {deal.verificationSummary.pendingProofs.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {deal.verificationSummary.matches.length > 0 && (
              <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-[14px] p-3 text-[#065F46] space-y-0.5">
                <p className="font-bold">Coincidencias verificadas</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {deal.verificationSummary.matches.map((m, idx) => (
                    <li key={idx}>{m}</li>
                  ))}
                </ul>
              </div>
            )}

            {deal.verificationSummary.inconsistencies.length > 0 && (
              <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-[14px] p-3 text-[#991B1B] space-y-0.5">
                <p className="font-bold">Inconsistencias / Puntos a revisar</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {deal.verificationSummary.inconsistencies.map((inc, idx) => (
                    <li key={idx}>{inc}</li>
                  ))}
                </ul>
              </div>
            )}

            {deal.verificationSummary.observations.length > 0 && (
              <div className="bg-white border border-[#F1E2E8] rounded-[14px] p-3 text-[#5E414C] space-y-0.5">
                <p className="font-bold text-[#1E0A12]">Observaciones</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {deal.verificationSummary.observations.map((obs, idx) => (
                    <li key={idx}>{obs}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* D. CONFIRMACIÓN DEL COMPRADOR */}
        <div className="rounded-[20px] bg-[#F8EFF3] border border-[#79052F]/15 p-4 text-xs text-[#4E333D] space-y-1.5">
          <h4 className="text-xs font-extrabold text-[#79052F] tracking-wide uppercase">
            D. CONFIRMACIÓN DEL COMPRADOR
          </h4>
          <p className="leading-relaxed">
            {isBuyer
              ? 'Antes de confirmar la recepción del producto o entrada, revisa físicamente lo entregado frente a las fotografías iniciales, la boleta de envío y las observaciones de GusGus. Si detectas diferencias o el paquete no llegó, no confirmes la recepción y abre una disputa con fotografías.'
              : 'El comprador debe revisar el producto recibido frente a las fotografías registradas antes de confirmar la entrega. Una vez confirmada con fotos reales, el administrador podrá ejecutar el desembolso.'}
          </p>
        </div>
      </section>

      {/* Acciones por rol y estado */}
      {(isSeller || isBuyer) && deal.status === 'disponible' && (
        <div className="bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-[#1E0A12]">
                {isBuyer ? 'Esperando vendedor' : 'Esperando comprador'}
              </h3>
              <p className="text-xs text-[#6B4E58]">
                Comparte el código {deal.code} con tu {isBuyer ? 'vendedor' : 'comprador'}. Vence{' '}
                {formatDateTime(deal.expiresAt)}.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <TactileButton neonGlow onClick={handleShare}>
                <Share2 className="w-4 h-4" />
                <span>{copiedCode ? 'Enlace copiado' : 'Compartir código'}</span>
              </TactileButton>
              <TactileButton
                variant="outline"
                onClick={async () => {
                  await navigator.clipboard.writeText(deal.code);
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 1800);
                }}
              >
                <Copy className="w-4 h-4" />
                <span>Copiar</span>
              </TactileButton>
              <TactileButton variant="danger" disabled={loading} onClick={handleCancel}>
                Cancelar trato
              </TactileButton>
            </div>
          </div>
        </div>
      )}

      {isBuyer && deal.status === 'pendiente_pago' && (
        <div className="bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-extrabold text-[#1E0A12]">Pendiente de pago</h3>
            <p className="text-xs text-[#6B4E58] mt-1">
              Realiza la transferencia por {formatSoles(deal.buyerTotal)} a la cuenta de custodia y
              sube tu comprobante.
            </p>
          </div>
          <TactileButton neonGlow onClick={onGoToPayment}>
            Ir a pagar y subir comprobante
          </TactileButton>
        </div>
      )}

      {isSeller && deal.status === 'pendiente_pago' && (
        <div className="bg-white rounded-[24px] p-5 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] flex items-center gap-3 text-sm text-[#4E333D]">
          <Clock className="w-5 h-5 text-[#EA580C] shrink-0" />
          <span>
            Trato aceptado. Esperando que el comprador deposite {formatSoles(deal.buyerTotal)} en
            la cuenta de custodia y suba su comprobante. No envíes el producto todavía.
          </span>
        </div>
      )}

      {deal.status === 'comprobante_enviado' && (
        <div className="bg-white rounded-[24px] p-5 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] flex items-center gap-3 text-sm text-[#4E333D]">
          <Clock className="w-5 h-5 text-[#EA580C] shrink-0" />
          <span>
            Comprobante enviado. El administrador está verificando en su banco que el dinero llegó
            antes de confirmarlo como retenido en garantía.
          </span>
        </div>
      )}

      {['pago_verificado', 'enviado', 'recibido'].includes(deal.status) && (
        <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-[22px] p-4 sm:p-5 flex items-start gap-3 text-xs sm:text-sm text-[#065F46]">
          <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5 text-[#059669]" />
          <div>
            <p className="font-extrabold">
              Dinero llegó a la cuenta CCI y está retenido:{' '}
              {formatSoles(deal.confirmedDepositAmount ?? deal.buyerTotal)}
            </p>
            <p className="mt-0.5 text-xs">
              {isSeller
                ? `El administrador confirmó la llegada del monto a su CCI. Al completarse la entrega recibirás ${formatSoles(deal.confirmedSellerNet ?? deal.sellerNet)}.`
                : 'El administrador confirmó que tu depósito llegó y permanece retenido de forma segura hasta que confirmes la recepción con foto.'}
            </p>
          </div>
        </div>
      )}

      {deal.status === 'completado' && (
        <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-[22px] p-4 sm:p-5 flex items-start gap-3 text-xs sm:text-sm text-[#065F46]">
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-[#059669]" />
          <div>
            <p className="font-extrabold">Desembolsado</p>
            <p className="mt-0.5 text-xs">
              El pedido llegó y el administrador desembolsó{' '}
              {formatSoles(deal.confirmedSellerNet ?? deal.sellerNet)} al vendedor. El saldo
              retenido en tu panel para este trato es {formatSoles(0)}.
            </p>
          </div>
        </div>
      )}

      {isSeller && deal.status === 'pago_verificado' && (
        <form
          onSubmit={handleShip}
          className="bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <Truck className="w-5 h-5 text-[#79052F]" />
            <h3 className="text-base font-extrabold text-[#1E0A12]">
              {deal.kind === 'entrada'
                ? 'Paso 4: Entregar entrada con respaldo'
                : 'Paso 4: Subir foto de envío o entrega'}
            </h3>
          </div>
          <p className="text-xs text-[#6B4E58]">
            {deal.kind === 'entrada'
              ? 'Sube la captura de transferencia o compra original como prueba obligatoria.'
              : 'Sube la foto de la boleta, guía, voucher de agencia/courier o foto del producto listo para entrega presencial.'}
          </p>

          <label className="block rounded-[18px] border-2 border-dashed border-[#79052F]/25 bg-[#F8EFF3] p-4 text-center cursor-pointer">
            {shippingProof ? (
              <img
                src={shippingProof}
                alt="Prueba de envío"
                referrerPolicy="no-referrer"
                className="max-h-48 mx-auto rounded-xl object-contain"
              />
            ) : (
              <div className="flex flex-col items-center gap-1.5 text-[#79052F]">
                <ImagePlus className="w-6 h-6" />
                <span className="text-xs font-bold">Subir foto obligatoria del comprobante</span>
              </div>
            )}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setShippingProof(await fileToCompressedDataUrl(f));
              }}
              className="hidden"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={carrier}
              onChange={(e) => setCarrier(e.target.value)}
              placeholder="Transportista (ej. Olva, Shalom, Serpost)"
              className="min-h-[46px] px-4 rounded-[14px] bg-[#F8EFF3] text-xs focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
            />
            <input
              type="text"
              value={tracking}
              onChange={(e) => setTracking(e.target.value)}
              placeholder="Número de seguimiento (opcional)"
              className="min-h-[46px] px-4 rounded-[14px] bg-[#F8EFF3] text-xs focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
            />
            <input
              type="text"
              value={shippingNote}
              onChange={(e) => setShippingNote(e.target.value)}
              placeholder="Nota breve (ej. Entrega en agencia o persona)"
              className="min-h-[46px] px-4 rounded-[14px] bg-[#F8EFF3] text-xs focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
            />
          </div>

          <TactileButton type="submit" fullWidth neonGlow disabled={loading || !shippingProof}>
            {loading
              ? 'Registrando...'
              : deal.kind === 'entrada'
                ? 'Entregar entrada'
                : 'Marcar como Enviado'}
          </TactileButton>
        </form>
      )}

      {isBuyer && deal.status === 'enviado' && (
        <form
          onSubmit={handleReceive}
          className="bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#79052F]" />
            <h3 className="text-base font-extrabold text-[#1E0A12]">
              {deal.kind === 'entrada'
                ? 'Paso 5: Confirmar que la entrada es válida'
                : 'Paso 5: Confirmar recepción con fotos (1 a 3)'}
            </h3>
          </div>
          <p className="text-xs text-[#6B4E58]">
            {deal.kind === 'entrada'
              ? 'Sube 1 a 3 capturas mostrando la entrada cargada en tu cuenta o app del evento.'
              : 'Sube de 1 a 3 fotos reales del producto recibido. Sin esta prueba no se puede completar.'}
          </p>

          <div className="grid grid-cols-3 gap-3">
            {receivePhotos.map((src, idx) => (
              <div key={idx} className="relative aspect-square rounded-[14px] overflow-hidden">
                <img
                  src={src}
                  alt={`Recepción ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setReceivePhotos((prev) => prev.filter((_, i) => i !== idx))}
                  className="absolute top-1 right-1 h-7 w-7 rounded-full bg-black/65 text-white flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            {receivePhotos.length < 3 && (
              <label className="aspect-square rounded-[14px] border-2 border-dashed border-[#79052F]/25 bg-[#F8EFF3] flex flex-col items-center justify-center gap-1 text-[#79052F] cursor-pointer">
                <ImagePlus className="w-5 h-5" />
                <span className="text-[11px] font-bold">Agregar</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  onChange={async (e) => {
                    const files = Array.from(e.target.files || []).slice(
                      0,
                      3 - receivePhotos.length
                    );
                    const conv = await Promise.all(files.map((f) => fileToCompressedDataUrl(f)));
                    setReceivePhotos((prev) => [...prev, ...conv].slice(0, 3));
                  }}
                  className="hidden"
                />
              </label>
            )}
          </div>

          <TactileButton
            type="submit"
            fullWidth
            neonGlow
            disabled={loading || receivePhotos.length < 1}
          >
            {loading
              ? 'Confirmando...'
              : deal.kind === 'entrada'
                ? 'La entrada es válida'
                : 'Recibí mi producto'}
          </TactileButton>
        </form>
      )}

      {/* Disputa */}
      {['pago_verificado', 'enviado', 'recibido'].includes(deal.status) &&
        (isBuyer || isSeller) && (
          <div className="bg-white rounded-[22px] p-5 shadow-[0_6px_22px_-6px_rgba(90,4,38,0.08)] space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-[#B91C1C]" />
                <div>
                  <h4 className="text-sm font-bold text-[#1E0A12]">¿Hubo algún problema?</h4>
                  <p className="text-xs text-[#6B4E58]">
                    Abre una disputa con fotos y el administrador revisará el caso.
                  </p>
                </div>
              </div>
              <TactileButton
                variant="outline"
                onClick={() => setDisputeOpen((v) => !v)}
                className="min-h-[42px] py-2 text-xs"
              >
                {disputeOpen ? 'Cerrar' : 'Abrir disputa'}
              </TactileButton>
            </div>

            {disputeOpen && (
              <form onSubmit={handleDispute} className="space-y-3 pt-2 border-t border-[#F2E4EA]">
                <textarea
                  required
                  rows={3}
                  value={disputeNote}
                  onChange={(e) => setDisputeNote(e.target.value)}
                  placeholder="Describe detalladamente qué sucedió..."
                  className="w-full p-3.5 rounded-[14px] bg-[#F8EFF3] text-xs focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                />
                <div className="flex flex-wrap gap-2">
                  {disputePhotos.map((src, i) => (
                    <img
                      key={i}
                      src={src}
                      alt={`Evidencia ${i + 1}`}
                      referrerPolicy="no-referrer"
                      className="h-16 w-16 rounded-xl object-cover"
                    />
                  ))}
                  {disputePhotos.length < 4 && (
                    <label className="h-16 px-4 rounded-xl border border-dashed border-[#79052F]/30 bg-[#F8EFF3] flex items-center gap-1.5 text-xs font-semibold text-[#79052F] cursor-pointer">
                      <ImagePlus className="w-4 h-4" />
                      <span>Subir evidencia</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        multiple
                        onChange={async (e) => {
                          const files = Array.from(e.target.files || []).slice(
                            0,
                            4 - disputePhotos.length
                          );
                          const conv = await Promise.all(
                            files.map((f) => fileToCompressedDataUrl(f))
                          );
                          setDisputePhotos((prev) => [...prev, ...conv].slice(0, 4));
                        }}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
                <TactileButton
                  type="submit"
                  variant="danger"
                  disabled={loading || disputePhotos.length < 1}
                >
                  Confirmar disputa con evidencia
                </TactileButton>
              </form>
            )}
          </div>
        )}

      {/* Línea de tiempo completa con fotos */}
      <section
        className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4 ${
          festiveMode ? 'border border-[#D97706]/25' : ''
        }`}
      >
        <FestiveHollyCorner active={festiveMode} />
        <h3 className="relative z-10 text-base font-extrabold text-[#1E0A12] flex items-center gap-2 pr-8">
          {festiveMode && <Sparkles className="w-4 h-4 text-[#D97706] shrink-0" />}
          <span>Línea de tiempo y pruebas fotográficas</span>
        </h3>

        <div className="relative z-10 space-y-4">
          {deal.events.map((ev) => (
            <div key={ev.id} className="flex gap-3.5 pb-4 border-b border-[#F5E9EE] last:border-0 last:pb-0">
              <div
                className={`mt-1 h-7 w-7 rounded-full flex items-center justify-center shrink-0 ${
                  festiveMode
                    ? 'bg-[#FCF7F4] border border-[#D97706]/35 text-[#B91C1C]'
                    : 'bg-[#F8EFF3] text-[#79052F]'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#1E0A12] capitalize">
                    {ev.tipo.replace(/_/g, ' ')} ·{' '}
                    <span className="font-medium text-[#79052F]">
                      {ev.isSystemAdmin ? 'GusGus Admin' : ev.actorName}
                    </span>
                  </p>
                  <span className="text-[11px] text-[#7A5D67]">{formatDateTime(ev.createdAt)}</span>
                </div>
                {ev.nota && <p className="text-xs text-[#5E414C]">{ev.nota}</p>}
                {ev.photoUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {ev.photoUrls.map((url, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setLightboxUrl(url)}
                        className="h-20 w-20 rounded-xl overflow-hidden border border-[#79052F]/15 cursor-pointer"
                      >
                        <img
                          src={url}
                          alt={`Prueba ${i + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function VerdictBadge({ verdict }: { verdict: AiVerdict }) {
  const styles =
    verdict === 'COINCIDENCIA'
      ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
      : verdict === 'INCONSISTENCIA'
        ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
        : 'bg-[#FFFBEB] text-[#92400E] border-[#FCD34D]';

  return (
    <span className={`px-2.5 py-1 rounded-lg border text-[10px] font-extrabold ${styles}`}>
      {verdict}
    </span>
  );
}

function ShipmentStateBadge({ state, label }: { state: ShipmentState; label: string }) {
  const styles =
    state === 'entregado_transportista' || state === 'envio_confirmado_transportista' || state === 'en_transito'
      ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
      : state === 'incidencia'
        ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
        : 'bg-[#FFFBEB] text-[#92400E] border-[#FCD34D]';

  return (
    <span className={`px-2.5 py-1 rounded-lg border text-[10px] font-extrabold ${styles}`}>
      {label}
    </span>
  );
}
