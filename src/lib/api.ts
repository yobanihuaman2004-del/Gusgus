export const ADMIN_EMAIL = 'yobanihuaman2004@gmail.com';

export function isStrictAdmin(
  user: { isAdmin?: boolean; email?: string; emailVerified?: boolean } | null | undefined
): boolean {
  return Boolean(
    user &&
      user.isAdmin &&
      user.emailVerified &&
      user.email?.trim().toLowerCase() === ADMIN_EMAIL
  );
}

const SESSION_STORAGE_KEY = 'gusgus_session_token';
const SUPABASE_STORAGE_KEY = 'gusgus_supabase_auth';

let inMemoryToken: string | null = null;

export function clearPersistedAuthArtifacts() {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    window.localStorage.removeItem(SUPABASE_STORAGE_KEY);
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    window.sessionStorage.removeItem(SUPABASE_STORAGE_KEY);
  } catch {
    // Ignorar si almacenamiento del navegador no está disponible
  }
}

export function setAuthToken(token: string | null) {
  inMemoryToken = token && token.trim() ? token.trim() : null;
  clearPersistedAuthArtifacts();
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export async function apiRequest<T = any>(
  path: string,
  options: {
    method?: string;
    body?: any;
  } = {}
): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Error de conexión con GusGus') as Error & {
      status?: number;
      data?: any;
    };
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

export function formatSoles(amount: number | null | undefined): string {
  const num = Number(amount || 0);
  return `S/ ${num.toLocaleString('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getDealStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    disponible: 'Esperando contraparte',
    pendiente_pago: 'Pendiente de pago',
    comprobante_enviado: 'Comprobante enviado',
    pago_verificado: 'Dinero llegó · En garantía',
    enviado: 'Enviado · En garantía',
    recibido: 'Pedido recibido · Por desembolsar',
    en_disputa: 'En disputa',
    completado: 'Desembolsado',
    devuelto: 'Devuelto',
    cancelado: 'Cancelado',
    expirado: 'Expirado',
  };
  return labels[status] || status.replace(/_/g, ' ');
}

export async function fileToCompressedDataUrl(file: File, maxDim = 1400): Promise<string> {
  if (file.type === 'application/pdf') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('No se pudo leer el PDF.'));
      reader.readAsDataURL(file);
    });
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(outType, 0.86));
      };
      img.onerror = () => reject(new Error('Imagen no válida.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(file);
  });
}
