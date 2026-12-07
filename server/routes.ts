import { Express, Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { GoogleGenAI } from '@google/genai';
import { ADMIN_EMAIL, db, round2 } from './db.ts';
import {
  analyzeDealProductWithGemini,
  analyzeShippingProofWithGemini,
  getGeminiClient,
  maskTrackingNumber,
  ProductVisualAnalysisResult,
  ShippingOcrAnalysisResult,
} from './aiAnalysis.ts';
import {
  checkOfficialCarrierTracking,
  getCarrierIntegrationStatus,
  getPaymentsGatewayStatus,
  OfficialShipmentState,
  SHIPMENT_STATE_LABELS,
} from './carrierTracking.ts';
import {
  confirmSupabaseUserEmail,
  deleteAdminDigitalQrFromSupabase,
  deleteGussConversationsFromSupabase,
  deleteNortConversationFromSupabase,
  deleteStorageFileFromSupabase,
  deleteUserPayoutAccountFromSupabase,
  ensureLocalStorageFile,
  ensureSupabaseProfileForUser,
  findSupabaseUserByEmail,
  getSupabaseConfigStatus,
  signOutSupabaseIfConfigured,
  signUpViaAnonIfNeeded,
  startInitialHydration,
  syncAdminDigitalQrByIdToSupabase,
  syncAiAnalysisToSupabase,
  syncAppSettingsToSupabase,
  syncDealByIdToSupabase,
  syncDealEventByIdToSupabase,
  syncDealReportByIdToSupabase,
  syncDeletionRequestByIdToSupabase,
  syncGussMessageToSupabase,
  syncNotificationByIdToSupabase,
  syncNotificationsReadToSupabase,
  syncNortMessageToSupabase,
  syncPasswordToSupabase,
  syncProfileFieldsToSupabase,
  syncSecurityEventByIdToSupabase,
  syncUserPayoutAccountByIdToSupabase,
  syncUserToSupabase,
  syncWalletMovementByIdToSupabase,
  testAndSyncSupabase,
  verifyPasswordAgainstSupabase,
  waitForInitialHydration,
} from './supabaseSync.ts';
import {
  generateDealCode,
  generateOtp6,
  generateReferenceCode,
  hashPassword,
  hashToken,
  isAdminUser,
  isPublicBucket,
  parseAndSaveDataUrl,
  resolveSafeStoragePath,
  sendOtpEmail,
  signStoragePath,
  verifyPassword,
  verifySignedStoragePath,
} from './security.ts';

interface AuthUser {
  id: string;
  email: string;
  emailVerified: boolean;
  isAdmin: boolean;
  name: string;
  phone: string;
  avatarUrl: string | null;
  verified: boolean;
  identityStatus: string;
}

interface AuthedRequest extends Request {
  user?: AuthUser;
  sessionTokenHash?: string;
}

function getAiClient(): GoogleGenAI | null {
  return getGeminiClient();
}

function ensureLocalProfile(params: {
  userId: string;
  email: string;
  name?: string;
  phone?: string;
  verified?: boolean;
  identityStatus?: string;
}) {
  const existing = db.prepare('SELECT * FROM profiles WHERE id = ?').get(params.userId) as any;
  if (existing) return existing;

  const fallbackName =
    params.name?.trim() || params.email.split('@')[0] || 'Usuario GusGus';
  const fallbackPhone = params.phone?.trim() || '000000000';
  const nowIso = new Date().toISOString();

  db.prepare(
    `INSERT OR IGNORE INTO profiles (id, name, phone, verified, identity_status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.userId,
    fallbackName,
    fallbackPhone,
    params.verified ? 1 : 0,
    params.identityStatus || 'no_verificado',
    nowIso,
    nowIso
  );

  return db.prepare('SELECT * FROM profiles WHERE id = ?').get(params.userId) as any;
}

function getUserFromRequest(req: Request): { user: AuthUser; tokenHash: string } | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const rawToken = authHeader.slice(7).trim();
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const now = Date.now();

  const row = db
    .prepare(
      `SELECT u.id, u.email, u.email_verified, u.deleted_at,
              p.id AS profile_id, p.name, p.phone, p.avatar_url, p.verified, p.identity_status,
              s.expires_at, s.last_renewed_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN profiles p ON p.id = u.id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        id: string;
        email: string;
        email_verified: number;
        deleted_at: string | null;
        profile_id: string | null;
        name: string | null;
        phone: string | null;
        avatar_url: string | null;
        verified: number | null;
        identity_status: string | null;
        expires_at: number;
        last_renewed_at: number | null;
      }
    | undefined;

  if (!row || row.expires_at < now || row.deleted_at) {
    if (row) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  // Reparar perfil local faltante automáticamente si existe el usuario pero faltó su fila en profiles
  let profileName = row.name;
  let profilePhone = row.phone;
  let profileAvatar = row.avatar_url;
  let profileVerified = Boolean(row.verified);
  let profileIdentityStatus = row.identity_status || 'no_verificado';

  if (!row.profile_id) {
    const repaired = ensureLocalProfile({ userId: row.id, email: row.email });
    profileName = repaired?.name || row.email.split('@')[0] || 'Usuario GusGus';
    profilePhone = repaired?.phone || '000000000';
    profileAvatar = repaired?.avatar_url || null;
    profileVerified = Boolean(repaired?.verified);
    profileIdentityStatus = repaired?.identity_status || 'no_verificado';
  }

  // Renovación deslizante de sesión: extiende automáticamente otros 30 días sin desconectar al usuario
  const TWENTY_FIVE_DAYS_MS = 25 * 24 * 60 * 60 * 1000;
  if (row.expires_at - now < TWENTY_FIVE_DAYS_MS) {
    db.prepare('UPDATE sessions SET expires_at = ?, last_renewed_at = ? WHERE token_hash = ?').run(
      now + 30 * 24 * 60 * 60 * 1000,
      now,
      tokenHash
    );
  }

  return {
    tokenHash,
    user: {
      id: row.id,
      email: row.email,
      emailVerified: Boolean(row.email_verified),
      isAdmin: isAdminUser(row.email, row.email_verified),
      name: profileName || 'Usuario GusGus',
      phone: profilePhone || '000000000',
      avatarUrl: profileAvatar ? `/api/files/public/${profileAvatar}` : null,
      verified: profileVerified,
      identityStatus: profileIdentityStatus,
    },
  };
}

function getAdminUserId(): string | null {
  const row = db
    .prepare(
      `SELECT id FROM users
       WHERE lower(email) = lower(?) AND email_verified = 1 AND deleted_at IS NULL
       LIMIT 1`
    )
    .get(ADMIN_EMAIL) as { id: string } | undefined;
  return row?.id || null;
}

function createNotification(
  userId: string | null | undefined,
  title: string,
  body: string,
  kind: 'trato' | 'seguridad' | 'cuenta' = 'trato',
  dealId?: string | null
) {
  if (!userId) return;
  try {
    const notifId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO notifications (id, user_id, title, body, kind, deal_id, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      notifId,
      userId,
      title.slice(0, 120),
      body.slice(0, 320),
      kind,
      dealId || null,
      new Date().toISOString()
    );
    void syncNotificationByIdToSupabase(notifId);
  } catch {
    // No interrumpir flujo principal si falla notificación
  }
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const found = getUserFromRequest(req);
  if (!found || !found.user.emailVerified) {
    res.status(401).json({ error: 'Sesión inválida o expirada. Inicia sesión nuevamente.' });
    return;
  }
  req.user = found.user;
  req.sessionTokenHash = found.tokenHash;
  next();
}

function maskIp(req: Request): string {
  const raw = req.ip || req.socket.remoteAddress || '0.0.0.0';
  if (raw.includes('.')) {
    const parts = raw.split('.');
    return `${parts[0]}.${parts[1]}.x.x`;
  }
  return raw.slice(0, 10) + '...';
}

function logSecurityEvent(
  tipo: string,
  severity: 'baja' | 'media' | 'alta',
  req: Request,
  detail: string,
  blocked = true
) {
  try {
    const evId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO security_events (id, tipo, severity, ip_masked, path, detail, blocked, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      evId,
      tipo,
      severity,
      maskIp(req),
      req.path.slice(0, 120),
      detail.slice(0, 260),
      blocked ? 1 : 0,
      new Date().toISOString()
    );
    void syncSecurityEventByIdToSupabase(evId);

    if (severity === 'alta') {
      const adminId = getAdminUserId();
      if (adminId) {
        createNotification(
          adminId,
          `Alerta de seguridad NORT II: ${tipo.replace(/_/g, ' ')}`,
          detail,
          'seguridad',
          null
        );
      }
    }
  } catch {
    // No interrumpir flujo si falla el log
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const found = getUserFromRequest(req);
  if (
    !found ||
    !found.user.isAdmin ||
    !isAdminUser(found.user.email, found.user.emailVerified)
  ) {
    logSecurityEvent(
      'acceso_admin_no_autorizado',
      'alta',
      req,
      `Intento de acceso a ruta privada de administrador/NORT II por ${found?.user?.email || 'anónimo'}`,
      true
    );
    res.status(403).json({ error: 'Acceso restringido al administrador autorizado.' });
    return;
  }
  req.user = found.user;
  req.sessionTokenHash = found.tokenHash;
  next();
}

function computeUserBalances(userId: string): { enGarantia: number; cobrado: number } {
  const garantiaRow = db
    .prepare(
      `SELECT COALESCE(SUM(monto), 0) AS total
       FROM wallet_movements
       WHERE user_id = ? AND tipo IN ('garantia_comprador', 'garantia_vendedor')`
    )
    .get(userId) as { total: number };

  const cobradoRow = db
    .prepare(
      `SELECT COALESCE(SUM(monto), 0) AS total
       FROM wallet_movements
       WHERE user_id = ? AND tipo = 'cobrado_vendedor'`
    )
    .get(userId) as { total: number };

  return {
    enGarantia: round2(Math.max(0, Number(garantiaRow?.total || 0))),
    cobrado: round2(Math.max(0, Number(cobradoRow?.total || 0))),
  };
}

function computeAdminCustody(): {
  enCustodia: number;
  comisionesGanadas: number;
  totalDesembolsado: number;
} {
  const custodiaRow = db
    .prepare(
      `SELECT COALESCE(SUM(monto), 0) AS total
       FROM wallet_movements
       WHERE tipo = 'garantia_comprador'`
    )
    .get() as { total: number };

  const comisionesRow = db
    .prepare(
      `SELECT COALESCE(SUM(monto), 0) AS total
       FROM wallet_movements
       WHERE tipo = 'comision'`
    )
    .get() as { total: number };

  const desembolsadoRow = db
    .prepare(
      `SELECT COALESCE(SUM(monto), 0) AS total
       FROM wallet_movements
       WHERE tipo = 'cobrado_vendedor'`
    )
    .get() as { total: number };

  return {
    enCustodia: round2(Math.max(0, Number(custodiaRow?.total || 0))),
    comisionesGanadas: round2(Math.max(0, Number(comisionesRow?.total || 0))),
    totalDesembolsado: round2(Math.max(0, Number(desembolsadoRow?.total || 0))),
  };
}

function formatShortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return parts[0] || 'Usuario';
  return `${parts[0]} ${parts[1].charAt(0).toUpperCase()}.`;
}

function safeJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function getAdminDigitalQrs() {
  return db
    .prepare(
      `SELECT id, bank_name, account_label, holder_name, qr_path, created_at
       FROM admin_digital_qrs
       ORDER BY created_at DESC`
    )
    .all()
    .map((row: any) => ({
      id: row.id,
      bankName: row.bank_name,
      accountLabel: row.account_label || '',
      holderName: row.holder_name || '',
      qrUrl: `/api/files/public/${row.qr_path}`,
      createdAt: row.created_at,
    }));
}

function getUserPayoutAccounts(userId: string) {
  return db
    .prepare(
      `SELECT id, account_type, institution, account_number, holder_name, qr_path, created_at
       FROM user_payout_accounts
       WHERE user_id = ?
       ORDER BY created_at DESC`
    )
    .all(userId)
    .map((row: any) => ({
      id: row.id,
      accountType: row.account_type === 'billetera_digital' ? 'billetera_digital' : 'banco',
      institution: row.institution,
      accountNumber: row.account_number,
      holderName: row.holder_name,
      qrUrl: row.qr_path ? signStoragePath(row.qr_path) : null,
      createdAt: row.created_at,
    }));
}

function safeJsonObject(raw: string | null | undefined): Record<string, any> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function getLatestDealAiAnalyses(dealId: string) {
  const productRow = db
    .prepare(
      `SELECT id, verdict, motivo, buyer_summary_json, admin_detail_json, created_at
       FROM deal_ai_analyses
       WHERE deal_id = ? AND analysis_type = 'product_visual'
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(dealId) as any;

  const shippingRow = db
    .prepare(
      `SELECT id, verdict, motivo, buyer_summary_json, admin_detail_json, raw_carrier, masked_tracking, shipment_state, created_at
       FROM deal_ai_analyses
       WHERE deal_id = ? AND analysis_type = 'shipping_ocr'
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(dealId) as any;

  return { productRow, shippingRow };
}

function buildVerificationSummary(
  deal: any,
  productSummary: Record<string, any> | null,
  shippingSummary: Record<string, any> | null
) {
  const receivedProofs: string[] = [];
  const pendingProofs: string[] = [];
  const matches: string[] = [];
  const inconsistencies: string[] = [];
  const observations: string[] = [];

  const dealPhotos = safeJsonArray(deal.photos_json);
  const receivedPhotos = safeJsonArray(deal.received_photos_json);

  if (dealPhotos.length > 0) {
    receivedProofs.push(`${dealPhotos.length} fotografía(s) inicial(es) del trato`);
  } else {
    pendingProofs.push('Fotografías iniciales del producto');
  }

  if (deal.payment_proof_path) {
    receivedProofs.push('Comprobante de depósito subido por el comprador');
  } else if (['pendiente_pago'].includes(deal.status)) {
    pendingProofs.push('Comprobante de depósito del comprador');
  }

  if (['pago_verificado', 'enviado', 'recibido', 'completado'].includes(deal.status)) {
    receivedProofs.push('Depósito verificado por el administrador en cuenta de custodia');
  } else if (deal.status === 'comprobante_enviado') {
    pendingProofs.push('Confirmación bancaria del administrador');
  }

  if (deal.shipping_proof_path) {
    receivedProofs.push('Comprobante o boleta de envío subida por el vendedor');
  } else if (['pago_verificado'].includes(deal.status)) {
    pendingProofs.push('Boleta o prueba fotográfica de envío del vendedor');
  }

  if (receivedPhotos.length > 0) {
    receivedProofs.push(`${receivedPhotos.length} foto(s) de recepción confirmada por el comprador`);
  } else if (['enviado'].includes(deal.status)) {
    pendingProofs.push('Confirmación fotográfica de recepción del comprador');
  }

  if (productSummary) {
    if (productSummary.matchesDescription) {
      matches.push('Las fotos iniciales guardan relación con el título y la descripción del trato.');
    } else {
      inconsistencies.push(
        `Revisión de producto (${productSummary.verdict}): ${productSummary.motivo}`
      );
    }
    if (productSummary.consistentAcrossPhotos === false) {
      inconsistencies.push('Se detectaron posibles diferencias entre las fotografías del producto.');
    }
    for (const item of productSummary.colorModelFeatureDiffs || []) inconsistencies.push(item);
    for (const item of productSummary.visibleDamages || []) inconsistencies.push(`Daño visible: ${item}`);
    for (const item of productSummary.qualityIssues || []) inconsistencies.push(`Calidad de imagen: ${item}`);
    for (const item of productSummary.missingAngles || []) pendingProofs.push(`Ángulo sugerido: ${item}`);
    for (const item of productSummary.manipulationOrStockSigns || []) {
      inconsistencies.push(`Alerta visual: ${item}`);
    }
    for (const obs of productSummary.observaciones || []) observations.push(obs);
  } else {
    pendingProofs.push('Revisión visual con IA pendiente o pendiente de GEMINI_API_KEY');
  }

  if (shippingSummary) {
    if (shippingSummary.matchesDeal) {
      matches.push(
        `Comprobante de envío coincide con el trato (${shippingSummary.carrierName || 'Transportista'}).`
      );
    } else {
      inconsistencies.push(
        `Revisión de boleta OCR (${shippingSummary.verdict}): ${shippingSummary.motivo}`
      );
    }
    for (const item of shippingSummary.contradictions || []) inconsistencies.push(item);
    for (const item of shippingSummary.qualityOrIncompleteIssues || []) {
      inconsistencies.push(`Documento de envío: ${item}`);
    }
    for (const item of shippingSummary.alterationSigns || []) {
      inconsistencies.push(`Posible alteración documental: ${item}`);
    }
    for (const obs of shippingSummary.observaciones || []) observations.push(obs);
  }

  const shipState = deal.shipment_state as OfficialShipmentState | null;
  if (shipState === 'seguimiento_no_disponible') {
    observations.push(
      'El seguimiento oficial en tiempo real con la API del transportista no está disponible; solo se realizó revisión visual/documental.'
    );
  } else if (shipState === 'envio_confirmado_transportista' || shipState === 'en_transito' || shipState === 'entregado_transportista') {
    matches.push(`Transportista reportó estado: ${SHIPMENT_STATE_LABELS[shipState]}.`);
  } else if (shipState === 'incidencia') {
    inconsistencies.push('El transportista reportó una incidencia en el envío.');
  }

  return {
    receivedProofs: Array.from(new Set(receivedProofs)),
    pendingProofs: Array.from(new Set(pendingProofs)),
    matches: Array.from(new Set(matches)),
    inconsistencies: Array.from(new Set(inconsistencies)),
    observations: Array.from(new Set(observations)),
  };
}

function saveProductAnalysisRecord(
  dealId: string,
  actorUserId: string | null,
  result: ProductVisualAnalysisResult
) {
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const buyerSummary = {
    verdict: result.verdict,
    motivo: result.motivo,
    detectedProduct: result.detectedProduct,
    matchesDescription: result.matchesDescription,
    consistentAcrossPhotos: result.consistentAcrossPhotos,
    colorModelFeatureDiffs: result.colorModelFeatureDiffs,
    visibleDamages: result.visibleDamages,
    qualityIssues: result.qualityIssues,
    missingAngles: result.missingAngles,
    manipulationOrStockSigns: result.manipulationOrStockSigns,
    needsMorePhotos: result.needsMorePhotos,
    pruebasAnalizadas: result.pruebasAnalizadas,
    informacionPendiente: result.informacionPendiente,
    observaciones: result.observaciones,
    recomendaciones: result.recomendaciones,
    limitationsNote: result.limitationsNote,
    analyzedAt: result.analyzedAt,
  };

  db.prepare(
    `INSERT INTO deal_ai_analyses (
      id, deal_id, analysis_type, actor_user_id, verdict, motivo,
      buyer_summary_json, admin_detail_json, raw_carrier, masked_tracking, shipment_state, created_at
    ) VALUES (?, ?, 'product_visual', ?, ?, ?, ?, ?, NULL, NULL, NULL, ?)`
  ).run(
    id,
    dealId,
    actorUserId,
    result.verdict,
    result.motivo,
    JSON.stringify(buyerSummary),
    JSON.stringify(result),
    nowIso
  );

  void syncAiAnalysisToSupabase({
    id,
    dealId,
    analysisType: 'product_visual',
    actorUserId,
    verdict: result.verdict,
    motivo: result.motivo,
    buyerSummary,
    adminDetail: result as unknown as Record<string, unknown>,
  });

  return { id, buyerSummary, adminDetail: result, createdAt: nowIso };
}

function saveShippingAnalysisRecord(
  dealId: string,
  actorUserId: string | null,
  result: ShippingOcrAnalysisResult,
  shipmentState: OfficialShipmentState
) {
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  // En buyerSummary se ocultan datos sensibles: solo tracking parcialmente enmascarado y destinatario protegido
  const buyerSummary = {
    verdict: result.verdict,
    motivo: result.motivo,
    carrierName: result.carrierName,
    trackingNumberMasked: result.trackingNumberMasked,
    documentDate: result.documentDate,
    recipientMasked: result.recipientMasked,
    visibleShipmentInfo: result.visibleShipmentInfo,
    matchesDeal: result.matchesDeal,
    contradictions: result.contradictions,
    qualityOrIncompleteIssues: result.qualityOrIncompleteIssues,
    alterationSigns: result.alterationSigns,
    pruebasAnalizadas: result.pruebasAnalizadas,
    informacionPendiente: result.informacionPendiente,
    observaciones: result.observaciones,
    recomendaciones: result.recomendaciones,
    limitationsNote: result.limitationsNote,
    analyzedAt: result.analyzedAt,
  };

  db.prepare(
    `INSERT INTO deal_ai_analyses (
      id, deal_id, analysis_type, actor_user_id, verdict, motivo,
      buyer_summary_json, admin_detail_json, raw_carrier, masked_tracking, shipment_state, created_at
    ) VALUES (?, ?, 'shipping_ocr', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    dealId,
    actorUserId,
    result.verdict,
    result.motivo,
    JSON.stringify(buyerSummary),
    JSON.stringify(result),
    result.carrierName,
    result.trackingNumberMasked,
    shipmentState,
    nowIso
  );

  void syncAiAnalysisToSupabase({
    id,
    dealId,
    analysisType: 'shipping_ocr',
    actorUserId,
    verdict: result.verdict,
    motivo: result.motivo,
    buyerSummary,
    adminDetail: result as unknown as Record<string, unknown>,
    rawCarrier: result.carrierName,
    maskedTracking: result.trackingNumberMasked,
    shipmentState,
  });

  return { id, buyerSummary, adminDetail: result, createdAt: nowIso };
}

function hydrateDealForViewer(deal: any, viewer: AuthUser) {
  const viewerIsStrictAdmin = viewer.isAdmin && isAdminUser(viewer.email, viewer.emailVerified);
  const sellerProfile = deal.seller_id
    ? (db
        .prepare('SELECT id, name, avatar_url, verified FROM profiles WHERE id = ?')
        .get(deal.seller_id) as { id: string; name: string; avatar_url: string | null; verified: number } | undefined)
    : undefined;

  const buyerProfile = deal.buyer_id
    ? (db
        .prepare('SELECT id, name, avatar_url, verified FROM profiles WHERE id = ?')
        .get(deal.buyer_id) as { id: string; name: string; avatar_url: string | null; verified: number } | undefined)
    : undefined;

  const photos = safeJsonArray(deal.photos_json).map((p) => signStoragePath(p));
  const receivedPhotos = safeJsonArray(deal.received_photos_json).map((p) => signStoragePath(p));
  const paymentProofUrl = deal.payment_proof_path ? signStoragePath(deal.payment_proof_path) : null;
  const shippingProofUrl = deal.shipping_proof_path ? signStoragePath(deal.shipping_proof_path) : null;

  const isSeller = deal.seller_id === viewer.id;
  const isBuyer = deal.buyer_id === viewer.id;
  const ticketUnlockedForBuyer =
    isBuyer &&
    ['pago_verificado', 'enviado', 'recibido', 'en_disputa', 'completado'].includes(deal.status);

  const canSeeTicketFile = Boolean(
    deal.ticket_file_path && (viewer.isAdmin || isSeller || ticketUnlockedForBuyer)
  );

  const buyerTotal = round2(deal.amount + deal.buyer_fee);
  const sellerNet = round2(deal.amount - deal.seller_fee);

  const events = db
    .prepare(
      `SELECT e.id, e.user_id, e.tipo, e.nota, e.photo_paths_json, e.created_at, p.name AS actor_name
       FROM deal_events e
       JOIN profiles p ON p.id = e.user_id
       WHERE e.deal_id = ?
       ORDER BY e.created_at ASC`
    )
    .all(deal.id)
    .map((ev: any) => ({
      id: ev.id,
      tipo: ev.tipo,
      nota: ev.nota,
      actorName: formatShortName(ev.actor_name),
      isSystemAdmin: ev.user_id !== deal.seller_id && ev.user_id !== deal.buyer_id,
      photoUrls: safeJsonArray(ev.photo_paths_json).map((p) => signStoragePath(p)),
      createdAt: ev.created_at,
    }));

  const { productRow, shippingRow } = getLatestDealAiAnalyses(deal.id);
  const productSummary = safeJsonObject(productRow?.buyer_summary_json);
  const shippingBuyerSummary = safeJsonObject(shippingRow?.buyer_summary_json);
  const shippingAdminDetail = viewerIsStrictAdmin
    ? safeJsonObject(shippingRow?.admin_detail_json)
    : null;

  const maskedTracking = maskTrackingNumber(deal.shipping_tracking || null);
  const visibleTracking =
    viewerIsStrictAdmin || isSeller ? deal.shipping_tracking || null : maskedTracking;

  const shipState = (deal.shipment_state || null) as OfficialShipmentState | null;
  const verificationSummary = buildVerificationSummary(deal, productSummary, shippingBuyerSummary);

  return {
    id: deal.id,
    code: deal.code,
    kind: deal.kind,
    creatorRole: deal.creator_role === 'comprador' ? 'comprador' : 'vendedor',
    role: isSeller ? 'vendedor' : isBuyer ? 'comprador' : 'admin',
    title: deal.title,
    description: deal.description,
    price: deal.price,
    amount: deal.amount,
    commission: deal.commission,
    buyerFee: deal.buyer_fee,
    sellerFee: deal.seller_fee,
    buyerTotal,
    sellerNet,
    confirmedDepositAmount:
      deal.confirmed_deposit_amount != null ? round2(Number(deal.confirmed_deposit_amount)) : null,
    confirmedSellerNet:
      deal.confirmed_seller_net != null ? round2(Number(deal.confirmed_seller_net)) : null,
    commissionRate: deal.commission_rate,
    status: deal.status,
    photos,
    shippingProofUrl,
    shippingTracking: visibleTracking,
    shippingTrackingMasked: maskedTracking,
    shippingCarrier: deal.shipping_carrier || shippingBuyerSummary?.carrierName || null,
    shipmentState: shipState,
    shipmentStateLabel: shipState ? SHIPMENT_STATE_LABELS[shipState] || shipState : null,
    carrierStatusDetail: deal.carrier_status_detail || null,
    carrierCheckedAt: deal.carrier_checked_at || null,
    receivedPhotos,
    paymentProofUrl,
    referenceCode: deal.reference_code,
    expiresAt: deal.expires_at,
    createdAt: deal.created_at,
    updatedAt: deal.updated_at,
    seller: sellerProfile
      ? {
          id: sellerProfile.id,
          displayName: viewer.isAdmin ? sellerProfile.name : formatShortName(sellerProfile.name),
          verified: Boolean(sellerProfile.verified),
          avatarUrl: sellerProfile.avatar_url ? `/api/files/public/${sellerProfile.avatar_url}` : null,
        }
      : null,
    buyer: buyerProfile
      ? {
          id: buyerProfile.id,
          displayName: viewer.isAdmin ? buyerProfile.name : formatShortName(buyerProfile.name),
          verified: Boolean(buyerProfile.verified),
          avatarUrl: buyerProfile.avatar_url ? `/api/files/public/${buyerProfile.avatar_url}` : null,
        }
      : null,
    ...(viewerIsStrictAdmin
      ? {
          sellerPayoutAccounts: deal.seller_id ? getUserPayoutAccounts(deal.seller_id) : [],
          buyerPayoutAccounts: deal.buyer_id ? getUserPayoutAccounts(deal.buyer_id) : [],
        }
      : {}),
    ticket:
      deal.kind === 'entrada'
        ? {
            eventName: deal.event_name,
            eventType: deal.event_type,
            eventDate: deal.event_date,
            venue: deal.venue,
            sector: deal.sector,
            quantity: deal.quantity,
            originalPrice: deal.original_price,
            locked: !canSeeTicketFile,
            ticketFileUrl: canSeeTicketFile ? signStoragePath(deal.ticket_file_path) : null,
          }
        : null,
    productAnalysis: productSummary
      ? {
          id: productRow.id,
          ...productSummary,
        }
      : null,
    shippingAnalysis: shippingBuyerSummary
      ? {
          id: shippingRow.id,
          ...shippingBuyerSummary,
          ...(shippingAdminDetail ? { adminDetail: shippingAdminDetail } : {}),
        }
      : null,
    verificationSummary,
    events,
  };
}

function expireStaleDeals() {
  const nowIso = new Date().toISOString();
  const staleRows = db
    .prepare(`SELECT id FROM deals WHERE status = 'disponible' AND expires_at < ?`)
    .all(nowIso) as Array<{ id: string }>;
  if (staleRows.length === 0) return;

  db.prepare(
    `UPDATE deals SET status = 'expirado', updated_at = ?
     WHERE status = 'disponible' AND expires_at < ?`
  ).run(nowIso, nowIso);

  for (const row of staleRows) {
    void syncDealByIdToSupabase(row.id);
  }
}

const ipRateMap = new Map<string, number[]>();

function hasSuspiciousInjection(value: unknown, key = ''): boolean {
  if (key.toLowerCase().includes('dataurl') || key === 'photosDataUrls') return false;
  if (typeof value === 'string') {
    if (value.startsWith('data:image/') || value.startsWith('data:application/pdf')) return false;
    return /(<\s*script|javascript:|onerror\s*=|onload\s*=|\bunion\s+select\b|\bdrop\s+table\b|--\s*$|\.\.\/\.\.\/)/i.test(
      value
    );
  }
  if (Array.isArray(value)) {
    return value.some((item) => hasSuspiciousInjection(item, key));
  }
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).some(([k, v]) =>
      hasSuspiciousInjection(v, k)
    );
  }
  return false;
}

export function registerRoutes(app: Express): void {
  // Hidratar en arranque cuentas, tratos, saldos, ajustes y chats desde Supabase hacia SQLite
  void startInitialHydration();

  // Nort II: Protección perimetral + espera breve de hidratación inicial en /api
  app.use('/api', async (req: Request, res: Response, next: NextFunction) => {
    await waitForInitialHydration();

    const ip = req.ip || 'unknown';
    const now = Date.now();
    const hits = (ipRateMap.get(ip) || []).filter((t) => now - t < 10_000);
    hits.push(now);
    ipRateMap.set(ip, hits);

    if (hits.length > 90) {
      logSecurityEvent(
        'rafaga_ddos_bloqueada',
        'alta',
        req,
        `Tráfico anómalo bloqueado (${hits.length} peticiones en 10s)`,
        true
      );
      res.status(429).json({
        error: 'Nort II bloqueó temporalmente las peticiones por actividad inusual.',
      });
      return;
    }

    if (req.body && hasSuspiciousInjection(req.body)) {
      logSecurityEvent(
        'payload_malicioso_bloqueado',
        'alta',
        req,
        'Nort II detectó e impidió un patrón de inyección XSS/SQLi en el envío.',
        true
      );
      res.status(400).json({
        error: 'Nort II bloqueó la solicitud por contener caracteres o patrones inseguros.',
      });
      return;
    }

    next();
  });

  // Public & Signed File Delivery (con recuperación automática desde Supabase Storage si se reinició el servidor)
  app.get('/api/files/public/:bucket/:filename', async (req: Request, res: Response) => {
    const { bucket, filename } = req.params;
    if (!isPublicBucket(bucket)) {
      res.status(403).json({ error: 'Acceso denegado a bucket privado.' });
      return;
    }
    const storagePath = `${bucket}/${filename}`;
    const resolved = resolveSafeStoragePath(storagePath);
    if (!resolved) {
      res.status(404).json({ error: 'Archivo no encontrado.' });
      return;
    }
    const availablePath = fs.existsSync(resolved.fullPath)
      ? resolved.fullPath
      : await ensureLocalStorageFile(storagePath);
    if (!availablePath || !fs.existsSync(availablePath)) {
      res.status(404).json({ error: 'Archivo no encontrado.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(availablePath);
  });

  app.get('/api/files/signed', async (req: Request, res: Response) => {
    const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
    const exp = typeof req.query.exp === 'string' ? req.query.exp : '';
    const sig = typeof req.query.sig === 'string' ? req.query.sig : '';

    if (!rawPath || !exp || !sig || !verifySignedStoragePath(rawPath, exp, sig)) {
      res.status(403).json({ error: 'URL firmada inválida o expirada.' });
      return;
    }
    const resolved = resolveSafeStoragePath(rawPath);
    if (!resolved) {
      res.status(404).json({ error: 'Archivo no encontrado.' });
      return;
    }
    const availablePath = fs.existsSync(resolved.fullPath)
      ? resolved.fullPath
      : await ensureLocalStorageFile(rawPath);
    if (!availablePath || !fs.existsSync(availablePath)) {
      res.status(404).json({ error: 'Archivo no encontrado.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.sendFile(availablePath);
  });

  // AUTH ROUTES
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    try {
      const { name, phone, email, password } = req.body ?? {};
      const cleanName = typeof name === 'string' ? name.trim() : '';
      const cleanPhone = typeof phone === 'string' ? phone.trim() : '';
      const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const rawPassword = typeof password === 'string' ? password : '';

      if (cleanName.length < 3) {
        res.status(400).json({ error: 'Ingresa tu nombre completo.' });
        return;
      }
      if (cleanPhone.length < 7) {
        res.status(400).json({ error: 'Ingresa un número de celular válido.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
        return;
      }
      if (rawPassword.length < 8) {
        res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
        return;
      }

      const existing = db
        .prepare('SELECT id, email_verified, deleted_at, supabase_user_id FROM users WHERE lower(email) = lower(?)')
        .get(cleanEmail) as
        | { id: string; email_verified: number; deleted_at: string | null; supabase_user_id: string | null }
        | undefined;

      if (existing && !existing.deleted_at && existing.email_verified === 1) {
        res.status(409).json({
          code: 'EMAIL_ALREADY_EXISTS',
          error: 'Ya existe una cuenta registrada con este correo. Inicia sesión con tu contraseña.',
        });
        return;
      }

      // Evitar registros duplicados si la cuenta ya existe en Supabase Auth
      const existingInSupabase = await findSupabaseUserByEmail(cleanEmail);
      if (existingInSupabase && !existing) {
        res.status(409).json({
          code: 'EMAIL_ALREADY_EXISTS',
          error:
            'Este correo ya está registrado de forma permanente en GusGus. Inicia sesión con tu contraseña anterior o usa "¿Olvidaste tu contraseña?".',
        });
        return;
      }

      const otp = generateOtp6();
      const otpHash = hashToken(otp);
      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const expiresAt = now + 10 * 60 * 1000;
      const passwordHash = hashPassword(rawPassword);

      let targetUserId = existing?.id || '';
      let supabaseUserId: string | null = existing?.supabase_user_id || null;

      if (existing && !existing.deleted_at) {
        targetUserId = existing.id;
        db.prepare(
          `UPDATE users
           SET password_hash = ?, otp_code_hash = ?, otp_purpose = 'verify', otp_expires_at = ?,
               otp_last_sent_at = ?, otp_attempts = 0, otp_locked_until = NULL
           WHERE id = ?`
        ).run(passwordHash, otpHash, expiresAt, now, existing.id);

        const existingProf = db.prepare('SELECT id FROM profiles WHERE id = ?').get(existing.id);
        if (existingProf) {
          db.prepare('UPDATE profiles SET name = ?, phone = ?, updated_at = ? WHERE id = ?').run(
            cleanName,
            cleanPhone,
            nowIso,
            existing.id
          );
        } else {
          ensureLocalProfile({
            userId: existing.id,
            email: cleanEmail,
            name: cleanName,
            phone: cleanPhone,
          });
        }

        const sbSync = await syncUserToSupabase({
          localUserId: targetUserId,
          email: cleanEmail,
          password: rawPassword,
          name: cleanName,
          phone: cleanPhone,
          verified: false,
          identityStatus: 'no_verificado',
          emailConfirm: false,
        });
        supabaseUserId = sbSync.supabaseUserId || supabaseUserId;
      } else if (existing && existing.deleted_at) {
        res.status(409).json({
          code: 'EMAIL_ALREADY_EXISTS',
          error:
            'Este correo ya está registrado. Inicia sesión con tus credenciales o usa recuperación de contraseña.',
        });
        return;
      } else {
        // Si Supabase está configurado, crear primero en Supabase Auth para usar su UUID único en ambas tablas
        const sbSync = await syncUserToSupabase({
          email: cleanEmail,
          password: rawPassword,
          name: cleanName,
          phone: cleanPhone,
          verified: false,
          identityStatus: 'no_verificado',
          emailConfirm: false,
        });

        supabaseUserId = sbSync.supabaseUserId;
        if (!supabaseUserId) {
          const anonSignUp = await signUpViaAnonIfNeeded({
            email: cleanEmail,
            password: rawPassword,
            name: cleanName,
            phone: cleanPhone,
          });
          supabaseUserId = anonSignUp.supabaseUserId;
        }
        targetUserId = supabaseUserId || crypto.randomUUID();

        db.prepare(
          `INSERT INTO users (id, email, password_hash, email_verified, otp_code_hash, otp_purpose, otp_expires_at, otp_last_sent_at, otp_attempts, supabase_user_id, created_at)
           VALUES (?, ?, ?, 0, ?, 'verify', ?, ?, 0, ?, ?)`
        ).run(
          targetUserId,
          cleanEmail,
          passwordHash,
          otpHash,
          expiresAt,
          now,
          supabaseUserId,
          nowIso
        );

        db.prepare(
          `INSERT INTO profiles (id, name, phone, verified, identity_status, created_at, updated_at)
           VALUES (?, ?, ?, 0, 'no_verificado', ?, ?)`
        ).run(targetUserId, cleanName, cleanPhone, nowIso, nowIso);
      }

      const mailInfo = await sendOtpEmail(cleanEmail, otp, 'verify');
      res.json({
        ok: true,
        email: cleanEmail,
        supabaseSynced: Boolean(supabaseUserId),
        message: 'Te enviamos un código de 6 dígitos a tu correo.',
        ...mailInfo,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Error al registrar cuenta.' });
    }
  });

  app.post('/api/auth/resend-otp', async (req: Request, res: Response) => {
    try {
      const { email, purpose } = req.body ?? {};
      const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const validPurpose = purpose === 'recovery' ? 'recovery' : 'verify';

      const user = db
        .prepare('SELECT id, otp_last_sent_at, otp_locked_until FROM users WHERE email = ?')
        .get(cleanEmail) as
        | { id: string; otp_last_sent_at: number | null; otp_locked_until: number | null }
        | undefined;

      if (!user) {
        res.status(404).json({ error: 'No encontramos una cuenta con ese correo.' });
        return;
      }

      const now = Date.now();
      if (user.otp_locked_until && user.otp_locked_until > now) {
        const mins = Math.ceil((user.otp_locked_until - now) / 60000);
        res.status(429).json({
          error: `Cuenta bloqueada temporalmente por intentos fallidos. Espera ${mins} min.`,
        });
        return;
      }

      if (user.otp_last_sent_at && now - user.otp_last_sent_at < 60 * 1000) {
        const secs = Math.ceil((60 * 1000 - (now - user.otp_last_sent_at)) / 1000);
        res.status(429).json({ error: `Espera ${secs}s para reenviar el código.` });
        return;
      }

      const otp = generateOtp6();
      const otpHash = hashToken(otp);
      db.prepare(
        `UPDATE users
         SET otp_code_hash = ?, otp_purpose = ?, otp_expires_at = ?, otp_last_sent_at = ?, otp_attempts = 0
         WHERE id = ?`
      ).run(otpHash, validPurpose, now + 10 * 60 * 1000, now, user.id);

      const mailInfo = await sendOtpEmail(cleanEmail, otp, validPurpose);
      res.json({
        ok: true,
        message: 'Nuevo código de 6 dígitos enviado.',
        ...mailInfo,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Error al reenviar código.' });
    }
  });

  app.post('/api/auth/verify-email', async (req: Request, res: Response) => {
    const { email, code } = req.body ?? {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanCode = typeof code === 'string' ? code.trim() : '';

    const user = db
      .prepare(
        `SELECT id, email, otp_code_hash, otp_purpose, otp_expires_at, otp_attempts, otp_locked_until, deleted_at
         FROM users WHERE lower(email) = lower(?)`
      )
      .get(cleanEmail) as any;

    if (!user || user.deleted_at) {
      res.status(404).json({ error: 'Cuenta no encontrada.' });
      return;
    }

    const now = Date.now();
    if (user.otp_locked_until && user.otp_locked_until > now) {
      const mins = Math.ceil((user.otp_locked_until - now) / 60000);
      res.status(429).json({
        error: `Bloqueado por demasiados intentos fallidos. Intenta en ${mins} min.`,
      });
      return;
    }

    if (user.otp_purpose !== 'verify' || !user.otp_code_hash || !user.otp_expires_at || user.otp_expires_at < now) {
      res.status(400).json({ error: 'El código venció o no es válido. Solicita uno nuevo.' });
      return;
    }

    if (hashToken(cleanCode) !== user.otp_code_hash) {
      const attempts = Number(user.otp_attempts || 0) + 1;
      const lockedUntil = attempts >= 5 ? now + 15 * 60 * 1000 : null;
      db.prepare('UPDATE users SET otp_attempts = ?, otp_locked_until = ? WHERE id = ?').run(
        attempts,
        lockedUntil,
        user.id
      );
      if (attempts >= 5) {
        logSecurityEvent(
          'bloqueo_otp_verificacion',
          'media',
          req,
          `5 intentos fallidos de verificación OTP para ${cleanEmail}`,
          true
        );
      }
      res.status(400).json({
        error:
          attempts >= 5
            ? 'Código incorrecto 5 veces. Bloqueado por 15 minutos.'
            : `Código incorrecto. Te quedan ${5 - attempts} intentos.`,
      });
      return;
    }

    const nowIso = new Date(now).toISOString();
    db.prepare(
      `UPDATE users
       SET email_verified = 1, otp_code_hash = NULL, otp_purpose = NULL,
           otp_expires_at = NULL, otp_attempts = 0, otp_locked_until = NULL, last_login_at = ?
       WHERE id = ?`
    ).run(nowIso, user.id);

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(rawToken);
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
      tokenHash,
      user.id,
      now + 30 * 24 * 60 * 60 * 1000,
      nowIso
    );

    const profile = ensureLocalProfile({ userId: user.id, email: user.email });

    await confirmSupabaseUserEmail(user.id, user.email);
    await syncUserToSupabase({
      localUserId: user.id,
      email: user.email,
      name: profile.name,
      phone: profile.phone,
      verified: Boolean(profile.verified),
      identityStatus: profile.identity_status,
      emailConfirm: true,
    });

    createNotification(
      user.id,
      'Cuenta GusGus activada',
      'Tu cuenta quedó guardada de forma permanente. Puedes cerrar sesión o reinstalar la app cuando quieras sin perder tus datos.',
      'cuenta',
      null
    );

    res.json({
      token: rawToken,
      user: {
        id: user.id,
        email: user.email,
        emailVerified: true,
        isAdmin: isAdminUser(user.email, true),
        name: profile.name,
        phone: profile.phone,
        avatarUrl: profile.avatar_url ? `/api/files/public/${profile.avatar_url}` : null,
        verified: Boolean(profile.verified),
        identityStatus: profile.identity_status,
      },
    });
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body ?? {};
      const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const rawPassword = typeof password === 'string' ? password : '';

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
        return;
      }
      if (!rawPassword) {
        res.status(400).json({ error: 'Ingresa tu contraseña.' });
        return;
      }

      let user = db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(cleanEmail) as any;

      if (user?.deleted_at) {
        res.status(403).json({ error: 'Esta cuenta fue eliminada a solicitud del usuario.' });
        return;
      }

      const sbCheck = await verifyPasswordAgainstSupabase(cleanEmail, rawPassword);

      if (sbCheck.status === 'ok') {
        const sbUser = sbCheck.user;
        const nowIso = new Date().toISOString();

        if (!user) {
          // Restaurar localmente usando el UUID único de Supabase Auth y reparar perfil si faltaba
          const idTaken = db.prepare('SELECT id FROM users WHERE id = ?').get(sbUser.id);
          const newLocalId = !idTaken
            ? sbUser.id
            : sbUser.localUserId?.trim() || crypto.randomUUID();
          db.prepare(
            `INSERT INTO users (id, email, password_hash, email_verified, supabase_user_id, last_login_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          ).run(
            newLocalId,
            cleanEmail,
            hashPassword(rawPassword),
            sbUser.emailConfirmed ? 1 : 0,
            sbUser.id,
            nowIso,
            nowIso
          );
          ensureLocalProfile({
            userId: newLocalId,
            email: cleanEmail,
            name: sbUser.name,
            phone: sbUser.phone,
            verified: sbUser.verified,
            identityStatus: sbUser.identityStatus,
          });
          user = db.prepare('SELECT * FROM users WHERE id = ?').get(newLocalId);
        } else {
          // Actualizar hash local para mantener compatibilidad si la contraseña cambió en Supabase Auth
          db.prepare(
            `UPDATE users
             SET password_hash = ?, supabase_user_id = COALESCE(supabase_user_id, ?),
                 email_verified = CASE WHEN ? = 1 THEN 1 ELSE email_verified END
             WHERE id = ?`
          ).run(hashPassword(rawPassword), sbUser.id, sbUser.emailConfirmed ? 1 : 0, user.id);

          ensureLocalProfile({
            userId: user.id,
            email: cleanEmail,
            name: sbUser.name,
            phone: sbUser.phone,
            verified: sbUser.verified,
            identityStatus: sbUser.identityStatus,
          });
          user = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
        }
      } else if (sbCheck.status === 'email_not_confirmed') {
        const sbUser = await findSupabaseUserByEmail(cleanEmail);
        if (sbUser && !user) {
          const nowIso = new Date().toISOString();
          const newLocalId = db.prepare('SELECT id FROM users WHERE id = ?').get(sbUser.id)
            ? crypto.randomUUID()
            : sbUser.id;
          db.prepare(
            `INSERT INTO users (id, email, password_hash, email_verified, supabase_user_id, created_at)
             VALUES (?, ?, ?, 0, ?, ?)`
          ).run(newLocalId, cleanEmail, hashPassword(rawPassword), sbUser.id, nowIso);
          ensureLocalProfile({
            userId: newLocalId,
            email: cleanEmail,
            name: sbUser.name,
            phone: sbUser.phone,
          });
          user = db.prepare('SELECT * FROM users WHERE id = ?').get(newLocalId);
        }
      } else {
        // sbCheck.status es 'invalid_credentials' o 'not_configured'
        if (!user) {
          const sbUserExists = await findSupabaseUserByEmail(cleanEmail);
          if (!sbUserExists) {
            res.status(404).json({
              code: 'EMAIL_NOT_FOUND',
              error:
                'No existe ninguna cuenta registrada con ese correo electrónico. Verifica tu correo o crea una cuenta.',
            });
            return;
          }
          res.status(401).json({
            code: 'INVALID_PASSWORD',
            error: 'Contraseña incorrecta. Verifica tu contraseña o usa "¿Olvidaste tu contraseña?".',
          });
          return;
        }

        if (user.password_hash === '__SUPABASE_MANAGED__') {
          res.status(401).json({
            code: 'INVALID_PASSWORD',
            error: 'Contraseña incorrecta. Verifica tu contraseña o usa "¿Olvidaste tu contraseña?".',
          });
          return;
        }

        if (!verifyPassword(rawPassword, user.password_hash)) {
          res.status(401).json({
            code: 'INVALID_PASSWORD',
            error: 'Contraseña incorrecta. Verifica tu contraseña o usa "¿Olvidaste tu contraseña?".',
          });
          return;
        }
      }

      if (!user) {
        res.status(404).json({
          code: 'EMAIL_NOT_FOUND',
          error: 'No existe ninguna cuenta registrada con ese correo electrónico.',
        });
        return;
      }

      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      if (!user.email_verified) {
        const otp = generateOtp6();
        db.prepare(
          `UPDATE users SET otp_code_hash = ?, otp_purpose = 'verify', otp_expires_at = ?, otp_last_sent_at = ?, otp_attempts = 0 WHERE id = ?`
        ).run(hashToken(otp), now + 10 * 60 * 1000, now, user.id);
        const mailInfo = await sendOtpEmail(cleanEmail, otp, 'verify');
        res.status(403).json({
          requiresVerification: true,
          email: cleanEmail,
          error: 'Tu correo aún no está verificado. Te enviamos un código de 6 dígitos.',
          ...mailInfo,
        });
        return;
      }

      db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowIso, user.id);

      const rawToken = crypto.randomBytes(32).toString('hex');
      db.prepare(
        'INSERT INTO sessions (token_hash, user_id, expires_at, last_renewed_at, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(hashToken(rawToken), user.id, now + 30 * 24 * 60 * 60 * 1000, now, nowIso);

      // Reparar perfil local faltante si el usuario existía sin fila en profiles
      const profile = ensureLocalProfile({ userId: user.id, email: user.email });

      // Garantizar respaldo en Supabase Auth y profiles sin sobrescribir perfiles existentes
      await syncUserToSupabase({
        localUserId: user.id,
        email: user.email,
        password: rawPassword,
        name: profile.name,
        phone: profile.phone,
        verified: Boolean(profile.verified),
        identityStatus: profile.identity_status,
        emailConfirm: true,
      });

      res.json({
        token: rawToken,
        user: {
          id: user.id,
          email: user.email,
          emailVerified: true,
          isAdmin: isAdminUser(user.email, true),
          name: profile.name,
          phone: profile.phone,
          avatarUrl: profile.avatar_url ? `/api/files/public/${profile.avatar_url}` : null,
          verified: Boolean(profile.verified),
          identityStatus: profile.identity_status,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Error al iniciar sesión.' });
    }
  });

  app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
    try {
      const { email } = req.body ?? {};
      const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      let user = db
        .prepare('SELECT id, otp_last_sent_at, otp_locked_until, deleted_at FROM users WHERE lower(email) = lower(?)')
        .get(cleanEmail) as any;

      if (!user) {
        const sbUser = await findSupabaseUserByEmail(cleanEmail);
        if (sbUser) {
          const nowIso = new Date().toISOString();
          const newLocalId = db.prepare('SELECT id FROM users WHERE id = ?').get(sbUser.id)
            ? crypto.randomUUID()
            : sbUser.id;
          db.prepare(
            `INSERT INTO users (id, email, password_hash, email_verified, supabase_user_id, created_at)
             VALUES (?, ?, '__SUPABASE_MANAGED__', 1, ?, ?)`
          ).run(newLocalId, cleanEmail, sbUser.id, nowIso);
          ensureLocalProfile({
            userId: newLocalId,
            email: cleanEmail,
            name: sbUser.name,
            phone: sbUser.phone,
          });
          await ensureSupabaseProfileForUser({
            supabaseUserId: sbUser.id,
            email: cleanEmail,
            name: sbUser.name,
            phone: sbUser.phone,
          });
          user = db
            .prepare('SELECT id, otp_last_sent_at, otp_locked_until, deleted_at FROM users WHERE id = ?')
            .get(newLocalId);
        }
      }

      if (!user || user.deleted_at) {
        res.status(404).json({
          code: 'EMAIL_NOT_FOUND',
          error: 'No existe ninguna cuenta activa registrada con ese correo electrónico.',
        });
        return;
      }

      const now = Date.now();
      if (user.otp_locked_until && user.otp_locked_until > now) {
        const mins = Math.ceil((user.otp_locked_until - now) / 60000);
        res.status(429).json({ error: `Bloqueado temporalmente. Espera ${mins} min.` });
        return;
      }

      if (user.otp_last_sent_at && now - user.otp_last_sent_at < 60 * 1000) {
        const secs = Math.ceil((60 * 1000 - (now - user.otp_last_sent_at)) / 1000);
        res.status(429).json({ error: `Espera ${secs}s para solicitar otro código.` });
        return;
      }

      const otp = generateOtp6();
      db.prepare(
        `UPDATE users SET otp_code_hash = ?, otp_purpose = 'recovery', otp_expires_at = ?, otp_last_sent_at = ?, otp_attempts = 0 WHERE id = ?`
      ).run(hashToken(otp), now + 10 * 60 * 1000, now, user.id);

      const mailInfo = await sendOtpEmail(cleanEmail, otp, 'recovery');
      res.json({
        ok: true,
        message: 'Código de recuperación enviado a tu correo.',
        ...mailInfo,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Error al solicitar recuperación.' });
    }
  });

  app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
    const { email, code, newPassword } = req.body ?? {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanCode = typeof code === 'string' ? code.trim() : '';
    const rawNewPass = typeof newPassword === 'string' ? newPassword : '';

    if (rawNewPass.length < 8) {
      res.status(400).json({ error: 'La nueva contraseña debe tener al menos 8 caracteres.' });
      return;
    }

    const user = db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(cleanEmail) as any;
    if (!user || user.deleted_at) {
      res.status(404).json({
        code: 'EMAIL_NOT_FOUND',
        error: 'No existe ninguna cuenta registrada con ese correo electrónico.',
      });
      return;
    }

    const now = Date.now();
    if (user.otp_locked_until && user.otp_locked_until > now) {
      const mins = Math.ceil((user.otp_locked_until - now) / 60000);
      res.status(429).json({ error: `Bloqueado por intentos fallidos. Espera ${mins} min.` });
      return;
    }

    if (user.otp_purpose !== 'recovery' || !user.otp_code_hash || !user.otp_expires_at || user.otp_expires_at < now) {
      res.status(400).json({ error: 'El código de recuperación venció o no es válido.' });
      return;
    }

    if (hashToken(cleanCode) !== user.otp_code_hash) {
      const attempts = Number(user.otp_attempts || 0) + 1;
      const lockedUntil = attempts >= 5 ? now + 15 * 60 * 1000 : null;
      db.prepare('UPDATE users SET otp_attempts = ?, otp_locked_until = ? WHERE id = ?').run(
        attempts,
        lockedUntil,
        user.id
      );
      if (attempts >= 5) {
        logSecurityEvent(
          'bloqueo_otp_recuperacion',
          'media',
          req,
          `5 intentos fallidos de recuperación de contraseña para ${cleanEmail}`,
          true
        );
      }
      res.status(400).json({
        error:
          attempts >= 5
            ? 'Código incorrecto 5 veces. Bloqueado por 15 minutos.'
            : `Código incorrecto. Te quedan ${5 - attempts} intentos.`,
      });
      return;
    }

    db.prepare(
      `UPDATE users
       SET password_hash = ?, email_verified = 1, otp_code_hash = NULL, otp_purpose = NULL,
           otp_expires_at = NULL, otp_attempts = 0, otp_locked_until = NULL
       WHERE id = ?`
    ).run(hashPassword(rawNewPass), user.id);

    ensureLocalProfile({ userId: user.id, email: cleanEmail });
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
    await syncPasswordToSupabase(user.id, cleanEmail, rawNewPass);
    res.json({ ok: true, message: 'Contraseña actualizada correctamente.' });
  });

  app.post('/api/auth/logout', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (req.sessionTokenHash) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionTokenHash);
    }
    await signOutSupabaseIfConfigured();
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const balances = computeUserBalances(user.id);
    const custodia = user.isAdmin ? computeAdminCustody() : null;
    res.json({ user, balances, custodia });
  });

  app.get('/api/payments/status', requireAuth, (_req: AuthedRequest, res: Response) => {
    res.json({
      paymentsGateway: getPaymentsGatewayStatus(),
      carrierIntegration: getCarrierIntegrationStatus(),
      geminiConfigured: Boolean(getGeminiClient()),
    });
  });

  // PROFILE ROUTES
  app.patch('/api/profile', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { name, phone, avatarDataUrl, identityDocDataUrl } = req.body ?? {};
      const updates: string[] = [];
      const params: any[] = [];

      if (typeof name === 'string' && name.trim().length >= 3) {
        updates.push('name = ?');
        params.push(name.trim());
      }
      if (typeof phone === 'string' && phone.trim().length >= 7) {
        updates.push('phone = ?');
        params.push(phone.trim());
      }
      if (typeof avatarDataUrl === 'string' && avatarDataUrl.startsWith('data:')) {
        const saved = parseAndSaveDataUrl(avatarDataUrl, 'avatars');
        updates.push('avatar_url = ?');
        params.push(saved.storagePath);
      }
      if (typeof identityDocDataUrl === 'string' && identityDocDataUrl.startsWith('data:')) {
        const saved = parseAndSaveDataUrl(identityDocDataUrl, 'proofs');
        updates.push('identity_doc_path = ?');
        params.push(saved.storagePath);
        updates.push("identity_status = 'pendiente'");
      }

      if (updates.length === 0) {
        res.status(400).json({ error: 'No hay cambios válidos para actualizar.' });
        return;
      }

      params.push(user.id);
      db.prepare(`UPDATE profiles SET ${updates.join(', ')} WHERE id = ?`).run(...params);

      const p = db.prepare('SELECT * FROM profiles WHERE id = ?').get(user.id) as any;
      await syncProfileFieldsToSupabase({
        localUserId: user.id,
        name: p.name,
        phone: p.phone,
        avatarUrl: p.avatar_url || null,
        identityDocPath: p.identity_doc_path || null,
        verified: Boolean(p.verified),
        identityStatus: p.identity_status,
      });

      if (typeof identityDocDataUrl === 'string' && identityDocDataUrl.startsWith('data:')) {
        createNotification(
          getAdminUserId(),
          'Nueva verificación de identidad',
          `${p.name} envió su documento para verificación en GusGus.`,
          'cuenta',
          null
        );
      }

      res.json({
        user: {
          ...user,
          name: p.name,
          phone: p.phone,
          avatarUrl: p.avatar_url ? `/api/files/public/${p.avatar_url}` : null,
          verified: Boolean(p.verified),
          identityStatus: p.identity_status,
        },
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Error al actualizar perfil.' });
    }
  });

  // SOLICITUD LEGÍTIMA DE ELIMINACIÓN DE CUENTA Y DATOS
  app.get('/api/profile/deletion-request', requireAuth, (req: AuthedRequest, res: Response) => {
    const latest = db
      .prepare(
        `SELECT id, reason, status, admin_note, created_at, processed_at
         FROM account_deletion_requests
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT 1`
      )
      .get(req.user!.id);
    res.json({ request: latest || null });
  });

  app.post('/api/profile/deletion-request', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.user!;
      if (isAdminUser(user.email, user.emailVerified)) {
        res.status(400).json({
          error: 'La cuenta de administrador único no puede eliminarse desde la interfaz.',
        });
        return;
      }

      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (reason.length < 6) {
        res.status(400).json({ error: 'Indica brevemente el motivo de tu solicitud (mínimo 6 caracteres).' });
        return;
      }

      const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as any;
      if (!userRow || !verifyPassword(password, userRow.password_hash)) {
        res.status(401).json({ error: 'Confirma tu contraseña actual para procesar la eliminación.' });
        return;
      }

      const activeDeals = (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM deals
             WHERE (seller_id = ? OR buyer_id = ?)
               AND status IN ('pendiente_pago', 'comprobante_enviado', 'pago_verificado', 'enviado', 'recibido', 'en_disputa')`
          )
          .get(user.id, user.id) as { c: number }
      ).c;

      const balances = computeUserBalances(user.id);
      if (activeDeals > 0 || balances.enGarantia > 0) {
        res.status(409).json({
          error:
            'Tienes tratos activos o dinero retenido en garantía. Finaliza o resuelve esos tratos antes de eliminar tu cuenta.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const requestId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO account_deletion_requests (id, user_id, email, reason, status, admin_note, created_at, processed_at)
         VALUES (?, ?, ?, ?, 'pendiente', 'Solicitud registrada para revisión del administrador. La cuenta permanece guardada en el sistema sin borrarse.', ?, NULL)`
      ).run(requestId, user.id, user.email, reason.slice(0, 300), nowIso);
      void syncDeletionRequestByIdToSupabase(requestId);

      createNotification(
        getAdminUserId(),
        'Solicitud de baja de cuenta (pendiente)',
        `El usuario ${user.email} registró una solicitud de revisión de baja. Su cuenta permanece protegida y activa hasta revisión administrativa.`,
        'cuenta',
        null
      );

      res.json({
        ok: true,
        status: 'pendiente',
        message:
          'Solicitud registrada para revisión del administrador. Tu cuenta sigue guardada en GusGus sin borrarse del sistema.',
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'No se pudo procesar la solicitud.' });
    }
  });

  // NOTIFICACIONES IN-APP (Privadas por usuario)
  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT id, title, body, kind, deal_id, is_read, created_at
         FROM notifications
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT 40`
      )
      .all(req.user!.id)
      .map((r: any) => ({
        id: r.id,
        title: r.title,
        body: r.body,
        kind: r.kind,
        dealId: r.deal_id || null,
        isRead: Boolean(r.is_read),
        createdAt: r.created_at,
      }));

    const unreadCount = rows.filter((n) => !n.isRead).length;
    res.json({ notifications: rows, unreadCount });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(
      req.user!.id
    );
    void syncNotificationsReadToSupabase(req.user!.id);
    res.json({ ok: true });
  });

  app.post('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
      req.params.id,
      req.user!.id
    );
    void syncNotificationsReadToSupabase(req.user!.id, req.params.id);
    res.json({ ok: true });
  });

  // USER PAYOUT ACCOUNTS (Strictly private: visible ONLY to owner and verified admin)
  app.get('/api/profile/payout-accounts', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    res.json({ accounts: getUserPayoutAccounts(user.id) });
  });

  app.post('/api/profile/payout-accounts', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const user = req.user!;
      const body = req.body ?? {};
      const accountType = body.accountType === 'billetera_digital' ? 'billetera_digital' : 'banco';
      const institution = typeof body.institution === 'string' ? body.institution.trim() : '';
      const accountNumber = typeof body.accountNumber === 'string' ? body.accountNumber.trim() : '';
      const holderName = typeof body.holderName === 'string' ? body.holderName.trim() : '';
      const qrDataUrl = typeof body.qrDataUrl === 'string' ? body.qrDataUrl : '';

      if (institution.length < 2 || institution.length > 80) {
        res.status(400).json({ error: 'Ingresa el nombre del banco o billetera digital.' });
        return;
      }
      if (accountNumber.length < 6 || accountNumber.length > 40) {
        res.status(400).json({ error: 'Ingresa un número de cuenta, CCI o celular válido.' });
        return;
      }
      if (holderName.length < 3 || holderName.length > 100) {
        res.status(400).json({ error: 'Ingresa el nombre completo del titular de la cuenta.' });
        return;
      }

      const existingCount = (
        db.prepare('SELECT COUNT(*) AS c FROM user_payout_accounts WHERE user_id = ?').get(user.id) as {
          c: number;
        }
      ).c;
      if (existingCount >= 10) {
        res.status(400).json({ error: 'Puedes registrar un máximo de 10 cuentas o billeteras.' });
        return;
      }

      let qrPath: string | null = null;
      if (qrDataUrl && qrDataUrl.startsWith('data:')) {
        // Bucket privado 'proofs': solo accesible mediante URL firmada para el dueño o el administrador único
        const saved = parseAndSaveDataUrl(qrDataUrl, 'proofs');
        qrPath = saved.storagePath;
      }

      const payoutId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO user_payout_accounts (
          id, user_id, account_type, institution, account_number, holder_name, qr_path, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        payoutId,
        user.id,
        accountType,
        institution,
        accountNumber,
        holderName,
        qrPath,
        new Date().toISOString()
      );
      void syncUserPayoutAccountByIdToSupabase(payoutId);

      res.status(201).json({ accounts: getUserPayoutAccounts(user.id) });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'No se pudo guardar la cuenta.' });
    }
  });

  app.delete('/api/profile/payout-accounts/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const row = db
      .prepare('SELECT id, qr_path FROM user_payout_accounts WHERE id = ? AND user_id = ?')
      .get(req.params.id, user.id) as { id: string; qr_path: string | null } | undefined;

    if (!row) {
      res.status(404).json({ error: 'Cuenta no encontrada.' });
      return;
    }

    db.prepare('DELETE FROM user_payout_accounts WHERE id = ? AND user_id = ?').run(row.id, user.id);
    void deleteUserPayoutAccountFromSupabase(row.id);
    if (row.qr_path) {
      void deleteStorageFileFromSupabase(row.qr_path);
      const resolved = resolveSafeStoragePath(row.qr_path);
      if (resolved && fs.existsSync(resolved.fullPath)) {
        fs.unlinkSync(resolved.fullPath);
      }
    }

    res.json({ accounts: getUserPayoutAccounts(user.id) });
  });

  // SETTINGS (Authenticated users read, only admin writes)
  app.get('/api/settings', requireAuth, (_req: AuthedRequest, res: Response) => {
    const s = db.prepare('SELECT * FROM app_settings WHERE id = 1').get() as any;
    res.json({
      banco: s.banco,
      titular: s.titular,
      cci: s.cci,
      qrUrl: s.qr_url ? `/api/files/public/${s.qr_url}` : null,
      digitalQrs: getAdminDigitalQrs(),
      commissionRate: s.commission_rate,
      updatedAt: s.updated_at,
    });
  });

  app.put('/api/admin/settings', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const { banco, titular, cci, commissionRate, qrDataUrl } = req.body ?? {};
      const current = db.prepare('SELECT * FROM app_settings WHERE id = 1').get() as any;

      const cleanBanco = typeof banco === 'string' && banco.trim() ? banco.trim() : current.banco;
      const cleanTitular = typeof titular === 'string' && titular.trim() ? titular.trim() : current.titular;
      const cleanCci = typeof cci === 'string' ? cci.replace(/\s+/g, '') : current.cci;

      if (!/^\d{20}$/.test(cleanCci)) {
        res.status(400).json({ error: 'El número de CCI debe tener exactamente 20 dígitos.' });
        return;
      }

      const rateNum = Number(commissionRate ?? current.commission_rate);
      if (!Number.isFinite(rateNum) || rateNum < 0.01 || rateNum > 0.5) {
        res.status(400).json({ error: 'La comisión debe estar entre 1% y 50%.' });
        return;
      }

      let qrPath = current.qr_url;
      if (typeof qrDataUrl === 'string' && qrDataUrl.startsWith('data:')) {
        const saved = parseAndSaveDataUrl(qrDataUrl, 'qr');
        qrPath = saved.storagePath;
      }

      const nowIso = new Date().toISOString();
      db.prepare(
        `UPDATE app_settings
         SET banco = ?, titular = ?, cci = ?, qr_url = ?, commission_rate = ?, updated_at = ?
         WHERE id = 1`
      ).run(cleanBanco, cleanTitular, cleanCci, qrPath, rateNum, nowIso);
      void syncAppSettingsToSupabase();

      res.json({
        banco: cleanBanco,
        titular: cleanTitular,
        cci: cleanCci,
        qrUrl: qrPath ? `/api/files/public/${qrPath}` : null,
        digitalQrs: getAdminDigitalQrs(),
        commissionRate: rateNum,
        updatedAt: nowIso,
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Error al guardar configuración.' });
    }
  });

  app.post('/api/admin/digital-qrs', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const { bankName, accountLabel, holderName, qrDataUrl } = req.body ?? {};
      const cleanBank = typeof bankName === 'string' ? bankName.trim() : '';
      const cleanLabel = typeof accountLabel === 'string' ? accountLabel.trim() : '';
      const cleanHolder = typeof holderName === 'string' ? holderName.trim() : '';

      if (cleanBank.length < 2 || cleanBank.length > 80) {
        res.status(400).json({ error: 'Indica el nombre del banco digital o billetera (ej. Yape, Plin, Interbank).' });
        return;
      }
      if (typeof qrDataUrl !== 'string' || !qrDataUrl.startsWith('data:')) {
        res.status(400).json({ error: 'Adjunta la imagen del código QR.' });
        return;
      }

      const saved = parseAndSaveDataUrl(qrDataUrl, 'qr');
      const qrId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO admin_digital_qrs (id, bank_name, account_label, holder_name, qr_path, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        qrId,
        cleanBank,
        cleanLabel.slice(0, 80),
        cleanHolder.slice(0, 100),
        saved.storagePath,
        new Date().toISOString()
      );
      void syncAdminDigitalQrByIdToSupabase(qrId);

      res.status(201).json({ digitalQrs: getAdminDigitalQrs() });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'No se pudo guardar el QR digital.' });
    }
  });

  app.delete('/api/admin/digital-qrs/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const row = db
      .prepare('SELECT id, qr_path FROM admin_digital_qrs WHERE id = ?')
      .get(req.params.id) as { id: string; qr_path: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'QR digital no encontrado.' });
      return;
    }

    db.prepare('DELETE FROM admin_digital_qrs WHERE id = ?').run(row.id);
    void deleteAdminDigitalQrFromSupabase(row.id);
    if (row.qr_path) {
      void deleteStorageFileFromSupabase(row.qr_path);
      const resolved = resolveSafeStoragePath(row.qr_path);
      if (resolved && fs.existsSync(resolved.fullPath)) {
        fs.unlinkSync(resolved.fullPath);
      }
    }

    res.json({ digitalQrs: getAdminDigitalQrs() });
  });

  // DEALS ROUTES
  app.post('/api/deals', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const user = req.user!;
      const body = req.body ?? {};
      const kind = body.kind === 'entrada' ? 'entrada' : 'producto';
      const creatorRole: 'vendedor' | 'comprador' =
        body.creatorRole === 'comprador' ? 'comprador' : 'vendedor';
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const description = typeof body.description === 'string' ? body.description.trim() : '';
      const priceNum = Number(body.price);
      const photosDataUrls = Array.isArray(body.photosDataUrls) ? body.photosDataUrls : [];

      if (title.length < 3 || description.length < 6) {
        res.status(400).json({ error: 'Completa el título y una descripción clara del trato.' });
        return;
      }
      if (!Number.isFinite(priceNum) || priceNum <= 0) {
        res.status(400).json({ error: 'Ingresa un precio válido mayor a S/ 0.00.' });
        return;
      }
      if (photosDataUrls.length < 1 || photosDataUrls.length > 5) {
        res.status(400).json({ error: 'Debes subir entre 1 y 5 fotos obligatorias.' });
        return;
      }

      // Regla de entradas: solo vendedores con identidad verificada pueden ofrecer la entrada
      let eventName: string | null = null;
      let eventType: string | null = null;
      let eventDate: string | null = null;
      let venue: string | null = null;
      let sector: string | null = null;
      let quantity = 1;
      let originalPrice: number | null = null;
      let ticketFilePath: string | null = null;
      let ticketHash: string | null = null;

      if (kind === 'entrada') {
        eventName = typeof body.eventName === 'string' ? body.eventName.trim() : '';
        eventType = ['concierto', 'evento', 'deportivo'].includes(body.eventType)
          ? body.eventType
          : 'concierto';
        eventDate = typeof body.eventDate === 'string' ? body.eventDate.trim() : '';
        venue = typeof body.venue === 'string' ? body.venue.trim() : '';
        sector = typeof body.sector === 'string' ? body.sector.trim() : '';
        quantity = Math.max(1, Math.min(10, Math.floor(Number(body.quantity || 1))));
        originalPrice = Number(body.originalPrice);

        if (!eventName || !eventDate || !venue || !sector || !Number.isFinite(originalPrice) || originalPrice <= 0) {
          res.status(400).json({ error: 'Completa todos los datos del evento y el precio original.' });
          return;
        }

        if (creatorRole === 'vendedor') {
          if (!user.verified) {
            res.status(403).json({
              error: 'Solo vendedores con identidad verificada pueden crear tratos de entradas.',
            });
            return;
          }
          if (!body.declarationAccepted) {
            res.status(400).json({ error: 'Debes declarar que la entrada es auténtica y de tu propiedad.' });
            return;
          }
          if (typeof body.ticketDataUrl !== 'string' || !body.ticketDataUrl.startsWith('data:')) {
            res.status(400).json({ error: 'Debes adjuntar el archivo o código QR de la entrada.' });
            return;
          }

          const savedTicket = parseAndSaveDataUrl(body.ticketDataUrl, 'tickets', true);
          const dup = db
            .prepare(
              `SELECT id FROM deals
               WHERE ticket_hash = ? AND status NOT IN ('cancelado', 'expirado', 'devuelto')`
            )
            .get(savedTicket.sha256);

          if (dup) {
            const resolvedDup = resolveSafeStoragePath(savedTicket.storagePath);
            if (resolvedDup && fs.existsSync(resolvedDup.fullPath)) fs.unlinkSync(resolvedDup.fullPath);
            res.status(409).json({
              error:
                'Antifraude: Esta entrada o QR ya se encuentra registrada en otro trato. No se permite ofrecer entradas duplicadas.',
            });
            return;
          }

          ticketFilePath = savedTicket.storagePath;
          ticketHash = savedTicket.sha256;
        }
      }

      const photoPaths: string[] = [];
      for (const dataUrl of photosDataUrls) {
        const saved = parseAndSaveDataUrl(dataUrl, 'deal-photos');
        photoPaths.push(saved.storagePath);
      }

      const settings = db.prepare('SELECT commission_rate FROM app_settings WHERE id = 1').get() as {
        commission_rate: number;
      };
      const rate = Number(settings?.commission_rate ?? 0.1);
      const amount = kind === 'entrada' ? round2(priceNum * quantity) : round2(priceNum);
      const commission = round2(amount * rate);
      const buyerFee = round2(commission / 2);
      const sellerFee = round2(commission - buyerFee);

      const id = crypto.randomUUID();
      let code = generateDealCode();
      while (db.prepare('SELECT id FROM deals WHERE code = ?').get(code)) {
        code = generateDealCode();
      }
      let referenceCode = generateReferenceCode();
      while (db.prepare('SELECT id FROM deals WHERE reference_code = ?').get(referenceCode)) {
        referenceCode = generateReferenceCode();
      }

      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const expiresAt = new Date(now + 48 * 60 * 60 * 1000).toISOString();

      const sellerId = creatorRole === 'vendedor' ? user.id : null;
      const buyerId = creatorRole === 'comprador' ? user.id : null;

      db.prepare(
        `INSERT INTO deals (
          id, code, kind, creator_role, seller_id, buyer_id, title, description, price, amount,
          commission, buyer_fee, seller_fee, commission_rate, status, photos_json,
          reference_code, expires_at, event_name, event_type, event_date, venue,
          sector, quantity, original_price, ticket_file_path, ticket_hash, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'disponible', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        code,
        kind,
        creatorRole,
        sellerId,
        buyerId,
        title,
        description,
        round2(priceNum),
        amount,
        commission,
        buyerFee,
        sellerFee,
        rate,
        JSON.stringify(photoPaths),
        referenceCode,
        expiresAt,
        eventName,
        eventType,
        eventDate,
        venue,
        sector,
        quantity,
        originalPrice ? round2(originalPrice) : null,
        ticketFilePath,
        ticketHash,
        nowIso,
        nowIso
      );

      const createdNote =
        creatorRole === 'comprador'
          ? kind === 'entrada'
            ? 'Solicitud de entrada creada por el comprador'
            : 'Trato creado por el comprador'
          : kind === 'entrada'
            ? 'Trato de entrada creado con respaldo verificable'
            : 'Trato creado por el vendedor';

      const createEventId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO deal_events (id, deal_id, user_id, tipo, nota, photo_paths_json, created_at)
         VALUES (?, ?, ?, 'trato_creado', ?, ?, ?)`
      ).run(createEventId, id, user.id, createdNote, JSON.stringify(photoPaths), nowIso);

      void syncDealByIdToSupabase(id).then(() => syncDealEventByIdToSupabase(createEventId));

      // Si GEMINI_API_KEY está configurado, ejecutar análisis visual inicial en segundo plano (sin alterar estados financieros)
      if (getGeminiClient()) {
        const dealForAi = db.prepare('SELECT * FROM deals WHERE id = ?').get(id) as any;
        void analyzeDealProductWithGemini(dealForAi, photoPaths)
          .then((aiResult) => {
            if (aiResult.configured) {
              saveProductAnalysisRecord(id, user.id, aiResult);
            }
          })
          .catch(() => {
            // No bloquear la creación del trato si la inspección inicial falla
          });
      }

      const created = db.prepare('SELECT * FROM deals WHERE id = ?').get(id);
      res.status(201).json({ deal: hydrateDealForViewer(created, user) });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'No se pudo crear el trato.' });
    }
  });

  // Análisis visual de producto con Gemini 4 (no modifica estados financieros)
  app.post('/api/deals/:id/analyze-product', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.user!;
      const deal = db.prepare('SELECT * FROM deals WHERE id = ?').get(req.params.id) as any;
      if (!deal) {
        res.status(404).json({ error: 'Trato no encontrado.' });
        return;
      }
      if (deal.seller_id !== user.id && deal.buyer_id !== user.id && !user.isAdmin) {
        res.status(403).json({ error: 'No tienes permiso para analizar este trato.' });
        return;
      }

      const photoPaths = safeJsonArray(deal.photos_json);
      const aiResult = await analyzeDealProductWithGemini(deal, photoPaths);
      if (!aiResult.configured) {
        const notConfigured = aiResult as { errorCode: string; error: string };
        res.status(503).json({
          code: notConfigured.errorCode,
          error: notConfigured.error,
        });
        return;
      }

      saveProductAnalysisRecord(deal.id, user.id, aiResult);
      const refreshed = db.prepare('SELECT * FROM deals WHERE id = ?').get(deal.id);
      res.json({ deal: hydrateDealForViewer(refreshed, user), analysis: aiResult });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Error al analizar las fotos del producto.' });
    }
  });

  // get_deal_by_code equivalent (max 5 failed attempts/hr, no private seller PII)
  app.post('/api/deals/lookup', requireAuth, (req: AuthedRequest, res: Response) => {
    expireStaleDeals();
    const user = req.user!;
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    const oneHourAgo = Date.now() - 60 * 60 * 1000;

    const failCountRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM code_attempts
         WHERE user_id = ? AND success = 0 AND created_at > ?`
      )
      .get(user.id, oneHourAgo) as { cnt: number };

    if (failCountRow.cnt >= 5) {
      res.status(429).json({
        error: 'Bloqueo temporal: superaste 5 códigos incorrectos en la última hora. Intenta más tarde.',
      });
      return;
    }

    if (!/^GG-[A-Z0-9]{8}$/.test(rawCode)) {
      db.prepare('INSERT INTO code_attempts (id, user_id, success, created_at) VALUES (?, ?, 0, ?)').run(
        crypto.randomUUID(),
        user.id,
        Date.now()
      );
      const remaining = Math.max(0, 5 - (failCountRow.cnt + 1));
      res.status(404).json({
        error: `Código inválido. Te quedan ${remaining} intentos esta hora.`,
      });
      return;
    }

    const deal = db.prepare('SELECT * FROM deals WHERE upper(code) = ?').get(rawCode) as any;
    if (!deal || deal.status !== 'disponible') {
      db.prepare('INSERT INTO code_attempts (id, user_id, success, created_at) VALUES (?, ?, 0, ?)').run(
        crypto.randomUUID(),
        user.id,
        Date.now()
      );
      const remaining = Math.max(0, 5 - (failCountRow.cnt + 1));
      res.status(404).json({
        error: `Código no disponible, expirado o ya aceptado. Intentos restantes: ${remaining}.`,
      });
      return;
    }

    if (deal.seller_id === user.id || deal.buyer_id === user.id) {
      res.status(400).json({ error: 'No puedes aceptar tu propio trato.' });
      return;
    }

    db.prepare('INSERT INTO code_attempts (id, user_id, success, created_at) VALUES (?, ?, 1, ?)').run(
      crypto.randomUUID(),
      user.id,
      Date.now()
    );

    const creatorRole: 'vendedor' | 'comprador' =
      deal.creator_role === 'comprador' || !deal.seller_id ? 'comprador' : 'vendedor';
    const expectedAcceptorRole: 'comprador' | 'vendedor' =
      creatorRole === 'vendedor' ? 'comprador' : 'vendedor';
    const creatorId = creatorRole === 'vendedor' ? deal.seller_id : deal.buyer_id;
    const creator = db.prepare('SELECT name, avatar_url, verified FROM profiles WHERE id = ?').get(creatorId) as any;
    const photos = safeJsonArray(deal.photos_json).map((p) => signStoragePath(p));

    const creatorDisplay = formatShortName(creator?.name || 'Usuario');
    const creatorVerified = Boolean(creator?.verified);
    const creatorAvatarUrl = creator?.avatar_url ? `/api/files/public/${creator.avatar_url}` : null;

    const { productRow } = getLatestDealAiAnalyses(deal.id);
    const productSummary = safeJsonObject(productRow?.buyer_summary_json);

    res.json({
      summary: {
        id: deal.id,
        code: deal.code,
        kind: deal.kind,
        creatorRole,
        expectedAcceptorRole,
        title: deal.title,
        description: deal.description,
        price: deal.price,
        amount: deal.amount,
        commission: deal.commission,
        buyerFee: deal.buyer_fee,
        sellerFee: deal.seller_fee,
        buyerTotal: round2(deal.amount + deal.buyer_fee),
        sellerNet: round2(deal.amount - deal.seller_fee),
        commissionRate: deal.commission_rate,
        photos,
        expiresAt: deal.expires_at,
        creatorDisplay,
        creatorVerified,
        creatorAvatarUrl,
        sellerDisplay: creatorDisplay,
        sellerVerified: creatorVerified,
        sellerAvatarUrl: creatorAvatarUrl,
        productAnalysis: productSummary
          ? { id: productRow.id, ...productSummary }
          : null,
        ticket:
          deal.kind === 'entrada'
            ? {
                eventName: deal.event_name,
                eventType: deal.event_type,
                eventDate: deal.event_date,
                venue: deal.venue,
                sector: deal.sector,
                quantity: deal.quantity,
                originalPrice: deal.original_price,
                locked: true,
              }
            : null,
      },
    });
  });

  app.post('/api/deals/accept', requireAuth, (req: AuthedRequest, res: Response) => {
    expireStaleDeals();
    const user = req.user!;
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';

    const deal = db.prepare('SELECT * FROM deals WHERE upper(code) = ?').get(rawCode) as any;
    if (!deal || deal.status !== 'disponible') {
      res.status(404).json({ error: 'Este trato ya no está disponible o ha expirado.' });
      return;
    }
    if (deal.seller_id === user.id || deal.buyer_id === user.id) {
      res.status(400).json({ error: 'No puedes aceptar tu propio trato.' });
      return;
    }

    const acceptorIsSeller = !deal.seller_id;
    const nowIso = new Date().toISOString();

    if (acceptorIsSeller) {
      let ticketFilePath: string | null = deal.ticket_file_path || null;
      let ticketHash: string | null = deal.ticket_hash || null;

      if (deal.kind === 'entrada') {
        if (!user.verified) {
          res.status(403).json({
            error: 'Solo vendedores con identidad verificada pueden aceptar tratos de entradas.',
          });
          return;
        }
        if (!req.body?.declarationAccepted) {
          res.status(400).json({
            error: 'Debes declarar que la entrada es auténtica y de tu propiedad.',
          });
          return;
        }
        if (typeof req.body?.ticketDataUrl !== 'string' || !req.body.ticketDataUrl.startsWith('data:')) {
          res.status(400).json({
            error: 'Debes adjuntar el archivo o código QR de la entrada antes de aceptar.',
          });
          return;
        }

        const savedTicket = parseAndSaveDataUrl(req.body.ticketDataUrl, 'tickets', true);
        const dup = db
          .prepare(
            `SELECT id FROM deals
             WHERE ticket_hash = ? AND status NOT IN ('cancelado', 'expirado', 'devuelto')`
          )
          .get(savedTicket.sha256);

        if (dup) {
          const resolvedDup = resolveSafeStoragePath(savedTicket.storagePath);
          if (resolvedDup && fs.existsSync(resolvedDup.fullPath)) fs.unlinkSync(resolvedDup.fullPath);
          res.status(409).json({
            error:
              'Antifraude: Esta entrada o QR ya se encuentra registrada en otro trato. No se permite duplicar entradas.',
          });
          return;
        }
        ticketFilePath = savedTicket.storagePath;
        ticketHash = savedTicket.sha256;
      }

      const result = db
        .prepare(
          `UPDATE deals
           SET seller_id = ?, ticket_file_path = COALESCE(?, ticket_file_path), ticket_hash = COALESCE(?, ticket_hash),
               status = 'pendiente_pago', updated_at = ?
           WHERE id = ? AND status = 'disponible' AND seller_id IS NULL`
        )
        .run(user.id, ticketFilePath, ticketHash, nowIso, deal.id);

      if (result.changes === 0) {
        res.status(409).json({ error: 'Otro vendedor ya aceptó este código.' });
        return;
      }

      const acceptEvId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO deal_events (id, deal_id, user_id, tipo, nota, photo_paths_json, created_at)
         VALUES (?, ?, ?, 'trato_aceptado', ?, '[]', ?)`
      ).run(acceptEvId, deal.id, user.id, 'Vendedor aceptó el trato con GusGus', nowIso);
      void syncDealByIdToSupabase(deal.id).then(() => syncDealEventByIdToSupabase(acceptEvId));
    } else {
      const result = db
        .prepare(
          `UPDATE deals SET buyer_id = ?, status = 'pendiente_pago', updated_at = ?
           WHERE id = ? AND status = 'disponible' AND buyer_id IS NULL`
        )
        .run(user.id, nowIso, deal.id);

      if (result.changes === 0) {
        res.status(409).json({ error: 'Otro comprador ya aceptó este código.' });
        return;
      }

      const acceptEvId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO deal_events (id, deal_id, user_id, tipo, nota, photo_paths_json, created_at)
         VALUES (?, ?, ?, 'trato_aceptado', ?, '[]', ?)`
      ).run(acceptEvId, deal.id, user.id, 'Comprador aceptó el trato con GusGus', nowIso);
      void syncDealByIdToSupabase(deal.id).then(() => syncDealEventByIdToSupabase(acceptEvId));
    }

    const updated = db.prepare('SELECT * FROM deals WHERE id = ?').get(deal.id) as any;
    const creatorId = acceptorIsSeller ? deal.buyer_id : deal.seller_id;
    createNotification(
      creatorId,
      `Trato ${deal.code} aceptado`,
      `${user.name} aceptó el trato "${deal.title}". ${acceptorIsSeller ? 'Ya puedes realizar el depósito en garantía.' : 'Espera a que el comprador realice el depósito.'}`,
      'trato',
      deal.id
    );
    res.json({ deal: hydrateDealForViewer(updated, user) });
  });

  app.get('/api/deals', requireAuth, (req: AuthedRequest, res: Response) => {
    expireStaleDeals();
    const user = req.user!;
    const rows = db
      .prepare(
        `SELECT * FROM deals
         WHERE seller_id = ? OR buyer_id = ?
         ORDER BY updated_at DESC`
      )
      .all(user.id, user.id);

    res.json({ deals: rows.map((d: any) => hydrateDealForViewer(d, user)) });
  });

  app.get('/api/deals/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    expireStaleDeals();
    const user = req.user!;
    const deal = db.prepare('SELECT * FROM deals WHERE id = ?').get(req.params.id) as any;
    if (!deal) {
      res.status(404).json({ error: 'Trato no encontrado.' });
      return;
    }
    if (deal.seller_id !== user.id && deal.buyer_id !== user.id && !user.isAdmin) {
      res.status(403).json({ error: 'No tienes permiso para ver este trato privado.' });
      return;
    }
    res.json({ deal: hydrateDealForViewer(deal, user) });
  });

  app.post('/api/deals/:id/cancel', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const deal = db.prepare('SELECT * FROM deals WHERE id = ?').get(req.params.id) as any;
    if (!deal) {
      res.status(404).json({ error: 'Trato no encontrado.' });
      return;
    }
    const isCreator = deal.seller_id === user.id || deal.buyer_id === user.id;
    if (!isCreator) {
      res.status(403).json({ error: 'Solo quien creó el trato puede cancelarlo.' });
      return;
    }
    if (deal.status !== 'disponible') {
      res.status(400).json({ error: 'Solo se puede cancelar antes de que la otra parte acepte el código.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const cancelEvId = crypto.randomUUID();
    db.prepare(`UPDATE deals SET status = 'cancelado', updated_at = ? WHERE id = ?`).run(nowIso, deal.id);
    db.prepare(
      `INSERT INTO deal_events (id, deal_id, user_id, tipo, nota, photo_paths_json, created_at)
       VALUES (?, ?, ?, 'cancelado', ?, '[]', ?)`
    ).run(
      cancelEvId,
      deal.id,
      user.id,
      deal.buyer_id === user.id ? 'Trato cancelado por el comprador' : 'Trato cancelado por el vendedor',
      nowIso
    );
    void syncDealByIdToSupabase(deal.id).then(() => syncDealEventByIdToSupabase(cancelEvId));

    const updated = db.prepare('SELECT * FROM deals WHERE id = ?').get(deal.id);
    res.json({ deal: hydrateDealForViewer(updated, user) });
  });

  app.post('/api/deals/:id/payment-proof', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const user = req.user!;
      const deal = db.prepare('SELECT * FROM deals WHERE id = ?').get(req.params.id) as any;
      if (!deal || deal.buyer_id !== user.id) {
        res.status(403).json({ error: 'Solo el comprador asignado puede enviar el comprobante.' });
        return;
      }
      if (deal.status !== 'pendiente_pago') {
        res.status(400).json({ error: 'Este trato no está pendiente de pago.' });
        return;
      }
      const { proofDataUrl } = req.body ?? {};
      if (typeof proofDataUrl !== 'string' || !proofDataUrl.startsWith('data:')) {
        res.status(400).json({ error: 'Adjunta la captura del comprobante de pago.' });
        return;
      }
      const saved = parseAndSaveDataUrl(proofDataUrl, 'proofs');
      const nowIso = new Date().toISOString();
      const payEvId = crypto.randomUUID();

      db.prepare(
        `UPDATE deals SET payment_proof_path = ?, status = 'comprobante_enviado', updated_at = ? WHERE id = ?`
      ).run(saved.storagePath, nowIso, deal.id);

      db.prepare(
        `INSERT INTO deal_events (id, deal_id, user_id, tipo, nota, photo_paths_json, created_at)
         VALUES (?, ?, ?, 'comprobante_enviado', 'Comprador envió comprobante de pago', ?, ?)`
      ).run(payEvId, deal.id, user.id, JSON.stringify([saved.storagePath]), nowIso);
      void syncDealByIdToSupabase(deal.id).then(() => syncDealEventByIdToSupabase(payEvId));

      const updated = db.prepare('SELECT * FROM deals WHERE id = ?').get(deal.id);
      createNotification(
        deal.seller_id,
        `Comprobante enviado en ${deal.code}`,
        'El comprador subió el comprobante de pago. El administrador está verificando el depósito.',
        'trato',
        deal.id
      );
      createNotification(
        getAdminUserId(),
        `Pago por verificar · ${deal.code}`,
        `El comprador subió comprobante en "${deal.title}" (Ref ${deal.reference_code}).`,
        'trato',
        deal.id
      );
      res.json({ deal: hydrateDealForViewer(updated, user) });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Error al subir comprobante.' });
    }
  });

  app.post('/api/deals/:id/ship', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.user!;
      const deal = db.prepare('SELECT * FROM deals WHERE id = ?').get(req.params.id) as any;
      if (!deal || deal.seller_id !== user.id) {
        res.status(403).json({ error: 'Solo el vendedor puede registrar el envío o entrega.' });
        return;
      }
      if (deal.status !== 'pago_verificado') {
        res.status(400).json({ error: 'Primero debe verificarse el pago en GusGus.' });
        return;
      }

      const { proofDataUrl, tracking, carrier, nota } = req.body ?? {};
      if (typeof proofDataUrl !== 'string' || !proofDataUrl.startsWith('data:')) {
        res.status(400).json({
          error:
            deal.kind === 'entrada'
              ? 'Sube la captura del comprobante de transferencia o compra original.'
              : 'La foto del comprobante o producto listo para entregar es obligatoria.',
        });
        return;
      }

      const saved = parseAndSaveDataUrl(proofDataUrl, 'proofs');
      const cleanTracking = typeof tracking === 'string' ? tracking.trim() : '';
      const cleanCarrier = typeof carrier === 'string' ? carrier.trim() : '';
      const cleanNota =
        typeof nota === 'string' && nota.trim()
          ? nota.trim()
          : deal.kind === 'entrada'
            ? 'Vendedor entregó la entrada con comprobante'
            : 'Vendedor registró envío con comprobante fotográfico';

      const nowIso = new Date().toISOString();
      db.prepare(
        `UPDATE deals
         SET shipping_proof_path = ?, shipping_tracking = ?, shipping_carrier = ?,
             shipment_state = 'documento_recibido', status = 'enviado', updated_at = ?
         WHERE id = ?`
      ).run(saved.storagePath, cleanTracking || null, cleanCarrier || null, nowIso, deal.id);

      const buyerRow = deal.buyer_id
        ? (db.prepare('SELECT name FROM profiles WHERE id = ?').get(deal.buyer_id) as any)
        : null;

      let effectiveTracking = cleanTracking;
      let effectiveCarrier = cleanCarrier;
      let hasOcr = false;

      if (getGeminiClient()) {
        try {
          const ocrResult = await analyzeShippingProofWithGemini(
            {
              code: deal.code,
              kind: deal.kind,
              title: deal.title,
              description: deal.description,
              buyerName: buyerRow?.name || null,
            },
            saved.storagePath,
            cleanTracking || null,
            cleanNota
          );
          if (ocrResult.configured) {
            hasOcr = true;
            if (!effectiveTracking && ocrResult.trackingNumberRaw) {
              effectiveTracking = ocrResult.trackingNumberRaw;
            }
            if (
              !effectiveCarrier &&
              ocrResult.carrierName &&
              ocrResult.carrierName !== 'No identificado en la imagen'
            ) {
              effectiveCarrier = ocrResult.carrierName;
            }
            const preCheck = await checkOfficialCarrierTracking({
              carrierName: effectiveCarrier,
              trackingNumber: effectiveTracking,
              hasOcrAnalysis: true,
            });
            saveShippingAnalysisRecord(deal.id, user.id, ocrResult, preCheck.shipmentState);
            db.prepare(
              `UPDATE deals
               SET shipping_tracking = COALESCE(?, shipping_tracking),
                   shipping_carrier = COALESCE(?, shipping_carrier),
                   shipment_state = ?,
                   carrier_status_detail = ?,
                   carrier_checked_at = ?
               WHERE id = ?`
            ).run(
              effectiveTracking || null,
              effectiveCarrier || null,
              preCheck.shipmentState,
              preCheck.detail,
              preCheck.checkedAt,
              deal.id
            );
          }
        } catch {
          // Si OCR falla momentáneamente, no bloquear el registro fotográfico de envío
        }
      }

      if (!hasOcr) {
        const carrierCheck = await checkOfficialCarrierTracking({
          carrierName: effectiveCarrier,
          trackingNumber: effectiveTracking,
          hasOcrAnalysis: false,
        });
        db.prepare(
          `UPDATE deals
           SET shipment_state = ?, carrier_status_detail = ?, carrier_checked_at = ?
           WHERE id = ?`
        ).run(carrierCheck.shipmentState, carrierCheck.detail, carrierCheck.checkedAt, deal.id);
      }

      const maskedTrackingForLog = maskTrackingNumber(effectiveTracking || null);
      const shipEvId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO deal_events (id, deal_id, user_id, tipo, nota, photo_paths_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        shipEvId,
        deal.id,
        user.id,
        deal.kind === 'entrada' ? 'entrada_entregada' : 'enviado',
        maskedTrackingForLog ? `${cleanNota} · Seguimiento: ${maskedTrackingForLog}` : cleanNota,
        JSON.stringify([saved.storagePath]),
        nowIso
      );
      void syncDealByIdToSupabase(deal.id).then(() => syncDealEventByIdToSupabase(shipEvId));

      const updated = db.prepare('SELECT * FROM deals WHERE id = ?').get(deal.id);
      createNotification(
        deal.buyer_id,
        `Envío registrado en ${deal.code}`,
        `${deal.kind === 'entrada' ? 'El vendedor entregó el respaldo de la entrada.' : 'El vendedor subió la foto de envío.'} Revisa las evidencias antes de confirmar la recepción.`,
        'trato',
        deal.id
      );
      res.json({ deal: hydrateDealForViewer(updated, user) });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Error al registrar envío.' });
    }
  });

  app.post('/api/deals/:id/analyze-shipping', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.user!;
      const deal = db.prepare('SELECT * FROM deals WHERE id = ?').get(req.params.id) as any;
      if (!deal) {
        res.status(404).json({ error: 'Trato no encontrado.' });
        return;
      }
      if (deal.seller_id !== user.id && deal.buyer_id !== user.id && !user.isAdmin) {
        res.status(403).json({ error: 'No tienes permiso en este trato.' });
        return;
      }
      if (!deal.shipping_proof_path) {
        res.status(400).json({ error: 'El vendedor aún no ha subido el comprobante de envío.' });
        return;
      }

      const buyerRow = deal.buyer_id
        ? (db.prepare('SELECT name FROM profiles WHERE id = ?').get(deal.buyer_id) as any)
        : null;

      const ocrResult = await analyzeShippingProofWithGemini(
        {
          code: deal.code,
          kind: deal.kind,
          title: deal.title,
          description: deal.description,
          buyerName: buyerRow?.name || null,
        },
        deal.shipping_proof_path,
        deal.shipping_tracking || null,
        null
      );

      if (!ocrResult.configured) {
        const notConfigured = ocrResult as { errorCode: string; error: string };
        res.status(503).json({ code: notConfigured.errorCode, error: notConfigured.error });
        return;
      }

      const effectiveTracking = deal.shipping_tracking || ocrResult.trackingNumberRaw || null;
      const effectiveCarrier =
        deal.shipping_carrier ||
        (ocrResult.carrierName && ocrResult.carrierName !== 'No identificado en la imagen'
          ? ocrResult.carrierName
          : null);

      const carrierCheck = await checkOfficialCarrierTracking({
        carrierName: effectiveCarrier,
        trackingNumber: effectiveTracking,
        hasOcrAnalysis: true,
      });

      saveShippingAnalysisRecord(deal.id, user.id, ocrResult, carrierCheck.shipmentState);
      db.prepare(
        `UPDATE deals
         SET shipping_tracking = COALESCE(?, shipping_tracking),
             shipping_carrier = COALESCE(?, shipping_carrier),
             shipment_state = ?,
             carrier_status_detail = ?,
             carrier_checked_at = ?
         WHERE id = ?`
      ).run(
        effectiveTracking,
        effectiveCarrier,
        carrierCheck.shipmentState,
        carrierCheck.detail,
        carrierCheck.checkedAt,
        deal.id
      );
      void syncDealByIdToSupabase(deal.id);

      const refreshed = db.prepare('SELECT * FROM deals WHERE id = ?').get(deal.id);
      res.json({ deal: hydrateDealForViewer(refreshed, user) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Error al analizar comprobante de envío.' });
    }
  });

  app.post('/api/deals/:id/check-carrier', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.user!;
      const deal = db.prepare('SELECT * FROM deals WHERE id = ?').get(req.params.id) as any;
      if (!deal) {
        res.status(404).json({ error: 'Trato no encontrado.' });
        return;
      }
      if (deal.seller_id !== user.id && deal.buyer_id !== user.id && !user.isAdmin) {
        res.status(403).json({ error: 'No tienes permiso en este trato.' });
        return;
      }

      const { shippingRow } = getLatestDealAiAnalyses(deal.id);
      const result = await checkOfficialCarrierTracking({
        carrierName: deal.shipping_carrier,
        trackingNumber: deal.shipping_tracking,
        hasOcrAnalysis: Boolean(shippingRow),
      });

      db.prepare(
        `UPDATE deals
         SET shipment_state = ?, carrier_status_detail = ?, carrier_checked_at = ?
         WHERE id = ?`
      ).run(result.shipmentState, result.detail, result.checkedAt, deal.id);
      void syncDealByIdToSupabase(deal.id);

      const refreshed = db.prepare('SELECT * FROM deals WHERE id = ?').get(deal.id);
      res.json({
        deal: hydrateDealForViewer(refreshed, user),
        carrierResult: {
          ...result,
          trackingNumber:
            user.isAdmin || deal.seller_id === user.id
              ? result.trackingNumber
              : maskTrackingNumber(result.trackingNumber),
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'No se pudo consultar el seguimiento.' });
    }
  });

  app.post('/api/deals/:id/receive', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const user = req.user!;
      const deal = db.prepare('SELECT * FROM deals WHERE id = ?').get(req.params.id) as any;
      if (!deal || deal.buyer_id !== user.id) {
        res.status(403).json({ error: 'Solo el comprador puede confirmar la recepción.' });
        return;
      }
      if (deal.status !== 'enviado') {
        res.status(400).json({ error: 'El vendedor aún no ha registrado el envío o entrega.' });
        return;
      }

      const photosDataUrls = Array.isArray(req.body?.photosDataUrls) ? req.body.photosDataUrls : [];
      if (photosDataUrls.length < 1 || photosDataUrls.length > 3) {
        res.status(400).json({
          error:
            deal.kind === 'entrada'
              ? 'Sube 1 a 3 capturas confirmando la entrada válida en tu cuenta.'
              : 'Debes subir de 1 a 3 fotos del producto recibido.',
        });
        return;
      }

      const paths: string[] = [];
      for (const d of photosDataUrls) {
        const saved = parseAndSaveDataUrl(d, 'proofs');
        paths.push(saved.storagePath);
      }

      const nowIso = new Date().toISOString();
      const receiveEvId = crypto.randomUUID();
      db.prepare(
        `UPDATE deals SET received_photos_json = ?, status = 'recibido', updated_at = ? WHERE id = ?`
      ).run(JSON.stringify(paths), nowIso, deal.id);

      db.prepare(
        `INSERT INTO deal_events (id, deal_id, user_id, tipo, nota, photo_paths_json, created_at)
         VALUES (?, ?, ?, 'recibido', ?, ?, ?)`
      ).run(
        receiveEvId,
        deal.id,
        user.id,
        deal.kind === 'entrada'
          ? 'Comprador confirmó que la entrada es válida con captura'
          : 'Comprador confirmó recepción con fotos del producto',
        JSON.stringify(paths),
        nowIso
      );
      void syncDealByIdToSupabase(deal.id).then(() => syncDealEventByIdToSupabase(receiveEvId));

      const updated = db.prepare('SELECT * FROM deals WHERE id = ?').get(deal.id);
      createNotification(
        deal.seller_id,
        `Recepción confirmada en ${deal.code}`,
        'El comprador confirmó la recepción con fotos. El trato quedó listo para desembolso del administrador.',
        'trato',
        deal.id
      );
      createNotification(
        getAdminUserId(),
        `Listo para desembolso · ${deal.code}`,
        `El comprador confirmó recepción con foto en "${deal.title}".`,
        'trato',
        deal.id
      );
      res.json({ deal: hydrateDealForViewer(updated, user) });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Error al confirmar recepción.' });
    }
  });

  app.post('/api/deals/:id/dispute', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const user = req.user!;
      const deal = db.prepare('SELECT * FROM deals WHERE id = ?').get(req.params.id) as any;
      if (!deal || (deal.seller_id !== user.id && deal.buyer_id !== user.id)) {
        res.status(403).json({ error: 'No tienes permiso en este trato.' });
        return;
      }
      if (!['pago_verificado', 'enviado', 'recibido'].includes(deal.status)) {
        res.status(400).json({ error: 'No se puede abrir disputa en este estado del trato.' });
        return;
      }

      const nota = typeof req.body?.nota === 'string' ? req.body.nota.trim() : '';
      const photosDataUrls = Array.isArray(req.body?.photosDataUrls) ? req.body.photosDataUrls : [];
      if (nota.length < 6) {
        res.status(400).json({ error: 'Describe el problema para el administrador.' });
        return;
      }
      if (photosDataUrls.length < 1 || photosDataUrls.length > 4) {
        res.status(400).json({ error: 'Adjunta al menos 1 foto o captura como evidencia.' });
        return;
      }

      const paths: string[] = [];
      for (const d of photosDataUrls) {
        const saved = parseAndSaveDataUrl(d, 'proofs');
        paths.push(saved.storagePath);
      }

      const nowIso = new Date().toISOString();
      const dispEvId = crypto.randomUUID();
      db.prepare(`UPDATE deals SET status = 'en_disputa', updated_at = ? WHERE id = ?`).run(nowIso, deal.id);
      db.prepare(
        `INSERT INTO deal_events (id, deal_id, user_id, tipo, nota, photo_paths_json, created_at)
         VALUES (?, ?, ?, 'disputa_abierta', ?, ?, ?)`
      ).run(dispEvId, deal.id, user.id, nota, JSON.stringify(paths), nowIso);
      void syncDealByIdToSupabase(deal.id).then(() => syncDealEventByIdToSupabase(dispEvId));

      const counterpartyId = deal.seller_id === user.id ? deal.buyer_id : deal.seller_id;
      createNotification(
        counterpartyId,
        `Disputa abierta en ${deal.code}`,
        `Se abrió una disputa con evidencia en "${deal.title}". El administrador revisará el caso.`,
        'seguridad',
        deal.id
      );
      createNotification(
        getAdminUserId(),
        `Reclamación / Disputa en ${deal.code}`,
        `${user.name} abrió disputa en "${deal.title}": ${nota.slice(0, 120)}`,
        'seguridad',
        deal.id
      );

      const updated = db.prepare('SELECT * FROM deals WHERE id = ?').get(deal.id);
      res.json({ deal: hydrateDealForViewer(updated, user) });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Error al abrir disputa.' });
    }
  });

  app.post('/api/deals/:id/report', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const deal = db.prepare('SELECT * FROM deals WHERE id = ?').get(req.params.id) as any;
    if (!deal) {
      res.status(404).json({ error: 'Trato no encontrado.' });
      return;
    }
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (reason.length < 4) {
      res.status(400).json({ error: 'Indica el motivo del reporte.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const reportId = crypto.randomUUID();
    const reportEvId = crypto.randomUUID();
    db.prepare(
      'INSERT INTO deal_reports (id, deal_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(reportId, deal.id, user.id, reason, nowIso);
    db.prepare(
      `INSERT INTO deal_events (id, deal_id, user_id, tipo, nota, photo_paths_json, created_at)
       VALUES (?, ?, ?, 'reporte', ?, '[]', ?)`
    ).run(reportEvId, deal.id, user.id, `Reporte registrado: ${reason}`, nowIso);
    void syncDealReportByIdToSupabase(reportId);
    void syncDealEventByIdToSupabase(reportEvId);

    createNotification(
      getAdminUserId(),
      `Nuevo reporte en trato ${deal.code}`,
      `${user.name} reportó "${deal.title}": ${reason.slice(0, 120)}`,
      'seguridad',
      deal.id
    );

    res.json({ ok: true, message: 'Reporte enviado al administrador para revisión.' });
  });

  // WALLET MOVEMENTS (Read-only for user)
  app.get('/api/movements', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const rows = db
      .prepare(
        `SELECT m.id, m.deal_id, m.tipo, m.monto, m.operacion, m.created_at, d.code, d.title
         FROM wallet_movements m
         JOIN deals d ON d.id = m.deal_id
         WHERE m.user_id = ?
         ORDER BY m.created_at DESC`
      )
      .all(user.id);

    const balances = computeUserBalances(user.id);
    res.json({ movements: rows, balances });
  });

  // ADMIN ROUTES (Strictly yobanihuaman2004@gmail.com)
  app.get('/api/admin/overview', requireAdmin, (_req: AuthedRequest, res: Response) => {
    expireStaleDeals();
    const custodia = computeAdminCustody();
    const pendingPayments = (
      db.prepare(`SELECT COUNT(*) AS c FROM deals WHERE status = 'comprobante_enviado'`).get() as any
    ).c;
    const readyToRelease = (
      db.prepare(`SELECT COUNT(*) AS c FROM deals WHERE status = 'recibido'`).get() as any
    ).c;
    const openDisputes = (
      db.prepare(`SELECT COUNT(*) AS c FROM deals WHERE status = 'en_disputa'`).get() as any
    ).c;
    const pendingIdentity = (
      db.prepare(`SELECT COUNT(*) AS c FROM profiles WHERE identity_status = 'pendiente'`).get() as any
    ).c;
    const totalDeals = (db.prepare(`SELECT COUNT(*) AS c FROM deals`).get() as any).c;
    const totalUsers = (db.prepare(`SELECT COUNT(*) AS c FROM users`).get() as any).c;
    const reports = db
      .prepare(
        `SELECT r.id, r.reason, r.created_at, d.id AS deal_id, d.code, d.title, p.name AS reporter_name
         FROM deal_reports r
         JOIN deals d ON d.id = r.deal_id
         JOIN profiles p ON p.id = r.reporter_id
         ORDER BY r.created_at DESC
         LIMIT 25`
      )
      .all();

    res.json({
      custodia,
      metrics: {
        pendingPayments,
        readyToRelease,
        openDisputes,
        pendingIdentity,
        totalDeals,
        totalUsers,
      },
      reports,
    });
  });

  app.get('/api/admin/users', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const users = db
      .prepare(
        `SELECT u.id, u.email, u.email_verified, u.supabase_user_id, u.last_login_at, u.deleted_at,
                p.name, p.phone, p.avatar_url, p.verified, p.identity_status, p.identity_doc_path, p.created_at
         FROM users u
         JOIN profiles p ON p.id = u.id
         WHERE u.deleted_at IS NULL
         ORDER BY p.created_at DESC`
      )
      .all()
      .map((row: any) => ({
        id: row.id,
        email: row.email,
        emailVerified: Boolean(row.email_verified),
        supabaseSynced: Boolean(row.supabase_user_id),
        lastLoginAt: row.last_login_at || null,
        name: row.name,
        phone: row.phone,
        avatarUrl: row.avatar_url ? `/api/files/public/${row.avatar_url}` : null,
        verified: Boolean(row.verified),
        identityStatus: row.identity_status,
        identityDocUrl: row.identity_doc_path ? signStoragePath(row.identity_doc_path) : null,
        payoutAccounts: getUserPayoutAccounts(row.id),
        balances: computeUserBalances(row.id),
        createdAt: row.created_at,
      }));
    res.json({ users });
  });

  app.get('/api/admin/deletion-requests', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT id, user_id, email, reason, status, admin_note, created_at, processed_at
         FROM account_deletion_requests
         ORDER BY created_at DESC
         LIMIT 50`
      )
      .all();
    res.json({ requests: rows });
  });

  app.post('/api/admin/users/:id/verify', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const approve = Boolean(req.body?.verified);
    const status = approve ? 'verificado' : 'rechazado';
    db.prepare('UPDATE profiles SET verified = ?, identity_status = ? WHERE id = ?').run(
      approve ? 1 : 0,
      status,
      req.params.id
    );
    const p = db.prepare('SELECT name, phone FROM profiles WHERE id = ?').get(req.params.id) as any;
    if (p) {
      await syncProfileFieldsToSupabase({
        localUserId: req.params.id,
        name: p.name,
        phone: p.phone,
        verified: approve,
        identityStatus: status,
      });
    }
    createNotification(
      req.params.id,
      approve ? 'Identidad verificada en GusGus' : 'Verificación de identidad rechazada',
      approve
        ? 'Tu identidad fue aprobada. Ya cuentas con insignia verificada y puedes operar entradas.'
        : 'Tu documento no pudo validarse. Sube una foto nítida desde tu perfil.',
      'cuenta',
      null
    );
    res.json({ ok: true, verified: approve, identityStatus: status });
  });

  app.get('/api/admin/deals', requireAdmin, (req: AuthedRequest, res: Response) => {
    expireStaleDeals();
    const user = req.user!;
    const rows = db.prepare('SELECT * FROM deals ORDER BY updated_at DESC').all();
    res.json({ deals: rows.map((d: any) => hydrateDealForViewer(d, user)) });
  });

  app.post('/api/admin/deals/:id/verify-payment', requireAdmin, (req: AuthedRequest, res: Response) => {
    const admin = req.user!;
    const deal = db.prepare('SELECT * FROM deals WHERE id = ?').get(req.params.id) as any;
    if (!deal) {
      res.status(404).json({ error: 'Trato no encontrado.' });
      return;
    }
    if (deal.status !== 'comprobante_enviado') {
      res.status(400).json({ error: 'El trato debe tener un comprobante enviado para confirmar.' });
      return;
    }
    if (!deal.buyer_id || !deal.seller_id) {
      res.status(400).json({ error: 'Faltan ambas partes (comprador y vendedor) asignadas en el trato.' });
      return;
    }

    const numeroOperacion =
      typeof req.body?.numeroOperacion === 'string' && req.body.numeroOperacion.trim()
        ? req.body.numeroOperacion.trim()
        : null;

    const rawConfirmed = req.body?.montoConfirmado;
    const expectedBuyerTotal = round2(deal.amount + deal.buyer_fee);
    const parsedConfirmed =
      rawConfirmed === undefined || rawConfirmed === null || rawConfirmed === ''
        ? NaN
        : Number(rawConfirmed);

    if (!Number.isFinite(parsedConfirmed) || parsedConfirmed <= 0) {
      res.status(400).json({ error: 'Ingresa el monto exacto en soles (S/) que llegó a tu cuenta CCI.' });
      return;
    }

    const buyerDeposited = round2(parsedConfirmed);
    const sellerNetConfirmed =
      Math.abs(buyerDeposited - expectedBuyerTotal) < 0.01
        ? round2(deal.amount - deal.seller_fee)
        : round2(Math.max(0, buyerDeposited - deal.commission));

    const nowIso = new Date().toISOString();
    const note = numeroOperacion
      ? `Administrador confirmó que llegó S/ ${buyerDeposited.toFixed(2)} a su cuenta CCI y quedó retenido en garantía · Op ingreso: ${numeroOperacion}`
      : `Administrador confirmó que llegó S/ ${buyerDeposited.toFixed(2)} a su cuenta CCI y quedó retenido en garantía.`;

    const movBuyerId = crypto.randomUUID();
    const movSellerId = crypto.randomUUID();
    const verifyEvId = crypto.randomUUID();
    try {
      db.exec('BEGIN');
      db.prepare(
        `UPDATE deals
         SET status = 'pago_verificado',
             confirmed_deposit_amount = ?,
             confirmed_seller_net = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(buyerDeposited, sellerNetConfirmed, nowIso, deal.id);
      db.prepare(
        `INSERT INTO wallet_movements (id, user_id, deal_id, tipo, monto, operacion, created_at)
         VALUES (?, ?, ?, 'garantia_comprador', ?, ?, ?)`
      ).run(movBuyerId, deal.buyer_id, deal.id, buyerDeposited, numeroOperacion, nowIso);
      db.prepare(
        `INSERT INTO wallet_movements (id, user_id, deal_id, tipo, monto, operacion, created_at)
         VALUES (?, ?, ?, 'garantia_vendedor', ?, ?, ?)`
      ).run(movSellerId, deal.seller_id, deal.id, sellerNetConfirmed, numeroOperacion, nowIso);
      db.prepare(
        `INSERT INTO deal_events (id, deal_id, user_id, tipo, nota, photo_paths_json, created_at)
         VALUES (?, ?, ?, 'pago_verificado', ?, '[]', ?)`
      ).run(verifyEvId, deal.id, admin.id, note, nowIso);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }

    void syncDealByIdToSupabase(deal.id).then(() =>
      Promise.all([
        syncWalletMovementByIdToSupabase(movBuyerId),
        syncWalletMovementByIdToSupabase(movSellerId),
        syncDealEventByIdToSupabase(verifyEvId),
      ])
    );

    const updated = db.prepare('SELECT * FROM deals WHERE id = ?').get(deal.id);
    createNotification(
      deal.buyer_id,
      `Pago confirmado en ${deal.code}`,
      `El administrador verificó S/ ${buyerDeposited.toFixed(2)} en garantía. Espera el envío del vendedor.`,
      'trato',
      deal.id
    );
    createNotification(
      deal.seller_id,
      `Depósito en garantía · ${deal.code}`,
      `Se confirmó S/ ${buyerDeposited.toFixed(2)} en custodia. Ya puedes realizar el envío y subir la prueba.`,
      'trato',
      deal.id
    );
    res.json({ deal: hydrateDealForViewer(updated, admin), custodia: computeAdminCustody() });
  });

  app.post('/api/admin/deals/:id/release', requireAdmin, (req: AuthedRequest, res: Response) => {
    const admin = req.user!;
    const numeroOperacion = typeof req.body?.numeroOperacion === 'string' ? req.body.numeroOperacion.trim() : '';
    if (numeroOperacion.length < 3) {
      res.status(400).json({ error: 'Ingresa el número de operación bancaria del desembolso.' });
      return;
    }

    const deal = db.prepare('SELECT * FROM deals WHERE id = ?').get(req.params.id) as any;
    if (!deal) {
      res.status(404).json({ error: 'Trato no encontrado.' });
      return;
    }

    const receivedArr = safeJsonArray(deal.received_photos_json);
    const hasBothProofs = Boolean(deal.shipping_proof_path) && receivedArr.length > 0;
    const isAllowed = (deal.status === 'recibido' && hasBothProofs) || deal.status === 'en_disputa';

    if (!isAllowed) {
      res.status(400).json({
        error:
          'Bloqueado: Se requiere la foto de envío del vendedor y la confirmación con foto del comprador (o resolver una disputa).',
      });
      return;
    }

    const heldBuyer =
      deal.confirmed_deposit_amount != null
        ? round2(Number(deal.confirmed_deposit_amount))
        : round2(deal.amount + deal.buyer_fee);
    const heldSeller =
      deal.confirmed_seller_net != null
        ? round2(Number(deal.confirmed_seller_net))
        : round2(deal.amount - deal.seller_fee);
    const adminCommission = round2(Math.max(0, heldBuyer - heldSeller));
    const nowIso = new Date().toISOString();

    const m1 = crypto.randomUUID();
    const m2 = crypto.randomUUID();
    const m3 = crypto.randomUUID();
    const m4 = crypto.randomUUID();
    const releaseEvId = crypto.randomUUID();
    try {
      db.exec('BEGIN');
      db.prepare(`UPDATE deals SET status = 'completado', updated_at = ? WHERE id = ?`).run(nowIso, deal.id);
      db.prepare(
        `INSERT INTO wallet_movements (id, user_id, deal_id, tipo, monto, operacion, created_at)
         VALUES (?, ?, ?, 'garantia_comprador', ?, ?, ?)`
      ).run(m1, deal.buyer_id, deal.id, -heldBuyer, numeroOperacion, nowIso);
      db.prepare(
        `INSERT INTO wallet_movements (id, user_id, deal_id, tipo, monto, operacion, created_at)
         VALUES (?, ?, ?, 'garantia_vendedor', ?, ?, ?)`
      ).run(m2, deal.seller_id, deal.id, -heldSeller, numeroOperacion, nowIso);
      db.prepare(
        `INSERT INTO wallet_movements (id, user_id, deal_id, tipo, monto, operacion, created_at)
         VALUES (?, ?, ?, 'cobrado_vendedor', ?, ?, ?)`
      ).run(m3, deal.seller_id, deal.id, heldSeller, numeroOperacion, nowIso);
      db.prepare(
        `INSERT INTO wallet_movements (id, user_id, deal_id, tipo, monto, operacion, created_at)
         VALUES (?, ?, ?, 'comision', ?, ?, ?)`
      ).run(m4, admin.id, deal.id, adminCommission, numeroOperacion, nowIso);
      db.prepare(
        `INSERT INTO deal_events (id, deal_id, user_id, tipo, nota, photo_paths_json, created_at)
         VALUES (?, ?, ?, 'desembolsado', ?, '[]', ?)`
      ).run(
        releaseEvId,
        deal.id,
        admin.id,
        `Desembolsado al vendedor (S/ ${heldSeller.toFixed(2)}) · Op: ${numeroOperacion}. Dinero retenido en el trato: S/ 0.00`,
        nowIso
      );
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }

    void syncDealByIdToSupabase(deal.id).then(() =>
      Promise.all([
        syncWalletMovementByIdToSupabase(m1),
        syncWalletMovementByIdToSupabase(m2),
        syncWalletMovementByIdToSupabase(m3),
        syncWalletMovementByIdToSupabase(m4),
        syncDealEventByIdToSupabase(releaseEvId),
      ])
    );

    const updated = db.prepare('SELECT * FROM deals WHERE id = ?').get(deal.id);
    createNotification(
      deal.seller_id,
      `Desembolso completado · ${deal.code}`,
      `Se transfirió S/ ${heldSeller.toFixed(2)} a tu cuenta registrada (Op: ${numeroOperacion}).`,
      'trato',
      deal.id
    );
    createNotification(
      deal.buyer_id,
      `Trato finalizado · ${deal.code}`,
      `El trato "${deal.title}" se cerró y desembolsó correctamente.`,
      'trato',
      deal.id
    );
    res.json({ deal: hydrateDealForViewer(updated, admin), custodia: computeAdminCustody() });
  });

  app.post('/api/admin/deals/:id/refund', requireAdmin, (req: AuthedRequest, res: Response) => {
    const admin = req.user!;
    const numeroOperacion = typeof req.body?.numeroOperacion === 'string' ? req.body.numeroOperacion.trim() : '';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : 'Devolución aprobada por GusGus';

    if (numeroOperacion.length < 3) {
      res.status(400).json({ error: 'Ingresa el número de operación de la devolución.' });
      return;
    }

    const deal = db.prepare('SELECT * FROM deals WHERE id = ?').get(req.params.id) as any;
    if (!deal) {
      res.status(404).json({ error: 'Trato no encontrado.' });
      return;
    }
    if (!['pago_verificado', 'enviado', 'recibido', 'en_disputa'].includes(deal.status)) {
      res.status(400).json({ error: 'Solo se puede devolver un trato cuyo pago fue verificado.' });
      return;
    }

    const heldBuyer =
      deal.confirmed_deposit_amount != null
        ? round2(Number(deal.confirmed_deposit_amount))
        : round2(deal.amount + deal.buyer_fee);
    const heldSeller =
      deal.confirmed_seller_net != null
        ? round2(Number(deal.confirmed_seller_net))
        : round2(deal.amount - deal.seller_fee);
    const nowIso = new Date().toISOString();

    const r1 = crypto.randomUUID();
    const r2 = crypto.randomUUID();
    const r3 = crypto.randomUUID();
    const refundEvId = crypto.randomUUID();
    try {
      db.exec('BEGIN');
      db.prepare(`UPDATE deals SET status = 'devuelto', updated_at = ? WHERE id = ?`).run(nowIso, deal.id);
      db.prepare(
        `INSERT INTO wallet_movements (id, user_id, deal_id, tipo, monto, operacion, created_at)
         VALUES (?, ?, ?, 'garantia_comprador', ?, ?, ?)`
      ).run(r1, deal.buyer_id, deal.id, -heldBuyer, numeroOperacion, nowIso);
      db.prepare(
        `INSERT INTO wallet_movements (id, user_id, deal_id, tipo, monto, operacion, created_at)
         VALUES (?, ?, ?, 'garantia_vendedor', ?, ?, ?)`
      ).run(r2, deal.seller_id, deal.id, -heldSeller, numeroOperacion, nowIso);
      db.prepare(
        `INSERT INTO wallet_movements (id, user_id, deal_id, tipo, monto, operacion, created_at)
         VALUES (?, ?, ?, 'devolucion', ?, ?, ?)`
      ).run(r3, deal.buyer_id, deal.id, heldBuyer, numeroOperacion, nowIso);
      db.prepare(
        `INSERT INTO deal_events (id, deal_id, user_id, tipo, nota, photo_paths_json, created_at)
         VALUES (?, ?, ?, 'devolucion', ?, '[]', ?)`
      ).run(refundEvId, deal.id, admin.id, `${reason} · Op: ${numeroOperacion}`, nowIso);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }

    void syncDealByIdToSupabase(deal.id).then(() =>
      Promise.all([
        syncWalletMovementByIdToSupabase(r1),
        syncWalletMovementByIdToSupabase(r2),
        syncWalletMovementByIdToSupabase(r3),
        syncDealEventByIdToSupabase(refundEvId),
      ])
    );

    const updated = db.prepare('SELECT * FROM deals WHERE id = ?').get(deal.id);
    createNotification(
      deal.buyer_id,
      `Devolución ejecutada · ${deal.code}`,
      `Se devolvió S/ ${heldBuyer.toFixed(2)} a tu cuenta registrada (Op: ${numeroOperacion}).`,
      'trato',
      deal.id
    );
    createNotification(
      deal.seller_id,
      `Trato devuelto · ${deal.code}`,
      `El administrador procesó la devolución de "${deal.title}".`,
      'trato',
      deal.id
    );
    res.json({ deal: hydrateDealForViewer(updated, admin), custodia: computeAdminCustody() });
  });

  // CHAT PERSISTENTE CON GUSS (Historial guardado + contexto real de tratos y análisis IA)
  function getOrCreateGussConversation(userId: string): { id: string } {
    const existing = db
      .prepare(
        `SELECT id FROM guss_conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1`
      )
      .get(userId) as { id: string } | undefined;
    if (existing) return existing;

    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO guss_conversations (id, user_id, title, created_at, updated_at)
       VALUES (?, ?, 'Asistencia GusGus', ?, ?)`
    ).run(id, userId, nowIso, nowIso);
    return { id };
  }

  app.get('/api/guss/history', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const conv = getOrCreateGussConversation(user.id);
    const messages = db
      .prepare(
        `SELECT id, role, content AS text, created_at
         FROM guss_messages
         WHERE conversation_id = ?
         ORDER BY created_at ASC`
      )
      .all(conv.id);

    res.json({
      conversationId: conv.id,
      messages,
      geminiConfigured: Boolean(getAiClient()),
    });
  });

  app.delete('/api/guss/history', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    db.prepare('DELETE FROM guss_conversations WHERE user_id = ?').run(user.id);
    void deleteGussConversationsFromSupabase(user.id);
    const fresh = getOrCreateGussConversation(user.id);
    res.json({ conversationId: fresh.id, messages: [] });
  });

  app.post('/api/guss/chat', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.user!;
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

      if (!message) {
        res.status(400).json({ error: 'Escribe un mensaje para GUSS.' });
        return;
      }

      const now = Date.now();
      const oneMinuteAgo = now - 60 * 1000;
      const countRow = db
        .prepare('SELECT COUNT(*) AS cnt FROM guss_rate_limits WHERE user_id = ? AND created_at > ?')
        .get(user.id, oneMinuteAgo) as { cnt: number };

      if (countRow.cnt >= 10) {
        res.status(429).json({
          error: 'Has alcanzado el límite de 10 mensajes por minuto con GUSS. Espera unos segundos.',
        });
        return;
      }

      db.prepare('INSERT INTO guss_rate_limits (id, user_id, created_at) VALUES (?, ?, ?)').run(
        crypto.randomUUID(),
        user.id,
        now
      );

      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          code: 'AI_NOT_CONFIGURED',
          error:
            'El asistente GUSS requiere configurar GEMINI_API_KEY en Settings > Secrets del entorno.',
        });
        return;
      }

      const conv = getOrCreateGussConversation(user.id);
      const priorRows = db
        .prepare(
          `SELECT role, content FROM guss_messages
           WHERE conversation_id = ?
           ORDER BY created_at DESC LIMIT 14`
        )
        .all(conv.id)
        .reverse() as Array<{ role: 'user' | 'model'; content: string }>;

      const settings = db.prepare('SELECT commission_rate FROM app_settings WHERE id = 1').get() as {
        commission_rate: number;
      };
      const balances = computeUserBalances(user.id);
      const userDeals = db
        .prepare(
          `SELECT id, code, kind, title, amount, status, shipment_state, shipping_carrier
           FROM deals WHERE seller_id = ? OR buyer_id = ? ORDER BY updated_at DESC LIMIT 5`
        )
        .all(user.id, user.id) as any[];

      const dealContextLines = userDeals.map((d) => {
        const { productRow, shippingRow } = getLatestDealAiAnalyses(d.id);
        const prodVerdict = productRow ? `${productRow.verdict} (${productRow.motivo})` : 'sin análisis visual';
        const shipVerdict = shippingRow ? `${shippingRow.verdict} (${shippingRow.motivo})` : 'sin OCR de envío';
        const shipState = d.shipment_state ? SHIPMENT_STATE_LABELS[d.shipment_state as OfficialShipmentState] || d.shipment_state : 'N/A';
        const isConfirmedCustody = ['pago_verificado', 'enviado', 'recibido', 'en_disputa'].includes(d.status);
        return `${d.code} [${d.kind}: "${d.title}", S/ ${Number(d.amount).toFixed(2)}, estado=${d.status}, custodia_verificada=${isConfirmedCustody ? 'SI' : 'NO'}, envío=${shipState}, IA_producto=${prodVerdict}, IA_envio=${shipVerdict}]`;
      });

      const paymentsGateway = getPaymentsGatewayStatus();

      const contextText = `Usuario actual: ${user.name}. Verificado: ${user.verified ? 'Sí' : 'No'}. Saldo En garantía: S/ ${balances.enGarantia.toFixed(2)}. Saldo Cobrado: S/ ${balances.cobrado.toFixed(2)}. Tasa de comisión vigente: ${(Number(settings.commission_rate) * 100).toFixed(1)}%. Pasarela automática Izipay: ${paymentsGateway.izipayEnabled ? 'Activa' : 'Deshabilitada (solo depósito manual verificado por administrador)'}. Tratos recientes con contexto verificado: ${
        dealContextLines.length > 0 ? dealContextLines.join(' || ') : 'ninguno todavía'
      }.`;

      const systemInstruction = `Eres GUSS, el asistente oficial de GusGus ("Compra · Vende · Confía").
Responde siempre en español claro, amable, directo y profesional (sin emojis).
Reglas obligatorias que debes respetar y explicar con precisión:
- GusGus NO es un marketplace ni tienda; es un intermediario seguro del dinero entre comprador y vendedor que ya acordaron por fuera (WhatsApp, redes, etc.).
- En cada trato se genera un código privado GG-XXXXXXXX (vence en 48 horas). La comisión se divide 50% comprador y 50% vendedor.
- HONESTIDAD ABSOLUTA: NUNCA afirmes que un dinero está "protegido en garantía" ni que un envío fue confirmado por el transportista si el estado verificado en el contexto indica lo contrario (solo está en garantía si custodia_verificada=SI).
- Explica claramente los resultados de la revisión visual de producto, el OCR de boletas de envío, inconsistencias detectadas, qué pruebas faltan y consejos reales para evitar estafas (nunca entregar antes de pago_verificado, revisar evidencias antes de confirmar recepción, usar disputa con fotos ante dudas).
- En entradas: solo vendedores con identidad verificada pueden entregar/adjuntar el archivo QR, oculto hasta que el administrador confirme el pago.
- Nunca muestres datos privados ni números completos de tracking o DNI/teléfonos si no corresponden.
Contexto verificado en tiempo real del usuario: ${contextText}`;

      const contents = [
        ...priorRows.map((m) => ({
          role: m.role,
          parts: [{ text: m.content }],
        })),
        { role: 'user', parts: [{ text: message }] },
      ];

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
        },
      });

      const replyText =
        response.text || 'Lo siento, no pude generar una respuesta en este momento.';
      const userMsgId = crypto.randomUUID();
      const modelMsgId = crypto.randomUUID();
      const userIso = new Date().toISOString();
      const modelIso = new Date(Date.now() + 1).toISOString();

      db.prepare(
        `INSERT INTO guss_messages (id, conversation_id, role, content, created_at)
         VALUES (?, ?, 'user', ?, ?)`
      ).run(userMsgId, conv.id, message, userIso);

      db.prepare(
        `INSERT INTO guss_messages (id, conversation_id, role, content, created_at)
         VALUES (?, ?, 'model', ?, ?)`
      ).run(modelMsgId, conv.id, replyText, modelIso);

      db.prepare('UPDATE guss_conversations SET updated_at = ? WHERE id = ?').run(modelIso, conv.id);

      void syncGussMessageToSupabase({
        conversationId: conv.id,
        userId: user.id,
        messageId: userMsgId,
        role: 'user',
        content: message,
      });
      void syncGussMessageToSupabase({
        conversationId: conv.id,
        userId: user.id,
        messageId: modelMsgId,
        role: 'model',
        content: replyText,
      });

      const savedMessages = db
        .prepare(
          `SELECT id, role, content AS text, created_at
           FROM guss_messages WHERE conversation_id = ? ORDER BY created_at ASC`
        )
        .all(conv.id);

      res.json({
        conversationId: conv.id,
        reply: replyText,
        messages: savedMessages,
      });
    } catch (err: any) {
      res.status(500).json({
        error: err?.message || 'Ocurrió un error al consultar a GUSS.',
      });
    }
  });

  // REPORTE DE VENTAS DEL VENDEDOR (Sin acceso a NORT II)
  app.get('/api/reports/my-sales', requireAuth, (req: AuthedRequest, res: Response) => {
    expireStaleDeals();
    const user = req.user!;
    const sales = db
      .prepare(
        `SELECT id, code, kind, title, amount, commission, seller_fee, status, created_at, updated_at
         FROM deals WHERE seller_id = ? ORDER BY created_at DESC`
      )
      .all(user.id) as any[];

    const balances = computeUserBalances(user.id);
    const completedSales = sales.filter((s) => s.status === 'completado');
    const activeEscrowSales = sales.filter((s) =>
      ['pago_verificado', 'enviado', 'recibido'].includes(s.status)
    );
    const pendingShipment = sales.filter((s) => s.status === 'pago_verificado');

    const totalBrutoCobrado = round2(
      completedSales.reduce((acc, s) => acc + Number(s.amount || 0), 0)
    );
    const totalComisiones = round2(
      completedSales.reduce((acc, s) => acc + Number(s.seller_fee || 0), 0)
    );

    res.json({
      summary: {
        totalVentas: sales.length,
        completadas: completedSales.length,
        enGarantiaCount: activeEscrowSales.length,
        pendientesEnvio: pendingShipment.length,
        totalBrutoCobrado,
        totalComisionesVendedor: totalComisiones,
        netoCobrado: balances.cobrado,
        saldoEnGarantia: balances.enGarantia,
      },
      sales: sales.map((s) => ({
        id: s.id,
        code: s.code,
        kind: s.kind,
        title: s.title,
        amount: s.amount,
        sellerFee: s.seller_fee,
        sellerNet: round2(Number(s.amount) - Number(s.seller_fee)),
        status: s.status,
        createdAt: s.created_at,
        updatedAt: s.updated_at,
      })),
    });
  });

  app.post('/api/reports/my-summary', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = req.user!;
      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error: 'El resumen automático requiere configurar GEMINI_API_KEY en Settings > Secrets.',
        });
        return;
      }

      const sales = db
        .prepare(
          `SELECT code, kind, title, amount, seller_fee, status, created_at
           FROM deals WHERE seller_id = ? ORDER BY created_at DESC LIMIT 20`
        )
        .all(user.id) as any[];
      const balances = computeUserBalances(user.id);

      const prompt = `Genera un resumen breve y claro para el vendedor ${user.name} sobre sus ventas y giros en GusGus (en soles S/, sin emojis).
Saldo En garantía: S/ ${balances.enGarantia.toFixed(2)}.
Saldo Cobrado: S/ ${balances.cobrado.toFixed(2)}.
Últimas ventas (${sales.length}): ${
        sales.length > 0
          ? sales
              .map(
                (s) =>
                  `${s.code} (${s.kind} "${s.title}", S/ ${Number(s.amount).toFixed(2)}, estado ${s.status})`
              )
              .join('; ')
          : 'Sin ventas registradas aún'
      }.
Incluye: 1) resumen numérico directo, 2) qué ventas requieren acción del vendedor (como subir foto de envío si está en pago_verificado), 3) recomendación breve para cobrar más rápido.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'Eres GUSS, el asistente oficial de GusGus para compradores y vendedores. Responde en español profesional, conciso y sin emojis.',
        },
      });

      res.json({ reportText: response.text || 'Resumen generado.' });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Error al generar resumen con GUSS.' });
    }
  });

  // BLOQUEO ESTRICTO DE NORT II PARA CUALQUIER USUARIO NO ADMINISTRADOR
  app.all('/api/nort/*', requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.status(403).json({ error: 'NORT II es exclusivo del administrador autorizado.' });
  });

  // ============================================================================
  // NORT II: ASISTENTE PRIVADO Y EXCLUSIVO DEL ADMINISTRADOR (yobanihuaman2004@gmail.com)
  // ============================================================================
  function buildSuspiciousActivitySnapshot() {
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const otpLockedUsers = db
      .prepare(
        `SELECT u.email, p.name, u.otp_attempts, u.otp_locked_until
         FROM users u JOIN profiles p ON p.id = u.id
         WHERE u.deleted_at IS NULL AND (u.otp_attempts >= 3 OR (u.otp_locked_until IS NOT NULL AND u.otp_locked_until > ?))`
      )
      .all(Date.now()) as any[];

    const excessiveCodeFailures = db
      .prepare(
        `SELECT u.email, p.name, COUNT(*) AS fail_count
         FROM code_attempts ca
         JOIN users u ON u.id = ca.user_id
         JOIN profiles p ON p.id = u.id
         WHERE ca.success = 0 AND ca.created_at > ?
         GROUP BY ca.user_id
         HAVING fail_count >= 3`
      )
      .all(oneDayAgo) as any[];

    const openDisputes = db
      .prepare(
        `SELECT id, code, title, amount, updated_at
         FROM deals WHERE status = 'en_disputa'
         ORDER BY updated_at DESC`
      )
      .all() as any[];

    const highValuePendingDeals = db
      .prepare(
        `SELECT d.code, d.title, d.amount, d.status, p.name AS seller_name, p.verified AS seller_verified
         FROM deals d
         LEFT JOIN profiles p ON p.id = d.seller_id
         WHERE d.amount >= 1500 AND d.status IN ('disponible', 'pendiente_pago', 'comprobante_enviado')
         ORDER BY d.amount DESC LIMIT 10`
      )
      .all() as any[];

    const highSeverityEvents = db
      .prepare(
        `SELECT id, tipo, severity, ip_masked, path, detail, blocked, created_at
         FROM security_events
         ORDER BY created_at DESC
         LIMIT 40`
      )
      .all() as any[];

    const alerts: Array<{
      id: string;
      level: 'alta' | 'media' | 'baja';
      title: string;
      detail: string;
      category: string;
    }> = [];

    for (const ev of highSeverityEvents.filter((e) => e.severity === 'alta').slice(0, 6)) {
      alerts.push({
        id: `ev-${ev.id}`,
        level: 'alta',
        category: ev.tipo,
        title: `Evento bloqueado: ${ev.tipo.replace(/_/g, ' ')}`,
        detail: `${ev.detail} (${ev.ip_masked} · ${ev.path})`,
      });
    }
    for (const u of otpLockedUsers) {
      alerts.push({
        id: `otp-${u.email}`,
        level: 'media',
        category: 'intentos_otp',
        title: `Intentos OTP anómalos: ${u.name}`,
        detail: `${u.email} acumula ${u.otp_attempts} intentos fallidos recientes.`,
      });
    }
    for (const cf of excessiveCodeFailures) {
      alerts.push({
        id: `code-${cf.email}`,
        level: 'media',
        category: 'busqueda_codigos',
        title: `Búsqueda sospechosa de códigos GG: ${cf.name}`,
        detail: `${cf.email} registró ${cf.fail_count} códigos incorrectos en las últimas 24h.`,
      });
    }
    for (const d of openDisputes) {
      alerts.push({
        id: `disp-${d.id}`,
        level: 'alta',
        category: 'reclamacion',
        title: `Reclamación / disputa activa: ${d.code}`,
        detail: `"${d.title}" por S/ ${Number(d.amount || 0).toFixed(2)} requiere resolución administrativa.`,
      });
    }
    for (const hv of highValuePendingDeals) {
      if (!hv.seller_verified) {
        alerts.push({
          id: `hv-${hv.code}`,
          level: 'baja',
          category: 'monto_alto',
          title: `Trato de monto alto sin verificación de identidad (${hv.code})`,
          detail: `"${hv.title}" por S/ ${Number(hv.amount || 0).toFixed(2)} (${hv.status}).`,
        });
      }
    }

    return {
      alerts,
      highSeverityEvents,
      otpLockedUsers,
      excessiveCodeFailures,
      openDisputes,
      highValuePendingDeals,
    };
  }

  app.get('/api/admin/nort/report', requireAdmin, (_req: AuthedRequest, res: Response) => {
    expireStaleDeals();
    const custodia = computeAdminCustody();
    const allDeals = db.prepare('SELECT * FROM deals ORDER BY created_at DESC').all() as any[];

    const completed = allDeals.filter((d) => d.status === 'completado');
    const pending = allDeals.filter((d) =>
      ['disponible', 'pendiente_pago', 'comprobante_enviado'].includes(d.status)
    );
    const inEscrow = allDeals.filter((d) =>
      ['pago_verificado', 'enviado', 'recibido', 'en_disputa'].includes(d.status)
    );
    const disputed = allDeals.filter((d) => d.status === 'en_disputa');
    const refunded = allDeals.filter((d) => d.status === 'devuelto');

    const totalUsers = (
      db.prepare('SELECT COUNT(*) AS c FROM users WHERE deleted_at IS NULL').get() as any
    ).c;
    const verifiedUsers = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM users u JOIN profiles p ON p.id = u.id
           WHERE u.deleted_at IS NULL AND p.verified = 1`
        )
        .get() as any
    ).c;
    const pendingDeletionRequests = (
      db
        .prepare(`SELECT COUNT(*) AS c FROM account_deletion_requests WHERE status = 'pendiente'`)
        .get() as any
    ).c;

    const volumenCompletado = round2(completed.reduce((a, d) => a + Number(d.amount || 0), 0));
    const volumenProductos = round2(
      completed.filter((d) => d.kind === 'producto').reduce((a, d) => a + Number(d.amount || 0), 0)
    );
    const volumenEntradas = round2(
      completed.filter((d) => d.kind === 'entrada').reduce((a, d) => a + Number(d.amount || 0), 0)
    );

    const recentGiros = db
      .prepare(
        `SELECT m.id, m.tipo, m.monto, m.operacion, m.created_at, d.code, d.title, p.name AS user_name
         FROM wallet_movements m
         JOIN deals d ON d.id = m.deal_id
         JOIN profiles p ON p.id = m.user_id
         ORDER BY m.created_at DESC
         LIMIT 40`
      )
      .all();

    const suspicious = buildSuspiciousActivitySnapshot();
    const blockedCount = (
      db.prepare('SELECT COUNT(*) AS c FROM security_events WHERE blocked = 1').get() as any
    ).c;

    const supabaseStatus = getSupabaseConfigStatus();
    const geminiConfigured = Boolean(getAiClient());
    const carrierIntegration = getCarrierIntegrationStatus();
    const paymentsGateway = getPaymentsGatewayStatus();
    const smtpConfigured = Boolean(
      process.env.SMTP_HOST?.trim() &&
        process.env.SMTP_USER?.trim() &&
        process.env.SMTP_PASS?.trim()
    );

    const recentAiAnalyses = db
      .prepare(
        `SELECT a.id, a.deal_id, a.analysis_type, a.verdict, a.motivo, a.raw_carrier,
                a.masked_tracking, a.shipment_state, a.created_at, d.code, d.title
         FROM deal_ai_analyses a
         JOIN deals d ON d.id = a.deal_id
         ORDER BY a.created_at DESC
         LIMIT 30`
      )
      .all() as any[];

    const unconfirmedShipments = allDeals
      .filter(
        (d) =>
          d.status === 'enviado' &&
          (!d.shipment_state ||
            ['documento_recibido', 'documento_analizado', 'envio_pendiente_confirmacion', 'seguimiento_no_disponible', 'incidencia'].includes(
              d.shipment_state
            ))
      )
      .slice(0, 20)
      .map((d) => ({
        id: d.id,
        code: d.code,
        title: d.title,
        carrier: d.shipping_carrier || 'No especificado',
        tracking: d.shipping_tracking || null,
        shipmentState: d.shipment_state || 'seguimiento_no_disponible',
        shipmentStateLabel: d.shipment_state
          ? SHIPMENT_STATE_LABELS[d.shipment_state as OfficialShipmentState] || d.shipment_state
          : 'Seguimiento no disponible',
        updatedAt: d.updated_at,
      }));

    const aiInconsistencies = recentAiAnalyses.filter((a) =>
      ['INCONSISTENCIA', 'REVISIÓN NECESARIA'].includes(a.verdict)
    );

    const disputesList = disputed.map((d) => ({
      id: d.id,
      code: d.code,
      title: d.title,
      amount: round2(Number(d.confirmed_deposit_amount ?? d.amount ?? 0)),
      updatedAt: d.updated_at,
    }));

    const adminSummaryText = [
      `INFORME ADMINISTRATIVO GUSGUS (${new Date().toLocaleString('es-PE')})`,
      `Administrador autorizado: ${ADMIN_EMAIL}`,
      `Usuarios activos: ${totalUsers} (${verifiedUsers} verificados)`,
      `Tratos totales: ${allDeals.length} | Pendientes: ${pending.length} | En custodia: ${inEscrow.length} | Completados: ${completed.length} | En disputa: ${disputed.length} | Devueltos: ${refunded.length}`,
      `Custodia: En garantia S/ ${custodia.enCustodia.toFixed(2)} | Comisiones ganadas S/ ${custodia.comisionesGanadas.toFixed(2)} | Total desembolsado S/ ${custodia.totalDesembolsado.toFixed(2)}`,
      `Revisiones IA: ${recentAiAnalyses.length} (${aiInconsistencies.length} con alerta/revisión) | Envíos sin confirmación oficial: ${unconfirmedShipments.length}`,
      `Alertas activas: ${suspicious.alerts.length} | Bloqueos ciberneticos: ${blockedCount} | Solicitudes de baja pendientes: ${pendingDeletionRequests}`,
    ].join('\n');

    res.json({
      financial: {
        ...custodia,
        totalTratos: allDeals.length,
        pendientesCount: pending.length,
        completadosCount: completed.length,
        enCustodiaCount: inEscrow.length,
        disputasCount: disputed.length,
        devueltosCount: refunded.length,
        totalUsers,
        verifiedUsers,
        pendingDeletionRequests,
        volumenCompletado,
        volumenProductos,
        volumenEntradas,
      },
      supabaseStatus,
      externalStatus: {
        supabaseConfigured: supabaseStatus.configured,
        geminiConfigured,
        smtpConfigured,
        carrierConfigured: carrierIntegration.configured,
        izipayEnabled: paymentsGateway.izipayEnabled,
        paymentsGatewayDetail: paymentsGateway.detail,
      },
      aiOverview: {
        totalAnalyses: recentAiAnalyses.length,
        inconsistenciesCount: aiInconsistencies.length,
        unconfirmedShipmentsCount: unconfirmedShipments.length,
        recentAnalyses: recentAiAnalyses,
        unconfirmedShipments,
      },
      disputesList,
      adminSummaryText,
      recentGiros,
      security: {
        blockedCount,
        totalEvents: suspicious.highSeverityEvents.length,
        alerts: suspicious.alerts,
        protectionsActive: [
          'Control exclusivo NORT II validado en backend para yobanihuaman2004@gmail.com',
          'Firewall anti-ráfagas DDoS y bloqueo de inyección XSS / SQLi',
          'Bloqueo tras 5 intentos fallidos de OTP o código GG-XXXXXXXX',
          'Protección contra escalamiento de privilegios y movimientos sin autorización',
          'Hash SHA-256 antifraude para entradas únicas',
          'Separación estricta entre análisis visual/OCR IA y estados financieros',
        ],
        events: suspicious.highSeverityEvents,
      },
    });
  });

  app.post('/api/admin/supabase/test', requireAdmin, async (_req: AuthedRequest, res: Response) => {
    const result = await testAndSyncSupabase();
    res.json(result);
  });

  app.get('/api/admin/nort/conversations', requireAdmin, (req: AuthedRequest, res: Response) => {
    const admin = req.user!;
    const rows = db
      .prepare(
        `SELECT c.id, c.title, c.created_at, c.updated_at,
                (SELECT COUNT(*) FROM nort_messages m WHERE m.conversation_id = c.id) AS message_count
         FROM nort_conversations c
         WHERE c.admin_user_id = ?
         ORDER BY c.updated_at DESC
         LIMIT 25`
      )
      .all(admin.id);
    res.json({ conversations: rows });
  });

  app.get('/api/admin/nort/conversations/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const admin = req.user!;
    const conv = db
      .prepare('SELECT id, title, created_at, updated_at FROM nort_conversations WHERE id = ? AND admin_user_id = ?')
      .get(req.params.id, admin.id);
    if (!conv) {
      res.status(404).json({ error: 'Conversación de NORT II no encontrada.' });
      return;
    }
    const messages = db
      .prepare(
        `SELECT id, role, content, alert_level, created_at
         FROM nort_messages
         WHERE conversation_id = ?
         ORDER BY created_at ASC`
      )
      .all(req.params.id);
    res.json({ conversation: conv, messages });
  });

  app.delete('/api/admin/nort/conversations/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const admin = req.user!;
    db.prepare('DELETE FROM nort_conversations WHERE id = ? AND admin_user_id = ?').run(
      req.params.id,
      admin.id
    );
    void deleteNortConversationFromSupabase(req.params.id);
    res.json({ ok: true });
  });

  app.post('/api/admin/nort/ask', requireAdmin, async (req: AuthedRequest, res: Response) => {
    try {
      const admin = req.user!;
      const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
      const requestedConvId =
        typeof req.body?.conversationId === 'string' ? req.body.conversationId.trim() : '';

      if (!question) {
        res.status(400).json({ error: 'Escribe una consulta para NORT II.' });
        return;
      }

      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error: 'NORT II requiere GEMINI_API_KEY configurado en Settings > Secrets.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      let conversationId = requestedConvId;
      let existingConv = conversationId
        ? (db
            .prepare('SELECT id FROM nort_conversations WHERE id = ? AND admin_user_id = ?')
            .get(conversationId, admin.id) as { id: string } | undefined)
        : undefined;

      if (!existingConv) {
        conversationId = crypto.randomUUID();
        db.prepare(
          `INSERT INTO nort_conversations (id, admin_user_id, title, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`
        ).run(conversationId, admin.id, question.slice(0, 64), nowIso, nowIso);
      }

      const priorMessages = db
        .prepare(
          `SELECT role, content FROM nort_messages
           WHERE conversation_id = ?
           ORDER BY created_at DESC LIMIT 12`
        )
        .all(conversationId)
        .reverse() as Array<{ role: 'admin' | 'assistant'; content: string }>;

      const custodia = computeAdminCustody();
      const dealStats = db
        .prepare(
          `SELECT status, COUNT(*) AS cnt, COALESCE(SUM(amount), 0) AS total
           FROM deals GROUP BY status`
        )
        .all() as any[];
      const usersSummary = db
        .prepare(
          `SELECT u.email, p.name, p.verified, p.identity_status, u.created_at
           FROM users u JOIN profiles p ON p.id = u.id
           WHERE u.deleted_at IS NULL
           ORDER BY p.created_at DESC LIMIT 20`
        )
        .all() as any[];
      const recentDisputes = db
        .prepare(
          `SELECT code, title, amount, updated_at FROM deals
           WHERE status = 'en_disputa' ORDER BY updated_at DESC LIMIT 10`
        )
        .all() as any[];
      const recentReports = db
        .prepare(
          `SELECT d.code, r.reason, r.created_at
           FROM deal_reports r JOIN deals d ON d.id = r.deal_id
           ORDER BY r.created_at DESC LIMIT 10`
        )
        .all() as any[];
      const suspicious = buildSuspiciousActivitySnapshot();
      const recentAiAlerts = db
        .prepare(
          `SELECT a.analysis_type, a.verdict, a.motivo, d.code, d.title
           FROM deal_ai_analyses a JOIN deals d ON d.id = a.deal_id
           ORDER BY a.created_at DESC LIMIT 12`
        )
        .all() as any[];
      const unconfirmedShipRows = db
        .prepare(
          `SELECT code, title, shipping_carrier, shipment_state FROM deals
           WHERE status = 'enviado' ORDER BY updated_at DESC LIMIT 10`
        )
        .all() as any[];

      const liveContext = `ESTADO EN TIEMPO REAL DE GUSGUS:
- Custodia: En custodia S/ ${custodia.enCustodia.toFixed(2)} | Comisiones ganadas S/ ${custodia.comisionesGanadas.toFixed(2)} | Total desembolsado S/ ${custodia.totalDesembolsado.toFixed(2)}.
- Tratos por estado: ${dealStats.map((s) => `${s.status}: ${s.cnt} (S/ ${Number(s.total).toFixed(2)})`).join(' | ') || 'ninguno'}.
- Usuarios registrados activos (${usersSummary.length} recientes): ${usersSummary.map((u) => `${u.name} (${u.email}, ${u.verified ? 'verificado' : u.identity_status})`).join('; ') || 'ninguno'}.
- Disputas abiertas (${recentDisputes.length}): ${recentDisputes.map((d) => `${d.code} "${d.title}" S/ ${Number(d.amount).toFixed(2)}`).join('; ') || '0'}.
- Reportes recientes (${recentReports.length}): ${recentReports.map((r) => `${r.code}: ${r.reason}`).join('; ') || '0'}.
- Revisiones IA recientes (producto y boletas OCR): ${recentAiAlerts.map((a) => `${a.code} [${a.analysis_type}] -> ${a.verdict}: ${a.motivo}`).join(' | ') || 'ninguna todavía'}.
- Envíos en curso / sin confirmar por transportista: ${unconfirmedShipRows.map((s) => `${s.code} (${s.shipping_carrier || 'N/D'} · ${s.shipment_state || 'seguimiento_no_disponible'})`).join('; ') || '0'}.
- Alertas y actividad sospechosa (${suspicious.alerts.length}): ${suspicious.alerts.map((a) => `[${a.level.toUpperCase()}] ${a.title}: ${a.detail}`).join(' | ') || '0 alertas'}.`;

      const contents = [
        ...priorMessages.map((m) => ({
          role: m.role === 'admin' ? 'user' : 'model',
          parts: [{ text: m.content }],
        })),
        {
          role: 'user',
          parts: [{ text: `${liveContext}\n\nConsulta privada del administrador: ${question}` }],
        },
      ];

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction: `Eres NORT II, el asistente administrativo privado y exclusivo del propietario de GusGus (${ADMIN_EMAIL}).
Responde en español ejecutivo, claro, directo y sin emojis.
Funciones clave que debes desempeñar con rigor:
- Consultar usuarios registrados, estadísticas generales, comisiones y movimientos.
- Supervisar tratos pendientes, completados y en disputa.
- Detectar actividades sospechosas, explicar reclamaciones/disputas y emitir recomendaciones de seguridad.
- Explicar el funcionamiento interno de GusGus: GusGus NO es un marketplace ni tienda; es un intermediario seguro del dinero donde comprador y vendedor se contactan por fuera, el dinero permanece en custodia con pruebas fotográficas obligatorias, la comisión se divide 50/50, los estados nunca se alteran sin autorización y ningún movimiento de dinero se ejecuta automáticamente sin confirmación del administrador.`,
        },
      });

      const replyText = response.text || 'Sin respuesta disponible.';
      const alertLevel = suspicious.alerts.some((a) => a.level === 'alta') ? 'alta' : 'normal';

      const adminMsgId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO nort_messages (id, conversation_id, role, content, alert_level, created_at)
         VALUES (?, ?, 'admin', ?, 'normal', ?)`
      ).run(adminMsgId, conversationId, question, nowIso);

      const replyIso = new Date(Date.now() + 1).toISOString();
      const assistantMsgId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO nort_messages (id, conversation_id, role, content, alert_level, created_at)
         VALUES (?, ?, 'assistant', ?, ?, ?)`
      ).run(assistantMsgId, conversationId, replyText, alertLevel, replyIso);

      db.prepare('UPDATE nort_conversations SET updated_at = ? WHERE id = ?').run(
        replyIso,
        conversationId
      );

      const convTitle = question.slice(0, 64);
      void syncNortMessageToSupabase({
        conversationId,
        adminLocalUserId: admin.id,
        title: convTitle,
        messageId: adminMsgId,
        role: 'admin',
        content: question,
        alertLevel: 'normal',
        createdAt: nowIso,
      }).then(() =>
        syncNortMessageToSupabase({
          conversationId,
          adminLocalUserId: admin.id,
          title: convTitle,
          messageId: assistantMsgId,
          role: 'assistant',
          content: replyText,
          alertLevel,
          createdAt: replyIso,
        })
      );

      const savedMessages = db
        .prepare(
          `SELECT id, role, content, alert_level, created_at
           FROM nort_messages WHERE conversation_id = ? ORDER BY created_at ASC`
        )
        .all(conversationId);

      res.json({
        conversationId,
        reply: replyText,
        messages: savedMessages,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Error al consultar a NORT II.' });
    }
  });
}
