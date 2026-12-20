import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  Check,
  Code2,
  Copy,
  Download,
  FileText,
  History,
  Image as ImageIcon,
  Loader2,
  Menu,
  MessageSquarePlus,
  PanelLeft,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { ChatMessage } from '../types/ai';
import { FormattedContent } from './FormattedContent';
import { PakMindLogo } from './Logo';
import type { WorkspaceView } from './Sidebar';
import { ThumbnailCard } from './ThumbnailCard';
import { WebsitePreviewCard } from './WebsitePreviewCard';

const MAX_PDF_BYTES = 25 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ASPECT_RATIOS = ['1:1', '16:9', '4:3', '3:4'] as const;
type AspectRatioOption = (typeof ASPECT_RATIOS)[number];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function classifyUpload(file: File): { ok: true; kind: 'pdf' | 'image' } | { ok: false; error: string } {
  const lowerName = file.name.toLowerCase();
  const lowerType = (file.type || '').toLowerCase();

  const isPdf = lowerType === 'application/pdf' || lowerName.endsWith('.pdf');
  const isImage =
    lowerType === 'image/jpeg' ||
    lowerType === 'image/jpg' ||
    lowerType === 'image/png' ||
    lowerType === 'image/webp' ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg') ||
    lowerName.endsWith('.png') ||
    lowerName.endsWith('.webp');

  if (!isPdf && !isImage) {
    return {
      ok: false,
      error: 'Unsupported file type. Choose a PDF (.pdf) or an image (.jpg, .jpeg, .png, .webp).',
    };
  }
  if (isPdf && file.size > MAX_PDF_BYTES) {
    return {
      ok: false,
      error: `PDF is too large (${formatBytes(file.size)}). Maximum supported size is 25 MB.`,
    };
  }
  if (isImage && file.size > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      error: `Image is too large (${formatBytes(file.size)}). Maximum supported image size is 10 MB.`,
    };
  }
  if (file.size === 0) {
    return { ok: false, error: 'The selected file is empty.' };
  }
  return { ok: true, kind: isPdf ? 'pdf' : 'image' };
}

