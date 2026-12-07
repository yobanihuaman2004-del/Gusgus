import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Bell,
  Bot,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Download,
  Eye,
  Flag,
  Gift,
  ImagePlus,
  Landmark,
  Lock,
  MessageSquare,
  Plus,
  QrCode,
  RotateCcw,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  UserX,
  Users,
  X,
} from 'lucide-react';
import {
  AdminCustody,
  AdminDigitalQr,
  AdminUserRow,
  AppSettings,
  Deal,
  NortConversation,
  NortMessage,
  UserPayoutAccount,
} from '../types';
import {
  apiRequest,
  fileToCompressedDataUrl,
  formatDateTime,
  formatSoles,
  getDealStatusLabel,
} from '../lib/api';
import { ActionSuccessOverlay, SkeletonCard, TactileButton } from './MotionPrimitives';
import { FestiveHollyCorner } from './FestiveDecor';

type AdminTab = 'deals' | 'users' | 'settings' | 'reports';
type DealFilter = 'todos' | 'por_confirmar' | 'en_garantia' | 'desembolso' | 'disputas';

interface DeletionRequestRow {
  id: string;
  user_id: string;
  email: string;
  reason: string;
  status: string;
  admin_note: string | null;
  created_at: string;
  processed_at: string | null;
}

const NORT_QUICK_PROMPTS = [
  'Dame un informe general de usuarios, tratos pendientes, completados y en disputa',
  'Revisa comisiones ganadas, dinero en custodia y movimientos recientes',
  'Analiza alertas y detecta actividad sospechosa o intentos bloqueados',
  'Ayúdame a evaluar las reclamaciones abiertas y cómo resolverlas en GusGus',
  'Resume cómo funciona GusGus y sus reglas como intermediario del dinero',
];

