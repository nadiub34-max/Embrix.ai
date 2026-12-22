import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  AudioLines,
  Check,
  Code2,
  Copy,
  Download,
  FileText,
  History,
  Image as ImageIcon,
  Loader2,
  Menu,
  Mic,
  MicOff,
  PanelLeft,
  Paperclip,
  Pencil,
  RotateCcw,
  Settings,
  Square,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useVoiceCommand, type VoiceSpeed } from '../hooks/useVoiceCommand';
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

function classifyUpload(
  file: File
): { ok: true; kind: 'pdf' | 'image' } | { ok: false; error: string } {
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
      error:
        'Unsupported file type. Choose a PDF (.pdf) or an image (.jpg, .jpeg, .png, .webp).',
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

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  onClick?: () => void;
}

function ResilientImage({ src, alt, className, onClick }: ResilientImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="flex min-h-[140px] w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#0B1714] to-[#060C0B] px-4 py-6 text-center text-xs text-[#8AB0A5]">
        <ImageIcon className="h-6 w-6 opacity-70" />
        <span className="max-w-[260px] truncate">{alt || 'Image preview unavailable'}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      onClick={onClick}
      className={className}
    />
  );
}

interface LightboxState {
  src: string;
  alt: string;
  downloadable?: boolean;
}

