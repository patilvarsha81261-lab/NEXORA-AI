import { z } from 'zod';
import { MODEL_MAP, getModelSpec, type ResponseFormatMode, type ThinkingLevel } from './config.ts';

export const createConversationSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title cannot be empty.')
    .max(120, 'Title must be 120 characters or fewer.')
    .optional(),
});

export const renameConversationSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title cannot be empty.')
    .max(120, 'Title must be 120 characters or fewer.'),
});

export const sendMessageSchema = z.object({
  content: z
    .string()
    .transform((value) => value.trim())
    .refine((value) => value.length > 0, { message: 'Message cannot be empty.' })
    .refine((value) => value.length <= 32_000, {
      message: 'Message exceeds the 32,000 character limit.',
    }),
  clientRequestId: z
    .string()
    .trim()
    .min(8)
    .max(100)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid request identifier.')
    .optional(),
  retryUserMessageId: z.string().trim().min(1).max(100).optional(),
});

export const updateSettingsSchema = z
  .object({
    systemInstruction: z
      .string()
      .max(8_000, 'System instructions must be 8,000 characters or fewer.'),
    model: z
      .string()
      .trim()
      .refine((value) => MODEL_MAP.has(value), {
        message: 'Selected model is not in the supported model list.',
      }),
    maxOutputTokens: z.number().int().min(128).max(65536),
    thinkingLevel: z.enum(['minimal', 'low', 'medium', 'high']),
    temperature: z.number().min(0).max(2).nullable().optional(),
    responseFormat: z.enum(['text', 'json']),
    inputCostPerMillion: z.number().min(0).max(1000).nullable().optional(),
    outputCostPerMillion: z.number().min(0).max(1000).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    const spec = getModelSpec(data.model);
    if (!spec) {
      return;
    }
    if (data.maxOutputTokens > spec.maxOutputTokensLimit) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxOutputTokens'],
        message: `Maximum output tokens for ${spec.label} cannot exceed ${spec.maxOutputTokensLimit.toLocaleString()}.`,
      });
    }
    if (!spec.thinkingLevels.includes(data.thinkingLevel as ThinkingLevel)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['thinkingLevel'],
        message: `Reasoning depth "${data.thinkingLevel}" is not supported by ${spec.label}. Supported: ${spec.thinkingLevels.join(', ')}.`,
      });
    }
  });

export const conversationIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid conversation identifier.');

export function sanitizeControlCharacters(input: string): string {
  // Preserve tabs, newlines, and printable Unicode; remove null bytes and non-printing C0 controls.
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code === 0x09 || code === 0x0a || code === 0x0d || (code >= 0x20 && code !== 0x7f)) {
      out += input[i];
    }
  }
  return out;
}

export function deriveConversationTitle(firstMessage: string): string {
  const cleaned = sanitizeControlCharacters(firstMessage).replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return 'New Conversation';
  }
  if (cleaned.length <= 52) {
    return cleaned;
  }
  const truncated = cleaned.slice(0, 52);
  const lastSpace = truncated.lastIndexOf(' ');
  return `${(lastSpace > 24 ? truncated.slice(0, lastSpace) : truncated).trim()}…`;
}

export function validateJsonOutput(text: string): {
  valid: boolean;
  formatted?: string;
  error?: string;
} {
  const trimmed = text.trim();
  if (!trimmed) {
    return { valid: false, error: 'Model returned an empty response instead of JSON.' };
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return { valid: true, formatted: JSON.stringify(parsed, null, 2) };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to parse JSON response.';
    return { valid: false, error: message };
  }
}

export interface NormalizedApiError {
  status: number;
  code: string;
  message: string;
  retryable: boolean;
}

export function classifyGeminiError(err: unknown): NormalizedApiError {
  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const lower = rawMessage.toLowerCase();

  const statusMatch =
    typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : undefined;

  if (
    (err instanceof Error && err.name === 'AbortError') ||
    lower.includes('aborted') ||
    lower.includes('cancelled')
  ) {
    return {
      status: 499,
      code: 'GENERATION_STOPPED',
      message: 'Generation was stopped before completion.',
      retryable: true,
    };
  }

  if (
    statusMatch === 401 ||
    statusMatch === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('invalid api key') ||
    lower.includes('api key not valid')
  ) {
    return {
      status: 403,
      code: 'API_KEY_INVALID',
      message:
        'The server Gemini API key was rejected or lacks permission. Please verify GEMINI_API_KEY in your environment settings.',
      retryable: false,
    };
  }

  if (statusMatch === 429 || lower.includes('resource_exhausted') || lower.includes('rate limit') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      message:
        'Gemini API rate limit or quota was reached. Please wait a moment and retry, or check your API billing tier.',
      retryable: true,
    };
  }

  if (statusMatch === 404 || lower.includes('not_found') || lower.includes('model not found')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message:
        'The selected Gemini model could not be found on this API endpoint. Switch models in Settings and retry.',
      retryable: false,
    };
  }

  if (
    lower.includes('fetch failed') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('enotfound') ||
    lower.includes('network')
  ) {
    return {
      status: 503,
      code: 'NETWORK_ERROR',
      message:
        'Could not reach the Gemini API due to a network or timeout issue. Check your connection and retry.',
      retryable: true,
    };
  }

  if (statusMatch === 400 || lower.includes('invalid_argument')) {
    return {
      status: 400,
      code: 'INVALID_REQUEST',
      message:
        'The Gemini API rejected the request parameters. Check your model settings, token limit, or prompt and try again.',
      retryable: false,
    };
  }

  return {
    status: statusMatch && statusMatch >= 400 && statusMatch < 600 ? statusMatch : 502,
    code: 'GEMINI_ERROR',
    message:
      'Gemini failed to generate a response. Please retry in a moment.',
    retryable: true,
  };
}

export function normalizeResponseFormat(mode: string): ResponseFormatMode {
  return mode === 'json' ? 'json' : 'text';
}
