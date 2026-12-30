import { supabase } from './supabase';
import type {
  ChatMessage,
  Conversation,
  HealthResponse,
  SettingsUpdatePayload,
  StreamCallbacks,
  SupportedModel,
  UsageSummary,
  WorkspaceSettings,
} from '../types/api';

async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const headers = new Headers(init.headers);
  if (data.session?.access_token) headers.set('Authorization', `Bearer ${data.session.access_token}`);
  return fetch(input, { ...init, headers });
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => null)) as { error?: string } | null;
  if (!response.ok) {
    throw new Error(data?.error || `Request failed with status ${response.status}.`);
  }
  return data as T;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await apiFetch('/api/health');
  return parseJsonResponse<HealthResponse>(res);
}

export async function fetchConversations(query = ''): Promise<Conversation[]> {
  const params = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
  const res = await apiFetch(`/api/conversations${params}`);
  const data = await parseJsonResponse<{ conversations: Conversation[] }>(res);
  return data.conversations;
}

export async function createConversation(title?: string): Promise<Conversation> {
  const res = await apiFetch('/api/conversations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(title ? { title } : {}),
  });
  const data = await parseJsonResponse<{ conversation: Conversation }>(res);
  return data.conversation;
}

export async function fetchConversationDetail(
  conversationId: string,
): Promise<{ conversation: Conversation; messages: ChatMessage[] }> {
  const res = await apiFetch(`/api/conversations/${encodeURIComponent(conversationId)}`);
  return parseJsonResponse<{ conversation: Conversation; messages: ChatMessage[] }>(res);
}

export async function renameConversation(
  conversationId: string,
  title: string,
): Promise<Conversation> {
  const res = await apiFetch(`/api/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  const data = await parseJsonResponse<{ conversation: Conversation }>(res);
  return data.conversation;
}

export async function deleteConversation(conversationId: string): Promise<void> {
  const res = await apiFetch(`/api/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'DELETE',
  });
  await parseJsonResponse<{ deleted: boolean }>(res);
}

export async function stopGeneration(conversationId: string): Promise<void> {
  await apiFetch(`/api/conversations/${encodeURIComponent(conversationId)}/stop`, {
    method: 'POST',
  }).catch(() => undefined);
}

export async function fetchSettings(): Promise<{
  settings: WorkspaceSettings;
  models: SupportedModel[];
}> {
  const res = await apiFetch('/api/settings');
  return parseJsonResponse<{ settings: WorkspaceSettings; models: SupportedModel[] }>(res);
}

export async function saveSettings(payload: SettingsUpdatePayload): Promise<WorkspaceSettings> {
  const res = await apiFetch('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ settings: WorkspaceSettings }>(res);
  return data.settings;
}

export async function fetchUsage(): Promise<UsageSummary> {
  const res = await apiFetch('/api/usage');
  const data = await parseJsonResponse<{ usage: UsageSummary }>(res);
  return data.usage;
}

export async function downloadConversationExport(
  conversationId: string,
  format: 'txt' | 'json',
  title: string,
): Promise<void> {
  const res = await apiFetch(
    `/api/conversations/${encodeURIComponent(conversationId)}/export?format=${format}`,
  );
  if (!res.ok) {
    const payload = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error || 'Failed to export conversation.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const safeSlug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'conversation';
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `nexora-${safeSlug}.${format}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export async function streamMessage(
  conversationId: string,
  payload: {
    content: string;
    clientRequestId?: string;
    retryUserMessageId?: string;
  },
  signal: AbortSignal,
  callbacks: StreamCallbacks,
): Promise<void> {
  const res = await apiFetch(`/api/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    const errPayload = (await res.json().catch(() => null)) as {
      error?: string;
      code?: string;
      retryable?: boolean;
    } | null;
    callbacks.onError({
      code: errPayload?.code,
      message: errPayload?.error || `Request failed with status ${res.status}.`,
      retryable: errPayload?.retryable ?? res.status >= 500,
    });
    return;
  }

  if (!res.body) {
    callbacks.onError({
      message: 'Streaming response body was unavailable.',
      retryable: true,
    });
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatchEvent = (rawBlock: string) => {
    const lines = rawBlock.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) {
      return;
    }
    const rawData = dataLines.join('\n');
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawData) as Record<string, unknown>;
    } catch {
      return;
    }

    if (eventName === 'start') {
      callbacks.onStart(parsed as Parameters<StreamCallbacks['onStart']>[0]);
    } else if (eventName === 'delta') {
      if (typeof parsed.text === 'string') {
        callbacks.onDelta(parsed.text);
      }
    } else if (eventName === 'done') {
      callbacks.onDone(parsed as Parameters<StreamCallbacks['onDone']>[0]);
    } else if (eventName === 'error') {
      callbacks.onError(parsed as Parameters<StreamCallbacks['onError']>[0]);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() ?? '';
      for (const block of blocks) {
        if (block.trim().length > 0) {
          dispatchEvent(block);
        }
      }
    }
    if (buffer.trim().length > 0) {
      dispatchEvent(buffer);
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return;
    }
    callbacks.onError({
      message: 'Connection interrupted while receiving the response. Please retry.',
      retryable: true,
    });
  } finally {
    reader.releaseLock();
  }
}
