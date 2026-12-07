import React from 'react';
import {
  Bell,
  Gift,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Star,
} from 'lucide-react';

interface SnowFlakeSpec {
  left: string;
  size: number;
  duration: string;
  delay: string;
  opacity: number;
  crystal?: boolean;
}

const SNOWFLAKES: SnowFlakeSpec[] = [
  { left: '5%', size: 3.5, duration: '11s', delay: '-1s', opacity: 0.42 },
  { left: '14%', size: 10, duration: '14.5s', delay: '-4s', opacity: 0.34, crystal: true },
  { left: '23%', size: 3, duration: '9.5s', delay: '-2.5s', opacity: 0.48 },
  { left: '33%', size: 4.5, duration: '12.5s', delay: '-6s', opacity: 0.35 },
  { left: '44%', size: 9, duration: '15s', delay: '-0.8s', opacity: 0.3, crystal: true },
  { left: '55%', size: 3.5, duration: '11.5s', delay: '-3.4s', opacity: 0.42 },
  { left: '66%', size: 10, duration: '14s', delay: '-2.1s', opacity: 0.34, crystal: true },
  { left: '77%', size: 3.5, duration: '10.2s', delay: '-1.8s', opacity: 0.46 },
  { left: '87%', size: 9, duration: '13.4s', delay: '-4.8s', opacity: 0.32, crystal: true },
  { left: '94%', size: 3, duration: '11.4s', delay: '-3.7s', opacity: 0.4 },
];

/**
 * Nieve discreta y destellos cálidos en borgoña, carmesí y dorado suave.
 */
export function SnowfallOverlay({ active = true }: { active?: boolean }) {
  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none z-0"
    >
      <div
        className="absolute -top-24 -left-16 w-72 h-72 rounded-full opacity-20 blur-3xl"
        style={{ background: 'radial-gradient(circle, #FDE68A 0%, transparent 70%)' }}
      />
      <div
        className="absolute top-12 -right-20 w-80 h-80 rounded-full opacity-20 blur-3xl"
        style={{ background: 'radial-gradient(circle, #DC2626 0%, transparent 72%)' }}
      />

      {SNOWFLAKES.map((flake, idx) =>
        flake.crystal ? (
          <svg
            key={idx}
            viewBox="0 0 24 24"
            className="animate-snowfall absolute -top-4 text-white"
            style={{
              left: flake.left,
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              opacity: flake.opacity,
              animationDuration: flake.duration,
              animationDelay: flake.delay,
              filter: 'drop-shadow(0 0 4px rgba(253, 230, 138, 0.38))',
            }}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          >
            <path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07" />
          </svg>
        ) : (
          <span
            key={idx}
            className="animate-snowfall absolute -top-3 rounded-full bg-white"
            style={{
              left: flake.left,
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              opacity: flake.opacity,
              animationDuration: flake.duration,
              animationDelay: flake.delay,
              boxShadow: '0 0 6px rgba(253, 230, 138, 0.35)',
            }}
          />
        )
      )}
    </div>
  );
}

/**
 * Guirnalda minimalista de luces suaves doradas y carmesí (elegante, sin árboles ni sobrecarga).
 */
