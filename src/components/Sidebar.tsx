import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  History,
  Home,
  Image as ImageIcon,
  Info,
  MessageSquare,
  Moon,
  Pencil,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Conversation, UserProfile } from '../types/ai';
import type { InfoModalTopic } from './InfoModal';
import { PakMindLogo } from './Logo';

export type WorkspaceView = 'chat' | 'explore';

interface SidebarProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  activeView: WorkspaceView;
  isOpen: boolean;
  openHistorySignal?: number;
  theme: 'dark' | 'light';
  user: UserProfile | null;
  onClose: () => void;
  onGoHome: () => void;
  onNewChat: () => void;
  onGenerateImage: () => void;
  onUploadFile: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onToggleSaveConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onOpenInfo: (topic: InfoModalTopic) => void;
  onOpenAuth: () => void;
}

export function Sidebar({
  conversations,
  activeConversationId,
  activeView,
  isOpen,
  openHistorySignal = 0,
  theme,
  user,
  onClose,
  onGoHome,
  onNewChat,
  onGenerateImage,
  onUploadFile,
  onSelectConversation,
  onRenameConversation,
  onToggleSaveConversation,
  onDeleteConversation,
  onToggleTheme,
  onOpenSettings,
  onOpenInfo,
  onOpenAuth,
}: SidebarProps) {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'all' | 'saved'>('all');
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (openHistorySignal > 0) {
      setHistoryExpanded(true);
      const timer = window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 120);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [openHistorySignal]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (tab === 'saved' && !conv.saved) return false;
      if (!q) return true;
      const inTitle = conv.title.toLowerCase().includes(q);
      const inMessages = conv.messages.some((m) => m.content.toLowerCase().includes(q));
      return inTitle || inMessages;
    });
  }, [conversations, search, tab]);

  const startRename = (conv: Conversation) => {
    setRenamingId(conv.id);
    setRenameDraft(conv.title);
  };

  const commitRename = (id: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onRenameConversation(id, trimmed);
    }
    setRenamingId(null);
  };

  if (!isOpen) return null;

  const menuItemClass =
    'flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-[14px] font-medium text-zinc-700 transition-colors hover:bg-emerald-50 hover:text-[#008F57] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C878] dark:text-[#D5EAE2] dark:hover:bg-[#10201A] dark:hover:text-[#00C878]';

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="PakMind AI navigation menu"
    >
      {/* Backdrop */}
      <div
        className="pakmind-fade-enter fixed inset-0 bg-black/70 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sliding Sidebar Drawer */}
      <aside className="pakmind-drawer-enter relative z-10 flex h-full w-[min(86vw,310px)] flex-col border-r border-emerald-600/15 bg-white text-zinc-900 shadow-2xl dark:border-[#00C878]/18 dark:bg-[#070C0A] dark:text-[#F2F7F5]">
        {/* Header */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200/80 px-4 dark:border-[#00C878]/14">
          <button
            type="button"
            onClick={() => {
              onGoHome();
              onClose();
            }}
            className="flex items-center gap-2.5 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C878]"
          >
            <PakMindLogo size={28} />
            <span className="font-display text-[15px] font-semibold tracking-tight whitespace-nowrap text-zinc-900 dark:text-[#F2F7F5]">
              PakMind <span className="text-[#008F57] dark:text-[#00C878]">AI</span>
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C878] dark:text-[#8FB5A6] dark:hover:bg-[#10201A] dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Menu Items */}
        <div className="flex-1 overflow-y-auto px-3 py-3">
          <nav className="space-y-0.5" aria-label="Main menu">
            {/* 1. Home */}
            <button
              type="button"
              onClick={() => {
                onGoHome();
                onClose();
              }}
              className={menuItemClass}
            >
              <Home className="h-[18px] w-[18px] shrink-0 text-[#008F57] dark:text-[#00C878]" />
              <span className="whitespace-nowrap">Home</span>
            </button>

            {/* 2. New Chat */}
            <button
              type="button"
              onClick={() => {
                onNewChat();
                onClose();
              }}
              className={menuItemClass}
            >
              <Plus className="h-[18px] w-[18px] shrink-0 text-[#008F57] dark:text-[#00C878]" />
              <span className="whitespace-nowrap">New Chat</span>
            </button>

            {/* 3. Generate Image */}
            <button
              type="button"
              onClick={() => {
                onGenerateImage();
                onClose();
              }}
              className={menuItemClass}
            >
              <ImageIcon className="h-[18px] w-[18px] shrink-0 text-[#008F57] dark:text-[#00C878]" />
              <span className="whitespace-nowrap">Generate Image</span>
            </button>

            {/* 4. Upload File */}
            <button
              type="button"
              onClick={() => {
                onUploadFile();
                onClose();
              }}
              className={menuItemClass}
            >
              <Upload className="h-[18px] w-[18px] shrink-0 text-[#008F57] dark:text-[#00C878]" />
              <span className="whitespace-nowrap">Upload File</span>
            </button>

            {/* 5. Chat History (ONLY inside hamburger menu) */}
            <div className="pt-0.5">
              <button
                type="button"
                onClick={() => setHistoryExpanded((v) => !v)}
                aria-expanded={historyExpanded}
                className={`flex min-h-[44px] w-full items-center justify-between rounded-xl px-3 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C878] ${
                  historyExpanded
                    ? 'bg-emerald-50 text-[#008F57] dark:bg-[#0F241B] dark:text-[#00C878]'
                    : 'text-zinc-700 hover:bg-emerald-50 hover:text-[#008F57] dark:text-[#D5EAE2] dark:hover:bg-[#10201A] dark:hover:text-[#00C878]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <History className="h-[18px] w-[18px] shrink-0 text-[#008F57] dark:text-[#00C878]" />
                  <span className="whitespace-nowrap">Chat History</span>
                </span>
                <span className="flex items-center gap-1.5 text-xs text-zinc-500 tabular-nums dark:text-[#8FB5A6]">
                  {conversations.length > 0 && <span>{conversations.length}</span>}
                  {historyExpanded ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </span>
              </button>

              {historyExpanded && (
                <div className="mt-2 rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-2 dark:border-[#00C878]/14 dark:bg-[#0A1310]">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400 dark:text-[#739C8C]" />
                    <input
                      ref={searchInputRef}
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search chats..."
                      aria-label="Search chat history"
                      className="h-9 w-full rounded-xl border border-zinc-200 bg-white pl-8.5 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#00C878] focus:outline-none dark:border-[#00C878]/16 dark:bg-[#050A08] dark:text-[#F2F7F5] dark:placeholder:text-[#5F8677]"
                    />
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-zinc-200/70 p-0.5 dark:bg-[#050A08]">
                    <button
                      type="button"
                      onClick={() => setTab('all')}
                      className={`min-h-[30px] rounded-[10px] text-xs font-medium transition-colors ${
                        tab === 'all'
                          ? 'bg-white text-zinc-900 shadow-2xs dark:bg-[#12261E] dark:text-[#F2F7F5]'
                          : 'text-zinc-600 hover:text-zinc-900 dark:text-[#84AA9B] dark:hover:text-[#F2F7F5]'
                      }`}
                    >
                      Recent
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('saved')}
                      className={`min-h-[30px] rounded-[10px] text-xs font-medium transition-colors ${
                        tab === 'saved'
                          ? 'bg-white text-zinc-900 shadow-2xs dark:bg-[#12261E] dark:text-[#F2F7F5]'
                          : 'text-zinc-600 hover:text-zinc-900 dark:text-[#84AA9B] dark:hover:text-[#F2F7F5]'
                      }`}
                    >
                      Saved
                    </button>
                  </div>

                  <div className="mt-2 max-h-60 overflow-y-auto">
                    {filtered.length === 0 ? (
                      <div className="px-2 py-5 text-center text-xs leading-relaxed text-zinc-500 dark:text-[#739C8C]">
                        {tab === 'saved'
                          ? 'No saved chats yet.'
                          : search.trim()
                            ? 'No matching conversations.'
                            : 'Your past chats will appear here.'}
                      </div>
                    ) : (
                      <ul className="space-y-0.5" aria-label="Saved conversation history">
                        {filtered.map((conv) => {
                          const isActive = activeView === 'chat' && conv.id === activeConversationId;
                          const isRenaming = renamingId === conv.id;

                          return (
                            <li key={conv.id}>
                              {isRenaming ? (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    commitRename(conv.id);
                                  }}
                                  className="flex items-center gap-1 rounded-xl border border-[#00C878]/60 bg-white p-1 dark:bg-[#050A08]"
                                >
                                  <input
                                    type="text"
                                    autoFocus
                                    value={renameDraft}
                                    onChange={(e) => setRenameDraft(e.target.value)}
                                    onBlur={() => commitRename(conv.id)}
                                    className="min-w-0 flex-1 rounded-lg bg-transparent px-2 text-xs text-zinc-900 focus:outline-none dark:text-[#F2F7F5]"
                                  />
                                  <button
                                    type="submit"
                                    aria-label="Confirm rename"
                                    className="rounded-lg p-1.5 text-[#008F57] hover:bg-emerald-50 dark:text-[#00C878] dark:hover:bg-[#10241C]"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </button>
                                </form>
                              ) : (
                                <div
                                  className={`group flex min-h-[40px] items-center justify-between gap-1 rounded-xl px-2 py-1 transition-colors ${
                                    isActive
                                      ? 'bg-emerald-100/75 text-zinc-950 dark:bg-[#12261E] dark:text-[#F2F7F5]'
                                      : 'text-zinc-700 hover:bg-white dark:text-[#B5D2C7] dark:hover:bg-[#10201A] dark:hover:text-[#F2F7F5]'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSelectConversation(conv.id);
                                      onClose();
                                    }}
                                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                                  >
                                    <MessageSquare
                                      className={`h-3.5 w-3.5 shrink-0 ${
                                        isActive
                                          ? 'text-[#008F57] dark:text-[#00C878]'
                                          : 'text-zinc-400 dark:text-[#668E7F]'
                                      }`}
                                    />
                                    <span className="truncate text-[12.5px] font-medium">
                                      {conv.title}
                                    </span>
                                  </button>

                                  <div className="flex shrink-0 items-center gap-0.5">
                                    <button
                                      type="button"
                                      onClick={() => onToggleSaveConversation(conv.id)}
                                      aria-label={conv.saved ? 'Remove bookmark' : 'Save chat'}
                                      title={conv.saved ? 'Saved' : 'Save chat'}
                                      className={`rounded-lg p-1.5 hover:bg-emerald-50 dark:hover:bg-[#173328] ${
                                        conv.saved
                                          ? 'text-[#008F57] dark:text-[#00C878]'
                                          : 'text-zinc-400 dark:text-[#739C8C]'
                                      }`}
                                    >
                                      <Bookmark
                                        className="h-3.5 w-3.5"
                                        fill={conv.saved ? 'currentColor' : 'none'}
                                      />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => startRename(conv)}
                                      aria-label={`Rename ${conv.title}`}
                                      title="Rename"
                                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-emerald-50 hover:text-zinc-700 dark:text-[#739C8C] dark:hover:bg-[#173328] dark:hover:text-white"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDeleteConversation(conv.id)}
                                      aria-label={`Delete ${conv.title}`}
                                      title="Delete"
                                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:text-[#739C8C] dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="my-2 border-t border-zinc-200/80 dark:border-[#00C878]/12" />

            {/* 6. Settings */}
            <button
              type="button"
              onClick={() => {
                onOpenSettings();
                onClose();
              }}
              className={menuItemClass}
            >
              <Settings className="h-[18px] w-[18px] shrink-0 text-zinc-500 dark:text-[#8FB5A6]" />
              <span className="whitespace-nowrap">Settings</span>
            </button>

            {/* 7. About */}
            <button
              type="button"
              onClick={() => {
                onOpenInfo('about');
                onClose();
              }}
              className={menuItemClass}
            >
              <Info className="h-[18px] w-[18px] shrink-0 text-zinc-500 dark:text-[#8FB5A6]" />
              <span className="whitespace-nowrap">About</span>
            </button>

            {/* 8. Help & Support */}
            <button
              type="button"
              onClick={() => {
                onOpenInfo('help');
                onClose();
              }}
              className={menuItemClass}
            >
              <HelpCircle className="h-[18px] w-[18px] shrink-0 text-zinc-500 dark:text-[#8FB5A6]" />
              <span className="whitespace-nowrap">Help &amp; Support</span>
            </button>

            {/* 9. Privacy Policy */}
            <button
              type="button"
              onClick={() => {
                onOpenInfo('privacy');
                onClose();
              }}
              className={menuItemClass}
            >
              <ShieldCheck className="h-[18px] w-[18px] shrink-0 text-zinc-500 dark:text-[#8FB5A6]" />
              <span className="whitespace-nowrap">Privacy Policy</span>
            </button>

            {/* 10. App Info */}
            <button
              type="button"
              onClick={() => {
                onOpenInfo('app-info');
                onClose();
              }}
              className={menuItemClass}
            >
              <Smartphone className="h-[18px] w-[18px] shrink-0 text-zinc-500 dark:text-[#8FB5A6]" />
              <span className="whitespace-nowrap">App Info</span>
            </button>
          </nav>
        </div>

        {/* Footer: 11. Dark Mode Toggle, Account (if signed in/out), 12. Close Menu */}
        <div className="shrink-0 space-y-1.5 border-t border-zinc-200/80 p-3 dark:border-[#00C878]/14">
          {/* 11. Dark Mode Toggle */}
          <button
            type="button"
            role="switch"
            aria-checked={theme === 'dark'}
            onClick={onToggleTheme}
            className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-3 text-[14px] font-medium text-zinc-700 transition-colors hover:bg-emerald-50 dark:text-[#D5EAE2] dark:hover:bg-[#10201A]"
          >
            <span className="flex items-center gap-3">
              {theme === 'dark' ? (
                <Moon className="h-[18px] w-[18px] text-[#00C878]" />
              ) : (
                <Sun className="h-[18px] w-[18px] text-[#008F57]" />
              )}
              <span className="whitespace-nowrap">Dark Mode</span>
            </span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                theme === 'dark' ? 'bg-[#00C878]' : 'bg-zinc-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                  theme === 'dark' ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </span>
          </button>

          {user ? (
            <button
              type="button"
              onClick={() => {
                onOpenSettings();
                onClose();
              }}
              className="flex min-h-[46px] w-full items-center gap-2.5 rounded-xl px-3 text-left transition-colors hover:bg-zinc-100 dark:hover:bg-[#10201A]"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#008F57] text-xs font-semibold text-white dark:bg-[#00C878] dark:text-[#021009]">
                {user.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-zinc-900 dark:text-[#F2F7F5]">
                  {user.name}
                </div>
                <div className="truncate text-[11px] text-zinc-500 dark:text-[#8FB5A6]">
                  {user.email}
                </div>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onOpenAuth();
                onClose();
              }}
              className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left text-[13px] font-medium text-zinc-700 transition-colors hover:bg-emerald-50 hover:text-[#008F57] dark:text-[#C8DFD6] dark:hover:bg-[#10201A] dark:hover:text-[#00C878]"
            >
              <User className="h-[18px] w-[18px] shrink-0 text-[#008F57] dark:text-[#00C878]" />
              <span className="truncate">Sign In / Create Account</span>
            </button>
          )}

          {/* 12. Close Menu */}
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-[#00C878]/18 dark:text-[#C8DFD6] dark:hover:bg-[#10201A] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
            <span className="whitespace-nowrap">Close Menu</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
