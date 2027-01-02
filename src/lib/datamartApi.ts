import type { ServiceAvailabilitySnapshot } from '../types';
import { auth } from '../../firebase';

async function getCustomerAuthContext(explicitAccountId?: string): Promise<{
  accountId?: string;
  idToken?: string;
}> {
  const user = auth.currentUser;
  const accountId = explicitAccountId || user?.uid;
  if (!user) {
    return accountId ? { accountId } : {};
  }
  try {
    const idToken = await user.getIdToken();
    return { accountId, idToken };
  } catch {
    return { accountId };
  }
}

export interface VerifyNumberData {
  phoneNumber: string;
  network: string;
  servable: boolean;
  recommendation: 'sell_any' | 'activate_first';
  message: string;
  cached?: boolean;
}

export interface VerifyNumberResponse {
  status: 'success' | 'error';
  data?: VerifyNumberData;
  code?: string;
  message?: string;
  retryAfter?: number;
}

export interface BulkVerifyResultItem {
  number: string;
  normalized: string | null;
  accepted: boolean;
  reason: string | null;
}

export interface BulkVerifyResponse {
  status: 'success' | 'error';
  summary?: {
    total: number;
    accepted: number;
    rejected: number;
  };
  results?: BulkVerifyResultItem[];
  code?: string;
  message?: string;
}

export async function verifySingleNumber(
  phoneNumber: string
): Promise<{ ok: boolean; status: number; payload: VerifyNumberResponse }> {
  const res = await fetch('/api/verify-number', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phoneNumber }),
  });

  let payload: VerifyNumberResponse;
  try {
    payload = (await res.json()) as VerifyNumberResponse;
  } catch {
    payload = {
      status: 'error',
      message: 'Could not read response from verification server.',
    };
  }

  return { ok: res.ok && payload.status === 'success', status: res.status, payload };
}

export async function verifyBulkNumbers(
  numbers: string[]
): Promise<{ ok: boolean; status: number; payload: BulkVerifyResponse }> {
  const res = await fetch('/api/verify-number/bulk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ numbers }),
  });

  let payload: BulkVerifyResponse;
  try {
    payload = (await res.json()) as BulkVerifyResponse;
  } catch {
    payload = {
      status: 'error',
      message: 'Could not read response from bulk verification server.',
    };
  }

  return { ok: res.ok && payload.status === 'success', status: res.status, payload };
}

export interface PurchaseDataResult {
  purchaseId: string;
  orderReference: string;
  transactionReference: string;
  network: string;
  capacity: number;
  price: number;
  retailPrice?: number;
  wholesalePrice?: number;
  balanceBefore: number;
  balanceAfter: number;
  orderStatus: string;
  processingMethod?: string;
  flagged?: boolean;
  matchedOrderRef?: string;
  message?: string;
}

