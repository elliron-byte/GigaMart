import { useState, useId } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  Info,
  HelpCircle,
  FileText,
  ShieldCheck,
  RotateCcw,
  Mail,
  MessageSquare,
  MapPin,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import { GigaMartLogo, WhatsAppGlyph } from './BrandLogos';

export type InfoPageId = 'about' | 'faqs' | 'terms' | 'privacy' | 'refund-policy';

interface InfoPagesViewProps {
  page: InfoPageId;
  onSelectPage: (page: InfoPageId) => void;
  onBack: () => void;
  onOpenChat: () => void;
  onOpenWhatsApp: () => void;
}

interface NavItem {
  id: InfoPageId;
  label: string;
  shortLabel: string;
  icon: typeof Info;
}

const PAGE_NAV_ITEMS: NavItem[] = [
  { id: 'about', label: 'About Us', shortLabel: 'About', icon: Info },
  { id: 'faqs', label: 'FAQs', shortLabel: 'FAQs', icon: HelpCircle },
  { id: 'terms', label: 'Terms of Service', shortLabel: 'Terms', icon: FileText },
  { id: 'privacy', label: 'Privacy Policy', shortLabel: 'Privacy', icon: ShieldCheck },
  {
    id: 'refund-policy',
    label: 'Returns & Refund Policy',
    shortLabel: 'Refunds',
    icon: RotateCcw,
  },
];

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: '1. What is GigaMart?',
    answer:
      'GigaMart is an online platform where customers can conveniently purchase affordable mobile data bundles.',
  },
  {
    question: '2. Which networks does GigaMart support?',
    answer:
      'We offer mobile data bundles for the networks currently listed on our website. Available networks and packages can be viewed on the purchase page.',
  },
  {
    question: '3. How do I purchase data?',
    answer:
      'Simply select your preferred network, choose a data package, enter the recipient’s phone number and proceed to payment.',
  },
  {
    question: '4. How do I pay for my order?',
    answer:
      'Payments are made securely through the available payment options displayed at checkout.',
  },
  {
    question: '5. How long does it take to receive my data?',
    answer:
      'Data delivery is subject to processing and network availability. Most orders are expected to be processed promptly, but delays may occasionally occur.',
  },
  {
    question: '6. What happens if I pay but don’t receive my data?',
    answer:
      'If your payment is successful but your data bundle is not delivered, please contact our support team with your transaction details. We will investigate and arrange a refund or order resolution where applicable.',
  },
  {
    question: '7. Can I cancel an order?',
    answer:
      'Orders that have not yet been processed may be eligible for cancellation. Please contact customer support as soon as possible.',
  },
  {
    question: '8. Can I get a refund if I enter the wrong phone number?',
    answer:
      'Customers are responsible for providing the correct recipient number. Orders successfully delivered to an incorrectly entered number cannot be refunded or reversed.',
  },
  {
    question: '9. How can I contact GigaMart?',
    answer:
      'You can reach our customer support team through the contact details provided on our website.',
  },
  {
    question: '10. Is my payment information safe?',
    answer:
      'Payments are processed through our available payment gateway. GigaMart does not ask customers to share their payment passwords, PINs or other confidential banking credentials.',
  },
  {
    question: '11. What happens if I place a duplicate order for the same data package?',
    answer:
      'To protect you from accidental double charges, placing a repeat order for the same network, data size/package, and recipient phone number within 10 minutes is automatically flagged as a duplicate and paused before delivery. Do not reorder again—contact customer support right away so we can verify whether to dispatch the second order or refund it.',
  },
];

interface PolicySection {
  number: number;
  title: string;
  paragraphs?: string[];
  bullets?: string[];
  linkRefundPolicy?: boolean;
}

