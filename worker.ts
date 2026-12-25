import {
  hasConfiguredGeminiKey,
  isWebSearchEnabled,
  normalizeAiError,
  readEnvValue,
  type AiRuntimeEnv,
} from './server/ai/client.ts';
import {
  LIVE_INPUT_MIME,
  LIVE_MAX_CLIENT_MESSAGE_BYTES,
  LIVE_MODEL,
  LIVE_SESSION_MAX_DURATION_MS,
  LIVE_SYSTEM_INSTRUCTION,
  classifyLiveError,
  isAllowedLiveOrigin,
  isValidPcmBase64,
  resolveLiveVoice,
} from './server/ai/liveConfig.ts';
import {
  MAX_IMAGE_BYTES,
  MAX_PDF_BYTES,
  detectExtensionKind,
  formatFileSize,
  validateAttachmentUpload,
} from './server/ai/fileValidation.ts';
import { imageProvider } from './server/ai/providers/imageProvider.ts';
import {
  assemblePreviewHtml,
  converseStream,
  converseWithAssistant,
  sanitizeTurns,
  type ChatTurnInput,
  type FileInput,
} from './server/ai/providers/textProvider.ts';
import type { ChatMessage, UserProfile } from './src/types/ai.ts';

interface AssetsFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

interface CfWebSocketLike {
  accept(): void;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
  addEventListener(type: 'close', listener: (event: { code?: number; reason?: string }) => void): void;
  addEventListener(type: 'error', listener: (event: unknown) => void): void;
}

type CfWebSocketPairCtor = new () => { 0: CfWebSocketLike; 1: CfWebSocketLike };

export interface Env extends AiRuntimeEnv {
  ASSETS: AssetsFetcher;
  SESSION_SECRET?: string;
  ALLOWED_ORIGINS?: string;
  EMBRIX_KV?: KVNamespaceLike;
}

interface StoredUser {
  id: string;
  name: string;
  email: string;
  bio: string;
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredConversation {
  id: string;
  userId: string;
  title: string;
  saved: boolean;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

interface SessionPayload {
  uid: string;
  exp: number;
}

const SESSION_COOKIE = 'zyntriq_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const PBKDF2_ITERATIONS = 100_000;
const VALID_ASPECT_RATIOS = new Set(['1:1', '16:9', '4:3', '3:4']);

let ephemeralSecret: string | null = null;

function getSessionSecret(env: Env): string {
  if (env.SESSION_SECRET && env.SESSION_SECRET.trim().length >= 16) {
    return env.SESSION_SECRET.trim();
  }
  if (!ephemeralSecret) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    ephemeralSecret = bytesToHex(bytes);
  }
  return ephemeralSecret;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    const val = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(val)) return new Uint8Array(0);
    out[i] = val;
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function hashPassword(
  password: string,
  existingSalt?: string
): Promise<{ hash: string; salt: string }> {
  const encoder = new TextEncoder();
  const saltBytes = existingSalt
    ? new Uint8Array(hexToBytes(existingSalt))
    : crypto.getRandomValues(new Uint8Array(16));
  const saltHex = existingSalt || bytesToHex(saltBytes);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return { hash: bytesToHex(new Uint8Array(bits)), salt: saltHex };
}

async function verifyPassword(password: string, hash: string, salt: string): Promise<boolean> {
  const { hash: candidate } = await hashPassword(password, salt);
  return constantTimeEqual(hexToBytes(candidate), hexToBytes(hash));
}

async function hmacSign(data: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(data));
  return bytesToBase64Url(new Uint8Array(sig));
}

