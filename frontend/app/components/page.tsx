'use client';
import { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ClipMaskReveal,
  FloatingPreviewCard,
  InteractiveComponentCard,
  RollerText,
} from '@/components/KineticMotion';
import { supabase } from '@/lib/supabase';
import {
  COMPONENT_CATEGORIES,
  normalizeCategory,
  normalizeMountingType,
  normalizeSpecs,
  type ComponentPackageRecord,
  type ComponentRecord,
} from '@/lib/componentCategories';

type PinRangeFilter = 'All' | '2-8' | '9-20' | '21-40' | '40+';
type SortOption = 'newest' | 'downloads' | 'name' | 'pins';
type ViewMode = 'grid' | 'table';

const COMMON_PACKAGE_TOKENS = [
  'DIP', 'SOIC', 'SOP', 'SSOP', 'TSSOP', 'VSOP', 'MSOP',
  'QFN', 'DFN', 'QFP', 'LQFP', 'TQFP', 'BGA',
  'SOT-23', 'SOT-223', 'TO-220', 'TO-92', '0402', '0603', '0805', '1206',
];

function formatCategoryLabel(cat: string): string {
  return cat === 'Integrated Circuits (ICs)' ? 'Integrated Circuits' : cat;
}

function CatalogContent() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams?.get('q') || searchParams?.get('search') || '';
  const initialCategory = searchParams?.get('category') || 'All';

  const [allComponents, setAllComponents] = useState<ComponentRecord[]>([]);
  const [packagesByComp, setPackagesByComp] = useState<Record<string, ComponentPackageRecord[]>>({});
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [selectedMounting, setSelectedMounting] = useState<string>('All');
  const [selectedPackage, setSelectedPackage] = useState<string>('All');
  const [pinRange, setPinRange] = useState<PinRangeFilter>('All');
  const [onlyDatasheet, setOnlyDatasheet] = useState(false);
  const [only3D, setOnly3D] = useState(false);
  const [onlyMultiPkg, setOnlyMultiPkg] = useState(false);
  const [onlyVerified, setOnlyVerified] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  const [compareIds, setCompareIds] = useState<Array<string | number>>([]);
  const [compareModalOpen, setCompareModalOpen] = useState(false);
  const [hoveredRow, setHoveredRow] = useState<{ imageUrl: string; label: string } | null>(null);
  const [pointerPos, setPointerPos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const q = searchParams?.get('q') ?? searchParams?.get('search');
    if (q !== null && q !== undefined) setSearch(q);
    const cat = searchParams?.get('category');
    if (cat) {
      const matchedCat = COMPONENT_CATEGORIES.find(
        (c) => c.toLowerCase() === cat.toLowerCase() || formatCategoryLabel(c).toLowerCase() === cat.toLowerCase()
      );
      setSelectedCategory(matchedCat || 'All');
    }
  }, [searchParams]);

  useEffect(() => {
    fetchCatalogData();
  }, []);

  const fetchCatalogData = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('components')
        .select('*')
        .order('id', { ascending: false });

      if (error) console.error('Supabase fetch error:', error);
      setAllComponents((data || []) as ComponentRecord[]);

      try {
        const { data: pkgData, error: pkgError } = await supabase
          .from('component_packages')
          .select('*')
          .order('id', { ascending: true });

        if (!pkgError && pkgData) {
          const map: Record<string, ComponentPackageRecord[]> = {};
          (pkgData as ComponentPackageRecord[]).forEach((row) => {
            const key = String(row.component_id);
            if (!map[key]) map[key] = [];
            map[key].push(row);
          });
          setPackagesByComp(map);
        }
      } catch (pkgErr) {
        console.warn('component_packages fetch note:', pkgErr);
      }
    } catch (err) {
      console.error('Fetch exception:', err);
    } finally {
      setLoading(false);
    }
  };

  const availablePackages = useMemo(() => {
    const pkgSet = new Set<string>();
    Object.values(packagesByComp).forEach((list) => {
      list.forEach((p) => {
        if (p.package_name?.trim()) pkgSet.add(p.package_name.trim());
      });
    });
    allComponents.forEach((comp) => {
      (comp.tags || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .forEach((t) => {
          const upper = t.toUpperCase();
          if (COMMON_PACKAGE_TOKENS.some((token) => upper === token || upper.startsWith(`${token}-`))) {
            pkgSet.add(t);
          }
        });
    });
    return Array.from(pkgSet).sort((a, b) => a.localeCompare(b));
  }, [packagesByComp, allComponents]);

  const getComponentMeta = (comp: ComponentRecord) => {
    const pkgs = packagesByComp[String(comp.id)] || [];
    const hasSymbol = Boolean(comp.symbol_file_url || pkgs.some((p) => p.symbol_file_url));
    const hasFootprint = Boolean(comp.footprint_file_url || pkgs.some((p) => p.footprint_file_url));
    const has3D = Boolean(comp.step_file_url || pkgs.some((p) => p.step_file_url));
    const hasDatasheet = Boolean(comp.datasheet_url?.trim());
    const isVerified = comp.is_verified !== false;
    const downloads = Number(comp.download_count || 0);
    const mounting = normalizeMountingType(comp.mounting_type);
    const category = normalizeCategory(comp.category);
    const mpn = (comp.mpn || comp.name || '').trim();
    const manufacturer = (comp.manufacturer || '').trim();
    const pinValues: number[] = [];
    if (typeof comp.pin_count === 'number' && comp.pin_count > 0) pinValues.push(comp.pin_count);
    pkgs.forEach((p) => {
      if (typeof p.pin_count === 'number' && p.pin_count > 0) pinValues.push(p.pin_count);
    });
    const displayPinCount =
      comp.pin_count && comp.pin_count > 0 ? comp.pin_count : pinValues.length > 0 ? pinValues[0] : null;

    return {
      pkgs, hasSymbol, hasFootprint, has3D, hasDatasheet, isVerified,
      downloads, mounting, category, mpn, manufacturer, pinValues, displayPinCount,
    };
  };

  const components = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = allComponents.filter((comp) => {
      const meta = getComponentMeta(comp);
      if (selectedCategory !== 'All' && meta.category !== selectedCategory) return false;
      if (selectedMounting !== 'All') {
        const pkgMountings = meta.pkgs.map((p) => (p.mounting_type || '').toUpperCase());
        const target = selectedMounting.toUpperCase();
        const matchesParent =
          meta.mounting.toUpperCase() === target ||
          (meta.mounting === 'SMD & THT' && (target === 'SMD' || target === 'THT'));
        if (!matchesParent && !pkgMountings.includes(target)) return false;
      }
      if (selectedPackage !== 'All') {
        const pkgLower = selectedPackage.toLowerCase();
        const hasPkgMatch = meta.pkgs.some((p) => (p.package_name || '').toLowerCase() === pkgLower);
        const hasTagMatch = (comp.tags || '').split(',').some((t) => t.trim().toLowerCase() === pkgLower);
        if (!hasPkgMatch && !hasTagMatch) return false;
      }
      if (pinRange !== 'All') {
        if (meta.pinValues.length === 0) return false;
        const ok = meta.pinValues.some((pins) => {
          if (pinRange === '2-8') return pins >= 2 && pins <= 8;
          if (pinRange === '9-20') return pins >= 9 && pins <= 20;
          if (pinRange === '21-40') return pins >= 21 && pins <= 40;
          if (pinRange === '40+') return pins > 40;
          return true;
        });
        if (!ok) return false;
      }
      if (onlyDatasheet && !meta.hasDatasheet) return false;
      if (only3D && !meta.has3D) return false;
      if (onlyMultiPkg && meta.pkgs.length < 2) return false;
      if (onlyVerified && !meta.isVerified) return false;
      if (q) {
        const pkgNames = meta.pkgs.map((p) => p.package_name).join(' ').toLowerCase();
        const haystack = [
          comp.name, meta.mpn, meta.manufacturer, meta.category,
          meta.mounting, comp.tags, comp.description, pkgNames,
        ].filter(Boolean).join(' ').toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'downloads') return Number(b.download_count || 0) - Number(a.download_count || 0);
      if (sortBy === 'name') return (a.name || '').localeCompare(b.name || '');
      if (sortBy === 'pins') {
        const pa = getComponentMeta(a).displayPinCount ?? Number.MAX_SAFE_INTEGER;
        const pb = getComponentMeta(b).displayPinCount ?? Number.MAX_SAFE_INTEGER;
        return pa - pb;
      }
      return Number(b.id) - Number(a.id);
    });
  }, [
    allComponents, packagesByComp, search, selectedCategory, selectedMounting,
    selectedPackage, pinRange, onlyDatasheet, only3D, onlyMultiPkg, onlyVerified, sortBy,
  ]);

  const activeFilterCount =
    (search.trim() ? 1 : 0) +
    (selectedCategory !== 'All' ? 1 : 0) +
    (selectedMounting !== 'All' ? 1 : 0) +
    (selectedPackage !== 'All' ? 1 : 0) +
    (pinRange !== 'All' ? 1 : 0) +
    (onlyDatasheet ? 1 : 0) +
    (only3D ? 1 : 0) +
    (onlyMultiPkg ? 1 : 0) +
    (onlyVerified ? 1 : 0);

  const clearAllFilters = () => {
    setSearch('');
    setSelectedCategory('All');
    setSelectedMounting('All');
    setSelectedPackage('All');
    setPinRange('All');
    setOnlyDatasheet(false);
    setOnly3D(false);
    setOnlyMultiPkg(false);
    setOnlyVerified(false);
    setSortBy('newest');
  };

  const toggleCompare = (id: string | number) => {
    setCompareIds((prev) => {
      if (prev.some((item) => String(item) === String(id))) {
        return prev.filter((item) => String(item) !== String(id));
      }
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const comparedComponents = useMemo(
    () =>
      compareIds
        .map((id) => allComponents.find((c) => String(c.id) === String(id)))
        .filter(Boolean) as ComponentRecord[],
    [compareIds, allComponents]
  );

  const compareSpecKeys = useMemo(() => {
    const keys = new Set<string>();
    comparedComponents.forEach((comp) => {
      Object.keys(normalizeSpecs(comp.specs)).forEach((k) => keys.add(k));
    });
    return Array.from(keys);
  }, [comparedComponents]);

  return (
    <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 sm:px-12 pt-14 pb-28">
      {/* Open Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-10">
        <div className="flex items-baseline gap-4">
          <ClipMaskReveal immediate>
            <h1 className="font-headline text-[32px] sm:text-[36px] font-medium leading-[38px] tracking-[-0.03em] text-on-surface">
              Library
            </h1>
          </ClipMaskReveal>
          {!loading && (
            <span className="font-label text-[13px] font-medium text-on-surface-variant tabular-nums">
              {components.length} {components.length === 1 ? 'component' : 'components'}
            </span>
          )}
        </div>

        <div className="w-full md:w-80">
          <label className="block w-full">
            <span className="sr-only">Filter library</span>
            <input
              type="search"
              placeholder="Filter by MPN, package, or manufacturer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full px-0 py-2 bg-transparent border-0 border-b border-outline rounded-none font-body text-[14px] text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-accent focus:ring-0 transition-colors duration-100"
            />
          </label>
        </div>
      </div>

      {/* Whisper-Quiet Filter System */}
      <div className="border-t border-outline">
        {/* Row 1: Category Tabs with Framer Motion layoutId Sliding Underline */}
        <div role="tablist" aria-label="Component categories" className="flex items-center gap-7 border-b border-outline overflow-x-auto no-scrollbar">
          {(['All', ...COMPONENT_CATEGORIES] as const).map((category) => {
            const isActive = selectedCategory === category;
            return (
              <button
                key={category}
                role="tab"
                aria-selected={isActive}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={`relative py-3.5 font-label text-[13px] font-medium whitespace-nowrap transition-colors duration-100 ${
                  isActive ? 'text-on-surface' : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span>{formatCategoryLabel(category)}</span>
                {isActive && (
                  <motion.span
                    layoutId="catalog-category-underline"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute bottom-[-1px] left-0 right-0 h-[2px] bg-on-surface"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Row 2: Slim Utility Bar */}
        <div className="min-h-[48px] py-2 flex flex-wrap items-center justify-between gap-4 border-b border-outline">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <select
              value={selectedMounting}
              onChange={(e) => setSelectedMounting(e.target.value)}
              aria-label="Mounting type"
              className="bg-transparent border-0 py-0 pr-5 font-label text-[12px] font-medium text-on-surface hover:text-accent focus:ring-0 focus:outline-none cursor-pointer"
            >
              <option value="All">Mounting: All</option>
              <option value="SMD">Mounting: SMD</option>
              <option value="THT">Mounting: THT</option>
              <option value="Module">Mounting: Module</option>
            </select>

            <select
              value={selectedPackage}
              onChange={(e) => setSelectedPackage(e.target.value)}
              aria-label="Package"
              className="bg-transparent border-0 py-0 pr-5 font-label text-[12px] font-medium text-on-surface hover:text-accent focus:ring-0 focus:outline-none cursor-pointer max-w-[170px]"
            >
              <option value="All">Package: All</option>
              {availablePackages.map((pkg) => (
                <option key={pkg} value={pkg}>{pkg}</option>
              ))}
            </select>

            <select
              value={pinRange}
              onChange={(e) => setPinRange(e.target.value as PinRangeFilter)}
              aria-label="Pin count"
              className="bg-transparent border-0 py-0 pr-5 font-label text-[12px] font-medium text-on-surface hover:text-accent focus:ring-0 focus:outline-none cursor-pointer"
            >
              <option value="All">Pins: Any</option>
              <option value="2-8">Pins: 2–8</option>
              <option value="9-20">Pins: 9–20</option>
              <option value="21-40">Pins: 21–40</option>
              <option value="40+">Pins: 40+</option>
            </select>

            <span className="hidden sm:inline h-3.5 w-px bg-outline" aria-hidden="true" />

            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyDatasheet}
                onChange={(e) => setOnlyDatasheet(e.target.checked)}
                className="w-3.5 h-3.5 rounded-sm border-outline-variant text-primary focus:ring-accent focus:ring-offset-0"
              />
              <span className="font-label text-[12px] text-on-surface-variant">Datasheet</span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={only3D}
                onChange={(e) => setOnly3D(e.target.checked)}
                className="w-3.5 h-3.5 rounded-sm border-outline-variant text-primary focus:ring-accent focus:ring-offset-0"
              />
              <span className="font-label text-[12px] text-on-surface-variant">3D Model</span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyVerified}
                onChange={(e) => setOnlyVerified(e.target.checked)}
                className="w-3.5 h-3.5 rounded-sm border-outline-variant text-primary focus:ring-accent focus:ring-offset-0"
              />
              <span className="font-label text-[12px] text-on-surface-variant">Verified</span>
            </label>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="font-label text-[12px] text-accent hover:text-on-surface transition-colors duration-100"
              >
                Clear filters
              </button>
            )}
          </div>

          <div className="flex items-center gap-6">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Sort"
              className="bg-transparent border-0 py-0 pr-5 font-label text-[12px] font-medium text-on-surface hover:text-accent focus:ring-0 focus:outline-none cursor-pointer"
            >
              <option value="newest">Sort: Newest</option>
              <option value="downloads">Sort: Downloads</option>
              <option value="name">Sort: Name</option>
              <option value="pins">Sort: Pins</option>
            </select>

            <span className="font-label text-[12px] text-on-surface-variant whitespace-nowrap">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={viewMode === 'grid' ? 'text-on-surface underline underline-offset-4' : 'hover:text-on-surface'}
              >
                Grid
              </button>
              <span className="mx-1">/</span>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={viewMode === 'table' ? 'text-on-surface underline underline-offset-4' : 'hover:text-on-surface'}
              >
                Table
              </button>
            </span>
          </div>
        </div>
      </div>

      {/* Results */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-12 pt-10">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div key={i} className="space-y-3">
              <div className="aspect-square bg-surface-container rounded-sm" />
              <div className="h-4 w-32 bg-surface-container rounded-sm" />
            </div>
          ))}
        </div>
      ) : components.length === 0 ? (
        <div className="py-24 border-b border-outline flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="font-body text-[14px] text-on-surface-variant">
            No components match the current filters.
          </p>
          <div className="flex items-center gap-6 text-[13px] font-medium">
            {activeFilterCount > 0 && (
              <button type="button" onClick={clearAllFilters} className="text-on-surface-variant hover:text-on-surface underline underline-offset-4">
                Clear all filters
              </button>
            )}
            <Link href="/request/component" className="text-on-surface hover:text-accent transition-colors duration-100">
              Request component →
            </Link>
          </div>
        </div>
      ) : viewMode === 'grid' ? (
        /* Spacious 4-Column Warm Stone Product Grid with 3D Pop-Out Cards & Smooth Layout Reflow */
        <motion.div
          layout
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-12 pt-10"
        >
          {components.map((comp, idx) => {
            const meta = getComponentMeta(comp);
            const displayImage = comp.component_image_url || comp.symbol_preview_url || comp.footprint_preview_url;
            const isCompared = compareIds.some((id) => String(id) === String(comp.id));
            const subMeta = [
              meta.manufacturer || formatCategoryLabel(meta.category),
              meta.mounting !== 'Unspecified' ? meta.mounting : null,
              meta.pkgs.length > 0 ? `${meta.pkgs.length} ${meta.pkgs.length === 1 ? 'package' : 'packages'}` : null,
            ].filter(Boolean).join(' · ');

            const assetString = [
              meta.hasSymbol ? 'Symbol' : null,
              meta.hasFootprint ? 'Footprint' : null,
              meta.has3D ? '3D' : null,
              meta.hasDatasheet ? 'PDF' : null,
            ].filter(Boolean).join(' · ');

            return (
              <InteractiveComponentCard
                key={comp.id}
                href={`/components/${comp.id}`}
                imageUrl={displayImage}
                alt={comp.name}
                delay={(idx % 4) * 0.04}
                enableLayout
              >
                <Link
                  href={`/components/${comp.id}`}
                  className="font-title text-[15px] font-medium leading-[20px] tracking-[-0.01em] text-on-surface group-hover:text-accent transition-colors duration-100 truncate"
                >
                  {meta.mpn || comp.name}
                </Link>
                <p className="font-label text-[12px] text-on-surface-variant mt-0.5 truncate tabular-nums">
                  {subMeta}
                </p>

                <div className="flex items-center justify-between pt-3 mt-3 border-t border-outline gap-2">
                  <span className="font-label text-[12px] text-on-surface-variant truncate">
                    {assetString || 'CAD asset'}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleCompare(comp.id)}
                    className={`font-label text-[12px] flex-shrink-0 transition-colors duration-100 ${
                      isCompared ? 'text-accent hover:text-on-surface' : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <RollerText>{isCompared ? 'Selected' : 'Compare'}</RollerText>
                  </button>
                </div>
              </InteractiveComponentCard>
            );
          })}
        </motion.div>
      ) : (
        /* Hairline Table View with Cursor-Follow Floating Preview Card */
        <div
          className="overflow-x-auto pt-4"
          onPointerMove={(e) => {
            if (e.pointerType !== 'touch') {
              setPointerPos({ x: e.clientX, y: e.clientY });
            }
          }}
          onPointerLeave={() => setHoveredRow(null)}
        >
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-outline font-label text-[12px] text-on-surface-variant">
                <th className="py-3 pr-4 font-normal">Component</th>
                <th className="py-3 px-4 font-normal">Category</th>
                <th className="py-3 px-4 font-normal">Mounting</th>
                <th className="py-3 px-4 font-normal">Pins</th>
                <th className="py-3 px-4 font-normal">Packages</th>
                <th className="py-3 px-4 font-normal">Assets</th>
                <th className="py-3 px-4 text-right font-normal">Downloads</th>
                <th className="py-3 pl-4 text-right font-normal">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline text-[14px]">
              {components.map((comp) => {
                const meta = getComponentMeta(comp);
                const thumb = comp.component_image_url || comp.symbol_preview_url || comp.footprint_preview_url;
                const isCompared = compareIds.some((id) => String(id) === String(comp.id));
                const assets = [
                  meta.hasSymbol ? 'Sym' : null,
                  meta.hasFootprint ? 'FP' : null,
                  meta.has3D ? '3D' : null,
                  meta.hasDatasheet ? 'PDF' : null,
                ].filter(Boolean).join(' · ');

                return (
                  <tr
                    key={comp.id}
                    onPointerEnter={() => {
                      if (thumb) {
                        setHoveredRow({ imageUrl: thumb, label: meta.mpn || comp.name });
                      } else {
                        setHoveredRow(null);
                      }
                    }}
                    className="hover:bg-surface-container-low transition-colors duration-100"
                  >
                    <td className="py-3.5 pr-4">
                      <div className="flex items-center gap-3.5 min-w-[200px]">
                        <div className="w-11 h-11 bg-[#F3F2EE] rounded-sm flex items-center justify-center p-1.5 flex-shrink-0 overflow-hidden">
                          {thumb ? (
                            <img src={thumb} alt={comp.name} className="w-full h-full object-contain mix-blend-multiply contrast-[1.03] brightness-[1.02]" />
                          ) : (
                            <span className="text-[10px] text-on-surface-variant">—</span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <Link href={`/components/${comp.id}`} className="font-label text-[13px] font-medium text-on-surface hover:text-accent transition-colors block truncate">
                            {meta.mpn || comp.name}
                          </Link>
                          {meta.manufacturer && (
                            <span className="text-[12px] text-on-surface-variant block truncate">{meta.manufacturer}</span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-on-surface-variant whitespace-nowrap">{formatCategoryLabel(meta.category)}</td>
                    <td className="py-3.5 px-4 text-on-surface-variant whitespace-nowrap">{meta.mounting}</td>
                    <td className="py-3.5 px-4 text-on-surface tabular-nums">{meta.displayPinCount ?? '—'}</td>
                    <td className="py-3.5 px-4 text-on-surface-variant max-w-[200px] truncate">
                      {meta.pkgs.length > 0 ? meta.pkgs.map((p) => p.package_name).join(', ') : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-on-surface-variant text-[13px] whitespace-nowrap">{assets || '—'}</td>
                    <td className="py-3.5 px-4 text-right text-on-surface tabular-nums">{meta.downloads}</td>
                    <td className="py-3.5 pl-4 text-right whitespace-nowrap space-x-4 text-[12px]">
                      <button
                        type="button"
                        onClick={() => toggleCompare(comp.id)}
                        className={`transition-colors duration-100 ${isCompared ? 'text-accent' : 'text-on-surface-variant hover:text-on-surface'}`}
                      >
                        {isCompared ? 'Selected' : 'Compare'}
                      </button>
                      <Link href={`/components/${comp.id}`} className="text-on-surface hover:text-accent transition-colors duration-100">
                        View →
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <FloatingPreviewCard
            imageUrl={hoveredRow?.imageUrl}
            label={hoveredRow?.label}
            position={pointerPos}
            visible={Boolean(hoveredRow)}
          />
        </div>
      )}

      {/* Slim Floating Bottom Compare Bar */}
      {comparedComponents.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 w-[92vw] max-w-2xl bg-primary text-on-primary rounded-md px-5 py-3 flex items-center justify-between gap-6">
          <span className="font-label text-[13px] font-medium tabular-nums truncate">
            {comparedComponents.length} {comparedComponents.length === 1 ? 'component' : 'components'} selected — {comparedComponents.map((c) => c.mpn || c.name).join(', ')}
          </span>
          <div className="flex items-center gap-5 shrink-0">
            <button
              type="button"
              onClick={() => setCompareModalOpen(true)}
              className="font-label text-[13px] font-medium text-on-primary hover:opacity-80 transition-opacity whitespace-nowrap"
            >
              Compare side by side →
            </button>
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="font-label text-[12px] text-outline-variant hover:text-on-primary transition-colors"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Flat Comparison Modal */}
      {compareModalOpen && comparedComponents.length > 0 && (
        <div
          className="fixed inset-0 z-50 bg-primary/80 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setCompareModalOpen(false)}
        >
          <div
            className="bg-surface border border-outline rounded-sm max-w-5xl w-full p-6 sm:p-10 my-8 max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-outline pb-4 mb-6">
              <h3 className="font-headline text-[24px] font-medium tracking-[-0.02em] text-on-surface tabular-nums">
                Compare ({comparedComponents.length})
              </h3>
              <button
                type="button"
                onClick={() => setCompareModalOpen(false)}
                className="font-label text-[13px] text-on-surface-variant hover:text-on-surface"
              >
                Close
              </button>
            </div>

            <div className="overflow-auto flex-1">
              <table className="w-full border-collapse text-[14px] min-w-[600px]">
                <thead>
                  <tr className="border-b border-outline">
                    <th className="text-left py-3 pr-4 w-40 text-[12px] font-normal text-on-surface-variant align-bottom">Attribute</th>
                    {comparedComponents.map((comp) => {
                      const img = comp.component_image_url || comp.symbol_preview_url || comp.footprint_preview_url;
                      return (
                        <th key={comp.id} className="p-3 text-left align-top">
                          <div className="space-y-3">
                            <div className="h-28 bg-[#F3F2EE] rounded-sm flex items-center justify-center p-4 overflow-hidden">
                              {img ? (
                                <img src={img} alt={comp.name} className="max-h-full max-w-full object-contain mix-blend-multiply contrast-[1.03] brightness-[1.02]" />
                              ) : (
                                <span className="text-[12px] text-on-surface-variant">No preview</span>
                              )}
                            </div>
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="font-medium text-on-surface">{comp.mpn || comp.name}</span>
                              <button type="button" onClick={() => toggleCompare(comp.id)} className="text-on-surface-variant hover:text-accent">×</button>
                            </div>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline">
                  {[
                    { label: 'Manufacturer', render: (c: ComponentRecord) => c.manufacturer || '—' },
                    { label: 'Category', render: (c: ComponentRecord) => formatCategoryLabel(normalizeCategory(c.category)) },
                    { label: 'Mounting', render: (c: ComponentRecord) => normalizeMountingType(c.mounting_type) },
                    { label: 'Pin count', render: (c: ComponentRecord) => <span className="tabular-nums">{getComponentMeta(c).displayPinCount ?? '—'}</span> },
                    {
                      label: 'Packages',
                      render: (c: ComponentRecord) => {
                        const pkgs = getComponentMeta(c).pkgs;
                        return pkgs.length > 0 ? pkgs.map((p) => p.package_name).join(', ') : '—';
                      },
                    },
                    {
                      label: 'Assets',
                      render: (c: ComponentRecord) => {
                        const m = getComponentMeta(c);
                        return [m.hasSymbol ? 'Symbol' : null, m.hasFootprint ? 'Footprint' : null, m.has3D ? '3D STEP' : null, m.hasDatasheet ? 'Datasheet' : null].filter(Boolean).join(', ') || '—';
                      },
                    },
                    { label: 'Downloads', render: (c: ComponentRecord) => <span className="tabular-nums">{c.download_count || 0}</span> },
                    ...compareSpecKeys.map((specKey) => ({
                      label: specKey,
                      render: (c: ComponentRecord) => normalizeSpecs(c.specs)[specKey] || '—',
                    })),
                  ].map((row) => (
                    <tr key={row.label}>
                      <td className="py-3 pr-4 text-on-surface-variant">{row.label}</td>
                      {comparedComponents.map((comp) => (
                        <td key={comp.id} className="p-3 text-on-surface">{row.render(comp)}</td>
                      ))}
                    </tr>
                  ))}
                  <tr>
                    <td className="py-4 pr-4 text-on-surface-variant">Details</td>
                    {comparedComponents.map((comp) => (
                      <td key={comp.id} className="p-3">
                        <Link href={`/components/${comp.id}`} className="font-medium text-on-surface hover:text-accent underline underline-offset-4">
                          Open →
                        </Link>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default function ComponentsCatalogPage() {
  return (
    <Suspense fallback={<div className="max-w-[1440px] mx-auto px-6 sm:px-12 py-20 text-[13px] text-on-surface-variant">Loading library...</div>}>
      <CatalogContent />
    </Suspense>
  );
}
