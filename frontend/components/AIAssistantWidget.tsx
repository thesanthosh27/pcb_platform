'use client';
import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';

interface MatchedComponent {
  id: number | string;
  name: string;
  description?: string | null;
  tags?: string | null;
  category?: string | null;
  mpn?: string | null;
  manufacturer?: string | null;
  mounting_type?: string | null;
  pin_count?: number | null;
  packages?: string[];
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  matchedComponents?: MatchedComponent[];
}

const STARTER_PROMPTS = [
  'What components are in the catalog?',
  'How to import .kicad_sym into KiCAD?',
  'How to add footprint .kicad_mod?',
  'Request a custom PCB design',
  'How to request a missing component?',
];

function FormattedMessageContent({ content }: { content: string }) {
  const cleaned = content
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s*/gm, '')
    .trim();

  const lines = cleaned.split('\n');

  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed">
      {lines.map((line, lineIdx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={lineIdx} className="h-1" />;

        const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('* ') || /^\d+\.\s/.test(trimmed);
        const cleanLine = isBullet ? trimmed.replace(/^[-*]\s+|\d+\.\s+/, '') : trimmed;
        const tokenRegex = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|`[^`]+`)/g;
        const parts = cleanLine.split(tokenRegex);

        const renderedLine = parts.map((part, pIdx) => {
          if (!part) return null;

          const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
          if (linkMatch) {
            const [, title, href] = linkMatch;
            const isInternal = href.startsWith('/') || href.startsWith('#');
            if (isInternal) {
              return (
                <Link
                  key={pIdx}
                  href={href}
                  className="text-on-surface hover:text-accent font-medium underline underline-offset-2 transition-colors"
                >
                  {title} ↗
                </Link>
              );
            }
            return (
              <a
                key={pIdx}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-on-surface hover:text-accent font-medium underline underline-offset-2 transition-colors"
              >
                {title} ↗
              </a>
            );
          }

          const boldMatch = part.match(/^\*\*([^*]+)\*\*$/);
          if (boldMatch) {
            return <strong key={pIdx} className="font-medium text-on-surface">{boldMatch[1]}</strong>;
          }

          const codeMatch = part.match(/^`([^`]+)`$/);
          if (codeMatch) {
            return (
              <span key={pIdx} className="px-1 bg-surface-container text-on-surface text-[12px] border border-outline">
                {codeMatch[1]}
              </span>
            );
          }

          return <span key={pIdx}>{part}</span>;
        });

        if (isBullet) {
          return (
            <div key={lineIdx} className="flex items-start gap-2 pl-1">
              <span className="w-1 h-1 bg-accent mt-2 flex-shrink-0" aria-hidden="true" />
              <span className="flex-1">{renderedLine}</span>
            </div>
          );
        }

        return <p key={lineIdx}>{renderedLine}</p>;
      })}
    </div>
  );
}

