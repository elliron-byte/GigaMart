import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const resolvedDirname = (() => {
  try {
    if (typeof __dirname === 'string' && __dirname) return __dirname;
    if (typeof import.meta !== 'undefined' && import.meta.url) {
      return path.dirname(fileURLToPath(import.meta.url));
    }
  } catch {
    // Fallback below when import.meta.url is unavailable in bundled CJS
  }
  return process.cwd();
})();

const DATAMART_BASE_URL = 'https://api.datamartgh.shop/api/developer';
const DATAMART_PURCHASE_URL = 'https://api.datamartgh.shop/api/purchase';
const DATAMART_CHECKERS_URL = 'https://api.datamartgh.shop/api/checkers';
const DATAMART_WITHDRAWALS_PATH = '/api/developer/v1/withdrawals';
const DATAMART_WITHDRAWALS_URL = `https://api.datamartgh.shop${DATAMART_WITHDRAWALS_PATH}`;
const PAYSTACK_BASE_URL = 'https://api.paystack.co';
const PORT = Number(process.env.PORT) || 3000;

const WITHDRAWAL_NETWORK_MAP: Record<string, 'MTN' | 'TELECEL' | 'AIRTELTIGO'> = {
  MTN: 'MTN',
  YELLO: 'MTN',
  TELECEL: 'TELECEL',
  VOD: 'TELECEL',
  VODAFONE: 'TELECEL',
  AIRTELTIGO: 'AIRTELTIGO',
  ATIGO: 'AIRTELTIGO',
  AIR: 'AIRTELTIGO',
  AT: 'AIRTELTIGO',
  ATL: 'AIRTELTIGO',
  TIGO: 'AIRTELTIGO',
  AT_PREMIUM: 'AIRTELTIGO',
};

const NETWORK_CODE_MAP: Record<string, string> = {
  MTN: 'YELLO',
  YELLO: 'YELLO',
  TELECEL: 'TELECEL',
  Telecel: 'TELECEL',
  ATigo: 'AT_PREMIUM',
  ATIGO: 'AT_PREMIUM',
  AT_PREMIUM: 'AT_PREMIUM',
};

/* ---------- Independent Service Availability Monitor (MTN / Telecel / AT) ---------- */

type ServiceNetworkKey = 'MTN' | 'ATigo' | 'Telecel';
type ServiceAvailabilityState =
  | 'operational'
  | 'out_of_stock'
  | 'maintenance'
  | 'degraded'
  | 'unknown';

interface NetworkServiceStatus {
  network: ServiceNetworkKey;
  label: string;
  apiCode: 'YELLO' | 'AT_PREMIUM' | 'TELECEL';
  status: ServiceAvailabilityState;
  purchasable: boolean;
  message: string;
  detail?: string;
  lastCheckedAt: string | null;
  lastHealthyAt: string | null;
  lastStatusChangeAt: string | null;
  latencyMs: number | null;
  source: 'monitor' | 'purchase' | 'startup';
  packageCount: number | null;
  inStockCount: number | null;
  outOfStockCount: number | null;
  bundles: Record<string, boolean>;
  consecutiveFailures: number;
}

const SERVICE_MONITOR_TIMEOUT_MS = 10_000;
const SERVICE_POLL_INTERVAL_MS = 30_000;
const SERVICE_REFRESH_COOLDOWN_MS = 5_000;

const MONITORED_NETWORKS: {
  key: ServiceNetworkKey;
  label: string;
  apiCode: 'YELLO' | 'AT_PREMIUM' | 'TELECEL';
}[] = [
  { key: 'MTN', label: 'MTN', apiCode: 'YELLO' },
  { key: 'Telecel', label: 'Telecel', apiCode: 'TELECEL' },
  { key: 'ATigo', label: 'AirtelTigo (AT)', apiCode: 'AT_PREMIUM' },
];

const CONFIRMED_MAINTENANCE_CODES = new Set([
  'SERVICE_MAINTENANCE',
  'UNDER_MAINTENANCE',
  'NETWORK_MAINTENANCE',
  'NETWORK_DISABLED',
  'NETWORK_UNAVAILABLE',
  'MAINTENANCE_MODE',
  'SERVICE_UNAVAILABLE',
  'SERVICE_DISABLED',
  'TEMPORARILY_UNAVAILABLE',
  'OUT_OF_STOCK',
]);

const NON_MAINTENANCE_CODES = new Set([
  'VERIFY_UNAVAILABLE',
  'MISSING_API_KEY',
  'RATE_LIMIT_EXCEEDED',
  'INSUFFICIENT_BALANCE',
  'INVALID_API_KEY',
  'UNAUTHORIZED',
  'INVALID_PHONE',
  'INVALID_NETWORK',
  'NETWORK_MISMATCH',
  'INVALID_CAPACITY',
  'REQUEST_IN_PROGRESS',
  'DUPLICATE_REQUEST',
  'ORDER_NOT_FOUND',
]);

const CONFIRMED_MAINTENANCE_MESSAGE_RE =
  /\b(under\s+maintenance|maintenance\s+mode|currently\s+in\s+maintenance|network\s+maintenance|service\s+maintenance|temporarily\s+unavailable|temporarily\s+disabled|service\s+is\s+disabled|network\s+is\s+disabled|currently\s+disabled|currently\s+paused|service\s+paused|orders?\s+paused|scheduled\s+maintenance|down\s+for\s+maintenance|out\s+of\s+stock)\b/i;

function createInitialNetworkStatus(
  key: ServiceNetworkKey,
  label: string,
  apiCode: 'YELLO' | 'AT_PREMIUM' | 'TELECEL'
): NetworkServiceStatus {
  return {
    network: key,
    label,
    apiCode,
    status: 'unknown',
    purchasable: false,
    message: 'Checking availability...',
    lastCheckedAt: null,
    lastHealthyAt: null,
    lastStatusChangeAt: null,
    latencyMs: null,
    source: 'startup',
    packageCount: null,
    inStockCount: null,
    outOfStockCount: null,
    bundles: {},
    consecutiveFailures: 0,
  };
}

const serviceAvailability: Record<ServiceNetworkKey, NetworkServiceStatus> = {
  MTN: createInitialNetworkStatus('MTN', 'MTN', 'YELLO'),
  Telecel: createInitialNetworkStatus('Telecel', 'Telecel', 'TELECEL'),
  ATigo: createInitialNetworkStatus('ATigo', 'AirtelTigo (AT)', 'AT_PREMIUM'),
};

const adminNetworkAvailability: Record<ServiceNetworkKey, boolean> = {
  MTN: true,
  Telecel: true,
  ATigo: true,
};

function getEffectiveNetworkStatus(network: ServiceNetworkKey): NetworkServiceStatus {
  const base = serviceAvailability[network];
  if (adminNetworkAvailability[network] === false) {
    return {
      ...base,
      status: 'out_of_stock',
      purchasable: false,
      message: `${base.label} is currently Out of Stock.`,
      detail: 'Temporarily paused by GigaMart admin.',
      inStockCount: 0,
    };
  }
  return base;
}

let lastManualRefreshAt = 0;
let activeRefreshPromise: Promise<void> | null = null;

function sanitizeDetailText(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned.slice(0, 220) : fallback;
}

/**
 * Strictly distinguishes CONFIRMED maintenance responses from transient
 * network errors, timeouts, rate limits, malformed payloads, or generic 5xx errors.
 * Returns null whenever maintenance is NOT explicitly confirmed.
 */
function detectConfirmedMaintenance(
  httpStatus: number,
  data: Record<string, unknown> | null | undefined,
  apiCode?: string
): { detail: string } | null {
  if (!data || typeof data !== 'object') return null;

  const code = typeof data.code === 'string' ? data.code.trim().toUpperCase() : '';
  if (code && NON_MAINTENANCE_CODES.has(code)) return null;

  // Generic HTTP 500/502/504/429 without an explicit maintenance code/flag are NOT maintenance
  const nestedData =
    data.data && typeof data.data === 'object' && !Array.isArray(data.data)
      ? (data.data as Record<string, unknown>)
      : null;

  const networkSpecificObj =
    apiCode && nestedData && nestedData[apiCode] && typeof nestedData[apiCode] === 'object' && !Array.isArray(nestedData[apiCode])
      ? (nestedData[apiCode] as Record<string, unknown>)
      : null;

  const flagTargets = [data, nestedData, networkSpecificObj].filter(
    (obj): obj is Record<string, unknown> => Boolean(obj)
  );

  for (const obj of flagTargets) {
    if (
      obj.maintenance === true ||
      obj.underMaintenance === true ||
      obj.isUnderMaintenance === true ||
      obj.serviceAvailable === false ||
      obj.available === false
    ) {
      const msg = obj.message ?? obj.reason ?? obj.error ?? data.message;
      return {
        detail: sanitizeDetailText(msg, 'Network reported temporarily under maintenance by DataMart.'),
      };
    }
  }

  const rawMessage = [
    typeof data.message === 'string' ? data.message : '',
    typeof data.error === 'string' ? data.error : '',
    typeof data.reason === 'string' ? data.reason : '',
    typeof networkSpecificObj?.message === 'string' ? networkSpecificObj.message : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (rawMessage.toLowerCase().includes('unexpected response from datamart')) {
    return null;
  }

  if (code && CONFIRMED_MAINTENANCE_CODES.has(code)) {
    // Only trust SERVICE_UNAVAILABLE when paired with a valid non-timeout response
    if (code === 'SERVICE_UNAVAILABLE' && httpStatus === 503 && !CONFIRMED_MAINTENANCE_MESSAGE_RE.test(rawMessage)) {
      return null;
    }
    return {
      detail: sanitizeDetailText(rawMessage, 'Network reported temporarily under maintenance by DataMart.'),
    };
  }

  const structuredResponse =
    httpStatus === 400 ||
    httpStatus === 403 ||
    httpStatus === 422 ||
    httpStatus === 423 ||
    httpStatus === 503 ||
    data.status === 'error';

  if (structuredResponse && CONFIRMED_MAINTENANCE_MESSAGE_RE.test(rawMessage)) {
    return {
      detail: sanitizeDetailText(rawMessage, 'Network reported temporarily under maintenance by DataMart.'),
    };
  }

  return null;
}

function isOutOfStockResponse(
  httpStatus: number,
  data: Record<string, unknown> | null | undefined
): string | null {
  if (!data || typeof data !== 'object') return null;
  const code = typeof data.code === 'string' ? data.code.trim().toUpperCase() : '';
  const msg = [
    typeof data.message === 'string' ? data.message : '',
    typeof data.error === 'string' ? data.error : '',
    typeof data.reason === 'string' ? data.reason : '',
  ]
    .filter(Boolean)
    .join(' ');
  if (
    code === 'OUT_OF_STOCK' ||
    ((httpStatus === 400 || httpStatus === 409 || httpStatus === 422 || httpStatus === 503 || data.status === 'error') &&
      /\bout\s+of\s+stock\b/i.test(msg))
  ) {
    return sanitizeDetailText(msg, 'Currently marked Out of Stock by DataMart.');
  }
  return null;
}

function markNetworkMaintenance(
  network: ServiceNetworkKey,
  detail: string,
  source: 'monitor' | 'purchase',
  latencyMs: number | null = null
): void {
  const prev = serviceAvailability[network];
  const now = new Date().toISOString();
  serviceAvailability[network] = {
    ...prev,
    status: 'maintenance',
    purchasable: false,
    message: 'Temporarily Under Maintenance',
    detail,
    lastCheckedAt: now,
    lastStatusChangeAt: prev.status === 'maintenance' ? prev.lastStatusChangeAt : now,
    latencyMs: latencyMs ?? prev.latencyMs,
    source,
    inStockCount: 0,
    consecutiveFailures: 0,
  };
}

function markNetworkOutOfStock(
  network: ServiceNetworkKey,
  detail: string,
  source: 'monitor' | 'purchase',
  bundles: Record<string, boolean>,
  packageCount: number | null,
  outOfStockCount: number | null,
  latencyMs: number | null = null
): void {
  const prev = serviceAvailability[network];
  const now = new Date().toISOString();
  serviceAvailability[network] = {
    ...prev,
    status: 'out_of_stock',
    purchasable: false,
    message: 'Out of Stock',
    detail,
    lastCheckedAt: now,
    lastStatusChangeAt: prev.status === 'out_of_stock' ? prev.lastStatusChangeAt : now,
    latencyMs: latencyMs ?? prev.latencyMs,
    source,
    packageCount: packageCount ?? prev.packageCount,
    inStockCount: 0,
    outOfStockCount: outOfStockCount ?? packageCount ?? prev.outOfStockCount,
    bundles,
    consecutiveFailures: 0,
  };
}

function markNetworkOperational(
  network: ServiceNetworkKey,
  source: 'monitor' | 'purchase',
  packageCount: number | null,
  latencyMs: number | null,
  bundles?: Record<string, boolean>,
  inStockCount?: number | null,
  outOfStockCount?: number | null
): void {
  const prev = serviceAvailability[network];
  const now = new Date().toISOString();
  const nextBundles = bundles ?? prev.bundles;
  const nextInStock =
    inStockCount !== undefined ? inStockCount : prev.inStockCount;
  const nextOutOfStock =
    outOfStockCount !== undefined ? outOfStockCount : prev.outOfStockCount;
  const isPurchasable = nextInStock === null || nextInStock > 0;

  serviceAvailability[network] = {
    ...prev,
    status: isPurchasable ? 'operational' : 'out_of_stock',
    purchasable: isPurchasable,
    message: isPurchasable ? 'Operational' : 'Out of Stock',
    detail: isPurchasable
      ? undefined
      : 'All bundles for this network are currently marked Out of Stock by DataMart.',
    lastCheckedAt: now,
    lastHealthyAt: isPurchasable ? now : prev.lastHealthyAt,
    lastStatusChangeAt:
      prev.status === (isPurchasable ? 'operational' : 'out_of_stock')
        ? prev.lastStatusChangeAt
        : now,
    latencyMs: latencyMs ?? prev.latencyMs,
    source,
    packageCount: packageCount ?? prev.packageCount,
    inStockCount: nextInStock,
    outOfStockCount: nextOutOfStock,
    bundles: nextBundles,
    consecutiveFailures: 0,
  };
}

function markNetworkDegraded(
  network: ServiceNetworkKey,
  message: string,
  detail: string,
  latencyMs: number | null
): void {
  const prev = serviceAvailability[network];
  const now = new Date().toISOString();
  // Preserve previously verified stock state across transient check blips so
  // customers are not locked out unnecessarily. Real out_of_stock / maintenance
  // states from DataMart are always preserved and enforced immediately.
  const keepMaintenance = prev.status === 'maintenance';
  const keepOutOfStock = prev.status === 'out_of_stock';
  const hasPreviousBundles = Object.keys(prev.bundles).length > 0;
  const keepOperational = prev.status === 'operational' && hasPreviousBundles;
  const nextStatus: ServiceAvailabilityState = keepMaintenance
    ? 'maintenance'
    : keepOutOfStock
    ? 'out_of_stock'
    : keepOperational
    ? 'operational'
    : 'degraded';
  serviceAvailability[network] = {
    ...prev,
    status: nextStatus,
    purchasable: nextStatus === 'operational',
    message: keepMaintenance || keepOutOfStock || keepOperational ? prev.message : message,
    detail: keepMaintenance || keepOutOfStock || keepOperational ? prev.detail : detail,
    lastCheckedAt: now,
    lastStatusChangeAt:
      nextStatus === prev.status ? prev.lastStatusChangeAt : now,
    latencyMs: latencyMs ?? prev.latencyMs,
    source: 'monitor',
    inStockCount: keepMaintenance || keepOutOfStock || keepOperational ? prev.inStockCount : null,
    outOfStockCount:
      keepMaintenance || keepOutOfStock || keepOperational ? prev.outOfStockCount : null,
    bundles: hasPreviousBundles ? prev.bundles : {},
    consecutiveFailures: prev.consecutiveFailures + 1,
  };
}

function recordNetworkPurchaseOutcome(
  network: ServiceNetworkKey,
  httpStatus: number,
  data: Record<string, unknown> | null | undefined,
  capacity?: number
): void {
  if (!data || typeof data !== 'object') return;
  const apiCode = serviceAvailability[network].apiCode;

  if (httpStatus >= 200 && httpStatus < 300 && data.status === 'success') {
    const prev = serviceAvailability[network];
    if (prev.status === 'maintenance') {
      markNetworkOperational(network, 'purchase', null, null);
    }
    return;
  }

  const outOfStockDetail = isOutOfStockResponse(httpStatus, data);
  if (outOfStockDetail) {
    const prev = serviceAvailability[network];
    if (capacity !== undefined && Object.keys(prev.bundles).length > 0) {
      const updatedBundles = { ...prev.bundles, [String(capacity)]: false };
      const values = Object.values(updatedBundles);
      const inStockCount = values.filter(Boolean).length;
      const outOfStockCount = values.length - inStockCount;
      if (inStockCount === 0) {
        markNetworkOutOfStock(
          network,
          outOfStockDetail,
          'purchase',
          updatedBundles,
          values.length,
          outOfStockCount,
          null
        );
      } else {
        serviceAvailability[network] = {
          ...prev,
          bundles: updatedBundles,
          inStockCount,
          outOfStockCount,
          lastCheckedAt: new Date().toISOString(),
          source: 'purchase',
        };
      }
      return;
    }
    markNetworkOutOfStock(network, outOfStockDetail, 'purchase', {}, prev.packageCount, prev.packageCount, null);
    return;
  }

  const confirmed = detectConfirmedMaintenance(httpStatus, data, apiCode);
  if (confirmed) {
    markNetworkMaintenance(network, confirmed.detail, 'purchase', null);
  }
}

function extractPackageArrayForNetwork(
  rawData: unknown,
  apiCode: string
): unknown[] | null {
  if (Array.isArray(rawData)) {
    return rawData;
  }
  if (rawData && typeof rawData === 'object') {
    const record = rawData as Record<string, unknown>;
    if (Array.isArray(record[apiCode])) return record[apiCode] as unknown[];
    const upperKeys = Object.keys(record).filter((k) => k.toUpperCase() === apiCode);
    if (upperKeys.length > 0 && Array.isArray(record[upperKeys[0]])) {
      return record[upperKeys[0]] as unknown[];
    }
    // Check alias keys only for the matching network
    const aliases =
      apiCode === 'YELLO'
        ? ['MTN']
        : apiCode === 'AT_PREMIUM'
        ? ['ATIGO', 'AT']
        : ['TELECEL'];
    for (const alias of aliases) {
      const match = Object.keys(record).find((k) => k.toUpperCase() === alias);
      if (match && Array.isArray(record[match])) return record[match] as unknown[];
    }
  }
  return null;
}

async function probeSingleNetwork(entry: {
  key: ServiceNetworkKey;
  label: string;
  apiCode: 'YELLO' | 'AT_PREMIUM' | 'TELECEL';
}): Promise<void> {
  const apiKey = getApiKey();
  const nowIso = new Date().toISOString();

  if (!apiKey) {
    const prev = serviceAvailability[entry.key];
    serviceAvailability[entry.key] = {
      ...prev,
      status: 'degraded',
      purchasable: false,
      message: 'Live availability unavailable',
      detail: 'Add DATAMART_API_KEY in Secrets to enable live DataMart stock synchronization.',
      lastCheckedAt: nowIso,
      lastStatusChangeAt: prev.status === 'degraded' ? prev.lastStatusChangeAt : nowIso,
      latencyMs: null,
      source: 'startup',
      inStockCount: null,
      outOfStockCount: null,
      bundles: {},
      consecutiveFailures: 0,
    };
    return;
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SERVICE_MONITOR_TIMEOUT_MS);

  try {
    const apiSecret = process.env.DATAMART_API_SECRET?.trim();
    const headers: Record<string, string> = {
      'X-API-Key': apiKey,
      ...(apiSecret ? { 'X-API-Secret': apiSecret } : {}),
      Accept: 'application/json',
    };

    const url = `${DATAMART_BASE_URL}/data-packages?network=${encodeURIComponent(entry.apiCode)}`;
    const response = await fetch(url, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    const latencyMs = Date.now() - startedAt;

    const text = await response.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    } catch {
      markNetworkDegraded(
        entry.key,
        'Unable to verify availability',
        'Received an unreadable response from DataMart. Ordering is temporarily paused until live stock can be confirmed.',
        latencyMs
      );
      return;
    }

    // 1. Check explicit out-of-stock or confirmed maintenance responses first
    const outOfStockDetail = isOutOfStockResponse(response.status, parsed);
    if (outOfStockDetail) {
      markNetworkOutOfStock(entry.key, outOfStockDetail, 'monitor', {}, 0, 0, latencyMs);
      return;
    }

    const confirmed = detectConfirmedMaintenance(response.status, parsed, entry.apiCode);
    if (confirmed) {
      markNetworkMaintenance(entry.key, confirmed.detail, 'monitor', latencyMs);
      return;
    }

    // 2. Handle rate limits, auth issues, or generic errors — fail closed (do not assume available)
    if (response.status === 429) {
      markNetworkDegraded(
        entry.key,
        'Unable to verify availability',
        'Temporary rate limit while checking DataMart stock. Ordering is temporarily paused.',
        latencyMs
      );
      return;
    }

    if (response.status === 401 || response.status === 403) {
      markNetworkDegraded(
        entry.key,
        'API authentication issue',
        'Could not authenticate live stock check with DataMart. Ordering is temporarily paused.',
        latencyMs
      );
      return;
    }

    if (!response.ok || !parsed) {
      markNetworkDegraded(
        entry.key,
        'Unable to verify availability',
        `DataMart returned HTTP ${response.status}. Ordering is temporarily paused until live stock is verified.`,
        latencyMs
      );
      return;
    }

    // 3. Evaluate structured success payload using DataMart's official per-bundle `inStock` field
    if (String(parsed.status ?? '').toLowerCase() === 'success') {
      const items = extractPackageArrayForNetwork(parsed.data, entry.apiCode);
      if (items && items.length > 0) {
        const bundles: Record<string, boolean> = {};
        let inStockCount = 0;
        let outOfStockCount = 0;
        let validItemCount = 0;

        for (const rawItem of items) {
          if (!rawItem || typeof rawItem !== 'object') continue;
          const rec = rawItem as Record<string, unknown>;
          const cap = Number(rec.capacity);
          if (!Number.isFinite(cap) || cap <= 0) continue;
          if (isHiddenBundle(entry.key, cap)) continue;
          validItemCount += 1;
          // Only mark a bundle as available when DataMart explicitly returns inStock: true
          const explicitInStock = rec.inStock === true;
          bundles[String(cap)] = explicitInStock;
          if (explicitInStock) {
            inStockCount += 1;
          } else {
            outOfStockCount += 1;
          }
        }

        if (validItemCount === 0) {
          markNetworkDegraded(
            entry.key,
            'Unable to verify availability',
            'DataMart returned no readable bundle availability records. Ordering is temporarily paused.',
            latencyMs
          );
          return;
        }

        if (inStockCount === 0) {
          markNetworkOutOfStock(
            entry.key,
            'All bundles for this network are currently marked Out of Stock by DataMart.',
            'monitor',
            bundles,
            validItemCount,
            outOfStockCount,
            latencyMs
          );
          return;
        }

        markNetworkOperational(
          entry.key,
          'monitor',
          validItemCount,
          latencyMs,
          bundles,
          inStockCount,
          outOfStockCount
        );
        return;
      }

      markNetworkOutOfStock(
        entry.key,
        'No active bundles are currently available from DataMart for this network.',
        'monitor',
        {},
        0,
        0,
        latencyMs
      );
      return;
    }

    markNetworkDegraded(
      entry.key,
      'Unable to verify availability',
      sanitizeDetailText(
        parsed.message,
        'Unexpected DataMart response. Ordering is temporarily paused until live stock can be confirmed.'
      ),
      latencyMs
    );
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const isAbort = err instanceof Error && err.name === 'AbortError';
    markNetworkDegraded(
      entry.key,
      isAbort ? 'Availability check timed out' : 'Unable to verify availability',
      isAbort
        ? 'Request timed out contacting DataMart. Ordering is temporarily paused until live stock can be confirmed.'
        : 'Temporary connection error contacting DataMart. Ordering is temporarily paused until live stock can be confirmed.',
      latencyMs
    );
  } finally {
    clearTimeout(timeout);
  }
}

async function checkAllNetworksAvailability(): Promise<void> {
  if (activeRefreshPromise) return activeRefreshPromise;
  activeRefreshPromise = (async () => {
    try {
      await Promise.allSettled(MONITORED_NETWORKS.map((entry) => probeSingleNetwork(entry)));
    } finally {
      activeRefreshPromise = null;
    }
  })();
  return activeRefreshPromise;
}

function getServiceAvailabilitySnapshot() {
  const networks: Record<ServiceNetworkKey, NetworkServiceStatus> = {
    MTN: getEffectiveNetworkStatus('MTN'),
    Telecel: getEffectiveNetworkStatus('Telecel'),
    ATigo: getEffectiveNetworkStatus('ATigo'),
  };
  const list = Object.values(networks);
  const maintenanceCount = list.filter((n) => n.status === 'maintenance').length;
  const unavailableCount = list.filter((n) => !n.purchasable).length;
  const degradedCount = list.filter((n) => n.status === 'degraded').length;
  const overall:
    | 'operational'
    | 'partial_maintenance'
    | 'all_maintenance'
    | 'partial_unavailable'
    | 'all_unavailable'
    | 'degraded' =
    maintenanceCount === list.length
      ? 'all_maintenance'
      : unavailableCount === list.length
      ? 'all_unavailable'
      : maintenanceCount > 0
      ? 'partial_maintenance'
      : degradedCount > 0
      ? 'degraded'
      : unavailableCount > 0
      ? 'partial_unavailable'
      : 'operational';

  return {
    overall,
    apiConfigured: getApiKey() !== null,
    pollIntervalMs: SERVICE_POLL_INTERVAL_MS,
    networks,
  };
}

function getNetworkMaintenanceBlockResponse(network: ServiceNetworkKey) {
  const entry = getEffectiveNetworkStatus(network);
  if (entry.status === 'maintenance') {
    return {
      status: 'error' as const,
      code: 'NETWORK_UNDER_MAINTENANCE',
      network,
      message: `${entry.label} is Temporarily Under Maintenance. Please try again later or select another available network.`,
      detail: entry.detail,
    };
  }
  if (entry.status === 'out_of_stock') {
    return {
      status: 'error' as const,
      code: 'NETWORK_OUT_OF_STOCK',
      network,
      message: `${entry.label} is currently Out of Stock. Please try again later or select another available network.`,
      detail: entry.detail,
    };
  }
  return null;
}

const HIDDEN_BUNDLES: Partial<Record<ServiceNetworkKey, Set<number>>> = {
  MTN: new Set([100]),
};

function isHiddenBundle(network: ServiceNetworkKey, capacityNum: number): boolean {
  return Boolean(HIDDEN_BUNDLES[network]?.has(capacityNum));
}

function getBundleBlockResponse(network: ServiceNetworkKey, capacityNum: number) {
  if (isHiddenBundle(network, capacityNum)) {
    return {
      status: 'error' as const,
      code: 'BUNDLE_UNAVAILABLE',
      network,
      capacity: capacityNum,
      message: `${serviceAvailability[network].label} ${capacityNum}GB is not offered on GigaMart.`,
    };
  }

  const networkBlock = getNetworkMaintenanceBlockResponse(network);
  if (networkBlock) return networkBlock;

  const entry = serviceAvailability[network];
  const capKey = String(capacityNum);
  // Block immediately when DataMart explicitly reports this bundle as out of stock.
  // While background checks are still warming up (no bundle map yet), let orders proceed.
  const hasBundleMap = Object.keys(entry.bundles).length > 0;
  const explicitlyOutOfStock =
    hasBundleMap &&
    Object.prototype.hasOwnProperty.call(entry.bundles, capKey) &&
    entry.bundles[capKey] === false;

  if (explicitlyOutOfStock) {
    return {
      status: 'error' as const,
      code: 'BUNDLE_OUT_OF_STOCK',
      network,
      capacity: capacityNum,
      message: `${entry.label} ${capacityNum}GB is currently Out of Stock. Please select another bundle or try again later.`,
    };
  }
  return null;
}

const app = express();
app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader(
    'Access-Control-Allow-Methods',
    'GET, POST, PUT, PATCH, DELETE, OPTIONS'
  );
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Idempotency-Key'
  );
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});
app.use((req, _res, next) => {
  const rec = req as express.Request & { _body?: boolean; body?: unknown };
  if (rec.body !== undefined) {
    rec._body = true;
    if (typeof rec.body === 'string') {
      try {
        rec.body = JSON.parse(rec.body);
      } catch {
        // Leave string body as-is if not JSON
      }
    }
  }
  next();
});
app.use(
  express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
    },
  })
);

