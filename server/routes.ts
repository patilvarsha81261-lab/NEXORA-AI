import 'express-async-errors';
import { Router, type Request, type Response } from 'express';
import { createClient } from '@supabase/supabase-js';
import { SUPPORTED_MODELS, type ServerConfig } from './config.ts';
import type { MessageRow, NexoraDatabase } from './db.ts';
import { isGeminiConfigured, streamGeminiResponse } from './gemini.ts';
import type { SlidingWindowRateLimiter } from './rateLimit.ts';
import {
  classifyGeminiError,
  conversationIdSchema,
  createConversationSchema,
  deriveConversationTitle,
  renameConversationSchema,
  sanitizeControlCharacters,
  sendMessageSchema,
  updateSettingsSchema,
  validateJsonOutput,
} from './validation.ts';

function writeSseEvent(res: Response, event: string, payload: unknown): void {
  if (res.writableEnded || res.destroyed) {
    return;
  }
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'local';
}

export function createApiRouter(
  db: NexoraDatabase,
  config: ServerConfig,
  rateLimiter: SlidingWindowRateLimiter,
): Router {
  const router = Router();
  const activeGenerations = new Map<string, AbortController>();
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  if (!supabaseUrl || !anonKey) {
    throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY must be configured for authentication.');
  }
  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  router.get('/health', async (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: isGeminiConfigured(),
      database: 'supabase',
      defaultModel: config.defaultModel,
    });
  });

  router.get('/models', async (_req, res) => {
    res.json({
      models: SUPPORTED_MODELS,
      defaultModel: config.defaultModel,
    });
  });

  // Every route below this point requires a verified Supabase access token.
  router.use(async (req, res, next) => {
    const authorization = req.headers.authorization || '';
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      res.status(401).json({ error: 'Please sign in to continue.' });
      return;
    }
    const { data, error } = await authClient.auth.getUser(match[1]);
    if (error || !data.user) {
      res.status(401).json({ error: 'Your session is invalid or expired. Please sign in again.' });
      return;
    }
    await db.claimLegacyData(data.user.id);
    db.runAsUser(data.user.id, () => next());
  });

  router.get('/conversations', async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    const conversations = await db.listConversations(query);
    res.json({ conversations });
  });

  router.post('/conversations', async (req, res) => {
    const parsed = createConversationSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid conversation payload.',
      });
      return;
    }
    const title = parsed.data.title
      ? sanitizeControlCharacters(parsed.data.title).trim() || 'New Conversation'
      : 'New Conversation';
    const conversation = await db.createConversation(title);
    res.status(201).json({ conversation });
  });

  router.get('/conversations/:id', async (req, res) => {
    const idCheck = conversationIdSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid conversation identifier.' });
      return;
    }
    const conversation = await db.getConversation(idCheck.data);
    if (!conversation) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const messages = await db.getMessages(conversation.id);
    res.json({ conversation, messages });
  });

  router.patch('/conversations/:id', async (req, res) => {
    const idCheck = conversationIdSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid conversation identifier.' });
      return;
    }
    const parsed = renameConversationSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid title.',
      });
      return;
    }
    const cleanedTitle = sanitizeControlCharacters(parsed.data.title).trim();
    if (!cleanedTitle) {
      res.status(400).json({ error: 'Title cannot be empty.' });
      return;
    }
    const conversation = await db.renameConversation(idCheck.data, cleanedTitle);
    if (!conversation) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ conversation });
  });

  router.delete('/conversations/:id', async (req, res) => {
    const idCheck = conversationIdSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid conversation identifier.' });
      return;
    }
    const ownedConversation = await db.getConversation(idCheck.data);
    if (!ownedConversation) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const active = activeGenerations.get(idCheck.data);
    if (active) {
      active.abort();
      activeGenerations.delete(idCheck.data);
    }
    const deleted = await db.deleteConversation(idCheck.data);
    if (!deleted) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  router.post('/conversations/:id/stop', async (req, res) => {
    const idCheck = conversationIdSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid conversation identifier.' });
      return;
    }
    const ownedConversation = await db.getConversation(idCheck.data);
    if (!ownedConversation) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const controller = activeGenerations.get(idCheck.data);
    if (controller) {
      controller.abort();
      res.json({ stopped: true });
      return;
    }
    res.json({ stopped: false });
  });

  router.get('/conversations/:id/export', async (req, res) => {
    const idCheck = conversationIdSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid conversation identifier.' });
      return;
    }
    const conversation = await db.getConversation(idCheck.data);
    if (!conversation) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const messages = await db.getMessages(conversation.id);
    const format = req.query.format === 'txt' ? 'txt' : 'json';
    const safeSlug =
      conversation.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'conversation';

    if (format === 'txt') {
      const lines: string[] = [
        `NEXORA AI — ${conversation.title}`,
        `Exported: ${new Date().toISOString()}`,
        `Messages: ${messages.length}`,
        '',
        '------------------------------------------------------------',
        '',
      ];
      for (const msg of messages) {
        const speaker = msg.role === 'user' ? 'USER' : `NEXORA AI (${msg.model ?? 'Gemini'})`;
        lines.push(`[${msg.createdAt}] ${speaker}`);
        if (msg.status !== 'completed') {
          lines.push(`Status: ${msg.status}`);
        }
        lines.push(msg.content);
        if (msg.inputTokens !== null || msg.outputTokens !== null) {
          lines.push(
            `Tokens — Input: ${msg.inputTokens ?? 'N/A'} | Output: ${msg.outputTokens ?? 'N/A'} | Total: ${msg.totalTokens ?? 'N/A'}`,
          );
        }
        lines.push('');
        lines.push('------------------------------------------------------------');
        lines.push('');
      }
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="nexora-${safeSlug}.txt"`);
      res.send(lines.join('\n'));
      return;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="nexora-${safeSlug}.json"`);
    res.send(
      JSON.stringify(
        {
          application: 'NEXORA AI',
          exportedAt: new Date().toISOString(),
          conversation,
          messages,
        },
        null,
        2,
      ),
    );
  });

  router.post('/conversations/:id/messages', async (req, res) => {
    const idCheck = conversationIdSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid conversation identifier.' });
      return;
    }

    const conversationId = idCheck.data;
    const conversation = await db.getConversation(conversationId);
    if (!conversation) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    const limit = rateLimiter.check(getClientKey(req));
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSeconds));
      res.status(429).json({
        code: 'RATE_LIMITED',
        error: `Too many requests. Please wait ${limit.retryAfterSeconds}s and try again.`,
        retryable: true,
      });
      return;
    }

    if (activeGenerations.has(conversationId)) {
      res.status(409).json({
        code: 'GENERATION_IN_PROGRESS',
        error: 'A response is already generating for this conversation. Stop it or wait to finish.',
        retryable: true,
      });
      return;
    }

    const parsed = sendMessageSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        code: 'INVALID_INPUT',
        error: parsed.error.issues[0]?.message || 'Message input is invalid.',
        retryable: false,
      });
      return;
    }

    const cleanedContent = sanitizeControlCharacters(parsed.data.content).trim();
    if (!cleanedContent) {
      res.status(400).json({
        code: 'INVALID_INPUT',
        error: 'Message cannot be empty.',
        retryable: false,
      });
      return;
    }

    const settings = await db.getSettings();
    let userMessage: MessageRow;
    let updatedConversation = conversation;

    if (parsed.data.retryUserMessageId) {
      const existingUserMsg = await db.getMessageById(conversationId, parsed.data.retryUserMessageId);
      if (!existingUserMsg || existingUserMsg.role !== 'user') {
        res.status(404).json({ error: 'Original user message not found for retry.' });
        return;
      }
      userMessage = existingUserMsg;
    } else {
      if (parsed.data.clientRequestId) {
        const duplicate = await db.findMessageByClientRequestId(
          conversationId,
          parsed.data.clientRequestId,
        );
        if (duplicate) {
          res.status(409).json({
            code: 'DUPLICATE_REQUEST',
            error: 'This message was already submitted.',
            retryable: false,
          });
          return;
        }
      }

      const existingCount = conversation.messageCount;
      userMessage = await db.createMessage({
        conversationId,
        role: 'user',
        content: cleanedContent,
        responseFormat: settings.responseFormat,
        clientRequestId: parsed.data.clientRequestId ?? null,
      });

      if (existingCount === 0 && conversation.title === 'New Conversation') {
        const renamed = await db.renameConversation(
          conversationId,
          deriveConversationTitle(cleanedContent),
        );
        if (renamed) {
          updatedConversation = renamed;
        }
      } else {
        const refreshed = await db.getConversation(conversationId);
        if (refreshed) {
          updatedConversation = refreshed;
        }
      }
    }

    // Build history up through the active user message so retries stay consistent.
    const allMessages = await db.getMessages(conversationId);
    const userMsgIndex = allMessages.findIndex((m) => m.id === userMessage.id);
    const historyForTurn =
      userMsgIndex >= 0 ? allMessages.slice(0, userMsgIndex + 1) : [...allMessages, userMessage];

    // Establish SSE stream.
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const abortController = new AbortController();
    activeGenerations.set(conversationId, abortController);

    // Stop upstream generation if the client disconnects before response completion.
    const onResponseClose = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    res.on('close', onResponseClose);

    writeSseEvent(res, 'start', {
      conversation: updatedConversation,
      userMessage,
      model: settings.model,
      responseFormat: settings.responseFormat,
    });

    try {
      const result = await streamGeminiResponse(
        {
          model: settings.model,
          history: historyForTurn,
          systemInstruction: settings.systemInstruction,
          maxOutputTokens: settings.maxOutputTokens,
          thinkingLevel: settings.thinkingLevel,
          responseFormat: settings.responseFormat,
          signal: abortController.signal,
          onDelta: (chunk) => {
            writeSseEvent(res, 'delta', { text: chunk });
          },
        },
        config.maxHistoryMessages,
      );

      let finalContent = result.text;
      let jsonValid: boolean | null = null;
      let errorMessage: string | null = null;

      if (settings.responseFormat === 'json' && !result.stopped) {
        const jsonCheck = validateJsonOutput(result.text);
        jsonValid = jsonCheck.valid;
        if (jsonCheck.valid && jsonCheck.formatted) {
          finalContent = jsonCheck.formatted;
        } else {
          errorMessage = `JSON validation failed: ${jsonCheck.error ?? 'Invalid JSON returned.'}`;
        }
      }

      if (!finalContent.trim() && !result.stopped) {
        const assistantMessage = await db.createMessage({
          conversationId,
          role: 'assistant',
          content: '',
          model: settings.model,
          responseFormat: settings.responseFormat,
          jsonValid,
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          thoughtTokens: result.usage.thoughtTokens,
          cachedTokens: result.usage.cachedTokens,
          totalTokens: result.usage.totalTokens,
          status: 'error',
          errorMessage: 'The model returned an empty response. Please try again.',
        });

        writeSseEvent(res, 'done', {
          assistantMessage,
          conversation: await db.getConversation(conversationId) ?? updatedConversation,
          retryable: true,
        });
        return;
      }

      const assistantMessage = await db.createMessage({
        conversationId,
        role: 'assistant',
        content: finalContent || 'Generation stopped before any text was received.',
        model: settings.model,
        responseFormat: settings.responseFormat,
        jsonValid,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        thoughtTokens: result.usage.thoughtTokens,
        cachedTokens: result.usage.cachedTokens,
        totalTokens: result.usage.totalTokens,
        status: result.stopped ? 'stopped' : 'completed',
        errorMessage,
      });

      writeSseEvent(res, 'done', {
        assistantMessage,
        conversation: await db.getConversation(conversationId) ?? updatedConversation,
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      const assistantMessage = await db.createMessage({
        conversationId,
        role: 'assistant',
        content: '',
        model: settings.model,
        responseFormat: settings.responseFormat,
        status: classified.code === 'GENERATION_STOPPED' ? 'stopped' : 'error',
        errorMessage: classified.message,
      });

      writeSseEvent(res, 'error', {
        code: classified.code,
        message: classified.message,
        retryable: classified.retryable,
        assistantMessage,
        conversation: await db.getConversation(conversationId) ?? updatedConversation,
      });
    } finally {
      res.off('close', onResponseClose);
      activeGenerations.delete(conversationId);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  router.get('/settings', async (_req, res) => {
    res.json({
      settings: await db.getSettings(),
      models: SUPPORTED_MODELS,
    });
  });

  router.put('/settings', async (req, res) => {
    const parsed = updateSettingsSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid settings.',
        issues: parsed.error.issues,
      });
      return;
    }

    const saved = await db.updateSettings({
      systemInstruction: sanitizeControlCharacters(parsed.data.systemInstruction).trim(),
      model: parsed.data.model,
      maxOutputTokens: parsed.data.maxOutputTokens,
      thinkingLevel: parsed.data.thinkingLevel,
      // Keep temperature null for models that do not support it.
      temperature: null,
      responseFormat: parsed.data.responseFormat,
      inputCostPerMillion: parsed.data.inputCostPerMillion ?? null,
      outputCostPerMillion: parsed.data.outputCostPerMillion ?? null,
    });

    res.json({ settings: saved });
  });

  router.get('/usage', async (_req, res) => {
    res.json({ usage: await db.getUsageSummary() });
  });

  return router;
}
