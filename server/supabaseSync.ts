import { createClient, SupabaseClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';
import { db } from './db.ts';

const STORAGE_ROOT = path.resolve(process.cwd(), 'storage');
const ALLOWED_BUCKETS = new Set(['avatars', 'qr', 'deal-photos', 'tickets', 'proofs']);

function getSupabaseUrl(): string {
  return (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
}

function getServiceRoleKey(): string {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

function getAnonKey(): string {
  return (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
}

export function getSupabaseConfigStatus() {
  const url = getSupabaseUrl();
  const serviceRole = getServiceRoleKey();
  const anon = getAnonKey();
  const missing: string[] = [];
  if (!url) missing.push('SUPABASE_URL (o VITE_SUPABASE_URL)');
  if (!serviceRole) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!anon) missing.push('VITE_SUPABASE_ANON_KEY');
  return {
    configured: Boolean(url && serviceRole),
    clientConfigured: Boolean(url && anon),
    missing,
  };
}

let cachedAdminClient: SupabaseClient | null = null;
let cachedAdminKeySig = '';

function getAdminClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const key = getServiceRoleKey();
  if (!url || !key) return null;
  const sig = `${url}|${key.slice(0, 8)}`;
  if (!cachedAdminClient || cachedAdminKeySig !== sig) {
    cachedAdminClient = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    cachedAdminKeySig = sig;
  }
  return cachedAdminClient;
}

function getAnonClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const anon = getAnonKey();
  if (!url || !anon) return null;
  return createClient(url, anon, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function parseSafeStorageParts(
  storagePath: string
): { bucket: string; filename: string; fullPath: string } | null {
  const normalized = storagePath.replace(/^\/+/, '');
  const parts = normalized.split('/');
  if (parts.length !== 2) return null;
  const [bucket, filename] = parts;
  if (!ALLOWED_BUCKETS.has(bucket)) return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return null;
  const bucketDir = path.resolve(STORAGE_ROOT, bucket);
  const fullPath = path.resolve(bucketDir, filename);
  if (!fullPath.startsWith(bucketDir + path.sep)) return null;
  return { bucket, filename, fullPath };
}

function guessMimeFromFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  return 'image/jpeg';
}

function safeParseArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function safeParseObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

// ============================================================================
// STORAGE BUCKET SYNC (avatars, qr, deal-photos, tickets, proofs)
// ============================================================================
export async function uploadStorageFileToSupabase(
  storagePath: string,
  buffer: Buffer,
  contentType?: string
): Promise<boolean> {
  const client = getAdminClient();
  if (!client) return false;
  const parts = parseSafeStorageParts(storagePath);
  if (!parts) return false;

  try {
    const { error } = await client.storage.from(parts.bucket).upload(parts.filename, buffer, {
      contentType: contentType || guessMimeFromFilename(parts.filename),
      upsert: true,
    });
    if (error) {
      console.warn('[SupabaseStorage] Error subiendo archivo:', storagePath, error.message);
      return false;
    }
    return true;
  } catch (err: any) {
    console.warn('[SupabaseStorage] Excepción subiendo archivo:', storagePath, err?.message || err);
    return false;
  }
}

export async function deleteStorageFileFromSupabase(storagePath: string): Promise<void> {
  const client = getAdminClient();
  if (!client) return;
  const parts = parseSafeStorageParts(storagePath);
  if (!parts) return;
  try {
    await client.storage.from(parts.bucket).remove([parts.filename]);
  } catch {
    // Silencioso si no existe o falla red externa
  }
}

export async function ensureLocalStorageFile(storagePath: string): Promise<string | null> {
  const parts = parseSafeStorageParts(storagePath);
  if (!parts) return null;
  if (fs.existsSync(parts.fullPath)) return parts.fullPath;

  const client = getAdminClient();
  if (!client) return null;

  try {
    const { data, error } = await client.storage.from(parts.bucket).download(parts.filename);
    if (error || !data) return null;
    const arrBuf = await data.arrayBuffer();
    const buf = Buffer.from(arrBuf);
    if (buf.length === 0) return null;

    const bucketDir = path.dirname(parts.fullPath);
    if (!fs.existsSync(bucketDir)) {
      fs.mkdirSync(bucketDir, { recursive: true });
    }
    fs.writeFileSync(parts.fullPath, buf);
    return parts.fullPath;
  } catch {
    return null;
  }
}

// ============================================================================
// USERS & PROFILES SYNC
// ============================================================================
async function listAllSupabaseUsers(client: SupabaseClient) {
  const collected: any[] = [];
  let page = 1;
  const perPage = 1000;
  while (page <= 50) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage });
    if (error || !data?.users?.length) break;
    collected.push(...data.users);
    if (data.users.length < perPage) break;
    page += 1;
  }
  return collected;
}

export interface SupabaseUserSummary {
  id: string;
  email: string;
  emailConfirmed: boolean;
  name?: string;
  phone?: string;
  localUserId?: string;
  createdAt?: string;
}

export async function findSupabaseUserByEmail(email: string): Promise<SupabaseUserSummary | null> {
  const client = getAdminClient();
  if (!client) return null;

  try {
    const cleanEmail = email.trim().toLowerCase();
    const users = await listAllSupabaseUsers(client);
    const found = users.find((u) => u.email?.trim().toLowerCase() === cleanEmail);
    if (!found) return null;
    return {
      id: found.id,
      email: found.email || cleanEmail,
      emailConfirmed: Boolean(found.email_confirmed_at),
      name: typeof found.user_metadata?.name === 'string' ? found.user_metadata.name : undefined,
      phone: typeof found.user_metadata?.phone === 'string' ? found.user_metadata.phone : undefined,
      localUserId:
        typeof found.user_metadata?.local_user_id === 'string'
          ? found.user_metadata.local_user_id
          : undefined,
      createdAt: found.created_at,
    };
  } catch {
    return null;
  }
}

async function resolveSupabaseUserId(localUserId: string | null | undefined): Promise<string | null> {
  if (!localUserId) return null;
  const row = db
    .prepare('SELECT id, email, supabase_user_id FROM users WHERE id = ?')
    .get(localUserId) as { id: string; email: string; supabase_user_id?: string | null } | undefined;

  if (!row) return null;
  if (row.supabase_user_id) return row.supabase_user_id;

  const existing = await findSupabaseUserByEmail(row.email);
  if (existing) {
    db.prepare('UPDATE users SET supabase_user_id = ? WHERE id = ?').run(existing.id, row.id);
    return existing.id;
  }
  return null;
}

function resolveLocalUserId(sbUserId: string | null | undefined): string | null {
  if (!sbUserId) return null;
  const bySb = db
    .prepare('SELECT id FROM users WHERE supabase_user_id = ? OR id = ? LIMIT 1')
    .get(sbUserId, sbUserId) as { id: string } | undefined;
  return bySb?.id || null;
}

/**
 * Garantiza que exista un registro en public.profiles para el UUID de Supabase Auth.
 * NUNCA sobrescribe perfiles ya existentes; solo crea/repara perfiles faltantes.
 */
