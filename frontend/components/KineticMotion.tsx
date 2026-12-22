'use client';
import { motion, useReducedMotion, useScroll, useSpring } from 'framer-motion';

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
