import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  AudioLines,
  Check,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Menu,
  Mic,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  Square,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useVoiceCommand, type VoiceSpeed } from '../hooks/useVoiceCommand';
import type { ChatMessage } from '../types/ai';
import { FormattedContent } from './FormattedContent';
import { PakMindLogo } from './Logo';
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
      <div className="flex min-h-[140px] w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#0D1A15] to-[#050A08] px-4 py-6 text-center text-xs text-[#8FB5A6]">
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

function DecorativeWaves() {
  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 1440 520"
        preserveAspectRatio="none"
        className="pakmind-wave-drift absolute -bottom-10 left-0 h-[55%] w-[108%] text-[#00C878] opacity-[0.11] dark:opacity-[0.16]"
      >
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          d="M-60,300 C220,160 440,420 760,260 C1080,100 1260,340 1520,210"
        />
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          opacity="0.7"
          d="M-60,350 C260,220 500,450 820,310 C1120,170 1290,390 1520,270"
        />
        <path
          fill="url(#waveFill1)"
          d="M-60,390 C280,250 540,460 880,320 C1140,210 1320,380 1520,290 L1520,560 L-60,560 Z"
        />
        <defs>
          <linearGradient id="waveFill1" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>

      <svg
        viewBox="0 0 1440 420"
        preserveAspectRatio="none"
        className="pakmind-wave-drift-slow absolute top-[6%] -left-[4%] h-[42%] w-[108%] text-[#00C878] opacity-[0.07] dark:opacity-[0.1]"
      >
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          d="M-60,180 C280,60 560,280 880,150 C1160,40 1320,210 1520,120"
        />
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          opacity="0.6"
          d="M-60,235 C300,115 620,310 920,195 C1180,95 1340,255 1520,175"
        />
      </svg>
    </div>
  );
}

interface LightboxState {
  src: string;
  alt: string;
  downloadable?: boolean;
}

interface ChatAreaProps {
  conversationId: string;
  messages: ChatMessage[];
  isLoading: boolean;
  loadingStatus?: string | null;
  error: string | null;
  voiceSpeed: VoiceSpeed;
  imageModeTrigger?: number;
  uploadTrigger?: number;
  onOpenMenu: () => void;
  onNewChat: () => void;
  onOpenSettings: () => void;
  onSendMessage: (text: string, file?: File | null) => Promise<void>;
  onGenerateImage: (prompt: string, aspectRatio: AspectRatioOption) => Promise<void>;
  onStopGenerating: () => void;
  onRegenerateLast: () => Promise<void>;
  onEditUserMessage: (messageId: string, newText: string) => Promise<void>;
  onStartLiveVoice?: () => void;
}

const VOICE_BAR_DELAYS = ['0ms', '130ms', '260ms', '160ms', '70ms'];

