import Link from 'next/link';
import TutorialStepCard from '@/components/TutorialStepCard';
import { ClipMaskReveal } from '@/components/KineticMotion';

export const metadata = {
  title: 'KiCAD Symbol Tutorial — S Square Electronics',
  description: 'Documentation tutorial for adding symbols and footprints in KiCAD software.',
};

export default function SymbolTutorialPage() {
  const steps = [
    { stepNumber: 1, title: 'Step 1', text: 'After downloading the <component_name>.kicad_sym.', image: null },
    { stepNumber: 2, title: 'Step 2', text: 'Open your KiCAD software and open the Symbols Editor.', image: '/tutorial/IMG 1.png', alt: 'Open KiCAD software and open Symbols Editor' },
    { stepNumber: 3, title: 'Step 3', text: 'Now, click on the File tab present on the left top corner.', image: '/tutorial/IMG 2.png', alt: 'Click File tab on left top corner' },
    { stepNumber: 4, title: 'Step 4', text: 'A list of choices opens, and click on the Add Library… option and navigate to the folder path where you kept the <component_name>.kicad_sym file and select the file and click open.', image: '/tutorial/IMG 3.png', alt: 'Click Add Library option and select kicad_sym file' },
    { stepNumber: 5, title: 'Step 5', text: 'In the Libraries drop down list, you can see the library name same exact what you have in the folder and double click on the library name to open the component symbol present inside the library.', image: '/tutorial/IMG 4.png', alt: 'Double click on library name in libraries list' },
    { stepNumber: 6, title: 'Step 6', text: 'Again double click on the component symbol name to view the symbol.', image: '/tutorial/IMG 5.png', alt: 'Double click on component symbol name to view symbol' },
    { stepNumber: 7, title: 'Step 7', text: 'Right click on the component symbol name and click on the Symbol Properties.', image: '/tutorial/IMG 6.png', alt: 'Right click on component symbol name and click Symbol Properties' },
    { stepNumber: 8, title: 'Step 8', text: 'A new pop-up will open about the properties of the symbol. Now click on the browse button in the same box of Footprint.', image: '/tutorial/IMG 7.png', alt: 'Browse button in the Footprint box in Symbol Properties' },
    { stepNumber: 9, title: 'Step 9', text: 'To select the desired footprint follow the Tutorial procedure of adding the footprint in KiCAD.', image: null, hasFootprintLink: true },
  ];

  return (
    <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 sm:px-12 pt-14 sm:pt-16 pb-24">
      <div className="pb-6">
        <ClipMaskReveal immediate className="mb-6">
          <h1 className="font-headline text-[32px] sm:text-[36px] font-medium leading-[38px] tracking-[-0.03em] text-on-surface">
            KiCad Import Guide
          </h1>
        </ClipMaskReveal>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-outline">
          <div role="tablist" aria-label="Guide mode" className="flex items-center gap-8">
            <span
              role="tab"
              aria-selected="true"
              className="pb-3.5 border-b-2 border-on-surface text-on-surface font-label text-[14px] font-medium whitespace-nowrap"
            >
              Symbol Import Guide
            </span>
            <Link
              href="/tutorial/footprint"
              role="tab"
              aria-selected="false"
              className="pb-3.5 border-b-2 border-transparent text-on-surface-variant hover:text-on-surface font-label text-[14px] font-medium transition-colors duration-100 whitespace-nowrap"
            >
              Footprint Import Guide
            </Link>
          </div>
          <p className="font-label text-[12px] text-on-surface-variant pb-3.5 tabular-nums">
            Compatible with KiCad 8.0, 8.1, and 9.0 on macOS, Windows, and Linux.
          </p>
        </div>
      </div>

      <div className="divide-y divide-outline border-b border-outline">
        {steps.map((item, index) => (
          <TutorialStepCard key={item.stepNumber} item={item} index={index} />
        ))}
      </div>

      <div className="pt-10 flex flex-wrap items-center justify-between gap-4">
        <Link href="/components" className="font-label text-[13px] font-medium text-on-surface-variant hover:text-on-surface transition-colors">
          ← Back to library
        </Link>
        <Link
          href="/tutorial/footprint"
          className="inline-flex items-center justify-center px-5 py-2.5 bg-primary text-on-primary rounded-sm font-label text-[14px] font-medium hover:opacity-90 transition-opacity"
        >
          Footprint Import Guide →
        </Link>
      </div>
    </main>
  );
}
