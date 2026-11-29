import { Menu, X } from 'lucide-react';

interface TopBarProps {
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
  onGoStudio: () => void;
}

export function TopBar({
  mobileMenuOpen,
  onToggleMobileMenu,
  onGoStudio,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-40 border-b-2 border-[#0f2942] sponge-btn-yellow shadow-[0_4px_0_#0f2942]">
      <div className="flex h-14 md:h-16 w-full items-center justify-between px-4 md:px-6">
        <button
          type="button"
          onClick={onGoStudio}
          className="group flex items-center gap-3 cursor-pointer transition-transform duration-150 active:scale-95"
          title="MIDSnap Studio"
        >
          <img
            src="/logo.png"
            alt="MIDSnap logo"
            className="h-9 w-9 md:h-11 md:w-11 shrink-0 object-contain drop-shadow-[0_2px_3px_rgba(15,41,66,0.45)] transition-transform duration-200 group-hover:rotate-[-4deg] group-hover:scale-105"
          />
          <span className="sponge-title-on-yellow text-2xl md:text-3xl leading-none whitespace-nowrap">
            MIDSNAP
          </span>
        </button>

        {/* Phone-only Sandwich Menu Button (hidden on tablet/desktop >= md) */}
        <button
          type="button"
          onClick={onToggleMobileMenu}
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileMenuOpen}
          className="md:hidden inline-flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#0f2942] bg-[#0284c7] text-white shadow-[0_2px_0_#0f2942] transition-transform duration-150 hover:bg-[#0369a1] active:scale-90 cursor-pointer"
        >
          {mobileMenuOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>
    </header>
  );
}