const TERMS_SECTIONS: PolicySection[] = [
  {
    number: 1,
    title: 'Use of Our Services',
    paragraphs: [
      'GigaMart provides an online platform for purchasing mobile data bundles. Customers must provide accurate information when placing orders.',
    ],
  },
  {
    number: 2,
    title: 'Orders and Payments',
    paragraphs: [
      'All orders must be paid for before processing. An order is considered submitted once payment has been successfully completed.',
    ],
  },
  {
    number: 3,
    title: 'Duplicate Orders Policy',
    paragraphs: [
      'To prevent accidental double charges and repeated network submissions, orders placed with the same network, data size/package, and recipient phone number within 10 minutes of an existing order are automatically flagged as duplicate orders and paused before processing.',
    ],
    bullets: [
      'Flagged duplicate orders are NOT sent to the network automatically; the payment amount is held safely in a paused state.',
      'Please avoid tapping Buy or resubmitting the same data package to the same number within 10 minutes while an earlier order is still processing.',
      'If you intentionally want to send the exact same package to the same number twice, or if you placed a repeat order by mistake, please contact customer support with your order reference for manual confirmation or a refund.',
    ],
  },
  {
    number: 4,
    title: 'Delivery',
    paragraphs: [
      'We aim to process and deliver purchased data bundles promptly. However, delivery times may vary due to network issues, technical difficulties or service-provider delays.',
      'While an order is in queue, please wait rather than placing the same package again within 10 minutes, as repeat same-size orders to the same number will be flagged automatically.',
    ],
  },
  {
    number: 5,
    title: 'Customer Responsibility',
    paragraphs: [
      'Customers are responsible for ensuring that the selected network, data package and recipient phone number are correct before completing payment.',
    ],
  },
  {
    number: 6,
    title: 'Refunds and Cancellations',
    paragraphs: [
      'Refunds and cancellations are handled according to our Refund Policy. Successful deliveries to incorrectly provided phone numbers are not eligible for refunds.',
    ],
    linkRefundPolicy: true,
  },
  {
    number: 7,
    title: 'Service Availability',
    paragraphs: [
      'GigaMart reserves the right to temporarily suspend services for maintenance, technical updates or circumstances beyond our control.',
    ],
  },
  {
    number: 8,
    title: 'Changes to These Terms',
    paragraphs: [
      'We may update these terms when necessary. Any changes will be published on this page.',
    ],
  },
  {
    number: 9,
    title: 'Contact',
    paragraphs: [
      'For questions or concerns regarding these terms, please contact GigaMart through our website’s support channels.',
    ],
  },
];

const PRIVACY_SECTIONS: PolicySection[] = [
  {
    number: 1,
    title: 'Information We Collect',
    paragraphs: ['We may collect information such as:'],
    bullets: [
      'Customer names and contact details.',
      'Phone numbers provided for data delivery.',
      'Order details and transaction references.',
      'Information necessary to process and support customer orders.',
    ],
  },
  {
    number: 2,
    title: 'How We Use Your Information',
    paragraphs: ['Your information may be used to:'],
    bullets: [
      'Process and deliver data bundle purchases.',
      'Verify payments and transactions.',
      'Provide customer support.',
      'Resolve payment or delivery issues.',
      'Improve our website and services.',
    ],
  },
  {
    number: 3,
    title: 'Payment Security',
    paragraphs: [
      'Payments are handled through our payment gateway. We do not request or intentionally store customers’ card PINs, mobile money PINs or banking passwords.',
    ],
  },
  {
    number: 4,
    title: 'Sharing of Information',
    paragraphs: [
      'We do not sell customers’ personal information. Information may be shared with relevant payment processors and service providers when necessary to complete transactions or provide our services.',
    ],
  },
  {
    number: 5,
    title: 'Data Protection',
    paragraphs: [
      'We take reasonable steps to protect customer information against unauthorized access, misuse or disclosure.',
    ],
  },
  {
    number: 6,
    title: 'Data Retention',
    paragraphs: [
      'Customer information may be retained for as long as necessary to process orders, resolve disputes and meet applicable legal or business requirements.',
    ],
  },
  {
    number: 7,
    title: 'Changes to This Policy',
    paragraphs: [
      'We may update this Privacy Policy when necessary. Updates will be published on this page.',
    ],
  },
  {
    number: 8,
    title: 'Contact Us',
    paragraphs: [
      'For privacy-related questions or concerns, please contact GigaMart through our website’s support channels.',
    ],
  },
];

