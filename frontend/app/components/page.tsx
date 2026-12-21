'use client';
import { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { motion, type Variants } from 'framer-motion';
import {
  COMPONENT_CATEGORIES,
  normalizeCategory,
  type ComponentRecord,
} from '@/lib/componentCategories';

function CatalogContent() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams?.get('search') || '';
  const initialCategory = searchParams?.get('category') || 'All';
  const [allComponents, setAllComponents] = useState<ComponentRecord[]>([]);
  const [packageCounts, setPackageCounts] = useState<Record<string, number>>({});
  const [packageNamesMap, setPackageNamesMap] = useState<Record<string, string[]>>({});
  const [search, setSearch] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [loading, setLoading] = useState(true);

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

      // Fetch package variants gracefully (backward compatible if migration isn't run yet)
      try {
        const { data: pkgData, error: pkgError } = await supabase
          .from('component_packages')
          .select('component_id, package_name')
          .order('id', { ascending: true });

        if (!pkgError && pkgData) {
          const counts: Record<string, number> = {};
          const names: Record<string, string[]> = {};
          pkgData.forEach((row: { component_id: number | string; package_name: string }) => {
            const key = String(row.component_id);
            counts[key] = (counts[key] || 0) + 1;
            if (!names[key]) names[key] = [];
            names[key].push(row.package_name);
          });
          setPackageCounts(counts);
          setPackageNamesMap(names);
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

  // Compute component counts per category across the full catalog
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

  // Filter components by selected category and search term (name, tags, category, or package name)
  const components = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allComponents.filter((comp) => {
      const cat = normalizeCategory(comp.category);
      if (selectedCategory !== 'All' && cat !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const pkgNames = (packageNamesMap[String(comp.id)] || []).join(' ').toLowerCase();
      return (
        (comp.name || '').toLowerCase().includes(q) ||
        (comp.tags || '').toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q) ||
        pkgNames.includes(q)
      );
    });
  }, [allComponents, selectedCategory, search, packageNamesMap]);

  const gridVariants: Variants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.07,
      },
    },
  };

  const cardVariants: Variants = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.45, ease: 'easeOut' },
    },
  };

  return (
    <div className="space-y-10 relative z-10">
      {/* Header and Search Bar */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55 }}
        className="text-center space-y-6 py-12 px-4 bg-white/80 border border-slate-200/80 backdrop-blur-md rounded-3xl shadow-xl shadow-slate-200/40 relative overflow-hidden"
      >
        <div className="absolute inset-0 bg-gradient-to-br from-blue-50/60 to-emerald-50/60 opacity-60"></div>
        <div className="relative z-10 max-w-3xl mx-auto">
          <span className="inline-block text-xs uppercase font-extrabold tracking-widest text-blue-600 bg-blue-50 border border-blue-100 rounded-full px-4 py-1.5 mb-3">
            Hardware Library
          </span>
          <h1 className="text-4xl sm:text-5xl font-black tracking-tight text-slate-900 leading-tight">
            PCB Components Catalog
          </h1>
          <p className="text-slate-600 text-base sm:text-lg max-w-2xl mx-auto mt-3 font-medium leading-relaxed">
            Search, preview, and download verified KiCAD symbols (
            <code className="text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded text-sm">.kicad_sym</code>
            ) and footprints (
            <code className="text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded text-sm">.kicad_mod</code>
            ).
          </p>

          <div className="max-w-xl mx-auto mt-8 relative group">
            <div className="absolute -inset-0.5 bg-gradient-to-r from-blue-500 to-emerald-500 rounded-2xl blur opacity-20 group-hover:opacity-40 transition duration-300"></div>
            <div className="relative flex items-center bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
              <span className="pl-5 text-slate-400 text-lg">🔍</span>
              <input
                type="text"
                placeholder="Search by part number (e.g. ESP32, CD74HC4067), package, or tags..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-transparent py-4 px-4 text-slate-900 placeholder-slate-400 focus:outline-none font-medium text-base"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="pr-5 text-slate-400 hover:text-slate-600 text-sm font-bold"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>
      </motion.div>

      {/* Category Filter Tabs / Pills */}
      <div className="bg-white/80 border border-slate-200/80 backdrop-blur-md rounded-2xl p-3 sm:p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          {(['All', ...COMPONENT_CATEGORIES] as const).map((category) => {
            const isActive = selectedCategory === category;
            const count = categoryCounts[category] || 0;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all border whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-600/20'
                    : 'bg-slate-50 text-slate-600 border-slate-200/80 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200'
                }`}
              >
                <span>{category}</span>
                <span
                  className={`text-[11px] font-black px-1.5 py-0.5 rounded-full leading-none ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200/80 text-slate-600'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Components Count Bar */}
      <div className="flex flex-wrap justify-between items-center gap-3 px-2">
        <h2 className="text-xl font-bold text-slate-800">
          {selectedCategory === 'All' ? 'Available Components' : selectedCategory}{' '}
          {!loading && (
            <span className="text-slate-400 text-sm font-normal">({components.length})</span>
          )}
        </h2>
        <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
          <Link
            href="/request/component"
            className="text-sm font-bold text-blue-600 hover:text-blue-800 transition-colors inline-flex items-center gap-1"
          >
            <span>Can&apos;t find a component? Request it</span>
            <span>&rarr;</span>
          </Link>
        </motion.div>
      </div>

      {/* Components Grid */}
      {loading ? (
        <div className="text-center py-24 text-slate-400 font-bold text-lg flex flex-col items-center gap-3">
          <div className="w-9 h-9 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
          <span>Loading catalog...</span>
        </div>
      ) : (
        <motion.div
          key={`${selectedCategory}_${search}`}
          variants={gridVariants}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8"
        >
          {components.map((comp) => {
            const displayImage =
              comp.component_image_url || comp.symbol_preview_url || comp.footprint_preview_url;
            const compCategory = normalizeCategory(comp.category);
            const pkgCount = packageCounts[String(comp.id)] || 0;

            return (
              <motion.div
                key={comp.id}
                variants={cardVariants}
                whileHover={{ y: -7, transition: { duration: 0.2, ease: 'easeOut' } }}
                className="h-full"
              >
                <Link href={`/components/${comp.id}`} className="group block h-full">
                  <div className="bg-white border border-slate-200/80 rounded-3xl overflow-hidden transition-all duration-300 shadow-sm hover:shadow-xl hover:shadow-blue-900/10 flex flex-col h-full">
                    <div className="h-56 bg-slate-50 relative flex items-center justify-center border-b border-slate-100 p-6 overflow-hidden">
                      {displayImage ? (
                        <img
                          src={displayImage}
                          alt={comp.name}
                          className="w-full h-full object-contain mix-blend-multiply group-hover:scale-108 transition-transform duration-500 ease-out"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-300 font-semibold text-sm">
                          No Preview Available
                        </div>
                      )}
                      {pkgCount > 0 && (
                        <span className="absolute top-4 left-4 text-[11px] font-black uppercase tracking-wider bg-blue-50/95 backdrop-blur-sm text-blue-700 border border-blue-200/70 px-2.5 py-1 rounded-full shadow-sm">
                          {pkgCount} {pkgCount === 1 ? 'Package' : 'Packages'}
                        </span>
                      )}
                      <span className="absolute top-4 right-4 text-[11px] font-black uppercase tracking-wider bg-white/90 backdrop-blur-sm text-slate-600 border border-slate-200/60 px-2.5 py-1 rounded-full shadow-sm">
                        KiCAD
                      </span>
                    </div>
                    <div className="p-6 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <h3 className="text-xl font-bold text-slate-900 tracking-tight group-hover:text-blue-600 transition-colors">
                            {comp.name}
                          </h3>
                        </div>
                        <div className="mb-2.5">
                          <span className="inline-block text-[11px] font-bold text-slate-600 bg-slate-100 border border-slate-200/70 px-2 py-0.5 rounded-md">
                            {compCategory}
                          </span>
                        </div>
                        <p className="text-slate-500 text-sm line-clamp-2 leading-relaxed mb-4 font-normal">
                          {comp.description ||
                            'Verified KiCad symbol and footprint available for free download.'}
                        </p>
                      </div>

                      <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
                        <div className="flex gap-2">
                          <span className="text-xs bg-blue-50 text-blue-700 px-2.5 py-1 rounded-lg font-bold border border-blue-100/60">
                            Symbol
                          </span>
                          <span className="text-xs bg-emerald-50 text-emerald-700 px-2.5 py-1 rounded-lg font-bold border border-emerald-100/60">
                            Footprint
                          </span>
                        </div>
                        <span className="text-xs font-bold text-slate-400 group-hover:text-blue-600 transition-colors inline-flex items-center gap-1">
                          <span>Details</span>
                          <span>&rarr;</span>
                        </span>
                      </div>
                    </div>
                  </div>
                </Link>
              </motion.div>
            );
          })}
          {components.length === 0 && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="col-span-full text-center bg-white border border-slate-200 rounded-3xl py-16 px-4 shadow-sm"
            >
              <span className="text-4xl block mb-3">🔍</span>
              <h3 className="text-lg font-bold text-slate-800 mb-1">No components found</h3>
              <p className="text-slate-500 text-sm max-w-md mx-auto mb-6">
                {search.trim() && selectedCategory !== 'All'
                  ? `We couldn't find any components matching "${search}" in ${selectedCategory}.`
                  : search.trim()
                  ? `We couldn't find any components matching "${search}". You can submit a request and our engineers will create it for you.`
                  : `No components have been added to ${selectedCategory} yet.`}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                {(selectedCategory !== 'All' || search.trim()) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('All');
                      setSearch('');
                    }}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-sm transition-colors border border-slate-200"
                  >
                    Show All Components
                  </button>
                )}
                <motion.div
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.96 }}
                  className="inline-block"
                >
                  <Link
                    href="/request/component"
                    className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-lg shadow-blue-600/20 text-sm transition-all"
                  >
                    Request This Component &rarr;
                  </Link>
                </motion.div>
              </div>
            </motion.div>
          )}
        </motion.div>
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
