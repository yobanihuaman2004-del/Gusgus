import { GoogleGenAI, Type } from '@google/genai';
import fs from 'node:fs';
import { resolveSafeStoragePath } from './security.ts';
import { ensureLocalStorageFile } from './supabaseSync.ts';

export type AiVerdict =
  | 'COINCIDENCIA'
  | 'REVISIÓN NECESARIA'
  | 'INCONSISTENCIA'
  | 'PRUEBAS INSUFICIENTES';

export interface ProductVisualAnalysisResult {
  configured: true;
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

export interface ShippingOcrAnalysisResult {
  configured: true;
  verdict: AiVerdict;
  motivo: string;
  carrierName: string;
  trackingNumberRaw: string | null;
  trackingNumberMasked: string | null;
  documentDate: string | null;
  recipientMasked: string | null;
  recipientRaw: string | null;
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

export interface AiNotConfiguredResult {
  configured: false;
  errorCode: 'AI_NOT_CONFIGURED';
  error: string;
}

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getMimeFromPath(storagePath: string): string {
  const lower = storagePath.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

async function loadImageParts(storagePaths: string[]): Promise<
  Array<{
    storagePath: string;
    mimeType: string;
    dataBase64: string;
  }>
> {
  const parts: Array<{ storagePath: string; mimeType: string; dataBase64: string }> = [];
  for (const sp of storagePaths.slice(0, 5)) {
    const resolved = resolveSafeStoragePath(sp);
    if (!resolved) continue;
    const availablePath = fs.existsSync(resolved.fullPath)
      ? resolved.fullPath
      : await ensureLocalStorageFile(sp);
    if (!availablePath || !fs.existsSync(availablePath)) continue;
    const mimeType = getMimeFromPath(sp);
    if (availablePath.toLowerCase().endsWith('.pdf')) continue;
    try {
      const buf = fs.readFileSync(availablePath);
      if (buf.length > 0 && buf.length <= 8 * 1024 * 1024) {
        parts.push({
          storagePath: sp,
          mimeType,
          dataBase64: buf.toString('base64'),
        });
      }
    } catch {
      // Omitir archivo ilegible sin abortar el resto
    }
  }
  return parts;
}

export function maskTrackingNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const clean = raw.trim();
  if (!clean) return null;
  if (clean.length <= 4) return '***' + clean.slice(-1);
  if (clean.length <= 7) return `${clean.slice(0, 2)}***${clean.slice(-2)}`;
  return `${clean.slice(0, 3)}***${clean.slice(-3)}`;
}

export function maskSensitivePiiText(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let text = raw.trim();
  if (!text) return null;
  // Ocultar teléfonos (7-12 dígitos), DNIs (8 dígitos) y RUC (11 dígitos)
  text = text.replace(/\b(\d{2})\d{4,7}(\d{2})\b/g, '$1****$2');
  // Ocultar correos si aparecieran en una boleta
  text = text.replace(/([a-zA-Z0-9._%+-]{2})[a-zA-Z0-9._%+-]*(@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, '$1***$2');
  // Ocultar numeración exacta de dirección (ej. Av. Pardo 1245 Dpto 402 -> Av. Pardo *** Dpto ***)
  text = text.replace(/\b(n[°º.]?\s*|mz\.?\s*|lt\.?\s*|dpto\.?\s*|int\.?\s*|av\.?\s+[^\d,]{2,25}\s+)\d{2,5}[a-zA-Z]?\b/gi, '$1***');
  return text;
}

const VALID_VERDICTS: AiVerdict[] = [
  'COINCIDENCIA',
  'REVISIÓN NECESARIA',
  'INCONSISTENCIA',
  'PRUEBAS INSUFICIENTES',
];

function normalizeVerdict(raw: unknown): AiVerdict {
  const upper = String(raw || '')
    .trim()
    .toUpperCase();
  if (upper.includes('INCONSISTENCIA')) return 'INCONSISTENCIA';
  if (upper.includes('INSUFICIENTE')) return 'PRUEBAS INSUFICIENTES';
  if (upper.includes('REVIS')) return 'REVISIÓN NECESARIA';
  if (upper === 'COINCIDENCIA') return 'COINCIDENCIA';
  return VALID_VERDICTS.includes(upper as AiVerdict)
    ? (upper as AiVerdict)
    : 'REVISIÓN NECESARIA';
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean)
    .slice(0, 8);
}

export async function analyzeDealProductWithGemini(
  deal: {
    code: string;
    kind: string;
    title: string;
    description: string;
    price: number;
    event_name?: string | null;
    venue?: string | null;
    sector?: string | null;
  },
  photoPaths: string[]
): Promise<ProductVisualAnalysisResult | AiNotConfiguredResult> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      configured: false,
      errorCode: 'AI_NOT_CONFIGURED',
      error:
        'La revisión visual inteligente requiere configurar GEMINI_API_KEY en Settings > Secrets del entorno.',
    };
  }

  const imageParts = await loadImageParts(photoPaths);
  if (imageParts.length === 0) {
    return {
      configured: true,
      verdict: 'PRUEBAS INSUFICIENTES',
      motivo: 'No se encontraron imágenes legibles del producto para analizar visualmente.',
      detectedProduct: 'No visible / sin fotografías válidas',
      matchesDescription: false,
      consistentAcrossPhotos: false,
      colorModelFeatureDiffs: [],
      visibleDamages: [],
      qualityIssues: ['No existen imágenes disponibles para inspección.'],
      missingAngles: ['Se requiere subir fotografías nítidas del producto o artículo acordado.'],
      manipulationOrStockSigns: [],
      needsMorePhotos: true,
      pruebasAnalizadas: [],
      informacionPendiente: ['Subir al menos 2 fotografías reales y nítidas desde distintos ángulos.'],
      observaciones: ['Sin fotografías cargadas no es posible comparar el producto con la descripción.'],
      recomendaciones: ['Solicitar al vendedor subir fotos reales del artículo antes de depositar.'],
      limitationsNote:
        'La revisión visual de imágenes no garantiza autenticidad, propiedad ni funcionamiento interno del producto.',
      analyzedAt: new Date().toISOString(),
    };
  }

  const promptText = `Eres el módulo de revisión visual documental de GusGus (intermediario seguro del dinero en Perú, moneda S/).
Analiza EXCLUSIVAMENTE lo que es observable en las ${imageParts.length} fotografía(s) adjunta(s) frente a los datos declarados del trato:
- Código: ${deal.code}
- Tipo de trato: ${deal.kind}
- Título declarado: ${deal.title}
- Descripción declarada: ${deal.description}
- Precio declarado: S/ ${Number(deal.price || 0).toFixed(2)}
${deal.kind === 'entrada' ? `- Evento: ${deal.event_name || 'N/D'} | Lugar: ${deal.venue || 'N/D'} | Sector: ${deal.sector || 'N/D'}` : ''}

Instrucciones estrictas de honestidad y seguridad:
1. Describe con precisión qué producto o comprobante se observa realmente en las fotos.
2. Verifica si coincide con el título y la descripción.
3. Si hay más de 1 foto, evalúa si todas corresponden al mismo objeto (color, modelo, versión, marcas, detalles).
4. Detecta golpes, rayones, grietas, sellos rotos o daños visibles.
5. Señala si las fotos están borrosas, oscuras, recortadas, o si faltan ángulos clave (ej. parte trasera, número de serie visible sin datos sensibles, accesorios incluidos, o pantalla encendida si aplica).
6. Señala señales visuales de posible foto de catálogo/stock de internet, captura de pantalla re-fotografiada o posible edición/manipulación evidente.
7. NUNCA afirmes que el producto es 100% original/auténtico ni que el vendedor es el dueño legítimo basándote solo en fotos.
8. NUNCA acuses de estafa ni apruebes pagos o liberaciones de dinero; solo emite observaciones técnicas y solicita más fotos si faltan pruebas.
9. Clasifica exactamente el verdict en UNO de estos 4 valores:
   - "COINCIDENCIA"
   - "REVISIÓN NECESARIA"
   - "INCONSISTENCIA"
   - "PRUEBAS INSUFICIENTES"
Responde en español claro, sin emojis.`;

  const contents = [
    {
      role: 'user',
      parts: [
        ...imageParts.map((p) => ({
          inlineData: {
            mimeType: p.mimeType,
            data: p.dataBase64,
          },
        })),
        { text: promptText },
      ],
    },
  ];

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          verdict: {
            type: Type.STRING,
            description:
              'Debe ser exactamente uno de: COINCIDENCIA, REVISIÓN NECESARIA, INCONSISTENCIA, PRUEBAS INSUFICIENTES',
          },
          motivo: { type: Type.STRING },
          detectedProduct: { type: Type.STRING },
          matchesDescription: { type: Type.BOOLEAN },
          consistentAcrossPhotos: { type: Type.BOOLEAN },
          colorModelFeatureDiffs: { type: Type.ARRAY, items: { type: Type.STRING } },
          visibleDamages: { type: Type.ARRAY, items: { type: Type.STRING } },
          qualityIssues: { type: Type.ARRAY, items: { type: Type.STRING } },
          missingAngles: { type: Type.ARRAY, items: { type: Type.STRING } },
          manipulationOrStockSigns: { type: Type.ARRAY, items: { type: Type.STRING } },
          needsMorePhotos: { type: Type.BOOLEAN },
          pruebasAnalizadas: { type: Type.ARRAY, items: { type: Type.STRING } },
          informacionPendiente: { type: Type.ARRAY, items: { type: Type.STRING } },
          observaciones: { type: Type.ARRAY, items: { type: Type.STRING } },
          recomendaciones: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'verdict',
          'motivo',
          'detectedProduct',
          'matchesDescription',
          'consistentAcrossPhotos',
          'needsMorePhotos',
          'observaciones',
          'recomendaciones',
        ],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}');
  return {
    configured: true,
    verdict: normalizeVerdict(parsed.verdict),
    motivo:
      typeof parsed.motivo === 'string' && parsed.motivo.trim()
        ? parsed.motivo.trim()
        : 'Revisión visual completada.',
    detectedProduct:
      typeof parsed.detectedProduct === 'string' && parsed.detectedProduct.trim()
        ? parsed.detectedProduct.trim()
        : 'Artículo observado en las fotografías',
    matchesDescription: Boolean(parsed.matchesDescription),
    consistentAcrossPhotos:
      imageParts.length <= 1 ? true : Boolean(parsed.consistentAcrossPhotos),
    colorModelFeatureDiffs: asStringArray(parsed.colorModelFeatureDiffs),
    visibleDamages: asStringArray(parsed.visibleDamages),
    qualityIssues: asStringArray(parsed.qualityIssues),
    missingAngles: asStringArray(parsed.missingAngles),
    manipulationOrStockSigns: asStringArray(parsed.manipulationOrStockSigns),
    needsMorePhotos: Boolean(parsed.needsMorePhotos),
    pruebasAnalizadas:
      asStringArray(parsed.pruebasAnalizadas).length > 0
        ? asStringArray(parsed.pruebasAnalizadas)
        : [`${imageParts.length} fotografía(s) del trato analizada(s)`],
    informacionPendiente: asStringArray(parsed.informacionPendiente),
    observaciones: asStringArray(parsed.observaciones),
    recomendaciones: asStringArray(parsed.recomendaciones),
    limitationsNote:
      'La inspección visual con IA orienta sobre coherencia y calidad fotográfica, pero no garantiza autenticidad, funcionamiento interno ni titularidad.',
    analyzedAt: new Date().toISOString(),
  };
}

