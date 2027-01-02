import { Mail, MapPin, Clock } from 'lucide-react';
import { GigaMartLogo, WhatsAppGlyph } from './BrandLogos';
import { ActiveView, NetworkId } from '../types';

interface FooterProps {
  onNavigate: (view: ActiveView) => void;
  onSelectNetwork: (network: NetworkId) => void;
  onOpenProfile: () => void;
  onOpenWhatsApp: () => void;
  onOpenInfo: (doc: 'refer' | 'blog' | 'terms' | 'privacy') => void;
}

export function Footer({
  onNavigate,
  onSelectNetwork,
  onOpenProfile,
  onOpenWhatsApp,
  onOpenInfo,
}: FooterProps) {
  const navigateToTop = (view: ActiveView) => {
    onNavigate(view);
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  const selectNetworkToTop = (network: NetworkId) => {
    onSelectNetwork(network);
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  const openProfileToTop = () => {
    onOpenProfile();
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  return (
    <footer className="bg-[#0b1322] border-t border-white/[0.06] mt-6">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-9 pb-7">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.4fr_0.9fr_1.15fr_1fr_1.2fr] gap-8">
          {/* Column 1: Brand & WhatsApp Channel CTA */}
          <div>
            <GigaMartLogo />
            <p className="mt-3 text-[13px] text-slate-400 leading-relaxed max-w-[260px]">
              Your trusted source for affordable data bundles in Ghana. Fast, reliable, and secure.
            </p>
            <button
              type="button"
              onClick={onOpenWhatsApp}
              className="mt-4 inline-flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#00c853]/[0.08] hover:bg-[#00c853]/[0.15] border border-[#00c853]/35 transition-colors text-left cursor-pointer"
            >
              <span className="w-6 h-6 rounded-full bg-[#00c853]/20 flex items-center justify-center shrink-0">
                <span className="scale-[0.58] flex items-center justify-center">
                  <WhatsAppGlyph />
                </span>
              </span>
              <span className="leading-tight">
                <span className="block text-[12px] font-bold text-[#00e676]">
                  Join 50,000+ Ghanaians
                </span>
                <span className="block text-[11px] text-slate-300">
                  on our WhatsApp Channel
                </span>
              </span>
            </button>
          </div>

          {/* Column 2: Quick Links */}
          <div>
            <h3
              className="text-[12.5px] font-extrabold tracking-wide uppercase mb-3.5"
              style={{ color: 'var(--dm-accent-solid)' }}
            >
              Quick Links
            </h3>
            <ul className="space-y-2.5 text-[13px] text-slate-300">
              <li>
                <button
                  type="button"
                  onClick={() => navigateToTop('dashboard')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Home
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateToTop('transactions')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Transactions
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenInfo('refer')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Refer &amp; Earn
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={openProfileToTop}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Profile
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenInfo('blog')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Blog
                </button>
              </li>
            </ul>
          </div>

          {/* Column 3: Information & Policies */}
          <div>
            <h3
              className="text-[12.5px] font-extrabold tracking-wide uppercase mb-3.5"
              style={{ color: 'var(--dm-accent-solid)' }}
            >
              Info &amp; Policies
            </h3>
            <ul className="space-y-2.5 text-[13px] text-slate-300">
              <li>
                <button
                  type="button"
                  onClick={() => navigateToTop('about')}
                  className="hover:text-white transition-colors cursor-pointer text-left"
                >
                  About Us
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateToTop('faqs')}
                  className="hover:text-white transition-colors cursor-pointer text-left"
                >
                  Frequently Asked Questions
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateToTop('terms')}
                  className="hover:text-white transition-colors cursor-pointer text-left"
                >
                  Terms of Service
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateToTop('privacy')}
                  className="hover:text-white transition-colors cursor-pointer text-left"
                >
                  Privacy Policy
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateToTop('refund-policy')}
                  className="hover:text-white transition-colors cursor-pointer text-left"
                >
                  Returns &amp; Refund Policy
                </button>
              </li>
            </ul>
          </div>

          {/* Column 4: Data Bundles */}
          <div>
            <h3
              className="text-[12.5px] font-extrabold tracking-wide uppercase mb-3.5"
              style={{ color: 'var(--dm-accent-solid)' }}
            >
              Data Bundles
            </h3>
            <ul className="space-y-2.5 text-[13px] text-slate-300">
              <li>
                <button
                  type="button"
                  onClick={() => selectNetworkToTop('MTN')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  MTN UP2U
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => selectNetworkToTop('ATigo')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  AirtelTigo iShare
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => selectNetworkToTop('Telecel')}
                  className="inline-flex items-center gap-2 hover:text-white transition-colors cursor-pointer"
                >
                  <span>Telecel Bundle</span>
                  <span className="px-1.5 py-0.5 rounded text-[9.5px] font-extrabold uppercase text-[#0c1424] bg-[#ffc107] leading-none">
                    New
                  </span>
                </button>
              </li>
            </ul>
          </div>

          {/* Column 5: Contact Us */}
          <div>
            <h3
              className="text-[12.5px] font-extrabold tracking-wide uppercase mb-3.5"
              style={{ color: 'var(--dm-accent-solid)' }}
            >
              Contact Us
            </h3>
            <ul className="space-y-3 text-[13px]">
              <li className="flex items-start gap-2.5">
                <span className="dm-keep-dark w-7 h-7 rounded-lg bg-[#162033] border border-white/[0.06] flex items-center justify-center shrink-0 mt-0.5">
                  <Mail className="w-3.5 h-3.5" style={{ color: 'var(--dm-accent-solid)' }} />
                </span>
                <div>
                  <span className="block text-[11px] text-slate-400">Email</span>
                  <a
                    href="mailto:ellironforson@icloud.com"
                    className="text-slate-200 hover:text-white font-medium"
                  >
                    ellironforson@icloud.com
                  </a>
                </div>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="dm-keep-dark w-7 h-7 rounded-lg bg-[#162033] border border-white/[0.06] flex items-center justify-center shrink-0 mt-0.5">
                  <MapPin className="w-3.5 h-3.5" style={{ color: 'var(--dm-accent-solid)' }} />
                </span>
                <div>
                  <span className="block text-[11px] text-slate-400">Location</span>
                  <span className="text-slate-200 font-medium">Cape Coast, Ghana</span>
                </div>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="dm-keep-dark w-7 h-7 rounded-lg bg-[#162033] border border-white/[0.06] flex items-center justify-center shrink-0 mt-0.5">
                  <Clock className="w-3.5 h-3.5" style={{ color: 'var(--dm-accent-solid)' }} />
                </span>
                <div>
                  <span className="block text-[11px] text-slate-400">Hours</span>
                  <span className="text-slate-200 font-medium">Mon - Sun: 8AM - 9PM</span>
                </div>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 pt-5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3 text-[12px] text-slate-400">
          <span>© 2026 GigaMart Ghana. All rights reserved.</span>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <button
              type="button"
              onClick={() => navigateToTop('about')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              About Us
            </button>
            <button
              type="button"
              onClick={() => navigateToTop('faqs')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              FAQs
            </button>
            <button
              type="button"
              onClick={() => navigateToTop('terms')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => navigateToTop('privacy')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => navigateToTop('refund-policy')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Refund Policy
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
