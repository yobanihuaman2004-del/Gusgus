import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, RotateCcw, Send, Sparkles } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { GussMessage } from '../types';
import { TactileButton } from './MotionPrimitives';
import { FestiveHollyCorner } from './FestiveDecor';

const DEFAULT_WELCOME: GussMessage = {
  id: 'welcome',
  role: 'model',
  text: 'Hola, soy GUSS. Te ayudo con tus dudas sobre tratos GG, depósitos en custodia, revisión visual de productos, análisis de comprobantes de envío, entradas y disputas.',
};

const STARTER_PROMPTS = [
  '¿Cómo funciona el código GG-XXXXXXXX?',
  '¿Mi dinero ya está protegido en garantía?',
  '¿Qué revisa GusGus en las fotos y boletas de envío?',
  '¿Cómo evitar estafas antes de confirmar recepción?',
];

export function GussChatView({ festiveMode = true }: { festiveMode?: boolean }) {
  const [messages, setMessages] = useState<GussMessage[]>([DEFAULT_WELCOME]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [geminiConfigured, setGeminiConfigured] = useState(true);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingHistory(true);
      try {
        const res = await apiRequest<{
          messages: GussMessage[];
          geminiConfigured: boolean;
        }>('/api/guss/history');
        if (!active) return;
        setGeminiConfigured(Boolean(res.geminiConfigured));
        if (res.messages && res.messages.length > 0) {
          setMessages(res.messages);
        } else {
          setMessages([DEFAULT_WELCOME]);
        }
      } catch {
        // Mantiene bienvenida local si falla la lectura inicial
      } finally {
        if (active) setLoadingHistory(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;
    setError('');
    const tempUserMsg: GussMessage = {
      id: `tmp-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    setInput('');
    setLoading(true);
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);

    try {
      const res = await apiRequest<{ reply: string; messages?: GussMessage[] }>('/api/guss/chat', {
        method: 'POST',
        body: {
          message: trimmed,
        },
      });
      if (res.messages && res.messages.length > 0) {
        setMessages(res.messages);
      } else {
        setMessages((prev) => [
          ...prev,
          { id: `model-${Date.now()}`, role: 'model', text: res.reply },
        ]);
      }
    } catch (err: any) {
      if (err?.data?.code === 'AI_NOT_CONFIGURED' || err?.status === 503) {
        setGeminiConfigured(false);
      }
      setError(err.message || 'No se pudo consultar a GUSS.');
    } finally {
      setLoading(false);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    }
  };

  const handleResetChat = async () => {
    if (loading) return;
    setError('');
    try {
      await apiRequest('/api/guss/history', { method: 'DELETE' });
      setMessages([DEFAULT_WELCOME]);
    } catch (err: any) {
      setError(err.message || 'No se pudo reiniciar la conversación.');
    }
  };

  return (
    <div
      className={`relative max-w-3xl mx-auto bg-white rounded-[24px] shadow-[0_10px_30px_-8px_rgba(90,4,38,0.1)] overflow-hidden flex flex-col h-[calc(100vh-195px)] min-h-[460px] ${
        festiveMode ? 'border border-[#D97706]/30' : ''
      }`}
    >
      {/* Header del chat */}
      <div
        className={`relative overflow-hidden px-5 py-4 border-b flex items-center justify-between gap-3 ${
          festiveMode
            ? 'border-[#D97706]/25 bg-gradient-to-r from-white via-[#FCF7F4] to-[#FDF2F4]'
            : 'border-[#F2E4EA]'
        }`}
      >
        <FestiveHollyCorner active={festiveMode} />
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="relative shrink-0">
            <img
              src="/src/assets/images/guss_avatar_1796417417807.jpg"
              alt="Avatar de GUSS"
              referrerPolicy="no-referrer"
              className="h-12 w-12 rounded-2xl object-cover border border-[#79052F]/15"
            />
            {festiveMode && (
              <span className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full bg-white shadow-sm border border-[#D97706]/40 flex items-center justify-center">
                <Sparkles className="w-3 h-3 text-[#B91C1C]" />
              </span>
            )}
          </div>
          <div className="relative z-10 min-w-0">
            <h2 className="text-base font-extrabold text-[#1E0A12] truncate">
              GUSS · Asistente GusGus
            </h2>
            <p className="text-xs text-[#6B4E58] truncate">
              Historial guardado en tu cuenta · Máx. 10 consultas/min
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleResetChat}
          className="relative z-10 min-h-[38px] px-3 rounded-xl bg-[#F8EFF3] hover:bg-[#f0dfe6] text-[#79052F] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          title="Iniciar una nueva conversación"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Reiniciar chat</span>
        </button>
      </div>

      {!geminiConfigured && (
        <div className="px-4 py-2.5 bg-[#FFFBEB] border-b border-[#FCD34D] text-[#92400E] text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            El servicio de IA (GEMINI_API_KEY) aún no está configurado en el servidor. GUSS responderá cuando se configure en Settings &gt; Secrets.
          </span>
        </div>
      )}

      {/* Mensajes */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#FCF8FA]">
        {loadingHistory ? (
          <div className="text-xs text-[#7A5D67] text-center py-8">
            Cargando tu conversación anterior...
          </div>
        ) : (
          messages.map((m, idx) => {
            const isUser = m.role === 'user';
            return (
              <div
                key={m.id || idx}
                className={`flex items-end gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <img
                    src="/src/assets/images/guss_avatar_1796417417807.jpg"
                    alt="GUSS"
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 rounded-xl object-cover shrink-0"
                  />
                )}
                <div
                  className={`max-w-[82%] rounded-[20px] px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    isUser
                      ? festiveMode
                        ? 'bg-gradient-to-br from-[#79052F] to-[#B91C1C] text-white rounded-br-md shadow-md shadow-[#79052F]/20'
                        : 'bg-gradient-to-br from-[#79052F] to-[#5A0426] text-white rounded-br-md shadow-md shadow-[#79052F]/15'
                      : 'bg-white text-[#1E0A12] rounded-bl-md shadow-[0_4px_14px_-4px_rgba(90,4,38,0.08)] border border-[#D97706]/10'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            );
          })
        )}

        {loading && (
          <div className="flex items-end gap-2.5">
            <img
              src="/src/assets/images/guss_avatar_1796417417807.jpg"
              alt="GUSS escribiendo"
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-xl object-cover shrink-0"
            />
            <div className="bg-white rounded-[20px] rounded-bl-md px-4 py-3 text-xs text-[#79052F] font-semibold shadow-sm">
              GUSS está escribiendo...
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Sugerencias rápidas */}
      <div className="px-4 py-2.5 bg-white border-t border-[#F4E6EC] flex gap-2 overflow-x-auto">
        {STARTER_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => sendMessage(q)}
            className="min-h-[38px] px-3.5 rounded-xl bg-[#F8EFF3] hover:bg-[#f0dfe6] text-xs font-semibold text-[#79052F] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            {q}
          </button>
        ))}
      </div>

      {error && (
        <div className="px-4 py-2 bg-[#FEF2F2] text-[#991B1B] text-xs font-medium">{error}</div>
      )}

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="p-3 sm:p-4 bg-white border-t border-[#F2E4EA] flex items-center gap-2.5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Pregúntale a GUSS..."
          className="flex-1 min-h-[48px] px-4 rounded-[16px] bg-[#F8EFF3] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF3D81]"
        />
        <TactileButton type="submit" neonGlow disabled={loading || !input.trim()} className="px-4">
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">Enviar</span>
        </TactileButton>
      </form>
    </div>
  );
}
