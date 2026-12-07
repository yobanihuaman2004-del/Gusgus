import React, { useState } from 'react';
import {
  BadgeCheck,
  Calendar,
  Camera,
  Check,
  Copy,
  FileText,
  ImagePlus,
  MapPin,
  Package,
  Share2,
  ShieldAlert,
  ShoppingBag,
  Store,
  Ticket,
  Trash2,
} from 'lucide-react';
import { AppSettings, Deal, DealKind, UserProfile } from '../types';
import { apiRequest, fileToCompressedDataUrl, formatSoles } from '../lib/api';
import { ActionSuccessOverlay, TactileButton } from './MotionPrimitives';
import {
  FestiveHollyCorner,
  FestivePanelBanner,
} from './FestiveDecor';

export function CreateDealView({
  user,
  settings,
  initialKind = 'producto',
  festiveMode = true,
  onCreated,
  onGoToProfile,
  onOpenDealDetail,
}: {
  user: UserProfile;
  settings: AppSettings;
  initialKind?: DealKind;
  festiveMode?: boolean;
  onCreated: (deal: Deal) => void;
  onGoToProfile: () => void;
  onOpenDealDetail: (dealId: string) => void;
}) {
  const [kind, setKind] = useState<DealKind>(initialKind);
  const [creatorRole, setCreatorRole] = useState<'vendedor' | 'comprador'>('vendedor');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);

  // Campos de entrada
  const [eventName, setEventName] = useState('');
  const [eventType, setEventType] = useState<'concierto' | 'evento' | 'deportivo'>('concierto');
  const [eventDate, setEventDate] = useState('');
  const [venue, setVenue] = useState('');
  const [sector, setSector] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [originalPrice, setOriginalPrice] = useState('');
  const [ticketDataUrl, setTicketDataUrl] = useState<string | null>(null);
  const [ticketFileName, setTicketFileName] = useState('');
  const [declarationAccepted, setDeclarationAccepted] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [createdDeal, setCreatedDeal] = useState<Deal | null>(null);
  const [showOverlay, setShowOverlay] = useState(false);
  const [copied, setCopied] = useState(false);

  const qtyNum = kind === 'entrada' ? Math.max(1, Number(quantity || 1)) : 1;
  const priceNum = Number(price || 0);
  const subtotal = Number.isFinite(priceNum) && priceNum > 0 ? priceNum * qtyNum : 0;
  const commission = Math.round(subtotal * settings.commissionRate * 100) / 100;
  const halfFee = Math.round((commission / 2) * 100) / 100;
  const sellerReceives = Math.max(0, subtotal - (commission - halfFee));
  const buyerPays = Math.round((subtotal + halfFee) * 100) / 100;

  const handleAddPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setError('');
    try {
      const remaining = 5 - photos.length;
      const slice = files.slice(0, remaining);
      const converted = await Promise.all(slice.map((f) => fileToCompressedDataUrl(f)));
      setPhotos((prev) => [...prev, ...converted].slice(0, 5));
    } catch (err: any) {
      setError(err.message || 'No se pudieron procesar las imágenes.');
    } finally {
      e.target.value = '';
    }
  };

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ deal: Deal }>('/api/deals', {
        method: 'POST',
        body: {
          kind,
          creatorRole,
          title,
          description,
          price: Number(price),
          photosDataUrls: photos,
          eventName,
          eventType,
          eventDate,
          venue,
          sector,
          quantity: Number(quantity),
          originalPrice: Number(originalPrice),
          ticketDataUrl,
          declarationAccepted,
        },
      });
      setShowOverlay(true);
      setTimeout(() => {
        setShowOverlay(false);
        setCreatedDeal(res.deal);
        onCreated(res.deal);
      }, 950);
    } catch (err: any) {
      setError(err.message || 'No se pudo crear el trato.');
    } finally {
      setLoading(false);
    }
  };

  const shareUrl = createdDeal
    ? `${window.location.origin}/?codigo=${encodeURIComponent(createdDeal.code)}`
    : '';

  const shareText = createdDeal
    ? `Te comparto nuestro trato protegido en GusGus.\nCódigo: ${createdDeal.code}\nProducto: ${createdDeal.title}\nMonto: ${formatSoles(createdDeal.amount)}\nIngresa aquí: ${shareUrl}`
    : '';

  const handleShare = async () => {
    if (!createdDeal) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Trato GusGus ${createdDeal.code}`,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback a copiar
      }
    }
    await navigator.clipboard.writeText(shareText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  const handleCopyCode = async () => {
    if (!createdDeal) return;
    await navigator.clipboard.writeText(createdDeal.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (createdDeal) {
    return (
      <div className="max-w-xl mx-auto space-y-5">
        <div
          className={`relative overflow-hidden bg-white rounded-[24px] p-6 sm:p-7 shadow-[0_10px_30px_-8px_rgba(90,4,38,0.1)] text-center space-y-5 ${
            festiveMode ? 'border border-[#D97706]/30' : ''
          }`}
        >
          <FestiveHollyCorner active={festiveMode} />
          <div className="mx-auto h-14 w-14 rounded-2xl bg-[#ECFDF5] text-[#059669] flex items-center justify-center">
            <Check className="w-7 h-7" strokeWidth={2.5} />
          </div>
          <div>
            <h2 className="text-2xl font-extrabold text-[#1E0A12]">Trato creado con éxito</h2>
            <p className="text-sm text-[#6B4E58] mt-1">
              {createdDeal.creatorRole === 'comprador'
                ? 'Comparte este código privado con tu vendedor por WhatsApp, Instagram, TikTok o SMS para que acepte como vendedor.'
                : 'Comparte este código privado con tu comprador por WhatsApp, Instagram, TikTok o SMS.'}
            </p>
          </div>

          <div
            className={`rounded-[20px] p-5 border ${
              festiveMode ? 'bg-[#FFFDF9] border-[#D97706]/35' : 'bg-[#F8EFF3] border-[#79052F]/12'
            }`}
          >
            <p className="text-xs font-semibold text-[#7A5D67]">Código único del trato</p>
            <p className="mt-1 text-3xl font-extrabold font-mono-tabular tracking-wider text-[#79052F]">
              {createdDeal.code}
            </p>
            <p className="mt-2 text-xs text-[#6B4E58]">
              Tu rol: {createdDeal.creatorRole === 'comprador' ? 'Comprador' : 'Vendedor'} · Válido
              para 1 contraparte · Vence en 48 horas
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TactileButton neonGlow onClick={handleShare} fullWidth>
              <Share2 className="w-4 h-4" />
              <span>Compartir código</span>
            </TactileButton>
            <TactileButton variant="outline" onClick={handleCopyCode} fullWidth>
              <Copy className="w-4 h-4" />
              <span>{copied ? 'Copiado' : 'Copiar código'}</span>
            </TactileButton>
          </div>

          <TactileButton
            variant="secondary"
            fullWidth
            onClick={() => onOpenDealDetail(createdDeal.id)}
          >
            Ver detalle y línea de tiempo
          </TactileButton>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <ActionSuccessOverlay
        visible={showOverlay}
        title="Trato creado"
        subtitle="Generando código privado GG-XXXXXXXX..."
      />

      <FestivePanelBanner
        active={festiveMode}
        title="Crear nuevo trato protegido"
        subtitle="Elige si compras o vendes y protege cada sol con pruebas reales"
        icon="gift"
      />

      {/* Selector de rol en este trato: Vendedor o Comprador */}
      <div
        className={`relative overflow-hidden bg-white rounded-[24px] p-4 sm:p-5 shadow-[0_6px_20px_-6px_rgba(90,4,38,0.08)] space-y-3 ${
          festiveMode ? 'border border-[#D97706]/25' : ''
        }`}
      >
        <FestiveHollyCorner active={festiveMode} />
        <div className="relative z-10 pr-8">
          <p className="text-xs font-bold text-[#79052F]">Paso 1 · Elige tu rol en este trato</p>
          <p className="text-xs text-[#6B4E58] mt-0.5">
            {creatorRole === 'vendedor'
              ? 'Estás vendiendo un producto o entrada. Compartirás el código con tu comprador.'
              : 'Estás comprando un producto o entrada. Compartirás el código con tu vendedor para que acepte y luego depositarás a GusGus.'}
          </p>
        </div>
        <div className="relative z-10 bg-[#F8EFF3] rounded-[18px] p-1.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setCreatorRole('vendedor')}
            className={`min-h-[48px] rounded-[14px] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              creatorRole === 'vendedor'
                ? festiveMode
                  ? 'bg-gradient-to-r from-[#79052F] to-[#B91C1C] text-white'
                  : 'bg-gradient-to-r from-[#79052F] to-[#5A0426] text-white'
                : 'text-[#6B4E58] hover:bg-white/70'
            }`}
          >
            <Store className="w-4 h-4" />
            <span>Soy Vendedor</span>
          </button>
          <button
            type="button"
            onClick={() => setCreatorRole('comprador')}
            className={`min-h-[48px] rounded-[14px] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              creatorRole === 'comprador'
                ? festiveMode
                  ? 'bg-gradient-to-r from-[#79052F] to-[#B91C1C] text-white'
                  : 'bg-gradient-to-r from-[#79052F] to-[#5A0426] text-white'
                : 'text-[#6B4E58] hover:bg-white/70'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Soy Comprador</span>
          </button>
        </div>
      </div>

      {/* Selector Producto / Entrada */}
      <div
        className={`bg-white rounded-[22px] p-2 shadow-[0_6px_20px_-6px_rgba(90,4,38,0.08)] grid grid-cols-2 gap-2 ${
          festiveMode ? 'border border-[#D97706]/20' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => setKind('producto')}
          className={`min-h-[48px] rounded-[16px] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            kind === 'producto'
              ? festiveMode
                ? 'bg-gradient-to-r from-[#79052F] to-[#B91C1C] text-white'
                : 'bg-gradient-to-r from-[#79052F] to-[#5A0426] text-white'
              : 'text-[#6B4E58] hover:bg-[#F8EFF3]'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>Producto</span>
        </button>
        <button
          type="button"
          onClick={() => setKind('entrada')}
          className={`min-h-[48px] rounded-[16px] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            kind === 'entrada'
              ? festiveMode
                ? 'bg-gradient-to-r from-[#79052F] to-[#B91C1C] text-white'
                : 'bg-gradient-to-r from-[#79052F] to-[#5A0426] text-white'
              : 'text-[#6B4E58] hover:bg-[#F8EFF3]'
          }`}
        >
          <Ticket className="w-4 h-4" />
          <span>Entrada</span>
        </button>
      </div>

      {kind === 'entrada' && creatorRole === 'vendedor' && !user.verified && (
        <div className="bg-white rounded-[22px] p-5 border border-[#FF3D81]/30 shadow-[0_6px_24px_-6px_rgba(90,4,38,0.08)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-6 h-6 text-[#79052F] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-[#1E0A12]">
                Verificación de identidad requerida para vender entradas
              </h3>
              <p className="text-xs text-[#6B4E58] mt-1">
                Solo vendedores con identidad verificada pueden ofrecer entradas para conciertos y
                eventos.
              </p>
            </div>
          </div>
          <TactileButton variant="secondary" onClick={onGoToProfile}>
            <BadgeCheck className="w-4 h-4" />
            <span>Verificarme en Perfil</span>
          </TactileButton>
        </div>
      )}

      {kind === 'entrada' && creatorRole === 'comprador' && (
        <div className="bg-white rounded-[22px] p-4 border border-[#79052F]/15 shadow-[0_6px_24px_-6px_rgba(90,4,38,0.06)] text-xs text-[#5E414C]">
          Cuando compartas el código GG-XXXXXXXX, tu vendedor deberá tener identidad verificada y
          adjuntar el archivo o QR de la entrada al aceptar el trato.
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className={`bg-white rounded-[24px] p-5 sm:p-7 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-5 ${
          festiveMode ? 'border border-[#D97706]/25' : ''
        }`}
      >
        {error && (
          <div className="rounded-[16px] bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs font-medium text-[#991B1B]">
            {error}
          </div>
        )}

        {/* Fotos del producto (1 a 5 obligatorias) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#4E333D]">
              {creatorRole === 'comprador'
                ? `Fotos de referencia del ${kind === 'entrada' ? 'evento o captura acordada' : 'producto acordado'} (1 a 5 obligatorias)`
                : `Fotos del ${kind === 'entrada' ? 'evento o comprobante' : 'producto'} (1 a 5 obligatorias)`}
            </span>
            <span className="text-xs text-[#7A5D67] tabular-nums">{photos.length}/5</span>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
            {photos.map((src, idx) => (
              <div
                key={idx}
                className="relative aspect-square rounded-[16px] overflow-hidden bg-[#F8EFF3] border border-[#79052F]/10"
              >
                <img
                  src={src}
                  alt={`Foto ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="Eliminar foto"
                  className="absolute top-1.5 right-1.5 h-8 w-8 rounded-full bg-black/65 text-white flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}

            {photos.length < 5 && (
              <label className="aspect-square rounded-[16px] border-2 border-dashed border-[#79052F]/25 bg-[#F8EFF3] hover:bg-[#f2e2e8] flex flex-col items-center justify-center gap-1 text-[#79052F] cursor-pointer transition-colors">
                <ImagePlus className="w-5 h-5" />
                <span className="text-[11px] font-semibold">Subir foto</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  onChange={handleAddPhotos}
                  className="hidden"
                />
              </label>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1.5 sm:col-span-2">
            <span className="text-xs font-bold text-[#4E333D]">Título del trato</span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                kind === 'entrada'
                  ? 'Ej. 2 Entradas Tribuna Norte - Concierto Lima'
                  : 'Ej. iPhone 15 Pro 256GB Titanio'
              }
              className="w-full min-h-[48px] px-4 rounded-[16px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
            />
          </label>

          <label className="block space-y-1.5 sm:col-span-2">
            <span className="text-xs font-bold text-[#4E333D]">Descripción y condiciones</span>
            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detalla estado, accesorios, modalidad de envío o entrega..."
              className="w-full p-4 rounded-[16px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
            />
          </label>

          {kind === 'entrada' && (
            <>
              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-[#4E333D]">Nombre del evento</span>
                <input
                  type="text"
                  required
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  placeholder="Ej. Festival Lima 2026"
                  className="w-full min-h-[48px] px-4 rounded-[16px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-[#4E333D]">Tipo de evento</span>
                <select
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value as any)}
                  className="w-full min-h-[48px] px-4 rounded-[16px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                >
                  <option value="concierto">Concierto</option>
                  <option value="evento">Evento</option>
                  <option value="deportivo">Deportivo</option>
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-[#4E333D] flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#79052F]" />
                  Fecha y hora
                </span>
                <input
                  type="datetime-local"
                  required
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-[16px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-[#4E333D] flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#79052F]" />
                  Lugar / Estadio / Recinto
                </span>
                <input
                  type="text"
                  required
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  placeholder="Ej. Estadio Nacional"
                  className="w-full min-h-[48px] px-4 rounded-[16px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-[#4E333D]">Sector o asiento</span>
                <input
                  type="text"
                  required
                  value={sector}
                  onChange={(e) => setSector(e.target.value)}
                  placeholder="Ej. Campo A · Fila 4"
                  className="w-full min-h-[48px] px-4 rounded-[16px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-[#4E333D]">Cantidad de entradas</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-[16px] bg-[#F8EFF3] text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-[#4E333D]">
                  Precio original por entrada (S/)
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={originalPrice}
                  onChange={(e) => setOriginalPrice(e.target.value)}
                  placeholder="0.00"
                  className="w-full min-h-[48px] px-4 rounded-[16px] bg-[#F8EFF3] text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                />
              </label>
            </>
          )}

          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-[#4E333D]">
              {kind === 'entrada' ? 'Precio de venta por entrada (S/)' : 'Precio total (S/)'}
            </span>
            <input
              type="number"
              step="0.01"
              min="1"
              required
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="0.00"
              className="w-full min-h-[48px] px-4 rounded-[16px] bg-[#F8EFF3] text-base font-bold text-[#79052F] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
            />
          </label>
        </div>

        {kind === 'entrada' && creatorRole === 'vendedor' && (
          <div className="space-y-3 pt-2 border-t border-[#F2E4EA]">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#4E333D]">
                Archivo o QR privado de la entrada (protegido hasta verificar el pago)
              </span>
              <label className="min-h-[56px] px-4 rounded-[16px] border-2 border-dashed border-[#79052F]/25 bg-[#F8EFF3] flex items-center justify-between gap-3 cursor-pointer">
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
                Declaro bajo responsabilidad que esta entrada es legítima, me pertenece y no está
                ofrecida en ningún otro trato ni plataforma.
              </span>
            </label>
          </div>
        )}

        {/* Desglose transparente de comisión */}
        <div className="bg-[#F8EFF3] rounded-[18px] p-4 space-y-1.5 text-xs">
          <div className="flex justify-between text-[#5E414C]">
            <span>Monto del trato</span>
            <span className="font-bold tabular-nums">{formatSoles(subtotal)}</span>
          </div>
          <div className="flex justify-between text-[#5E414C]">
            <span>
              Comisión GusGus ({(settings.commissionRate * 100).toFixed(0)}%, mitad comprador / mitad
              vendedor)
            </span>
            <span className="font-semibold tabular-nums">{formatSoles(commission)}</span>
          </div>
          <div className="flex justify-between text-[#79052F] font-bold pt-1.5 border-t border-[#79052F]/10">
            <span>
              {creatorRole === 'comprador'
                ? 'Tú depositarás en garantía'
                : 'Tú recibirás al completarse'}
            </span>
            <span className="tabular-nums">
              {formatSoles(creatorRole === 'comprador' ? buyerPays : sellerReceives)}
            </span>
          </div>
        </div>

        <TactileButton
          type="submit"
          fullWidth
          neonGlow
          disabled={loading || (kind === 'entrada' && creatorRole === 'vendedor' && !user.verified)}
        >
          {loading
            ? 'Creando trato...'
            : `Crear trato como ${creatorRole === 'comprador' ? 'Comprador' : 'Vendedor'} y generar código`}
        </TactileButton>
      </form>
    </div>
  );
}