async function signSessionToken(userId: string, env: Env): Promise<string> {
  const payload: SessionPayload = {
    uid: userId,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await hmacSign(encoded, getSessionSecret(env));
  return `${encoded}.${sig}`;
}

async function verifySessionToken(token: string, env: Env): Promise<SessionPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = await hmacSign(encoded, getSessionSecret(env));
  const encoder = new TextEncoder();
  if (!constantTimeEqual(encoder.encode(sig), encoder.encode(expectedSig))) {
    return null;
  }

  try {
    const json = new TextDecoder().decode(base64UrlToBytes(encoded));
    const parsed = JSON.parse(json) as SessionPayload;
    if (!parsed.uid || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function sessionCookieHeader(token: string): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${Math.floor(
    SESSION_TTL_MS / 1000
  )}; HttpOnly; Secure; SameSite=None; Partitioned`;
}

function clearSessionCookieHeader(): string {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`;
}

function toPublicUser(user: StoredUser): UserProfile {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    bio: user.bio,
    createdAt: user.createdAt,
  };
}

function getAllowedOrigins(env: Env): string[] {
  if (!env.ALLOWED_ORIGINS) return [];
  return env.ALLOWED_ORIGINS.split(',')
    .map((o) => o.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);
}

function isAllowedOrigin(origin: string, request: Request, requestUrl: URL, env: Env): boolean {
  const normalized = origin.replace(/\/+$/, '').toLowerCase();
  if (normalized === requestUrl.origin.toLowerCase()) return true;
  const rawForwardedHost = request.headers.get('X-Forwarded-Host') || '';
  const forwardedHost = rawForwardedHost.split(',')[0].trim().toLowerCase();
  const hostHeader = (forwardedHost || request.headers.get('Host') || '').toLowerCase();
  if (hostHeader) {
    try {
      if (new URL(normalized).host.toLowerCase() === hostHeader) {
        return true;
      }
    } catch {
      // ignore malformed origin
    }
  }
  return getAllowedOrigins(env).includes(normalized);
}

function buildCorsHeaders(request: Request, env: Env): Headers {
  const headers = new Headers();
  const origin = request.headers.get('Origin');
  let requestUrl: URL | null = null;
  try {
    requestUrl = new URL(request.url);
  } catch {
    requestUrl = null;
  }

  if (origin && requestUrl && isAllowedOrigin(origin, request, requestUrl, env)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Credentials', 'true');
    headers.set('Vary', 'Origin');
  }

  headers.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  headers.set('Access-Control-Expose-Headers', 'Allow, Content-Type');
  headers.set('Access-Control-Max-Age', '86400');
  return headers;
}

function jsonResponse(
  data: unknown,
  status: number,
  corsHeaders: Headers,
  extraHeaders?: Record<string, string>
): Response {
  const headers = new Headers(corsHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  if (status >= 400 && !headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'no-store');
  }
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function methodNotAllowed(allowed: string[], corsHeaders: Headers): Response {
  const allowValue = Array.from(new Set([...allowed, 'OPTIONS'])).join(', ');
  return jsonResponse(
    { error: `Method Not Allowed. Use ${allowed.join(' or ')}.` },
    405,
    corsHeaders,
    { Allow: allowValue }
  );
}

function verifyCsrfOnCookieMutation(request: Request, env: Env): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const xRequestedWith = request.headers.get('X-Requested-With');
  if (xRequestedWith === 'PAKMIND' || xRequestedWith === 'EMBRIX' || xRequestedWith === 'ZYNTRIQ') {
    return true;
  }
  const origin = request.headers.get('Origin');
  if (!origin) return false;
  return isAllowedOrigin(origin, request, new URL(request.url), env);
}

function mapImageErrorStatus(code?: string): number {
  switch (code) {
    case 'BILLING_REQUIRED':
      return 429;
    case 'API_KEY_INVALID':
      return 403;
    case 'AI_NOT_CONFIGURED':
      return 503;
    case 'MODEL_NOT_FOUND':
      return 404;
    case 'SAFETY_BLOCKED':
      return 400;
    default:
      return 502;
  }
}

function normalizeMessages(raw: unknown): ChatTurnInput[] {
  return sanitizeTurns(raw);
}

async function parseConversePayload(request: Request): Promise<
  | {
      ok: true;
      messages: ChatTurnInput[];
      attachment?: FileInput;
    }
  | { ok: false; status: number; error: string }
> {
  const contentType = (request.headers.get('content-type') || '').toLowerCase();

  if (contentType.includes('multipart/form-data')) {
    const contentLength = Number(request.headers.get('content-length') || '0');
    if (contentLength > MAX_PDF_BYTES + 2 * 1024 * 1024) {
      return {
        ok: false,
        status: 413,
        error: `Upload is too large (${formatFileSize(contentLength)}). Maximum supported size is 25 MB for PDFs and 10 MB for images.`,
      };
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return {
        ok: false,
        status: 413,
        error:
          'Could not read this file upload. Large files near 25 MB may exceed Cloudflare Worker memory limits—try a smaller file or compress the PDF.',
      };
    }

    const rawMessages = formData.get('messages');
    let parsedMessages: unknown = [];
    if (typeof rawMessages === 'string' && rawMessages.trim()) {
      try {
        parsedMessages = JSON.parse(rawMessages);
      } catch {
        return { ok: false, status: 400, error: 'Invalid messages payload.' };
      }
    }
    const messages = normalizeMessages(parsedMessages);

    const fileEntry = formData.get('file');
    let attachment: FileInput | undefined;

    if (fileEntry && typeof fileEntry !== 'string') {
      const file = fileEntry as File;
      const detected = detectExtensionKind(file.name || '', file.type || '');
      if (!detected) {
        return {
          ok: false,
          status: 400,
          error:
            'Unsupported file type. Upload a PDF (.pdf) or an image (.jpg, .jpeg, .png, .webp).',
        };
      }
      if (detected.kind === 'pdf' && file.size > MAX_PDF_BYTES) {
        return {
          ok: false,
          status: 413,
          error: `PDF file is too large (${formatFileSize(file.size)}). Maximum supported size is 25 MB.`,
        };
      }
      if (detected.kind === 'image' && file.size > MAX_IMAGE_BYTES) {
        return {
          ok: false,
          status: 413,
          error: `Image file is too large (${formatFileSize(file.size)}). Maximum supported image size is 10 MB.`,
        };
      }

      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(await file.arrayBuffer());
      } catch {
        return {
          ok: false,
          status: 413,
          error:
            'Could not load this file into Worker memory. Large files near 25 MB may exceed Cloudflare Worker limits—try compressing the PDF.',
        };
      }
      const validation = validateAttachmentUpload({
        filename: file.name || '',
        mimeType: file.type || '',
        bytes,
      });
      if (!validation.ok) {
        return { ok: false, status: validation.status, error: validation.error };
      }

      attachment = {
        bytes,
        filename: validation.filename,
        sizeBytes: bytes.byteLength,
        kind: validation.kind,
        mimeType: validation.mimeType,
      };
    }

    const hasUserContent = messages.some((m) => m.role === 'user' && m.content.trim().length > 0);
    if (!hasUserContent && !attachment) {
      return {
        ok: false,
        status: 400,
        error: 'Please enter a message or attach a PDF or image file.',
      };
    }

    return { ok: true, messages, attachment };
  }

  let body: { messages?: unknown };
  try {
    body = (await request.json()) as { messages?: unknown };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }

  const messages = normalizeMessages(body?.messages);
  const hasUserContent = messages.some((m) => m.role === 'user' && m.content.trim().length > 0);
  if (!hasUserContent) {
    return {
      ok: false,
      status: 400,
      error: 'Please enter a message or attach a PDF or image file.',
    };
  }

  return { ok: true, messages };
}

