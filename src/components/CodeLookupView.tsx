import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Calendar,
  Camera,
  FileText,
  Flag,
  KeyRound,
  Lock,
  MapPin,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Store,
} from 'lucide-react';
import { Deal, DealSummaryLookup, UserProfile } from '../types';
import { apiRequest, fileToCompressedDataUrl, formatDateTime, formatSoles } from '../lib/api';
import { ActionSuccessOverlay, TactileButton } from './MotionPrimitives';
import {
  FestiveHollyCorner,
  FestivePanelBanner,
} from './FestiveDecor';

export function CodeLookupView({
  user,
  initialCode = '',
  festiveMode = true,
  onAccepted,
  onGoToProfile,
}: {
  user: UserProfile;
  initialCode?: string;
  festiveMode?: boolean;
  onAccepted: (deal: Deal) => void;
  onGoToProfile: () => void;
}) {
  const [code, setCode] = useState(initialCode);
  const [summary, setSummary] = useState<DealSummaryLookup | null>(null);
  const [loading, setLoading] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportMsg, setReportMsg] = useState('');
  const [showOverlay, setShowOverlay] = useState(false);

  // Si el usuario acepta como Vendedor un trato de entrada creado por un comprador
  const [ticketDataUrl, setTicketDataUrl] = useState<string | null>(null);
  const [ticketFileName, setTicketFileName] = useState('');
  const [declarationAccepted, setDeclarationAccepted] = useState(false);

  const performLookup = async (targetCode: string) => {
    const clean = targetCode.trim().toUpperCase();
    if (!clean) return;
    setError('');
    setSummary(null);
    setTicketDataUrl(null);
    setTicketFileName('');
    setDeclarationAccepted(false);
    setLoading(true);
    try {
      const res = await apiRequest<{ summary: DealSummaryLookup }>('/api/deals/lookup', {
        method: 'POST',
        body: { code: clean },
      });
      setSummary(res.summary);
    } catch (err: any) {
      setError(err.message || 'No pudimos encontrar este trato.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCode.trim()) {
      performLookup(initialCode);
    }
  }, [initialCode]);

  const handleTicketFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 1600);
      setTicketDataUrl(dataUrl);
      setTicketFileName(file.name);
    } catch (err: any) {
      setError(err.message || 'Archivo de entrada inválido.');
    } finally {
      e.target.value = '';
    }
  };

  const acceptorIsSeller = summary?.expectedAcceptorRole === 'vendedor';
  const needsSellerTicket = Boolean(acceptorIsSeller && summary?.kind === 'entrada');

  const handleAccept = async () => {
    if (!summary) return;
    setError('');
    setAccepting(true);
    try {
      const res = await apiRequest<{ deal: Deal }>('/api/deals/accept', {
        method: 'POST',
        body: {
          code: summary.code,
          ...(needsSellerTicket ? { ticketDataUrl, declarationAccepted } : {}),
        },
      });
      setShowOverlay(true);
      setTimeout(() => {
        setShowOverlay(false);
        onAccepted(res.deal);
      }, 900);
    } catch (err: any) {
      setError(err.message || 'No se pudo aceptar el trato.');
    } finally {
      setAccepting(false);
    }
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary) return;
    try {
      await apiRequest(`/api/deals/${summary.id}/report`, {
        method: 'POST',
        body: { reason: reportReason },
      });
      setReportMsg('Reporte enviado al administrador.');
      setReportReason('');
      setReportOpen(false);
    } catch (err: any) {
      setError(err.message || 'No se pudo enviar el reporte.');
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <ActionSuccessOverlay
        visible={showOverlay}
        title="Trato aceptado"
        subtitle={
          acceptorIsSeller
            ? 'Ahora espera a que el comprador realice el depósito en custodia'
            : 'Ahora realiza el pago protegido y sube tu comprobante'
        }
      />

      <FestivePanelBanner
        active={festiveMode}
        title="Canjear código de trato GG"
        subtitle="Verifica el trato antes de aceptar tu rol como comprador o vendedor"
        icon="candy"
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          performLookup(code);
        }}
        className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4 ${
          festiveMode ? 'border border-[#D97706]/25' : ''
        }`}
      >
        <FestiveHollyCorner active={festiveMode} />
        <div className="relative z-10 pr-8">
          <h2 className="text-xl font-extrabold text-[#1E0A12] flex items-center gap-2">
            <span>Canjear código de trato</span>
          </h2>
          <p className="text-xs sm:text-sm text-[#6B4E58] mt-1">
            Ingresa el código GG-XXXXXXXX que te compartió la otra persona (comprador o vendedor)
            para revisar las condiciones y aceptar tu rol en el trato.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <KeyRound className="w-4 h-4 text-[#8D6C77] absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="GG-XXXXXXXX"
              className="w-full min-h-[50px] pl-11 pr-4 rounded-[16px] bg-[#F8EFF3] font-mono-tabular text-base font-bold tracking-wider text-[#79052F] placeholder:text-[#A58994] focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
            />
          </div>
          <TactileButton type="submit" neonGlow={!summary} disabled={loading}>
            <Search className="w-4 h-4" />
            <span>{loading ? 'Buscando...' : 'Buscar trato'}</span>
          </TactileButton>
        </div>

        {error && (
          <div className="rounded-[16px] bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs font-medium text-[#991B1B]">
            {error}
          </div>
        )}
        {reportMsg && (
          <div className="rounded-[16px] bg-[#ECFDF5] border border-[#A7F3D0] px-4 py-3 text-xs font-medium text-[#065F46]">
            {reportMsg}
          </div>
        )}
      </form>

      {summary && (
        <div
          className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-7 shadow-[0_10px_30px_-8px_rgba(90,4,38,0.1)] space-y-5 ${
            festiveMode ? 'border border-[#D97706]/30' : ''
          }`}
        >
          {/* Banner claro del rol asignado al usuario */}
          <div
            className={`rounded-[18px] text-white p-4 flex items-center justify-between gap-3 ${
              festiveMode
                ? 'bg-gradient-to-r from-[#4C021F] via-[#79052F] to-[#991B1B] border border-[#FDE68A]/35'
                : 'bg-gradient-to-r from-[#79052F] to-[#5A0426]'
            }`}
          >
            <div className="flex items-center gap-3">
              {acceptorIsSeller ? (
                <Store className="w-5 h-5 text-[#FDE68A] shrink-0" />
              ) : (
                <ShoppingBag className="w-5 h-5 text-[#FDE68A] shrink-0" />
              )}
              <div>
                <p className={`text-[11px] font-semibold ${festiveMode ? 'text-[#FDE68A]' : 'text-[#FFD3E3]'}`}>
                  Trato creado por el {summary.creatorRole === 'comprador' ? 'comprador' : 'vendedor'}
                </p>
                <p className="text-sm font-extrabold">
                  Aceptarás este trato como: {acceptorIsSeller ? 'Vendedor' : 'Comprador'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-mono-tabular font-bold text-[#79052F]">
                {summary.code} · {summary.kind === 'entrada' ? 'Entrada' : 'Producto'}
              </p>
              <h3 className="text-xl font-extrabold text-[#1E0A12] mt-1">{summary.title}</h3>
            </div>
            <button
              type="button"
              onClick={() => setReportOpen((v) => !v)}
              className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-[#7A5D67] hover:text-[#B91C1C] flex items-center gap-1.5 cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Reportar</span>
            </button>
          </div>

          {reportOpen && (
            <form onSubmit={handleReport} className="bg-[#F8EFF3] rounded-[16px] p-4 space-y-3">
              <p className="text-xs font-bold text-[#1E0A12]">Reportar este trato al administrador</p>
              <input
                type="text"
                required
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Describe el motivo (precio sospechoso, entrada duplicada, etc.)"
                className="w-full min-h-[44px] px-3 rounded-xl bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
              />
              <TactileButton type="submit" variant="danger" className="min-h-[40px] py-2 text-xs">
                Enviar reporte
              </TactileButton>
            </form>
          )}

          {/* Creador del trato */}
          <div className="flex items-center justify-between bg-[#F8EFF3] rounded-[18px] p-4">
            <div className="flex items-center gap-3">
              {summary.creatorAvatarUrl ? (
                <img
                  src={summary.creatorAvatarUrl}
                  alt={summary.creatorDisplay}
                  referrerPolicy="no-referrer"
                  className="h-11 w-11 rounded-full object-cover"
                />
              ) : (
                <div className="h-11 w-11 rounded-full bg-[#79052F] text-white flex items-center justify-center font-bold text-sm">
                  {summary.creatorDisplay.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div>
                <p className="text-xs text-[#7A5D67]">
                  {summary.creatorRole === 'comprador' ? 'Comprador' : 'Vendedor'}
                </p>
                <p className="text-sm font-bold text-[#1E0A12]">{summary.creatorDisplay}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <BadgeCheck
                className={`w-4 h-4 ${summary.creatorVerified ? 'text-[#79052F]' : 'text-[#9E7E89]'}`}
              />
              <span className={summary.creatorVerified ? 'text-[#79052F]' : 'text-[#7A5D67]'}>
                {summary.creatorVerified ? 'Identidad verificada' : 'Sin verificación'}
              </span>
            </div>
          </div>

          {/* Fotos */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {summary.photos.map((url, idx) => (
              <div
                key={idx}
                className="aspect-[4/3] rounded-[16px] overflow-hidden bg-[#F8EFF3] border border-[#79052F]/10"
              >
                <img
                  src={url}
                  alt={`${summary.title} foto ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            ))}
          </div>

          <p className="text-sm text-[#4E333D] leading-relaxed">{summary.description}</p>

          {summary.productAnalysis && (
            <div className="rounded-[18px] bg-[#FCF7F4] border border-[#79052F]/15 p-4 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-extrabold text-[#79052F] uppercase tracking-wide">
                  Revisión visual preliminar de producto (IA)
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-md font-extrabold ${
                    summary.productAnalysis.verdict === 'COINCIDENCIA'
                      ? 'bg-[#ECFDF5] text-[#065F46]'
                      : summary.productAnalysis.verdict === 'INCONSISTENCIA'
                        ? 'bg-[#FEF2F2] text-[#991B1B]'
                        : 'bg-[#FFFBEB] text-[#92400E]'
                  }`}
                >
                  {summary.productAnalysis.verdict}
                </span>
              </div>
              <p className="text-[#1E0A12] font-semibold">
                Producto detectado: {summary.productAnalysis.detectedProduct}
              </p>
              <p className="text-[#5E414C]">{summary.productAnalysis.motivo}</p>
              {summary.productAnalysis.observaciones.length > 0 && (
                <ul className="list-disc pl-4 text-[#5E414C] space-y-0.5">
                  {summary.productAnalysis.observaciones.slice(0, 3).map((obs, idx) => (
                    <li key={idx}>{obs}</li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] text-[#7A5D67] italic">
                {summary.productAnalysis.limitationsNote}
              </p>
            </div>
          )}

          {/* Info de entrada */}
          {summary.ticket && (
            <div className="rounded-[20px] bg-[#F8EFF3] p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-[#7A5D67]">Evento</p>
                  <p className="font-bold text-[#1E0A12]">{summary.ticket.eventName}</p>
                </div>
                <div>
                  <p className="text-[#7A5D67]">Sector / Asiento</p>
                  <p className="font-bold text-[#1E0A12]">{summary.ticket.sector}</p>
                </div>
                <div className="flex items-center gap-1.5 text-[#5E414C]">
                  <Calendar className="w-3.5 h-3.5 text-[#79052F]" />
                  <span>{formatDateTime(summary.ticket.eventDate)}</span>
                </div>
                <div className="flex items-center gap-1.5 text-[#5E414C]">
                  <MapPin className="w-3.5 h-3.5 text-[#79052F]" />
                  <span>{summary.ticket.venue}</span>
                </div>
                <div>
                  <p className="text-[#7A5D67]">Cantidad</p>
                  <p className="font-bold tabular-nums">{summary.ticket.quantity}</p>
                </div>
                <div>
                  <p className="text-[#7A5D67]">Precio original</p>
                  <p className="font-bold tabular-nums">
                    {formatSoles(summary.ticket.originalPrice)} c/u
                  </p>
                </div>
              </div>

              {!acceptorIsSeller ? (
                <div className="relative rounded-[16px] overflow-hidden bg-gradient-to-br from-[#79052F]/15 to-[#5A0426]/25 h-32 flex flex-col items-center justify-center text-center p-4 select-none">
                  <div className="absolute inset-0 backdrop-blur-md bg-white/40" />
                  <div className="relative z-10 flex flex-col items-center gap-1.5">
                    <Lock className="w-5 h-5 text-[#79052F]" />
                    <p className="text-xs font-extrabold text-[#79052F] tracking-wide">
                      ENTRADA PROTEGIDA POR GUSGUS
                    </p>
                    <p className="text-[11px] text-[#4E333D]">
                      El archivo o QR real se desbloquea cuando el administrador verifica tu pago.
                    </p>
                  </div>
                </div>
              ) : !user.verified ? (
                <div className="bg-white rounded-[16px] p-4 border border-[#FF3D81]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-5 h-5 text-[#79052F] shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <p className="font-bold text-[#1E0A12]">
                        Verificación requerida para vender entradas
                      </p>
                      <p className="text-[#6B4E58] mt-0.5">
                        Verifica tu identidad en Perfil para poder aceptar este trato de entrada.
                      </p>
                    </div>
                  </div>
                  <TactileButton variant="secondary" onClick={onGoToProfile}>
                    Verificarme
                  </TactileButton>
                </div>
              ) : (
                <div className="space-y-3 pt-2 border-t border-[#79052F]/10">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-bold text-[#4E333D]">
                      Adjunta el archivo o QR privado de la entrada para aceptar
                    </span>
                    <label className="min-h-[52px] px-4 rounded-[14px] border-2 border-dashed border-[#79052F]/25 bg-white flex items-center justify-between gap-3 cursor-pointer">
                      <span className="flex items-center gap-2 text-xs font-semibold text-[#79052F] truncate">
                        <FileText className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          {ticketFileName || 'Adjuntar imagen o PDF de la entrada'}
                        </span>
                      </span>
                      <Camera className="w-4 h-4 text-[#79052F] shrink-0" />
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,application/pdf"
                        onChange={handleTicketFile}
                        className="hidden"
                      />
                    </label>
                  </label>

                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={declarationAccepted}
                      onChange={(e) => setDeclarationAccepted(e.target.checked)}
                      className="mt-1 h-4 w-4 accent-[#79052F]"
                    />
                    <span className="text-xs text-[#5E414C] leading-relaxed">
                      Declaro bajo responsabilidad que esta entrada es legítima, me pertenece y no
                      está ofrecida en otro trato.
                    </span>
                  </label>
                </div>
              )}
            </div>
          )}

          {/* Desglose de pago / cobro según el rol que aceptas */}
          <div className="rounded-[18px] bg-[#F8EFF3] p-4 space-y-2 text-sm">
            <div className="flex justify-between text-[#5E414C]">
              <span>Precio del trato</span>
              <span className="font-semibold tabular-nums">{formatSoles(summary.amount)}</span>
            </div>
            <div className="flex justify-between text-[#5E414C]">
              <span>Tu parte de comisión GusGus (50%)</span>
              <span className="font-semibold tabular-nums">
                {formatSoles(acceptorIsSeller ? summary.sellerFee : summary.buyerFee)}
              </span>
            </div>
            <div className="flex justify-between text-base font-extrabold text-[#79052F] pt-2 border-t border-[#79052F]/12">
              <span>{acceptorIsSeller ? 'Neto que recibirás' : 'Total a pagar en custodia'}</span>
              <span className="tabular-nums">
                {formatSoles(acceptorIsSeller ? summary.sellerNet : summary.buyerTotal)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#6B4E58]">
            <ShieldCheck className="w-4 h-4 text-[#79052F] shrink-0" />
            <span>
              Vence: {formatDateTime(summary.expiresAt)}. El dinero queda retenido y verificado por
              el administrador hasta confirmar la entrega con foto.
            </span>
          </div>

          <TactileButton
            fullWidth
            neonGlow
            disabled={
              accepting ||
              (needsSellerTicket && (!user.verified || !ticketDataUrl || !declarationAccepted))
            }
            onClick={handleAccept}
          >
            {accepting
              ? 'Aceptando trato...'
              : `Aceptar trato como ${acceptorIsSeller ? 'Vendedor' : 'Comprador'}`}
          </TactileButton>
        </div>
      )}
    </div>
  );
}
