import React, { useState } from 'react';
import { Building2, Check, Copy, ImagePlus, QrCode, ShieldCheck, Smartphone, Sparkles, Upload, X } from 'lucide-react';
import { AppSettings, Deal } from '../types';
import { apiRequest, fileToCompressedDataUrl, formatSoles } from '../lib/api';
import { ActionSuccessOverlay, TactileButton } from './MotionPrimitives';
import {
  FestiveHollyCorner,
  FestivePanelBanner,
} from './FestiveDecor';

export function PaymentView({
  deal,
  settings,
  festiveMode = true,
  onProofUploaded,
}: {
  deal: Deal;
  settings: AppSettings;
  festiveMode?: boolean;
  onProofUploaded: (updated: Deal) => void;
}) {
  const [proofDataUrl, setProofDataUrl] = useState<string | null>(null);
  const [copiedCci, setCopiedCci] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showOverlay, setShowOverlay] = useState(false);
  const [zoomedQrUrl, setZoomedQrUrl] = useState<string | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await fileToCompressedDataUrl(file);
      setProofDataUrl(dataUrl);
    } catch (err: any) {
      setError(err.message || 'No se pudo cargar la captura.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proofDataUrl) {
      setError('Sube la captura del comprobante de pago.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ deal: Deal }>(`/api/deals/${deal.id}/payment-proof`, {
        method: 'POST',
        body: { proofDataUrl },
      });
      setShowOverlay(true);
      setTimeout(() => {
        setShowOverlay(false);
        onProofUploaded(res.deal);
      }, 950);
    } catch (err: any) {
      setError(err.message || 'No se pudo enviar el comprobante.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <ActionSuccessOverlay
        visible={showOverlay}
        title="Comprobante enviado"
        subtitle="El administrador verificará el depósito en su banco"
      />

      {zoomedQrUrl && (
        <div
          onClick={() => setZoomedQrUrl(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setZoomedQrUrl(null)}
            aria-label="Cerrar QR"
            className="absolute top-4 right-4 h-11 w-11 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={zoomedQrUrl}
            alt="QR de pago ampliado"
            referrerPolicy="no-referrer"
            className="max-h-[85vh] max-w-full rounded-2xl object-contain bg-white p-3"
          />
        </div>
      )}

      <FestivePanelBanner
        active={festiveMode}
        icon="bell"
        title="Pago protegido"
        subtitle="Transfiere al CCI o QR oficial de custodia GusGus"
      />

      {/* Monto a pagar */}
      <div
        className={`relative overflow-hidden text-white rounded-[24px] p-6 shadow-xl ${
          festiveMode
            ? 'bg-gradient-to-br from-[#4C021F] via-[#79052F] to-[#991B1B] border border-[#FDE68A]/35 shadow-[#79052F]/20'
            : 'bg-gradient-to-br from-[#79052F] to-[#5A0426] shadow-[#79052F]/20'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#FFD3E3]">Monto exacto a transferir</p>
            <p className="mt-1 text-4xl font-extrabold tabular-nums">{formatSoles(deal.buyerTotal)}</p>
            <p className="mt-2 text-xs text-[#FFD3E3]">
              Trato {deal.code} · {deal.title}
            </p>
          </div>
          {festiveMode && <Sparkles className="w-6 h-6 text-[#FDE68A] shrink-0 animate-twinkle" />}
        </div>
      </div>

      <div className="rounded-[18px] bg-[#F8EFF3] border border-[#79052F]/15 px-4 py-3 text-xs text-[#4E333D] flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-[#79052F] shrink-0 mt-0.5" />
        <span>
          Custodia mediante transferencia CCI o QR verificado manualmente por el administrador. La
          pasarela automática con tarjeta (Izipay / EasyPay) permanece deshabilitada hasta configurar
          credenciales oficiales en el servidor.
        </span>
      </div>

      {/* Datos bancarios y QR del administrador */}
      <div
        className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-5 ${
          festiveMode ? 'border border-[#D97706]/25' : ''
        }`}
      >
        <FestiveHollyCorner active={festiveMode} />
        <div className="relative z-10 flex items-center gap-2.5">
          <Building2 className={`w-5 h-5 ${festiveMode ? 'text-[#B91C1C]' : 'text-[#79052F]'}`} />
          <h2 className="text-lg font-extrabold text-[#1E0A12]">Cuenta de custodia GusGus</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="bg-[#F8EFF3] rounded-[16px] p-4">
            <p className="text-xs text-[#7A5D67]">Banco</p>
            <p className="font-bold text-[#1E0A12] mt-0.5">{settings.banco}</p>
          </div>
          <div className="bg-[#F8EFF3] rounded-[16px] p-4">
            <p className="text-xs text-[#7A5D67]">Titular</p>
            <p className="font-bold text-[#1E0A12] mt-0.5">{settings.titular}</p>
          </div>
        </div>

        <div className="bg-[#F8EFF3] rounded-[18px] p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-[#7A5D67]">Número de CCI (20 dígitos)</p>
            <p className="font-mono-tabular font-bold text-base text-[#79052F] truncate mt-0.5">
              {settings.cci || 'Configurar en Panel Admin'}
            </p>
          </div>
          <TactileButton
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(settings.cci);
              setCopiedCci(true);
              setTimeout(() => setCopiedCci(false), 1800);
            }}
            className="min-h-[44px] px-4 py-2 text-xs"
          >
            {copiedCci ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copiedCci ? 'Copiado' : 'Copiar'}</span>
          </TactileButton>
        </div>

        <div className="bg-[#F8EFF3] rounded-[18px] p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-[#7A5D67]">Código de referencia del trato</p>
            <p className="font-mono-tabular font-bold text-base text-[#1E0A12] mt-0.5">
              {deal.referenceCode}
            </p>
          </div>
          <TactileButton
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(deal.referenceCode);
              setCopiedRef(true);
              setTimeout(() => setCopiedRef(false), 1800);
            }}
            className="min-h-[44px] px-4 py-2 text-xs"
          >
            {copiedRef ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copiedRef ? 'Copiado' : 'Copiar'}</span>
          </TactileButton>
        </div>

        {/* QR grande principal */}
        <div className="rounded-[20px] bg-[#F8EFF3] p-5 flex flex-col items-center text-center">
          <p className="text-xs font-bold text-[#79052F] mb-3">Código QR principal de pago</p>
          {settings.qrUrl ? (
            <button
              type="button"
              onClick={() => setZoomedQrUrl(settings.qrUrl)}
              className="cursor-pointer"
              title="Toca para ampliar QR"
            >
              <img
                src={settings.qrUrl}
                alt="QR oficial GusGus"
                referrerPolicy="no-referrer"
                className="w-56 h-56 rounded-2xl object-contain bg-white p-2 shadow-md"
              />
            </button>
          ) : (
            <div className="w-56 h-56 rounded-2xl bg-white flex flex-col items-center justify-center gap-2 text-[#7A5D67] p-4 border border-[#79052F]/10">
              <QrCode className="w-12 h-12 text-[#79052F]/50" />
              <p className="text-xs">
                El administrador aún no subió una imagen QR principal. Usa el CCI de 20 dígitos o los QRs digitales abajo.
              </p>
            </div>
          )}
        </div>

        {/* QRs de bancos y billeteras digitales del administrador */}
        {settings.digitalQrs && settings.digitalQrs.length > 0 && (
          <div className="space-y-3 pt-2 border-t border-[#F4E6EC]">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#79052F]" />
              <h3 className="text-sm font-extrabold text-[#1E0A12]">
                QRs de bancos digitales y billeteras del administrador
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {settings.digitalQrs.map((dq) => (
                <div
                  key={dq.id}
                  className="rounded-[18px] bg-[#F8EFF3] p-4 flex flex-col items-center text-center gap-2"
                >
                  <p className="text-xs font-extrabold text-[#79052F]">{dq.bankName}</p>
                  <button
                    type="button"
                    onClick={() => setZoomedQrUrl(dq.qrUrl)}
                    className="cursor-pointer"
                    title="Toca para ampliar QR"
                  >
                    <img
                      src={dq.qrUrl}
                      alt={`QR ${dq.bankName}`}
                      referrerPolicy="no-referrer"
                      className="w-40 h-40 rounded-xl object-contain bg-white p-2 shadow-sm"
                    />
                  </button>
                  {dq.accountLabel && (
                    <p className="text-xs font-mono-tabular font-bold text-[#1E0A12]">
                      {dq.accountLabel}
                    </p>
                  )}
                  {dq.holderName && (
                    <p className="text-[11px] text-[#6B4E58]">Titular: {dq.holderName}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Subir comprobante */}
      <form
        onSubmit={handleSubmit}
        className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4 ${
          festiveMode ? 'border border-[#D97706]/25' : ''
        }`}
      >
        <FestiveHollyCorner active={festiveMode} />
        <div className="relative z-10 flex items-start gap-2.5">
          {festiveMode && (
            <div className="h-8 w-8 rounded-xl bg-[#FDF4F6] border border-[#D97706]/25 flex items-center justify-center shrink-0 mt-0.5 text-[#79052F]">
              <Upload className="w-4 h-4" />
            </div>
          )}
          <div>
            <h3 className="text-base font-extrabold text-[#1E0A12]">Subir comprobante de pago</h3>
            <p className="text-xs text-[#6B4E58] mt-1">
              Tu saldo en garantía se activará cuando el administrador verifique que el dinero llegó
              a la cuenta bancaria.
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-[16px] bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs font-medium text-[#991B1B]">
            {error}
          </div>
        )}

        <label className="block rounded-[18px] border-2 border-dashed border-[#79052F]/25 bg-[#F8EFF3] p-5 text-center cursor-pointer hover:bg-[#f2e2e8] transition-colors">
          {proofDataUrl ? (
            <img
              src={proofDataUrl}
              alt="Comprobante de pago"
              referrerPolicy="no-referrer"
              className="max-h-56 mx-auto rounded-xl object-contain"
            />
          ) : (
            <div className="flex flex-col items-center gap-2 text-[#79052F]">
              <ImagePlus className="w-7 h-7" />
              <span className="text-sm font-bold">Seleccionar captura del comprobante</span>
              <span className="text-xs text-[#6B4E58]">PNG, JPG o WEBP</span>
            </div>
          )}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFile}
            className="hidden"
          />
        </label>

        <div className="flex items-center gap-2 text-xs text-[#6B4E58]">
          <ShieldCheck className="w-4 h-4 text-[#79052F] shrink-0" />
          <span>El comprobante se guarda de forma privada para comprador, vendedor y admin.</span>
        </div>

        <TactileButton type="submit" fullWidth neonGlow disabled={loading || !proofDataUrl}>
          <Upload className="w-4 h-4" />
          <span>{loading ? 'Enviando...' : 'Enviar comprobante de pago'}</span>
        </TactileButton>
      </form>
    </div>
  );
}