// --- Optional KV Storage Helpers (for accounts & cloud chat history on Workers) ---
async function kvGetUserById(kv: KVNamespaceLike, id: string): Promise<StoredUser | null> {
  const raw = await kv.get(`user:id:${id}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredUser;
  } catch {
    return null;
  }
}

async function kvGetUserByEmail(kv: KVNamespaceLike, email: string): Promise<StoredUser | null> {
  const id = await kv.get(`user:email:${email.trim().toLowerCase()}`);
  if (!id) return null;
  return kvGetUserById(kv, id);
}

async function kvSaveUser(kv: KVNamespaceLike, user: StoredUser): Promise<void> {
  await kv.put(`user:id:${user.id}`, JSON.stringify(user));
  await kv.put(`user:email:${user.email.trim().toLowerCase()}`, user.id);
}

async function kvListConversations(
  kv: KVNamespaceLike,
  userId: string
): Promise<StoredConversation[]> {
  const raw = await kv.get(`convs:user:${userId}`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as StoredConversation[]).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  } catch {
    return [];
  }
}

async function kvSaveConversations(
  kv: KVNamespaceLike,
  userId: string,
  conversations: StoredConversation[]
): Promise<void> {
  await kv.put(`convs:user:${userId}`, JSON.stringify(conversations));
}

async function extractAuthUser(request: Request, env: Env): Promise<StoredUser | null> {
  if (!env.EMBRIX_KV) return null;

  const authHeader = request.headers.get('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const payload = await verifySessionToken(token, env);
    if (payload) {
      return kvGetUserById(env.EMBRIX_KV, payload.uid);
    }
  }

  const cookies = parseCookies(request.headers.get('Cookie'));
  const cookieToken = cookies[SESSION_COOKIE];
  if (cookieToken) {
    if (!verifyCsrfOnCookieMutation(request, env)) {
      return null;
    }
    const payload = await verifySessionToken(cookieToken, env);
    if (payload) {
      return kvGetUserById(env.EMBRIX_KV, payload.uid);
    }
  }

  return null;
}

async function handleApiRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const corsHeaders = buildCorsHeaders(request, env);

  // Normalize trailing slashes on /api/* (e.g. /api/ai/converse/stream/ -> /api/ai/converse/stream)
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  // --- Health & Capabilities ---
  if (pathname === '/api/health') {
    if (method !== 'GET' && method !== 'HEAD') {
      return methodNotAllowed(['GET', 'HEAD'], corsHeaders);
    }
    let hasGeminiKey = false;
    let imageConnected = false;
    let webSearch = false;
    try {
      hasGeminiKey = hasConfiguredGeminiKey(env);
      imageConnected = imageProvider.isConnected(env);
      webSearch = isWebSearchEnabled(env);
    } catch (err) {
      console.error('PakMind.Ai Worker health warning:', err instanceof Error ? err.message : err);
    }
    return jsonResponse(
      {
        ok: true,
        runtime: 'cloudflare-workers',
        capabilities: {
          chat: hasGeminiKey,
          router: hasGeminiKey,
          website: hasGeminiKey,
          code: hasGeminiKey,
          writer: hasGeminiKey,
          pdf: hasGeminiKey,
          image: imageConnected,
          imageModel: imageProvider.model,
          webSearch,
          liveVoice: hasGeminiKey,
        },
        storage: {
          accounts: Boolean(env.EMBRIX_KV),
        },
      },
      200,
      corsHeaders,
      { 'Cache-Control': 'no-store' }
    );
  }

  // --- Real-Time Gemini Live Voice WebSocket Proxy ---
  if (pathname === '/api/live') {
    const upgradeHeader = (request.headers.get('Upgrade') || '').toLowerCase();
    if (upgradeHeader !== 'websocket') {
      return jsonResponse(
        { error: 'WebSocket upgrade required for Live Voice.', code: 'UPGRADE_REQUIRED' },
        426,
        corsHeaders
      );
    }

    const origin = request.headers.get('Origin');
    const hostHeader = request.headers.get('X-Forwarded-Host') || request.headers.get('Host');
    if (!isAllowedLiveOrigin(origin, hostHeader, getAllowedOrigins(env))) {
      return jsonResponse({ error: 'Invalid request origin.', code: 'FORBIDDEN' }, 403, corsHeaders);
    }

    const apiKey = readEnvValue('GEMINI_API_KEY', env);
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return jsonResponse(
        {
          error: 'Live Voice is not configured yet. Set GEMINI_API_KEY as a Cloudflare Worker secret.',
          code: 'AI_NOT_CONFIGURED',
        },
        503,
        corsHeaders
      );
    }

    const PairCtor = (globalThis as unknown as { WebSocketPair?: CfWebSocketPairCtor })
      .WebSocketPair;
    if (!PairCtor) {
      return jsonResponse(
        { error: 'WebSocket runtime unavailable.', code: 'WS_UNAVAILABLE' },
        501,
        corsHeaders
      );
    }

    const voiceName = resolveLiveVoice(url.searchParams.get('voice'));
    const upstreamUrl = `https://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(
      apiKey
    )}`;

    let upstreamResponse: Response & { webSocket?: CfWebSocketLike };
    const handshakeAbort = new AbortController();
    const handshakeTimer = setTimeout(() => handshakeAbort.abort(), 15_000);
    try {
      upstreamResponse = (await fetch(upstreamUrl, {
        headers: {
          Upgrade: 'websocket',
          'User-Agent': 'aistudio-build',
        },
        signal: handshakeAbort.signal,
      })) as Response & { webSocket?: CfWebSocketLike };
    } catch {
      return jsonResponse(
        { error: 'Could not reach the Gemini Live service.', code: 'LIVE_UPSTREAM_ERROR' },
        502,
        corsHeaders
      );
    } finally {
      clearTimeout(handshakeTimer);
    }

    const upstreamWs = upstreamResponse.webSocket;
    if (upstreamResponse.status !== 101 || !upstreamWs) {
      await upstreamResponse.body?.cancel().catch(() => undefined);
      return jsonResponse(
        {
          error: 'Gemini Live WebSocket handshake failed. Verify your GEMINI_API_KEY secret.',
          code: 'LIVE_HANDSHAKE_FAILED',
        },
        502,
        corsHeaders
      );
    }

    const pair = new PairCtor();
    const clientWs = pair[0];
    const serverWs = pair[1];
    serverWs.accept();
    upstreamWs.accept();

    const decoder = new TextDecoder();
    const LIVE_SETUP_TIMEOUT_MS = 15_000;
    const LIVE_IDLE_TIMEOUT_MS = 5 * 60_000;
    let closed = false;
    let setupTimer: ReturnType<typeof setTimeout> | null = null;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    let maxDurationTimer: ReturnType<typeof setTimeout> | null = null;

    const clearLiveTimers = () => {
      if (setupTimer !== null) {
        clearTimeout(setupTimer);
        setupTimer = null;
      }
      if (idleTimer !== null) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
      if (maxDurationTimer !== null) {
        clearTimeout(maxDurationTimer);
        maxDurationTimer = null;
      }
    };

    const sendClient = (payload: Record<string, unknown>) => {
      if (closed) return;
      try {
        serverWs.send(JSON.stringify(payload));
      } catch {
        closed = true;
        clearLiveTimers();
      }
    };

    const closeBoth = (code = 1000, reason = 'Session ended') => {
      if (closed) return;
      closed = true;
      clearLiveTimers();
      try {
        upstreamWs.close(code, reason);
      } catch {
        // ignore
      }
      try {
        serverWs.close(code, reason);
      } catch {
        // ignore
      }
    };

    const resetIdleTimer = () => {
      if (idleTimer !== null) {
        clearTimeout(idleTimer);
      }
      idleTimer = setTimeout(() => {
        sendClient({
          type: 'error',
          code: 'LIVE_IDLE_TIMEOUT',
          message: 'Live Voice closed after being idle. Tap Live Voice to start again.',
          fatal: true,
        });
        closeBoth(1000, 'Idle timeout');
      }, LIVE_IDLE_TIMEOUT_MS);
    };

    setupTimer = setTimeout(() => {
      setupTimer = null;
      sendClient({
        type: 'error',
        code: 'LIVE_SETUP_TIMEOUT',
        message: 'Live Voice took too long to connect. Please try again.',
        fatal: false,
      });
      closeBoth(1011, 'Setup timeout');
    }, LIVE_SETUP_TIMEOUT_MS);

    maxDurationTimer = setTimeout(() => {
      maxDurationTimer = null;
      sendClient({
        type: 'error',
        code: 'SESSION_LIMIT',
        message: 'Live Voice session reached the 30-minute limit. Tap Live Voice to start again.',
        fatal: true,
      });
      closeBoth(1000, 'Session limit');
    }, LIVE_SESSION_MAX_DURATION_MS);

    resetIdleTimer();

    const handleUpstreamText = (text: string) => {
      if (closed || !text) return;
      resetIdleTimer();

      let message: {
        setupComplete?: unknown;
        serverContent?: {
          inputTranscription?: { text?: string };
          outputTranscription?: { text?: string };
          modelTurn?: {
            parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }>;
          };
          interrupted?: boolean;
          interactionStatus?: string;
          turnComplete?: boolean;
        };
      };
      try {
        message = JSON.parse(text);
      } catch {
        return;
      }

      if (message.setupComplete) {
        if (setupTimer !== null) {
          clearTimeout(setupTimer);
          setupTimer = null;
        }
        sendClient({ type: 'ready', voice: voiceName, model: LIVE_MODEL });
      }

      const content = message.serverContent;
      if (!content) return;

      if (content.inputTranscription?.text) {
        sendClient({ type: 'inputTranscript', text: content.inputTranscription.text });
      }
      if (content.outputTranscription?.text) {
        sendClient({ type: 'outputTranscript', text: content.outputTranscription.text });
      }
      if (Array.isArray(content.modelTurn?.parts)) {
        for (const part of content.modelTurn.parts) {
          if (part.inlineData?.data) {
            sendClient({
              type: 'audio',
              data: part.inlineData.data,
              mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
            });
          }
        }
      }
      if (content.interrupted) {
        sendClient({ type: 'interrupted' });
      }
      if (content.interactionStatus) {
        sendClient({ type: 'status', interactionStatus: content.interactionStatus });
      }
      if (content.turnComplete) {
        sendClient({ type: 'turnComplete' });
      }
    };

    upstreamWs.addEventListener('message', (event) => {
      if (closed) return;
      if (typeof event.data === 'string') {
        handleUpstreamText(event.data);
      } else if (event.data instanceof ArrayBuffer) {
        handleUpstreamText(decoder.decode(event.data));
      } else if (ArrayBuffer.isView(event.data)) {
        handleUpstreamText(decoder.decode(event.data));
      } else if (typeof Blob !== 'undefined' && event.data instanceof Blob) {
        void event.data
          .arrayBuffer()
          .then((buf) => {
            if (!closed) {
              handleUpstreamText(decoder.decode(buf));
            }
          })
          .catch(() => {
            // ignore malformed blob frame
          });
      }
    });

    upstreamWs.addEventListener('close', (event) => {
      if (closed) return;
      const code = Number(event?.code || 0);
      const reason = typeof event?.reason === 'string' ? event.reason : '';
      if (code && code !== 1000 && code !== 1001) {
        const normalized = classifyLiveError(reason, code);
        sendClient({
          type: 'error',
          code: normalized.code,
          message: normalized.message,
          fatal: normalized.fatal,
        });
      }
      closeBoth(1000, 'Upstream closed');
    });

    upstreamWs.addEventListener('error', () => {
      if (closed) return;
      sendClient({
        type: 'error',
        code: 'LIVE_CONNECTION_ERROR',
        message: 'The live voice connection was interrupted.',
        fatal: false,
      });
      closeBoth(1011, 'Upstream error');
    });

    serverWs.addEventListener('message', (event) => {
      if (closed) return;
      if (typeof event.data !== 'string' || event.data.length > LIVE_MAX_CLIENT_MESSAGE_BYTES) {
        return;
      }
      resetIdleTimer();
      let parsed: { type?: unknown; data?: unknown; text?: unknown };
      try {
        parsed = JSON.parse(event.data);
      } catch {
        return;
      }
      if (parsed.type === 'ping') {
        sendClient({ type: 'pong' });
        return;
      }
      if (parsed.type === 'end') {
        closeBoth(1000, 'User ended');
        return;
      }
      if (parsed.type === 'audio' && isValidPcmBase64(parsed.data)) {
        try {
          upstreamWs.send(
            JSON.stringify({
              realtimeInput: {
                audio: {
                  data: parsed.data,
                  mimeType: LIVE_INPUT_MIME,
                },
              },
            })
          );
        } catch {
          closeBoth(1011, 'Send failed');
        }
        return;
      }
      if (parsed.type === 'text' && typeof parsed.text === 'string') {
        const text = parsed.text.trim().slice(0, 1000);
        if (text) {
          try {
            upstreamWs.send(JSON.stringify({ realtimeInput: { text } }));
          } catch {
            closeBoth(1011, 'Send failed');
          }
        }
      }
    });

    serverWs.addEventListener('close', () => closeBoth(1000, 'Client closed'));
    serverWs.addEventListener('error', () => closeBoth(1011, 'Client error'));

    try {
      upstreamWs.send(
        JSON.stringify({
          setup: {
            model: `models/${LIVE_MODEL}`,
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
            },
            systemInstruction: {
              parts: [{ text: LIVE_SYSTEM_INSTRUCTION }],
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        })
      );
    } catch {
      closeBoth(1011, 'Setup failed');
    }

    return new Response(null, {
      status: 101,
      webSocket: clientWs,
    } as ResponseInit & { webSocket: CfWebSocketLike });
  }

  // --- Unified Conversational AI Endpoint (Non-Streaming) ---
  if (pathname === '/api/ai/converse') {
    if (method !== 'POST') {
      return methodNotAllowed(['POST'], corsHeaders);
    }
    const parsed = await parseConversePayload(request);
    if (!parsed.ok) {
      return jsonResponse({ error: parsed.error }, parsed.status, corsHeaders);
    }
    try {
      const result = await converseWithAssistant({
        messages: parsed.messages,
        attachment: parsed.attachment,
        env,
        signal: request.signal,
      });
      return jsonResponse(result, 200, corsHeaders);
    } catch (err) {
      const normalized = normalizeAiError(err);
      return jsonResponse(
        { error: normalized.message, code: normalized.code },
        normalized.status,
        corsHeaders
      );
    }
  }

  // --- Unified Conversational AI Endpoint (SSE Streaming) ---
  if (pathname === '/api/ai/converse/stream') {
    if (method !== 'POST') {
      return methodNotAllowed(['POST'], corsHeaders);
    }
    const parsed = await parseConversePayload(request);
    if (!parsed.ok) {
      return jsonResponse({ error: parsed.error }, parsed.status, corsHeaders);
    }

    if (!hasConfiguredGeminiKey(env)) {
      return jsonResponse(
        {
          error:
            'PakMind.Ai service is not configured yet. Set GEMINI_API_KEY as a Cloudflare Worker secret.',
          code: 'AI_NOT_CONFIGURED',
        },
        503,
        corsHeaders
      );
    }

    if (request.signal.aborted) {
      return new Response(null, { status: 499, headers: corsHeaders });
    }

    const encoder = new TextEncoder();
    const abortController = new AbortController();
    const onRequestAbort = () => abortController.abort();
    request.signal.addEventListener('abort', onRequestAbort, { once: true });
    let heartbeat: ReturnType<typeof setInterval> | null = null;
    let maxDurationTimer: ReturnType<typeof setTimeout> | null = null;

    const clearStreamTimers = () => {
      if (heartbeat !== null) {
        clearInterval(heartbeat);
        heartbeat = null;
      }
      if (maxDurationTimer !== null) {
        clearTimeout(maxDurationTimer);
        maxDurationTimer = null;
      }
    };

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let closed = false;
        const safeEnqueue = (chunk: string) => {
          if (closed || abortController.signal.aborted) return;
          try {
            controller.enqueue(encoder.encode(chunk));
          } catch {
            closed = true;
            clearStreamTimers();
            abortController.abort();
          }
        };

        const sendEvent = (event: string, data: unknown) => {
          safeEnqueue(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        };

        // Open stream immediately so proxies & mobile browsers do not time out while waiting for first token
        safeEnqueue(': connected\n\n');

        heartbeat = setInterval(() => {
          safeEnqueue(': keepalive\n\n');
        }, 12_000);

        maxDurationTimer = setTimeout(() => {
          maxDurationTimer = null;
          if (!closed) {
            sendEvent('error', {
              error: 'The response took too long to finish. Please try again.',
              code: 'AI_TIMEOUT',
              status: 504,
            });
            abortController.abort();
          }
        }, 180_000);

        try {
          await converseStream(
            {
              messages: parsed.messages,
              attachment: parsed.attachment,
              env,
              signal: abortController.signal,
            },
            {
              onMeta: (meta) => sendEvent('meta', meta),
              onDelta: (text) => sendEvent('delta', { text }),
              onDone: (final) => {
                sendEvent('done', final);
              },
            }
          );
        } catch (err) {
          const normalized = normalizeAiError(err);
          if (normalized.code !== 'ABORTED') {
            sendEvent('error', {
              error: normalized.message,
              code: normalized.code,
              status: normalized.status,
            });
          }
        } finally {
          clearStreamTimers();
          request.signal.removeEventListener('abort', onRequestAbort);
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream may already be closed if client disconnected.
          }
        }
      },
      cancel() {
        clearStreamTimers();
        abortController.abort();
        request.signal.removeEventListener('abort', onRequestAbort);
      },
    });

    const headers = new Headers(corsHeaders);
    headers.set('Content-Type', 'text/event-stream; charset=utf-8');
    headers.set('Cache-Control', 'no-cache, no-transform');
    headers.set('X-Accel-Buffering', 'no');
    return new Response(stream, { status: 200, headers });
  }

  // --- Dedicated Real AI Image Generation Endpoint ---
  if (pathname === '/api/ai/image') {
    if (method !== 'POST') {
      return methodNotAllowed(['POST'], corsHeaders);
    }
    let body: { prompt?: unknown; style?: unknown; aspectRatio?: unknown };
    try {
      body = (await request.json()) as {
        prompt?: unknown;
        style?: unknown;
        aspectRatio?: unknown;
      };
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
    }

    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    const style = typeof body?.style === 'string' ? body.style.trim().slice(0, 60) : 'Natural';
    const rawRatio = typeof body?.aspectRatio === 'string' ? body.aspectRatio.trim() : '1:1';
    const aspectRatio = (VALID_ASPECT_RATIOS.has(rawRatio) ? rawRatio : '1:1') as
      | '1:1'
      | '16:9'
      | '4:3'
      | '3:4';

    if (!prompt) {
      return jsonResponse(
        { error: 'Please enter a prompt describing the image you want to create.' },
        400,
        corsHeaders
      );
    }
    if (prompt.length > 1000) {
      return jsonResponse(
        { error: 'Image prompt must be 1000 characters or fewer.' },
        400,
        corsHeaders
      );
    }

    try {
      const image = await imageProvider.generate({ prompt, style, aspectRatio }, env);
      if (image.connected && image.imageDataUrl) {
        return jsonResponse({ image }, 200, corsHeaders);
      }

      return jsonResponse(
        {
          error: image.message || 'Could not generate image.',
          code: image.errorCode || 'IMAGE_GENERATION_FAILED',
          image,
        },
        mapImageErrorStatus(image.errorCode),
        corsHeaders
      );
    } catch (err) {
      const normalized = normalizeAiError(err);
      return jsonResponse(
        {
          error: normalized.message,
          code: normalized.code,
        },
        normalized.status,
        corsHeaders
      );
    }
  }

  // --- Website Preview Assembler ---
  if (pathname === '/api/ai/website/preview') {
    if (method !== 'POST') {
      return methodNotAllowed(['POST'], corsHeaders);
    }
    let body: { indexHtml?: unknown; stylesCss?: unknown; scriptJs?: unknown };
    try {
      body = (await request.json()) as {
        indexHtml?: unknown;
        stylesCss?: unknown;
        scriptJs?: unknown;
      };
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
    }
    const indexHtml = typeof body?.indexHtml === 'string' ? body.indexHtml : '';
    const stylesCss = typeof body?.stylesCss === 'string' ? body.stylesCss : '';
    const scriptJs = typeof body?.scriptJs === 'string' ? body.scriptJs : '';
    return jsonResponse(
      { previewHtml: assemblePreviewHtml(indexHtml, stylesCss, scriptJs) },
      200,
      corsHeaders
    );
  }

  // --- Authentication & Profile ---
  if (pathname === '/api/auth/me') {
    if (method !== 'GET' && method !== 'HEAD') {
      return methodNotAllowed(['GET', 'HEAD'], corsHeaders);
    }
    try {
      const user = await extractAuthUser(request, env);
      return jsonResponse({ user: user ? toPublicUser(user) : null }, 200, corsHeaders, {
        'Cache-Control': 'no-store',
      });
    } catch (err) {
      console.error('PakMind.Ai Worker auth/me warning:', err instanceof Error ? err.message : err);
      return jsonResponse({ user: null }, 200, corsHeaders, { 'Cache-Control': 'no-store' });
    }
  }

  if (pathname === '/api/auth/signout') {
    if (method !== 'POST') {
      return methodNotAllowed(['POST'], corsHeaders);
    }
    if (!verifyCsrfOnCookieMutation(request, env)) {
      return jsonResponse({ error: 'Invalid request origin.' }, 403, corsHeaders);
    }
    return jsonResponse({ ok: true }, 200, corsHeaders, {
      'Set-Cookie': clearSessionCookieHeader(),
    });
  }

  if (pathname === '/api/auth/signup') {
    if (method !== 'POST') {
      return methodNotAllowed(['POST'], corsHeaders);
    }
    if (!env.EMBRIX_KV) {
      return jsonResponse(
        {
          error:
            'Cloud accounts on Cloudflare Workers require binding a KV namespace named EMBRIX_KV. Guest chat continues to work locally in your browser.',
        },
        503,
        corsHeaders
      );
    }
    let body: { name?: unknown; email?: unknown; password?: unknown };
    try {
      body = (await request.json()) as { name?: unknown; email?: unknown; password?: unknown };
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
    }
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (name.length < 2 || name.length > 60) {
      return jsonResponse({ error: 'Name must be between 2 and 60 characters.' }, 400, corsHeaders);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: 'Please enter a valid email address.' }, 400, corsHeaders);
    }
    if (password.length < 6 || password.length > 128) {
      return jsonResponse({ error: 'Password must be at least 6 characters.' }, 400, corsHeaders);
    }

    if (await kvGetUserByEmail(env.EMBRIX_KV, email)) {
      return jsonResponse({ error: 'An account with this email already exists.' }, 409, corsHeaders);
    }

    const { hash, salt } = await hashPassword(password);
    const now = new Date().toISOString();
    const user: StoredUser = {
      id: crypto.randomUUID(),
      name,
      email,
      bio: '',
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: now,
      updatedAt: now,
    };
    await kvSaveUser(env.EMBRIX_KV, user);
    const token = await signSessionToken(user.id, env);
    return jsonResponse({ user: toPublicUser(user), token }, 201, corsHeaders, {
      'Set-Cookie': sessionCookieHeader(token),
    });
  }

  if (pathname === '/api/auth/signin') {
    if (method !== 'POST') {
      return methodNotAllowed(['POST'], corsHeaders);
    }
    if (!env.EMBRIX_KV) {
      return jsonResponse(
        {
          error:
            'Cloud accounts on Cloudflare Workers require binding a KV namespace named EMBRIX_KV. Guest chat continues to work locally in your browser.',
        },
        503,
        corsHeaders
      );
    }
    let body: { email?: unknown; password?: unknown };
    try {
      body = (await request.json()) as { email?: unknown; password?: unknown };
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
    }
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!email || !password) {
      return jsonResponse({ error: 'Email and password are required.' }, 400, corsHeaders);
    }
    const user = await kvGetUserByEmail(env.EMBRIX_KV, email);
    if (!user || !(await verifyPassword(password, user.passwordHash, user.passwordSalt))) {
      return jsonResponse({ error: 'Invalid email or password.' }, 401, corsHeaders);
    }
    const token = await signSessionToken(user.id, env);
    return jsonResponse({ user: toPublicUser(user), token }, 200, corsHeaders, {
      'Set-Cookie': sessionCookieHeader(token),
    });
  }

  if (pathname === '/api/auth/profile') {
    if (method !== 'PATCH') {
      return methodNotAllowed(['PATCH'], corsHeaders);
    }
    const user = await extractAuthUser(request, env);
    if (!user || !env.EMBRIX_KV) {
      return jsonResponse(
        { error: 'Please sign in to access your saved creations and profile.' },
        401,
        corsHeaders
      );
    }
    let body: { name?: unknown; bio?: unknown };
    try {
      body = (await request.json()) as { name?: unknown; bio?: unknown };
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
    }
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const bio = typeof body?.bio === 'string' ? body.bio.trim().slice(0, 240) : '';
    if (name.length < 2 || name.length > 60) {
      return jsonResponse({ error: 'Name must be between 2 and 60 characters.' }, 400, corsHeaders);
    }
    const updated: StoredUser = {
      ...user,
      name,
      bio,
      updatedAt: new Date().toISOString(),
    };
    await kvSaveUser(env.EMBRIX_KV, updated);
    return jsonResponse({ user: toPublicUser(updated) }, 200, corsHeaders);
  }

  if (pathname === '/api/auth/password') {
    if (method !== 'POST') {
      return methodNotAllowed(['POST'], corsHeaders);
    }
    const user = await extractAuthUser(request, env);
    if (!user || !env.EMBRIX_KV) {
      return jsonResponse(
        { error: 'Please sign in to access your saved creations and profile.' },
        401,
        corsHeaders
      );
    }
    let body: { currentPassword?: unknown; newPassword?: unknown };
    try {
      body = (await request.json()) as { currentPassword?: unknown; newPassword?: unknown };
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
    }
    const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
    if (!(await verifyPassword(currentPassword, user.passwordHash, user.passwordSalt))) {
      return jsonResponse({ error: 'Current password is incorrect.' }, 401, corsHeaders);
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      return jsonResponse({ error: 'New password must be at least 6 characters.' }, 400, corsHeaders);
    }
    const { hash, salt } = await hashPassword(newPassword);
    const updated: StoredUser = {
      ...user,
      passwordHash: hash,
      passwordSalt: salt,
      updatedAt: new Date().toISOString(),
    };
    await kvSaveUser(env.EMBRIX_KV, updated);
    return jsonResponse({ ok: true }, 200, corsHeaders);
  }

  // --- Persistent Conversations (optional KV) ---
  if (pathname === '/api/conversations') {
    if (method !== 'GET' && method !== 'POST') {
      return methodNotAllowed(['GET', 'POST'], corsHeaders);
    }
    const user = await extractAuthUser(request, env);
    if (!user || !env.EMBRIX_KV) {
      return jsonResponse(
        { error: 'Please sign in to access your saved creations and profile.' },
        401,
        corsHeaders
      );
    }

    if (method === 'GET') {
      const conversations = await kvListConversations(env.EMBRIX_KV, user.id);
      return jsonResponse({ conversations }, 200, corsHeaders);
    }

    let body: {
      id?: unknown;
      title?: unknown;
      saved?: unknown;
      messages?: unknown;
      createdAt?: unknown;
    };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
    }

    const id =
      typeof body?.id === 'string' && body.id.trim() ? body.id.trim() : crypto.randomUUID();
    const title =
      typeof body?.title === 'string' && body.title.trim()
        ? body.title.trim().slice(0, 120)
        : 'New Chat';
    const saved = Boolean(body?.saved);
    const messages = Array.isArray(body?.messages) ? (body.messages as ChatMessage[]) : [];
    const createdAt =
      typeof body?.createdAt === 'string' ? body.createdAt : new Date().toISOString();
    const conversation: StoredConversation = {
      id,
      userId: user.id,
      title,
      saved,
      messages,
      createdAt,
      updatedAt: new Date().toISOString(),
    };

    const existing = await kvListConversations(env.EMBRIX_KV, user.id);
    const idx = existing.findIndex((c) => c.id === id && c.userId === user.id);
    if (idx >= 0) {
      existing[idx] = conversation;
    } else {
      existing.unshift(conversation);
    }
    await kvSaveConversations(env.EMBRIX_KV, user.id, existing);
    return jsonResponse({ conversation }, 201, corsHeaders);
  }

  if (pathname.startsWith('/api/conversations/')) {
    if (method !== 'PATCH' && method !== 'DELETE') {
      return methodNotAllowed(['PATCH', 'DELETE'], corsHeaders);
    }
    const user = await extractAuthUser(request, env);
    if (!user || !env.EMBRIX_KV) {
      return jsonResponse(
        { error: 'Please sign in to access your saved creations and profile.' },
        401,
        corsHeaders
      );
    }
    const rawId = pathname.slice('/api/conversations/'.length);
    let convId = rawId;
    try {
      convId = decodeURIComponent(rawId);
    } catch {
      return jsonResponse({ error: 'Invalid conversation ID.' }, 400, corsHeaders);
    }
    if (!convId || convId.includes('/')) {
      return jsonResponse({ error: 'Conversation not found.' }, 404, corsHeaders);
    }

    const existing = await kvListConversations(env.EMBRIX_KV, user.id);
    if (method === 'DELETE') {
      const next = existing.filter((c) => !(c.id === convId && c.userId === user.id));
      if (next.length === existing.length) {
        return jsonResponse({ error: 'Conversation not found.' }, 404, corsHeaders);
      }
      await kvSaveConversations(env.EMBRIX_KV, user.id, next);
      return jsonResponse({ ok: true }, 200, corsHeaders);
    }

    let body: { title?: unknown; saved?: unknown; messages?: unknown };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
    }
    const idx = existing.findIndex((c) => c.id === convId && c.userId === user.id);
    if (idx === -1) {
      return jsonResponse({ error: 'Conversation not found.' }, 404, corsHeaders);
    }
    const updated: StoredConversation = {
      ...existing[idx],
      updatedAt: new Date().toISOString(),
    };
    if (typeof body?.title === 'string' && body.title.trim()) {
      updated.title = body.title.trim().slice(0, 120);
    }
    if (typeof body?.saved === 'boolean') {
      updated.saved = body.saved;
    }
    if (Array.isArray(body?.messages)) {
      updated.messages = body.messages as ChatMessage[];
    }
    existing[idx] = updated;
    await kvSaveConversations(env.EMBRIX_KV, user.id, existing);
    return jsonResponse({ conversation: updated }, 200, corsHeaders);
  }

  return jsonResponse({ error: 'API route not found.' }, 404, corsHeaders);
}

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContextLike): Promise<Response> {
    let url: URL;
    try {
      url = new URL(request.url);
    } catch {
      return new Response(
        JSON.stringify({ error: 'Invalid request URL.', code: 'BAD_URL' }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        }
      );
    }

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      try {
        return await handleApiRequest(request, env);
      } catch (err) {
        console.error('PakMind.Ai Worker unhandled API error:', err instanceof Error ? err.message : err);
        const corsHeaders = buildCorsHeaders(request, env);
        return jsonResponse(
          {
            error: 'The server ran into a temporary error. Please try again in a moment.',
            code: 'WORKER_INTERNAL_ERROR',
          },
          500,
          corsHeaders
        );
      }
    }

    try {
      if (!env?.ASSETS || typeof env.ASSETS.fetch !== 'function') {
        throw new Error('ASSETS binding unavailable');
      }
      return await env.ASSETS.fetch(request);
    } catch (err) {
      console.error('PakMind.Ai Worker asset fetch error:', err instanceof Error ? err.message : err);
      const accept = request.headers.get('Accept') || '';
      const isNavigation = request.method === 'GET' && accept.includes('text/html');
      if (isNavigation && env?.ASSETS && typeof env.ASSETS.fetch === 'function') {
        try {
          return await env.ASSETS.fetch(new Request(new URL('/index.html', url.origin), { method: 'GET' }));
        } catch {
          // fall through to clean 503 response
        }
      }
      return new Response(
        isNavigation
          ? '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PakMind.Ai</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#020806;color:#ecfdf5;font-family:system-ui,sans-serif;padding:24px;text-align:center}.card{max-width:420px;border:1px solid rgba(0,201,130,.28);background:#06150f;border-radius:20px;padding:28px}button{margin-top:16px;background:#00c982;color:#020806;border:0;border-radius:12px;padding:10px 20px;font-weight:600;cursor:pointer}</style></head><body><div class="card"><h2>PakMind.Ai is temporarily busy</h2><p>Please wait a few seconds and refresh this page.</p><button onclick="location.reload()">Refresh</button></div></body></html>'
          : 'PakMind.Ai is temporarily unavailable. Please try again shortly.',
        {
          status: 503,
          headers: {
            'Content-Type': isNavigation ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        }
      );
    }
  },
};