export default function AIAssistantWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Hello! 👋 I am the **S SQUARE ELECTRONICS AI Assistant**. Ask me about components in our catalog, KiCAD `.kicad_sym` / `.kicad_mod` imports, or custom PCB design!',
      timestamp: 'Now',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) scrollToBottom();
  }, [messages, isOpen, loading]);

  const handleSend = async (textToSend?: string) => {
    const query = (textToSend || input).trim();
    if (!query || loading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInput('');
    setLoading(true);

    try {
      const historyPayload = newMessages
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch('/api/ai-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: historyPayload }),
      });

      const data = await res.json();
      const replyText =
        data.reply ||
        'You can browse our [Components Catalog](/components) or submit your request at [Request Component](/request/component).';

      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          content: replyText,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          matchedComponents: data.matchedComponents,
        },
      ]);
    } catch (err) {
      console.error('Chat error:', err);
      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          content: 'Unable to reach support right now. Please explore our [Components Catalog](/components) or try again.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleClearChat = () => {
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content:
          'Hello! 👋 I am the **S SQUARE ELECTRONICS AI Assistant**. Ask me about components in our catalog, KiCAD `.kicad_sym` / `.kicad_mod` imports, or custom PCB design!',
        timestamp: 'Now',
      },
    ]);
  };

  return (
    <div className="fixed bottom-6 right-6 sm:right-12 z-40 flex flex-col items-end">
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            className="mb-3 w-[92vw] sm:w-[390px] h-[520px] max-h-[78vh] bg-surface border border-outline rounded-sm flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-3.5 border-b border-outline flex items-center justify-between">
              <div className="min-w-0 pr-3">
                <h3 className="font-title text-[15px] font-medium text-on-surface truncate">
                  S SQUARE AI Assistant
                </h3>
                <p className="font-label text-[11px] text-on-surface-variant truncate mt-0.5">
                  S SQUARE ELECTRONICS • Instant Hardware Support
                </p>
              </div>

              <div className="flex items-center gap-3 flex-shrink-0">
                <button
                  type="button"
                  onClick={handleClearChat}
                  title="Clear conversation"
                  className="font-label text-[12px] text-on-surface-variant hover:text-on-surface transition-colors"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close assistant"
                  className="text-on-surface-variant hover:text-on-surface text-lg leading-none transition-colors"
                >
                  ×
                </button>
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto divide-y divide-outline bg-surface">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`px-5 py-3.5 ${isUser ? 'bg-surface-container-low' : 'bg-surface'}`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-on-surface-variant mb-1.5 tabular-nums">
                      <span>{isUser ? 'You' : 'Assistant'}</span>
                      <span>{msg.timestamp}</span>
                    </div>

                    {isUser ? (
                      <p className="text-[13px] text-on-surface whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                    ) : (
                      <div className="text-on-surface">
                        <FormattedMessageContent content={msg.content} />

                        {msg.matchedComponents && msg.matchedComponents.length > 0 && (
                          <div className="mt-3 pt-3 border-t border-outline space-y-2">
                            <p className="text-[11px] text-on-surface-variant tabular-nums">
                              Matches ({msg.matchedComponents.length})
                            </p>
                            <div className="divide-y divide-outline border-t border-b border-outline">
                              {msg.matchedComponents.map((comp) => (
                                <div key={comp.id} className="py-2.5 flex items-center justify-between gap-3">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="font-medium text-on-surface text-[13px] truncate">
                                        {comp.mpn || comp.name}
                                      </span>
                                      <span className="text-[11px] text-on-surface-variant tabular-nums">
                                        #{comp.id}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-on-surface-variant truncate mt-0.5 tabular-nums">
                                      {[
                                        comp.category && comp.category !== 'Other' ? comp.category : null,
                                        comp.mounting_type && comp.mounting_type !== 'Unspecified' ? comp.mounting_type : null,
                                        comp.pin_count ? `${comp.pin_count} pins` : null,
                                        comp.packages && comp.packages.length > 0 ? comp.packages.join(', ') : null,
                                      ]
                                        .filter(Boolean)
                                        .join(' · ') || comp.description || ''}
                                    </p>
                                  </div>
                                  <Link
                                    href={`/components/${comp.id}`}
                                    className="flex-shrink-0 px-2.5 py-1.5 bg-primary text-on-primary rounded-sm text-[11px] font-medium hover:opacity-90 transition-opacity"
                                  >
                                    Open Component →
                                  </Link>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {loading && (
                <div className="px-5 py-3.5 bg-surface flex items-center gap-2 text-on-surface-variant text-[12px]">
                  <span className="w-3 h-3 border border-outline border-t-on-surface rounded-full animate-spin" />
                  <span>Checking catalog...</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {messages.length === 1 && (
              <div className="px-4 py-2.5 bg-surface-container-low border-t border-outline overflow-x-auto no-scrollbar">
                <div className="flex gap-1.5 flex-nowrap">
                  {STARTER_PROMPTS.map((prompt, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      className="px-2.5 py-1.5 bg-surface border border-outline hover:border-on-surface rounded-sm text-[11px] text-on-surface whitespace-nowrap transition-colors flex-shrink-0"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="p-3 bg-surface border-t border-outline">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSend();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask about a part or package..."
                  disabled={loading}
                  className="flex-1 px-3 py-2 bg-surface border border-outline rounded-sm font-body text-[13px] text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-accent focus:ring-0 disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || loading}
                  className="px-3.5 py-2 bg-primary text-on-primary rounded-sm font-label text-[12px] font-medium hover:opacity-90 transition-opacity disabled:opacity-40"
                >
                  Send
                </button>
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Minimal Stitch Ask Assistant Trigger */}
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className="inline-flex items-center gap-2 px-4 py-2.5 bg-surface border border-outline rounded-sm text-on-surface hover:border-on-surface transition-colors duration-100"
        aria-label="Open S SQUARE AI Assistant"
      >
        <span className="w-1.5 h-1.5 bg-accent rounded-sm inline-block" aria-hidden="true" />
        <span className="font-label text-[13px] font-medium">Ask Assistant</span>
      </button>
    </div>
  );
}