function getApiKey(): string | null {
  const key = process.env.DATAMART_API_KEY?.trim();
  return key && key.length > 0 && key !== 'MY_DATAMART_API_KEY' ? key : null;
}

function getSigningSecret(): string | null {
  const secret = process.env.DATAMART_SIGNING_SECRET?.trim();
  return secret && secret.length > 0 && secret !== 'MY_DATAMART_SIGNING_SECRET' ? secret : null;
}

function getWebhookSecret(): string | null {
  const secret = process.env.DATAMART_WEBHOOK_SECRET?.trim();
  return secret && secret.length > 0 && secret !== 'MY_DATAMART_WEBHOOK_SECRET' ? secret : null;
}

function getPaystackSecretKey(): string | null {
  const key = process.env.PAYSTACK_SECRET_KEY?.trim();
  return key && key.length > 0 && key !== 'MY_PAYSTACK_SECRET_KEY' ? key : null;
}

function getPaystackMode(): 'test' | 'live' | null {
  const key = getPaystackSecretKey();
  if (!key) return null;
  if (key.startsWith('sk_live_')) return 'live';
  if (key.startsWith('sk_test_')) return 'test';
  return 'test';
}

const paystackWebhookEvents: {
  reference: string;
  event: string;
  amount: number;
  currency: string;
  paidAt: string;
  receivedAt: string;
}[] = [];

const ALLOWED_WEBHOOK_EVENTS = new Set([
  'order.created',
  'order.processing',
  'order.waiting',
  'order.completed',
  'order.failed',
  'order.refunded',
]);

interface StoredWebhookEvent {
  id: string;
  event: string;
  timestamp: string;
  receivedAt: string;
  data: {
    orderId: string;
    orderReference: string;
    transactionId: string;
    phone: string;
    network: string;
    capacity: number;
    price: number;
    status: string;
    createdAt?: string;
    updatedAt?: string;
  };
}

const webhookEvents: StoredWebhookEvent[] = [];

function sanitizeGhPhone(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw).replace(/\D/g, '');
}

function normalizeGhPhone(raw: unknown): string {
  const cleaned = sanitizeGhPhone(raw);
  if (cleaned.startsWith('233') && cleaned.length === 12) return `0${cleaned.slice(3)}`;
  if (cleaned.length === 9) return `0${cleaned}`;
  return cleaned;
}

async function callDatamart(
  endpointOrUrl: string,
  method: 'GET' | 'POST',
  body?: unknown,
  extraHeaders?: Record<string, string>
): Promise<{ status: number; data: Record<string, unknown> }> {
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      status: 503,
      data: {
        status: 'error',
        code: 'MISSING_API_KEY',
        message:
          'DATAMART_API_KEY is not configured on the server. Add it in Environment Variables and redeploy.',
      },
    };
  }

  const url = endpointOrUrl.startsWith('http')
    ? endpointOrUrl
    : `${DATAMART_BASE_URL}${endpointOrUrl}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const apiSecret = process.env.DATAMART_API_SECRET?.trim();
    const headers: Record<string, string> = {
      'X-API-Key': apiKey,
      ...(apiSecret ? { 'X-API-Secret': apiSecret } : {}),
      Accept: 'application/json',
      ...(extraHeaders ?? {}),
    };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const text = await response.text();
    let parsed: Record<string, unknown>;
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      parsed = {
        status: 'error',
        message: 'Unexpected response from DataMart API.',
      };
    }

    return { status: response.status, data: parsed };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      status: 503,
      data: {
        status: 'error',
        code: 'VERIFY_UNAVAILABLE',
        message: isAbort
          ? 'DataMart request timed out. Safely retry with the same idempotency key.'
          : 'Unable to reach DataMart API right now. Please retry.',
      },
    };
  } finally {
    clearTimeout(timeout);
  }
}

// POST /api/verify-number — single MTN number verification
app.post('/api/verify-number', async (req, res) => {
  const normalized = normalizeGhPhone(req.body?.phoneNumber);

  if (!/^0\d{9}$/.test(normalized)) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_PHONE',
      message: 'Enter a valid 10-digit Ghanaian MTN phone number (e.g. 0551234567).',
    });
    return;
  }

  let result = await callDatamart('/verify-number', 'POST', {
    phoneNumber: normalized,
  });

  if (result.status === 404) {
    result = await callDatamart('https://api.datamartgh.shop/api/verify-number', 'POST', {
      phoneNumber: normalized,
    });
  }

  const rawMsg = typeof result.data?.message === 'string' ? result.data.message : '';
  const rawCode = typeof result.data?.code === 'string' ? result.data.code : '';
  const isInternalNetError =
    /EHOSTUNREACH|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|ECONNRESET|10\.\d+\.\d+\.\d+|192\.168\./i.test(
      rawMsg
    );

  if (rawCode === 'MISSING_API_KEY') {
    res.status(503).json({
      status: 'error',
      code: 'MISSING_API_KEY',
      message:
        'DATAMART_API_KEY is missing in your server environment variables. Add it in Vercel Project Settings → Environment Variables and redeploy.',
    });
    return;
  }

  if (isInternalNetError || (result.status >= 500 && rawCode === 'VERIFY_UNAVAILABLE')) {
    res.status(503).json({
      status: 'error',
      code: 'VERIFY_UPSTREAM_DOWN',
      message:
        "DataMart's live MTN SIM-status checker is temporarily offline on their network. Existing active MTN SIMs work normally; if this is a brand-new or inactive SIM, buy 1GB first.",
    });
    return;
  }

  res.status(result.status).json(result.data);
});

// POST /api/verify-number/bulk — bulk number pre-check (up to 100 items)
app.post('/api/verify-number/bulk', async (req, res) => {
  const rawNumbers = req.body?.numbers;
  if (!Array.isArray(rawNumbers) || rawNumbers.length === 0) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_INPUT',
      message: 'Provide a non-empty array of numbers to verify.',
    });
    return;
  }

  if (rawNumbers.length > 100) {
    res.status(400).json({
      status: 'error',
      code: 'LIMIT_EXCEEDED',
      message: 'You can verify at most 100 numbers per request.',
    });
    return;
  }

  const sanitizedItems = rawNumbers
    .map((item) => {
      if (typeof item === 'string' || typeof item === 'number') {
        return String(item).trim();
      }
      if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>;
        if (typeof record.number === 'string') return { number: record.number.trim() };
        if (typeof record._beneficiary_number === 'string') {
          return { _beneficiary_number: record._beneficiary_number.trim() };
        }
      }
      return '';
    })
    .filter((entry) => entry !== '');

  if (sanitizedItems.length === 0) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_INPUT',
      message: 'No valid numbers found to verify.',
    });
    return;
  }

  const result = await callDatamart('/verify-number/bulk', 'POST', {
    numbers: sanitizedItems,
  });

  res.status(result.status).json(result.data);
});

// POST /api/purchase — single data bundle purchase with X-Idempotency-Key
app.post('/api/purchase', async (req, res) => {
  const normalizedPhone = normalizeGhPhone(req.body?.phoneNumber);
  if (!/^0\d{9}$/.test(normalizedPhone)) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_PHONE',
      message: 'Enter a valid 10-digit Ghanaian phone number (e.g. 0551234567).',
    });
    return;
  }

  const mappedNetwork = NETWORK_CODE_MAP[String(req.body?.network ?? '').trim()];
  if (!mappedNetwork) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_NETWORK',
      message: 'Unsupported network. Use MTN (YELLO), Telecel (TELECEL), or ATigo (AT_PREMIUM).',
    });
    return;
  }

  const displayNetwork = toDisplayNetwork(mappedNetwork);
  if (displayNetwork) {
    const blocked = getNetworkMaintenanceBlockResponse(displayNetwork);
    if (blocked) {
      res.status(503).json(blocked);
      return;
    }
  }

  const capacityNum = Number(req.body?.capacity);
  if (!Number.isFinite(capacityNum) || capacityNum <= 0 || capacityNum > 500) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_CAPACITY',
      message: 'Enter a valid bundle size in GB.',
    });
    return;
  }

  if (displayNetwork) {
    const bundleBlock = getBundleBlockResponse(displayNetwork, capacityNum);
    if (bundleBlock) {
      res.status(503).json(bundleBlock);
      return;
    }
  }

  const clientKey =
    typeof req.headers['x-idempotency-key'] === 'string' &&
    req.headers['x-idempotency-key'].trim().length >= 8
      ? req.headers['x-idempotency-key'].trim()
      : crypto.randomUUID();

  // Duplicate protection BEFORE calling DataMart:
  // Same network + same package (GB) + same phone number within 10 minutes -> flag & pause automatically.
  if (displayNetwork) {
    const dupMatch = findRecentDuplicateOrder(displayNetwork, capacityNum, normalizedPhone);
    if (dupMatch) {
      const [wholesaleMap, fbPricing, isVip] = await Promise.all([
        getWholesalePricesMap(),
        getFirebaseGlobalPricing(true),
        resolveAccountVipStatus(
          req.body?.accountId,
          req.headers['x-firebase-id-token'] || req.headers.authorization
        ),
      ]);
      const priceKey = `${displayNetwork === 'ATigo' ? 'ATIGO' : displayNetwork.toUpperCase()}:${capacityNum}`;
      const effectiveWholesale = wholesaleMap.get(priceKey) ?? 0;
      const retailPrice = computeRetailFromWholesale(
        priceKey,
        effectiveWholesale,
        getRetailMarkupPercent(),
        getRetailPriceOverrides(),
        fbPricing.bundlePrices
      );
      const customerPrice =
        isVip && effectiveWholesale > 0 ? Number(effectiveWholesale.toFixed(2)) : retailPrice;
      const flaggedRef = `FLAG-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      recordFlaggedOrder({
        id: flaggedRef,
        orderReference: flaggedRef,
        network: displayNetwork,
        apiNetwork: mappedNetwork,
        capacity: capacityNum,
        phoneNumber: normalizedPhone,
        amount: customerPrice,
        wholesaleCost: effectiveWholesale > 0 ? effectiveWholesale : undefined,
        paymentMethod: 'wallet',
        status: 'paused',
        matchedOrderRef: dupMatch.orderRef,
        reason: `Duplicate order detected within 10 minutes (${displayNetwork} ${capacityNum}GB to ${normalizedPhone}).`,
        idempotencyKey: clientKey,
        createdAt: new Date().toISOString(),
        accountId: typeof req.body?.accountId === 'string' ? req.body.accountId.trim().slice(0, 120) : undefined,
        customerName: typeof req.body?.customerName === 'string' ? req.body.customerName.trim().slice(0, 100) : undefined,
        customerEmail: typeof req.body?.customerEmail === 'string' ? req.body.customerEmail.trim().slice(0, 160) : undefined,
      });

      res.status(200).json({
        status: 'flagged',
        message:
          'This order was flagged automatically as a duplicate and paused before processing. Please contact customer support.',
        data: {
          purchaseId: flaggedRef,
          orderReference: flaggedRef,
          transactionReference: flaggedRef,
          network: mappedNetwork,
          capacity: capacityNum,
          price: customerPrice,
          retailPrice: customerPrice,
          isVip,
          wholesalePrice: effectiveWholesale > 0 ? effectiveWholesale : undefined,
          balanceBefore: 0,
          balanceAfter: 0,
          orderStatus: 'paused',
          flagged: true,
          matchedOrderRef: dupMatch.orderRef,
          message:
            'This order was flagged automatically as a duplicate and paused before processing. Please contact customer support.',
        },
      });
      return;
    }
  }

  const payload = {
    phoneNumber: normalizedPhone,
    network: mappedNetwork,
    capacity: String(capacityNum),
    gateway: 'wallet',
  };

  let result = await callDatamart(DATAMART_PURCHASE_URL, 'POST', payload, {
    'X-Idempotency-Key': clientKey,
  });

  // Fallback safely only on 404 (route not matched) using identical idempotency key
  if (result.status === 404) {
    result = await callDatamart('/purchase', 'POST', payload, {
      'X-Idempotency-Key': clientKey,
    });
  }

  if (displayNetwork) {
    recordNetworkPurchaseOutcome(displayNetwork, result.status, result.data, capacityNum);
  }

  // Attach authoritative price: live DataMart wholesale price for verified VIP accounts,
  // or admin-configured retail price for standard accounts.
  if (
    displayNetwork &&
    result.status >= 200 &&
    result.status < 300 &&
    result.data.status === 'success' &&
    result.data.data &&
    typeof result.data.data === 'object'
  ) {
    const dmData = result.data.data as Record<string, unknown>;
    const orderRef = String(dmData.orderReference || dmData.purchaseId || clientKey);
    recordOrderFingerprint(displayNetwork, capacityNum, normalizedPhone, orderRef);
    const dmWholesale = Number(dmData.price);
    const [wholesaleMap, fbPricing, isVip] = await Promise.all([
      getWholesalePricesMap(),
      getFirebaseGlobalPricing(true),
      resolveAccountVipStatus(
        req.body?.accountId,
        req.headers['x-firebase-id-token'] || req.headers.authorization
      ),
    ]);
    const priceKey = `${displayNetwork === 'ATigo' ? 'ATIGO' : displayNetwork.toUpperCase()}:${capacityNum}`;
    const effectiveWholesale =
      Number.isFinite(dmWholesale) && dmWholesale > 0
        ? Number(dmWholesale.toFixed(2))
        : wholesaleMap.get(priceKey) ?? 0;
    const retailPrice = computeRetailFromWholesale(
      priceKey,
      effectiveWholesale,
      getRetailMarkupPercent(),
      getRetailPriceOverrides(),
      fbPricing.bundlePrices
    );
    const customerPrice =
      isVip && effectiveWholesale > 0 ? Number(effectiveWholesale.toFixed(2)) : retailPrice;
    const enrichedResponse = {
      ...result.data,
      data: {
        ...dmData,
        wholesalePrice: effectiveWholesale > 0 ? effectiveWholesale : dmData.price,
        retailPrice: customerPrice,
        price: customerPrice,
        isVip,
      },
    };
    res.status(result.status).json(enrichedResponse);
    return;
  }

  // Never expose raw DataMart reseller wallet balances or wholesale prices to customers.
  const rawErrMsg = typeof result.data?.message === 'string' ? result.data.message : '';
  const rawErrCode = typeof result.data?.code === 'string' ? result.data.code : '';
  const isSupplierBalanceLow =
    result.status >= 400 &&
    (rawErrCode === 'INSUFFICIENT_BALANCE' ||
      /insufficient\s+(?:wallet\s+)?balance/i.test(rawErrMsg));

  if (isSupplierBalanceLow) {
    res.status(503).json({
      status: 'error',
      code: 'SERVICE_WALLET_LOW',
      message:
        'This bundle is temporarily unavailable right now. Please try again shortly or contact support.',
    });
    return;
  }

  res.status(result.status).json(result.data);
});

// POST /api/bulk-purchase — batch data orders (up to 50 orders) with one X-Idempotency-Key
app.post('/api/bulk-purchase', async (req, res) => {
  const rawOrders = req.body?.orders;
  if (!Array.isArray(rawOrders) || rawOrders.length === 0) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_INPUT',
      message: 'Provide a non-empty orders array for bulk purchase.',
    });
    return;
  }

  if (rawOrders.length > 50) {
    res.status(400).json({
      status: 'error',
      code: 'LIMIT_EXCEEDED',
      message: 'Maximum 50 orders per bulk purchase request.',
    });
    return;
  }

  const sanitizedOrders: {
    phoneNumber: string;
    network: string;
    capacity: string;
    ref?: string;
  }[] = [];

  for (let i = 0; i < rawOrders.length; i++) {
    const item = rawOrders[i] as Record<string, unknown>;
    const normalizedPhone = normalizeGhPhone(item?.phoneNumber);
    const mappedNetwork = NETWORK_CODE_MAP[String(item?.network ?? '').trim()];
    const capacityNum = Number(item?.capacity);

    if (!/^0\d{9}$/.test(normalizedPhone)) {
      res.status(400).json({
        status: 'error',
        code: 'INVALID_PHONE',
        message: `Order #${i + 1} has an invalid phone number.`,
      });
      return;
    }

    if (!mappedNetwork) {
      res.status(400).json({
        status: 'error',
        code: 'INVALID_NETWORK',
        message: `Order #${i + 1} has an unsupported network.`,
      });
      return;
    }

    if (!Number.isFinite(capacityNum) || capacityNum <= 0 || capacityNum > 500) {
      res.status(400).json({
        status: 'error',
        code: 'INVALID_CAPACITY',
        message: `Order #${i + 1} has an invalid capacity in GB.`,
      });
      return;
    }

    const orderPayload: {
      phoneNumber: string;
      network: string;
      capacity: string;
      ref?: string;
    } = {
      phoneNumber: normalizedPhone,
      network: mappedNetwork,
      capacity: String(capacityNum),
    };

    if (typeof item?.ref === 'string' && item.ref.trim().length > 0) {
      orderPayload.ref = item.ref.trim().slice(0, 64);
    }

    sanitizedOrders.push(orderPayload);
  }

  // Block any batch containing an unavailable network or out-of-stock bundle
  for (const orderItem of sanitizedOrders) {
    const net = toDisplayNetwork(orderItem.network);
    const cap = Number(orderItem.capacity);
    if (net && Number.isFinite(cap)) {
      const block = getBundleBlockResponse(net, cap);
      if (block) {
        res.status(503).json(block);
        return;
      }
    }
  }

  const batchKey =
    typeof req.headers['x-idempotency-key'] === 'string' &&
    req.headers['x-idempotency-key'].trim().length >= 8
      ? req.headers['x-idempotency-key'].trim()
      : crypto.randomUUID();

  let result = await callDatamart(
    'https://api.datamartgh.shop/api/bulk-purchase',
    'POST',
    { orders: sanitizedOrders },
    { 'X-Idempotency-Key': batchKey }
  );

  // Fallback safely only on 404 (route not matched) using identical batch key
  if (result.status === 404) {
    result = await callDatamart(
      '/bulk-purchase',
      'POST',
      { orders: sanitizedOrders },
      { 'X-Idempotency-Key': batchKey }
    );
  }

  res.status(result.status).json(result.data);
});

// GET /api/order-status/:reference — check live order status by orderReference
app.get('/api/order-status/:reference', async (req, res) => {
  const reference = String(req.params.reference ?? '').trim();
  if (!reference || reference.length > 80 || !/^[A-Za-z0-9._:-]+$/.test(reference)) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_REFERENCE',
      message: 'Enter a valid order reference (e.g. GN-AB12CD34).',
    });
    return;
  }

  const encoded = encodeURIComponent(reference);
  let result = await callDatamart(`/order-status/${encoded}`, 'GET');

  // Fallback safely only on 404 (route not matched under /api/developer)
  if (result.status === 404) {
    result = await callDatamart(
      `https://api.datamartgh.shop/api/order-status/${encoded}`,
      'GET'
    );
  }

  res.status(result.status).json(result.data);
});

// POST /api/cancel-order — cancel a pending or waiting order and refund wallet
app.post('/api/cancel-order', async (req, res) => {
  const reference = String(req.body?.reference ?? '').trim();
  if (!reference || reference.length > 80 || !/^[A-Za-z0-9._:-]+$/.test(reference)) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_REFERENCE',
      message: 'Enter a valid order reference (e.g. GN-AB12CD34).',
    });
    return;
  }

  const rawReason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  const payload: { reference: string; reason?: string } = { reference };
  if (rawReason.length > 0) {
    payload.reason = rawReason.slice(0, 200);
  }

  let result = await callDatamart('/cancel-order', 'POST', payload);

  // Only fall back on unmatched route 404 — never re-call on genuine ORDER_NOT_FOUND
  if (result.status === 404 && result.data?.code !== 'ORDER_NOT_FOUND') {
    result = await callDatamart(
      'https://api.datamartgh.shop/api/cancel-order',
      'POST',
      payload
    );
  }

  res.status(result.status).json(result.data);
});

interface UnmaskedPhoneEntry {
  phone: string;
  network: string;
  capacity: number;
  createdAtMs: number;
  purchaseId?: string;
}

const TX_PHONE_CACHE_TTL_MS = 30_000;
let txPhoneCache: {
  fetchedAt: number;
  byPurchaseId: Map<string, string>;
  entries: UnmaskedPhoneEntry[];
} | null = null;
let txPhoneInFlight: Promise<{
  byPurchaseId: Map<string, string>;
  entries: UnmaskedPhoneEntry[];
}> | null = null;

function isMaskedOrIncompletePhone(phone: unknown): boolean {
  const s = String(phone ?? '').trim();
  if (!s || s.includes('*')) return true;
  const digits = s.replace(/\D/g, '');
  return digits.length < 9 || digits.length > 15;
}

function extractPhoneFromDescription(desc: unknown): string {
  const s = String(desc ?? '');
  const match = s.match(/\b(0\d{9})\b/) || s.match(/\b(233\d{9})\b/);
  if (!match) return '';
  const raw = match[1];
  return raw.startsWith('233') && raw.length === 12 ? `0${raw.slice(3)}` : raw;
}

function matchesMaskedPhone(masked: string, candidate: string): boolean {
  const m = masked.trim();
  if (!m.includes('*')) return m === candidate;
  const parts = m.split(/\*+/);
  const prefix = parts[0] ?? '';
  const suffix = parts[parts.length - 1] ?? '';
  return (
    (!prefix || candidate.startsWith(prefix)) &&
    (!suffix || candidate.endsWith(suffix))
  );
}

async function getUnmaskedPhoneIndex(forceRefresh = false): Promise<{
  byPurchaseId: Map<string, string>;
  entries: UnmaskedPhoneEntry[];
}> {
  const now = Date.now();
  if (!forceRefresh && txPhoneCache && now - txPhoneCache.fetchedAt < TX_PHONE_CACHE_TTL_MS) {
    return {
      byPurchaseId: txPhoneCache.byPurchaseId,
      entries: txPhoneCache.entries,
    };
  }
  if (txPhoneInFlight) return txPhoneInFlight;

  txPhoneInFlight = (async () => {
    const byPurchaseId = new Map<string, string>();
    const entries: UnmaskedPhoneEntry[] = [];
    const MAX_PAGES = 5;

    for (let page = 1; page <= MAX_PAGES; page++) {
      const qs = `?page=${page}&limit=100`;
      let result = await callDatamart(`/transactions${qs}`, 'GET');
      if (result.status === 404) {
        result = await callDatamart(`https://api.datamartgh.shop/api/transactions${qs}`, 'GET');
      }
      if (result.status < 200 || result.status >= 300) break;

      const d = (
        result.data as {
          data?: {
            transactions?: unknown[];
            pagination?: { currentPage?: number; totalPages?: number };
          };
        } | null
      )?.data;
      const list = Array.isArray(d?.transactions) ? d.transactions : [];
      if (list.length === 0) break;

      for (const rawTx of list) {
        const tx = rawTx as Record<string, unknown>;
        const phone = extractPhoneFromDescription(tx.description);
        if (!phone) continue;

        const rp = (
          tx.relatedPurchase && typeof tx.relatedPurchase === 'object'
            ? tx.relatedPurchase
            : null
        ) as Record<string, unknown> | null;
        const purchaseId = String(rp?._id ?? rp?.id ?? '').trim();
        if (purchaseId) {
          byPurchaseId.set(purchaseId, phone);
        }

        const createdAtMs = tx.createdAt ? new Date(String(tx.createdAt)).getTime() : 0;
        entries.push({
          phone,
          network: String(rp?.network ?? '').toUpperCase(),
          capacity: Number(rp?.capacity ?? 0),
          createdAtMs: Number.isFinite(createdAtMs) ? createdAtMs : 0,
          purchaseId: purchaseId || undefined,
        });
      }

      const currentPage = Number(d?.pagination?.currentPage ?? page);
      const totalPages = Number(d?.pagination?.totalPages ?? page);
      if (currentPage >= totalPages) break;
    }

    txPhoneCache = { fetchedAt: Date.now(), byPurchaseId, entries };
    return { byPurchaseId, entries };
  })().finally(() => {
    txPhoneInFlight = null;
  });

  return txPhoneInFlight;
}

