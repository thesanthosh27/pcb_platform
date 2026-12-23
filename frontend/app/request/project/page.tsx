'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ClipMaskReveal, KINETIC_EASE, MagneticButton, RollerText, SlideTabBar } from '@/components/KineticMotion';

function sanitizeFileName(originalName: string): string {
  const lastDot = originalName.lastIndexOf('.');
  let base = originalName;
  let ext = '';
  if (lastDot > 0) {
    base = originalName.slice(0, lastDot);
    ext = originalName.slice(lastDot);
  }
  const cleanBase = base.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  const cleanExt = ext.replace(/[^a-zA-Z0-9._-]/g, '');
  return `${Date.now()}_${cleanBase || 'document'}${cleanExt}`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export default function RequestProjectPage() {
  const [projectName, setProjectName] = useState('');
  const [clientName, setClientName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const [fileInputKey, setFileInputKey] = useState(Date.now());
  const [componentList, setComponentList] = useState('');
  const [boardConstraints, setBoardConstraints] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [expectedDeadline, setExpectedDeadline] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [submittedData, setSubmittedData] = useState<{
    projectName: string;
    clientName: string;
    userEmail: string;
    expectedDeadline: string;
    fileNames: string[];
  } | null>(null);

  const setDeadlinePreset = (daysFromNow: number) => {
    const target = new Date();
    target.setDate(target.getDate() + daysFromNow);
    setExpectedDeadline(target.toISOString().split('T')[0]);
  };

  const handleFileSelection = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const newFiles = Array.from(e.target.files);
      setUploadedFiles((prev) => {
        const existingSignatures = new Set(prev.map((f) => `${f.name}_${f.size}`));
        const uniqueNew = newFiles.filter((f) => !existingSignatures.has(`${f.name}_${f.size}`));
        return [...prev, ...uniqueNew];
      });
    }
  };

  const handleRemoveFile = (indexToRemove: number) => {
    setUploadedFiles((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setFileInputKey(Date.now());
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage('');

    const trimmedProject = projectName.trim();
    const trimmedClient = clientName.trim();
    const trimmedEmail = userEmail.trim();
    const trimmedComponents = componentList.trim();
    const hasFiles = uploadedFiles.length > 0;
    const hasComponentReferences = Boolean(trimmedComponents);

    if (!trimmedProject) { setErrorMessage('Please enter your Project Name.'); setLoading(false); return; }
    if (!trimmedClient) { setErrorMessage('Please enter your Client / Company Name.'); setLoading(false); return; }
    if (!trimmedEmail) { setErrorMessage('Please enter your Email Address.'); setLoading(false); return; }
    if (!hasFiles && !hasComponentReferences) {
      setErrorMessage('Please provide either Circuit Diagram / Datasheet file uploads OR your Component References & Links so our engineering team can design your board.');
      setLoading(false);
      return;
    }

    try {
      const uploadedFilesData: Array<{ name: string; url: string; size: number }> = [];
      for (const file of uploadedFiles) {
        const sanitizedName = sanitizeFileName(file.name);
        const { error: uploadError } = await supabase.storage.from('request_files').upload(sanitizedName, file);
        if (uploadError) {
          console.warn(`File upload warning for ${file.name}:`, uploadError);
        } else {
          const { data: publicUrlData } = supabase.storage.from('request_files').getPublicUrl(sanitizedName);
          uploadedFilesData.push({ name: file.name, url: publicUrlData.publicUrl, size: file.size });
        }
      }

      const primaryFileUrl = uploadedFilesData[0]?.url || null;
      const primaryFileName = uploadedFilesData[0]?.name || '';
      const filesSummary =
        uploadedFilesData.length > 0
          ? `Attached Documentation & Datasheets (${uploadedFilesData.length}):\n` +
            uploadedFilesData.map((f, i) => `  ${i + 1}. ${f.name} -> ${f.url}`).join('\n')
          : 'Attached Files: None';

      const structuredDescription = [
        `Client / Company: ${trimmedClient}`,
        `Target Deadline: ${expectedDeadline || 'Flexible'}`,
        `Board Constraints: ${boardConstraints.trim() || 'No specific restrictions'}`,
        `Component References: ${componentList.trim() || 'None specified'}`,
        `Special Instructions: ${specialInstructions.trim() || 'None'}`,
        '',
        filesSummary,
      ].join('\n');

      const { error: dbError } = await supabase.from('component_requests').insert([
        {
          component_name: `[PCB Project] ${trimmedProject}`,
          user_email: trimmedEmail,
          component_link: componentList.trim() || null,
          description: structuredDescription,
          file_url: primaryFileUrl,
          status: 'Pending',
        },
      ]);
      if (dbError) console.warn('Database note:', dbError);

      try {
        await fetch('/api/submit-pcb-request', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectName: trimmedProject,
            clientName: trimmedClient,
            userEmail: trimmedEmail,
            fileUrl: primaryFileUrl,
            fileName: primaryFileName,
            files: uploadedFilesData,
            componentList: componentList.trim(),
            boardConstraints: boardConstraints.trim(),
            specialInstructions: specialInstructions.trim(),
            expectedDeadline: expectedDeadline || 'Flexible',
          }),
        });
      } catch (apiErr) {
        console.warn('Email API note:', apiErr);
      }

      const telegramBotToken = process.env.NEXT_PUBLIC_TELEGRAM_BOT_TOKEN;
      const telegramChatId = process.env.NEXT_PUBLIC_TELEGRAM_CHAT_ID;
      if (telegramBotToken && telegramChatId) {
        const filesTelegramList =
          uploadedFilesData.length > 0
            ? uploadedFilesData.map((f) => `• <a href="${f.url}">${escapeHtml(f.name)}</a>`).join('\n')
            : 'None attached';
        const textMessage =
          `<b>New Custom PCB Project Design Request</b>\n\n` +
          `<b>Project:</b> ${escapeHtml(trimmedProject)}\n` +
          `<b>Client:</b> ${escapeHtml(trimmedClient)}\n` +
          `<b>Email:</b> ${escapeHtml(trimmedEmail)}\n` +
          `<b>Deadline:</b> ${escapeHtml(expectedDeadline || 'Flexible')}\n` +
          `<b>Constraints:</b> ${escapeHtml(boardConstraints.trim() || 'None')}\n` +
          `<b>Components:</b> ${escapeHtml(componentList.trim() || 'None')}\n` +
          `<b>Notes:</b> ${escapeHtml(specialInstructions.trim() || 'None')}\n\n` +
          `<b>Circuit Diagrams & Datasheets:</b>\n${filesTelegramList}`;
        fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: telegramChatId, text: textMessage, parse_mode: 'HTML' }),
        }).catch((tErr) => console.warn('Telegram error:', tErr));
      }

      setSubmittedData({
        projectName: trimmedProject,
        clientName: trimmedClient,
        userEmail: trimmedEmail,
        expectedDeadline: expectedDeadline || 'Flexible',
        fileNames: uploadedFilesData.map((f) => f.name),
      });
      setShowSuccessModal(true);

      setProjectName('');
      setClientName('');
      setUserEmail('');
      setUploadedFiles([]);
      setFileInputKey(Date.now());
      setComponentList('');
      setBoardConstraints('');
      setSpecialInstructions('');
      setExpectedDeadline('');
    } catch (err: unknown) {
      console.error('Submission error:', err);
      setErrorMessage(err instanceof Error ? err.message : 'An error occurred while submitting.');
    } finally {
      setLoading(false);
    }
  };

  const hasFiles = uploadedFiles.length > 0;
  const hasComponentReferences = Boolean(componentList.trim());

  return (
    <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 sm:px-12 pt-14 sm:pt-16 pb-24">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-start">
        {/* Left 4 Columns */}
        <div className="lg:col-span-4 flex flex-col gap-6">
          <ClipMaskReveal immediate>
            <h1 className="font-headline text-[32px] sm:text-[36px] font-medium leading-[38px] tracking-[-0.03em] text-on-surface text-balance">
              Request a component or PCB
            </h1>
          </ClipMaskReveal>

          <div className="border-b border-outline">
            <SlideTabBar
              layoutId="request-mode-underline"
              ariaLabel="Request type"
              tabs={[
                { label: 'Component Request', href: '/request/component', active: false },
                { label: 'PCB Project Request', href: '/request/project', active: true },
              ]}
            />
          </div>

          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.12, ease: KINETIC_EASE }}
            className="font-body text-[14px] leading-[20px] text-on-surface-variant text-pretty"
          >
            Share your circuit diagram and component datasheets. Our engineering team routes the layout and delivers production-ready Gerber archives.
          </motion.p>
        </div>

        {/* Right 7 Columns */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.1, ease: KINETIC_EASE }}
          className="lg:col-span-7 lg:col-start-6"
        >
          {errorMessage && (
            <div className="mb-6 px-4 py-3 border border-accent bg-surface-container-low text-on-surface text-[13px] rounded-sm">
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-[13px] font-medium text-on-surface">
                  Project Name <span className="text-accent">*</span>
                </span>
                <input
                  type="text"
                  required
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="Smart Irrigation Controller"
                  className="w-full px-3.5 py-2.5 bg-surface border border-outline rounded-sm font-body text-[14px] text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-accent focus:ring-0 transition-colors duration-100"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-[13px] font-medium text-on-surface">
                  Client / Company Name <span className="text-accent">*</span>
                </span>
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Apex Robotics"
                  className="w-full px-3.5 py-2.5 bg-surface border border-outline rounded-sm font-body text-[14px] text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-accent focus:ring-0 transition-colors duration-100"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-[13px] font-medium text-on-surface">
                Contact Email <span className="text-accent">*</span>
              </span>
              <div className="relative flex items-center">
                <svg
                  className="w-[17px] h-[17px] text-on-surface-variant absolute left-3.5 pointer-events-none"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                >
                  <rect x="3" y="5" width="18" height="14" rx="1" />
                  <polyline points="3 7 12 13 21 7" />
                </svg>
                <input
                  type="email"
                  required
                  value={userEmail}
                  onChange={(e) => setUserEmail(e.target.value)}
                  placeholder="client@company.com"
                  className="w-full pl-10 pr-3.5 py-2.5 bg-surface border border-outline rounded-sm font-body text-[14px] text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-accent focus:ring-0 transition-colors duration-100"
                />
              </div>
            </label>

            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-label text-[13px] font-medium text-on-surface">
                  Upload Circuit Diagram &amp; Component Datasheets (.pdf, .png, .jpg, .jpeg){' '}
                  {!hasComponentReferences && <span className="text-accent">*</span>}
                </span>
                <span className="font-label text-[12px] text-on-surface-variant tabular-nums">
                  {hasFiles ? `${uploadedFiles.length} attached` : hasComponentReferences ? 'Optional' : 'Files or list required'}
                </span>
              </div>

              <label
                htmlFor="circuit-file-input"
                className="flex flex-col items-center justify-center py-10 px-6 bg-surface-container border border-dashed border-outline-variant rounded-sm cursor-pointer hover:border-on-surface transition-colors duration-100 text-center"
              >
                <span className="font-label text-[13px] font-medium text-on-surface">
                  Drop circuit diagrams, component datasheets, or technical PDFs
                </span>
                <span className="font-label text-[12px] text-on-surface-variant mt-1">
                  .pdf, .png, .jpg, .jpeg — multiple files supported
                </span>
                <input
                  key={fileInputKey}
                  id="circuit-file-input"
                  type="file"
                  multiple
                  accept=".pdf,image/png,image/jpeg,image/jpg"
                  onChange={handleFileSelection}
                  className="sr-only"
                />
              </label>

              {uploadedFiles.length > 0 && (
                <div className="border-t border-b border-outline divide-y divide-outline mt-1">
                  {uploadedFiles.map((file, idx) => {
                    const sizeKb = Math.round(file.size / 1024);
                    const sizeStr = sizeKb > 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;
                    return (
                      <div key={`${file.name}_${idx}`} className="flex items-center justify-between py-2.5 text-[13px]">
                        <div className="flex items-center gap-2 truncate mr-3">
                          <span className="text-on-surface truncate">{file.name}</span>
                          <span className="text-on-surface-variant tabular-nums flex-shrink-0">{sizeStr}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(idx)}
                          className="text-[12px] text-on-surface-variant hover:text-accent flex-shrink-0"
                        >
                          Remove
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <label className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-label text-[13px] font-medium text-on-surface">
                  Component References / Links {!hasFiles && <span className="text-accent">*</span>}
                </span>
                <span className="font-label text-[12px] text-on-surface-variant">
                  {hasComponentReferences ? 'Provided' : hasFiles ? 'Optional' : 'Required without files'}
                </span>
              </div>
              <input
                type="text"
                value={componentList}
                onChange={(e) => setComponentList(e.target.value)}
                placeholder="ESP32-WROOM-32, 5V Relay, DHT22, USB-C"
                className="w-full px-3.5 py-2.5 bg-surface border border-outline rounded-sm font-body text-[14px] text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-accent focus:ring-0 transition-colors duration-100"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-label text-[13px] font-medium text-on-surface">Constraints of Board</span>
                <span className="font-label text-[12px] text-on-surface-variant">Optional</span>
              </div>
              <input
                type="text"
                value={boardConstraints}
                onChange={(e) => setBoardConstraints(e.target.value)}
                placeholder="Max size 50mm x 50mm, 4x M3 mounting holes"
                className="w-full px-3.5 py-2.5 bg-surface border border-outline rounded-sm font-body text-[14px] text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-accent focus:ring-0 transition-colors duration-100"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-[13px] font-medium text-on-surface">Special Instructions</span>
              <textarea
                rows={4}
                value={specialInstructions}
                onChange={(e) => setSpecialInstructions(e.target.value)}
                placeholder="12V DC input regulated to 3.3V, wide traces for motor current..."
                className="w-full px-3.5 py-2.5 bg-surface border border-outline rounded-sm font-body text-[14px] text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-accent focus:ring-0 transition-colors duration-100"
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-label text-[13px] font-medium text-on-surface">Expected Deadline</span>
                <span className="font-label text-[12px] text-on-surface-variant">Optional</span>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <input
                  type="date"
                  value={expectedDeadline}
                  onChange={(e) => setExpectedDeadline(e.target.value)}
                  className="flex-1 px-3.5 py-2.5 bg-surface border border-outline rounded-sm font-body text-[14px] text-on-surface tabular-nums focus:outline-none focus:border-accent focus:ring-0"
                />
                <div className="flex items-center gap-2 text-[12px]">
                  <button type="button" onClick={() => setDeadlinePreset(3)} className="px-3 py-2 border border-outline rounded-sm hover:border-on-surface transition-colors">+3d</button>
                  <button type="button" onClick={() => setDeadlinePreset(7)} className="px-3 py-2 border border-outline rounded-sm hover:border-on-surface transition-colors">+1w</button>
                  <button type="button" onClick={() => setDeadlinePreset(14)} className="px-3 py-2 border border-outline rounded-sm hover:border-on-surface transition-colors">+2w</button>
                  {expectedDeadline && (
                    <button type="button" onClick={() => setExpectedDeadline('')} className="px-2 text-accent">Clear</button>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-2">
              <MagneticButton className="inline-block">
                <button
                  type="submit"
                  disabled={loading}
                  className="group inline-flex items-center justify-center px-6 py-3 bg-primary text-on-primary rounded-sm font-label text-[14px] font-medium hover:opacity-90 transition-opacity duration-100 disabled:opacity-50"
                >
                  <RollerText>{loading ? 'Submitting...' : 'Submit project request'}</RollerText>
                </button>
              </MagneticButton>
            </div>
          </form>
        </motion.div>
      </div>

      {showSuccessModal && submittedData && (
        <div className="fixed inset-0 bg-primary/80 z-50 flex items-center justify-center p-4">
          <div className="bg-surface border border-outline rounded-sm max-w-lg w-full p-8 space-y-6">
            <div className="space-y-2">
              <h3 className="font-headline text-[24px] font-medium text-on-surface tracking-[-0.02em]">
                Project submitted
              </h3>
              <p className="font-body text-[14px] text-on-surface-variant leading-relaxed">
                Thank you, <span className="text-on-surface font-medium">{submittedData.clientName}</span>. Your requirements have been sent to <span className="text-on-surface font-medium">S SQUARE ELECTRONICS</span>.
              </p>
            </div>

            <dl className="border-t border-b border-outline divide-y divide-outline text-[14px]">
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-on-surface-variant">Project</dt>
                <dd className="text-on-surface text-right">{submittedData.projectName}</dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-on-surface-variant">Deadline</dt>
                <dd className="text-on-surface tabular-nums">{submittedData.expectedDeadline}</dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-on-surface-variant">Files</dt>
                <dd className="text-on-surface text-right truncate max-w-[260px]">
                  {submittedData.fileNames.length > 0 ? `${submittedData.fileNames.length} (${submittedData.fileNames.join(', ')})` : 'None'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-on-surface-variant">Email</dt>
                <dd className="text-accent">{submittedData.userEmail}</dd>
              </div>
            </dl>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => setShowSuccessModal(false)}
                className="flex-1 py-2.5 px-4 bg-primary text-on-primary rounded-sm font-label text-[14px] font-medium hover:opacity-90 transition-opacity"
              >
                Submit another
              </button>
              <Link
                href="/components"
                className="flex-1 py-2.5 px-4 bg-surface border border-outline hover:border-on-surface text-on-surface rounded-sm font-label text-[14px] font-medium text-center transition-colors"
              >
                Browse library →
              </Link>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
