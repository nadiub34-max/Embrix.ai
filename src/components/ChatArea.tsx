import {
  ArrowUp,
  Check,
  Copy,
  FileText,
  History,
  Loader2,
  Menu,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ChatMessage } from '../types/ai';
import { FormattedContent } from './FormattedContent';
import { EmbrixLogo } from './Logo';
import { ThumbnailCard } from './ThumbnailCard';
import { WebsitePreviewCard } from './WebsitePreviewCard';

const STARTER_SUGGESTIONS = [
  'Create a modern restaurant website.',
  'Explain photosynthesis in simple English.',
  'Write a professional business proposal.',
  'Debug a JavaScript async function.',
];

interface ChatAreaProps {
  conversationId: string;
  conversationTitle: string;
  messages: ChatMessage[];
  isLoading: boolean;
  error: string | null;
  onToggleSidebar: () => void;
  onNewChat: () => void;
  onOpenSettings: () => void;
  onSendMessage: (text: string, pdfFile?: File | null) => Promise<void>;
  onRegenerateLast: () => Promise<void>;
  onEditUserMessage: (messageId: string, newText: string) => Promise<void>;
}

export function ChatArea({
  conversationId,
  conversationTitle,
  messages,
  isLoading,
  error,
  onToggleSidebar,
  onNewChat,
  onOpenSettings,
  onSendMessage,
  onRegenerateLast,
  onEditUserMessage,
}: ChatAreaProps) {
  const [input, setInput] = useState('');
  const [attachedPdf, setAttachedPdf] = useState<File | null>(null);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Reset draft & focus input immediately when switching to or creating a new chat
  useEffect(() => {
    setEditingMsgId(null);
    setAttachError(null);
    setAttachedPdf(null);
    if (messages.length === 0) {
      setInput('');
      setTimeout(() => {
        textareaRef.current?.focus();
      }, 20);
    }
  }, [conversationId]);

  const lastMessage = messages[messages.length - 1];
  const lastMessageContent = lastMessage?.content || '';
  const hasLastArtifact = Boolean(
    lastMessage?.website || lastMessage?.thumbnail || lastMessage?.image
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: isLoading ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [messages.length, lastMessageContent, hasLastArtifact, isLoading]);

  // Auto-resize textarea cleanly up to 160px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  const handleFileChange = (file: File | null) => {
    setAttachError(null);
    if (!file) return;
    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setAttachError('Only PDF files (.pdf) are supported.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setAttachError('PDF file size must be 10 MB or less.');
      return;
    }
    setAttachedPdf(file);
  };

  const submitCurrent = async () => {
    const trimmed = input.trim();
    if ((!trimmed && !attachedPdf) || isLoading) return;
    const textToSend = trimmed || `Summarize ${attachedPdf?.name || 'this PDF'}.`;
    const fileToSend = attachedPdf;
    setInput('');
    setAttachedPdf(null);
    setAttachError(null);
    await onSendMessage(textToSend, fileToSend);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitCurrent();
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard access denied
    }
  };

  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;

  return (
    <div className="flex min-w-0 flex-1 flex-col bg-white">
      {/* Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Open chat history menu"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-700 transition-colors hover:bg-slate-100"
          >
            <Menu className="h-5 w-5 md:hidden" />
            <History className="hidden h-5 w-5 md:block" />
          </button>

          <div className="flex min-w-0 items-center gap-2">
            <EmbrixLogo size={24} />
            <span className="font-display text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap sm:text-base">
              Embrix AI
            </span>
            {messages.length > 0 && (
              <span className="hidden truncate text-xs text-slate-400 sm:inline">
                / {conversationTitle}
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onNewChat}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap sm:text-sm"
          >
            <Plus className="h-4 w-4 text-blue-600" />
            <span>New Chat</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <Settings className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Scrollable Conversation Viewport */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-6 sm:py-6">
        {messages.length === 0 ? (
          <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center px-2 py-8 text-center">
            <EmbrixLogo size={42} />
            <h1 className="mt-5 font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl [text-wrap:balance]">
              What can I help you with?
            </h1>
            <p className="mt-2 text-sm text-slate-500">Your AI. Your Ideas.</p>

            <div className="mt-7 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
              {STARTER_SUGGESTIONS.map((promptText) => (
                <button
                  key={promptText}
                  type="button"
                  onClick={() => void onSendMessage(promptText)}
                  className="flex min-h-[46px] items-center rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-left text-xs text-slate-700 transition-colors hover:border-blue-300 hover:bg-white hover:text-slate-900 sm:text-sm"
                >
                  {promptText}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-6">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex w-full ${
                  msg.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                {msg.role === 'user' ? (
                  <div className="flex max-w-[88%] flex-col items-end sm:max-w-[76%]">
                    {editingMsgId === msg.id ? (
                      <div className="w-full min-w-[240px] rounded-3xl border border-blue-400 bg-white p-3.5 shadow-xs">
                        <textarea
                          rows={3}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          className="w-full resize-none rounded-xl text-sm text-slate-900 focus:outline-none"
                        />
                        <div className="mt-2.5 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="min-h-[36px] rounded-full border border-slate-200 px-3.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const next = editDraft.trim();
                              setEditingMsgId(null);
                              if (next) {
                                await onEditUserMessage(msg.id, next);
                              }
                            }}
                            className="min-h-[36px] rounded-full bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-700"
                          >
                            Save & Send
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="group flex flex-col items-end">
                        <div className="rounded-3xl bg-blue-600 px-4.5 py-3 text-[15px] leading-relaxed text-white">
                          {msg.attachment && (
                            <div className="mb-2 flex items-center gap-1.5 rounded-2xl bg-blue-700/80 px-3 py-1.5 text-xs text-blue-50">
                              <FileText className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{msg.attachment.filename}</span>
                            </div>
                          )}
                          <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                        </div>
                        <button
                          type="button"
                          disabled={isLoading}
                          onClick={() => {
                            setEditingMsgId(msg.id);
                            setEditDraft(msg.content);
                          }}
                          className="mt-1 inline-flex min-h-[32px] items-center gap-1 rounded-full px-2.5 text-xs text-slate-400 transition-opacity hover:bg-slate-100 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-40 sm:opacity-0 sm:group-hover:opacity-100"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex w-full max-w-full items-start gap-3">
                    <div className="mt-0.5 hidden sm:block">
                      <EmbrixLogo size={26} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <FormattedContent text={msg.content} />

                      {msg.website && <WebsitePreviewCard website={msg.website} />}

                      {msg.thumbnail && <ThumbnailCard thumbnail={msg.thumbnail} />}

                      {msg.image?.imageDataUrl && (
                        <div className="mt-3 overflow-hidden rounded-3xl border border-slate-200 bg-slate-50">
                          <img
                            src={msg.image.imageDataUrl}
                            alt={msg.image.prompt}
                            className="max-h-[440px] w-auto object-contain"
                          />
                        </div>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.content)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-xs text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
                        >
                          {copiedId === msg.id ? (
                            <Check className="h-3.5 w-3.5 text-blue-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </button>

                        {msg.id === lastAssistantId && !isLoading && (
                          <button
                            type="button"
                            onClick={() => void onRegenerateLast()}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-xs text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Regenerate</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {isLoading && messages[messages.length - 1]?.role !== 'assistant' && (
              <div className="flex items-center gap-3 text-sm text-slate-500">
                <div className="hidden sm:block">
                  <EmbrixLogo size={26} />
                </div>
                <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-700">
                  <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                  <span>Thinking...</span>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => void onRegenerateLast()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-red-200 bg-white px-3.5 text-xs font-medium text-red-700 hover:bg-red-100/50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Bottom Message Input Composer (Keyboard-Safe on Android Chrome) */}
      <div className="shrink-0 border-t border-slate-200 bg-white px-3 py-2.5 sm:px-6 sm:py-3.5">
        <form onSubmit={handleSubmit} className="mx-auto max-w-3xl">
          {attachError && (
            <p className="mb-2 text-xs text-red-600" role="alert">
              {attachError}
            </p>
          )}

          {attachedPdf && (
            <div className="mb-2 flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-700">
              <div className="flex min-w-0 items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-blue-600" />
                <span className="truncate font-medium">{attachedPdf.name}</span>
                <span className="shrink-0 text-slate-400 tabular-nums">
                  {Math.max(1, Math.round(attachedPdf.size / 1024))} KB
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAttachedPdf(null)}
                aria-label="Remove attached PDF"
                className="ml-2 rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="flex items-end gap-2 rounded-[28px] border border-slate-300 bg-slate-50/70 p-2 transition-colors focus-within:border-blue-500 focus-within:bg-white">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                handleFileChange(e.target.files?.[0] || null);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach PDF file"
              title="Attach PDF"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
            >
              <Paperclip className="h-5 w-5" />
            </button>

            <label htmlFor="chat-composer" className="sr-only">
              Message Embrix AI
            </label>
            <textarea
              id="chat-composer"
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void submitCurrent();
                }
              }}
              placeholder="Message Embrix AI..."
              className="max-h-40 min-h-[44px] flex-1 resize-none border-0 bg-transparent py-2.5 text-[15px] leading-snug text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />

            <button
              type="submit"
              disabled={isLoading || (!input.trim() && !attachedPdf)}
              aria-label="Send message"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {isLoading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <ArrowUp className="h-5 w-5" />
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
