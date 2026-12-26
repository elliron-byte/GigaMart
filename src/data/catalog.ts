import { BundlePlan, NetworkId, NotificationItem } from '../types';

export const NETWORK_META: Record<
  NetworkId,
  {
    name: string;
    fullName: string;
    prefixes: string[];
    cardBg: string;
    cardBorder: string;
    hoverBorder: string;
    accentColor: string;
    description: string;
  }
> = {
  MTN: {
    name: 'MTN',
    fullName: 'MTN Ghana Non-Expiry',
    prefixes: ['024', '025', '053', '054', '055', '059'],
    cardBg: 'bg-[#25262b]',
    cardBorder: 'border-white/[0.08]',
    hoverBorder: 'hover:border-[#ffcc00]/70',
    accentColor: '#ffcc00',
    description: 'Affordable non-expiry MTN data bundles with fast delivery.',
  },
  ATigo: {
    name: 'ATigo',
    fullName: 'AirtelTigo iShare & BigTime',
    prefixes: ['026', '027', '056', '057'],
    cardBg: 'bg-[#172844]',
    cardBorder: 'border-[#2c4b7d]/40',
    hoverBorder: 'hover:border-[#3898ff]/70',
    accentColor: '#0072e5',
    description: 'Instant AirtelTigo data bundles delivered directly to any AT number.',
  },
  Telecel: {
    name: 'Telecel',
    fullName: 'Telecel Ghana Data Bundles',
    prefixes: ['020', '050'],
    cardBg: 'bg-[#2b222e]',
    cardBorder: 'border-[#612737]/40',
    hoverBorder: 'hover:border-[#e30613]/70',
    accentColor: '#e30613',
    description: 'High-value Telecel bundles for heavy streaming and resellers.',
  },
  Checkers: {
    name: 'Checkers',
    fullName: 'WAEC & Placement Checkers',
    prefixes: ['020', '024', '025', '026', '027', '050', '053', '054', '055', '056', '057', '059'],
    cardBg: 'bg-[#172e2e]',
    cardBorder: 'border-[#1f6248]/40',
    hoverBorder: 'hover:border-[#00c853]/70',
    accentColor: '#00c853',
    description: 'Instant serial & PIN delivery for BECE, WASSCE, NovDec, and CSSPS.',
  },
};