function resolveFullPhoneFromIndex(
  maskedPhone: string,
  index: { byPurchaseId: Map<string, string>; entries: UnmaskedPhoneEntry[] },
  opts: { purchaseId?: string; network?: string; capacity?: number; createdAt?: string }
): string {
  if (!isMaskedOrIncompletePhone(maskedPhone)) return maskedPhone;
  if (opts.purchaseId && index.byPurchaseId.has(opts.purchaseId)) {
    return index.byPurchaseId.get(opts.purchaseId)!;
  }

  const targetNet = String(opts.network ?? '').toUpperCase();
  const targetCap = Number(opts.capacity ?? 0);
  const targetMs = opts.createdAt ? new Date(opts.createdAt).getTime() : 0;

  let best: { phone: string; score: number } | null = null;
  for (const entry of index.entries) {
    if (maskedPhone && !matchesMaskedPhone(maskedPhone, entry.phone)) continue;
    let score = 0;
    if (targetNet && entry.network && entry.network === targetNet) score += 10;
    if (targetCap > 0 && entry.capacity === targetCap) score += 10;
    if (targetMs > 0 && entry.createdAtMs > 0) {
      const diffMs = Math.abs(targetMs - entry.createdAtMs);
      if (diffMs <= 5_000) score += 50;
      else if (diffMs <= 60_000) score += 30;
      else if (diffMs <= 3600_000) score += 10;
    }
    if (!best || score > best.score) {
      best = { phone: entry.phone, score };
    }
  }
  return best ? best.phone : maskedPhone;
}

// GET /api/delivery-tracker — live delivery scanner stats and current batch for custom UI
app.get('/api/delivery-tracker', async (_req, res) => {
  let result = await callDatamart('/delivery-tracker', 'GET');

  // Fallback safely only on 404 (route not matched under /api/developer)
  if (result.status === 404) {
    result = await callDatamart('https://api.datamartgh.shop/api/delivery-tracker', 'GET');
  }

  if (result.status >= 200 && result.status < 300 && result.data && typeof result.data === 'object') {
    const body = result.data as {
      data?: {
        yourOrders?: {
          inCurrentBatch?: Array<Record<string, unknown>> | null;
          inLastDeliveredBatch?: Array<Record<string, unknown>> | null;
        };
      };
    };
    const cur = body.data?.yourOrders?.inCurrentBatch;
    const last = body.data?.yourOrders?.inLastDeliveredBatch;
    const hasMasked =
      (Array.isArray(cur) && cur.some((x) => isMaskedOrIncompletePhone(x.phone))) ||
      (Array.isArray(last) && last.some((x) => isMaskedOrIncompletePhone(x.phone)));

    if (hasMasked) {
      try {
        const index = await getUnmaskedPhoneIndex();
        const unmaskBatch = (items: Array<Record<string, unknown>>) =>
          items.map((item) => ({
            ...item,
            phone: resolveFullPhoneFromIndex(String(item.phone ?? ''), index, {
              network: String(item.network ?? ''),
              capacity: Number(item.capacity ?? 0),
              createdAt: item.placedAt ? String(item.placedAt) : undefined,
            }),
          }));
        if (Array.isArray(cur) && body.data?.yourOrders) {
          body.data.yourOrders.inCurrentBatch = unmaskBatch(cur);
        }
        if (Array.isArray(last) && body.data?.yourOrders) {
          body.data.yourOrders.inLastDeliveredBatch = unmaskBatch(last);
        }
      } catch {
        // Leave original tracker payload intact if transaction lookup fails
      }
    }
  }

  res.status(result.status).json(result.data);
});

// GET /api/data-packages — live bundle catalog (optional ?network=YELLO|TELECEL|AT_PREMIUM)
app.get('/api/data-packages', async (req, res) => {
  const rawNet = typeof req.query.network === 'string' ? req.query.network.trim() : '';
  let queryString = '';

  if (rawNet) {
    const mapped = NETWORK_CODE_MAP[rawNet];
    if (!mapped) {
      res.status(400).json({
        status: 'error',
        code: 'INVALID_NETWORK',
        message: 'Unsupported network filter. Use YELLO (MTN), TELECEL, or AT_PREMIUM (ATigo).',
      });
      return;
    }
    queryString = `?network=${encodeURIComponent(mapped)}`;
  }

  let result = await callDatamart(`/data-packages${queryString}`, 'GET');
  if (result.status === 404) {
    result = await callDatamart(
      `https://api.datamartgh.shop/api/data-packages${queryString}`,
      'GET'
    );
  }

  // Strip bundles hidden from the GigaMart storefront (e.g. MTN 100GB)
  const payload = result.data as Record<string, unknown> | null;
  if (result.status >= 200 && result.status < 300 && payload && payload.data) {
    const filterHidden = (code: string, list: unknown[]): unknown[] => {
      const upper = code.toUpperCase();
      const disp = toDisplayNetwork(upper);
      if (!disp) return list;
      return list.filter((item) => {
        if (!item || typeof item !== 'object') return true;
        const cap = Number((item as Record<string, unknown>).capacity);
        return !Number.isFinite(cap) || !isHiddenBundle(disp, cap);
      });
    };

    if (Array.isArray(payload.data)) {
      payload.data = payload.data.filter((item) => {
        if (!item || typeof item !== 'object') return true;
        const rec = item as Record<string, unknown>;
        const disp = toDisplayNetwork(String(rec.network ?? '').toUpperCase());
        const cap = Number(rec.capacity);
        return !disp || !Number.isFinite(cap) || !isHiddenBundle(disp, cap);
      });
    } else if (typeof payload.data === 'object') {
      const dataObj = payload.data as Record<string, unknown>;
      for (const [code, val] of Object.entries(dataObj)) {
        if (Array.isArray(val)) {
          dataObj[code] = filterHidden(code, val);
        }
      }
    }
  }

  res.status(result.status).json(result.data);
});

// GET /api/balance — live reseller wallet balance and account info
app.get('/api/balance', async (_req, res) => {
  let result = await callDatamart('/balance', 'GET');
  if (result.status === 404) {
    result = await callDatamart('https://api.datamartgh.shop/api/balance', 'GET');
  }

  res.status(result.status).json(result.data);
});

// --------------------------- Result Checkers API ---------------------------
// Uses separate base path: https://api.datamartgh.shop/api/checkers

app.get('/api/checkers/products', async (_req, res) => {
  const result = await callDatamart(`${DATAMART_CHECKERS_URL}/products`, 'GET');
  const checkerOverrides = adminStore.checkerPriceOverrides;
  if (
    result.status >= 200 &&
    result.status < 300 &&
    result.data &&
    Array.isArray(result.data.data) &&
    Object.keys(checkerOverrides).length > 0
  ) {
    result.data.data = result.data.data.map((item: unknown) => {
      if (!item || typeof item !== 'object') return item;
      const rec = item as Record<string, unknown>;
      const key = String(rec.name ?? '').trim().toUpperCase();
      const override = checkerOverrides[key];
      if (typeof override === 'number' && Number.isFinite(override) && override > 0) {
        return { ...rec, price: Number(override.toFixed(2)) };
      }
      return rec;
    });
  }
  res.status(result.status).json(result.data);
});

app.get('/api/checkers/balance', async (_req, res) => {
  const result = await callDatamart(`${DATAMART_CHECKERS_URL}/balance`, 'GET');
  res.status(result.status).json(result.data);
});

app.post('/api/checkers/validate-reference', async (req, res) => {
  const reference = String(req.body?.reference ?? '').trim();
  if (!reference || reference.length > 80 || !/^[A-Za-z0-9._:-]+$/.test(reference)) {
    res.status(400).json({
      status: 'error',
      message: 'Enter a valid reference string to check.',
    });
    return;
  }

  const result = await callDatamart(`${DATAMART_CHECKERS_URL}/validate-reference`, 'POST', {
    reference,
  });
  res.status(result.status).json(result.data);
});

app.post('/api/checkers/purchase', async (req, res) => {
  const checkerType = String(req.body?.checkerType ?? '').trim().toUpperCase();
  if (checkerType !== 'WAEC' && checkerType !== 'BECE') {
    res.status(400).json({
      status: 'error',
      message: 'Checker type must be WAEC or BECE.',
    });
    return;
  }

  const phoneNumber = normalizeGhPhone(req.body?.phoneNumber);
  if (!/^0\d{9}$/.test(phoneNumber)) {
    res.status(400).json({
      status: 'error',
      message: 'Enter a valid 10-digit Ghanaian phone number.',
    });
    return;
  }

  const payload: {
    checkerType: string;
    phoneNumber: string;
    ref?: string;
    skipSms?: boolean;
  } = {
    checkerType,
    phoneNumber,
    skipSms: Boolean(req.body?.skipSms),
  };

  const ref = typeof req.body?.ref === 'string' ? req.body.ref.trim() : '';
  if (ref) payload.ref = ref.slice(0, 64);

  const result = await callDatamart(`${DATAMART_CHECKERS_URL}/purchase`, 'POST', payload);
  res.status(result.status).json(result.data);
});

app.post('/api/checkers/bulk-purchase', async (req, res) => {
  const checkerType = String(req.body?.checkerType ?? '').trim().toUpperCase();
  if (checkerType !== 'WAEC' && checkerType !== 'BECE') {
    res.status(400).json({
      status: 'error',
      message: 'Checker type must be WAEC or BECE.',
    });
    return;
  }

  const phoneNumber = normalizeGhPhone(req.body?.phoneNumber);
  if (!/^0\d{9}$/.test(phoneNumber)) {
    res.status(400).json({
      status: 'error',
      message: 'Enter a valid 10-digit Ghanaian phone number.',
    });
    return;
  }

  const quantity = Number(req.body?.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
    res.status(400).json({
      status: 'error',
      message: 'Quantity must be a whole number between 1 and 20.',
    });
    return;
  }

  const payload: {
    checkerType: string;
    phoneNumber: string;
    quantity: number;
    ref?: string;
    skipSms?: boolean;
  } = {
    checkerType,
    phoneNumber,
    quantity,
    skipSms: Boolean(req.body?.skipSms),
  };

  const ref = typeof req.body?.ref === 'string' ? req.body.ref.trim() : '';
  if (ref) payload.ref = ref.slice(0, 64);

  const result = await callDatamart(`${DATAMART_CHECKERS_URL}/bulk-purchase`, 'POST', payload);
  res.status(result.status).json(result.data);
});

app.get('/api/checkers/order-status/:reference', async (req, res) => {
  const reference = String(req.params.reference ?? '').trim();
  if (!reference || reference.length > 80 || !/^[A-Za-z0-9._:-]+$/.test(reference)) {
    res.status(400).json({
      status: 'error',
      message: 'Enter a valid checker order reference.',
    });
    return;
  }

  const result = await callDatamart(
    `${DATAMART_CHECKERS_URL}/order-status/${encodeURIComponent(reference)}`,
    'GET'
  );
  res.status(result.status).json(result.data);
});

app.get('/api/checkers/purchase-history', async (req, res) => {
  const params = new URLSearchParams();
  if (req.query.page) params.set('page', String(req.query.page));
  if (req.query.limit) params.set('limit', String(req.query.limit));
  if (req.query.checkerType) params.set('checkerType', String(req.query.checkerType).toUpperCase());
  if (req.query.startDate) params.set('startDate', String(req.query.startDate));
  if (req.query.endDate) params.set('endDate', String(req.query.endDate));

  const qs = params.toString() ? `?${params.toString()}` : '';
  const result = await callDatamart(`${DATAMART_CHECKERS_URL}/purchase-history${qs}`, 'GET');
  res.status(result.status).json(result.data);
});

// --------------------------- Withdrawal API v1 ---------------------------
// Base: https://api.datamartgh.shop/api/developer/v1/withdrawals
// Admin-gated; mutating POST requests require HMAC-SHA256 signature over exact raw bytes.

// GET /api/withdrawals/meta/limits — MUST be registered before /:reference
app.get('/api/withdrawals/meta/limits', async (_req, res) => {
  const result = await callDatamart(`${DATAMART_WITHDRAWALS_URL}/meta/limits`, 'GET');
  res.status(result.status).json(result.data);
});

// GET /api/withdrawals — list withdrawals with optional status/date/range/pagination filters
app.get('/api/withdrawals', async (req, res) => {
  const params = new URLSearchParams();
  const allowedStatuses = new Set(['pending', 'processing', 'completed', 'failed', 'refunded']);

  if (typeof req.query.status === 'string') {
    const status = req.query.status.trim().toLowerCase();
    if (allowedStatuses.has(status)) {
      params.set('status', status);
    }
  }

  if (typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date.trim())) {
    params.set('date', req.query.date.trim());
  }

  if (typeof req.query.from === 'string' && req.query.from.trim().length > 0) {
    const fromVal = req.query.from.trim();
    if (/^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/.test(fromVal)) {
      params.set('from', fromVal);
    }
  }

  if (typeof req.query.to === 'string' && req.query.to.trim().length > 0) {
    const toVal = req.query.to.trim();
    if (/^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/.test(toVal)) {
      params.set('to', toVal);
    }
  }

  if (req.query.page !== undefined) {
    const page = Number(req.query.page);
    if (Number.isInteger(page) && page >= 1 && page <= 10000) {
      params.set('page', String(page));
    }
  }

  if (req.query.limit !== undefined) {
    const limit = Number(req.query.limit);
    if (Number.isInteger(limit) && limit >= 1 && limit <= 100) {
      params.set('limit', String(limit));
    }
  }

  const qs = params.toString() ? `?${params.toString()}` : '';
  const result = await callDatamart(`${DATAMART_WITHDRAWALS_URL}${qs}`, 'GET');
  res.status(result.status).json(result.data);
});

// GET /api/withdrawals/:reference — check withdrawal status (polls provider fresh when processing)
app.get('/api/withdrawals/:reference', async (req, res) => {
  const reference = String(req.params.reference ?? '').trim();
  if (!reference || reference.length > 80 || !/^[A-Za-z0-9._:-]+$/.test(reference)) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_REFERENCE',
      message: 'Enter a valid withdrawal reference (e.g. RSW-1744849000-A1B2C3D4).',
    });
    return;
  }

  const result = await callDatamart(
    `${DATAMART_WITHDRAWALS_URL}/${encodeURIComponent(reference)}`,
    'GET'
  );
  res.status(result.status).json(result.data);
});

// POST /api/withdrawals — create HMAC-signed MoMo payout with X-Idempotency-Key
app.post('/api/withdrawals', async (req, res) => {
  const apiKey = getApiKey();
  if (!apiKey) {
    res.status(503).json({
      status: 'error',
      code: 'MISSING_API_KEY',
      message:
        'DATAMART_API_KEY is not configured yet. Add it in AI Studio Secrets and restart the preview.',
    });
    return;
  }

  // Fail closed when signing secret is missing so we never trigger 5 invalid signatures (auto-disable)
  const signingSecret = getSigningSecret();
  if (!signingSecret) {
    res.status(503).json({
      status: 'error',
      code: 'MISSING_SIGNING_SECRET',
      message:
        'Add DATAMART_SIGNING_SECRET in AI Studio Secrets to enable HMAC-signed MoMo withdrawals.',
    });
    return;
  }

  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount < 10) {
    res.status(400).json({
      status: 'error',
      code: 'AMOUNT_TOO_SMALL',
      message: 'Minimum withdrawal amount is GHS 10.00.',
    });
    return;
  }
  if (amount > 50000) {
    res.status(400).json({
      status: 'error',
      code: 'AMOUNT_EXCEEDS_LIMIT',
      message: 'Amount exceeds the maximum single withdrawal limit (GHS 50,000).',
    });
    return;
  }

  const normalizedPhone = normalizeGhPhone(req.body?.phoneNumber);
  if (!/^0\d{9}$/.test(normalizedPhone)) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_PHONE',
      message: 'Enter a valid 10-digit Ghanaian Mobile Money number (e.g. 0541234567).',
    });
    return;
  }

  const rawNetwork = String(req.body?.network ?? '').trim().toUpperCase();
  const network = WITHDRAWAL_NETWORK_MAP[rawNetwork];
  if (!network) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_NETWORK',
      message: 'Unsupported network. Choose MTN, TELECEL, or AIRTELTIGO.',
    });
    return;
  }

  const payload: {
    amount: number;
    phoneNumber: string;
    network: 'MTN' | 'TELECEL' | 'AIRTELTIGO';
    recipientName?: string;
    clientRef?: string;
  } = {
    amount: Number(amount.toFixed(2)),
    phoneNumber: normalizedPhone,
    network,
  };

  const recipientName =
    typeof req.body?.recipientName === 'string' ? req.body.recipientName.trim() : '';
  if (recipientName) {
    payload.recipientName = recipientName.slice(0, 80);
  }

  const clientRef = typeof req.body?.clientRef === 'string' ? req.body.clientRef.trim() : '';
  if (clientRef) {
    if (!/^[A-Za-z0-9._:-]+$/.test(clientRef)) {
      res.status(400).json({
        status: 'error',
        code: 'INVALID_CLIENT_REF',
        message: 'Client reference can only contain letters, numbers, hyphens, underscores, colons, or dots.',
      });
      return;
    }
    payload.clientRef = clientRef.slice(0, 64);
  }

  const headerKey =
    typeof req.headers['x-idempotency-key'] === 'string'
      ? req.headers['x-idempotency-key'].trim()
      : '';
  const idempotencyKey =
    headerKey.length >= 8 && headerKey.length <= 128 && /^[A-Za-z0-9._:-]+$/.test(headerKey)
      ? headerKey
      : crypto.randomUUID();

  // Serialize EXACTLY once — HMAC signature must cover the exact bytes sent over HTTP
  const rawBody = JSON.stringify(payload);
  const timestamp = Date.now().toString();
  const signingPayload = `${timestamp}.POST.${DATAMART_WITHDRAWALS_PATH}.${rawBody}`;
  const signature = crypto
    .createHmac('sha256', signingSecret)
    .update(signingPayload)
    .digest('hex');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const apiSecret = process.env.DATAMART_API_SECRET?.trim();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-API-Key': apiKey,
      ...(apiSecret ? { 'X-API-Secret': apiSecret } : {}),
      'X-Idempotency-Key': idempotencyKey,
      'X-Timestamp': timestamp,
      'X-Signature': signature,
    };

    const response = await fetch(DATAMART_WITHDRAWALS_URL, {
      method: 'POST',
      headers,
      body: rawBody,
      signal: controller.signal,
    });

    const text = await response.text();
    let parsed: Record<string, unknown>;
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      parsed = {
        status: 'error',
        message: 'Unexpected response from DataMart Withdrawal API.',
      };
    }

    res.status(response.status).json(parsed);
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    res.status(503).json({
      status: 'error',
      code: 'WITHDRAWAL_UNAVAILABLE',
      message: isAbort
        ? 'Withdrawal request timed out. Safely retry using the SAME idempotency key — do not start a new payout.'
        : 'Unable to reach DataMart Withdrawal API right now. Safely retry with the same idempotency key.',
    });
  } finally {
    clearTimeout(timeout);
  }
});

// -------------------- Transactions & Referral Bonus API --------------------
// Base: https://api.datamartgh.shop/api/developer

// GET /api/transactions?page=1&limit=20 — paginated reseller transaction ledger
app.get('/api/transactions', async (req, res) => {
  const pageRaw = Number(req.query.page ?? 1);
  const limitRaw = Number(req.query.limit ?? 20);
  const page = Number.isInteger(pageRaw) && pageRaw >= 1 && pageRaw <= 10000 ? pageRaw : 1;
  const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 100 ? limitRaw : 20;

  const qs = `?page=${page}&limit=${limit}`;
  let result = await callDatamart(`/transactions${qs}`, 'GET');
  if (result.status === 404) {
    result = await callDatamart(`https://api.datamartgh.shop/api/transactions${qs}`, 'GET');
  }

  res.status(result.status).json(result.data);
});

// GET /api/purchase-history/:userId?page=1&limit=20 — detailed purchase records with balance tracking
app.get('/api/purchase-history/:userId', async (req, res) => {
  const userId = String(req.params.userId ?? '').trim();
  if (!userId || userId.length > 80 || !/^[A-Za-z0-9._:-]+$/.test(userId)) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_USER_ID',
      message: 'A valid DataMart user ID is required to fetch purchase history.',
    });
    return;
  }

  const pageRaw = Number(req.query.page ?? 1);
  const limitRaw = Number(req.query.limit ?? 20);
  const page = Number.isInteger(pageRaw) && pageRaw >= 1 && pageRaw <= 10000 ? pageRaw : 1;
  const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 100 ? limitRaw : 20;

  const encoded = encodeURIComponent(userId);
  const qs = `?page=${page}&limit=${limit}`;
  let result = await callDatamart(`/purchase-history/${encoded}${qs}`, 'GET');
  if (result.status === 404) {
    result = await callDatamart(
      `https://api.datamartgh.shop/api/purchase-history/${encoded}${qs}`,
      'GET'
    );
  }

  if (result.status >= 200 && result.status < 300 && result.data && typeof result.data === 'object') {
    const body = result.data as {
      data?:
        | Array<Record<string, unknown>>
        | {
            purchases?: Array<Record<string, unknown>>;
            history?: Array<Record<string, unknown>>;
            orders?: Array<Record<string, unknown>>;
          };
    };
    const items = Array.isArray(body.data)
      ? body.data
      : body.data?.purchases ?? body.data?.history ?? body.data?.orders ?? [];

    if (items.length > 0) {
      let index: { byPurchaseId: Map<string, string>; entries: UnmaskedPhoneEntry[] } | null =
        null;
      const needsUnmask = items.some((x) =>
        isMaskedOrIncompletePhone(x.phoneNumber ?? x.recipient)
      );
      if (needsUnmask) {
        try {
          index = await getUnmaskedPhoneIndex();
          const missingId = items.some((x) => {
            const pid = String(x._id ?? x.id ?? '').trim();
            return (
              pid &&
              isMaskedOrIncompletePhone(x.phoneNumber ?? x.recipient) &&
              !index!.byPurchaseId.has(pid)
            );
          });
          if (missingId && txPhoneCache && Date.now() - txPhoneCache.fetchedAt > 3_000) {
            index = await getUnmaskedPhoneIndex(true);
          }
        } catch {
          index = null;
        }
      }

      const enrichItem = (raw: Record<string, unknown>) => {
        const pid = String(raw._id ?? raw.id ?? '').trim();
        const rawPhone = String(raw.phoneNumber ?? raw.recipient ?? '').trim();
        const fullPhone =
          index && isMaskedOrIncompletePhone(rawPhone)
            ? resolveFullPhoneFromIndex(rawPhone, index, {
                purchaseId: pid || undefined,
                network: String(raw.network ?? ''),
                capacity: Number(raw.capacity ?? 0),
                createdAt: raw.createdAt ? String(raw.createdAt) : undefined,
              })
            : rawPhone;

        const ref =
          String(
            raw.orderReference ??
              raw.reference ??
              raw.geonetReference ??
              raw.originalReference ??
              ''
          ).trim() || undefined;
        const trackingId =
          raw.trackingId ?? raw.trackId ?? (raw.apiOrderId ? String(raw.apiOrderId) : undefined);

        return {
          ...raw,
          ...(fullPhone ? { phoneNumber: fullPhone } : {}),
          ...(ref ? { orderReference: ref, reference: ref } : {}),
          ...(trackingId !== undefined && trackingId !== null ? { trackingId } : {}),
        };
      };

      const enriched = items.map(enrichItem);
      if (Array.isArray(body.data)) {
        body.data = enriched;
      } else if (body.data?.purchases) {
        body.data.purchases = enriched;
      } else if (body.data?.history) {
        body.data.history = enriched;
      } else if (body.data?.orders) {
        body.data.orders = enriched;
      }
    }
  }

  res.status(result.status).json(result.data);
});

// POST /api/claim-referral-bonus — claims any pending referral bonuses for the account
app.post('/api/claim-referral-bonus', async (_req, res) => {
  let result = await callDatamart('/claim-referral-bonus', 'POST', {});
  if (result.status === 404) {
    result = await callDatamart('https://api.datamartgh.shop/api/claim-referral-bonus', 'POST', {});
  }

  res.status(result.status).json(result.data);
});

// ------------------------------- Webhooks API ------------------------------
// Receives DataMart order lifecycle events signed with X-DataMart-Signature (HMAC-SHA256).

