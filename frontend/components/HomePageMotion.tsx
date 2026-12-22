'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  AnimatePresence,
  motion,
  useAnimationFrame,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
} from 'framer-motion';
import { supabase } from '@/lib/supabase';
import {
  COMPONENT_CATEGORIES,
  normalizeCategory,
  type ComponentPackageRecord,
  type ComponentRecord,
} from '@/lib/componentCategories';

function FloatingHeroFrame({
  src,
  alt,
  className,
  parallaxY,
  prefersReducedMotion,
}: {
  src: string;
  alt: string;
  className: string;
  parallaxY: any;
  prefersReducedMotion: boolean | null;
}) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -ny * 10, ry: nx * 10 });
  };

  const handleLeave = () => setTilt({ rx: 0, ry: 0 });

  return (
    <motion.div
      style={prefersReducedMotion ? undefined : { y: parallaxY }}
      initial={prefersReducedMotion ? undefined : { opacity: 0, y: 18 }}
      animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
      transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      <div
        onPointerMove={handleMove}
        onPointerLeave={handleLeave}
        className="w-full h-full bg-surface-container rounded-sm overflow-hidden p-4 transition-transform duration-200 ease-out"
        style={
          prefersReducedMotion
            ? undefined
            : {
                transform: `perspective(700px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
              }
        }
      >
        <img src={src} alt={alt} className="w-full h-full object-cover" />
      </div>
    </motion.div>
  );
}

function VelocityMarquee({ prefersReducedMotion }: { prefersReducedMotion: boolean | null }) {
  const baseX = useMotionValue(0);
  const { scrollY } = useScroll();
  const scrollVelocity = useVelocity(scrollY);
  const smoothVelocity = useSpring(scrollVelocity, { damping: 50, stiffness: 320 });
  const velocityFactor = useTransform(smoothVelocity, [-1500, 1500], [-3.5, 3.5], { clamp: true });

  useAnimationFrame((_t, delta) => {
    if (prefersReducedMotion) return;
    const moveBy = -(0.0022 + Math.abs(velocityFactor.get()) * 0.003) * delta;
    let next = baseX.get() + moveBy;
    if (next <= -33.3333) next += 33.3333;
    if (next > 0) next -= 33.3333;
    baseX.set(next);
  });

  const x = useTransform(baseX, (v) => `${v}%`);
  const phrase = 'KiCad 8+ Verified \u00A0—\u00A0 Schematic Symbols \u00A0—\u00A0 PCB Footprints \u00A0—\u00A0 3D STEP Models';

  return (
    <section
      aria-label="Library capabilities"
      className="w-full border-t border-b border-outline py-5 overflow-hidden bg-surface"
    >
      <motion.div
        style={prefersReducedMotion ? undefined : { x }}
        className="flex whitespace-nowrap gap-12 will-change-transform"
      >
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            aria-hidden={i > 0 ? true : undefined}
            className="font-headline text-[22px] sm:text-[24px] font-medium leading-[28px] tracking-[-0.02em] text-on-surface-variant"
          >
            {phrase}
          </span>
        ))}
      </motion.div>
    </section>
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
  const [loading, setLoading] = useState(true);

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const parallax1 = useTransform(scrollYProgress, [0, 1], [0, -56]);
  const parallax2 = useTransform(scrollYProgress, [0, 1], [0, -90]);
  const parallax3 = useTransform(scrollYProgress, [0, 1], [0, -38]);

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

  const featuredParts = useMemo(() => components.slice(0, 4), [components]);
  const recentAdditions = useMemo(() => components.slice(0, 6), [components]);

  const categorySummary = useMemo(() => {
    const counts: Record<string, number> = {};
    components.forEach((comp) => {
      const cat = normalizeCategory(comp.category);
      counts[cat] = (counts[cat] || 0) + 1;
    });
    const baseList = [
      'Microcontrollers',
      'Integrated Circuits (ICs)',
      'Transistors',
      'Diodes',
      'Displays',
      'Sensors',
    ];
    // Include any additional categories that actually have items
    COMPONENT_CATEGORIES.forEach((c) => {
      if ((counts[c] || 0) > 0 && !baseList.includes(c)) {
        baseList.push(c);
      }
    });
    return baseList.map((name) => ({
      name,
      displayLabel: name === 'Integrated Circuits (ICs)' ? 'Integrated Circuits' : name,
      count: counts[name] || 0,
    }));
  }, [components]);

  const formatPkgMeta = (comp: ComponentRecord) => {
    const cat = normalizeCategory(comp.category);
    const shortCat = cat === 'Integrated Circuits (ICs)' ? 'Integrated Circuits' : cat;
    const count = pkgCounts[String(comp.id)] || 0;
    return count > 0
      ? `${shortCat} · ${count} ${count === 1 ? 'package' : 'packages'}`
      : shortCat;
  };

  const totalCount = components.length;

  return (
    <div className="w-full">
      {/* Kinetic Editorial Hero (1:1 Stitch Layout) */}
      <section
        ref={heroRef}
        className="w-full max-w-[1440px] mx-auto px-6 sm:px-12 min-h-[calc(100vh-72px)] lg:min-h-[780px] flex flex-col justify-between pt-14 sm:pt-16 pb-12 relative"
      >
        <div className="relative py-6 sm:py-8">
          {/* 3 Floating Warm Stone Hardware Frames (swappable via public/hero/hero-1..3.png) */}
          <FloatingHeroFrame
            src="/hero/hero-1.png"
            alt="Precision PCB hardware reference 1"
            className="hidden lg:block absolute right-12 -top-2 w-52 h-52"
            parallaxY={parallax1}
            prefersReducedMotion={prefersReducedMotion}
          />
          <FloatingHeroFrame
            src="/hero/hero-2.png"
            alt="Precision PCB hardware reference 2"
            className="hidden lg:block absolute right-72 top-52 w-44 h-44"
            parallaxY={parallax2}
            prefersReducedMotion={prefersReducedMotion}
          />
          <FloatingHeroFrame
            src="/hero/hero-3.png"
            alt="Precision PCB hardware reference 3"
            className="hidden lg:block absolute right-16 top-72 w-40 h-40"
            parallaxY={parallax3}
            prefersReducedMotion={prefersReducedMotion}
          />

          {/* Staggered 3-Line Instrument Sans Headline */}
          <h1 className="relative z-10 flex flex-col gap-2 sm:gap-3 max-w-4xl">
            {[
              { text: 'Precision KiCad', indent: false },
              { text: 'Footprints & Symbols', indent: true },
              { text: 'Built for Real Boards.', indent: false },
            ].map((line, i) => (
              <span
                key={line.text}
                className={`block overflow-hidden pb-1 ${line.indent ? 'sm:pl-20 lg:pl-36' : ''}`}
              >
                <motion.span
                  initial={prefersReducedMotion ? undefined : { y: '108%' }}
                  animate={prefersReducedMotion ? undefined : { y: 0 }}
                  transition={{
                    duration: 0.65,
                    delay: i * 0.08,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="block font-display font-medium text-[32px] leading-[36px] sm:text-[48px] sm:leading-[52px] tracking-[-0.03em] text-on-surface"
                >
                  {line.text}
                </motion.span>
              </span>
            ))}
          </h1>

          <motion.p
            initial={prefersReducedMotion ? undefined : { opacity: 0, y: 12 }}
            animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="font-body text-[15px] leading-[22px] text-on-surface-variant max-w-md mt-8 sm:mt-10 text-pretty"
          >
            Production-checked schematic symbols, IPC-7351 footprints, and 3D STEP models crafted for KiCad 8 and 9.
          </motion.p>
        </div>

        {/* Hero Bottom Controls */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pt-12 sm:pt-16">
          <form onSubmit={handleSearch} className="flex items-end gap-5 w-full max-w-xl">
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
              className="shrink-0 inline-flex items-center justify-center px-5 py-2.5 bg-primary text-on-primary rounded-sm font-label text-[14px] font-medium hover:opacity-90 transition-opacity duration-100"
            >
              Browse library
            </button>
          </form>

          <a
            href="#directory"
            className="font-label text-[13px] font-medium text-on-surface-variant hover:text-on-surface transition-colors duration-100 whitespace-nowrap"
          >
            Scroll to explore ↓
          </a>
        </div>
      </section>

      {/* Full-Bleed Scroll-Velocity-Reactive Kinetic Marquee */}
      <VelocityMarquee prefersReducedMotion={prefersReducedMotion} />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 sm:px-12">
        {/* Interactive Featured Directory */}
        <section id="directory" className="pt-20 pb-24 relative">
          <div className="flex items-baseline justify-between mb-6">
            <h2 className="font-label text-[13px] font-medium text-on-surface-variant">
              Featured directory
            </h2>
            <Link
              href="/components"
              className="font-label text-[13px] font-medium text-on-surface-variant hover:text-on-surface transition-colors duration-100 tabular-nums"
            >
              {totalCount > 0 ? `View all ${totalCount} parts →` : 'View library →'}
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
            <div className="border-t border-b border-outline divide-y divide-outline relative">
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
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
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

                    {/* Floating -2deg Warm Stone Preview Card */}
                    <AnimatePresence>
                      {isActive && previewImg && (
                        <motion.div
                          key={`preview-${comp.id}`}
                          initial={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.94, rotate: -2 }}
                          animate={prefersReducedMotion ? undefined : { opacity: 1, scale: 1, rotate: -2 }}
                          exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.94 }}
                          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                          className="hidden lg:block absolute right-64 -top-12 z-20 w-48 h-48 bg-surface-container rounded-sm p-4 pointer-events-none"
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
                className="font-label text-[13px] font-medium text-on-surface hover:text-accent transition-colors duration-100"
              >
                Request a component →
              </Link>
            </div>
          )}
        </section>

        {/* Recent Additions 3-Column Gallery */}
        <section className="pt-4 pb-24">
          <div className="flex items-baseline justify-between mb-8">
            <h2 className="font-headline text-[24px] font-medium leading-[28px] tracking-[-0.02em] text-on-surface">
              Recent additions
            </h2>
            <Link
              href="/components"
              className="font-label text-[13px] font-medium text-on-surface-variant hover:text-on-surface transition-colors duration-100 tabular-nums"
            >
              {totalCount > 0 ? `View all ${totalCount} parts →` : 'View library →'}
            </Link>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="space-y-3">
                  <div className="aspect-square w-full bg-surface-container rounded-sm" />
                  <div className="h-4 w-36 bg-surface-container rounded-sm" />
                </div>
              ))}
            </div>
          ) : recentAdditions.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
              {recentAdditions.map((comp) => {
                const img =
                  comp.component_image_url || comp.symbol_preview_url || comp.footprint_preview_url;
                return (
                  <Link key={comp.id} href={`/components/${comp.id}`} className="group block">
                    <div className="aspect-square w-full bg-surface-container rounded-sm overflow-hidden mb-3 flex items-center justify-center p-10">
                      {img ? (
                        <img
                          src={img}
                          alt={comp.name}
                          className="w-full h-full object-contain mix-blend-multiply transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                        />
                      ) : (
                        <span className="text-[12px] text-on-surface-variant">No preview</span>
                      )}
                    </div>
                    <h3 className="font-title text-[15px] font-medium leading-[20px] tracking-[-0.01em] text-on-surface group-hover:text-accent transition-colors duration-100">
                      {comp.mpn || comp.name}
                    </h3>
                    <p className="font-label text-[12px] leading-[16px] text-on-surface-variant mt-0.5 tabular-nums">
                      {formatPkgMeta(comp)}
                    </p>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="py-12 border-t border-b border-outline text-[14px] text-on-surface-variant">
              Components will appear here once published from the catalog.
            </div>
          )}
        </section>

        {/* Archival Category Index List */}
        <section className="pb-24">
          <h2 className="font-label text-[13px] font-medium text-on-surface-variant mb-4">
            Category index
          </h2>
          <div className="border-t border-b border-outline divide-y divide-outline">
            {categorySummary.map((cat) => (
              <Link
                key={cat.name}
                href={`/components?category=${encodeURIComponent(cat.name)}`}
                className="flex items-center justify-between py-5 group"
              >
                <span className="font-headline text-[22px] sm:text-[24px] font-medium leading-[28px] tracking-[-0.02em] text-on-surface group-hover:text-accent transition-colors duration-100">
                  {cat.displayLabel}
                </span>
                <span className="flex items-center gap-6 font-label text-[13px] font-medium text-on-surface-variant tabular-nums">
                  <span>{String(cat.count).padStart(2, '0')}</span>
                  <span className="group-hover:text-on-surface transition-colors duration-100">→</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
