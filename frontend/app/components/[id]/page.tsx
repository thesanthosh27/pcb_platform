'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import JSZip from 'jszip';
import CadPreviewInspector from '@/components/CadPreviewInspector';
import { RollerText } from '@/components/KineticMotion';
import {
  cleanFileSegment,
  normalizeCategory,
  normalizeMountingType,
  normalizeSpecs,
  type ComponentPackageRecord,
  type ComponentRecord,
} from '@/lib/componentCategories';

function stripTimestamp(rawName: string): string {
  return decodeURIComponent(rawName.split('?')[0]).replace(/^\d+_/, '');
}

function formatCategoryLabel(cat: string): string {
  return cat === 'Integrated Circuits (ICs)' ? 'Integrated Circuits' : cat;
}

export default function ComponentDetails() {
  const params = useParams();
  const id = params?.id;
  const [comp, setComp] = useState<ComponentRecord | null>(null);
  const [packages, setPackages] = useState<ComponentPackageRecord[]>([]);
  const [related, setRelated] = useState<ComponentRecord[]>([]);
  const [selectedPackageId, setSelectedPackageId] = useState<string | number | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'photo' | 'symbol' | 'footprint'>('photo');
  const [loading, setLoading] = useState(true);
  const [downloadCount, setDownloadCount] = useState<number>(0);
  const [copiedMpn, setCopiedMpn] = useState(false);
  const [bundlingZip, setBundlingZip] = useState(false);

  const [downloadPopup, setDownloadPopup] = useState<{ isOpen: boolean; type: 'symbol' | 'footprint' } | null>(null);
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [issueType, setIssueType] = useState('Wrong Footprint / Dimensions');
  const [issueDescription, setIssueDescription] = useState('');
  const [issueEmail, setIssueEmail] = useState('');
  const [issueSubmitting, setIssueSubmitting] = useState(false);
  const [issueFeedback, setIssueFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    const fetchComponent = async () => {
      if (!id) {
        setLoading(false);
        return;
      }
      try {
        setLoading(true);
        const { data, error } = await supabase.from('components').select('*').eq('id', id).maybeSingle();
        if (error) console.error('Supabase error:', error);

        const record = (data as ComponentRecord) || null;
        setComp(record);
        setDownloadCount(Number(record?.download_count || 0));

        if (record) {
          try {
            const { data: pkgRows, error: pkgError } = await supabase
              .from('component_packages')
              .select('*')
              .eq('component_id', record.id)
              .order('id', { ascending: true });

            if (!pkgError && pkgRows && pkgRows.length > 0) {
              const typedPkgs = pkgRows as ComponentPackageRecord[];
              setPackages(typedPkgs);
              setSelectedPackageId(typedPkgs[0].id);
            } else {
              setPackages([]);
              setSelectedPackageId(null);
            }
          } catch (pkgErr) {
            console.warn('component_packages fetch note:', pkgErr);
            setPackages([]);
            setSelectedPackageId(null);
          }

          try {
            const targetCat = normalizeCategory(record.category);
            let relQuery = supabase
              .from('components')
              .select('*')
              .neq('id', record.id)
              .order('id', { ascending: false })
              .limit(4);
            if (record.category) relQuery = relQuery.eq('category', targetCat);
            const { data: relRows, error: relErr } = await relQuery;
            if (!relErr && relRows) setRelated(relRows as ComponentRecord[]);
          } catch (relErr) {
            console.warn('related components fetch note:', relErr);
          }
        }
      } catch (err) {
        console.error('Fetch error:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchComponent();
  }, [id]);

  const activePackage =
    packages.length > 0
      ? packages.find((p) => String(p.id) === String(selectedPackageId)) || packages[0]
      : null;

  const activeSymbolPreviewUrl = activePackage
    ? activePackage.symbol_preview_url || comp?.symbol_preview_url
    : comp?.symbol_preview_url;
  const activeSymbolFileUrl = activePackage
    ? activePackage.symbol_file_url || comp?.symbol_file_url
    : comp?.symbol_file_url;
  const activeFootprintPreviewUrl = activePackage
    ? activePackage.footprint_preview_url
    : comp?.footprint_preview_url;
  const activeFootprintFileUrl = activePackage
    ? activePackage.footprint_file_url
    : comp?.footprint_file_url;
  const activeStepFileUrl = activePackage
    ? activePackage.step_file_url || comp?.step_file_url
    : comp?.step_file_url;

  const activeMounting = activePackage?.mounting_type || comp?.mounting_type || 'Unspecified';
  const activePinCount = activePackage?.pin_count || comp?.pin_count || null;

  const recordDownload = async () => {
    if (!comp) return;
    setDownloadCount((prev) => prev + 1);
    try {
      const { data, error } = await supabase.rpc('increment_component_download', {
        comp_id: Number(comp.id),
      });
      if (!error && typeof data === 'number') setDownloadCount(data);
    } catch (rpcErr) {
      console.warn('increment_component_download RPC note:', rpcErr);
    }
  };

  const handleCopyMpn = async () => {
    const value = (comp?.mpn || comp?.name || '').trim();
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedMpn(true);
      setTimeout(() => setCopiedMpn(false), 1800);
    } catch {
      window.prompt('Copy MPN:', value);
    }
  };

  const handleDownload = async (fileUrl: string | null | undefined, type: 'symbol' | 'footprint' | 'step') => {
    if (!fileUrl) return;
    try {
      const res = await fetch(fileUrl);
      const blob = await res.blob();
      const pkgSuffix = activePackage ? `_${cleanFileSegment(activePackage.package_name)}` : '';
      const fallbackName =
        type === 'symbol'
          ? `${cleanFileSegment(comp?.mpn || comp?.name || 'component')}${pkgSuffix}.kicad_sym`
          : type === 'footprint'
          ? `${cleanFileSegment(comp?.mpn || comp?.name || 'component')}${pkgSuffix}.kicad_mod`
          : `${cleanFileSegment(comp?.mpn || comp?.name || 'component')}${pkgSuffix}.step`;

      const cleanName = stripTimestamp(fileUrl.split('/').pop() || fallbackName) || fallbackName;
      const a = document.createElement('a');
      a.href = window.URL.createObjectURL(blob);
      a.download = cleanName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(a.href);
    } catch (err) {
      console.warn('Direct blob download failed, falling back to window.open', err);
      window.open(fileUrl, '_blank');
    }

    recordDownload();
    if (type === 'symbol' || type === 'footprint') setDownloadPopup({ isOpen: true, type });
  };

  const handleDownloadBundleZip = async () => {
    if (!comp || (!activeSymbolFileUrl && !activeFootprintFileUrl && !activeStepFileUrl)) return;
    setBundlingZip(true);
    try {
      const zip = new JSZip();
      const mpnClean = cleanFileSegment(comp.mpn || comp.name || 'component');
      const pkgClean = activePackage ? cleanFileSegment(activePackage.package_name) : '';
      const folderName = pkgClean ? `${mpnClean}_${pkgClean}_KiCad` : `${mpnClean}_KiCad`;
      const bundleFolder = zip.folder(folderName) || zip;
      const addedFiles: string[] = [];

      const fetchAndAdd = async (url: string | null | undefined, fallbackName: string) => {
        if (!url) return;
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const blob = await res.blob();
          const fileName = stripTimestamp(url.split('/').pop() || fallbackName) || fallbackName;
          bundleFolder.file(fileName, blob);
          addedFiles.push(fileName);
        } catch (err) {
          console.warn(`Could not include ${fallbackName} in bundle:`, err);
        }
      };

      await fetchAndAdd(activeSymbolFileUrl, `${mpnClean}.kicad_sym`);
      await fetchAndAdd(activeFootprintFileUrl, `${mpnClean}${pkgClean ? `_${pkgClean}` : ''}.kicad_mod`);
      await fetchAndAdd(activeStepFileUrl, `${mpnClean}${pkgClean ? `_${pkgClean}` : ''}.step`);

      const specs = normalizeSpecs(comp.specs);
      const readmeLines = [
        'S SQUARE ELECTRONICS — KiCad Component Bundle',
        `Part: ${comp.name}`,
        `MPN: ${comp.mpn || comp.name}`,
        `Manufacturer: ${comp.manufacturer || 'N/A'}`,
        `Category: ${normalizeCategory(comp.category)}`,
        `Package: ${activePackage ? activePackage.package_name : 'Standard'}`,
        `Mounting: ${normalizeMountingType(activeMounting)}`,
        `Pins: ${activePinCount ?? 'N/A'}`,
        ...(activePackage?.pitch_mm ? [`Pitch: ${activePackage.pitch_mm}`] : []),
        ...(activePackage?.dimensions ? [`Dimensions: ${activePackage.dimensions}`] : []),
        `KiCad: ${comp.kicad_version || 'KiCad 8+'}`,
        ...(comp.datasheet_url ? [`Datasheet: ${comp.datasheet_url}`] : []),
        '',
        'Files:',
        ...addedFiles.map((f) => `- ${f}`),
        ...(Object.keys(specs).length > 0 ? ['', 'Specifications:', ...Object.entries(specs).map(([k, v]) => `- ${k}: ${v}`)] : []),
        '',
        'Tutorials: https://pcb-platform.vercel.app/tutorial/symbol | /tutorial/footprint',
        'Support: ssquareelectronics2026@gmail.com',
      ];
      bundleFolder.file('README.txt', readmeLines.join('\r\n'));

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const zipUrl = window.URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = zipUrl;
      a.download = `${folderName}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(zipUrl);

      recordDownload();
    } catch (err) {
      console.error('Bundle ZIP error:', err);
      window.alert('Unable to generate the ZIP bundle right now. Please try the individual downloads.');
    } finally {
      setBundlingZip(false);
    }
  };

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comp) return;
    setIssueSubmitting(true);
    setIssueFeedback(null);

    try {
      const res = await fetch('/api/report-issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          componentId: comp.id,
          componentName: comp.name,
          mpn: comp.mpn || comp.name,
          packageName: activePackage?.package_name,
          issueType,
          description: issueDescription,
          reporterEmail: issueEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not submit issue report.');

      setIssueFeedback({ type: 'success', text: data.message || 'Issue report sent.' });
      setIssueDescription('');
      setTimeout(() => {
        setIssueModalOpen(false);
        setIssueFeedback(null);
      }, 1500);
    } catch (err: unknown) {
      setIssueFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to send report.',
      });
    } finally {
      setIssueSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 sm:px-12 pt-10 pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-[55fr_45fr] gap-12 lg:gap-16">
          <div className="aspect-[4/3] bg-surface-container rounded-sm" />
          <div className="space-y-4">
            <div className="h-10 w-56 bg-surface-container rounded-sm" />
            <div className="h-4 w-72 bg-surface-container rounded-sm" />
            <div className="h-12 w-full bg-surface-container rounded-sm mt-8" />
          </div>
        </div>
      </main>
    );
  }

  if (!comp) {
    return (
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 sm:px-12 py-24 space-y-4">
        <h1 className="font-headline text-[32px] font-medium tracking-[-0.03em] text-on-surface">
          Component not found
        </h1>
        <Link href="/components" className="font-label text-[13px] font-medium text-on-surface-variant hover:text-on-surface">
          ← Back to library
        </Link>
      </main>
    );
  }

  const componentPhoto = comp.component_image_url || comp.symbol_preview_url || comp.footprint_preview_url;
  const compCategory = normalizeCategory(comp.category);
  const compMpn = (comp.mpn || comp.name || '').trim();
  const customSpecs = normalizeSpecs(comp.specs);
  const hasAnyBundleAsset = Boolean(activeSymbolFileUrl || activeFootprintFileUrl || activeStepFileUrl);

  const metaLine = [
    comp.manufacturer || null,
    normalizeMountingType(activeMounting) !== 'Unspecified' ? normalizeMountingType(activeMounting) : null,
    activePinCount ? `${activePinCount} pins` : null,
    comp.is_verified !== false ? `${comp.kicad_version || 'KiCad 8+'} verified` : (comp.kicad_version || 'KiCad 8+'),
    `${downloadCount} downloads`,
  ].filter(Boolean).join(' · ');

  const bundleCaptionParts = [
    activeSymbolFileUrl ? '.kicad_sym' : null,
    activeFootprintFileUrl ? '.kicad_mod' : null,
    activeStepFileUrl ? '.step' : null,
  ].filter(Boolean);

  const specRows: Array<[string, string]> = [
    ...Object.entries(customSpecs),
    ...(comp.manufacturer ? ([['Manufacturer', comp.manufacturer]] as Array<[string, string]>) : []),
    ['Category', formatCategoryLabel(compCategory)],
    ['Mounting', normalizeMountingType(activeMounting)],
    ...(activePinCount ? ([['Pins', String(activePinCount)]] as Array<[string, string]>) : []),
    ...(activePackage?.pitch_mm ? ([['Pitch', activePackage.pitch_mm]] as Array<[string, string]>) : []),
    ...(activePackage?.dimensions ? ([['Dimensions', activePackage.dimensions]] as Array<[string, string]>) : []),
    ['KiCad version', comp.kicad_version || 'KiCad 8+'],
  ];

  const activeCanvasImage =
    inspectorTab === 'footprint'
      ? activeFootprintPreviewUrl
      : inspectorTab === 'symbol'
      ? activeSymbolPreviewUrl
      : componentPhoto;

  return (
    <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 sm:px-12 pt-8 pb-24">
      {/* Quiet Breadcrumb Row */}
      <div className="flex items-center justify-between pb-8 gap-4">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 font-label text-[12px] text-on-surface-variant min-w-0">
          <Link href="/components" className="hover:text-on-surface transition-colors duration-100">
            Library
          </Link>
          <span>/</span>
          <Link
            href={`/components?category=${encodeURIComponent(compCategory)}`}
            className="hover:text-on-surface transition-colors duration-100 truncate"
          >
            {formatCategoryLabel(compCategory)}
          </Link>
          <span>/</span>
          <span className="text-on-surface truncate">{compMpn}</span>
        </nav>

        <button
          type="button"
          onClick={() => {
            setIssueFeedback(null);
            setIssueModalOpen(true);
          }}
          className="font-label text-[12px] text-on-surface-variant hover:text-on-surface transition-colors duration-100 whitespace-nowrap"
        >
          Report an issue
        </button>
      </div>

      {/* 55/45 2-Column Split */}
      <div className="grid grid-cols-1 lg:grid-cols-[55fr_45fr] gap-12 lg:gap-16 items-start">
        {/* Left Column: CAD Preview Stage & Available Packages */}
        <div>
          <CadPreviewInspector
            imageUrl={activeCanvasImage}
            vectorFileUrl={
              inspectorTab === 'symbol'
                ? activeSymbolFileUrl
                : inspectorTab === 'footprint'
                ? activeFootprintFileUrl
                : null
            }
            symbolFileUrl={activeSymbolFileUrl}
            partHint={compMpn || comp.name}
            alt={`${comp.name} ${inspectorTab}`}
            emptyLabel={`No ${inspectorTab} preview`}
            defaultTheme={inspectorTab === 'footprint' ? 'dark' : 'light'}
            variant={inspectorTab}
            toolbarSlot={
              <div role="tablist" aria-label="CAD preview mode" className="flex items-center gap-6">
                {(['photo', 'symbol', 'footprint'] as const).map((tabId) => {
                  const active = inspectorTab === tabId;
                  const label = tabId === 'photo' ? 'Photo' : tabId === 'symbol' ? 'Symbol' : 'Footprint';
                  return (
                    <button
                      key={tabId}
                      role="tab"
                      aria-selected={active}
                      type="button"
                      onClick={() => setInspectorTab(tabId)}
                      className={`relative pb-3 font-label text-[14px] font-medium transition-colors duration-100 ${
                        active ? 'text-on-surface' : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      <span>{label}</span>
                      {active && (
                        <motion.span
                          layoutId="detail-cad-underline"
                          transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                          className="absolute bottom-[-1px] left-0 right-0 h-[2px] bg-on-surface"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            }
          />

          {/* Available Packages Table */}
          {packages.length > 0 && (
            <section className="mt-10">
              <h2 className="font-title text-[18px] font-medium leading-[24px] tracking-[-0.01em] text-on-surface mb-4">
                Available packages
              </h2>
              <div className="w-full overflow-x-auto">
                <table className="w-full border-collapse text-left min-w-[460px]">
                  <thead>
                    <tr className="border-b border-outline">
                      <th scope="col" className="py-3 pr-4 font-label text-[12px] font-normal text-on-surface-variant">Package</th>
                      <th scope="col" className="py-3 px-4 font-label text-[12px] font-normal text-on-surface-variant">Mounting</th>
                      <th scope="col" className="py-3 px-4 font-label text-[12px] font-normal text-on-surface-variant">Pins</th>
                      <th scope="col" className="py-3 px-4 font-label text-[12px] font-normal text-on-surface-variant">Pitch</th>
                      <th scope="col" className="py-3 pl-4 font-label text-[12px] font-normal text-on-surface-variant">Dimensions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline">
                    {packages.map((pkg) => {
                      const isSelected = String(pkg.id) === String(activePackage?.id);
                      return (
                        <tr
                          key={pkg.id}
                          onClick={() => {
                            setSelectedPackageId(pkg.id);
                          }}
                          className={`cursor-pointer transition-colors duration-100 ${
                            isSelected ? 'bg-surface-container-low' : 'hover:bg-surface-container-low'
                          }`}
                        >
                          <td className="py-3.5 pr-4 font-label text-[13px] font-medium text-on-surface">
                            {pkg.package_name}
                          </td>
                          <td className="py-3.5 px-4 font-body text-[14px] text-on-surface-variant">
                            {pkg.mounting_type || normalizeMountingType(comp.mounting_type)}
                          </td>
                          <td className="py-3.5 px-4 font-body text-[14px] text-on-surface tabular-nums">
                            {pkg.pin_count ?? comp.pin_count ?? '—'}
                          </td>
                          <td className="py-3.5 px-4 font-body text-[14px] text-on-surface-variant tabular-nums">
                            {pkg.pitch_mm || '—'}
                          </td>
                          <td className="py-3.5 pl-4 font-body text-[14px] text-on-surface-variant tabular-nums">
                            {pkg.dimensions || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Metadata, Package Selector, Downloads, Specs */}
        <div className="flex flex-col">
          <div className="flex items-center gap-3">
            <h1 className="font-headline text-[32px] sm:text-[36px] font-medium leading-[38px] tracking-[-0.03em] text-on-surface">
              {compMpn}
            </h1>
            <button
              type="button"
              onClick={handleCopyMpn}
              aria-label="Copy part number"
              title={copiedMpn ? 'Copied' : 'Copy part number'}
              className="inline-flex items-center justify-center w-8 h-8 text-on-surface-variant hover:text-on-surface rounded-sm transition-colors duration-100"
            >
              {copiedMpn ? (
                <span className="text-[11px] font-medium text-accent">✓</span>
              ) : (
                <svg className="w-[17px] h-[17px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <rect x="9" y="9" width="13" height="13" rx="1" />
                  <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
                </svg>
              )}
            </button>
          </div>

          <p className="font-label text-[13px] font-medium text-on-surface-variant mt-2 tabular-nums">
            {metaLine}
          </p>

          {comp.description && (
            <p className="font-body text-[14px] leading-[20px] text-on-surface-variant mt-3 text-pretty">
              {comp.description}
            </p>
          )}

          {/* Flat Rectangular Package Buttons */}
          {packages.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 mt-6">
              {packages.map((pkg) => {
                const isSelected = String(pkg.id) === String(activePackage?.id);
                return (
                  <button
                    key={pkg.id}
                    type="button"
                    onClick={() => {
                      setSelectedPackageId(pkg.id);
                    }}
                    className={`px-4 py-2 rounded-sm font-label text-[13px] font-medium transition-colors duration-100 ${
                      isSelected
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface text-on-surface border border-outline hover:border-on-surface'
                    }`}
                  >
                    {pkg.package_name}
                  </button>
                );
              })}
            </div>
          )}

          {/* Primary Download Bundle CTA */}
          <div className="mt-8">
            <button
              type="button"
              onClick={handleDownloadBundleZip}
              disabled={!hasAnyBundleAsset || bundlingZip}
              className="group w-full inline-flex items-center justify-center px-5 py-3 bg-primary text-on-primary rounded-sm font-label text-[14px] font-medium hover:opacity-90 transition-opacity duration-100 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <RollerText>
                {bundlingZip ? 'Preparing bundle...' : 'Download KiCad bundle (.zip)'}
              </RollerText>
            </button>
            {bundleCaptionParts.length > 0 && (
              <p className="font-label text-[12px] text-on-surface-variant text-center mt-2 tabular-nums">
                Includes {bundleCaptionParts.join(', ')}
              </p>
            )}
          </div>

          {/* Hairline Individual Download Rows */}
          <div className="mt-8 border-t border-b border-outline divide-y divide-outline">
            <button
              type="button"
              onClick={() => handleDownload(activeSymbolFileUrl, 'symbol')}
              disabled={!activeSymbolFileUrl}
              className="w-full flex items-center justify-between py-3.5 text-left text-on-surface hover:text-accent transition-colors duration-100 disabled:text-outline-variant disabled:cursor-not-allowed"
            >
              <span className="font-body text-[14px]">Schematic symbol (.kicad_sym)</span>
              <span className="font-label text-[13px]">{activeSymbolFileUrl ? '↓' : '—'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleDownload(activeFootprintFileUrl, 'footprint')}
              disabled={!activeFootprintFileUrl}
              className="w-full flex items-center justify-between py-3.5 text-left text-on-surface hover:text-accent transition-colors duration-100 disabled:text-outline-variant disabled:cursor-not-allowed"
            >
              <span className="font-body text-[14px]">
                PCB footprint (.kicad_mod){activePackage ? ` — ${activePackage.package_name}` : ''}
              </span>
              <span className="font-label text-[13px]">{activeFootprintFileUrl ? '↓' : '—'}</span>
            </button>

            {activeStepFileUrl && (
              <button
                type="button"
                onClick={() => handleDownload(activeStepFileUrl, 'step')}
                className="w-full flex items-center justify-between py-3.5 text-left text-on-surface hover:text-accent transition-colors duration-100"
              >
                <span className="font-body text-[14px]">3D model (.step)</span>
                <span className="font-label text-[13px]">↓</span>
              </button>
            )}

            {comp.datasheet_url && (
              <a
                href={comp.datasheet_url}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-between py-3.5 text-on-surface hover:text-accent transition-colors duration-100"
              >
                <span className="font-body text-[14px]">Manufacturer datasheet (PDF)</span>
                <span className="font-label text-[13px]">↗</span>
              </a>
            )}
          </div>

          {/* 2-Column Hairline Technical Specifications */}
          <section className="mt-10">
            <h2 className="font-title text-[15px] font-medium text-on-surface mb-3">
              Technical specifications
            </h2>
            <dl className="border-t border-outline divide-y divide-outline">
              {specRows.map(([key, value]) => (
                <div key={key} className="grid grid-cols-2 gap-4 py-3">
                  <dt className="font-body text-[14px] text-on-surface-variant">{key}</dt>
                  <dd className="font-body text-[14px] text-on-surface tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Expandable Import Row */}
          <details className="mt-6 border-t border-b border-outline py-3.5 group">
            <summary className="font-label text-[13px] font-medium text-on-surface cursor-pointer list-none flex items-center justify-between">
              <span>+ How to import into KiCad</span>
            </summary>
            <div className="font-body text-[14px] leading-[20px] text-on-surface-variant mt-3 space-y-2">
              <p>
                Extract the archive into your project directory, then add the .kicad_sym file via Preferences → Manage Symbol Libraries and the .pretty folder via Manage Footprint Libraries.
              </p>
              <div className="flex gap-5 pt-1 font-label text-[13px] font-medium text-on-surface">
                <Link href="/tutorial/symbol" target="_blank" className="hover:text-accent transition-colors duration-100">
                  Symbol guide →
                </Link>
                <Link href="/tutorial/footprint" target="_blank" className="hover:text-accent transition-colors duration-100">
                  Footprint guide →
                </Link>
              </div>
            </div>
          </details>
        </div>
      </div>

      {/* Related Components */}
      {related.length > 0 && (
        <section className="mt-24 pt-12 border-t border-outline">
          <div className="flex items-baseline justify-between mb-8">
            <h2 className="font-headline text-[24px] font-medium tracking-[-0.02em] text-on-surface">
              Related {formatCategoryLabel(compCategory)}
            </h2>
            <Link
              href={`/components?category=${encodeURIComponent(compCategory)}`}
              className="font-label text-[13px] font-medium text-on-surface-variant hover:text-on-surface transition-colors duration-100"
            >
              View all →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {related.map((item) => {
              const thumb = item.component_image_url || item.symbol_preview_url || item.footprint_preview_url;
              return (
                <Link key={item.id} href={`/components/${item.id}`} className="group block">
                  <div className="aspect-square bg-surface-container rounded-sm flex items-center justify-center p-8 mb-3 overflow-hidden">
                    {thumb ? (
                      <img src={thumb} alt={item.name} className="w-full h-full object-contain mix-blend-multiply transition-transform duration-300 group-hover:scale-[1.03]" />
                    ) : (
                      <span className="text-[12px] text-on-surface-variant">No preview</span>
                    )}
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-title text-[15px] font-medium text-on-surface group-hover:text-accent transition-colors duration-100 truncate">
                      {item.mpn || item.name}
                    </span>
                    <span className="font-label text-[12px] text-on-surface-variant tabular-nums flex-shrink-0">
                      {item.download_count || 0} DL
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Post-Download Tutorial Modal */}
      {downloadPopup && downloadPopup.isOpen && (
        <div
          className="fixed inset-0 z-50 bg-primary/80 flex items-center justify-center p-4"
          onClick={() => setDownloadPopup(null)}
        >
          <div className="bg-surface border border-outline rounded-sm p-8 max-w-md w-full space-y-6" onClick={(e) => e.stopPropagation()}>
            <div className="space-y-2">
              <h3 className="font-headline text-[24px] font-medium tracking-[-0.02em] text-on-surface">
                Download started
              </h3>
              <p className="font-body text-[14px] text-on-surface-variant leading-relaxed">
                {downloadPopup.type === 'symbol'
                  ? 'Follow the symbol import guide to add this .kicad_sym library into KiCad.'
                  : 'Follow the footprint import guide to add this .kicad_mod file to your KiCad library.'}
              </p>
            </div>
            <div className="flex items-center gap-4">
              <a
                href={downloadPopup.type === 'symbol' ? '/tutorial/symbol' : '/tutorial/footprint'}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setDownloadPopup(null)}
                className="flex-1 py-2.5 px-4 bg-primary text-on-primary rounded-sm font-label text-[14px] font-medium text-center hover:opacity-90 transition-opacity"
              >
                Open tutorial →
              </a>
              <button
                type="button"
                onClick={() => setDownloadPopup(null)}
                className="py-2.5 px-4 font-label text-[13px] text-on-surface-variant hover:text-on-surface"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Issue Modal */}
      {issueModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-primary/80 flex items-center justify-center p-4"
          onClick={() => setIssueModalOpen(false)}
        >
          <div className="bg-surface border border-outline rounded-sm max-w-md w-full p-8 space-y-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-baseline justify-between border-b border-outline pb-3">
              <h3 className="font-title text-[18px] font-medium text-on-surface">Report an issue</h3>
              <button type="button" onClick={() => setIssueModalOpen(false)} className="font-label text-[13px] text-on-surface-variant hover:text-on-surface">
                Close
              </button>
            </div>

            <form onSubmit={handleIssueSubmit} className="space-y-5 text-[14px]">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-[13px] font-medium text-on-surface">Type</span>
                <select
                  value={issueType}
                  onChange={(e) => setIssueType(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-surface border border-outline rounded-sm text-on-surface focus:outline-none focus:border-accent focus:ring-0"
                >
                  <option>Wrong Footprint / Dimensions</option>
                  <option>Pinout / Symbol Error</option>
                  <option>Broken Download / Corrupted File</option>
                  <option>Missing Package Variant</option>
                  <option>Wrong Datasheet / Metadata</option>
                  <option>Other</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-[13px] font-medium text-on-surface">Description</span>
                <textarea
                  required
                  rows={3}
                  value={issueDescription}
                  onChange={(e) => setIssueDescription(e.target.value)}
                  placeholder="Describe the discrepancy"
                  className="w-full px-3.5 py-2.5 bg-surface border border-outline rounded-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-accent focus:ring-0"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-[13px] font-medium text-on-surface">Email (optional)</span>
                <input
                  type="email"
                  value={issueEmail}
                  onChange={(e) => setIssueEmail(e.target.value)}
                  placeholder="engineer@company.com"
                  className="w-full px-3.5 py-2.5 bg-surface border border-outline rounded-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-accent focus:ring-0"
                />
              </label>

              {issueFeedback && (
                <p className={`text-[13px] ${issueFeedback.type === 'error' ? 'text-accent' : 'text-on-surface font-medium'}`}>
                  {issueFeedback.text}
                </p>
              )}

              <button
                type="submit"
                disabled={issueSubmitting}
                className="w-full py-3 bg-primary text-on-primary rounded-sm font-label text-[14px] font-medium hover:opacity-90 transition-opacity disabled:opacity-40"
              >
                {issueSubmitting ? 'Submitting...' : 'Submit report'}
              </button>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
