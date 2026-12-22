import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { ChatArea } from './components/ChatArea';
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

function createFreshDraftId(): string {
  return `chat_${crypto.randomUUID()}`;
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
    img.onload = () => {
      try {
        const maxSide = 640;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round((img.width || 1) * scale));
        canvas.height = Math.max(1, Math.round((img.height || 1) * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(undefined);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      } catch {
        resolve(undefined);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(undefined);
    };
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

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [historyFocusCount, setHistoryFocusCount] = useState(0);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);

  const [loadingChatId, setLoadingChatId] = useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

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
      metaTheme.setAttribute('content', theme === 'dark' ? '#020806' : '#FFFFFF');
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

  const syncToGuestStorage = useCallback(
    (nextList: Conversation[], currentUser: UserProfile | null) => {
      if (!currentUser) {
        saveLocalConversations(nextList);
      }
    },
    []
  );

  useEffect(() => {
    void (async () => {
      try {
        const health = await fetchHealth();
        setCapabilities(health.capabilities);
      } catch {
        // keep defaults
      }
      try {
        const me = await fetchCurrentUser();
        setUser(me.user);
        if (me.user) {
          const res = await listConversations();
          setConversations(res.conversations);
        }
      } catch {
        // keep guest local conversations
      }
    })();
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

  const handleToggleSidebar = () => {
    if (window.innerWidth < 768) {
      setMobileSidebarOpen((v) => !v);
    } else {
      setDesktopSidebarOpen((v) => !v);
    }
  };

  const handleOpenChatHistory = () => {
    if (window.innerWidth < 768) {
      setMobileSidebarOpen(true);
    } else {
      setDesktopSidebarOpen(true);
    }
    setActiveView('chat');
    setHistoryFocusCount((c) => c + 1);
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

    const streamingMsgId = crypto.randomUUID();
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
          messages: updatedConv.messages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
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
            if (rafId === null) {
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

            setConversations((prev) => {
              const filtered = prev.filter((c) => c.id !== targetConvId);
              const next = [finalConv, ...filtered];
              syncToGuestStorage(next, latestUser);
              return next;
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
          setConversations((prev) => {
            const filtered = prev.filter((c) => c.id !== targetConvId);
            const next = [partialConv, ...filtered];
            syncToGuestStorage(next, userRef.current);
            return next;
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
        setConversations((prev) => {
          const filtered = prev.filter((c) => c.id !== targetConvId);
          const next = [partialConv, ...filtered];
          syncToGuestStorage(next, userRef.current);
          return next;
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
          : 'PakMind.Ai is temporarily unreachable. Your message is saved—please wait a moment and tap Retry.'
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

    let attachmentMeta: FileAttachmentMeta | undefined;
    if (attachedFile) {
      const imageUpload = isImageFile(attachedFile);
      const previewDataUrl = imageUpload ? await createImagePreviewDataUrl(attachedFile) : undefined;
      attachmentMeta = {
        filename: attachedFile.name,
        fileSizeBytes: attachedFile.size,
        kind: imageUpload ? 'image' : 'pdf',
        mimeType: attachedFile.type || (imageUpload ? 'image/jpeg' : 'application/pdf'),
        previewDataUrl,
      };
    }

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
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

    // Immediately show user's message and save conversation in history
    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== targetConvId);
      const next = [baseConv, ...filtered];
      syncToGuestStorage(next, user);
      return next;
    });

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
      id: crypto.randomUUID(),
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

    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== targetConvId);
      const next = [baseConv, ...filtered];
      syncToGuestStorage(next, userRef.current);
      return next;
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
        id: crypto.randomUUID(),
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

      setConversations((prev) => {
        const filtered = prev.filter((c) => c.id !== targetConvId);
        const next = [finalConv, ...filtered];
        syncToGuestStorage(next, userRef.current);
        return next;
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

    setConversations((prev) => {
      const next = prev.map((c) => (c.id === current.id ? trimmedConv : c));
      syncToGuestStorage(next, user);
      return next;
    });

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

    setConversations((prev) => {
      const next = prev.map((c) => (c.id === current.id ? updatedConv : c));
      syncToGuestStorage(next, user);
      return next;
    });

    await runAssistantForThread(current.id, updatedConv);
  };

  const handleRenameConversation = async (id: string, title: string) => {
    setConversations((prev) => {
      const next = prev.map((c) =>
        c.id === id ? { ...c, title, updatedAt: new Date().toISOString() } : c
      );
      syncToGuestStorage(next, user);
      return next;
    });
    if (user) {
      await patchConversation(id, { title }).catch(() => undefined);
    }
  };

  const handleToggleSaveConversation = async (id: string) => {
    const target = conversationsRef.current.find((c) => c.id === id);
    if (!target) return;
    const nextSaved = !target.saved;

    setConversations((prev) => {
      const next = prev.map((c) => (c.id === id ? { ...c, saved: nextSaved } : c));
      syncToGuestStorage(next, user);
      return next;
    });
    if (user) {
      await patchConversation(id, { saved: nextSaved }).catch(() => undefined);
    }
  };

  const handleDeleteConversation = async (id: string) => {
    setConversations((prev) => {
      const next = prev.filter((c) => c.id !== id);
      syncToGuestStorage(next, user);
      return next;
    });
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
    setConversations([]);
    saveLocalConversations([]);
    setActiveConversationId(createFreshDraftId());
    setActiveView('chat');
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-white text-zinc-900 dark:bg-[#020806] dark:text-[#ECFDF5]">
      <Sidebar
        conversations={conversations}
        activeConversationId={activeConversationId}
        activeView={activeView}
        mobileOpen={mobileSidebarOpen}
        desktopOpen={desktopSidebarOpen}
        historyFocusCount={historyFocusCount}
        theme={theme}
        user={user}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onNewChat={handleNewChat}
        onOpenExplore={() => setActiveView('explore')}
        onOpenHistoryFocus={() => setActiveView('chat')}
        onSelectConversation={handleSelectConversation}
        onRenameConversation={handleRenameConversation}
        onToggleSaveConversation={handleToggleSaveConversation}
        onDeleteConversation={handleDeleteConversation}
        onToggleTheme={handleToggleTheme}
        onOpenSettings={() => setSettingsModalOpen(true)}
        onOpenAuth={() => setAuthModalOpen(true)}
      />

      <ChatArea
        conversationId={activeConversationId}
        conversationTitle={activeConversation?.title || 'New Chat'}
        activeView={activeView}
        messages={activeMessages}
        isLoading={loadingChatId === activeConversationId}
        loadingStatus={loadingChatId === activeConversationId ? loadingStatus : null}
        error={chatError}
        voiceSpeed={voiceSpeed}
        onToggleSidebar={handleToggleSidebar}
        onOpenHistory={handleOpenChatHistory}
        onNewChat={handleNewChat}
        onExitExplore={() => setActiveView('chat')}
        onOpenSettings={() => setSettingsModalOpen(true)}
        onSendMessage={handleSendMessage}
        onGenerateImage={handleGenerateImage}
        onStopGenerating={handleStopGenerating}
        onRegenerateLast={handleRegenerateLast}
        onEditUserMessage={handleEditUserMessage}
      />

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
