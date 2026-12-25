import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { ChatArea } from './components/ChatArea';
import { InfoModal, type InfoModalTopic } from './components/InfoModal';
import { LiveVoiceOverlay } from './components/LiveVoiceOverlay';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar, type WorkspaceView } from './components/Sidebar';
import {
  deleteConversationApi,
  fetchCurrentUser,
  fetchHealth,
  generateImageApi,
  isAbortError,
  listConversations,
  loadLocalConversations,
  patchConversation,
  saveLocalConversations,
  signOut,
  streamConversationTurn,
  upsertConversation,
} from './lib/api';
import { useLiveVoice } from './hooks/useLiveVoice';
import type { VoiceSpeed } from './hooks/useVoiceCommand';
import type {
  ChatMessage,
  Conversation,
  FileAttachmentMeta,
  ToolCapabilityStatus,
  UserProfile,
} from './types/ai';

const THEME_STORAGE_KEY = 'pakmind_theme';
const VOICE_SPEED_STORAGE_KEY = 'pakmind_voice_speed';

const DEFAULT_CAPABILITIES: ToolCapabilityStatus = {
  chat: true,
  router: true,
  website: true,
  code: true,
  writer: true,
  pdf: true,
  image: false,
  imageModel: 'gemini-3.1-flash-lite-image',
};

function safeRandomId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fallback below
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function createFreshDraftId(): string {
  return `chat_${safeRandomId()}`;
}

function trimOutboundMessages(
  messages: ChatMessage[]
): Array<{ role: 'user' | 'assistant'; content: string }> {
  const recent = messages
    .filter((m) => typeof m.content === 'string' && m.content.trim().length > 0)
    .slice(-12);
  const totalChars = recent.reduce((sum, m) => sum + m.content.length, 0);
  if (totalChars <= 18_000) {
    return recent.map((m) => ({ role: m.role, content: m.content.trim() }));
  }
  const trimmed: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  let runningChars = 0;
  for (let i = recent.length - 1; i >= 0; i -= 1) {
    const m = recent[i];
    const limit = i >= recent.length - 2 ? 8_000 : 1_500;
    const raw = m.content.trim();
    const content = raw.length > limit ? `${raw.slice(0, limit)}\n...[trimmed]` : raw;
    if (runningChars + content.length > 18_000 && trimmed.length >= 2) break;
    trimmed.unshift({ role: m.role, content });
    runningChars += content.length;
  }
  return trimmed;
}

function getInitialTheme(): 'dark' | 'light' {
  try {
    const saved =
      localStorage.getItem(THEME_STORAGE_KEY) || localStorage.getItem('embrix_theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage errors
  }
  return 'dark';
}

function getInitialVoiceSpeed(): VoiceSpeed {
  try {
    const saved = localStorage.getItem(VOICE_SPEED_STORAGE_KEY);
    if (saved === 'slow' || saved === 'normal' || saved === 'fast') return saved;
  } catch {
    // ignore storage errors
  }
  return 'normal';
}

function isImageFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    file.type === 'image/jpeg' ||
    file.type === 'image/jpg' ||
    file.type === 'image/png' ||
    file.type === 'image/webp' ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    lower.endsWith('.webp')
  );
}

