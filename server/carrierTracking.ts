export type OfficialShipmentState =
  | 'documento_recibido'
  | 'documento_analizado'
  | 'envio_pendiente_confirmacion'
  | 'envio_confirmado_transportista'
  | 'en_transito'
  | 'entregado_transportista'
  | 'incidencia'
  | 'seguimiento_no_disponible';

export interface CarrierTrackingCheckResult {
  carrierName: string;
  trackingNumber: string | null;
  shipmentState: OfficialShipmentState;
  shipmentStateLabel: string;
  confirmedByCarrier: boolean;
  integrationConfigured: boolean;
  detail: string;
  checkedAt: string;
}

export const SHIPMENT_STATE_LABELS: Record<OfficialShipmentState, string> = {
  documento_recibido: 'Documento recibido',
  documento_analizado: 'Documento analizado',
  envio_pendiente_confirmacion: 'Envío pendiente de confirmación',
  envio_confirmado_transportista: 'Envío confirmado por transportista',
  en_transito: 'En tránsito',
  entregado_transportista: 'Entregado según transportista',
  incidencia: 'Incidencia',
  seguimiento_no_disponible: 'Seguimiento no disponible',
};

export function getCarrierIntegrationStatus(): {
  configured: boolean;
  providers: Array<{ id: string; name: string; configured: boolean }>;
} {
  const olvaConfigured = Boolean(
    process.env.CARRIER_OLVA_API_URL?.trim() && process.env.CARRIER_OLVA_API_KEY?.trim()
  );
  const shalomConfigured = Boolean(
    process.env.CARRIER_SHALOM_API_URL?.trim() && process.env.CARRIER_SHALOM_API_KEY?.trim()
  );
  const genericConfigured = Boolean(
    process.env.CARRIER_GENERIC_TRACKING_URL?.trim() &&
      process.env.CARRIER_GENERIC_TRACKING_KEY?.trim()
  );

  return {
    configured: olvaConfigured || shalomConfigured || genericConfigured,
    providers: [
      { id: 'olva', name: 'Olva Courier', configured: olvaConfigured },
      { id: 'shalom', name: 'Shalom', configured: shalomConfigured },
      { id: 'generic', name: 'Transportista configurable', configured: genericConfigured },
    ],
  };
}

/**
 * Consulta la API oficial del transportista SOLO cuando existen credenciales y endpoints configurados.
 * Nunca fabrica ni simula una confirmación de envío.
 */
