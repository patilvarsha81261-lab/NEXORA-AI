import path from 'node:path';

export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';
export type ResponseFormatMode = 'text' | 'json';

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

/**
 * Allowlist of currently supported Gemini models for the Interactions API
 * using the standard API key tier. Deprecated models (1.5, 2.0, gemini-pro)
 * are strictly excluded.
 */
export const SUPPORTED_MODELS: SupportedModel[] = [
  {
    id: 'gemini-helium',
    label: 'Gemini Helium',
    summary: 'Balanced intelligence and low latency for daily analysis, drafting, and multi-turn chat.',
    maxOutputTokensLimit: 65536,
    defaultMaxOutputTokens: 8192,
    supportsTemperature: false,
    temperatureNote:
      'Temperature and top_p are deprecated on Gemini Helium and omitted from requests. Adjust Reasoning Depth instead.',
    thinkingLevels: ['minimal', 'low', 'medium', 'high'],
    defaultThinkingLevel: 'medium',
    supportsJsonMode: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    summary: 'Fast, lightweight model ideal for concise summaries, quick lookups, and high-throughput drafting.',
    maxOutputTokensLimit: 32768,
    defaultMaxOutputTokens: 4096,
    supportsTemperature: false,
    temperatureNote:
      'Temperature sampling is omitted by default in favor of deterministic Reasoning Depth controls.',
    thinkingLevels: ['minimal', 'low', 'medium', 'high'],
    defaultThinkingLevel: 'minimal',
    supportsJsonMode: true,
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    summary: 'High-capability model for structured synthesis, complex coding tasks, and deeper technical work.',
    maxOutputTokensLimit: 65536,
    defaultMaxOutputTokens: 8192,
    supportsTemperature: false,
    temperatureNote:
      'Temperature and top_p are deprecated on Gemini 4 Hydrogen and omitted from requests. Adjust Reasoning Depth instead.',
    thinkingLevels: ['low', 'medium', 'high'],
    defaultThinkingLevel: 'high',
    supportsJsonMode: true,
  },
];

export const MODEL_MAP = new Map<string, SupportedModel>(
  SUPPORTED_MODELS.map((model) => [model.id, model]),
);

export function getModelSpec(modelId: string): SupportedModel | undefined {
  return MODEL_MAP.get(modelId);
}

export function resolveDefaultModel(): string {
  const envModel = (process.env.GEMINI_MODEL || '').trim();
  if (envModel && MODEL_MAP.has(envModel)) {
    return envModel;
  }
  return 'gemini-helium';
}

export interface ServerConfig {
  port: number;
  dbPath: string;
  defaultModel: string;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  maxMessageLength: number;
  maxSystemInstructionLength: number;
  maxHistoryMessages: number;
  isProduction: boolean;
}

export function loadConfig(): ServerConfig {
  const rawPort = Number.parseInt(process.env.PORT || '3000', 10);
  const port = Number.isFinite(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 3000;

  const rawWindow = Number.parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000', 10);
  const rateLimitWindowMs = Number.isFinite(rawWindow) && rawWindow >= 1000 ? rawWindow : 60_000;

  const rawMaxReq = Number.parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '30', 10);
  const rateLimitMaxRequests = Number.isFinite(rawMaxReq) && rawMaxReq >= 1 ? rawMaxReq : 30;

  const rawDbPath = (process.env.DB_PATH || '').trim() || './data/nexora.db';
  const dbPath = path.resolve(process.cwd(), rawDbPath);

  return {
    port,
    dbPath,
    defaultModel: resolveDefaultModel(),
    rateLimitWindowMs,
    rateLimitMaxRequests,
    maxMessageLength: 32_000,
    maxSystemInstructionLength: 8_000,
    maxHistoryMessages: 40,
    isProduction: process.env.NODE_ENV === 'production',
  };
}
