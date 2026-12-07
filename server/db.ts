import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'gusgus.db');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    email_verified INTEGER NOT NULL DEFAULT 0,
    otp_code_hash TEXT,
    otp_purpose TEXT,
    otp_expires_at INTEGER,
    otp_last_sent_at INTEGER,
    otp_attempts INTEGER NOT NULL DEFAULT 0,
    otp_locked_until INTEGER,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    avatar_url TEXT,
    verified INTEGER NOT NULL DEFAULT 0,
    identity_status TEXT NOT NULL DEFAULT 'no_verificado',
    identity_doc_path TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    banco TEXT NOT NULL DEFAULT 'BCP - Banco de Crédito del Perú',
    titular TEXT NOT NULL DEFAULT 'GusGus Custodia Perú',
    cci TEXT NOT NULL DEFAULT '',
    qr_url TEXT NOT NULL DEFAULT '',
    commission_rate REAL NOT NULL DEFAULT 0.10,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS deals (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL CHECK (kind IN ('producto', 'entrada')),
    creator_role TEXT NOT NULL DEFAULT 'vendedor' CHECK (creator_role IN ('vendedor', 'comprador')),
    seller_id TEXT REFERENCES profiles(id),
    buyer_id TEXT REFERENCES profiles(id),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    price REAL NOT NULL,
    amount REAL NOT NULL,
    commission REAL NOT NULL,
    buyer_fee REAL NOT NULL,
    seller_fee REAL NOT NULL,
    commission_rate REAL NOT NULL,
    status TEXT NOT NULL,
    photos_json TEXT NOT NULL DEFAULT '[]',
    shipping_proof_path TEXT,
    shipping_tracking TEXT,
    received_photos_json TEXT NOT NULL DEFAULT '[]',
    payment_proof_path TEXT,
    reference_code TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    event_name TEXT,
    event_type TEXT,
    event_date TEXT,
    venue TEXT,
    sector TEXT,
    quantity INTEGER DEFAULT 1,
    original_price REAL,
    ticket_file_path TEXT,
    ticket_hash TEXT,
    confirmed_deposit_amount REAL,
    confirmed_seller_net REAL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_ticket_hash
  ON deals(ticket_hash)
  WHERE ticket_hash IS NOT NULL AND status NOT IN ('cancelado', 'expirado', 'devuelto');

  CREATE TABLE IF NOT EXISTS deal_events (
    id TEXT PRIMARY KEY,
    deal_id TEXT NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES profiles(id),
    tipo TEXT NOT NULL,
    nota TEXT,
    photo_paths_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS wallet_movements (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES profiles(id),
    deal_id TEXT NOT NULL REFERENCES deals(id),
    tipo TEXT NOT NULL CHECK (tipo IN (
      'garantia_comprador',
      'garantia_vendedor',
      'cobrado_vendedor',
      'comision',
      'devolucion'
    )),
    monto REAL NOT NULL,
    operacion TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS code_attempts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    success INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS deal_reports (
    id TEXT PRIMARY KEY,
    deal_id TEXT NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
    reporter_id TEXT NOT NULL REFERENCES users(id),
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS guss_rate_limits (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS security_events (
    id TEXT PRIMARY KEY,
    tipo TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('baja', 'media', 'alta')),
    ip_masked TEXT NOT NULL,
    path TEXT NOT NULL,
    detail TEXT NOT NULL,
    blocked INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_digital_qrs (
    id TEXT PRIMARY KEY,
    bank_name TEXT NOT NULL,
    account_label TEXT NOT NULL DEFAULT '',
    holder_name TEXT NOT NULL DEFAULT '',
    qr_path TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_payout_accounts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    account_type TEXT NOT NULL CHECK (account_type IN ('banco', 'billetera_digital')),
    institution TEXT NOT NULL,
    account_number TEXT NOT NULL,
    holder_name TEXT NOT NULL,
    qr_path TEXT,
    created_at TEXT NOT NULL
  );
`);

// Migración segura para bases de datos existentes donde seller_id era NOT NULL o faltaba creator_role
const dealsColumns = db.prepare('PRAGMA table_info(deals)').all() as Array<{
  name: string;
  notnull: number;
}>;
const sellerCol = dealsColumns.find((c) => c.name === 'seller_id');
const creatorRoleCol = dealsColumns.find((c) => c.name === 'creator_role');

if ((sellerCol && sellerCol.notnull === 1) || !creatorRoleCol) {
  db.exec('PRAGMA foreign_keys = OFF;');
  try {
    db.exec(`
      BEGIN;
      CREATE TABLE deals_migrated (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        kind TEXT NOT NULL CHECK (kind IN ('producto', 'entrada')),
        creator_role TEXT NOT NULL DEFAULT 'vendedor' CHECK (creator_role IN ('vendedor', 'comprador')),
        seller_id TEXT REFERENCES profiles(id),
        buyer_id TEXT REFERENCES profiles(id),
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        price REAL NOT NULL,
        amount REAL NOT NULL,
        commission REAL NOT NULL,
        buyer_fee REAL NOT NULL,
        seller_fee REAL NOT NULL,
        commission_rate REAL NOT NULL,
        status TEXT NOT NULL,
        photos_json TEXT NOT NULL DEFAULT '[]',
        shipping_proof_path TEXT,
        shipping_tracking TEXT,
        received_photos_json TEXT NOT NULL DEFAULT '[]',
        payment_proof_path TEXT,
        reference_code TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        event_name TEXT,
        event_type TEXT,
        event_date TEXT,
        venue TEXT,
        sector TEXT,
        quantity INTEGER DEFAULT 1,
        original_price REAL,
        ticket_file_path TEXT,
        ticket_hash TEXT,
        confirmed_deposit_amount REAL,
        confirmed_seller_net REAL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      INSERT INTO deals_migrated (
        id, code, kind, creator_role, seller_id, buyer_id, title, description, price, amount,
        commission, buyer_fee, seller_fee, commission_rate, status, photos_json,
        shipping_proof_path, shipping_tracking, received_photos_json, payment_proof_path,
        reference_code, expires_at, event_name, event_type, event_date, venue,
        sector, quantity, original_price, ticket_file_path, ticket_hash, created_at, updated_at
      )
      SELECT
        id, code, kind, 'vendedor', seller_id, buyer_id, title, description, price, amount,
        commission, buyer_fee, seller_fee, commission_rate, status, photos_json,
        shipping_proof_path, shipping_tracking, received_photos_json, payment_proof_path,
        reference_code, expires_at, event_name, event_type, event_date, venue,
        sector, quantity, original_price, ticket_file_path, ticket_hash, created_at, updated_at
      FROM deals;

      DROP TABLE deals;
      ALTER TABLE deals_migrated RENAME TO deals;

      CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_ticket_hash
      ON deals(ticket_hash)
      WHERE ticket_hash IS NOT NULL AND status NOT IN ('cancelado', 'expirado', 'devuelto');
      COMMIT;
    `);
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignorar si no hay transacción abierta
    }
    throw err;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

const dealsColsPost = db.prepare('PRAGMA table_info(deals)').all() as Array<{ name: string }>;
if (!dealsColsPost.some((c) => c.name === 'confirmed_deposit_amount')) {
  db.exec('ALTER TABLE deals ADD COLUMN confirmed_deposit_amount REAL;');
}
if (!dealsColsPost.some((c) => c.name === 'confirmed_seller_net')) {
  db.exec('ALTER TABLE deals ADD COLUMN confirmed_seller_net REAL;');
}
if (!dealsColsPost.some((c) => c.name === 'shipping_carrier')) {
  db.exec('ALTER TABLE deals ADD COLUMN shipping_carrier TEXT;');
}
if (!dealsColsPost.some((c) => c.name === 'shipment_state')) {
  db.exec('ALTER TABLE deals ADD COLUMN shipment_state TEXT;');
}
if (!dealsColsPost.some((c) => c.name === 'carrier_status_detail')) {
  db.exec('ALTER TABLE deals ADD COLUMN carrier_status_detail TEXT;');
}
if (!dealsColsPost.some((c) => c.name === 'carrier_checked_at')) {
  db.exec('ALTER TABLE deals ADD COLUMN carrier_checked_at TEXT;');
}

// Columnas adicionales seguras para sincronización con Supabase y persistencia de cuentas
const usersCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
if (!usersCols.some((c) => c.name === 'supabase_user_id')) {
  db.exec('ALTER TABLE users ADD COLUMN supabase_user_id TEXT;');
}
if (!usersCols.some((c) => c.name === 'last_login_at')) {
  db.exec('ALTER TABLE users ADD COLUMN last_login_at TEXT;');
}
if (!usersCols.some((c) => c.name === 'deleted_at')) {
  db.exec('ALTER TABLE users ADD COLUMN deleted_at TEXT;');
}

const profilesCols = db.prepare('PRAGMA table_info(profiles)').all() as Array<{ name: string }>;
if (!profilesCols.some((c) => c.name === 'updated_at')) {
  db.exec('ALTER TABLE profiles ADD COLUMN updated_at TEXT;');
}

const sessionsCols = db.prepare('PRAGMA table_info(sessions)').all() as Array<{ name: string }>;
if (!sessionsCols.some((c) => c.name === 'last_renewed_at')) {
  db.exec('ALTER TABLE sessions ADD COLUMN last_renewed_at INTEGER;');
}

// Notificaciones in-app, historial persistente GUSS, análisis IA de tratos y NORT II
db.exec(`
  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'trato',
    deal_id TEXT,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON notifications(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS account_deletion_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente', 'procesada', 'rechazada')),
    admin_note TEXT,
    created_at TEXT NOT NULL,
    processed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS nort_conversations (
    id TEXT PRIMARY KEY,
    admin_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS nort_messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES nort_conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('admin', 'assistant')),
    content TEXT NOT NULL,
    alert_level TEXT DEFAULT 'normal',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_nort_messages_conv_created
  ON nort_messages(conversation_id, created_at ASC);

  CREATE TABLE IF NOT EXISTS deal_ai_analyses (
    id TEXT PRIMARY KEY,
    deal_id TEXT NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
    analysis_type TEXT NOT NULL CHECK (analysis_type IN ('product_visual', 'shipping_ocr')),
    actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    verdict TEXT NOT NULL,
    motivo TEXT NOT NULL,
    buyer_summary_json TEXT NOT NULL,
    admin_detail_json TEXT NOT NULL,
    raw_carrier TEXT,
    masked_tracking TEXT,
    shipment_state TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_deal_ai_analyses_deal_type
  ON deal_ai_analyses(deal_id, analysis_type, created_at DESC);

  CREATE TABLE IF NOT EXISTS guss_conversations (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'Asistencia GusGus',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_guss_conversations_user
  ON guss_conversations(user_id, updated_at DESC);

  CREATE TABLE IF NOT EXISTS guss_messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES guss_conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'model')),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_guss_messages_conv_created
  ON guss_messages(conversation_id, created_at ASC);
`);

const existingSettings = db.prepare('SELECT id FROM app_settings WHERE id = 1').get();
if (!existingSettings) {
  db.prepare(
    `INSERT INTO app_settings (id, banco, titular, cci, qr_url, commission_rate, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?)`
  ).run(
    'BCP - Banco de Crédito del Perú',
    'GusGus Custodia Perú',
    '00219112345678901234',
    '',
    0.1,
    new Date().toISOString()
  );
}

export const ADMIN_EMAIL = 'yobanihuaman2004@gmail.com';

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
