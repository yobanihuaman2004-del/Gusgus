import { createClient, SupabaseClient } from '@supabase/supabase-js';

let browserClient: SupabaseClient | null = null;

export function getSupabaseBrowserConfig(): { url: string; anonKey: string; configured: boolean } {
  const url = String(import.meta.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  return {
    url,
    anonKey,
    configured: Boolean(url && anonKey),
  };
}

export function getSupabaseBrowserClient(): SupabaseClient | null {
  const { url, anonKey, configured } = getSupabaseBrowserConfig();
  if (!configured) return null;

  if (!browserClient) {
    browserClient = createClient(url, anonKey, {
      auth: {
        // Sin inicio de sesión automático: GusGus siempre solicita correo y contraseña al abrirse
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }

  return browserClient;
}
