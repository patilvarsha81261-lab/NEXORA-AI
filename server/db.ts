import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { getModelSpec, type ResponseFormatMode, type ThinkingLevel } from './config.ts';

export interface ConversationRow {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  lastMessagePreview: string | null;
}

export interface MessageRow {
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

export interface CreateMessageInput {
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string | null;
  responseFormat?: ResponseFormatMode;
  jsonValid?: boolean | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  thoughtTokens?: number | null;
  cachedTokens?: number | null;
  totalTokens?: number | null;
  status?: 'completed' | 'stopped' | 'error';
  errorMessage?: string | null;
  clientRequestId?: string | null;
}

export class NexoraDatabase {
  private readonly db: DatabaseSync;
  private readonly defaultModel: string;

  constructor(dbPath: string, defaultModel: string) {
    this.defaultModel = defaultModel;
    if (dbPath !== ':memory:') {
      const resolvedDir = path.dirname(path.resolve(dbPath));
      fs.mkdirSync(resolvedDir, { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
        content TEXT NOT NULL,
        model TEXT,
        response_format TEXT NOT NULL DEFAULT 'text' CHECK(response_format IN ('text', 'json')),
        json_valid INTEGER,
        input_tokens INTEGER,
        output_tokens INTEGER,
        thought_tokens INTEGER,
        cached_tokens INTEGER,
        total_tokens INTEGER,
        status TEXT NOT NULL DEFAULT 'completed' CHECK(status IN ('completed', 'stopped', 'error')),
        error_message TEXT,
        client_request_id TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
        ON messages(conversation_id, created_at);

      CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_client_request_id
        ON messages(conversation_id, client_request_id)
        WHERE client_request_id IS NOT NULL;

      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY CHECK(id = 1),
        system_instruction TEXT NOT NULL DEFAULT '',
        model TEXT NOT NULL,
        max_output_tokens INTEGER NOT NULL,
        thinking_level TEXT NOT NULL,
        temperature REAL,
        response_format TEXT NOT NULL DEFAULT 'text' CHECK(response_format IN ('text', 'json')),
        input_cost_per_million REAL,
        output_cost_per_million REAL,
        updated_at TEXT NOT NULL
      );
    `);

    const existing = this.db.prepare('SELECT id FROM settings WHERE id = 1').get();
    if (!existing) {
      const spec = getModelSpec(this.defaultModel);
      const now = new Date().toISOString();
      this.db
        .prepare(
          `INSERT INTO settings (
            id, system_instruction, model, max_output_tokens, thinking_level,
            temperature, response_format, input_cost_per_million, output_cost_per_million, updated_at
          ) VALUES (1, ?, ?, ?, ?, NULL, 'text', NULL, NULL, ?)`,
        )
        .run(
          'You are NEXORA AI, a concise, accurate, and thoughtful executive assistant. Structure responses clearly with headings, lists, or tables only when they improve comprehension.',
          this.defaultModel,
          spec?.defaultMaxOutputTokens ?? 8192,
          spec?.defaultThinkingLevel ?? 'medium',
          now,
        );
    }
  }

  close(): void {
    this.db.close();
  }

  listConversations(searchQuery = ''): ConversationRow[] {
    const trimmed = searchQuery.trim();
    if (trimmed) {
      const escaped = trimmed.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
      const likePattern = `%${escaped}%`;
      const rows = this.db
        .prepare(
          `SELECT
             c.id,
             c.title,
             c.created_at AS createdAt,
             c.updated_at AS updatedAt,
             COUNT(m.id) AS messageCount,
             (
               SELECT substr(m2.content, 1, 90)
               FROM messages m2
               WHERE m2.conversation_id = c.id
               ORDER BY m2.created_at DESC, m2.rowid DESC
               LIMIT 1
             ) AS lastMessagePreview
           FROM conversations c
           LEFT JOIN messages m ON m.conversation_id = c.id
           WHERE c.title LIKE ? ESCAPE '\\'
              OR EXISTS (
                SELECT 1 FROM messages m3
                WHERE m3.conversation_id = c.id
                  AND m3.content LIKE ? ESCAPE '\\'
              )
           GROUP BY c.id
           ORDER BY c.updated_at DESC, c.rowid DESC`,
        )
        .all(likePattern, likePattern) as Array<Record<string, unknown>>;
      return rows.map(mapConversationRow);
    }

    const rows = this.db
      .prepare(
        `SELECT
           c.id,
           c.title,
           c.created_at AS createdAt,
           c.updated_at AS updatedAt,
           COUNT(m.id) AS messageCount,
           (
             SELECT substr(m2.content, 1, 90)
             FROM messages m2
             WHERE m2.conversation_id = c.id
             ORDER BY m2.created_at DESC, m2.rowid DESC
             LIMIT 1
           ) AS lastMessagePreview
         FROM conversations c
         LEFT JOIN messages m ON m.conversation_id = c.id
         GROUP BY c.id
         ORDER BY c.updated_at DESC, c.rowid DESC`,
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapConversationRow);
  }

  getConversation(id: string): ConversationRow | null {
    const row = this.db
      .prepare(
        `SELECT
           c.id,
           c.title,
           c.created_at AS createdAt,
           c.updated_at AS updatedAt,
           COUNT(m.id) AS messageCount,
           (
             SELECT substr(m2.content, 1, 90)
             FROM messages m2
             WHERE m2.conversation_id = c.id
             ORDER BY m2.created_at DESC, m2.rowid DESC
             LIMIT 1
           ) AS lastMessagePreview
         FROM conversations c
         LEFT JOIN messages m ON m.conversation_id = c.id
         WHERE c.id = ?
         GROUP BY c.id`,
      )
      .get(id) as Record<string, unknown> | undefined;

    return row ? mapConversationRow(row) : null;
  }

  createConversation(title = 'New Conversation'): ConversationRow {
    const id = `conv_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    this.db
      .prepare('INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(id, title, now, now);
    return {
      id,
      title,
      createdAt: now,
      updatedAt: now,
      messageCount: 0,
      lastMessagePreview: null,
    };
  }

  renameConversation(id: string, title: string): ConversationRow | null {
    const now = new Date().toISOString();
    const result = this.db
      .prepare('UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?')
      .run(title, now, id);
    if (result.changes === 0) {
      return null;
    }
    return this.getConversation(id);
  }

  deleteConversation(id: string): boolean {
    const result = this.db.prepare('DELETE FROM conversations WHERE id = ?').run(id);
    return result.changes > 0;
  }

  getMessages(conversationId: string): MessageRow[] {
    const rows = this.db
      .prepare(
        `SELECT
           id,
           conversation_id AS conversationId,
           role,
           content,
           model,
           response_format AS responseFormat,
           json_valid AS jsonValid,
           input_tokens AS inputTokens,
           output_tokens AS outputTokens,
           thought_tokens AS thoughtTokens,
           cached_tokens AS cachedTokens,
           total_tokens AS totalTokens,
           status,
           error_message AS errorMessage,
           client_request_id AS clientRequestId,
           created_at AS createdAt
         FROM messages
         WHERE conversation_id = ?
         ORDER BY created_at ASC, rowid ASC`,
      )
      .all(conversationId) as Array<Record<string, unknown>>;

    return rows.map(mapMessageRow);
  }

  findMessageByClientRequestId(conversationId: string, clientRequestId: string): MessageRow | null {
    const row = this.db
      .prepare(
        `SELECT
           id,
           conversation_id AS conversationId,
           role,
           content,
           model,
           response_format AS responseFormat,
           json_valid AS jsonValid,
           input_tokens AS inputTokens,
           output_tokens AS outputTokens,
           thought_tokens AS thoughtTokens,
           cached_tokens AS cachedTokens,
           total_tokens AS totalTokens,
           status,
           error_message AS errorMessage,
           client_request_id AS clientRequestId,
           created_at AS createdAt
         FROM messages
         WHERE conversation_id = ? AND client_request_id = ?`,
      )
      .get(conversationId, clientRequestId) as Record<string, unknown> | undefined;

    return row ? mapMessageRow(row) : null;
  }

  getMessageById(conversationId: string, messageId: string): MessageRow | null {
    const row = this.db
      .prepare(
        `SELECT
           id,
           conversation_id AS conversationId,
           role,
           content,
           model,
           response_format AS responseFormat,
           json_valid AS jsonValid,
           input_tokens AS inputTokens,
           output_tokens AS outputTokens,
           thought_tokens AS thoughtTokens,
           cached_tokens AS cachedTokens,
           total_tokens AS totalTokens,
           status,
           error_message AS errorMessage,
           client_request_id AS clientRequestId,
           created_at AS createdAt
         FROM messages
         WHERE conversation_id = ? AND id = ?`,
      )
      .get(conversationId, messageId) as Record<string, unknown> | undefined;

    return row ? mapMessageRow(row) : null;
  }

  createMessage(input: CreateMessageInput): MessageRow {
    const id = `msg_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const responseFormat: ResponseFormatMode = input.responseFormat ?? 'text';
    const status = input.status ?? 'completed';
    const jsonValidDb =
      input.jsonValid === null || input.jsonValid === undefined ? null : input.jsonValid ? 1 : 0;

    this.db
      .prepare(
        `INSERT INTO messages (
           id, conversation_id, role, content, model, response_format, json_valid,
           input_tokens, output_tokens, thought_tokens, cached_tokens, total_tokens,
           status, error_message, client_request_id, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.conversationId,
        input.role,
        input.content,
        input.model ?? null,
        responseFormat,
        jsonValidDb,
        input.inputTokens ?? null,
        input.outputTokens ?? null,
        input.thoughtTokens ?? null,
        input.cachedTokens ?? null,
        input.totalTokens ?? null,
        status,
        input.errorMessage ?? null,
        input.clientRequestId ?? null,
        now,
      );

    this.db
      .prepare('UPDATE conversations SET updated_at = ? WHERE id = ?')
      .run(now, input.conversationId);

    return {
      id,
      conversationId: input.conversationId,
      role: input.role,
      content: input.content,
      model: input.model ?? null,
      responseFormat,
      jsonValid: input.jsonValid ?? null,
      inputTokens: input.inputTokens ?? null,
      outputTokens: input.outputTokens ?? null,
      thoughtTokens: input.thoughtTokens ?? null,
      cachedTokens: input.cachedTokens ?? null,
      totalTokens: input.totalTokens ?? null,
      status,
      errorMessage: input.errorMessage ?? null,
      clientRequestId: input.clientRequestId ?? null,
      createdAt: now,
    };
  }

  getSettings(): WorkspaceSettings {
    const row = this.db
      .prepare(
        `SELECT
           system_instruction AS systemInstruction,
           model,
           max_output_tokens AS maxOutputTokens,
           thinking_level AS thinkingLevel,
           temperature,
           response_format AS responseFormat,
           input_cost_per_million AS inputCostPerMillion,
           output_cost_per_million AS outputCostPerMillion,
           updated_at AS updatedAt
         FROM settings
         WHERE id = 1`,
      )
      .get() as Record<string, unknown>;

    const rawModel = String(row.model);
    const validModel = getModelSpec(rawModel) ? rawModel : this.defaultModel;
    const spec = getModelSpec(validModel);
    const rawThinking = String(row.thinkingLevel) as ThinkingLevel;
    const validThinking =
      spec && spec.thinkingLevels.includes(rawThinking)
        ? rawThinking
        : (spec?.defaultThinkingLevel ?? 'medium');

    return {
      systemInstruction: String(row.systemInstruction ?? ''),
      model: validModel,
      maxOutputTokens: Number(row.maxOutputTokens ?? spec?.defaultMaxOutputTokens ?? 8192),
      thinkingLevel: validThinking,
      temperature: typeof row.temperature === 'number' ? row.temperature : null,
      responseFormat: row.responseFormat === 'json' ? 'json' : 'text',
      inputCostPerMillion:
        typeof row.inputCostPerMillion === 'number' ? row.inputCostPerMillion : null,
      outputCostPerMillion:
        typeof row.outputCostPerMillion === 'number' ? row.outputCostPerMillion : null,
      updatedAt: String(row.updatedAt),
    };
  }

  updateSettings(next: Omit<WorkspaceSettings, 'updatedAt'>): WorkspaceSettings {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE settings
         SET system_instruction = ?,
             model = ?,
             max_output_tokens = ?,
             thinking_level = ?,
             temperature = ?,
             response_format = ?,
             input_cost_per_million = ?,
             output_cost_per_million = ?,
             updated_at = ?
         WHERE id = 1`,
      )
      .run(
        next.systemInstruction,
        next.model,
        next.maxOutputTokens,
        next.thinkingLevel,
        next.temperature,
        next.responseFormat,
        next.inputCostPerMillion,
        next.outputCostPerMillion,
        now,
      );
    return this.getSettings();
  }

  getUsageSummary(): UsageSummary {
    const settings = this.getSettings();
    const convRow = this.db
      .prepare('SELECT COUNT(*) AS total FROM conversations')
      .get() as { total: number };

    const totals = this.db
      .prepare(
        `SELECT
           COUNT(*) AS totalMessages,
           SUM(CASE WHEN role = 'user' THEN 1 ELSE 0 END) AS totalUserMessages,
           SUM(CASE WHEN role = 'assistant' THEN 1 ELSE 0 END) AS totalAssistantMessages,
           SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS errorMessages,
           SUM(CASE WHEN status = 'stopped' THEN 1 ELSE 0 END) AS stoppedMessages,
           SUM(CASE WHEN input_tokens IS NOT NULL OR output_tokens IS NOT NULL OR total_tokens IS NOT NULL THEN 1 ELSE 0 END) AS messagesWithTokenData,
           COALESCE(SUM(input_tokens), 0) AS totalInputTokens,
           COALESCE(SUM(output_tokens), 0) AS totalOutputTokens,
           COALESCE(SUM(thought_tokens), 0) AS totalThoughtTokens,
           COALESCE(SUM(cached_tokens), 0) AS totalCachedTokens,
           COALESCE(SUM(total_tokens), 0) AS totalTokens
         FROM messages`,
      )
      .get() as Record<string, number | null>;

    const byModelRows = this.db
      .prepare(
        `SELECT
           COALESCE(model, 'Unknown') AS model,
           COUNT(*) AS assistantMessages,
           SUM(CASE WHEN input_tokens IS NOT NULL OR output_tokens IS NOT NULL OR total_tokens IS NOT NULL THEN 1 ELSE 0 END) AS messagesWithTokenData,
           COALESCE(SUM(input_tokens), 0) AS inputTokens,
           COALESCE(SUM(output_tokens), 0) AS outputTokens,
           COALESCE(SUM(thought_tokens), 0) AS thoughtTokens,
           COALESCE(SUM(cached_tokens), 0) AS cachedTokens,
           COALESCE(SUM(total_tokens), 0) AS totalTokens
         FROM messages
         WHERE role = 'assistant'
         GROUP BY COALESCE(model, 'Unknown')
         ORDER BY assistantMessages DESC, model ASC`,
      )
      .all() as Array<Record<string, unknown>>;

    const activityRows = this.db
      .prepare(
        `SELECT
           substr(created_at, 1, 10) AS date,
           COUNT(*) AS messages,
           COALESCE(SUM(input_tokens), 0) AS inputTokens,
           COALESCE(SUM(output_tokens), 0) AS outputTokens
         FROM messages
         GROUP BY substr(created_at, 1, 10)
         ORDER BY date DESC
         LIMIT 14`,
      )
      .all() as Array<Record<string, unknown>>;

    const totalInputTokens = Number(totals.totalInputTokens ?? 0);
    const totalOutputTokens = Number(totals.totalOutputTokens ?? 0);
    const totalThoughtTokens = Number(totals.totalThoughtTokens ?? 0);
    const totalCachedTokens = Number(totals.totalCachedTokens ?? 0);
    const totalTokens = Number(totals.totalTokens ?? 0);
    const messagesWithTokenData = Number(totals.messagesWithTokenData ?? 0);
    const hasAnyTokenData = messagesWithTokenData > 0;

    const pricingConfigured =
      settings.inputCostPerMillion !== null && settings.outputCostPerMillion !== null;

    let estimatedInputCost: number | null = null;
    let estimatedOutputCost: number | null = null;
    let estimatedTotalCost: number | null = null;

    if (pricingConfigured && hasAnyTokenData) {
      estimatedInputCost = (totalInputTokens / 1_000_000) * (settings.inputCostPerMillion ?? 0);
      estimatedOutputCost = (totalOutputTokens / 1_000_000) * (settings.outputCostPerMillion ?? 0);
      estimatedTotalCost = estimatedInputCost + estimatedOutputCost;
    }

    return {
      totalConversations: Number(convRow.total ?? 0),
      totalMessages: Number(totals.totalMessages ?? 0),
      totalUserMessages: Number(totals.totalUserMessages ?? 0),
      totalAssistantMessages: Number(totals.totalAssistantMessages ?? 0),
      errorMessages: Number(totals.errorMessages ?? 0),
      stoppedMessages: Number(totals.stoppedMessages ?? 0),
      messagesWithTokenData,
      totalInputTokens,
      totalOutputTokens,
      totalThoughtTokens,
      totalCachedTokens,
      totalTokens,
      hasAnyTokenData,
      pricingConfigured,
      inputCostPerMillion: settings.inputCostPerMillion,
      outputCostPerMillion: settings.outputCostPerMillion,
      estimatedInputCost,
      estimatedOutputCost,
      estimatedTotalCost,
      byModel: byModelRows.map((r) => ({
        model: String(r.model),
        assistantMessages: Number(r.assistantMessages ?? 0),
        messagesWithTokenData: Number(r.messagesWithTokenData ?? 0),
        inputTokens: Number(r.inputTokens ?? 0),
        outputTokens: Number(r.outputTokens ?? 0),
        thoughtTokens: Number(r.thoughtTokens ?? 0),
        cachedTokens: Number(r.cachedTokens ?? 0),
        totalTokens: Number(r.totalTokens ?? 0),
      })),
      recentActivity: activityRows
        .map((r) => ({
          date: String(r.date),
          messages: Number(r.messages ?? 0),
          inputTokens: Number(r.inputTokens ?? 0),
          outputTokens: Number(r.outputTokens ?? 0),
        }))
        .reverse(),
    };
  }
}

function mapConversationRow(row: Record<string, unknown>): ConversationRow {
  return {
    id: String(row.id),
    title: String(row.title),
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
    messageCount: Number(row.messageCount ?? 0),
    lastMessagePreview:
      typeof row.lastMessagePreview === 'string' && row.lastMessagePreview.length > 0
        ? row.lastMessagePreview
        : null,
  };
}

function mapMessageRow(row: Record<string, unknown>): MessageRow {
  const rawJsonValid = row.jsonValid;
  return {
    id: String(row.id),
    conversationId: String(row.conversationId),
    role: row.role === 'assistant' ? 'assistant' : 'user',
    content: String(row.content),
    model: typeof row.model === 'string' ? row.model : null,
    responseFormat: row.responseFormat === 'json' ? 'json' : 'text',
    jsonValid: rawJsonValid === null || rawJsonValid === undefined ? null : Number(rawJsonValid) === 1,
    inputTokens: typeof row.inputTokens === 'number' ? row.inputTokens : null,
    outputTokens: typeof row.outputTokens === 'number' ? row.outputTokens : null,
    thoughtTokens: typeof row.thoughtTokens === 'number' ? row.thoughtTokens : null,
    cachedTokens: typeof row.cachedTokens === 'number' ? row.cachedTokens : null,
    totalTokens: typeof row.totalTokens === 'number' ? row.totalTokens : null,
    status:
      row.status === 'stopped' ? 'stopped' : row.status === 'error' ? 'error' : 'completed',
    errorMessage: typeof row.errorMessage === 'string' ? row.errorMessage : null,
    clientRequestId: typeof row.clientRequestId === 'string' ? row.clientRequestId : null,
    createdAt: String(row.createdAt),
  };
}
