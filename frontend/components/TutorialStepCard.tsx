'use client';
import { motion, useReducedMotion } from 'framer-motion';
import Link from 'next/link';

interface TutorialStepProps {
  item: {
    stepNumber: number;
    title: string;
    text: string;
    image?: string | null;
    alt?: string;
    hasFootprintLink?: boolean;
  };
  index: number;
}

export default function TutorialStepCard({ item, index }: TutorialStepProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.section
      initial={prefersReducedMotion ? undefined : { opacity: 0, y: 12 }}
      whileInView={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.03, 0.18), ease: [0.22, 1, 0.36, 1] }}
      className="grid grid-cols-1 lg:grid-cols-[40fr_60fr] gap-8 lg:gap-12 py-12 lg:py-14 items-start"
    >
      <div className="flex flex-col gap-3 lg:pr-6">
        <span className="font-label text-[13px] font-medium text-on-surface-variant tabular-nums">
          {String(item.stepNumber).padStart(2, '0')}
        </span>
        <h2 className="font-headline text-[22px] sm:text-[24px] font-medium leading-[28px] tracking-[-0.02em] text-on-surface">
          {item.title}
        </h2>
        <p className="font-body text-[15px] leading-[22px] text-on-surface-variant text-pretty">
          {item.text}
        </p>

        {item.hasFootprintLink && (
          <div className="pt-3">
            <Link
              href="/tutorial/footprint"
              className="inline-flex items-center justify-center px-5 py-2.5 bg-primary text-on-primary rounded-sm font-label text-[14px] font-medium hover:opacity-90 transition-opacity duration-100"
            >
              Footprint import guide →
            </Link>
          </div>
        )}
      </div>

      {item.image ? (
        <div className="bg-surface-container rounded-sm overflow-hidden p-6 sm:p-10">
          <img
            src={item.image}
            alt={item.alt || item.title}
            className="w-full h-auto rounded-sm object-contain max-h-[540px] mx-auto block"
            loading="lazy"
          />
        </div>
      ) : (
        <div className="hidden lg:block" aria-hidden="true" />
      )}
    </motion.section>
  );
}