export function AdminPanelView({
  settings,
  festiveMode = true,
  onSettingsUpdated,
  onDealsChanged,
  onSelectDeal,
}: {
  settings: AppSettings;
  festiveMode?: boolean;
  onSettingsUpdated: (s: AppSettings) => void;
  onDealsChanged: () => void;
  onSelectDeal: (deal: Deal) => void;
}) {
  const [tab, setTab] = useState<AdminTab>('deals');
  const [dealFilter, setDealFilter] = useState<DealFilter>('todos');
  const [custodia, setCustodia] = useState<AdminCustody>({
    enCustodia: 0,
    comisionesGanadas: 0,
    totalDesembolsado: 0,
  });
  const [metrics, setMetrics] = useState<any>({});
  const [reports, setReports] = useState<any[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [deletionRequests, setDeletionRequests] = useState<DeletionRequestRow[]>([]);
  const [nortData, setNortData] = useState<any>(null);
  const [nortConversations, setNortConversations] = useState<NortConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [nortMessages, setNortMessages] = useState<NortMessage[]>([]);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [nortQuestion, setNortQuestion] = useState('');
  const [nortAsking, setNortAsking] = useState(false);
  const [supabaseTesting, setSupabaseTesting] = useState(false);
  const [supabaseTestMsg, setSupabaseTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [overlayText, setOverlayText] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Inputs por trato para monto confirmado y operación bancaria (ingreso y desembolso)
  const [depositAmounts, setDepositAmounts] = useState<Record<string, string>>({});
  const [depositOpNumbers, setDepositOpNumbers] = useState<Record<string, string>>({});
  const [opNumbers, setOpNumbers] = useState<Record<string, string>>({});

  // Settings form
  const [banco, setBanco] = useState(settings.banco);
  const [titular, setTitular] = useState(settings.titular);
  const [cci, setCci] = useState(settings.cci);
  const [commissionPct, setCommissionPct] = useState(String(Math.round(settings.commissionRate * 100)));
  const [qrPreview, setQrPreview] = useState<string | null>(settings.qrUrl);
  const [qrUploadDataUrl, setQrUploadDataUrl] = useState<string | null>(null);

  // Digital bank QRs form (Admin)
  const [digitalQrs, setDigitalQrs] = useState<AdminDigitalQr[]>(settings.digitalQrs || []);
  const [dqBankName, setDqBankName] = useState('');
  const [dqAccountLabel, setDqAccountLabel] = useState('');
  const [dqHolderName, setDqHolderName] = useState(settings.titular);
  const [dqDataUrl, setDqDataUrl] = useState<string | null>(null);
  const [savingDigitalQr, setSavingDigitalQr] = useState(false);
  const [copiedAccountKey, setCopiedAccountKey] = useState<string | null>(null);

  useEffect(() => {
    setDigitalQrs(settings.digitalQrs || []);
  }, [settings.digitalQrs]);

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, dl, us, nort, convs, delReqs] = await Promise.all([
        apiRequest('/api/admin/overview'),
        apiRequest<{ deals: Deal[] }>('/api/admin/deals'),
        apiRequest<{ users: AdminUserRow[] }>('/api/admin/users'),
        apiRequest('/api/admin/nort/report'),
        apiRequest<{ conversations: NortConversation[] }>('/api/admin/nort/conversations'),
        apiRequest<{ requests: DeletionRequestRow[] }>('/api/admin/deletion-requests'),
      ]);
      setCustodia(ov.custodia);
      setMetrics(ov.metrics || {});
      setReports(ov.reports || []);
      setDeals(dl.deals || []);
      setUsers(us.users || []);
      setNortData(nort);
      setNortConversations(convs.conversations || []);
      setDeletionRequests(delReqs.requests || []);
    } catch (err: any) {
      setError(err.message || 'No se pudo cargar el panel administrador.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleOpenConversation = async (convId: string) => {
    setLoadingConversation(true);
    setError('');
    try {
      const res = await apiRequest<{ conversation: NortConversation; messages: NortMessage[] }>(
        `/api/admin/nort/conversations/${convId}`
      );
      setActiveConvId(res.conversation.id);
      setNortMessages(res.messages || []);
    } catch (err: any) {
      setError(err.message || 'No se pudo abrir la conversación de NORT II.');
    } finally {
      setLoadingConversation(false);
    }
  };

  const handleDeleteConversation = async (convId: string) => {
    setError('');
    try {
      await apiRequest(`/api/admin/nort/conversations/${convId}`, { method: 'DELETE' });
      setNortConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConvId === convId) {
        setActiveConvId(null);
        setNortMessages([]);
      }
      flashSuccess('Consulta eliminada');
    } catch (err: any) {
      setError(err.message || 'No se pudo eliminar la conversación.');
    }
  };

  const handleAskNort = async (promptText?: string) => {
    const q = (promptText ?? nortQuestion).trim();
    if (!q || nortAsking) return;
    setNortAsking(true);
    setError('');
    try {
      const res = await apiRequest<{
        conversationId: string;
        reply: string;
        messages: NortMessage[];
      }>('/api/admin/nort/ask', {
        method: 'POST',
        body: {
          question: q,
          ...(activeConvId ? { conversationId: activeConvId } : {}),
        },
      });
      setActiveConvId(res.conversationId);
      setNortMessages(res.messages || []);
      if (!promptText) setNortQuestion('');
      const convs = await apiRequest<{ conversations: NortConversation[] }>(
        '/api/admin/nort/conversations'
      );
      setNortConversations(convs.conversations || []);
    } catch (err: any) {
      setError(err.message || 'No se pudo consultar a NORT II.');
    } finally {
      setNortAsking(false);
    }
  };

  const flashSuccess = (msg: string) => {
    setOverlayText(msg);
    setTimeout(() => setOverlayText(null), 950);
  };

  const handleTestSupabase = async () => {
    setSupabaseTesting(true);
    setSupabaseTestMsg(null);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/admin/supabase/test', {
        method: 'POST',
      });
      setSupabaseTestMsg({ ok: res.ok, text: res.message });
      if (res.ok) {
        await loadAll();
      }
    } catch (err: any) {
      setSupabaseTestMsg({
        ok: false,
        text: err.message || 'No se pudo comprobar la conexión con Supabase.',
      });
    } finally {
      setSupabaseTesting(false);
    }
  };

  const handleVerifyPayment = async (deal: Deal) => {
    const rawAmt = (depositAmounts[deal.id] ?? '').trim();
    const parsedAmt = Number(rawAmt);
    if (!rawAmt || !Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      setError('Coloca el monto exacto en soles (S/) que llegó a tu cuenta CCI antes de confirmar.');
      return;
    }
    setError('');
    try {
      const numeroOperacion = (depositOpNumbers[deal.id] || '').trim();
      const res = await apiRequest<{ deal: Deal; custodia: AdminCustody }>(
        `/api/admin/deals/${deal.id}/verify-payment`,
        {
          method: 'POST',
          body: {
            montoConfirmado: parsedAmt,
            ...(numeroOperacion ? { numeroOperacion } : {}),
          },
        }
      );
      setCustodia(res.custodia);
      setDeals((prev) => prev.map((d) => (d.id === deal.id ? res.deal : d)));
      onDealsChanged();
      flashSuccess(`Confirmado ${formatSoles(parsedAmt)} en garantía`);
    } catch (err: any) {
      setError(err.message || 'No se pudo confirmar la llegada del dinero.');
    }
  };

  const handleRelease = async (dealId: string) => {
    const numeroOperacion = (opNumbers[dealId] || '').trim();
    if (numeroOperacion.length < 3) {
      setError('Escribe el número de operación bancaria antes de desembolsar.');
      return;
    }
    setError('');
    try {
      const res = await apiRequest<{ deal: Deal; custodia: AdminCustody }>(
        `/api/admin/deals/${dealId}/release`,
        { method: 'POST', body: { numeroOperacion } }
      );
      setCustodia(res.custodia);
      setDeals((prev) => prev.map((d) => (d.id === dealId ? res.deal : d)));
      onDealsChanged();
      flashSuccess('Desembolso completado');
    } catch (err: any) {
      setError(err.message || 'No se pudo desembolsar.');
    }
  };

  const handleRefund = async (dealId: string) => {
    const numeroOperacion = (opNumbers[dealId] || '').trim();
    if (numeroOperacion.length < 3) {
      setError('Escribe el número de operación de devolución.');
      return;
    }
    setError('');
    try {
      const res = await apiRequest<{ deal: Deal; custodia: AdminCustody }>(
        `/api/admin/deals/${dealId}/refund`,
        { method: 'POST', body: { numeroOperacion, reason: 'Devolución resuelta por GusGus Admin' } }
      );
      setCustodia(res.custodia);
      setDeals((prev) => prev.map((d) => (d.id === dealId ? res.deal : d)));
      onDealsChanged();
      flashSuccess('Devolución ejecutada');
    } catch (err: any) {
      setError(err.message || 'No se pudo devolver.');
    }
  };

  const handleVerifyUser = async (userId: string, verified: boolean) => {
    setError('');
    try {
      await apiRequest(`/api/admin/users/${userId}/verify`, {
        method: 'POST',
        body: { verified },
      });
      setUsers((prev) =>
        prev.map((u) =>
          u.id === userId
            ? { ...u, verified, identityStatus: verified ? 'verificado' : 'rechazado' }
            : u
        )
      );
      flashSuccess(verified ? 'Vendedor verificado' : 'Verificación rechazada');
    } catch (err: any) {
      setError(err.message || 'No se pudo actualizar usuario.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const rate = Number(commissionPct) / 100;
      const updated = await apiRequest<AppSettings>('/api/admin/settings', {
        method: 'PUT',
        body: {
          banco,
          titular,
          cci,
          commissionRate: rate,
          qrDataUrl: qrUploadDataUrl,
        },
      });
      onSettingsUpdated(updated);
      setQrPreview(updated.qrUrl);
      if (updated.digitalQrs) setDigitalQrs(updated.digitalQrs);
      setQrUploadDataUrl(null);
      flashSuccess('Datos de cobro actualizados');
    } catch (err: any) {
      setError(err.message || 'No se pudo guardar configuración.');
    }
  };

  const handleAddDigitalQr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dqDataUrl) {
      setError('Selecciona la imagen del QR de tu banco digital o billetera.');
      return;
    }
    setError('');
    setSavingDigitalQr(true);
    try {
      const res = await apiRequest<{ digitalQrs: AdminDigitalQr[] }>('/api/admin/digital-qrs', {
        method: 'POST',
        body: {
          bankName: dqBankName,
          accountLabel: dqAccountLabel,
          holderName: dqHolderName,
          qrDataUrl: dqDataUrl,
        },
      });
      setDigitalQrs(res.digitalQrs);
      onSettingsUpdated({ ...settings, digitalQrs: res.digitalQrs });
      setDqBankName('');
      setDqAccountLabel('');
      setDqDataUrl(null);
      flashSuccess('QR digital agregado');
    } catch (err: any) {
      setError(err.message || 'No se pudo guardar el QR digital.');
    } finally {
      setSavingDigitalQr(false);
    }
  };

  const handleDeleteDigitalQr = async (qrId: string) => {
    setError('');
    try {
      const res = await apiRequest<{ digitalQrs: AdminDigitalQr[] }>(
        `/api/admin/digital-qrs/${qrId}`,
        { method: 'DELETE' }
      );
      setDigitalQrs(res.digitalQrs);
      onSettingsUpdated({ ...settings, digitalQrs: res.digitalQrs });
      flashSuccess('QR digital eliminado');
    } catch (err: any) {
      setError(err.message || 'No se pudo eliminar el QR.');
    }
  };

  const handleCopyAccount = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedAccountKey(key);
    setTimeout(() => setCopiedAccountKey(null), 1600);
  };

  return (
    <div className="space-y-5">
      <ActionSuccessOverlay visible={Boolean(overlayText)} title={overlayText || ''} />

      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 h-11 w-11 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Evidencia"
            referrerPolicy="no-referrer"
            className="max-h-[88vh] max-w-full rounded-2xl object-contain"
          />
        </div>
      )}

      {/* Tarjeta Custodia GusGus */}
      <div
        className={`relative overflow-hidden rounded-[24px] p-6 text-white shadow-xl space-y-4 ${
          festiveMode
            ? 'bg-gradient-to-br from-[#4C021F] via-[#79052F] to-[#991B1B] border border-[#FDE68A]/40 shadow-[#79052F]/25'
            : 'bg-gradient-to-br from-[#79052F] to-[#5A0426] shadow-[#79052F]/20'
        }`}
      >
        {festiveMode && (
          <Sparkles className="w-5 h-5 text-[#FDE68A] absolute top-5 right-5 opacity-90 animate-twinkle" />
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 pr-8">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-2xl bg-white/15 border border-[#FDE68A]/35 flex items-center justify-center shrink-0">
              <Shield className="w-6 h-6 text-[#FDE68A]" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#FDE68A]">
                {festiveMode
                  ? 'Edición Navideña · Control privado del único administrador'
                  : 'Control central del único administrador'}
              </p>
              <h2 className="text-xl font-extrabold">Custodia GusGus</h2>
            </div>
          </div>
          <span className="text-xs font-medium text-[#FFD3E3]">
            Tratos totales: {metrics.totalDeals ?? 0} · Usuarios activos: {metrics.totalUsers ?? 0}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-white/15">
          <div>
            <p className="text-xs text-[#FFD3E3]">Dinero en custodia</p>
            <p className="text-3xl font-extrabold tabular-nums mt-0.5">
              {formatSoles(custodia.enCustodia)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#FFD3E3]">Comisiones ganadas</p>
            <p className="text-3xl font-extrabold tabular-nums mt-0.5">
              {formatSoles(custodia.comisionesGanadas)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#FFD3E3]">Total desembolsado</p>
            <p className="text-3xl font-extrabold tabular-nums mt-0.5">
              {formatSoles(custodia.totalDesembolsado)}
            </p>
          </div>
        </div>
      </div>

      {/* Aviso obligatorio visible */}
      <div className="bg-[#FFFBEB] border border-[#FCD34D] rounded-[18px] px-4 py-3.5 flex items-center gap-3 text-xs sm:text-sm font-bold text-[#92400E]">
        <Bell className="w-5 h-5 shrink-0 text-[#D97706]" />
        <span>
          Tu cuenta bancaria personal es la intermediaria: verifica siempre en tu banco que el
          dinero llegó antes de confirmar y retenerlo en garantía
        </span>
      </div>

      {error && (
        <div className="rounded-[16px] bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs font-medium text-[#991B1B]">
          {error}
        </div>
      )}

      {/* Sub-navegación admin */}
      <div
        className={`bg-white rounded-[20px] p-1.5 shadow-[0_4px_18px_-6px_rgba(90,4,38,0.08)] grid grid-cols-2 sm:grid-cols-4 gap-1.5 ${
          festiveMode ? 'border border-[#D97706]/25' : ''
        }`}
      >
        {(
          [
            { id: 'deals', label: `Tratos (${deals.length})` },
            { id: 'users', label: `Usuarios (${users.length})` },
            { id: 'settings', label: 'Datos de cobro' },
            { id: 'reports', label: 'NORT II · Privado' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-[44px] px-3 rounded-[14px] text-xs font-bold transition-colors cursor-pointer ${
              tab === t.id
                ? festiveMode
                  ? 'bg-gradient-to-r from-[#79052F] to-[#991B1B] text-white shadow-sm'
                  : 'bg-gradient-to-r from-[#79052F] to-[#5A0426] text-white'
                : 'text-[#6B4E58] hover:bg-[#F8EFF3]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <SkeletonCard rows={5} />
      ) : tab === 'deals' ? (
        <div className="space-y-4">
          {/* Filtros de control para el administrador */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'todos', label: `Todos (${deals.length})` },
                {
                  id: 'por_confirmar',
                  label: `Confirmar depósito (${deals.filter((d) => d.status === 'comprobante_enviado').length})`,
                },
                {
                  id: 'en_garantia',
                  label: `Retenidos en garantía (${deals.filter((d) => ['pago_verificado', 'enviado'].includes(d.status)).length})`,
                },
                {
                  id: 'desembolso',
                  label: `Listos desembolso (${deals.filter((d) => d.status === 'recibido').length})`,
                },
                {
                  id: 'disputas',
                  label: `Disputas (${deals.filter((d) => d.status === 'en_disputa').length})`,
                },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setDealFilter(f.id)}
                className={`min-h-[40px] px-3.5 rounded-[14px] text-xs font-bold transition-colors cursor-pointer ${
                  dealFilter === f.id
                    ? 'bg-[#79052F] text-white'
                    : 'bg-white text-[#5E414C] hover:bg-[#F8EFF3]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {(() => {
            const visibleDeals = deals.filter((d) => {
              if (dealFilter === 'por_confirmar') return d.status === 'comprobante_enviado';
              if (dealFilter === 'en_garantia')
                return ['pago_verificado', 'enviado'].includes(d.status);
              if (dealFilter === 'desembolso') return d.status === 'recibido';
              if (dealFilter === 'disputas') return d.status === 'en_disputa';
              return true;
            });

            if (visibleDeals.length === 0) {
              return (
                <div className="bg-white rounded-[22px] p-6 text-center text-sm text-[#6B4E58]">
                  No hay tratos en esta vista.
                </div>
              );
            }

            return visibleDeals.map((d) => {
              const hasShipping = Boolean(d.shippingProofUrl);
              const hasReceived = d.receivedPhotos.length > 0;
              const canRelease =
                (d.status === 'recibido' && hasShipping && hasReceived) ||
                d.status === 'en_disputa';
              const canRefund = ['pago_verificado', 'enviado', 'recibido', 'en_disputa'].includes(
                d.status
              );
              const isRetained = ['pago_verificado', 'enviado', 'recibido', 'en_disputa'].includes(
                d.status
              );

              return (
                <div
                  key={d.id}
                  className={`relative overflow-hidden bg-white rounded-[22px] p-5 shadow-[0_6px_22px_-6px_rgba(90,4,38,0.08)] space-y-4 ${
                    festiveMode ? 'border border-[#D97706]/25' : ''
                  }`}
                >
                  <FestiveHollyCorner active={festiveMode} />
                  <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      {festiveMode && (
                        <div className="h-9 w-9 rounded-xl bg-[#FDF4F6] border border-[#D97706]/25 flex items-center justify-center shrink-0 mt-0.5 text-[#79052F]">
                          {d.status === 'completado' ? (
                            <CheckCircle2 className="w-4 h-4 text-[#059669]" />
                          ) : (
                            <Gift className="w-4 h-4 text-[#B91C1C]" />
                          )}
                        </div>
                      )}
                      <div>
                        <p className="text-xs font-mono-tabular font-bold text-[#79052F]">
                          {d.code} · {d.kind.toUpperCase()} · Ref {d.referenceCode}
                        </p>
                        <h3 className="text-base font-extrabold text-[#1E0A12] mt-0.5">{d.title}</h3>
                        <p className="text-xs text-[#6B4E58] mt-0.5">
                          Vendedor: {d.seller?.displayName || 'Sin aceptar'} · Comprador:{' '}
                          {d.buyer?.displayName || 'Sin aceptar'} · Estado:{' '}
                          <strong className="text-[#79052F]">{getDealStatusLabel(d.status)}</strong>
                        </p>
                      </div>
                    </div>
                    <div className="text-right space-y-1">
                      <p className="text-base font-extrabold text-[#1E0A12] tabular-nums">
                        {formatSoles(d.confirmedDepositAmount ?? d.buyerTotal)}
                      </p>
                      <p className="text-[11px] text-[#6B4E58] tabular-nums">
                        Neto vendedor: {formatSoles(d.confirmedSellerNet ?? d.sellerNet)} · Com:{' '}
                        {formatSoles(d.commission)}
                      </p>
                      <button
                        type="button"
                        onClick={() => onSelectDeal(d)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#79052F] hover:text-[#FF3D81] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Ver detalle y línea de tiempo</span>
                      </button>
                    </div>
                  </div>

                  {isRetained && (
                    <div className="rounded-[14px] bg-[#ECFDF5] border border-[#A7F3D0] px-3.5 py-2 text-xs font-bold text-[#065F46] flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#059669] shrink-0" />
                      <span>
                        Confirmaste llegada de {formatSoles(d.confirmedDepositAmount ?? d.buyerTotal)}{' '}
                        a tu CCI · Retenido en garantía
                      </span>
                    </div>
                  )}

                  {d.status === 'completado' && (
                    <div className="rounded-[14px] bg-[#ECFDF5] border border-[#A7F3D0] px-3.5 py-2 text-xs font-bold text-[#065F46] flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
                      <span>
                        Desembolsado al vendedor ({formatSoles(d.confirmedSellerNet ?? d.sellerNet)}
                        ) · Dinero retenido en el trato: S/ 0.00
                      </span>
                    </div>
                  )}

                  {/* Fotos de evidencia revisables por Admin */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <PhotoBucketPreview
                      label="Producto"
                      urls={d.photos}
                      onZoom={setLightboxUrl}
                    />
                    <PhotoBucketPreview
                      label="Comprobante pago"
                      urls={d.paymentProofUrl ? [d.paymentProofUrl] : []}
                      onZoom={setLightboxUrl}
                    />
                    <PhotoBucketPreview
                      label="Prueba de envío"
                      urls={d.shippingProofUrl ? [d.shippingProofUrl] : []}
                      onZoom={setLightboxUrl}
                    />
                    <PhotoBucketPreview
                      label="Recepción comprador"
                      urls={d.receivedPhotos}
                      onZoom={setLightboxUrl}
                    />
                  </div>

                  {/* Resumen IA y Envío para el administrador */}
                  {(d.productAnalysis || d.shippingAnalysis || d.shipmentStateLabel) && (
                    <div className="rounded-[16px] bg-[#FCF7F4] border border-[#F1E2E8] p-3.5 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-[#79052F]">Supervisión IA y Envío:</span>
                        {d.productAnalysis && (
                          <span className="px-2 py-0.5 rounded-md bg-white border border-[#79052F]/20 text-[10px] font-extrabold text-[#1E0A12]">
                            Producto: {d.productAnalysis.verdict}
                          </span>
                        )}
                        {d.shippingAnalysis && (
                          <span className="px-2 py-0.5 rounded-md bg-white border border-[#79052F]/20 text-[10px] font-extrabold text-[#1E0A12]">
                            Boleta OCR: {d.shippingAnalysis.verdict}
                          </span>
                        )}
                        {d.shipmentStateLabel && (
                          <span className="px-2 py-0.5 rounded-md bg-[#FFFBEB] border border-[#FCD34D] text-[10px] font-extrabold text-[#92400E]">
                            {d.shipmentStateLabel}
                          </span>
                        )}
                      </div>
                      {d.shippingAnalysis?.adminDetail && (
                        <p className="text-[11px] text-[#4E333D]">
                          OCR completo (Admin): Agencia{' '}
                          <strong>{d.shippingAnalysis.adminDetail.carrierName || 'N/D'}</strong> ·
                          Tracking{' '}
                          <strong className="font-mono-tabular">
                            {d.shippingAnalysis.adminDetail.trackingNumber || 'N/D'}
                          </strong>{' '}
                          · Destinatario{' '}
                          <strong>
                            {d.shippingAnalysis.adminDetail.recipientDetected || 'N/D'}
                          </strong>
                        </p>
                      )}
                    </div>
                  )}

                  {/* Cuentas bancarias y billeteras privadas de las partes (solo visible para el administrador) */}
                  {(d.seller || d.buyer) && (
                    <div className="rounded-[16px] bg-[#FDF4F8] border border-[#79052F]/15 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-[#79052F] flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5" />
                          <span>Cuentas privadas de cobro / devolución (solo tú las ves)</span>
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <AdminPartyAccountsBox
                          title="Para desembolsar al vendedor"
                          accounts={d.sellerPayoutAccounts || []}
                          copiedKey={copiedAccountKey}
                          onCopy={handleCopyAccount}
                          onZoom={setLightboxUrl}
                        />
                        <AdminPartyAccountsBox
                          title="Para devolver al comprador"
                          accounts={d.buyerPayoutAccounts || []}
                          copiedKey={copiedAccountKey}
                          onCopy={handleCopyAccount}
                          onZoom={setLightboxUrl}
                        />
                      </div>
                    </div>
                  )}

                  {d.status === 'comprobante_enviado' && (
                    <div className="pt-3 border-t border-[#F4E6EC] space-y-3">
                      <p className="text-xs font-semibold text-[#5E414C]">
                        Revisa tu CCI (Ref:{' '}
                        <span className="font-mono-tabular font-bold text-[#79052F]">
                          {d.referenceCode}
                        </span>{' '}
                        · Esperado: <strong>{formatSoles(d.buyerTotal)}</strong>) y escribe el monto
                        exacto que llegó para mostrarlo en el panel de los usuarios:
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={depositAmounts[d.id] ?? ''}
                          onChange={(e) =>
                            setDepositAmounts((prev) => ({ ...prev, [d.id]: e.target.value }))
                          }
                          placeholder={`Monto que llegó (ej. ${d.buyerTotal.toFixed(2)})`}
                          className="min-h-[44px] px-4 rounded-xl bg-[#F8EFF3] text-xs font-bold text-[#79052F] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                        />
                        <input
                          type="text"
                          value={depositOpNumbers[d.id] || ''}
                          onChange={(e) =>
                            setDepositOpNumbers((prev) => ({ ...prev, [d.id]: e.target.value }))
                          }
                          placeholder="N° operación CCI (opcional)"
                          className="min-h-[44px] px-4 rounded-xl bg-[#F8EFF3] text-xs font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                        />
                        <TactileButton neonGlow onClick={() => handleVerifyPayment(d)}>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Confirmar llegada</span>
                        </TactileButton>
                      </div>
                    </div>
                  )}

                  {['pago_verificado', 'enviado', 'recibido', 'en_disputa'].includes(d.status) && (
                    <div className="pt-3 border-t border-[#F4E6EC] space-y-3">
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <input
                          type="text"
                          value={opNumbers[d.id] || ''}
                          onChange={(e) =>
                            setOpNumbers((prev) => ({ ...prev, [d.id]: e.target.value }))
                          }
                          placeholder="Número de operación bancaria (CCI)"
                          className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#F8EFF3] text-xs font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                        />
                        <TactileButton
                          disabled={!canRelease}
                          onClick={() => handleRelease(d.id)}
                          title={
                            canRelease
                              ? 'Desembolsar al vendedor'
                              : 'Bloqueado hasta que existan foto de envío y foto de recepción'
                          }
                        >
                          {!canRelease && <Lock className="w-4 h-4" />}
                          <span>Desembolsar</span>
                        </TactileButton>
                        {canRefund && (
                          <TactileButton variant="danger" onClick={() => handleRefund(d.id)}>
                            <RotateCcw className="w-4 h-4" />
                            <span>Devolver</span>
                          </TactileButton>
                        )}
                      </div>
                      {!canRelease && (
                        <p className="text-[11px] text-[#7A5D67] flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-[#79052F]" />
                          Desembolso bloqueado hasta que existan foto de envío del vendedor y
                          confirmación con foto del comprador (o disputa activa).
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            });
          })()}
        </div>
      ) : tab === 'users' ? (
        <div className="space-y-3">
          {users.map((u) => (
            <div
              key={u.id}
              className={`relative overflow-hidden bg-white rounded-[22px] p-5 shadow-[0_6px_22px_-6px_rgba(90,4,38,0.08)] space-y-3 ${
                festiveMode ? 'border border-[#D97706]/25' : ''
              }`}
            >
              <FestiveHollyCorner active={festiveMode} />
              <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#79052F] shrink-0" />
                    <p className="text-sm font-extrabold text-[#1E0A12] truncate">{u.name}</p>
                    {u.verified && <BadgeCheck className="w-4 h-4 text-[#79052F] shrink-0" />}
                  </div>
                  <p className="text-xs text-[#6B4E58] truncate">
                    {u.email} · {u.phone}
                  </p>
                  <p className="text-xs text-[#7A5D67] tabular-nums">
                    Identidad: <strong className="text-[#79052F]">{u.identityStatus}</strong> ·
                    Garantía: {formatSoles(u.balances.enGarantia)} · Cobrado:{' '}
                    {formatSoles(u.balances.cobrado)}
                  </p>
                  <p className="text-[11px] text-[#7A5D67] flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3 text-[#79052F]" />
                      Último acceso: {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : formatDateTime(u.createdAt)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Database className="w-3 h-3 text-[#D97706]" />
                      {u.supabaseSynced ? 'Respaldado en Supabase' : 'Guardado en SQLite local'}
                    </span>
                  </p>
                  {u.identityDocUrl && (
                    <button
                      type="button"
                      onClick={() => setLightboxUrl(u.identityDocUrl)}
                      className="text-xs font-bold text-[#79052F] underline cursor-pointer"
                    >
                      Ver documento de identidad adjunto
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!u.verified ? (
                    <TactileButton onClick={() => handleVerifyUser(u.id, true)}>
                      Verificar vendedor
                    </TactileButton>
                  ) : (
                    <TactileButton variant="outline" onClick={() => handleVerifyUser(u.id, false)}>
                      Revocar verificación
                    </TactileButton>
                  )}
                </div>
              </div>

              {/* Cuentas bancarias y billeteras privadas del usuario (solo admin) */}
              <div className="pt-3 border-t border-[#F4E6EC]">
                <AdminPartyAccountsBox
                  title="Cuentas bancarias y billeteras digitales registradas"
                  accounts={u.payoutAccounts || []}
                  copiedKey={copiedAccountKey}
                  onCopy={handleCopyAccount}
                  onZoom={setLightboxUrl}
                />
              </div>
            </div>
          ))}

          {/* Solicitudes de eliminación de cuenta y datos */}
          <div
            className={`relative overflow-hidden bg-white rounded-[22px] p-5 shadow-[0_6px_22px_-6px_rgba(90,4,38,0.08)] space-y-3 ${
              festiveMode ? 'border border-[#D97706]/25' : ''
            }`}
          >
            <div className="flex items-center gap-2">
              <UserX className="w-4 h-4 text-[#991B1B]" />
              <h3 className="text-sm font-extrabold text-[#1E0A12]">
                Solicitudes legítimas de eliminación de cuenta ({deletionRequests.length})
              </h3>
            </div>
            {deletionRequests.length === 0 ? (
              <p className="text-xs text-[#6B4E58]">
                Ningún usuario ha solicitado eliminar su cuenta. Las cuentas nunca se eliminan automáticamente al cerrar sesión o desinstalar GusGus.
              </p>
            ) : (
              <div className="divide-y divide-[#F4E6EC]">
                {deletionRequests.map((reqRow) => (
                  <div key={reqRow.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-[#1E0A12]">{reqRow.email}</p>
                      <p className="text-[#5E414C] mt-0.5">{reqRow.reason}</p>
                      {reqRow.admin_note && (
                        <p className="text-[11px] text-[#7A5D67] mt-0.5">{reqRow.admin_note}</p>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-[#79052F] uppercase text-[11px]">
                        {reqRow.status}
                      </span>
                      <p className="text-[11px] text-[#8C6E79]">{formatDateTime(reqRow.created_at)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : tab === 'settings' ? (
        <div className="space-y-5 max-w-2xl">
          <form
            onSubmit={handleSaveSettings}
            className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4 ${
              festiveMode ? 'border border-[#D97706]/25' : ''
            }`}
          >
            <FestiveHollyCorner active={festiveMode} />
            <div className="relative z-10 flex items-center gap-2.5">
              <Building2 className="w-5 h-5 text-[#79052F] shrink-0" />
              <h3 className="text-base font-extrabold text-[#1E0A12]">
                Datos de cobro del intermediario y tasa de comisión
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-[#4E333D]">Banco</span>
                <input
                  type="text"
                  required
                  value={banco}
                  onChange={(e) => setBanco(e.target.value)}
                  className="w-full min-h-[46px] px-4 rounded-[14px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-[#4E333D]">Titular de la cuenta</span>
                <input
                  type="text"
                  required
                  value={titular}
                  onChange={(e) => setTitular(e.target.value)}
                  className="w-full min-h-[46px] px-4 rounded-[14px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-[#4E333D]">Número de CCI (20 dígitos)</span>
                <input
                  type="text"
                  required
                  maxLength={20}
                  value={cci}
                  onChange={(e) => setCci(e.target.value.replace(/\D/g, '').slice(0, 20))}
                  className="w-full min-h-[46px] px-4 rounded-[14px] bg-[#F8EFF3] font-mono-tabular text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-[#4E333D]">Comisión GusGus (%)</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  step={0.5}
                  required
                  value={commissionPct}
                  onChange={(e) => setCommissionPct(e.target.value)}
                  className="w-full min-h-[46px] px-4 rounded-[14px] bg-[#F8EFF3] text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                />
              </label>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-bold text-[#4E333D]">Imagen del código QR principal</span>
              <label className="block rounded-[18px] border-2 border-dashed border-[#79052F]/25 bg-[#F8EFF3] p-4 text-center cursor-pointer">
                {qrUploadDataUrl || qrPreview ? (
                  <img
                    src={qrUploadDataUrl || qrPreview || ''}
                    alt="QR de cobro"
                    referrerPolicy="no-referrer"
                    className="max-h-48 mx-auto rounded-xl object-contain bg-white p-2"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-[#79052F]">
                    <ImagePlus className="w-6 h-6" />
                    <span className="text-xs font-bold">Subir QR principal desde galería</span>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setQrUploadDataUrl(await fileToCompressedDataUrl(f, 900));
                  }}
                  className="hidden"
                />
              </label>
            </div>

            <TactileButton type="submit" neonGlow>
              Guardar datos de cobro y comisión
            </TactileButton>
          </form>

          {/* QRs de bancos digitales y billeteras del administrador */}
          <div
            className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4 ${
              festiveMode ? 'border border-[#D97706]/25' : ''
            }`}
          >
            <FestiveHollyCorner active={festiveMode} />
            <div className="relative z-10 flex items-start gap-2.5">
              <QrCode className="w-5 h-5 text-[#79052F] mt-0.5 shrink-0" />
              <div>
                <h3 className="text-base font-extrabold text-[#1E0A12]">
                  QRs de bancos digitales y billeteras del administrador
                </h3>
                <p className="text-xs text-[#6B4E58] mt-0.5">
                  Agrega QRs de Yape, Plin, Interbank, BBVA, BCP, Agora u otros bancos digitales donde
                  recibes y retienes el dinero del comprador.
                </p>
              </div>
            </div>

            {digitalQrs.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {digitalQrs.map((dq) => (
                  <div
                    key={dq.id}
                    className="rounded-[18px] bg-[#F8EFF3] p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => setLightboxUrl(dq.qrUrl)}
                        className="h-14 w-14 rounded-xl bg-white p-1 border border-[#79052F]/15 shrink-0 cursor-pointer"
                        title="Ampliar QR"
                      >
                        <img
                          src={dq.qrUrl}
                          alt={`QR ${dq.bankName}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      </button>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#79052F] truncate">{dq.bankName}</p>
                        {dq.accountLabel && (
                          <p className="text-xs font-mono-tabular font-bold text-[#1E0A12] truncate">
                            {dq.accountLabel}
                          </p>
                        )}
                        {dq.holderName && (
                          <p className="text-[11px] text-[#6B4E58] truncate">{dq.holderName}</p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteDigitalQr(dq.id)}
                      aria-label={`Eliminar QR ${dq.bankName}`}
                      className="h-10 w-10 rounded-xl bg-white text-[#B91C1C] hover:bg-[#FEF2F2] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddDigitalQr} className="pt-3 border-t border-[#F4E6EC] space-y-3">
              <p className="text-xs font-bold text-[#4E333D]">Agregar nuevo QR digital</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={dqBankName}
                  onChange={(e) => setDqBankName(e.target.value)}
                  placeholder="Banco digital o billetera (ej. Yape, Plin, Interbank)"
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#F8EFF3] text-xs focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                />
                <input
                  type="text"
                  value={dqAccountLabel}
                  onChange={(e) => setDqAccountLabel(e.target.value)}
                  placeholder="Celular o N° cuenta (opcional)"
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#F8EFF3] font-mono-tabular text-xs focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                />
              </div>
              <input
                type="text"
                value={dqHolderName}
                onChange={(e) => setDqHolderName(e.target.value)}
                placeholder="Titular visible en el QR (opcional)"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8EFF3] text-xs focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
              />
              <label className="block rounded-[16px] border-2 border-dashed border-[#79052F]/25 bg-[#F8EFF3] p-4 text-center cursor-pointer">
                {dqDataUrl ? (
                  <img
                    src={dqDataUrl}
                    alt="Vista previa QR digital"
                    className="max-h-40 mx-auto rounded-xl object-contain bg-white p-2"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1 text-[#79052F]">
                    <ImagePlus className="w-5 h-5" />
                    <span className="text-xs font-bold">Seleccionar imagen QR del banco digital</span>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setDqDataUrl(await fileToCompressedDataUrl(f, 900));
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
              <TactileButton type="submit" variant="secondary" disabled={savingDigitalQr || !dqDataUrl}>
                {savingDigitalQr ? 'Guardando QR...' : 'Agregar QR digital'}
              </TactileButton>
            </form>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* NORT II: Resumen Privado del Administrador */}
          <div
            className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4 ${
              festiveMode ? 'border border-[#D97706]/25' : ''
            }`}
          >
            <FestiveHollyCorner active={festiveMode} />
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-[#79052F] to-[#991B1B] text-[#FDE68A] flex items-center justify-center shrink-0 shadow-sm">
                  <Bot className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#79052F]">
                    NORT II · Asistente Privado del Administrador
                  </p>
                  <h3 className="text-base font-extrabold text-[#1E0A12]">
                    Inteligencia administrativa, supervisión y reportes
                  </h3>
                </div>
              </div>
              <TactileButton
                variant="secondary"
                onClick={() => {
                  const giros = nortData?.recentGiros || [];
                  const rows = [
                    ['Codigo', 'Titulo', 'Tipo', 'Monto_Soles', 'Operacion', 'Usuario', 'Fecha'].join(','),
                    ...giros.map((g: any) =>
                      [
                        g.code,
                        `"${String(g.title || '').replace(/"/g, '""')}"`,
                        g.tipo,
                        Number(g.monto || 0).toFixed(2),
                        g.operacion || '',
                        `"${String(g.user_name || '').replace(/"/g, '""')}"`,
                        g.created_at,
                      ].join(',')
                    ),
                  ];
                  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `nort-ii-giros-gusgus.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="min-h-[42px] py-2 text-xs"
              >
                <Download className="w-4 h-4" />
                <span>Exportar giros CSV</span>
              </TactileButton>
            </div>

            {/* Estado real de persistencia Supabase + SQLite */}
            <div
              className={`rounded-[16px] px-4 py-3.5 text-xs space-y-2.5 ${
                nortData?.supabaseStatus?.configured && nortData?.supabaseStatus?.clientConfigured
                  ? 'bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46]'
                  : 'bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold">
                  <Database className="w-4 h-4 shrink-0" />
                  <span>
                    {nortData?.supabaseStatus?.configured && nortData?.supabaseStatus?.clientConfigured
                      ? 'Persistencia permanente conectada con Supabase Auth + profiles'
                      : 'Modo local SQLite activo: configura los secretos de Supabase para que las cuentas nunca se pierdan al actualizar o reiniciar.'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={supabaseTesting}
                  onClick={handleTestSupabase}
                  className="min-h-[34px] px-3 rounded-xl bg-white border border-current/20 font-bold text-[11px] cursor-pointer disabled:opacity-50"
                >
                  {supabaseTesting ? 'Comprobando...' : 'Probar y sincronizar Supabase'}
                </button>
              </div>
              {(!nortData?.supabaseStatus?.configured || !nortData?.supabaseStatus?.clientConfigured) && (
                <p className="text-[11px] leading-relaxed">
                  Variables requeridas en <strong>Settings &gt; Secrets</strong>:{' '}
                  <span className="font-mono-tabular">
                    SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
                  </span>{' '}
                  + ejecutar <span className="font-mono-tabular">supabase/schema.sql</span> en el SQL Editor de Supabase.
                </p>
              )}
              {supabaseTestMsg && (
                <p
                  className={`text-[11px] font-bold rounded-xl px-3 py-2 bg-white border ${
                    supabaseTestMsg.ok
                      ? 'border-[#A7F3D0] text-[#065F46]'
                      : 'border-[#FECACA] text-[#991B1B]'
                  }`}
                >
                  {supabaseTestMsg.text}
                </p>
              )}
              <div className="text-[11px] font-semibold">
                Solicitudes de baja: {nortData?.financial?.pendingDeletionRequests ?? 0}
              </div>
            </div>

            {/* Estadísticas generales supervisadas por NORT II */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <MetricBox
                label="Usuarios registrados"
                value={nortData?.financial?.totalUsers ?? users.length}
              />
              <MetricBox
                label="Tratos pendientes"
                value={nortData?.financial?.pendientesCount ?? metrics.pendingPayments ?? 0}
              />
              <MetricBox
                label="En custodia activa"
                value={nortData?.financial?.enCustodiaCount ?? 0}
              />
              <MetricBox
                label="Tratos completados"
                value={nortData?.financial?.completadosCount ?? 0}
              />
              <MetricBox
                label="Disputas abiertas"
                value={nortData?.financial?.disputasCount ?? metrics.openDisputes ?? 0}
              />
              <MetricBox
                label="Pagos por verificar"
                value={metrics.pendingPayments ?? 0}
              />
              <MetricBox
                label="Listos para desembolso"
                value={metrics.readyToRelease ?? 0}
              />
              <MetricBox
                label="Ataques bloqueados"
                value={nortData?.security?.blockedCount ?? 0}
              />
            </div>

            {nortData?.financial && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                <div className="bg-[#F8EFF3] rounded-[16px] p-3.5">
                  <p className="text-[#7A5D67]">Volumen ventas completadas</p>
                  <p className="text-lg font-extrabold text-[#1E0A12] tabular-nums mt-0.5">
                    {formatSoles(nortData.financial.volumenCompletado)}
                  </p>
                </div>
                <div className="bg-[#F8EFF3] rounded-[16px] p-3.5">
                  <p className="text-[#7A5D67]">Volumen productos</p>
                  <p className="text-lg font-extrabold text-[#79052F] tabular-nums mt-0.5">
                    {formatSoles(nortData.financial.volumenProductos)}
                  </p>
                </div>
                <div className="bg-[#F8EFF3] rounded-[16px] p-3.5">
                  <p className="text-[#7A5D67]">Volumen entradas</p>
                  <p className="text-lg font-extrabold text-[#79052F] tabular-nums mt-0.5">
                    {formatSoles(nortData.financial.volumenEntradas)}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Chat privado con historial persistente de NORT II */}
          <div
            className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4 ${
              festiveMode ? 'border border-[#D97706]/25' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#79052F]">
                  Conversación privada · Solo administrador autorizado
                </p>
                <h3 className="text-base font-extrabold text-[#1E0A12]">
                  Consultar a NORT II con historial guardado
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveConvId(null);
                  setNortMessages([]);
                }}
                className="min-h-[38px] px-3 rounded-xl bg-[#F8EFF3] text-[#79052F] hover:bg-[#f2e2e8] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nueva consulta</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Lista de conversaciones persistentes */}
              <div className="lg:col-span-4 bg-[#FCF7F4] rounded-[18px] border border-[#F1E2E8] p-3 space-y-2 max-h-[380px] overflow-y-auto">
                <p className="text-[11px] font-extrabold text-[#4E333D] flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-[#79052F]" />
                  <span>Historial guardado ({nortConversations.length})</span>
                </p>
                {nortConversations.length === 0 ? (
                  <p className="text-xs text-[#7A5D67] py-2">
                    Aún no hay consultas guardadas. Inicia una nueva conversación con NORT II.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {nortConversations.map((c) => (
                      <div
                        key={c.id}
                        className={`rounded-xl p-2.5 flex items-start justify-between gap-2 transition-colors ${
                          activeConvId === c.id
                            ? 'bg-gradient-to-r from-[#79052F] to-[#991B1B] text-white'
                            : 'bg-white text-[#1E0A12] border border-[#F1E2E8] hover:bg-[#F8EFF3]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenConversation(c.id)}
                          className="text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <p className="text-xs font-bold truncate">{c.title}</p>
                          <p
                            className={`text-[10px] mt-0.5 ${
                              activeConvId === c.id ? 'text-[#FDE68A]' : 'text-[#7A5D67]'
                            }`}
                          >
                            {c.message_count ?? 0} mensajes · {formatDateTime(c.updated_at)}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteConversation(c.id)}
                          aria-label="Eliminar conversación"
                          className={`p-1 rounded-lg shrink-0 cursor-pointer ${
                            activeConvId === c.id
                              ? 'text-white/80 hover:text-white'
                              : 'text-[#B91C1C] hover:bg-[#FEF2F2]'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Hilo activo de mensajes */}
              <div className="lg:col-span-8 flex flex-col justify-between bg-[#F8EFF3] rounded-[18px] p-4 space-y-3 min-h-[340px]">
                {/* Preguntas rápidas */}
                <div className="flex flex-wrap gap-1.5">
                  {NORT_QUICK_PROMPTS.map((qText, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={nortAsking}
                      onClick={() => handleAskNort(qText)}
                      className="px-2.5 py-1.5 rounded-xl bg-white border border-[#79052F]/15 text-[11px] font-semibold text-[#79052F] hover:bg-[#FDF4F6] text-left cursor-pointer disabled:opacity-50"
                    >
                      {qText}
                    </button>
                  ))}
                </div>

                {/* Historial de mensajes */}
                <div className="flex-1 bg-white rounded-[16px] p-3.5 space-y-3 max-h-[300px] overflow-y-auto border border-[#F1E2E8]">
                  {loadingConversation ? (
                    <p className="text-xs text-[#6B4E58]">Cargando historial de consulta...</p>
                  ) : nortMessages.length === 0 ? (
                    <div className="text-xs text-[#6B4E58] space-y-1 py-4 text-center">
                      <p className="font-bold text-[#79052F]">NORT II listo para asistirte</p>
                      <p>
                        Consulta usuarios, estadísticas, comisiones, actividad sospechosa,
                        reclamaciones o reglas operativas de GusGus. Todo queda guardado en tu historial.
                      </p>
                    </div>
                  ) : (
                    nortMessages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-[14px] px-3.5 py-2.5 text-xs leading-relaxed ${
                          m.role === 'admin'
                            ? 'bg-gradient-to-r from-[#79052F] to-[#991B1B] text-white ml-6'
                            : 'bg-[#FCF7F4] border border-[#F1E2E8] text-[#1E0A12] mr-4'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span
                            className={`text-[10px] font-extrabold uppercase ${
                              m.role === 'admin' ? 'text-[#FDE68A]' : 'text-[#79052F]'
                            }`}
                          >
                            {m.role === 'admin' ? 'Administrador' : 'NORT II'}
                          </span>
                          <span
                            className={`text-[10px] ${
                              m.role === 'admin' ? 'text-white/75' : 'text-[#8C6E79]'
                            }`}
                          >
                            {formatDateTime(m.created_at)}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap">{m.content}</p>
                      </div>
                    ))
                  )}
                </div>

                {/* Caja de envío */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAskNort();
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    value={nortQuestion}
                    onChange={(e) => setNortQuestion(e.target.value)}
                    placeholder="Escribe tu consulta privada para NORT II..."
                    className="flex-1 min-h-[44px] px-4 rounded-xl bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                  />
                  <TactileButton
                    type="submit"
                    neonGlow
                    disabled={nortAsking || !nortQuestion.trim()}
                    className="min-h-[44px] py-2 text-xs"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{nortAsking ? 'Analizando...' : 'Enviar a NORT II'}</span>
                  </TactileButton>
                </form>
              </div>
            </div>
          </div>

          {/* Informe administrativo en tiempo real, giros recientes y reclamaciones */}
          <div
            className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4 ${
              festiveMode ? 'border border-[#D97706]/25' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-[#1E0A12]">
                  Informe administrativo y movimientos recientes
                </h3>
                <p className="text-xs text-[#6B4E58]">
                  Resumen ejecutivo en vivo, comisiones, movimientos en custodia y disputas activas
                </p>
              </div>
              {nortData?.adminSummaryText && (
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(nortData.adminSummaryText);
                    flashSuccess('Informe copiado');
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-[#F8EFF3] text-[#79052F] hover:bg-[#f2e2e8] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar informe</span>
                </button>
              )}
            </div>

            {nortData?.adminSummaryText && (
              <pre className="rounded-[16px] bg-[#FCF7F4] border border-[#F1E2E8] p-3.5 text-[11px] font-mono-tabular text-[#1E0A12] whitespace-pre-wrap leading-relaxed">
                {nortData.adminSummaryText}
              </pre>
            )}

            {/* Estado de integraciones externas */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
              <div
                className={`rounded-xl px-3.5 py-2.5 border ${
                  nortData?.externalStatus?.supabaseConfigured
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                    : 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]'
                }`}
              >
                <p className="font-extrabold">Supabase</p>
                <p className="text-[11px] mt-0.5">
                  {nortData?.externalStatus?.supabaseConfigured
                    ? 'Conectado y sincronizado'
                    : 'Pendiente en Secrets'}
                </p>
              </div>
              <div
                className={`rounded-xl px-3.5 py-2.5 border ${
                  nortData?.externalStatus?.geminiConfigured
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                    : 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]'
                }`}
              >
                <p className="font-extrabold">IA NORT II / GUSS</p>
                <p className="text-[11px] mt-0.5">
                  {nortData?.externalStatus?.geminiConfigured
                    ? 'GEMINI_API_KEY activa'
                    : 'Falta GEMINI_API_KEY'}
                </p>
              </div>
              <div
                className={`rounded-xl px-3.5 py-2.5 border ${
                  nortData?.externalStatus?.smtpConfigured
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                    : 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]'
                }`}
              >
                <p className="font-extrabold">Correo SMTP OTP</p>
                <p className="text-[11px] mt-0.5">
                  {nortData?.externalStatus?.smtpConfigured
                    ? 'Envío real activo'
                    : 'Modo vista previa'}
                </p>
              </div>
              <div
                className={`rounded-xl px-3.5 py-2.5 border ${
                  nortData?.externalStatus?.carrierConfigured
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                    : 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]'
                }`}
              >
                <p className="font-extrabold">Transportistas API</p>
                <p className="text-[11px] mt-0.5">
                  {nortData?.externalStatus?.carrierConfigured
                    ? 'Seguimiento oficial activo'
                    : 'Solo revisión visual/OCR'}
                </p>
              </div>
              <div
                className={`rounded-xl px-3.5 py-2.5 border ${
                  nortData?.externalStatus?.izipayEnabled
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                    : 'bg-[#F8EFF3] border-[#79052F]/20 text-[#4E333D]'
                }`}
              >
                <p className="font-extrabold">Izipay / EasyPay</p>
                <p className="text-[11px] mt-0.5">
                  {nortData?.externalStatus?.izipayEnabled
                    ? 'Pasarela habilitada'
                    : 'Deshabilitado (solo CCI/QR)'}
                </p>
              </div>
            </div>

            {/* Supervisión IA y Envíos sin confirmación oficial */}
            {nortData?.aiOverview && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                <div className="rounded-[16px] bg-[#FCF7F4] border border-[#F1E2E8] p-3.5 space-y-2">
                  <p className="font-extrabold text-[#79052F]">
                    Revisiones IA recientes ({nortData.aiOverview.totalAnalyses ?? 0} ·{' '}
                    {nortData.aiOverview.inconsistenciesCount ?? 0} con alerta)
                  </p>
                  {(nortData.aiOverview.recentAnalyses || []).length === 0 ? (
                    <p className="text-[#6B4E58]">Aún no hay análisis visuales o OCR registrados.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-[180px] overflow-y-auto">
                      {nortData.aiOverview.recentAnalyses.slice(0, 8).map((a: any) => (
                        <div key={a.id} className="bg-white rounded-xl px-3 py-2 border border-[#F1E2E8]">
                          <p className="font-bold text-[#1E0A12]">
                            {a.code} · {a.analysis_type} · {a.verdict}
                          </p>
                          <p className="text-[11px] text-[#5E414C] truncate">{a.motivo}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-[16px] bg-[#FCF7F4] border border-[#F1E2E8] p-3.5 space-y-2">
                  <p className="font-extrabold text-[#92400E]">
                    Envíos sin confirmación oficial del transportista (
                    {nortData.aiOverview.unconfirmedShipmentsCount ?? 0})
                  </p>
                  {(nortData.aiOverview.unconfirmedShipments || []).length === 0 ? (
                    <p className="text-[#6B4E58]">No hay envíos pendientes de confirmación oficial.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-[180px] overflow-y-auto">
                      {nortData.aiOverview.unconfirmedShipments.map((s: any) => (
                        <div key={s.id} className="bg-white rounded-xl px-3 py-2 border border-[#F1E2E8]">
                          <p className="font-bold text-[#1E0A12]">
                            {s.code} · {s.shipping_carrier || 'Sin agencia'} · {s.shipment_state}
                          </p>
                          <p className="text-[11px] text-[#5E414C] truncate">
                            {s.carrier_status_detail || 'Solo revisión visual/documental'}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Disputas / Reclamaciones abiertas */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#4E333D]">
                Reclamaciones y disputas abiertas ({(nortData?.disputesList || []).length})
              </p>
              {(nortData?.disputesList || []).length === 0 ? (
                <p className="text-xs text-[#6B4E58]">No hay disputas abiertas actualmente.</p>
              ) : (
                <div className="divide-y divide-[#F4E6EC] rounded-[16px] bg-[#FCF7F4] border border-[#F1E2E8] px-3.5">
                  {nortData.disputesList.map((disp: any) => (
                    <div key={disp.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-[#991B1B] truncate">
                          {disp.code} · {disp.title}
                        </p>
                        <p className="text-[11px] text-[#6B4E58]">
                          Actualizado: {formatDateTime(disp.updatedAt)}
                        </p>
                      </div>
                      <span className="font-extrabold text-[#1E0A12] tabular-nums shrink-0">
                        {formatSoles(disp.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Últimos giros y comisiones */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#4E333D]">
                Últimos movimientos de custodia y comisiones ({(nortData?.recentGiros || []).length})
              </p>
              {(nortData?.recentGiros || []).length === 0 ? (
                <p className="text-xs text-[#6B4E58]">Aún no hay movimientos registrados.</p>
              ) : (
                <div className="divide-y divide-[#F4E6EC] max-h-[260px] overflow-y-auto rounded-[16px] bg-[#FCF7F4] border border-[#F1E2E8] px-3.5">
                  {nortData.recentGiros.map((g: any) => (
                    <div key={g.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-[#1E0A12] truncate">
                          {g.code} · {g.tipo.replace(/_/g, ' ')} · {g.user_name}
                        </p>
                        <p className="text-[11px] text-[#6B4E58] truncate">
                          {g.title} {g.operacion ? `· Op: ${g.operacion}` : ''}
                        </p>
                      </div>
                      <span className="font-extrabold text-[#79052F] tabular-nums shrink-0">
                        {formatSoles(g.monto)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Alertas y detección de actividad sospechosa */}
          <div
            className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4 ${
              festiveMode ? 'border border-[#D97706]/25' : ''
            }`}
          >
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0" />
              <div>
                <h3 className="text-base font-extrabold text-[#1E0A12]">
                  Alertas y actividad sospechosa
                </h3>
                <p className="text-xs text-[#6B4E58]">
                  Monitoreo en tiempo real de accesos no autorizados, disputas, pagos pendientes y movimientos
                </p>
              </div>
            </div>

            {(nortData?.security?.alerts || []).length === 0 ? (
              <div className="rounded-[16px] bg-[#ECFDF5] border border-[#A7F3D0] px-4 py-3 text-xs font-semibold text-[#065F46]">
                Sin alertas sospechosas activas en este momento.
              </div>
            ) : (
              <div className="space-y-2.5">
                {nortData.security.alerts.map((al: any, i: number) => (
                  <div
                    key={i}
                    className={`rounded-[16px] px-4 py-3 text-xs border ${
                      al.level === 'alta'
                        ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                        : al.level === 'media'
                          ? 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]'
                          : 'bg-[#F8EFF3] border-[#F1E2E8] text-[#4E333D]'
                    }`}
                  >
                    <p className="font-extrabold">
                      [{String(al.level || 'info').toUpperCase()}] {al.title}
                    </p>
                    <p className="mt-0.5">{al.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* NORT II: Escudo de Ciberseguridad */}
          <div
            className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4 ${
              festiveMode ? 'border border-[#D97706]/25' : ''
            }`}
          >
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-[#79052F] shrink-0" />
              <div>
                <h3 className="text-base font-extrabold text-[#1E0A12]">
                  Escudo cibernético NORT II
                </h3>
                <p className="text-xs text-[#6B4E58]">
                  Defensa activa contra ráfagas DDoS, inyecciones XSS/SQLi y accesos no autorizados
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {(nortData?.security?.protectionsActive || []).map((rule: string, idx: number) => (
                <div
                  key={idx}
                  className="bg-[#F8EFF3] rounded-xl px-3.5 py-2.5 flex items-center gap-2 text-[#1E0A12] font-semibold"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
                  <span>{rule}</span>
                </div>
              ))}
            </div>

            <div className="space-y-2 pt-2">
              <p className="text-xs font-bold text-[#4E333D]">
                Registro de eventos de seguridad detectados
              </p>
              {(nortData?.security?.events || []).length === 0 ? (
                <p className="text-xs text-[#6B4E58]">
                  Sin intentos de ataque detectados hasta el momento.
                </p>
              ) : (
                <div className="divide-y divide-[#F4E6EC]">
                  {nortData.security.events.map((ev: any) => (
                    <div key={ev.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                      <div>
                        <p className="font-bold text-[#1E0A12]">
                          {ev.tipo.replace(/_/g, ' ')} ·{' '}
                          <span className="font-mono-tabular text-[#79052F]">{ev.ip_masked}</span>
                        </p>
                        <p className="text-[#5E414C]">{ev.detail}</p>
                      </div>
                      <span className="text-[11px] font-semibold text-[#B91C1C] shrink-0">
                        {ev.blocked ? 'Bloqueado' : 'Registrado'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Reportes de usuarios */}
          <div className="bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-3">
            <h3 className="text-sm font-extrabold text-[#1E0A12]">Reportes recientes de usuarios</h3>
            {reports.length === 0 ? (
              <p className="text-xs text-[#6B4E58]">No hay reportes registrados.</p>
            ) : (
              <div className="divide-y divide-[#F4E6EC]">
                {reports.map((r) => (
                  <div key={r.id} className="py-3 flex items-start gap-3">
                    <Flag className="w-4 h-4 text-[#B91C1C] mt-0.5 shrink-0" />
                    <div className="text-xs">
                      <p className="font-bold text-[#1E0A12]">
                        {r.code} · {r.title}
                      </p>
                      <p className="text-[#5E414C] mt-0.5">{r.reason}</p>
                      <p className="text-[#8C6E79] mt-0.5">
                        Reportado por {r.reporter_name} · {formatDateTime(r.created_at)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function PhotoBucketPreview({
  label,
  urls,
  onZoom,
}: {
  label: string;
  urls: string[];
  onZoom: (url: string) => void;
}) {
  return (
    <div className="bg-[#F8EFF3] rounded-[14px] p-2.5 space-y-1.5">
      <p className="text-[11px] font-bold text-[#4E333D] truncate">{label}</p>
      {urls.length === 0 ? (
        <div className="h-14 rounded-lg bg-white/70 flex items-center justify-center text-[10px] text-[#9E7E89]">
          Sin foto
        </div>
      ) : (
        <div className="flex gap-1.5 overflow-x-auto">
          {urls.map((u, i) => (
            <button
              key={i}
              type="button"
              onClick={() => onZoom(u)}
              className="h-14 w-14 rounded-lg overflow-hidden shrink-0 border border-[#79052F]/15 cursor-pointer"
            >
              <img
                src={u}
                alt={label}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function MetricBox({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-[#F8EFF3] rounded-[16px] p-3.5">
      <p className="text-[11px] text-[#7A5D67]">{label}</p>
      <p className="text-2xl font-extrabold text-[#79052F] tabular-nums mt-0.5">{value}</p>
    </div>
  );
}

function AdminPartyAccountsBox({
  title,
  accounts,
  copiedKey,
  onCopy,
  onZoom,
}: {
  title: string;
  accounts: UserPayoutAccount[];
  copiedKey: string | null;
  onCopy: (key: string, text: string) => void;
  onZoom: (url: string) => void;
}) {
  return (
    <div className="rounded-[12px] bg-white p-3 space-y-2 border border-[#F1E2E8]">
      <p className="text-[11px] font-bold text-[#4E333D]">{title}</p>
      {accounts.length === 0 ? (
        <p className="text-[11px] text-[#8C6E79]">Sin cuentas registradas todavía.</p>
      ) : (
        <div className="space-y-1.5">
          {accounts.map((acc) => (
            <div
              key={acc.id}
              className="rounded-lg bg-[#F8EFF3] px-2.5 py-2 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                {acc.qrUrl ? (
                  <button
                    type="button"
                    onClick={() => onZoom(acc.qrUrl!)}
                    className="h-9 w-9 rounded-md bg-white p-0.5 shrink-0 cursor-pointer"
                    title="Ver QR"
                  >
                    <img
                      src={acc.qrUrl}
                      alt={`QR ${acc.institution}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </button>
                ) : acc.accountType === 'billetera_digital' ? (
                  <Smartphone className="w-4 h-4 text-[#79052F] shrink-0" />
                ) : (
                  <Landmark className="w-4 h-4 text-[#79052F] shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-[#1E0A12] truncate">
                    {acc.institution} · {acc.holderName}
                  </p>
                  <p className="text-[11px] font-mono-tabular font-bold text-[#79052F] truncate">
                    {acc.accountNumber}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onCopy(acc.id, acc.accountNumber)}
                className="h-8 px-2 rounded-lg bg-white text-[#79052F] text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedKey === acc.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === acc.id ? 'Copiado' : 'Copiar'}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