export async function ensureSupabaseProfileForUser(params: {
  supabaseUserId: string;
  email: string;
  name?: string;
  phone?: string;
  avatarUrl?: string | null;
  identityDocPath?: string | null;
  verified?: boolean;
  identityStatus?: string;
}): Promise<{
  name: string;
  phone: string;
  avatarUrl: string | null;
  identityDocPath: string | null;
  verified: boolean;
  identityStatus: string;
}> {
  const fallbackName = params.name?.trim() || params.email.split('@')[0] || 'Usuario GusGus';
  const fallbackPhone = params.phone?.trim() || '000000000';
  const fallbackVerified = Boolean(params.verified);
  const fallbackIdentityStatus = params.identityStatus || 'no_verificado';

  const client = getAdminClient();
  if (!client) {
    return {
      name: fallbackName,
      phone: fallbackPhone,
      avatarUrl: params.avatarUrl || null,
      identityDocPath: params.identityDocPath || null,
      verified: fallbackVerified,
      identityStatus: fallbackIdentityStatus,
    };
  }

  try {
    const { data: existingProf } = await client
      .from('profiles')
      .select('id, name, phone, avatar_url, identity_doc_path, verified, identity_status')
      .eq('id', params.supabaseUserId)
      .maybeSingle();

    if (existingProf) {
      return {
        name:
          typeof existingProf.name === 'string' && existingProf.name.trim()
            ? existingProf.name
            : fallbackName,
        phone:
          typeof existingProf.phone === 'string' && existingProf.phone.trim()
            ? existingProf.phone
            : fallbackPhone,
        avatarUrl: existingProf.avatar_url || params.avatarUrl || null,
        identityDocPath: existingProf.identity_doc_path || params.identityDocPath || null,
        verified: Boolean(existingProf.verified),
        identityStatus:
          typeof existingProf.identity_status === 'string'
            ? existingProf.identity_status
            : fallbackIdentityStatus,
      };
    }

    const { error: insertErr } = await client.from('profiles').upsert(
      {
        id: params.supabaseUserId,
        email: params.email.trim().toLowerCase() || null,
        name: fallbackName,
        phone: fallbackPhone,
        avatar_url: params.avatarUrl || null,
        identity_doc_path: params.identityDocPath || null,
        verified: fallbackVerified,
        identity_status: fallbackIdentityStatus,
      },
      { onConflict: 'id', ignoreDuplicates: true }
    );

    if (insertErr) {
      console.warn('[SupabaseSync] No se pudo insertar perfil faltante:', insertErr.message);
    }

    const { data: reloaded } = await client
      .from('profiles')
      .select('name, phone, avatar_url, identity_doc_path, verified, identity_status')
      .eq('id', params.supabaseUserId)
      .maybeSingle();

    if (reloaded) {
      return {
        name: reloaded.name || fallbackName,
        phone: reloaded.phone || fallbackPhone,
        avatarUrl: reloaded.avatar_url || null,
        identityDocPath: reloaded.identity_doc_path || null,
        verified: Boolean(reloaded.verified),
        identityStatus: reloaded.identity_status || fallbackIdentityStatus,
      };
    }
  } catch (err: any) {
    console.warn('[SupabaseSync] Error reparando perfil:', err?.message || err);
  }

  return {
    name: fallbackName,
    phone: fallbackPhone,
    avatarUrl: params.avatarUrl || null,
    identityDocPath: params.identityDocPath || null,
    verified: fallbackVerified,
    identityStatus: fallbackIdentityStatus,
  };
}

export type SupabasePasswordVerifyResult =
  | {
      status: 'ok';
      user: {
        id: string;
        email: string;
        emailConfirmed: boolean;
        name: string;
        phone: string;
        avatarUrl: string | null;
        identityDocPath: string | null;
        localUserId?: string;
        verified: boolean;
        identityStatus: string;
      };
      supabaseSession: {
        access_token: string;
        refresh_token: string;
        expires_at?: number;
      } | null;
    }
  | { status: 'email_not_confirmed'; email: string }
  | { status: 'invalid_credentials' }
  | { status: 'not_configured' };

export async function verifyPasswordAgainstSupabase(
  email: string,
  password: string
): Promise<SupabasePasswordVerifyResult> {
  const anonClient = getAnonClient();
  if (!anonClient) return { status: 'not_configured' };

  try {
    const cleanEmail = email.trim().toLowerCase();
    const { data, error } = await anonClient.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error || !data.user) {
      const msg = String(error?.message || '').toLowerCase();
      if (msg.includes('email not confirmed') || msg.includes('not confirmed')) {
        return { status: 'email_not_confirmed', email: cleanEmail };
      }
      return { status: 'invalid_credentials' };
    }

    const metaName =
      typeof data.user.user_metadata?.name === 'string' ? data.user.user_metadata.name : undefined;
    const metaPhone =
      typeof data.user.user_metadata?.phone === 'string'
        ? data.user.user_metadata.phone
        : undefined;

    const profile = await ensureSupabaseProfileForUser({
      supabaseUserId: data.user.id,
      email: data.user.email || cleanEmail,
      name: metaName,
      phone: metaPhone,
    });

    return {
      status: 'ok',
      user: {
        id: data.user.id,
        email: data.user.email || cleanEmail,
        emailConfirmed: Boolean(data.user.email_confirmed_at),
        name: profile.name,
        phone: profile.phone,
        avatarUrl: profile.avatarUrl,
        identityDocPath: profile.identityDocPath,
        localUserId:
          typeof data.user.user_metadata?.local_user_id === 'string'
            ? data.user.user_metadata.local_user_id
            : undefined,
        verified: profile.verified,
        identityStatus: profile.identityStatus,
      },
      supabaseSession: data.session
        ? {
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
            expires_at: data.session.expires_at,
          }
        : null,
    };
  } catch {
    return { status: 'invalid_credentials' };
  }
}

export async function verifySupabaseAccessToken(accessToken: string): Promise<{
  id: string;
  email: string;
  emailConfirmed: boolean;
  name: string;
  phone: string;
  avatarUrl: string | null;
  verified: boolean;
  identityStatus: string;
  localUserId?: string;
} | null> {
  const client = getAdminClient() || getAnonClient();
  if (!client || !accessToken.trim()) return null;

  try {
    const { data, error } = await client.auth.getUser(accessToken.trim());
    const rawEmail = data?.user?.email;
    if (error || !data?.user || !rawEmail) return null;

    const sbUser = data.user;
    const cleanEmail = rawEmail.trim().toLowerCase();
    const profile = await ensureSupabaseProfileForUser({
      supabaseUserId: sbUser.id,
      email: cleanEmail,
      name: typeof sbUser.user_metadata?.name === 'string' ? sbUser.user_metadata.name : undefined,
      phone: typeof sbUser.user_metadata?.phone === 'string' ? sbUser.user_metadata.phone : undefined,
    });

    return {
      id: sbUser.id,
      email: cleanEmail,
      emailConfirmed: Boolean(sbUser.email_confirmed_at),
      name: profile.name,
      phone: profile.phone,
      avatarUrl: profile.avatarUrl,
      verified: profile.verified,
      identityStatus: profile.identityStatus,
      localUserId:
        typeof sbUser.user_metadata?.local_user_id === 'string'
          ? sbUser.user_metadata.local_user_id
          : undefined,
    };
  } catch {
    return null;
  }
}

