import type {
  ChatMessage,
  Conversation,
  ConverseResponse,
  ImageArtifact,
  ToolCapabilityStatus,
  UserProfile,
} from '../types/ai';

export type ApiErrorCategory =
  | 'offline'
  | 'network'
  | 'timeout'
  | 'auth'
  | 'quota'
  | 'server'
  | 'routing'
  | 'client'
  | 'aborted';

export class ApiClientError extends Error {
  status?: number;
  code?: string;
  category: ApiErrorCategory;

  constructor(
    message: string,
    options: { status?: number; code?: string; category: ApiErrorCategory }
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = options.status;
    this.code = options.code;
    this.category = options.category;
  }
}

const REQUEST_TIMEOUT_MS = 25_000;
const CONVERSE_TIMEOUT_MS = 75_000;
const IMAGE_TIMEOUT_MS = 60_000;
const STREAM_IDLE_TIMEOUT_MS = 45_000;

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token;
}

function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'PAKMIND',
    ...extra,
  };
  if (inMemoryAuthToken) {
    headers['Authorization'] = `Bearer ${inMemoryAuthToken}`;
  }
  return headers;
}

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  return (err as { name?: string }).name === 'AbortError';
}

function createLinkedController(
  externalSignal?: AbortSignal,
  timeoutMs?: number
): {
  controller: AbortController;
  didTimeout: () => boolean;
  resetTimeout: () => void;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const startTimer = () => {
    if (timer) clearTimeout(timer);
    if (timeoutMs && timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
    }
  };

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  startTimer();

  return {
    controller,
    didTimeout: () => timedOut,
    resetTimeout: startTimer,
    cleanup: () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

function classifyNetworkFailure(err: unknown, timedOut: boolean): ApiClientError {
  if (err instanceof ApiClientError) return err;

  if (timedOut) {
    return new ApiClientError(
      'Request timed out before the server responded. Please try again.',
      { status: 504, code: 'TIMEOUT', category: 'timeout' }
    );
  }

  if (isAbortError(err)) {
    return new ApiClientError('Request cancelled.', {
      status: 499,
      code: 'ABORTED',
      category: 'aborted',
    });
  }

  const isOffline =
    typeof navigator !== 'undefined' && 'onLine' in navigator && navigator.onLine === false;
  if (isOffline) {
    return new ApiClientError(
      'You appear to be offline. Check your connection and try again.',
      { code: 'OFFLINE', category: 'offline' }
    );
  }

  return new ApiClientError(
    'Could not reach the PakMind.Ai server. The backend may be restarting, temporarily unavailable, or blocked by a proxy/CORS policy.',
    { code: 'SERVER_UNREACHABLE', category: 'network' }
  );
}

function buildHttpError(
  status: number,
  serverMessage?: string,
  code?: string
): ApiClientError {
  const cleanMsg = serverMessage?.trim();

  if (status === 401 || status === 403) {
    return new ApiClientError(
      cleanMsg ||
        `Authentication failed (HTTP ${status}). Please check your sign-in session or server API key.`,
      { status, code: code || 'AUTH_ERROR', category: 'auth' }
    );
  }

  if (status === 429) {
    return new ApiClientError(
      cleanMsg || 'AI usage quota was reached (HTTP 429). Please wait a moment and try again.',
      { status, code: code || 'QUOTA_EXCEEDED', category: 'quota' }
    );
  }

  if (status === 405) {
    return new ApiClientError(
      cleanMsg ||
        'Backend endpoint rejected POST request (HTTP 405). Verify Cloudflare Worker routing (run_worker_first for /api/*).',
      { status, code: code || 'METHOD_NOT_ALLOWED', category: 'routing' }
    );
  }

  if (status === 504 || status === 524) {
    return new ApiClientError(
      cleanMsg || `The server timed out while waiting for the AI response (HTTP ${status}). Please try again.`,
      { status, code: code || 'TIMEOUT', category: 'timeout' }
    );
  }

  if (status >= 500) {
    return new ApiClientError(
      cleanMsg || `Server error (HTTP ${status}). Please try again in a moment.`,
      { status, code: code || 'SERVER_ERROR', category: 'server' }
    );
  }

  return new ApiClientError(cleanMsg || `Request failed (HTTP ${status}).`, {
    status,
    code: code || 'REQUEST_FAILED',
    category: 'client',
  });
}

async function readErrorBody(response: Response): Promise<{ message?: string; code?: string }> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();

  if (contentType.includes('application/json')) {
    const data = (await response.json().catch(() => null)) as {
      error?: string;
      message?: string;
      code?: string;
    } | null;
    if (data && typeof data === 'object') {
      return {
        message: typeof data.error === 'string' ? data.error : typeof data.message === 'string' ? data.message : undefined,
        code: typeof data.code === 'string' ? data.code : undefined,
      };
    }
    return {};
  }

  const text = await response.text().catch(() => '');
  const trimmed = text.trim();
  if (!trimmed) return {};
  if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html')) {
    if (response.status === 405) {
      return {
        message: 'Static hosting blocked POST /api request (HTTP 405). Ensure your Cloudflare Worker serves /api/*.',
        code: 'METHOD_NOT_ALLOWED',
      };
    }
    return {
      message: `Server returned an HTML error page (HTTP ${response.status}). Check your backend deployment logs.`,
      code: 'HTML_ERROR_RESPONSE',
    };
  }
  return { message: trimmed.slice(0, 240) };
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const headers = buildHeaders(
    isFormData ? undefined : { 'Content-Type': 'application/json' }
  );
  const linked = createLinkedController(options.signal ?? undefined, timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      credentials: 'same-origin',
      headers: {
        ...headers,
        ...(options.headers as Record<string, string> | undefined),
      },
      signal: linked.controller.signal,
    });

    if (!response.ok) {
      const parsedErr = await readErrorBody(response);
      throw buildHttpError(response.status, parsedErr.message, parsedErr.code);
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      throw new ApiClientError(
        'Server did not return JSON. Check that /api/* routes are handled by your backend or Cloudflare Worker.',
        { status: response.status, code: 'INVALID_API_RESPONSE', category: 'routing' }
      );
    }

    return (await response.json()) as T;
  } catch (err) {
    throw classifyNetworkFailure(err, linked.didTimeout());
  } finally {
    linked.cleanup();
  }
}

