import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check } from 'lucide-react';

interface RippleItem {
  id: number;
  x: number;
  y: number;
}

export function triggerHaptic(ms = 12) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
    } catch {
      // Ignorar si no es compatible
    }
  }
}

interface TactileButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  neonGlow?: boolean;
  fullWidth?: boolean;
}

export function TactileButton({
  children,
  className = '',
  variant = 'primary',
  neonGlow = false,
  fullWidth = false,
  onClick,
  disabled,
  type = 'button',
  ...rest
}: TactileButtonProps) {
  const [ripples, setRipples] = useState<RippleItem[]>([]);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled) return;
    triggerHaptic(12);
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left || rect.width / 2;
    const y = e.clientY - rect.top || rect.height / 2;
    const id = Date.now() + Math.random();
    setRipples((prev) => [...prev.slice(-3), { id, x, y }]);
    setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 600);
    onClick?.(e);
  };

  const baseStyles =
    'relative overflow-hidden select-none inline-flex items-center justify-center gap-2 font-semibold text-sm rounded-[18px] min-h-[48px] px-5 py-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF3D81] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0';

  const variants: Record<string, string> = {
    primary:
      'bg-gradient-to-r from-[#79052F] to-[#5A0426] text-white shadow-lg shadow-[#79052F]/25 hover:brightness-110',
    secondary:
      'bg-[#F8EFF3] text-[#79052F] hover:bg-[#f1e1e8] border border-[#79052F]/12',
    outline:
      'bg-white text-[#79052F] border border-[#79052F]/20 hover:bg-[#F8EFF3]',
    ghost: 'bg-transparent text-[#79052F] hover:bg-[#79052F]/6',
    danger: 'bg-[#B91C1C] text-white hover:bg-[#991B1B] shadow-md shadow-red-900/15',
  };

  return (
    <motion.button
      type={type}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.96 }}
      transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
      onClick={handleClick}
      className={`${baseStyles} ${variants[variant]} ${neonGlow && !disabled ? 'animate-neon-pulse' : ''} ${
        fullWidth ? 'w-full' : ''
      } ${className}`}
      {...(rest as any)}
    >
      {ripples.map((r) => (
        <span
          key={r.id}
          style={{ left: r.x, top: r.y }}
          className="pointer-events-none absolute h-14 w-14 rounded-full bg-white/30 animate-ripple"
        />
      ))}
      <span className="relative z-10 inline-flex items-center justify-center gap-2">{children}</span>
    </motion.button>
  );
}

export function SkeletonCard({ rows = 3 }: { rows?: number }) {
  return (
    <div className="bg-white rounded-[22px] p-5 shadow-[0_6px_24px_-6px_rgba(90,4,38,0.08)] animate-pulse space-y-3">
      <div className="h-4 w-1/3 rounded-lg bg-[#F1E2E8]" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-3.5 w-full rounded-lg bg-[#F8EFF3]" />
      ))}
    </div>
  );
}

export function ActionSuccessOverlay({
  visible,
  title,
  subtitle,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
}) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A0212]/60 backdrop-blur-sm px-6"
        >
          <motion.div
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white rounded-[24px] p-7 max-w-sm w-full text-center shadow-2xl"
          >
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.08, type: 'spring', stiffness: 320, damping: 20 }}
              className="mx-auto mb-4 h-16 w-16 rounded-full bg-gradient-to-br from-[#79052F] to-[#FF3D81] flex items-center justify-center text-white shadow-lg shadow-[#FF3D81]/30"
            >
              <Check className="w-8 h-8" strokeWidth={2.5} />
            </motion.div>
            <h3 className="text-lg font-bold text-[#1E0A12]">{title}</h3>
            {subtitle && <p className="mt-1.5 text-sm text-[#6B4E58]">{subtitle}</p>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