async function createImagePreviewDataUrl(file: File): Promise<string | undefined> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    let settled = false;
    const finish = (result: string | undefined) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      URL.revokeObjectURL(objectUrl);
      resolve(result);
    };
    const timer = window.setTimeout(() => finish(undefined), 10_000);
    img.onload = () => {
      try {
        const maxSide = 640;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round((img.width || 1) * scale));
        canvas.height = Math.max(1, Math.round((img.height || 1) * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(undefined);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        finish(canvas.toDataURL('image/jpeg', 0.78));
      } catch {
        finish(undefined);
      }
    };
    img.onerror = () => finish(undefined);
    img.src = objectUrl;
  });
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [capabilities, setCapabilities] = useState<ToolCapabilityStatus>(DEFAULT_CAPABILITIES);
  const [conversations, setConversations] = useState<Conversation[]>(() => loadLocalConversations());

  const [theme, setTheme] = useState<'dark' | 'light'>(() => getInitialTheme());
  const [voiceSpeed, setVoiceSpeed] = useState<VoiceSpeed>(() => getInitialVoiceSpeed());
  const [activeView, setActiveView] = useState<WorkspaceView>('chat');

  // Every new chat gets a unique ID right away; switching or clicking New Chat creates a fresh ID
  const [activeConversationId, setActiveConversationId] = useState<string>(() =>
    createFreshDraftId()
  );

  const [menuOpen, setMenuOpen] = useState(false);
  const [infoTopic, setInfoTopic] = useState<InfoModalTopic | null>(null);
  const [imageModeTrigger, setImageModeTrigger] = useState(0);
  const [uploadTrigger, setUploadTrigger] = useState(0);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);

  const [loadingChatId, setLoadingChatId] = useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const liveVoice = useLiveVoice();

  const conversationsRef = useRef<Conversation[]>(conversations);
  conversationsRef.current = conversations;
  const userRef = useRef<UserProfile | null>(user);
  userRef.current = user;
  const inFlightRef = useRef<Set<string>>(new Set());
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const lastAttachmentRef = useRef<Map<string, File>>(new Map());

  // Keep <html> class, theme-color meta, and localStorage in sync with theme toggle
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#000000' : '#FFFFFF');
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(VOICE_SPEED_STORAGE_KEY, voiceSpeed);
    } catch {
      // ignore storage errors
    }
  }, [voiceSpeed]);

  const activeConversation =
    conversations.find((c) => c.id === activeConversationId) || null;
  const activeMessages = activeConversation?.messages || [];

  const didMountPersistRef = useRef(false);
  const pendingPersistRef = useRef(false);

  const markGuestDirty = useCallback(() => {
    if (!userRef.current) {
      pendingPersistRef.current = true;
    }
  }, []);

  // Debounce guest localStorage serialization so heavy base64 chats never block React renders or streaming
  useEffect(() => {
    if (!didMountPersistRef.current) {
      didMountPersistRef.current = true;
      return undefined;
    }
    if (user || !pendingPersistRef.current) return undefined;
    const timer = window.setTimeout(() => {
      if (pendingPersistRef.current && !userRef.current) {
        pendingPersistRef.current = false;
        saveLocalConversations(conversationsRef.current);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [conversations, user]);

  useEffect(() => {
    const flushGuestStorage = () => {
      if (pendingPersistRef.current && !userRef.current) {
        pendingPersistRef.current = false;
        saveLocalConversations(conversationsRef.current);
      }
    };
    window.addEventListener('pagehide', flushGuestStorage);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushGuestStorage();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushGuestStorage);
      document.removeEventListener('visibilitychange', onVisibility);
      flushGuestStorage();
    };
  }, []);

  useEffect(() => {
    let active = true;
    let syncController: AbortController | null = null;
    let onlineTimer: number | null = null;

    const syncBackend = async () => {
      syncController?.abort();
      const controller = new AbortController();
      syncController = controller;
      const [healthRes, meRes] = await Promise.allSettled([
        fetchHealth(controller.signal),
        fetchCurrentUser(controller.signal),
      ]);
      if (!active || controller.signal.aborted) return;
      if (healthRes.status === 'fulfilled') {
        setCapabilities(healthRes.value.capabilities);
      }
      if (meRes.status === 'fulfilled') {
        setUser(meRes.value.user);
        if (meRes.value.user) {
          try {
            const res = await listConversations();
            if (active && !controller.signal.aborted) {
              pendingPersistRef.current = false;
              setConversations(res.conversations);
            }
          } catch {
            // keep guest local conversations
          }
        }
      }
    };

    void syncBackend();
    const onOnline = () => {
      if (onlineTimer !== null) window.clearTimeout(onlineTimer);
      onlineTimer = window.setTimeout(() => {
        onlineTimer = null;
        void syncBackend();
      }, 300);
    };
    window.addEventListener('online', onOnline);
    const controllers = abortControllersRef.current;
    return () => {
      active = false;
      syncController?.abort();
      if (onlineTimer !== null) window.clearTimeout(onlineTimer);
      window.removeEventListener('online', onOnline);
      for (const ctrl of controllers.values()) {
        ctrl.abort();
      }
      controllers.clear();
    };
  }, []);

  const persistConversation = useCallback(
    async (conv: Conversation, currentUser: UserProfile | null) => {
      if (currentUser) {
        try {
          await upsertConversation(conv);
        } catch {
          // ignore transient sync error while keeping local state
        }
      }
    },
    []
  );

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleSetTheme = (next: 'dark' | 'light') => {
    setTheme(next);
  };

  const handleNewChat = () => {
    setChatError(null);
    setActiveView('chat');
    setActiveConversationId(createFreshDraftId());
  };

  const handleSelectConversation = (id: string) => {
    setChatError(null);
    setActiveView('chat');
    setActiveConversationId(id);
  };

  const handleGoHome = () => {
    setChatError(null);
    setActiveView('chat');
    setActiveConversationId(createFreshDraftId());
  };

  const handleTriggerGenerateImage = () => {
    setActiveView('chat');
    setImageModeTrigger((c) => c + 1);
  };

  const handleTriggerUploadFile = () => {
    setActiveView('chat');
    setUploadTrigger((c) => c + 1);
  };

  const handleStopGenerating = useCallback(() => {
    const controller = abortControllersRef.current.get(activeConversationId);
    if (controller) {
      controller.abort();
    }
  }, [activeConversationId]);

  const runAssistantForThread = async (
    targetConvId: string,
    updatedConv: Conversation,
    attachedFile?: File | null
  ) => {
    // Synchronous guard prevents duplicate requests from rapid double-taps / Enter presses
    if (inFlightRef.current.has(targetConvId)) return;
    inFlightRef.current.add(targetConvId);

    const abortController = new AbortController();
    abortControllersRef.current.set(targetConvId, abortController);

    setLoadingChatId(targetConvId);
    setLoadingStatus('Thinking...');
    setChatError(null);

    const streamingMsgId = safeRandomId();
    let streamedText = '';
    let addedStreamBubble = false;
    let liveTitle = updatedConv.title;
    let rafId: number | null = null;

    const isDefaultTitle =
      updatedConv.title === 'New Chat' || updatedConv.messages.length <= 1;

    const flushStreamFrame = () => {
      rafId = null;
      const snapshot = streamedText;
      const titleSnapshot = liveTitle;
      addedStreamBubble = true;
      setConversations((prev) => {
        const current = prev.find((c) => c.id === targetConvId) || updatedConv;
        const baseMsgs = current.messages.filter((m) => m.id !== streamingMsgId);
        const liveMsg: ChatMessage = {
          id: streamingMsgId,
          role: 'assistant',
          content: snapshot,
          timestamp: new Date().toISOString(),
        };
        const nextConv: Conversation = {
          ...current,
          title: titleSnapshot,
          messages: [...baseMsgs, liveMsg],
          updatedAt: new Date().toISOString(),
        };
        const rest = prev.filter((c) => c.id !== targetConvId);
        return [nextConv, ...rest];
      });
    };

    try {
      await streamConversationTurn(
        {
          messages: trimOutboundMessages(updatedConv.messages),
          file: attachedFile,
        },
        {
          onMeta: (meta) => {
            if (isDefaultTitle && meta.suggestedTitle) {
              liveTitle = meta.suggestedTitle;
            }
          },
          onDelta: (chunk) => {
            setLoadingStatus(null);
            streamedText += chunk;
            if (!addedStreamBubble) {
              // Render the very first token immediately without waiting for the next animation frame
              flushStreamFrame();
            } else if (rafId === null) {
              rafId = requestAnimationFrame(flushStreamFrame);
            }
          },
          onRetry: (attempt, maxAttempts) => {
            setLoadingStatus(`Retrying (${attempt}/${maxAttempts})...`);
          },
          onDone: async (result) => {
            lastAttachmentRef.current.delete(targetConvId);
            if (rafId !== null) {
              cancelAnimationFrame(rafId);
              rafId = null;
            }
            const latestUser = userRef.current;
            const aiMsg: ChatMessage = {
              id: streamingMsgId,
              role: 'assistant',
              content: result.reply,
              timestamp: new Date().toISOString(),
              routedTool: result.routedTool,
              website: result.website,
              thumbnail: result.thumbnail,
              image: result.image,
            };

            const finalConv: Conversation = {
              ...updatedConv,
              title:
                isDefaultTitle && result.suggestedTitle
                  ? result.suggestedTitle
                  : liveTitle,
              messages: [...updatedConv.messages, aiMsg],
              updatedAt: new Date().toISOString(),
            };

            markGuestDirty();
            setConversations((prev) => {
              const latest = prev.find((c) => c.id === targetConvId);
              const mergedMessages = finalConv.messages.map((msg) => {
                if (!msg.attachment || msg.attachment.previewDataUrl) return msg;
                const withPreview = latest?.messages.find((lm) => lm.id === msg.id);
                if (withPreview?.attachment?.previewDataUrl) {
                  return {
                    ...msg,
                    attachment: {
                      ...msg.attachment,
                      previewDataUrl: withPreview.attachment.previewDataUrl,
                    },
                  };
                }
                return msg;
              });
              const mergedFinal: Conversation = { ...finalConv, messages: mergedMessages };
              const filtered = prev.filter((c) => c.id !== targetConvId);
              return [mergedFinal, ...filtered];
            });

            await persistConversation(finalConv, latestUser);
          },
        },
        { signal: abortController.signal }
      );
    } catch (err) {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }

      const isAborted = isAbortError(err) || abortController.signal.aborted;

      if (isAborted) {
        if (streamedText.trim()) {
          const partialConv: Conversation = {
            ...updatedConv,
            title: liveTitle,
            messages: [
              ...updatedConv.messages,
              {
                id: streamingMsgId,
                role: 'assistant',
                content: streamedText,
                timestamp: new Date().toISOString(),
              },
            ],
            updatedAt: new Date().toISOString(),
          };
          markGuestDirty();
          setConversations((prev) => {
            const filtered = prev.filter((c) => c.id !== targetConvId);
            return [partialConv, ...filtered];
          });
          await persistConversation(partialConv, userRef.current);
        }
        return;
      }

      if (streamedText.trim()) {
        // Keep partial response instead of erasing what the user already received
        const partialConv: Conversation = {
          ...updatedConv,
          title: liveTitle,
          messages: [
            ...updatedConv.messages,
            {
              id: streamingMsgId,
              role: 'assistant',
              content: streamedText,
              timestamp: new Date().toISOString(),
            },
          ],
          updatedAt: new Date().toISOString(),
        };
        markGuestDirty();
        setConversations((prev) => {
          const filtered = prev.filter((c) => c.id !== targetConvId);
          return [partialConv, ...filtered];
        });
        await persistConversation(partialConv, userRef.current);
      } else if (addedStreamBubble) {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetConvId
              ? { ...c, messages: c.messages.filter((m) => m.id !== streamingMsgId) }
              : c
          )
        );
      }

      setChatError(
        err instanceof Error && err.message
          ? err.message
          : 'PakMind AI is temporarily unreachable. Your message is saved—please wait a moment and tap Retry.'
      );
    } finally {
      if (rafId !== null) cancelAnimationFrame(rafId);
      abortControllersRef.current.delete(targetConvId);
      inFlightRef.current.delete(targetConvId);
      setLoadingChatId((prev) => (prev === targetConvId ? null : prev));
      setLoadingStatus(null);
    }
  };

  const handleSendMessage = async (text: string, attachedFile?: File | null) => {
    const targetConvId = activeConversationId;
    if (inFlightRef.current.has(targetConvId)) return;
    setActiveView('chat');
    const existing = conversationsRef.current.find((c) => c.id === targetConvId);
    const now = new Date().toISOString();

    const userMsgId = safeRandomId();
    const imageUpload = attachedFile ? isImageFile(attachedFile) : false;
    let attachmentMeta: FileAttachmentMeta | undefined;
    if (attachedFile) {
      attachmentMeta = {
        filename: attachedFile.name,
        fileSizeBytes: attachedFile.size,
        kind: imageUpload ? 'image' : 'pdf',
        mimeType: attachedFile.type || (imageUpload ? 'image/jpeg' : 'application/pdf'),
      };
    }

    const userMsg: ChatMessage = {
      id: userMsgId,
      role: 'user',
      content: text,
      timestamp: now,
      attachment: attachmentMeta,
    };

    const nextMessages = [...(existing?.messages || []), userMsg];
    const baseConv: Conversation = existing
      ? {
          ...existing,
          messages: nextMessages,
          updatedAt: now,
        }
      : {
          id: targetConvId,
          title: text.slice(0, 46) + (text.length > 46 ? '...' : ''),
          saved: false,
          messages: nextMessages,
          createdAt: now,
          updatedAt: now,
        };

    // Immediately show user's message and start streaming request without blocking on preview encoding
    markGuestDirty();
    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== targetConvId);
      return [baseConv, ...filtered];
    });

    if (attachedFile && imageUpload) {
      void createImagePreviewDataUrl(attachedFile).then((previewDataUrl) => {
        if (!previewDataUrl) return;
        markGuestDirty();
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetConvId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === userMsgId && m.attachment
                      ? { ...m, attachment: { ...m.attachment, previewDataUrl } }
                      : m
                  ),
                }
              : c
          )
        );
      });
    }

    if (attachedFile) {
      lastAttachmentRef.current.set(targetConvId, attachedFile);
    } else {
      lastAttachmentRef.current.delete(targetConvId);
    }

    await runAssistantForThread(targetConvId, baseConv, attachedFile);
  };

  const handleGenerateImage = async (
    prompt: string,
    aspectRatio: '1:1' | '16:9' | '4:3' | '3:4'
  ) => {
    const trimmed = prompt.trim();
    if (!trimmed) return;
    const targetConvId = activeConversationId;
    if (inFlightRef.current.has(targetConvId)) return;

    inFlightRef.current.add(targetConvId);
    const abortController = new AbortController();
    abortControllersRef.current.set(targetConvId, abortController);
    setLoadingChatId(targetConvId);
    setLoadingStatus('Generating image...');
    setChatError(null);
    setActiveView('chat');

    const existing = conversationsRef.current.find((c) => c.id === targetConvId);
    const now = new Date().toISOString();

    const userMsg: ChatMessage = {
      id: safeRandomId(),
      role: 'user',
      content: `Generate image (${aspectRatio}): ${trimmed}`,
      timestamp: now,
    };

    const baseConv: Conversation = existing
      ? {
          ...existing,
          messages: [...existing.messages, userMsg],
          updatedAt: now,
        }
      : {
          id: targetConvId,
          title: `Image: ${trimmed.slice(0, 36)}${trimmed.length > 36 ? '...' : ''}`,
          saved: false,
          messages: [userMsg],
          createdAt: now,
          updatedAt: now,
        };

    markGuestDirty();
    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== targetConvId);
      return [baseConv, ...filtered];
    });

    try {
      const result = await generateImageApi(
        { prompt: trimmed, aspectRatio },
        {
          signal: abortController.signal,
          onRetry: (attempt, maxAttempts) => {
            setLoadingStatus(`Retrying (${attempt}/${maxAttempts})...`);
          },
        }
      );

      const aiMsg: ChatMessage = {
        id: safeRandomId(),
        role: 'assistant',
        content: result.ok
          ? `Here is your generated image for "${trimmed}" (${aspectRatio}).`
          : result.error || 'Could not generate this image right now.',
        timestamp: new Date().toISOString(),
        routedTool: 'image',
        image: result.image,
      };

      const finalConv: Conversation = {
        ...baseConv,
        messages: [...baseConv.messages, aiMsg],
        updatedAt: new Date().toISOString(),
      };

      markGuestDirty();
      setConversations((prev) => {
        const filtered = prev.filter((c) => c.id !== targetConvId);
        return [finalConv, ...filtered];
      });
      await persistConversation(finalConv, userRef.current);
    } catch (err) {
      const isAborted = isAbortError(err) || abortController.signal.aborted;
      if (!isAborted) {
        setChatError(
          err instanceof Error && err.message
            ? err.message
            : 'Could not reach the image generation service. Please try again.'
        );
      }
    } finally {
      abortControllersRef.current.delete(targetConvId);
      inFlightRef.current.delete(targetConvId);
      setLoadingChatId((prev) => (prev === targetConvId ? null : prev));
      setLoadingStatus(null);
    }
  };

  const handleRegenerateLast = async () => {
    const current = conversationsRef.current.find((c) => c.id === activeConversationId);
    if (!current || current.messages.length === 0 || loadingChatId) return;

    const msgs = [...current.messages];
    while (msgs.length > 0 && msgs[msgs.length - 1].role === 'assistant') {
      msgs.pop();
    }
    if (msgs.length === 0) return;

    const trimmedConv: Conversation = {
      ...current,
      messages: msgs,
      updatedAt: new Date().toISOString(),
    };

    markGuestDirty();
    setConversations((prev) => prev.map((c) => (c.id === current.id ? trimmedConv : c)));

    const lastMsg = msgs[msgs.length - 1];
    const retryAttachment = lastMsg?.attachment
      ? lastAttachmentRef.current.get(current.id)
      : undefined;

    await runAssistantForThread(current.id, trimmedConv, retryAttachment);
  };

  const handleEditUserMessage = async (messageId: string, newText: string) => {
    const current = conversationsRef.current.find((c) => c.id === activeConversationId);
    if (!current || loadingChatId) return;

    const idx = current.messages.findIndex((m) => m.id === messageId);
    if (idx === -1) return;

    const sliced = current.messages.slice(0, idx + 1).map((m, i) =>
      i === idx ? { ...m, content: newText } : m
    );

    const updatedConv: Conversation = {
      ...current,
      messages: sliced,
      updatedAt: new Date().toISOString(),
    };

    markGuestDirty();
    setConversations((prev) => prev.map((c) => (c.id === current.id ? updatedConv : c)));

    await runAssistantForThread(current.id, updatedConv);
  };

  const handleRenameConversation = async (id: string, title: string) => {
    markGuestDirty();
    setConversations((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, title, updatedAt: new Date().toISOString() } : c
      )
    );
    if (user) {
      await patchConversation(id, { title }).catch(() => undefined);
    }
  };

  const handleToggleSaveConversation = async (id: string) => {
    const target = conversationsRef.current.find((c) => c.id === id);
    if (!target) return;
    const nextSaved = !target.saved;

    markGuestDirty();
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, saved: nextSaved } : c))
    );
    if (user) {
      await patchConversation(id, { saved: nextSaved }).catch(() => undefined);
    }
  };

  const handleDeleteConversation = async (id: string) => {
    markGuestDirty();
    setConversations((prev) => prev.filter((c) => c.id !== id));
    lastAttachmentRef.current.delete(id);
    if (id === activeConversationId) {
      setActiveConversationId(createFreshDraftId());
      setChatError(null);
    }
    if (user) {
      await deleteConversationApi(id).catch(() => undefined);
    }
  };

  const handleAuthenticated = async (authedUser: UserProfile) => {
    setUser(authedUser);
    try {
      const res = await listConversations();
      setConversations(res.conversations);
      setActiveConversationId(createFreshDraftId());
      setActiveView('chat');
    } catch {
      // ignore
    }
  };

  const handleSignOut = async () => {
    await signOut();
    setUser(null);
    setConversations(loadLocalConversations());
    setActiveConversationId(createFreshDraftId());
    setActiveView('chat');
    setSettingsModalOpen(false);
  };

  const handleClearLocal = () => {
    pendingPersistRef.current = false;
    setConversations([]);
    saveLocalConversations([]);
    setActiveConversationId(createFreshDraftId());
    setActiveView('chat');
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-white text-zinc-900 dark:bg-[#000000] dark:text-[#F2F7F5]">
      <Sidebar
        conversations={conversations}
        activeConversationId={activeConversationId}
        activeView={activeView}
        isOpen={menuOpen}
        theme={theme}
        user={user}
        onClose={() => setMenuOpen(false)}
        onGoHome={handleGoHome}
        onNewChat={handleNewChat}
        onGenerateImage={handleTriggerGenerateImage}
        onUploadFile={handleTriggerUploadFile}
        onSelectConversation={handleSelectConversation}
        onRenameConversation={handleRenameConversation}
        onToggleSaveConversation={handleToggleSaveConversation}
        onDeleteConversation={handleDeleteConversation}
        onToggleTheme={handleToggleTheme}
        onOpenSettings={() => setSettingsModalOpen(true)}
        onOpenInfo={(topic) => setInfoTopic(topic)}
        onOpenAuth={() => setAuthModalOpen(true)}
      />

      <ChatArea
        conversationId={activeConversationId}
        messages={activeMessages}
        isLoading={loadingChatId === activeConversationId}
        loadingStatus={loadingChatId === activeConversationId ? loadingStatus : null}
        error={chatError}
        voiceSpeed={voiceSpeed}
        imageModeTrigger={imageModeTrigger}
        uploadTrigger={uploadTrigger}
        onOpenMenu={() => setMenuOpen(true)}
        onNewChat={handleNewChat}
        onOpenSettings={() => setSettingsModalOpen(true)}
        onSendMessage={handleSendMessage}
        onGenerateImage={handleGenerateImage}
        onStopGenerating={handleStopGenerating}
        onRegenerateLast={handleRegenerateLast}
        onEditUserMessage={handleEditUserMessage}
        onStartLiveVoice={() => void liveVoice.startSession()}
      />

      <LiveVoiceOverlay controller={liveVoice} />

      <InfoModal topic={infoTopic} onClose={() => setInfoTopic(null)} />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />

      <SettingsModal
        key={user?.id || 'guest'}
        open={settingsModalOpen}
        user={user}
        theme={theme}
        voiceSpeed={voiceSpeed}
        capabilities={capabilities}
        onClose={() => setSettingsModalOpen(false)}
        onSetTheme={handleSetTheme}
        onChangeVoiceSpeed={setVoiceSpeed}
        onOpenAuth={() => setAuthModalOpen(true)}
        onProfileUpdated={(updated) => setUser(updated)}
        onSignOut={handleSignOut}
        onClearAllLocalChats={handleClearLocal}
      />
    </div>
  );
}
