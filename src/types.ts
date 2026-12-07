export type DealKind = 'producto' | 'entrada';

export type DealStatus =
  | 'disponible'
  | 'pendiente_pago'
  | 'comprobante_enviado'
  | 'pago_verificado'
  | 'enviado'
  | 'recibido'
  | 'en_disputa'
  | 'completado'
  | 'devuelto'
  | 'cancelado'
  | 'expirado';

export type AiVerdict =
  | 'COINCIDENCIA'
  | 'REVISIÓN NECESARIA'
  | 'INCONSISTENCIA'
  | 'PRUEBAS INSUFICIENTES';

export type ShipmentState =
  | 'documento_recibido'
  | 'documento_analizado'
  | 'envio_pendiente_confirmacion'
  | 'envio_confirmado_transportista'
  | 'en_transito'
  | 'entregado_transportista'
  | 'incidencia'
  | 'seguimiento_no_disponible';

export interface ProductVisualAnalysis {
  id?: string;
  verdict: AiVerdict;
  motivo: string;
  detectedProduct: string;
  matchesDescription: boolean;
  consistentAcrossPhotos: boolean;
  colorModelFeatureDiffs: string[];
  visibleDamages: string[];
  qualityIssues: string[];
  missingAngles: string[];
  manipulationOrStockSigns: string[];
  needsMorePhotos: boolean;
  pruebasAnalizadas: string[];
  informacionPendiente: string[];
  observaciones: string[];
  recomendaciones: string[];
  limitationsNote: string;
  analyzedAt: string;
}

export interface ShippingOcrAdminDetail {
  verdict: AiVerdict;
  motivo: string;
  carrierName: string | null;
  trackingNumber: string | null;
  trackingNumberMasked: string | null;
  documentDate: string | null;
  recipientDetected: string | null;
  recipientMasked: string | null;
  visibleShipmentInfo: string[];
  matchesDeal: boolean;
  contradictions: string[];
  qualityOrIncompleteIssues: string[];
  alterationSigns: string[];
  pruebasAnalizadas: string[];
  informacionPendiente: string[];
  observaciones: string[];
  recomendaciones: string[];
  limitationsNote: string;
  analyzedAt: string;
}

export interface ShippingOcrAnalysis {
  id?: string;
  verdict: AiVerdict;
  motivo: string;
  carrierName: string | null;
  trackingNumberMasked: string | null;
  documentDate: string | null;
  recipientMasked: string | null;
  visibleShipmentInfo: string[];
  matchesDeal: boolean;
  contradictions: string[];
  qualityOrIncompleteIssues: string[];
  alterationSigns: string[];
  pruebasAnalizadas: string[];
  informacionPendiente: string[];
  observaciones: string[];
  recomendaciones: string[];
  limitationsNote: string;
  analyzedAt: string;
  adminDetail?: ShippingOcrAdminDetail;
}

export interface DealVerificationSummary {
  receivedProofs: string[];
  pendingProofs: string[];
  matches: string[];
  inconsistencies: string[];
  observations: string[];
}

export interface GussMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  created_at?: string;
}

export interface UserProfile {
  id: string;
  email: string;
  emailVerified: boolean;
  isAdmin: boolean;
  name: string;
  phone: string;
  avatarUrl: string | null;
  verified: boolean;
  identityStatus: 'no_verificado' | 'pendiente' | 'verificado' | 'rechazado';
}

export interface UserBalances {
  enGarantia: number;
  cobrado: number;
}

export interface AdminCustody {
  enCustodia: number;
  comisionesGanadas: number;
  totalDesembolsado: number;
}

export interface AdminDigitalQr {
  id: string;
  bankName: string;
  accountLabel: string;
  holderName: string;
  qrUrl: string;
  createdAt: string;
}

export interface UserPayoutAccount {
  id: string;
  accountType: 'banco' | 'billetera_digital';
  institution: string;
  accountNumber: string;
  holderName: string;
  qrUrl: string | null;
  createdAt: string;
}

export interface AppSettings {
  banco: string;
  titular: string;
  cci: string;
  qrUrl: string | null;
  digitalQrs?: AdminDigitalQr[];
  commissionRate: number;
  updatedAt: string;
}

