import { GoogleGenAI } from '@google/genai';
import { getModelSpec, type ResponseFormatMode, type ThinkingLevel } from './config.ts';
import type { MessageRow } from './db.ts';

export interface TokenUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  thoughtTokens: number | null;
  cachedTokens: number | null;
  totalTokens: number | null;
}

export interface StreamTurnParams {
  model: string;
  history: MessageRow[];
  systemInstruction: string;
  maxOutputTokens: number;
  thinkingLevel: ThinkingLevel;
  responseFormat: ResponseFormatMode;
  signal: AbortSignal;
  onDelta: (textChunk: string) => void;
}

export interface StreamTurnResult {
  text: string;
  usage: TokenUsage;
  stopped: boolean;
}

interface RawUsage {
  total_input_tokens?: number | undefined;
  total_output_tokens?: number | undefined;
  total_thought_tokens?: number | undefined;
  total_cached_tokens?: number | undefined;
  total_tokens?: number | undefined;
}

function createEmptyUsage(): TokenUsage {
  return {
    inputTokens: null,
    outputTokens: null,
    thoughtTokens: null,
    cachedTokens: null,
    totalTokens: null,
  };
}

function extractUsage(raw: RawUsage | undefined, current: TokenUsage): TokenUsage {
  if (!raw) {
    return current;
  }
  return {
    inputTokens:
      typeof raw.total_input_tokens === 'number' ? raw.total_input_tokens : current.inputTokens,
    outputTokens:
      typeof raw.total_output_tokens === 'number' ? raw.total_output_tokens : current.outputTokens,
    thoughtTokens:
      typeof raw.total_thought_tokens === 'number'
        ? raw.total_thought_tokens
        : current.thoughtTokens,
    cachedTokens:
      typeof raw.total_cached_tokens === 'number' ? raw.total_cached_tokens : current.cachedTokens,
    totalTokens: typeof raw.total_tokens === 'number' ? raw.total_tokens : current.totalTokens,
  };
}

/**
 * Shared server-side Gemini client using the official @google/genai SDK.
 * Reads GEMINI_API_KEY exclusively from process.env and sets the required
 * User-Agent header for AI Studio telemetry.
 */
let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | null = null;

export function isGeminiConfigured(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return key.length > 0 && key !== 'MY_GEMINI_API_KEY';
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error('API_KEY_INVALID: GEMINI_API_KEY is not configured on the server.');
    (err as { status?: number }).status = 403;
    throw err;
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

/**
 * Build stateless multi-turn input steps for the Interactions API from stored
 * SQLite messages so full context persists across server restarts and exports.
 */
function buildInteractionInput(history: MessageRow[], maxHistoryMessages: number) {
  const completedHistory = history.filter(
    (msg) => msg.content.trim().length > 0 && (msg.role === 'user' || msg.status !== 'error'),
  );
  const sliced = completedHistory.slice(-maxHistoryMessages);

  // Ensure the conversation context starts cleanly with a user turn.
  const firstUserIdx = sliced.findIndex((msg) => msg.role === 'user');
  const trimmed = firstUserIdx >= 0 ? sliced.slice(firstUserIdx) : sliced;

  return trimmed.map((msg) => {
    if (msg.role === 'user') {
      return {
        type: 'user_input' as const,
        content: [{ type: 'text' as const, text: msg.content }],
      };
    }
    return {
      type: 'model_output' as const,
      content: [{ type: 'text' as const, text: msg.content }],
    };
  });
}

/**
 * Stream a genuine Gemini response via ai.interactions.create with store: false.
 * Captures real token usage metadata returned by the API without fabrication.
 */
export async function streamGeminiResponse(
  params: StreamTurnParams,
  maxHistoryMessages = 40,
): Promise<StreamTurnResult> {
  const ai = getGeminiClient();
  const spec = getModelSpec(params.model);
  if (!spec) {
    const err = new Error(`NOT_FOUND: Unsupported model "${params.model}".`);
    (err as { status?: number }).status = 404;
    throw err;
  }

  const boundedMaxTokens = Math.min(Math.max(128, params.maxOutputTokens), spec.maxOutputTokensLimit);
  const thinkingLevel = spec.thinkingLevels.includes(params.thinkingLevel)
    ? params.thinkingLevel
    : spec.defaultThinkingLevel;

  const inputSteps = buildInteractionInput(params.history, maxHistoryMessages);
  if (inputSteps.length === 0) {
    const err = new Error('INVALID_ARGUMENT: Cannot send an empty conversation turn.');
    (err as { status?: number }).status = 400;
    throw err;
  }

  const systemInstructionParts: string[] = [];
  if (params.systemInstruction.trim().length > 0) {
    systemInstructionParts.push(params.systemInstruction.trim());
  }
  if (params.responseFormat === 'json') {
    systemInstructionParts.push(
      'Respond strictly with valid JSON only (no markdown code fences or extra commentary).',
    );
  }

  const systemInstruction =
    systemInstructionParts.length > 0 ? systemInstructionParts.join('\n\n') : undefined;

  let fullText = '';
  let usage = createEmptyUsage();
  let stopped = false;

  const stream = await ai.interactions.create(
    {
      model: spec.id,
      input: inputSteps,
      store: false,
      stream: true,
      generation_config: {
        max_output_tokens: boundedMaxTokens,
        thinking_level: thinkingLevel,
      },
      ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
      ...(params.responseFormat === 'json'
        ? {
            response_format: {
              type: 'text' as const,
              mime_type: 'application/json' as const,
            },
          }
        : {}),
    },
    { signal: params.signal },
  );

  try {
    for await (const event of stream) {
      if (params.signal.aborted) {
        stopped = true;
        break;
      }

      if (event.event_type === 'step.delta') {
        if (event.delta.type === 'text' && event.delta.text) {
          fullText += event.delta.text;
          params.onDelta(event.delta.text);
        }
        if (event.metadata?.total_usage) {
          usage = extractUsage(event.metadata.total_usage, usage);
        }
      } else if (event.event_type === 'step.stop') {
        usage = extractUsage(event.usage ?? event.step_usage, usage);
      } else if (event.event_type === 'interaction.completed') {
        usage = extractUsage(event.interaction.usage, usage);
      } else if (event.event_type === 'error') {
        const message =
          typeof event.error?.message === 'string' && event.error.message.trim().length > 0
            ? event.error.message
            : 'Gemini stream returned an error event.';
        throw new Error(message);
      }
    }
  } catch (err) {
    if (params.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
      stopped = true;
    } else {
      throw err;
    }
  }

  return {
    text: fullText,
    usage,
    stopped,
  };
}
