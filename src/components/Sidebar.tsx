import {
  Bookmark,
  Check,
  Compass,
  History,
  MessageSquare,
  Moon,
  Pencil,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { Conversation, UserProfile } from '../types/ai';
import { EmbrixLogo, GeminiMark } from './Logo';

export type WorkspaceView = 'chat' | 'explore';

interface SidebarProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  activeView: WorkspaceView;
  mobileOpen: boolean;
  desktopOpen: boolean;
  theme: 'dark' | 'light';
  user: UserProfile | null;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onOpenExplore: () => void;
  onOpenHistoryFocus: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onToggleSaveConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onOpenAuth: () => void;
}

export function Sidebar({
  conversations,
  activeConversationId,
  activeView,
  mobileOpen,
  desktopOpen,
  theme,
  user,
  onCloseMobile,
  onNewChat,
  onOpenExplore,
  onOpenHistoryFocus,
  onSelectConversation,
  onRenameConversation,
  onToggleSaveConversation,
  onDeleteConversation,
  onToggleTheme,
  onOpenSettings,
  onOpenAuth,
}: SidebarProps) {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'all' | 'saved'>('all');
  const [historyOpen, setHistoryOpen] = useState(true);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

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

  const handleHistoryClick = () => {
    setHistoryOpen(true);
    onOpenHistoryFocus();
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);
  };

  const sidebarBody = (
    <div className="flex h-full w-[280px] flex-col border-r border-slate-200 bg-[#F4F6FA] text-slate-900 dark:border-slate-800/80 dark:bg-[#0A101E] dark:text-slate-100">
      {/* Brand Header */}
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-xl"
        >
          <EmbrixLogo size={28} />
          <span className="font-display text-[15px] font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            Embrix AI
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white md:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary Action & Navigation */}
      <div className="shrink-0 space-y-1.5 px-3 pt-1 pb-2.5">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-500 active:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F4F6FA] dark:focus-visible:ring-offset-[#0A101E]"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span className="whitespace-nowrap">New Chat</span>
        </button>

        <nav className="space-y-0.5 pt-1" aria-label="Workspace navigation">
          <button
            type="button"
            onClick={handleHistoryClick}
            className={`flex min-h-[40px] w-full items-center justify-between gap-2.5 rounded-xl px-3 text-sm font-medium transition-colors ${
              activeView === 'chat' && historyOpen
                ? 'bg-slate-200/80 text-slate-950 dark:bg-blue-500/12 dark:text-blue-300'
                : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <History className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">History</span>
            </span>
            {conversations.length > 0 && (
              <span className="text-xs font-normal text-slate-400 dark:text-slate-500 tabular-nums">
                {conversations.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenExplore();
              onCloseMobile();
            }}
            className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium transition-colors ${
              activeView === 'explore'
                ? 'bg-slate-200/80 text-slate-950 dark:bg-blue-500/12 dark:text-blue-300'
                : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
            }`}
          >
            <Compass className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">Explore</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              onCloseMobile();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
          >
            <Settings className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">Settings</span>
          </button>
        </nav>
      </div>

      {/* History Search & Filter */}
      {historyOpen && (
        <>
          <div className="shrink-0 border-t border-slate-200/80 px-3 pt-3 pb-2 dark:border-slate-800/70">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                ref={searchInputRef}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search chats..."
                aria-label="Search conversations"
                className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-8.5 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-[#0F172A] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500"
              />
            </div>

            <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-0.5 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setTab('all')}
                className={`min-h-[30px] rounded-[10px] text-xs font-medium transition-colors ${
                  tab === 'all'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-[#162036] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Recent
              </button>
              <button
                type="button"
                onClick={() => setTab('saved')}
                className={`min-h-[30px] rounded-[10px] text-xs font-medium transition-colors ${
                  tab === 'saved'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-[#162036] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Saved
              </button>
            </div>
          </div>

          {/* Conversation List */}
          <div className="flex-1 overflow-y-auto px-2.5 pb-3">
            {filtered.length === 0 ? (
              <div className="px-3 py-8 text-center text-xs leading-relaxed text-slate-500 dark:text-slate-500">
                {tab === 'saved'
                  ? 'No saved chats yet. Bookmark a conversation to keep it here.'
                  : search.trim()
                    ? 'No matching conversations.'
                    : 'Your conversations will appear here.'}
              </div>
            ) : (
              <ul className="space-y-0.5" aria-label="Conversation history">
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
                          className="flex items-center gap-1 rounded-xl border border-blue-500 bg-white p-1 dark:bg-[#0F172A]"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => commitRename(conv.id)}
                            className="min-w-0 flex-1 rounded-lg bg-transparent px-2 text-xs text-slate-900 focus:outline-none dark:text-slate-100"
                          />
                          <button
                            type="submit"
                            aria-label="Confirm rename"
                            className="rounded-lg p-1.5 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-500/15"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      ) : (
                        <div
                          className={`group flex min-h-[42px] items-center justify-between gap-1 rounded-xl px-2.5 py-1 transition-colors ${
                            isActive
                              ? 'bg-slate-200/90 text-slate-950 dark:bg-[#131F36] dark:text-white'
                              : 'text-slate-700 hover:bg-slate-200/50 dark:text-slate-300 dark:hover:bg-slate-800/55 dark:hover:text-white'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectConversation(conv.id);
                              onCloseMobile();
                            }}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            <MessageSquare
                              className={`h-3.5 w-3.5 shrink-0 ${
                                isActive
                                  ? 'text-blue-600 dark:text-blue-400'
                                  : 'text-slate-400 dark:text-slate-500'
                              }`}
                            />
                            <span className="truncate text-[13px] font-medium">{conv.title}</span>
                          </button>

                          <div
                            className={`flex shrink-0 items-center gap-0.5 ${
                              isActive
                                ? 'opacity-100'
                                : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100'
                            } transition-opacity`}
                          >
                            <button
                              type="button"
                              onClick={() => onToggleSaveConversation(conv.id)}
                              aria-label={conv.saved ? 'Remove from saved chats' : 'Save chat'}
                              title={conv.saved ? 'Saved' : 'Save chat'}
                              className={`rounded-lg p-1.5 hover:bg-white dark:hover:bg-slate-700/70 ${
                                conv.saved
                                  ? 'text-blue-600 dark:text-blue-400'
                                  : 'text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200'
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
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-700/70 dark:hover:text-slate-200"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteConversation(conv.id)}
                              aria-label={`Delete ${conv.title}`}
                              title="Delete"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-red-600 dark:text-slate-500 dark:hover:bg-slate-700/70 dark:hover:text-red-400"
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
        </>
      )}

      {/* Footer: Dark Mode Toggle, Google Gemini Branding, Account */}
      <div className="shrink-0 space-y-2 border-t border-slate-200/80 p-3 dark:border-slate-800/80">
        {/* Dark Mode Toggle */}
        <button
          type="button"
          role="switch"
          aria-checked={theme === 'dark'}
          onClick={onToggleTheme}
          className="flex min-h-[42px] w-full items-center justify-between rounded-xl px-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/60"
        >
          <span className="flex items-center gap-2.5">
            {theme === 'dark' ? (
              <Moon className="h-4 w-4 text-blue-400" />
            ) : (
              <Sun className="h-4 w-4 text-blue-600" />
            )}
            <span>Dark Mode</span>
          </span>
          <span
            aria-hidden="true"
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
              theme === 'dark' ? 'bg-blue-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                theme === 'dark' ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </span>
        </button>

        {/* Account / Profile */}
        {user ? (
          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              onCloseMobile();
            }}
            className="flex min-h-[46px] w-full items-center gap-2.5 rounded-xl px-2.5 text-left transition-colors hover:bg-slate-200/60 dark:hover:bg-slate-800/60"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                {user.name}
              </div>
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {user.email}
              </div>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onOpenAuth();
              onCloseMobile();
            }}
            className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 text-left text-xs font-semibold text-slate-800 transition-colors hover:border-blue-400 hover:text-blue-600 dark:border-slate-800 dark:bg-[#0F172A] dark:text-slate-200 dark:hover:border-blue-500/60 dark:hover:text-blue-400"
          >
            <User className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span className="truncate">Sign In / Create Account</span>
          </button>
        )}

        {/* Google Gemini Branding */}
        <div className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
          <GeminiMark size={13} />
          <span>Powered by</span>
          <span className="font-semibold text-slate-700 dark:text-slate-200">Google Gemini</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      {desktopOpen && (
        <aside className="hidden h-full shrink-0 md:block" aria-label="Chat Sidebar">
          {sidebarBody}
        </aside>
      )}

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            className="relative z-10 h-full overflow-hidden rounded-r-2xl shadow-2xl"
            aria-label="Mobile Chat Sidebar"
          >
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
