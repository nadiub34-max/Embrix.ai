import type {
  ChatMessage,
  Conversation,
  ConverseResponse,
  ToolCapabilityStatus,
  UserProfile,
} from '../types/ai';

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token;
}

function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'EMBRIX',
    ...extra,
  };
  if (inMemoryAuthToken) {
    headers['Authorization'] = `Bearer ${inMemoryAuthToken}`;
  }
  return headers;
}

async function requestJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const headers = buildHeaders(
    isFormData ? undefined : { 'Content-Type': 'application/json' }
  );

  const response = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || data.message || `Request failed (${response.status})`) as Error & {
      status?: number;
      code?: string;
    };
    err.status = response.status;
    err.code = data.code;
    throw err;
  }
  return data as T;
}

export async function fetchHealth(): Promise<{ ok: boolean; capabilities: ToolCapabilityStatus }> {
  return requestJson('/api/health');
}

export async function fetchCurrentUser(): Promise<{ user: UserProfile | null }> {
  return requestJson('/api/auth/me');
}

export async function signUp(input: {
  name: string;
  email: string;
  password: string;
}): Promise<{ user: UserProfile; token: string }> {
  const res = await requestJson<{ user: UserProfile; token: string }>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  setAuthToken(res.token);
  return res;
}

export async function signIn(input: {
  email: string;
  password: string;
}): Promise<{ user: UserProfile; token: string }> {
  const res = await requestJson<{ user: UserProfile; token: string }>('/api/auth/signin', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  setAuthToken(res.token);
  return res;
}

export async function signOut(): Promise<void> {
  await requestJson('/api/auth/signout', { method: 'POST' });
  setAuthToken(null);
}

export async function updateProfile(input: { name: string; bio: string }): Promise<{ user: UserProfile }> {
  return requestJson('/api/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean }> {
  return requestJson('/api/auth/password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function listConversations(): Promise<{ conversations: Conversation[] }> {
  return requestJson('/api/conversations');
}

export async function upsertConversation(conversation: Conversation): Promise<{ conversation: Conversation }> {
  return requestJson('/api/conversations', {
    method: 'POST',
    body: JSON.stringify(conversation),
  });
}

export async function patchConversation(
  id: string,
  updates: { title?: string; saved?: boolean; messages?: ChatMessage[] }
): Promise<{ conversation: Conversation }> {
  return requestJson(`/api/conversations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
}

export async function deleteConversationApi(id: string): Promise<void> {
  await requestJson(`/api/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function sendConversationTurn(input: {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  pdfFile?: File | null;
}): Promise<ConverseResponse> {
  if (input.pdfFile) {
    const formData = new FormData();
    formData.append('messages', JSON.stringify(input.messages));
    formData.append('file', input.pdfFile);
    return requestJson('/api/ai/converse', {
      method: 'POST',
      body: formData,
    });
  }

  return requestJson('/api/ai/converse', {
    method: 'POST',
    body: JSON.stringify({ messages: input.messages }),
  });
}

export async function streamConversationTurn(
  input: {
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    pdfFile?: File | null;
  },
  callbacks: {
    onMeta?: (meta: { routedTool: string; suggestedTitle: string }) => void;
    onDelta: (chunk: string) => void;
    onDone: (result: ConverseResponse) => void;
  },
  options?: { signal?: AbortSignal }
): Promise<void> {
  const isFormData = Boolean(input.pdfFile);
  let body: BodyInit;
  if (input.pdfFile) {
    const formData = new FormData();
    formData.append('messages', JSON.stringify(input.messages));
    formData.append('file', input.pdfFile);
    body = formData;
  } else {
    body = JSON.stringify({ messages: input.messages });
  }

  let response: Response;
  try {
    response = await fetch('/api/ai/converse/stream', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders(isFormData ? undefined : { 'Content-Type': 'application/json' }),
      body,
      signal: options?.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new Error('Network error. Please check your internet connection and try again.');
  }

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error || `Request failed (${response.status})`);
  }

  if (!response.body) {
    const fallback = await sendConversationTurn(input);
    callbacks.onDone(fallback);
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let receivedDone = false;

  const processEventBlock = (rawEvent: string) => {
    let eventType = 'message';
    let dataStr = '';
    for (const line of rawEvent.split('\n')) {
      if (line.startsWith('event:')) {
        eventType = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataStr += line.slice(5).trim();
      }
    }

    if (!dataStr) return;

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(dataStr) as Record<string, unknown>;
    } catch {
      return;
    }

    if (eventType === 'meta') {
      if (typeof parsed.routedTool === 'string' && typeof parsed.suggestedTitle === 'string') {
        callbacks.onMeta?.({
          routedTool: parsed.routedTool,
          suggestedTitle: parsed.suggestedTitle,
        });
      }
    } else if (eventType === 'delta' && typeof parsed.text === 'string') {
      callbacks.onDelta(parsed.text);
    } else if (eventType === 'done') {
      receivedDone = true;
      callbacks.onDone(parsed as unknown as ConverseResponse);
    } else if (eventType === 'error') {
      throw new Error(typeof parsed.error === 'string' ? parsed.error : 'AI response error.');
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

    let boundary = buffer.indexOf('\n\n');
    while (boundary !== -1) {
      const rawEvent = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      processEventBlock(rawEvent);
      boundary = buffer.indexOf('\n\n');
    }
  }

  buffer += decoder.decode().replace(/\r\n/g, '\n');
  if (buffer.trim()) {
    processEventBlock(buffer);
  }

  if (!receivedDone) {
    throw new Error('Connection closed before the AI finished responding.');
  }
}

export async function buildWebsitePreview(input: {
  indexHtml: string;
  stylesCss: string;
  scriptJs: string;
}): Promise<{ previewHtml: string }> {
  return requestJson('/api/ai/website/preview', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

// Local persistent storage for guest sessions (always available immediately)
const LOCAL_CHATS_KEY = 'zyntriq_conversations_v2';

export function loadLocalConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(LOCAL_CHATS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalConversations(conversations: Conversation[]): void {
  let list = conversations.slice(0, 40);
  while (list.length > 0) {
    try {
      localStorage.setItem(LOCAL_CHATS_KEY, JSON.stringify(list));
      return;
    } catch {
      list = list.slice(0, Math.max(0, list.length - 5));
    }
  }
}
