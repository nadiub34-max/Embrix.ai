import {
  ArrowLeft,
  ArrowUp,
  Check,
  Code2,
  Copy,
  FileText,
  GraduationCap,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  Menu,
  PanelLeft,
  Paperclip,
  Pencil,
  PenTool,
  Plus,
  RotateCcw,
  Settings,
  Square,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { ChatMessage } from '../types/ai';
import { FormattedContent } from './FormattedContent';
import { EmbrixLogo } from './Logo';
import type { WorkspaceView } from './Sidebar';
import { ThumbnailCard } from './ThumbnailCard';
import { WebsitePreviewCard } from './WebsitePreviewCard';

interface QuickAction {
  label: string;
  description: string;
  prompt: string;
  icon: typeof PenTool;
}

const QUICK_ACTIONS: QuickAction[] = [
  {
    label: 'Write a Story',
    description: 'Short fiction, scripts & drafts',
    prompt: 'Write an engaging short sci-fi story about a solo traveler discovering an ancient ocean beneath Europa.',
    icon: PenTool,
  },
  {
    label: 'Generate Image',
    description: 'Visual concepts & AI artwork',
    prompt: 'Generate an image of a sleek electric blue sports car parked in a rain-lit minimalist city at night.',
    icon: ImageIcon,
  },
  {
    label: 'Get Ideas',
    description: 'Projects, content & business plans',
    prompt: 'Give me 6 practical, modern app or website ideas I can build this weekend to solve everyday problems.',
    icon: Lightbulb,
  },
  {
    label: 'Study Help',
    description: 'Clear explanations & practice',
    prompt: 'Explain how neural networks learn in simple terms, with a short analogy and 3 quick review questions.',
    icon: GraduationCap,
  },
];

interface ExplorePrompt {
  id: string;
  category: 'Writing' | 'Websites & Code' | 'Ideas' | 'Study Help' | 'Media & PDFs';
  title: string;
  summary: string;
  prompt: string;
  action?: 'pdf';
}

const EXPLORE_CATEGORIES = [
  'All',
  'Writing',
  'Websites & Code',
  'Ideas',
  'Study Help',
  'Media & PDFs',
] as const;

const EXPLORE_PROMPTS: ExplorePrompt[] = [
  {
    id: 'website-portfolio',
    category: 'Websites & Code',
    title: 'Build a Portfolio Website',
    summary: 'Responsive HTML, CSS & JavaScript page with live preview and ZIP download.',
    prompt: 'Create a modern minimalist developer portfolio website with dark mode, project grid, and contact form.',
  },
  {
    id: 'debug-async',
    category: 'Websites & Code',
    title: 'Debug Async JavaScript',
    summary: 'Find race conditions, unhandled promises, and clean up API error handling.',
    prompt: 'Show me common JavaScript async/await bugs and how to fix them with clean try/catch examples.',
  },
  {
    id: 'short-story',
    category: 'Writing',
    title: 'Draft a Short Story',
    summary: 'Original scene with crisp dialogue, pacing, and vivid atmosphere.',
    prompt: 'Write a compelling 400-word mystery opening set inside a quiet late-night train station.',
  },
  {
    id: 'proposal',
    category: 'Writing',
    title: 'Client Business Proposal',
    summary: 'Structured scope, timeline, deliverables, and clear next steps.',
    prompt: 'Write a concise, professional freelance web design proposal for a local coffee shop.',
  },
  {
    id: 'startup-ideas',
    category: 'Ideas',
    title: 'Weekend Project Ideas',
    summary: 'Practical software and content ideas tailored to real user needs.',
    prompt: 'Brainstorm 5 useful web tool ideas for students and freelancers with simple MVP scopes.',
  },
  {
    id: 'study-plan',
    category: 'Study Help',
    title: '7-Day Study Roadmap',
    summary: 'Focused daily milestones with active recall and quick self-tests.',
    prompt: 'Build a realistic 7-day study plan to learn Python fundamentals from scratch in 1 hour a day.',
  },
  {
    id: 'youtube-thumbnail',
    category: 'Media & PDFs',
    title: 'Create a 1280×720 Thumbnail',
    summary: 'Bold editable thumbnail card ready to export as PNG.',
    prompt: 'Make a bold high-contrast YouTube thumbnail for a video titled Build AI Apps Fast.',
  },
  {
    id: 'pdf-summary',
    category: 'Media & PDFs',
    title: 'Analyze a PDF Document',
    summary: 'Upload any PDF up to 10 MB to extract summaries, tables, and takeaways.',
    prompt: '',
    action: 'pdf',
  },
];

interface ChatAreaProps {
  conversationId: string;
  conversationTitle: string;
  activeView: WorkspaceView;
  messages: ChatMessage[];
  isLoading: boolean;
  error: string | null;
  onToggleSidebar: () => void;
  onNewChat: () => void;
  onExitExplore: () => void;
  onOpenSettings: () => void;
  onSendMessage: (text: string, pdfFile?: File | null) => Promise<void>;
  onStopGenerating: () => void;
  onRegenerateLast: () => Promise<void>;
  onEditUserMessage: (messageId: string, newText: string) => Promise<void>;
}

export function ChatArea({
  conversationId,
  conversationTitle,
  activeView,
  messages,
  isLoading,
  error,
  onToggleSidebar,
  onNewChat,
  onExitExplore,
  onOpenSettings,
  onSendMessage,
  onStopGenerating,
  onRegenerateLast,
  onEditUserMessage,
}: ChatAreaProps) {
  const [input, setInput] = useState('');
  const [attachedPdf, setAttachedPdf] = useState<File | null>(null);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [exploreCategory, setExploreCategory] =
    useState<(typeof EXPLORE_CATEGORIES)[number]>('All');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);

  const filteredExplore = useMemo(() => {
    if (exploreCategory === 'All') return EXPLORE_PROMPTS;
    return EXPLORE_PROMPTS.filter((item) => item.category === exploreCategory);
  }, [exploreCategory]);

  // Reset draft & focus input immediately when switching to or creating a new chat
  useEffect(() => {
    setEditingMsgId(null);
    setAttachError(null);
    setAttachedPdf(null);
    if (messages.length === 0 && activeView === 'chat') {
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
    if (activeView !== 'chat' || !isNearBottomRef.current) return;
    messagesEndRef.current?.scrollIntoView({
      behavior: isLoading ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [messages.length, lastMessageContent, hasLastArtifact, isLoading, activeView]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 120;
  };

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
    if (activeView === 'explore') {
      onExitExplore();
    }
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
    <div className="flex min-w-0 flex-1 flex-col bg-white text-slate-900 dark:bg-[#050811] dark:text-slate-100">
      {/* Compact Single-Row Header */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-2.5 backdrop-blur-sm dark:border-slate-800/80 dark:bg-[#050811]/95 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Toggle sidebar menu"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white"
          >
            <Menu className="h-5 w-5 md:hidden" />
            <PanelLeft className="hidden h-5 w-5 md:block" />
          </button>

          <div className="flex min-w-0 items-center gap-2">
            <span className="md:hidden">
              <EmbrixLogo size={24} />
            </span>
            <span className="font-display text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap dark:text-white md:hidden">
              Embrix AI
            </span>
            <span className="hidden truncate text-sm font-semibold text-slate-800 dark:text-slate-200 md:inline">
              {activeView === 'explore'
                ? 'Explore Prompts'
                : messages.length > 0
                  ? conversationTitle
                  : 'New Chat'}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {activeView === 'explore' ? (
            <button
              type="button"
              onClick={onExitExplore}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-800 dark:bg-[#0F172A] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>Back to Chat</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onNewChat}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-400 hover:text-blue-600 whitespace-nowrap dark:border-slate-800 dark:bg-[#0F172A] dark:text-slate-200 dark:hover:border-blue-500/60 dark:hover:text-blue-300"
            >
              <Plus className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>New Chat</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white"
          >
            <Settings className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Main Scrollable Viewport */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="relative flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-6 sm:py-6"
      >
        {activeView === 'explore' ? (
          <div className="mx-auto w-full max-w-4xl py-2 sm:py-4">
            <div className="max-w-2xl">
              <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                Explore what Embrix AI can do
              </h1>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Tap any prompt to start a real conversation powered by Google Gemini.
              </p>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-1.5">
              {EXPLORE_CATEGORIES.map((category) => {
                const active = exploreCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setExploreCategory(category)}
                    className={`min-h-[38px] rounded-xl px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-400 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0A101E] dark:text-slate-300 dark:hover:border-blue-500/60 dark:hover:text-white'
                    }`}
                  >
                    {category}
                  </button>
                );
              })}
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {filteredExplore.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.action === 'pdf') {
                      onExitExplore();
                      fileInputRef.current?.click();
                    } else {
                      void onSendMessage(item.prompt);
                    }
                  }}
                  className="group flex min-h-[104px] flex-col items-start justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-left transition-colors hover:border-blue-400 hover:bg-white dark:border-slate-800/90 dark:bg-[#0A101E] dark:hover:border-blue-500/70 dark:hover:bg-[#0F172A]"
                >
                  <div>
                    <div className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                      {item.category}
                    </div>
                    <h2 className="mt-1 font-display text-[15px] font-semibold text-slate-900 dark:text-white">
                      {item.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {item.summary}
                    </p>
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-slate-500 transition-colors group-hover:text-blue-600 dark:text-slate-400 dark:group-hover:text-blue-400">
                    {item.action === 'pdf' ? (
                      <>
                        <Paperclip className="h-3.5 w-3.5" />
                        <span>Upload PDF</span>
                      </>
                    ) : (
                      <>
                        <Code2 className="h-3.5 w-3.5" />
                        <span>Try prompt</span>
                      </>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : messages.length === 0 ? (
          <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center px-2 py-8 text-center">
            {/* Subtle Electric Blue Ambient Halo behind Logo Only */}
            <div className="relative flex items-center justify-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute h-24 w-24 rounded-full bg-blue-600/18 blur-2xl dark:bg-blue-500/25"
              />
              <div className="relative">
                <EmbrixLogo size={48} />
              </div>
            </div>

            <h1 className="mt-6 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl [text-wrap:balance]">
              What can I help you with?
            </h1>
            <p className="mt-2.5 text-sm text-slate-500 dark:text-slate-400 sm:text-[15px]">
              Your AI. Your Ideas. Ask anything, write, build websites, or analyze PDFs.
            </p>

            {/* 4 Clean Quick-Action Buttons */}
            <div className="mt-8 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
              {QUICK_ACTIONS.map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.label}
                    type="button"
                    disabled={isLoading}
                    onClick={() => void onSendMessage(action.prompt)}
                    className="group flex min-h-[60px] items-center gap-3.5 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-left transition-colors hover:border-blue-400 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50 dark:border-slate-800 dark:bg-[#0A101E] dark:hover:border-blue-500/70 dark:hover:bg-[#0F172A]"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 transition-colors group-hover:bg-blue-600 group-hover:text-white dark:bg-blue-500/15 dark:text-blue-400 dark:group-hover:bg-blue-600 dark:group-hover:text-white">
                      <Icon className="h-4.5 w-4.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {action.label}
                      </span>
                      <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                        {action.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-6 pb-2">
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
                      <div className="w-full min-w-[240px] rounded-2xl border border-blue-500 bg-white p-3.5 shadow-sm dark:bg-[#0F172A]">
                        <textarea
                          rows={3}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          className="w-full resize-none rounded-xl bg-transparent text-sm text-slate-900 focus:outline-none dark:text-slate-100"
                        />
                        <div className="mt-2.5 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="min-h-[36px] rounded-xl border border-slate-200 px-3.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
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
                            className="min-h-[36px] rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-500"
                          >
                            Save & Send
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="group flex flex-col items-end">
                        <div className="rounded-3xl rounded-br-lg bg-blue-600 px-4.5 py-3 text-[15px] leading-relaxed text-white shadow-xs">
                          {msg.attachment && (
                            <div className="mb-2 flex items-center gap-1.5 rounded-xl bg-blue-700/80 px-3 py-1.5 text-xs text-blue-50">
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
                          className="mt-1 inline-flex min-h-[32px] items-center gap-1 rounded-xl px-2.5 text-xs text-slate-400 transition-opacity hover:bg-slate-100 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-200 sm:opacity-0 sm:group-hover:opacity-100"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex w-full max-w-full items-start gap-3">
                    <div className="mt-0.5 hidden shrink-0 sm:block">
                      <EmbrixLogo size={26} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <FormattedContent text={msg.content} />

                      {msg.website && <WebsitePreviewCard website={msg.website} />}

                      {msg.thumbnail && <ThumbnailCard thumbnail={msg.thumbnail} />}

                      {msg.image?.imageDataUrl && (
                        <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-[#0A101E]">
                          <img
                            src={msg.image.imageDataUrl}
                            alt={msg.image.prompt}
                            referrerPolicy="no-referrer"
                            className="max-h-[440px] w-auto object-contain"
                          />
                        </div>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.content)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 text-xs text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100"
                        >
                          {copiedId === msg.id ? (
                            <Check className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </button>

                        {msg.id === lastAssistantId && !isLoading && (
                          <button
                            type="button"
                            onClick={() => void onRegenerateLast()}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 text-xs text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100"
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
              <div className="flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
                <div className="hidden shrink-0 sm:block">
                  <EmbrixLogo size={26} />
                </div>
                <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-[#0A101E] dark:text-slate-300">
                  <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
                  <span>Thinking...</span>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
              >
                <span className="min-w-0 flex-1 break-words">{error}</span>
                <button
                  type="button"
                  onClick={() => void onRegenerateLast()}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 text-xs font-medium text-red-700 hover:bg-red-100/60 dark:border-red-500/40 dark:bg-red-950/60 dark:text-red-200 dark:hover:bg-red-900/50"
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
      <div className="shrink-0 bg-white px-3 pt-2 pb-3 dark:bg-[#050811] sm:px-6 sm:pb-4">
        <form onSubmit={handleSubmit} className="mx-auto max-w-3xl">
          {attachError && (
            <p className="mb-2 text-xs text-red-600 dark:text-red-400" role="alert">
              {attachError}
            </p>
          )}

          {attachedPdf && (
            <div className="mb-2 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-[#0A101E] dark:text-slate-200">
              <div className="flex min-w-0 items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <span className="truncate font-medium">{attachedPdf.name}</span>
                <span className="shrink-0 text-slate-400 dark:text-slate-500 tabular-nums">
                  {Math.max(1, Math.round(attachedPdf.size / 1024))} KB
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAttachedPdf(null)}
                aria-label="Remove attached PDF"
                className="ml-2 rounded-lg p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="flex items-end gap-2 rounded-3xl border border-slate-300 bg-slate-50 p-2 transition-colors focus-within:border-blue-500 focus-within:bg-white dark:border-slate-800 dark:bg-[#0F172A] dark:focus-within:border-blue-500/80 dark:focus-within:bg-[#111B30]">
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
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-slate-500 transition-colors hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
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
              className="max-h-40 min-h-[44px] flex-1 resize-none border-0 bg-transparent py-2.5 text-[15px] leading-snug text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
            />

            {isLoading ? (
              <button
                type="button"
                onClick={onStopGenerating}
                aria-label="Stop generating response"
                title="Stop generating"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-200 text-slate-900 transition-colors hover:bg-slate-300 dark:bg-slate-700 dark:text-white dark:hover:bg-slate-600"
              >
                <Square className="h-4 w-4 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim() && !attachedPdf}
                aria-label="Send message"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-600 text-white transition-colors hover:bg-blue-500 active:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
              >
                <ArrowUp className="h-5 w-5" />
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