interface ChatAreaProps {
  conversationId: string;
  conversationTitle: string;
  activeView: WorkspaceView;
  messages: ChatMessage[];
  isLoading: boolean;
  loadingStatus?: string | null;
  error: string | null;
  voiceSpeed: VoiceSpeed;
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

const VOICE_BAR_DELAYS = ['0ms', '140ms', '280ms', '180ms', '80ms'];

export function ChatArea({
  conversationId,
  conversationTitle,
  activeView,
  messages,
  isLoading,
  loadingStatus,
  error,
  voiceSpeed,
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
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [exploreCategory, setExploreCategory] =
    useState<(typeof EXPLORE_CATEGORIES)[number]>('All');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const submittingRef = useRef(false);
  const isLoadingRef = useRef(isLoading);
  isLoadingRef.current = isLoading;
  const lastTurnWasVoiceRef = useRef(false);
  const prevLoadingRef = useRef(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);

  const voice = useVoiceCommand({
    voiceSpeed,
    onCommand: (spokenText) => {
      const trimmed = spokenText.trim();
      if (!trimmed || isLoadingRef.current || submittingRef.current) return;
      if (activeView === 'explore') {
        onExitExplore();
      }
      lastTurnWasVoiceRef.current = true;
      submittingRef.current = true;
      void onSendMessage(trimmed).finally(() => {
        submittingRef.current = false;
      });
    },
  });

  const { speak: speakReply, isSpeaking: isVoiceSpeaking } = voice;

  // Automatically read the assistant reply aloud when the turn started via voice
  useEffect(() => {
    const finishedTurn = prevLoadingRef.current && !isLoading;
    prevLoadingRef.current = isLoading;
    if (!finishedTurn) return;

    if (lastTurnWasVoiceRef.current) {
      lastTurnWasVoiceRef.current = false;
      const last = messages[messages.length - 1];
      if (last && last.role === 'assistant' && last.content.trim() && !error) {
        setSpeakingMsgId(last.id);
        speakReply(last.content);
      }
    }
  }, [isLoading, messages, error, speakReply]);

  useEffect(() => {
    if (!isVoiceSpeaking) {
      setSpeakingMsgId(null);
    }
  }, [isVoiceSpeaking]);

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

  // Close lightbox with Escape
  useEffect(() => {
    if (!lightbox) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox]);

  const clearAttachment = () => {
    setAttachedFile(null);
    setAttachedKind(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setAttachError(null);
  };

  // Reset draft & focus cleanly when switching to or creating a new chat
  useEffect(() => {
    setEditingMsgId(null);
    clearAttachment();
    setImageMode(false);
    if (messages.length === 0 && activeView === 'chat') {
      setInput('');
      // Avoid popping keyboard automatically on mobile phones; focus gently on desktop
      if (window.innerWidth >= 768) {
        const timer = window.setTimeout(() => {
          textareaRef.current?.focus();
        }, 25);
        return () => window.clearTimeout(timer);
      }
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
    const nearBottom = distanceFromBottom < 120;
    isNearBottomRef.current = nearBottom;
    setShowScrollBottom(!nearBottom && messages.length > 0);
  };

  const scrollToBottom = () => {
    isNearBottomRef.current = true;
    setShowScrollBottom(false);
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  };

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 148)}px`;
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

  const handleMicButtonClick = () => {
    if (voice.isSpeaking) {
      voice.stopSpeaking();
    } else if (voice.mode === 'listening') {
      voice.stopListening();
    } else {
      void voice.startDirectListening();
    }
  };

  const handleOrbTap = () => {
    if (voice.isSpeaking) {
      voice.stopSpeaking();
    } else if (voice.mode === 'listening' || voice.mode === 'standby') {
      voice.stopListening();
    } else {
      void voice.startDirectListening();
    }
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

  const quickActions = [
    {
      id: 'voice-command',
      label: 'Voice Command',
      description: 'Say "Hello"',
      icon: Mic,
      onClick: () => {
        void voice.toggleWakeWord();
      },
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
      description: 'Browse past chats',
      icon: History,
      onClick: onOpenHistory,
    },
    {
      id: 'create-visual',
      label: 'Create Visual',
      description: 'Generate an image',
      icon: ImageIcon,
      onClick: activateImageMode,
    },
  ];

  const isVoiceBarVisible = voice.mode !== 'idle';
  const orbState: 'idle' | 'standby' | 'listening' | 'speaking' = voice.isSpeaking
    ? 'speaking'
    : voice.mode === 'listening'
      ? 'listening'
      : voice.mode === 'standby'
        ? 'standby'
        : 'idle';

  return (
    <div className="relative flex min-w-0 flex-1 flex-col bg-white text-zinc-900 dark:bg-[#020806] dark:text-[#ECFDF5]">
      {/* Compact Top Navigation: Hamburger left, Logo+Brand, Settings right, thin green divider */}
      <header className="relative z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-emerald-600/20 bg-white/95 px-2 backdrop-blur-md dark:border-[#00C982]/20 dark:bg-[#020806]/92 sm:px-4">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Toggle menu"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-700 transition-colors hover:bg-emerald-50 hover:text-emerald-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C982] dark:text-[#BCE7D6] dark:hover:bg-[#0A1D15] dark:hover:text-[#00C982]"
          >
            <Menu className="h-5 w-5 md:hidden" />
            <PanelLeft className="hidden h-5 w-5 md:block" />
          </button>

          <button
            type="button"
            onClick={onNewChat}
            className="hidden items-center gap-2 rounded-xl px-1.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C982] md:flex"
          >
            <PakMindLogo size={24} />
            <span className="font-display text-[15px] font-semibold tracking-tight whitespace-nowrap text-zinc-900 dark:text-[#ECFDF5]">
              PakMind<span className="text-[#15803D] dark:text-[#00C982]">.Ai</span>
            </span>
          </button>

          {messages.length > 0 && activeView === 'chat' && (
            <span className="hidden max-w-[260px] truncate border-l border-emerald-600/20 pl-2.5 text-xs font-medium text-zinc-500 dark:border-[#00C982]/20 dark:text-[#86B8A5] lg:inline">
              {conversationTitle}
            </span>
          )}
        </div>

        {/* Centered Brand Mark on Mobile */}
        <button
          type="button"
          onClick={onNewChat}
          className="flex min-w-0 items-center gap-2 rounded-xl px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C982] md:hidden"
        >
          <PakMindLogo size={26} />
          <span className="font-display text-[15px] font-semibold tracking-tight whitespace-nowrap text-zinc-900 dark:text-[#ECFDF5]">
            PakMind<span className="text-[#15803D] dark:text-[#00C982]">.Ai</span>
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {activeView === 'explore' && (
            <button
              type="button"
              onClick={onExitExplore}
              aria-label="Back to Chat"
              className="hidden min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-600/25 bg-emerald-50/70 px-3 text-xs font-medium whitespace-nowrap text-emerald-800 transition-colors hover:bg-emerald-100/70 dark:border-[#00C982]/25 dark:bg-[#071811] dark:text-[#A7F3D0] dark:hover:bg-[#0D261C] sm:inline-flex"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[#15803D] dark:text-[#00C982]" />
              <span>Back to Chat</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            title="Settings"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-700 transition-colors hover:bg-emerald-50 hover:text-emerald-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C982] dark:text-[#BCE7D6] dark:hover:bg-[#0A1D15] dark:hover:text-[#00C982]"
          >
            <Settings className="h-[19px] w-[19px]" />
          </button>
        </div>
      </header>

      {/* Main Scrollable Chat Viewport */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className={`relative flex-1 overflow-y-auto overscroll-contain px-3.5 py-4 sm:px-6 sm:py-6 ${
          messages.length === 0 && activeView === 'chat' ? 'pakmind-welcome-wash' : ''
        }`}
      >
        {activeView === 'explore' ? (
          <div className="mx-auto w-full max-w-4xl py-2 sm:py-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="max-w-2xl">
                <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-900 dark:text-[#ECFDF5] sm:text-3xl [text-wrap:balance]">
                  Explore what PakMind.Ai can do
                </h1>
                <p className="mt-1.5 text-sm text-zinc-600 dark:text-[#86B8A5]">
                  Tap any card to start a real conversation powered by Google Gemini.
                </p>
              </div>
              <button
                type="button"
                onClick={onExitExplore}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-600/25 bg-emerald-50/70 px-3 text-xs font-medium text-emerald-800 dark:border-[#00C982]/25 dark:bg-[#071811] dark:text-[#A7F3D0] sm:hidden"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back</span>
              </button>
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
                        ? 'bg-[#15803D] text-white dark:bg-[#00C982] dark:text-[#020806]'
                        : 'border border-emerald-600/20 bg-emerald-50/40 text-zinc-700 hover:border-[#00C982]/60 dark:border-[#00C982]/20 dark:bg-[#06110D] dark:text-[#C4EFE0] dark:hover:border-[#00C982]/50'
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
                  className="group flex min-h-[108px] flex-col items-start justify-between rounded-2xl border border-emerald-600/20 bg-white p-4 text-left transition-colors hover:border-[#00C982]/60 hover:bg-emerald-50/30 dark:border-[#00C982]/20 dark:bg-[#06110D] dark:hover:border-[#00C982]/55 dark:hover:bg-[#0A1A13]"
                >
                  <div>
                    <div className="text-[11px] font-medium text-[#15803D] dark:text-[#00C982]">
                      {item.category}
                    </div>
                    <h2 className="mt-1 font-display text-[15px] font-semibold text-zinc-900 dark:text-[#ECFDF5]">
                      {item.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-[#86B8A5]">
                      {item.summary}
                    </p>
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 transition-colors group-hover:text-[#15803D] dark:text-[#78AA98] dark:group-hover:text-[#00C982]">
                    {item.action === 'upload' ? (
                      <>
                        <Paperclip className="h-3.5 w-3.5" />
                        <span>Upload File</span>
                      </>
                    ) : item.action === 'image' ? (
                      <>
                        <ImageIcon className="h-3.5 w-3.5" />
                        <span>Create Visual</span>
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
          <div className="mx-auto flex min-h-full max-w-xl flex-col items-center justify-center px-1 py-4 text-center sm:max-w-2xl sm:py-8">
            <div className="pakmind-logo-glow flex h-22 w-22 items-center justify-center rounded-[26px] border border-emerald-500/30 bg-emerald-50/60 dark:border-[#00C982]/35 dark:bg-[#06130E]">
              <PakMindLogo size={56} />
            </div>

            <h1 className="mt-6 font-display text-[1.7rem] leading-tight font-semibold tracking-tight text-zinc-900 dark:text-[#ECFDF5] sm:text-[2.25rem] [text-wrap:balance]">
              Hello, I&apos;m PakMind.Ai
            </h1>
            <p className="mt-2.5 max-w-md text-[13.5px] leading-relaxed text-zinc-600 dark:text-[#8FBFAF] sm:text-[15px]">
              Ask anything in English, Urdu, or Roman Urdu. Use your voice, analyze images and PDFs up to 25 MB.
            </p>

            {/* 2-Column Feature Cards with Emerald Icons & Subtle Green Borders */}
            <div className="mt-7 grid w-full grid-cols-2 gap-2.5 sm:gap-3.5">
              {quickActions.map((card) => {
                const Icon = card.icon;
                const isActiveVoice = card.id === 'voice-command' && voice.wakeWordEnabled;
                return (
                  <button
                    key={card.id}
                    type="button"
                    disabled={isLoading}
                    onClick={card.onClick}
                    className={`group flex min-h-[104px] flex-col items-start justify-between rounded-[22px] border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C982] disabled:opacity-50 sm:min-h-[92px] sm:flex-row sm:items-center sm:gap-3.5 sm:p-4 ${
                      isActiveVoice
                        ? 'border-[#00C982]/60 bg-emerald-50 shadow-[0_0_24px_rgba(0,201,130,0.18)] dark:border-[#00C982]/55 dark:bg-[#0A1F17]'
                        : 'border-emerald-600/20 bg-emerald-50/35 hover:border-[#00C982]/55 hover:bg-emerald-50/80 dark:border-[#00C982]/20 dark:bg-[#06110D]/90 dark:hover:border-[#00C982]/50 dark:hover:bg-[#0A1A13]'
                    }`}
                  >
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border transition-colors ${
                        isActiveVoice
                          ? 'border-[#00C982]/60 bg-[#00C982] text-[#020806]'
                          : 'border-emerald-500/25 bg-emerald-100/70 text-[#15803D] group-hover:bg-[#00C982] group-hover:text-[#020806] dark:border-[#00C982]/25 dark:bg-[#0A1D15] dark:text-[#00C982] dark:group-hover:border-[#00C982] dark:group-hover:bg-[#00C982] dark:group-hover:text-[#020806]'
                      }`}
                    >
                      <Icon className="h-[19px] w-[19px]" />
                    </span>
                    <span className="mt-3 min-w-0 flex-1 sm:mt-0">
                      <span className="block truncate text-[13.5px] font-semibold text-zinc-900 dark:text-[#ECFDF5] sm:text-sm">
                        {card.label}
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-zinc-500 dark:text-[#7EB29E] sm:text-xs">
                        {isActiveVoice ? 'Listening for "Hello"' : card.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-5 pb-3">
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
                      <div className="w-full min-w-[240px] rounded-2xl border border-[#00C982]/50 bg-white p-3.5 dark:bg-[#06110D]">
                        <textarea
                          rows={3}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          className="w-full resize-none rounded-xl bg-transparent text-[15px] text-zinc-900 focus:outline-none dark:text-[#ECFDF5]"
                        />
                        <div className="mt-2.5 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="min-h-[38px] rounded-xl border border-emerald-600/20 px-3.5 text-xs font-medium text-zinc-700 hover:bg-emerald-50 dark:border-[#00C982]/25 dark:text-[#BBE8D7] dark:hover:bg-[#0D2118]"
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
                            className="min-h-[38px] rounded-xl bg-[#15803D] px-4 text-xs font-semibold text-white hover:bg-[#169244] dark:bg-[#00C982] dark:text-[#020806] dark:hover:bg-[#17D993]"
                          >
                            Save &amp; Send
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="group flex flex-col items-end">
                        <div className="rounded-[22px] rounded-br-md border border-[#00C982]/30 bg-gradient-to-br from-[#15803D] to-[#0B4D29] px-4 py-3 text-[15px] leading-relaxed text-[#F0FFF9] shadow-[0_6px_24px_-12px_rgba(0,201,130,0.45)]">
                          {msg.attachment && (
                            <div className="mb-2.5">
                              {msg.attachment.kind === 'image' && msg.attachment.previewDataUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightbox({
                                      src: msg.attachment!.previewDataUrl!,
                                      alt: msg.attachment!.filename,
                                    })
                                  }
                                  className="block w-full overflow-hidden rounded-[14px] border border-[#6CC8B3]/25 bg-black/25 text-left"
                                >
                                  <ResilientImage
                                    src={msg.attachment.previewDataUrl}
                                    alt={msg.attachment.filename}
                                    className="max-h-56 w-auto object-contain"
                                  />
                                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] text-[#D8F2EA]/90">
                                    <span className="truncate">{msg.attachment.filename}</span>
                                    <span className="shrink-0 tabular-nums">
                                      {formatBytes(msg.attachment.fileSizeBytes)}
                                    </span>
                                  </div>
                                </button>
                              ) : (
                                <div className="flex items-center gap-2 rounded-xl border border-[#6CC8B3]/20 bg-black/20 px-3 py-1.5 text-xs text-[#E2F6F0]">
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
                          className="mt-1 inline-flex min-h-[34px] items-center gap-1 rounded-xl px-2.5 text-xs text-zinc-500 transition-opacity hover:bg-teal-900/5 hover:text-zinc-800 disabled:pointer-events-none disabled:opacity-40 dark:text-[#7DA096] dark:hover:bg-[#10201C] dark:hover:text-[#D6EAE4] sm:opacity-0 sm:group-hover:opacity-100"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex w-full max-w-[96%] items-start gap-2.5 sm:max-w-[90%] sm:gap-3">
                    <div className="mt-1 shrink-0">
                      <PakMindLogo size={26} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="rounded-[22px] rounded-tl-md border border-emerald-600/18 bg-emerald-50/35 px-4 py-3.5 dark:border-[#00C982]/18 dark:bg-[#06110D]">
                        <FormattedContent text={msg.content} />

                        {msg.website && <WebsitePreviewCard website={msg.website} />}

                        {msg.thumbnail && <ThumbnailCard thumbnail={msg.thumbnail} />}

                        {msg.image?.connected && msg.image.imageDataUrl && (
                          <div className="mt-3.5 overflow-hidden rounded-[18px] border border-emerald-600/20 bg-emerald-50/50 dark:border-[#00C982]/20 dark:bg-[#030A07]">
                            <button
                              type="button"
                              onClick={() =>
                                setLightbox({
                                  src: msg.image!.imageDataUrl!,
                                  alt: msg.image!.prompt,
                                  downloadable: true,
                                })
                              }
                              className="group relative block w-full overflow-hidden bg-gradient-to-b from-[#07150F] to-[#020806] p-1.5 text-left"
                              aria-label={`Open full preview of ${msg.image.prompt}`}
                            >
                              <ResilientImage
                                src={msg.image.imageDataUrl}
                                alt={msg.image.prompt}
                                className="mx-auto max-h-[420px] w-auto rounded-[12px] object-contain transition-transform duration-200 group-hover:scale-[1.01]"
                              />
                            </button>
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-600/15 px-3.5 py-2.5 text-xs dark:border-[#00C982]/15">
                              <span className="truncate text-zinc-600 dark:text-[#86B8A5]">
                                {msg.image.aspectRatio || '1:1'}
                                {msg.image.model ? ` · ${msg.image.model}` : ''}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  downloadDataUrlImage(
                                    msg.image!.imageDataUrl!,
                                    msg.image!.prompt
                                  )
                                }
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#15803D] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#169244] dark:bg-[#00C982] dark:text-[#020806] dark:hover:bg-[#17D993]"
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>Download</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {msg.image && !msg.image.connected && (
                          <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-amber-300/60 bg-amber-50/90 px-3.5 py-3 text-xs leading-relaxed text-amber-900 dark:border-amber-500/25 dark:bg-amber-950/25 dark:text-amber-200">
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
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-0.5 px-1">
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.content)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-2.5 text-xs text-zinc-500 transition-colors hover:bg-emerald-50 hover:text-emerald-900 dark:text-[#78AA98] dark:hover:bg-[#0A1D15] dark:hover:text-[#ECFDF5]"
                        >
                          {copiedId === msg.id ? (
                            <Check className="h-3.5 w-3.5 text-[#15803D] dark:text-[#00C982]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </button>

                        {voice.ttsSupported && msg.content.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              if (speakingMsgId === msg.id && voice.isSpeaking) {
                                voice.stopSpeaking();
                              } else {
                                setSpeakingMsgId(msg.id);
                                voice.speak(msg.content);
                              }
                            }}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-2.5 text-xs text-zinc-500 transition-colors hover:bg-emerald-50 hover:text-emerald-900 dark:text-[#78AA98] dark:hover:bg-[#0A1D15] dark:hover:text-[#ECFDF5]"
                          >
                            {speakingMsgId === msg.id && voice.isSpeaking ? (
                              <>
                                <VolumeX className="h-3.5 w-3.5 text-[#15803D] dark:text-[#00C982]" />
                                <span>Stop</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="h-3.5 w-3.5" />
                                <span>Listen</span>
                              </>
                            )}
                          </button>
                        )}

                        {msg.id === lastAssistantId && !isLoading && (
                          <button
                            type="button"
                            onClick={() => void onRegenerateLast()}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-2.5 text-xs text-zinc-500 transition-colors hover:bg-emerald-50 hover:text-emerald-900 dark:text-[#78AA98] dark:hover:bg-[#0A1D15] dark:hover:text-[#ECFDF5]"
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
              <div className="flex items-center gap-2.5 sm:gap-3">
                <PakMindLogo size={26} />
                <div className="inline-flex items-center gap-2 rounded-[20px] rounded-tl-md border border-emerald-600/20 bg-emerald-50/40 px-4 py-2.5 text-xs font-medium text-zinc-700 dark:border-[#00C982]/20 dark:bg-[#06110D] dark:text-[#C5EFE0]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#15803D] dark:text-[#00C982]" />
                  <span>{loadingStatus || 'Thinking...'}</span>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-950/35 dark:text-red-200"
              >
                <span className="min-w-0 flex-1 break-words">{error}</span>
                <button
                  type="button"
                  onClick={() => void onRegenerateLast()}
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 text-xs font-medium text-red-700 hover:bg-red-100/60 dark:border-red-500/35 dark:bg-red-950/55 dark:text-red-100 dark:hover:bg-red-900/50"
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

      {/* Scroll-to-Bottom Button */}
      {showScrollBottom && activeView === 'chat' && (
        <div className="pointer-events-none absolute right-4 bottom-40 z-10 sm:right-6">
          <button
            type="button"
            onClick={scrollToBottom}
            aria-label="Scroll to latest message"
            className="pointer-events-auto inline-flex h-10 w-10 items-center justify-center rounded-full border border-emerald-600/25 bg-white/95 text-zinc-700 shadow-md backdrop-blur-sm transition-colors hover:border-[#00C982] dark:border-[#00C982]/30 dark:bg-[#06150F]/95 dark:text-[#C5EFE0] dark:hover:border-[#00C982]"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Bottom Rounded Chat Bar + Glowing Emerald Live Voice Orb */}
      <div className="shrink-0 bg-gradient-to-t from-white via-white to-white/90 px-3 pt-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:from-[#020806] dark:via-[#020806] dark:to-[#020806]/92 sm:px-6 sm:pb-4">
        <form onSubmit={handleSubmit} className="mx-auto max-w-3xl">
          {/* Voice Permission / Recognition Error Notice */}
          {voice.error && (
            <div
              role="alert"
              className="mb-2 flex items-center justify-between gap-2 rounded-2xl border border-amber-300/70 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/25 dark:bg-amber-950/30 dark:text-amber-200"
            >
              <span className="min-w-0 flex-1">{voice.error.message}</span>
              <button
                type="button"
                onClick={voice.dismissError}
                aria-label="Dismiss voice notice"
                className="shrink-0 rounded-lg p-1 hover:bg-amber-200/50 dark:hover:bg-amber-900/40"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Voice Listening & "Hello" Wake-Word Indicator */}
          {isVoiceBarVisible && (
            <div
              aria-live="polite"
              className="mb-2.5 overflow-hidden rounded-2xl border border-[#00C982]/35 bg-gradient-to-r from-[#04140E] via-[#072117] to-[#04140E] px-3.5 py-2.5 text-[#ECFDF5] shadow-[0_0_24px_-8px_rgba(0,201,130,0.45)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="flex h-6 items-center gap-[3px]" aria-hidden="true">
                    {VOICE_BAR_DELAYS.map((delay, idx) => (
                      <span
                        key={idx}
                        style={{ animationDelay: delay }}
                        className={`w-[3px] rounded-full bg-[#00C982] ${
                          voice.mode === 'listening' ? 'voice-bar h-5' : 'h-2 opacity-60'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#ECFDF5]">
                      {voice.mode === 'listening'
                        ? voice.wakeTriggered
                          ? 'Heard "Hello" — listening...'
                          : 'Listening — speak your question'
                        : 'Hands-free ready — say "Hello"'}
                    </div>
                    {voice.transcript ? (
                      <p className="mt-0.5 truncate text-xs text-[#6EE7B7]">
                        &ldquo;{voice.transcript}&rdquo;
                      </p>
                    ) : (
                      <p className="mt-0.5 truncate text-[11px] text-[#7DB8A2]">
                        {voice.mode === 'listening'
                          ? 'Pause briefly when done to send automatically.'
                          : 'Say "Hello" followed by any question.'}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {voice.mode === 'listening' && voice.transcript.trim() && (
                    <button
                      type="button"
                      onClick={voice.submitCurrentTranscript}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-[#00C982] px-3 text-xs font-semibold text-[#020806] hover:bg-[#19DC96]"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                      <span>Send</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={voice.stopListening}
                    aria-label="Stop listening"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#00C982]/30 bg-[#0A2219] px-3 text-xs font-medium text-[#ECFDF5] transition-colors hover:bg-[#103326]"
                  >
                    <MicOff className="h-3.5 w-3.5" />
                    <span>Stop</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {attachError && (
            <div
              className="mb-2 flex items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/25 dark:bg-red-950/35 dark:text-red-200"
              role="alert"
            >
              <span>{attachError}</span>
              <button
                type="button"
                onClick={() => setAttachError(null)}
                aria-label="Dismiss error"
                className="rounded-lg p-1 hover:bg-red-100 dark:hover:bg-red-900/40"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Image Generation Mode Bar */}
          {imageMode && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#00C982]/35 bg-[#061811] px-3.5 py-2 text-xs text-[#ECFDF5]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#00C982]">
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Create Visual</span>
                </span>
                <div className="flex items-center gap-1">
                  {ASPECT_RATIOS.map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setAspectRatio(ratio)}
                      className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-medium tabular-nums transition-colors ${
                        aspectRatio === ratio
                          ? 'bg-[#00C982] text-[#020806]'
                          : 'bg-[#0C261C] text-[#A9DCC8] hover:bg-[#123628]'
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
                aria-label="Exit image prompt mode"
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2 text-[#B2DFCE] hover:bg-[#103023] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
                <span>Cancel</span>
              </button>
            </div>
          )}

          {/* Attachment Preview */}
          {attachedFile && attachedKind === 'image' && previewUrl && (
            <div className="mb-2 flex items-center justify-between gap-3 rounded-2xl border border-emerald-600/20 bg-emerald-50/40 p-2 text-xs text-zinc-700 dark:border-[#00C982]/20 dark:bg-[#06110D] dark:text-[#D5F5E9]">
              <div className="flex min-w-0 items-center gap-3">
                <img
                  src={previewUrl}
                  alt={attachedFile.name}
                  className="h-14 w-14 shrink-0 rounded-xl border border-emerald-600/20 object-cover dark:border-[#00C982]/25"
                />
                <div className="min-w-0">
                  <div className="truncate font-medium text-zinc-900 dark:text-[#ECFDF5]">
                    {attachedFile.name}
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-500 tabular-nums dark:text-[#7EB29E]">
                    Image · {formatBytes(attachedFile.size)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={clearAttachment}
                aria-label="Remove attached image"
                className="mr-1 flex h-10 w-10 items-center justify-center rounded-xl text-zinc-500 hover:bg-emerald-100/60 hover:text-zinc-900 dark:text-[#7EB29E] dark:hover:bg-[#0F271E] dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {attachedFile && attachedKind === 'pdf' && (
            <div className="mb-2 flex items-center justify-between rounded-2xl border border-emerald-600/20 bg-emerald-50/40 px-3.5 py-2.5 text-xs text-zinc-700 dark:border-[#00C982]/20 dark:bg-[#06110D] dark:text-[#D5F5E9]">
              <div className="flex min-w-0 items-center gap-2.5">
                <FileText className="h-4 w-4 shrink-0 text-[#15803D] dark:text-[#00C982]" />
                <span className="truncate font-medium text-zinc-900 dark:text-[#ECFDF5]">
                  {attachedFile.name}
                </span>
                <span className="shrink-0 text-zinc-500 tabular-nums dark:text-[#7EB29E]">
                  {formatBytes(attachedFile.size)}
                </span>
              </div>
              <button
                type="button"
                onClick={clearAttachment}
                aria-label="Remove attached PDF"
                className="ml-2 flex h-9 w-9 items-center justify-center rounded-xl text-zinc-500 hover:bg-emerald-100/60 hover:text-zinc-900 dark:text-[#7EB29E] dark:hover:bg-[#0F271E] dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Large Rounded Input Container: Attach | "Ask PakMind.Ai..." | Mic | Voice-Wave / Send Arrow */}
          <div
            className={`flex items-end gap-1 rounded-[30px] border bg-white p-1.5 shadow-[0_6px_30px_-14px_rgba(0,201,130,0.22)] transition-colors dark:bg-[#06120D] sm:gap-1.5 sm:p-2 ${
              imageMode
                ? 'border-[#00C982]/65 focus-within:border-[#00C982]'
                : 'border-emerald-600/25 focus-within:border-[#15803D] dark:border-[#00C982]/25 dark:focus-within:border-[#00C982]/65 dark:focus-within:bg-[#081711]'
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
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-zinc-600 transition-colors hover:bg-emerald-50 hover:text-[#15803D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C982] dark:text-[#8BC0AC] dark:hover:bg-[#0D241B] dark:hover:text-[#00C982]"
            >
              <Paperclip className="h-[19px] w-[19px]" />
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
              placeholder={imageMode ? 'Describe the visual to create...' : 'Ask PakMind.Ai...'}
              className="max-h-[148px] min-h-[44px] flex-1 resize-none border-0 bg-transparent px-1 py-2.5 text-[15px] leading-snug text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-[#ECFDF5] dark:placeholder:text-[#5F8E7C]"
            />

            {/* Microphone Button */}
            <button
              type="button"
              onClick={handleMicButtonClick}
              aria-label={voice.mode === 'listening' ? 'Stop listening' : 'Voice input'}
              title={voice.mode === 'listening' ? 'Stop listening' : 'Speak your question'}
              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C982] ${
                voice.mode === 'listening'
                  ? 'bg-[#00C982]/20 text-[#00C982]'
                  : voice.mode === 'standby'
                    ? 'bg-[#0A251B] text-[#00C982]'
                    : 'text-zinc-600 hover:bg-emerald-50 hover:text-[#15803D] dark:text-[#8BC0AC] dark:hover:bg-[#0D241B] dark:hover:text-[#00C982]'
              }`}
            >
              {voice.mode === 'listening' ? (
                <MicOff className="h-[19px] w-[19px]" />
              ) : (
                <Mic className="h-[19px] w-[19px]" />
              )}
            </button>

            {/* Primary Round Emerald Button: Stop / Send Arrow (when text entered) / Voice-Wave */}
            {isLoading ? (
              <button
                type="button"
                onClick={onStopGenerating}
                aria-label="Stop generating response"
                title="Stop generating"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-zinc-900 transition-colors hover:bg-zinc-300 dark:bg-[#123326] dark:text-[#ECFDF5] dark:hover:bg-[#184433]"
              >
                <Square className="h-4 w-4 fill-current" />
              </button>
            ) : canSend ? (
              <button
                type="submit"
                aria-label={imageMode ? 'Generate image' : 'Send message'}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#00C982] to-[#15803D] text-[#020806] shadow-[0_0_20px_-4px_rgba(0,201,130,0.65)] transition-transform hover:scale-[1.03] active:scale-95"
              >
                {imageMode ? (
                  <ImageIcon className="h-[18px] w-[18px]" />
                ) : (
                  <ArrowUp className="h-5 w-5 stroke-[2.4]" />
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleOrbTap}
                aria-label={
                  voice.isSpeaking
                    ? 'Stop speaking'
                    : voice.mode === 'listening'
                      ? 'Stop voice listening'
                      : 'Start live voice'
                }
                title="Live voice"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#00C982] to-[#15803D] text-[#020806] shadow-[0_0_22px_-4px_rgba(0,201,130,0.65)] transition-transform hover:scale-[1.03] active:scale-95"
              >
                <AudioLines className="h-5 w-5 stroke-[2.2]" />
              </button>
            )}
          </div>

          {/* Live Voice Glowing Emerald Orb & "Tap to talk" Control */}
          <div className="mt-3 flex flex-col items-center justify-center gap-2">
            <button
              type="button"
              onClick={handleOrbTap}
              aria-label={
                voice.isSpeaking
                  ? 'PakMind.Ai is speaking. Tap to stop.'
                  : voice.mode === 'listening'
                    ? 'Listening. Tap to stop.'
                    : voice.mode === 'standby'
                      ? 'Waiting for Hello. Tap to stop.'
                      : 'Tap to talk'
              }
              className="group flex flex-col items-center gap-2 rounded-2xl px-4 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C982]"
            >
              <span
                className={`pakmind-orb-shell inline-flex items-center justify-center transition-all ${
                  messages.length === 0 ? 'h-12 w-12' : 'h-9 w-9'
                }`}
                data-state={orbState}
                aria-hidden="true"
              >
                <span className="pakmind-orb-halo" />
                <span className="pakmind-orb-ring" />
                <span className="pakmind-orb-core h-full w-full" />
              </span>
              <span
                className={`text-[12px] font-medium tracking-wide transition-colors ${
                  orbState === 'listening' || orbState === 'speaking'
                    ? 'text-[#15803D] dark:text-[#00C982]'
                    : orbState === 'standby'
                      ? 'text-emerald-700 dark:text-[#6EE7B7]'
                      : 'text-zinc-600 group-hover:text-[#15803D] dark:text-[#86B8A5] dark:group-hover:text-[#00C982]'
                }`}
              >
                {orbState === 'speaking'
                  ? 'Speaking… Tap to stop'
                  : orbState === 'listening'
                    ? 'Listening… Tap to stop'
                    : orbState === 'standby'
                      ? 'Say "Hello" · Tap to stop'
                      : 'Tap to talk'}
              </span>
            </button>
          </div>
        </form>
      </div>

      {/* Fullscreen Image Lightbox */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Image preview"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/92 p-4 backdrop-blur-sm"
          onClick={() => setLightbox(null)}
        >
          <div
            className="mb-3 flex w-full max-w-4xl items-center justify-between gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="truncate text-xs text-[#C6ECE0]">{lightbox.alt}</span>
            <div className="flex shrink-0 items-center gap-2">
              {lightbox.downloadable && (
                <button
                  type="button"
                  onClick={() => downloadDataUrlImage(lightbox.src, lightbox.alt)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#00C982] px-3.5 text-xs font-semibold text-[#020806] hover:bg-[#19DC96]"
                >
                  <Download className="h-4 w-4" />
                  <span>Download</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Close image preview"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white hover:bg-white/20"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          <img
            src={lightbox.src}
            alt={lightbox.alt}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82dvh] w-auto max-w-full rounded-2xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