export interface PurchaseDataResponse {
  status: 'success' | 'flagged' | 'error';
  message?: string;
  code?: string;
  data?: PurchaseDataResult;
  currentBalance?: number;
  requiredAmount?: number;
  rateLimit?: {
    limit: number;
    remaining: number;
    resetInSeconds: number;
  };
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `dm-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export async function getApiConfigStatus(): Promise<{
  configured: boolean;
  withdrawalConfigured: boolean;
  webhookConfigured: boolean;
  paystackConfigured: boolean;
  paystackMode: 'test' | 'live' | null;
  retailMarkupPercent: number;
}> {
  try {
    const res = await fetch('/api/status');
    if (!res.ok) {
      return {
        configured: false,
        withdrawalConfigured: false,
        webhookConfigured: false,
        paystackConfigured: false,
        paystackMode: null,
        retailMarkupPercent: 0,
      };
    }
    const data = (await res.json()) as {
      configured?: boolean;
      withdrawalConfigured?: boolean;
      webhookConfigured?: boolean;
      paystackConfigured?: boolean;
      paystackMode?: 'test' | 'live' | null;
      retailMarkupPercent?: number;
    };
    return {
      configured: Boolean(data.configured),
      withdrawalConfigured: Boolean(data.withdrawalConfigured),
      webhookConfigured: Boolean(data.webhookConfigured),
      paystackConfigured: Boolean(data.paystackConfigured),
      paystackMode: data.paystackMode ?? null,
      retailMarkupPercent: Number.isFinite(Number(data.retailMarkupPercent))
        ? Number(data.retailMarkupPercent)
        : 0,
    };
  } catch {
    return {
      configured: false,
      withdrawalConfigured: false,
      webhookConfigured: false,
      paystackConfigured: false,
      paystackMode: null,
      retailMarkupPercent: 0,
    };
  }
}

export async function getApiStatus(): Promise<boolean> {
  const status = await getApiConfigStatus();
  return status.configured;
}

export async function purchaseDataBundle(payload: {
  phoneNumber: string;
  network: 'MTN' | 'ATigo' | 'Telecel' | 'YELLO' | 'TELECEL' | 'AT_PREMIUM';
  capacity: number;
  idempotencyKey: string;
  accountId?: string;
  customerName?: string;
  customerEmail?: string;
}): Promise<{ ok: boolean; status: number; payload: PurchaseDataResponse }> {
  const authCtx = await getCustomerAuthContext(payload.accountId);
  const res = await fetch('/api/purchase', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Idempotency-Key': payload.idempotencyKey,
      ...(authCtx.idToken ? { 'X-Firebase-Id-Token': authCtx.idToken } : {}),
    },
    body: JSON.stringify({
      phoneNumber: payload.phoneNumber,
      network: payload.network,
      capacity: String(payload.capacity),
      gateway: 'wallet',
      ...(authCtx.accountId ? { accountId: authCtx.accountId } : {}),
      ...(payload.customerName ? { customerName: payload.customerName } : {}),
      ...(payload.customerEmail ? { customerEmail: payload.customerEmail } : {}),
    }),
  });

  let data: PurchaseDataResponse;
  try {
    data = (await res.json()) as PurchaseDataResponse;
  } catch {
    data = {
      status: 'error',
      message: 'Could not read purchase response from server.',
    };
  }

  return {
    ok: res.ok && (data.status === 'success' || data.status === 'flagged'),
    status: res.status,
    payload: data,
  };
}

export interface BulkPurchaseOrderInput {
  phoneNumber: string;
  network: 'MTN' | 'ATigo' | 'Telecel' | 'YELLO' | 'TELECEL' | 'AT_PREMIUM';
  capacity: string;
  ref?: string;
}

export interface BulkPurchaseResultItem {
  index: number;
  ref?: string;
  phoneNumber: string;
  network: string;
  capacity: string;
  price: number;
  status: string;
  purchaseId?: string;
  orderReference?: string;
  transactionReference?: string;
  balanceBefore?: number;
  balanceAfter?: number;
  error?: string;
}

export interface BulkPurchaseResponse {
  status: 'success' | 'error';
  message?: string;
  code?: string;
  data?: {
    summary?: {
      total: number;
      successful: number;
      failed: number;
      invalid: number;
      totalCharged: number;
      remainingBalance: number;
    };
    results?: BulkPurchaseResultItem[];
    validationErrors?: unknown[];
    // Insufficient balance fields
    totalCost?: number;
    walletBalance?: number;
    validOrders?: number;
    shortfall?: number;
  };
}

export async function purchaseBulkData(payload: {
  orders: BulkPurchaseOrderInput[];
  idempotencyKey: string;
}): Promise<{ ok: boolean; status: number; payload: BulkPurchaseResponse }> {
  const res = await fetch('/api/bulk-purchase', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Idempotency-Key': payload.idempotencyKey,
    },
    body: JSON.stringify({ orders: payload.orders }),
  });

  let data: BulkPurchaseResponse;
  try {
    data = (await res.json()) as BulkPurchaseResponse;
  } catch {
    data = {
      status: 'error',
      message: 'Could not read bulk purchase response from server.',
    };
  }

  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export type OrderStatusValue =
  | 'pending'
  | 'waiting'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'refunded'
  | 'cancelled';

export interface OrderStatusData {
  orderId: string;
  reference: string;
  phoneNumber: string;
  network: string;
  capacity: number;
  price: number;
  orderStatus: OrderStatusValue | string;
  processingMethod?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface OrderStatusResponse {
  status: 'success' | 'error';
  message?: string;
  code?: string;
  data?: OrderStatusData;
}

export async function checkOrderStatus(
  reference: string
): Promise<{ ok: boolean; status: number; payload: OrderStatusResponse }> {
  const trimmed = reference.trim();
  const res = await fetch(`/api/order-status/${encodeURIComponent(trimmed)}`);

  let data: OrderStatusResponse;
  try {
    data = (await res.json()) as OrderStatusResponse;
  } catch {
    data = {
      status: 'error',
      message: 'Could not read order status response from server.',
    };
  }

  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export function mapOrderStatusLabel(rawStatus: string):
  | 'Delivered'
  | 'Completed'
  | 'Processing'
  | 'Pending'
  | 'Waiting'
  | 'Paused'
  | 'Failed'
  | 'Refunded'
  | 'Cancelled' {
  switch (rawStatus.toLowerCase()) {
    case 'paused':
    case 'flagged':
      return 'Paused';
    case 'completed':
      return 'Completed';
    case 'delivered':
      return 'Delivered';
    case 'processing':
      return 'Processing';
    case 'waiting':
      return 'Waiting';
    case 'failed':
      return 'Failed';
    case 'refunded':
      return 'Refunded';
    case 'cancelled':
      return 'Cancelled';
    default:
      return 'Pending';
  }
}

export function getOrderStatusTextClass(status: string): string {
  switch (status.toLowerCase()) {
    case 'completed':
    case 'delivered':
      return 'text-[#00e676]';
    case 'processing':
      return 'text-sky-400';
    case 'waiting':
      return 'text-orange-400';
    case 'pending':
      return 'text-[#ffc107]';
    case 'failed':
      return 'text-rose-400';
    case 'refunded':
    case 'cancelled':
      return 'text-slate-400';
    default:
      return 'text-slate-300';
  }
}

export function getOrderStatusSurfaceClass(status: string): string {
  switch (status.toLowerCase()) {
    case 'completed':
    case 'delivered':
      return 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300';
    case 'processing':
      return 'bg-sky-500/15 border-sky-500/35 text-sky-300';
    case 'waiting':
      return 'bg-orange-500/15 border-orange-500/35 text-orange-300';
    case 'pending':
      return 'bg-amber-500/15 border-amber-500/35 text-amber-300';
    case 'failed':
      return 'bg-rose-500/15 border-rose-500/35 text-rose-300';
    case 'refunded':
    case 'cancelled':
      return 'bg-slate-500/15 border-slate-500/35 text-slate-300';
    default:
      return 'bg-white/10 border-white/15 text-slate-200';
  }
}

export function formatNetworkCode(code: string): string {
  switch (code.toUpperCase()) {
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
      return code;
  }
}

export interface CancelOrderData {
  reference: string;
  orderId?: string;
  orderStatus: string;
  previousStatus?: string;
  refunded?: boolean;
  refundAmount?: number;
  refundReference?: string;
  balanceAfter?: number;
  cancelledAt?: string;
  alreadyCancelled?: boolean;
}

export interface CancelOrderResponse {
  status: 'success' | 'error';
  message?: string;
  code?: string;
  data?: CancelOrderData;
}

export async function cancelOrder(
  reference: string,
  reason?: string
): Promise<{ ok: boolean; status: number; payload: CancelOrderResponse }> {
  const res = await fetch('/api/cancel-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      reference: reference.trim(),
      ...(reason && reason.trim() ? { reason: reason.trim() } : {}),
    }),
  });

  let data: CancelOrderResponse;
  try {
    data = (await res.json()) as CancelOrderResponse;
  } catch {
    data = {
      status: 'error',
      message: 'Could not read cancel order response from server.',
    };
  }

  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export function getCancelOrderErrorMessage(code?: string, fallback?: string): string {
  switch (code) {
    case 'ORDER_NOT_CANCELLABLE':
      return fallback || 'This order can only be cancelled while its status is pending or waiting.';
    case 'ORDER_IN_PROGRESS':
      return (
        fallback ||
        'This order has already been picked up for delivery and can no longer be cancelled. It will complete or fail on its own.'
      );
    case 'ORDER_NOT_REFUNDABLE_HERE':
      return fallback || 'This order was not paid from your wallet and cannot be refunded here.';
    case 'ORDER_NOT_FOUND':
      return fallback || 'No order with that reference was found on your account.';
    case 'API_KEY_REQUIRED':
      return fallback || 'Live order cancellation is temporarily unavailable.';
    default:
      return fallback || 'Could not cancel this order. Please check its status and try again.';
  }
}

export interface DeliveryTrackerOrderItem {
  phone: string;
  network: string;
  capacity: number;
  deliveryStatus: string;
}

export interface DeliveryTrackerData {
  message?: string;
  scanner?: {
    active: boolean;
    waiting: boolean;
    waitSeconds: number;
  };
  stats?: {
    checked: number;
    delivered: number;
    partial: number;
    pending: number;
    failed: number;
  };
  lastDelivered?: {
    trackingId?: string;
    duration?: string;
    summary?: string;
  } | null;
  fastLane?: {
    trackingId?: string;
    duration?: string;
    summary?: string;
  } | null;
  standardQueue?: {
    trackingId?: string;
    duration?: string;
    summary?: string;
  } | null;
  checkingNow?: {
    trackingId?: string;
    summary?: string;
  } | null;
  yourOrders?: {
    inCurrentBatch?: DeliveryTrackerOrderItem[];
    inLastDeliveredBatch?: DeliveryTrackerOrderItem[];
  };
}

export interface DeliveryTrackerResponse {
  status: 'success' | 'error';
  code?: string;
  message?: string;
  data?: DeliveryTrackerData;
}

export async function fetchDeliveryTracker(): Promise<{
  ok: boolean;
  status: number;
  payload: DeliveryTrackerResponse;
}> {
  const res = await fetch('/api/delivery-tracker');

  let data: DeliveryTrackerResponse;
  try {
    data = (await res.json()) as DeliveryTrackerResponse;
  } catch {
    data = {
      status: 'error',
      message: 'Could not read delivery tracker response from server.',
    };
  }

  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export interface DataPackageItem {
  capacity: number;
  mb?: number;
  network: string;
  price: number;
  inStock?: boolean;
}

export interface DataPackagesResponse {
  status: 'success' | 'error';
  pricingTier?: string;
  message?: string;
  data?: Record<string, DataPackageItem[]> | DataPackageItem[];
}

export async function fetchDataPackages(
  network?: 'MTN' | 'ATigo' | 'Telecel' | 'YELLO' | 'TELECEL' | 'AT_PREMIUM'
): Promise<{ ok: boolean; status: number; payload: DataPackagesResponse }> {
  const qs = network ? `?network=${encodeURIComponent(network)}` : '';
  const res = await fetch(`/api/data-packages${qs}`);

  let data: DataPackagesResponse;
  try {
    data = (await res.json()) as DataPackagesResponse;
  } catch {
    data = {
      status: 'error',
      message: 'Could not read data packages response from server.',
    };
  }

  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export interface MappedBundlePlan {
  id: string;
  network: 'MTN' | 'ATigo' | 'Telecel';
  label: string;
  gb: number;
  price: number;
  validity: string;
  category: 'standard';
  inStock: boolean;
}

export function mapDataPackagesToPlans(
  rawData: DataPackagesResponse['data']
): MappedBundlePlan[] {
  if (!rawData) return [];

  const buckets: { code: string; items: DataPackageItem[] }[] = [];
  if (Array.isArray(rawData)) {
    const grouped: Record<string, DataPackageItem[]> = {};
    for (const item of rawData) {
      const code = String(item.network || 'YELLO').toUpperCase();
      if (!grouped[code]) grouped[code] = [];
      grouped[code].push(item);
    }
    for (const [code, items] of Object.entries(grouped)) {
      buckets.push({ code, items });
    }
  } else {
    for (const [code, items] of Object.entries(rawData)) {
      if (Array.isArray(items)) {
        buckets.push({ code: code.toUpperCase(), items });
      }
    }
  }

  const planMap = new Map<string, { plan: MappedBundlePlan; priority: number }>();
  for (const { code, items } of buckets) {
    const network: 'MTN' | 'ATigo' | 'Telecel' | null =
      code === 'YELLO' || code === 'MTN'
        ? 'MTN'
        : code === 'TELECEL'
        ? 'Telecel'
        : code === 'AT_PREMIUM' || code === 'ATIGO' || code === 'AT'
        ? 'ATigo'
        : null;
    if (!network) continue;

    // Prefer canonical API codes when multiple aliases return the same GB size
    const priority =
      code === 'AT_PREMIUM' || code === 'YELLO' || code === 'TELECEL' ? 2 : 1;

    const sorted = [...items]
      .filter((item) => Number.isFinite(Number(item.capacity)) && Number.isFinite(Number(item.price)))
      .sort((a, b) => Number(a.capacity) - Number(b.capacity));

    for (const item of sorted) {
      const gb = Number(item.capacity);
      const price = Number(item.price);
      if (gb <= 0 || price < 0) continue;
      if (network === 'MTN' && gb === 100) continue;
      const id = `${network.toLowerCase()}-${gb}`;
      const existing = planMap.get(id);
      if (!existing || priority > existing.priority) {
        planMap.set(id, {
          priority,
          plan: {
            id,
            network,
            label: `${gb}GB`,
            gb,
            price,
            validity: 'No Expiry',
            category: 'standard',
            // Never assume a bundle is in stock simply because it appears in the catalogue
            inStock: item.inStock === true,
          },
        });
      }
    }
  }

  return Array.from(planMap.values())
    .map((entry) => entry.plan)
    .sort((a, b) => (a.network === b.network ? a.gb - b.gb : a.network.localeCompare(b.network)));
}

export interface BalanceData {
  balance: number;
  currency: string;
  user?: {
    id?: string;
    name?: string;
    email?: string;
  };
  timestamp?: string;
}

export interface BalanceResponse {
  status: 'success' | 'error';
  message?: string;
  data?: BalanceData;
}

export async function fetchWalletBalance(): Promise<{
  ok: boolean;
  status: number;
  payload: BalanceResponse;
}> {
  const res = await fetch('/api/balance');

  let data: BalanceResponse;
  try {
    data = (await res.json()) as BalanceResponse;
  } catch {
    data = {
      status: 'error',
      message: 'Could not read balance response from server.',
    };
  }

  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

/* ----------------------------- Result Checkers ---------------------------- */

export type CheckerType = 'WAEC' | 'BECE';

export interface CheckerProduct {
  id: string;
  name: CheckerType | string;
  description?: string;
  price: number;
  inStock: boolean;
  stockCount: number;
}

export interface CheckerCard {
  purchaseId: string;
  reference: string;
  checkerType: string;
  serialNumber: string;
  pin: string;
  phoneNumber?: string;
  price: number;
  createdAt?: string;
}

export interface CheckerPurchaseResponse {
  status: 'success' | 'error';
  message?: string;
  code?: string;
  data?: CheckerCard & {
    balanceBefore?: number;
    balanceAfter?: number;
    transactionId?: string;
    smsNotification?: { sent: boolean; message?: string };
  };
}

export interface CheckerBulkPurchaseResponse {
  status: 'success' | 'error';
  message?: string;
  code?: string;
  data?: {
    checkerType: string;
    quantity: number;
    pricePerCard: number;
    totalCost: number;
    phoneNumber: string;
    balanceBefore?: number;
    balanceAfter?: number;
    cards: CheckerCard[];
    smsNotification?: { sent: boolean; message?: string };
  };
}

export interface CheckerOrderStatusResponse {
  status: 'success' | 'error';
  message?: string;
  code?: string;
  data?: CheckerCard & {
    orderStatus: string;
    paymentMethod?: string;
    updatedAt?: string;
    transaction?: {
      id?: string;
      balanceBefore?: number;
      balanceAfter?: number;
      status?: string;
    };
  };
}

export async function fetchCheckerProducts(): Promise<{
  ok: boolean;
  status: number;
  payload: { status: 'success' | 'error'; message?: string; data?: CheckerProduct[] };
}> {
  const res = await fetch('/api/checkers/products');
  let data: { status: 'success' | 'error'; message?: string; data?: CheckerProduct[] };
  try {
    data = (await res.json()) as {
      status: 'success' | 'error';
      message?: string;
      data?: CheckerProduct[];
    };
  } catch {
    data = { status: 'error', message: 'Could not read checker products response.' };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export async function validateCheckerReference(reference: string): Promise<{
  ok: boolean;
  available?: boolean;
  message?: string;
}> {
  const res = await fetch('/api/checkers/validate-reference', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reference: reference.trim() }),
  });
  try {
    const data = (await res.json()) as {
      status: 'success' | 'error';
      message?: string;
      data?: { available?: boolean; exists?: boolean };
    };
    return {
      ok: res.ok && data.status === 'success',
      available: data.data?.available,
      message: data.message,
    };
  } catch {
    return { ok: false, message: 'Could not validate reference.' };
  }
}

export async function purchaseCheckerCard(payload: {
  checkerType: CheckerType;
  phoneNumber: string;
  ref?: string;
  skipSms?: boolean;
}): Promise<{ ok: boolean; status: number; payload: CheckerPurchaseResponse }> {
  const res = await fetch('/api/checkers/purchase', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  let data: CheckerPurchaseResponse;
  try {
    data = (await res.json()) as CheckerPurchaseResponse;
  } catch {
    data = { status: 'error', message: 'Could not read checker purchase response.' };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export async function purchaseCheckerBulk(payload: {
  checkerType: CheckerType;
  phoneNumber: string;
  quantity: number;
  ref?: string;
  skipSms?: boolean;
}): Promise<{ ok: boolean; status: number; payload: CheckerBulkPurchaseResponse }> {
  const res = await fetch('/api/checkers/bulk-purchase', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  let data: CheckerBulkPurchaseResponse;
  try {
    data = (await res.json()) as CheckerBulkPurchaseResponse;
  } catch {
    data = { status: 'error', message: 'Could not read bulk checker purchase response.' };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export async function checkCheckerOrderStatus(
  reference: string
): Promise<{ ok: boolean; status: number; payload: CheckerOrderStatusResponse }> {
  const res = await fetch(`/api/checkers/order-status/${encodeURIComponent(reference.trim())}`);
  let data: CheckerOrderStatusResponse;
  try {
    data = (await res.json()) as CheckerOrderStatusResponse;
  } catch {
    data = { status: 'error', message: 'Could not read checker order status response.' };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

/* ------------------------------ Withdrawal API ---------------------------- */

export type WithdrawalNetwork = 'MTN' | 'TELECEL' | 'AIRTELTIGO';

export type WithdrawalStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'refunded';

export interface WithdrawalLimits {
  walletBalance: number;
  feePercent: number;
  singleTxnLimit: number;
  dailyLimit: number;
  todayWithdrawn: number;
  todayRemaining: number;
  totalWithdrawn: number;
  hmacRequired: boolean;
}

export interface WithdrawalRecord {
  reference: string;
  clientRef?: string | null;
  status: WithdrawalStatus | string;
  amount: number;
  fee: number;
  feePercent: number;
  totalCharged: number;
  recipient: {
    phone: string;
    network: WithdrawalNetwork | string;
    name?: string | null;
  };
  provider?: string;
  balanceBefore?: number;
  balanceAfter?: number;
  createdAt?: string;
  updatedAt?: string;
  failureReason?: string | null;
}

export interface WithdrawalResponse {
  status: 'success' | 'error';
  code?: string;
  message?: string;
  data?: WithdrawalRecord;
}

export interface WithdrawalListResponse {
  status: 'success' | 'error';
  code?: string;
  message?: string;
  data?: {
    withdrawals: WithdrawalRecord[];
    summary?: {
      count: number;
      totalAmount: number;
      completedCount: number;
      completedAmount: number;
    };
    filters?: {
      status?: string | null;
      from?: string | null;
      to?: string | null;
    };
    pagination?: {
      page: number;
      limit: number;
      total: number;
      pages: number;
    };
  };
}

export async function fetchWithdrawalLimits(): Promise<{
  ok: boolean;
  status: number;
  payload: { status: 'success' | 'error'; code?: string; message?: string; data?: WithdrawalLimits };
}> {
  const res = await fetch('/api/withdrawals/meta/limits');
  let data: {
    status: 'success' | 'error';
    code?: string;
    message?: string;
    data?: WithdrawalLimits;
  };
  try {
    data = (await res.json()) as {
      status: 'success' | 'error';
      code?: string;
      message?: string;
      data?: WithdrawalLimits;
    };
  } catch {
    data = { status: 'error', message: 'Could not read withdrawal limits response.' };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export async function createWithdrawal(
  payload: {
    amount: number;
    phoneNumber: string;
    network: WithdrawalNetwork;
    recipientName?: string;
    clientRef?: string;
  },
  idempotencyKey: string
): Promise<{ ok: boolean; status: number; payload: WithdrawalResponse }> {
  const res = await fetch('/api/withdrawals', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(payload),
  });
  let data: WithdrawalResponse;
  try {
    data = (await res.json()) as WithdrawalResponse;
  } catch {
    data = {
      status: 'error',
      message: 'Could not read withdrawal response. Retry safely with the same idempotency key.',
    };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export async function fetchWithdrawalStatus(
  reference: string
): Promise<{ ok: boolean; status: number; payload: WithdrawalResponse }> {
  const res = await fetch(`/api/withdrawals/${encodeURIComponent(reference.trim())}`);
  let data: WithdrawalResponse;
  try {
    data = (await res.json()) as WithdrawalResponse;
  } catch {
    data = { status: 'error', message: 'Could not read withdrawal status response.' };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export async function fetchWithdrawals(params?: {
  status?: WithdrawalStatus | '';
  date?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}): Promise<{ ok: boolean; status: number; payload: WithdrawalListResponse }> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.date) qs.set('date', params.date);
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));

  const query = qs.toString() ? `?${qs.toString()}` : '';
  const res = await fetch(`/api/withdrawals${query}`);
  let data: WithdrawalListResponse;
  try {
    data = (await res.json()) as WithdrawalListResponse;
  } catch {
    data = { status: 'error', message: 'Could not read withdrawals list response.' };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export function getWithdrawalStatusTextClass(status: string): string {
  switch (status.toLowerCase()) {
    case 'completed':
      return 'text-[#00e676]';
    case 'processing':
      return 'text-sky-400';
    case 'pending':
      return 'text-[#ffc107]';
    case 'failed':
      return 'text-rose-400';
    case 'refunded':
      return 'text-slate-400';
    default:
      return 'text-slate-300';
  }
}

export function getWithdrawalStatusSurfaceClass(status: string): string {
  switch (status.toLowerCase()) {
    case 'completed':
      return 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300';
    case 'processing':
      return 'bg-sky-500/15 border-sky-500/35 text-sky-300';
    case 'pending':
      return 'bg-amber-500/15 border-amber-500/35 text-amber-300';
    case 'failed':
      return 'bg-rose-500/15 border-rose-500/35 text-rose-300';
    case 'refunded':
      return 'bg-slate-500/15 border-slate-500/35 text-slate-300';
    default:
      return 'bg-white/10 border-white/15 text-slate-200';
  }
}

export function getWithdrawalErrorMessage(code?: string, fallback?: string): string {
  switch (code) {
    case 'MISSING_API_KEY':
      return fallback || 'Live withdrawals are temporarily unavailable.';
    case 'MISSING_SIGNING_SECRET':
      return (
        fallback ||
        'Add DATAMART_SIGNING_SECRET in AI Studio Secrets to enable HMAC-signed MoMo withdrawals.'
      );
    case 'MISSING_IDEMPOTENCY_KEY':
      return fallback || 'Idempotency key was missing. Please retry the payout.';
    case 'AMOUNT_TOO_SMALL':
      return fallback || 'Minimum single withdrawal amount is GHS 10.00.';
    case 'AMOUNT_EXCEEDS_LIMIT':
      return fallback || 'This amount exceeds your single withdrawal transaction limit.';
    case 'INVALID_PHONE':
      return fallback || 'Enter a valid 10-digit Ghanaian Mobile Money number.';
    case 'INVALID_NETWORK':
      return fallback || 'Choose MTN, TELECEL, or AIRTELTIGO.';
    case 'NETWORK_MISMATCH':
      return fallback || 'Phone number prefix does not match the selected Mobile Money network.';
    case 'INSUFFICIENT_BALANCE':
      return fallback || 'Wallet balance must cover the withdrawal amount plus the service fee.';
    case 'DAILY_LIMIT_REACHED':
      return fallback || 'This withdrawal would exceed your daily withdrawal cap.';
    case 'INVALID_SIGNATURE':
      return (
        fallback ||
        'HMAC signature mismatch. Check DATAMART_SIGNING_SECRET in AI Studio Secrets (5 bad attempts auto-disable withdrawals).'
      );
    case 'INVALID_TIMESTAMP':
      return fallback || 'Request timestamp was outside the 5-minute window. Please retry.';
    case 'WITHDRAWAL_NOT_ENABLED':
      return (
        fallback ||
        'Withdrawal API is disabled by default on this key. Ask DataMart support to enable it and issue a signing secret.'
      );
    case 'IP_NOT_ALLOWED':
      return fallback || 'This server IP is not in your DataMart withdrawal allowlist.';
    case 'RATE_LIMIT_EXCEEDED':
      return fallback || 'Too many withdrawal requests (limit: 30/min). Wait a moment and retry.';
    case 'PROVIDER_FAILED':
      return fallback || 'Mobile Money provider rejected the payout. Your wallet was refunded automatically.';
    default:
      return fallback || 'Could not process withdrawal. Retry safely with the same idempotency key.';
  }
}

/* --------------------- Transactions & Referral Bonus API ------------------ */

export interface AccountTransactionItem {
  _id?: string;
  id?: string;
  type: string;
  amount: number;
  status: string;
  reference: string;
  gateway?: string;
  description?: string;
  balanceBefore?: number;
  balanceAfter?: number;
  balanceChange?: number;
  isCredit?: boolean;
  relatedPurchase?: {
    _id?: string;
    phoneNumber?: string;
    network?: string;
    capacity?: number;
  } | null;
  createdAt: string;
}

export interface AccountPagination {
  currentPage: number;
  totalPages: number;
  totalItems: number;
}

export interface TransactionsListResponse {
  status: 'success' | 'error';
  code?: string;
  message?: string;
  data?: {
    transactions: AccountTransactionItem[];
    currentBalance?: number;
    pagination?: AccountPagination;
  };
}

export async function fetchAccountTransactions(
  page = 1,
  limit = 20
): Promise<{ ok: boolean; status: number; payload: TransactionsListResponse }> {
  const res = await fetch(`/api/transactions?page=${page}&limit=${limit}`);
  let data: TransactionsListResponse;
  try {
    data = (await res.json()) as TransactionsListResponse;
  } catch {
    data = { status: 'error', message: 'Could not read account transactions response.' };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export interface PurchaseHistoryItem {
  _id?: string;
  id?: string;
  orderReference?: string;
  reference?: string;
  geonetReference?: string;
  originalReference?: string;
  transactionReference?: string;
  apiOrderId?: string | number;
  trackingId?: string | number;
  trackId?: string | number;
  phoneNumber?: string;
  recipient?: string;
  network?: string;
  capacity?: number;
  price?: number;
  amount?: number;
  status?: string;
  orderStatus?: string;
  processingMethod?: string;
  balanceBefore?: number;
  balanceAfter?: number;
  createdAt?: string;
  updatedAt?: string;
  deliveredAt?: string;
  completedAt?: string;
}

export interface PurchaseHistoryResponse {
  status: 'success' | 'error';
  code?: string;
  message?: string;
  data?: {
    purchases?: PurchaseHistoryItem[];
    history?: PurchaseHistoryItem[];
    orders?: PurchaseHistoryItem[];
    pagination?: AccountPagination;
  } | PurchaseHistoryItem[];
}

export async function fetchPurchaseHistory(
  userId: string,
  page = 1,
  limit = 20
): Promise<{ ok: boolean; status: number; payload: PurchaseHistoryResponse }> {
  const res = await fetch(
    `/api/purchase-history/${encodeURIComponent(userId.trim())}?page=${page}&limit=${limit}`
  );
  let data: PurchaseHistoryResponse;
  try {
    data = (await res.json()) as PurchaseHistoryResponse;
  } catch {
    data = { status: 'error', message: 'Could not read purchase history response.' };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export interface ClaimReferralResponse {
  status: 'success' | 'error';
  code?: string;
  message?: string;
  data?: {
    claimedAmount?: number;
    amount?: number;
    bonusAmount?: number;
    balanceAfter?: number;
    newBalance?: number;
    claimedCount?: number;
  };
}

export async function claimReferralBonus(): Promise<{
  ok: boolean;
  status: number;
  payload: ClaimReferralResponse;
}> {
  const res = await fetch('/api/claim-referral-bonus', { method: 'POST' });
  let data: ClaimReferralResponse;
  try {
    data = (await res.json()) as ClaimReferralResponse;
  } catch {
    data = { status: 'error', message: 'Could not read referral bonus response.' };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

/* ------------------------------ Webhooks API ------------------------------ */

export type WebhookEventType =
  | 'order.created'
  | 'order.processing'
  | 'order.waiting'
  | 'order.completed'
  | 'order.failed'
  | 'order.refunded';

export interface WebhookOrderEvent {
  id: string;
  event: WebhookEventType | string;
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

export interface WebhookEventsResponse {
  status: 'success' | 'error';
  data?: {
    configured: boolean;
    endpointPath: string;
    supportedEvents: string[];
    events: WebhookOrderEvent[];
  };
}

export async function fetchWebhookEvents(): Promise<{
  ok: boolean;
  status: number;
  payload: WebhookEventsResponse;
}> {
  const res = await fetch('/api/webhooks/events');
  let data: WebhookEventsResponse;
  try {
    data = (await res.json()) as WebhookEventsResponse;
  } catch {
    data = { status: 'error' };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export function getWebhookEventBadgeClass(event: string): string {
  switch (event.toLowerCase()) {
    case 'order.completed':
      return 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300';
    case 'order.processing':
      return 'bg-sky-500/15 border-sky-500/35 text-sky-300';
    case 'order.waiting':
      return 'bg-orange-500/15 border-orange-500/35 text-orange-300';
    case 'order.created':
      return 'bg-indigo-500/15 border-indigo-500/35 text-indigo-300';
    case 'order.failed':
      return 'bg-rose-500/15 border-rose-500/35 text-rose-300';
    case 'order.refunded':
      return 'bg-slate-500/15 border-slate-500/35 text-slate-300';
    default:
      return 'bg-white/10 border-white/15 text-slate-200';
  }
}

/* ----------------------------- Paystack Checkout -------------------------- */

export interface PaystackInitData {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
  amount: number;
  depositAmount?: number;
  feeAmount?: number;
  currency: string;
  mode: 'test' | 'live' | null;
}

export interface PaystackVerifyData {
  reference: string;
  paid: boolean;
  paystackStatus: string;
  amount: number;
  totalPaid?: number;
  feeAmount?: number;
  currency: string;
  channel: string;
  gatewayResponse: string;
  paidAt?: string;
  customerEmail?: string;
  mode: 'test' | 'live' | null;
}

export async function initializePaystackPayment(payload: {
  amount: number;
  email: string;
  channel: 'mobile_money' | 'card';
  phone?: string;
  includeFee?: boolean;
}): Promise<{
  ok: boolean;
  status: number;
  payload: { status: 'success' | 'error'; code?: string; message?: string; data?: PaystackInitData };
}> {
  const res = await fetch('/api/paystack/initialize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  let data: {
    status: 'success' | 'error';
    code?: string;
    message?: string;
    data?: PaystackInitData;
  };
  try {
    data = (await res.json()) as {
      status: 'success' | 'error';
      code?: string;
      message?: string;
      data?: PaystackInitData;
    };
  } catch {
    data = { status: 'error', message: 'Could not read Paystack checkout response.' };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export async function verifyPaystackPayment(reference: string): Promise<{
  ok: boolean;
  status: number;
  payload: { status: 'success' | 'error'; code?: string; message?: string; data?: PaystackVerifyData };
}> {
  const res = await fetch(`/api/paystack/verify/${encodeURIComponent(reference.trim())}`);
  let data: {
    status: 'success' | 'error';
    code?: string;
    message?: string;
    data?: PaystackVerifyData;
  };
  try {
    data = (await res.json()) as {
      status: 'success' | 'error';
      code?: string;
      message?: string;
      data?: PaystackVerifyData;
    };
  } catch {
    data = { status: 'error', message: 'Could not read Paystack verification response.' };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

/* ---------------- Customer Checkout (Pay First, Wholesale Fulfill) ---------------- */

export interface RetailPricingData {
  markupPercent: number;
  hasCustomOverrides: boolean;
  prices: Record<string, number>;
  checkerPrices?: Record<string, number>;
  isVip?: boolean;
  wholesalePrices?: Record<string, number>;
}

export interface CustomerOrderInitData {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
  amount: number;
  bundlePrice?: number;
  isVip?: boolean;
  feeAmount?: number;
  currency: string;
  network: 'MTN' | 'ATigo' | 'Telecel';
  capacity: number;
  phoneNumber: string;
  mode: 'test' | 'live' | null;
}

export interface CustomerOrderSummary {
  reference: string;
  network: 'MTN' | 'ATigo' | 'Telecel';
  capacity: number;
  phoneNumber: string;
  email: string;
  status: 'awaiting_payment' | 'fulfilling' | 'fulfilled' | 'failed' | 'paused';
  retailPrice: number;
  paidAmount: number;
  wholesaleCost?: number;
  profit?: number;
  orderReference?: string;
  purchaseId?: string;
  orderStatus: string;
  balanceAfter?: number;
  createdAt: string;
  fulfilledAt?: string;
  errorMessage?: string;
  flagged?: boolean;
  matchedOrderRef?: string;
}

export async function fetchRetailPricing(accountIdOverride?: string): Promise<{
  ok: boolean;
  data?: RetailPricingData;
}> {
  try {
    const authCtx = await getCustomerAuthContext(accountIdOverride);
    const qs = authCtx.accountId ? `?accountId=${encodeURIComponent(authCtx.accountId)}` : '';
    const res = await fetch(`/api/customer-orders/pricing${qs}`, {
      headers: authCtx.idToken ? { 'X-Firebase-Id-Token': authCtx.idToken } : undefined,
    });
    if (!res.ok) return { ok: false };
    const json = (await res.json()) as { status: 'success' | 'error'; data?: RetailPricingData };
    return { ok: json.status === 'success' && Boolean(json.data), data: json.data };
  } catch {
    return { ok: false };
  }
}

export async function initializeCustomerOrder(payload: {
  network: 'MTN' | 'ATigo' | 'Telecel';
  capacity: number;
  phoneNumber: string;
  email: string;
  channel: 'mobile_money' | 'card';
  includeFee?: boolean;
  accountId?: string;
}): Promise<{
  ok: boolean;
  status: number;
  payload: {
    status: 'success' | 'error';
    code?: string;
    message?: string;
    data?: CustomerOrderInitData;
  };
}> {
  const authCtx = await getCustomerAuthContext(payload.accountId);
  const res = await fetch('/api/customer-orders/initialize', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(authCtx.idToken ? { 'X-Firebase-Id-Token': authCtx.idToken } : {}),
    },
    body: JSON.stringify({
      ...payload,
      ...(authCtx.accountId ? { accountId: authCtx.accountId } : {}),
    }),
  });
  let data: {
    status: 'success' | 'error';
    code?: string;
    message?: string;
    data?: CustomerOrderInitData;
  };
  try {
    data = (await res.json()) as typeof data;
  } catch {
    data = { status: 'error', message: 'Could not start checkout right now. Please try again.' };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export async function fulfillCustomerOrder(reference: string): Promise<{
  ok: boolean;
  status: number;
  payload: {
    status: 'success' | 'error';
    code?: string;
    message?: string;
    alreadyFulfilled?: boolean;
    data?: CustomerOrderSummary;
  };
}> {
  const res = await fetch('/api/customer-orders/fulfill', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reference: reference.trim() }),
  });
  let data: {
    status: 'success' | 'error';
    code?: string;
    message?: string;
    alreadyFulfilled?: boolean;
    data?: CustomerOrderSummary;
  };
  try {
    data = (await res.json()) as typeof data;
  } catch {
    data = { status: 'error', message: 'Could not verify payment and deliver bundle yet.' };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

export async function getCustomerOrderStatus(reference: string): Promise<{
  ok: boolean;
  status: number;
  payload: { status: 'success' | 'error'; message?: string; data?: CustomerOrderSummary };
}> {
  const res = await fetch(`/api/customer-orders/${encodeURIComponent(reference.trim())}`);
  let data: { status: 'success' | 'error'; message?: string; data?: CustomerOrderSummary };
  try {
    data = (await res.json()) as typeof data;
  } catch {
    data = { status: 'error', message: 'Could not read order status.' };
  }
  return { ok: res.ok && data.status === 'success', status: res.status, payload: data };
}

/* --------------------- Independent Service Availability --------------------- */

export async function fetchServiceAvailability(): Promise<{
  ok: boolean;
  data?: ServiceAvailabilitySnapshot;
}> {
  try {
    const res = await fetch('/api/services/availability');
    if (!res.ok) return { ok: false };
    const json = (await res.json()) as {
      status: 'success' | 'error';
      data?: ServiceAvailabilitySnapshot;
    };
    return { ok: json.status === 'success' && Boolean(json.data), data: json.data };
  } catch {
    return { ok: false };
  }
}

export async function refreshServiceAvailability(): Promise<{
  ok: boolean;
  data?: ServiceAvailabilitySnapshot;
}> {
  try {
    const res = await fetch('/api/services/availability/refresh', { method: 'POST' });
    if (!res.ok) return { ok: false };
    const json = (await res.json()) as {
      status: 'success' | 'error';
      data?: ServiceAvailabilitySnapshot;
    };
    return { ok: json.status === 'success' && Boolean(json.data), data: json.data };
  } catch {
    return { ok: false };
  }
}
