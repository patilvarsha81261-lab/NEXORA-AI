import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Menu,
  PanelLeftOpen,
  Settings,
  X,
} from 'lucide-react';
import type {
  ActiveView,
  ChatMessage,
  Conversation,
  SettingsUpdatePayload,
  SupportedModel,
  UsageSummary,
  WorkspaceSettings,
} from './types/api';
import {
  createConversation,
  deleteConversation,
  downloadConversationExport,
  fetchConversationDetail,
  fetchConversations,
  fetchHealth,
  fetchSettings,
  fetchUsage,
  renameConversation,
  saveSettings,
  stopGeneration,
  streamMessage,
} from './lib/api';
import { generateClientRequestId } from './lib/format';
import type { SuggestedPrompt } from './lib/prompts';
import { Sidebar } from './components/Sidebar';
import { WelcomeScreen } from './components/WelcomeScreen';
import { ChatMessageItem } from './components/ChatMessageItem';
import { Composer } from './components/Composer';
import { SettingsPanel } from './components/SettingsPanel';
import { UsageDashboard } from './components/UsageDashboard';
import { ConfirmDialog } from './components/ConfirmDialog';

const DEFAULT_MODEL_FALLBACK: SupportedModel = {
  id: 'gemini-helium',
  label: 'Gemini Helium',
  summary: 'Balanced intelligence and low latency.',
  maxOutputTokensLimit: 65536,
  defaultMaxOutputTokens: 8192,
  supportsTemperature: false,
  temperatureNote:
    'Temperature and top_p are deprecated on Gemini Helium and omitted from requests.',
  thinkingLevels: ['minimal', 'low', 'medium', 'high'],
  defaultThinkingLevel: 'medium',
  supportsJsonMode: true,
};

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeView, setActiveView] = useState<ActiveView>('chat');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [models, setModels] = useState<SupportedModel[]>([DEFAULT_MODEL_FALLBACK]);
  const [settings, setSettings] = useState<WorkspaceSettings | null>(null);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState(true);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [usageError, setUsageError] = useState<string | null>(null);

  const [composerValue, setComposerValue] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingConversationId, setStreamingConversationId] = useState<string | null>(null);
  const [streamingAssistantId, setStreamingAssistantId] = useState<string | null>(null);

  const [isSidebarOpenMobile, setIsSidebarOpenMobile] = useState(false);
  const [isSidebarCollapsedDesktop, setIsSidebarCollapsedDesktop] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Conversation | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeConversationIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeConversationIdRef.current = activeConversationId;
  }, [activeConversationId]);

  // Debounce search query so typing feels smooth and avoids excessive DB hits.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Close export menu when clicking outside or pressing Escape.
  useEffect(() => {
    if (!exportMenuOpen) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [exportMenuOpen]);

  // Initial bootstrap: health, settings, models.
  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const [health, settingsRes] = await Promise.all([fetchHealth(), fetchSettings()]);
        if (!active) {
          return;
        }
        setGeminiConfigured(health.geminiConfigured);
        setSettings(settingsRes.settings);
        if (settingsRes.models.length > 0) {
          setModels(settingsRes.models);
        }
      } catch (err) {
        if (!active) {
          return;
        }
        setBannerError(
          err instanceof Error
            ? err.message
            : 'Unable to connect to the NEXORA AI backend server.',
        );
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  // Load conversations whenever search query changes.
  const refreshConversations = useCallback(async (query = debouncedSearch) => {
    try {
      const list = await fetchConversations(query);
      setConversations(list);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load conversation history.');
    } finally {
      setLoadingList(false);
    }
  }, [debouncedSearch]);

  useEffect(() => {
    void refreshConversations(debouncedSearch);
  }, [debouncedSearch, refreshConversations]);

  // Auto-scroll chat feed cleanly as new messages or streamed deltas appear.
  useEffect(() => {
    if (activeView === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: isGenerating ? 'auto' : 'smooth' });
    }
  }, [messages, activeView, isGenerating]);

  const loadUsageData = useCallback(async () => {
    setLoadingUsage(true);
    setUsageError(null);
    try {
      const summary = await fetchUsage();
      setUsage(summary);
    } catch (err) {
      setUsageError(err instanceof Error ? err.message : 'Failed to load usage statistics.');
    } finally {
      setLoadingUsage(false);
    }
  }, []);

  useEffect(() => {
    if (activeView === 'usage') {
      void loadUsageData();
    }
  }, [activeView, loadUsageData]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId],
  );

  const activeModelSpec = useMemo(() => {
    if (!settings) {
      return models[0] ?? DEFAULT_MODEL_FALLBACK;
    }
    return models.find((m) => m.id === settings.model) ?? models[0] ?? DEFAULT_MODEL_FALLBACK;
  }, [models, settings]);

  const upsertConversation = useCallback((updated: Conversation) => {
    setConversations((prev) => {
      const filtered = prev.filter((item) => item.id !== updated.id);
      return [updated, ...filtered];
    });
  }, []);

  const handleSelectConversation = async (conversationId: string) => {
    setActiveView('chat');
    setExportMenuOpen(false);
    setBannerError(null);
    if (conversationId === activeConversationId && messages.length > 0) {
      return;
    }
    setActiveConversationId(conversationId);
    setLoadingMessages(true);
    try {
      const detail = await fetchConversationDetail(conversationId);
      if (activeConversationIdRef.current === conversationId) {
        setMessages(detail.messages);
        upsertConversation(detail.conversation);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load conversation.');
    } finally {
      setLoadingMessages(false);
    }
  };

  const handleNewChat = () => {
    setActiveView('chat');
    setActiveConversationId(null);
    setMessages([]);
    setExportMenuOpen(false);
    setBannerError(null);
  };

  const handleRenameConversation = async (conversationId: string, title: string) => {
    try {
      const updated = await renameConversation(conversationId, title);
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to rename conversation.');
    }
  };

  const handleConfirmDeleteConversation = async () => {
    if (!pendingDelete) {
      return;
    }
    const target = pendingDelete;
    setPendingDelete(null);

    if (streamingConversationId === target.id && abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setIsGenerating(false);
      setStreamingConversationId(null);
      setStreamingAssistantId(null);
    }

    try {
      await deleteConversation(target.id);
      setConversations((prev) => prev.filter((c) => c.id !== target.id));
      if (activeConversationId === target.id) {
        setActiveConversationId(null);
        setMessages([]);
      }
      if (activeView === 'usage') {
        void loadUsageData();
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to delete conversation.');
    }
  };

  const handleSaveSettings = async (payload: SettingsUpdatePayload) => {
    const saved = await saveSettings(payload);
    setSettings(saved);
    if (usage) {
      void loadUsageData();
    }
  };

  const handleExport = async (format: 'txt' | 'json') => {
    if (!activeConversation) {
      return;
    }
    setExportMenuOpen(false);
    try {
      await downloadConversationExport(activeConversation.id, format, activeConversation.title);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to export conversation.');
    }
  };

  const handleStopGeneration = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (streamingConversationId) {
      void stopGeneration(streamingConversationId);
    }
    setIsGenerating(false);
    setMessages((prev) =>
      prev.map((msg) =>
        msg.id === streamingAssistantId && msg.status !== 'error'
          ? {
              ...msg,
              status: 'stopped',
              content: msg.content || 'Generation stopped before completion.',
            }
          : msg,
      ),
    );
    setStreamingConversationId(null);
    setStreamingAssistantId(null);
    void refreshConversations(debouncedSearch);
  }, [streamingConversationId, streamingAssistantId, refreshConversations, debouncedSearch]);

  const executeGeneration = async (options: {
    content: string;
    existingConversationId?: string | null;
    retryUserMessageId?: string;
    clearComposer?: boolean;
  }) => {
    if (isGenerating) {
      return;
    }

    const trimmed = options.content.trim();
    if (!trimmed) {
      return;
    }

    setBannerError(null);
    setActiveView('chat');

    let conversationId = options.existingConversationId ?? activeConversationId;
    try {
      if (!conversationId) {
        const created = await createConversation();
        conversationId = created.id;
        setActiveConversationId(created.id);
        activeConversationIdRef.current = created.id;
        upsertConversation(created);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to start a new conversation.');
      return;
    }

    if (options.clearComposer) {
      setComposerValue('');
    }

    const tempAssistantId = `temp_assistant_${Date.now()}`;
    const optimisticUserId = options.retryUserMessageId ?? `temp_user_${Date.now()}`;
    const nowIso = new Date().toISOString();

    const optimisticAssistant: ChatMessage = {
      id: tempAssistantId,
      conversationId,
      role: 'assistant',
      content: '',
      model: activeModelSpec.id,
      responseFormat: settings?.responseFormat ?? 'text',
      jsonValid: null,
      inputTokens: null,
      outputTokens: null,
      thoughtTokens: null,
      cachedTokens: null,
      totalTokens: null,
      status: 'completed',
      errorMessage: null,
      clientRequestId: null,
      createdAt: nowIso,
    };

    if (options.retryUserMessageId) {
      setMessages((prev) => [...prev, optimisticAssistant]);
    } else {
      const optimisticUser: ChatMessage = {
        id: optimisticUserId,
        conversationId,
        role: 'user',
        content: trimmed,
        model: null,
        responseFormat: settings?.responseFormat ?? 'text',
        jsonValid: null,
        inputTokens: null,
        outputTokens: null,
        thoughtTokens: null,
        cachedTokens: null,
        totalTokens: null,
        status: 'completed',
        errorMessage: null,
        clientRequestId: null,
        createdAt: nowIso,
      };
      setMessages((prev) => [...prev, optimisticUser, optimisticAssistant]);
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);
    setStreamingConversationId(conversationId);
    setStreamingAssistantId(tempAssistantId);

    let streamedText = '';

    await streamMessage(
      conversationId,
      {
        content: trimmed,
        ...(options.retryUserMessageId
          ? { retryUserMessageId: options.retryUserMessageId }
          : { clientRequestId: generateClientRequestId() }),
      },
      controller.signal,
      {
        onStart: ({ conversation, userMessage, model, responseFormat }) => {
          upsertConversation(conversation);
          setMessages((prev) =>
            prev.map((msg) => {
              if (msg.id === optimisticUserId && !options.retryUserMessageId) {
                return userMessage;
              }
              if (msg.id === tempAssistantId) {
                return { ...msg, model, responseFormat };
              }
              return msg;
            }),
          );
        },
        onDelta: (chunk) => {
          streamedText += chunk;
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === tempAssistantId ? { ...msg, content: streamedText } : msg,
            ),
          );
        },
        onDone: ({ assistantMessage, conversation }) => {
          upsertConversation(conversation);
          setMessages((prev) =>
            prev.map((msg) => (msg.id === tempAssistantId ? assistantMessage : msg)),
          );
          setIsGenerating(false);
          setStreamingConversationId(null);
          setStreamingAssistantId(null);
          abortRef.current = null;
        },
        onError: ({ message, assistantMessage, conversation }) => {
          if (conversation) {
            upsertConversation(conversation);
          }
          if (assistantMessage) {
            setMessages((prev) =>
              prev.map((msg) => (msg.id === tempAssistantId ? assistantMessage : msg)),
            );
          } else {
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === tempAssistantId
                  ? {
                      ...msg,
                      status: 'error',
                      content: '',
                      errorMessage: message,
                    }
                  : msg,
              ),
            );
          }
          setIsGenerating(false);
          setStreamingConversationId(null);
          setStreamingAssistantId(null);
          abortRef.current = null;
        },
      },
    );
  };

  const handleSendComposer = () => {
    void executeGeneration({
      content: composerValue,
      clearComposer: true,
    });
  };

  const handleSelectPrompt = (item: SuggestedPrompt) => {
    void executeGeneration({
      content: item.prompt,
      existingConversationId: null,
      clearComposer: false,
    });
  };

  const handleRetryAtIndex = (assistantIndex: number) => {
    if (isGenerating) {
      return;
    }
    let userMessage: ChatMessage | undefined;
    for (let i = assistantIndex - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === 'user') {
        userMessage = messages[i];
        break;
      }
    }
    if (!userMessage) {
      return;
    }
    void executeGeneration({
      content: userMessage.content,
      existingConversationId: userMessage.conversationId,
      retryUserMessageId: userMessage.id,
      clearComposer: false,
    });
  };

  const headerTitle =
    activeView === 'settings'
      ? 'Settings'
      : activeView === 'usage'
        ? 'Usage'
        : (activeConversation?.title ?? 'New Conversation');

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#171A23] text-[#F0EEE9]">
      <Sidebar
        conversations={conversations}
        activeConversationId={activeConversationId}
        activeView={activeView}
        searchQuery={searchQuery}
        isLoading={loadingList}
        isOpenMobile={isSidebarOpenMobile}
        isCollapsedDesktop={isSidebarCollapsedDesktop}
        onCloseMobile={() => setIsSidebarOpenMobile(false)}
        onToggleCollapseDesktop={() => setIsSidebarCollapsedDesktop((prev) => !prev)}
        onNewChat={handleNewChat}
        onSelectConversation={(id) => void handleSelectConversation(id)}
        onSearchChange={setSearchQuery}
        onRenameConversation={handleRenameConversation}
        onRequestDeleteConversation={(conversation) => setPendingDelete(conversation)}
        onChangeView={(view) => {
          setActiveView(view);
          setExportMenuOpen(false);
        }}
      />

      <main className="nexora-canvas flex min-w-0 flex-1 flex-col">
        {/* Clean workspace top bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[#F0EEE9]/8 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {/* Mobile menu trigger */}
            <button
              type="button"
              onClick={() => setIsSidebarOpenMobile(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#A6B5C5] hover:bg-[#252B36] hover:text-[#F0EEE9] lg:hidden transition-colors cursor-pointer shrink-0"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>

            {/* Desktop reopen sidebar button */}
            {isSidebarCollapsedDesktop && (
              <button
                type="button"
                onClick={() => setIsSidebarCollapsedDesktop(false)}
                aria-label="Expand sidebar"
                title="Expand sidebar"
                className="hidden lg:inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#A6B5C5] hover:bg-[#252B36] hover:text-[#F0EEE9] transition-colors cursor-pointer shrink-0"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}

            <div className="min-w-0">
              <h1 className="truncate text-[14.5px] font-semibold text-[#F0EEE9]">
                {headerTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeView === 'chat' && activeConversation && messages.length > 0 && (
              <div ref={exportMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={exportMenuOpen}
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#F0EEE9]/12 bg-[#252B36]/80 px-3 text-[13px] font-medium text-[#F0EEE9] hover:border-[#C6A66B]/50 hover:text-[#E5CDA4] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Export</span>
                </button>

                {exportMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-11 z-30 w-44 rounded-xl border border-[#F0EEE9]/12 bg-[#252B36] p-1.5 shadow-xl animate-nexora-fade"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleExport('txt')}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13px] text-[#F0EEE9] hover:bg-[#171A23] hover:text-[#E5CDA4] transition-colors cursor-pointer"
                    >
                      <span>Plain text</span>
                      <span className="font-mono text-[11px] text-[#A6B5C5]">.txt</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleExport('json')}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13px] text-[#F0EEE9] hover:bg-[#171A23] hover:text-[#E5CDA4] transition-colors cursor-pointer"
                    >
                      <span>Structured data</span>
                      <span className="font-mono text-[11px] text-[#A6B5C5]">.json</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {activeView !== 'settings' && (
              <button
                type="button"
                onClick={() => setActiveView('settings')}
                aria-label="Open settings"
                title="Settings"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#A6B5C5] hover:bg-[#252B36] hover:text-[#E5CDA4] transition-colors cursor-pointer shrink-0"
              >
                <Settings className="h-4 w-4" />
              </button>
            )}
          </div>
        </header>

        {/* Global inline error banner */}
        {bannerError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 border-b border-[#E06C75]/30 bg-[#E06C75]/10 px-4 py-2.5 text-[13px] text-[#F0EEE9] sm:px-6"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="h-4 w-4 shrink-0 text-[#E06C75]" />
              <span className="truncate">{bannerError}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              aria-label="Dismiss error"
              className="rounded p-1 text-[#A6B5C5] hover:text-[#F0EEE9] cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Active view content */}
        {activeView === 'settings' && settings ? (
          <SettingsPanel settings={settings} models={models} onSave={handleSaveSettings} />
        ) : activeView === 'usage' ? (
          <UsageDashboard
            usage={usage}
            isLoading={loadingUsage}
            error={usageError}
            onRefresh={() => void loadUsageData()}
            onOpenSettings={() => setActiveView('settings')}
          />
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {loadingMessages ? (
              <div className="mx-auto w-full max-w-[820px] flex-1 space-y-6 px-4 py-10 sm:px-6">
                <div className="ml-auto h-12 w-2/3 rounded-2xl bg-[#252B36]/60 animate-pulse" />
                <div className="h-24 w-5/6 rounded-xl bg-[#252B36]/45 animate-pulse" />
              </div>
            ) : messages.length === 0 ? (
              <div className="flex min-h-0 flex-1 overflow-y-auto">
                <WelcomeScreen
                  geminiConfigured={geminiConfigured}
                  activeModelLabel={activeModelSpec.label}
                  onSelectPrompt={handleSelectPrompt}
                />
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto px-4 py-7 sm:px-6 sm:py-9">
                <div className="mx-auto max-w-[820px] space-y-7">
                  {messages.map((message, idx) => {
                    const isStreamingThis =
                      isGenerating && message.id === streamingAssistantId;
                    const canRetry =
                      message.role === 'assistant' &&
                      !isGenerating &&
                      (message.status === 'error' ||
                        message.status === 'stopped' ||
                        message.jsonValid === false);

                    return (
                      <ChatMessageItem
                        key={message.id}
                        message={message}
                        isStreaming={isStreamingThis}
                        canRetry={canRetry}
                        onRetry={() => handleRetryAtIndex(idx)}
                      />
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              </div>
            )}

            <Composer
              value={composerValue}
              onChange={setComposerValue}
              onSend={handleSendComposer}
              onStop={handleStopGeneration}
              onOpenSettings={() => setActiveView('settings')}
              isGenerating={isGenerating}
              disabled={!settings}
              modelLabel={activeModelSpec.label}
              responseFormat={settings?.responseFormat ?? 'text'}
              thinkingLevel={settings?.thinkingLevel ?? activeModelSpec.defaultThinkingLevel}
            />
          </div>
        )}
      </main>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete conversation?"
        description={
          pendingDelete
            ? `"${pendingDelete.title}" and all of its stored messages will be permanently removed from the SQLite database.`
            : ''
        }
        confirmLabel="Delete"
        destructive
        onConfirm={() => void handleConfirmDeleteConversation()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