const REFUND_SECTIONS: PolicySection[] = [
  {
    number: 1,
    title: 'Successful Payment but No Data Received',
    paragraphs: [
      'If a customer successfully pays for an order but does not receive the purchased data bundle, they should contact our customer support team with their payment reference and order details.',
      'After investigating the issue, GigaMart may:',
    ],
    bullets: [
      'Process the pending order.',
      'Cancel the unsuccessful order and issue a refund.',
      'Arrange another appropriate resolution with the customer.',
    ],
  },
  {
    number: 2,
    title: 'Incorrect Phone Number',
    paragraphs: [
      'Customers are responsible for entering the correct recipient phone number before making payment.',
      'If a customer mistakenly enters the wrong phone number and the data bundle is successfully delivered to that number, the order cannot be refunded, reversed or returned.',
    ],
  },
  {
    number: 3,
    title: 'Incorrect Network or Data Package',
    paragraphs: [
      'Customers should carefully confirm their selected network and data package before completing payment. Orders that have already been successfully processed may not be eligible for cancellation or refunds.',
    ],
  },
  {
    number: 4,
    title: 'Pending, Paused (Duplicate) or Failed Transactions',
    paragraphs: [
      'If payment is deducted but an order remains unsuccessful, undelivered, or automatically paused as a duplicate (same network, data package size, and recipient number within 10 minutes), the customer should contact support for verification and either manual dispatch or a refund.',
    ],
  },
  {
    number: 5,
    title: 'Refund Processing',
    paragraphs: [
      'Approved refunds will be returned through an appropriate payment method. Processing times may depend on the payment provider.',
    ],
  },
  {
    number: 6,
    title: 'Contact Support',
    paragraphs: [
      'For refund requests, complaints or delivery issues, please contact GigaMart through the support channels provided on our website.',
    ],
  },
];

