'use client';

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { ENGLAND_DASHBOARD_HREF } from '@/lib/constants/geography';
import { Heart, LayoutDashboard, BarChart3, Bot, List, Search, Info, X } from 'lucide-react';
import { CommandSearch } from './command-search';
import { useOrganisation } from '@/providers/organisation-context';
import { getAreaDisplayName } from '@/lib/api/areas';

const links = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/indicators', label: 'Indicators', icon: List },
  { href: '/benchmarks', label: 'Benchmarks', icon: BarChart3 },
  { href: '/skills', label: 'Ask AI', icon: Bot },
];

export function Header() {
  const [searchOpen, setSearchOpen] = useState(false);
  const pathname = usePathname();
  const { organisation, retiredArea, dismissRetiredArea } = useOrganisation();

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <>
      <header className="sticky top-0 z-50 w-full bg-nhs-dark-blue pt-[env(safe-area-inset-top)]">
        {/* 1fr / auto / 1fr so the logo and nav widths do not shift the search */}
        <div className="flex h-14 justify-between items-center gap-2 px-2 sm:px-4 md:px-6">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 justify-self-start sm:gap-3"
          >
            <div className="flex size-9 shrink-0 max-[400px]:hidden items-center justify-center rounded-lg bg-white/10">
              <Heart className="h-5 w-5 text-white" fill="currentColor" aria-hidden />
            </div>
            <div className="min-w-0">
              <span className="text-sm font-bold min-[360px]:text-base tracking-tight text-white sm:text-lg">
                CVD<span className="font-normal opacity-80">PREVENT</span>
              </span>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-keyshortcuts="Control+k Meta+k"
            aria-haspopup="dialog"
            className="ml-auto flex size-10 shrink-0 items-center justify-center gap-2 rounded-lg text-sm text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white max-[360px]:w-8 sm:mx-auto sm:h-9 sm:w-auto sm:border sm:border-white/20 sm:bg-white/10 sm:px-3 lg:min-w-64 xl:min-w-80"
          >
            <Search className="size-4" aria-hidden />
            <span className="max-sm:sr-only">Search<span className="hidden lg:inline"> areas and indicators</span></span>
            <kbd aria-hidden className="ml-auto hidden rounded border border-white/30 px-1.5 font-sans text-xs sm:inline">
              {typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'}K
            </kbd>
          </button>

          <nav aria-label="Main" className="flex shrink-0 items-center">
            {links.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href === '/dashboard' ? (organisation ? `/dashboard?area=${organisation.AreaID}` : ENGLAND_DASHBOARD_HREF) : href}
                aria-label={label}
                aria-current={pathname === href || pathname.startsWith(href + '/') ? 'page' : undefined}
                className="inline-flex size-10 items-center justify-center gap-2 rounded-lg text-sm font-medium text-white/90 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white aria-[current=page]:bg-white/15 aria-[current=page]:text-white max-[360px]:w-8 md:w-auto md:px-2 lg:px-3"
              >
                <Icon className="size-4" aria-hidden />
                <span className="hidden md:inline">{label}</span>
              </Link>
            ))}
          </nav>
        </div>
      </header>

      {retiredArea && (
        <div role="status" className="flex items-start gap-3 border-b border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-nhs-dark-blue md:px-6">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="flex-1">
            {getAreaDisplayName(retiredArea.previous)} is not in the latest data, usually because of an NHS
            reorganisation.{' '}
            {retiredArea.replacement
              ? `Showing ${getAreaDisplayName(retiredArea.replacement)}, which now covers it.`
              : 'Choose another area to continue.'}
          </p>
          <button
            type="button"
            onClick={dismissRetiredArea}
            aria-label="Dismiss"
            className="rounded p-0.5 text-nhs-dark-blue/70 hover:bg-blue-100 hover:text-nhs-dark-blue"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {searchOpen && <CommandSearch onOpenChange={setSearchOpen} />}
    </>
  );
}
