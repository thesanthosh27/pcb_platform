'use client';
import { motion, useReducedMotion } from 'framer-motion';
import Link from 'next/link';
import { ClipMaskReveal, KINETIC_EASE } from '@/components/KineticMotion';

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
      initial={prefersReducedMotion ? undefined : { opacity: 0, y: 18 }}
      whileInView={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.45, delay: Math.min(index * 0.03, 0.15), ease: KINETIC_EASE }}
      className="grid grid-cols-1 lg:grid-cols-[40fr_60fr] gap-8 lg:gap-12 py-12 lg:py-14 items-start"
    >
      <div className="flex flex-col gap-3 lg:pr-6">
        <ClipMaskReveal delay={0.02}>
          <span className="font-label text-[13px] font-medium text-on-surface-variant tabular-nums block">
            {String(item.stepNumber).padStart(2, '0')}
          </span>
        </ClipMaskReveal>
        <ClipMaskReveal delay={0.08}>
          <h2 className="font-headline text-[22px] sm:text-[24px] font-medium leading-[28px] tracking-[-0.02em] text-on-surface">
            {item.title}
          </h2>
        </ClipMaskReveal>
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
          <motion.img
            src={item.image}
            alt={item.alt || item.title}
            initial={prefersReducedMotion ? undefined : { scale: 1.04, opacity: 0.85 }}
            whileInView={prefersReducedMotion ? undefined : { scale: 1, opacity: 1 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.65, ease: KINETIC_EASE }}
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
