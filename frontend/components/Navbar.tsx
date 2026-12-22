'use client';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useState } from 'react';
import { RollerText, ScrollProgressRule } from '@/components/KineticMotion';

const NAV_ITEMS = [
  { name: 'Library', href: '/components', match: (p: string) => p.startsWith('/components') },
  { name: 'Request', href: '/request/component', match: (p: string) => p.startsWith('/request') },
  { name: 'Tutorials', href: '/tutorial/symbol', match: (p: string) => p.startsWith('/tutorial') },
];

export default function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 h-[78px] w-full bg-surface border-b border-outline px-6 md:px-12 flex items-center justify-between gap-6">
      <Link
        href="/"
        className="font-sans text-[15px] md:text-[16px] font-medium leading-none tracking-[-0.015em] text-on-surface whitespace-nowrap hover:text-accent transition-colors duration-100"
      >
        PCB Component Hub
      </Link>

      <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7 md:gap-9 pr-1">
        {NAV_ITEMS.map((item) => {
          const active = item.match(pathname);
          return (
            <Link
              key={item.name}
              href={item.href}
              className={`group font-label text-[15.5px] md:text-[16px] font-medium leading-none pb-1.5 border-b-[2px] transition-colors duration-100 whitespace-nowrap ${
                active
                  ? 'text-on-surface border-accent'
                  : 'text-on-surface-variant border-transparent hover:text-on-surface'
              }`}
            >
              <RollerText>{item.name}</RollerText>
            </Link>
          );
        })}

        <a
          href="https://www.kicad.org/download/"
          target="_blank"
          rel="noopener noreferrer"
          className="group font-label text-[15.5px] md:text-[16px] font-medium leading-none text-on-surface-variant hover:text-on-surface pb-1.5 border-b-[2px] border-transparent transition-colors duration-100 whitespace-nowrap"
        >
          <RollerText>KiCad ↗</RollerText>
        </a>
      </nav>

      <button
        type="button"
        onClick={() => setMobileOpen((v) => !v)}
        className="md:hidden font-label text-[14px] font-medium text-on-surface py-1"
        aria-label="Toggle navigation menu"
        aria-expanded={mobileOpen}
      >
        {mobileOpen ? 'Close' : 'Menu'}
      </button>

      {mobileOpen && (
        <div className="md:hidden absolute top-[78px] left-0 right-0 bg-surface border-b border-outline px-6 py-5 flex flex-col gap-3 z-50">
          {NAV_ITEMS.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`text-[15px] font-medium py-1 ${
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
            className="text-[15px] font-medium text-on-surface-variant pt-3 border-t border-outline"
          >
            KiCad ↗
          </a>
        </div>
      )}

      {/* Razor-thin 2px #C84628 scroll-progress indicator */}
      <ScrollProgressRule />
    </header>
  );
}
