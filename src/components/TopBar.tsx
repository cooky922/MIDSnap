interface TopBarProps {
  mobileMenuOpen: boolean;
  sidebarCollapsed: boolean;
  onToggleMobileMenu: () => void;
  onToggleCollapse: () => void;
}

export function TopBar({
  mobileMenuOpen,
  sidebarCollapsed,
  onToggleMobileMenu,
  onToggleCollapse,
}: TopBarProps) {
  function handleTitleButtonClick() {
    if (typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches) {
      onToggleCollapse();
    } else {
      onToggleMobileMenu();
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b-2 border-[#0f2942] sponge-btn-yellow shadow-[0_4px_0_#0f2942]">
      <div className="flex h-14 md:h-16 w-full items-center justify-between px-4 md:px-6">
        <button
          type="button"
          data-flat="true"
          onClick={handleTitleButtonClick}
          aria-expanded={mobileMenuOpen || !sidebarCollapsed}
          aria-label="Toggle navigation menu"
          title="Toggle navigation menu"
          className="group flex items-center gap-3 cursor-pointer transition-transform duration-150 active:scale-95"
        >
          <img
            src="/logo.png"
            alt="MIDSnap logo"
            className="h-9 w-9 md:h-11 md:w-11 shrink-0 object-contain drop-shadow-[0_2px_3px_rgba(15,41,66,0.45)] transition-transform duration-200 group-hover:rotate-[-4deg] group-hover:scale-105"
          />
          <span className="text-[#00FF00] sponge-title-on-brown text-2xl md:text-3xl leading-none whitespace-nowrap">
            MIDSNAP
          </span>
        </button>
      </div>
    </header>
  );
}
