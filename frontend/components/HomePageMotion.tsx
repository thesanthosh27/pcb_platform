'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion';
import { supabase } from '@/lib/supabase';
import {
  ClipMaskReveal,
  KINETIC_EASE,
  RollerText,
  WordReveal,
} from '@/components/KineticMotion';
import {
  normalizeCategory,
  type ComponentPackageRecord,
  type ComponentRecord,
} from '@/lib/componentCategories';

export default function HomePageMotion() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const heroRef = useRef<HTMLElement>(null);

  const [query, setQuery] = useState('');
  const [components, setComponents] = useState<ComponentRecord[]>([]);
  const [pkgCounts, setPkgCounts] = useState<Record<string, number>>({});
  const [activeDirIdx, setActiveDirIdx] = useState<number>(0);
  const [dirPointerVel, setDirPointerVel] = useState<number>(0);
  const [heroTilt, setHeroTilt] = useState({ rx: 0, ry: 0, tx: 0, ty: 0 });
  const lastPointerXRef = useRef<number>(0);
  const [loading, setLoading] = useState(true);

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const smoothProgress = useSpring(scrollYProgress, { stiffness: 180, damping: 28, restDelta: 0.001 });

  const driftLine1 = useTransform(smoothProgress, [0, 1], [0, -36]);
  const driftLine2 = useTransform(smoothProgress, [0, 1], [0, 42]);
  const driftLine3 = useTransform(smoothProgress, [0, 1], [0, -24]);

  const pcbParallaxY = useTransform(smoothProgress, [0, 1], [0, -48]);
  const icParallaxY = useTransform(smoothProgress, [0, 1], [0, -84]);

  useEffect(() => {
    const loadHomeData = async () => {
      try {
        const { data, error } = await supabase
          .from('components')
          .select('*')
          .order('id', { ascending: false });

        if (!error && data) {
          setComponents(data as ComponentRecord[]);
          if (data.length > 1) setActiveDirIdx(1);
        }

        const { data: pkgRows, error: pkgErr } = await supabase
          .from('component_packages')
          .select('component_id');

        if (!pkgErr && pkgRows) {
          const map: Record<string, number> = {};
          (pkgRows as Pick<ComponentPackageRecord, 'component_id'>[]).forEach((row) => {
            const key = String(row.component_id);
            map[key] = (map[key] || 0) + 1;
          });
          setPkgCounts(map);
        }
      } catch (err) {
        console.warn('Homepage catalog fetch note:', err);
      } finally {
        setLoading(false);
      }
    };
    loadHomeData();
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/components?q=${encodeURIComponent(trimmed)}` : '/components');
  };

  const handleHeroPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setHeroTilt({
      rx: -ny * 6,
      ry: nx * 8,
      tx: nx * 14,
      ty: ny * 10,
    });
  };

  const handleHeroPointerLeave = () => {
    setHeroTilt({ rx: 0, ry: 0, tx: 0, ty: 0 });
  };

  const handleDirPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReducedMotion) return;
    const dx = e.clientX - lastPointerXRef.current;
    lastPointerXRef.current = e.clientX;
    const clamped = Math.max(-5, Math.min(5, dx * 0.25));
    setDirPointerVel(clamped);
  };

  const featuredParts = useMemo(() => components.slice(0, 4), [components]);

  const formatPkgMeta = (comp: ComponentRecord) => {
    const cat = normalizeCategory(comp.category);
    const shortCat = cat === 'Integrated Circuits (ICs)' ? 'Integrated Circuits' : cat;
    const count = pkgCounts[String(comp.id)] || 0;
    return count > 0
      ? `${shortCat} · ${count} ${count === 1 ? 'package' : 'packages'}`
      : shortCat;
  };

  return (
    <div className="w-full">
      {/* Full-Bleed Atmospheric Champagne-Ivory Studio Hero synced to #C6975F Gold Logo */}
      <section
        ref={heroRef}
        onPointerMove={handleHeroPointerMove}
        onPointerLeave={handleHeroPointerLeave}
        className="relative w-full overflow-x-clip"
        style={{
          background:
            'radial-gradient(ellipse 68% 60% at 74% 58%, rgba(255,253,249,0.92) 0%, rgba(242,233,218,0.48) 52%, rgba(232,219,198,0.18) 100%), radial-gradient(ellipse 52% 40% at 50% 10%, rgba(255,255,255,0.95) 0%, rgba(252,249,244,0.35) 75%, transparent 100%), linear-gradient(180deg, #FCF9F4 0%, #F2E9DA 56%, #E8DBC6 82%, #FFFFFF 100%)',
        }}
      >
        <div className="relative z-10 w-full max-w-[1440px] mx-auto px-6 sm:px-12 pt-10 sm:pt-12 pb-16 sm:pb-20 min-h-[calc(100vh-78px)] flex flex-col justify-between">
          {/* Truly Centered Razor-Sharp Vector Logo + Instrument Sans Wordmark */}
          <motion.div
            initial={prefersReducedMotion ? undefined : { opacity: 0, y: 14 }}
            animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
            transition={{ duration: 0.72, ease: KINETIC_EASE }}
            className="flex flex-col items-center justify-center text-center w-full mx-auto pb-10 sm:pb-12"
          >
            <img
              src="/logo.svg"
              alt="S Square Electronics"
              className="h-20 w-20 sm:h-24 sm:w-24 md:h-[104px] md:w-[104px] object-contain flex-shrink-0"
            />
            <p className="font-display font-medium text-3xl sm:text-4xl md:text-[44px] tracking-[-0.03em] leading-none text-on-surface mt-4">
              S Square Electronics
            </p>
            <div className="mt-5 flex items-center justify-center gap-2.5 mx-auto" aria-hidden="true">
              <span className="w-16 h-px bg-[#D8CBB6]" />
              <span className="w-1.5 h-1.5 bg-[#C6975F] rounded-[1px]" />
              <span className="w-16 h-px bg-[#D8CBB6]" />
            </div>
          </motion.div>

          {/* Unified Seamless Split: Left Editorial Copy + Right Free-Floating Angled Hardware */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-4 items-center flex-1">
            {/* Left 6 Columns: Kinetic Headline + Search & Primary CTA */}
            <div className="relative z-20 lg:col-span-6 flex flex-col justify-center gap-7 sm:gap-8">
              <h1 className="flex flex-col gap-1.5 sm:gap-2 overflow-x-clip">
                <motion.span
                  style={prefersReducedMotion ? undefined : { x: driftLine1 }}
                  className="block font-display font-medium text-[36px] leading-[40px] sm:text-[52px] sm:leading-[54px] xl:text-[58px] xl:leading-[60px] tracking-[-0.03em] text-on-surface will-change-transform"
                >
                  <WordReveal text="Precision KiCad" delayOffset={0.08} />
                </motion.span>
                <motion.span
                  style={prefersReducedMotion ? undefined : { x: driftLine2 }}
                  className="block sm:pl-8 lg:pl-10 font-display font-medium text-[36px] leading-[40px] sm:text-[52px] sm:leading-[54px] xl:text-[58px] xl:leading-[60px] tracking-[-0.03em] text-on-surface will-change-transform"
                >
                  <WordReveal text="Footprints & Symbols" delayOffset={0.2} />
                </motion.span>
                <motion.span
                  style={prefersReducedMotion ? undefined : { x: driftLine3 }}
                  className="block font-display font-medium text-[36px] leading-[40px] sm:text-[52px] sm:leading-[54px] xl:text-[58px] xl:leading-[60px] tracking-[-0.03em] text-on-surface will-change-transform"
                >
                  <WordReveal text="Built for Real Boards." delayOffset={0.32} />
                </motion.span>
              </h1>

              <motion.p
                initial={prefersReducedMotion ? undefined : { opacity: 0, y: 16 }}
                animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 0.44, ease: KINETIC_EASE }}
                className="font-body text-[15px] leading-[23px] text-[#5B5852] max-w-md text-pretty"
              >
                Production-checked schematic symbols, IPC-7351 footprints, and 3D STEP models crafted for KiCad 8 and 9.
              </motion.p>

              {/* Search + RollerText Primary CTA */}
              <motion.form
                onSubmit={handleSearch}
                initial={prefersReducedMotion ? undefined : { opacity: 0, y: 16 }}
                animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 0.54, ease: KINETIC_EASE }}
                className="flex flex-col sm:flex-row sm:items-end gap-4 w-full max-w-lg pt-2"
              >
                <label className="block flex-1">
                  <span className="sr-only">Search components</span>
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search ESP32, CD74HC4067, SOIC..."
                    className="w-full px-0 py-2.5 bg-transparent border-0 border-b border-[#CBBDA7] rounded-none font-body text-[14px] text-on-surface placeholder:text-[#6E6D68] focus:outline-none focus:border-accent focus:ring-0 transition-colors duration-100"
                  />
                </label>

                <button
                  type="submit"
                  className="group shrink-0 inline-flex items-center justify-center px-6 py-2.5 bg-primary text-on-primary rounded-sm font-label text-[14px] font-medium hover:opacity-90 transition-opacity duration-100"
                >
                  <RollerText>Browse library</RollerText>
                </button>
              </motion.form>
            </div>

            {/* Right 6 Columns: Unboxed Dramatic Overlapping Matte-Black & ENIG Gold Hardware */}
            <div
              className="relative lg:col-span-6 min-h-[340px] sm:min-h-[430px] lg:min-h-[490px] flex items-center justify-center select-none"
              style={{ perspective: '1100px' }}
            >
              {/* Soft warm contact shadow pooled below floating PCB */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-[12%] right-[6%] bottom-[12%] h-20 rounded-full blur-2xl opacity-40"
                style={{
                  background: 'radial-gradient(ellipse at center, rgba(64,46,24,0.34) 0%, rgba(198,151,95,0.08) 55%, transparent 100%)',
                }}
              />

              {/* Primary Layer: Large Angled Matte-Black + ENIG Immersion-Gold PCB */}
              <motion.div
                initial={prefersReducedMotion ? undefined : { opacity: 0, y: 28, scale: 0.96 }}
                animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.9, delay: 0.14, ease: KINETIC_EASE }}
                style={prefersReducedMotion ? undefined : { y: pcbParallaxY }}
                className="relative z-10 w-[94%] sm:w-[88%] lg:w-[106%] lg:-mr-10 will-change-transform"
              >
                <motion.div
                  animate={prefersReducedMotion ? undefined : { y: [0, -9, 0] }}
                  transition={{ duration: 6.4, repeat: Infinity, ease: 'easeInOut' }}
                  style={
                    prefersReducedMotion
                      ? undefined
                      : {
                          transform: `rotateX(${heroTilt.rx}deg) rotateY(${heroTilt.ry}deg) rotateZ(-2deg) translate3d(${heroTilt.tx}px, ${heroTilt.ty}px, 0)`,
                          transition: 'transform 220ms ease-out',
                        }
                  }
                >
                  <img
                    src="/hero/hero-pcb.png"
                    alt="Matte-black PCB with ENIG immersion-gold pads and fine differential traces"
                    className="w-full h-auto block object-contain pointer-events-none"
                    style={{
                      filter: 'drop-shadow(0 28px 34px rgba(34, 24, 12, 0.22))',
                    }}
                  />
                </motion.div>
              </motion.div>

              {/* Secondary Overlapping Foreground Layer: Matte-Black TQFP IC + Gold Header */}
              <motion.div
                initial={prefersReducedMotion ? undefined : { opacity: 0, y: 36, scale: 0.94 }}
                animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.95, delay: 0.28, ease: KINETIC_EASE }}
                style={prefersReducedMotion ? undefined : { y: icParallaxY }}
                className="absolute z-20 -bottom-2 sm:bottom-2 -left-2 sm:left-2 lg:-left-8 w-[44%] sm:w-[40%] lg:w-[46%] will-change-transform"
              >
                <motion.div
                  animate={prefersReducedMotion ? undefined : { y: [0, -12, 0] }}
                  transition={{ duration: 7.4, delay: 0.6, repeat: Infinity, ease: 'easeInOut' }}
                  style={
                    prefersReducedMotion
                      ? undefined
                      : {
                          transform: `rotateX(${heroTilt.rx * 1.25}deg) rotateY(${heroTilt.ry * 1.25}deg) rotateZ(2deg) translate3d(${heroTilt.tx * 1.6}px, ${heroTilt.ty * 1.4}px, 40px)`,
                          transition: 'transform 220ms ease-out',
                        }
                  }
                >
                  <img
                    src="/hero/hero-ic.png"
                    alt="Precision TQFP integrated circuit and gold-plated pin header"
                    className="w-full h-auto block object-contain pointer-events-none"
                    style={{
                      filter: 'drop-shadow(0 22px 26px rgba(34, 24, 12, 0.20))',
                    }}
                  />
                </motion.div>
              </motion.div>
            </div>
          </div>

          {/* Quiet bottom scroll cue (count-free) */}
          <div className="flex items-center justify-between pt-10 text-[13px] text-[#6E6D68]">
            <span>KiCad 8.0 / 9.0 ready</span>
            <a
              href="#directory"
              className="group font-label font-medium text-[#6E6D68] hover:text-on-surface transition-colors duration-100 whitespace-nowrap"
            >
              <RollerText>Scroll to explore ↓</RollerText>
            </a>
          </div>
        </div>
      </section>

      {/* Main Content — Featured Directory */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 sm:px-12 bg-surface">
        <section id="directory" className="py-20 sm:py-24 relative">
          <div className="flex items-center justify-between mb-6">
            <ClipMaskReveal>
              <h2 className="font-label text-[13px] font-medium text-on-surface-variant">
                Featured directory
              </h2>
            </ClipMaskReveal>
            <Link
              href="/components"
              className="group inline-flex items-center gap-2 font-label text-[13px] font-medium text-on-surface-variant hover:text-on-surface transition-colors duration-100"
            >
              <svg
                className="w-[15px] h-[15px] flex-shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
              >
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
                <rect x="14" y="14" width="7" height="7" />
              </svg>
              <RollerText>Library →</RollerText>
            </Link>
          </div>

          {loading ? (
            <div className="border-t border-b border-outline divide-y divide-outline">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="py-7 flex items-center justify-between">
                  <div className="h-7 w-60 bg-surface-container rounded-sm" />
                  <div className="h-4 w-36 bg-surface-container rounded-sm" />
                </div>
              ))}
            </div>
          ) : featuredParts.length > 0 ? (
            <div
              onPointerMove={handleDirPointerMove}
              onPointerLeave={() => setDirPointerVel(0)}
              className="border-t border-b border-outline divide-y divide-outline relative"
            >
              {featuredParts.map((comp, idx) => {
                const isActive = idx === activeDirIdx;
                const previewImg =
                  comp.component_image_url || comp.footprint_preview_url || comp.symbol_preview_url;

                return (
                  <Link
                    key={comp.id}
                    href={`/components/${comp.id}`}
                    onMouseEnter={() => setActiveDirIdx(idx)}
                    onFocus={() => setActiveDirIdx(idx)}
                    className={`dir-row relative flex items-center justify-between py-6 sm:py-7 gap-4 transition-colors duration-150 ${
                      isActive ? 'bg-surface-container-low' : 'hover:bg-surface-container-low'
                    }`}
                  >
                    <motion.div
                      animate={prefersReducedMotion ? undefined : { x: isActive ? 24 : 0 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                      className="flex items-baseline gap-6 sm:gap-8 min-w-0"
                    >
                      <span
                        className={`font-label text-[13px] font-medium tabular-nums flex-shrink-0 transition-colors duration-100 ${
                          isActive ? 'text-accent' : 'text-on-surface-variant'
                        }`}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="font-headline text-[24px] sm:text-[36px] font-medium leading-[30px] sm:leading-[38px] tracking-[-0.03em] text-on-surface truncate">
                        {comp.name}
                      </span>
                    </motion.div>

                    <span className="hidden sm:inline font-label text-[13px] font-medium text-on-surface-variant tabular-nums flex-shrink-0">
                      {formatPkgMeta(comp)}
                    </span>

                    {/* Floating -2deg Warm Stone Preview Card with Subtle Velocity Tilt */}
                    <AnimatePresence>
                      {isActive && previewImg && (
                        <motion.div
                          key={`preview-${comp.id}`}
                          initial={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.92, rotate: -2 }}
                          animate={
                            prefersReducedMotion
                              ? undefined
                              : { opacity: 1, scale: 1, rotate: -2 + dirPointerVel }
                          }
                          exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.94 }}
                          transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                          className="hidden lg:block absolute right-64 -top-12 z-20 w-48 h-48 bg-surface-container border border-outline rounded-sm p-4 pointer-events-none"
                        >
                          <div className="w-full h-full bg-surface-container flex items-center justify-center">
                            <img
                              src={previewImg}
                              alt={comp.name}
                              className="w-full h-full object-contain mix-blend-multiply contrast-[1.03] brightness-[1.02]"
                            />
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="border-t border-b border-outline py-12 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="font-body text-[14px] text-on-surface-variant">
                No components published yet. Connect your library or submit a component request.
              </p>
              <Link
                href="/request/component"
                className="group font-label text-[13px] font-medium text-on-surface hover:text-accent transition-colors duration-100"
              >
                <RollerText>Request a component →</RollerText>
              </Link>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