app.post('/api/webhooks/datamart', (req, res) => {
  const secret = getWebhookSecret();
  if (!secret) {
    res.status(503).json({
      status: 'error',
      code: 'MISSING_WEBHOOK_SECRET',
      message: 'Add DATAMART_WEBHOOK_SECRET in AI Studio Secrets to accept verified webhooks.',
    });
    return;
  }

  const sigHeader = req.headers['x-datamart-signature'];
  const providedSig = typeof sigHeader === 'string' ? sigHeader.trim().toLowerCase() : '';
  if (!/^[a-f0-9]{64}$/.test(providedSig)) {
    res.status(401).json({ error: 'Invalid' });
    return;
  }

  const rawBody = (req as express.Request & { rawBody?: string }).rawBody ?? '';
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  const providedBuf = Buffer.from(providedSig, 'hex');
  const expectedBuf = Buffer.from(expectedSig, 'hex');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    res.status(401).json({ error: 'Invalid' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const eventHeader = req.headers['x-datamart-event'];
  const rawEvent =
    typeof body.event === 'string'
      ? body.event.trim().toLowerCase()
      : typeof eventHeader === 'string'
      ? eventHeader.trim().toLowerCase()
      : '';

  if (!ALLOWED_WEBHOOK_EVENTS.has(rawEvent)) {
    res.status(400).json({ error: 'Unsupported event' });
    return;
  }

  const rawData =
    body.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : {};
  const timestamp =
    typeof body.timestamp === 'string' && body.timestamp.trim()
      ? body.timestamp.trim()
      : new Date().toISOString();
  const orderReference = String(rawData.orderReference ?? '').trim().slice(0, 80);
  const eventId = `${orderReference || 'ORD'}-${rawEvent}-${timestamp}`;

  if (!webhookEvents.some((e) => e.id === eventId)) {
    webhookEvents.unshift({
      id: eventId,
      event: rawEvent,
      timestamp,
      receivedAt: new Date().toISOString(),
      data: {
        orderId: String(rawData.orderId ?? '').trim().slice(0, 80),
        orderReference,
        transactionId: String(rawData.transactionId ?? '').trim().slice(0, 120),
        phone: String(rawData.phone ?? '').trim().slice(0, 20),
        network: String(rawData.network ?? '').trim().slice(0, 24),
        capacity: Number.isFinite(Number(rawData.capacity)) ? Number(rawData.capacity) : 0,
        price: Number.isFinite(Number(rawData.price)) ? Number(rawData.price) : 0,
        status: String(rawData.status ?? rawEvent.replace('order.', '')).trim().slice(0, 32),
        createdAt: typeof rawData.createdAt === 'string' ? rawData.createdAt : undefined,
        updatedAt: typeof rawData.updatedAt === 'string' ? rawData.updatedAt : undefined,
      },
    });
    if (webhookEvents.length > 100) {
      webhookEvents.length = 100;
    }
  }

  res.json({ received: true });
});

app.get('/api/webhooks/events', (_req, res) => {
  res.json({
    status: 'success',
    data: {
      configured: getWebhookSecret() !== null,
      endpointPath: '/api/webhooks/datamart',
      supportedEvents: Array.from(ALLOWED_WEBHOOK_EVENTS),
      events: webhookEvents,
    },
  });
});

// --------------------------- Paystack Payment API --------------------------
// Secret key stays strictly in process.env.PAYSTACK_SECRET_KEY (sk_test_... or sk_live_...).

async function callPaystack(
  endpoint: string,
  method: 'GET' | 'POST',
  body?: unknown
): Promise<{ status: number; data: Record<string, unknown> }> {
  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    return {
      status: 503,
      data: {
        status: 'error',
        code: 'MISSING_PAYSTACK_KEY',
        message:
          'PAYSTACK_SECRET_KEY is not configured on the server. Add it in Environment Variables and redeploy.',
      },
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch(`${PAYSTACK_BASE_URL}${endpoint}`, {
      method,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const text = await response.text();
    let parsed: Record<string, unknown>;
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      parsed = { status: false, message: 'Unexpected response from Paystack.' };
    }

    return { status: response.status, data: parsed };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      status: 503,
      data: {
        status: 'error',
        code: 'PAYSTACK_UNAVAILABLE',
        message: isAbort
          ? 'Paystack request timed out. Please retry.'
          : 'Unable to reach Paystack right now. Please retry.',
      },
    };
  } finally {
    clearTimeout(timeout);
  }
}

// POST /api/paystack/initialize — create a Paystack GHS checkout session
app.post('/api/paystack/initialize', async (req, res) => {
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount < 5 || amount > 10000) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_AMOUNT',
      message: 'Enter a deposit amount between GHS 5.00 and GHS 10,000.00.',
    });
    return;
  }

  const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_EMAIL',
      message: 'Enter a valid email address for your Paystack receipt.',
    });
    return;
  }

  const method = req.body?.channel === 'card' ? 'card' : 'mobile_money';
  const phone = normalizeGhPhone(req.body?.phone);
  const reference = `DM-PS-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  const envAppUrl = process.env.APP_URL?.trim();
  const protoHeader = String(req.headers['x-forwarded-proto'] ?? 'https').split(',')[0].trim();
  const safeProto = protoHeader === 'http' ? 'http' : 'https';
  const hostHeader = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '').split(',')[0].trim();
  const isValidHost = Boolean(hostHeader && /^[A-Za-z0-9.-]+(:\d+)?$/.test(hostHeader));
  const callbackUrl = isValidHost
    ? `${safeProto}://${hostHeader}`
    : envAppUrl && /^https?:\/\//i.test(envAppUrl) && envAppUrl !== 'MY_APP_URL'
    ? envAppUrl
    : undefined;

  const includeFee = Boolean(req.body?.includeFee);
  const feeAmount = includeFee ? Number((amount * 0.03).toFixed(2)) : 0;
  const chargeAmount = Number((amount + feeAmount).toFixed(2));

  const payload: Record<string, unknown> = {
    email,
    amount: Math.round(chargeAmount * 100), // pesewas
    currency: 'GHS',
    reference,
    channels: method === 'card' ? ['card'] : ['mobile_money', 'card'],
    metadata: {
      source: 'datamart-gh-wallet',
      depositAmount: Number(amount.toFixed(2)),
      feeAmount,
      ...(phone && /^0\d{9}$/.test(phone) ? { phone } : {}),
    },
    ...(callbackUrl ? { callback_url: callbackUrl } : {}),
  };

  const result = await callPaystack('/transaction/initialize', 'POST', payload);
  const paystackData =
    result.data.data && typeof result.data.data === 'object'
      ? (result.data.data as Record<string, unknown>)
      : null;

  if (result.status >= 200 && result.status < 300 && result.data.status === true && paystackData) {
    res.json({
      status: 'success',
      data: {
        authorizationUrl: String(paystackData.authorization_url ?? ''),
        accessCode: String(paystackData.access_code ?? ''),
        reference: String(paystackData.reference ?? reference),
        amount: chargeAmount,
        depositAmount: Number(amount.toFixed(2)),
        feeAmount,
        currency: 'GHS',
        mode: getPaystackMode(),
      },
    });
    return;
  }

  res.status(result.status >= 400 ? result.status : 400).json({
    status: 'error',
    code: typeof result.data.code === 'string' ? result.data.code : 'PAYSTACK_INIT_FAILED',
    message:
      typeof result.data.message === 'string' && result.data.message
        ? result.data.message
        : 'Could not start Paystack checkout.',
  });
});

// GET /api/paystack/verify/:reference — server-side transaction verification
app.get('/api/paystack/verify/:reference', async (req, res) => {
  const reference = String(req.params.reference ?? '').trim();
  if (!reference || reference.length < 4 || reference.length > 100 || !/^[A-Za-z0-9._-]+$/.test(reference)) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_REFERENCE',
      message: 'Enter a valid Paystack transaction reference.',
    });
    return;
  }

  const result = await callPaystack(`/transaction/verify/${encodeURIComponent(reference)}`, 'GET');
  const paystackData =
    result.data.data && typeof result.data.data === 'object'
      ? (result.data.data as Record<string, unknown>)
      : null;

  if (result.status >= 200 && result.status < 300 && result.data.status === true && paystackData) {
    const paystackStatus = String(paystackData.status ?? '').toLowerCase();
    const currency = String(paystackData.currency ?? '').toUpperCase();
    const amountGhs = Number(paystackData.amount ?? 0) / 100;
    const paid = paystackStatus === 'success' && currency === 'GHS' && Number.isFinite(amountGhs) && amountGhs > 0;
    const customer =
      paystackData.customer && typeof paystackData.customer === 'object'
        ? (paystackData.customer as Record<string, unknown>)
        : {};

    const metadata =
      paystackData.metadata && typeof paystackData.metadata === 'object'
        ? (paystackData.metadata as Record<string, unknown>)
        : {};
    const metaDeposit = Number(metadata.depositAmount);
    const metaFee = Number(metadata.feeAmount);
    const creditAmount =
      Number.isFinite(metaDeposit) && metaDeposit > 0 && metaDeposit <= amountGhs + 0.01
        ? Number(metaDeposit.toFixed(2))
        : Number(amountGhs.toFixed(2));
    const resolvedFee =
      Number.isFinite(metaFee) && metaFee >= 0
        ? Number(metaFee.toFixed(2))
        : Number(Math.max(0, amountGhs - creditAmount).toFixed(2));

    res.json({
      status: 'success',
      data: {
        reference: String(paystackData.reference ?? reference),
        paid,
        paystackStatus,
        amount: creditAmount,
        totalPaid: Number(amountGhs.toFixed(2)),
        feeAmount: resolvedFee,
        currency,
        channel: String(paystackData.channel ?? ''),
        gatewayResponse: String(paystackData.gateway_response ?? ''),
        paidAt: typeof paystackData.paid_at === 'string' ? paystackData.paid_at : undefined,
        customerEmail: typeof customer.email === 'string' ? customer.email : undefined,
        mode: getPaystackMode(),
      },
    });
    return;
  }

  res.status(result.status >= 400 ? result.status : 400).json({
    status: 'error',
    code: typeof result.data.code === 'string' ? result.data.code : 'PAYSTACK_VERIFY_FAILED',
    message:
      typeof result.data.message === 'string' && result.data.message
        ? result.data.message
        : 'Could not verify this Paystack payment.',
  });
});

// POST /api/webhooks/paystack — HMAC-SHA512 verified Paystack webhook receiver
app.post('/api/webhooks/paystack', (req, res) => {
  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    res.status(503).json({ status: 'error', code: 'MISSING_PAYSTACK_KEY' });
    return;
  }

  const sigHeader = req.headers['x-paystack-signature'];
  const providedSig = typeof sigHeader === 'string' ? sigHeader.trim().toLowerCase() : '';
  if (!/^[a-f0-9]{128}$/.test(providedSig)) {
    res.status(401).json({ error: 'Invalid signature' });
    return;
  }

  const rawBody = (req as express.Request & { rawBody?: string }).rawBody ?? '';
  const expectedSig = crypto
    .createHmac('sha512', secretKey)
    .update(rawBody)
    .digest('hex');

  const providedBuf = Buffer.from(providedSig, 'hex');
  const expectedBuf = Buffer.from(expectedSig, 'hex');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    res.status(401).json({ error: 'Invalid signature' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const event = typeof body.event === 'string' ? body.event : '';
  const data =
    body.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : {};
  const reference = String(data.reference ?? '').trim();

  if (event === 'charge.success' && reference && !paystackWebhookEvents.some((e) => e.reference === reference)) {
    paystackWebhookEvents.unshift({
      reference,
      event,
      amount: Number(data.amount ?? 0) / 100,
      currency: String(data.currency ?? 'GHS').toUpperCase(),
      paidAt: typeof data.paid_at === 'string' ? data.paid_at : new Date().toISOString(),
      receivedAt: new Date().toISOString(),
    });
    if (paystackWebhookEvents.length > 100) {
      paystackWebhookEvents.length = 100;
    }

    // Automatically fulfill customer data orders even if they closed their browser tab
    if (pendingCustomerOrders.has(reference)) {
      void fulfillCustomerOrder(reference);
    }
  }

  res.sendStatus(200);
});

// --------------- Customer Checkout: Pay First, Wholesale Fulfill ---------------
// Customer pays the server-enforced retail price (e.g. GHS 6.00) on Paystack.
// Only AFTER server-side Paystack verification succeeds does the server call
// DataMart's purchase API (gateway: 'wallet'), which deducts ONLY wholesale (e.g. ₵3.99).

const FALLBACK_WHOLESALE_PRICES: Record<string, number> = {
  // MTN
  'MTN:1': 3.99,
  'MTN:2': 8.0,
  'MTN:3': 12.0,
  'MTN:4': 16.0,
  'MTN:5': 20.0,
  'MTN:6': 23.7,
  'MTN:8': 31.6,
  'MTN:10': 40.0,
  'MTN:15': 59.25,
  'MTN:20': 79.0,
  'MTN:25': 96.0,
  'MTN:30': 118.0,
  'MTN:40': 158.0,
  'MTN:50': 197.0,
  // ATigo (AT iShare)
  'ATIGO:1': 3.85,
  'ATIGO:2': 7.9,
  'ATIGO:3': 11.6,
  'ATIGO:4': 15.35,
  'ATIGO:5': 19.1,
  'ATIGO:6': 23.05,
  'ATIGO:8': 30.7,
  'ATIGO:10': 38.5,
  'ATIGO:12': 45.8,
  'ATIGO:15': 57.25,
  'ATIGO:25': 95.0,
  'ATIGO:30': 115.0,
  'ATIGO:40': 151.0,
  'ATIGO:50': 190.0,
  // Telecel
  'TELECEL:10': 38.5,
  'TELECEL:15': 57.75,
  'TELECEL:20': 77.0,
  'TELECEL:25': 96.25,
  'TELECEL:30': 115.5,
  'TELECEL:35': 134.75,
  'TELECEL:40': 154.0,
  'TELECEL:45': 173.25,
  'TELECEL:50': 192.5,
  'TELECEL:100': 385.0,
};

const NETWORK_PREFIXES: Record<'MTN' | 'ATigo' | 'Telecel', string[]> = {
  MTN: ['024', '025', '053', '054', '055', '059'],
  ATigo: ['026', '027', '056', '057'],
  Telecel: ['020', '050'],
};

function toDisplayNetwork(apiNetwork: string): 'MTN' | 'ATigo' | 'Telecel' | null {
  switch (apiNetwork.toUpperCase()) {
    case 'YELLO':
    case 'MTN':
      return 'MTN';
    case 'TELECEL':
      return 'Telecel';
    case 'AT_PREMIUM':
    case 'ATIGO':
    case 'AT':
      return 'ATigo';
    default:
      return null;
  }
}

function getRetailMarkupPercent(): number {
  const raw = Number(process.env.RETAIL_MARKUP_PERCENT ?? '');
  if (!Number.isFinite(raw) || raw < 0) return 0;
  return Math.min(raw, 500);
}

function getRetailPriceOverrides(): Map<string, number> {
  const overrides = new Map<string, number>();
  const raw = process.env.RETAIL_PRICE_OVERRIDES?.trim();
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        for (const [key, value] of Object.entries(parsed)) {
          const num = Number(value);
          if (Number.isFinite(num) && num > 0 && num <= 10000) {
            overrides.set(key.trim().toUpperCase(), Number(num.toFixed(2)));
          }
        }
      }
    } catch {
      // Ignore malformed override JSON and fall back to markup/wholesale
    }
  }
  // Admin panel manual overrides always take highest priority
  for (const [key, value] of Object.entries(adminStore.retailPriceOverrides)) {
    const num = Number(value);
    if (Number.isFinite(num) && num > 0 && num <= 100000) {
      overrides.set(key.trim().toUpperCase(), Number(num.toFixed(2)));
    }
  }
  return overrides;
}

const FIREBASE_PROJECT_ID =
  (process.env.FIREBASE_PROJECT_ID || 'gigamart-26c26').trim() || 'gigamart-26c26';

let firebasePricingCache: {
  fetchedAt: number;
  bundlePrices: Record<string, number>;
  checkerPrices: Record<string, number>;
} = {
  fetchedAt: 0,
  bundlePrices: {},
  checkerPrices: {},
};

function parseFirestoreNumber(val: unknown): number | null {
  if (!val || typeof val !== 'object') return null;
  const field = val as Record<string, unknown>;
  const raw =
    field.doubleValue !== undefined
      ? field.doubleValue
      : field.integerValue !== undefined
      ? field.integerValue
      : field.stringValue;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0 || num > 100_000) return null;
  return Number(num.toFixed(2));
}

function parseFirestorePriceMap(field: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!field || typeof field !== 'object') return out;
  const mapValue = (field as Record<string, unknown>).mapValue;
  if (!mapValue || typeof mapValue !== 'object') return out;
  const fields = (mapValue as Record<string, unknown>).fields;
  if (!fields || typeof fields !== 'object') return out;
  for (const [k, v] of Object.entries(fields as Record<string, unknown>)) {
    const num = parseFirestoreNumber(v);
    if (num !== null) {
      out[k.trim().toUpperCase()] = num;
    }
  }
  return out;
}

function invalidateFirebasePricingCache() {
  firebasePricingCache.fetchedAt = 0;
}

async function getFirebaseGlobalPricing(forceFresh = false): Promise<{
  bundlePrices: Record<string, number>;
  checkerPrices: Record<string, number>;
}> {
  const now = Date.now();
  if (!forceFresh && now - firebasePricingCache.fetchedAt < 10_000) {
    return {
      bundlePrices: firebasePricingCache.bundlePrices,
      checkerPrices: firebasePricingCache.checkerPrices,
    };
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_PROJECT_ID
  )}/databases/(default)/documents/appConfig/pricing`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    }).finally(() => clearTimeout(timer));

    if (!res.ok) {
      return {
        bundlePrices: firebasePricingCache.bundlePrices,
        checkerPrices: firebasePricingCache.checkerPrices,
      };
    }
    const json = (await res.json()) as { fields?: Record<string, unknown> };
    const fields = json.fields && typeof json.fields === 'object' ? json.fields : {};
    const bundlePrices = parseFirestorePriceMap(fields.bundlePrices);
    const checkerPrices = parseFirestorePriceMap(fields.checkerPrices);
    firebasePricingCache = { fetchedAt: now, bundlePrices, checkerPrices };
    return { bundlePrices, checkerPrices };
  } catch {
    return {
      bundlePrices: firebasePricingCache.bundlePrices,
      checkerPrices: firebasePricingCache.checkerPrices,
    };
  }
}

async function resolveAccountVipStatus(
  accountIdRaw: unknown,
  authHeaderRaw: unknown
): Promise<boolean> {
  const accountId = sanitizeAccountId(accountIdRaw);
  if (!accountId) return false;

  if (adminStore.accounts[accountId]?.isVip === true) {
    return true;
  }

  const headerStr = typeof authHeaderRaw === 'string' ? authHeaderRaw.trim() : '';
  const bearerToken = headerStr.toLowerCase().startsWith('bearer ')
    ? headerStr.slice(7).trim()
    : headerStr;

  // Ignore local Express admin tokens; require a Firebase ID token (JWT has 2 dots)
  if (bearerToken && bearerToken.split('.').length === 3) {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      FIREBASE_PROJECT_ID
    )}/databases/(default)/documents/users/${encodeURIComponent(accountId)}`;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${bearerToken}`,
        },
      }).finally(() => clearTimeout(timer));

      if (res.ok) {
        const json = (await res.json()) as {
          fields?: Record<string, { booleanValue?: boolean }>;
        };
        const isVip = json.fields?.isVip?.booleanValue === true;
        if (adminStore.accounts[accountId]) {
          adminStore.accounts[accountId].isVip = isVip;
          saveAdminStore();
        }
        return isVip;
      }
    } catch {
      // Fall back to server store if Firestore check fails transiently
    }
  }

  return Boolean(adminStore.accounts[accountId]?.isVip);
}

function lookupBundleOverridePrice(
  priceKey: string,
  source: Record<string, number>
): number | null {
  const upper = priceKey.trim().toUpperCase();
  const candidates = [upper];
  if (upper.startsWith('ATIGO:')) {
    const cap = upper.slice('ATIGO:'.length);
    candidates.push(`AT_PREMIUM:${cap}`, `AT:${cap}`);
  } else if (upper.startsWith('MTN:')) {
    const cap = upper.slice('MTN:'.length);
    candidates.push(`YELLO:${cap}`);
  }
  for (const key of candidates) {
    const val = source[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0 && val <= 100_000) {
      return Number(val.toFixed(2));
    }
  }
  return null;
}

let wholesaleCache: { fetchedAt: number; prices: Map<string, number> } = {
  fetchedAt: 0,
  prices: new Map(),
};

async function getWholesalePricesMap(): Promise<Map<string, number>> {
  const merged = new Map<string, number>(Object.entries(FALLBACK_WHOLESALE_PRICES));
  const now = Date.now();
  if (now - wholesaleCache.fetchedAt < 5 * 60 * 1000 && wholesaleCache.prices.size > 0) {
    for (const [k, v] of wholesaleCache.prices.entries()) merged.set(k, v);
    return merged;
  }

  if (!getApiKey()) {
    return merged;
  }

  try {
    const result = await callDatamart('/data-packages', 'GET');
    if (result.status >= 200 && result.status < 300 && result.data.status === 'success') {
      const liveMap = new Map<string, number>();
      const rawData = result.data.data;
      const ingest = (code: string, items: unknown[]) => {
        const display = toDisplayNetwork(code);
        if (!display) return;
        const prefixKey = display === 'ATigo' ? 'ATIGO' : display.toUpperCase();
        for (const item of items) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          const cap = Number(rec.capacity);
          const price = Number(rec.price);
          if (Number.isFinite(cap) && cap > 0 && Number.isFinite(price) && price > 0) {
            liveMap.set(`${prefixKey}:${cap}`, Number(price.toFixed(2)));
          }
        }
      };
      if (Array.isArray(rawData)) {
        for (const item of rawData) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          ingest(String(rec.network ?? ''), [rec]);
        }
      } else if (rawData && typeof rawData === 'object') {
        for (const [code, list] of Object.entries(rawData as Record<string, unknown>)) {
          if (Array.isArray(list)) ingest(code, list);
        }
      }
      if (liveMap.size > 0) {
        wholesaleCache = { fetchedAt: now, prices: liveMap };
        for (const [k, v] of liveMap.entries()) merged.set(k, v);
      }
    }
  } catch {
    // Keep fallback prices if DataMart package lookup fails momentarily
  }

  return merged;
}

function computeRetailFromWholesale(
  priceKey: string,
  wholesalePrice: number,
  markupPercent: number,
  overrides: Map<string, number>,
  firebaseBundleOverrides: Record<string, number> = {}
): number {
  // 1. Live Firestore appConfig/pricing written by the Admin Panel (persists across Vercel instances)
  const fbOverride = lookupBundleOverridePrice(priceKey, firebaseBundleOverrides);
  if (fbOverride !== null) {
    return fbOverride;
  }
  // 2. Local server adminStore override (preview/local fallback)
  const manualAdminOverride = adminStore.retailPriceOverrides[priceKey];
  if (
    typeof manualAdminOverride === 'number' &&
    Number.isFinite(manualAdminOverride) &&
    manualAdminOverride > 0 &&
    manualAdminOverride <= 100000
  ) {
    return Number(manualAdminOverride.toFixed(2));
  }
  // 3. Env override map
  const override = overrides.get(priceKey);
  if (override !== undefined && override >= wholesalePrice) {
    return Number(override.toFixed(2));
  }
  // 4. Default wholesale + markup
  const computed = Number((wholesalePrice * (1 + markupPercent / 100)).toFixed(2));
  return computed >= wholesalePrice ? computed : wholesalePrice;
}

interface PendingCustomerOrder {
  reference: string;
  apiNetwork: string;
  displayNetwork: 'MTN' | 'ATigo' | 'Telecel';
  capacity: number;
  phoneNumber: string;
  email: string;
  channel: 'mobile_money' | 'card';
  retailPrice: number;
  expectedWholesalePrice: number;
  datamartIdempotencyKey: string;
  status: 'awaiting_payment' | 'fulfilling' | 'fulfilled' | 'failed' | 'paused';
  paidAmount?: number;
  actualWholesaleCharged?: number;
  profit?: number;
  datamartOrderRef?: string;
  purchaseId?: string;
  orderStatus?: string;
  balanceAfter?: number;
  errorMessage?: string;
  createdAt: string;
  fulfilledAt?: string;
  flagged?: boolean;
  matchedOrderRef?: string;
}

const pendingCustomerOrders = new Map<string, PendingCustomerOrder>();

function pruneCustomerOrders() {
  if (pendingCustomerOrders.size <= 500) return;
  const keys = Array.from(pendingCustomerOrders.keys());
  for (let i = 0; i < keys.length - 500; i += 1) {
    pendingCustomerOrders.delete(keys[i]);
  }
}

function buildOrderSummary(order: PendingCustomerOrder) {
  return {
    reference: order.reference,
    network: order.displayNetwork,
    capacity: order.capacity,
    phoneNumber: order.phoneNumber,
    email: order.email,
    status: order.status,
    retailPrice: order.retailPrice,
    paidAmount: order.paidAmount ?? order.retailPrice,
    wholesaleCost: order.actualWholesaleCharged ?? order.expectedWholesalePrice,
    profit:
      order.profit ??
      Number(
        ((order.paidAmount ?? order.retailPrice) - (order.actualWholesaleCharged ?? order.expectedWholesalePrice)).toFixed(2)
      ),
    orderReference: order.datamartOrderRef,
    purchaseId: order.purchaseId,
    orderStatus:
      order.status === 'paused'
        ? 'paused'
        : order.orderStatus || (order.status === 'fulfilled' ? 'processing' : order.status),
    balanceAfter: order.balanceAfter,
    createdAt: order.createdAt,
    fulfilledAt: order.fulfilledAt,
    errorMessage: order.errorMessage,
    flagged: order.flagged || order.status === 'paused',
    matchedOrderRef: order.matchedOrderRef,
  };
}

function getSafeCallbackUrl(req: express.Request): string | undefined {
  const envAppUrl = process.env.APP_URL?.trim();
  const protoHeader = String(req.headers['x-forwarded-proto'] ?? 'https').split(',')[0].trim();
  const safeProto = protoHeader === 'http' ? 'http' : 'https';
  const hostHeader = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '').split(',')[0].trim();
  if (hostHeader && /^[A-Za-z0-9.-]+(:\d+)?$/.test(hostHeader)) {
    return `${safeProto}://${hostHeader}`;
  }
  if (envAppUrl && /^https?:\/\//i.test(envAppUrl) && envAppUrl !== 'MY_APP_URL') {
    return envAppUrl;
  }
  return undefined;
}