export async function syncUserToSupabase(params: {
  localUserId?: string;
  email: string;
  password?: string;
  name: string;
  phone: string;
  avatarUrl?: string | null;
  identityDocPath?: string | null;
  verified?: boolean;
  identityStatus?: string;
  emailConfirm?: boolean;
}): Promise<{ supabaseUserId: string | null; error?: string }> {
  const client = getAdminClient();
  if (!client) {
    return { supabaseUserId: null, error: 'Supabase no configurado en variables de entorno.' };
  }

  try {
    const cleanEmail = params.email.trim().toLowerCase();
    const row = params.localUserId
      ? (db
          .prepare('SELECT supabase_user_id FROM users WHERE id = ?')
          .get(params.localUserId) as { supabase_user_id?: string | null } | undefined)
      : undefined;

    let sbUserId = row?.supabase_user_id || null;

    if (!sbUserId) {
      const existing = await findSupabaseUserByEmail(cleanEmail);
      if (existing) {
        sbUserId = existing.id;
        if (params.password || params.emailConfirm !== undefined) {
          await client.auth.admin.updateUserById(sbUserId, {
            ...(params.password ? { password: params.password } : {}),
            ...(params.emailConfirm !== undefined ? { email_confirm: params.emailConfirm } : {}),
            user_metadata: {
              name: params.name,
              phone: params.phone,
              local_user_id: params.localUserId || sbUserId,
            },
          });
        }
      } else if (params.password) {
        const { data, error } = await client.auth.admin.createUser({
          email: cleanEmail,
          password: params.password,
          email_confirm: params.emailConfirm ?? false,
          user_metadata: {
            name: params.name,
            phone: params.phone,
            local_user_id: params.localUserId || undefined,
          },
        });
        if (error) {
          return { supabaseUserId: null, error: error.message };
        }
        if (data.user) {
          sbUserId = data.user.id;
        }
      }
    } else if (params.password || params.emailConfirm) {
      await client.auth.admin.updateUserById(sbUserId, {
        ...(params.password ? { password: params.password } : {}),
        ...(params.emailConfirm ? { email_confirm: true } : {}),
      });
    }

    if (sbUserId) {
      if (params.localUserId) {
        db.prepare('UPDATE users SET supabase_user_id = ? WHERE id = ?').run(
          sbUserId,
          params.localUserId
        );
      }

      await ensureSupabaseProfileForUser({
        supabaseUserId: sbUserId,
        email: cleanEmail,
        name: params.name,
        phone: params.phone,
        avatarUrl: params.avatarUrl || null,
        identityDocPath: params.identityDocPath || null,
        verified: Boolean(params.verified),
        identityStatus: params.identityStatus || 'no_verificado',
      });
    }

    return { supabaseUserId: sbUserId };
  } catch (err: any) {
    return { supabaseUserId: null, error: err?.message || 'Error al sincronizar con Supabase.' };
  }
}

export async function confirmSupabaseUserEmail(localUserId: string, email: string) {
  const client = getAdminClient();
  if (!client) return;

  try {
    const sbId = await resolveSupabaseUserId(localUserId);
    const targetId = sbId || (await findSupabaseUserByEmail(email))?.id || null;
    if (targetId) {
      await client.auth.admin.updateUserById(targetId, { email_confirm: true });
      db.prepare('UPDATE users SET supabase_user_id = ? WHERE id = ?').run(targetId, localUserId);
    }
  } catch {
    // No bloquear operación local si red externa falla
  }
}

export async function syncPasswordToSupabase(localUserId: string, email: string, newPassword: string) {
  const client = getAdminClient();
  if (!client) return;

  try {
    const sbId = (await resolveSupabaseUserId(localUserId)) || (await findSupabaseUserByEmail(email))?.id;
    if (sbId) {
      await client.auth.admin.updateUserById(sbId, {
        password: newPassword,
        email_confirm: true,
      });
      db.prepare('UPDATE users SET supabase_user_id = ? WHERE id = ?').run(sbId, localUserId);
    }
  } catch {
    // No bloquear operación local si red externa falla
  }
}

export async function syncProfileFieldsToSupabase(params: {
  localUserId: string;
  name: string;
  phone: string;
  avatarUrl?: string | null;
  identityDocPath?: string | null;
  verified: boolean;
  identityStatus: string;
}) {
  const client = getAdminClient();
  if (!client) return;

  try {
    const row = db
      .prepare('SELECT email, supabase_user_id FROM users WHERE id = ?')
      .get(params.localUserId) as { email?: string; supabase_user_id?: string | null } | undefined;
    const sbId = await resolveSupabaseUserId(params.localUserId);
    if (!sbId) return;

    await ensureSupabaseProfileForUser({
      supabaseUserId: sbId,
      email: row?.email || '',
      name: params.name,
      phone: params.phone,
      avatarUrl: params.avatarUrl || null,
      identityDocPath: params.identityDocPath || null,
      verified: params.verified,
      identityStatus: params.identityStatus,
    });

    await client
      .from('profiles')
      .update({
        name: params.name,
        phone: params.phone,
        ...(params.avatarUrl !== undefined ? { avatar_url: params.avatarUrl } : {}),
        ...(params.identityDocPath !== undefined ? { identity_doc_path: params.identityDocPath } : {}),
        verified: params.verified,
        identity_status: params.identityStatus,
      })
      .eq('id', sbId);
  } catch {
    // Silencioso en sync secundario
  }
}

