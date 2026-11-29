import { useState } from 'react';
import {
  Camera,
  ChevronDown,
  ClipboardList,
  Frame,
  Images,
  LogOut,
  Menu,
  Settings,
} from 'lucide-react';
import type { AppTab, AuthUser } from '../types';

interface SidebarProps {
  activeTab: AppTab;
  collapsed: boolean;
  mobileOpen: boolean;
  user: AuthUser;
  onSelectTab: (tab: AppTab) => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onLogout: () => Promise<void>;
}

const NAV_ITEMS: {
  id: AppTab;
  label: string;
  icon: typeof Camera;
}[] = [
  { id: 'studio', label: 'Studio', icon: Camera },
  { id: 'frames', label: 'Frames', icon: Frame },
  { id: 'strips', label: 'Strips', icon: Images },
  { id: 'log', label: 'Photo Log', icon: ClipboardList },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function SpongeBobAvatar({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={`${className} shrink-0 drop-shadow-[0_1.5px_0_#0f2942]`}
      aria-hidden="true"
    >
      {/* Wavy SpongeBob Head */}
      <path
        d="M11 10 Q18 6 24 10 Q32 5 40 10 Q47 6 53 11 Q57 18 53 26 Q57 34 53 42 Q56 50 51 54 Q42 57 32 54 Q22 57 13 54 Q8 49 11 41 Q7 33 11 25 Q7 17 11 10 Z"
        fill="#fde047"
        stroke="#0f2942"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {/* Sponge Pores */}
      <circle cx="16" cy="17" r="2.2" fill="#ca8a04" opacity="0.65" />
      <circle cx="48" cy="16" r="2.5" fill="#ca8a04" opacity="0.65" />
      <circle cx="15" cy="46" r="2" fill="#ca8a04" opacity="0.65" />
      <circle cx="49" cy="45" r="2.2" fill="#ca8a04" opacity="0.65" />
      {/* Eyelashes */}
      <path
        d="M21 18 L19 14 M25 17 L25 13 M29 18 L31 15 M35 18 L33 15 M39 17 L39 13 M43 18 L45 14"
        stroke="#0f2942"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* Eyes */}
      <circle cx="25" cy="25" r="6.8" fill="#ffffff" stroke="#0f2942" strokeWidth="2.2" />
      <circle cx="39" cy="25" r="6.8" fill="#ffffff" stroke="#0f2942" strokeWidth="2.2" />
      <circle cx="26" cy="25.5" r="3.4" fill="#0284c7" />
      <circle cx="38" cy="25.5" r="3.4" fill="#0284c7" />
      <circle cx="26" cy="25.5" r="1.7" fill="#0f2942" />
      <circle cx="38" cy="25.5" r="1.7" fill="#0f2942" />
      <circle cx="24.8" cy="24" r="1" fill="#ffffff" />
      <circle cx="36.8" cy="24" r="1" fill="#ffffff" />
      {/* Rosy Cheeks */}
      <circle cx="16.5" cy="34.5" r="3.2" fill="#fb7185" opacity="0.7" />
      <circle cx="47.5" cy="34.5" r="3.2" fill="#fb7185" opacity="0.7" />
      {/* Nose */}
      <path
        d="M31 28 Q35 27 35 32 Q34 35 30 33"
        fill="#fde047"
        stroke="#0f2942"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* Happy Smile + Two Buck Teeth */}
      <path
        d="M19 37 Q32 47 45 37"
        fill="none"
        stroke="#0f2942"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <rect
        x="26.5"
        y="40.5"
        width="4.5"
        height="5"
        rx="0.8"
        fill="#ffffff"
        stroke="#0f2942"
        strokeWidth="1.8"
      />
      <rect
        x="33"
        y="40.5"
        width="4.5"
        height="5"
        rx="0.8"
        fill="#ffffff"
        stroke="#0f2942"
        strokeWidth="1.8"
      />
    </svg>
  );
}