export async function fetchHealth(): Promise<{ ok: boolean; capabilities: ToolCapabilityStatus }> {
  return requestJson('/api/health', {}, 10_000);
}

export async function fetchCurrentUser(): Promise<{ user: UserProfile | null }> {
  return requestJson('/api/auth/me', {}, 10_000);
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

export async function sendConversationTurn(
  input: {
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    file?: File | null;
    pdfFile?: File | null;
  },
  options?: { signal?: AbortSignal }
): Promise<ConverseResponse> {
  const attached = input.file || input.pdfFile || null;
  if (attached) {
    const formData = new FormData();
    formData.append('messages', JSON.stringify(input.messages));
    formData.append('file', attached);
    return requestJson(
      '/api/ai/converse',
      {
        method: 'POST',
        body: formData,
        signal: options?.signal,
      },
      CONVERSE_TIMEOUT_MS
    );
  }

  return requestJson(
    '/api/ai/converse',
    {
      method: 'POST',
      body: JSON.stringify({ messages: input.messages }),
      signal: options?.signal,
    },
    CONVERSE_TIMEOUT_MS
  );
}

export async function generateImageApi(
  input: {
    prompt: string;
    aspectRatio?: '1:1' | '16:9' | '4:3' | '3:4';
    style?: string;
  },
  options?: { signal?: AbortSignal }
): Promise<{
  ok: boolean;
  image: ImageArtifact;
  error?: string;
  code?: string;
}> {
  const linked = createLinkedController(options?.signal, IMAGE_TIMEOUT_MS);

  try {
    const response = await fetch('/api/ai/image', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(input),
      signal: linked.controller.signal,
    });

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      const parsedErr = await readErrorBody(response);
      const httpErr = buildHttpError(response.status, parsedErr.message, parsedErr.code);
      return {
        ok: false,
        image: {
          connected: false,
          prompt: input.prompt,
          style: input.style || 'Natural',
          aspectRatio: input.aspectRatio || '1:1',
          errorCode: httpErr.code,
          message: httpErr.message,
        },
        error: httpErr.message,
        code: httpErr.code,
      };
    }

    const data = (await response.json().catch(() => ({}))) as {
      image?: ImageArtifact;
      error?: string;
      code?: string;
    };

    if (response.ok && data.image?.connected && data.image.imageDataUrl) {
      return { ok: true, image: data.image };
    }

    const httpErr = buildHttpError(
      response.status || 500,
      data.image?.message || data.error,
      data.image?.errorCode || data.code
    );

    const fallbackImage: ImageArtifact = data.image || {
      connected: false,
      prompt: input.prompt,
      style: input.style || 'Natural',
      aspectRatio: input.aspectRatio || '1:1',
      errorCode: httpErr.code,
      message: httpErr.message,
    };

    return {
      ok: false,
      image: fallbackImage,
      error: fallbackImage.message || httpErr.message,
      code: fallbackImage.errorCode || httpErr.code,
    };
  } catch (err) {
    throw classifyNetworkFailure(err, linked.didTimeout());
  } finally {
    linked.cleanup();
  }
}

