'use client';
import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import ImageCropModal from '@/components/ImageCropModal';
import KiCadVectorRenderer, { extractPinNameMap, fetchKiCadText } from '@/components/KiCadVectorRenderer';
import {
  processCadPreviewImageAuto,
  removeWhiteBackgroundAuto,
} from '@/lib/autoImageProcessor';
import {
  COMPONENT_CATEGORIES,
  KICAD_VERSIONS,
  MOUNTING_TYPES,
  PACKAGE_MOUNTING_TYPES,
  SPEC_PRESETS,
  normalizeCategory,
  normalizeMountingType,
  normalizeSpecs,
  type ComponentPackageRecord,
  type ComponentRecord,
} from '@/lib/componentCategories';

// 1. Strict Types
interface ComponentRequestRecord {
  id: string | number;
  component_name: string;
  description: string;
  user_email?: string | null;
  component_link?: string | null;
  file_url?: string | null;
  status?: string | null;
  created_at?: string | null;
  completed_at?: string | null;
}

interface SpecDraft {
  localKey: string;
  key: string;
  value: string;
}

interface PackageDraft {
  localKey: string;
  id?: number | string;
  package_name: string;
  mounting_type: string;
  pin_count: string;
  pitch_mm: string;
  dimensions: string;
  existing_footprint_preview_url?: string | null;
  existing_footprint_file_url?: string | null;
  existing_symbol_preview_url?: string | null;
  existing_symbol_file_url?: string | null;
  existing_step_file_url?: string | null;
  footprintPreviewFile: File | null;
  footprintFile: File | null;
  symbolPreviewFile: File | null;
  symbolFile: File | null;
  stepFile: File | null;
  symbolText?: string | null;
  footprintText?: string | null;
  clearSymbolPreview?: boolean;
  clearSymbolFile?: boolean;
  clearStepFile?: boolean;
}

interface RemovedPackageRef {
  id: number | string;
  urls: Array<string | null | undefined>;
}

type CropTarget =
  | { type: 'componentImage' | 'symbolPreview' | 'footprintPreview' }
  | { type: 'packageFootprintPreview' | 'packageSymbolPreview'; localKey: string }
  | null;

