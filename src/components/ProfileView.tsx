import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Bell,
  Briefcase,
  Camera,
  ChevronRight,
  HelpCircle,
  History,
  Landmark,
  Lock,
  LogOut,
  QrCode,
  Shield,
  ShieldCheck,
  Smartphone,
  Snowflake,
  Trash2,
  Upload,
  UserX,
  X,
} from 'lucide-react';
import { AppScreen, UserPayoutAccount, UserProfile } from '../types';
import { apiRequest, fileToCompressedDataUrl, isStrictAdmin } from '../lib/api';
import { ActionSuccessOverlay, TactileButton } from './MotionPrimitives';
import { PWAInstallButton } from './PWAComponents';
import {
  FestiveHollyCorner,
  FestivePanelBanner,
} from './FestiveDecor';

export function ProfileView({
  user,
  unreadNotifications = 0,
  festiveMode = true,
  onToggleFestive,
  onUpdatedUser,
  onNavigate,
  onLogout,
  onAccountDeleted,
}: {
  user: UserProfile;
  unreadNotifications?: number;
  festiveMode?: boolean;
  onToggleFestive?: () => void;
  onUpdatedUser: (u: UserProfile) => void;
  onNavigate: (s: AppScreen) => void;
  onLogout: () => void;
  onAccountDeleted: () => void;
}) {
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [saving, setSaving] = useState(false);
  const [docDataUrl, setDocDataUrl] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [error, setError] = useState('');
  const [overlayText, setOverlayText] = useState<string | null>(null);

  // Cuentas bancarias y billeteras digitales privadas (solo usuario + admin)
  const [payoutAccounts, setPayoutAccounts] = useState<UserPayoutAccount[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [accountType, setAccountType] = useState<'banco' | 'billetera_digital'>('billetera_digital');
  const [institution, setInstitution] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [holderName, setHolderName] = useState(user.name);
  const [accountQrDataUrl, setAccountQrDataUrl] = useState<string | null>(null);
  const [savingAccount, setSavingAccount] = useState(false);
  const [qrLightboxUrl, setQrLightboxUrl] = useState<string | null>(null);

  // Solicitud legítima de eliminación de cuenta y datos
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiRequest<{ accounts: UserPayoutAccount[] }>('/api/profile/payout-accounts');
        if (active) setPayoutAccounts(res.accounts || []);
      } catch {
        // Ignorar si falla carga inicial
      } finally {
        if (active) setLoadingAccounts(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [user.id]);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const avatarDataUrl = await fileToCompressedDataUrl(file, 700);
      const res = await apiRequest<{ user: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: { avatarDataUrl },
      });
      onUpdatedUser(res.user);
      setOverlayText('Foto actualizada');
      setTimeout(() => setOverlayText(null), 900);
    } catch (err: any) {
      setError(err.message || 'No se pudo subir la foto.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: { name, phone },
      });
      onUpdatedUser(res.user);
      setOverlayText('Perfil actualizado');
      setTimeout(() => setOverlayText(null), 900);
    } catch (err: any) {
      setError(err.message || 'No se pudo guardar.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyIdentity = async () => {
    if (!docDataUrl) return;
    setError('');
    setSaving(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: { identityDocDataUrl: docDataUrl },
      });
      onUpdatedUser(res.user);
      setDocDataUrl(null);
      setOverlayText('Documento enviado a revisión');
      setTimeout(() => setOverlayText(null), 1000);
    } catch (err: any) {
      setError(err.message || 'Error al enviar documento.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddPayoutAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSavingAccount(true);
    try {
      const res = await apiRequest<{ accounts: UserPayoutAccount[] }>('/api/profile/payout-accounts', {
        method: 'POST',
        body: {
          accountType,
          institution,
          accountNumber,
          holderName,
          qrDataUrl: accountQrDataUrl || undefined,
        },
      });
      setPayoutAccounts(res.accounts || []);
      setInstitution('');
      setAccountNumber('');
      setAccountQrDataUrl(null);
      setOverlayText('Cuenta privada guardada');
      setTimeout(() => setOverlayText(null), 950);
    } catch (err: any) {
      setError(err.message || 'No se pudo guardar tu cuenta.');
    } finally {
      setSavingAccount(false);
    }
  };

  const handleDeletePayoutAccount = async (accountId: string) => {
    setError('');
    try {
      const res = await apiRequest<{ accounts: UserPayoutAccount[] }>(
        `/api/profile/payout-accounts/${accountId}`,
        { method: 'DELETE' }
      );
      setPayoutAccounts(res.accounts || []);
      setOverlayText('Cuenta eliminada');
      setTimeout(() => setOverlayText(null), 900);
    } catch (err: any) {
      setError(err.message || 'No se pudo eliminar la cuenta.');
    }
  };

  const [deleteSuccessMsg, setDeleteSuccessMsg] = useState('');

  const handleRequestAccountDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError('');
    setDeleteSuccessMsg('');
    setDeletingAccount(true);
    try {
      const res = await apiRequest<{ message?: string }>('/api/profile/deletion-request', {
        method: 'POST',
        body: {
          reason: deleteReason,
          password: deletePassword,
        },
      });
      setDeleteReason('');
      setDeletePassword('');
      setDeleteOpen(false);
      setDeleteSuccessMsg(
        res.message ||
          'Solicitud registrada para revisión del administrador. Tu cuenta sigue guardada en GusGus sin borrarse.'
      );
      setOverlayText('Solicitud registrada');
      setTimeout(() => {
        setOverlayText(null);
      }, 1000);
    } catch (err: any) {
      setDeleteError(err.message || 'No se pudo registrar tu solicitud.');
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <ActionSuccessOverlay visible={Boolean(overlayText)} title={overlayText || ''} />

      {qrLightboxUrl && (
        <div
          onClick={() => setQrLightboxUrl(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setQrLightboxUrl(null)}
            aria-label="Cerrar QR"
            className="absolute top-4 right-4 h-11 w-11 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={qrLightboxUrl}
            alt="QR privado de cobro"
            referrerPolicy="no-referrer"
            className="max-h-[85vh] max-w-full rounded-2xl object-contain bg-white p-2"
          />
        </div>
      )}

      <FestivePanelBanner
        active={festiveMode}
        icon="wreath"
        title="Mi perfil y configuración"
        subtitle="Tu cuenta permanente, verificación y cuentas privadas de cobro"
      />

      {/* Cabecera de perfil */}
      <div
        className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] flex flex-col sm:flex-row sm:items-center gap-5 ${
          festiveMode ? 'border border-[#D97706]/25' : ''
        }`}
      >
        <FestiveHollyCorner active={festiveMode} />
        <label className="relative h-20 w-20 rounded-[22px] overflow-hidden bg-gradient-to-br from-[#79052F] to-[#5A0426] text-white flex items-center justify-center shrink-0 cursor-pointer group self-start sm:self-center">
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-xl font-extrabold">{user.name.slice(0, 2).toUpperCase()}</span>
          )}
          <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <Camera className="w-5 h-5" />
          </span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleAvatarChange}
            className="hidden"
          />
        </label>

        <div className="relative z-10 flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-extrabold text-[#1E0A12] truncate">{user.name}</h2>
            {user.verified && <BadgeCheck className="w-5 h-5 text-[#79052F] shrink-0" />}
          </div>
          <p className="text-xs text-[#6B4E58] mt-0.5 truncate">
            {user.email} · {user.phone}
          </p>
          <p className="text-xs font-semibold text-[#79052F] mt-1.5">
            {user.verified
              ? 'Identidad verificada (habilitado para entradas)'
              : user.identityStatus === 'pendiente'
                ? 'Verificación de identidad en revisión por GusGus'
                : 'Identidad pendiente de verificación'}
          </p>
          <p className="text-[11px] text-[#7A5D67] mt-1">
            Cuenta protegida: cerrar sesión o desinstalar la app no borra tu historial ni tus comprobantes.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-[16px] bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs font-medium text-[#991B1B]">
          {error}
        </div>
      )}

      {/* Editar datos personales */}
      <form
        onSubmit={handleSaveProfile}
        className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4 ${
          festiveMode ? 'border border-[#D97706]/25' : ''
        }`}
      >
        <h3 className="text-base font-extrabold text-[#1E0A12]">Datos personales</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-[#4E333D]">Nombre completo</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[46px] px-4 rounded-[14px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-[#4E333D]">Celular</span>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full min-h-[46px] px-4 rounded-[14px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
            />
          </label>
        </div>
        <TactileButton type="submit" variant="secondary" disabled={saving}>
          {saving ? 'Guardando...' : 'Guardar cambios'}
        </TactileButton>
      </form>

      {/* Mis cuentas bancarias y billeteras digitales (estrictamente privado) */}
      <div
        className={`relative overflow-hidden bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4 ${
          festiveMode ? 'border border-[#D97706]/25' : ''
        }`}
      >
        <FestiveHollyCorner active={festiveMode} />
        <div className="relative z-10 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Landmark className={`w-5 h-5 mt-0.5 shrink-0 ${festiveMode ? 'text-[#B91C1C]' : 'text-[#79052F]'}`} />
            <div>
              <h3 className="text-base font-extrabold text-[#1E0A12]">
                Mis cuentas bancarias y billeteras digitales
              </h3>
              <p className="text-xs text-[#6B4E58] mt-0.5">
                Para que el administrador pueda transferirte tus desembolsos o devoluciones.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#79052F] bg-[#F8EFF3] px-2.5 py-1 rounded-lg shrink-0">
            <Lock className="w-3 h-3" />
            <span>Privado</span>
          </span>
        </div>

        <div className="rounded-[16px] bg-[#FDF4F8] border border-[#79052F]/15 px-4 py-3 flex items-start gap-2.5 text-xs text-[#5E414C]">
          <ShieldCheck className="w-4 h-4 text-[#79052F] shrink-0 mt-0.5" />
          <span>
            <strong>Privacidad garantizada:</strong> ningún otro usuario (ni tu comprador o vendedor)
            puede ver tus cuentas bancarias o billeteras. Solo tú y el administrador autorizado de
            GusGus tienen acceso para procesarte desembolsos o devoluciones.
          </span>
        </div>

        {loadingAccounts ? (
          <p className="text-xs text-[#7A5D67]">Cargando tus cuentas...</p>
        ) : payoutAccounts.length === 0 ? (
          <div className="rounded-[16px] bg-[#F8EFF3] p-4 text-xs text-[#6B4E58]">
            Aún no registras ninguna cuenta bancaria o billetera digital. Agrega una abajo para
            recibir pagos sin demoras.
          </div>
        ) : (
          <div className="space-y-2.5">
            {payoutAccounts.map((acc) => (
              <div
                key={acc.id}
                className="rounded-[16px] bg-[#F8EFF3] p-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {acc.qrUrl ? (
                    <button
                      type="button"
                      onClick={() => setQrLightboxUrl(acc.qrUrl)}
                      className="h-12 w-12 rounded-xl bg-white p-1 border border-[#79052F]/15 shrink-0 cursor-pointer"
                      title="Ampliar QR"
                    >
                      <img
                        src={acc.qrUrl}
                        alt={`QR ${acc.institution}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                      />
                    </button>
                  ) : (
                    <div className="h-11 w-11 rounded-xl bg-white text-[#79052F] flex items-center justify-center shrink-0">
                      {acc.accountType === 'billetera_digital' ? (
                        <Smartphone className="w-5 h-5" />
                      ) : (
                        <Landmark className="w-5 h-5" />
                      )}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#1E0A12] truncate">
                      {acc.institution}{' '}
                      <span className="font-semibold text-[#79052F]">
                        ({acc.accountType === 'billetera_digital' ? 'Billetera digital' : 'Banco'})
                      </span>
                    </p>
                    <p className="text-xs font-mono-tabular font-bold text-[#79052F] truncate">
                      {acc.accountNumber}
                    </p>
                    <p className="text-[11px] text-[#6B4E58] truncate">Titular: {acc.holderName}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeletePayoutAccount(acc.id)}
                  aria-label="Eliminar cuenta"
                  className="h-10 w-10 rounded-xl bg-white text-[#B91C1C] hover:bg-[#FEF2F2] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleAddPayoutAccount} className="pt-3 border-t border-[#F4E6EC] space-y-3">
          <p className="text-xs font-bold text-[#4E333D]">Agregar nueva cuenta o billetera</p>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAccountType('billetera_digital')}
              className={`min-h-[42px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                accountType === 'billetera_digital'
                  ? 'bg-[#79052F] text-white'
                  : 'bg-[#F8EFF3] text-[#5E414C]'
              }`}
            >
              <Smartphone className="w-4 h-4" />
              <span>Billetera digital</span>
            </button>
            <button
              type="button"
              onClick={() => setAccountType('banco')}
              className={`min-h-[42px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                accountType === 'banco'
                  ? 'bg-[#79052F] text-white'
                  : 'bg-[#F8EFF3] text-[#5E414C]'
              }`}
            >
              <Landmark className="w-4 h-4" />
              <span>Cuenta bancaria</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              placeholder={
                accountType === 'billetera_digital'
                  ? 'Billetera (ej. Yape, Plin, Agora)'
                  : 'Banco (ej. BCP, Interbank, BBVA)'
              }
              className="min-h-[44px] px-3.5 rounded-xl bg-[#F8EFF3] text-xs focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
            />
            <input
              type="text"
              required
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              placeholder={
                accountType === 'billetera_digital'
                  ? 'Número de celular afiliado'
                  : 'Número de cuenta o CCI (20 dígitos)'
              }
              className="min-h-[44px] px-3.5 rounded-xl bg-[#F8EFF3] font-mono-tabular text-xs focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
            />
          </div>

          <input
            type="text"
            required
            value={holderName}
            onChange={(e) => setHolderName(e.target.value)}
            placeholder="Nombre completo del titular de la cuenta"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8EFF3] text-xs focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
          />

          <label className="block rounded-[14px] border border-dashed border-[#79052F]/25 bg-[#F8EFF3] p-3 text-center cursor-pointer">
            {accountQrDataUrl ? (
              <div className="flex items-center justify-center gap-3">
                <img
                  src={accountQrDataUrl}
                  alt="Vista previa QR"
                  className="h-14 w-14 rounded-lg object-contain bg-white p-1"
                />
                <span className="text-xs font-bold text-[#79052F]">QR listo (toca para cambiar)</span>
              </div>
            ) : (
              <span className="text-xs font-semibold text-[#79052F] inline-flex items-center gap-1.5">
                <QrCode className="w-4 h-4" />
                <span>Subir imagen QR de tu billetera o banco (opcional)</span>
              </span>
            )}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setAccountQrDataUrl(await fileToCompressedDataUrl(f, 800));
                e.target.value = '';
              }}
              className="hidden"
            />
          </label>

          <TactileButton type="submit" variant="secondary" disabled={savingAccount}>
            {savingAccount ? 'Guardando...' : 'Guardar cuenta privada'}
          </TactileButton>
        </form>
      </div>

      {/* Verificación de identidad */}
      {!user.verified && (
        <div className="bg-white rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] space-y-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-6 h-6 text-[#79052F] shrink-0" />
            <div>
              <h3 className="text-base font-extrabold text-[#1E0A12]">Verificación de identidad</h3>
              <p className="text-xs text-[#6B4E58] mt-1">
                Obtén la insignia de vendedor verificado y habilita la venta de entradas subiendo una
                foto nítida de tu DNI o documento de identidad.
              </p>
            </div>
          </div>

          {user.identityStatus === 'pendiente' ? (
            <div className="rounded-[16px] bg-[#F8EFF3] p-4 text-xs font-semibold text-[#79052F]">
              Tu documento ya fue enviado y está siendo revisado por el administrador.
            </div>
          ) : (
            <div className="space-y-3">
              <label className="block rounded-[16px] border-2 border-dashed border-[#79052F]/25 bg-[#F8EFF3] p-4 text-center cursor-pointer">
                {docDataUrl ? (
                  <img
                    src={docDataUrl}
                    alt="Documento de identidad"
                    referrerPolicy="no-referrer"
                    className="max-h-40 mx-auto rounded-xl object-contain"
                  />
                ) : (
                  <span className="text-xs font-bold text-[#79052F] inline-flex items-center gap-2">
                    <Upload className="w-4 h-4" />
                    Subir foto de DNI o documento
                  </span>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setDocDataUrl(await fileToCompressedDataUrl(f));
                  }}
                  className="hidden"
                />
              </label>
              {docDataUrl && (
                <TactileButton onClick={handleVerifyIdentity} neonGlow disabled={saving}>
                  Enviar documento para verificación
                </TactileButton>
              )}
            </div>
          )}
        </div>
      )}

      {/* Menú de configuración y accesos */}
      <div
        className={`bg-white rounded-[24px] overflow-hidden shadow-[0_8px_28px_-8px_rgba(90,4,38,0.08)] divide-y divide-[#F4E6EC] ${
          festiveMode ? 'border border-[#D97706]/25' : ''
        }`}
      >
        {isStrictAdmin(user) && (
          <ProfileRow
            icon={Shield}
            label="Panel de administrador · NORT II"
            subtitle="Custodia GusGus, verificar pagos, desembolsos, QRs y NORT II"
            onClick={() => onNavigate('admin')}
            highlight
          />
        )}
        <ProfileRow
          icon={Bell}
          label={
            unreadNotifications > 0
              ? `Notificaciones (${unreadNotifications} sin leer)`
              : 'Notificaciones'
          }
          subtitle="Avisos de tus tratos, pagos y actividad de cuenta"
          onClick={() => onNavigate('notifications')}
        />
        <ProfileRow
          icon={Briefcase}
          label="Mis tratos"
          subtitle="Compras y ventas con línea de tiempo"
          onClick={() => onNavigate('deals')}
        />
        <ProfileRow
          icon={History}
          label="Saldo y movimientos"
          subtitle="Registro inmutable en soles (S/)"
          onClick={() => onNavigate('movements')}
        />
        {onToggleFestive && (
          <ProfileRow
            icon={Snowflake}
            label={festiveMode ? 'Configuración navideña (Activa)' : 'Configuración navideña (Inactiva)'}
            subtitle={
              festiveMode
                ? 'Tema elegante borgoña, rojo navideño y detalles dorados'
                : 'Toca para activar el tema navideño en toda la app'
            }
            onClick={onToggleFestive}
            highlight={festiveMode}
          />
        )}
        <ProfileRow
          icon={HelpCircle}
          label="Ayuda y soporte"
          subtitle="Preguntas frecuentes y asistencia con GUSS"
          onClick={() => setHelpOpen((v) => !v)}
        />
      </div>

      {helpOpen && (
        <div className="bg-white rounded-[22px] p-5 shadow-[0_6px_22px_-6px_rgba(90,4,38,0.08)] space-y-2 text-xs text-[#5E414C] leading-relaxed">
          <p className="font-bold text-[#1E0A12]">Soporte GusGus</p>
          <p>
            GusGus actúa exclusivamente como intermediario del dinero mediante códigos privados
            GG-XXXXXXXX. Si tienes dudas sobre un pago o necesitas asistencia en una disputa, usa el
            botón "Abrir disputa" dentro del trato o conversa con GUSS en la pestaña Chat GUSS.
          </p>
          <TactileButton variant="secondary" onClick={() => onNavigate('guss-chat')}>
            Ir al Chat GUSS
          </TactileButton>
        </div>
      )}

      {/* Solicitud de revisión de cuenta (las cuentas creadas nunca se eliminan del sistema automáticamente) */}
      {!isStrictAdmin(user) && (
        <div
          className={`bg-white rounded-[24px] p-5 shadow-[0_6px_22px_-6px_rgba(90,4,38,0.08)] space-y-3 ${
            festiveMode ? 'border border-[#D97706]/20' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <UserX className="w-5 h-5 text-[#79052F] shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-[#1E0A12]">
                  Conservación permanente de cuenta
                </h3>
                <p className="text-xs text-[#6B4E58]">
                  Las cuentas creadas no se borran del sistema ni al cerrar sesión o desinstalar GusGus. Si necesitas solicitar revisión de baja administrativa, puedes registrarla aquí.
                </p>
              </div>
            </div>
            <TactileButton
              variant="outline"
              onClick={() => {
                setDeleteOpen((v) => !v);
                setDeleteError('');
              }}
              className="min-h-[42px] py-2 text-xs text-[#79052F]"
            >
              {deleteOpen ? 'Cancelar' : 'Solicitar revisión'}
            </TactileButton>
          </div>

          {deleteSuccessMsg && (
            <div className="rounded-[14px] bg-[#ECFDF5] border border-[#A7F3D0] px-3.5 py-2.5 text-xs font-semibold text-[#065F46]">
              {deleteSuccessMsg}
            </div>
          )}

          {deleteOpen && (
            <form onSubmit={handleRequestAccountDeletion} className="pt-3 border-t border-[#F4E6EC] space-y-3">
              <div className="rounded-[14px] bg-[#FDF4F8] border border-[#79052F]/15 p-3 flex items-start gap-2 text-xs text-[#5E414C]">
                <AlertTriangle className="w-4 h-4 text-[#79052F] shrink-0 mt-0.5" />
                <span>
                  Tu solicitud se envía al administrador con estado pendiente sin borrar tu cuenta del sistema; seguirás pudiendo iniciar sesión normalmente mientras se revisa.
                </span>
              </div>

              {deleteError && (
                <div className="rounded-[14px] bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-semibold text-[#991B1B]">
                  {deleteError}
                </div>
              )}

              <input
                type="text"
                required
                minLength={6}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="Motivo de la solicitud (mínimo 6 caracteres)"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8EFF3] text-xs focus:outline-none focus:ring-2 focus:ring-[#79052F]"
              />
              <input
                type="password"
                required
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Confirma tu contraseña actual"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8EFF3] text-xs focus:outline-none focus:ring-2 focus:ring-[#79052F]"
              />
              <TactileButton type="submit" variant="secondary" fullWidth disabled={deletingAccount}>
                {deletingAccount ? 'Registrando solicitud...' : 'Enviar solicitud al administrador'}
              </TactileButton>
            </form>
          )}
        </div>
      )}

      <PWAInstallButton variant="card" />

      <TactileButton variant="outline" fullWidth onClick={onLogout} className="text-[#B91C1C]">
        <LogOut className="w-4 h-4" />
        <span>Cerrar sesión</span>
      </TactileButton>
    </div>
  );
}

function ProfileRow({
  icon: Icon,
  label,
  subtitle,
  onClick,
  highlight = false,
}: {
  icon: React.ComponentType<any>;
  label: string;
  subtitle: string;
  onClick: () => void;
  highlight?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full min-h-[64px] px-5 py-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
        highlight ? 'bg-[#FDF4F8] hover:bg-[#fae9f1]' : 'hover:bg-[#FCF8FA]'
      }`}
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div
          className={`h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 ${
            highlight ? 'bg-[#79052F] text-white' : 'bg-[#F8EFF3] text-[#79052F]'
          }`}
        >
          <Icon className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold text-[#1E0A12] truncate">{label}</p>
          <p className="text-xs text-[#6B4E58] truncate">{subtitle}</p>
        </div>
      </div>
      <ChevronRight className="w-4 h-4 text-[#8C6E79] shrink-0" />
    </button>
  );
}
