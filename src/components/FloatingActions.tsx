import { MessageSquare } from 'lucide-react';
import { WhatsAppGlyph } from './BrandLogos';

interface FloatingActionsProps {
  onOpenWhatsApp: () => void;
  onOpenChat: () => void;
  showCommunityPill?: boolean;
}

export function FloatingActions({
  onOpenWhatsApp,
  onOpenChat,
  showCommunityPill = false,
}: FloatingActionsProps) {
  return (
    <>
      {/* Bottom-left WhatsApp Floating Button + optional Community pill */}
      <div className="fixed bottom-5 left-5 z-30 flex items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenWhatsApp}
          className="relative w-14 h-14 rounded-full bg-[#00c853] hover:bg-[#00b248] flex items-center justify-center shadow-xl shadow-black/45 transition-transform duration-150 hover:scale-105 active:scale-95 cursor-pointer shrink-0"
          aria-label="WhatsApp Support"
          title="WhatsApp Support"
        >
          <WhatsAppGlyph />
          <span className="absolute -top-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#ea580c] text-white text-[11px] font-extrabold flex items-center justify-center ring-2 ring-[#09111f]">
            !
          </span>
        </button>

        {showCommunityPill && (
          <button
            type="button"
            onClick={onOpenWhatsApp}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#00c853] hover:bg-[#00b248] text-white text-xs font-extrabold shadow-lg shadow-black/40 transition-transform hover:scale-105 whitespace-nowrap cursor-pointer"
          >
            Join 40K+ Community!
          </button>
        )}
      </div>

      {/* Bottom-right Live Chat Floating Button */}
      <button
        type="button"
        onClick={onOpenChat}
        className="fixed bottom-5 right-5 z-30 w-14 h-14 rounded-full bg-[#4f1bd8] hover:bg-[#4314be] text-white flex items-center justify-center shadow-xl shadow-black/45 transition-transform duration-150 hover:scale-105 active:scale-95 cursor-pointer"
        aria-label="Live Support Chat"
        title="Live Support Chat"
      >
        <MessageSquare className="w-6 h-6" strokeWidth={2.1} />
      </button>
    </>
  );
}