export function FestiveGarlandAccent({ active = true }: { active?: boolean }) {
  if (!active) return null;

  const bulbs = [
    { cx: 40, cy: 11, color: '#FDE68A', glow: '#FDE68A', delay: '0s' },
    { cx: 118, cy: 14, color: '#DC2626', glow: '#FCA5A5', delay: '0.6s' },
    { cx: 204, cy: 10, color: '#F59E0B', glow: '#FDE68A', delay: '1.1s' },
    { cx: 296, cy: 14, color: '#FFFFFF', glow: '#FDE68A', delay: '0.3s' },
    { cx: 386, cy: 10, color: '#B91C1C', glow: '#FCA5A5', delay: '0.9s' },
    { cx: 472, cy: 14, color: '#F59E0B', glow: '#FDE68A', delay: '1.4s' },
    { cx: 556, cy: 11, color: '#FDE68A', glow: '#FDE68A', delay: '0.5s' },
  ];

  return (
    <div aria-hidden="true" className="w-full overflow-hidden pointer-events-none select-none mb-3.5">
      <svg viewBox="0 0 600 22" className="w-full h-4 sm:h-5" preserveAspectRatio="none">
        <path
          d="M0,4 Q75,17 150,6 T300,6 T450,6 T600,4"
          fill="none"
          stroke="#79052F"
          strokeWidth="1.2"
          strokeOpacity="0.2"
        />
        {bulbs.map((b, i) => (
          <g
            key={i}
            className="animate-twinkle"
            style={{ animationDelay: b.delay, transformOrigin: `${b.cx}px ${b.cy}px` }}
          >
            <circle cx={b.cx} cy={b.cy} r={5.2} fill={b.glow} fillOpacity="0.28" />
            <circle cx={b.cx} cy={b.cy} r={2.3} fill={b.color} fillOpacity="0.92" />
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * Destello sutil en esquina superior derecha de tarjetas (reemplaza adornos recargados).
 */
export function FestiveHollyCorner({ active = true }: { active?: boolean }) {
  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute top-0 right-0 w-24 h-24 overflow-hidden z-0"
    >
      <div
        className="absolute -top-10 -right-10 w-24 h-24 rounded-full opacity-20"
        style={{ background: 'radial-gradient(circle, #D97706 0%, transparent 72%)' }}
      />
      <Sparkles className="w-3.5 h-3.5 text-[#D97706]/55 absolute top-3.5 right-3.5" />
    </div>
  );
}

/**
 * Se mantiene exportado por compatibilidad sin superponer sombreros sobre el logo oficial navideño.
 */
export function FestiveSantaHatOverlay(_props: { active?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  return null;
}

/**
 * Esferas minimalistas sutiles borgoña y dorado para Splash (sin recargar).
 */
export function FestiveHangingOrnaments({ active = true }: { active?: boolean }) {
  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-x-0 top-0 flex justify-between px-6 sm:px-12 z-0 overflow-hidden opacity-75"
    >
      <svg viewBox="0 0 48 92" className="w-9 sm:w-11 h-16 sm:h-20 animate-sway">
        <line x1="24" y1="0" x2="24" y2="38" stroke="#FDE68A" strokeWidth="1" strokeOpacity="0.55" />
        <rect x="20" y="36" width="8" height="4" rx="1.5" fill="#D97706" />
        <circle cx="24" cy="56" r="16" fill="url(#luxuryGold)" />
        <defs>
          <radialGradient id="luxuryGold" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#FEF3C7" />
            <stop offset="55%" stopColor="#D97706" />
            <stop offset="100%" stopColor="#78350F" />
          </radialGradient>
        </defs>
      </svg>

      <svg
        viewBox="0 0 48 104"
        className="w-9 sm:w-11 h-20 sm:h-24 animate-sway"
        style={{ animationDelay: '-1.8s' }}
      >
        <line x1="24" y1="0" x2="24" y2="46" stroke="#FDE68A" strokeWidth="1" strokeOpacity="0.55" />
        <rect x="20" y="44" width="8" height="4" rx="1.5" fill="#FDE68A" />
        <circle cx="24" cy="65" r="17" fill="url(#luxuryCrimson)" />
        <defs>
          <radialGradient id="luxuryCrimson" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#FCA5A5" />
            <stop offset="50%" stopColor="#B91C1C" />
            <stop offset="100%" stopColor="#4C021F" />
          </radialGradient>
        </defs>
      </svg>
    </div>
  );
}

/**
 * Cabecera elegante borgoña · rojo navideño · dorado suave para paneles de GusGus.
 */
export function FestivePanelBanner({
  active = true,
  title,
  subtitle,
  icon = 'gift',
}: {
  active?: boolean;
  title: string;
  subtitle: string;
  icon?: 'gift' | 'tree' | 'candy' | 'bell' | 'wreath' | 'snowman' | 'star';
}) {
  if (!active) return null;

  const renderIcon = () => {
    switch (icon) {
      case 'bell':
        return <Bell className="w-5 h-5 text-[#FDE68A]" strokeWidth={2} />;
      case 'star':
        return <Star className="w-5 h-5 text-[#FDE68A]" strokeWidth={2} />;
      case 'wreath':
        return <ShieldCheck className="w-5 h-5 text-[#FDE68A]" strokeWidth={2} />;
      case 'candy':
        return <Snowflake className="w-5 h-5 text-[#FDE68A]" strokeWidth={2} />;
      default:
        return <Gift className="w-5 h-5 text-[#FDE68A]" strokeWidth={2} />;
    }
  };

  return (
    <div className="relative overflow-hidden rounded-[22px] bg-gradient-to-r from-[#4C021F] via-[#79052F] to-[#991B1B] text-white px-5 py-4 shadow-md border border-[#FDE68A]/30 flex items-center gap-3.5">
      <div className="h-10 w-10 rounded-2xl bg-white/12 backdrop-blur-sm border border-[#FDE68A]/35 flex items-center justify-center shrink-0">
        {renderIcon()}
      </div>
      <div className="min-w-0 pr-6">
        <p className="text-sm font-extrabold tracking-tight text-white truncate">{title}</p>
        <p className="text-xs text-[#FDE68A]/95 truncate">{subtitle}</p>
      </div>
      <Sparkles className="w-4 h-4 text-[#FDE68A]/85 absolute right-4 top-3.5 animate-twinkle" />
    </div>
  );
}

/**
 * Iconos vectoriales limpios para mantener compatibilidad con importaciones existentes.
 */
export function ChristmasNorthStarIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return <Sparkles className={`${className} text-[#D97706]`} strokeWidth={2} />;
}

export function ChristmasGiftIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return <Gift className={`${className} text-[#B91C1C]`} strokeWidth={2} />;
}

export function ChristmasBellIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return <Bell className={`${className} text-[#D97706]`} strokeWidth={2} />;
}

export function ChristmasWreathIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return <ShieldCheck className={`${className} text-[#79052F]`} strokeWidth={2} />;
}

export function ChristmasCandyCaneIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return <Snowflake className={`${className} text-[#79052F]`} strokeWidth={2} />;
}

export function ChristmasStockingIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return <Gift className={`${className} text-[#79052F]`} strokeWidth={2} />;
}

export function ChristmasTreeIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return <Star className={`${className} text-[#D97706]`} strokeWidth={2} />;
}

export function ChristmasSnowmanIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return <Snowflake className={`${className} text-[#B91C1C]`} strokeWidth={2} />;
}

/**
 * Botón táctil compacto para activar o desactivar el Modo Navideño.
 */
export function FestiveToggleButton({
  active,
  onToggle,
}: {
  active: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      aria-label={active ? 'Desactivar modo navideño' : 'Activar modo navideño'}
      title={active ? 'Modo navideño activo' : 'Activar modo navideño'}
      className={`min-h-[44px] min-w-[44px] sm:px-3 rounded-2xl flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
        active
          ? 'bg-gradient-to-r from-[#991B1B] to-[#79052F] text-[#FDE68A] border border-[#FDE68A]/45 shadow-sm'
          : 'bg-white/12 text-white/85 hover:bg-white/20'
      }`}
    >
      <Snowflake className="w-4 h-4 shrink-0" strokeWidth={2} />
      <span className="hidden md:inline">{active ? 'Navidad' : 'Clásico'}</span>
    </button>
  );
}