// ============================================================================
// OPERATIONAL TABLES SYNC (SETTINGS, QRS, PAYOUTS, DEALS, WALLET, CHATS, ETC.)
// ============================================================================
export async function syncAppSettingsToSupabase() {
  const client = getAdminClient();
  if (!client) return;
  try {
    const s = db.prepare('SELECT * FROM app_settings WHERE id = 1').get() as any;
    if (!s) return;
    await client.from('app_settings').upsert(
      {
        id: 1,
        banco: s.banco,
        titular: s.titular,
        cci: s.cci,
        qr_url: s.qr_url || '',
        commission_rate: Number(s.commission_rate ?? 0.1),
        updated_at: s.updated_at || new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
  } catch {
    // Silencioso
  }
}

export async function syncAdminDigitalQrByIdToSupabase(qrId: string) {
  const client = getAdminClient();
  if (!client) return;
  try {
    const row = db.prepare('SELECT * FROM admin_digital_qrs WHERE id = ?').get(qrId) as any;
    if (!row) return;
    await client.from('admin_digital_qrs').upsert(
      {
        id: row.id,
        bank_name: row.bank_name,
        account_label: row.account_label || '',
        holder_name: row.holder_name || '',
        qr_path: row.qr_path,
        created_at: row.created_at,
      },
      { onConflict: 'id' }
    );
  } catch {
    // Silencioso
  }
}

export async function deleteAdminDigitalQrFromSupabase(qrId: string) {
  const client = getAdminClient();
  if (!client) return;
  try {
    await client.from('admin_digital_qrs').delete().eq('id', qrId);
  } catch {
    // Silencioso
  }
}

export async function syncUserPayoutAccountByIdToSupabase(accountId: string) {
  const client = getAdminClient();
  if (!client) return;
  try {
    const row = db.prepare('SELECT * FROM user_payout_accounts WHERE id = ?').get(accountId) as any;
    if (!row) return;
    const sbUserId = await resolveSupabaseUserId(row.user_id);
    if (!sbUserId) return;

    await client.from('user_payout_accounts').upsert(
      {
        id: row.id,
        user_id: sbUserId,
        account_type: row.account_type,
        institution: row.institution,
        account_number: row.account_number,
        holder_name: row.holder_name,
        qr_path: row.qr_path || null,
        created_at: row.created_at,
      },
      { onConflict: 'id' }
    );
  } catch {
    // Silencioso
  }
}

export async function deleteUserPayoutAccountFromSupabase(accountId: string) {
  const client = getAdminClient();
  if (!client) return;
  try {
    await client.from('user_payout_accounts').delete().eq('id', accountId);
  } catch {
    // Silencioso
  }
}

export async function syncDealByIdToSupabase(dealId: string) {
  const client = getAdminClient();
  if (!client) return;
  try {
    const d = db.prepare('SELECT * FROM deals WHERE id = ?').get(dealId) as any;
    if (!d) return;

    const sbSeller = d.seller_id ? await resolveSupabaseUserId(d.seller_id) : null;
    const sbBuyer = d.buyer_id ? await resolveSupabaseUserId(d.buyer_id) : null;
    if (d.seller_id && !sbSeller) return;
    if (d.buyer_id && !sbBuyer) return;

    await client.from('deals').upsert(
      {
        id: d.id,
        code: d.code,
        kind: d.kind,
        creator_role: d.creator_role || 'vendedor',
        seller: sbSeller,
        buyer: sbBuyer,
        title: d.title,
        description: d.description,
        price: Number(d.price),
        amount: Number(d.amount),
        commission: Number(d.commission),
        buyer_fee: Number(d.buyer_fee),
        seller_fee: Number(d.seller_fee),
        commission_rate: Number(d.commission_rate ?? 0.1),
        status: d.status,
        photos: safeParseArray(d.photos_json),
        shipping_proof_path: d.shipping_proof_path || null,
        shipping_tracking: d.shipping_tracking || null,
        shipping_carrier: d.shipping_carrier || null,
        shipment_state: d.shipment_state || null,
        carrier_status_detail: d.carrier_status_detail || null,
        carrier_checked_at: d.carrier_checked_at || null,
        received_photos: safeParseArray(d.received_photos_json),
        payment_proof_path: d.payment_proof_path || null,
        reference_code: d.reference_code,
        expires_at: d.expires_at,
        event_name: d.event_name || null,
        event_type: d.event_type || null,
        event_date: d.event_date || null,
        venue: d.venue || null,
        sector: d.sector || null,
        quantity: d.quantity ?? 1,
        original_price: d.original_price != null ? Number(d.original_price) : null,
        ticket_file_path: d.ticket_file_path || null,
        ticket_hash: d.ticket_hash || null,
        confirmed_deposit_amount:
          d.confirmed_deposit_amount != null ? Number(d.confirmed_deposit_amount) : null,
        confirmed_seller_net:
          d.confirmed_seller_net != null ? Number(d.confirmed_seller_net) : null,
        created_at: d.created_at,
        updated_at: d.updated_at || d.created_at,
      },
      { onConflict: 'id' }
    );
  } catch (err: any) {
    console.warn('[SupabaseSync] Error sincronizando trato:', dealId, err?.message || err);
  }
}

export async function syncDealEventByIdToSupabase(eventId: string) {
  const client = getAdminClient();
  if (!client) return;
  try {
    const ev = db.prepare('SELECT * FROM deal_events WHERE id = ?').get(eventId) as any;
    if (!ev) return;
    const sbUserId = await resolveSupabaseUserId(ev.user_id);
    if (!sbUserId) return;

    await client.from('deal_events').upsert(
      {
        id: ev.id,
        deal_id: ev.deal_id,
        user_id: sbUserId,
        tipo: ev.tipo,
        nota: ev.nota || null,
        photo_paths: safeParseArray(ev.photo_paths_json),
        created_at: ev.created_at,
      },
      { onConflict: 'id', ignoreDuplicates: true }
    );
  } catch {
    // Silencioso
  }
}

export async function syncWalletMovementByIdToSupabase(movementId: string) {
  const client = getAdminClient();
  if (!client) return;
  try {
    const mov = db.prepare('SELECT * FROM wallet_movements WHERE id = ?').get(movementId) as any;
    if (!mov) return;
    const sbUserId = await resolveSupabaseUserId(mov.user_id);
    if (!sbUserId) return;

    await client.from('wallet_movements').upsert(
      {
        id: mov.id,
        user_id: sbUserId,
        deal_id: mov.deal_id,
        tipo: mov.tipo,
        monto: Number(mov.monto),
        operacion: mov.operacion || null,
        created_at: mov.created_at,
      },
      { onConflict: 'id', ignoreDuplicates: true }
    );
  } catch {
    // Silencioso
  }
}

export async function syncNotificationByIdToSupabase(notifId: string) {
  const client = getAdminClient();
  if (!client) return;
  try {
    const n = db.prepare('SELECT * FROM notifications WHERE id = ?').get(notifId) as any;
    if (!n) return;
    const sbUserId = await resolveSupabaseUserId(n.user_id);
    if (!sbUserId) return;

    await client.from('notifications').upsert(
      {
        id: n.id,
        user_id: sbUserId,
        title: n.title,
        body: n.body,
        kind: n.kind || 'trato',
        deal_id: n.deal_id || null,
        is_read: Boolean(n.is_read),
        created_at: n.created_at,
      },
      { onConflict: 'id' }
    );
  } catch {
    // Silencioso
  }
}

export async function syncNotificationsReadToSupabase(localUserId: string, notifId?: string) {
  const client = getAdminClient();
  if (!client) return;
  try {
    const sbUserId = await resolveSupabaseUserId(localUserId);
    if (!sbUserId) return;
    if (notifId) {
      await client
        .from('notifications')
        .update({ is_read: true })
        .eq('id', notifId)
        .eq('user_id', sbUserId);
    } else {
      await client
        .from('notifications')
        .update({ is_read: true })
        .eq('user_id', sbUserId)
        .eq('is_read', false);
    }
  } catch {
    // Silencioso
  }
}

export async function syncDealReportByIdToSupabase(reportId: string) {
  const client = getAdminClient();
  if (!client) return;
  try {
    const r = db.prepare('SELECT * FROM deal_reports WHERE id = ?').get(reportId) as any;
    if (!r) return;
    const sbReporterId = await resolveSupabaseUserId(r.reporter_id);
    if (!sbReporterId) return;

    await client.from('deal_reports').upsert(
      {
        id: r.id,
        deal_id: r.deal_id,
        reporter_id: sbReporterId,
        reason: r.reason,
        created_at: r.created_at,
      },
      { onConflict: 'id', ignoreDuplicates: true }
    );
  } catch {
    // Silencioso
  }
}

export async function syncDeletionRequestByIdToSupabase(reqId: string) {
  const client = getAdminClient();
  if (!client) return;
  try {
    const r = db
      .prepare('SELECT * FROM account_deletion_requests WHERE id = ?')
      .get(reqId) as any;
    if (!r) return;
    const sbUserId = await resolveSupabaseUserId(r.user_id);
    if (!sbUserId) return;

    await client.from('account_deletion_requests').upsert(
      {
        id: r.id,
        user_id: sbUserId,
        email: r.email,
        reason: r.reason,
        status: r.status,
        admin_note: r.admin_note || null,
        created_at: r.created_at,
        processed_at: r.processed_at || null,
      },
      { onConflict: 'id' }
    );
  } catch {
    // Silencioso
  }
}

export async function syncSecurityEventByIdToSupabase(eventId: string) {
  const client = getAdminClient();
  if (!client) return;
  try {
    const ev = db.prepare('SELECT * FROM security_events WHERE id = ?').get(eventId) as any;
    if (!ev) return;
    await client.from('security_events').upsert(
      {
        id: ev.id,
        tipo: ev.tipo,
        severity: ev.severity,
        ip_masked: ev.ip_masked,
        path: ev.path,
        detail: ev.detail,
        blocked: Boolean(ev.blocked),
        created_at: ev.created_at,
      },
      { onConflict: 'id', ignoreDuplicates: true }
    );
  } catch {
    // Silencioso
  }
}

export async function syncNortMessageToSupabase(params: {
  conversationId: string;
  adminLocalUserId: string;
  title: string;
  messageId: string;
  role: 'admin' | 'assistant';
  content: string;
  alertLevel: string;
  createdAt: string;
}) {
  const client = getAdminClient();
  if (!client) return;
  try {
    const sbAdminId = await resolveSupabaseUserId(params.adminLocalUserId);
    if (!sbAdminId) return;

    await client.from('nort_conversations').upsert(
      {
        id: params.conversationId,
        admin_user_id: sbAdminId,
        title: params.title,
        updated_at: params.createdAt,
      },
      { onConflict: 'id' }
    );
    await client.from('nort_messages').upsert(
      {
        id: params.messageId,
        conversation_id: params.conversationId,
        role: params.role,
        content: params.content,
        alert_level: params.alertLevel || 'normal',
        created_at: params.createdAt,
      },
      { onConflict: 'id', ignoreDuplicates: true }
    );
  } catch {
    // Silencioso
  }
}

export async function deleteNortConversationFromSupabase(conversationId: string) {
  const client = getAdminClient();
  if (!client) return;
  try {
    await client.from('nort_conversations').delete().eq('id', conversationId);
  } catch {
    // Silencioso
  }
}

export async function syncAiAnalysisToSupabase(params: {
  id: string;
  dealId: string;
  analysisType: 'product_visual' | 'shipping_ocr';
  actorUserId: string | null;
  verdict: string;
  motivo: string;
  buyerSummary: Record<string, unknown>;
  adminDetail: Record<string, unknown>;
  rawCarrier?: string | null;
  maskedTracking?: string | null;
  shipmentState?: string | null;
  createdAt?: string;
}) {
  const client = getAdminClient();
  if (!client) return;
  try {
    const sbActorId = params.actorUserId
      ? await resolveSupabaseUserId(params.actorUserId)
      : null;

    await client.from('deal_ai_analyses').upsert(
      {
        id: params.id,
        deal_id: params.dealId,
        analysis_type: params.analysisType,
        actor_user_id: sbActorId,
        verdict: params.verdict,
        motivo: params.motivo,
        buyer_summary: params.buyerSummary,
        admin_detail: params.adminDetail,
        raw_carrier: params.rawCarrier || null,
        masked_tracking: params.maskedTracking || null,
        shipment_state: params.shipmentState || null,
        ...(params.createdAt ? { created_at: params.createdAt } : {}),
      },
      { onConflict: 'id', ignoreDuplicates: true }
    );
  } catch {
    // No interrumpir flujo local si Supabase aún no tiene las tablas nuevas
  }
}

export async function syncGussMessageToSupabase(params: {
  conversationId: string;
  userId: string;
  messageId: string;
  role: 'user' | 'model';
  content: string;
  createdAt?: string;
}) {
  const client = getAdminClient();
  if (!client) return;
  try {
    const sbUserId = await resolveSupabaseUserId(params.userId);
    if (!sbUserId) return;

    await client.from('guss_conversations').upsert(
      {
        id: params.conversationId,
        user_id: sbUserId,
        title: 'Asistencia GusGus',
        updated_at: params.createdAt || new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    await client.from('guss_messages').upsert(
      {
        id: params.messageId,
        conversation_id: params.conversationId,
        role: params.role,
        content: params.content,
        ...(params.createdAt ? { created_at: params.createdAt } : {}),
      },
      { onConflict: 'id', ignoreDuplicates: true }
    );
  } catch {
    // No interrumpir flujo local
  }
}

export async function deleteGussConversationsFromSupabase(localUserId: string) {
  const client = getAdminClient();
  if (!client) return;
  try {
    const sbUserId = await resolveSupabaseUserId(localUserId);
    if (!sbUserId) return;
    await client.from('guss_conversations').delete().eq('user_id', sbUserId);
  } catch {
    // Silencioso
  }
}

// ============================================================================
// PUSH LOCAL -> SUPABASE & HYDRATE SUPABASE -> LOCAL ON STARTUP
// ============================================================================
export async function pushAllLocalDataToSupabase(): Promise<{
  usersPushed: number;
  dealsPushed: number;
  filesPushed: number;
}> {
  const client = getAdminClient();
  if (!client) return { usersPushed: 0, dealsPushed: 0, filesPushed: 0 };

  let usersPushed = 0;
  let dealsPushed = 0;
  let filesPushed = 0;

  try {
    // 1. Subir archivos locales en ./storage hacia los buckets de Supabase Storage
    for (const bucket of ALLOWED_BUCKETS) {
      const bucketDir = path.join(STORAGE_ROOT, bucket);
      if (!fs.existsSync(bucketDir)) continue;
      for (const file of fs.readdirSync(bucketDir)) {
        if (!/^[a-zA-Z0-9._-]+$/.test(file)) continue;
        const fullPath = path.join(bucketDir, file);
        try {
          if (!fs.statSync(fullPath).isFile()) continue;
          const buf = fs.readFileSync(fullPath);
          const ok = await uploadStorageFileToSupabase(
            `${bucket}/${file}`,
            buf,
            guessMimeFromFilename(file)
          );
          if (ok) filesPushed += 1;
        } catch {
          // Continuar con el resto
        }
      }
    }

    // 2. Sincronizar usuarios y perfiles locales hacia Auth + profiles
    const localUsers = db
      .prepare(
        `SELECT u.id, u.email, u.email_verified, u.supabase_user_id,
                p.name, p.phone, p.avatar_url, p.identity_doc_path, p.verified, p.identity_status
         FROM users u
         LEFT JOIN profiles p ON p.id = u.id
         WHERE u.deleted_at IS NULL`
      )
      .all() as any[];

    for (const u of localUsers) {
      let sbId = u.supabase_user_id || (await findSupabaseUserByEmail(u.email))?.id || null;
      if (sbId) {
        db.prepare('UPDATE users SET supabase_user_id = ? WHERE id = ?').run(sbId, u.id);
        await ensureSupabaseProfileForUser({
          supabaseUserId: sbId,
          email: u.email,
          name: u.name,
          phone: u.phone,
          avatarUrl: u.avatar_url || null,
          identityDocPath: u.identity_doc_path || null,
          verified: Boolean(u.verified),
          identityStatus: u.identity_status || 'no_verificado',
        });
        await client
          .from('profiles')
          .update({
            name: u.name || u.email.split('@')[0] || 'Usuario GusGus',
            phone: u.phone || '000000000',
            avatar_url: u.avatar_url || null,
            identity_doc_path: u.identity_doc_path || null,
            verified: Boolean(u.verified),
            identity_status: u.identity_status || 'no_verificado',
          })
          .eq('id', sbId);
        usersPushed += 1;
      }
    }

    // 3. Settings & QRs
    await syncAppSettingsToSupabase();
    const qrs = db.prepare('SELECT id FROM admin_digital_qrs').all() as Array<{ id: string }>;
    for (const q of qrs) {
      await syncAdminDigitalQrByIdToSupabase(q.id);
    }

    // 4. Cuentas de retiro
    const payouts = db.prepare('SELECT id FROM user_payout_accounts').all() as Array<{ id: string }>;
    for (const pa of payouts) {
      await syncUserPayoutAccountByIdToSupabase(pa.id);
    }

    // 5. Tratos, eventos, movimientos, análisis IA, reportes
    const deals = db.prepare('SELECT id FROM deals').all() as Array<{ id: string }>;
    for (const d of deals) {
      await syncDealByIdToSupabase(d.id);
      dealsPushed += 1;
    }

    const events = db.prepare('SELECT id FROM deal_events').all() as Array<{ id: string }>;
    for (const ev of events) {
      await syncDealEventByIdToSupabase(ev.id);
    }

    const movements = db.prepare('SELECT id FROM wallet_movements').all() as Array<{ id: string }>;
    for (const m of movements) {
      await syncWalletMovementByIdToSupabase(m.id);
    }

    const analyses = db.prepare('SELECT * FROM deal_ai_analyses').all() as any[];
    for (const a of analyses) {
      await syncAiAnalysisToSupabase({
        id: a.id,
        dealId: a.deal_id,
        analysisType: a.analysis_type,
        actorUserId: a.actor_user_id,
        verdict: a.verdict,
        motivo: a.motivo,
        buyerSummary: safeParseObject(a.buyer_summary_json),
        adminDetail: safeParseObject(a.admin_detail_json),
        rawCarrier: a.raw_carrier,
        maskedTracking: a.masked_tracking,
        shipmentState: a.shipment_state,
        createdAt: a.created_at,
      });
    }

    const reports = db.prepare('SELECT id FROM deal_reports').all() as Array<{ id: string }>;
    for (const r of reports) {
      await syncDealReportByIdToSupabase(r.id);
    }

    // 6. Notificaciones, solicitudes de baja, GUSS y NORT II
    const notifs = db.prepare('SELECT id FROM notifications').all() as Array<{ id: string }>;
    for (const n of notifs) {
      await syncNotificationByIdToSupabase(n.id);
    }

    const delReqs = db
      .prepare('SELECT id FROM account_deletion_requests')
      .all() as Array<{ id: string }>;
    for (const reqRow of delReqs) {
      await syncDeletionRequestByIdToSupabase(reqRow.id);
    }

    const gussMsgs = db
      .prepare(
        `SELECT m.id, m.conversation_id, m.role, m.content, m.created_at, c.user_id
         FROM guss_messages m
         JOIN guss_conversations c ON c.id = m.conversation_id`
      )
      .all() as any[];
    for (const gm of gussMsgs) {
      await syncGussMessageToSupabase({
        conversationId: gm.conversation_id,
        userId: gm.user_id,
        messageId: gm.id,
        role: gm.role,
        content: gm.content,
        createdAt: gm.created_at,
      });
    }

    const nortMsgs = db
      .prepare(
        `SELECT m.id, m.conversation_id, m.role, m.content, m.alert_level, m.created_at,
                c.admin_user_id, c.title
         FROM nort_messages m
         JOIN nort_conversations c ON c.id = m.conversation_id`
      )
      .all() as any[];
    for (const nm of nortMsgs) {
      await syncNortMessageToSupabase({
        conversationId: nm.conversation_id,
        adminLocalUserId: nm.admin_user_id,
        title: nm.title,
        messageId: nm.id,
        role: nm.role,
        content: nm.content,
        alertLevel: nm.alert_level || 'normal',
        createdAt: nm.created_at,
      });
    }
  } catch (err: any) {
    console.warn('[SupabaseSync] Error empujando datos locales:', err?.message || err);
  }

  return { usersPushed, dealsPushed, filesPushed };
}

export async function hydrateMissingUsersFromSupabaseOnStartup() {
  const client = getAdminClient();
  if (!client) return;

  try {
    const sbUsers = await listAllSupabaseUsers(client);
    if (!sbUsers.length) return;

    const { data: sbProfiles } = await client
      .from('profiles')
      .select('id, name, phone, avatar_url, identity_doc_path, verified, identity_status');
    const profileMap = new Map<string, any>();
    for (const p of sbProfiles || []) {
      profileMap.set(p.id, p);
    }

    for (const sbUser of sbUsers) {
      const cleanEmail = sbUser.email?.trim().toLowerCase();
      if (!cleanEmail) continue;

      let sbProf = profileMap.get(sbUser.id);
      if (!sbProf) {
        sbProf = await ensureSupabaseProfileForUser({
          supabaseUserId: sbUser.id,
          email: cleanEmail,
          name:
            typeof sbUser.user_metadata?.name === 'string' ? sbUser.user_metadata.name : undefined,
          phone:
            typeof sbUser.user_metadata?.phone === 'string'
              ? sbUser.user_metadata.phone
              : undefined,
        });
      }

      const displayName =
        (typeof sbProf?.name === 'string' && sbProf.name.trim()) ||
        (typeof sbUser.user_metadata?.name === 'string' && sbUser.user_metadata.name) ||
        cleanEmail.split('@')[0] ||
        'Usuario GusGus';
      const phone =
        (typeof sbProf?.phone === 'string' && sbProf.phone.trim()) ||
        (typeof sbUser.user_metadata?.phone === 'string' && sbUser.user_metadata.phone) ||
        '000000000';
      const avatarUrl = sbProf?.avatar_url || sbProf?.avatarUrl || null;
      const identityDocPath = sbProf?.identity_doc_path || sbProf?.identityDocPath || null;
      const verifiedVal = sbProf?.verified ? 1 : 0;
      const identityStatus =
        typeof sbProf?.identity_status === 'string'
          ? sbProf.identity_status
          : typeof sbProf?.identityStatus === 'string'
            ? sbProf.identityStatus
            : 'no_verificado';

      const existing = db
        .prepare('SELECT id, deleted_at FROM users WHERE lower(email) = lower(?)')
        .get(cleanEmail) as { id: string; deleted_at: string | null } | undefined;

      if (existing) {
        db.prepare(
          'UPDATE users SET supabase_user_id = COALESCE(supabase_user_id, ?) WHERE id = ?'
        ).run(sbUser.id, existing.id);

        const localProf = db.prepare('SELECT id FROM profiles WHERE id = ?').get(existing.id);
        if (!localProf) {
          db.prepare(
            `INSERT INTO profiles (id, name, phone, avatar_url, identity_doc_path, verified, identity_status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            existing.id,
            displayName,
            phone,
            avatarUrl,
            identityDocPath,
            verifiedVal,
            identityStatus,
            sbUser.created_at || new Date().toISOString()
          );
        } else {
          db.prepare(
            `UPDATE profiles
             SET avatar_url = COALESCE(avatar_url, ?),
                 identity_doc_path = COALESCE(identity_doc_path, ?)
             WHERE id = ?`
          ).run(avatarUrl, identityDocPath, existing.id);
        }
        continue;
      }

      const idTaken = db.prepare('SELECT id FROM users WHERE id = ?').get(sbUser.id);
      const localId = idTaken ? sbUser.user_metadata?.local_user_id || sbUser.id : sbUser.id;
      const nowIso = sbUser.created_at || new Date().toISOString();

      db.prepare(
        `INSERT INTO users (id, email, password_hash, email_verified, supabase_user_id, created_at)
         VALUES (?, ?, '__SUPABASE_MANAGED__', ?, ?, ?)`
      ).run(localId, cleanEmail, sbUser.email_confirmed_at ? 1 : 0, sbUser.id, nowIso);

      db.prepare(
        `INSERT INTO profiles (id, name, phone, avatar_url, identity_doc_path, verified, identity_status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        localId,
        displayName,
        phone,
        avatarUrl,
        identityDocPath,
        verifiedVal,
        identityStatus,
        nowIso
      );
    }
  } catch {
    // Arranque seguro sin bloquear si Supabase no responde temporalmente
  }
}

export async function hydrateAllDataFromSupabaseOnStartup() {
  const client = getAdminClient();
  if (!client) return;

  try {
    // 1. Usuarios y perfiles primero (garantiza integridad referencial local)
    await hydrateMissingUsersFromSupabaseOnStartup();

    // 2. Configuración global app_settings
    const { data: sbSettings } = await client
      .from('app_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();
    if (sbSettings) {
      const localSettings = db.prepare('SELECT * FROM app_settings WHERE id = 1').get() as any;
      const localIsDefaultPlaceholder =
        !localSettings || localSettings.cci === '00219112345678901234';
      const sbHasCustomOrNewer =
        (sbSettings.cci && sbSettings.cci !== '') ||
        (sbSettings.updated_at &&
          localSettings?.updated_at &&
          new Date(sbSettings.updated_at).getTime() >
            new Date(localSettings.updated_at).getTime());

      if (localIsDefaultPlaceholder && sbSettings.cci) {
        db.prepare(
          `UPDATE app_settings
           SET banco = ?, titular = ?, cci = ?, qr_url = ?, commission_rate = ?, updated_at = ?
           WHERE id = 1`
        ).run(
          sbSettings.banco || 'BCP - Banco de Crédito del Perú',
          sbSettings.titular || 'GusGus Custodia Perú',
          sbSettings.cci || '',
          sbSettings.qr_url || '',
          Number(sbSettings.commission_rate ?? 0.1),
          sbSettings.updated_at || new Date().toISOString()
        );
      } else if (sbHasCustomOrNewer && !localIsDefaultPlaceholder && sbSettings.updated_at && localSettings?.updated_at) {
        if (new Date(sbSettings.updated_at).getTime() > new Date(localSettings.updated_at).getTime()) {
          db.prepare(
            `UPDATE app_settings
             SET banco = ?, titular = ?, cci = ?, qr_url = ?, commission_rate = ?, updated_at = ?
             WHERE id = 1`
          ).run(
            sbSettings.banco,
            sbSettings.titular,
            sbSettings.cci,
            sbSettings.qr_url || '',
            Number(sbSettings.commission_rate ?? 0.1),
            sbSettings.updated_at
          );
        }
      }
    }

    // 3. QRs digitales del administrador
    const { data: sbQrs } = await client.from('admin_digital_qrs').select('*');
    for (const q of sbQrs || []) {
      db.prepare(
        `INSERT OR IGNORE INTO admin_digital_qrs (id, bank_name, account_label, holder_name, qr_path, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        q.id,
        q.bank_name,
        q.account_label || '',
        q.holder_name || '',
        q.qr_path,
        q.created_at || new Date().toISOString()
      );
    }

    // 4. Cuentas de cobro de usuarios
    const { data: sbPayouts } = await client.from('user_payout_accounts').select('*');
    for (const pa of sbPayouts || []) {
      const localUid = resolveLocalUserId(pa.user_id);
      if (!localUid) continue;
      db.prepare(
        `INSERT OR IGNORE INTO user_payout_accounts
         (id, user_id, account_type, institution, account_number, holder_name, qr_path, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        pa.id,
        localUid,
        pa.account_type,
        pa.institution,
        pa.account_number,
        pa.holder_name,
        pa.qr_path || null,
        pa.created_at || new Date().toISOString()
      );
    }

    // 5. Tratos (deals)
    const { data: sbDeals } = await client.from('deals').select('*');
    for (const d of sbDeals || []) {
      const localSeller = d.seller ? resolveLocalUserId(d.seller) : null;
      const localBuyer = d.buyer ? resolveLocalUserId(d.buyer) : null;
      const photosJson = JSON.stringify(Array.isArray(d.photos) ? d.photos : []);
      const receivedPhotosJson = JSON.stringify(
        Array.isArray(d.received_photos) ? d.received_photos : []
      );
      const createdAt = d.created_at || new Date().toISOString();
      const updatedAt = d.updated_at || createdAt;

      const existingDeal = db
        .prepare('SELECT id, updated_at FROM deals WHERE id = ?')
        .get(d.id) as { id: string; updated_at: string } | undefined;

      if (!existingDeal) {
        db.prepare(
          `INSERT OR IGNORE INTO deals (
            id, code, kind, creator_role, seller_id, buyer_id, title, description, price, amount,
            commission, buyer_fee, seller_fee, commission_rate, status, photos_json,
            shipping_proof_path, shipping_tracking, shipping_carrier, shipment_state,
            carrier_status_detail, carrier_checked_at, received_photos_json, payment_proof_path,
            reference_code, expires_at, event_name, event_type, event_date, venue, sector,
            quantity, original_price, ticket_file_path, ticket_hash, confirmed_deposit_amount,
            confirmed_seller_net, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          d.id,
          d.code,
          d.kind,
          d.creator_role || 'vendedor',
          localSeller,
          localBuyer,
          d.title,
          d.description,
          Number(d.price),
          Number(d.amount),
          Number(d.commission),
          Number(d.buyer_fee ?? 0),
          Number(d.seller_fee ?? 0),
          Number(d.commission_rate ?? 0.1),
          d.status,
          photosJson,
          d.shipping_proof_path || null,
          d.shipping_tracking || null,
          d.shipping_carrier || null,
          d.shipment_state || null,
          d.carrier_status_detail || null,
          d.carrier_checked_at || null,
          receivedPhotosJson,
          d.payment_proof_path || null,
          d.reference_code,
          d.expires_at,
          d.event_name || null,
          d.event_type || null,
          d.event_date || null,
          d.venue || null,
          d.sector || null,
          d.quantity ?? 1,
          d.original_price != null ? Number(d.original_price) : null,
          d.ticket_file_path || null,
          d.ticket_hash || null,
          d.confirmed_deposit_amount != null ? Number(d.confirmed_deposit_amount) : null,
          d.confirmed_seller_net != null ? Number(d.confirmed_seller_net) : null,
          createdAt,
          updatedAt
        );
      } else if (new Date(updatedAt).getTime() > new Date(existingDeal.updated_at).getTime()) {
        db.prepare(
          `UPDATE deals
           SET seller_id = ?, buyer_id = ?, status = ?, shipping_proof_path = ?,
               shipping_tracking = ?, shipping_carrier = ?, shipment_state = ?,
               carrier_status_detail = ?, carrier_checked_at = ?, received_photos_json = ?,
               payment_proof_path = ?, confirmed_deposit_amount = ?, confirmed_seller_net = ?,
               updated_at = ?
           WHERE id = ?`
        ).run(
          localSeller,
          localBuyer,
          d.status,
          d.shipping_proof_path || null,
          d.shipping_tracking || null,
          d.shipping_carrier || null,
          d.shipment_state || null,
          d.carrier_status_detail || null,
          d.carrier_checked_at || null,
          receivedPhotosJson,
          d.payment_proof_path || null,
          d.confirmed_deposit_amount != null ? Number(d.confirmed_deposit_amount) : null,
          d.confirmed_seller_net != null ? Number(d.confirmed_seller_net) : null,
          updatedAt,
          d.id
        );
      }
    }

    // 6. Eventos de tratos
    const { data: sbEvents } = await client.from('deal_events').select('*');
    for (const ev of sbEvents || []) {
      const localUid = resolveLocalUserId(ev.user_id);
      if (!localUid) continue;
      db.prepare(
        `INSERT OR IGNORE INTO deal_events (id, deal_id, user_id, tipo, nota, photo_paths_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        ev.id,
        ev.deal_id,
        localUid,
        ev.tipo,
        ev.nota || null,
        JSON.stringify(Array.isArray(ev.photo_paths) ? ev.photo_paths : []),
        ev.created_at || new Date().toISOString()
      );
    }

    // 7. Movimientos financieros (saldo en garantía / cobrado / comisiones)
    const { data: sbMovs } = await client.from('wallet_movements').select('*');
    for (const m of sbMovs || []) {
      const localUid = resolveLocalUserId(m.user_id);
      if (!localUid) continue;
      db.prepare(
        `INSERT OR IGNORE INTO wallet_movements (id, user_id, deal_id, tipo, monto, operacion, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        m.id,
        localUid,
        m.deal_id,
        m.tipo,
        Number(m.monto),
        m.operacion || null,
        m.created_at || new Date().toISOString()
      );
    }

    // 8. Reportes, análisis IA, notificaciones, bajas y chats GUSS / NORT II
    const { data: sbReports } = await client.from('deal_reports').select('*');
    for (const r of sbReports || []) {
      const localUid = resolveLocalUserId(r.reporter_id);
      if (!localUid) continue;
      db.prepare(
        `INSERT OR IGNORE INTO deal_reports (id, deal_id, reporter_id, reason, created_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(r.id, r.deal_id, localUid, r.reason, r.created_at || new Date().toISOString());
    }

    const { data: sbAnalyses } = await client.from('deal_ai_analyses').select('*');
    for (const a of sbAnalyses || []) {
      const localActor = a.actor_user_id ? resolveLocalUserId(a.actor_user_id) : null;
      db.prepare(
        `INSERT OR IGNORE INTO deal_ai_analyses (
          id, deal_id, analysis_type, actor_user_id, verdict, motivo,
          buyer_summary_json, admin_detail_json, raw_carrier, masked_tracking, shipment_state, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        a.id,
        a.deal_id,
        a.analysis_type,
        localActor,
        a.verdict,
        a.motivo,
        JSON.stringify(a.buyer_summary || {}),
        JSON.stringify(a.admin_detail || {}),
        a.raw_carrier || null,
        a.masked_tracking || null,
        a.shipment_state || null,
        a.created_at || new Date().toISOString()
      );
    }

    const { data: sbNotifs } = await client.from('notifications').select('*');
    for (const n of sbNotifs || []) {
      const localUid = resolveLocalUserId(n.user_id);
      if (!localUid) continue;
      db.prepare(
        `INSERT OR IGNORE INTO notifications (id, user_id, title, body, kind, deal_id, is_read, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        n.id,
        localUid,
        n.title,
        n.body,
        n.kind || 'trato',
        n.deal_id || null,
        n.is_read ? 1 : 0,
        n.created_at || new Date().toISOString()
      );
    }

    const { data: sbDelReqs } = await client.from('account_deletion_requests').select('*');
    for (const dr of sbDelReqs || []) {
      const localUid = resolveLocalUserId(dr.user_id);
      if (!localUid) continue;
      db.prepare(
        `INSERT OR IGNORE INTO account_deletion_requests
         (id, user_id, email, reason, status, admin_note, created_at, processed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        dr.id,
        localUid,
        dr.email,
        dr.reason,
        dr.status || 'pendiente',
        dr.admin_note || null,
        dr.created_at || new Date().toISOString(),
        dr.processed_at || null
      );
    }

    const { data: sbGussConvs } = await client.from('guss_conversations').select('*');
    for (const c of sbGussConvs || []) {
      const localUid = resolveLocalUserId(c.user_id);
      if (!localUid) continue;
      db.prepare(
        `INSERT OR IGNORE INTO guss_conversations (id, user_id, title, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(
        c.id,
        localUid,
        c.title || 'Asistencia GusGus',
        c.created_at || new Date().toISOString(),
        c.updated_at || new Date().toISOString()
      );
    }

    const { data: sbGussMsgs } = await client.from('guss_messages').select('*');
    for (const gm of sbGussMsgs || []) {
      db.prepare(
        `INSERT OR IGNORE INTO guss_messages (id, conversation_id, role, content, created_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(gm.id, gm.conversation_id, gm.role, gm.content, gm.created_at || new Date().toISOString());
    }

    const { data: sbNortConvs } = await client.from('nort_conversations').select('*');
    for (const nc of sbNortConvs || []) {
      const localAdminId = resolveLocalUserId(nc.admin_user_id);
      if (!localAdminId) continue;
      db.prepare(
        `INSERT OR IGNORE INTO nort_conversations (id, admin_user_id, title, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(
        nc.id,
        localAdminId,
        nc.title,
        nc.created_at || new Date().toISOString(),
        nc.updated_at || new Date().toISOString()
      );
    }

    const { data: sbNortMsgs } = await client.from('nort_messages').select('*');
    for (const nm of sbNortMsgs || []) {
      db.prepare(
        `INSERT OR IGNORE INTO nort_messages (id, conversation_id, role, content, alert_level, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        nm.id,
        nm.conversation_id,
        nm.role,
        nm.content,
        nm.alert_level || 'normal',
        nm.created_at || new Date().toISOString()
      );
    }
  } catch (err: any) {
    console.warn('[SupabaseSync] Error hidratando datos desde Supabase:', err?.message || err);
  }
}

let initialHydrationPromise: Promise<void> | null = null;
let initialHydrationCompleted = false;

export function startInitialHydration(): Promise<void> {
  if (!initialHydrationPromise) {
    initialHydrationPromise = hydrateAllDataFromSupabaseOnStartup()
      .catch(() => {
        // Silencioso para no impedir el arranque del servidor
      })
      .finally(() => {
        initialHydrationCompleted = true;
      });
  }
  return initialHydrationPromise;
}

export async function waitForInitialHydration(timeoutMs = 5000): Promise<void> {
  if (initialHydrationCompleted) return;
  const p = startInitialHydration();
  await Promise.race([
    p,
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

export async function signUpViaAnonIfNeeded(params: {
  email: string;
  password: string;
  name: string;
  phone: string;
}): Promise<{ supabaseUserId: string | null; error?: string }> {
  const anonClient = getAnonClient();
  if (!anonClient) return { supabaseUserId: null };
  try {
    const { data, error } = await anonClient.auth.signUp({
      email: params.email.trim().toLowerCase(),
      password: params.password,
      options: {
        data: {
          name: params.name,
          phone: params.phone,
        },
      },
    });
    if (error) return { supabaseUserId: null, error: error.message };
    return { supabaseUserId: data.user?.id || null };
  } catch (err: any) {
    return { supabaseUserId: null, error: err?.message };
  }
}

export async function signOutSupabaseIfConfigured() {
  const anonClient = getAnonClient();
  if (!anonClient) return;
  try {
    await anonClient.auth.signOut();
  } catch {
    // Ignorar error de red al cerrar sesión remota
  }
}

export async function testAndSyncSupabase(): Promise<{
  ok: boolean;
  configured: boolean;
  clientConfigured: boolean;
  missing: string[];
  profilesTableReady: boolean;
  dealsTableReady: boolean;
  supabaseUsersCount: number;
  supabaseDealsCount: number;
  message: string;
}> {
  const status = getSupabaseConfigStatus();
  const client = getAdminClient();

  if (!client) {
    return {
      ok: false,
      configured: status.configured,
      clientConfigured: status.clientConfigured,
      missing: status.missing,
      profilesTableReady: false,
      dealsTableReady: false,
      supabaseUsersCount: 0,
      supabaseDealsCount: 0,
      message: `Faltan secretos de Supabase en AI Studio (Settings > Secrets): ${status.missing.join(', ')}.`,
    };
  }

  try {
    const sbUsers = await listAllSupabaseUsers(client);
    const { error: profErr } = await client.from('profiles').select('id').limit(1);
    const { error: dealsErr } = await client.from('deals').select('id').limit(1);
    const profilesTableReady = !profErr;
    const dealsTableReady = !dealsErr;

    if (!profilesTableReady || !dealsTableReady) {
      return {
        ok: false,
        configured: status.configured,
        clientConfigured: status.clientConfigured,
        missing: status.missing,
        profilesTableReady,
        dealsTableReady,
        supabaseUsersCount: sbUsers.length,
        supabaseDealsCount: 0,
        message: `Conexión con Supabase Auth correcta (${sbUsers.length} usuarios), pero falta ejecutar el archivo supabase/schema.sql completo en el SQL Editor de Supabase (${profErr?.message || dealsErr?.message}).`,
      };
    }

    // Sincronización bidireccional: subir lo local pendiente y descargar lo remoto faltante
    const pushed = await pushAllLocalDataToSupabase();
    await hydrateAllDataFromSupabaseOnStartup();

    const { count: dealsCount } = await client
      .from('deals')
      .select('id', { count: 'exact', head: true });
    const latestUsers = await listAllSupabaseUsers(client);

    if (!status.clientConfigured) {
      return {
        ok: false,
        configured: status.configured,
        clientConfigured: false,
        missing: status.missing,
        profilesTableReady: true,
        dealsTableReady: true,
        supabaseUsersCount: latestUsers.length,
        supabaseDealsCount: dealsCount || 0,
        message: `Supabase conectado (${latestUsers.length} cuentas y ${dealsCount || 0} tratos), pero falta VITE_SUPABASE_ANON_KEY para verificar sesiones tras reinicios.`,
      };
    }

    return {
      ok: true,
      configured: true,
      clientConfigured: true,
      missing: [],
      profilesTableReady: true,
      dealsTableReady: true,
      supabaseUsersCount: latestUsers.length,
      supabaseDealsCount: dealsCount || 0,
      message: `Supabase sincronizado al 100%. ${latestUsers.length} cuentas, ${dealsCount || 0} tratos y ${pushed.filesPushed} archivos respaldados permanentemente.`,
    };
  } catch (err: any) {
    return {
      ok: false,
      configured: status.configured,
      clientConfigured: status.clientConfigured,
      missing: status.missing,
      profilesTableReady: false,
      dealsTableReady: false,
      supabaseUsersCount: 0,
      supabaseDealsCount: 0,
      message: `Error conectando con Supabase: ${err?.message || 'verifica la URL y claves.'}`,
    };
  }
}

export async function deleteSupabaseUserIfConfigured(localUserId: string, email: string) {
  const client = getAdminClient();
  if (!client) return false;

  try {
    const sbId = (await resolveSupabaseUserId(localUserId)) || (await findSupabaseUserByEmail(email))?.id;
    if (!sbId) return false;
    const { error } = await client.auth.admin.deleteUser(sbId);
    return !error;
  } catch {
    return false;
  }
}
