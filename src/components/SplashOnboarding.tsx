import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, ShieldCheck, Snowflake, Sparkles } from 'lucide-react';
import { TactileButton } from './MotionPrimitives';
import {
  FestiveGarlandAccent,
  FestiveHangingOrnaments,
  SnowfallOverlay,
} from './FestiveDecor';

const ONBOARDING_SLIDES = [
  {
    title: 'Acuerda con tu vendedor y crea el trato',
    description:
      'Conversa por WhatsApp o redes sociales como siempre. El vendedor crea el trato con fotos reales y genera un código único GG-XXXXXXXX.',
    image: '/src/assets/images/onboarding_deal_1796417415706.jpg',
    kicker: 'Paso 01 · Acuerdo privado',
  },
  {
    title: 'Paga seguro con GusGus',
    description:
      'Tu dinero queda protegido en garantía hasta comprobar que todo está correcto. Cada movimiento queda registrado con respaldo fotográfico.',
    image: '/src/assets/images/onboarding_escrow_1796417416964.jpg',
    kicker: 'Paso 02 · Custodia verificada',
  },
  {
    title: 'Recibe y confirma con foto',
    description:
      'El vendedor sube la foto del envío y tú subes las fotos al recibir. Solo entonces GusGus desembolsa el pago de forma segura.',
    image: '/src/assets/images/onboarding_verify_1796417416698.jpg',
    kicker: 'Paso 03 · Entrega con pruebas',
  },
];

