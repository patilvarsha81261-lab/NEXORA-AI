import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  MessageSquare,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type { ActiveView, Conversation } from '../types/api';
import { formatRelativeDate } from '../lib/format';
import { NexoraLogo } from './NexoraLogo';

interface SidebarProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  activeView: ActiveView;
  searchQuery: string;
  isLoading: boolean;
  isOpenMobile: boolean;
  isCollapsedDesktop: boolean;
  onCloseMobile: () => void;
  onToggleCollapseDesktop: () => void;
  onNewChat: () => void;
  onSelectConversation: (conversationId: string) => void;
  onSearchChange: (value: string) => void;
  onRenameConversation: (conversationId: string, title: string) => Promise<void>;
  onRequestDeleteConversation: (conversation: Conversation) => void;
  onChangeView: (view: ActiveView) => void;
}

export function Sidebar({
  conversations,
  activeConversationId,
  activeView,
  searchQuery,
  isLoading,
  isOpenMobile,
  isCollapsedDesktop,
  onCloseMobile,
  onToggleCollapseDesktop,
  onNewChat,
  onSelectConversation,
  onSearchChange,
  onRenameConversation,
  onRequestDeleteConversation,
  onChangeView,
}: SidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [renameSaving, setRenameSaving] = useState(false);
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [editingId]);

  const startRename = (conversation: Conversation) => {
    setEditingId(conversation.id);
    setEditingValue(conversation.title);
  };

  const cancelRename = () => {
    setEditingId(null);
    setEditingValue('');
  };

  const commitRename = async () => {
    if (!editingId || renameSaving) {
      return;
    }
    const trimmed = editingValue.trim();
    const original = conversations.find((c) => c.id === editingId)?.title;
    if (!trimmed || trimmed === original) {
      cancelRename();
      return;
    }
    setRenameSaving(true);
    try {
      await onRenameConversation(editingId, trimmed);
      cancelRename();
    } finally {
      setRenameSaving(false);
    }
  };

  const sidebarContent = (
    <aside
      aria-label="Workspace navigation"
      className="flex h-full w-[272px] flex-col bg-[#12151C] border-r border-[#F0EEE9]/8 select-none"
    >
      {/* Brand header */}
      <div className="flex items-center justify-between gap-2 px-4 pt-5 pb-4">
        <button
          type="button"
          onClick={() => {
            onChangeView('chat');
            onCloseMobile();
          }}
          className="flex items-center text-left focus-visible:outline-2 focus-visible:outline-[#E5CDA4] rounded-md cursor-pointer"
        >
          <NexoraLogo size="sm" />
        </button>

        <button
          type="button"
          onClick={isOpenMobile ? onCloseMobile : onToggleCollapseDesktop}
          aria-label={isOpenMobile ? 'Close sidebar' : 'Collapse sidebar'}
          title={isOpenMobile ? 'Close sidebar' : 'Collapse sidebar'}
          className="rounded-md p-2 text-[#A6B5C5] hover:bg-[#1E232D] hover:text-[#F0EEE9] transition-colors cursor-pointer"
        >
          {isOpenMobile ? <X className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      {/* New Chat button */}
      <div className="px-4 pb-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#E5CDA4] px-4 py-2.5 text-sm font-semibold text-[#12151C] hover:bg-[#efd9b2] active:scale-[0.99] transition-all cursor-pointer whitespace-nowrap"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span>New Chat</span>
        </button>
      </div>

      {/* Search input */}
      <div className="px-4 pb-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A6B5C5]/75"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search conversations"
            aria-label="Search conversations"
            className="w-full rounded-lg border border-[#F0EEE9]/10 bg-[#171A23] py-2 pl-9 pr-8 text-[13px] text-[#F0EEE9] placeholder:text-[#A6B5C5]/60 focus:border-[#C6A66B]/60 focus:outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[#A6B5C5] hover:text-[#F0EEE9] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Section label */}
      <div className="px-4 pt-1 pb-2 flex items-center justify-between">
        <span className="text-[12px] font-medium text-[#A6B5C5]/80">
          {searchQuery.trim() ? 'Matching threads' : 'History'}
        </span>
        {!isLoading && (
          <span className="text-[12px] font-mono tabular-nums text-[#A6B5C5]/55">
            {conversations.length}
          </span>
        )}
      </div>

      {/* Conversation list */}
      <nav aria-label="Conversation history" className="flex-1 overflow-y-auto px-2.5 pb-4">
        {isLoading ? (
          <div className="space-y-1.5 px-1.5 pt-1">
            {[0, 1, 2, 3].map((row) => (
              <div
                key={row}
                className="h-12 rounded-lg bg-[#171A23]/80 border border-[#F0EEE9]/5 animate-pulse"
              />
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <MessageSquare className="mx-auto h-5 w-5 text-[#A6B5C5]/40" aria-hidden="true" />
            <p className="mt-2.5 text-[13px] text-[#A6B5C5]">
              {searchQuery.trim() ? 'No matching conversations.' : 'No saved conversations yet.'}
            </p>
            <p className="mt-1 text-xs text-[#A6B5C5]/65">
              {searchQuery.trim()
                ? 'Try a different keyword.'
                : 'Start a new chat to begin working with Gemini.'}
            </p>
          </div>
        ) : (
          <ul className="space-y-1">
            {conversations.map((conversation) => {
              const isActive =
                activeView === 'chat' && activeConversationId === conversation.id;
              const isEditing = editingId === conversation.id;

              return (
                <li key={conversation.id} className="group relative">
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void commitRename();
                      }}
                      className="flex items-center gap-1.5 rounded-lg border border-[#C6A66B]/60 bg-[#252B36] px-2.5 py-2"
                    >
                      <input
                        ref={renameInputRef}
                        type="text"
                        value={editingValue}
                        maxLength={120}
                        disabled={renameSaving}
                        onChange={(e) => setEditingValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            cancelRename();
                          }
                        }}
                        aria-label="Rename conversation"
                        className="min-w-0 flex-1 bg-transparent text-[13px] text-[#F0EEE9] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={renameSaving}
                        aria-label="Save title"
                        className="rounded p-1 text-[#E5CDA4] hover:bg-[#171A23] transition-colors cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={cancelRename}
                        aria-label="Cancel rename"
                        className="rounded p-1 text-[#A6B5C5] hover:bg-[#171A23] hover:text-[#F0EEE9] transition-colors cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <div
                      className={`flex items-center gap-1 rounded-lg transition-colors ${
                        isActive
                          ? 'bg-[#252B36] text-[#F0EEE9]'
                          : 'text-[#A6B5C5] hover:bg-[#1A1F29] hover:text-[#F0EEE9]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectConversation(conversation.id);
                          onCloseMobile();
                        }}
                        className="min-w-0 flex-1 px-3 py-2.5 text-left cursor-pointer rounded-lg"
                      >
                        <div className="truncate text-[13px] font-medium leading-snug">
                          {conversation.title}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-[#A6B5C5]/65 font-mono tabular-nums">
                          <span>{formatRelativeDate(conversation.updatedAt)}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {conversation.messageCount}{' '}
                            {conversation.messageCount === 1 ? 'msg' : 'msgs'}
                          </span>
                        </div>
                      </button>

                      <div
                        className={`flex items-center gap-0.5 pr-1.5 transition-opacity ${
                          isActive
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            startRename(conversation);
                          }}
                          aria-label={`Rename ${conversation.title}`}
                          title="Rename"
                          className="rounded-md p-1.5 text-[#A6B5C5] hover:bg-[#12151C] hover:text-[#E5CDA4] transition-colors cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRequestDeleteConversation(conversation);
                          }}
                          aria-label={`Delete ${conversation.title}`}
                          title="Delete"
                          className="rounded-md p-1.5 text-[#A6B5C5] hover:bg-[#12151C] hover:text-[#E06C75] transition-colors cursor-pointer"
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
      </nav>

      {/* Bottom workspace navigation */}
      <div className="border-t border-[#F0EEE9]/8 p-3 space-y-1">
        <button
          type="button"
          onClick={() => {
            onChangeView('usage');
            onCloseMobile();
          }}
          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
            activeView === 'usage'
              ? 'bg-[#252B36] text-[#E5CDA4]'
              : 'text-[#A6B5C5] hover:bg-[#1A1F29] hover:text-[#F0EEE9]'
          }`}
        >
          <BarChart3 className="h-4 w-4 shrink-0" />
          <span>Usage</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onChangeView('settings');
            onCloseMobile();
          }}
          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
            activeView === 'settings'
              ? 'bg-[#252B36] text-[#E5CDA4]'
              : 'text-[#A6B5C5] hover:bg-[#1A1F29] hover:text-[#F0EEE9]'
          }`}
        >
          <Settings className="h-4 w-4 shrink-0" />
          <span>Settings</span>
        </button>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <div
        className={`hidden lg:flex shrink-0 transition-[width,opacity] duration-200 ease-out overflow-hidden ${
          isCollapsedDesktop ? 'w-0 opacity-0 pointer-events-none' : 'w-[272px] opacity-100'
        }`}
      >
        {sidebarContent}
      </div>

      {/* Mobile slide-over drawer */}
      {isOpenMobile && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 flex h-full animate-nexora-fade">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