export async function checkOfficialCarrierTracking(params: {
  carrierName?: string | null;
  trackingNumber?: string | null;
  hasOcrAnalysis?: boolean;
}): Promise<CarrierTrackingCheckResult> {
  const checkedAt = new Date().toISOString();
  const carrier = (params.carrierName || '').trim() || 'No especificado';
  const tracking = (params.trackingNumber || '').trim() || null;

  if (!tracking) {
    const fallbackState: OfficialShipmentState = params.hasOcrAnalysis
      ? 'documento_analizado'
      : 'seguimiento_no_disponible';
    return {
      carrierName: carrier,
      trackingNumber: null,
      shipmentState: fallbackState,
      shipmentStateLabel: SHIPMENT_STATE_LABELS[fallbackState],
      confirmedByCarrier: false,
      integrationConfigured: getCarrierIntegrationStatus().configured,
      detail: params.hasOcrAnalysis
        ? 'Se analizó el documento visualmente, pero no hay código de seguimiento para consultar al transportista.'
        : 'No se proporcionó código de seguimiento oficial.',
      checkedAt,
    };
  }

  const normalizedCarrier = carrier.toLowerCase();
  let endpointUrl = '';
  let apiKey = '';

  if (normalizedCarrier.includes('olva') && process.env.CARRIER_OLVA_API_URL?.trim()) {
    endpointUrl = process.env.CARRIER_OLVA_API_URL.trim();
    apiKey = (process.env.CARRIER_OLVA_API_KEY || '').trim();
  } else if (normalizedCarrier.includes('shalom') && process.env.CARRIER_SHALOM_API_URL?.trim()) {
    endpointUrl = process.env.CARRIER_SHALOM_API_URL.trim();
    apiKey = (process.env.CARRIER_SHALOM_API_KEY || '').trim();
  } else if (process.env.CARRIER_GENERIC_TRACKING_URL?.trim()) {
    endpointUrl = process.env.CARRIER_GENERIC_TRACKING_URL.trim();
    apiKey = (process.env.CARRIER_GENERIC_TRACKING_KEY || '').trim();
  }

  if (!endpointUrl || !apiKey) {
    return {
      carrierName: carrier,
      trackingNumber: tracking,
      shipmentState: 'seguimiento_no_disponible',
      shipmentStateLabel: SHIPMENT_STATE_LABELS.seguimiento_no_disponible,
      confirmedByCarrier: false,
      integrationConfigured: false,
      detail:
        'Solo se realizó revisión visual/documental. La integración oficial con la API del transportista no está configurada en este entorno.',
      checkedAt,
    };
  }

  try {
    const url = new URL(endpointUrl);
    url.searchParams.set('tracking', tracking);
    url.searchParams.set('carrier', carrier);

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      return {
        carrierName: carrier,
        trackingNumber: tracking,
        shipmentState: 'envio_pendiente_confirmacion',
        shipmentStateLabel: SHIPMENT_STATE_LABELS.envio_pendiente_confirmacion,
        confirmedByCarrier: false,
        integrationConfigured: true,
        detail: `La consulta oficial al transportista respondió con estado ${response.status}. Envío pendiente de confirmación.`,
        checkedAt,
      };
    }

    const payload = (await response.json().catch(() => ({}))) as any;
    const rawStatus = String(payload?.status || '').toLowerCase();

    let state: OfficialShipmentState = 'envio_pendiente_confirmacion';
    let confirmed = false;
    if (rawStatus.includes('entreg') || rawStatus.includes('deliver')) {
      state = 'entregado_transportista';
      confirmed = true;
    } else if (rawStatus.includes('transit') || rawStatus.includes('ruta')) {
      state = 'en_transito';
      confirmed = true;
    } else if (rawStatus.includes('confirm') || rawStatus.includes('admit') || rawStatus.includes('registr')) {
      state = 'envio_confirmado_transportista';
      confirmed = true;
    } else if (rawStatus.includes('incid') || rawStatus.includes('cancel') || rawStatus.includes('devol')) {
      state = 'incidencia';
      confirmed = false;
    }

    return {
      carrierName: carrier,
      trackingNumber: tracking,
      shipmentState: state,
      shipmentStateLabel: SHIPMENT_STATE_LABELS[state],
      confirmedByCarrier: confirmed,
      integrationConfigured: true,
      detail:
        typeof payload?.detail === 'string' && payload.detail.trim()
          ? payload.detail.trim()
          : `Estado reportado por API oficial: ${SHIPMENT_STATE_LABELS[state]}.`,
      checkedAt,
    };
  } catch (err: any) {
    return {
      carrierName: carrier,
      trackingNumber: tracking,
      shipmentState: 'envio_pendiente_confirmacion',
      shipmentStateLabel: SHIPMENT_STATE_LABELS.envio_pendiente_confirmacion,
      confirmedByCarrier: false,
      integrationConfigured: true,
      detail: `No se pudo conectar con la API del transportista (${err?.message || 'timeout'}).`,
      checkedAt,
    };
  }
}

export function getPaymentsGatewayStatus(): {
  izipayEnabled: boolean;
  provider: string;
  mode: 'live_ready' | 'disabled_pending_credentials';
  detail: string;
} {
  const merchant = process.env.IZIPAY_MERCHANT_CODE?.trim();
  const publicKey = process.env.IZIPAY_PUBLIC_KEY?.trim();
  const apiKey = process.env.IZIPAY_API_KEY?.trim();

  if (merchant && publicKey && apiKey) {
    return {
      izipayEnabled: true,
      provider: 'Izipay / EasyPay',
      mode: 'live_ready',
      detail: 'Credenciales de Izipay configuradas en el servidor.',
    };
  }

  return {
    izipayEnabled: false,
    provider: 'Izipay / EasyPay',
    mode: 'disabled_pending_credentials',
    detail:
      'Los pagos reales con pasarela Izipay/EasyPay están deshabilitados hasta configurar credenciales oficiales y autorización operativa. Opera mediante depósito manual verificado por el administrador.',
  };
}
