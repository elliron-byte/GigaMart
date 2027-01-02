export type NetworkId = 'MTN' | 'ATigo' | 'Telecel' | 'Checkers';

export type ColorMode = 'dark' | 'light';

export type AccentTheme =
  | 'gold'
  | 'pink'
  | 'rose'
  | 'crimson'
  | 'orange'
  | 'purple'
  | 'indigo'
  | 'ocean'
  | 'cyan'
  | 'teal'
  | 'emerald'
  | 'lime';

export type ActiveView =
  | 'dashboard'
  | 'mtn'
  | 'atigo'
  | 'telecel'
  | 'orders'
  | 'transactions'
  | 'bulk'
  | 'deposit'
  | 'status'
  | 'notifications'
  | 'profile'
  | 'subscriptions'
  | 'chat'
  | 'about'
  | 'faqs'
  | 'terms'
  | 'privacy'
  | 'refund-policy';

export interface BundlePlan {
  id: string;
  network: NetworkId;
  label: string;
  gb: number;
  price: number;
  originalPrice?: number;
  validity: string;
  subtitle?: string;
  category?: 'standard' | 'mashup' | 'pack890';
  tag?: string;
  inStock?: boolean;
}

export interface OrderRecord {
  id: string;
  network: NetworkId;
  planLabel: string;
  recipient: string;
  gb: number;
  amount: number;
  status:
    | 'Delivered'
    | 'Completed'
    | 'Processing'
    | 'Pending'
    | 'Waiting'
    | 'Paused'
    | 'Failed'
    | 'Refunded'
    | 'Cancelled';
  createdAt: string;
  updatedAt?: string;
  processingMethod?: string;
  source: 'Single' | 'Bulk' | 'Checker' | 'Flagged';
  pinSerial?: string;
  orderReference?: string;
  purchaseId?: string;
  transactionReference?: string;
  paystackReference?: string;
  wholesaleCost?: number;
  profit?: number;
  flagged?: boolean;
  flagReason?: string;
  matchedOrderRef?: string;
}

export interface TransactionRecord {
  id: string;
  type: 'deposit' | 'order' | 'refund' | 'withdrawal';
  method: string;
  description: string;
  amount: number;
  balanceAfter: number;
  createdAt: string;
  reference: string;
}

export interface UserProfile {
  name: string;
  email: string;
  phone: string;
  greetingStyle: 'twi' | 'english';
  avatarId?: string;
}

export interface AgentStoreConfig {
  storeName: string;
  slug: string;
  markupPercent: number;
  whatsapp: string;
  announcement: string;
  isPublished: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
  createdAt?: string;
  source?: 'welcome' | 'admin' | 'order';
}

export interface AppState {
  balance: number;
  orders: OrderRecord[];
  transactions: TransactionRecord[];
  profile: UserProfile;
  theme: AccentTheme;
  store: AgentStoreConfig;
  notifications: NotificationItem[];
}

export type ServiceNetworkKey = 'MTN' | 'ATigo' | 'Telecel';

export type ServiceAvailabilityState =
  | 'operational'
  | 'out_of_stock'
  | 'maintenance'
  | 'degraded'
  | 'unknown';

export interface NetworkServiceStatus {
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
  inStockCount?: number | null;
  outOfStockCount?: number | null;
  bundles?: Record<string, boolean>;
  consecutiveFailures: number;
}

export interface ServiceAvailabilitySnapshot {
  overall:
    | 'operational'
    | 'partial_maintenance'
    | 'all_maintenance'
    | 'partial_unavailable'
    | 'all_unavailable'
    | 'degraded';
  apiConfigured: boolean;
  pollIntervalMs: number;
  networks: Record<ServiceNetworkKey, NetworkServiceStatus>;
}

