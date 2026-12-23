'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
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
  return `${Date.now()}_${cleanBase || 'component'}${cleanExt}`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export default function RequestComponentPage() {
  const [componentName, setComponentName] = useState('');
  const [preferredPackage, setPreferredPackage] = useState<'SMD' | 'THT' | 'Module'>('SMD');
  const [userEmail, setUserEmail] = useState('');
  const [componentLink, setComponentLink] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(Date.now());
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setStatusMessage(null);

    const trimmedName = componentName.trim();
    const trimmedEmail = userEmail.trim();
    let trimmedLink = componentLink.trim();
    const trimmedDesc = description.trim();
    const fullDesc = trimmedDesc
      ? `Preferred Package: ${preferredPackage}\n${trimmedDesc}`
      : `Preferred Package: ${preferredPackage}`;

    if (!trimmedName) {
      setStatusMessage({ type: 'error', text: 'Please enter the Component Name or Part Number.' });
      setLoading(false);
      return;
    }

    if (!trimmedEmail) {
      setStatusMessage({ type: 'error', text: 'Please enter your Email Address so we can notify you when completed.' });
      setLoading(false);
      return;
    }

    if (trimmedLink) {
      if (!/^https?:\/\//i.test(trimmedLink)) trimmedLink = `https://${trimmedLink}`;
      try {
        new URL(trimmedLink);
      } catch {
        setStatusMessage({ type: 'error', text: 'The provided Component Link is not a valid URL. Please check and try again.' });
        setLoading(false);
        return;
      }
    }

    const hasLink = Boolean(trimmedLink);
    const hasFile = Boolean(file);
    if (!hasLink && !hasFile) {
      setStatusMessage({
        type: 'error',
        text: 'Please provide at least one proof or reference: either a Datasheet Link (URL) OR an attached Datasheet / Image file.',
      });
      setLoading(false);
      return;
    }

    try {
      let fileUrl: string | null = null;
      if (file) {
        const fileName = sanitizeFileName(file.name);
        const { error: uploadError } = await supabase.storage.from('request_files').upload(fileName, file);
        if (uploadError) throw uploadError;
        const { data: publicUrlData } = supabase.storage.from('request_files').getPublicUrl(fileName);
        fileUrl = publicUrlData.publicUrl;
      }

      const { error: dbError } = await supabase.from('component_requests').insert([
        {
          component_name: trimmedName,
          user_email: trimmedEmail,
          component_link: trimmedLink || null,
          description: fullDesc,
          file_url: fileUrl,
          status: 'Pending',
        },
      ]);

      if (dbError) {
        if (dbError.message?.includes('component_link')) {
          const fallbackDesc = trimmedLink
            ? `${fullDesc}\n\nReference Link: ${trimmedLink}`
            : fullDesc;
          const { error: fallbackError } = await supabase.from('component_requests').insert([
            { component_name: trimmedName, user_email: trimmedEmail, description: fallbackDesc, file_url: fileUrl, status: 'Pending' },
          ]);
          if (fallbackError) throw fallbackError;
        } else {
          throw dbError;
        }
      }

      const telegramBotToken = process.env.NEXT_PUBLIC_TELEGRAM_BOT_TOKEN;
      const telegramChatId = process.env.NEXT_PUBLIC_TELEGRAM_CHAT_ID;
      if (telegramBotToken && telegramChatId) {
        const safeName = escapeHtml(trimmedName);
        const safeEmail = escapeHtml(trimmedEmail);
        const safeLink = trimmedLink ? escapeHtml(trimmedLink) : '';
        const safeDesc = escapeHtml(fullDesc);
        const textMessage =
          `<b>New Component Request</b>\n\n` +
          `<b>Name:</b> ${safeName}\n` +
          `<b>Email:</b> ${safeEmail}\n` +
          (safeLink ? `<b>Reference Link:</b> <a href="${safeLink}">${safeLink}</a>\n` : '') +
          `<b>Details:</b> ${safeDesc || 'Reference URL provided above'}\n\n` +
          `<b>Attachment:</b> ${fileUrl ? `<a href="${fileUrl}">${escapeHtml(file?.name || 'Attachment')}</a>` : 'None'}`;
        fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: telegramChatId, text: textMessage, parse_mode: 'HTML' }),
        }).catch((err) => console.warn('Telegram error:', err));
      }

      setStatusMessage({
        type: 'success',
        text: `Request for "${trimmedName}" submitted. We will build the symbol and footprint and email you at ${trimmedEmail} once it is ready.`,
      });
      setComponentName('');
      setUserEmail('');
      setComponentLink('');
      setDescription('');
      setFile(null);
      setFileInputKey(Date.now());
    } catch (err: unknown) {
      console.error(err);
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'An error occurred while submitting your request.',
      });
    } finally {
      setLoading(false);
    }
  };

  const hasLinkInput = Boolean(componentLink.trim());
  const hasFileInput = Boolean(file);

  return (
    <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 sm:px-12 pt-14 sm:pt-16 pb-24">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-start">
        {/* Left 4 Columns: Title, Mode Switcher, Delivery Note */}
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
                { label: 'Component Request', href: '/request/component', active: true },
                { label: 'PCB Project Request', href: '/request/project', active: false },
              ]}
            />
          </div>

          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.12, ease: KINETIC_EASE }}
            className="font-body text-[14px] leading-[20px] text-on-surface-variant text-pretty"
          >
            Verified schematic symbols, IPC-7351 footprints, and 3D STEP models are typically delivered within 48 hours of datasheet review. Provide a datasheet URL or upload a reference file.
          </motion.p>
        </div>

        {/* Right 7 Columns: Uncluttered Open Form */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.1, ease: KINETIC_EASE }}
          className="lg:col-span-7 lg:col-start-6"
        >
          {statusMessage && (
            <div
              className={`mb-6 px-4 py-3 border text-[13px] rounded-sm ${
                statusMessage.type === 'error'
                  ? 'border-accent bg-surface-container-low text-on-surface'
                  : 'border-on-surface bg-surface-container text-on-surface'
              }`}
            >
              {statusMessage.text}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-[13px] font-medium text-on-surface">
                Part Name / MPN <span className="text-accent">*</span>
              </span>
              <input
                type="text"
                required
                value={componentName}
                onChange={(e) => setComponentName(e.target.value)}
                placeholder="e.g. STM32G030F6P6 or ADS1115IDGST"
                className="w-full px-3.5 py-2.5 bg-surface border border-outline rounded-sm font-body text-[14px] text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-accent focus:ring-0 transition-colors duration-100"
              />
            </label>

            <div className="flex flex-col gap-2">
              <span className="font-label text-[13px] font-medium text-on-surface">Preferred Package</span>
              <div className="grid grid-cols-3 gap-3">
                {(['SMD', 'THT', 'Module'] as const).map((pkg) => {
                  const active = preferredPackage === pkg;
                  return (
                    <button
                      key={pkg}
                      type="button"
                      onClick={() => setPreferredPackage(pkg)}
                      className={`py-2.5 px-4 rounded-sm font-label text-[13px] font-medium text-center transition-colors duration-100 ${
                        active
                          ? 'bg-primary text-on-primary'
                          : 'bg-surface text-on-surface border border-outline hover:border-on-surface'
                      }`}
                    >
                      {pkg}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-label text-[13px] font-medium text-on-surface">
                  Datasheet URL {!hasFileInput && <span className="text-accent">*</span>}
                </span>
                <span className="font-label text-[12px] text-on-surface-variant">
                  {hasLinkInput ? 'Provided' : hasFileInput ? 'Optional' : 'URL or file required'}
                </span>
              </div>
              <input
                type="text"
                value={componentLink}
                onChange={(e) => setComponentLink(e.target.value)}
                placeholder="https://www.ti.com/lit/ds/symlink/..."
                className="w-full px-3.5 py-2.5 bg-surface border border-outline rounded-sm font-body text-[14px] text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-accent focus:ring-0 transition-colors duration-100"
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-label text-[13px] font-medium text-on-surface">
                  Reference / Schematic Upload {!hasLinkInput && <span className="text-accent">*</span>}
                </span>
                <span className="font-label text-[12px] text-on-surface-variant truncate">
                  {hasFileInput ? file?.name : hasLinkInput ? 'Optional' : 'PDF, PNG, or JPG'}
                </span>
              </div>
              <label className="flex flex-col items-center justify-center py-10 px-6 bg-surface-container border border-dashed border-outline-variant rounded-sm cursor-pointer hover:border-on-surface transition-colors duration-100 text-center">
                <span className="font-label text-[13px] font-medium text-on-surface">
                  {hasFileInput ? file?.name : 'Drop datasheet PDF, mechanical drawing, or image'}
                </span>
                <span className="font-label text-[12px] text-on-surface-variant mt-1">
                  PDF, PNG, JPG, or JPEG
                </span>
                <input
                  key={fileInputKey}
                  type="file"
                  accept=".pdf,image/png,image/jpeg,image/jpg"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="sr-only"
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
                  placeholder="engineer@company.com"
                  className="w-full pl-10 pr-3.5 py-2.5 bg-surface border border-outline rounded-sm font-body text-[14px] text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-accent focus:ring-0 transition-colors duration-100"
                />
              </div>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-[13px] font-medium text-on-surface">Notes</span>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Specific pinout conventions, courtyard clearance, or target KiCad version..."
                className="w-full px-3.5 py-2.5 bg-surface border border-outline rounded-sm font-body text-[14px] text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-accent focus:ring-0 transition-colors duration-100"
              />
            </label>

            <div className="pt-2">
              <MagneticButton className="inline-block">
                <button
                  type="submit"
                  disabled={loading}
                  className="group inline-flex items-center justify-center px-6 py-3 bg-primary text-on-primary rounded-sm font-label text-[14px] font-medium hover:opacity-90 transition-opacity duration-100 disabled:opacity-50"
                >
                  <RollerText>{loading ? 'Submitting...' : 'Submit request'}</RollerText>
                </button>
              </MagneticButton>
            </div>
          </form>
        </motion.div>
      </div>
    </main>
  );
}
