import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { ChatArea } from './components/ChatArea';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import {
  deleteConversationApi,
  fetchCurrentUser,
  fetchHealth,
  listConversations,
  loadLocalConversations,
  patchConversation,
  saveLocalConversations,
  signOut,
  streamConversationTurn,
  upsertConversation,
} from './lib/api';
import type {
  ChatMessage,
  Conversation,
  ToolCapabilityStatus,
  UserProfile,
} from './types/ai';

const DEFAULT_CAPABILITIES: ToolCapabilityStatus = {
  chat: true,
  router: true,
  website: true,
  code: true,
  writer: true,
  pdf: true,
  image: false,
};

function createFreshDraftId(): string {
  return `chat_${crypto.randomUUID()}`;
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [capabilities, setCapabilities] = useState<ToolCapabilityStatus>(DEFAULT_CAPABILITIES);
  const [conversations, setConversations] = useState<Conversation[]>(() => loadLocalConversations());

  // Every new chat gets a unique ID right away; switching or clicking New Chat creates a fresh ID
  const [activeConversationId, setActiveConversationId] = useState<string>(() =>
    createFreshDraftId()
  );

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);

  const [loadingChatId, setLoadingChatId] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const conversationsRef = useRef<Conversation[]>(conversations);
  conversationsRef.current = conversations;
  const userRef = useRef<UserProfile | null>(user);
  userRef.current = user;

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

  const handleNewChat = () => {
    setChatError(null);
    setActiveConversationId(createFreshDraftId());
  };

  const handleSelectConversation = (id: string) => {
    setChatError(null);
    setActiveConversationId(id);
  };

  const handleToggleSidebar = () => {
    if (window.innerWidth < 768) {
      setMobileSidebarOpen((v) => !v);
    } else {
      setDesktopSidebarOpen((v) => !v);
    }
  };

  const runAssistantForThread = async (
    targetConvId: string,
    updatedConv: Conversation,
    pdfFile?: File | null
  ) => {
    setLoadingChatId(targetConvId);
    setChatError(null);

    const streamingMsgId = crypto.randomUUID();
    let streamedText = '';
    let addedStreamBubble = false;

    try {
      await streamConversationTurn(
        {
          messages: updatedConv.messages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          pdfFile,
        },
        {
          onDelta: (chunk) => {
            streamedText += chunk;
            const liveMsg: ChatMessage = {
              id: streamingMsgId,
              role: 'assistant',
              content: streamedText,
              timestamp: new Date().toISOString(),
            };
            addedStreamBubble = true;
            setConversations((prev) => {
              const current = prev.find((c) => c.id === targetConvId) || updatedConv;
              const baseMsgs = current.messages.filter((m) => m.id !== streamingMsgId);
              const nextConv: Conversation = {
                ...current,
                messages: [...baseMsgs, liveMsg],
                updatedAt: new Date().toISOString(),
              };
              const rest = prev.filter((c) => c.id !== targetConvId);
              return [nextConv, ...rest];
            });
          },
          onDone: async (result) => {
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

            const isDefaultTitle =
              updatedConv.title === 'New Chat' ||
              updatedConv.messages.length <= 1;

            const finalConv: Conversation = {
              ...updatedConv,
              title:
                isDefaultTitle && result.suggestedTitle
                  ? result.suggestedTitle
                  : updatedConv.title,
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
        }
      );
    } catch (err) {
      if (addedStreamBubble) {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetConvId
              ? { ...c, messages: c.messages.filter((m) => m.id !== streamingMsgId) }
              : c
          )
        );
      }
      setChatError(
        err instanceof Error
          ? err.message
          : 'Could not reach the AI service. Please check your connection and try again.'
      );
    } finally {
      setLoadingChatId(null);
    }
  };

  const handleSendMessage = async (text: string, pdfFile?: File | null) => {
    const targetConvId = activeConversationId;
    const existing = conversationsRef.current.find((c) => c.id === targetConvId);
    const now = new Date().toISOString();

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
      timestamp: now,
      attachment: pdfFile
        ? { filename: pdfFile.name, fileSizeBytes: pdfFile.size }
        : undefined,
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

    await runAssistantForThread(targetConvId, baseConv, pdfFile);
  };

  const handleRegenerateLast = async () => {
    const current = conversationsRef.current.find((c) => c.id === activeConversationId);
    if (!current || current.messages.length === 0 || loadingChatId) return;

    // Trim trailing assistant messages back to the latest user message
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

    await runAssistantForThread(current.id, trimmedConv);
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
    } catch {
      // ignore
    }
  };

  const handleSignOut = async () => {
    await signOut();
    setUser(null);
    setConversations(loadLocalConversations());
    setActiveConversationId(createFreshDraftId());
    setSettingsModalOpen(false);
  };

  const handleClearLocal = () => {
    setConversations([]);
    saveLocalConversations([]);
    setActiveConversationId(createFreshDraftId());
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-white text-slate-900">
      <Sidebar
        conversations={conversations}
        activeConversationId={activeConversationId}
        mobileOpen={mobileSidebarOpen}
        desktopOpen={desktopSidebarOpen}
        user={user}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onNewChat={handleNewChat}
        onSelectConversation={handleSelectConversation}
        onRenameConversation={handleRenameConversation}
        onToggleSaveConversation={handleToggleSaveConversation}
        onDeleteConversation={handleDeleteConversation}
        onOpenSettings={() => setSettingsModalOpen(true)}
        onOpenAuth={() => setAuthModalOpen(true)}
      />

      <ChatArea
        conversationId={activeConversationId}
        conversationTitle={activeConversation?.title || 'New Chat'}
        messages={activeMessages}
        isLoading={loadingChatId === activeConversationId}
        error={chatError}
        onToggleSidebar={handleToggleSidebar}
        onNewChat={handleNewChat}
        onOpenSettings={() => setSettingsModalOpen(true)}
        onSendMessage={handleSendMessage}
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
        capabilities={capabilities}
        onClose={() => setSettingsModalOpen(false)}
        onOpenAuth={() => setAuthModalOpen(true)}
        onProfileUpdated={(updated) => setUser(updated)}
        onSignOut={handleSignOut}
        onClearAllLocalChats={handleClearLocal}
      />
    </div>
  );
}