export async function analyzeShippingProofWithGemini(
  deal: {
    code: string;
    kind: string;
    title: string;
    description: string;
    buyerName?: string | null;
    sellerName?: string | null;
  },
  proofStoragePath: string,
  submittedTracking?: string | null,
  submittedNote?: string | null
): Promise<ShippingOcrAnalysisResult | AiNotConfiguredResult> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      configured: false,
      errorCode: 'AI_NOT_CONFIGURED',
      error:
        'La lectura OCR de boletas de envío requiere configurar GEMINI_API_KEY en Settings > Secrets.',
    };
  }

  const imageParts = await loadImageParts([proofStoragePath]);
  if (imageParts.length === 0) {
    return {
      configured: true,
      verdict: 'PRUEBAS INSUFICIENTES',
      motivo: 'La imagen del comprobante de envío no es legible o no pudo cargarse.',
      carrierName: 'No identificado',
      trackingNumberRaw: submittedTracking || null,
      trackingNumberMasked: maskTrackingNumber(submittedTracking || null),
      documentDate: null,
      recipientMasked: null,
      recipientRaw: null,
      visibleShipmentInfo: [],
      matchesDeal: false,
      contradictions: ['Archivo de comprobante ilegible o ausente.'],
      qualityOrIncompleteIssues: ['No se pudo leer la imagen para extracción OCR.'],
      alterationSigns: [],
      pruebasAnalizadas: [],
      informacionPendiente: ['Subir una foto nítida y completa de la boleta o guía de envío.'],
      observaciones: ['Sin imagen legible no es posible extraer datos de seguimiento.'],
      recomendaciones: ['Solicitar una fotografía enfocada y sin recortes de la guía de envío.'],
      limitationsNote:
        'El análisis OCR lee únicamente el documento mostrado; no confirma por sí solo que el paquete haya sido entregado ni que exista en la base del transportista.',
      analyzedAt: new Date().toISOString(),
    };
  }

  const promptText = `Eres el analizador OCR documental de envíos de GusGus (Perú).
Lee cuidadosamente la imagen del comprobante, guía, boleta o captura de envío adjunta y compárala con los datos del trato:
- Código del trato: ${deal.code}
- Tipo: ${deal.kind}
- Producto / Trato: ${deal.title} (${deal.description})
- Nombre esperado del comprador (referencial): ${deal.buyerName || 'No visible'}
- Tracking digitado por el vendedor: ${submittedTracking || 'No proporcionado'}
- Nota del vendedor: ${submittedNote || 'Ninguna'}

Instrucciones estrictas:
1. Extrae mediante OCR: empresa de envío o courier (ej. Olva Courier, Shalom, Serpost, Rappi, entrega presencial u otra), código/número de seguimiento si aparece, fecha visible del documento, nombre o referencia del destinatario si aparece, y detalles del envío observables.
2. Verifica si la boleta/guía coincide con el trato y con el código de seguimiento digitado por el vendedor.
3. Detecta errores, contradicciones (ej. fecha muy antigua, tracking distinto, otro producto/ciudad contradictoria), partes recortadas/borrosas o señales visuales de edición/manipulación.
4. No inventes datos que no se lean claramente en la imagen; si un dato no se lee, devuelve null o indícalo como no visible.
5. Clasifica el verdict en UNO de: "COINCIDENCIA", "REVISIÓN NECESARIA", "INCONSISTENCIA", "PRUEBAS INSUFICIENTES".
6. NUNCA confirmes automáticamente recepción ni apruebes desembolsos.
Responde en español claro y sin emojis.`;

  const contents = [
    {
      role: 'user',
      parts: [
        {
          inlineData: {
            mimeType: imageParts[0].mimeType,
            data: imageParts[0].dataBase64,
          },
        },
        { text: promptText },
      ],
    },
  ];

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          verdict: { type: Type.STRING },
          motivo: { type: Type.STRING },
          carrierName: { type: Type.STRING },
          trackingNumberRaw: { type: Type.STRING, nullable: true },
          documentDate: { type: Type.STRING, nullable: true },
          recipientRaw: { type: Type.STRING, nullable: true },
          visibleShipmentInfo: { type: Type.ARRAY, items: { type: Type.STRING } },
          matchesDeal: { type: Type.BOOLEAN },
          contradictions: { type: Type.ARRAY, items: { type: Type.STRING } },
          qualityOrIncompleteIssues: { type: Type.ARRAY, items: { type: Type.STRING } },
          alterationSigns: { type: Type.ARRAY, items: { type: Type.STRING } },
          pruebasAnalizadas: { type: Type.ARRAY, items: { type: Type.STRING } },
          informacionPendiente: { type: Type.ARRAY, items: { type: Type.STRING } },
          observaciones: { type: Type.ARRAY, items: { type: Type.STRING } },
          recomendaciones: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'verdict',
          'motivo',
          'carrierName',
          'matchesDeal',
          'observaciones',
          'recomendaciones',
        ],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}');
  const rawTracking =
    typeof parsed.trackingNumberRaw === 'string' && parsed.trackingNumberRaw.trim()
      ? parsed.trackingNumberRaw.trim()
      : submittedTracking?.trim() || null;
  const rawRecipient =
    typeof parsed.recipientRaw === 'string' && parsed.recipientRaw.trim()
      ? parsed.recipientRaw.trim()
      : null;

  return {
    configured: true,
    verdict: normalizeVerdict(parsed.verdict),
    motivo:
      typeof parsed.motivo === 'string' && parsed.motivo.trim()
        ? parsed.motivo.trim()
        : 'Documento de envío analizado mediante OCR.',
    carrierName:
      typeof parsed.carrierName === 'string' && parsed.carrierName.trim()
        ? parsed.carrierName.trim()
        : 'No identificado en la imagen',
    trackingNumberRaw: rawTracking,
    trackingNumberMasked: maskTrackingNumber(rawTracking),
    documentDate:
      typeof parsed.documentDate === 'string' && parsed.documentDate.trim()
        ? parsed.documentDate.trim()
        : null,
    recipientRaw: rawRecipient,
    recipientMasked: maskSensitivePiiText(rawRecipient),
    visibleShipmentInfo: asStringArray(parsed.visibleShipmentInfo).map(
      (s) => maskSensitivePiiText(s) || s
    ),
    matchesDeal: Boolean(parsed.matchesDeal),
    contradictions: asStringArray(parsed.contradictions),
    qualityOrIncompleteIssues: asStringArray(parsed.qualityOrIncompleteIssues),
    alterationSigns: asStringArray(parsed.alterationSigns),
    pruebasAnalizadas:
      asStringArray(parsed.pruebasAnalizadas).length > 0
        ? asStringArray(parsed.pruebasAnalizadas)
        : ['Comprobante/boleta de envío subida por el vendedor'],
    informacionPendiente: asStringArray(parsed.informacionPendiente),
    observaciones: asStringArray(parsed.observaciones),
    recomendaciones: asStringArray(parsed.recomendaciones),
    limitationsNote:
      'El análisis OCR revisa la información visible del comprobante; la confirmación oficial del traslado depende de la API del transportista o de la recepción con fotos del comprador.',
    analyzedAt: new Date().toISOString(),
  };
}
