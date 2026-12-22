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
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Conversation, UserProfile } from '../types/ai';
import { GeminiMark, PakMindLogo } from './Logo';

export type WorkspaceView = 'chat' | 'explore';

interface SidebarProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  activeView: WorkspaceView;
  mobileOpen: boolean;
  desktopOpen: boolean;
  historyFocusCount?: number;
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
  historyFocusCount = 0,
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

  useEffect(() => {
    if (historyFocusCount > 0) {
      setHistoryOpen(true);
      const timer = window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [historyFocusCount]);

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
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);
  };

  const sidebarBody = (
    <div className="flex h-full w-[280px] flex-col border-r border-emerald-600/20 bg-emerald-50/25 text-zinc-900 dark:border-[#00C982]/20 dark:bg-[#040C09] dark:text-[#ECFDF5]">
      {/* Brand Header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-emerald-600/15 px-4 dark:border-[#00C982]/15">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C982]"
        >
          <PakMindLogo size={28} />
          <span className="font-display text-[15px] font-semibold tracking-tight whitespace-nowrap text-zinc-900 dark:text-[#ECFDF5]">
            PakMind<span className="text-[#15803D] dark:text-[#00C982]">.Ai</span>
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-emerald-50 hover:text-zinc-900 dark:text-[#86B8A5] dark:hover:bg-[#0D231A] dark:hover:text-white md:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary Action & Navigation */}
      <div className="shrink-0 space-y-1.5 px-3 pt-3 pb-2.5">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#00C982] to-[#15803D] px-4 text-sm font-semibold text-[#020806] shadow-[0_0_22px_-8px_rgba(0,201,130,0.6)] transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C982] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#040C09]"
        >
          <Plus className="h-4 w-4 shrink-0 stroke-[2.5]" />
          <span className="whitespace-nowrap">New Chat</span>
        </button>

        <nav className="space-y-0.5 pt-1" aria-label="Workspace navigation">
          <button
            type="button"
            onClick={handleHistoryClick}
            className={`flex min-h-[40px] w-full items-center justify-between gap-2.5 rounded-xl px-3 text-sm font-medium transition-colors ${
              activeView === 'chat' && historyOpen
                ? 'bg-emerald-100/70 text-[#15803D] dark:bg-[#0B2219] dark:text-[#00C982]'
                : 'text-zinc-600 hover:bg-emerald-50 hover:text-zinc-900 dark:text-[#8FBFAF] dark:hover:bg-[#081A13] dark:hover:text-[#ECFDF5]'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <History className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">History</span>
            </span>
            {conversations.length > 0 && (
              <span className="text-xs font-normal text-zinc-500 tabular-nums dark:text-[#6EA38F]">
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
                ? 'bg-emerald-100/70 text-[#15803D] dark:bg-[#0B2219] dark:text-[#00C982]'
                : 'text-zinc-600 hover:bg-emerald-50 hover:text-zinc-900 dark:text-[#8FBFAF] dark:hover:bg-[#081A13] dark:hover:text-[#ECFDF5]'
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
            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-zinc-600 transition-colors hover:bg-emerald-50 hover:text-zinc-900 dark:text-[#8FBFAF] dark:hover:bg-[#081A13] dark:hover:text-[#ECFDF5]"
          >
            <Settings className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">Settings</span>
          </button>
        </nav>
      </div>

      {/* History Search & Filter */}
      {historyOpen && (
        <>
          <div className="shrink-0 border-t border-emerald-600/15 px-3 pt-3 pb-2 dark:border-[#00C982]/15">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400 dark:text-[#669B86]" />
              <input
                ref={searchInputRef}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search chats..."
                aria-label="Search conversations"
                className="h-9 w-full rounded-xl border border-emerald-600/20 bg-white pl-8.5 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#00C982] focus:outline-none dark:border-[#00C982]/20 dark:bg-[#07150F] dark:text-[#ECFDF5] dark:placeholder:text-[#5B8E7B] dark:focus:border-[#00C982]/60"
              />
            </div>

            <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-emerald-100/60 p-0.5 dark:bg-[#07150F]">
              <button
                type="button"
                onClick={() => setTab('all')}
                className={`min-h-[30px] rounded-[10px] text-xs font-medium transition-colors ${
                  tab === 'all'
                    ? 'bg-white text-zinc-900 shadow-2xs dark:bg-[#0E291E] dark:text-[#ECFDF5]'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-[#7BB09B] dark:hover:text-[#D5F5E9]'
                }`}
              >
                Recent
              </button>
              <button
                type="button"
                onClick={() => setTab('saved')}
                className={`min-h-[30px] rounded-[10px] text-xs font-medium transition-colors ${
                  tab === 'saved'
                    ? 'bg-white text-zinc-900 shadow-2xs dark:bg-[#0E291E] dark:text-[#ECFDF5]'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-[#7BB09B] dark:hover:text-[#D5F5E9]'
                }`}
              >
                Saved
              </button>
            </div>
          </div>

          {/* Conversation List */}
          <div className="flex-1 overflow-y-auto px-2.5 pb-3">
            {filtered.length === 0 ? (
              <div className="px-3 py-8 text-center text-xs leading-relaxed text-zinc-500 dark:text-[#669B86]">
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
                          className="flex items-center gap-1 rounded-xl border border-[#00C982]/60 bg-white p-1 dark:bg-[#091D15]"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => commitRename(conv.id)}
                            className="min-w-0 flex-1 rounded-lg bg-transparent px-2 text-xs text-zinc-900 focus:outline-none dark:text-[#ECFDF5]"
                          />
                          <button
                            type="submit"
                            aria-label="Confirm rename"
                            className="rounded-lg p-1.5 text-[#15803D] hover:bg-emerald-50 dark:text-[#00C982] dark:hover:bg-[#103023]"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      ) : (
                        <div
                          className={`group flex min-h-[42px] items-center justify-between gap-1 rounded-xl px-2.5 py-1 transition-colors ${
                            isActive
                              ? 'bg-emerald-100/75 text-zinc-950 dark:bg-[#0C241B] dark:text-[#ECFDF5]'
                              : 'text-zinc-700 hover:bg-emerald-50 dark:text-[#9FCAB9] dark:hover:bg-[#081A13] dark:hover:text-[#ECFDF5]'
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
                                  ? 'text-[#15803D] dark:text-[#00C982]'
                                  : 'text-zinc-400 dark:text-[#5B8E7B]'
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
                              className={`rounded-lg p-1.5 hover:bg-white dark:hover:bg-[#123628] ${
                                conv.saved
                                  ? 'text-[#15803D] dark:text-[#00C982]'
                                  : 'text-zinc-400 hover:text-zinc-700 dark:text-[#6B9F8B] dark:hover:text-[#ECFDF5]'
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
                              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white hover:text-zinc-700 dark:text-[#6B9F8B] dark:hover:bg-[#123628] dark:hover:text-[#ECFDF5]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteConversation(conv.id)}
                              aria-label={`Delete ${conv.title}`}
                              title="Delete"
                              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white hover:text-red-600 dark:text-[#6B9F8B] dark:hover:bg-[#123628] dark:hover:text-red-400"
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

      {/* Footer: Black/White Theme Switch, Account, Google Gemini */}
      <div className="shrink-0 space-y-2 border-t border-emerald-600/15 p-3 dark:border-[#00C982]/15">
        <button
          type="button"
          role="switch"
          aria-checked={theme === 'dark'}
          onClick={onToggleTheme}
          className="flex min-h-[42px] w-full items-center justify-between rounded-xl px-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-emerald-50 dark:text-[#BCE7D6] dark:hover:bg-[#081A13]"
        >
          <span className="flex items-center gap-2.5">
            {theme === 'dark' ? (
              <Moon className="h-4 w-4 text-[#00C982]" />
            ) : (
              <Sun className="h-4 w-4 text-[#15803D]" />
            )}
            <span>{theme === 'dark' ? 'Black Theme' : 'White Theme'}</span>
          </span>
          <span
            aria-hidden="true"
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
              theme === 'dark' ? 'bg-[#00C982]' : 'bg-zinc-300'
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
              onCloseMobile();
            }}
            className="flex min-h-[46px] w-full items-center gap-2.5 rounded-xl px-2.5 text-left transition-colors hover:bg-emerald-50 dark:hover:bg-[#081A13]"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#15803D] text-xs font-semibold text-white dark:bg-[#00C982] dark:text-[#020806]">
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-zinc-900 dark:text-[#ECFDF5]">
                {user.name}
              </div>
              <div className="truncate text-[11px] text-zinc-500 dark:text-[#78AA98]">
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
            className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl border border-emerald-600/20 bg-white px-3 text-left text-xs font-semibold text-zinc-800 transition-colors hover:border-[#00C982] hover:text-[#15803D] dark:border-[#00C982]/25 dark:bg-[#06150F] dark:text-[#C5EFE0] dark:hover:border-[#00C982]/60 dark:hover:text-[#00C982]"
          >
            <User className="h-4 w-4 text-[#15803D] dark:text-[#00C982]" />
            <span className="truncate">Sign In / Create Account</span>
          </button>
        )}

        <div className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-zinc-500 dark:text-[#6FA18E]">
          <GeminiMark size={13} />
          <span>Powered by</span>
          <span className="font-semibold text-zinc-700 dark:text-[#C5EFE0]">Google Gemini</span>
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
            className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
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