export const BUNDLE_PLANS: BundlePlan[] = [
  // MTN Standard Data Bundles (exact December Promo prices from screenshots)
  { id: 'mtn-1', network: 'MTN', label: '1GB', gb: 1, originalPrice: 4.1, price: 3.99, validity: 'No Expiry', subtitle: 'MTN Bundle', category: 'standard' },
  { id: 'mtn-2', network: 'MTN', label: '2GB', gb: 2, originalPrice: 8.5, price: 8.0, validity: 'No Expiry', subtitle: 'MTN Bundle', category: 'standard' },
  { id: 'mtn-3', network: 'MTN', label: '3GB', gb: 3, originalPrice: 12.5, price: 12.0, validity: 'No Expiry', subtitle: 'MTN Bundle', category: 'standard' },
  { id: 'mtn-4', network: 'MTN', label: '4GB', gb: 4, originalPrice: 16.8, price: 16.0, validity: 'No Expiry', subtitle: 'MTN Bundle', category: 'standard' },
  { id: 'mtn-5', network: 'MTN', label: '5GB', gb: 5, originalPrice: 20.5, price: 20.0, validity: 'No Expiry', subtitle: 'MTN Bundle', category: 'standard', tag: 'Popular' },
  { id: 'mtn-6', network: 'MTN', label: '6GB', gb: 6, originalPrice: 24.0, price: 23.7, validity: 'No Expiry', subtitle: 'MTN Bundle', category: 'standard' },
  { id: 'mtn-8', network: 'MTN', label: '8GB', gb: 8, originalPrice: 32.0, price: 31.6, validity: 'No Expiry', subtitle: 'MTN Bundle', category: 'standard' },
  { id: 'mtn-10', network: 'MTN', label: '10GB', gb: 10, originalPrice: 40.5, price: 40.0, validity: 'No Expiry', subtitle: 'MTN Bundle', category: 'standard', tag: 'Best Value' },
  { id: 'mtn-15', network: 'MTN', label: '15GB', gb: 15, originalPrice: 59.5, price: 59.25, validity: 'No Expiry', subtitle: 'MTN Bundle', category: 'standard' },
  { id: 'mtn-20', network: 'MTN', label: '20GB', gb: 20, originalPrice: 79.5, price: 79.0, validity: 'No Expiry', subtitle: 'MTN Bundle', category: 'standard' },
  { id: 'mtn-25', network: 'MTN', label: '25GB', gb: 25, price: 96.0, validity: 'No Expiry', subtitle: 'MTN Bundle', category: 'standard' },
  { id: 'mtn-30', network: 'MTN', label: '30GB', gb: 30, price: 118.0, validity: 'No Expiry', subtitle: 'MTN Bundle', category: 'standard' },
  { id: 'mtn-40', network: 'MTN', label: '40GB', gb: 40, price: 158.0, validity: 'No Expiry', subtitle: 'MTN Bundle', category: 'standard' },
  { id: 'mtn-50', network: 'MTN', label: '50GB', gb: 50, price: 197.0, validity: 'No Expiry', subtitle: 'MTN Bundle', category: 'standard' },

  // ATigo (exact AT iShare prices from screenshots)
  { id: 'at-1', network: 'ATigo', label: '1 GB', gb: 1, originalPrice: 3.95, price: 3.85, validity: 'Non-Expiry', subtitle: 'AT iShare' },
  { id: 'at-2', network: 'ATigo', label: '2 GB', gb: 2, originalPrice: 8.35, price: 7.9, validity: 'Non-Expiry', subtitle: 'AT iShare' },
  { id: 'at-3', network: 'ATigo', label: '3 GB', gb: 3, originalPrice: 13.25, price: 11.6, validity: 'Non-Expiry', subtitle: 'AT iShare' },
  { id: 'at-4', network: 'ATigo', label: '4 GB', gb: 4, originalPrice: 16.5, price: 15.35, validity: 'Non-Expiry', subtitle: 'AT iShare' },
  { id: 'at-5', network: 'ATigo', label: '5 GB', gb: 5, originalPrice: 19.5, price: 19.1, validity: 'Non-Expiry', subtitle: 'AT iShare', tag: 'Popular' },
  { id: 'at-6', network: 'ATigo', label: '6 GB', gb: 6, originalPrice: 23.5, price: 23.05, validity: 'Non-Expiry', subtitle: 'AT iShare' },
  { id: 'at-8', network: 'ATigo', label: '8 GB', gb: 8, price: 30.7, validity: 'Non-Expiry', subtitle: 'AT iShare' },
  { id: 'at-10', network: 'ATigo', label: '10 GB', gb: 10, price: 38.5, validity: 'Non-Expiry', subtitle: 'AT iShare', tag: 'Best Value' },
  { id: 'at-12', network: 'ATigo', label: '12 GB', gb: 12, price: 45.8, validity: 'Non-Expiry', subtitle: 'AT iShare' },
  { id: 'at-15', network: 'ATigo', label: '15 GB', gb: 15, originalPrice: 57.5, price: 57.25, validity: 'Non-Expiry', subtitle: 'AT iShare' },
  { id: 'at-25', network: 'ATigo', label: '25 GB', gb: 25, price: 95.0, validity: 'Non-Expiry', subtitle: 'AT iShare' },
  { id: 'at-30', network: 'ATigo', label: '30 GB', gb: 30, price: 115.0, validity: 'Non-Expiry', subtitle: 'AT iShare' },
  { id: 'at-40', network: 'ATigo', label: '40 GB', gb: 40, price: 151.0, validity: 'Non-Expiry', subtitle: 'AT iShare' },
  { id: 'at-50', network: 'ATigo', label: '50 GB', gb: 50, price: 190.0, validity: 'Non-Expiry', subtitle: 'AT iShare' },

  // Telecel (exact Telecel Data Bundles prices from screenshots)
  { id: 'tc-10', network: 'Telecel', label: '10 GB', gb: 10, price: 38.5, validity: '60 Days', subtitle: 'Telecel Bundle', tag: 'Popular' },
  { id: 'tc-15', network: 'Telecel', label: '15 GB', gb: 15, price: 57.75, validity: '60 Days', subtitle: 'Telecel Bundle' },
  { id: 'tc-20', network: 'Telecel', label: '20 GB', gb: 20, price: 77.0, validity: '60 Days', subtitle: 'Telecel Bundle', tag: 'Best Value' },
  { id: 'tc-25', network: 'Telecel', label: '25 GB', gb: 25, price: 96.25, validity: '60 Days', subtitle: 'Telecel Bundle' },
  { id: 'tc-30', network: 'Telecel', label: '30 GB', gb: 30, price: 115.5, validity: '60 Days', subtitle: 'Telecel Bundle' },
  { id: 'tc-35', network: 'Telecel', label: '35 GB', gb: 35, price: 134.75, validity: '60 Days', subtitle: 'Telecel Bundle' },
  { id: 'tc-40', network: 'Telecel', label: '40 GB', gb: 40, price: 154.0, validity: '60 Days', subtitle: 'Telecel Bundle' },
  { id: 'tc-45', network: 'Telecel', label: '45 GB', gb: 45, price: 173.25, validity: '60 Days', subtitle: 'Telecel Bundle' },
  { id: 'tc-50', network: 'Telecel', label: '50 GB', gb: 50, price: 192.5, validity: '60 Days', subtitle: 'Telecel Bundle' },
  { id: 'tc-100', network: 'Telecel', label: '100 GB', gb: 100, price: 385.0, validity: '60 Days', subtitle: 'Telecel Bundle' },

  // Checkers
  { id: 'chk-bece', network: 'Checkers', label: 'BECE Checker', gb: 0, price: 18.0, validity: 'Instant PIN', tag: 'Popular' },
  { id: 'chk-wassce', network: 'Checkers', label: 'WASSCE Checker', gb: 0, price: 18.5, validity: 'Instant PIN' },
  { id: 'chk-novdec', network: 'Checkers', label: 'NovDec Checker', gb: 0, price: 19.0, validity: 'Instant PIN' },
  { id: 'chk-placement', network: 'Checkers', label: 'CSSPS Placement', gb: 0, price: 16.0, validity: 'Instant PIN' },
];