function downloadDataUrlImage(dataUrl: string, prompt: string) {
  const match = dataUrl.match(/^data:image\/([a-zA-Z0-9+]+);base64,/);
  const ext = match?.[1] === 'jpeg' ? 'jpg' : match?.[1] || 'png';
  const slug =
    prompt
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'pakmind-image';
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `${slug}.${ext}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

interface ExplorePrompt {
  id: string;
  category: 'Writing' | 'Websites & Code' | 'Ideas' | 'Study Help' | 'Media & PDFs';
  title: string;
  summary: string;
  prompt: string;
  action?: 'upload' | 'image';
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
    prompt:
      'Create a modern minimalist developer portfolio website with dark mode, project grid, and contact form.',
  },
  {
    id: 'debug-async',
    category: 'Websites & Code',
    title: 'Debug Async JavaScript',
    summary: 'Find race conditions, unhandled promises, and clean up API error handling.',
    prompt:
      'Show me common JavaScript async/await bugs and how to fix them with clean try/catch examples.',
  },
  {
    id: 'short-story',
    category: 'Writing',
    title: 'Draft a Short Story',
    summary: 'Original scene in English, Urdu, or Roman Urdu with crisp dialogue.',
    prompt:
      'Write a compelling 350-word story set in Lahore on a rainy evening near a quiet chai stall.',
  },
  {
    id: 'proposal',
    category: 'Writing',
    title: 'Client Business Proposal',
    summary: 'Structured scope, timeline, deliverables, and clear next steps.',
    prompt:
      'Write a concise, professional freelance web design proposal for a local cafe in Islamabad.',
  },
  {
    id: 'startup-ideas',
    category: 'Ideas',
    title: 'Weekend Project Ideas',
    summary: 'Practical software and content ideas tailored to real user needs.',
    prompt:
      'Brainstorm 5 useful web tool ideas for Pakistani students and freelancers with simple MVP scopes.',
  },
  {
    id: 'study-plan',
    category: 'Study Help',
    title: '7-Day Study Roadmap',
    summary: 'Focused daily milestones with active recall and quick self-tests.',
    prompt:
      'Build a realistic 7-day study plan to learn Python fundamentals from scratch in 1 hour a day.',
  },
  {
    id: 'image-gen',
    category: 'Media & PDFs',
    title: 'Generate an AI Image',
    summary: 'Describe any scene and generate a real image with Gemini.',
    prompt: '',
    action: 'image',
  },
  {
    id: 'pdf-summary',
    category: 'Media & PDFs',
    title: 'Analyze a PDF or Image',
    summary: 'Upload PDFs (up to 25 MB) or JPG, PNG, WEBP images for instant analysis.',
    prompt: '',
    action: 'upload',
  },
];

interface ChatAreaProps {
  conversationId: string;
  conversationTitle: string;
  activeView: WorkspaceView;
  messages: ChatMessage[];
  isLoading: boolean;
  loadingStatus?: string | null;
  error: string | null;
  onToggleSidebar: () => void;
  onOpenHistory: () => void;
  onNewChat: () => void;
  onExitExplore: () => void;
  onOpenSettings: () => void;
  onSendMessage: (text: string, file?: File | null) => Promise<void>;
  onGenerateImage: (prompt: string, aspectRatio: AspectRatioOption) => Promise<void>;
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
  loadingStatus,
  error,
  onToggleSidebar,
  onOpenHistory,
  onNewChat,
  onExitExplore,
  onOpenSettings,
  onSendMessage,
  onGenerateImage,
  onStopGenerating,
  onRegenerateLast,
  onEditUserMessage,
}: ChatAreaProps) {
  const [input, setInput] = useState('');
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [attachedKind, setAttachedKind] = useState<'pdf' | 'image' | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [imageMode, setImageMode] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>('1:1');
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
  const submittingRef = useRef(false);

  const filteredExplore = useMemo(() => {
    if (exploreCategory === 'All') return EXPLORE_PROMPTS;
    return EXPLORE_PROMPTS.filter((item) => item.category === exploreCategory);
  }, [exploreCategory]);

  // Clean up object URLs on change or unmount (prevents memory leaks on Android Chrome)
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const clearAttachment = () => {
    setAttachedFile(null);
    setAttachedKind(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setAttachError(null);
  };

  // Reset draft & focus input cleanly when switching to or creating a new chat
  useEffect(() => {
    setEditingMsgId(null);
    clearAttachment();
    setImageMode(false);
    if (messages.length === 0 && activeView === 'chat') {
      setInput('');
      const timer = window.setTimeout(() => {
        textareaRef.current?.focus();
      }, 25);
      return () => window.clearTimeout(timer);
    }
    return undefined;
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

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  const handleFileChange = (file: File | null) => {
    setAttachError(null);
    if (!file) return;
    const result = classifyUpload(file);
    if (!result.ok) {
      setAttachError(result.error);
      return;
    }

    setImageMode(false);
    setAttachedFile(file);
    setAttachedKind(result.kind);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return result.kind === 'image' ? URL.createObjectURL(file) : null;
    });

    if (activeView === 'explore') {
      onExitExplore();
    }
    window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 30);
  };

  const activateImageMode = () => {
    clearAttachment();
    setImageMode(true);
    if (activeView === 'explore') {
      onExitExplore();
    }
    window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 30);
  };

  const submitCurrent = async () => {
    const trimmed = input.trim();
    if (isLoading || submittingRef.current) return;

    if (imageMode) {
      if (!trimmed) return;
      submittingRef.current = true;
      setInput('');
      setImageMode(false);
      try {
        await onGenerateImage(trimmed, aspectRatio);
      } finally {
        submittingRef.current = false;
      }
      return;
    }

    if (!trimmed && !attachedFile) return;
    submittingRef.current = true;
    const defaultPrompt =
      attachedKind === 'image'
        ? `Describe and analyze this image (${attachedFile?.name || 'image'}).`
        : `Summarize ${attachedFile?.name || 'this PDF'}.`;
    const textToSend = trimmed || defaultPrompt;
    const fileToSend = attachedFile;
    setInput('');
    clearAttachment();
    try {
      await onSendMessage(textToSend, fileToSend);
    } finally {
      submittingRef.current = false;
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitCurrent();
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard access denied
    }
  };

  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;
  const canSend = imageMode ? Boolean(input.trim()) : Boolean(input.trim() || attachedFile);

  const featureCards = [
    {
      id: 'new-chat',
      label: 'New Chat',
      description: 'Start a fresh conversation',
      icon: MessageSquarePlus,
      onClick: () => {
        onNewChat();
        window.setTimeout(() => textareaRef.current?.focus(), 30);
      },
    },
    {
      id: 'generate-image',
      label: 'Generate Image',
      description: 'Create images with a prompt',
      icon: ImageIcon,
      onClick: activateImageMode,
    },
    {
      id: 'upload-file',
      label: 'Upload File',
      description: 'Images or PDFs up to 25 MB',
      icon: Upload,
      onClick: () => fileInputRef.current?.click(),
    },
    {
      id: 'chat-history',
      label: 'Chat History',
      description: 'Search past conversations',
      icon: History,
      onClick: onOpenHistory,
    },
  ];

  return (
    <div className="flex min-w-0 flex-1 flex-col bg-white text-zinc-900 dark:bg-[#0B0D0E] dark:text-zinc-100">
      {/* Clean Single-Row Header — No Pro button */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-zinc-200 bg-white/95 px-2.5 backdrop-blur-sm dark:border-zinc-800/80 dark:bg-[#0B0D0E]/95 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Toggle sidebar menu"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800/80 dark:hover:text-white"
          >
            <Menu className="h-5 w-5 md:hidden" />
            <PanelLeft className="hidden h-5 w-5 md:block" />
          </button>

          <div className="flex min-w-0 items-center gap-2">
            <span className="md:hidden">
              <PakMindLogo size={24} />
            </span>
            <span className="font-display text-sm font-bold tracking-tight whitespace-nowrap text-zinc-900 dark:text-white md:hidden">
              PakMind<span className="text-emerald-600 dark:text-emerald-400">.Ai</span>
            </span>
            <span className="hidden truncate text-sm font-semibold text-zinc-800 dark:text-zinc-200 md:inline">
              {activeView === 'explore'
                ? 'Explore Prompts'
                : messages.length > 0
                  ? conversationTitle
                  : 'PakMind.Ai'}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {activeView === 'explore' ? (
            <button
              type="button"
              onClick={onExitExplore}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 text-xs font-medium whitespace-nowrap text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-[#171B1E] dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <ArrowLeft className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>Back to Chat</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onNewChat}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 text-xs font-medium whitespace-nowrap text-zinc-700 transition-colors hover:border-emerald-400 hover:text-emerald-600 dark:border-zinc-800 dark:bg-[#171B1E] dark:text-zinc-200 dark:hover:border-emerald-500/60 dark:hover:text-emerald-400"
            >
              <Plus className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>New Chat</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800/80 dark:hover:text-white"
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
              <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-900 dark:text-white sm:text-3xl">
                Explore what PakMind.Ai can do
              </h1>
              <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
                Tap any card to start a real conversation powered by Google Gemini.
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
                    className={`min-h-[38px] rounded-xl px-3.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-emerald-600 text-white'
                        : 'border border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-emerald-400 hover:text-zinc-900 dark:border-zinc-800 dark:bg-[#111416] dark:text-zinc-300 dark:hover:border-emerald-500/60 dark:hover:text-white'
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
                    if (item.action === 'upload') {
                      onExitExplore();
                      fileInputRef.current?.click();
                    } else if (item.action === 'image') {
                      activateImageMode();
                    } else {
                      void onSendMessage(item.prompt);
                    }
                  }}
                  className="group flex min-h-[104px] flex-col items-start justify-between rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4 text-left transition-colors hover:border-emerald-400 hover:bg-white dark:border-zinc-800/90 dark:bg-[#111416] dark:hover:border-emerald-500/70 dark:hover:bg-[#171B1E]"
                >
                  <div>
                    <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      {item.category}
                    </div>
                    <h2 className="mt-1 font-display text-[15px] font-semibold text-zinc-900 dark:text-white">
                      {item.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                      {item.summary}
                    </p>
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-zinc-500 transition-colors group-hover:text-emerald-600 dark:text-zinc-400 dark:group-hover:text-emerald-400">
                    {item.action === 'upload' ? (
                      <>
                        <Paperclip className="h-3.5 w-3.5" />
                        <span>Upload File</span>
                      </>
                    ) : item.action === 'image' ? (
                      <>
                        <ImageIcon className="h-3.5 w-3.5" />
                        <span>Create Image</span>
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
            <div className="relative flex items-center justify-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute h-24 w-24 rounded-full bg-emerald-500/18 blur-2xl dark:bg-emerald-500/22"
              />
              <div className="relative">
                <PakMindLogo size={52} />
              </div>
            </div>

            <h1 className="mt-6 font-display text-2xl font-bold tracking-tight text-zinc-900 dark:text-white sm:text-3xl [text-wrap:balance]">
              Hello! 👋 How can I help you today?
            </h1>
            <p className="mt-2.5 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
              PakMind.Ai is ready to chat in English, Urdu, or Roman Urdu, analyze images and PDFs up to 25 MB, or generate visuals.
            </p>

            {/* 4 Functional Feature Cards */}
            <div className="mt-8 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
              {featureCards.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    disabled={isLoading}
                    onClick={card.onClick}
                    className="group flex min-h-[68px] items-center gap-3.5 rounded-2xl border border-zinc-200 bg-zinc-50/80 px-4 py-3.5 text-left transition-colors hover:border-emerald-400 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-50 dark:border-zinc-800 dark:bg-[#111416] dark:hover:border-emerald-500/70 dark:hover:bg-[#171B1E]"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-600 transition-colors group-hover:bg-emerald-600 group-hover:text-white dark:bg-emerald-500/15 dark:text-emerald-400 dark:group-hover:bg-emerald-600 dark:group-hover:text-white">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-zinc-900 dark:text-white">
                        {card.label}
                      </span>
                      <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                        {card.description}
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
                      <div className="w-full min-w-[240px] rounded-2xl border border-emerald-500 bg-white p-3.5 shadow-sm dark:bg-[#171B1E]">
                        <textarea
                          rows={3}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          className="w-full resize-none rounded-xl bg-transparent text-sm text-zinc-900 focus:outline-none dark:text-zinc-100"
                        />
                        <div className="mt-2.5 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="min-h-[36px] rounded-xl border border-zinc-200 px-3.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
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
                            className="min-h-[36px] rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500"
                          >
                            Save & Send
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="group flex flex-col items-end">
                        <div className="rounded-3xl rounded-br-lg bg-emerald-600 px-4.5 py-3 text-[15px] leading-relaxed text-white shadow-xs">
                          {msg.attachment && (
                            <div className="mb-2.5">
                              {msg.attachment.kind === 'image' && msg.attachment.previewDataUrl ? (
                                <div className="overflow-hidden rounded-xl border border-emerald-400/30 bg-black/20">
                                  <img
                                    src={msg.attachment.previewDataUrl}
                                    alt={msg.attachment.filename}
                                    className="max-h-56 w-auto object-contain"
                                  />
                                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] text-emerald-50/90">
                                    <span className="truncate">{msg.attachment.filename}</span>
                                    <span className="shrink-0 tabular-nums">
                                      {formatBytes(msg.attachment.fileSizeBytes)}
                                    </span>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2 rounded-xl bg-emerald-700/80 px-3 py-1.5 text-xs text-emerald-50">
                                  {msg.attachment.kind === 'image' ? (
                                    <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                                  ) : (
                                    <FileText className="h-3.5 w-3.5 shrink-0" />
                                  )}
                                  <span className="truncate">{msg.attachment.filename}</span>
                                  <span className="shrink-0 opacity-80 tabular-nums">
                                    {formatBytes(msg.attachment.fileSizeBytes)}
                                  </span>
                                </div>
                              )}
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
                          className="mt-1 inline-flex min-h-[32px] items-center gap-1 rounded-xl px-2.5 text-xs text-zinc-400 transition-opacity hover:bg-zinc-100 hover:text-zinc-700 disabled:pointer-events-none disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 sm:opacity-0 sm:group-hover:opacity-100"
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
                      <PakMindLogo size={26} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <FormattedContent text={msg.content} />

                      {msg.website && <WebsitePreviewCard website={msg.website} />}

                      {msg.thumbnail && <ThumbnailCard thumbnail={msg.thumbnail} />}

                      {msg.image?.connected && msg.image.imageDataUrl && (
                        <div className="mt-3 overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-[#111416]">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-3.5 py-2 text-xs dark:border-zinc-800">
                            <span className="text-zinc-600 dark:text-zinc-400">
                              {msg.image.aspectRatio || '1:1'}
                              {msg.image.model ? ` · ${msg.image.model}` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                downloadDataUrlImage(msg.image!.imageDataUrl!, msg.image!.prompt)
                              }
                              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>Download Image</span>
                            </button>
                          </div>
                          <div className="flex justify-center bg-zinc-100 p-2 dark:bg-[#0B0D0E]">
                            <img
                              src={msg.image.imageDataUrl}
                              alt={msg.image.prompt}
                              referrerPolicy="no-referrer"
                              className="max-h-[460px] w-auto rounded-xl object-contain"
                            />
                          </div>
                        </div>
                      )}

                      {msg.image && !msg.image.connected && (
                        <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold">
                              Image generation unavailable
                              {msg.image.model ? ` (${msg.image.model})` : ''}
                            </div>
                            <p className="mt-0.5 opacity-90">
                              {msg.image.message ||
                                'A billing-enabled Gemini API key is required to generate real images.'}
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.content)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 text-xs text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100"
                        >
                          {copiedId === msg.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </button>

                        {msg.id === lastAssistantId && !isLoading && (
                          <button
                            type="button"
                            onClick={() => void onRegenerateLast()}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 text-xs text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100"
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
              <div className="flex items-center gap-3 text-sm text-zinc-500 dark:text-zinc-400">
                <div className="hidden shrink-0 sm:block">
                  <PakMindLogo size={26} />
                </div>
                <div className="inline-flex items-center gap-2 rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-2 text-xs font-medium text-zinc-700 dark:border-zinc-800 dark:bg-[#111416] dark:text-zinc-300">
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-600 dark:text-emerald-400" />
                  <span>{loadingStatus || 'Thinking...'}</span>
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

      {/* Bottom Message Input Composer */}
      <div className="shrink-0 bg-white px-3 pt-2 pb-3 dark:bg-[#0B0D0E] sm:px-6 sm:pb-4">
        <form onSubmit={handleSubmit} className="mx-auto max-w-3xl">
          {attachError && (
            <div
              className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
              role="alert"
            >
              <span>{attachError}</span>
              <button
                type="button"
                onClick={() => setAttachError(null)}
                aria-label="Dismiss error"
                className="rounded-lg p-0.5 hover:bg-red-100 dark:hover:bg-red-900/40"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Image Generation Mode Bar */}
          {imageMode && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/8 px-3.5 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Image Generation</span>
                </span>
                <div className="flex items-center gap-1">
                  {ASPECT_RATIOS.map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setAspectRatio(ratio)}
                      className={`rounded-lg px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors ${
                        aspectRatio === ratio
                          ? 'bg-emerald-600 text-white'
                          : 'bg-zinc-200/70 text-zinc-700 hover:bg-zinc-300/70 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setImageMode(false)}
                aria-label="Exit image generation mode"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
                <span>Cancel</span>
              </button>
            </div>
          )}

          {/* Attachment Preview (Image Thumbnail or PDF File Card) */}
          {attachedFile && attachedKind === 'image' && previewUrl && (
            <div className="mb-2 flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-2 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-[#111416] dark:text-zinc-200">
              <div className="flex min-w-0 items-center gap-3">
                <img
                  src={previewUrl}
                  alt={attachedFile.name}
                  className="h-14 w-14 shrink-0 rounded-xl border border-zinc-200 object-cover dark:border-zinc-700"
                />
                <div className="min-w-0">
                  <div className="truncate font-medium text-zinc-900 dark:text-white">
                    {attachedFile.name}
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
                    Image · {formatBytes(attachedFile.size)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={clearAttachment}
                aria-label="Remove attached image"
                className="mr-1 rounded-xl p-2 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {attachedFile && attachedKind === 'pdf' && (
            <div className="mb-2 flex items-center justify-between rounded-2xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-[#111416] dark:text-zinc-200">
              <div className="flex min-w-0 items-center gap-2.5">
                <FileText className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="truncate font-medium text-zinc-900 dark:text-white">
                  {attachedFile.name}
                </span>
                <span className="shrink-0 text-zinc-500 tabular-nums dark:text-zinc-400">
                  {formatBytes(attachedFile.size)}
                </span>
              </div>
              <button
                type="button"
                onClick={clearAttachment}
                aria-label="Remove attached PDF"
                className="ml-2 rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div
            className={`flex items-end gap-2 rounded-3xl border bg-zinc-50 p-2 transition-colors dark:bg-[#171B1E] ${
              imageMode
                ? 'border-emerald-500/70 focus-within:border-emerald-500'
                : 'border-zinc-300 focus-within:border-emerald-500 focus-within:bg-white dark:border-zinc-800 dark:focus-within:border-emerald-500/80 dark:focus-within:bg-[#1A1F22]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                handleFileChange(e.target.files?.[0] || null);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach PDF or image file"
              title="Attach image or PDF (up to 25 MB)"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-zinc-500 transition-colors hover:bg-zinc-200/80 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <Paperclip className="h-5 w-5" />
            </button>

            <label htmlFor="chat-composer" className="sr-only">
              {imageMode ? 'Describe the image to generate' : 'Message PakMind.Ai'}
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
              placeholder={
                imageMode
                  ? 'Describe the image you want to generate...'
                  : 'Message PakMind.Ai...'
              }
              className="max-h-40 min-h-[44px] flex-1 resize-none border-0 bg-transparent py-2.5 text-[15px] leading-snug text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />

            {isLoading ? (
              <button
                type="button"
                onClick={onStopGenerating}
                aria-label="Stop generating response"
                title="Stop generating"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-zinc-200 text-zinc-900 transition-colors hover:bg-zinc-300 dark:bg-zinc-700 dark:text-white dark:hover:bg-zinc-600"
              >
                <Square className="h-4 w-4 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSend}
                aria-label={imageMode ? 'Generate image' : 'Send message'}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white transition-colors hover:bg-emerald-500 active:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-zinc-300 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500"
              >
                {imageMode ? <ImageIcon className="h-5 w-5" /> : <ArrowUp className="h-5 w-5" />}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
