'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import JSZip from 'jszip';
import CadPreviewInspector from '@/components/CadPreviewInspector';
import {
  cleanFileSegment,
  getMountingBadgeClass,
  normalizeCategory,
  normalizeMountingType,
  normalizeSpecs,
  type ComponentPackageRecord,
  type ComponentRecord,
} from '@/lib/componentCategories';

function stripTimestamp(rawName: string): string {
  return decodeURIComponent(rawName.split('?')[0]).replace(/^\d+_/, '');
}

export default function ComponentDetails() {
  const params = useParams();
  const id = params?.id;
  const [comp, setComp] = useState<ComponentRecord | null>(null);
  const [packages, setPackages] = useState<ComponentPackageRecord[]>([]);
  const [related, setRelated] = useState<ComponentRecord[]>([]);
  const [selectedPackageId, setSelectedPackageId] = useState<string | number | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadCount, setDownloadCount] = useState<number>(0);
  const [copiedMpn, setCopiedMpn] = useState(false);
  const [bundlingZip, setBundlingZip] = useState(false);
  const [importAccordionOpen, setImportAccordionOpen] = useState(false);

  // Post-Download Tutorial Popup Modal State
  const [downloadPopup, setDownloadPopup] = useState<{
    isOpen: boolean;
    type: 'symbol' | 'footprint';
  } | null>(null);

  // Report an Issue Modal State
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
        const { data, error } = await supabase
          .from('components')
          .select('*')
          .eq('id', id)
          .maybeSingle();

        if (error) {
          console.error('Supabase error:', error);
        }

        const record = (data as ComponentRecord) || null;
        setComp(record);
        setDownloadCount(Number(record?.download_count || 0));

        if (record) {
          // Fetch package variants gracefully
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

          // Fetch related components (up to 4 from same category)
          try {
            const targetCat = normalizeCategory(record.category);
            let relQuery = supabase
              .from('components')
              .select('*')
              .neq('id', record.id)
              .order('id', { ascending: false })
              .limit(4);

            if (record.category) {
              relQuery = relQuery.eq('category', targetCat);
            }

            const { data: relRows, error: relErr } = await relQuery;
            if (!relErr && relRows) {
              setRelated(relRows as ComponentRecord[]);
            } else {
              setRelated([]);
            }
          } catch (relErr) {
            console.warn('related components fetch note:', relErr);
            setRelated([]);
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

  const isUsingSharedSymbol = Boolean(
    activePackage && !activePackage.symbol_file_url && comp?.symbol_file_url
  );
  const isUsingSharedStep = Boolean(
    activePackage && !activePackage.step_file_url && comp?.step_file_url
  );

  const recordDownload = async () => {
    if (!comp) return;
    setDownloadCount((prev) => prev + 1);
    try {
      const { data, error } = await supabase.rpc('increment_component_download', {
        comp_id: Number(comp.id),
      });
      if (!error && typeof data === 'number') {
        setDownloadCount(data);
      }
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

  const handleDownload = async (
    fileUrl: string | null | undefined,
    type: 'symbol' | 'footprint' | 'step'
  ) => {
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

      const rawName = fileUrl.split('/').pop() || fallbackName;
      const cleanName = stripTimestamp(rawName) || fallbackName;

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

    if (type === 'symbol' || type === 'footprint') {
      setDownloadPopup({ isOpen: true, type });
    }
  };

  const handleDownloadBundleZip = async () => {
    if (!comp) return;
    if (!activeSymbolFileUrl && !activeFootprintFileUrl && !activeStepFileUrl) return;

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
          const rawName = url.split('/').pop() || fallbackName;
          const fileName = stripTimestamp(rawName) || fallbackName;
          bundleFolder.file(fileName, blob);
          addedFiles.push(fileName);
        } catch (err) {
          console.warn(`Could not include ${fallbackName} in bundle:`, err);
        }
      };

      await fetchAndAdd(activeSymbolFileUrl, `${mpnClean}.kicad_sym`);
      await fetchAndAdd(
        activeFootprintFileUrl,
        `${mpnClean}${pkgClean ? `_${pkgClean}` : ''}.kicad_mod`
      );
      await fetchAndAdd(
        activeStepFileUrl,
        `${mpnClean}${pkgClean ? `_${pkgClean}` : ''}.step`
      );

      // Add formatted README.txt
      const specs = normalizeSpecs(comp.specs);
      const specLines = Object.entries(specs).map(([k, v]) => `  - ${k}: ${v}`);
      const readmeLines = [
        '============================================================',
        'S SQUARE ELECTRONICS — KiCad Component Bundle',
        '============================================================',
        '',
        `Part Name      : ${comp.name}`,
        `MPN            : ${comp.mpn || comp.name}`,
        `Manufacturer   : ${comp.manufacturer || 'N/A'}`,
        `Category       : ${normalizeCategory(comp.category)}`,
        `Package        : ${activePackage ? activePackage.package_name : 'Standard'}`,
        `Mounting Type  : ${normalizeMountingType(activeMounting)}`,
        `Pin Count      : ${activePinCount ?? 'N/A'}`,
        ...(activePackage?.pitch_mm ? [`Pin Pitch      : ${activePackage.pitch_mm}`] : []),
        ...(activePackage?.dimensions ? [`Dimensions     : ${activePackage.dimensions}`] : []),
        `KiCad Version  : ${comp.kicad_version || 'KiCad 8+'}`,
        ...(comp.datasheet_url ? [`Datasheet URL  : ${comp.datasheet_url}`] : []),
        '',
        'Included Files:',
        ...(addedFiles.length > 0 ? addedFiles.map((f) => `  - ${f}`) : ['  (No CAD binaries fetched)']),
        ...(specLines.length > 0 ? ['', 'Technical Specifications:', ...specLines] : []),
        '',
        'Quick Import Instructions:',
        '  1. Symbol (.kicad_sym): Open KiCad Symbol Editor > File > Add Library...',
        '     and select the .kicad_sym file.',
        '  2. Footprint (.kicad_mod): Place the .kicad_mod inside a <name>.pretty folder,',
        '     open Footprint Editor > File > Add Library..., select the .pretty folder,',
        '     then import & link the footprint in Symbol Properties.',
        '  3. 3D Model (.step/.stp/.wrl): Attach it inside Footprint Properties > 3D Models.',
        '',
        'Full Illustrated Tutorials:',
        '  - Symbol Guide   : https://pcb-platform.vercel.app/tutorial/symbol',
        '  - Footprint Guide: https://pcb-platform.vercel.app/tutorial/footprint',
        '',
        'Support: ssquareelectronics2026@gmail.com',
        'Generated by S SQUARE ELECTRONICS PCB Component Hub',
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
      console.error('Bundle ZIP generation error:', err);
      window.alert('Unable to generate the ZIP bundle right now. Please try the individual download buttons.');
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

      setIssueFeedback({
        type: 'success',
        text: data.message || 'Issue report sent to the S SQUARE ELECTRONICS team.',
      });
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
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4">
        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-xl font-bold text-slate-600">Loading Component...</p>
      </div>
    );
  }

  if (!comp) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4 text-center px-4">
        <h2 className="text-2xl font-black text-slate-800">Component Not Found</h2>
        <p className="text-slate-500">
          The component you are looking for does not exist or was deleted.
        </p>
        <Link
          href="/components"
          className="mt-4 px-6 py-2.5 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 transition"
        >
          &larr; Back to Components
        </Link>
      </div>
    );
  }

  const componentPhoto =
    comp.component_image_url || comp.symbol_preview_url || comp.footprint_preview_url;
  const compCategory = normalizeCategory(comp.category);
  const compMpn = (comp.mpn || comp.name || '').trim();
  const isVerified = comp.is_verified !== false;
  const customSpecs = normalizeSpecs(comp.specs);
  const hasAnyBundleAsset = Boolean(
    activeSymbolFileUrl || activeFootprintFileUrl || activeStepFileUrl
  );

  // Combine core engineering attributes + flexible specs JSONB for Specifications Table
  const specRows: Array<[string, string]> = [
    ['Manufacturer Part Number', compMpn],
    ...(comp.manufacturer ? ([['Manufacturer', comp.manufacturer]] as Array<[string, string]>) : []),
    ['Category', compCategory],
    ['Mounting Type', normalizeMountingType(activeMounting)],
    ...(activePinCount ? ([['Pin Count', String(activePinCount)]] as Array<[string, string]>) : []),
    ...(activePackage ? ([['Selected Package', activePackage.package_name]] as Array<[string, string]>) : []),
    ...(activePackage?.pitch_mm ? ([['Pin Pitch', activePackage.pitch_mm]] as Array<[string, string]>) : []),
    ...(activePackage?.dimensions ? ([['Package Dimensions', activePackage.dimensions]] as Array<[string, string]>) : []),
    ['KiCad Compatibility', comp.kicad_version || 'KiCad 8+'],
    ...Object.entries(customSpecs),
  ];

  return (
    <div className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8 space-y-8 animate-in fade-in duration-500">
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-500">
          <Link href="/components" className="text-blue-600 hover:text-blue-800">
            Components
          </Link>
          <span>/</span>
          <Link
            href={`/components?category=${encodeURIComponent(compCategory)}`}
            className="hover:text-slate-800"
          >
            {compCategory}
          </Link>
          <span>/</span>
          <span className="font-mono text-slate-800 font-bold truncate max-w-[180px] sm:max-w-none">
            {compMpn}
          </span>
        </nav>

        <button
          type="button"
          onClick={() => {
            setIssueFeedback(null);
            setIssueModalOpen(true);
          }}
          className="text-xs font-bold text-slate-500 hover:text-red-600 bg-white border border-slate-200 hover:border-red-200 px-3 py-1.5 rounded-xl transition-colors"
        >
          ⚠ Report an Issue
        </button>
      </div>

      {/* Header Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {isVerified && (
              <span className="text-[11px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                ✓ KiCad Verified
              </span>
            )}
            <span className="text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-0.5 rounded-full">
              {compCategory}
            </span>
            {normalizeMountingType(activeMounting) !== 'Unspecified' && (
              <span
                className={`text-[11px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${getMountingBadgeClass(
                  activeMounting
                )}`}
              >
                {normalizeMountingType(activeMounting)}
              </span>
            )}
            {activePinCount && (
              <span className="text-[11px] font-mono font-bold bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-0.5 rounded-full">
                {activePinCount} Pins
              </span>
            )}
            <span className="text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-100 px-2.5 py-0.5 rounded-full">
              {comp.kicad_version || 'KiCad 8+'}
            </span>
          </div>

          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              {comp.name}
            </h1>
            <button
              type="button"
              onClick={handleCopyMpn}
              title="Click to copy Manufacturer Part Number"
              className="inline-flex items-center gap-1.5 font-mono text-xs sm:text-sm font-bold bg-slate-100 hover:bg-blue-50 text-slate-800 hover:text-blue-700 border border-slate-200 hover:border-blue-200 px-2.5 py-1 rounded-lg transition-colors"
            >
              <span>{compMpn}</span>
              <span className="text-[11px]">{copiedMpn ? '✓ Copied' : 'Copy'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-slate-500 font-medium">
            {comp.manufacturer && (
              <span>
                Manufacturer: <strong className="text-slate-800">{comp.manufacturer}</strong>
              </span>
            )}
            <span>
              ID: <strong className="font-mono text-slate-800">#{comp.id}</strong>
            </span>
            <span>
              Downloads: <strong className="font-mono text-slate-800">{downloadCount}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
          {comp.datasheet_url && (
            <a
              href={comp.datasheet_url}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold text-sm transition-colors inline-flex items-center gap-1.5"
            >
              <span>View Datasheet (PDF)</span>
              <span>↗</span>
            </a>
          )}

          <button
            type="button"
            onClick={handleDownloadBundleZip}
            disabled={!hasAnyBundleAsset || bundlingZip}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-black text-sm shadow-lg shadow-blue-600/20 transition-all inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {bundlingZip ? (
              <>
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Bundling ZIP...</span>
              </>
            ) : (
              <>
                <span>Download KiCad Bundle (.zip)</span>
                <span>&darr;</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Split Section */}
      <div className="flex flex-col xl:flex-row gap-8 items-start">
        {/* LEFT COLUMN: Hardware Photo, Description, Tags */}
        <div className="w-full xl:w-1/3 space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex items-center justify-center h-64">
            {componentPhoto ? (
              <img
                src={componentPhoto}
                alt={comp.name}
                className="max-h-full max-w-full object-contain mix-blend-multiply"
              />
            ) : (
              <p className="text-slate-400 font-medium">No Hardware Photo</p>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-500">
              Overview
            </h2>
            <p className="text-slate-600 leading-relaxed text-sm">
              {comp.description ||
                'Verified KiCad schematic symbol and PCB footprint available for free download.'}
            </p>
            {comp.tags && (
              <div className="flex flex-wrap gap-1.5 pt-2">
                {comp.tags
                  .split(',')
                  .filter((t) => t.trim())
                  .map((tag: string, index: number) => (
                    <Link
                      key={index}
                      href={`/components?search=${encodeURIComponent(tag.trim())}`}
                      className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-md text-[11px] font-bold border border-blue-100 transition-colors"
                    >
                      {tag.trim()}
                    </Link>
                  ))}
              </div>
            )}
          </div>

          {/* Technical Specifications Table */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="bg-slate-50 border-b border-slate-200 px-5 py-3">
              <h2 className="text-xs font-black uppercase tracking-wider text-slate-700">
                Technical Specifications
              </h2>
            </div>
            <table className="w-full text-xs">
              <tbody className="divide-y divide-slate-100">
                {specRows.map(([key, value]) => (
                  <tr key={key} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-bold text-slate-500 w-[45%]">{key}</td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 break-words">
                      {value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* RIGHT COLUMN: Package Selector Matrix + Interactive CAD Inspectors + Downloads + Import Guide */}
        <div className="w-full xl:w-2/3 space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
              <span className="font-bold text-slate-900 border-b-2 border-blue-600 pb-1">
                Symbol &amp; Footprint Inspector
              </span>
              {activePackage && (
                <span className="text-xs font-bold text-slate-500">
                  Active Package:{' '}
                  <strong className="font-mono text-blue-700">
                    {activePackage.package_name}
                  </strong>
                </span>
              )}
            </div>

            {/* Package Variant Pills + Engineering Matrix Table */}
            {packages.length > 0 && (
              <div className="px-6 pt-5 pb-4 border-b border-slate-100 bg-white space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                    Select Package ({packages.length})
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {packages.map((pkg) => {
                      const isSelected = String(pkg.id) === String(activePackage?.id);
                      return (
                        <button
                          key={pkg.id}
                          type="button"
                          onClick={() => setSelectedPackageId(pkg.id)}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-mono font-bold transition-all border ${
                            isSelected
                              ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-600/20'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200'
                          }`}
                        >
                          {pkg.package_name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Compact Clickable Package Variant Matrix */}
                <div className="border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs min-w-[520px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-black tracking-wider text-slate-500">
                        <th className="py-2 px-3">Package</th>
                        <th className="py-2 px-3">Mounting</th>
                        <th className="py-2 px-3">Pins</th>
                        <th className="py-2 px-3">Pitch</th>
                        <th className="py-2 px-3">Dimensions</th>
                        <th className="py-2 px-3 text-center">3D</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {packages.map((pkg) => {
                        const isSelected = String(pkg.id) === String(activePackage?.id);
                        const hasPkg3D = Boolean(pkg.step_file_url || comp.step_file_url);
                        return (
                          <tr
                            key={pkg.id}
                            onClick={() => setSelectedPackageId(pkg.id)}
                            className={`cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-blue-50/80 text-blue-900'
                                : 'hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <td className="py-2 px-3 font-mono font-black">
                              <span className="inline-flex items-center gap-1.5">
                                {isSelected && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                                )}
                                {pkg.package_name}
                              </span>
                            </td>
                            <td className="py-2 px-3 font-bold">
                              {pkg.mounting_type || normalizeMountingType(comp.mounting_type)}
                            </td>
                            <td className="py-2 px-3 font-mono">
                              {pkg.pin_count ?? comp.pin_count ?? '—'}
                            </td>
                            <td className="py-2 px-3 font-mono">{pkg.pitch_mm || '—'}</td>
                            <td className="py-2 px-3 font-mono">{pkg.dimensions || '—'}</td>
                            <td className="py-2 px-3 text-center">
                              {hasPkg3D ? (
                                <span className="text-[10px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded">
                                  STEP
                                </span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Symbol & Footprint Interactive CAD Viewports */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-6">
              {/* Symbol Inspector Box */}
              <div className="border border-slate-200 rounded-xl overflow-hidden flex flex-col shadow-sm">
                <div className="bg-white px-4 py-3 border-b border-slate-100 flex justify-between items-center gap-2">
                  <h3 className="font-bold text-slate-800">Symbol</h3>
                  {activePackage && (
                    <span className="text-[10px] uppercase font-black text-slate-400 tracking-wider">
                      {isUsingSharedSymbol ? 'Shared Symbol' : activePackage.package_name}
                    </span>
                  )}
                </div>

                <CadPreviewInspector
                  imageUrl={activeSymbolPreviewUrl}
                  alt={
                    activePackage
                      ? `${comp.name} ${activePackage.package_name} Symbol Preview`
                      : `${comp.name} Symbol Preview`
                  }
                  emptyLabel="No Symbol Preview"
                  defaultTheme="light"
                  variant="symbol"
                />

                <div className="p-4 bg-white border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => handleDownload(activeSymbolFileUrl, 'symbol')}
                    disabled={!activeSymbolFileUrl}
                    className={`block w-full text-center font-bold py-2.5 px-3 text-sm rounded-lg transition-colors border ${
                      activeSymbolFileUrl
                        ? 'bg-orange-50 text-orange-600 border-orange-200 hover:bg-orange-500 hover:text-white cursor-pointer active:scale-95'
                        : 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
                    }`}
                  >
                    Download Symbol (.kicad_sym)
                  </button>
                </div>
              </div>

              {/* Footprint Inspector Box */}
              <div className="border border-slate-200 rounded-xl overflow-hidden flex flex-col shadow-sm">
                <div className="bg-white px-4 py-3 border-b border-slate-100 flex justify-between items-center gap-2">
                  <h3 className="font-bold text-slate-800">
                    Footprint{activePackage ? ` — ${activePackage.package_name}` : ''}
                  </h3>
                  <span className="text-[10px] uppercase font-black text-slate-400 tracking-wider">
                    2D Model
                  </span>
                </div>

                <CadPreviewInspector
                  imageUrl={activeFootprintPreviewUrl}
                  alt={
                    activePackage
                      ? `${comp.name} ${activePackage.package_name} Footprint Preview`
                      : `${comp.name} Footprint Preview`
                  }
                  emptyLabel="No Footprint Preview"
                  defaultTheme="dark"
                  variant="footprint"
                />

                <div className="p-4 bg-white border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => handleDownload(activeFootprintFileUrl, 'footprint')}
                    disabled={!activeFootprintFileUrl}
                    className={`block w-full text-center font-bold py-2.5 px-3 text-sm rounded-lg transition-colors border ${
                      activeFootprintFileUrl
                        ? 'bg-orange-50 text-orange-600 border-orange-200 hover:bg-orange-500 hover:text-white cursor-pointer active:scale-95'
                        : 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
                    }`}
                  >
                    {activePackage
                      ? `Download ${activePackage.package_name} (.kicad_mod)`
                      : 'Download Footprint (.kicad_mod)'}
                  </button>
                </div>
              </div>
            </div>

            {/* Optional 3D Model (.step / .stp / .wrl) Strip */}
            {activeStepFileUrl && (
              <div className="mx-6 mb-6 p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-black uppercase tracking-wider text-indigo-900">
                    3D Mechanical Model Available
                    {isUsingSharedStep ? ' (Shared Model)' : ''}
                  </p>
                  <p className="text-xs text-indigo-700 font-medium mt-0.5">
                    Ready for KiCad 3D Viewer &amp; enclosure clearance checks
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDownload(activeStepFileUrl, 'step')}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition-colors whitespace-nowrap"
                >
                  Download 3D Model &darr;
                </button>
              </div>
            )}
          </div>

          {/* Collapsible "How to import into KiCad" Accordion */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <button
              type="button"
              onClick={() => setImportAccordionOpen((o) => !o)}
              className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
            >
              <div>
                <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                  How to import into KiCad
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Quick guide for adding `.kicad_sym`, `.kicad_mod`, and 3D `.step` models
                </p>
              </div>
              <span className="text-slate-500 font-black text-sm">
                {importAccordionOpen ? '▲' : '▼'}
              </span>
            </button>

            {importAccordionOpen && (
              <div className="px-6 pb-6 pt-2 border-t border-slate-100 space-y-4 text-xs sm:text-sm text-slate-600">
                <ol className="list-decimal list-inside space-y-2 leading-relaxed">
                  <li>
                    <strong>Symbol (`.kicad_sym`):</strong> Open KiCad Symbol Editor →{' '}
                    <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
                      File &gt; Add Library...
                    </span>{' '}
                    and pick the downloaded `.kicad_sym` file.
                  </li>
                  <li>
                    <strong>Footprint (`.kicad_mod`):</strong> Put the `.kicad_mod` inside a{' '}
                    <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
                      &lt;name&gt;.pretty
                    </span>{' '}
                    folder, then add it via Footprint Editor →{' '}
                    <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
                      File &gt; Add Library...
                    </span>
                    .
                  </li>
                  <li>
                    <strong>Link &amp; 3D Model:</strong> Open Symbol Properties to link the footprint, and Footprint Properties → 3D Models to attach the `.step` file.
                  </li>
                </ol>

                <div className="flex flex-wrap gap-3 pt-2">
                  <Link
                    href="/tutorial/symbol"
                    target="_blank"
                    className="px-4 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold text-xs transition-colors"
                  >
                    Full Symbol Tutorial &rarr;
                  </Link>
                  <Link
                    href="/tutorial/footprint"
                    target="_blank"
                    className="px-4 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-xs transition-colors"
                  >
                    Full Footprint Tutorial &rarr;
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Related Components (Same Category, up to 4) */}
      {related.length > 0 && (
        <section className="pt-6 border-t border-slate-200 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-black text-slate-900">
              Related {compCategory}
            </h2>
            <Link
              href={`/components?category=${encodeURIComponent(compCategory)}`}
              className="text-xs sm:text-sm font-bold text-blue-600 hover:text-blue-800"
            >
              View all in category &rarr;
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {related.map((item) => {
              const thumb =
                item.component_image_url ||
                item.symbol_preview_url ||
                item.footprint_preview_url;
              return (
                <Link
                  key={item.id}
                  href={`/components/${item.id}`}
                  className="bg-white border border-slate-200 hover:border-blue-300 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all group flex flex-col"
                >
                  <div className="h-32 bg-slate-50 border-b border-slate-100 flex items-center justify-center p-4">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={item.name}
                        className="max-h-full max-w-full object-contain mix-blend-multiply group-hover:scale-105 transition-transform"
                      />
                    ) : (
                      <span className="text-xs text-slate-300 font-semibold">No Preview</span>
                    )}
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      <p className="font-mono font-black text-sm text-slate-900 group-hover:text-blue-600 truncate">
                        {item.mpn || item.name}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {item.manufacturer || normalizeCategory(item.category)}
                      </p>
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-bold">
                      <span
                        className={`px-1.5 py-0.5 rounded border ${getMountingBadgeClass(
                          item.mounting_type
                        )}`}
                      >
                        {normalizeMountingType(item.mounting_type)}
                      </span>
                      <span className="font-mono text-slate-400">
                        {item.download_count || 0} DL
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Post-Download Tutorial Popup Modal */}
      {downloadPopup && downloadPopup.isOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setDownloadPopup(null)}
        >
          <div
            className="bg-white rounded-3xl p-8 sm:p-10 max-w-md w-full shadow-2xl border border-slate-100 text-center relative animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setDownloadPopup(null)}
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-600 transition-colors p-2 rounded-full hover:bg-slate-100"
              aria-label="Close dialog"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2.5}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>

            <div className="w-16 h-16 bg-blue-50 border border-blue-100 text-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-5 text-2xl shadow-inner">
              🎉
            </div>

            <h3 className="text-2xl font-black text-slate-900 tracking-tight mb-2">
              Thanks for downloading!
            </h3>

            <p className="text-slate-600 text-base font-medium mb-6 leading-relaxed">
              {downloadPopup.type === 'symbol'
                ? 'How to add this symbol in KiCAD?'
                : 'How to add this PCB footprint in your KiCAD software?'}
            </p>

            <div className="space-y-3">
              <a
                href={downloadPopup.type === 'symbol' ? '/tutorial/symbol' : '/tutorial/footprint'}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setDownloadPopup(null)}
                className="w-full py-4 px-6 bg-blue-600 hover:bg-blue-700 text-white font-black text-base rounded-xl shadow-lg shadow-blue-600/25 transition-all flex items-center justify-center gap-2 active:scale-95"
              >
                <span>Tutorial</span>
                <span aria-hidden="true">&rarr;</span>
              </a>

              <button
                type="button"
                onClick={() => setDownloadPopup(null)}
                className="w-full py-2.5 text-slate-400 hover:text-slate-600 text-sm font-semibold transition-colors"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report an Issue Modal */}
      {issueModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIssueModalOpen(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl border border-slate-200 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-xl font-black text-slate-900">Report a Library Issue</h3>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  {compMpn}
                  {activePackage ? ` · ${activePackage.package_name}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIssueModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 text-xl font-bold px-1"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleIssueSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-1.5">
                  Issue Type
                </label>
                <select
                  value={issueType}
                  onChange={(e) => setIssueType(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                >
                  <option>Wrong Footprint / Dimensions</option>
                  <option>Pinout / Symbol Error</option>
                  <option>Broken Download / Corrupted File</option>
                  <option>Missing Package Variant</option>
                  <option>Wrong Datasheet / Metadata</option>
                  <option>Other</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-1.5">
                  Describe the Issue <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  value={issueDescription}
                  onChange={(e) => setIssueDescription(e.target.value)}
                  placeholder="e.g. Pin 4 and 5 pitch appears to be 0.5mm instead of 0.65mm..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-1.5">
                  Your Email (Optional)
                </label>
                <input
                  type="email"
                  value={issueEmail}
                  onChange={(e) => setIssueEmail(e.target.value)}
                  placeholder="engineer@example.com"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              {issueFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs font-bold border ${
                    issueFeedback.type === 'error'
                      ? 'bg-red-50 text-red-700 border-red-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {issueFeedback.text}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIssueModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={issueSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-black disabled:opacity-50"
                >
                  {issueSubmitting ? 'Sending...' : 'Submit Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