export const DEPOSIT_METHODS = [
  { id: 'mtn-momo', label: 'MTN MoMo', fee: '0% fee', note: 'Instant wallet credit' },
  { id: 'telecel-cash', label: 'Telecel Cash', fee: '0% fee', note: 'Instant wallet credit' },
  { id: 'atigo-cash', label: 'ATigo Cash', fee: '0% fee', note: 'Instant wallet credit' },
  { id: 'card', label: 'Visa / Mastercard', fee: '1.5% fee', note: 'Secured checkout' },
];

export const DEPOSIT_PRESETS = [10, 20, 50, 100, 200, 500];

export const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'n-1',
    title: 'Welcome to Datamart GH',
    message: 'Top up your wallet anytime using Mobile Money to start placing instant data orders.',
    time: 'Just now',
    read: false,
  },
  {
    id: 'n-2',
    title: 'Fast Delivery Active',
    message: 'MTN, AirtelTigo, and Telecel non-expiry orders are currently processing smoothly 24/7.',
    time: '2h ago',
    read: false,
  },
  {
    id: 'n-3',
    title: 'Bulk Order Tool Ready',
    message: 'Paste up to 100 phone numbers at once in the Bulk tab to serve customers faster.',
    time: 'Yesterday',
    read: true,
  },
];

export const FAQ_ITEMS = [
  {
    q: 'How do I fund my Datamart wallet?',
    a: 'Click the green Deposit Now button on your dashboard, select your preferred Mobile Money network or card, enter the amount in GHS, and confirm to credit your balance.',
  },
  {
    q: 'How fast are data bundles delivered?',
    a: 'ATigo and Checkers deliver instantaneously. MTN and Telecel bundles typically complete within 2 to 15 minutes during normal network traffic.',
  },
  {
    q: 'How does the Bulk Order feature work?',
    a: 'Open the Bulk tab, choose a network, and enter one order per line formatted as: PhoneNumber GB (for example, 0241234567 5). All valid lines are totaled and placed together.',
  },
  {
    q: 'Can I set my own prices in Agent Store?',
    a: 'Yes. Open Agent Store to set your store name, contact WhatsApp number, and custom markup percentage. Your retail prices and profit margins update automatically.',
  },
  {
    q: 'What phone numbers are supported for each network?',
    a: 'MTN accepts 024, 025, 053, 054, 055, 059. ATigo accepts 026, 027, 056, 057. Telecel accepts 020 and 050.',
  },
];
