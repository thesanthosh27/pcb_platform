import './globals.css';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Instrument_Sans, Instrument_Serif } from 'next/font/google';
import Navbar from '@/components/Navbar';
import CustomCursor from '@/components/CustomCursor';
import AIAssistantWidget from '@/components/AIAssistantWidget';

const instrumentSans = Instrument_Sans({
  subsets: ['latin'],
  variable: '--font-instrument-sans',
  display: 'swap',
});

const instrumentSerif = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-brand',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'S Square Electronics — Verified KiCad Component Library',
  description: 'Precision KiCad schematic symbols, IPC-7351 footprints, and 3D STEP models crafted for KiCad 8 and 9.',
  icons: {
    icon: '/logo.png',
    apple: '/logo.png',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${instrumentSans.variable} ${instrumentSerif.variable}`}>
      <body className="bg-surface text-on-surface font-body antialiased min-h-screen flex flex-col overflow-x-hidden selection:bg-primary selection:text-on-primary">
        <CustomCursor />
        <Navbar />

        <div className="flex-1 flex flex-col w-full">
          {children}
        </div>

        {/* Minimal Editorial Footer matching Stitch 1:1 with restored logo */}
        <footer className="w-full border-t border-outline bg-surface">
          <div className="max-w-[1440px] mx-auto px-6 sm:px-12 pt-12 pb-20 sm:pb-16">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-8 pb-10">
              <div className="sm:col-span-4 flex flex-col gap-2.5">
                <span className="font-label text-[13px] font-medium text-on-surface">Library</span>
                <Link href="/components" className="font-body text-[14px] text-on-surface-variant hover:text-on-surface transition-colors duration-100">
                  All components
                </Link>
                <Link href="/components?category=Integrated%20Circuits%20(ICs)" className="font-body text-[14px] text-on-surface-variant hover:text-on-surface transition-colors duration-100">
                  Integrated circuits
                </Link>
                <Link href="/components?category=Microcontrollers" className="font-body text-[14px] text-on-surface-variant hover:text-on-surface transition-colors duration-100">
                  Microcontrollers
                </Link>
              </div>
              <div className="sm:col-span-4 flex flex-col gap-2.5">
                <span className="font-label text-[13px] font-medium text-on-surface">Resources</span>
                <Link href="/tutorial/symbol" className="font-body text-[14px] text-on-surface-variant hover:text-on-surface transition-colors duration-100">
                  KiCad import guide
                </Link>
                <Link href="/request/component" className="font-body text-[14px] text-on-surface-variant hover:text-on-surface transition-colors duration-100">
                  Request a footprint
                </Link>
                <Link href="/request/project" className="font-body text-[14px] text-on-surface-variant hover:text-on-surface transition-colors duration-100">
                  Request a PCB project
                </Link>
              </div>
              <div className="sm:col-span-4 flex flex-col gap-2.5">
                <Link href="/" className="inline-flex items-center gap-2.5 w-fit">
                  <img
                    src="/logo.png"
                    alt="S Square Electronics logo"
                    className="h-7 w-auto object-contain flex-shrink-0"
                  />
                  <span className="font-label text-[13px] font-medium text-on-surface">
                    S Square Electronics
                  </span>
                </Link>
                <p className="font-body text-[14px] leading-[20px] text-on-surface-variant max-w-xs">
                  Precision KiCad symbols, IPC-7351 footprints, and 3D STEP models.
                </p>
                <a
                  href="mailto:ssquareelectronics2026@gmail.com?subject=Regarding%20PCB%20Component%20Request"
                  className="font-body text-[13px] text-on-surface-variant hover:text-on-surface transition-colors duration-100"
                >
                  ssquareelectronics2026@gmail.com
                </a>
              </div>
            </div>
            <div className="border-t border-outline pt-6 flex items-center justify-between text-[12px] text-on-surface-variant sm:pr-36">
              <span>© {new Date().getFullYear()} S Square Electronics</span>
              <span className="tabular-nums">KiCad 8.0 / 9.0</span>
            </div>
          </div>
        </footer>

        <AIAssistantWidget />
      </body>
    </html>
  );
}