export function Sidebar({
  activeTab,
  collapsed,
  mobileOpen,
  user,
  onSelectTab,
  onToggleCollapse,
  onCloseMobile,
  onLogout,
}: SidebarProps) {
  const [accountOpen, setAccountOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogoutClick() {
    setLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
      setAccountOpen(false);
      onCloseMobile();
    }
  }

  return (
    <>
      {/* Tablet & Desktop S Sidebar (SpongeBob porous yellow matching Title Bar T; zero black border lines at S/T intersection) */}
      <aside
        className={`hidden md:flex flex-col shrink-0 md:sticky md:top-0 md:h-screen sponge-btn-yellow text-[#0f2942] transition-[width] duration-200 overflow-hidden z-40 ${
          collapsed ? 'w-[72px]' : 'w-60'
        }`}
        aria-label="Main navigation"
      >
        {/* Collapse Toggle Row — blends seamlessly with TopBar T without crossing black lines */}
        <div className="flex h-16 shrink-0 items-center justify-start gap-3 px-3">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#0f2942] bg-white/90 text-[#0f2942] shadow-[0_2px_0_#0f2942] transition-transform duration-150 hover:bg-white active:scale-95 cursor-pointer"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          {!collapsed && (
            <span className="sponge-title-on-yellow text-xl leading-none whitespace-nowrap">
              MENU
            </span>
          )}
        </div>

        {/* Navigation Links — border-r separates S from main content C below the TopBar */}
        <nav className="flex flex-1 flex-col gap-2 overflow-y-auto overflow-x-hidden border-r-2 border-[#0f2942] p-3">
          {/* Account Item — First & Topmost with SpongeBob Face Avatar + Log Out Option */}
          <div className="relative pb-2.5 border-b-2 border-[#0f2942]/20">
            <button
              type="button"
              onClick={() => setAccountOpen((v) => !v)}
              title={collapsed ? `Account (${user.username})` : undefined}
              aria-expanded={accountOpen}
              className={`group flex w-full items-center justify-start gap-2.5 rounded-xl px-2 py-2 text-left whitespace-nowrap transition-colors duration-150 active:scale-95 cursor-pointer ${
                accountOpen
                  ? 'bg-[#0284c7] text-white border-2 border-[#0f2942] shadow-[0_3px_0_#0f2942]'
                  : 'bg-white/90 text-[#0f2942] border-2 border-[#0f2942] shadow-[0_2px_0_#0f2942] hover:bg-white'
              }`}
            >
              <SpongeBobAvatar className="h-7 w-7" />
              {!collapsed && (
                <>
                  <span className="min-w-0 flex-1 font-display text-sm font-bold truncate">
                    {user.username}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
                      accountOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </>
              )}
            </button>

            {accountOpen && (
              <div
                className={`${
                  collapsed
                    ? 'fixed left-[78px] top-20 z-50 w-48 shadow-2xl'
                    : 'mt-2 w-full'
                } rounded-xl border-2 border-[#0f2942] bg-white p-2.5 text-[#0f2942] shadow-[0_4px_0_#0f2942]`}
              >
                <div className="px-2 pb-2 text-xs font-bold text-[#335573] truncate">
                  Signed in as <span className="text-[#0f2942]">{user.username}</span>
                </div>
                <button
                  type="button"
                  disabled={loggingOut}
                  onClick={() => void handleLogoutClick()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border-2 border-[#0f2942] bg-[#fff1f2] px-3 py-2 text-xs font-bold text-[#be123c] transition-colors hover:bg-[#ffe4e6] cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{loggingOut ? 'Logging out...' : 'Log out'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Primary Pages — left-aligned icons stay stationary when collapsing */}
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                title={collapsed ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                className={`group flex w-full items-center justify-start gap-3 rounded-xl px-3 py-2.5 text-left whitespace-nowrap transition-colors duration-150 active:scale-95 cursor-pointer ${
                  active
                    ? 'bg-[#0284c7] animate-nav-pop text-[#fde047] border-2 border-[#0f2942] shadow-[0_4px_0_#0f2942]'
                    : 'text-[#0f2942] border-2 border-transparent hover:bg-white/60'
                }`}
              >
                <Icon
                  className={`h-5 w-5 shrink-0 transition-transform duration-150 ${
                    active
                      ? 'scale-110 stroke-[2.6] text-[#fde047]'
                      : 'text-[#0f2942] group-hover:scale-110'
                  }`}
                  aria-hidden="true"
                />
                {!collapsed && (
                  <span
                    className={`truncate ${
                      active
                        ? 'font-sponge text-[15px] tracking-wide text-[#fde047] drop-shadow-[0_1.5px_0_#0f2942]'
                        : 'font-sans text-sm font-bold text-[#0f2942]'
                    }`}
                  >
                    {item.label}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Phone-only Android-like Dropdown Menu (matching solid yellow title bar background) */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-label="Phone navigation dropdown"
        >
          {/* Tap outside to dismiss */}
          <button
            type="button"
            aria-label="Close navigation dropdown"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-[#0f2942]/45 backdrop-blur-[2px] cursor-default"
          />

          {/* Android-style Dropdown Panel anchored under TopBar */}
          <div className="animate-drawer-in fixed top-15 right-3 left-3 max-h-[calc(100vh-5rem)] overflow-y-auto rounded-2xl border-2 border-[#0f2942] sponge-btn-yellow p-3 text-[#0f2942] shadow-[0_10px_28px_rgba(15,41,66,0.55)]">
            <nav className="flex flex-col gap-1.5">
              {/* Account Topmost with SpongeBob Face */}
              <div className="mb-1 rounded-xl border-2 border-[#0f2942] bg-white/90 p-2.5 space-y-2 shadow-[0_2px_0_#0f2942]">
                <button
                  type="button"
                  onClick={() => setAccountOpen((v) => !v)}
                  aria-expanded={accountOpen}
                  className="flex w-full items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <SpongeBobAvatar className="h-7 w-7" />
                    <span className="font-display text-sm font-bold text-[#0f2942] truncate">
                      Account · {user.username}
                    </span>
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[#0f2942] transition-transform duration-200 ${
                      accountOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {accountOpen && (
                  <button
                    type="button"
                    disabled={loggingOut}
                    onClick={() => void handleLogoutClick()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[#0f2942] bg-[#fff1f2] px-3 py-2 text-xs font-bold text-[#be123c] hover:bg-[#ffe4e6] cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{loggingOut ? 'Logging out...' : 'Log out'}</span>
                  </button>
                )}
              </div>

              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      onCloseMobile();
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors duration-150 active:scale-95 cursor-pointer ${
                      active
                        ? 'bg-[#0284c7] animate-nav-pop text-[#fde047] border-2 border-[#0f2942] shadow-[0_3px_0_#0f2942]'
                        : 'text-[#0f2942] border-2 border-transparent hover:bg-white/60'
                    }`}
                  >
                    <Icon
                      className={`h-5 w-5 shrink-0 ${
                        active ? 'scale-110 stroke-[2.6] text-[#fde047]' : 'text-[#0f2942]'
                      }`}
                      aria-hidden="true"
                    />
                    <span
                      className={
                        active
                          ? 'font-sponge text-base tracking-wide text-[#fde047] drop-shadow-[0_1.5px_0_#0f2942]'
                          : 'font-sans text-sm font-bold text-[#0f2942]'
                      }
                    >
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}
    </>
  );
}
