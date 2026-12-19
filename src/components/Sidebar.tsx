import {
  Bookmark,
  Check,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Conversation, UserProfile } from '../types/ai';
import { EmbrixLogo } from './Logo';

interface SidebarProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  mobileOpen: boolean;
  desktopOpen: boolean;
  user: UserProfile | null;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onToggleSaveConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onOpenSettings: () => void;
  onOpenAuth: () => void;
}

export function Sidebar({
  conversations,
  activeConversationId,
  mobileOpen,
  desktopOpen,
  user,
  onCloseMobile,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onToggleSaveConversation,
  onDeleteConversation,
  onOpenSettings,
  onOpenAuth,
}: SidebarProps) {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'all' | 'saved'>('all');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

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

  const sidebarBody = (
    <div className="flex h-full w-[292px] flex-col border-r border-slate-200 bg-[#F7F7F8]">
      {/* Brand + Close on Mobile */}
      <div className="flex h-14 shrink-0 items-center justify-between px-3.5 md:hidden">
        <div className="flex items-center gap-2">
          <EmbrixLogo size={24} />
          <span className="font-display text-sm font-bold text-slate-900">Embrix AI</span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="inline-flex h-11 w-11 items-center justify-center rounded-full text-slate-600 hover:bg-slate-200/70"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* New Chat Button */}
      <div className="shrink-0 p-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex min-h-[44px] w-full items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 shadow-2xs transition-colors hover:border-blue-300 hover:bg-blue-50/40"
        >
          <Plus className="h-4 w-4 text-blue-600" />
          <span>New Chat</span>
        </button>

        {/* Search */}
        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations..."
            aria-label="Search conversations"
            className="h-10 w-full rounded-2xl border border-slate-200 bg-white pl-9 pr-3.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
        </div>

        {/* Recent / Saved Tabs */}
        <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-2xl bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => setTab('all')}
            className={`min-h-[34px] rounded-xl text-xs font-medium transition-colors ${
              tab === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Recent
          </button>
          <button
            type="button"
            onClick={() => setTab('saved')}
            className={`min-h-[34px] rounded-xl text-xs font-medium transition-colors ${
              tab === 'saved' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Saved
          </button>
        </div>
      </div>

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-3">
        {filtered.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-slate-500">
            {tab === 'saved'
              ? 'No saved chats yet. Bookmark a chat to keep it here.'
              : search.trim()
                ? 'No matching conversations.'
                : 'Your recent conversations will appear here.'}
          </div>
        ) : (
          <ul className="space-y-1" aria-label="Conversation history">
            {filtered.map((conv) => {
              const isActive = conv.id === activeConversationId;
              const isRenaming = renamingId === conv.id;

              return (
                <li key={conv.id}>
                  {isRenaming ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitRename(conv.id);
                      }}
                      className="flex items-center gap-1 rounded-2xl border border-blue-400 bg-white p-1.5"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => commitRename(conv.id)}
                        className="min-w-0 flex-1 rounded-xl px-2 text-xs text-slate-900 focus:outline-none"
                      />
                      <button
                        type="submit"
                        aria-label="Confirm rename"
                        className="rounded-full p-1.5 text-blue-600 hover:bg-blue-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <div
                      className={`group flex min-h-[44px] items-center justify-between gap-1 rounded-2xl px-3 py-1.5 transition-colors ${
                        isActive
                          ? 'bg-slate-200/80 text-slate-900'
                          : 'text-slate-700 hover:bg-slate-200/50'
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
                        <MessageSquare className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate text-[13px] font-medium">{conv.title}</span>
                      </button>

                      <div
                        className={`flex shrink-0 items-center gap-0.5 ${
                          isActive ? 'opacity-100' : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100'
                        } transition-opacity`}
                      >
                        <button
                          type="button"
                          onClick={() => onToggleSaveConversation(conv.id)}
                          aria-label={conv.saved ? 'Remove from saved chats' : 'Save chat'}
                          title={conv.saved ? 'Saved' : 'Save chat'}
                          className={`rounded-full p-1.5 hover:bg-white ${
                            conv.saved ? 'text-blue-600' : 'text-slate-400 hover:text-slate-700'
                          }`}
                        >
                          <Bookmark className="h-3.5 w-3.5" fill={conv.saved ? 'currentColor' : 'none'} />
                        </button>
                        <button
                          type="button"
                          onClick={() => startRename(conv)}
                          aria-label={`Rename ${conv.title}`}
                          title="Rename"
                          className="rounded-full p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteConversation(conv.id)}
                          aria-label={`Delete ${conv.title}`}
                          title="Delete"
                          className="rounded-full p-1.5 text-slate-400 hover:bg-white hover:text-red-600"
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

      {/* Sidebar Footer: Settings & User Profile */}
      <div className="shrink-0 border-t border-slate-200 p-2.5 space-y-1">
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="flex min-h-[44px] w-full items-center gap-2.5 rounded-2xl px-3 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-200/60"
        >
          <Settings className="h-4 w-4 text-slate-500" />
          <span>Settings</span>
        </button>

        {user ? (
          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              onCloseMobile();
            }}
            className="flex min-h-[48px] w-full items-center gap-2.5 rounded-2xl px-3 text-left transition-colors hover:bg-slate-200/60"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-slate-900">{user.name}</div>
              <div className="truncate text-[11px] text-slate-500">{user.email}</div>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onOpenAuth();
              onCloseMobile();
            }}
            className="flex min-h-[44px] w-full items-center gap-2.5 rounded-2xl px-3 text-left text-sm font-medium text-blue-600 transition-colors hover:bg-blue-50"
          >
            <User className="h-4 w-4" />
            <span>Sign In / Create Account</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      {desktopOpen && (
        <aside className="hidden md:block h-full shrink-0" aria-label="Chat Sidebar">
          {sidebarBody}
        </aside>
      )}

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full overflow-hidden rounded-r-3xl shadow-xl" aria-label="Mobile Chat Sidebar">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