export function SplashOnboarding({
  onFinish,
  festiveMode = true,
}: {
  onFinish: () => void;
  festiveMode?: boolean;
}) {
  const [phase, setPhase] = useState<'splash' | 'onboarding'>('splash');
  const [step, setStep] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPhase('onboarding');
    }, 2000);
    return () => clearTimeout(timer);
  }, []);

  if (phase === 'splash') {
    return (
      <div
        onClick={() => setPhase('onboarding')}
        className={`min-h-screen w-full text-white flex flex-col justify-between relative overflow-hidden cursor-pointer select-none ${
          festiveMode
            ? 'bg-gradient-to-br from-[#4C021F] via-[#79052F] to-[#991B1B]'
            : 'bg-gradient-to-br from-[#79052F] via-[#6B042A] to-[#5A0426]'
        }`}
      >
        <SnowfallOverlay active={festiveMode} />
        <FestiveHangingOrnaments active={festiveMode} />
        <div className="flex-1 flex flex-col items-center justify-center px-6 pt-12 pb-28 z-10">
          <motion.div
            initial={{ scale: 0.78, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="relative mb-6"
          >
            <div
              className={`h-28 w-28 rounded-3xl bg-white p-2 shadow-2xl shadow-black/30 overflow-hidden ${
                festiveMode ? 'ring-2 ring-[#FDE68A]/85' : ''
              }`}
            >
              <img
                src="/pwa-192x192.png"
                alt="Logo oficial GusGus"
                className="w-full h-full object-contain rounded-2xl"
              />
            </div>
          </motion.div>
          <motion.h1
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.15, duration: 0.5 }}
            className="text-4xl font-extrabold tracking-tight flex items-center gap-2"
          >
            <span>GusGus</span>
            {festiveMode && <Sparkles className="w-5 h-5 text-[#FDE68A] animate-twinkle" />}
          </motion.h1>
          <motion.p
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.28, duration: 0.5 }}
            className={`mt-2.5 text-sm font-medium tracking-wide flex items-center gap-1.5 ${
              festiveMode ? 'text-[#FDE68A]' : 'text-[#FFD6E6]'
            }`}
          >
            {festiveMode && <Snowflake className="w-3.5 h-3.5" />}
            <span>{festiveMode ? 'Edición Navidad · Compra · Vende · Confía' : 'Compra · Vende · Confía'}</span>
          </motion.p>
        </div>

        {/* Ola blanca inferior */}
        <motion.div
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.18, duration: 0.6 }}
          className="relative w-full leading-none"
        >
          <svg
            viewBox="0 0 1440 220"
            className="w-full h-36 sm:h-44 block"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {festiveMode && (
              <path
                fill="none"
                stroke="#FDE68A"
                strokeOpacity="0.45"
                strokeWidth="4"
                d="M0,96L60,112C120,128,240,160,360,160C480,160,600,128,720,106.7C840,85,960,75,1080,85.3C1200,96,1320,128,1380,144L1440,160"
              />
            )}
            <path
              fill={festiveMode ? '#FCF7F4' : '#F8EFF3'}
              d="M0,96L60,112C120,128,240,160,360,160C480,160,600,128,720,106.7C840,85,960,75,1080,85.3C1200,96,1320,128,1380,144L1440,160L1440,220L1380,220C1320,220,1200,220,1080,220C960,220,840,220,720,220C600,220,480,220,360,220C240,220,120,220,60,220L0,220Z"
            />
          </svg>
          <div className={`${festiveMode ? 'bg-[#FCF7F4]' : 'bg-[#F8EFF3]'} pb-10 pt-2 px-5 text-center space-y-3`}>
            <span className="block text-xs font-medium text-[#79052F]/80">
              Intermediario de dinero con pruebas fotográficas
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onFinish();
              }}
              className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-2xl bg-[#79052F] text-white text-xs font-bold shadow-sm hover:bg-[#5A0426] transition-colors cursor-pointer"
            >
              Ya tengo cuenta · Iniciar sesión
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  const current = ONBOARDING_SLIDES[step];
  const isLast = step === ONBOARDING_SLIDES.length - 1;

  return (
    <div
      className={`min-h-screen w-full flex flex-col relative overflow-hidden ${
        festiveMode
          ? 'bg-gradient-to-br from-[#4C021F] via-[#79052F] to-[#991B1B]'
          : 'bg-gradient-to-br from-[#79052F] to-[#5A0426]'
      }`}
    >
      <SnowfallOverlay active={festiveMode} />
      <header className="relative z-10 px-6 pt-6 pb-5 flex items-center justify-between max-w-4xl w-full mx-auto text-white">
        <div className="flex items-center gap-3">
          <div
            className={`h-10 w-10 rounded-xl bg-white p-1 overflow-hidden ${
              festiveMode ? 'ring-2 ring-[#FDE68A]/80' : ''
            }`}
          >
            <img
              src="/pwa-192x192.png"
              alt="GusGus"
              className="w-full h-full object-contain rounded-lg"
            />
          </div>
          <div>
            <span className="font-bold text-lg tracking-tight block leading-none">GusGus</span>
            {festiveMode && (
              <span className="text-[11px] font-medium text-[#FDE68A]">Edición Navidad</span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onFinish}
          className="min-h-[44px] px-4 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold text-white transition-colors cursor-pointer"
        >
          Iniciar sesión
        </button>
      </header>

      <main
        className={`relative z-10 flex-1 rounded-t-[28px] px-5 pt-4 pb-8 flex flex-col justify-between max-w-4xl w-full mx-auto shadow-2xl ${
          festiveMode ? 'bg-[#FCF7F4]' : 'bg-[#F8EFF3]'
        }`}
      >
        <FestiveGarlandAccent active={festiveMode} />
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 22 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -22 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center my-auto"
          >
            <div className="relative rounded-[22px] overflow-hidden bg-white shadow-[0_8px_28px_-6px_rgba(90,4,38,0.12)] aspect-[4/3]">
              <img
                src={current.image}
                alt={current.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="space-y-3 px-1">
              <p className="text-xs font-semibold text-[#79052F]">{current.kicker}</p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#1E0A12] leading-tight text-balance">
                {current.title}
              </h2>
              <p className="text-sm sm:text-base text-[#5E414C] leading-relaxed">
                {current.description}
              </p>
              <div className="pt-2 flex items-center gap-2 text-xs text-[#7A5D67]">
                <ShieldCheck className="w-4 h-4 text-[#79052F]" strokeWidth={1.8} />
                <span>Compra · Vende · Confía · Moneda Soles (S/)</span>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>

        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2" role="tablist" aria-label="Pasos de bienvenida">
            {ONBOARDING_SLIDES.map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Paso ${idx + 1}`}
                onClick={() => setStep(idx)}
                className={`h-2.5 rounded-full transition-all cursor-pointer ${
                  idx === step ? 'w-8 bg-[#FF3D81]' : 'w-2.5 bg-[#79052F]/20'
                }`}
              />
            ))}
          </div>

          <TactileButton
            neonGlow
            onClick={() => {
              if (isLast) onFinish();
              else setStep((s) => s + 1);
            }}
            className="w-full sm:w-auto min-w-[210px]"
          >
            <span>{isLast ? 'Comenzar ahora' : 'Siguiente'}</span>
            <ArrowRight className="w-4 h-4" />
          </TactileButton>
        </div>
      </main>
    </div>
  );
}