export interface DealEvent {
  id: string;
  tipo: string;
  nota: string | null;
  actorName: string;
  isSystemAdmin: boolean;
  photoUrls: string[];
  createdAt: string;
}

export interface TicketInfo {
  eventName: string;
  eventType: 'concierto' | 'evento' | 'deportivo';
  eventDate: string;
  venue: string;
  sector: string;
  quantity: number;
  originalPrice: number;
  locked: boolean;
  ticketFileUrl?: string | null;
}

export interface DealParty {
  id: string;
  displayName: string;
  verified: boolean;
  avatarUrl: string | null;
}

export interface Deal {
  id: string;
  code: string;
  kind: DealKind;
  creatorRole?: 'vendedor' | 'comprador';
  role: 'vendedor' | 'comprador' | 'admin';
  title: string;
  description: string;
  price: number;
  amount: number;
  commission: number;
  buyerFee: number;
  sellerFee: number;
  buyerTotal: number;
  sellerNet: number;
  confirmedDepositAmount: number | null;
  confirmedSellerNet: number | null;
  commissionRate: number;
  status: DealStatus;
  photos: string[];
  shippingProofUrl: string | null;
  shippingTracking: string | null;
  shippingTrackingMasked?: string | null;
  shippingCarrier?: string | null;
  shipmentState?: ShipmentState | null;
  shipmentStateLabel?: string | null;
  carrierStatusDetail?: string | null;
  carrierCheckedAt?: string | null;
  receivedPhotos: string[];
  paymentProofUrl: string | null;
  referenceCode: string;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  seller: DealParty | null;
  buyer: DealParty | null;
  sellerPayoutAccounts?: UserPayoutAccount[];
  buyerPayoutAccounts?: UserPayoutAccount[];
  ticket: TicketInfo | null;
  productAnalysis?: ProductVisualAnalysis | null;
  shippingAnalysis?: ShippingOcrAnalysis | null;
  verificationSummary?: DealVerificationSummary;
  events: DealEvent[];
}

export interface DealSummaryLookup {
  id: string;
  code: string;
  kind: DealKind;
  creatorRole: 'vendedor' | 'comprador';
  expectedAcceptorRole: 'comprador' | 'vendedor';
  title: string;
  description: string;
  price: number;
  amount: number;
  commission: number;
  buyerFee: number;
  sellerFee: number;
  buyerTotal: number;
  sellerNet: number;
  commissionRate: number;
  photos: string[];
  expiresAt: string;
  creatorDisplay: string;
  creatorVerified: boolean;
  creatorAvatarUrl: string | null;
  sellerDisplay: string;
  sellerVerified: boolean;
  sellerAvatarUrl: string | null;
  productAnalysis?: ProductVisualAnalysis | null;
  ticket: TicketInfo | null;
}

export interface WalletMovement {
  id: string;
  deal_id: string;
  tipo: 'garantia_comprador' | 'garantia_vendedor' | 'cobrado_vendedor' | 'comision' | 'devolucion';
  monto: number;
  operacion: string | null;
  created_at: string;
  code: string;
  title: string;
}

export interface AdminUserRow {
  id: string;
  email: string;
  emailVerified: boolean;
  name: string;
  phone: string;
  avatarUrl: string | null;
  verified: boolean;
  identityStatus: string;
  identityDocUrl: string | null;
  payoutAccounts?: UserPayoutAccount[];
  balances: UserBalances;
  createdAt: string;
  lastLoginAt?: string | null;
  supabaseSynced?: boolean;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  kind: 'trato' | 'seguridad' | 'cuenta';
  dealId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NortConversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count?: number;
}

export interface NortMessage {
  id: string;
  role: 'admin' | 'assistant';
  content: string;
  alert_level?: string;
  created_at: string;
}

export type AppScreen =
  | 'home'
  | 'deals'
  | 'create-deal'
  | 'code-lookup'
  | 'deal-detail'
  | 'payment'
  | 'movements'
  | 'guss-chat'
  | 'notifications'
  | 'profile'
  | 'admin';
