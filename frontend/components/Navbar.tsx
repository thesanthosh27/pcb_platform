'use client';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useState } from 'react';

const NAV_ITEMS = [
  { name: 'Library', href: '/components', match: (p: string) => p.startsWith('/components') },
  { name: 'Request', href: '/request/component', match: (p: string) => p.startsWith('/request') },
  { name: 'Tutorials', href: '/tutorial/symbol', match: (p: string) => p.startsWith('/tutorial') },
];

export default function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 h-[72px] w-full bg-surface border-b border-outline px-6 sm:px-12 flex items-center justify-between">
      <Link
        href="/"
        className="font-title text-[15px] font-medium leading-[20px] tracking-[-0.01em] text-on-surface whitespace-nowrap"
      >
        S Square Electronics
      </Link>

      <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-8">
        {NAV_ITEMS.map((item) => {
          const active = item.match(pathname);
          return (
            <Link
              key={item.name}
              href={item.href}
              className={`font-label text-[13px] font-medium leading-[18px] pb-1 border-b-[1.5px] transition-colors duration-100 whitespace-nowrap ${
                active
                  ? 'text-on-surface border-accent'
                  : 'text-on-surface-variant border-transparent hover:text-on-surface'
              }`}
            >
              {item.name}
            </Link>
          );
        })}

        <a
          href="https://www.kicad.org/download/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-label text-[13px] font-medium leading-[18px] text-on-surface-variant hover:text-on-surface pb-1 border-b-[1.5px] border-transparent transition-colors duration-100 whitespace-nowrap"
        >
          KiCad ↗
        </a>
      </nav>

      <button
        type="button"
        onClick={() => setMobileOpen((v) => !v)}
        className="md:hidden font-label text-[13px] font-medium text-on-surface py-1"
        aria-label="Toggle navigation menu"
        aria-expanded={mobileOpen}
      >
        {mobileOpen ? 'Close' : 'Menu'}
      </button>

      {mobileOpen && (
        <div className="md:hidden absolute top-[72px] left-0 right-0 bg-surface border-b border-outline px-6 py-5 flex flex-col gap-3 z-50">
          {NAV_ITEMS.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`text-[14px] font-medium py-1 ${
                  active ? 'text-accent' : 'text-on-surface'
                }`}
              >
                {item.name}
              </Link>
            );
          })}
          <a
            href="https://www.kicad.org/download/"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setMobileOpen(false)}
            className="text-[14px] font-medium text-on-surface-variant pt-3 border-t border-outline"
          >
            KiCad ↗
          </a>
        </div>
      )}
    </header>
  );
}
