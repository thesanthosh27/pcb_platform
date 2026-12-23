'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
} from 'framer-motion';

export const KINETIC_EASE = [0.22, 1, 0.36, 1] as const;

export function RollerText({
  children,
  className = '',
}: {
  children: string;
  className?: string;
}) {
  const reduced = useReducedMotion();

  if (reduced) {
    return <span className={className}>{children}</span>;
  }

  return (
    <span className={`relative inline-flex overflow-hidden align-top group/roller ${className}`}>
      <span className="block transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/roller:-translate-y-full group-hover:translate-y-[-100%]">
        {children}
      </span>
      <span
        aria-hidden="true"
        className="block absolute left-0 top-full w-full transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/roller:-translate-y-full group-hover:translate-y-[-100%]"
      >
        {children}
      </span>
    </span>
  );
}

export function ClipMaskReveal({
  children,
  className = '',
  delay = 0,
  immediate = false,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  immediate?: boolean;
}) {
  const reduced = useReducedMotion();

  if (reduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div className={`overflow-hidden ${className}`}>
      <motion.div
        initial={{ y: '112%' }}
        {...(immediate
          ? { animate: { y: 0 } }
          : {
              whileInView: { y: 0 },
              viewport: { once: true, amount: 0.2 },
            })}
        transition={{
          duration: 0.78,
          delay,
          ease: KINETIC_EASE,
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}

export function WordReveal({
  text,
  delayOffset = 0,
  className = '',
}: {
  text: string;
  delayOffset?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const words = text.split(' ');

  if (reduced) {
    return <span className={className}>{text}</span>;
  }

  return (
    <span className={`inline-flex flex-wrap gap-x-[0.26em] ${className}`}>
      {words.map((word, idx) => (
        <span key={`${word}-${idx}`} className="inline-block overflow-hidden pb-[0.06em]">
          <motion.span
            className="inline-block"
            initial={{ y: '115%' }}
            animate={{ y: '0%' }}
            transition={{
              duration: 0.85,
              delay: delayOffset + idx * 0.065,
              ease: KINETIC_EASE,
            }}
          >
            {word}
          </motion.span>
        </span>
      ))}
    </span>
  );
}

export function RevealItem({
  children,
  className = '',
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const reduced = useReducedMotion();

  if (reduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.65, delay, ease: KINETIC_EASE }}
    >
      {children}
    </motion.div>
  );
}

export function ScrollProgressRule() {
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 34,
    restDelta: 0.001,
  });

  if (reduced) return null;

  return (
    <motion.span
      aria-hidden="true"
      style={{ scaleX, transformOrigin: '0% 50%' }}
      className="pointer-events-none absolute left-0 right-0 bottom-[-1px] h-[2px] bg-accent z-50"
    />
  );
}

/**
 * Tactile 3D "pop-out toward user" component card stage for Library & Related grids.
 * Keeps #F3F2EE directly on the immediate parent behind the <img> inside the transform
 * layer so mix-blend-multiply NEVER breaks during hover scale or 3D tilt.
 */
export function InteractiveComponentCard({
  href,
  imageUrl,
  alt,
  children,
  className = '',
  delay = 0,
  enableLayout = false,
}: {
  href: string;
  imageUrl?: string | null;
  alt: string;
  children: React.ReactNode;
  className?: string;
  delay?: number;
  enableLayout?: boolean;
}) {
  const reduced = useReducedMotion();
  const stageRef = useRef<HTMLAnchorElement | null>(null);
  const [hovered, setHovered] = useState(false);

  const rotateXRaw = useMotionValue(0);
  const rotateYRaw = useMotionValue(0);
  const rotateX = useSpring(rotateXRaw, { stiffness: 260, damping: 22, mass: 0.5 });
  const rotateY = useSpring(rotateYRaw, { stiffness: 260, damping: 22, mass: 0.5 });

  const handlePointerMove = (e: React.PointerEvent<HTMLAnchorElement>) => {
    if (reduced || !stageRef.current || e.pointerType === 'touch') return;
    const rect = stageRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    rotateYRaw.set(px * 14); // ±7deg
    rotateXRaw.set(-py * 14); // ±7deg
  };

  const handlePointerEnter = () => {
    if (reduced) return;
    setHovered(true);
  };

  const handlePointerLeave = () => {
    setHovered(false);
    rotateXRaw.set(0);
    rotateYRaw.set(0);
  };

  return (
    <motion.article
      layout={enableLayout && !reduced}
      initial={reduced ? undefined : { opacity: 0, y: 20 }}
      whileInView={reduced ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{
        duration: 0.55,
        delay,
        ease: KINETIC_EASE,
        layout: { duration: 0.35, ease: KINETIC_EASE },
      }}
      className={`flex flex-col group ${className}`}
    >
      <div style={reduced ? undefined : { perspective: '900px' }} className="mb-3">
        <Link
          ref={stageRef}
          href={href}
          onPointerEnter={handlePointerEnter}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          className="block rounded-sm"
        >
          <motion.div
            animate={
              reduced
                ? undefined
                : hovered
                ? {
                    scale: 1.035,
                    y: -6,
                    boxShadow: '0 18px 36px -18px rgba(20, 20, 19, 0.16)',
                  }
                : {
                    scale: 1,
                    y: 0,
                    boxShadow: '0 0px 0px 0px rgba(20, 20, 19, 0)',
                  }
            }
            transition={{ type: 'spring', stiffness: 260, damping: 22 }}
            style={
              reduced
                ? undefined
                : {
                    rotateX,
                    rotateY,
                    transformStyle: 'preserve-3d',
                  }
            }
            className={`aspect-square w-full bg-[#F3F2EE] rounded-sm overflow-hidden border transition-colors duration-200 ${
              hovered ? 'border-[#141413]/25' : 'border-transparent'
            }`}
          >
            {/* Immediate solid #F3F2EE mat directly wrapping <img> so mix-blend-multiply stays intact */}
            <div className="w-full h-full bg-[#F3F2EE] p-8 flex items-center justify-center">
              {imageUrl ? (
                <motion.img
                  src={imageUrl}
                  alt={alt}
                  animate={
                    reduced
                      ? undefined
                      : hovered
                      ? { scale: 1.14 }
                      : { scale: 1 }
                  }
                  transition={{ type: 'spring', stiffness: 260, damping: 22 }}
                  className="w-full h-full object-contain mix-blend-multiply contrast-[1.03] brightness-[1.02] pointer-events-none select-none"
                />
              ) : (
                <span className="text-[12px] text-on-surface-variant">No preview</span>
              )}
            </div>
          </motion.div>
        </Link>
      </div>

      {children}
    </motion.article>
  );
}

/**
 * Restrained cursor-magnetic wrapper for primary Download and Submit CTA buttons.
 */
export function MagneticButton({
  children,
  className = '',
  strength = 0.22,
}: {
  children: React.ReactNode;
  className?: string;
  strength?: number;
}) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement | null>(null);
  const xRaw = useMotionValue(0);
  const yRaw = useMotionValue(0);
  const x = useSpring(xRaw, { stiffness: 320, damping: 24, mass: 0.4 });
  const y = useSpring(yRaw, { stiffness: 320, damping: 24, mass: 0.4 });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduced || !ref.current || e.pointerType === 'touch') return;
    const rect = ref.current.getBoundingClientRect();
    const dx = Math.max(-5, Math.min(5, (e.clientX - (rect.left + rect.width / 2)) * strength));
    const dy = Math.max(-5, Math.min(5, (e.clientY - (rect.top + rect.height / 2)) * strength));
    xRaw.set(dx);
    yRaw.set(dy);
  };

  const handlePointerLeave = () => {
    xRaw.set(0);
    yRaw.set(0);
  };

  if (reduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      ref={ref}
      style={{ x, y }}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Silky cursor-follow -2deg Warm Stone (#F3F2EE) preview card for Table rows.
 */
export function FloatingPreviewCard({
  imageUrl,
  label,
  position,
  visible,
}: {
  imageUrl?: string | null;
  label?: string;
  position: { x: number; y: number };
  visible: boolean;
}) {
  const reduced = useReducedMotion();
  if (reduced) return null;

  return (
    <AnimatePresence>
      {visible && imageUrl && (
        <motion.div
          key="floating-preview-card"
          aria-hidden="true"
          initial={{ opacity: 0, scale: 0.9, rotate: -4 }}
          animate={{
            opacity: 1,
            scale: 1,
            rotate: -2,
            x: position.x + 22,
            y: position.y - 96,
          }}
          exit={{ opacity: 0, scale: 0.92, rotate: -3 }}
          transition={{
            x: { type: 'spring', stiffness: 260, damping: 26 },
            y: { type: 'spring', stiffness: 260, damping: 26 },
            opacity: { duration: 0.16 },
            scale: { duration: 0.2, ease: KINETIC_EASE },
          }}
          className="pointer-events-none fixed left-0 top-0 z-40 hidden lg:flex w-44 h-44 bg-[#F3F2EE] border border-[#E6E5E0] rounded-sm overflow-hidden flex-col"
        >
          <div className="flex-1 w-full bg-[#F3F2EE] p-4 flex items-center justify-center overflow-hidden">
            <img
              src={imageUrl}
              alt=""
              className="w-full h-full object-contain mix-blend-multiply contrast-[1.03] brightness-[1.02]"
            />
          </div>
          {label && (
            <div className="px-3 py-1.5 border-t border-[#E6E5E0] bg-[#FAF9F7] text-[11px] font-medium text-[#141413] truncate">
              {label}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Shared underline tab bar with Framer Motion layoutId sliding indicator.
 */
export function SlideTabBar({
  tabs,
  layoutId,
  ariaLabel,
  className = '',
}: {
  tabs: Array<{ label: string; href: string; active: boolean }>;
  layoutId: string;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div role="tablist" aria-label={ariaLabel} className={`flex items-center gap-6 sm:gap-8 ${className}`}>
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          role="tab"
          aria-selected={tab.active}
          className={`relative pb-3.5 font-label text-[13px] sm:text-[14px] font-medium whitespace-nowrap transition-colors duration-100 ${
            tab.active ? 'text-on-surface' : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <span>{tab.label}</span>
          {tab.active && (
            <motion.span
              layoutId={layoutId}
              transition={{ type: 'spring', stiffness: 460, damping: 36 }}
              className="absolute bottom-[-1px] left-0 right-0 h-[2px] bg-on-surface"
            />
          )}
        </Link>
      ))}
    </div>
  );
}