async function fulfillCustomerOrder(reference: string): Promise<{
  ok: boolean;
  status: number;
  code?: string;
  message?: string;
  alreadyFulfilled?: boolean;
  data?: ReturnType<typeof buildOrderSummary>;
}> {
  let order = pendingCustomerOrders.get(reference);

  // Idempotent return: never buy data from DataMart twice for the same payment
  if (order?.status === 'fulfilled') {
    return {
      ok: true,
      status: 200,
      alreadyFulfilled: true,
      data: buildOrderSummary(order),
    };
  }

  // Concurrency lock: block duplicate simultaneous calls (webhook + redirect + button)
  if (order?.status === 'fulfilling') {
    return {
      ok: false,
      status: 409,
      code: 'FULFILLMENT_IN_PROGRESS',
      message: 'Payment received — your bundle is being delivered now. Please wait a moment.',
    };
  }

  // 1. Strictly verify payment server-side with Paystack BEFORE calling DataMart
  const verifyResult = await callPaystack(`/transaction/verify/${encodeURIComponent(reference)}`, 'GET');
  const paystackData =
    verifyResult.data.data && typeof verifyResult.data.data === 'object'
      ? (verifyResult.data.data as Record<string, unknown>)
      : null;

  if (verifyResult.status < 200 || verifyResult.status >= 300 || verifyResult.data.status !== true || !paystackData) {
    return {
      ok: false,
      status: verifyResult.status >= 400 ? verifyResult.status : 400,
      code: 'PAYSTACK_VERIFY_FAILED',
      message:
        typeof verifyResult.data.message === 'string' && verifyResult.data.message
          ? verifyResult.data.message
          : 'Could not verify payment with Paystack yet. Please retry in a moment.',
    };
  }

  if (!order) {
    const meta =
      paystackData.metadata && typeof paystackData.metadata === 'object'
        ? (paystackData.metadata as Record<string, unknown>)
        : null;
    if (!meta || meta.order_type !== 'customer_data_order') {
      return {
        ok: false,
        status: 404,
        code: 'ORDER_NOT_FOUND',
        message: 'No pending customer order matched that payment reference.',
      };
    }
    const rawNet = String(meta.network ?? '').trim();
    const mappedNet = NETWORK_CODE_MAP[rawNet] ?? NETWORK_CODE_MAP[String(meta.api_network ?? '').trim()];
    const displayNet = mappedNet ? toDisplayNetwork(mappedNet) : null;
    const capNum = Number(meta.capacity_gb ?? 0);
    const phoneNum = normalizeGhPhone(meta.phone_number);
    const bundlePrice = Number(meta.bundle_price ?? 0);
    const feeAmount = Number(meta.fee_amount ?? 0);
    const expectedRetail = Number((bundlePrice + (Number.isFinite(feeAmount) ? feeAmount : 0)).toFixed(2));
    if (!mappedNet || !displayNet || !Number.isFinite(capNum) || capNum <= 0 || !/^0\d{9}$/.test(phoneNum) || !Number.isFinite(expectedRetail) || expectedRetail <= 0) {
      return {
        ok: false,
        status: 404,
        code: 'ORDER_NOT_FOUND',
        message: 'Order details could not be recovered from that payment reference.',
      };
    }
    const customerObj =
      paystackData.customer && typeof paystackData.customer === 'object'
        ? (paystackData.customer as Record<string, unknown>)
        : null;
    order = {
      reference,
      apiNetwork: mappedNet,
      displayNetwork: displayNet,
      capacity: capNum,
      phoneNumber: phoneNum,
      email: String(customerObj?.email ?? '').trim(),
      channel: paystackData.channel === 'card' ? 'card' : 'mobile_money',
      retailPrice: expectedRetail,
      expectedWholesalePrice: Number.isFinite(Number(meta.expected_wholesale))
        ? Number(meta.expected_wholesale)
        : bundlePrice,
      datamartIdempotencyKey:
        typeof meta.idempotency_key === 'string' && meta.idempotency_key
          ? meta.idempotency_key
          : `dm-ord-${crypto.createHash('sha256').update(reference).digest('hex').slice(0, 24)}`,
      status: 'awaiting_payment',
      createdAt: String(paystackData.created_at ?? new Date().toISOString()),
    };
    pendingCustomerOrders.set(reference, order);
    pruneCustomerOrders();
  }

  const paystackStatus = String(paystackData.status ?? '').toLowerCase();
  const currency = String(paystackData.currency ?? '').toUpperCase();
  const paidPesewas = Number(paystackData.amount ?? 0);
  const expectedPesewas = Math.round(order.retailPrice * 100);

  if (paystackStatus !== 'success') {
    return {
      ok: false,
      status: 402,
      code: 'PAYMENT_NOT_COMPLETE',
      message: `Payment status is "${paystackStatus || 'pending'}". Complete payment on Paystack first.`,
    };
  }

  if (currency !== 'GHS' || !Number.isFinite(paidPesewas) || paidPesewas < expectedPesewas) {
    return {
      ok: false,
      status: 400,
      code: 'PAYMENT_MISMATCH',
      message: `Verified amount (${currency} ${(paidPesewas / 100).toFixed(2)}) is below the required GHS ${order.retailPrice.toFixed(2)}.`,
    };
  }

  const paidGhs = Number((paidPesewas / 100).toFixed(2));
  order.paidAmount = paidGhs;

  if (!getApiKey()) {
    order.status = 'failed';
    order.errorMessage = 'Payment verified, but DATAMART_API_KEY is missing on the server.';
    return {
      ok: false,
      status: 503,
      code: 'MISSING_API_KEY',
      message: 'Payment verified, but DATAMART_API_KEY is not configured yet. Add it in Secrets to deliver automatically.',
      data: buildOrderSummary(order),
    };
  }

  // Duplicate protection BEFORE calling DataMart for MoMo Direct orders too
  if (order.status === 'paused') {
    return {
      ok: true,
      status: 200,
      alreadyFulfilled: false,
      data: buildOrderSummary(order),
    };
  }
  const dupMoMoMatch = findRecentDuplicateOrder(
    order.displayNetwork,
    order.capacity,
    order.phoneNumber
  );
  if (dupMoMoMatch && dupMoMoMatch.orderRef !== order.reference) {
    order.status = 'paused';
    order.flagged = true;
    order.matchedOrderRef = dupMoMoMatch.orderRef;
    order.paidAmount = paidGhs;
    order.orderStatus = 'paused';
    order.errorMessage =
      'This order was flagged automatically as a duplicate and paused before processing. Please contact customer support.';
    recordFlaggedOrder({
      id: order.reference,
      orderReference: order.reference,
      network: order.displayNetwork,
      apiNetwork: order.apiNetwork,
      capacity: order.capacity,
      phoneNumber: order.phoneNumber,
      amount: paidGhs,
      wholesaleCost: order.expectedWholesalePrice,
      paymentMethod: 'momo',
      paystackReference: order.reference,
      status: 'paused',
      matchedOrderRef: dupMoMoMatch.orderRef,
      reason: `Duplicate MoMo order detected within 10 minutes (${order.displayNetwork} ${order.capacity}GB to ${order.phoneNumber}).`,
      idempotencyKey: order.datamartIdempotencyKey,
      createdAt: order.createdAt || new Date().toISOString(),
      customerEmail: order.email || undefined,
    });
    return {
      ok: true,
      status: 200,
      alreadyFulfilled: false,
      data: buildOrderSummary(order),
    };
  }

  // Acquire lock synchronously before the DataMart await
  order.status = 'fulfilling';
  order.errorMessage = undefined;

  // 2. Call DataMart purchase using gateway: 'wallet'.
  //    DataMart automatically deducts ONLY its wholesale price (e.g. GHS 3.99),
  //    leaving the customer's retail markup inside your Paystack account.
  const purchasePayload = {
    phoneNumber: order.phoneNumber,
    network: order.apiNetwork,
    capacity: String(order.capacity),
    gateway: 'wallet',
  };

  let dmResult = await callDatamart(DATAMART_PURCHASE_URL, 'POST', purchasePayload, {
    'X-Idempotency-Key': order.datamartIdempotencyKey,
  });

  if (dmResult.status === 404) {
    dmResult = await callDatamart('/purchase', 'POST', purchasePayload, {
      'X-Idempotency-Key': order.datamartIdempotencyKey,
    });
  }

  const dmData =
    dmResult.data.data && typeof dmResult.data.data === 'object'
      ? (dmResult.data.data as Record<string, unknown>)
      : null;

  // Update independent availability state for this order's network/bundle only
  recordNetworkPurchaseOutcome(order.displayNetwork, dmResult.status, dmResult.data, order.capacity);

  if (dmResult.status >= 200 && dmResult.status < 300 && dmResult.data.status === 'success' && dmData) {
    const actualWholesale = Number.isFinite(Number(dmData.price))
      ? Number(Number(dmData.price).toFixed(2))
      : order.expectedWholesalePrice;
    order.status = 'fulfilled';
    order.actualWholesaleCharged = actualWholesale;
    order.profit = Number((paidGhs - actualWholesale).toFixed(2));
    order.datamartOrderRef = String(dmData.orderReference ?? '');
    order.purchaseId = String(dmData.purchaseId ?? '');
    order.orderStatus = String(dmData.orderStatus ?? 'processing');
    order.balanceAfter = Number.isFinite(Number(dmData.balanceAfter))
      ? Number(Number(dmData.balanceAfter).toFixed(2))
      : undefined;
    order.fulfilledAt = new Date().toISOString();
    recordOrderFingerprint(
      order.displayNetwork,
      order.capacity,
      order.phoneNumber,
      order.datamartOrderRef || order.reference
    );

    return {
      ok: true,
      status: 200,
      alreadyFulfilled: false,
      data: buildOrderSummary(order),
    };
  }

  // Keep order retryable with the SAME datamartIdempotencyKey
  order.status = 'failed';
  const rawFulfillMsg = typeof dmResult.data.message === 'string' ? dmResult.data.message : '';
  const rawFulfillCode = typeof dmResult.data.code === 'string' ? dmResult.data.code : '';
  const fulfillBalanceLow =
    rawFulfillCode === 'INSUFFICIENT_BALANCE' ||
    /insufficient\s+(?:wallet\s+)?balance/i.test(rawFulfillMsg);
  order.errorMessage = fulfillBalanceLow
    ? 'Delivery is temporarily queued while our line is restocked. Your payment is safe and will be retried shortly.'
    : rawFulfillMsg ||
      'Delivery could not complete yet. Your payment is safe and can be retried safely.';

  return {
    ok: false,
    status: fulfillBalanceLow ? 503 : dmResult.status >= 400 ? dmResult.status : 502,
    code: fulfillBalanceLow
      ? 'SERVICE_WALLET_LOW'
      : rawFulfillCode || 'FULFILLMENT_FAILED',
    message: `Payment of GHS ${paidGhs.toFixed(2)} verified (Ref: ${reference}), but delivery could not complete yet: ${order.errorMessage}`,
    data: buildOrderSummary(order),
  };
}

// GET /api/customer-orders/pricing — public server-enforced retail prices (returns wholesalePrices ONLY to verified VIP accounts)
app.get('/api/customer-orders/pricing', async (req, res) => {
  const [wholesaleMap, fbPricing, isVip] = await Promise.all([
    getWholesalePricesMap(),
    getFirebaseGlobalPricing(false),
    resolveAccountVipStatus(
      req.query.accountId,
      req.headers['x-firebase-id-token'] || req.headers.authorization
    ),
  ]);
  const markupPercent = getRetailMarkupPercent();
  const overrides = getRetailPriceOverrides();
  const retailPrices: Record<string, number> = {};
  const wholesalePrices: Record<string, number> = {};

  for (const [key, wholesale] of wholesaleMap.entries()) {
    retailPrices[key] = computeRetailFromWholesale(
      key,
      wholesale,
      markupPercent,
      overrides,
      fbPricing.bundlePrices
    );
    if (isVip) {
      wholesalePrices[key] = Number(wholesale.toFixed(2));
    }
  }
  for (const [key, overridePrice] of overrides.entries()) {
    if (!(key in retailPrices)) {
      retailPrices[key] = overridePrice;
    }
  }
  // Ensure every admin-configured Firestore price is included
  for (const [key, fbPrice] of Object.entries(fbPricing.bundlePrices)) {
    retailPrices[key] = fbPrice;
  }

  const mergedCheckerPrices: Record<string, number> = {
    ...adminStore.checkerPriceOverrides,
    ...fbPricing.checkerPrices,
  };

  res.json({
    status: 'success',
    data: {
      markupPercent,
      hasCustomOverrides:
        overrides.size > 0 ||
        Object.keys(fbPricing.bundlePrices).length > 0 ||
        Object.keys(mergedCheckerPrices).length > 0,
      prices: retailPrices,
      checkerPrices: mergedCheckerPrices,
      ...(isVip ? { isVip: true, wholesalePrices } : { isVip: false }),
    },
  });
});

// POST /api/customer-orders/initialize — start Paystack checkout for a data bundle at server retail price
app.post('/api/customer-orders/initialize', async (req, res) => {
  const mappedNetwork = NETWORK_CODE_MAP[String(req.body?.network ?? '').trim()];
  const displayNetwork = mappedNetwork ? toDisplayNetwork(mappedNetwork) : null;
  if (!mappedNetwork || !displayNetwork) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_NETWORK',
      message: 'Unsupported network. Choose MTN, ATigo, or Telecel.',
    });
    return;
  }

  // Enforce server-side blocking only for networks with confirmed maintenance
  const maintenanceBlock = getNetworkMaintenanceBlockResponse(displayNetwork);
  if (maintenanceBlock) {
    res.status(503).json(maintenanceBlock);
    return;
  }

  const normalizedPhone = normalizeGhPhone(req.body?.phoneNumber);
  if (!/^0\d{9}$/.test(normalizedPhone)) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_PHONE',
      message: 'Enter a valid 10-digit Ghanaian phone number.',
    });
    return;
  }

  const prefix = normalizedPhone.slice(0, 3);
  if (!NETWORK_PREFIXES[displayNetwork].includes(prefix)) {
    res.status(400).json({
      status: 'error',
      code: 'NETWORK_MISMATCH',
      message: `Invalid ${displayNetwork} prefix (${prefix}). Use: ${NETWORK_PREFIXES[displayNetwork].join(', ')}.`,
    });
    return;
  }

  const capacityNum = Number(req.body?.capacity);
  if (!Number.isFinite(capacityNum) || capacityNum <= 0 || capacityNum > 500) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_CAPACITY',
      message: 'Select a valid data bundle size.',
    });
    return;
  }

  // Enforce server-side live stock check before initializing payment
  const bundleBlock = getBundleBlockResponse(displayNetwork, capacityNum);
  if (bundleBlock) {
    res.status(503).json(bundleBlock);
    return;
  }

  const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_EMAIL',
      message: 'Enter a valid email address for your payment receipt.',
    });
    return;
  }

  // Always force-fetch the latest admin-configured prices from Firestore appConfig/pricing
  // and check whether this customer is verified as VIP for wholesale pricing.
  const [wholesaleMap, fbPricing, isVip] = await Promise.all([
    getWholesalePricesMap(),
    getFirebaseGlobalPricing(true),
    resolveAccountVipStatus(
      req.body?.accountId,
      req.headers['x-firebase-id-token'] || req.headers.authorization
    ),
  ]);
  const priceKey = `${displayNetwork === 'ATigo' ? 'ATIGO' : displayNetwork.toUpperCase()}:${capacityNum}`;
  const wholesalePrice = wholesaleMap.get(priceKey);
  const fbOverridePrice = lookupBundleOverridePrice(priceKey, fbPricing.bundlePrices);
  if (
    (wholesalePrice === undefined || !Number.isFinite(wholesalePrice) || wholesalePrice <= 0) &&
    fbOverridePrice === null
  ) {
    res.status(400).json({
      status: 'error',
      code: 'BUNDLE_NOT_FOUND',
      message: `That ${displayNetwork} ${capacityNum}GB bundle is not currently available.`,
    });
    return;
  }

  const effectiveWholesale =
    wholesalePrice !== undefined && Number.isFinite(wholesalePrice) && wholesalePrice > 0
      ? wholesalePrice
      : (fbOverridePrice as number);
  const markupPercent = getRetailMarkupPercent();
  const overrides = getRetailPriceOverrides();
  // Server-authoritative retail price — reads directly from admin-controlled Firestore appConfig/pricing
  const retailPrice = computeRetailFromWholesale(
    priceKey,
    effectiveWholesale,
    markupPercent,
    overrides,
    fbPricing.bundlePrices
  );
  const unitPrice =
    isVip && effectiveWholesale > 0 ? Number(effectiveWholesale.toFixed(2)) : retailPrice;
  const includeFee = Boolean(req.body?.includeFee);
  const feeAmount = includeFee ? Number((unitPrice * 0.03).toFixed(2)) : 0;
  const chargeAmount = Number((unitPrice + feeAmount).toFixed(2));
  const channel: 'mobile_money' | 'card' = req.body?.channel === 'card' ? 'card' : 'mobile_money';
  const reference = `DM-ORD-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const datamartIdempotencyKey = crypto.randomUUID();
  const callbackUrl = getSafeCallbackUrl(req);

  const paystackPayload: Record<string, unknown> = {
    email,
    amount: Math.round(chargeAmount * 100), // pesewas
    currency: 'GHS',
    reference,
    channels: channel === 'card' ? ['card'] : ['mobile_money', 'card'],
    metadata: {
      order_type: 'customer_data_order',
      network: displayNetwork,
      api_network: mappedNetwork,
      capacity_gb: capacityNum,
      phone_number: normalizedPhone,
      bundle_price: unitPrice,
      is_vip: isVip,
      fee_amount: feeAmount,
      expected_wholesale: effectiveWholesale,
      idempotency_key: datamartIdempotencyKey,
    },
    ...(callbackUrl ? { callback_url: callbackUrl } : {}),
  };

  const result = await callPaystack('/transaction/initialize', 'POST', paystackPayload);
  const paystackData =
    result.data.data && typeof result.data.data === 'object'
      ? (result.data.data as Record<string, unknown>)
      : null;

  if (result.status >= 200 && result.status < 300 && result.data.status === true && paystackData) {
    const finalRef = String(paystackData.reference ?? reference);
    pendingCustomerOrders.set(finalRef, {
      reference: finalRef,
      apiNetwork: mappedNetwork,
      displayNetwork,
      capacity: capacityNum,
      phoneNumber: normalizedPhone,
      email,
      channel,
      retailPrice: chargeAmount,
      expectedWholesalePrice: effectiveWholesale,
      datamartIdempotencyKey,
      status: 'awaiting_payment',
      createdAt: new Date().toISOString(),
    });
    pruneCustomerOrders();

    res.json({
      status: 'success',
      data: {
        authorizationUrl: String(paystackData.authorization_url ?? ''),
        accessCode: String(paystackData.access_code ?? ''),
        reference: finalRef,
        amount: chargeAmount,
        bundlePrice: unitPrice,
        isVip,
        feeAmount,
        currency: 'GHS',
        network: displayNetwork,
        capacity: capacityNum,
        phoneNumber: normalizedPhone,
        mode: getPaystackMode(),
      },
    });
    return;
  }

  res.status(result.status >= 400 ? result.status : 400).json({
    status: 'error',
    code: typeof result.data.code === 'string' ? result.data.code : 'PAYSTACK_INIT_FAILED',
    message:
      typeof result.data.message === 'string' && result.data.message
        ? result.data.message
        : 'Could not start Paystack checkout.',
  });
});

// POST /api/customer-orders/fulfill — verify Paystack payment and fulfill wholesale on DataMart
app.post('/api/customer-orders/fulfill', async (req, res) => {
  const reference = String(req.body?.reference ?? '').trim();
  if (!reference || !/^[A-Za-z0-9._-]{4,100}$/.test(reference)) {
    res.status(400).json({
      status: 'error',
      code: 'INVALID_REFERENCE',
      message: 'Provide a valid payment reference.',
    });
    return;
  }

  const outcome = await fulfillCustomerOrder(reference);
  if (outcome.ok) {
    res.json({
      status: 'success',
      alreadyFulfilled: Boolean(outcome.alreadyFulfilled),
      data: outcome.data,
    });
    return;
  }

  res.status(outcome.status).json({
    status: 'error',
    code: outcome.code,
    message: outcome.message,
    ...(outcome.data ? { data: outcome.data } : {}),
  });
});

// GET /api/customer-orders/:reference — inspect status of a customer order without purchasing
app.get('/api/customer-orders/:reference', (req, res) => {
  const reference = String(req.params.reference ?? '').trim();
  const order = pendingCustomerOrders.get(reference);
  if (!order) {
    res.status(404).json({
      status: 'error',
      code: 'ORDER_NOT_FOUND',
      message: 'Order not found.',
    });
    return;
  }
  res.json({
    status: 'success',
    data: buildOrderSummary(order),
  });
});

// GET /api/services/availability — independent background-polled stock snapshot for MTN, Telecel, and AT
app.get('/api/services/availability', async (_req, res) => {
  const hasUnknown = Object.values(serviceAvailability).some((n) => n.status === 'unknown');
  if (hasUnknown && getApiKey()) {
    await checkAllNetworksAvailability();
  }
  res.json({
    status: 'success',
    data: getServiceAvailabilitySnapshot(),
  });
});

// POST /api/services/availability/refresh — trigger an independent on-demand check (cooldown guarded)
app.post('/api/services/availability/refresh', async (_req, res) => {
  const now = Date.now();
  if (now - lastManualRefreshAt >= SERVICE_REFRESH_COOLDOWN_MS) {
    lastManualRefreshAt = now;
    await checkAllNetworksAvailability();
  }
  res.json({
    status: 'success',
    data: getServiceAvailabilitySnapshot(),
  });
});

// Simple API config status check (never exposes keys or secrets)
app.get('/api/status', (_req, res) => {
  res.json({
    configured: getApiKey() !== null,
    withdrawalConfigured: getApiKey() !== null && getSigningSecret() !== null,
    webhookConfigured: getWebhookSecret() !== null,
    paystackConfigured: getPaystackSecretKey() !== null,
    paystackMode: getPaystackMode(),
    retailMarkupPercent: getRetailMarkupPercent(),
  });
});

// ======================== ADMIN STORE, AUTH & SUPPORT ========================

const ADMIN_STORE_DIR = process.env.VERCEL
  ? path.join('/tmp', 'gigamart-data')
  : path.resolve(resolvedDirname, 'data');
const ADMIN_STORE_FILE = path.join(ADMIN_STORE_DIR, 'gigamart_store.json');
const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const ALLOWED_ORDER_STATUSES = [
  'Delivered',
  'Completed',
  'Processing',
  'Pending',
  'Waiting',
  'Failed',
  'Refunded',
  'Cancelled',
] as const;

interface StoredOrder {
  id: string;
  network: string;
  planLabel: string;
  recipient: string;
  gb: number;
  amount: number;
  status: string;
  createdAt: string;
  updatedAt?: string;
  source?: string;
  orderReference?: string;
  purchaseId?: string;
  transactionReference?: string;
  paystackReference?: string;
}

interface StoredTransaction {
  id: string;
  type: string;
  method: string;
  description: string;
  amount: number;
  balanceAfter: number;
  createdAt: string;
  reference: string;
}

interface StoredAccountRecord {
  accountId: string;
  name: string;
  email: string;
  phone: string;
  isVip?: boolean;
  createdAt: string;
  lastSeenAt: string;
  orders: StoredOrder[];
  transactions: StoredTransaction[];
  orderStatusOverrides: Record<string, string>;
}

interface StoredDeletedAccountRecord {
  account: StoredAccountRecord;
  messages: StoredSupportMessage[];
  deletedAt: string;
  deletedAtMs: number;
  expiresAtMs: number;
}

interface StoredSupportMessage {
  id: string;
  from: 'user' | 'admin';
  text: string;
  createdAt: string;
  readByAdmin: boolean;
}

interface AdminCredentialHash {
  username: string;
  salt: string;
  passwordHash: string;
  algo?: 'scrypt' | 'pbkdf2-sha256';
  createdAt: string;
  updatedAt?: string;
}

interface AdminSecurityQuestionHash {
  id: string;
  question: string;
  salt: string;
  answerHash: string;
  algo?: 'scrypt' | 'pbkdf2-sha256';
}

interface StoredSupportTicket {
  ticketNumber: string;
  accountId: string;
  name: string;
  email: string;
  phone: string;
  problemSummary: string;
  transactionReference: string;
  orderSummary: string;
  queued: boolean;
  createdAt: string;
}

interface StoredEmailSupportRequest {
  requestId: string;
  accountId: string;
  email: string;
  nature: string;
  transactionReference: string;
  description: string;
  createdAt: string;
}

interface StoredFlaggedOrder {
  id: string;
  orderReference: string;
  network: ServiceNetworkKey;
  apiNetwork: string;
  capacity: number;
  phoneNumber: string;
  amount: number;
  wholesaleCost?: number;
  paymentMethod: 'wallet' | 'momo';
  paystackReference?: string;
  status: 'paused' | 'approved' | 'refunded' | 'cancelled';
  matchedOrderRef?: string;
  reason: string;
  idempotencyKey: string;
  createdAt: string;
  updatedAt?: string;
  accountId?: string;
  customerName?: string;
  customerEmail?: string;
  datamartOrderRef?: string;
}

interface OrderFingerprintRecord {
  key: string;
  orderRef: string;
  createdAtMs: number;
}

const DUPLICATE_ORDER_WINDOW_MS = 10 * 60 * 1000;
const RETENTION_48H_MS = 48 * 60 * 60 * 1000;

interface AdminStoreData {
  adminCredential: AdminCredentialHash | null;
  adminSecurityQuestions: AdminSecurityQuestionHash[];
  retailPriceOverrides: Record<string, number>;
  checkerPriceOverrides: Record<string, number>;
  networkAvailability: Record<ServiceNetworkKey, boolean>;
  accounts: Record<string, StoredAccountRecord>;
  recentlyDeleted: Record<string, StoredDeletedAccountRecord>;
  messages: Record<string, StoredSupportMessage[]>;
  supportTickets: StoredSupportTicket[];
  emailSupportRequests: StoredEmailSupportRequest[];
  whatsappMessageMap: Record<string, string>;
  lastWhatsAppAccountId: string | null;
  flaggedOrders: StoredFlaggedOrder[];
  recentOrderFingerprints: OrderFingerprintRecord[];
}

function sanitizeNetworkAvailability(
  raw: unknown
): Record<ServiceNetworkKey, boolean> {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    MTN: obj.MTN !== false,
    ATigo: obj.ATigo !== false,
    Telecel: obj.Telecel !== false,
  };
}

function loadAdminStore(): AdminStoreData {
  try {
    if (fs.existsSync(ADMIN_STORE_FILE)) {
      const raw = fs.readFileSync(ADMIN_STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AdminStoreData>;
      return {
        adminCredential: parsed.adminCredential ?? null,
        adminSecurityQuestions: Array.isArray(parsed.adminSecurityQuestions)
          ? parsed.adminSecurityQuestions.filter(
              (q): q is AdminSecurityQuestionHash =>
                Boolean(q && q.id && q.question && q.salt && q.answerHash)
            )
          : [],
        retailPriceOverrides:
          parsed.retailPriceOverrides && typeof parsed.retailPriceOverrides === 'object'
            ? parsed.retailPriceOverrides
            : {},
        checkerPriceOverrides:
          parsed.checkerPriceOverrides && typeof parsed.checkerPriceOverrides === 'object'
            ? parsed.checkerPriceOverrides
            : {},
        networkAvailability: sanitizeNetworkAvailability(parsed.networkAvailability),
        accounts:
          parsed.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {},
        recentlyDeleted:
          parsed.recentlyDeleted && typeof parsed.recentlyDeleted === 'object'
            ? parsed.recentlyDeleted
            : {},
        messages:
          parsed.messages && typeof parsed.messages === 'object' ? parsed.messages : {},
        supportTickets: Array.isArray(parsed.supportTickets) ? parsed.supportTickets : [],
        emailSupportRequests: Array.isArray(parsed.emailSupportRequests)
          ? parsed.emailSupportRequests
          : [],
        whatsappMessageMap:
          parsed.whatsappMessageMap && typeof parsed.whatsappMessageMap === 'object'
            ? parsed.whatsappMessageMap
            : {},
        lastWhatsAppAccountId:
          typeof parsed.lastWhatsAppAccountId === 'string' && parsed.lastWhatsAppAccountId.trim()
            ? parsed.lastWhatsAppAccountId.trim()
            : null,
        flaggedOrders: Array.isArray(parsed.flaggedOrders) ? parsed.flaggedOrders : [],
        recentOrderFingerprints: Array.isArray(parsed.recentOrderFingerprints)
          ? parsed.recentOrderFingerprints
          : [],
      };
    }
  } catch {
    // Fall back to empty store if unreadable
  }
  return {
    adminCredential: null,
    adminSecurityQuestions: [],
    retailPriceOverrides: {},
    checkerPriceOverrides: {},
    networkAvailability: { MTN: true, ATigo: true, Telecel: true },
    accounts: {},
    recentlyDeleted: {},
    messages: {},
    supportTickets: [],
    emailSupportRequests: [],
    whatsappMessageMap: {},
    lastWhatsAppAccountId: null,
    flaggedOrders: [],
    recentOrderFingerprints: [],
  };
}

function buildOrderFingerprintKey(
  network: ServiceNetworkKey,
  capacity: number,
  phone: string
): string {
  return `${network}|${Number(capacity)}|${normalizeGhPhone(phone)}`;
}

function pruneOrderFingerprints(nowMs = Date.now()) {
  const cutoff = nowMs - DUPLICATE_ORDER_WINDOW_MS * 2;
  adminStore.recentOrderFingerprints = adminStore.recentOrderFingerprints.filter(
    (entry) => entry && entry.createdAtMs >= cutoff
  );
}

function findRecentDuplicateOrder(
  network: ServiceNetworkKey,
  capacity: number,
  phone: string
): OrderFingerprintRecord | null {
  const nowMs = Date.now();
  pruneOrderFingerprints(nowMs);
  const key = buildOrderFingerprintKey(network, capacity, phone);
  const cutoff = nowMs - DUPLICATE_ORDER_WINDOW_MS;
  for (let i = adminStore.recentOrderFingerprints.length - 1; i >= 0; i -= 1) {
    const entry = adminStore.recentOrderFingerprints[i];
    if (entry.key === key && entry.createdAtMs >= cutoff) {
      return entry;
    }
  }
  return null;
}

function recordOrderFingerprint(
  network: ServiceNetworkKey,
  capacity: number,
  phone: string,
  orderRef: string
) {
  const nowMs = Date.now();
  pruneOrderFingerprints(nowMs);
  adminStore.recentOrderFingerprints.push({
    key: buildOrderFingerprintKey(network, capacity, phone),
    orderRef,
    createdAtMs: nowMs,
  });
  if (adminStore.recentOrderFingerprints.length > 500) {
    adminStore.recentOrderFingerprints = adminStore.recentOrderFingerprints.slice(-500);
  }
  saveAdminStore();
}

function recordFlaggedOrder(entry: StoredFlaggedOrder) {
  if (adminStore.flaggedOrders.some((o) => o.id === entry.id)) return;
  adminStore.flaggedOrders.unshift(entry);
  if (adminStore.flaggedOrders.length > 500) {
    adminStore.flaggedOrders = adminStore.flaggedOrders.slice(0, 500);
  }
  saveAdminStore();
}

let adminStore: AdminStoreData = loadAdminStore();
adminNetworkAvailability.MTN = adminStore.networkAvailability.MTN;
adminNetworkAvailability.ATigo = adminStore.networkAvailability.ATigo;
adminNetworkAvailability.Telecel = adminStore.networkAvailability.Telecel;

function saveAdminStore() {
  try {
    fs.mkdirSync(ADMIN_STORE_DIR, { recursive: true });
    const tmpFile = `${ADMIN_STORE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(adminStore, null, 2), 'utf8');
    fs.renameSync(tmpFile, ADMIN_STORE_FILE);
  } catch (err) {
    console.error('Could not persist admin store:', err instanceof Error ? err.message : err);
  }
}

