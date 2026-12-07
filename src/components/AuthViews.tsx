import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, Eye, EyeOff, KeyRound, Mail, Phone, ShieldCheck, Snowflake, User } from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api';
import { UserProfile } from '../types';
import { TactileButton } from './MotionPrimitives';
import { PWAInstallButton } from './PWAComponents';
import {
  FestiveGarlandAccent,
  FestiveHollyCorner,
  FestiveToggleButton,
  SnowfallOverlay,
} from './FestiveDecor';

type AuthMode = 'login' | 'register' | 'verify-email' | 'forgot' | 'reset';

export function AuthViews({
  onAuthenticated,
  onShowOnboarding,
  festiveMode = true,
  onToggleFestive,
}: {
  onAuthenticated: (user: UserProfile) => void;
  onShowOnboarding: () => void;
  festiveMode?: boolean;
  onToggleFestive?: () => void;
}) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [info, setInfo] = useState('');
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setErrorCode(null);
    setInfo('');
    setLoading(true);
    try {
      const data = await apiRequest<{
        token: string;
        user: UserProfile;
      }>('/api/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err: any) {
      if (err?.data?.requiresVerification) {
        setPreviewCode(err.data.previewCode || null);
        setResendCooldown(60);
        setMode('verify-email');
        setInfo('Confirma tu correo con el código de 6 dígitos que enviamos.');
      } else {
        setErrorCode(err?.data?.code || null);
        setError(err.message || 'No se pudo iniciar sesión.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: { name, phone, email, password },
      });
      setPreviewCode(data.previewCode || null);
      setResendCooldown(60);
      setOtp('');
      setMode('verify-email');
      setInfo('Ingresa el código de 6 dígitos enviado a tu correo.');
    } catch (err: any) {
      setError(err.message || 'No se pudo crear la cuenta.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/verify-email', {
        method: 'POST',
        body: { email, code: otp },
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err: any) {
      setError(err.message || 'Código inválido.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/forgot-password', {
        method: 'POST',
        body: { email },
      });
      setPreviewCode(data.previewCode || null);
      setResendCooldown(60);
      setOtp('');
      setMode('reset');
      setInfo('Ingresa el código de 6 dígitos y tu nueva contraseña.');
    } catch (err: any) {
      setError(err.message || 'No se pudo enviar el código.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        body: { email, code: otp, newPassword },
      });
      setPreviewCode(null);
      setOtp('');
      setNewPassword('');
      setMode('login');
      setInfo('Contraseña actualizada. Ya puedes ingresar.');
    } catch (err: any) {
      setError(err.message || 'No se pudo actualizar la contraseña.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async (purpose: 'verify' | 'recovery') => {
    if (resendCooldown > 0) return;
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/resend-otp', {
        method: 'POST',
        body: { email, purpose },
      });
      setPreviewCode(data.previewCode || null);
      setResendCooldown(60);
      setInfo('Nuevo código de 6 dígitos enviado.');
    } catch (err: any) {
      setError(err.message || 'Espera un momento antes de reenviar.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={`min-h-screen w-full flex flex-col relative overflow-hidden ${
        festiveMode
          ? 'bg-gradient-to-br from-[#4C021F] via-[#79052F] to-[#991B1B]'
          : 'bg-gradient-to-br from-[#79052F] via-[#6B042A] to-[#5A0426]'
      }`}
    >
      <SnowfallOverlay active={festiveMode} />
      <header className="relative z-10 px-6 pt-7 pb-6 max-w-5xl w-full mx-auto flex items-center justify-between gap-2 text-white">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`h-12 w-12 rounded-2xl bg-white p-1 overflow-hidden shadow-md shrink-0 ${
              festiveMode ? 'ring-2 ring-[#FDE68A]/85' : ''
            }`}
          >
            <img
              src="/pwa-192x192.png"
              alt="Logo GusGus"
              className="w-full h-full object-contain rounded-xl"
            />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-extrabold tracking-tight leading-none">GusGus</h1>
            <p
              className={`text-xs mt-1 flex items-center gap-1 truncate ${
                festiveMode ? 'text-[#FDE68A]' : 'text-[#FFD3E3]'
              }`}
            >
              {festiveMode && <Snowflake className="w-3 h-3 shrink-0" />}
              <span>{festiveMode ? 'Edición Navidad · Compra · Vende · Confía' : 'Compra · Vende · Confía'}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onToggleFestive && (
            <FestiveToggleButton active={festiveMode} onToggle={onToggleFestive} />
          )}
          <button
            type="button"
            onClick={onShowOnboarding}
            className="min-h-[44px] px-3 text-xs font-semibold text-[#FFD3E3] hover:text-white transition-colors cursor-pointer"
          >
            ¿Cómo funciona?
          </button>
        </div>
      </header>

      <main
        className={`relative z-10 flex-1 rounded-t-[28px] px-5 pt-4 pb-10 max-w-5xl w-full mx-auto shadow-2xl ${
          festiveMode ? 'bg-[#FCF7F4]' : 'bg-[#F8EFF3]'
        }`}
      >
        <FestiveGarlandAccent active={festiveMode} />
        <div className="max-w-md mx-auto">
          {mode !== 'login' && (
            <button
              type="button"
              onClick={() => {
                setError('');
                setInfo('');
                setMode(mode === 'reset' ? 'forgot' : 'login');
              }}
              className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-semibold text-[#79052F] mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Volver
            </button>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={mode}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className={`relative overflow-hidden bg-white rounded-[24px] p-6 sm:p-7 ${
                festiveMode
                  ? 'shadow-[0_14px_36px_-10px_rgba(121,5,47,0.16)] border border-[#D97706]/25'
                  : 'shadow-[0_10px_30px_-8px_rgba(90,4,38,0.1)]'
              }`}
            >
              <FestiveHollyCorner active={festiveMode} />
              {mode === 'login' && (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <h2 className="text-2xl font-extrabold text-[#1E0A12]">Iniciar sesión</h2>
                    <p className="text-sm text-[#6B4E58] mt-1">
                      Protege tus compras y ventas con pruebas reales.
                    </p>
                  </div>

                  {error && (
                    <div className="space-y-2">
                      <AlertBanner type="error" text={error} />
                      {errorCode === 'EMAIL_NOT_FOUND' && (
                        <button
                          type="button"
                          onClick={() => {
                            setError('');
                            setErrorCode(null);
                            setMode('register');
                          }}
                          className="text-xs font-bold text-[#79052F] underline cursor-pointer"
                        >
                          Crear una cuenta nueva con {email || 'este correo'}
                        </button>
                      )}
                      {errorCode === 'INVALID_PASSWORD' && (
                        <button
                          type="button"
                          onClick={() => {
                            setError('');
                            setErrorCode(null);
                            setMode('forgot');
                          }}
                          className="text-xs font-bold text-[#79052F] underline cursor-pointer"
                        >
                          Recuperar mi contraseña ahora
                        </button>
                      )}
                    </div>
                  )}
                  {info && <AlertBanner type="info" text={info} />}

                  <FieldLabel label="Correo electrónico">
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#8D6C77] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="tu@correo.com"
                        className="w-full min-h-[48px] pl-10 pr-4 rounded-[16px] bg-[#F8EFF3] text-sm text-[#1E0A12] placeholder:text-[#9E7E89] focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                      />
                    </div>
                  </FieldLabel>

                  <FieldLabel label="Contraseña">
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-[#8D6C77] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPass ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Tu contraseña"
                        className="w-full min-h-[48px] pl-10 pr-12 rounded-[16px] bg-[#F8EFF3] text-sm text-[#1E0A12] placeholder:text-[#9E7E89] focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass((v) => !v)}
                        aria-label="Mostrar u ocultar contraseña"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-[#79052F] cursor-pointer"
                      >
                        {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </FieldLabel>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setInfo('');
                        setMode('forgot');
                      }}
                      className="text-xs font-semibold text-[#79052F] hover:text-[#FF3D81] py-1 cursor-pointer"
                    >
                      ¿Olvidaste tu contraseña?
                    </button>
                  </div>

                  <TactileButton type="submit" fullWidth neonGlow disabled={loading}>
                    {loading ? 'Ingresando...' : 'Ingresar'}
                  </TactileButton>

                  <div className="pt-2 text-center border-t border-[#F2E4EA] space-y-2">
                    <p className="text-[11px] text-[#7A5D67]">
                      Por tu seguridad, GusGus siempre te solicitará correo y contraseña al abrir la app. Tu cuenta, perfil e historial nunca se borran aunque cierres sesión, cierres ventanas, desinstales la app o pases meses sin usarla.
                    </p>
                    <p className="text-xs text-[#6B4E58]">¿Aún no tienes cuenta?</p>
                    <TactileButton
                      type="button"
                      variant="secondary"
                      fullWidth
                      onClick={() => {
                        setError('');
                        setInfo('');
                        setMode('register');
                      }}
                    >
                      Crear cuenta
                    </TactileButton>
                  </div>
                </form>
              )}

              {mode === 'register' && (
                <form onSubmit={handleRegister} className="space-y-4">
                  <div>
                    <h2 className="text-2xl font-extrabold text-[#1E0A12]">Crear cuenta</h2>
                    <p className="text-sm text-[#6B4E58] mt-1">
                      Confirmaremos tu correo con un código de 6 dígitos.
                    </p>
                  </div>

                  {error && <AlertBanner type="error" text={error} />}

                  <FieldLabel label="Nombre completo">
                    <div className="relative">
                      <User className="w-4 h-4 text-[#8D6C77] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Ej. Valeria Paredes"
                        className="w-full min-h-[48px] pl-10 pr-4 rounded-[16px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                      />
                    </div>
                  </FieldLabel>

                  <FieldLabel label="Celular">
                    <div className="relative">
                      <Phone className="w-4 h-4 text-[#8D6C77] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="999 888 777"
                        className="w-full min-h-[48px] pl-10 pr-4 rounded-[16px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                      />
                    </div>
                  </FieldLabel>

                  <FieldLabel label="Correo electrónico">
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#8D6C77] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="tu@correo.com"
                        className="w-full min-h-[48px] pl-10 pr-4 rounded-[16px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                      />
                    </div>
                  </FieldLabel>

                  <FieldLabel label="Contraseña (mínimo 8 caracteres)">
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-[#8D6C77] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPass ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Crea una contraseña segura"
                        className="w-full min-h-[48px] pl-10 pr-12 rounded-[16px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass((v) => !v)}
                        aria-label="Mostrar u ocultar contraseña"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-[#79052F] cursor-pointer"
                      >
                        {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </FieldLabel>

                  <TactileButton type="submit" fullWidth neonGlow disabled={loading}>
                    {loading ? 'Enviando código...' : 'Crear cuenta y verificar'}
                  </TactileButton>
                </form>
              )}

              {mode === 'verify-email' && (
                <form onSubmit={handleVerifyEmail} className="space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="h-11 w-11 rounded-2xl bg-[#F8EFF3] flex items-center justify-center text-[#79052F]">
                      <ShieldCheck className="w-6 h-6" />
                    </div>
                    <div>
                      <h2 className="text-xl font-extrabold text-[#1E0A12]">Confirmar correo</h2>
                      <p className="text-xs text-[#6B4E58]">{email}</p>
                    </div>
                  </div>

                  {error && <AlertBanner type="error" text={error} />}
                  {info && <AlertBanner type="info" text={info} />}
                  {previewCode && <PreviewOtpNotice code={previewCode} />}

                  <FieldLabel label="Código de 6 dígitos (vence en 10 min)">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="w-full min-h-[54px] text-center tracking-[0.45em] font-mono-tabular text-2xl font-bold rounded-[16px] bg-[#F8EFF3] text-[#79052F] focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                    />
                  </FieldLabel>

                  <TactileButton type="submit" fullWidth neonGlow disabled={loading || otp.length !== 6}>
                    {loading ? 'Verificando...' : 'Confirmar cuenta'}
                  </TactileButton>

                  <button
                    type="button"
                    disabled={resendCooldown > 0 || loading}
                    onClick={() => handleResend('verify')}
                    className="w-full min-h-[44px] text-xs font-semibold text-[#79052F] disabled:text-[#9E7E89] cursor-pointer"
                  >
                    {resendCooldown > 0
                      ? `Reenviar código en ${resendCooldown}s`
                      : 'Reenviar código de 6 dígitos'}
                  </button>
                </form>
              )}

              {mode === 'forgot' && (
                <form onSubmit={handleForgot} className="space-y-4">
                  <div>
                    <h2 className="text-2xl font-extrabold text-[#1E0A12]">Recuperar contraseña</h2>
                    <p className="text-sm text-[#6B4E58] mt-1">
                      Te enviaremos un código de 6 dígitos a tu correo registrado.
                    </p>
                  </div>
                  {error && <AlertBanner type="error" text={error} />}
                  <FieldLabel label="Correo electrónico">
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="tu@correo.com"
                      className="w-full min-h-[48px] px-4 rounded-[16px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                    />
                  </FieldLabel>
                  <TactileButton type="submit" fullWidth neonGlow disabled={loading}>
                    {loading ? 'Enviando...' : 'Enviar código de 6 dígitos'}
                  </TactileButton>
                </form>
              )}

              {mode === 'reset' && (
                <form onSubmit={handleReset} className="space-y-4">
                  <div>
                    <h2 className="text-xl font-extrabold text-[#1E0A12]">Nueva contraseña</h2>
                    <p className="text-xs text-[#6B4E58] mt-1">{email}</p>
                  </div>
                  {error && <AlertBanner type="error" text={error} />}
                  {info && <AlertBanner type="info" text={info} />}
                  {previewCode && <PreviewOtpNotice code={previewCode} />}

                  <FieldLabel label="Código de 6 dígitos">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="w-full min-h-[52px] text-center tracking-[0.45em] font-mono-tabular text-xl font-bold rounded-[16px] bg-[#F8EFF3] text-[#79052F] focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                    />
                  </FieldLabel>

                  <FieldLabel label="Nueva contraseña (mínimo 8 caracteres)">
                    <div className="relative">
                      <input
                        type={showPass ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Nueva contraseña"
                        className="w-full min-h-[48px] pl-4 pr-12 rounded-[16px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass((v) => !v)}
                        aria-label="Mostrar u ocultar contraseña"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-[#79052F] cursor-pointer"
                      >
                        {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </FieldLabel>

                  <TactileButton type="submit" fullWidth neonGlow disabled={loading || otp.length !== 6}>
                    {loading ? 'Guardando...' : 'Actualizar contraseña'}
                  </TactileButton>

                  <button
                    type="button"
                    disabled={resendCooldown > 0 || loading}
                    onClick={() => handleResend('recovery')}
                    className="w-full min-h-[44px] text-xs font-semibold text-[#79052F] disabled:text-[#9E7E89] cursor-pointer"
                  >
                    {resendCooldown > 0 ? `Reenviar código en ${resendCooldown}s` : 'Reenviar código'}
                  </button>
                </form>
              )}
            </motion.div>
          </AnimatePresence>

          <div className="mt-4">
            <PWAInstallButton variant="banner" />
          </div>
        </div>
      </main>
    </div>
  );
}

function FieldLabel({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-semibold text-[#4E333D]">{label}</span>
      {children}
    </label>
  );
}

function AlertBanner({ type, text }: { type: 'error' | 'info'; text: string }) {
  return (
    <div
      className={`rounded-[16px] px-4 py-3 text-xs font-medium leading-relaxed ${
        type === 'error'
          ? 'bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]'
          : 'bg-[#FDF2F8] text-[#79052F] border border-[#FBCFE8]'
      }`}
    >
      {text}
    </div>
  );
}

function PreviewOtpNotice({ code }: { code: string }) {
  return (
    <div className="rounded-[16px] bg-[#F8EFF3] border border-[#79052F]/15 px-4 py-3 text-xs text-[#4E333D]">
      <span className="font-semibold text-[#79052F]">Bandeja de correo (vista previa sin SMTP):</span>{' '}
      tu código de 6 dígitos es{' '}
      <strong className="font-mono-tabular text-sm text-[#79052F]">{code}</strong>
    </div>
  );
}
