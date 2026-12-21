import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const {
      componentId,
      componentName,
      mpn,
      packageName,
      issueType,
      description,
      reporterEmail,
    } = body as {
      componentId?: string | number;
      componentName?: string;
      mpn?: string;
      packageName?: string;
      issueType?: string;
      description?: string;
      reporterEmail?: string;
    };

    if (!componentId || !componentName || !issueType || !description?.trim()) {
      return NextResponse.json(
        { error: 'Please select an issue type and describe the issue.' },
        { status: 400 }
      );
    }

    const telegramBotToken =
      process.env.TELEGRAM_BOT_TOKEN || process.env.NEXT_PUBLIC_TELEGRAM_BOT_TOKEN;
    const telegramChatId =
      process.env.TELEGRAM_CHAT_ID || process.env.NEXT_PUBLIC_TELEGRAM_CHAT_ID;

    let notified = false;
    if (telegramBotToken && telegramChatId) {
      const safeName = escapeHtml(String(componentName));
      const safeMpn = escapeHtml(String(mpn || componentName));
      const safePkg = packageName ? escapeHtml(String(packageName)) : 'Default / Shared';
      const safeType = escapeHtml(String(issueType));
      const safeDesc = escapeHtml(String(description).trim());
      const safeEmail = reporterEmail?.trim()
        ? escapeHtml(String(reporterEmail).trim())
        : 'Anonymous';

      const textMessage =
        `⚠️ <b>Component Issue Report</b>\n\n` +
        `📌 <b>Component:</b> ${safeName} (ID #${escapeHtml(String(componentId))})\n` +
        `🏷️ <b>MPN:</b> <code>${safeMpn}</code>\n` +
        `📦 <b>Package:</b> ${safePkg}\n` +
        `🔎 <b>Issue Type:</b> ${safeType}\n` +
        `📧 <b>Reporter:</b> ${safeEmail}\n\n` +
        `📝 <b>Details:</b>\n${safeDesc}\n\n` +
        `🔗 <a href="https://pcb-platform.vercel.app/components/${escapeHtml(String(componentId))}">Open Component Page</a>`;

      try {
        const tgRes = await fetch(
          `https://api.telegram.org/bot${telegramBotToken}/sendMessage`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: telegramChatId,
              text: textMessage,
              parse_mode: 'HTML',
            }),
          }
        );
        notified = tgRes.ok;
        if (!tgRes.ok) {
          console.warn('[report-issue] Telegram responded with status:', tgRes.status);
        }
      } catch (tgErr) {
        console.warn('[report-issue] Telegram dispatch failed:', tgErr);
      }
    } else {
      console.log('[report-issue] Logged (Telegram env not configured):', {
        componentId,
        componentName,
        mpn,
        packageName,
        issueType,
        reporterEmail: reporterEmail || 'Anonymous',
        description: description.trim(),
      });
    }

    return NextResponse.json({
      success: true,
      notified,
      message: 'Issue report submitted. The S SQUARE ELECTRONICS team will review and verify the library files.',
    });
  } catch (err: unknown) {
    console.error('report-issue API error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to submit issue report.' },
      { status: 500 }
    );
  }
}
