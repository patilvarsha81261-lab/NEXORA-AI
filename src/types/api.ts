export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';
export type ResponseFormatMode = 'text' | 'json';
export type ActiveView = 'chat' | 'settings' | 'usage';

export interface SupportedModel {
  id: string;
  label: string;
  summary: string;
  maxOutputTokensLimit: number;
  defaultMaxOutputTokens: number;
  supportsTemperature: boolean;
  temperatureNote: string;
  thinkingLevels: ThinkingLevel[];
  defaultThinkingLevel: ThinkingLevel;
  supportsJsonMode: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  lastMessagePreview: string | null;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  model: string | null;
  responseFormat: ResponseFormatMode;
  jsonValid: boolean | null;
  inputTokens: number | null;
  outputTokens: number | null;
  thoughtTokens: number | null;
  cachedTokens: number | null;
  totalTokens: number | null;
  status: 'completed' | 'stopped' | 'error';
  errorMessage: string | null;
  clientRequestId: string | null;
  createdAt: string;
}

export interface WorkspaceSettings {
  systemInstruction: string;
  model: string;
  maxOutputTokens: number;
  thinkingLevel: ThinkingLevel;
  temperature: number | null;
  responseFormat: ResponseFormatMode;
  inputCostPerMillion: number | null;
  outputCostPerMillion: number | null;
  updatedAt: string;
}

export interface SettingsUpdatePayload {
  systemInstruction: string;
  model: string;
  maxOutputTokens: number;
  thinkingLevel: ThinkingLevel;
  temperature: number | null;
  responseFormat: ResponseFormatMode;
  inputCostPerMillion: number | null;
  outputCostPerMillion: number | null;
}

export interface UsageModelBreakdown {
  model: string;
  assistantMessages: number;
  messagesWithTokenData: number;
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  cachedTokens: number;
  totalTokens: number;
}

export interface UsageSummary {
  totalConversations: number;
  totalMessages: number;
  totalUserMessages: number;
  totalAssistantMessages: number;
  errorMessages: number;
  stoppedMessages: number;
  messagesWithTokenData: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalThoughtTokens: number;
  totalCachedTokens: number;
  totalTokens: number;
  hasAnyTokenData: boolean;
  pricingConfigured: boolean;
  inputCostPerMillion: number | null;
  outputCostPerMillion: number | null;
  estimatedInputCost: number | null;
  estimatedOutputCost: number | null;
  estimatedTotalCost: number | null;
  byModel: UsageModelBreakdown[];
  recentActivity: Array<{
    date: string;
    messages: number;
    inputTokens: number;
    outputTokens: number;
  }>;
}

export interface HealthResponse {
  ok: boolean;
  geminiConfigured: boolean;
  database: string;
  defaultModel: string;
}

export interface StreamCallbacks {
  onStart: (payload: {
    conversation: Conversation;
    userMessage: ChatMessage;
    model: string;
    responseFormat: ResponseFormatMode;
  }) => void;
  onDelta: (text: string) => void;
  onDone: (payload: {
    assistantMessage: ChatMessage;
    conversation: Conversation;
    retryable?: boolean;
  }) => void;
  onError: (payload: {
    code?: string;
    message: string;
    retryable?: boolean;
    assistantMessage?: ChatMessage;
    conversation?: Conversation;
  }) => void;
}