function sanitizeAccountId(raw: unknown): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9._@-]/g, '_')
    .slice(0, 120);
  return cleaned;
}

const PBKDF2_ITERATIONS = 120_000;

function hashPassword(
  password: string,
  saltHex: string,
  algo: 'scrypt' | 'pbkdf2-sha256' = 'scrypt'
): string {
  if (algo === 'pbkdf2-sha256') {
    return crypto
      .pbkdf2Sync(password, Buffer.from(saltHex, 'hex'), PBKDF2_ITERATIONS, 64, 'sha256')
      .toString('hex');
  }
  return crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64).toString('hex');
}

function normalizeSecurityAnswer(answer: string): string {
  return answer.trim().toLowerCase().replace(/\s+/g, ' ');
}

function verifyCurrentAdminPassword(candidate: string): boolean {
  const envCreds = getEnvAdminCreds();
  if (envCreds) {
    return timingSafeEqualStr(candidate, envCreds.password);
  }
  const cred = adminStore.adminCredential;
  if (!cred) return false;
  const candidateHash = hashPassword(candidate, cred.salt, cred.algo ?? 'scrypt');
  return timingSafeEqualStr(candidateHash, cred.passwordHash);
}

function verifySecurityAnswers(
  submitted: unknown
): { ok: boolean; error?: string } {
  const configured = adminStore.adminSecurityQuestions;
  if (configured.length === 0) {
    return { ok: false, error: 'Security questions have not been set yet.' };
  }
  if (!Array.isArray(submitted)) {
    return { ok: false, error: 'Please answer all security questions.' };
  }
  const answerMap = new Map<string, string>();
  for (const item of submitted) {
    if (item && typeof item === 'object') {
      const id = String((item as { id?: unknown }).id ?? '').trim();
      const answer = String((item as { answer?: unknown }).answer ?? '');
      if (id) answerMap.set(id, answer);
    }
  }
  let allMatch = true;
  for (const q of configured) {
    const raw = answerMap.get(q.id) ?? '';
    const norm = normalizeSecurityAnswer(raw);
    if (!norm) {
      return { ok: false, error: 'Please answer all security questions.' };
    }
    const hash = hashPassword(norm, q.salt, q.algo ?? 'scrypt');
    if (!timingSafeEqualStr(hash, q.answerHash)) {
      allMatch = false;
    }
  }
  if (!allMatch) {
    return { ok: false, error: 'One or more security question answers are incorrect.' };
  }
  return { ok: true };
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getEnvAdminCreds(): { username: string; password: string } | null {
  const password = process.env.ADMIN_PASSWORD?.trim();
  if (!password) return null;
  const username = process.env.ADMIN_USERNAME?.trim() || 'admin';
  return { username, password };
}

interface AdminSession {
  username: string;
  expiresAt: number;
}

const adminSessions = new Map<string, AdminSession>();
const adminLoginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const rec = adminLoginAttempts.get(ip);
  if (!rec || now >= rec.resetAt) {
    adminLoginAttempts.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (rec.count >= 12) {
    return false;
  }
  rec.count += 1;
  return true;
}

function extractAdminSession(req: express.Request): AdminSession | null {
  const header = String(req.headers.authorization ?? '').trim();
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  const session = adminSessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    adminSessions.delete(token);
    return null;
  }
  return session;
}

function requireAdmin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const session = extractAdminSession(req);
  if (!session) {
    res.status(401).json({
      status: 'error',
      code: 'ADMIN_UNAUTHORIZED',
      message: 'Admin sign-in required.',
    });
    return;
  }
  next();
}

function computeAccountStats(acc: StoredAccountRecord, msgs: StoredSupportMessage[]) {
  const ordersWithOverrides = acc.orders.map((o) => {
    const override = acc.orderStatusOverrides[o.id];
    return override ? { ...o, status: override } : o;
  });
  const activeOrders = ordersWithOverrides.filter(
    (o) => !['Cancelled', 'Failed', 'Refunded'].includes(String(o.status))
  );
  const totalDeposited = acc.transactions
    .filter((t) => t.type === 'deposit')
    .reduce((sum, t) => sum + (Number.isFinite(Number(t.amount)) ? Number(t.amount) : 0), 0);
  const totalGbSold = activeOrders.reduce(
    (sum, o) => sum + (Number.isFinite(Number(o.gb)) ? Number(o.gb) : 0),
    0
  );
  const totalSpent = activeOrders.reduce(
    (sum, o) => sum + (Number.isFinite(Number(o.amount)) ? Number(o.amount) : 0),
    0
  );
  const unreadMessagesCount = msgs.filter((m) => m.from === 'user' && !m.readByAdmin).length;

  return {
    ordersWithOverrides,
    totalDeposited: Number(totalDeposited.toFixed(2)),
    totalGbSold: Number(totalGbSold.toFixed(2)),
    totalSpent: Number(totalSpent.toFixed(2)),
    ordersCount: ordersWithOverrides.length,
    messagesCount: msgs.length,
    unreadMessagesCount,
  };
}

// Public customer account sync (keeps admin panel up-to-date across accounts & reloads)
app.post('/api/accounts/sync', (req, res) => {
  const accountId = sanitizeAccountId(req.body?.accountId);
  if (!accountId || accountId.length < 2) {
    res.status(400).json({ status: 'error', message: 'Valid accountId required.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const existing = adminStore.accounts[accountId];
  const name = String(req.body?.name ?? existing?.name ?? 'Customer').trim().slice(0, 100) || 'Customer';
  const email = String(req.body?.email ?? existing?.email ?? '').trim().slice(0, 160);
  const phone = String(req.body?.phone ?? existing?.phone ?? '').trim().slice(0, 24);

  const overrides = existing?.orderStatusOverrides ?? {};

  let mergedOrders: StoredOrder[] = existing?.orders ?? [];
  if (Array.isArray(req.body?.orders)) {
    const map = new Map<string, StoredOrder>();
    for (const o of mergedOrders) {
      map.set(o.id, o);
    }
    for (const raw of req.body.orders.slice(0, 250)) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      const id = String(rec.id ?? rec.orderReference ?? '').trim().slice(0, 120);
      if (!id) continue;
      const prev = map.get(id);
      const status = overrides[id] || String(rec.status ?? prev?.status ?? 'Pending').slice(0, 24);
      map.set(id, {
        id,
        network: String(rec.network ?? prev?.network ?? 'MTN').slice(0, 24),
        planLabel: String(rec.planLabel ?? prev?.planLabel ?? '').slice(0, 60),
        recipient: String(rec.recipient ?? prev?.recipient ?? '—').slice(0, 24),
        gb: Number.isFinite(Number(rec.gb)) ? Math.max(0, Number(rec.gb)) : (prev?.gb ?? 0),
        amount: Number.isFinite(Number(rec.amount))
          ? Math.max(0, Number(rec.amount))
          : (prev?.amount ?? 0),
        status,
        createdAt: String(rec.createdAt ?? prev?.createdAt ?? nowIso).slice(0, 40),
        updatedAt: String(rec.updatedAt ?? prev?.updatedAt ?? nowIso).slice(0, 40),
        source: String(rec.source ?? prev?.source ?? 'Single').slice(0, 24),
        orderReference: rec.orderReference ? String(rec.orderReference).slice(0, 120) : prev?.orderReference,
        purchaseId: rec.purchaseId ? String(rec.purchaseId).slice(0, 120) : prev?.purchaseId,
        transactionReference: rec.transactionReference
          ? String(rec.transactionReference).slice(0, 120)
          : prev?.transactionReference,
        paystackReference: rec.paystackReference
          ? String(rec.paystackReference).slice(0, 120)
          : prev?.paystackReference,
      });
    }
    mergedOrders = Array.from(map.values())
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 300);
  }

  let mergedTx: StoredTransaction[] = existing?.transactions ?? [];
  if (Array.isArray(req.body?.transactions)) {
    const map = new Map<string, StoredTransaction>();
    for (const t of mergedTx) {
      map.set(t.reference || t.id, t);
    }
    for (const raw of req.body.transactions.slice(0, 250)) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      const id = String(rec.id ?? rec.reference ?? '').trim().slice(0, 120);
      const ref = String(rec.reference ?? id).trim().slice(0, 120);
      if (!id && !ref) continue;
      const key = ref || id;
      map.set(key, {
        id: id || ref,
        type: String(rec.type ?? 'order').slice(0, 24),
        method: String(rec.method ?? '').slice(0, 60),
        description: String(rec.description ?? '').slice(0, 200),
        amount: Number.isFinite(Number(rec.amount)) ? Math.max(0, Number(rec.amount)) : 0,
        balanceAfter: Number.isFinite(Number(rec.balanceAfter))
          ? Math.max(0, Number(rec.balanceAfter))
          : 0,
        createdAt: String(rec.createdAt ?? nowIso).slice(0, 40),
        reference: key,
      });
    }
    mergedTx = Array.from(map.values())
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 300);
  }

  adminStore.accounts[accountId] = {
    accountId,
    name,
    email,
    phone,
    isVip: Boolean(existing?.isVip),
    createdAt: existing?.createdAt ?? nowIso,
    lastSeenAt: nowIso,
    orders: mergedOrders,
    transactions: mergedTx,
    orderStatusOverrides: overrides,
  };
  saveAdminStore();

  res.json({
    status: 'success',
    data: {
      orderStatusOverrides: overrides,
      isVip: Boolean(existing?.isVip),
    },
  });
});

app.get('/api/accounts/:accountId/order-statuses', (req, res) => {
  const accountId = sanitizeAccountId(req.params.accountId);
  const acc = adminStore.accounts[accountId];
  res.json({
    status: 'success',
    data: acc ? acc.orderStatusOverrides : {},
  });
});

// Public customer support messaging (used after Live Chat routes user to an agent)
app.get('/api/support/messages', (req, res) => {
  const accountId = sanitizeAccountId(req.query.accountId);
  if (!accountId) {
    res.json({ status: 'success', data: [] });
    return;
  }
  const msgs = adminStore.messages[accountId] ?? [];
  res.json({ status: 'success', data: msgs });
});