export async function streamConversationTurn(
  input: {
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    file?: File | null;
    pdfFile?: File | null;
  },
  callbacks: {
    onMeta?: (meta: { routedTool: string; suggestedTitle: string }) => void;
    onDelta: (chunk: string) => void;
    onDone: (result: ConverseResponse) => void;
  },
  options?: { signal?: AbortSignal }
): Promise<void> {
  const attached = input.file || input.pdfFile || null;
  const isFormData = Boolean(attached);
  let body: BodyInit;
  if (attached) {
    const formData = new FormData();
    formData.append('messages', JSON.stringify(input.messages));
    formData.append('file', attached);
    body = formData;
  } else {
    body = JSON.stringify({ messages: input.messages });
  }

  const linked = createLinkedController(options?.signal, STREAM_IDLE_TIMEOUT_MS);
  let receivedAnyDelta = false;
  let receivedDone = false;
  let receivedServerError = false;

  try {
    let response: Response;
    try {
      response = await fetch('/api/ai/converse/stream', {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildHeaders(isFormData ? undefined : { 'Content-Type': 'application/json' }),
        body,
        signal: linked.controller.signal,
      });
    } catch (err) {
      throw classifyNetworkFailure(err, linked.didTimeout());
    }

    if (!response.ok) {
      const parsedErr = await readErrorBody(response);
      throw buildHttpError(response.status, parsedErr.message, parsedErr.code);
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('text/event-stream')) {
      // If a proxy returned JSON directly or SPA HTML instead of SSE, handle accurately
      if (contentType.includes('application/json')) {
        const direct = (await response.json()) as ConverseResponse;
        if (direct?.reply) {
          callbacks.onDone(direct);
          return;
        }
      }
      throw new ApiClientError(
        'Streaming endpoint did not return an event stream. Verify Cloudflare Worker routing for /api/ai/converse/stream.',
        { status: response.status, code: 'INVALID_STREAM_RESPONSE', category: 'routing' }
      );
    }

    if (!response.body) {
      const fallback = await sendConversationTurn(input, { signal: options?.signal });
      callbacks.onDone(fallback);
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const processEventBlock = (rawEvent: string) => {
      let eventType = 'message';
      let dataStr = '';
      for (const line of rawEvent.split('\n')) {
        if (!line || line.startsWith(':')) {
          // Ignore SSE keepalive/connected comment lines
          continue;
        }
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
        receivedAnyDelta = true;
        callbacks.onDelta(parsed.text);
      } else if (eventType === 'done') {
        receivedDone = true;
        callbacks.onDone(parsed as unknown as ConverseResponse);
      } else if (eventType === 'error') {
        receivedServerError = true;
        const status = typeof parsed.status === 'number' ? parsed.status : 500;
        const code = typeof parsed.code === 'string' ? parsed.code : undefined;
        const msg = typeof parsed.error === 'string' ? parsed.error : undefined;
        throw buildHttpError(status, msg, code);
      }
    };

    try {
      while (true) {
        linked.resetTimeout();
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
    } catch (err) {
      if (err instanceof ApiClientError) throw err;
      throw classifyNetworkFailure(err, linked.didTimeout());
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // ignore release error
      }
    }

    if (!receivedDone) {
      // Single automatic fallback to non-streaming POST /api/ai/converse if stream closed before sending any text
      if (!receivedAnyDelta && !receivedServerError && !options?.signal?.aborted) {
        const fallback = await sendConversationTurn(input, { signal: options?.signal });
        callbacks.onDone(fallback);
        return;
      }
      throw new ApiClientError(
        'The response stream ended before finishing. Partial text was kept—tap Retry to continue.',
        { status: 502, code: 'STREAM_INTERRUPTED', category: 'network' }
      );
    }
  } finally {
    linked.cleanup();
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

function stripMediaPayloads(conv: Conversation): Conversation {
  return {
    ...conv,
    messages: conv.messages.map((m) => ({
      ...m,
      attachment: m.attachment ? { ...m.attachment, previewDataUrl: undefined } : undefined,
      image: m.image
        ? {
            ...m.image,
            imageDataUrl: undefined,
          }
        : undefined,
    })),
  };
}

export function saveLocalConversations(conversations: Conversation[]): void {
  const list = conversations.slice(0, 40);
  try {
    localStorage.setItem(LOCAL_CHATS_KEY, JSON.stringify(list));
    return;
  } catch {
    // Quota exceeded — strip large image payloads from older chats first so text history stays intact
  }

  const strippedOlder = list.map((conv, idx) => (idx >= 3 ? stripMediaPayloads(conv) : conv));
  try {
    localStorage.setItem(LOCAL_CHATS_KEY, JSON.stringify(strippedOlder));
    return;
  } catch {
    // Still too large — strip media payloads from all chats while keeping text history
  }

  let strippedAll = list.map(stripMediaPayloads);
  while (strippedAll.length > 0) {
    try {
      localStorage.setItem(LOCAL_CHATS_KEY, JSON.stringify(strippedAll));
      return;
    } catch {
      strippedAll = strippedAll.slice(0, Math.max(0, strippedAll.length - 5));
    }
  }
}
