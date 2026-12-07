import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { ADMIN_EMAIL } from './db.ts';
import { uploadStorageFileToSupabase } from './supabaseSync.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
function getSigningSecret(): string {
  return process.env.SESSION_SECRET || EPHEMERAL_SECRET;
}

export const STORAGE_ROOT = path.resolve(process.cwd(), 'storage');
const ALLOWED_BUCKETS = new Set(['avatars', 'qr', 'deal-photos', 'tickets', 'proofs']);
const PUBLIC_BUCKETS = new Set(['avatars', 'qr']);

for (const bucket of ALLOWED_BUCKETS) {
  const dir = path.join(STORAGE_ROOT, bucket);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function generateOtp6(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function generateDealCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'GG-';
  const bytes = crypto.randomBytes(8);
  for (let i = 0; i < 8; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function generateReferenceCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'REF-';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function isAdminUser(email?: string | null, emailVerified?: number | boolean): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === ADMIN_EMAIL && Boolean(emailVerified);
}

export function signStoragePath(storagePath: string, expiresInSeconds = 900): string {
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const payload = `${storagePath}:${exp}`;
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('hex');
  return `/api/files/signed?path=${encodeURIComponent(storagePath)}&exp=${exp}&sig=${sig}`;
}

export function verifySignedStoragePath(storagePath: string, expStr: string, sig: string): boolean {
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const payload = `${storagePath}:${exp}`;
  const expected = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('hex');
  if (sig.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

export function resolveSafeStoragePath(storagePath: string): { bucket: string; fullPath: string } | null {
  const normalized = storagePath.replace(/^\/+/, '');
  const parts = normalized.split('/');
  if (parts.length !== 2) return null;
  const [bucket, filename] = parts;
  if (!ALLOWED_BUCKETS.has(bucket)) return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return null;
  const bucketDir = path.resolve(STORAGE_ROOT, bucket);
  const fullPath = path.resolve(bucketDir, filename);
  if (!fullPath.startsWith(bucketDir + path.sep)) return null;
  return { bucket, fullPath };
}

export function isPublicBucket(bucket: string): boolean {
  return PUBLIC_BUCKETS.has(bucket);
}

export function parseAndSaveDataUrl(
  dataUrl: string,
  bucket: string,
  allowPdf = false
): { storagePath: string; sha256: string; mime: string } {
  if (!ALLOWED_BUCKETS.has(bucket)) {
    throw new Error('Bucket no permitido');
  }
  const match = /^data:(image\/(?:png|jpeg|jpg|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    throw new Error('Formato de archivo inválido. Usa PNG, JPG, WEBP' + (allowPdf ? ' o PDF.' : '.'));
  }
  const mime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  if (mime === 'application/pdf' && !allowPdf) {
    throw new Error('Solo se permiten imágenes para este campo.');
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) {
    throw new Error('El archivo debe pesar menos de 8 MB.');
  }

  // Verificar magic bytes reales
  const isPng = buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const isJpg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp =
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  const isPdf = buffer.subarray(0, 4).toString('ascii') === '%PDF';

  if (
    (mime === 'image/png' && !isPng) ||
    (mime === 'image/jpeg' && !isJpg) ||
    (mime === 'image/webp' && !isWebp) ||
    (mime === 'application/pdf' && !isPdf)
  ) {
    throw new Error('El contenido del archivo no coincide con su formato.');
  }

  const ext =
    mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : mime === 'application/pdf' ? 'pdf' : 'jpg';
  const filename = `${crypto.randomUUID()}.${ext}`;
  const bucketDir = path.resolve(STORAGE_ROOT, bucket);
  const fullPath = path.resolve(bucketDir, filename);
  if (!fullPath.startsWith(bucketDir + path.sep)) {
    throw new Error('Ruta inválida');
  }

  fs.writeFileSync(fullPath, buffer);
  const storagePath = `${bucket}/${filename}`;
  void uploadStorageFileToSupabase(storagePath, buffer, mime);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  return { storagePath, sha256, mime };
}

export async function sendOtpEmail(
  toEmail: string,
  code: string,
  purpose: 'verify' | 'recovery'
): Promise<{ deliveredViaSmtp: boolean; previewCode?: string }> {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const from = process.env.SMTP_FROM?.trim() || 'GusGus <no-reply@gusgus.pe>';

  if (host && user && pass) {
    const transporter = nodemailer.createTransport({
      host,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user, pass },
    });

    const subject =
      purpose === 'verify'
        ? `Tu código de verificación GusGus: ${code}`
        : `Código de recuperación GusGus: ${code}`;

    const html = `
      <div style="font-family: 'Plus Jakarta Sans', Arial, sans-serif; background:#F8EFF3; padding:28px 16px;">
        <div style="max-width:460px; margin:0 auto; background:#FFFFFF; border-radius:22px; overflow:hidden;">
          <div style="background:linear-gradient(135deg,#79052F,#5A0426); padding:24px; text-align:center;">
            <h1 style="margin:0; color:#FFFFFF; font-size:22px;">GusGus</h1>
            <p style="margin:4px 0 0; color:#FFD3E3; font-size:12px;">Compra · Vende · Confía</p>
          </div>
          <div style="padding:24px; color:#1E0A12;">
            <h2 style="margin:0 0 10px; font-size:17px;">${
              purpose === 'verify' ? 'Confirma tu cuenta' : 'Recupera tu contraseña'
            }</h2>
            <p style="margin:0 0 18px; font-size:14px; color:#5B414B;">
              Tu código de 6 dígitos (expira en 10 minutos):
            </p>
            <div style="background:#F8EFF3; border-radius:14px; padding:16px; text-align:center; font-family:monospace; font-size:30px; font-weight:700; letter-spacing:8px; color:#79052F;">
              ${code}
            </div>
          </div>
        </div>
      </div>
    `;

    await transporter.sendMail({ from, to: toEmail, subject, html });
    return { deliveredViaSmtp: true };
  }

  // En vista previa sin SMTP configurado, devolvemos el código para permitir pruebas reales de los 6 dígitos
  return { deliveredViaSmtp: false, previewCode: code };
}
