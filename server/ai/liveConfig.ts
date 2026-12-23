export const LIVE_MODEL = 'gemini-4-live';
export const LIVE_VOICE_NAME = 'Zephyr';
export const LIVE_INPUT_MIME = 'audio/pcm;rate=16000';
export const LIVE_OUTPUT_SAMPLE_RATE = 24000;
export const LIVE_INPUT_SAMPLE_RATE = 16000;
export const LIVE_MAX_CLIENT_MESSAGE_BYTES = 128 * 1024;
export const LIVE_MAX_AUDIO_BASE64_LEN = 96 * 1024;
export const LIVE_SESSION_MAX_DURATION_MS = 30 * 60 * 1000;

export const LIVE_SYSTEM_INSTRUCTION = [
  'You are PakMind AI in live voice conversation mode.',
  'Start answering immediately with a warm, direct, natural spoken tone—no filler preambles.',
  'Match the user language automatically (English, Urdu, or Roman Urdu).',
  'Keep replies crisp and accurate—usually 1 to 2 short sentences—unless the user explicitly asks for more detail.',
  'Avoid markdown symbols, bullet lists, or reading code punctuation aloud.',
  'If the user interrupts you, stop gracefully and respond to what they just said.',
].join(' ');

export const ALLOWED_LIVE_VOICES = new Set([
  'Zephyr',
  'Puck',
  'Charon',
  'Kore',
  'Fenrir',
  'Aoede',
  'Leda',
  'Orus',
]);

export function resolveLiveVoice(raw?: string | null): string {
  if (!raw) return LIVE_VOICE_NAME;
  const trimmed = raw.trim();
  return ALLOWED_LIVE_VOICES.has(trimmed) ? trimmed : LIVE_VOICE_NAME;
}

export function isAllowedLiveOrigin(
  originHeader: string | undefined | null,
  hostHeader: string | undefined | null,
  allowedOrigins: string[]
): boolean {
  // Non-browser clients / same-origin upgrades without Origin are permitted only if Host is present
  if (!originHeader) return true;
  const normalizedOrigin = originHeader.trim().replace(/\/+$/, '').toLowerCase();
  if (!normalizedOrigin) return false;

  if (allowedOrigins.includes(normalizedOrigin)) {
    return true;
  }

  const rawHost = (hostHeader || '').split(',')[0].trim().toLowerCase();
  if (!rawHost) return false;

  try {
    return new URL(normalizedOrigin).host.toLowerCase() === rawHost;
  } catch {
    return false;
  }
}

export function isValidPcmBase64(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > LIVE_MAX_AUDIO_BASE64_LEN) return false;
  return /^[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export interface NormalizedLiveError {
  code: string;
  message: string;
  fatal: boolean;
}

export function classifyLiveError(rawMessage: string, closeCode?: number): NormalizedLiveError {
  const lower = (rawMessage || '').toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated') ||
    lower.includes('unauthorized') ||
    /\b(401|403)\b/.test(lower)
  ) {
    return {
      code: 'AUTH_INVALID',
      message: 'Live Voice authentication failed. Please check the server GEMINI_API_KEY configuration.',
      fatal: true,
    };
  }

  if (
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    /\b429\b/.test(lower)
  ) {
    return {
      code: 'QUOTA_EXCEEDED',
      message: 'Live Voice usage limit was reached. Please wait a moment and try again.',
      fatal: true,
    };
  }

  if (
    lower.includes('not_found') ||
    lower.includes('unsupported') ||
    /\b404\b/.test(lower) ||
    closeCode === 1007 ||
    closeCode === 1008
  ) {
    return {
      code: 'MODEL_UNAVAILABLE',
      message: 'Live Voice could not start with the configured voice model.',
      fatal: true,
    };
  }

  if (lower.includes('not configured') || lower.includes('missing')) {
    return {
      code: 'AI_NOT_CONFIGURED',
      message: 'Live Voice is not configured yet. Please set GEMINI_API_KEY on the server.',
      fatal: true,
    };
  }

  return {
    code: 'LIVE_CONNECTION_ERROR',
    message: rawMessage || 'The live voice connection was interrupted.',
    fatal: false,
  };
}