function SectionCardList({
  sections,
  onOpenRefundPolicy,
}: {
  sections: PolicySection[];
  onOpenRefundPolicy?: () => void;
}) {
  return (
    <div className="space-y-3.5">
      {sections.map((section) => (
        <section
          key={section.number}
          className="rounded-2xl bg-[#0c1526] border border-white/[0.08] p-4 sm:p-5"
        >
          <div className="flex items-start gap-3">
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[12.5px] font-extrabold shrink-0 mt-0.5 tabular-nums"
              style={{
                backgroundColor: 'var(--dm-accent-solid)',
                color: 'var(--dm-accent-ink)',
              }}
              aria-hidden="true"
            >
              {section.number}
            </span>
            <div className="min-w-0 flex-1 space-y-2.5">
              <h2 className="text-[15.5px] sm:text-[16.5px] font-extrabold text-white leading-snug">
                {section.number}. {section.title}
              </h2>

              {section.paragraphs?.map((paragraph, idx) => (
                <p
                  key={idx}
                  className="text-[13.5px] sm:text-[14.5px] text-slate-300 leading-relaxed"
                >
                  {paragraph}
                </p>
              ))}

              {section.bullets && (
                <ul className="space-y-2 pt-0.5">
                  {section.bullets.map((bullet, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-[13.5px] sm:text-[14.5px] text-slate-300 leading-relaxed"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0 mt-2"
                        style={{ backgroundColor: 'var(--dm-accent-solid)' }}
                        aria-hidden="true"
                      />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              )}

              {section.linkRefundPolicy && onOpenRefundPolicy && (
                <button
                  type="button"
                  onClick={onOpenRefundPolicy}
                  className="inline-flex items-center gap-1.5 text-[13px] font-bold hover:underline cursor-pointer pt-0.5"
                  style={{ color: 'var(--dm-accent-solid)' }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Read our Returns &amp; Refund Policy
                </button>
              )}
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}

function FaqAccordionSection() {
  const baseId = useId();
  const [openIndices, setOpenIndices] = useState<number[]>([0]);

  const allExpanded = openIndices.length === FAQ_ITEMS.length;

  const toggleItem = (index: number) => {
    setOpenIndices((prev) =>
      prev.includes(index) ? prev.filter((item) => item !== index) : [...prev, index]
    );
  };

  const toggleAll = () => {
    setOpenIndices(allExpanded ? [] : FAQ_ITEMS.map((_, idx) => idx));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] sm:text-[13.5px] text-slate-400">
          Tap any question below to view the answer.
        </p>
        <button
          type="button"
          onClick={toggleAll}
          className="text-[12.5px] font-bold px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-slate-200 transition-colors cursor-pointer"
        >
          {allExpanded ? 'Collapse all' : 'Expand all'}
        </button>
      </div>

      <div className="space-y-2.5">
        {FAQ_ITEMS.map((item, idx) => {
          const isOpen = openIndices.includes(idx);
          const triggerId = `${baseId}-trigger-${idx}`;
          const panelId = `${baseId}-panel-${idx}`;

          return (
            <div
              key={item.question}
              className={`rounded-2xl bg-[#0c1526] border transition-colors overflow-hidden ${
                isOpen ? 'border-white/20' : 'border-white/[0.08]'
              }`}
            >
              <button
                id={triggerId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggleItem(idx)}
                className="w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
              >
                <span className="text-[14px] sm:text-[15px] font-bold text-white leading-snug">
                  {item.question}
                </span>
                <span
                  className={`w-7 h-7 rounded-lg bg-white/[0.06] flex items-center justify-center shrink-0 transition-transform duration-200 ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                >
                  <ChevronDown
                    className="w-4 h-4"
                    style={{ color: isOpen ? 'var(--dm-accent-solid)' : undefined }}
                  />
                </span>
              </button>

              {isOpen && (
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={triggerId}
                  className="px-4 sm:px-5 pb-4 pt-1 border-t border-white/[0.06]"
                >
                  <p className="text-[13.5px] sm:text-[14.5px] text-slate-300 leading-relaxed">
                    {item.answer}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function InfoPagesView({
  page,
  onSelectPage,
  onBack,
  onOpenChat,
  onOpenWhatsApp,
}: InfoPagesViewProps) {
  const activeMeta = PAGE_NAV_ITEMS.find((item) => item.id === page) ?? PAGE_NAV_ITEMS[0];
  const ActiveIcon = activeMeta.icon;

  return (
    <div className="max-w-[920px] mx-auto space-y-4">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#141d2e] hover:bg-white/[0.08] border border-white/[0.08] text-[13.5px] font-semibold text-slate-200 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </button>
      </div>

      {/* Page Navigation Tabs (scrollable on mobile, full row on desktop) */}
      <nav
        aria-label="Information and policy pages"
        className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1"
      >
        {PAGE_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isCurrent = item.id === page;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isCurrent ? 'page' : undefined}
              onClick={() => onSelectPage(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-[13px] font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                isCurrent
                  ? 'border-transparent shadow-sm'
                  : 'bg-[#141d2e] border-white/[0.08] text-slate-300 hover:text-white hover:bg-white/[0.06]'
              }`}
              style={
                isCurrent
                  ? {
                      backgroundColor: 'var(--dm-accent-solid)',
                      color: 'var(--dm-accent-ink)',
                    }
                  : undefined
              }
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">{item.shortLabel}</span>
              <span className="hidden sm:inline">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Main Content Card */}
      <article className="rounded-[22px] bg-[#141d2e] border border-white/[0.08] overflow-hidden shadow-xl shadow-black/25">
        {/* Accent top strip matching brand */}
        <div className="h-1.5 dm-rainbow-strip" aria-hidden="true" />

        <div className="p-5 sm:p-8 space-y-6">
          {/* Page Header */}
          <header className="space-y-2 pb-5 border-b border-white/[0.08]">
            <div className="flex items-center gap-3">
              <span
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--dm-accent-solid)',
                  color: 'var(--dm-accent-ink)',
                }}
                aria-hidden="true"
              >
                <ActiveIcon className="w-5 h-5" />
              </span>
              <h1 className="text-[22px] sm:text-[26px] font-extrabold text-white tracking-tight leading-tight">
                {page === 'about'
                  ? 'About GigaMart'
                  : page === 'faqs'
                  ? 'Frequently Asked Questions'
                  : page === 'terms'
                  ? 'Terms of Service'
                  : page === 'privacy'
                  ? 'Privacy Policy'
                  : 'Returns and Refund Policy'}
              </h1>
            </div>

            {page === 'terms' && (
              <p className="text-[14px] sm:text-[15px] text-slate-300 leading-relaxed pt-1">
                Welcome to GigaMart. By accessing or using our website, you agree to the following
                terms and conditions.
              </p>
            )}
            {page === 'privacy' && (
              <p className="text-[14px] sm:text-[15px] text-slate-300 leading-relaxed pt-1">
                At GigaMart, we respect your privacy and are committed to protecting the personal
                information you provide when using our website.
              </p>
            )}
            {page === 'refund-policy' && (
              <p className="text-[14px] sm:text-[15px] text-slate-300 leading-relaxed pt-1">
                At GigaMart, we aim to ensure that every customer receives the data bundle
                purchased. We understand that payment or delivery issues may occasionally occur.
              </p>
            )}
          </header>

          {/* Page Body */}
          {page === 'about' && (
            <div className="space-y-5">
              <div className="rounded-2xl bg-[#0c1526] border border-white/[0.08] p-5 sm:p-6 space-y-4">
                <div className="pb-1">
                  <GigaMartLogo />
                </div>
                <p className="text-[15px] sm:text-[16px] font-semibold text-white leading-relaxed">
                  Welcome to GigaMart, your trusted destination for affordable and convenient mobile
                  data bundles.
                </p>
                <p className="text-[14px] sm:text-[15px] text-slate-300 leading-relaxed">
                  At GigaMart, our goal is to make purchasing mobile data simple, fast and
                  accessible. We are committed to providing customers with affordable data packages,
                  a convenient ordering experience and reliable customer support.
                </p>
                <p className="text-[14px] sm:text-[15px] text-slate-300 leading-relaxed">
                  We understand how important internet connectivity is in everyday life, whether for
                  communication, education, entertainment or business. That&rsquo;s why we aim to
                  make staying connected easier without unnecessary complications.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    title: 'Affordable Packages',
                    text: 'Mobile data options designed for everyday communication, study, and business.',
                  },
                  {
                    title: 'Convenient Ordering',
                    text: 'Simple steps to choose your network, pick a bundle, and check out.',
                  },
                  {
                    title: 'Reliable Support',
                    text: 'Reach our support team whenever you need help with an order.',
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className="rounded-2xl bg-[#0c1526] border border-white/[0.08] p-4 space-y-1.5"
                  >
                    <div className="flex items-center gap-2">
                      <CheckCircle2
                        className="w-4 h-4 shrink-0"
                        style={{ color: 'var(--dm-accent-solid)' }}
                      />
                      <h2 className="text-[14px] font-extrabold text-white">{item.title}</h2>
                    </div>
                    <p className="text-[13px] text-slate-300 leading-relaxed">{item.text}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl dm-accent-banner px-5 py-4 text-center shadow-md">
                <p
                  className="text-[16px] sm:text-[18px] font-extrabold tracking-tight"
                  style={{ color: 'var(--dm-accent-ink)' }}
                >
                  GigaMart &ndash; Your Data, Your Way.
                </p>
              </div>
            </div>
          )}

          {page === 'faqs' && <FaqAccordionSection />}

          {page === 'terms' && (
            <div className="space-y-5">
              <SectionCardList
                sections={TERMS_SECTIONS}
                onOpenRefundPolicy={() => onSelectPage('refund-policy')}
              />
              <div className="rounded-2xl bg-[#0c1526] border border-white/[0.08] px-5 py-4">
                <p className="text-[13.5px] sm:text-[14.5px] font-semibold text-white">
                  By using GigaMart, you acknowledge that you have read and agreed to these Terms of
                  Service.
                </p>
              </div>
            </div>
          )}

          {page === 'privacy' && (
            <div className="space-y-5">
              <SectionCardList sections={PRIVACY_SECTIONS} />
              <div className="rounded-2xl bg-[#0c1526] border border-white/[0.08] px-5 py-4">
                <p className="text-[13.5px] sm:text-[14.5px] font-semibold text-white">
                  By using our website, you acknowledge this Privacy Policy.
                </p>
              </div>
            </div>
          )}

          {page === 'refund-policy' && (
            <div className="space-y-5">
              <SectionCardList sections={REFUND_SECTIONS} />
              <div className="rounded-2xl bg-[#0c1526] border border-white/[0.08] px-5 py-4">
                <p className="text-[14px] sm:text-[15px] font-bold text-white">
                  Thank you for choosing GigaMart.
                </p>
              </div>
            </div>
          )}

          {/* Shared Support Contact Footer inside Info Pages */}
          <footer className="pt-5 border-t border-white/[0.08] space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-[14px] font-extrabold text-white">Need Assistance?</h2>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-slate-400">
                  <a
                    href="mailto:ellironforson@icloud.com"
                    className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
                  >
                    <Mail className="w-3.5 h-3.5" style={{ color: 'var(--dm-accent-solid)' }} />
                    ellironforson@icloud.com
                  </a>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" style={{ color: 'var(--dm-accent-solid)' }} />
                    Cape Coast, Ghana
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" style={{ color: 'var(--dm-accent-solid)' }} />
                    Mon - Sun: 8AM - 9PM
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onOpenChat}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-[13px] font-bold text-white transition-colors cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" style={{ color: 'var(--dm-accent-solid)' }} />
                  Live Chat
                </button>
                <button
                  type="button"
                  onClick={onOpenWhatsApp}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#00c853]/15 hover:bg-[#00c853]/25 border border-[#00c853]/35 text-[13px] font-bold text-[#00e676] transition-colors cursor-pointer"
                >
                  <span className="w-4 h-4 flex items-center justify-center scale-[0.65]">
                    <WhatsAppGlyph />
                  </span>
                  WhatsApp
                </button>
              </div>
            </div>
          </footer>
        </div>
      </article>
    </div>
  );
}
