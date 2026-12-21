'use client';
import { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { motion, type Variants } from 'framer-motion';
import {
  COMPONENT_CATEGORIES,
  getMountingBadgeClass,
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
  'DIP',
  'SOIC',
  'SOP',
  'SSOP',
  'TSSOP',
  'VSOP',
  'MSOP',
  'QFN',
  'DFN',
  'QFP',
  'LQFP',
  'TQFP',
  'BGA',
  'SOT-23',
  'SOT-223',
  'TO-220',
  'TO-92',
  '0402',
  '0603',
  '0805',
  '1206',
];

function CatalogContent() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams?.get('search') || '';
  const initialCategory = searchParams?.get('category') || 'All';

  const [allComponents, setAllComponents] = useState<ComponentRecord[]>([]);
  const [packagesByComp, setPackagesByComp] = useState<Record<string, ComponentPackageRecord[]>>({});
  const [loading, setLoading] = useState(true);

  // Filters & View State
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
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Side-by-Side Compare (max 3)
  const [compareIds, setCompareIds] = useState<Array<string | number>>([]);
  const [compareModalOpen, setCompareModalOpen] = useState(false);

  useEffect(() => {
    const q = searchParams?.get('search');
    if (q !== null && q !== undefined) {
      setSearch(q);
    }
    const cat = searchParams?.get('category');
    if (cat) {
      const matchedCat = COMPONENT_CATEGORIES.find(
        (c) => c.toLowerCase() === cat.toLowerCase()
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

      if (error) {
        console.error('Supabase fetch error:', error);
      }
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

  // Derive available package names dynamically from component_packages + common tag tokens
  const availablePackages = useMemo(() => {
    const pkgSet = new Set<string>();
    Object.values(packagesByComp).forEach((list) => {
      list.forEach((p) => {
        if (p.package_name?.trim()) pkgSet.add(p.package_name.trim());
      });
    });
    allComponents.forEach((comp) => {
      const tagTokens = (comp.tags || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      tagTokens.forEach((t) => {
        const upper = t.toUpperCase();
        if (
          COMMON_PACKAGE_TOKENS.some(
            (token) => upper === token || upper.startsWith(`${token}-`)
          )
        ) {
          pkgSet.add(t);
        }
      });
    });
    return Array.from(pkgSet).sort((a, b) => a.localeCompare(b));
  }, [packagesByComp, allComponents]);

  // Helper to get effective assets & metadata per component
  const getComponentMeta = (comp: ComponentRecord) => {
    const pkgs = packagesByComp[String(comp.id)] || [];
    const hasSymbol = Boolean(comp.symbol_file_url || pkgs.some((p) => p.symbol_file_url));
    const hasFootprint = Boolean(
      comp.footprint_file_url || pkgs.some((p) => p.footprint_file_url)
    );
    const has3D = Boolean(comp.step_file_url || pkgs.some((p) => p.step_file_url));
    const hasDatasheet = Boolean(comp.datasheet_url?.trim());
    const isVerified = comp.is_verified !== false;
    const downloads = Number(comp.download_count || 0);
    const mounting = normalizeMountingType(comp.mounting_type);
    const category = normalizeCategory(comp.category);
    const mpn = (comp.mpn || comp.name || '').trim();
    const manufacturer = (comp.manufacturer || '').trim();
    const pinValues: number[] = [];
    if (typeof comp.pin_count === 'number' && comp.pin_count > 0) {
      pinValues.push(comp.pin_count);
    }
    pkgs.forEach((p) => {
      if (typeof p.pin_count === 'number' && p.pin_count > 0) {
        pinValues.push(p.pin_count);
      }
    });
    const displayPinCount =
      comp.pin_count && comp.pin_count > 0
        ? comp.pin_count
        : pinValues.length > 0
        ? pinValues[0]
        : null;

    return {
      pkgs,
      hasSymbol,
      hasFootprint,
      has3D,
      hasDatasheet,
      isVerified,
      downloads,
      mounting,
      category,
      mpn,
      manufacturer,
      pinValues,
      displayPinCount,
    };
  };

  // Category counts across entire catalog
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: allComponents.length };
    COMPONENT_CATEGORIES.forEach((cat) => {
      counts[cat] = 0;
    });
    allComponents.forEach((comp) => {
      const cat = normalizeCategory(comp.category);
      counts[cat] = (counts[cat] || 0) + 1;
    });
    return counts;
  }, [allComponents]);

  // Apply all filters & sorting
  const components = useMemo(() => {
    const q = search.trim().toLowerCase();

    const filtered = allComponents.filter((comp) => {
      const meta = getComponentMeta(comp);

      // Category filter
      if (selectedCategory !== 'All' && meta.category !== selectedCategory) {
        return false;
      }

      // Mounting filter
      if (selectedMounting !== 'All') {
        const pkgMountings = meta.pkgs.map((p) => (p.mounting_type || '').toUpperCase());
        const target = selectedMounting.toUpperCase();
        const matchesParent =
          meta.mounting.toUpperCase() === target ||
          (meta.mounting === 'SMD & THT' && (target === 'SMD' || target === 'THT'));
        const matchesPkg = pkgMountings.includes(target);
        if (!matchesParent && !matchesPkg) return false;
      }

      // Package / Footprint filter
      if (selectedPackage !== 'All') {
        const pkgLower = selectedPackage.toLowerCase();
        const hasPkgMatch = meta.pkgs.some(
          (p) => (p.package_name || '').toLowerCase() === pkgLower
        );
        const hasTagMatch = (comp.tags || '')
          .split(',')
          .some((t) => t.trim().toLowerCase() === pkgLower);
        if (!hasPkgMatch && !hasTagMatch) return false;
      }

      // Pin count range filter
      if (pinRange !== 'All') {
        if (meta.pinValues.length === 0) return false;
        const matchesRange = meta.pinValues.some((pins) => {
          if (pinRange === '2-8') return pins >= 2 && pins <= 8;
          if (pinRange === '9-20') return pins >= 9 && pins <= 20;
          if (pinRange === '21-40') return pins >= 21 && pins <= 40;
          if (pinRange === '40+') return pins > 40;
          return true;
        });
        if (!matchesRange) return false;
      }

      // Quick asset toggles
      if (onlyDatasheet && !meta.hasDatasheet) return false;
      if (only3D && !meta.has3D) return false;
      if (onlyMultiPkg && meta.pkgs.length < 2) return false;
      if (onlyVerified && !meta.isVerified) return false;

      // Full-text search
      if (q) {
        const pkgNames = meta.pkgs.map((p) => p.package_name).join(' ').toLowerCase();
        const haystack = [
          comp.name,
          meta.mpn,
          meta.manufacturer,
          meta.category,
          meta.mounting,
          comp.tags,
          comp.description,
          pkgNames,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    // Sorting
    return [...filtered].sort((a, b) => {
      if (sortBy === 'downloads') {
        return Number(b.download_count || 0) - Number(a.download_count || 0);
      }
      if (sortBy === 'name') {
        return (a.name || '').localeCompare(b.name || '');
      }
      if (sortBy === 'pins') {
        const pa = getComponentMeta(a).displayPinCount ?? Number.MAX_SAFE_INTEGER;
        const pb = getComponentMeta(b).displayPinCount ?? Number.MAX_SAFE_INTEGER;
        return pa - pb;
      }
      // newest (highest ID first)
      return Number(b.id) - Number(a.id);
    });
  }, [
    allComponents,
    packagesByComp,
    search,
    selectedCategory,
    selectedMounting,
    selectedPackage,
    pinRange,
    onlyDatasheet,
    only3D,
    onlyMultiPkg,
    onlyVerified,
    sortBy,
  ]);

  // Active filter chips list
  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; clear: () => void }> = [];
    if (search.trim()) {
      chips.push({ key: 'search', label: `Search: "${search.trim()}"`, clear: () => setSearch('') });
    }
    if (selectedCategory !== 'All') {
      chips.push({
        key: 'category',
        label: `Category: ${selectedCategory}`,
        clear: () => setSelectedCategory('All'),
      });
    }
    if (selectedMounting !== 'All') {
      chips.push({
        key: 'mounting',
        label: `Mounting: ${selectedMounting}`,
        clear: () => setSelectedMounting('All'),
      });
    }
    if (selectedPackage !== 'All') {
      chips.push({
        key: 'package',
        label: `Package: ${selectedPackage}`,
        clear: () => setSelectedPackage('All'),
      });
    }
    if (pinRange !== 'All') {
      chips.push({
        key: 'pins',
        label: `Pins: ${pinRange}`,
        clear: () => setPinRange('All'),
      });
    }
    if (onlyDatasheet) {
      chips.push({
        key: 'pdf',
        label: 'Has Datasheet',
        clear: () => setOnlyDatasheet(false),
      });
    }
    if (only3D) {
      chips.push({ key: '3d', label: 'Has 3D Model', clear: () => setOnly3D(false) });
    }
    if (onlyMultiPkg) {
      chips.push({
        key: 'multi',
        label: 'Multi-Package',
        clear: () => setOnlyMultiPkg(false),
      });
    }
    if (onlyVerified) {
      chips.push({
        key: 'verified',
        label: 'KiCad Verified',
        clear: () => setOnlyVerified(false),
      });
    }
    return chips;
  }, [
    search,
    selectedCategory,
    selectedMounting,
    selectedPackage,
    pinRange,
    onlyDatasheet,
    only3D,
    onlyMultiPkg,
    onlyVerified,
  ]);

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

  // Compare toggle (max 3 components)
  const toggleCompare = (id: string | number) => {
    setCompareIds((prev) => {
      const exists = prev.some((item) => String(item) === String(id));
      if (exists) return prev.filter((item) => String(item) !== String(id));
      if (prev.length >= 3) {
        return [...prev.slice(1), id];
      }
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

  const gridVariants: Variants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { staggerChildren: 0.04 },
    },
  };

  const cardVariants: Variants = {
    hidden: { opacity: 0, y: 16 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.35, ease: 'easeOut' },
    },
  };

  return (
    <div className="space-y-6 relative z-10 pb-16">
      {/* Header and Search Bar */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
        className="text-center space-y-5 py-10 px-4 bg-white/85 border border-slate-200/80 backdrop-blur-md rounded-3xl shadow-xl shadow-slate-200/40 relative overflow-hidden"
      >
        <div className="absolute inset-0 bg-gradient-to-br from-blue-50/60 to-emerald-50/60 opacity-60"></div>
        <div className="relative z-10 max-w-3xl mx-auto">
          <span className="inline-block text-xs uppercase font-extrabold tracking-widest text-blue-600 bg-blue-50 border border-blue-100 rounded-full px-4 py-1.5 mb-3">
            Hardware EDA Library
          </span>
          <h1 className="text-4xl sm:text-5xl font-black tracking-tight text-slate-900 leading-tight">
            PCB Components Catalog
          </h1>
          <p className="text-slate-600 text-sm sm:text-base max-w-2xl mx-auto mt-2.5 font-medium leading-relaxed">
            Search, filter, compare, and download verified KiCad symbols (
            <code className="text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded font-mono text-xs sm:text-sm">.kicad_sym</code>
            ), footprints (
            <code className="text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-mono text-xs sm:text-sm">.kicad_mod</code>
            ), and 3D models.
          </p>

          <div className="max-w-2xl mx-auto mt-6 relative group">
            <div className="absolute -inset-0.5 bg-gradient-to-r from-blue-500 to-emerald-500 rounded-2xl blur opacity-20 group-hover:opacity-35 transition duration-300"></div>
            <div className="relative flex items-center bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
              <span className="pl-4 sm:pl-5 text-slate-400 text-base">🔍</span>
              <input
                type="text"
                placeholder="Search MPN, part name, manufacturer, package (SOIC, SSOP, DIP), or specs..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-transparent py-3.5 px-3 sm:px-4 text-slate-900 placeholder-slate-400 focus:outline-none font-medium text-sm sm:text-base"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="pr-4 text-slate-400 hover:text-slate-700 text-xs font-bold"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>
      </motion.div>

      {/* Parametric Filter Bar */}
      <div className="bg-white/90 border border-slate-200/80 backdrop-blur-md rounded-2xl p-4 shadow-sm space-y-4">
        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {(['All', ...COMPONENT_CATEGORIES] as const).map((category) => {
            const isActive = selectedCategory === category;
            const count = categoryCounts[category] || 0;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-600/20'
                    : 'bg-slate-50 text-slate-600 border-slate-200/80 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200'
                }`}
              >
                <span>{category}</span>
                <span
                  className={`text-[10px] font-black px-1.5 py-0.5 rounded-full leading-none ${
                    isActive ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-600'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Mobile Toggle for Advanced Filters */}
        <div className="flex sm:hidden items-center justify-between pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((o) => !o)}
            className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-3 py-1.5 rounded-lg"
          >
            {mobileFiltersOpen ? 'Hide Parametric Filters ▲' : 'Show Parametric Filters ▼'}
          </button>
          <span className="text-xs font-bold text-slate-500">
            {activeFilterChips.length > 0 ? `${activeFilterChips.length} active` : 'All parts'}
          </span>
        </div>

        {/* Secondary Parametric Filters Row */}
        <div
          className={`${
            mobileFiltersOpen ? 'flex' : 'hidden'
          } sm:flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-3 border-t border-slate-100`}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Mounting Type Filter */}
            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/80">
              {(['All', 'SMD', 'THT', 'Module'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSelectedMounting(m)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    selectedMounting === m
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m === 'All' ? 'All Mount' : m}
                </button>
              ))}
            </div>

            {/* Package / Footprint Dropdown */}
            <select
              value={selectedPackage}
              onChange={(e) => setSelectedPackage(e.target.value)}
              aria-label="Filter by package or footprint"
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="All">All Packages ({availablePackages.length})</option>
              {availablePackages.map((pkg) => (
                <option key={pkg} value={pkg}>
                  {pkg}
                </option>
              ))}
            </select>

            {/* Pin Count Dropdown */}
            <select
              value={pinRange}
              onChange={(e) => setPinRange(e.target.value as PinRangeFilter)}
              aria-label="Filter by pin count"
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="All">Any Pin Count</option>
              <option value="2-8">2–8 pins</option>
              <option value="9-20">9–20 pins</option>
              <option value="21-40">21–40 pins</option>
              <option value="40+">40+ pins</option>
            </select>
          </div>

          {/* Quick Asset Toggles */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: 'Has Datasheet', active: onlyDatasheet, toggle: () => setOnlyDatasheet((v) => !v) },
              { label: 'Has 3D Model', active: only3D, toggle: () => setOnly3D((v) => !v) },
              { label: 'Multi-Package', active: onlyMultiPkg, toggle: () => setOnlyMultiPkg((v) => !v) },
              { label: 'KiCad Verified', active: onlyVerified, toggle: () => setOnlyVerified((v) => !v) },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.toggle}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all border whitespace-nowrap ${
                  item.active
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300 hover:text-emerald-700'
                }`}
              >
                {item.active ? `✓ ${item.label}` : item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Active Filter Chips */}
        {activeFilterChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
            <span className="text-[11px] font-bold text-slate-400 mr-1">Active:</span>
            {activeFilterChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.clear}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold hover:bg-blue-100 transition-colors"
              >
                <span>{chip.label}</span>
                <span aria-hidden="true">&times;</span>
              </button>
            ))}
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-[11px] font-black text-red-600 hover:text-red-700 underline ml-2"
            >
              Clear All Filters
            </button>
          </div>
        )}
      </div>

      {/* Results Counter, Sort & Grid/Table View Switcher */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 px-1">
        <div className="flex items-center gap-3 flex-wrap">
          <h2 className="text-lg sm:text-xl font-black text-slate-900">
            {selectedCategory === 'All' ? 'Components' : selectedCategory}
          </h2>
          {!loading && (
            <span className="text-xs font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full border border-slate-200 font-mono">
              Showing {components.length} of {allComponents.length} components
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Sort Dropdown */}
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="Sort components"
            className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 shadow-sm focus:ring-2 focus:ring-blue-500 outline-none"
          >
            <option value="newest">Sort: Newest</option>
            <option value="downloads">Sort: Most Downloaded</option>
            <option value="name">Sort: Name (A–Z)</option>
            <option value="pins">Sort: Pin Count (Low–High)</option>
          </select>

          {/* Grid ↔ Table Switcher */}
          <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === 'grid'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Table
            </button>
          </div>

          <Link
            href="/request/component"
            className="text-xs sm:text-sm font-bold text-blue-600 hover:text-blue-800 transition-colors whitespace-nowrap"
          >
            Request part &rarr;
          </Link>
        </div>
      </div>

      {/* Loading State */}
      {loading ? (
        <div className="text-center py-24 text-slate-400 font-bold text-lg flex flex-col items-center gap-3">
          <div className="w-9 h-9 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
          <span>Loading catalog...</span>
        </div>
      ) : components.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          className="text-center bg-white border border-slate-200 rounded-3xl py-16 px-4 shadow-sm"
        >
          <span className="text-4xl block mb-3">🔍</span>
          <h3 className="text-lg font-bold text-slate-800 mb-1">No components match these filters</h3>
          <p className="text-slate-500 text-sm max-w-md mx-auto mb-6">
            Try clearing one or more parametric filters, or request this part so our engineering team can build and verify it for KiCad.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {activeFilterChips.length > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-sm transition-colors border border-slate-200"
              >
                Clear All Filters
              </button>
            )}
            <Link
              href="/request/component"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-lg shadow-blue-600/20 text-sm transition-all"
            >
              Request This Component &rarr;
            </Link>
          </div>
        </motion.div>
      ) : viewMode === 'grid' ? (
        /* GRID VIEW */
        <motion.div
          key={`grid_${selectedCategory}_${selectedMounting}_${selectedPackage}_${pinRange}_${sortBy}_${search}`}
          variants={gridVariants}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6"
        >
          {components.map((comp) => {
            const meta = getComponentMeta(comp);
            const displayImage =
              comp.component_image_url || comp.symbol_preview_url || comp.footprint_preview_url;
            const isCompared = compareIds.some((id) => String(id) === String(comp.id));

            return (
              <motion.div
                key={comp.id}
                variants={cardVariants}
                className="h-full"
              >
                <div
                  className={`bg-white border rounded-3xl overflow-hidden transition-all duration-200 shadow-sm hover:shadow-xl hover:shadow-blue-900/10 flex flex-col h-full ${
                    isCompared ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-200/80'
                  }`}
                >
                  {/* Preview Well */}
                  <Link
                    href={`/components/${comp.id}`}
                    className="h-48 bg-slate-50 relative flex items-center justify-center border-b border-slate-100 p-5 overflow-hidden group"
                  >
                    {displayImage ? (
                      <img
                        src={displayImage}
                        alt={comp.name}
                        className="w-full h-full object-contain mix-blend-multiply group-hover:scale-105 transition-transform duration-300 ease-out"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-300 font-semibold text-sm">
                        No Preview Available
                      </div>
                    )}

                    {/* Top Left Badges */}
                    <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                      {meta.pkgs.length > 0 && (
                        <span className="text-[10px] font-black uppercase tracking-wider bg-blue-50/95 backdrop-blur-sm text-blue-700 border border-blue-200/80 px-2 py-0.5 rounded-full shadow-sm">
                          {meta.pkgs.length} {meta.pkgs.length === 1 ? 'Package' : 'Packages'}
                        </span>
                      )}
                      {meta.mounting !== 'Unspecified' && (
                        <span
                          className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border shadow-sm backdrop-blur-sm ${getMountingBadgeClass(
                            meta.mounting
                          )}`}
                        >
                          {meta.mounting}
                        </span>
                      )}
                    </div>

                    {/* Top Right Verified Badge */}
                    <span className="absolute top-3 right-3 text-[10px] font-black uppercase tracking-wider bg-white/95 backdrop-blur-sm text-slate-700 border border-slate-200 px-2 py-0.5 rounded-full shadow-sm">
                      {meta.isVerified ? '✓ KiCad' : 'KiCad'}
                    </span>
                  </Link>

                  {/* Body */}
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <Link href={`/components/${comp.id}`} className="min-w-0 group">
                          <h3 className="font-mono text-base sm:text-lg font-black text-slate-900 tracking-tight truncate group-hover:text-blue-600 transition-colors">
                            {meta.mpn || comp.name}
                          </h3>
                          {comp.name && meta.mpn && meta.mpn.toLowerCase() !== comp.name.toLowerCase() && (
                            <p className="text-xs font-semibold text-slate-600 truncate">
                              {comp.name}
                            </p>
                          )}
                        </Link>
                        {meta.displayPinCount && (
                          <span className="text-[11px] font-mono font-bold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md flex-shrink-0">
                            {meta.displayPinCount}P
                          </span>
                        )}
                      </div>

                      <div className="flex items-center flex-wrap gap-1.5 mt-2">
                        {meta.manufacturer && (
                          <span className="text-[11px] font-bold text-slate-500">
                            {meta.manufacturer}
                          </span>
                        )}
                        {meta.manufacturer && <span className="text-slate-300">•</span>}
                        <span className="text-[11px] font-bold text-slate-600 bg-slate-100 border border-slate-200/70 px-2 py-0.5 rounded-md">
                          {meta.category}
                        </span>
                      </div>

                      <p className="text-slate-500 text-xs sm:text-sm line-clamp-2 leading-relaxed mt-2.5 font-normal">
                        {comp.description ||
                          'Verified KiCad symbol and footprint available for free download.'}
                      </p>
                    </div>

                    {/* Assets + Downloads + Compare Row */}
                    <div className="space-y-3 pt-3 border-t border-slate-100">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1">
                          {meta.hasSymbol && (
                            <span className="text-[10px] font-mono font-black bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded border border-blue-100">
                              Sym
                            </span>
                          )}
                          {meta.hasFootprint && (
                            <span className="text-[10px] font-mono font-black bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded border border-emerald-100">
                              FP
                            </span>
                          )}
                          {meta.has3D && (
                            <span className="text-[10px] font-mono font-black bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded border border-indigo-100">
                              3D
                            </span>
                          )}
                          {meta.hasDatasheet && (
                            <span className="text-[10px] font-mono font-black bg-amber-50 text-amber-800 px-1.5 py-0.5 rounded border border-amber-100">
                              PDF
                            </span>
                          )}
                        </div>

                        <span className="text-[11px] font-mono font-bold text-slate-400">
                          {meta.downloads} DL
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleCompare(comp.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all ${
                            isCompared
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-blue-300 hover:text-blue-700'
                          }`}
                        >
                          {isCompared ? '✓ Comparing' : '+ Compare'}
                        </button>

                        <Link
                          href={`/components/${comp.id}`}
                          className="text-xs font-bold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1"
                        >
                          <span>Inspect</span>
                          <span>&rarr;</span>
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      ) : (
        /* PARAMETRIC TABLE VIEW (LCSC Style) */
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase font-black tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Part / MPN</th>
                  <th className="py-3.5 px-3">Category</th>
                  <th className="py-3.5 px-3">Mounting</th>
                  <th className="py-3.5 px-3">Pins</th>
                  <th className="py-3.5 px-3">Packages</th>
                  <th className="py-3.5 px-3">Assets</th>
                  <th className="py-3.5 px-3 text-right">Downloads</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {components.map((comp) => {
                  const meta = getComponentMeta(comp);
                  const thumb =
                    comp.component_image_url ||
                    comp.symbol_preview_url ||
                    comp.footprint_preview_url;
                  const isCompared = compareIds.some((id) => String(id) === String(comp.id));

                  return (
                    <tr
                      key={comp.id}
                      className={`hover:bg-blue-50/40 transition-colors ${
                        isCompared ? 'bg-blue-50/60' : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          <div className="w-10 h-10 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center p-1 flex-shrink-0 overflow-hidden">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={comp.name}
                                className="w-full h-full object-contain mix-blend-multiply"
                              />
                            ) : (
                              <span className="text-[10px] text-slate-400">CAD</span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <Link
                              href={`/components/${comp.id}`}
                              className="font-mono font-black text-sm text-slate-900 hover:text-blue-600 transition-colors block truncate"
                            >
                              {meta.mpn || comp.name}
                            </Link>
                            <div className="text-[11px] text-slate-500 truncate">
                              {meta.manufacturer || comp.name}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-block bg-slate-100 text-slate-700 border border-slate-200/70 px-2 py-0.5 rounded-md font-bold whitespace-nowrap">
                          {meta.category}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md border font-bold whitespace-nowrap ${getMountingBadgeClass(
                            meta.mounting
                          )}`}
                        >
                          {meta.mounting}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono font-bold text-slate-700">
                        {meta.displayPinCount ?? '—'}
                      </td>
                      <td className="py-3 px-3">
                        {meta.pkgs.length > 0 ? (
                          <div className="flex flex-wrap gap-1 max-w-[180px]">
                            {meta.pkgs.slice(0, 3).map((p) => (
                              <span
                                key={p.id}
                                className="font-mono text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-100 px-1.5 py-0.5 rounded"
                              >
                                {p.package_name}
                              </span>
                            ))}
                            {meta.pkgs.length > 3 && (
                              <span className="text-[10px] font-bold text-slate-500">
                                +{meta.pkgs.length - 3}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">Standard</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap gap-1">
                          {meta.hasSymbol && (
                            <span className="text-[10px] font-mono font-black bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded border border-blue-100">
                              Sym
                            </span>
                          )}
                          {meta.hasFootprint && (
                            <span className="text-[10px] font-mono font-black bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded border border-emerald-100">
                              FP
                            </span>
                          )}
                          {meta.has3D && (
                            <span className="text-[10px] font-mono font-black bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded border border-indigo-100">
                              3D
                            </span>
                          )}
                          {meta.hasDatasheet && (
                            <span className="text-[10px] font-mono font-black bg-amber-50 text-amber-800 px-1.5 py-0.5 rounded border border-amber-100">
                              PDF
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-600">
                        {meta.downloads}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            href={`/components/${comp.id}`}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold transition-colors"
                          >
                            View
                          </Link>
                          <button
                            type="button"
                            onClick={() => toggleCompare(comp.id)}
                            className={`px-2.5 py-1.5 rounded-lg font-bold border transition-colors ${
                              isCompared
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300 hover:text-blue-700'
                            }`}
                          >
                            {isCompared ? '✓' : 'Compare'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Floating Bottom Compare Bar */}
      {comparedComponents.length > 0 && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 w-[94vw] max-w-2xl bg-slate-900 text-white rounded-2xl px-4 py-3 shadow-2xl border border-slate-700 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto min-w-0">
            <span className="text-[11px] font-black uppercase tracking-wider text-blue-300 whitespace-nowrap">
              Compare ({comparedComponents.length}/3):
            </span>
            {comparedComponents.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => toggleCompare(c.id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono font-bold whitespace-nowrap"
              >
                <span>{c.mpn || c.name}</span>
                <span className="text-slate-400">&times;</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="text-xs font-bold text-slate-400 hover:text-white px-2 py-1"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setCompareModalOpen(true)}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-black text-xs rounded-xl transition-colors whitespace-nowrap"
            >
              Compare Now &rarr;
            </button>
          </div>
        </div>
      )}

      {/* Side-by-Side Comparison Modal */}
      {compareModalOpen && comparedComponents.length > 0 && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setCompareModalOpen(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-5xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 my-8 max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-5">
              <div>
                <h3 className="text-xl sm:text-2xl font-black text-slate-900">
                  Component Comparison ({comparedComponents.length})
                </h3>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  Side-by-side specifications, packages, and CAD assets
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompareModalOpen(false)}
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold flex items-center justify-center text-lg"
                aria-label="Close comparison"
              >
                &times;
              </button>
            </div>

            <div className="overflow-auto flex-1">
              <table className="w-full border-collapse text-xs sm:text-sm min-w-[600px]">
                <thead>
                  <tr>
                    <th className="text-left p-3 w-40 bg-slate-50 border border-slate-200 text-xs font-black uppercase text-slate-500">
                      Attribute
                    </th>
                    {comparedComponents.map((comp) => {
                      const img =
                        comp.component_image_url ||
                        comp.symbol_preview_url ||
                        comp.footprint_preview_url;
                      return (
                        <th
                          key={comp.id}
                          className="p-3 border border-slate-200 bg-white align-top text-left"
                        >
                          <div className="flex flex-col gap-2">
                            <div className="h-24 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-center p-2">
                              {img ? (
                                <img
                                  src={img}
                                  alt={comp.name}
                                  className="max-h-full max-w-full object-contain mix-blend-multiply"
                                />
                              ) : (
                                <span className="text-xs text-slate-300">No Preview</span>
                              )}
                            </div>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-mono font-black text-slate-900">
                                  {comp.mpn || comp.name}
                                </p>
                                <p className="text-[11px] font-semibold text-slate-500">
                                  {comp.manufacturer || comp.name}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => toggleCompare(comp.id)}
                                className="text-slate-400 hover:text-red-500 text-sm font-bold"
                                title="Remove from compare"
                              >
                                &times;
                              </button>
                            </div>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {[
                    {
                      label: 'MPN',
                      render: (c: ComponentRecord) => (
                        <span className="font-mono font-bold text-slate-900">
                          {c.mpn || c.name}
                        </span>
                      ),
                    },
                    {
                      label: 'Manufacturer',
                      render: (c: ComponentRecord) => c.manufacturer || '—',
                    },
                    {
                      label: 'Category',
                      render: (c: ComponentRecord) => normalizeCategory(c.category),
                    },
                    {
                      label: 'Mounting',
                      render: (c: ComponentRecord) => (
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-xs font-bold ${getMountingBadgeClass(
                            c.mounting_type
                          )}`}
                        >
                          {normalizeMountingType(c.mounting_type)}
                        </span>
                      ),
                    },
                    {
                      label: 'Pin Count',
                      render: (c: ComponentRecord) =>
                        getComponentMeta(c).displayPinCount ?? '—',
                    },
                    {
                      label: 'Packages',
                      render: (c: ComponentRecord) => {
                        const pkgs = getComponentMeta(c).pkgs;
                        return pkgs.length > 0
                          ? pkgs.map((p) => p.package_name).join(', ')
                          : 'Standard';
                      },
                    },
                    {
                      label: 'CAD Assets',
                      render: (c: ComponentRecord) => {
                        const m = getComponentMeta(c);
                        return [
                          m.hasSymbol ? 'Symbol' : null,
                          m.hasFootprint ? 'Footprint' : null,
                          m.has3D ? '3D STEP' : null,
                          m.hasDatasheet ? 'Datasheet' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || '—';
                      },
                    },
                    {
                      label: 'Downloads',
                      render: (c: ComponentRecord) => (
                        <span className="font-mono font-bold">{c.download_count || 0}</span>
                      ),
                    },
                    ...compareSpecKeys.map((specKey) => ({
                      label: specKey,
                      render: (c: ComponentRecord) => normalizeSpecs(c.specs)[specKey] || '—',
                    })),
                  ].map((row) => (
                    <tr key={row.label} className="hover:bg-slate-50/70">
                      <td className="p-3 bg-slate-50 border border-slate-200 font-bold text-slate-600 text-xs">
                        {row.label}
                      </td>
                      {comparedComponents.map((comp) => (
                        <td
                          key={comp.id}
                          className="p-3 border border-slate-200 text-slate-800 font-medium text-xs"
                        >
                          {row.render(comp)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr>
                    <td className="p-3 bg-slate-50 border border-slate-200 font-bold text-slate-600 text-xs">
                      Detail Page
                    </td>
                    {comparedComponents.map((comp) => (
                      <td key={comp.id} className="p-3 border border-slate-200">
                        <Link
                          href={`/components/${comp.id}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs"
                        >
                          Open Component &rarr;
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
    </div>
  );
}

export default function ComponentsCatalogPage() {
  return (
    <Suspense
      fallback={
        <div className="text-center py-24 text-slate-400 font-bold text-lg flex flex-col items-center gap-3">
          <div className="w-9 h-9 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
          <span>Loading catalog...</span>
        </div>
      }
    >
      <CatalogContent />
    </Suspense>
  );
}
