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