export default function AdminDashboard() {
  const [adminSection, setAdminSection] = useState<'catalog' | 'requests'>('catalog');

  // Form State
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>('Other');
  const [mpn, setMpn] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [mountingType, setMountingType] = useState<string>('Unspecified');
  const [pinCount, setPinCount] = useState<string>('');
  const [datasheetUrl, setDatasheetUrl] = useState('');
  const [kicadVersion, setKicadVersion] = useState<string>('KiCad 8+');
  const [isVerified, setIsVerified] = useState<boolean>(true);
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [adminSecret, setAdminSecret] = useState('');
  const [specDrafts, setSpecDrafts] = useState<SpecDraft[]>([]);
  
  const [componentImage, setComponentImage] = useState<File | null>(null);
  const [rawComponentImage, setRawComponentImage] = useState<File | null>(null);
  const [keepOriginalBg, setKeepOriginalBg] = useState(false);
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [existingComponentImageUrl, setExistingComponentImageUrl] = useState<string | null>(null);
  const [symbolPreview, setSymbolPreview] = useState<File | null>(null);
  const [footprintPreview, setFootprintPreview] = useState<File | null>(null);
  const [existingSymbolPreviewUrl, setExistingSymbolPreviewUrl] = useState<string | null>(null);
  const [existingFootprintPreviewUrl, setExistingFootprintPreviewUrl] = useState<string | null>(null);
  const [isProcessingSymPreview, setIsProcessingSymPreview] = useState(false);
  const [isProcessingFpPreview, setIsProcessingFpPreview] = useState(false);
  
  const [symbolFile, setSymbolFile] = useState<File | null>(null);
  const [footprintFile, setFootprintFile] = useState<File | null>(null);
  const [mainSymText, setMainSymText] = useState<string | null>(null);
  const [mainFpText, setMainFpText] = useState<string | null>(null);
  const [existingSymbolFileUrl, setExistingSymbolFileUrl] = useState<string | null>(null);
  const [existingFootprintFileUrl, setExistingFootprintFileUrl] = useState<string | null>(null);
  const [mainVectorSymFailed, setMainVectorSymFailed] = useState(false);
  const [mainVectorFpFailed, setMainVectorFpFailed] = useState(false);
  const [stepFile, setStepFile] = useState<File | null>(null);
  const [existingStepUrl, setExistingStepUrl] = useState<string | null>(null);
  const [clearMainStepFile, setClearMainStepFile] = useState(false);

  const mainVectorErrorSym = useCallback(() => setMainVectorSymFailed(true), []);
  const mainVectorErrorFp = useCallback(() => setMainVectorFpFailed(true), []);
  const noopVectorError = useCallback(() => {}, []);

  const componentImagePreviewUrl = useMemo(() => {
    if (componentImage) return URL.createObjectURL(componentImage);
    return existingComponentImageUrl;
  }, [componentImage, existingComponentImageUrl]);

  const symbolPreviewObjectUrl = useMemo(() => {
    if (symbolPreview) return URL.createObjectURL(symbolPreview);
    return existingSymbolPreviewUrl;
  }, [symbolPreview, existingSymbolPreviewUrl]);

  const footprintPreviewObjectUrl = useMemo(() => {
    if (footprintPreview) return URL.createObjectURL(footprintPreview);
    return existingFootprintPreviewUrl;
  }, [footprintPreview, existingFootprintPreviewUrl]);

  const mainPinNameMap = useMemo(() => {
    if (!mainSymText) return {};
    return extractPinNameMap(mainSymText, mpn || name || undefined);
  }, [mainSymText, mpn, name]);

  // If editing an existing component with remote .kicad_sym URL, load pin names for live footprint preview
  useEffect(() => {
    let cancelled = false;
    if (mainSymText || !existingSymbolFileUrl) return;
    fetchKiCadText(existingSymbolFileUrl)
      .then((txt) => {
        if (!cancelled) setMainSymText(txt);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [existingSymbolFileUrl, mainSymText]);

  // Package Variants State
  const [packageDrafts, setPackageDrafts] = useState<PackageDraft[]>([]);
  const [removedPackages, setRemovedPackages] = useState<RemovedPackageRef[]>([]);
  const [packagesByComponent, setPackagesByComponent] = useState<Record<string, ComponentPackageRecord[]>>({});
  const [catalogCategoryFilter, setCatalogCategoryFilter] = useState<string>('All');
  
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [components, setComponents] = useState<ComponentRecord[]>([]);

  // Crop State
  const [cropTarget, setCropTarget] = useState<CropTarget>(null);
  const [cropImageSrc, setCropImageSrc] = useState<string>('');

  // Edit State
  const [editingComponentId, setEditingComponentId] = useState<string | number | null>(null);

  // Requests State
  const [requests, setRequests] = useState<ComponentRequestRecord[]>([]);
  const [requestFilter, setRequestFilter] = useState<'all' | 'pending' | 'completed'>('all');

  // Completion & Gerber Delivery Modal State
  const [completingReq, setCompletingReq] = useState<ComponentRequestRecord | null>(null);
  const [completionType, setCompletionType] = useState<'project' | 'component'>('component');
  const [selectedComponentId, setSelectedComponentId] = useState<string | number | ''>('');
  const [gerberFile, setGerberFile] = useState<File | null>(null);
  const [gerberUrlInput, setGerberUrlInput] = useState('');
  const [manufacturingNotes, setManufacturingNotes] = useState('');
  const [isSubmittingCompletion, setIsSubmittingCompletion] = useState(false);
  const [completionError, setCompletionError] = useState('');
  const [completionSuccess, setCompletionSuccess] = useState('');
  const [isSyncingSequence, setIsSyncingSequence] = useState(false);

  // Helper to compute the lowest available positive integer ID gap
  const getLowestAvailableId = (items: ComponentRecord[]): number => {
    const existingSet = new Set(
      items
        .map((item) => Number(item.id))
        .filter((n) => Number.isInteger(n) && n > 0)
    );
    let candidate = 1;
    while (existingSet.has(candidate)) {
      candidate++;
    }
    return candidate;
  };

  useEffect(() => {
    fetchComponents();
    fetchRequests();
  }, []);

  const fetchComponents = async () => {
    const { data } = await supabase.from('components').select('*').order('id', { ascending: false });
    if (data) {
      setComponents(data as ComponentRecord[]);
    }

    // Load package variants map gracefully (backward compatible if migration hasn't run yet)
    try {
      const { data: pkgData, error: pkgError } = await supabase
        .from('component_packages')
        .select('*')
        .order('id', { ascending: true });
      if (!pkgError && pkgData) {
        const grouped: Record<string, ComponentPackageRecord[]> = {};
        (pkgData as ComponentPackageRecord[]).forEach((pkg) => {
          const key = String(pkg.component_id);
          if (!grouped[key]) grouped[key] = [];
          grouped[key].push(pkg);
        });
        setPackagesByComponent(grouped);
      }
    } catch (pkgErr) {
      console.warn('component_packages fetch note:', pkgErr);
    }
  };

  const fetchRequests = async () => {
    const { data } = await supabase.from('component_requests').select('*').order('id', { ascending: false });
    if (data) {
      setRequests(data as ComponentRequestRecord[]);
    }
  };

  const isPcbProjectRequest = (req: ComponentRequestRecord) => {
    return (
      req.component_name.toLowerCase().includes('[pcb project]') ||
      req.component_name.toLowerCase().includes('project') ||
      Boolean(req.description && req.description.includes('Client / Company:'))
    );
  };

  const getGerberUrl = (req: ComponentRequestRecord): string | null => {
    if (req.component_link && (req.component_link.toLowerCase().endsWith('.zip') || req.component_link.toLowerCase().includes('gerber'))) {
      return req.component_link;
    }
    if (req.description) {
      const match =
        req.description.match(/\[Gerber Files\]:\s*([^\s\n\r]+)/i) ||
        req.description.match(/\[Gerber Download\]:\s*([^\s\n\r]+)/i);
      if (match) return match[1];
    }
    if (req.file_url && req.file_url.toLowerCase().endsWith('.zip') && req.file_url.toLowerCase().includes('gerber')) {
      return req.file_url;
    }
    return null;
  };

  const getMatchedComponent = (req: ComponentRequestRecord): ComponentRecord | null => {
    const cleanName = req.component_name
      .toLowerCase()
      .replace(/^\[component\]\s*/i, '')
      .replace(/^\[pcb project\]\s*/i, '')
      .trim();
    if (!cleanName) return null;
    return (
      components.find((c) => {
        const cName = c.name.toLowerCase().trim();
        return cName === cleanName || cleanName.includes(cName) || cName.includes(cleanName);
      }) || null
    );
  };

  const handleFileSelectForCrop = (e: React.ChangeEvent<HTMLInputElement>, target: CropTarget) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      if (target?.type === 'componentImage') {
        setRawComponentImage(file);
      }
      const reader = new FileReader();
      reader.addEventListener('load', () => {
        setCropImageSrc(reader.result?.toString() || '');
        setCropTarget(target);
      });
      reader.readAsDataURL(file);
      e.target.value = ''; // reset so same file can trigger change
    }
  };

  const handleDirectPhotoAutoProcess = async (file: File) => {
    setRawComponentImage(file);
    if (keepOriginalBg) {
      setComponentImage(file);
      return;
    }
    setIsProcessingPhoto(true);
    try {
      const processed = await removeWhiteBackgroundAuto(file, {
        tolerance: 32,
        paddingRatio: 0.08,
      });
      setComponentImage(processed);
    } finally {
      setIsProcessingPhoto(false);
    }
  };

  const handleToggleKeepOriginalBg = async (checked: boolean) => {
    setKeepOriginalBg(checked);
    if (!rawComponentImage) return;
    if (checked) {
      setComponentImage(rawComponentImage);
      return;
    }
    setIsProcessingPhoto(true);
    try {
      const processed = await removeWhiteBackgroundAuto(rawComponentImage, {
        tolerance: 32,
        paddingRatio: 0.08,
      });
      setComponentImage(processed);
    } finally {
      setIsProcessingPhoto(false);
    }
  };

  const handleDirectCadPreviewUpload = async (file: File, kind: 'symbol' | 'footprint') => {
    if (kind === 'symbol') setIsProcessingSymPreview(true);
    else setIsProcessingFpPreview(true);
    try {
      const processed = await processCadPreviewImageAuto(file, kind, { paddingRatio: 0.08 });
      if (kind === 'symbol') setSymbolPreview(processed);
      else setFootprintPreview(processed);
    } finally {
      if (kind === 'symbol') setIsProcessingSymPreview(false);
      else setIsProcessingFpPreview(false);
    }
  };

  const handleMainSymbolFileChange = async (file: File | null) => {
    setSymbolFile(file);
    setMainVectorSymFailed(false);
    if (!file) {
      setMainSymText(null);
      return;
    }
    try {
      const txt = await file.text();
      setMainSymText(txt);
    } catch {
      setMainSymText(null);
    }
  };

  const handleMainFootprintFileChange = async (file: File | null) => {
    setFootprintFile(file);
    setMainVectorFpFailed(false);
    if (!file) {
      setMainFpText(null);
      return;
    }
    try {
      const txt = await file.text();
      setMainFpText(txt);
    } catch {
      setMainFpText(null);
    }
  };

  const handlePkgSymbolFileChange = async (localKey: string, file: File | null) => {
    if (!file) {
      updatePackageDraft(localKey, { symbolFile: null, symbolText: null });
      return;
    }
    try {
      const txt = await file.text();
      updatePackageDraft(localKey, { symbolFile: file, symbolText: txt, clearSymbolFile: false });
    } catch {
      updatePackageDraft(localKey, { symbolFile: file, symbolText: null, clearSymbolFile: false });
    }
  };

  const handlePkgFootprintFileChange = async (localKey: string, file: File | null) => {
    if (!file) {
      updatePackageDraft(localKey, { footprintFile: null, footprintText: null });
      return;
    }
    try {
      const txt = await file.text();
      updatePackageDraft(localKey, { footprintFile: file, footprintText: txt });
    } catch {
      updatePackageDraft(localKey, { footprintFile: file, footprintText: null });
    }
  };

  const handleCropApply = (croppedFile: File) => {
    if (!cropTarget) return;
    if (cropTarget.type === 'componentImage') setComponentImage(croppedFile);
    if (cropTarget.type === 'symbolPreview') setSymbolPreview(croppedFile);
    if (cropTarget.type === 'footprintPreview') setFootprintPreview(croppedFile);
    if (cropTarget.type === 'packageFootprintPreview') {
      setPackageDrafts((prev) =>
        prev.map((pkg) =>
          pkg.localKey === cropTarget.localKey
            ? { ...pkg, footprintPreviewFile: croppedFile }
            : pkg
        )
      );
    }
    if (cropTarget.type === 'packageSymbolPreview') {
      setPackageDrafts((prev) =>
        prev.map((pkg) =>
          pkg.localKey === cropTarget.localKey
            ? { ...pkg, symbolPreviewFile: croppedFile, clearSymbolPreview: false }
            : pkg
        )
      );
    }
    setCropTarget(null);
    setCropImageSrc('');
  };

  const addSpecDraft = (presetKey = '') => {
    setSpecDrafts((prev) => [
      ...prev,
      {
        localKey: `spec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        key: presetKey,
        value: '',
      },
    ]);
  };

  const updateSpecDraft = (localKey: string, updates: Partial<SpecDraft>) => {
    setSpecDrafts((prev) =>
      prev.map((s) => (s.localKey === localKey ? { ...s, ...updates } : s))
    );
  };

  const removeSpecDraft = (localKey: string) => {
    setSpecDrafts((prev) => prev.filter((s) => s.localKey !== localKey));
  };

  const addPackageDraft = () => {
    setPackageDrafts((prev) => [
      ...prev,
      {
        localKey: `pkg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        package_name: '',
        mounting_type: '',
        pin_count: '',
        pitch_mm: '',
        dimensions: '',
        footprintPreviewFile: null,
        footprintFile: null,
        symbolPreviewFile: null,
        symbolFile: null,
        stepFile: null,
      },
    ]);
  };

  const updatePackageDraft = (localKey: string, updates: Partial<PackageDraft>) => {
    setPackageDrafts((prev) =>
      prev.map((pkg) => (pkg.localKey === localKey ? { ...pkg, ...updates } : pkg))
    );
  };

  const removePackageDraft = (draft: PackageDraft) => {
    if (draft.id !== undefined && draft.id !== null) {
      setRemovedPackages((prev) => [
        ...prev,
        {
          id: draft.id as number | string,
          urls: [
            draft.existing_footprint_preview_url,
            draft.existing_footprint_file_url,
            draft.existing_symbol_preview_url,
            draft.existing_symbol_file_url,
            draft.existing_step_file_url,
          ],
        },
      ]);
    }
    setPackageDrafts((prev) => prev.filter((pkg) => pkg.localKey !== draft.localKey));
  };

  const handleQuickCategoryChange = async (comp: ComponentRecord, newCategory: string) => {
    let secret = adminSecret || process.env.NEXT_PUBLIC_ADMIN_SECRET || '';
    if (secret !== process.env.NEXT_PUBLIC_ADMIN_SECRET) {
      const entered = window.prompt('Enter Admin Secret Key to update category:');
      if (entered !== process.env.NEXT_PUBLIC_ADMIN_SECRET) {
        if (entered !== null) window.alert('Incorrect Admin Secret Key.');
        return;
      }
      secret = entered;
      setAdminSecret(entered);
    }

    try {
      const { error } = await supabase
        .from('components')
        .update({ category: newCategory })
        .eq('id', comp.id);
      if (error) throw error;

      setComponents((prev) =>
        prev.map((item) => (item.id === comp.id ? { ...item, category: newCategory } : item))
      );
      if (editingComponentId === comp.id) {
        setCategory(newCategory);
      }
      setMessage(`Updated category for "${comp.name}" to ${newCategory}.`);
    } catch (err: unknown) {
      window.alert(err instanceof Error ? err.message : 'Failed to update category.');
    }
  };

  const extractPath = (url: string | null | undefined) => {
    if (!url) return null;
    const parts = url.split('/pcb_components/');
    return parts.length > 1 ? decodeURIComponent(parts[1].split('?')[0]) : null;
  };

  const handleDeleteComponent = async (comp: ComponentRecord) => {
    const secret = window.prompt('Enter Delete Secret Code:');
    if (secret !== process.env.NEXT_PUBLIC_DELETE_SECRET_CODE) {
      window.alert('Incorrect Secret Code');
      return;
    }

    if (window.confirm(`Are you sure you want to permanently delete ${comp.name} and all its package files?`)) {
      try {
        const allUrls: Array<string | null | undefined> = [
          comp.component_image_url,
          comp.symbol_preview_url,
          comp.footprint_preview_url,
          comp.symbol_file_url,
          comp.footprint_file_url,
          comp.step_file_url,
        ];

        // Collect all associated package variant file URLs from DB before deleting
        try {
          const { data: pkgRows, error: pkgFetchErr } = await supabase
            .from('component_packages')
            .select('*')
            .eq('component_id', comp.id);

          if (!pkgFetchErr && pkgRows) {
            (pkgRows as ComponentPackageRecord[]).forEach((pkg) => {
              allUrls.push(
                pkg.symbol_preview_url,
                pkg.footprint_preview_url,
                pkg.symbol_file_url,
                pkg.footprint_file_url,
                pkg.step_file_url
              );
            });
          }
        } catch (pkgErr) {
          console.warn('Package cleanup fetch note:', pkgErr);
        }

        const paths = Array.from(
          new Set(allUrls.map((u) => extractPath(u)).filter(Boolean) as string[])
        );

        if (paths.length > 0) {
          await supabase.storage.from('pcb_components').remove(paths);
        }

        const { error } = await supabase.from('components').delete().eq('id', comp.id);
        if (error) throw error;

        // Auto-sync sequence in background to keep Postgres sequence aligned
        fetch('/api/reset-sequence', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            table: 'components',
            adminSecret: secret,
          }),
        }).catch((e) => console.warn('Background sequence sync notice:', e));

        window.alert(`Component #${comp.id} deleted successfully! (ID sequence updated)`);
        
        if (editingComponentId === comp.id) {
          resetForm();
        }
        fetchComponents();
      } catch (err: unknown) {
        if (err instanceof Error) {
          window.alert(`Error: ${err.message}`);
        } else {
          window.alert('An unknown error occurred.');
        }
      }
    }
  };

  const handleSyncSequence = async () => {
    setIsSyncingSequence(true);
    let secret = adminSecret || process.env.NEXT_PUBLIC_ADMIN_SECRET || '';
    if (!secret) {
      const enteredSecret = window.prompt('Enter Admin Secret Key to sync sequence:');
      if (!enteredSecret) {
        setIsSyncingSequence(false);
        return;
      }
      secret = enteredSecret;
      setAdminSecret(enteredSecret);
    }

    try {
      const res = await fetch('/api/reset-sequence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          table: 'components',
          adminSecret: secret,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to sync sequence');

      await fetchComponents();
      window.alert(
        `✓ Sequence Synchronized!\n\nMax Existing ID: ${data.maxId}\nNext Available Gap ID: #${data.lowestAvailableId}\n\nAny deleted ID gaps will now be reused sequentially.`
      );
    } catch (err: unknown) {
      window.alert(err instanceof Error ? err.message : 'Error syncing sequence');
    } finally {
      setIsSyncingSequence(false);
    }
  };

  const mapPackageToDraft = (pkg: ComponentPackageRecord): PackageDraft => ({
    localKey: `existing_${pkg.id}`,
    id: pkg.id,
    package_name: pkg.package_name,
    mounting_type: pkg.mounting_type || '',
    pin_count: pkg.pin_count !== null && pkg.pin_count !== undefined ? String(pkg.pin_count) : '',
    pitch_mm: pkg.pitch_mm || '',
    dimensions: pkg.dimensions || '',
    existing_footprint_preview_url: pkg.footprint_preview_url,
    existing_footprint_file_url: pkg.footprint_file_url,
    existing_symbol_preview_url: pkg.symbol_preview_url,
    existing_symbol_file_url: pkg.symbol_file_url,
    existing_step_file_url: pkg.step_file_url,
    footprintPreviewFile: null,
    footprintFile: null,
    symbolPreviewFile: null,
    symbolFile: null,
    stepFile: null,
  });

  const handleEditComponent = async (comp: ComponentRecord) => {
    setName(comp.name);
    setCategory(normalizeCategory(comp.category));
    setMpn(comp.mpn || '');
    setManufacturer(comp.manufacturer || '');
    setMountingType(normalizeMountingType(comp.mounting_type));
    setPinCount(comp.pin_count !== null && comp.pin_count !== undefined ? String(comp.pin_count) : '');
    setDatasheetUrl(comp.datasheet_url || '');
    setKicadVersion(comp.kicad_version || 'KiCad 8+');
    setIsVerified(comp.is_verified !== false);
    setDescription(comp.description || '');
    setTags(comp.tags || '');
    setExistingStepUrl(comp.step_file_url || null);
    setClearMainStepFile(false);
    setEditingComponentId(comp.id);

    const parsedSpecs = normalizeSpecs(comp.specs);
    setSpecDrafts(
      Object.entries(parsedSpecs).map(([k, v], i) => ({
        localKey: `existing_spec_${i}_${Date.now()}`,
        key: k,
        value: v,
      }))
    );
    
    setComponentImage(null);
    setRawComponentImage(null);
    setKeepOriginalBg(false);
    setExistingComponentImageUrl(comp.component_image_url || null);
    setSymbolPreview(null);
    setFootprintPreview(null);
    setExistingSymbolPreviewUrl(comp.symbol_preview_url || null);
    setExistingFootprintPreviewUrl(comp.footprint_preview_url || null);
    setSymbolFile(null);
    setFootprintFile(null);
    setMainSymText(null);
    setMainFpText(null);
    setExistingSymbolFileUrl(comp.symbol_file_url || null);
    setExistingFootprintFileUrl(comp.footprint_file_url || null);
    setMainVectorSymFailed(false);
    setMainVectorFpFailed(false);
    setStepFile(null);
    setRemovedPackages([]);
    setMessage('');
    setAdminSection('catalog');

    // Load existing package variants for this component
    const cachedPkgs = packagesByComponent[String(comp.id)] || [];
    setPackageDrafts(cachedPkgs.map(mapPackageToDraft));

    // Refresh from DB so edit always reflects the latest package rows
    try {
      const { data: freshPkgs, error: pkgErr } = await supabase
        .from('component_packages')
        .select('*')
        .eq('component_id', comp.id)
        .order('id', { ascending: true });
      if (!pkgErr && freshPkgs) {
        setPackageDrafts((freshPkgs as ComponentPackageRecord[]).map(mapPackageToDraft));
      }
    } catch (err) {
      console.warn('Edit packages fetch note:', err);
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resetForm = () => {
    setName('');
    setCategory('Other');
    setMpn('');
    setManufacturer('');
    setMountingType('Unspecified');
    setPinCount('');
    setDatasheetUrl('');
    setKicadVersion('KiCad 8+');
    setIsVerified(true);
    setDescription('');
    setTags('');
    setSpecDrafts([]);
    setComponentImage(null);
    setRawComponentImage(null);
    setKeepOriginalBg(false);
    setExistingComponentImageUrl(null);
    setSymbolPreview(null);
    setFootprintPreview(null);
    setExistingSymbolPreviewUrl(null);
    setExistingFootprintPreviewUrl(null);
    setSymbolFile(null);
    setFootprintFile(null);
    setMainSymText(null);
    setMainFpText(null);
    setExistingSymbolFileUrl(null);
    setExistingFootprintFileUrl(null);
    setMainVectorSymFailed(false);
    setMainVectorFpFailed(false);
    setStepFile(null);
    setExistingStepUrl(null);
    setClearMainStepFile(false);
    setPackageDrafts([]);
    setRemovedPackages([]);
    setEditingComponentId(null);
    setMessage('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage('');

    const secret = adminSecret || process.env.NEXT_PUBLIC_ADMIN_SECRET || '';
    if (secret !== process.env.NEXT_PUBLIC_ADMIN_SECRET) {
      setMessage('Error: Invalid admin secret.');
      setLoading(false);
      return;
    }

    // Validate package rows (skip completely empty draft rows, require name if any file/spec was entered)
    const activeDrafts = packageDrafts.filter(
      (pkg) =>
        pkg.id !== undefined ||
        pkg.package_name.trim() !== '' ||
        pkg.mounting_type.trim() !== '' ||
        pkg.pin_count.trim() !== '' ||
        pkg.pitch_mm.trim() !== '' ||
        pkg.dimensions.trim() !== '' ||
        pkg.footprintPreviewFile !== null ||
        pkg.footprintFile !== null ||
        pkg.symbolPreviewFile !== null ||
        pkg.symbolFile !== null ||
        pkg.stepFile !== null
    );
    const missingNamePkg = activeDrafts.find((pkg) => !pkg.package_name.trim());
    if (missingNamePkg) {
      setMessage('Error: Every added Package Variant must have a Package Name (e.g., SSOP, SOIC, DIP, VSOP).');
      setLoading(false);
      return;
    }

    try {
      let uploadOffset = 0;
      const uploadFile = async (file: File) => {
        const prefix = Date.now() + uploadOffset++;
        const fileName = `${prefix}_${file.name}`;
        const { error } = await supabase.storage.from('pcb_components').upload(fileName, file);
        if (error) throw error;
        const { data } = supabase.storage.from('pcb_components').getPublicUrl(fileName);
        return data.publicUrl;
      };

      const specsObject: Record<string, string> = {};
      specDrafts.forEach((s) => {
        const k = s.key.trim();
        const v = s.value.trim();
        if (k && v) specsObject[k] = v;
      });

      const parsedPinCount =
        pinCount.trim() && Number.isFinite(Number(pinCount))
          ? Math.max(1, Math.round(Number(pinCount)))
          : null;

      const payload: Partial<ComponentRecord> = {
        name,
        category: normalizeCategory(category),
        mpn: mpn.trim() || name.trim(),
        manufacturer: manufacturer.trim() || null,
        mounting_type: normalizeMountingType(mountingType),
        pin_count: parsedPinCount,
        datasheet_url: datasheetUrl.trim() || null,
        kicad_version: kicadVersion.trim() || 'KiCad 8+',
        is_verified: isVerified,
        specs: specsObject,
        description,
        tags,
      };

      if (componentImage) payload.component_image_url = await uploadFile(componentImage);
      if (symbolPreview) payload.symbol_preview_url = await uploadFile(symbolPreview);
      if (footprintPreview) payload.footprint_preview_url = await uploadFile(footprintPreview);
      if (symbolFile) payload.symbol_file_url = await uploadFile(symbolFile);
      if (footprintFile) payload.footprint_file_url = await uploadFile(footprintFile);
      if (stepFile) {
        payload.step_file_url = await uploadFile(stepFile);
      } else if (clearMainStepFile) {
        payload.step_file_url = null;
      }

      let targetComponentId: number | string;

      if (editingComponentId) {
        const { error } = await supabase.from('components').update(payload).eq('id', editingComponentId);
        if (error) throw error;
        targetComponentId = editingComponentId;
      } else {
        // Intelligently reuse the lowest available ID gap (e.g. if rows were deleted)
        const nextId = getLowestAvailableId(components);
        const insertPayload = {
          ...payload,
          id: nextId,
        };

        const { data: insertedRow, error: insertError } = await supabase
          .from('components')
          .insert([insertPayload])
          .select('id')
          .single();

        if (insertError) {
          console.warn('Explicit ID insert note (falling back to auto sequence):', insertError.message);
          const { data: fallbackRow, error: fallbackError } = await supabase
            .from('components')
            .insert([payload])
            .select('id')
            .single();
          if (fallbackError) throw fallbackError;
          targetComponentId = fallbackRow.id;
        } else {
          targetComponentId = insertedRow.id;
        }
      }

      // Sync Package Variants (delete removed, update existing, insert new)
      if (removedPackages.length > 0) {
        const idsToDelete = removedPackages.map((r) => r.id);
        const { error: delPkgErr } = await supabase
          .from('component_packages')
          .delete()
          .in('id', idsToDelete);
        if (delPkgErr) throw delPkgErr;

        const pathsToDelete = Array.from(
          new Set(
            removedPackages
              .flatMap((r) => r.urls)
              .map((u) => extractPath(u))
              .filter(Boolean) as string[]
          )
        );
        if (pathsToDelete.length > 0) {
          await supabase.storage.from('pcb_components').remove(pathsToDelete);
        }
      }

      for (const draft of activeDrafts) {
        const parsedPkgPins =
          draft.pin_count.trim() && Number.isFinite(Number(draft.pin_count))
            ? Math.max(1, Math.round(Number(draft.pin_count)))
            : null;

        const pkgPayload: Record<string, string | number | null> = {
          package_name: draft.package_name.trim(),
          mounting_type: draft.mounting_type.trim() || null,
          pin_count: parsedPkgPins,
          pitch_mm: draft.pitch_mm.trim() || null,
          dimensions: draft.dimensions.trim() || null,
        };

        if (draft.footprintPreviewFile) {
          pkgPayload.footprint_preview_url = await uploadFile(draft.footprintPreviewFile);
        } else if (draft.existing_footprint_preview_url !== undefined) {
          pkgPayload.footprint_preview_url = draft.existing_footprint_preview_url || null;
        }

        if (draft.footprintFile) {
          pkgPayload.footprint_file_url = await uploadFile(draft.footprintFile);
        } else if (draft.existing_footprint_file_url !== undefined) {
          pkgPayload.footprint_file_url = draft.existing_footprint_file_url || null;
        }

        if (draft.symbolPreviewFile) {
          pkgPayload.symbol_preview_url = await uploadFile(draft.symbolPreviewFile);
        } else if (draft.clearSymbolPreview) {
          pkgPayload.symbol_preview_url = null;
        } else if (draft.existing_symbol_preview_url !== undefined) {
          pkgPayload.symbol_preview_url = draft.existing_symbol_preview_url || null;
        }

        if (draft.symbolFile) {
          pkgPayload.symbol_file_url = await uploadFile(draft.symbolFile);
        } else if (draft.clearSymbolFile) {
          pkgPayload.symbol_file_url = null;
        } else if (draft.existing_symbol_file_url !== undefined) {
          pkgPayload.symbol_file_url = draft.existing_symbol_file_url || null;
        }

        if (draft.stepFile) {
          pkgPayload.step_file_url = await uploadFile(draft.stepFile);
        } else if (draft.clearStepFile) {
          pkgPayload.step_file_url = null;
        } else if (draft.existing_step_file_url !== undefined) {
          pkgPayload.step_file_url = draft.existing_step_file_url || null;
        }

        if (draft.id !== undefined && draft.id !== null) {
          const { error: updPkgErr } = await supabase
            .from('component_packages')
            .update(pkgPayload)
            .eq('id', draft.id);
          if (updPkgErr) throw updPkgErr;
        } else {
          const { error: insPkgErr } = await supabase
            .from('component_packages')
            .insert([{ ...pkgPayload, component_id: targetComponentId }]);
          if (insPkgErr) throw insPkgErr;
        }
      }

      const pkgCountMsg =
        activeDrafts.length > 0 ? ` with ${activeDrafts.length} package variant(s)` : '';

      setMessage(
        editingComponentId
          ? `Component updated successfully${pkgCountMsg}! 🎉`
          : `Component created successfully with ID #${targetComponentId}${pkgCountMsg}! 🎉`
      );

      resetForm();
      fetchComponents();
    } catch (err: unknown) {
      if (err instanceof Error) {
        setMessage(`Error: ${err.message}`);
      } else {
        setMessage('An unknown error occurred.');
      }
    }
    setLoading(false);
  };

  // Open Completion Modal for Gerber Files or Direct Component Link
  const openCompletionModal = (req: ComponentRequestRecord) => {
    const isProject = isPcbProjectRequest(req);
    const existingGerber = getGerberUrl(req);
    const matched = getMatchedComponent(req);

    setCompletingReq(req);
    setCompletionType(isProject ? 'project' : 'component');
    setGerberFile(null);
    setGerberUrlInput(existingGerber || '');
    setManufacturingNotes(
      '2-Layer FR4 1.6mm thickness, 1oz Copper, Green solder mask, White silkscreen, Lead-Free HASL finish. 100% Design Rule Check (DRC) passed. Ready for immediate production on JLC PCB / Lion Circuits / PCBWay.'
    );
    setSelectedComponentId(matched ? matched.id : '');
    setCompletionError('');
    setCompletionSuccess('');
  };

  // Execute Completion Submission & File Upload
  const handleExecuteCompletion = async () => {
    if (!completingReq) return;
    setIsSubmittingCompletion(true);
    setCompletionError('');
    setCompletionSuccess('');

    const secret = adminSecret || process.env.NEXT_PUBLIC_ADMIN_SECRET || '';
    if (!secret) {
      setCompletionError('Admin Secret Key is required to confirm completion and send emails.');
      setIsSubmittingCompletion(false);
      return;
    }

    try {
      let finalGerberUrl = gerberUrlInput.trim();

      // 1. If designer uploaded a Gerber ZIP archive, upload it to Supabase Storage
      if (completionType === 'project' && gerberFile) {
        const sanitizedName = gerberFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const fileName = `gerbers/${Date.now()}_${sanitizedName}`;

        let uploadError: Error | null = null;
        let bucketUsed = 'pcb_components';

        // Try pcb_components first
        const { error: err1 } = await supabase.storage.from('pcb_components').upload(fileName, gerberFile, {
          contentType: 'application/zip',
          upsert: true,
        });

        if (err1) {
          // Fallback to request_files bucket
          const { error: err2 } = await supabase.storage.from('request_files').upload(fileName, gerberFile, {
            contentType: 'application/zip',
            upsert: true,
          });
          if (err2) {
            uploadError = new Error(`Storage upload failed: ${err2.message}`);
          } else {
            bucketUsed = 'request_files';
          }
        }

        if (uploadError) {
          throw uploadError;
        }

        const { data: publicData } = supabase.storage.from(bucketUsed).getPublicUrl(fileName);
        finalGerberUrl = publicData.publicUrl;
      }

      // 2. Call /api/complete-request with direct component link or Gerber download URL
      const res = await fetch('/api/complete-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId: completingReq.id,
          adminSecret: secret,
          requestType: completionType,
          componentName: completingReq.component_name,
          userEmail: completingReq.user_email,
          componentId: selectedComponentId || undefined,
          gerberUrl: finalGerberUrl || undefined,
          gerberFileName: gerberFile?.name,
          manufacturingNotes: completionType === 'project' ? manufacturingNotes : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to complete request');

      await fetchRequests();

      const cleanedCount = data.storageCleanup?.filesDeleted || 0;
      const cleanupNotice = cleanedCount > 0 ? ` (${cleanedCount} physical storage file(s) wiped to optimize free tier)` : '';

      setCompletionSuccess(
        completionType === 'project'
          ? `✓ Project completed! Delivered to ${completingReq.user_email || 'client'} & storage freed up${cleanupNotice} 🚀`
          : `✓ Component completed! Direct link dispatched & storage cleaned${cleanupNotice} 📧`
      );

      setTimeout(() => {
        setCompletingReq(null);
      }, 1600);
    } catch (err: unknown) {
      setCompletionError(err instanceof Error ? err.message : 'An error occurred during completion.');
    } finally {
      setIsSubmittingCompletion(false);
    }
  };

  const handleDateExtension = async (req: ComponentRequestRecord) => {
    if (!req.user_email) {
      window.alert('No client email associated with this request.');
      return;
    }
    const defaultDate = new Date();
    defaultDate.setDate(defaultDate.getDate() + 5);
    const proposedDate = window.prompt(
      `Propose new completion date for "${req.component_name}" (YYYY-MM-DD):`,
      defaultDate.toISOString().split('T')[0]
    );
    if (!proposedDate) return;

    try {
      const res = await fetch('/api/extend-deadline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId: req.id,
          clientEmail: req.user_email,
          projectName: req.component_name,
          proposedDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to dispatch date extension');
      window.alert(`✓ Timeline update email sent to ${req.user_email} (Proposed Date: ${proposedDate})`);
      fetchRequests();
    } catch (err: unknown) {
      window.alert(err instanceof Error ? err.message : 'Error sending timeline update');
    }
  };

  const handlePrefillUpload = (req: ComponentRequestRecord) => {
    const cleanName = req.component_name.replace(/^\[(PCB Project|Component)\]\s*/i, '');
    setName(cleanName);
    let desc = req.description ? `Requested by ${req.user_email || 'user'}: ${req.description}` : `Requested by ${req.user_email || 'user'}`;
    if (req.component_link) {
      desc = desc ? `${desc}\n\nReference Link: ${req.component_link}` : `Reference Link: ${req.component_link}`;
    }
    setDescription(desc);
    setTags('Requested');
    setAdminSection('catalog');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteRequest = async (req: ComponentRequestRecord) => {
    const secret = window.prompt('Enter Delete Secret Code:');
    if (secret !== process.env.NEXT_PUBLIC_DELETE_SECRET_CODE) {
      window.alert('Incorrect Secret Code');
      return;
    }

    if (window.confirm(`Delete request for "${req.component_name}"?`)) {
      try {
        if (req.file_url) {
          const parts = req.file_url.split('/request_files/');
          if (parts.length > 1) {
            await supabase.storage.from('request_files').remove([parts[1]]);
          }
        }

        const { error } = await supabase.from('component_requests').delete().eq('id', req.id);
        if (error) throw error;

        window.alert('Request deleted successfully.');
        fetchRequests();
      } catch (err: unknown) {
        if (err instanceof Error) {
          window.alert(`Error: ${err.message}`);
        } else {
          window.alert('An unknown error occurred.');
        }
      }
    }
  };

  const filteredAdminComponents = components.filter((comp) => {
    if (catalogCategoryFilter === 'All') return true;
    return normalizeCategory(comp.category) === catalogCategoryFilter;
  });

  const pendingRequestsCount = requests.filter(r => r.status !== 'Completed').length;
  const filteredRequests = requests.filter(r => {
    if (requestFilter === 'pending') return r.status !== 'Completed';
    if (requestFilter === 'completed') return r.status === 'Completed';
    return true;
  });

  return (
    <div className="max-w-[1440px] mx-auto py-14 px-6 sm:px-12 relative z-10">
      {/* CROP MODAL */}
      {cropTarget && (
        <ImageCropModal
          imageSrc={cropImageSrc}
          aspectRatio={1}
          mode={
            cropTarget.type === 'symbolPreview' || cropTarget.type === 'packageSymbolPreview'
              ? 'symbol'
              : cropTarget.type === 'footprintPreview' || cropTarget.type === 'packageFootprintPreview'
              ? 'footprint'
              : 'photo'
          }
          initialKeepOriginalBg={cropTarget.type === 'componentImage' ? keepOriginalBg : false}
          onApply={handleCropApply}
          onCancel={() => {
            setCropTarget(null);
            setCropImageSrc('');
          }}
        />
      )}

      {/* COMPLETION & GERBER DELIVERY MODAL */}
      {completingReq && (
        <div className="fixed inset-0 bg-[#141413]/75 z-50 flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-[#FFFFFF] rounded-sm max-w-xl w-full p-6 sm:p-8 border border-[#E6E5E0] relative my-8">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#E6E5E0] pb-4 mb-6">
              <div>
                <span className="text-xs font-medium uppercase tracking-wider text-[#141413] bg-[#FAF9F7] px-3 py-1 rounded-sm border border-[#E6E5E0]">
                  {completionType === 'project' ? '⚡ PCB Project Delivery' : '🧩 Component Fulfillment'}
                </span>
                <h3 className="text-xl sm:text-2xl font-medium text-[#141413] mt-2">
                  {completionType === 'project' ? 'Deliver Gerber Files & Notify Client' : 'Complete & Send Direct Link'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCompletingReq(null)}
                className="w-9 h-9 rounded-sm bg-[#FAF9F7] hover:bg-[#F3F2EE] text-[#6E6D68] hover:text-[#141413] flex items-center justify-center text-lg font-medium transition-colors"
              >
                &times;
              </button>
            </div>

            {/* Type Toggle Pills */}
            <div className="flex bg-[#FAF9F7] p-1.5 rounded-sm mb-6 border border-[#E6E5E0]">
              <button
                type="button"
                onClick={() => setCompletionType('project')}
                className={`flex-1 py-2 px-3 rounded-sm text-xs font-medium transition-colors ${
                  completionType === 'project' ? 'bg-[#FFFFFF] text-[#141413] ' : 'text-[#6E6D68] hover:text-[#141413]'
                }`}
              >
                ⚡ PCB Project Design (Gerber ZIP)
              </button>
              <button
                type="button"
                onClick={() => setCompletionType('component')}
                className={`flex-1 py-2 px-3 rounded-sm text-xs font-medium transition-colors ${
                  completionType === 'component' ? 'bg-[#FFFFFF] text-[#141413] ' : 'text-[#6E6D68] hover:text-[#141413]'
                }`}
              >
                🧩 Component (Symbol & Footprint)
              </button>
            </div>

            {/* Target Client Info */}
            <div className="bg-[#FFFFFF] rounded-sm p-4 mb-6 border border-[#E6E5E0] text-sm space-y-1">
              <div className="flex justify-between">
                <span className="font-semibold text-[#6E6D68]">Request:</span>
                <span className="font-medium text-[#141413]">{completingReq.component_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-[#6E6D68]">Recipient Email:</span>
                <span className="font-medium text-[#141413]">{completingReq.user_email || 'None provided'}</span>
              </div>
            </div>

            {/* FORM BODY FOR PCB PROJECT */}
            {completionType === 'project' && (
              <div className="space-y-5 mb-6">
                
                {/* 1. Gerber ZIP Archive Upload */}
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-[#6E6D68] mb-2">
                    Upload Final Gerber Files (.ZIP) <span className="text-[#BA1A1A]">*</span>
                  </label>
                  
                  <div className="relative border-2 border-dashed border-[#E6E5E0] hover:border-[#141413] bg-[#FFFFFF] rounded-sm p-6 text-center transition-colors group">
                    <input
                      type="file"
                      accept=".zip,application/zip,application/x-zip-compressed"
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          setGerberFile(e.target.files[0]);
                        }
                      }}
                      className="absolute inset-0 opacity-0 cursor-pointer"
                    />
                    
                    {gerberFile ? (
                      <div className="flex items-center justify-center gap-3">
                        <span className="text-3xl">📦</span>
                        <div className="text-left">
                          <p className="font-medium text-[#141413] text-sm">{gerberFile.name}</p>
                          <p className="text-xs text-[#6E6D68]">{(gerberFile.size / 1024 / 1024).toFixed(2)} MB • Ready to Upload</p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setGerberFile(null);
                          }}
                          className="text-xs bg-red-100 hover:bg-red-200 text-[#BA1A1A] font-medium px-2 py-1 rounded-sm ml-2"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <div>
                        <span className="text-3xl block mb-2">📁</span>
                        <p className="text-sm font-medium text-[#6E6D68] group-hover:text-[#141413]">
                          Click to select Gerber ZIP Archive
                        </p>
                        <p className="text-xs text-[#6E6D68] mt-1">Accepts .zip with copper, mask, drill, and outline layers</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. Or Enter Hosted Gerber URL */}
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-[#6E6D68] mb-1.5">
                    Or Existing Gerber URL (Optional if file uploaded)
                  </label>
                  <input
                    type="url"
                    value={gerberUrlInput}
                    onChange={(e) => setGerberUrlInput(e.target.value)}
                    placeholder="https://.../gerber_package.zip"
                    className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-4 py-3 text-sm text-[#141413] font-medium focus:ring-2 focus:ring-[#C84628] outline-none"
                  />
                  <p className="text-[11px] text-[#6E6D68] mt-1">
                    The email button will be named <strong>&quot;Download Gerber Files&quot;</strong> and link directly to this file.
                  </p>
                </div>

                {/* 3. Manufacturing Specifications */}
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-[#6E6D68] mb-1.5">
                    Manufacturing &amp; Layer Specifications
                  </label>
                  <textarea
                    rows={3}
                    value={manufacturingNotes}
                    onChange={(e) => setManufacturingNotes(e.target.value)}
                    placeholder="2-Layer FR4 1.6mm, 1oz Copper, Green solder mask, White silkscreen, Lead-Free HASL..."
                    className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-4 py-3 text-sm text-[#141413] font-medium focus:ring-2 focus:ring-[#C84628] outline-none"
                  ></textarea>
                </div>

              </div>
            )}

            {/* FORM BODY FOR COMPONENT */}
            {completionType === 'component' && (
              <div className="space-y-5 mb-6">
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-[#6E6D68] mb-2">
                    Link Published Component in Catalog <span className="text-[#BA1A1A]">*</span>
                  </label>
                  <select
                    value={selectedComponentId}
                    onChange={(e) => setSelectedComponentId(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-4 py-3 text-sm text-[#141413] font-medium focus:ring-2 focus:ring-[#C84628] outline-none"
                  >
                    <option value="">-- Auto-detect by Request Name --</option>
                    {components.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} (ID: {c.id})
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-[#6E6D68] mt-1.5">
                    The notification email button will be named <strong>&quot;View Symbol &amp; Footprint&quot;</strong> and will take the user directly to the component detail page.
                  </p>
                </div>

                {selectedComponentId && (
                  <div className="bg-[#FAF9F7] border border-[#E6E5E0] rounded-sm p-3 text-xs text-[#141413] flex items-center justify-between">
                    <span>✓ Will link directly to: <strong>/components/{selectedComponentId}</strong></span>
                    <Link
                      href={`/components/${selectedComponentId}`}
                      target="_blank"
                      className="font-medium underline hover:text-[#141413]"
                    >
                      Preview &rarr;
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* Admin Secret Confirmation */}
            <div className="mb-6">
              <label className="block text-xs font-medium uppercase tracking-wider text-[#6E6D68] mb-1.5">
                Admin Secret Key <span className="text-[#BA1A1A]">*</span>
              </label>
              <input
                type="password"
                value={adminSecret}
                onChange={(e) => setAdminSecret(e.target.value)}
                placeholder="Enter secret key..."
                className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-4 py-3 text-sm text-[#141413] font-medium focus:ring-2 focus:ring-[#C84628] outline-none"
              />
            </div>

            {/* Status Feedback */}
            {completionError && (
              <div className="mb-5 p-4 rounded-sm bg-[#FAF9F7] border border-[#C84628] text-[#BA1A1A] text-sm font-medium">
                ⚠️ {completionError}
              </div>
            )}
            {completionSuccess && (
              <div className="mb-5 p-4 rounded-sm bg-[#FAF9F7] border border-[#E6E5E0] text-[#141413] text-sm font-medium">
                {completionSuccess}
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-3 justify-end pt-4 border-t border-[#E6E5E0]">
              <button
                type="button"
                onClick={() => setCompletingReq(null)}
                disabled={isSubmittingCompletion}
                className="px-5 py-2.5 rounded-sm text-sm font-medium text-[#6E6D68] hover:bg-[#FAF9F7] transition-colors"
              >
                Cancel
              </button>
              
              <button
                type="button"
                onClick={handleExecuteCompletion}
                disabled={isSubmittingCompletion}
                className="px-6 py-2.5 rounded-sm text-sm font-medium text-white bg-[#141413] hover:bg-[#141413]/90 transition-colors disabled:opacity-60 flex items-center gap-2"
              >
                {isSubmittingCompletion ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    <span>Uploading &amp; Dispatching...</span>
                  </>
                ) : (
                  <span>
                    {completionType === 'project' ? 'Deliver Gerber Files & Email Client 🚀' : 'Complete & Dispatch Link 📧'}
                  </span>
                )}
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Top Header */}
      <div className="text-center mb-8">
        <h1 className="text-4xl font-medium tracking-tight mb-3 text-[#141413]">Admin Control Center</h1>
        <p className="text-[#6E6D68] font-medium text-lg">Manage components, deliver Gerber files, and dispatch verified client notifications.</p>
      </div>

      {/* Navigation Tabs */}
      <div className="flex justify-center mb-10">
        <div className="inline-flex bg-[#FAF9F7] p-1.5 rounded-sm border border-[#E6E5E0]">
          <button
            type="button"
            onClick={() => setAdminSection('catalog')}
            className={`flex items-center gap-2 px-6 py-3 rounded-sm font-medium text-sm transition-colors ${adminSection === 'catalog' ? 'bg-[#FFFFFF] text-[#141413] ' : 'text-[#6E6D68] hover:text-[#141413]'}`}
          >
            <span>⚡ Component Catalog &amp; Upload</span>
            <span className="bg-[#F3F2EE] text-[#6E6D68] px-2 py-0.5 rounded-sm text-xs font-medium">{components.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setAdminSection('requests')}
            className={`flex items-center gap-2 px-6 py-3 rounded-sm font-medium text-sm transition-colors ${adminSection === 'requests' ? 'bg-[#FFFFFF] text-[#141413] ' : 'text-[#6E6D68] hover:text-[#141413]'}`}
          >
            <span>📬 User Requests</span>
            {pendingRequestsCount > 0 && (
              <span className="bg-[#141413] text-white px-2 py-0.5 rounded-sm text-xs font-medium">
                {pendingRequestsCount} Pending
              </span>
            )}
          </button>
        </div>
      </div>

      {message && (
        <div className={`p-5 rounded-sm mb-8 font-medium  border ${message.includes('Error') ? 'bg-[#FAF9F7] text-[#BA1A1A] border-[#C84628]' : 'bg-[#FAF9F7] text-[#141413] border-[#E6E5E0]'}`}>
          {message}
        </div>
      )}

      {/* TAB 1: CATALOG & UPLOAD */}
      {adminSection === 'catalog' && (
        <>
          <form onSubmit={handleSubmit} className="bg-[#FFFFFF] border border-[#E6E5E0] p-8 md:p-10 rounded-sm space-y-8 mb-16">
            <div className="flex items-center justify-between border-b border-[#E6E5E0] pb-5">
              <div>
                <h2 className="text-2xl font-medium text-[#141413]">
                  {editingComponentId ? '✏️ Edit Component' : '🚀 Deploy New Component'}
                </h2>
                <p className="text-[#6E6D68] text-sm mt-0.5">Publish KiCad symbols, footprints, and preview photos.</p>
              </div>
              {editingComponentId && (
                <span className="text-xs bg-[#FAF9F7] text-[#141413] font-medium px-3 py-1.5 rounded-sm uppercase tracking-wider">
                  Editing Mode (ID: {editingComponentId})
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-[#6E6D68] mb-3 tracking-wide uppercase">Component Name</label>
                <input type="text" value={name} onChange={e => setName(e.target.value)} required className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm p-4 text-[#141413] focus:ring-2 focus:ring-[#C84628] outline-none font-medium transition-colors" placeholder="e.g. ESP32-WROOM-32, CD74HC4067" />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#6E6D68] mb-3 tracking-wide uppercase">Category</label>
                <select
                  value={category}
                  onChange={e => setCategory(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm p-4 text-[#141413] focus:ring-2 focus:ring-[#C84628] outline-none font-medium transition-colors"
                >
                  {COMPONENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* ENGINEERING METADATA SECTION */}
            <div className="p-5 sm:p-6 rounded-sm bg-[#FFFFFF] border border-[#E6E5E0] space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E5E0] pb-3">
                <div>
                  <h3 className="text-base font-medium text-[#141413]">Engineering Metadata</h3>
                  <p className="text-xs text-[#6E6D68]">MPN, manufacturer, mounting style, datasheet, and KiCad compatibility.</p>
                </div>
                <label className="inline-flex items-center gap-2 bg-[#FFFFFF] border border-[#E6E5E0] px-3 py-1.5 rounded-sm cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isVerified}
                    onChange={(e) => setIsVerified(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 rounded"
                  />
                  <span className="text-xs font-medium text-[#141413]">✓ KiCad Verified</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#6E6D68] mb-1.5 uppercase tracking-wide">MPN (Part Number)</label>
                  <input
                    type="text"
                    value={mpn}
                    onChange={(e) => setMpn(e.target.value)}
                    placeholder="e.g. CD74HC4067SM96"
                    className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-3.5 py-2.5 text-sm text-[#141413] focus:ring-2 focus:ring-[#C84628] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6D68] mb-1.5 uppercase tracking-wide">Manufacturer</label>
                  <input
                    type="text"
                    value={manufacturer}
                    onChange={(e) => setManufacturer(e.target.value)}
                    placeholder="e.g. Texas Instruments"
                    className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-3.5 py-2.5 text-sm text-[#141413] font-medium focus:ring-2 focus:ring-[#C84628] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6D68] mb-1.5 uppercase tracking-wide">Mounting Type</label>
                  <select
                    value={mountingType}
                    onChange={(e) => setMountingType(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-3.5 py-2.5 text-sm font-medium text-[#141413] focus:ring-2 focus:ring-[#C84628] outline-none"
                  >
                    {MOUNTING_TYPES.map((mt) => (
                      <option key={mt} value={mt}>
                        {mt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6D68] mb-1.5 uppercase tracking-wide">Pin Count</label>
                  <input
                    type="number"
                    min={1}
                    value={pinCount}
                    onChange={(e) => setPinCount(e.target.value)}
                    placeholder="e.g. 24"
                    className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-3.5 py-2.5 text-sm text-[#141413] focus:ring-2 focus:ring-[#C84628] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6D68] mb-1.5 uppercase tracking-wide">KiCad Version</label>
                  <select
                    value={kicadVersion}
                    onChange={(e) => setKicadVersion(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-3.5 py-2.5 text-sm font-medium text-[#141413] focus:ring-2 focus:ring-[#C84628] outline-none"
                  >
                    {KICAD_VERSIONS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6D68] mb-1.5 uppercase tracking-wide">Datasheet URL (PDF)</label>
                  <input
                    type="url"
                    value={datasheetUrl}
                    onChange={(e) => setDatasheetUrl(e.target.value)}
                    placeholder="https://www.ti.com/lit/ds/..."
                    className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-3.5 py-2.5 text-sm text-[#141413] focus:ring-2 focus:ring-[#C84628] outline-none"
                  />
                </div>
              </div>
            </div>

            {/* DYNAMIC TECHNICAL SPECS BUILDER */}
            <div className="p-5 sm:p-6 rounded-sm bg-[#FFFFFF] border border-[#E6E5E0] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-medium text-[#141413]">
                    Technical Specifications <span className="text-[#6E6D68] font-medium text-xs">(Optional Key-Value JSONB)</span>
                  </h3>
                  <p className="text-xs text-[#6E6D68] mt-0.5">Shown in the component specification table and side-by-side compare modal.</p>
                </div>
                <button
                  type="button"
                  onClick={() => addSpecDraft('')}
                  className="px-3.5 py-2 bg-[#FFFFFF] hover:bg-[#141413] text-[#141413] hover:text-white border border-[#E6E5E0] font-medium rounded-sm text-xs transition-colors whitespace-nowrap self-start sm:self-auto"
                >
                  + Add Spec
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-[#6E6D68] mr-1">Quick presets:</span>
                {SPEC_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => addSpecDraft(preset)}
                    className="px-2.5 py-1 rounded-sm bg-[#FFFFFF] hover:bg-[#FAF9F7] text-[#6E6D68] hover:text-[#141413] border border-[#E6E5E0] text-[11px] font-medium transition-colors"
                  >
                    + {preset}
                  </button>
                ))}
              </div>

              {specDrafts.length > 0 && (
                <div className="space-y-2.5">
                  {specDrafts.map((spec) => (
                    <div key={spec.localKey} className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                      <input
                        type="text"
                        value={spec.key}
                        onChange={(e) => updateSpecDraft(spec.localKey, { key: e.target.value })}
                        placeholder="Spec Name (e.g. Supply Voltage)"
                        className="flex-1 bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-3.5 py-2 text-xs font-medium text-[#141413] focus:ring-2 focus:ring-[#C84628] outline-none"
                      />
                      <input
                        type="text"
                        value={spec.value}
                        onChange={(e) => updateSpecDraft(spec.localKey, { value: e.target.value })}
                        placeholder="Value (e.g. 2V - 6V)"
                        className="flex-1 bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-3.5 py-2 text-xs text-[#141413] focus:ring-2 focus:ring-[#C84628] outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => removeSpecDraft(spec.localKey)}
                        className="px-3 py-2 rounded-sm bg-[#FAF9F7] hover:bg-[#991B1B] text-[#BA1A1A] hover:text-white border border-[#C84628] text-xs font-medium transition-colors"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-[#6E6D68] mb-3 tracking-wide uppercase">Description</label>
              <textarea value={description} onChange={e => setDescription(e.target.value)} rows={4} className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm p-4 text-[#141413] focus:ring-2 focus:ring-[#C84628] outline-none font-medium transition-colors" placeholder="Detailed description of the component..."></textarea>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#6E6D68] mb-3 tracking-wide uppercase">Tags (comma separated)</label>
              <input type="text" value={tags} onChange={e => setTags(e.target.value)} className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm p-4 text-[#141413] focus:ring-2 focus:ring-[#C84628] outline-none font-medium transition-colors" placeholder="Microcontroller, Wi-Fi, SMD" />
            </div>

            <div className="pt-6 border-t border-[#E6E5E0] grid grid-cols-1 md:grid-cols-3 gap-8">
              
              {/* COMPONENT REAL PHOTO (AUTO-TRANSPARENT ON #F3F2EE) */}
              <div className="col-span-1 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-sm font-medium text-[#6E6D68] tracking-wide uppercase">
                    Component Photo (1:1)
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#6E6D68] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={keepOriginalBg}
                      onChange={(e) => handleToggleKeepOriginalBg(e.target.checked)}
                      className="w-3.5 h-3.5 accent-[#141413] rounded-sm"
                    />
                    <span>Keep original bg</span>
                  </label>
                </div>
                <div className="relative flex-1 bg-[#F3F2EE] border border-dashed border-[#DCDAD2] rounded-sm flex items-center justify-center overflow-hidden h-52 p-4 group hover:border-[#141413] transition-colors">
                  {isProcessingPhoto ? (
                    <span className="text-[12px] font-medium text-[#6E6D68]">Auto-removing white background...</span>
                  ) : componentImagePreviewUrl ? (
                    <img
                      src={componentImagePreviewUrl}
                      className={`w-full h-full object-contain ${keepOriginalBg ? '' : 'mix-blend-multiply contrast-[1.03] brightness-[1.02]'}`}
                      alt="Component live preview"
                    />
                  ) : (
                    <span className="text-[#6E6D68] font-medium text-xs group-hover:text-[#141413] text-center px-4">
                      {editingComponentId ? 'Upload new photo to overwrite' : 'Drop or select photo (auto-transparent PNG)'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <label className="flex-1 text-center py-2 px-3 bg-[#141413] text-white text-[12px] font-medium rounded-sm cursor-pointer hover:opacity-90 transition-opacity">
                    <span>Auto-Process Upload</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleDirectPhotoAutoProcess(f);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                  <label className="py-2 px-3 bg-[#FAF9F7] border border-[#E6E5E0] text-[#141413] text-[12px] font-medium rounded-sm cursor-pointer hover:border-[#141413] transition-colors">
                    <span>Crop</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleFileSelectForCrop(e, { type: 'componentImage' })}
                      className="sr-only"
                    />
                  </label>
                </div>
                <p className="text-[11px] text-[#6E6D68]">
                  Live preview on Warm Stone (#F3F2EE). Edge-connected white backdrop is auto-removed with 8% trim.
                </p>
              </div>

              {/* SYMBOL PREVIEW (LIVE VECTOR FIRST, OPTIONAL FALLBACK IMAGE) */}
              <div className="col-span-1 flex flex-col gap-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <label className="block text-sm font-medium text-[#6E6D68] tracking-wide uppercase">
                    Symbol Preview
                  </label>
                  <span className="text-[11px] font-medium text-[#C84628]">
                    {mainSymText || existingSymbolFileUrl ? 'Live Vector SVG' : 'Optional'}
                  </span>
                </div>
                <div className="relative flex-1 bg-[#FAF9F7] border border-[#E6E5E0] rounded-sm flex items-center justify-center overflow-hidden h-52 p-3">
                  {(mainSymText || existingSymbolFileUrl) && !mainVectorSymFailed ? (
                    <KiCadVectorRenderer
                      rawTextOverride={mainSymText}
                      fileUrl={existingSymbolFileUrl}
                      mode="symbol"
                      partHint={mpn || name || undefined}
                      isDark={false}
                      showLabels={true}
                      onError={mainVectorErrorSym}
                    />
                  ) : isProcessingSymPreview ? (
                    <span className="text-[12px] font-medium text-[#6E6D68]">Styling symbol preview...</span>
                  ) : symbolPreviewObjectUrl ? (
                    <img
                      src={symbolPreviewObjectUrl}
                      className="w-full h-full object-contain mix-blend-multiply"
                      alt="Symbol fallback preview"
                    />
                  ) : (
                    <span className="text-[#6E6D68] font-medium text-xs text-center px-4">
                      Auto-rendered as crisp Vector SVG once you attach .kicad_sym below
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <label className="flex-1 text-center py-2 px-3 bg-[#FAF9F7] border border-[#E6E5E0] text-[#141413] text-[12px] font-medium rounded-sm cursor-pointer hover:border-[#141413] transition-colors">
                    <span>Fallback Image (Optional)</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleDirectCadPreviewUpload(f, 'symbol');
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                  <label className="py-2 px-3 bg-[#FAF9F7] border border-[#E6E5E0] text-[#141413] text-[12px] font-medium rounded-sm cursor-pointer hover:border-[#141413] transition-colors">
                    <span>Crop</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleFileSelectForCrop(e, { type: 'symbolPreview' })}
                      className="sr-only"
                    />
                  </label>
                </div>
                <p className="text-[11px] text-[#6E6D68]">
                  Optional — auto-rendered as Vector SVG from .kicad_sym. Fallback images auto-style onto #FAF9F7.
                </p>
              </div>

              {/* FOOTPRINT PREVIEW (LIVE VECTOR FIRST, OPTIONAL FALLBACK IMAGE) */}
              <div className="col-span-1 flex flex-col gap-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <label className="block text-sm font-medium text-[#6E6D68] tracking-wide uppercase">
                    Footprint Preview
                  </label>
                  <span className="text-[11px] font-medium text-[#C84628]">
                    {mainFpText || existingFootprintFileUrl ? 'Live Vector SVG' : 'Optional'}
                  </span>
                </div>
                <div className="relative flex-1 bg-[#141413] border border-[#E6E5E0] rounded-sm flex items-center justify-center overflow-hidden h-52 p-3">
                  {(mainFpText || existingFootprintFileUrl) && !mainVectorFpFailed ? (
                    <KiCadVectorRenderer
                      rawTextOverride={mainFpText}
                      fileUrl={existingFootprintFileUrl}
                      mode="footprint"
                      partHint={mpn || name || undefined}
                      isDark={true}
                      showLabels={true}
                      pinNameMap={mainPinNameMap}
                      onError={mainVectorErrorFp}
                    />
                  ) : isProcessingFpPreview ? (
                    <span className="text-[12px] font-medium text-white/70">Styling footprint preview...</span>
                  ) : footprintPreviewObjectUrl ? (
                    <img
                      src={footprintPreviewObjectUrl}
                      className="w-full h-full object-contain"
                      alt="Footprint fallback preview"
                    />
                  ) : (
                    <span className="text-white/60 font-medium text-xs text-center px-4">
                      Auto-rendered as crisp Vector SVG once you attach .kicad_mod below
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <label className="flex-1 text-center py-2 px-3 bg-[#FAF9F7] border border-[#E6E5E0] text-[#141413] text-[12px] font-medium rounded-sm cursor-pointer hover:border-[#141413] transition-colors">
                    <span>Fallback Image (Optional)</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleDirectCadPreviewUpload(f, 'footprint');
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                  <label className="py-2 px-3 bg-[#FAF9F7] border border-[#E6E5E0] text-[#141413] text-[12px] font-medium rounded-sm cursor-pointer hover:border-[#141413] transition-colors">
                    <span>Crop</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleFileSelectForCrop(e, { type: 'footprintPreview' })}
                      className="sr-only"
                    />
                  </label>
                </div>
                <p className="text-[11px] text-[#6E6D68]">
                  Optional — auto-rendered as Vector SVG from .kicad_mod. Fallback images auto-normalize onto #141413.
                </p>
              </div>
            </div>

            <div className="pt-6 border-t border-[#E6E5E0] grid grid-cols-1 md:grid-cols-3 gap-6">
              <div>
                <label className="block text-sm font-medium text-[#6E6D68] mb-3 tracking-wide uppercase">KiCad Symbol File (.kicad_sym)</label>
                <input
                  type="file"
                  accept=".kicad_sym,.lib"
                  onChange={(e) => handleMainSymbolFileChange(e.target.files ? e.target.files[0] : null)}
                  className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm p-3 text-[#6E6D68] text-sm file:mr-4 file:py-2 file:px-4 file:rounded-sm file:border-0 file:text-xs file:font-medium file:bg-[#FAF9F7] file:text-[#141413] hover:file:bg-[#FAF9F7] transition-colors cursor-pointer"
                />
                {symbolFile ? (
                  <p className="text-[11px] text-[#141413] font-medium mt-1.5 truncate">Live preview loaded: {symbolFile.name}</p>
                ) : existingSymbolFileUrl ? (
                  <p className="text-[11px] text-[#6E6D68] font-medium mt-1.5 truncate">Existing symbol file attached</p>
                ) : null}
              </div>

              <div>
                <label className="block text-sm font-medium text-[#6E6D68] mb-3 tracking-wide uppercase">KiCad Footprint File (.kicad_mod)</label>
                <input
                  type="file"
                  accept=".kicad_mod"
                  onChange={(e) => handleMainFootprintFileChange(e.target.files ? e.target.files[0] : null)}
                  className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm p-3 text-[#6E6D68] text-sm file:mr-4 file:py-2 file:px-4 file:rounded-sm file:border-0 file:text-xs file:font-medium file:bg-[#FAF9F7] file:text-[#141413] hover:file:bg-[#FAF9F7] transition-colors cursor-pointer"
                />
                {footprintFile ? (
                  <p className="text-[11px] text-[#141413] font-medium mt-1.5 truncate">Live preview loaded: {footprintFile.name}</p>
                ) : existingFootprintFileUrl ? (
                  <p className="text-[11px] text-[#6E6D68] font-medium mt-1.5 truncate">Existing footprint file attached</p>
                ) : null}
              </div>

              <div>
                <div className="flex items-center justify-between mb-3">
                  <label className="block text-sm font-medium text-[#6E6D68] tracking-wide uppercase">3D Model (Optional)</label>
                  {existingStepUrl && !clearMainStepFile && (
                    <button
                      type="button"
                      onClick={() => {
                        setStepFile(null);
                        setClearMainStepFile(true);
                      }}
                      className="text-[10px] font-medium text-[#BA1A1A] hover:underline"
                    >
                      Remove 3D
                    </button>
                  )}
                </div>
                <input
                  type="file"
                  accept=".step,.stp,.wrl"
                  onChange={(e) => {
                    setStepFile(e.target.files ? e.target.files[0] : null);
                    setClearMainStepFile(false);
                  }}
                  className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm p-3 text-[#6E6D68] text-sm file:mr-4 file:py-2 file:px-4 file:rounded-sm file:border-0 file:text-xs file:font-medium file:bg-[#FFFFFF] file:text-[#141413] hover:file:bg-[#FFFFFF] transition-colors cursor-pointer"
                />
                {stepFile ? (
                  <p className="text-[11px] text-[#141413] font-medium mt-1.5 truncate">Selected: {stepFile.name}</p>
                ) : existingStepUrl && !clearMainStepFile ? (
                  <p className="text-[11px] text-[#6E6D68] font-medium mt-1.5 truncate">Current 3D model attached</p>
                ) : (
                  <p className="text-[11px] text-[#6E6D68] mt-1.5">Accepts .step, .stp, .wrl</p>
                )}
              </div>
            </div>

            {/* PACKAGE VARIANTS BUILDER (OPTIONAL) */}
            <div className="pt-6 border-t border-[#E6E5E0] space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-medium text-[#141413]">
                    Package Variants <span className="text-[#6E6D68] font-medium text-sm">(Optional)</span>
                  </h3>
                  <p className="text-xs text-[#6E6D68] mt-0.5">
                    Add multiple IC packages (e.g., <span className="bg-[#FAF9F7] px-1 font-sans">SSOP</span>, <span className="bg-[#FAF9F7] px-1 font-sans">SOIC</span>, <span className="bg-[#FAF9F7] px-1 font-sans">DIP</span>, <span className="bg-[#FAF9F7] px-1 font-sans">VSOP</span>) under this single component. Leave package symbol fields blank to inherit the main component symbol above.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addPackageDraft}
                  className="px-4 py-2.5 bg-[#FAF9F7] hover:bg-[#141413] text-[#141413] hover:text-white border border-[#E6E5E0] font-medium rounded-sm text-xs transition-colors whitespace-nowrap self-start sm:self-auto"
                >
                  + Add Package
                </button>
              </div>

              {packageDrafts.length > 0 && (
                <div className="space-y-4">
                  {packageDrafts.map((pkg, idx) => {
                    const fpPreviewSrc = pkg.footprintPreviewFile
                      ? URL.createObjectURL(pkg.footprintPreviewFile)
                      : pkg.existing_footprint_preview_url || null;
                    const symPreviewSrc = pkg.symbolPreviewFile
                      ? URL.createObjectURL(pkg.symbolPreviewFile)
                      : !pkg.clearSymbolPreview
                      ? pkg.existing_symbol_preview_url || null
                      : null;

                    return (
                      <div
                        key={pkg.localKey}
                        className="p-5 rounded-sm border border-[#E6E5E0] bg-[#FFFFFF] space-y-5"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E6E5E0]">
                          <div className="flex items-center gap-2.5 flex-1">
                            <span className="text-xs font-medium bg-[#141413] text-white px-2.5 py-1 rounded-sm">
                              #{idx + 1}
                            </span>
                            <input
                              type="text"
                              value={pkg.package_name}
                              onChange={(e) =>
                                updatePackageDraft(pkg.localKey, { package_name: e.target.value })
                              }
                              placeholder="Package Name (e.g. DIP-24, SOIC-24, SSOP-24, VSOP-24)"
                              className="flex-1 bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-4 py-2.5 text-sm text-[#141413] font-medium focus:ring-2 focus:ring-[#C84628] outline-none"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => removePackageDraft(pkg)}
                            className="px-3.5 py-2 bg-[#FAF9F7] hover:bg-[#991B1B] text-[#BA1A1A] hover:text-white border border-[#C84628] rounded-sm text-xs font-medium transition-colors self-start sm:self-auto"
                          >
                            Remove Package
                          </button>
                        </div>

                        {/* Package Engineering Fields */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-[#6E6D68] mb-1 uppercase">Mounting</label>
                            <select
                              value={pkg.mounting_type}
                              onChange={(e) =>
                                updatePackageDraft(pkg.localKey, { mounting_type: e.target.value })
                              }
                              className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-3 py-2 text-xs font-medium text-[#141413] focus:ring-2 focus:ring-[#C84628] outline-none"
                            >
                              <option value="">Inherit parent</option>
                              {PACKAGE_MOUNTING_TYPES.map((mt) => (
                                <option key={mt} value={mt}>
                                  {mt}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-[#6E6D68] mb-1 uppercase">Pin Count</label>
                            <input
                              type="number"
                              min={1}
                              value={pkg.pin_count}
                              onChange={(e) =>
                                updatePackageDraft(pkg.localKey, { pin_count: e.target.value })
                              }
                              placeholder="e.g. 24"
                              className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-3 py-2 text-xs text-[#141413] focus:ring-2 focus:ring-[#C84628] outline-none"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-[#6E6D68] mb-1 uppercase">Pitch (mm)</label>
                            <input
                              type="text"
                              value={pkg.pitch_mm}
                              onChange={(e) =>
                                updatePackageDraft(pkg.localKey, { pitch_mm: e.target.value })
                              }
                              placeholder="e.g. 0.65 mm"
                              className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-3 py-2 text-xs text-[#141413] focus:ring-2 focus:ring-[#C84628] outline-none"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-[#6E6D68] mb-1 uppercase">Dimensions</label>
                            <input
                              type="text"
                              value={pkg.dimensions}
                              onChange={(e) =>
                                updatePackageDraft(pkg.localKey, { dimensions: e.target.value })
                              }
                              placeholder="e.g. 8.2 x 5.3 mm"
                              className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-3 py-2 text-xs text-[#141413] focus:ring-2 focus:ring-[#C84628] outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          {/* Package Footprint Preview (Live Vector SVG First, Optional Fallback Image) */}
                          <div>
                            <div className="flex items-baseline justify-between gap-2 mb-2">
                              <label className="block text-xs font-medium text-[#6E6D68] uppercase tracking-wide">
                                Footprint Preview (Optional Fallback)
                              </label>
                              {(pkg.footprintText || pkg.existing_footprint_file_url) && (
                                <span className="text-[10px] font-medium text-[#C84628]">Live Vector SVG</span>
                              )}
                            </div>
                            <div className="relative bg-[#141413] border border-[#E6E5E0] rounded-sm flex items-center justify-center overflow-hidden h-40 p-2 group hover:border-[#141413] transition-colors cursor-pointer">
                              {pkg.footprintText || pkg.existing_footprint_file_url ? (
                                <KiCadVectorRenderer
                                  rawTextOverride={pkg.footprintText}
                                  fileUrl={pkg.existing_footprint_file_url}
                                  mode="footprint"
                                  partHint={mpn || name || undefined}
                                  isDark={true}
                                  showLabels={true}
                                  pinNameMap={
                                    pkg.symbolText
                                      ? extractPinNameMap(pkg.symbolText, mpn || name || undefined)
                                      : mainPinNameMap
                                  }
                                  onError={noopVectorError}
                                />
                              ) : fpPreviewSrc ? (
                                <img
                                  src={fpPreviewSrc}
                                  className="w-full h-full object-contain p-2"
                                  alt={`${pkg.package_name || 'Package'} Footprint`}
                                />
                              ) : (
                                <span className="text-white/60 font-medium text-xs text-center px-4">
                                  Auto-rendered from .kicad_mod (or click for fallback image)
                                </span>
                              )}
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) =>
                                  handleFileSelectForCrop(e, {
                                    type: 'packageFootprintPreview',
                                    localKey: pkg.localKey,
                                  })
                                }
                                className="absolute inset-0 opacity-0 cursor-pointer"
                              />
                            </div>
                          </div>

                          {/* Package Footprint File (.kicad_mod) + Optional 3D Model */}
                          <div className="flex flex-col justify-between gap-4">
                            <div>
                              <label className="block text-xs font-medium text-[#6E6D68] mb-2 uppercase tracking-wide">
                                Footprint File (.kicad_mod)
                              </label>
                              <input
                                type="file"
                                accept=".kicad_mod"
                                onChange={(e) =>
                                  handlePkgFootprintFileChange(
                                    pkg.localKey,
                                    e.target.files ? e.target.files[0] : null
                                  )
                                }
                                className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm p-2.5 text-[#6E6D68] text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-sm file:border-0 file:text-xs file:font-medium file:bg-[#FAF9F7] file:text-[#141413] hover:file:bg-[#FAF9F7] cursor-pointer"
                              />
                              {pkg.footprintFile ? (
                                <p className="text-[11px] text-[#141413] font-medium mt-1.5 truncate">
                                  Live preview loaded: {pkg.footprintFile.name}
                                </p>
                              ) : pkg.existing_footprint_file_url ? (
                                <p className="text-[11px] text-[#6E6D68] font-medium mt-1.5 truncate">
                                  Current file attached (upload new to replace)
                                </p>
                              ) : null}
                            </div>

                            <div>
                              <div className="flex items-center justify-between mb-1.5">
                                <label className="block text-[11px] font-medium text-[#6E6D68] uppercase">
                                  3D Model (.step / .stp / .wrl, Optional)
                                </label>
                                {(pkg.existing_step_file_url || pkg.stepFile) && !pkg.clearStepFile && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updatePackageDraft(pkg.localKey, {
                                        stepFile: null,
                                        clearStepFile: true,
                                      })
                                    }
                                    className="text-[10px] font-medium text-[#BA1A1A] hover:underline"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                              <input
                                type="file"
                                accept=".step,.stp,.wrl"
                                onChange={(e) =>
                                  updatePackageDraft(pkg.localKey, {
                                    stepFile: e.target.files ? e.target.files[0] : null,
                                    clearStepFile: false,
                                  })
                                }
                                className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm p-2 text-[#6E6D68] text-xs file:mr-3 file:py-1 file:px-3 file:rounded-sm file:border-0 file:text-[11px] file:font-medium file:bg-[#FFFFFF] file:text-[#141413] hover:file:bg-[#FFFFFF] cursor-pointer"
                              />
                              {pkg.stepFile ? (
                                <p className="text-[10px] text-[#141413] font-medium mt-1 truncate">
                                  Selected: {pkg.stepFile.name}
                                </p>
                              ) : pkg.existing_step_file_url && !pkg.clearStepFile ? (
                                <p className="text-[10px] text-[#6E6D68] font-medium mt-1 truncate">
                                  Package 3D model attached
                                </p>
                              ) : (
                                <p className="text-[10px] text-[#6E6D68] mt-1">
                                  Inherits main 3D model if blank
                                </p>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Optional Package-Specific Symbol Override */}
                        <div className="pt-4 border-t border-[#E6E5E0]">
                          <p className="text-[11px] font-medium text-[#6E6D68] uppercase tracking-wide mb-3">
                            Optional Symbol Override (Leave blank to inherit the main component symbol)
                          </p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div>
                              <div className="flex justify-between items-center mb-1.5">
                                <label className="block text-[11px] font-medium text-[#6E6D68] uppercase">
                                  Symbol Preview (Optional)
                                </label>
                                {(pkg.existing_symbol_preview_url || pkg.symbolPreviewFile) && !pkg.clearSymbolPreview && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updatePackageDraft(pkg.localKey, {
                                        symbolPreviewFile: null,
                                        clearSymbolPreview: true,
                                      })
                                    }
                                    className="text-[10px] font-medium text-[#BA1A1A] hover:underline"
                                  >
                                    Use Shared Symbol
                                  </button>
                                )}
                              </div>
                              <div className="relative bg-[#FAF9F7] border border-[#E6E5E0] rounded-sm flex items-center justify-center overflow-hidden h-28 group hover:border-[#141413] transition-colors cursor-pointer p-2">
                                {pkg.symbolText || (!pkg.clearSymbolFile && pkg.existing_symbol_file_url) ? (
                                  <KiCadVectorRenderer
                                    rawTextOverride={pkg.symbolText}
                                    fileUrl={pkg.clearSymbolFile ? null : pkg.existing_symbol_file_url}
                                    mode="symbol"
                                    partHint={mpn || name || undefined}
                                    isDark={false}
                                    showLabels={true}
                                    onError={noopVectorError}
                                  />
                                ) : symPreviewSrc ? (
                                  <img
                                    src={symPreviewSrc}
                                    className="w-full h-full object-contain p-1.5 mix-blend-multiply"
                                    alt={`${pkg.package_name || 'Package'} Symbol`}
                                  />
                                ) : (
                                  <span className="text-[#6E6D68] font-medium text-xs text-center px-3">
                                    Inherits main symbol (auto-vector from .kicad_sym)
                                  </span>
                                )}
                                <input
                                  type="file"
                                  accept="image/*"
                                  onChange={(e) =>
                                    handleFileSelectForCrop(e, {
                                      type: 'packageSymbolPreview',
                                      localKey: pkg.localKey,
                                    })
                                  }
                                  className="absolute inset-0 opacity-0 cursor-pointer"
                                />
                              </div>
                            </div>

                            <div>
                              <div className="flex justify-between items-center mb-1.5">
                                <label className="block text-[11px] font-medium text-[#6E6D68] uppercase">
                                  Symbol File (.kicad_sym, Optional)
                                </label>
                                {(pkg.existing_symbol_file_url || pkg.symbolFile) && !pkg.clearSymbolFile && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updatePackageDraft(pkg.localKey, {
                                        symbolFile: null,
                                        symbolText: null,
                                        clearSymbolFile: true,
                                      })
                                    }
                                    className="text-[10px] font-medium text-[#BA1A1A] hover:underline"
                                  >
                                    Use Shared Symbol
                                  </button>
                                )}
                              </div>
                              <input
                                type="file"
                                accept=".kicad_sym,.lib"
                                onChange={(e) =>
                                  handlePkgSymbolFileChange(
                                    pkg.localKey,
                                    e.target.files ? e.target.files[0] : null
                                  )
                                }
                                className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm p-2.5 text-[#6E6D68] text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-sm file:border-0 file:text-xs file:font-medium file:bg-[#FAF9F7] file:text-[#141413] hover:file:bg-[#FAF9F7] cursor-pointer"
                              />
                              {pkg.symbolFile ? (
                                <p className="text-[11px] text-[#141413] font-medium mt-1.5 truncate">
                                  Override: {pkg.symbolFile.name}
                                </p>
                              ) : pkg.existing_symbol_file_url && !pkg.clearSymbolFile ? (
                                <p className="text-[11px] text-[#6E6D68] font-medium mt-1.5 truncate">
                                  Custom symbol file attached
                                </p>
                              ) : (
                                <p className="text-[11px] text-[#6E6D68] mt-1.5">
                                  Inherits parent component symbol file
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-[#6E6D68] mb-3 tracking-wide uppercase">Admin Secret Code</label>
              <input type="password" value={adminSecret} onChange={e => setAdminSecret(e.target.value)} className="w-full bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm p-4 text-[#141413] focus:ring-2 focus:ring-[#C84628] outline-none font-medium transition-colors" placeholder="Enter Admin Secret..." />
            </div>

            <div className="flex gap-4">
              <button type="submit" disabled={loading} className="flex-1 bg-[#141413] hover:bg-[#141413]/90 text-white font-medium py-5 px-8 rounded-sm transition-colors disabled:opacity-50">
                {loading ? 'Publishing Component...' : (editingComponentId ? 'Update Component ✨' : 'Publish Component to Catalog 🚀')}
              </button>
              {editingComponentId && (
                <button type="button" onClick={resetForm} className="bg-[#FAF9F7] hover:bg-[#F3F2EE] text-[#6E6D68] font-medium py-5 px-8 rounded-sm transition-colors">
                  Cancel Edit
                </button>
              )}
            </div>
          </form>

          {/* Catalog List */}
          <div className="bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm p-8 md:p-10">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-6 pb-6 border-b border-[#E6E5E0]">
              <div>
                <h2 className="text-2xl font-medium text-[#141413]">
                  Existing Components ({filteredAdminComponents.length}
                  {catalogCategoryFilter !== 'All' ? ` / ${components.length}` : ''})
                </h2>
                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                  <span className="text-xs text-[#6E6D68] font-medium">
                    Next Available ID:
                  </span>
                  <span className="text-xs font-medium px-2 py-0.5 rounded-sm bg-[#FAF9F7] text-[#141413] border border-[#E6E5E0]">
                    #{getLowestAvailableId(components)}
                  </span>
                  <span className="text-[11px] text-[#141413] font-medium bg-[#FAF9F7] px-2 py-0.5 rounded-sm border border-[#E6E5E0]">
                    Gap-Filling Active ⚡
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={catalogCategoryFilter}
                  onChange={(e) => setCatalogCategoryFilter(e.target.value)}
                  className="px-3 py-2 bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm text-xs font-medium text-[#6E6D68] focus:ring-2 focus:ring-[#C84628] outline-none"
                  aria-label="Filter components by category"
                >
                  <option value="All">All Categories ({components.length})</option>
                  {COMPONENT_CATEGORIES.map((cat) => {
                    const count = components.filter(
                      (c) => normalizeCategory(c.category) === cat
                    ).length;
                    return (
                      <option key={cat} value={cat}>
                        {cat} ({count})
                      </option>
                    );
                  })}
                </select>
                <button
                  type="button"
                  onClick={handleSyncSequence}
                  disabled={isSyncingSequence}
                  className="px-4 py-2 bg-[#FAF9F7] hover:bg-[#F3F2EE] text-[#6E6D68] font-medium rounded-sm text-xs transition-colors flex items-center gap-1.5 border border-[#E6E5E0]"
                  title="Synchronizes Postgres sequence and audits ID gaps"
                >
                  <span>🔄</span>
                  <span>{isSyncingSequence ? 'Syncing...' : 'Sync ID Sequence'}</span>
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4">
              {filteredAdminComponents.length > 0 ? filteredAdminComponents.map(comp => {
                const compPkgs = packagesByComponent[String(comp.id)] || [];
                const compCategory = normalizeCategory(comp.category);

                return (
                  <div key={comp.id} className="p-5 rounded-sm border border-[#E6E5E0] bg-[#FFFFFF] hover:bg-[#FFFFFF] hover:border-[#E6E5E0] transition-colors flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0 flex-1">
                      <div className="w-16 h-16 rounded-sm bg-[#F3F2EE] border border-[#E6E5E0] overflow-hidden flex-shrink-0 flex items-center justify-center p-1.5">
                        {comp.component_image_url ? (
                          <img src={comp.component_image_url} alt={comp.name} className="w-full h-full object-contain mix-blend-multiply contrast-[1.03] brightness-[1.02]" />
                        ) : (
                          <span className="text-2xl">📦</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-medium text-[#141413] text-lg">{comp.name}</h3>
                          <span className="text-xs bg-[#F3F2EE] text-[#6E6D68] px-2 py-0.5 rounded-sm font-medium">ID: {comp.id}</span>
                          {compPkgs.length > 0 && (
                            <span
                              className="text-[11px] bg-[#FAF9F7] text-[#141413] border border-[#E6E5E0] px-2 py-0.5 rounded-sm font-medium"
                              title={compPkgs.map((p) => p.package_name).join(', ')}
                            >
                              {compPkgs.length} {compPkgs.length === 1 ? 'Package' : 'Packages'} ({compPkgs.map((p) => p.package_name).join(', ')})
                            </span>
                          )}
                        </div>
                        <p className="text-[#6E6D68] text-sm line-clamp-1 mt-0.5">{comp.description}</p>
                        <div className="mt-2 flex items-center gap-2 flex-wrap">
                          <label className="text-[11px] font-medium text-[#6E6D68] uppercase">Category:</label>
                          <select
                            value={compCategory}
                            onChange={(e) => handleQuickCategoryChange(comp, e.target.value)}
                            className="bg-[#FFFFFF] border border-[#E6E5E0] rounded-sm px-2.5 py-1 text-xs font-medium text-[#6E6D68] focus:ring-2 focus:ring-[#C84628] outline-none"
                          >
                            {COMPONENT_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2 flex-shrink-0">
                      <Link
                        href={`/components/${comp.id}`}
                        target="_blank"
                        className="px-4 py-2.5 bg-[#FAF9F7] hover:bg-[#F3F2EE] text-[#6E6D68] font-medium rounded-sm transition-colors text-sm"
                      >
                        View ↗
                      </Link>
                      <button 
                        onClick={() => handleEditComponent(comp)}
                        className="px-5 py-2.5 bg-[#FAF9F7] hover:bg-[#141413] hover:text-white text-[#141413] font-medium rounded-sm transition-colors"
                      >
                        Edit
                      </button>
                      <button 
                        onClick={() => handleDeleteComponent(comp)}
                        className="px-5 py-2.5 bg-[#FAF9F7] hover:bg-[#991B1B] hover:text-white text-[#BA1A1A] font-medium rounded-sm transition-colors border border-[#C84628]"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              }) : (
                <p className="text-[#6E6D68] font-medium text-center py-8">
                  {catalogCategoryFilter === 'All'
                    ? 'No components found in database.'
                    : `No components found in ${catalogCategoryFilter}.`}
                </p>
              )}
            </div>
          </div>
        </>
      )}

      {/* TAB 2: USER REQUESTS */}
      {adminSection === 'requests' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 bg-[#FFFFFF] p-6 rounded-sm border border-[#E6E5E0]">
            <div>
              <h2 className="text-2xl font-medium text-[#141413]">User Requests &amp; Project Fulfillment</h2>
              <p className="text-[#6E6D68] text-sm mt-1">
                Deliver Gerber ZIP archives for PCB projects, fulfill component requests with direct links, and manage timeline updates (support:{' '}
                <a
                  href="mailto:ssquareelectronics2026@gmail.com?subject=Regarding%20PCB%20Component%20Request"
                  className="text-[#141413] hover:underline font-semibold"
                >
                  ssquareelectronics2026@gmail.com
                </a>).
              </p>
            </div>
            
            <div className="flex gap-1.5 bg-[#FAF9F7] p-1.5 rounded-sm border border-[#E6E5E0]">
              <button
                type="button"
                onClick={() => setRequestFilter('all')}
                className={`px-3.5 py-1.5 rounded-sm text-xs font-medium transition-colors ${requestFilter === 'all' ? 'bg-[#FFFFFF] text-[#141413] ' : 'text-[#6E6D68] hover:text-[#141413]'}`}
              >
                All ({requests.length})
              </button>
              <button
                type="button"
                onClick={() => setRequestFilter('pending')}
                className={`px-3.5 py-1.5 rounded-sm text-xs font-medium transition-colors ${requestFilter === 'pending' ? 'bg-[#FFFFFF] text-[#141413] ' : 'text-[#6E6D68] hover:text-[#141413]'}`}
              >
                Pending ({requests.filter(r => r.status !== 'Completed').length})
              </button>
              <button
                type="button"
                onClick={() => setRequestFilter('completed')}
                className={`px-3.5 py-1.5 rounded-sm text-xs font-medium transition-colors ${requestFilter === 'completed' ? 'bg-[#FFFFFF] text-[#141413] ' : 'text-[#6E6D68] hover:text-[#141413]'}`}
              >
                Completed ({requests.filter(r => r.status === 'Completed').length})
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {filteredRequests.length > 0 ? filteredRequests.map(req => {
              const isCompleted = req.status === 'Completed';
              const isProj = isPcbProjectRequest(req);
              const gerberUrl = getGerberUrl(req);
              const matchedComp = getMatchedComponent(req);

              return (
                <div 
                  key={req.id} 
                  className={`p-6 rounded-sm border transition-colors ${isCompleted ? 'bg-[#FAF9F7] border-[#E6E5E0]' : 'bg-[#FFFFFF] border-[#E6E5E0] hover:border-[#141413]'}`}
                >
                  <div className="flex flex-col sm:flex-row justify-between sm:items-start gap-4 mb-4">
                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h3 className="text-xl font-medium text-[#141413]">{req.component_name}</h3>
                        
                        {/* Request Category Badge */}
                        <span className={`px-2.5 py-0.5 rounded-sm text-xs font-medium uppercase tracking-wider ${
                          isProj
                            ? 'bg-[#FFFFFF] text-[#141413] border border-[#E6E5E0]'
                            : 'bg-[#FAF9F7] text-[#141413] border border-[#E6E5E0]'
                        }`}>
                          {isProj ? '⚡ PCB Project Design' : '🧩 KiCAD Component'}
                        </span>

                        {/* Status Badge */}
                        <span className={`px-2.5 py-0.5 rounded-sm text-xs font-medium uppercase tracking-wider ${isCompleted ? 'bg-[#FAF9F7] text-[#141413] border border-[#E6E5E0]' : 'bg-[#FAF9F7] text-[#141413] border border-[#E6E5E0]'}`}>
                          {isCompleted ? '✓ Completed' : '⏳ Pending'}
                        </span>

                        {isCompleted && (
                          <span className="px-2 py-0.5 rounded-sm text-[10px] font-medium uppercase tracking-wider bg-[#FAF9F7] text-[#141413] border border-[#E6E5E0]">
                            Storage Optimized ⚡
                          </span>
                        )}
                      </div>
                      
                      {req.user_email && (
                        <div className="flex items-center gap-2 mt-2 text-sm text-[#6E6D68]">
                          <span className="font-semibold text-[#6E6D68]">User Email:</span>
                          <a href={`mailto:${req.user_email}`} className="text-[#141413] hover:underline font-medium">
                            {req.user_email}
                          </a>
                        </div>
                      )}

                      {req.created_at && (
                        <div className="text-xs text-[#6E6D68] mt-1">
                          Requested on {new Date(req.created_at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap gap-2">
                      <button
                        onClick={() => handleDateExtension(req)}
                        className="px-3.5 py-2.5 rounded-sm font-medium text-sm bg-[#FAF9F7] hover:bg-[#141413] hover:text-white text-[#141413] transition-colors border border-[#E6E5E0]"
                        title="Propose date extension / reply to client"
                      >
                        📅 Date Extension
                      </button>

                      {/* Main Complete / Deliver Action */}
                      <button
                        onClick={() => openCompletionModal(req)}
                        className={`px-4 py-2.5 rounded-sm font-medium text-sm transition-colors ${
                          isCompleted
                            ? 'bg-[#FAF9F7] hover:bg-[#F3F2EE] text-[#6E6D68]'
                            : isProj
                            ? 'bg-[#141413] hover:bg-[#141413]/90 text-white'
                            : 'bg-[#166534] hover:bg-[#14532D] text-white'
                        }`}
                      >
                        {isCompleted
                          ? (isProj ? 'Resend Gerber Email 📧' : 'Resend Email 📧')
                          : (isProj ? '🚀 Deliver Gerber & Complete' : '✓ Complete & Link Component')}
                      </button>

                      {!isProj && (
                        <button
                          onClick={() => handlePrefillUpload(req)}
                          className="px-4 py-2.5 rounded-sm font-medium text-sm bg-[#FAF9F7] hover:bg-[#141413] hover:text-white text-[#141413] transition-colors"
                          title="Copy part name into upload form above"
                        >
                          Deploy This Component 🚀
                        </button>
                      )}

                      <button
                        onClick={() => handleDeleteRequest(req)}
                        className="px-3.5 py-2.5 rounded-sm font-medium text-sm bg-[#FAF9F7] hover:bg-[#991B1B] hover:text-white text-[#BA1A1A] transition-colors border border-[#C84628]"
                        title="Delete request"
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  {/* Attached Gerber Download Pill if completed */}
                  {gerberUrl && (
                    <div className="mb-3 p-3 bg-[#FAF9F7] border border-[#E6E5E0] rounded-sm flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xl">📦</span>
                        <div>
                          <p className="text-xs font-medium uppercase text-[#141413] tracking-wider">
                            Gerber Manufacturing Package Available
                          </p>
                          <p className="text-xs text-[#141413] truncate max-w-sm sm:max-w-md">{gerberUrl}</p>
                        </div>
                      </div>
                      <a
                        href={gerberUrl}
                        download
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3.5 py-1.5 bg-[#166534] hover:bg-[#14532D] text-white text-xs font-medium rounded-sm transition-colors flex-shrink-0"
                      >
                        Download Gerber Files (.zip) &darr;
                      </a>
                    </div>
                  )}

                  {/* Linked Catalog Component Preview */}
                  {!isProj && matchedComp && (
                    <div className="mb-3 p-2.5 bg-[#FAF9F7] border border-[#E6E5E0] rounded-sm flex items-center justify-between text-xs">
                      <span className="text-[#141413] font-medium">
                        🔗 Linked Component in Catalog: <strong>{matchedComp.name}</strong>
                      </span>
                      <Link
                        href={`/components/${matchedComp.id}`}
                        target="_blank"
                        className="text-[#141413] hover:text-[#141413] font-medium underline"
                      >
                        View /components/{matchedComp.id} &rarr;
                      </Link>
                    </div>
                  )}

                  {req.component_link && !gerberUrl && (
                    <div className="mb-3">
                      <a
                        href={req.component_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 text-sm font-medium text-[#141413] hover:text-[#141413] bg-[#FAF9F7] hover:bg-[#FAF9F7] px-3.5 py-2 rounded-sm border border-[#E6E5E0] transition-colors"
                      >
                        <span>🔗 Reference Link:</span>
                        <span className="underline truncate max-w-md">{req.component_link}</span>
                        <span className="text-xs">↗</span>
                      </a>
                    </div>
                  )}

                  {req.description && (
                    <div className="bg-[#FFFFFF] p-4 rounded-sm border border-[#E6E5E0] text-[#6E6D68] text-sm whitespace-pre-wrap mb-3 font-medium">
                      {req.description}
                    </div>
                  )}

                  {req.file_url && (
                    <div className="pt-2">
                      <a
                        href={req.file_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#141413] hover:text-[#141413] bg-[#FAF9F7] px-3 py-1.5 rounded-sm border border-[#E6E5E0] transition-colors"
                      >
                        📎 View / Download User Attachment
                      </a>
                    </div>
                  )}
                </div>
              );
            }) : (
              <div className="bg-[#FFFFFF] p-12 text-center rounded-sm border border-[#E6E5E0]">
                <p className="text-[#6E6D68] font-medium">No component requests matching the selected filter.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