app.post('/api/support/messages', (req, res) => {
  const accountId = sanitizeAccountId(req.body?.accountId);
  const text = String(req.body?.text ?? '').trim().slice(0, 2000);
  if (!accountId || !text) {
    res.status(400).json({ status: 'error', message: 'Account and message text are required.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const existingAcc = adminStore.accounts[accountId];
  const senderName = String(req.body?.name ?? existingAcc?.name ?? 'Customer').trim().slice(0, 100) || 'Customer';
  const senderEmail = String(req.body?.email ?? existingAcc?.email ?? '').trim().slice(0, 160);
  const senderPhone = String(req.body?.phone ?? existingAcc?.phone ?? '').trim().slice(0, 24);

  adminStore.accounts[accountId] = {
    accountId,
    name: senderName,
    email: senderEmail,
    phone: senderPhone,
    isVip: Boolean(existingAcc?.isVip),
    createdAt: existingAcc?.createdAt ?? nowIso,
    lastSeenAt: nowIso,
    orders: existingAcc?.orders ?? [],
    transactions: existingAcc?.transactions ?? [],
    orderStatusOverrides: existingAcc?.orderStatusOverrides ?? {},
  };

  if (!adminStore.messages[accountId]) {
    adminStore.messages[accountId] = [];
  }
  const rawId = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
  const validClientId = /^[a-zA-Z0-9_-]{1,120}$/.test(rawId) ? rawId : '';
  const existingMsg = validClientId
    ? adminStore.messages[accountId].find((m) => m.id === validClientId)
    : undefined;
  if (existingMsg) {
    res.status(200).json({ status: 'success', data: existingMsg });
    return;
  }

  const message: StoredSupportMessage = {
    id: validClientId || `msg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    from: 'user',
    text,
    createdAt: nowIso,
    readByAdmin: false,
  };
  adminStore.messages[accountId].push(message);
  if (adminStore.messages[accountId].length > 500) {
    adminStore.messages[accountId] = adminStore.messages[accountId].slice(-500);
  }
  saveAdminStore();

  const shouldNotifyWhatsApp = Boolean(req.body?.notifyWhatsApp);
  if (shouldNotifyWhatsApp) {
    void sendWhatsAppAgentAlert({
      accountId,
      senderName,
      senderPhone,
      senderEmail,
      text,
      kind: 'message',
    });
  }

  res.status(201).json({ status: 'success', data: message });
});

app.post('/api/support/tickets', (req, res) => {
  const accountId = sanitizeAccountId(req.body?.accountId);
  const problemSummary = String(req.body?.problemSummary ?? '').trim().slice(0, 1000);
  if (!accountId || !problemSummary) {
    res.status(400).json({
      status: 'error',
      message: 'Account ID and problem description are required to create a support ticket.',
    });
    return;
  }

  const nowIso = new Date().toISOString();
  const existingAcc = adminStore.accounts[accountId];
  const senderName =
    String(req.body?.name ?? existingAcc?.name ?? 'Customer').trim().slice(0, 100) ||
    'Customer';
  const senderEmail = String(req.body?.email ?? existingAcc?.email ?? '').trim().slice(0, 160);
  const senderPhone = String(req.body?.phone ?? existingAcc?.phone ?? '').trim().slice(0, 24);
  const transactionReference = String(req.body?.transactionReference ?? '')
    .trim()
    .slice(0, 120);
  const orderSummary = String(req.body?.orderSummary ?? '').trim().slice(0, 400);
  const queued = Boolean(req.body?.queued);
  const providedTicket = String(req.body?.ticketNumber ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9-]/g, '')
    .slice(0, 40);
  const ticketNumber =
    providedTicket || `GM-TKT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  adminStore.accounts[accountId] = {
    accountId,
    name: senderName,
    email: senderEmail,
    phone: senderPhone,
    isVip: Boolean(existingAcc?.isVip),
    createdAt: existingAcc?.createdAt ?? nowIso,
    lastSeenAt: nowIso,
    orders: existingAcc?.orders ?? [],
    transactions: existingAcc?.transactions ?? [],
    orderStatusOverrides: existingAcc?.orderStatusOverrides ?? {},
  };

  const ticket: StoredSupportTicket = {
    ticketNumber,
    accountId,
    name: senderName,
    email: senderEmail,
    phone: senderPhone,
    problemSummary,
    transactionReference,
    orderSummary,
    queued,
    createdAt: nowIso,
  };
  adminStore.supportTickets.unshift(ticket);
  if (adminStore.supportTickets.length > 500) {
    adminStore.supportTickets = adminStore.supportTickets.slice(0, 500);
  }

  if (!adminStore.messages[accountId]) {
    adminStore.messages[accountId] = [];
  }
  const summaryLines = [
    `[SUPPORT TICKET ${ticketNumber}]${queued ? ' (Queued)' : ''}`,
    `Issue: ${problemSummary}`,
    transactionReference ? `Transaction Ref: ${transactionReference}` : null,
    orderSummary ? `Order Info: ${orderSummary}` : null,
  ].filter(Boolean);

  adminStore.messages[accountId].push({
    id: `tkt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    from: 'user',
    text: summaryLines.join('\n').slice(0, 2000),
    createdAt: nowIso,
    readByAdmin: false,
  });
  if (adminStore.messages[accountId].length > 500) {
    adminStore.messages[accountId] = adminStore.messages[accountId].slice(-500);
  }
  saveAdminStore();

  void sendWhatsAppAgentAlert({
    accountId,
    senderName,
    senderPhone,
    senderEmail,
    text: problemSummary,
    kind: 'ticket',
    ticketNumber,
    transactionReference,
    orderSummary,
    queued,
  });

  res.status(201).json({ status: 'success', data: ticket });
});

app.post('/api/support/email-request', (req, res) => {
  const accountId = sanitizeAccountId(req.body?.accountId);
  const email = String(req.body?.email ?? '').trim().slice(0, 160);
  const nature = String(req.body?.nature ?? '').trim().slice(0, 160);
  const transactionReference = String(req.body?.transactionReference ?? '')
    .trim()
    .slice(0, 120);
  const description = String(req.body?.description ?? '').trim().slice(0, 1200);

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({
      status: 'error',
      message: 'Please enter a valid registered email address.',
    });
    return;
  }
  if (!nature) {
    res.status(400).json({
      status: 'error',
      message: 'Please select or enter the nature of the problem.',
    });
    return;
  }
  if (!description || description.length < 5) {
    res.status(400).json({
      status: 'error',
      message: 'Please provide a short description of what happened.',
    });
    return;
  }

  const nowIso = new Date().toISOString();
  const requestId = `GM-EML-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const entry: StoredEmailSupportRequest = {
    requestId,
    accountId: accountId || 'guest',
    email,
    nature,
    transactionReference,
    description,
    createdAt: nowIso,
  };
  adminStore.emailSupportRequests.unshift(entry);
  if (adminStore.emailSupportRequests.length > 500) {
    adminStore.emailSupportRequests = adminStore.emailSupportRequests.slice(0, 500);
  }

  if (accountId) {
    const existingAcc = adminStore.accounts[accountId];
    adminStore.accounts[accountId] = {
      accountId,
      name: String(req.body?.name ?? existingAcc?.name ?? 'Customer').trim().slice(0, 100) || 'Customer',
      email: email || existingAcc?.email || '',
      phone: String(req.body?.phone ?? existingAcc?.phone ?? '').trim().slice(0, 24),
      isVip: Boolean(existingAcc?.isVip),
      createdAt: existingAcc?.createdAt ?? nowIso,
      lastSeenAt: nowIso,
      orders: existingAcc?.orders ?? [],
      transactions: existingAcc?.transactions ?? [],
      orderStatusOverrides: existingAcc?.orderStatusOverrides ?? {},
    };
    if (!adminStore.messages[accountId]) {
      adminStore.messages[accountId] = [];
    }
    const emailLines = [
      `[EMAIL SUPPORT REQUEST ${requestId}]`,
      `Registered Email: ${email}`,
      `Nature: ${nature}`,
      transactionReference ? `Transaction Ref: ${transactionReference}` : null,
      `Details: ${description}`,
    ].filter(Boolean);
    adminStore.messages[accountId].push({
      id: `eml_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      from: 'user',
      text: emailLines.join('\n').slice(0, 2000),
      createdAt: nowIso,
      readByAdmin: false,
    });
    if (adminStore.messages[accountId].length > 500) {
      adminStore.messages[accountId] = adminStore.messages[accountId].slice(-500);
    }
  }
  saveAdminStore();

  res.status(201).json({ status: 'success', data: entry });
});

// Admin auth status
app.get('/api/admin/auth-status', (req, res) => {
  const envCreds = getEnvAdminCreds();
  const session = extractAdminSession(req);
  const source: 'env' | 'setup' | 'unconfigured' = envCreds
    ? 'env'
    : adminStore.adminCredential
    ? 'setup'
    : 'unconfigured';

  res.json({
    status: 'success',
    data: {
      configured: source !== 'unconfigured',
      source,
      requiresSetup: source === 'unconfigured',
      authenticated: Boolean(session),
      username: session?.username ?? null,
    },
  });
});

// One-time first-run admin setup (only allowed when ADMIN_PASSWORD env is unset and no hash claimed yet)
app.post('/api/admin/setup', (req, res) => {
  if (getEnvAdminCreds()) {
    res.status(409).json({
      status: 'error',
      message: 'Admin credentials are already managed by server environment variables.',
    });
    return;
  }
  if (adminStore.adminCredential) {
    res.status(409).json({
      status: 'error',
      message: 'Admin account has already been set up. Please sign in.',
    });
    return;
  }

  const username = String(req.body?.username ?? '').trim();
  const password = String(req.body?.password ?? '');
  if (!username || username.length < 2 || username.length > 64) {
    res.status(400).json({ status: 'error', message: 'Enter a username (2–64 characters).' });
    return;
  }
  if (!password || password.length < 4 || password.length > 128) {
    res.status(400).json({ status: 'error', message: 'Enter a password (at least 4 characters).' });
    return;
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(password, salt, 'pbkdf2-sha256');
  adminStore.adminCredential = {
    username,
    salt,
    passwordHash,
    algo: 'pbkdf2-sha256',
    createdAt: new Date().toISOString(),
  };
  saveAdminStore();

  const token = crypto.randomBytes(32).toString('hex');
  adminSessions.set(token, { username, expiresAt: Date.now() + ADMIN_SESSION_TTL_MS });

  res.status(201).json({
    status: 'success',
    data: { token, username },
  });
});

// Admin login
app.post('/api/admin/login', (req, res) => {
  const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
  if (!checkLoginRateLimit(ip)) {
    res.status(429).json({
      status: 'error',
      message: 'Too many login attempts. Please wait a minute and try again.',
    });
    return;
  }

  const username = String(req.body?.username ?? '').trim();
  const password = String(req.body?.password ?? '');
  if (!username || !password) {
    res.status(400).json({ status: 'error', message: 'Enter both username and password.' });
    return;
  }

  const envCreds = getEnvAdminCreds();
  let valid = false;
  let activeUsername = '';

  if (envCreds) {
    const userOk = timingSafeEqualStr(username, envCreds.username);
    const passOk = timingSafeEqualStr(password, envCreds.password);
    valid = userOk && passOk;
    activeUsername = envCreds.username;
  } else if (adminStore.adminCredential) {
    const cred = adminStore.adminCredential;
    const candidateHash = hashPassword(password, cred.salt, cred.algo ?? 'scrypt');
    const userOk = timingSafeEqualStr(username, cred.username);
    const passOk = timingSafeEqualStr(candidateHash, cred.passwordHash);
    valid = userOk && passOk;
    activeUsername = cred.username;
  } else {
    res.status(409).json({
      status: 'error',
      code: 'ADMIN_SETUP_REQUIRED',
      message: 'No admin account has been configured yet. Complete first-run setup first.',
    });
    return;
  }

  if (!valid) {
    res.status(401).json({
      status: 'error',
      message: 'Invalid admin username or password.',
    });
    return;
  }

  const token = crypto.randomBytes(32).toString('hex');
  adminSessions.set(token, { username: activeUsername, expiresAt: Date.now() + ADMIN_SESSION_TTL_MS });

  res.json({
    status: 'success',
    data: { token, username: activeUsername },
  });
});

app.post('/api/admin/logout', (req, res) => {
  const header = String(req.headers.authorization ?? '').trim();
  if (header.toLowerCase().startsWith('bearer ')) {
    adminSessions.delete(header.slice(7).trim());
  }
  res.json({ status: 'success' });
});

// Admin security settings: fetch status & question prompts (never answer hashes)
app.get('/api/admin/security', requireAdmin, (req, res) => {
  const envCreds = getEnvAdminCreds();
  const session = extractAdminSession(req);
  const source: 'env' | 'setup' = envCreds ? 'env' : 'setup';
  const username = envCreds
    ? envCreds.username
    : adminStore.adminCredential?.username ?? session?.username ?? 'admin';

  res.json({
    status: 'success',
    data: {
      username,
      source,
      canEditCredentials: source !== 'env',
      hasSecurityQuestions: adminStore.adminSecurityQuestions.length > 0,
      questions: adminStore.adminSecurityQuestions.map((q) => ({
        id: q.id,
        question: q.question,
      })),
      updatedAt: adminStore.adminCredential?.updatedAt ?? adminStore.adminCredential?.createdAt ?? null,
    },
  });
});

// Admin security settings: set or update security questions
app.post('/api/admin/security/questions', requireAdmin, (req, res) => {
  const ip = `secq:${String(req.ip || req.socket.remoteAddress || 'unknown')}`;
  if (!checkLoginRateLimit(ip)) {
    res.status(429).json({
      status: 'error',
      message: 'Too many attempts. Please wait a minute and try again.',
    });
    return;
  }

  if (getEnvAdminCreds()) {
    res.status(409).json({
      status: 'error',
      message: 'Admin credentials are managed by server environment variables.',
    });
    return;
  }

  const currentPassword = String(req.body?.currentPassword ?? '');
  if (!currentPassword || !verifyCurrentAdminPassword(currentPassword)) {
    res.status(403).json({
      status: 'error',
      code: 'INVALID_CREDENTIALS',
      message: 'Current password is incorrect.',
    });
    return;
  }

  // If questions are already configured, verify existing answers before replacing them
  if (adminStore.adminSecurityQuestions.length > 0) {
    const check = verifySecurityAnswers(req.body?.existingAnswers);
    if (!check.ok) {
      res.status(403).json({
        status: 'error',
        code: 'INVALID_SECURITY_ANSWERS',
        message: check.error || 'Existing security question answers are incorrect.',
      });
      return;
    }
  }

  const rawQuestions = req.body?.questions;
  if (!Array.isArray(rawQuestions) || rawQuestions.length < 2 || rawQuestions.length > 5) {
    res.status(400).json({
      status: 'error',
      message: 'Please set between 2 and 5 security questions.',
    });
    return;
  }

  const normalizedPrompts = new Set<string>();
  const savedQuestions: AdminSecurityQuestionHash[] = [];

  for (let i = 0; i < rawQuestions.length; i += 1) {
    const item = rawQuestions[i] as { question?: unknown; answer?: unknown };
    const question = String(item?.question ?? '').trim().slice(0, 160);
    const answerNorm = normalizeSecurityAnswer(String(item?.answer ?? ''));

    if (question.length < 5) {
      res.status(400).json({
        status: 'error',
        message: `Security question ${i + 1} must be at least 5 characters.`,
      });
      return;
    }
    if (answerNorm.length < 2 || answerNorm.length > 120) {
      res.status(400).json({
        status: 'error',
        message: `Answer for question ${i + 1} must be between 2 and 120 characters.`,
      });
      return;
    }
    const promptKey = question.toLowerCase();
    if (normalizedPrompts.has(promptKey)) {
      res.status(400).json({
        status: 'error',
        message: 'Each security question must be different.',
      });
      return;
    }
    normalizedPrompts.add(promptKey);

    const salt = crypto.randomBytes(16).toString('hex');
    savedQuestions.push({
      id: `sq_${i + 1}_${crypto.randomBytes(3).toString('hex')}`,
      question,
      salt,
      answerHash: hashPassword(answerNorm, salt, 'pbkdf2-sha256'),
      algo: 'pbkdf2-sha256',
    });
  }

  adminStore.adminSecurityQuestions = savedQuestions;
  saveAdminStore();

  res.json({
    status: 'success',
    data: {
      hasSecurityQuestions: true,
      questions: savedQuestions.map((q) => ({ id: q.id, question: q.question })),
    },
  });
});

// Admin security settings: change username (requires current password)
app.patch('/api/admin/security/username', requireAdmin, (req, res) => {
  const ip = `secu:${String(req.ip || req.socket.remoteAddress || 'unknown')}`;
  if (!checkLoginRateLimit(ip)) {
    res.status(429).json({
      status: 'error',
      message: 'Too many attempts. Please wait a minute and try again.',
    });
    return;
  }

  if (getEnvAdminCreds() || !adminStore.adminCredential) {
    res.status(409).json({
      status: 'error',
      message: 'Admin credentials are managed by server environment variables.',
    });
    return;
  }

  const newUsername = String(req.body?.newUsername ?? '').trim();
  const currentPassword = String(req.body?.currentPassword ?? '');

  if (newUsername.length < 2 || newUsername.length > 64) {
    res.status(400).json({
      status: 'error',
      message: 'New username must be between 2 and 64 characters.',
    });
    return;
  }
  if (!currentPassword || !verifyCurrentAdminPassword(currentPassword)) {
    res.status(403).json({
      status: 'error',
      code: 'INVALID_CREDENTIALS',
      message: 'Current password is incorrect.',
    });
    return;
  }

  adminStore.adminCredential = {
    ...adminStore.adminCredential,
    username: newUsername,
    updatedAt: new Date().toISOString(),
  };
  saveAdminStore();

  // Keep active admin sessions in sync with the new username
  for (const [tok, sess] of adminSessions.entries()) {
    adminSessions.set(tok, { ...sess, username: newUsername });
  }

  res.json({
    status: 'success',
    data: { username: newUsername },
  });
});

// Admin security settings: change password (requires old password + ALL security questions)
app.patch('/api/admin/security/password', requireAdmin, (req, res) => {
  const ip = `secp:${String(req.ip || req.socket.remoteAddress || 'unknown')}`;
  if (!checkLoginRateLimit(ip)) {
    res.status(429).json({
      status: 'error',
      message: 'Too many attempts. Please wait a minute and try again.',
    });
    return;
  }

  if (getEnvAdminCreds() || !adminStore.adminCredential) {
    res.status(409).json({
      status: 'error',
      message: 'Admin credentials are managed by server environment variables.',
    });
    return;
  }

  if (adminStore.adminSecurityQuestions.length === 0) {
    res.status(400).json({
      status: 'error',
      code: 'SECURITY_QUESTIONS_REQUIRED',
      message: 'Please set your security questions before changing your password.',
    });
    return;
  }

  const currentPassword = String(req.body?.currentPassword ?? '');
  const newPassword = String(req.body?.newPassword ?? '');

  if (!currentPassword || !verifyCurrentAdminPassword(currentPassword)) {
    res.status(403).json({
      status: 'error',
      code: 'INVALID_CREDENTIALS',
      message: 'Old password is incorrect.',
    });
    return;
  }

  const qCheck = verifySecurityAnswers(req.body?.answers);
  if (!qCheck.ok) {
    res.status(403).json({
      status: 'error',
      code: 'INVALID_SECURITY_ANSWERS',
      message: qCheck.error || 'One or more security question answers are incorrect.',
    });
    return;
  }

  if (newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({
      status: 'error',
      message: 'New password must be between 6 and 128 characters.',
    });
    return;
  }
  if (timingSafeEqualStr(newPassword, currentPassword)) {
    res.status(400).json({
      status: 'error',
      message: 'New password must be different from your old password.',
    });
    return;
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(newPassword, salt, 'pbkdf2-sha256');
  const username = adminStore.adminCredential.username;

  adminStore.adminCredential = {
    ...adminStore.adminCredential,
    salt,
    passwordHash,
    algo: 'pbkdf2-sha256',
    updatedAt: new Date().toISOString(),
  };
  saveAdminStore();

  // Revoke all other active sessions, while giving caller token a brief 15s grace window so
  // in-flight dashboard polls don't trigger a false logout before client switches to nextToken.
  const authHeader = String(req.headers.authorization ?? '').trim();
  const callerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  for (const [tok, sess] of adminSessions.entries()) {
    if (tok === callerToken) {
      adminSessions.set(tok, {
        ...sess,
        expiresAt: Math.min(sess.expiresAt, Date.now() + 15_000),
      });
    } else {
      adminSessions.delete(tok);
    }
  }

  const nextToken = crypto.randomBytes(32).toString('hex');
  adminSessions.set(nextToken, {
    username,
    expiresAt: Date.now() + ADMIN_SESSION_TTL_MS,
  });

  res.json({
    status: 'success',
    data: { token: nextToken, username },
  });
});

function pruneExpiredRecentlyDeleted(nowMs = Date.now()): boolean {
  let changed = false;
  for (const [id, entry] of Object.entries(adminStore.recentlyDeleted)) {
    if (!entry || !Number.isFinite(entry.expiresAtMs) || nowMs >= entry.expiresAtMs) {
      delete adminStore.recentlyDeleted[id];
      changed = true;
    }
  }
  if (changed) {
    saveAdminStore();
  }
  return changed;
}

// Admin: list every account with totals
app.get('/api/admin/accounts', requireAdmin, (_req, res) => {
  pruneExpiredRecentlyDeleted();
  const accounts = Object.values(adminStore.accounts)
    .map((acc) => {
      const msgs = adminStore.messages[acc.accountId] ?? [];
      const stats = computeAccountStats(acc, msgs);
      return {
        accountId: acc.accountId,
        name: acc.name,
        email: acc.email,
        phone: acc.phone,
        isVip: Boolean(acc.isVip),
        createdAt: acc.createdAt,
        lastSeenAt: acc.lastSeenAt,
        totalDeposited: stats.totalDeposited,
        totalGbSold: stats.totalGbSold,
        totalSpent: stats.totalSpent,
        ordersCount: stats.ordersCount,
        messagesCount: stats.messagesCount,
        unreadMessagesCount: stats.unreadMessagesCount,
      };
    })
    .sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt));

  res.json({ status: 'success', data: accounts });
});

// Admin: deep detail page for a single account
app.get('/api/admin/accounts/:accountId', requireAdmin, (req, res) => {
  const accountId = sanitizeAccountId(req.params.accountId);
  const acc = adminStore.accounts[accountId];
  if (!acc) {
    res.status(404).json({ status: 'error', message: 'Account not found.' });
    return;
  }
  const msgs = adminStore.messages[accountId] ?? [];
  const stats = computeAccountStats(acc, msgs);

  res.json({
    status: 'success',
    data: {
      accountId: acc.accountId,
      name: acc.name,
      email: acc.email,
      phone: acc.phone,
      isVip: Boolean(acc.isVip),
      createdAt: acc.createdAt,
      lastSeenAt: acc.lastSeenAt,
      totalDeposited: stats.totalDeposited,
      totalGbSold: stats.totalGbSold,
      totalSpent: stats.totalSpent,
      ordersCount: stats.ordersCount,
      unreadMessagesCount: stats.unreadMessagesCount,
      orders: stats.ordersWithOverrides,
      transactions: acc.transactions,
      messages: msgs,
    },
  });
});

// Admin: toggle VIP wholesale status for a single account
app.patch('/api/admin/accounts/:accountId/vip', requireAdmin, (req, res) => {
  const accountId = sanitizeAccountId(req.params.accountId);
  const acc = adminStore.accounts[accountId];
  if (!acc) {
    res.status(404).json({ status: 'error', message: 'Account not found.' });
    return;
  }
  acc.isVip = Boolean(req.body?.isVip);
  saveAdminStore();
  res.json({
    status: 'success',
    data: { accountId, isVip: acc.isVip },
  });
});

// Admin: move an account to Recently Deleted (48h retention), or permanently delete when ?permanent=true
app.delete('/api/admin/accounts/:accountId', requireAdmin, (req, res) => {
  const accountId = sanitizeAccountId(req.params.accountId);
  if (!accountId) {
    res.status(400).json({ status: 'error', message: 'Invalid account ID.' });
    return;
  }
  const acc = adminStore.accounts[accountId];
  const msgs = adminStore.messages[accountId] ?? [];
  const permanent = String(req.query.permanent ?? '').toLowerCase() === 'true';
  if (!permanent && acc) {
    const nowMs = Date.now();
    adminStore.recentlyDeleted[accountId] = {
      account: acc,
      messages: msgs,
      deletedAt: new Date(nowMs).toISOString(),
      deletedAtMs: nowMs,
      expiresAtMs: nowMs + RETENTION_48H_MS,
    };
  }
  const existed = Boolean(acc || adminStore.messages[accountId]);
  delete adminStore.accounts[accountId];
  delete adminStore.messages[accountId];
  if (existed) {
    saveAdminStore();
  }
  res.json({
    status: 'success',
    data: { accountId, deleted: true, movedToRecentlyDeleted: !permanent && Boolean(acc) },
  });
});

// Admin: list accounts currently inside the 48-hour Recently Deleted bin
app.get('/api/admin/recently-deleted', requireAdmin, (_req, res) => {
  pruneExpiredRecentlyDeleted();
  const list = Object.values(adminStore.recentlyDeleted)
    .map((entry) => {
      const stats = computeAccountStats(entry.account, entry.messages);
      return {
        accountId: entry.account.accountId,
        name: entry.account.name,
        email: entry.account.email,
        phone: entry.account.phone,
        isVip: Boolean(entry.account.isVip),
        deletedAt: entry.deletedAt,
        deletedAtMs: entry.deletedAtMs,
        expiresAtMs: entry.expiresAtMs,
        ordersCount: stats.ordersCount,
        messagesCount: stats.messagesCount,
        totalDeposited: stats.totalDeposited,
        totalGbSold: stats.totalGbSold,
      };
    })
    .sort((a, b) => b.deletedAtMs - a.deletedAtMs);

  res.json({ status: 'success', data: list });
});

// Admin: restore a soft-deleted account back to active accounts
app.post('/api/admin/recently-deleted/:accountId/restore', requireAdmin, (req, res) => {
  const accountId = sanitizeAccountId(req.params.accountId);
  pruneExpiredRecentlyDeleted();
  const entry = adminStore.recentlyDeleted[accountId];
  if (!entry) {
    res.status(404).json({
      status: 'error',
      message: 'This account is no longer in Recently Deleted (48h window may have expired).',
    });
    return;
  }
  adminStore.accounts[accountId] = {
    ...entry.account,
    lastSeenAt: new Date().toISOString(),
  };
  if (entry.messages.length > 0) {
    adminStore.messages[accountId] = entry.messages;
  }
  delete adminStore.recentlyDeleted[accountId];
  saveAdminStore();

  res.json({
    status: 'success',
    data: { accountId, restored: true },
  });
});

// Admin: permanently purge an account from Recently Deleted
app.delete('/api/admin/recently-deleted/:accountId', requireAdmin, (req, res) => {
  const accountId = sanitizeAccountId(req.params.accountId);
  if (!accountId) {
    res.status(400).json({ status: 'error', message: 'Invalid account ID.' });
    return;
  }
  if (adminStore.recentlyDeleted[accountId]) {
    delete adminStore.recentlyDeleted[accountId];
    saveAdminStore();
  }
  res.json({
    status: 'success',
    data: { accountId, deletedForever: true },
  });
});

// Admin: manually override an order's status
app.patch('/api/admin/accounts/:accountId/orders/:orderId/status', requireAdmin, (req, res) => {
  const accountId = sanitizeAccountId(req.params.accountId);
  const orderId = String(req.params.orderId ?? '').trim();
  const nextStatus = String(req.body?.status ?? '').trim();
  const acc = adminStore.accounts[accountId];
  if (!acc) {
    res.status(404).json({ status: 'error', message: 'Account not found.' });
    return;
  }
  if (!ALLOWED_ORDER_STATUSES.includes(nextStatus as (typeof ALLOWED_ORDER_STATUSES)[number])) {
    res.status(400).json({ status: 'error', message: 'Invalid order status.' });
    return;
  }
  const targetOrder = acc.orders.find((o) => o.id === orderId);
  if (!targetOrder) {
    res.status(404).json({ status: 'error', message: 'Order not found for this account.' });
    return;
  }

  acc.orderStatusOverrides[orderId] = nextStatus;
  targetOrder.status = nextStatus;
  targetOrder.updatedAt = new Date().toISOString();
  saveAdminStore();

  res.json({
    status: 'success',
    data: { orderId, status: nextStatus, updatedAt: targetOrder.updatedAt },
  });
});

// Admin: pricing overview for all data packages and checkers
app.get('/api/admin/pricing', requireAdmin, async (_req, res) => {
  const [wholesaleMap, fbPricing] = await Promise.all([
    getWholesalePricesMap(),
    getFirebaseGlobalPricing(true),
  ]);
  const markupPercent = getRetailMarkupPercent();
  const mergedOverrides = getRetailPriceOverrides();

  const bundles: {
    key: string;
    network: 'MTN' | 'ATigo' | 'Telecel';
    gb: number;
    wholesalePrice: number;
    effectivePrice: number;
    customOverride: number | null;
  }[] = [];

  for (const [key, wholesalePrice] of wholesaleMap.entries()) {
    const [prefix, capStr] = key.split(':');
    const gb = Number(capStr);
    if (!Number.isFinite(gb) || gb <= 0) continue;
    const network: 'MTN' | 'ATigo' | 'Telecel' | null =
      prefix === 'MTN'
        ? 'MTN'
        : prefix === 'ATIGO'
        ? 'ATigo'
        : prefix === 'TELECEL'
        ? 'Telecel'
        : null;
    if (!network || isHiddenBundle(network, gb)) continue;
    const fbCustom = lookupBundleOverridePrice(key, fbPricing.bundlePrices);
    const localCustom = adminStore.retailPriceOverrides[key];
    const custom =
      fbCustom !== null ? fbCustom : typeof localCustom === 'number' ? localCustom : null;
    bundles.push({
      key,
      network,
      gb,
      wholesalePrice,
      effectivePrice: computeRetailFromWholesale(
        key,
        wholesalePrice,
        markupPercent,
        mergedOverrides,
        fbPricing.bundlePrices
      ),
      customOverride: custom,
    });
  }
  bundles.sort((a, b) => a.network.localeCompare(b.network) || a.gb - b.gb);

  const checkers: {
    name: string;
    description: string;
    basePrice: number;
    effectivePrice: number;
    customOverride: number | null;
    inStock: boolean;
    stockCount: number;
  }[] = [];

  if (getApiKey()) {
    try {
      const chkRes = await callDatamart(`${DATAMART_CHECKERS_URL}/products`, 'GET');
      if (chkRes.status >= 200 && chkRes.status < 300 && Array.isArray(chkRes.data?.data)) {
        for (const raw of chkRes.data.data as Record<string, unknown>[]) {
          const name = String(raw.name ?? '').trim().toUpperCase();
          if (!name) continue;
          const basePrice = Number(raw.price ?? 0);
          const custom = adminStore.checkerPriceOverrides[name];
          checkers.push({
            name,
            description: String(raw.description ?? `${name} result checker`),
            basePrice: Number.isFinite(basePrice) ? basePrice : 0,
            effectivePrice: typeof custom === 'number' ? custom : (Number.isFinite(basePrice) ? basePrice : 0),
            customOverride: typeof custom === 'number' ? custom : null,
            inStock: raw.inStock === true,
            stockCount: Number.isFinite(Number(raw.stockCount)) ? Number(raw.stockCount) : 0,
          });
        }
      }
    } catch {
      // Keep fallback empty/existing checkers list if upstream fails momentarily
    }
  }
  if (checkers.length === 0) {
    for (const defaultName of ['WAEC', 'BECE']) {
      const custom = adminStore.checkerPriceOverrides[defaultName];
      checkers.push({
        name: defaultName,
        description: `${defaultName} result checker`,
        basePrice: 15.7,
        effectivePrice: typeof custom === 'number' ? custom : 15.7,
        customOverride: typeof custom === 'number' ? custom : null,
        inStock: false,
        stockCount: 0,
      });
    }
  }

  res.json({
    status: 'success',
    data: { markupPercent, bundles, checkers },
  });
});

app.put('/api/admin/pricing/bundle', requireAdmin, (req, res) => {
  const key = String(req.body?.key ?? '').trim().toUpperCase();
  if (!/^(MTN|ATIGO|TELECEL):\d+$/.test(key)) {
    res.status(400).json({ status: 'error', message: 'Invalid bundle key.' });
    return;
  }

  if (req.body?.price === null || req.body?.price === '') {
    delete adminStore.retailPriceOverrides[key];
    saveAdminStore();
    invalidateFirebasePricingCache();
    res.json({ status: 'success', data: { key, customOverride: null } });
    return;
  }

  const price = Number(req.body?.price);
  if (!Number.isFinite(price) || price <= 0 || price > 100000) {
    res.status(400).json({ status: 'error', message: 'Enter a valid price in GHS.' });
    return;
  }
  adminStore.retailPriceOverrides[key] = Number(price.toFixed(2));
  saveAdminStore();
  invalidateFirebasePricingCache();
  res.json({ status: 'success', data: { key, customOverride: adminStore.retailPriceOverrides[key] } });
});

app.put('/api/admin/pricing/checker', requireAdmin, (req, res) => {
  const name = String(req.body?.name ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]{2,24}$/.test(name)) {
    res.status(400).json({ status: 'error', message: 'Invalid checker name.' });
    return;
  }

  if (req.body?.price === null || req.body?.price === '') {
    delete adminStore.checkerPriceOverrides[name];
    saveAdminStore();
    res.json({ status: 'success', data: { name, customOverride: null } });
    return;
  }

  const price = Number(req.body?.price);
  if (!Number.isFinite(price) || price <= 0 || price > 10000) {
    res.status(400).json({ status: 'error', message: 'Enter a valid checker price in GHS.' });
    return;
  }
  adminStore.checkerPriceOverrides[name] = Number(price.toFixed(2));
  saveAdminStore();
  res.json({ status: 'success', data: { name, customOverride: adminStore.checkerPriceOverrides[name] } });
});

// Admin: network availability (In Stock / Out of Stock) overrides
app.get('/api/admin/availability', requireAdmin, (_req, res) => {
  res.json({
    status: 'success',
    data: {
      MTN: adminNetworkAvailability.MTN,
      ATigo: adminNetworkAvailability.ATigo,
      Telecel: adminNetworkAvailability.Telecel,
    },
  });
});

app.put('/api/admin/availability/:network', requireAdmin, (req, res) => {
  const rawNet = String(req.params.network ?? '').trim();
  const network: ServiceNetworkKey | null =
    rawNet === 'MTN' || rawNet === 'ATigo' || rawNet === 'Telecel' ? rawNet : null;
  if (!network) {
    res.status(400).json({ status: 'error', message: 'Invalid network.' });
    return;
  }
  if (typeof req.body?.inStock !== 'boolean') {
    res.status(400).json({ status: 'error', message: 'inStock must be true or false.' });
    return;
  }
  const inStock = req.body.inStock;
  adminNetworkAvailability[network] = inStock;
  adminStore.networkAvailability[network] = inStock;
  saveAdminStore();
  res.json({
    status: 'success',
    data: {
      MTN: adminNetworkAvailability.MTN,
      ATigo: adminNetworkAvailability.ATigo,
      Telecel: adminNetworkAvailability.Telecel,
    },
  });
});

// Admin: DataMart delivery tracker proxy
app.get('/api/admin/delivery-tracker', requireAdmin, async (_req, res) => {
  let result = await callDatamart('/delivery-tracker', 'GET');
  if (result.status === 404) {
    result = await callDatamart('https://api.datamartgh.shop/api/delivery-tracker', 'GET');
  }
  res.status(result.status).json(result.data);
});

// Admin: all customer message conversations
app.get('/api/admin/messages', requireAdmin, (_req, res) => {
  const threads = Object.entries(adminStore.messages)
    .filter(([, msgs]) => msgs.length > 0)
    .map(([accountId, msgs]) => {
      const acc = adminStore.accounts[accountId];
      const lastMsg = msgs[msgs.length - 1];
      const unreadCount = msgs.filter((m) => m.from === 'user' && !m.readByAdmin).length;
      return {
        accountId,
        name: acc?.name ?? 'Customer',
        email: acc?.email ?? '',
        phone: acc?.phone ?? '',
        unreadCount,
        totalCount: msgs.length,
        lastMessage: lastMsg,
        messages: msgs,
      };
    })
    .sort(
      (a, b) =>
        Date.parse(b.lastMessage?.createdAt ?? '0') - Date.parse(a.lastMessage?.createdAt ?? '0')
    );

  res.json({ status: 'success', data: threads });
});

app.post('/api/admin/messages/:accountId/reply', requireAdmin, (req, res) => {
  const accountId = sanitizeAccountId(req.params.accountId);
  const text = String(req.body?.text ?? '').trim().slice(0, 2000);
  if (!accountId || !text) {
    res.status(400).json({ status: 'error', message: 'Reply text is required.' });
    return;
  }

  if (!adminStore.messages[accountId]) {
    adminStore.messages[accountId] = [];
  }
  // Mark previous user messages read when admin replies
  for (const m of adminStore.messages[accountId]) {
    if (m.from === 'user') m.readByAdmin = true;
  }
  const rawId = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
  const validClientId = /^[a-zA-Z0-9_-]{1,120}$/.test(rawId) ? rawId : '';
  const existingReply = validClientId
    ? adminStore.messages[accountId].find((m) => m.id === validClientId)
    : undefined;
  if (existingReply) {
    res.status(200).json({ status: 'success', data: existingReply });
    return;
  }

  const reply: StoredSupportMessage = {
    id: validClientId || `adm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    from: 'admin',
    text,
    createdAt: new Date().toISOString(),
    readByAdmin: true,
  };
  adminStore.messages[accountId].push(reply);
  if (adminStore.messages[accountId].length > 500) {
    adminStore.messages[accountId] = adminStore.messages[accountId].slice(-500);
  }
  saveAdminStore();

  res.status(201).json({ status: 'success', data: reply });
});

app.post('/api/admin/messages/:accountId/end', requireAdmin, (req, res) => {
  const accountId = sanitizeAccountId(req.params.accountId);
  if (!accountId) {
    res.status(400).json({ status: 'error', message: 'Account ID is required.' });
    return;
  }
  const text =
    String(req.body?.text ?? '').trim().slice(0, 1000) ||
    'Conversation ended by GigaMart Agent. You are now back with the GigaMart Virtual Assistant — ask any basic question anytime, or tap "Speak with an agent" if you need human support again.';

  if (!adminStore.messages[accountId]) {
    adminStore.messages[accountId] = [];
  }
  for (const m of adminStore.messages[accountId]) {
    if (m.from === 'user') m.readByAdmin = true;
  }

  const rawId = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
  const validClientId = /^[a-zA-Z0-9_-]{1,120}$/.test(rawId) ? rawId : '';
  const existing = validClientId
    ? adminStore.messages[accountId].find((m) => m.id === validClientId)
    : undefined;
  if (existing) {
    res.status(200).json({ status: 'success', data: existing });
    return;
  }

  const endMsg: StoredSupportMessage = {
    id: validClientId || `end_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    from: 'admin',
    text,
    createdAt: new Date().toISOString(),
    readByAdmin: true,
  };
  adminStore.messages[accountId].push(endMsg);
  if (adminStore.messages[accountId].length > 500) {
    adminStore.messages[accountId] = adminStore.messages[accountId].slice(-500);
  }
  saveAdminStore();

  res.status(201).json({ status: 'success', data: endMsg });
});

app.post('/api/admin/messages/:accountId/read', requireAdmin, (req, res) => {
  const accountId = sanitizeAccountId(req.params.accountId);
  const msgs = adminStore.messages[accountId] ?? [];
  for (const m of msgs) {
    if (m.from === 'user') m.readByAdmin = true;
  }
  saveAdminStore();
  res.json({ status: 'success' });
});

app.delete('/api/admin/messages/:accountId', requireAdmin, (req, res) => {
  const accountId = sanitizeAccountId(req.params.accountId);
  delete adminStore.messages[accountId];
  saveAdminStore();
  res.json({ status: 'success' });
});

// Flagged Orders (duplicate protection queue) — Admin only
app.get('/api/admin/flagged-orders', requireAdmin, (_req, res) => {
  res.json({
    status: 'success',
    data: adminStore.flaggedOrders,
  });
});

const unpausingFlaggedRefs = new Set<string>();

app.post('/api/admin/flagged-orders/:id/approve', requireAdmin, async (req, res) => {
  const orderId = String(req.params.id ?? '').trim();
  if (!orderId) {
    res.status(400).json({ status: 'error', message: 'Missing flagged order ID.' });
    return;
  }

  let entry = adminStore.flaggedOrders.find((o) => o.id === orderId || o.orderReference === orderId);
  if (entry?.status === 'approved') {
    res.json({
      status: 'success',
      alreadyDispatched: true,
      data: { ...entry, orderStatus: 'processing' },
    });
    return;
  }

  if (entry && (entry.status === 'refunded' || entry.status === 'cancelled')) {
    res.status(409).json({
      status: 'error',
      message: `Order ${entry.orderReference} has already been ${entry.status} and cannot be sent to DataMart.`,
    });
    return;
  }

  if (!getApiKey()) {
    res.status(503).json({
      status: 'error',
      message: 'DATAMART_API_KEY is not configured on the server yet.',
    });
    return;
  }

  if (!entry) {
    const rawPhone = req.body?.phoneNumber ?? req.body?.recipient;
    const normalizedPhone = normalizeGhPhone(rawPhone);
    if (!/^0\d{9}$/.test(normalizedPhone)) {
      res.status(400).json({
        status: 'error',
        message: 'Cannot forward to DataMart: recipient phone number is invalid.',
      });
      return;
    }

    const mappedNetwork = NETWORK_CODE_MAP[String(req.body?.network ?? '').trim()];
    const displayNetwork = mappedNetwork ? toDisplayNetwork(mappedNetwork) : null;
    if (!mappedNetwork || !displayNetwork) {
      res.status(400).json({
        status: 'error',
        message: 'Cannot forward to DataMart: unsupported network.',
      });
      return;
    }

    const capacityNum = Number(req.body?.capacity ?? req.body?.gb);
    if (!Number.isFinite(capacityNum) || capacityNum <= 0 || capacityNum > 500) {
      res.status(400).json({
        status: 'error',
        message: 'Cannot forward to DataMart: invalid bundle size (GB).',
      });
      return;
    }

    const safeRef = String(req.body?.orderReference || orderId).trim().slice(0, 120);
    const amountNum = Number(req.body?.amount ?? 0);
    entry = {
      id: safeRef,
      orderReference: safeRef,
      network: displayNetwork,
      apiNetwork: mappedNetwork,
      capacity: capacityNum,
      phoneNumber: normalizedPhone,
      amount: Number.isFinite(amountNum) && amountNum >= 0 ? Number(amountNum.toFixed(2)) : 0,
      paymentMethod: req.body?.paymentMethod === 'momo' ? 'momo' : 'wallet',
      status: 'paused',
      reason:
        typeof req.body?.reason === 'string' && req.body.reason.trim()
          ? req.body.reason.trim().slice(0, 300)
          : `Duplicate order flagged automatically within 10 minutes (${displayNetwork} ${capacityNum}GB to ${normalizedPhone}).`,
      idempotencyKey: `flagged-unpause-${safeRef.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || crypto.randomUUID()}`,
      createdAt: new Date().toISOString(),
      accountId:
        typeof req.body?.accountId === 'string' && req.body.accountId.trim()
          ? req.body.accountId.trim().slice(0, 120)
          : undefined,
      customerName:
        typeof req.body?.customerName === 'string' && req.body.customerName.trim()
          ? req.body.customerName.trim().slice(0, 100)
          : undefined,
      customerEmail:
        typeof req.body?.customerEmail === 'string' && req.body.customerEmail.trim()
          ? req.body.customerEmail.trim().slice(0, 160)
          : undefined,
    };
  }

  const lockKey = (entry.orderReference || entry.id).toLowerCase();
  if (unpausingFlaggedRefs.has(lockKey)) {
    res.status(409).json({
      status: 'error',
      message: 'This order is already being sent to DataMart. Please wait a moment.',
    });
    return;
  }

  unpausingFlaggedRefs.add(lockKey);
  try {
    const idempotencyKey =
      entry.idempotencyKey ||
      `flagged-unpause-${entry.orderReference.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || crypto.randomUUID()}`;
    const payload = {
      phoneNumber: entry.phoneNumber,
      network: entry.apiNetwork,
      capacity: String(entry.capacity),
      gateway: 'wallet',
    };
    let dmResult = await callDatamart(DATAMART_PURCHASE_URL, 'POST', payload, {
      'X-Idempotency-Key': idempotencyKey,
    });
    if (dmResult.status === 404) {
      dmResult = await callDatamart('/purchase', 'POST', payload, {
        'X-Idempotency-Key': idempotencyKey,
      });
    }
    recordNetworkPurchaseOutcome(entry.network, dmResult.status, dmResult.data, entry.capacity);

    const dmData =
      dmResult.data?.data && typeof dmResult.data.data === 'object'
        ? (dmResult.data.data as Record<string, unknown>)
        : null;
    if (dmResult.status >= 200 && dmResult.status < 300 && dmResult.data?.status === 'success' && dmData) {
      entry.status = 'approved';
      entry.idempotencyKey = idempotencyKey;
      entry.datamartOrderRef = String(dmData.orderReference ?? '');
      entry.updatedAt = new Date().toISOString();
      recordFlaggedOrder(entry);
      recordOrderFingerprint(
        entry.network,
        entry.capacity,
        entry.phoneNumber,
        entry.datamartOrderRef || entry.orderReference
      );
      res.json({
        status: 'success',
        data: {
          ...entry,
          purchaseId: dmData.purchaseId ? String(dmData.purchaseId) : undefined,
          orderStatus: String(dmData.orderStatus ?? 'processing'),
        },
      });
      return;
    }

    res.status(dmResult.status >= 400 ? dmResult.status : 502).json({
      status: 'error',
      message:
        typeof dmResult.data?.message === 'string' && dmResult.data.message
          ? dmResult.data.message
          : 'Could not forward unpaused order to DataMart.',
    });
  } finally {
    unpausingFlaggedRefs.delete(lockKey);
  }
});

app.post('/api/admin/flagged-orders/:id/reject', requireAdmin, (req, res) => {
  const orderId = String(req.params.id ?? '').trim();
  const entry = adminStore.flaggedOrders.find((o) => o.id === orderId || o.orderReference === orderId);
  if (!entry) {
    res.status(404).json({ status: 'error', message: 'Flagged order not found on server.' });
    return;
  }
  entry.status = 'refunded';
  entry.updatedAt = new Date().toISOString();
  saveAdminStore();
  res.json({ status: 'success', data: entry });
});

// =========================================================================
// WhatsApp Cloud API Bridge (Customer Live Chat <-> Admin WhatsApp)
// =========================================================================

const WHATSAPP_API_RUNTIME_STATE: {
  lastOutboundAt: string | null;
  lastInboundAt: string | null;
  lastError: string | null;
} = {
  lastOutboundAt: null,
  lastInboundAt: null,
  lastError: null,
};

function normalizeWhatsAppDigits(raw: unknown): string {
  const digits = String(raw ?? '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.length === 10 && digits.startsWith('0')) {
    return `233${digits.slice(1)}`;
  }
  return digits;
}

function getWhatsAppConfig() {
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const adminPhone = normalizeWhatsAppDigits(process.env.WHATSAPP_ADMIN_PHONE || '');
  const verifyToken = (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim();
  const appSecret = (process.env.WHATSAPP_APP_SECRET || '').trim();
  const rawVersion = (process.env.WHATSAPP_GRAPH_API_VERSION || 'v25.0').trim();
  const apiVersion = /^v\d+\.\d+$/.test(rawVersion) ? rawVersion : 'v25.0';
  const alertTemplateName = (process.env.WHATSAPP_ALERT_TEMPLATE_NAME || '').trim();
  const alertTemplateLang = (process.env.WHATSAPP_ALERT_TEMPLATE_LANG || 'en_US').trim() || 'en_US';
  return {
    accessToken,
    phoneNumberId,
    adminPhone,
    verifyToken,
    appSecret,
    apiVersion,
    alertTemplateName,
    alertTemplateLang,
    canSend: Boolean(accessToken && phoneNumberId && adminPhone),
  };
}

function getWhatsAppShortCode(accountId: string): string {
  return crypto
    .createHash('sha256')
    .update(accountId)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
}

function findAccountIdByShortCode(code: string): string | null {
  const normalized = code.trim().toUpperCase();
  if (!/^[A-F0-9]{4,12}$/.test(normalized)) return null;
  const accountIds = Object.keys(adminStore.accounts);
  for (const id of accountIds) {
    if (getWhatsAppShortCode(id) === normalized) {
      return id;
    }
  }
  const msgAccountIds = Object.keys(adminStore.messages);
  for (const id of msgAccountIds) {
    if (getWhatsAppShortCode(id) === normalized) {
      return id;
    }
  }
  return null;
}

function rememberWhatsAppOutbound(wamid: string, accountId: string) {
  if (!wamid || !accountId) return;
  if (!adminStore.whatsappMessageMap || typeof adminStore.whatsappMessageMap !== 'object') {
    adminStore.whatsappMessageMap = {};
  }
  adminStore.whatsappMessageMap[wamid] = accountId;
  const keys = Object.keys(adminStore.whatsappMessageMap);
  if (keys.length > 1000) {
    const excess = keys.length - 1000;
    for (let i = 0; i < excess; i += 1) {
      delete adminStore.whatsappMessageMap[keys[i]];
    }
  }
  adminStore.lastWhatsAppAccountId = accountId;
  saveAdminStore();
}

function maskPhoneForStatus(digits: string): string {
  if (!digits) return '';
  if (digits.length <= 4) return '****';
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
}

async function sendWhatsAppGraphPayload(payload: Record<string, unknown>): Promise<{
  ok: boolean;
  wamid?: string;
  errorCode?: number;
  errorMessage?: string;
}> {
  const cfg = getWhatsAppConfig();
  if (!cfg.canSend) {
    return { ok: false, errorMessage: 'WhatsApp Cloud API is not configured.' };
  }
  const url = `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        ...payload,
      }),
    });
    const json = (await response.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { code?: number; message?: string };
    };
    if (!response.ok) {
      return {
        ok: false,
        errorCode: json.error?.code,
        errorMessage: json.error?.message || `HTTP ${response.status}`,
      };
    }
    const wamid = json.messages?.[0]?.id;
    return { ok: true, wamid: typeof wamid === 'string' ? wamid : undefined };
  } catch (err) {
    return {
      ok: false,
      errorMessage: err instanceof Error ? err.message : 'Network request failed.',
    };
  }
}

async function sendWhatsAppAgentAlert(params: {
  accountId: string;
  senderName: string;
  senderPhone: string;
  senderEmail: string;
  text: string;
  kind: 'ticket' | 'message';
  ticketNumber?: string;
  transactionReference?: string;
  orderSummary?: string;
  queued?: boolean;
}): Promise<void> {
  const cfg = getWhatsAppConfig();
  if (!cfg.canSend) return;

  const shortCode = getWhatsAppShortCode(params.accountId);
  const lines: string[] =
    params.kind === 'ticket'
      ? [
          `GigaMart Support Ticket ${params.ticketNumber || ''}${params.queued ? ' (Queued)' : ''}`.trim(),
          `Chat ID: #${shortCode}`,
          `Customer: ${params.senderName || 'Customer'}${params.senderPhone ? ` (${params.senderPhone})` : ''}`,
          params.senderEmail ? `Email: ${params.senderEmail}` : '',
          params.transactionReference ? `Ref: ${params.transactionReference}` : '',
          params.orderSummary ? `Order: ${params.orderSummary}` : '',
          '',
          params.text.slice(0, 1200),
          '',
          `Swipe Reply on this message to answer on GigaMart (or reply /end to close chat).`,
        ]
      : [
          `GigaMart Live Chat [#${shortCode}]`,
          `From: ${params.senderName || 'Customer'}${params.senderPhone ? ` (${params.senderPhone})` : ''}`,
          '',
          params.text.slice(0, 1500),
          '',
          `Swipe Reply to answer this customer (or reply /end to close).`,
        ];

  const bodyText = lines.filter((l, idx, arr) => l !== '' || (idx > 0 && arr[idx - 1] !== '')).join('\n');

  let result = await sendWhatsAppGraphPayload({
    to: cfg.adminPhone,
    type: 'text',
    text: { preview_url: false, body: bodyText.slice(0, 4000) },
  });

  // If outside the 24-hour customer service window (error 131047) and a template is configured, fall back to template
  if (!result.ok && result.errorCode === 131047 && cfg.alertTemplateName) {
    result = await sendWhatsAppGraphPayload({
      to: cfg.adminPhone,
      type: 'template',
      template: {
        name: cfg.alertTemplateName,
        language: { code: cfg.alertTemplateLang },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: (params.senderName || 'Customer').slice(0, 80) },
              { type: 'text', text: `#${shortCode}` },
              { type: 'text', text: params.text.replace(/\s+/g, ' ').slice(0, 200) },
            ],
          },
        ],
      },
    });
  }

  if (result.ok) {
    WHATSAPP_API_RUNTIME_STATE.lastOutboundAt = new Date().toISOString();
    WHATSAPP_API_RUNTIME_STATE.lastError = null;
    if (result.wamid) {
      rememberWhatsAppOutbound(result.wamid, params.accountId);
    } else {
      adminStore.lastWhatsAppAccountId = params.accountId;
      saveAdminStore();
    }
  } else {
    WHATSAPP_API_RUNTIME_STATE.lastError = result.errorMessage || 'Failed to send WhatsApp alert.';
    console.warn('[WhatsApp Cloud API] Alert failed:', result.errorCode ?? '', WHATSAPP_API_RUNTIME_STATE.lastError);
  }
}

// GET /api/webhooks/whatsapp — Meta Webhook verification challenge
app.get('/api/webhooks/whatsapp', (req, res) => {
  const cfg = getWhatsAppConfig();
  if (!cfg.verifyToken) {
    res.status(503).send('WHATSAPP_WEBHOOK_VERIFY_TOKEN is not configured.');
    return;
  }
  const mode = typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : '';
  const token = typeof req.query['hub.verify_token'] === 'string' ? req.query['hub.verify_token'] : '';
  const challenge = typeof req.query['hub.challenge'] === 'string' ? req.query['hub.challenge'] : '';

  const providedBuf = Buffer.from(token, 'utf8');
  const expectedBuf = Buffer.from(cfg.verifyToken, 'utf8');
  const tokenMatches =
    providedBuf.length === expectedBuf.length && crypto.timingSafeEqual(providedBuf, expectedBuf);

  if (mode === 'subscribe' && tokenMatches && challenge) {
    res.status(200).type('text/plain').send(challenge);
    return;
  }
  res.sendStatus(403);
});

// POST /api/webhooks/whatsapp — Receives verified WhatsApp replies from the admin phone
app.post('/api/webhooks/whatsapp', async (req, res) => {
  const cfg = getWhatsAppConfig();
  if (!cfg.appSecret) {
    res.status(503).json({
      status: 'error',
      code: 'MISSING_WHATSAPP_APP_SECRET',
      message: 'Add WHATSAPP_APP_SECRET in Secrets to accept verified WhatsApp webhooks.',
    });
    return;
  }

  const sigHeader = req.headers['x-hub-signature-256'];
  const rawSig = typeof sigHeader === 'string' ? sigHeader.trim() : '';
  if (!rawSig.startsWith('sha256=')) {
    res.status(401).json({ error: 'Missing signature' });
    return;
  }
  const providedHex = rawSig.slice('sha256='.length).trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(providedHex)) {
    res.status(401).json({ error: 'Invalid signature format' });
    return;
  }

  const rawBody = (req as express.Request & { rawBody?: string }).rawBody ?? '';
  const expectedHex = crypto
    .createHmac('sha256', cfg.appSecret)
    .update(rawBody)
    .digest('hex');

  const providedBuf = Buffer.from(providedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    res.status(401).json({ error: 'Invalid signature' });
    return;
  }

  const body = (req.body ?? {}) as {
    object?: string;
    entry?: Array<{
      changes?: Array<{
        field?: string;
        value?: {
          messages?: Array<{
            id?: string;
            from?: string;
            type?: string;
            context?: { id?: string };
            text?: { body?: string };
          }>;
        };
      }>;
    }>;
  };

  if (body.object !== 'whatsapp_business_account' || !Array.isArray(body.entry)) {
    res.status(200).json({ received: true });
    return;
  }

  for (const entry of body.entry) {
    const changes = Array.isArray(entry.changes) ? entry.changes : [];
    for (const change of changes) {
      if (change.field && change.field !== 'messages') continue;
      const incomingMessages = Array.isArray(change.value?.messages)
        ? change.value.messages
        : [];
      for (const msg of incomingMessages) {
        const fromDigits = normalizeWhatsAppDigits(msg.from);
        // Only accept replies originating from the authorized admin WhatsApp number
        if (!cfg.adminPhone || fromDigits !== cfg.adminPhone) {
          continue;
        }
        if (msg.type !== 'text') continue;
        const rawText = String(msg.text?.body ?? '').trim();
        if (!rawText) continue;

        let targetAccountId: string | null = null;
        let replyText = rawText;

        // Priority 1: Admin swiped "Reply" on a specific customer alert message
        const contextId = typeof msg.context?.id === 'string' ? msg.context.id.trim() : '';
        if (contextId && adminStore.whatsappMessageMap?.[contextId]) {
          targetAccountId = adminStore.whatsappMessageMap[contextId];
        }

        // Priority 2: Admin prefixed reply with #<shortCode>
        if (!targetAccountId) {
          const codeMatch = rawText.match(/^#([A-Fa-f0-9]{4,12})\s+([\s\S]+)$/);
          if (codeMatch) {
            const matched = findAccountIdByShortCode(codeMatch[1]);
            if (matched) {
              targetAccountId = matched;
              replyText = codeMatch[2].trim();
            }
          }
        }

        // Priority 3: Fallback to most recently alerted customer chat
        if (!targetAccountId && adminStore.lastWhatsAppAccountId) {
          targetAccountId = adminStore.lastWhatsAppAccountId;
        }

        if (!targetAccountId || !replyText) {
          if (cfg.canSend) {
            void sendWhatsAppGraphPayload({
              to: cfg.adminPhone,
              type: 'text',
              text: {
                preview_url: false,
                body: 'No active GigaMart chat found for that reply. Swipe right and Reply directly on a customer alert message.',
              },
            });
          }
          continue;
        }

        const isEndCommand = /^\/end\b/i.test(replyText);
        const finalText = isEndCommand
          ? 'Conversation ended by GigaMart Agent. You are now back with the GigaMart Virtual Assistant — ask any basic question anytime, or tap "Speak with an agent" if you need human support again.'
          : replyText.slice(0, 2000);

        const waMsgHash = crypto
          .createHash('sha256')
          .update(String(msg.id || `${Date.now()}_${rawText}`))
          .digest('hex')
          .slice(0, 16);
        const replyId = isEndCommand ? `wa_end_${waMsgHash}` : `wa_${waMsgHash}`;

        if (!adminStore.messages[targetAccountId]) {
          adminStore.messages[targetAccountId] = [];
        }
        const alreadySaved = adminStore.messages[targetAccountId].some((m) => m.id === replyId);
        if (!alreadySaved) {
          for (const existing of adminStore.messages[targetAccountId]) {
            if (existing.from === 'user') existing.readByAdmin = true;
          }
          adminStore.messages[targetAccountId].push({
            id: replyId,
            from: 'admin',
            text: finalText,
            createdAt: new Date().toISOString(),
            readByAdmin: true,
          });
          if (adminStore.messages[targetAccountId].length > 500) {
            adminStore.messages[targetAccountId] = adminStore.messages[targetAccountId].slice(-500);
          }
          saveAdminStore();
        }
        WHATSAPP_API_RUNTIME_STATE.lastInboundAt = new Date().toISOString();
      }
    }
  }

  res.status(200).json({ received: true });
});

// Admin: safe WhatsApp Cloud API bridge status (never leaks tokens or secrets)
app.get('/api/admin/whatsapp/status', requireAdmin, (_req, res) => {
  const cfg = getWhatsAppConfig();
  res.json({
    status: 'success',
    data: {
      configured: cfg.canSend,
      hasVerifyToken: Boolean(cfg.verifyToken),
      hasAppSecret: Boolean(cfg.appSecret),
      hasTemplate: Boolean(cfg.alertTemplateName),
      apiVersion: cfg.apiVersion,
      adminPhoneMasked: maskPhoneForStatus(cfg.adminPhone),
      webhookPath: '/api/webhooks/whatsapp',
      lastOutboundAt: WHATSAPP_API_RUNTIME_STATE.lastOutboundAt,
      lastInboundAt: WHATSAPP_API_RUNTIME_STATE.lastInboundAt,
      lastError: WHATSAPP_API_RUNTIME_STATE.lastError,
    },
  });
});

app.use(
  '/api',
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Unexpected server error.';
    if (!res.headersSent) {
      res.status(500).json({
        status: 'error',
        code: 'INTERNAL_SERVER_ERROR',
        message,
      });
    }
  }
);

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vitePkg = 'vite';
    const { createServer: createViteServer } = await import(/* @vite-ignore */ vitePkg);
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(resolvedDirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Datamart GH server listening on http://localhost:${PORT}`);
    // Run initial independent network probe immediately without delaying server startup
    void checkAllNetworksAvailability();

    const monitorInterval = setInterval(() => {
      void checkAllNetworksAvailability();
    }, SERVICE_POLL_INTERVAL_MS);
    monitorInterval.unref?.();
  });
}

if (!process.env.VERCEL) {
  void startServer();
}

export default app;