export function ChatArea({
  conversationId,
  messages,
  isLoading,
  loadingStatus,
  error,
  voiceSpeed,
  imageModeTrigger = 0,
  uploadTrigger = 0,
  onOpenMenu,
  onNewChat,
  onOpenSettings,
  onSendMessage,
  onGenerateImage,
  onStopGenerating,
  onRegenerateLast,
  onEditUserMessage,
  onStartLiveVoice,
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
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const submittingRef = useRef(false);
  const inputRef = useRef(input);
  inputRef.current = input;

  // Real browser speech-to-text dictation directly into the message input
  const voice = useVoiceCommand({
    voiceSpeed,
    getCurrentInput: () => inputRef.current,
    onTranscriptChange: (mergedText) => {
      setInput(mergedText);
    },
  });

  useEffect(() => {
    if (!voice.isSpeaking) {
      setSpeakingMsgId(null);
    }
  }, [voice.isSpeaking]);

  // Clean up object URLs on change or unmount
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

  // Trigger image mode when selected from hamburger menu
  useEffect(() => {
    if (imageModeTrigger > 0) {
      clearAttachment();
      setImageMode(true);
      window.setTimeout(() => {
        textareaRef.current?.focus();
      }, 60);
    }
  }, [imageModeTrigger]);

  // Trigger file picker when selected from hamburger menu
  useEffect(() => {
    if (uploadTrigger > 0) {
      fileInputRef.current?.click();
    }
  }, [uploadTrigger]);

  // Reset draft cleanly when switching to or creating a new chat
  useEffect(() => {
    setEditingMsgId(null);
    clearAttachment();
    setImageMode(false);
    if (voice.isRecording) {
      voice.stopRecording();
    }
    if (messages.length === 0) {
      setInput('');
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  const lastMessage = messages[messages.length - 1];
  const lastMessageContent = lastMessage?.content || '';
  const hasLastArtifact = Boolean(
    lastMessage?.website || lastMessage?.thumbnail || lastMessage?.image
  );

  useEffect(() => {
    if (!isNearBottomRef.current) return;
    messagesEndRef.current?.scrollIntoView({
      behavior: isLoading ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [messages.length, lastMessageContent, hasLastArtifact, isLoading]);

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

    window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 30);
  };

  const activateImageMode = () => {
    clearAttachment();
    setImageMode(true);
    window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 30);
  };

  const submitCurrent = async () => {
    const trimmed = input.trim();
    if (isLoading || submittingRef.current) return;

    if (voice.isRecording) {
      voice.stopRecording();
    }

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

  const quickActions = [
    {
      id: 'new-chat',
      label: 'New Chat',
      description: 'Start a fresh conversation',
      icon: Plus,
      onClick: () => {
        onNewChat();
        window.setTimeout(() => {
          textareaRef.current?.focus();
        }, 40);
      },
    },
    {
      id: 'generate-image',
      label: 'Generate Image',
      description: 'Create visuals from a prompt',
      icon: ImageIcon,
      onClick: activateImageMode,
    },
    {
      id: 'upload-file',
      label: 'Upload File',
      description: 'PDFs up to 25 MB or images',
      icon: Upload,
      onClick: () => fileInputRef.current?.click(),
    },
  ];

  const isHomeScreen = messages.length === 0;

  return (
    <div className="relative flex min-w-0 flex-1 flex-col bg-white text-zinc-900 dark:bg-[#000000] dark:text-[#F2F7F5]">
      {/* Top Header: Hamburger Left | Logo + PakMind AI Center | Settings Right */}
      <header className="relative z-20 grid h-14 shrink-0 grid-cols-[44px_1fr_44px] items-center gap-2 border-b border-zinc-200/80 bg-white/90 px-2.5 backdrop-blur-md dark:border-[#00C878]/14 dark:bg-[#000000]/88 sm:px-4">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open menu"
          className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C878] dark:text-[#D5EAE2] dark:hover:bg-[#10201A] dark:hover:text-[#00C878]"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex min-w-0 items-center justify-center">
          <button
            type="button"
            onClick={onNewChat}
            className="inline-flex items-center gap-2 rounded-xl px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C878]"
          >
            <PakMindLogo size={26} />
            <span className="font-display text-[15px] font-semibold tracking-tight whitespace-nowrap text-zinc-900 dark:text-[#F2F7F5]">
              PakMind <span className="text-[#008F57] dark:text-[#00C878]">AI</span>
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open settings"
          title="Settings"
          className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C878] dark:text-[#D5EAE2] dark:hover:bg-[#10201A] dark:hover:text-[#00C878]"
        >
          <Settings className="h-[19px] w-[19px]" />
        </button>
      </header>

      {/* Main Scrollable Viewport */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className={`relative flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6 sm:py-8 ${
          isHomeScreen ? 'pakmind-ambient-glow' : ''
        }`}
      >
        {isHomeScreen && <DecorativeWaves />}

        {isHomeScreen ? (
          <div className="relative z-10 mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center py-6 text-center">
            <h1 className="font-display text-[2rem] leading-[1.18] font-semibold tracking-tight text-zinc-900 dark:text-[#F2F7F5] sm:text-[2.75rem] [text-wrap:balance]">
              <span className="block">Hello! 👋</span>
              <span className="mt-1 block">How can I help you today?</span>
            </h1>

            <p className="mt-3.5 text-[15px] font-medium tracking-wide text-[#008F57] dark:text-[#00C878] sm:text-base">
              Smart. Helpful. Always here.
            </p>

            {/* Three Quick Action Cards (No Chat History card) */}
            <div className="mt-9 grid w-full grid-cols-1 gap-3 sm:mt-11 sm:grid-cols-3 sm:gap-3.5">
              {quickActions.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    disabled={isLoading}
                    onClick={card.onClick}
                    className="pakmind-card-glow group flex min-h-[68px] items-center gap-3.5 rounded-2xl border border-zinc-200/90 bg-white/85 px-4 py-3.5 text-left backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#00C878]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C878] active:scale-[0.99] disabled:opacity-50 dark:border-[#00C878]/18 dark:bg-[#0B110F]/85 dark:hover:border-[#00C878]/55 dark:hover:bg-[#101A16] sm:min-h-[120px] sm:flex-col sm:items-start sm:justify-between sm:p-4"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#008F57] transition-colors group-hover:bg-[#008F57] group-hover:text-white dark:bg-[#10241C] dark:text-[#00C878] dark:group-hover:bg-[#00C878] dark:group-hover:text-[#021009]">
                      <Icon className="h-[19px] w-[19px]" />
                    </span>
                    <span className="min-w-0 flex-1 sm:mt-3 sm:w-full">
                      <span className="block truncate text-[14.5px] font-semibold text-zinc-900 dark:text-[#F2F7F5]">
                        {card.label}
                      </span>
                      <span className="mt-0.5 block text-xs leading-snug text-zinc-500 dark:text-[#8FB5A6]">
                        {card.description}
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
                  <div className="flex max-w-[88%] flex-col items-end sm:max-w-[78%]">
                    {editingMsgId === msg.id ? (
                      <div className="w-full min-w-[240px] rounded-2xl border border-[#00C878]/55 bg-white p-3.5 dark:bg-[#0B110F]">
                        <textarea
                          rows={3}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          className="w-full resize-none rounded-xl bg-transparent text-[15px] text-zinc-900 focus:outline-none dark:text-[#F2F7F5]"
                        />
                        <div className="mt-2.5 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="min-h-[38px] rounded-xl border border-zinc-200 px-3.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-[#00C878]/20 dark:text-[#C8DFD6] dark:hover:bg-[#10201A]"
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
                            className="min-h-[38px] rounded-xl bg-[#008F57] px-4 text-xs font-semibold text-white hover:bg-[#007a4a] dark:bg-[#00C878] dark:text-[#021009] dark:hover:bg-[#14DA8A]"
                          >
                            Save &amp; Send
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="group flex flex-col items-end">
                        <div className="rounded-[22px] rounded-br-md bg-[#008F57] px-4 py-3 text-[15px] leading-relaxed text-white dark:bg-[#10261D] dark:text-[#F2F7F5] dark:ring-1 dark:ring-[#00C878]/25">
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
                                  className="block w-full overflow-hidden rounded-[14px] border border-white/20 bg-black/25 text-left"
                                >
                                  <ResilientImage
                                    src={msg.attachment.previewDataUrl}
                                    alt={msg.attachment.filename}
                                    className="max-h-56 w-auto object-contain"
                                  />
                                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] text-white/90">
                                    <span className="truncate">{msg.attachment.filename}</span>
                                    <span className="shrink-0 tabular-nums">
                                      {formatBytes(msg.attachment.fileSizeBytes)}
                                    </span>
                                  </div>
                                </button>
                              ) : (
                                <div className="flex items-center gap-2 rounded-xl border border-white/20 bg-black/20 px-3 py-1.5 text-xs text-white">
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
                          className="mt-1 inline-flex min-h-[34px] items-center gap-1 rounded-xl px-2.5 text-xs text-zinc-500 transition-opacity hover:bg-zinc-100 hover:text-zinc-900 disabled:pointer-events-none disabled:opacity-40 dark:text-[#7DA394] dark:hover:bg-[#10201A] dark:hover:text-[#F2F7F5] sm:opacity-0 sm:group-hover:opacity-100"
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
                      <div className="rounded-[22px] rounded-tl-md border border-zinc-200/80 bg-zinc-50/75 px-4 py-3.5 dark:border-[#00C878]/14 dark:bg-[#0B110F]">
                        <FormattedContent text={msg.content} />

                        {msg.website && <WebsitePreviewCard website={msg.website} />}

                        {msg.thumbnail && <ThumbnailCard thumbnail={msg.thumbnail} />}

                        {msg.image?.connected && msg.image.imageDataUrl && (
                          <div className="mt-3.5 overflow-hidden rounded-[18px] border border-zinc-200 bg-white dark:border-[#00C878]/18 dark:bg-[#050A08]">
                            <button
                              type="button"
                              onClick={() =>
                                setLightbox({
                                  src: msg.image!.imageDataUrl!,
                                  alt: msg.image!.prompt,
                                  downloadable: true,
                                })
                              }
                              className="group relative block w-full overflow-hidden bg-[#050A08] p-1.5 text-left"
                              aria-label={`Open full preview of ${msg.image.prompt}`}
                            >
                              <ResilientImage
                                src={msg.image.imageDataUrl}
                                alt={msg.image.prompt}
                                className="mx-auto max-h-[420px] w-auto rounded-[12px] object-contain transition-transform duration-200 group-hover:scale-[1.01]"
                              />
                            </button>
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 px-3.5 py-2.5 text-xs dark:border-[#00C878]/14">
                              <span className="truncate text-zinc-500 dark:text-[#8FB5A6]">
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
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#008F57] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#007a4a] dark:bg-[#00C878] dark:text-[#021009] dark:hover:bg-[#14DA8A]"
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
                                  'A billing-enabled server API key is required to generate real images.'}
                              </p>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-0.5 px-1">
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.content)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-2.5 text-xs text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-[#7FA596] dark:hover:bg-[#10201A] dark:hover:text-[#F2F7F5]"
                        >
                          {copiedId === msg.id ? (
                            <Check className="h-3.5 w-3.5 text-[#008F57] dark:text-[#00C878]" />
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
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-2.5 text-xs text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-[#7FA596] dark:hover:bg-[#10201A] dark:hover:text-[#F2F7F5]"
                          >
                            {speakingMsgId === msg.id && voice.isSpeaking ? (
                              <>
                                <VolumeX className="h-3.5 w-3.5 text-[#008F57] dark:text-[#00C878]" />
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
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-2.5 text-xs text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-[#7FA596] dark:hover:bg-[#10201A] dark:hover:text-[#F2F7F5]"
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
              <div className="flex items-center gap-2.5 sm:gap-3" aria-live="polite">
                <PakMindLogo size={26} />
                <div className="inline-flex items-center gap-2.5 rounded-[20px] rounded-tl-md border border-zinc-200/80 bg-zinc-50 px-4 py-3 text-xs font-medium text-zinc-700 dark:border-[#00C878]/16 dark:bg-[#0B110F] dark:text-[#C8DFD6]">
                  <span className="inline-flex items-center gap-1" aria-hidden="true">
                    <span className="pakmind-typing-dot h-1.5 w-1.5 rounded-full bg-[#00C878]" />
                    <span className="pakmind-typing-dot h-1.5 w-1.5 rounded-full bg-[#00C878] [animation-delay:140ms]" />
                    <span className="pakmind-typing-dot h-1.5 w-1.5 rounded-full bg-[#00C878] [animation-delay:280ms]" />
                  </span>
                  {loadingStatus && loadingStatus !== 'Thinking...' ? (
                    <span>{loadingStatus}</span>
                  ) : (
                    <span className="sr-only">PakMind AI is typing</span>
                  )}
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
      {showScrollBottom && (
        <div className="pointer-events-none absolute right-4 bottom-24 z-10 sm:right-6">
          <button
            type="button"
            onClick={scrollToBottom}
            aria-label="Scroll to latest message"
            className="pointer-events-auto inline-flex h-10 w-10 items-center justify-center rounded-full border border-zinc-200 bg-white/95 text-zinc-700 shadow-md backdrop-blur-sm transition-colors hover:border-[#00C878] dark:border-[#00C878]/25 dark:bg-[#0B110F]/95 dark:text-[#D5EAE2] dark:hover:border-[#00C878]"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Floating Bottom Message Composer */}
      <div className="relative z-20 shrink-0 bg-gradient-to-t from-white via-white to-transparent px-3 pt-2 pb-[max(0.85rem,env(safe-area-inset-bottom))] dark:from-[#000000] dark:via-[#000000] dark:to-transparent sm:px-6 sm:pb-5">
        <form onSubmit={handleSubmit} className="mx-auto max-w-3xl">
          {/* Voice Permission / Unsupported Browser Error */}
          {voice.error && (
            <div
              role="alert"
              className="mb-2 flex items-center justify-between gap-2 rounded-2xl border border-amber-300/70 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/25 dark:bg-amber-950/35 dark:text-amber-200"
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

          {/* Active Speech-to-Text Recording Indicator */}
          {voice.isRecording && (
            <div
              aria-live="polite"
              className="mb-2 flex items-center justify-between gap-3 rounded-2xl border border-[#00C878]/35 bg-[#081A13] px-3.5 py-2.5 text-[#F2F7F5] shadow-[0_0_24px_-8px_rgba(0,200,120,0.45)]"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex h-5 items-center gap-[3px]" aria-hidden="true">
                  {VOICE_BAR_DELAYS.map((delay, idx) => (
                    <span
                      key={idx}
                      style={{ animationDelay: delay }}
                      className="voice-bar h-5 w-[3px] rounded-full bg-[#00C878]"
                    />
                  ))}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[#F2F7F5]">
                    Recording... speak clearly
                  </div>
                  <div className="truncate text-[11px] text-[#98E6C3]">
                    {voice.interimText
                      ? voice.interimText
                      : 'Text is added to the message box so you can edit before sending.'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={voice.stopRecording}
                aria-label="Stop recording"
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl bg-[#00C878] px-3 text-xs font-semibold text-[#021009] transition-colors hover:bg-[#14DA8A]"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop</span>
              </button>
            </div>
          )}

          {/* File Upload Error */}
          {attachError && (
            <div
              className="mb-2 flex items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/25 dark:bg-red-950/35 dark:text-red-200"
              role="alert"
            >
              <span className="min-w-0 flex-1">{attachError}</span>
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
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#00C878]/35 bg-[#081711] px-3.5 py-2 text-xs text-[#F2F7F5]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#00C878]">
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Generate Image</span>
                </span>
                <div className="flex items-center gap-1">
                  {ASPECT_RATIOS.map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setAspectRatio(ratio)}
                      className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-medium tabular-nums transition-colors ${
                        aspectRatio === ratio
                          ? 'bg-[#00C878] text-[#021009]'
                          : 'bg-[#10261D] text-[#B5D9C9] hover:bg-[#163629]'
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
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2 text-[#B5D9C9] hover:bg-[#163629] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
                <span>Cancel</span>
              </button>
            </div>
          )}

          {/* Image Attachment Preview */}
          {attachedFile && attachedKind === 'image' && previewUrl && (
            <div className="mb-2 flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-2 text-xs text-zinc-700 dark:border-[#00C878]/18 dark:bg-[#0B110F] dark:text-[#D5EAE2]">
              <div className="flex min-w-0 items-center gap-3">
                <img
                  src={previewUrl}
                  alt={attachedFile.name}
                  className="h-14 w-14 shrink-0 rounded-xl border border-zinc-200 object-cover dark:border-[#00C878]/20"
                />
                <div className="min-w-0">
                  <div className="truncate font-medium text-zinc-900 dark:text-[#F2F7F5]">
                    {attachedFile.name}
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-500 tabular-nums dark:text-[#8FB5A6]">
                    Image · {formatBytes(attachedFile.size)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={clearAttachment}
                aria-label="Remove attached image"
                className="mr-1 flex h-10 w-10 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-[#8FB5A6] dark:hover:bg-[#14261F] dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* PDF Attachment Preview */}
          {attachedFile && attachedKind === 'pdf' && (
            <div className="mb-2 flex items-center justify-between rounded-2xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-700 dark:border-[#00C878]/18 dark:bg-[#0B110F] dark:text-[#D5EAE2]">
              <div className="flex min-w-0 items-center gap-2.5">
                <FileText className="h-4 w-4 shrink-0 text-[#008F57] dark:text-[#00C878]" />
                <span className="truncate font-medium text-zinc-900 dark:text-[#F2F7F5]">
                  {attachedFile.name}
                </span>
                <span className="shrink-0 text-zinc-500 tabular-nums dark:text-[#8FB5A6]">
                  {formatBytes(attachedFile.size)}
                </span>
              </div>
              <button
                type="button"
                onClick={clearAttachment}
                aria-label="Remove attached PDF"
                className="ml-2 flex h-9 w-9 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-[#8FB5A6] dark:hover:bg-[#14261F] dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Dedicated Live Voice Button */}
          {onStartLiveVoice && (
            <div className="mb-2.5 flex justify-center sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  if (voice.isRecording) voice.stopRecording();
                  if (voice.isSpeaking) voice.stopSpeaking();
                  onStartLiveVoice();
                }}
                aria-label="Start Live Voice conversation"
                title="Start real-time Live Voice conversation"
                className="pakmind-live-btn inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[#00C878]/55 bg-white/95 px-4 text-xs font-semibold tracking-wide text-[#008F57] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-[#00C878] hover:bg-[#ECFDF5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C878] active:scale-[0.98] dark:border-[#00C878]/45 dark:bg-[#061811]/92 dark:text-[#00C878] dark:hover:border-[#00C878]/85 dark:hover:bg-[#0B261C] dark:hover:text-[#3FF5AC]"
              >
                <AudioLines className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">Live Voice</span>
              </button>
            </div>
          )}

          {/* Floating Composer Pill: Attachment | Input | Microphone | Green Send Button */}
          <div
            className={`pakmind-composer-shadow flex items-end gap-1 rounded-[28px] border bg-white/95 p-1.5 backdrop-blur-md transition-colors dark:bg-[#0B110F]/95 sm:gap-1.5 sm:p-2 ${
              voice.isRecording
                ? 'border-[#00C878]/70'
                : imageMode
                  ? 'border-[#00C878]/65'
                  : 'border-zinc-200/90 focus-within:border-[#00C878]/65 dark:border-[#00C878]/20 dark:focus-within:border-[#00C878]/60'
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
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-[#008F57] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C878] dark:text-[#8FB5A6] dark:hover:bg-[#14241E] dark:hover:text-[#00C878]"
            >
              <Paperclip className="h-[19px] w-[19px]" />
            </button>

            <label htmlFor="chat-composer" className="sr-only">
              {imageMode ? 'Describe the image to generate' : 'Type your message'}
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
                imageMode ? 'Describe the image you want to generate...' : 'Type your message...'
              }
              className="max-h-[148px] min-h-[44px] flex-1 resize-none border-0 bg-transparent px-1 py-2.5 text-[15px] leading-snug text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-[#F2F7F5] dark:placeholder:text-[#668B7D]"
            />

            {/* Real Voice-to-Text Microphone Button */}
            <button
              type="button"
              onClick={voice.toggleRecording}
              aria-label={voice.isRecording ? 'Stop recording' : 'Start voice typing'}
              aria-pressed={voice.isRecording}
              title={
                voice.isRecording
                  ? 'Stop recording'
                  : voice.supported
                    ? 'Voice-to-text microphone'
                    : 'Voice input not supported in this browser'
              }
              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C878] ${
                voice.isRecording
                  ? 'bg-[#00C878]/20 text-[#008F57] ring-1 ring-[#00C878]/50 dark:text-[#00C878]'
                  : 'text-zinc-500 hover:bg-zinc-100 hover:text-[#008F57] dark:text-[#8FB5A6] dark:hover:bg-[#14241E] dark:hover:text-[#00C878]'
              }`}
            >
              {voice.isRecording ? (
                <Square className="h-4 w-4 fill-current" />
              ) : (
                <Mic className="h-[19px] w-[19px]" />
              )}
            </button>

            {/* Primary Green Send Button (or Stop while AI responds) */}
            {isLoading ? (
              <button
                type="button"
                onClick={onStopGenerating}
                aria-label="Stop generating response"
                title="Stop generating"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-zinc-900 transition-colors hover:bg-zinc-300 dark:bg-[#183026] dark:text-[#F2F7F5] dark:hover:bg-[#214234]"
              >
                <Square className="h-4 w-4 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSend}
                aria-label={imageMode ? 'Generate image' : 'Send message'}
                title={imageMode ? 'Generate image' : 'Send message'}
                className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C878] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#0B110F] ${
                  canSend
                    ? 'bg-[#00C878] text-[#021009] shadow-[0_0_20px_-4px_rgba(0,200,120,0.65)] hover:bg-[#14DA8A] active:scale-95'
                    : 'bg-[#00C878]/35 text-[#021009]/65 dark:bg-[#00C878]/25 dark:text-[#86E6BD]/60'
                }`}
              >
                {imageMode ? (
                  <ImageIcon className="h-[18px] w-[18px]" />
                ) : (
                  <ArrowUp className="h-5 w-5 stroke-[2.4]" />
                )}
              </button>
            )}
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
            <span className="truncate text-xs text-[#C8DFD6]">{lightbox.alt}</span>
            <div className="flex shrink-0 items-center gap-2">
              {lightbox.downloadable && (
                <button
                  type="button"
                  onClick={() => downloadDataUrlImage(lightbox.src, lightbox.alt)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#00C878] px-3.5 text-xs font-semibold text-[#021009] hover:bg-[#14DA8A]"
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
