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

function EnclosedShowcaseBay({
  src,
  alt,
  tag,
  label,
  className,
  parallaxY,
  floatDuration,
  floatDelay,
  prefersReducedMotion,
}: {
  src: string;
  alt: string;
  tag: string;
  label: string;
  className: string;
  parallaxY: any;
  floatDuration: number;
  floatDelay: number;
  prefersReducedMotion: boolean | null;
}) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -ny * 7, ry: nx * 7 });
  };

  const handleLeave = () => setTilt({ rx: 0, ry: 0 });

  return (
    <motion.div
      initial={prefersReducedMotion ? undefined : { opacity: 0, y: 20 }}
      animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
      transition={{ duration: 0.72, delay: floatDelay * 0.25, ease: KINETIC_EASE }}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={`group relative flex flex-col justify-between bg-surface-container border border-outline hover:border-on-surface rounded-[2px] overflow-hidden transition-colors duration-200 ${className}`}
      style={
        prefersReducedMotion
          ? undefined
          : {
              transform: `perspective(800px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
              transition: 'transform 180ms ease-out, border-color 180ms ease-out',
            }
      }
    >
      {/* Top quiet engraved index bar */}
      <div className="relative z-10 flex items-center justify-between px-4 pt-3.5 text-[11px] font-medium text-on-surface-variant">
        <span className="tabular-nums">{tag}</span>
        <span className="text-on-surface/70 group-hover:text-accent transition-colors duration-150">
          {label}
        </span>
      </div>

      {/* Hardware cutout stage with scroll parallax + subtle ambient float */}
      <motion.div
        style={prefersReducedMotion ? undefined : { y: parallaxY }}
        className="relative flex-1 flex items-center justify-center p-5 sm:p-7"
      >
        <motion.img
          src={src}
          alt={alt}
          animate={
            prefersReducedMotion
              ? undefined
              : {
                  y: [0, -6, 0],
                }
          }
          transition={{
            duration: floatDuration,
            delay: floatDelay,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
          className="w-full h-full max-h-[250px] object-contain mix-blend-multiply transition-transform duration-500 ease-out group-hover:scale-[1.04]"
        />
      </motion.div>
    </motion.div>
  );
}

export default function HomePageMotion() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const heroRef = useRef<HTMLElement>(null);

  const [query, setQuery] = useState('');
  const [components, setComponents] = useState<ComponentRecord[]>([]);
  const [pkgCounts, setPkgCounts] = useState<Record<string, number>>({});
  const [activeDirIdx, setActiveDirIdx] = useState<number>(0);
  const [dirPointerVel, setDirPointerVel] = useState<number>(0);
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

  const bay1Parallax = useTransform(smoothProgress, [0, 1], [0, -22]);
  const bay2Parallax = useTransform(smoothProgress, [0, 1], [0, -14]);
  const bay3Parallax = useTransform(smoothProgress, [0, 1], [0, -28]);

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
      {/* Hero Section */}
      <section
        ref={heroRef}
        className="w-full max-w-[1440px] mx-auto px-6 sm:px-12 pt-10 sm:pt-14 pb-16 sm:pb-20 border-b border-outline flex flex-col justify-between overflow-x-clip"
      >
        {/* Truly Centered Large Emblem + Instrument Sans Stacked Brand Lockup */}
        <motion.div
          initial={prefersReducedMotion ? undefined : { opacity: 0, y: 14 }}
          animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
          transition={{ duration: 0.72, ease: KINETIC_EASE }}
          className="flex flex-col items-center justify-center text-center w-full mx-auto pb-12 sm:pb-14"
        >
          {/* Precision-cropped square microchip emblem from public/logo.png (no duplicate PNG text) */}
          <div className="relative h-24 w-24 sm:h-28 sm:w-28 md:h-32 md:w-32 overflow-hidden flex-shrink-0">
            <img
              src="/logo.png"
              alt="S Square Electronics emblem"
              className="absolute max-w-none select-none pointer-events-none"
              style={{
                width: '343%',
                height: 'auto',
                left: '50%',
                top: '50%',
                transform: 'translate(-49.91%, -38.37%)',
              }}
            />
          </div>

          <p className="font-display font-medium text-3xl sm:text-4xl md:text-[46px] tracking-[-0.03em] leading-none text-on-surface mt-3">
            S Square Electronics
          </p>

          <div className="mt-5 flex items-center justify-center gap-2.5 mx-auto" aria-hidden="true">
            <span className="w-16 h-px bg-outline" />
            <span className="w-1.5 h-1.5 bg-accent rounded-[1px]" />
            <span className="w-16 h-px bg-outline" />
          </div>
        </motion.div>

        {/* Balanced 12-Column Split with Crisp Enclosed JLCPCB-Style Showcase */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left 6 Columns: Kinetic Typography + Search & Primary CTA */}
          <div className="lg:col-span-6 flex flex-col justify-center gap-8">
            <h1 className="flex flex-col gap-1.5 sm:gap-2.5 overflow-x-clip">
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
              className="font-body text-[15px] leading-[23px] text-on-surface-variant max-w-md text-pretty"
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
                  className="w-full px-0 py-2.5 bg-transparent border-0 border-b border-outline rounded-none font-body text-[14px] text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-accent focus:ring-0 transition-colors duration-100"
                />
              </label>

              <button
                type="submit"
                className="group shrink-0 inline-flex items-center justify-center px-5 py-2.5 bg-primary text-on-primary rounded-sm font-label text-[14px] font-medium hover:opacity-90 transition-opacity duration-100"
              >
                <RollerText>Browse library</RollerText>
              </button>
            </motion.form>
          </div>

          {/* Right 6 Columns: Crisp Enclosed JLCPCB-Style Bento Hardware Showcase */}
          <div className="lg:col-span-6">
            <div className="relative border border-outline bg-surface-container-low p-3 md:p-4 rounded-[3px]">
              {/* Crisp Architectural Corner Framing Ticks */}
              <span aria-hidden="true" className="pointer-events-none absolute -top-px -left-px w-3 h-3 border-t-2 border-l-2 border-on-surface" />
              <span aria-hidden="true" className="pointer-events-none absolute -top-px -right-px w-3 h-3 border-t-2 border-r-2 border-on-surface" />
              <span aria-hidden="true" className="pointer-events-none absolute -bottom-px -left-px w-3 h-3 border-b-2 border-l-2 border-on-surface" />
              <span aria-hidden="true" className="pointer-events-none absolute -bottom-px -right-px w-3 h-3 border-b-2 border-r-2 border-on-surface" />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                <EnclosedShowcaseBay
                  src="/hero/hero-1.png"
                  alt="ESP32-C3 Super Mini microcontroller module"
                  tag="01 / MCU"
                  label="Dev Modules"
                  className="sm:col-span-2 min-h-[260px] lg:min-h-[300px]"
                  parallaxY={bay1Parallax}
                  floatDuration={6.2}
                  floatDelay={0}
                  prefersReducedMotion={prefersReducedMotion}
                />
                <EnclosedShowcaseBay
                  src="/hero/hero-2.png"
                  alt="SSOP-24 surface mount IC package"
                  tag="02 / IC"
                  label="Multi-Package"
                  className="min-h-[180px] lg:min-h-[205px]"
                  parallaxY={bay2Parallax}
                  floatDuration={7.1}
                  floatDelay={0.6}
                  prefersReducedMotion={prefersReducedMotion}
                />
                <EnclosedShowcaseBay
                  src="/hero/hero-3.png"
                  alt="Copper PCB footprint land pattern"
                  tag="03 / PCB"
                  label="Verified CAD"
                  className="min-h-[180px] lg:min-h-[205px]"
                  parallaxY={bay3Parallax}
                  floatDuration={6.7}
                  floatDelay={1.2}
                  prefersReducedMotion={prefersReducedMotion}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Quiet bottom scroll cue (count-free) */}
        <div className="flex items-center justify-between pt-10 text-[13px] text-on-surface-variant">
          <span>KiCad 8.0 / 9.0 ready</span>
          <a
            href="#directory"
            className="group font-label font-medium text-on-surface-variant hover:text-on-surface transition-colors duration-100 whitespace-nowrap"
          >
            <RollerText>Scroll to explore ↓</RollerText>
          </a>
        </div>
      </section>

      {/* Main Content — Featured Directory */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 sm:px-12">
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
                          <img
                            src={previewImg}
                            alt={comp.name}
                            className="w-full h-full object-contain mix-blend-multiply"
                          />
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
