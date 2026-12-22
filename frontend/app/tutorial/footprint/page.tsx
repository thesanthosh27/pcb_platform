import Link from 'next/link';
import TutorialStepCard from '@/components/TutorialStepCard';
import { ClipMaskReveal } from '@/components/KineticMotion';

export const metadata = {
  title: 'KiCAD Footprint Tutorial — S Square Electronics',
  description: 'Documentation tutorial for adding the symbol and footprint in KiCAD software.',
};

export default function FootprintTutorialPage() {
  const steps = [
    { stepNumber: 1, title: 'Step 1', text: 'After downloading the <component_name>.kicad_mod.', image: null },
    { stepNumber: 2, title: 'Step 2', text: 'Create a folder <component_name>.pretty. The name of the folder should be same as the component footprint name you downloaded.', image: '/tutorial/IMG 8.png', alt: 'Create a folder <component_name>.pretty' },
    { stepNumber: 3, title: 'Step 3', text: 'Move the <component_name>.kicad_mod file into the folder <component_name>.pretty.', image: '/tutorial/IMG 9.png', alt: 'Move the <component_name>.kicad_mod file into the folder <component_name>.pretty' },
    { stepNumber: 4, title: 'Step 4', text: 'Open KiCAD and click on the Footprints Editor.', image: '/tutorial/IMG 10.png', alt: 'Open KiCAD and click on the Footprints Editor' },
    { stepNumber: 5, title: 'Step 5', text: 'Now click on the File tab present on the top left corner and then click Add library… option.', image: '/tutorial/IMG 11.png', alt: 'Click on File tab and then Add library option' },
    { stepNumber: 6, title: 'Step 6', text: 'A pop-up will open of your file explorer. Navigate to the folder path where you have saved <component_name>.pretty folder. Click on the folder and click Select Folder.', image: '/tutorial/IMG 12.png', alt: 'Select <component_name>.pretty folder in file explorer' },
    { stepNumber: 7, title: 'Step 7', text: 'Now in the droplist of Footprints → Items you can see the library <component_name> has been added. Right click on it and click Import Footprint option.', image: '/tutorial/IMG 13.png', alt: 'Right click on library and click Import Footprint option' },
    { stepNumber: 8, title: 'Step 8', text: 'A new pop-up will open about the import of footprint. Now navigate to the <component_name>.pretty folder and open the folder and click the <component_name>.kicad_mod and click Open.', image: '/tutorial/IMG 14.png', alt: 'Navigate to <component_name>.pretty folder and open <component_name>.kicad_mod' },
    { stepNumber: 9, title: 'Step 9', text: 'You can see the footprint available on the viewer side. Now just click Ctrl + S, a new pop-up Save Footprint As will open. In that pop-up search or navigate to the <component_name> folder select it and click OK and then click Overwrite.', image: '/tutorial/IMG 15.png', alt: 'Save Footprint As pop-up and overwrite in folder' },
    { stepNumber: 10, title: 'Step 10', text: 'Now you can see the footprint name under the footprints folder. Now safely close the Footprints Editor and then open the Symbols Editor. Navigate to the equivalent symbol to which you need to add the desired footprint. Right click on the symbol name and click Symbol Properties.', image: '/tutorial/IMG 16.png', alt: 'Symbols Editor, navigate to equivalent symbol, right click and select Symbol Properties' },
    { stepNumber: 11, title: 'Step 11', text: 'A new pop-up Library Symbol Properties will open and click on the Browse option (in the same tab of Footprint) to add the desired and equivalent footprint for the symbol.', image: '/tutorial/IMG 17.png', alt: 'Click Browse option in Footprint row of Library Symbol Properties' },
    { stepNumber: 12, title: 'Step 12', text: 'A new pop-up Footprint Chooser will open, here browse for the desired and equivalent footprint name you need to add for your symbol. Click on the and check the preview and click OK.', image: '/tutorial/IMG 18.png', alt: 'Footprint Chooser pop-up, browse for footprint and click OK' },
    { stepNumber: 13, title: 'Step 13', text: 'Once again Ctrl + S (before leaving the software) and safely exit the software.', image: null },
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
            <Link
              href="/tutorial/symbol"
              role="tab"
              aria-selected="false"
              className="pb-3.5 border-b-2 border-transparent text-on-surface-variant hover:text-on-surface font-label text-[14px] font-medium transition-colors duration-100 whitespace-nowrap"
            >
              Symbol Import Guide
            </Link>
            <span
              role="tab"
              aria-selected="true"
              className="pb-3.5 border-b-2 border-on-surface text-on-surface font-label text-[14px] font-medium whitespace-nowrap"
            >
              Footprint Import Guide
            </span>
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

      <div className="py-10 border-b border-outline">
        <p className="font-headline text-[20px] font-medium text-on-surface tracking-[-0.02em]">
          Enjoy your PCB works and have a great success ahead!!!
        </p>
      </div>

      <div className="pt-10 flex flex-wrap items-center justify-between gap-4">
        <Link href="/tutorial/symbol" className="font-label text-[13px] font-medium text-on-surface-variant hover:text-on-surface transition-colors">
          ← Symbol Import Guide
        </Link>
        <Link
          href="/components"
          className="inline-flex items-center justify-center px-5 py-2.5 bg-primary text-on-primary rounded-sm font-label text-[14px] font-medium hover:opacity-90 transition-opacity"
        >
          Back to library →
        </Link>
      </div>
    </main>
  );
}
