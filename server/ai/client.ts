import {
  GoogleGenAI,
  ThinkingLevel,
  type GenerateContentParameters,
  type GenerateContentResponse,
} from '@google/genai';

export const FAST_MODEL = 'gemini-3.5-flash-lite';
export const FALLBACK_MODEL = 'gemini-3.5-flash';

export interface AiRuntimeEnv {
  GEMINI_API_KEY?: string;
  PAID_GEMINI_API_KEY?: string;
  IMAGE_GEN_ENABLED?: string;
  ENABLE_WEB_SEARCH?: string;
}

export interface GroundingSource {
  title: string;
  url: string;
}

const clientCache = new Map<string, GoogleGenAI>();

export function readEnvValue(name: keyof AiRuntimeEnv, env?: AiRuntimeEnv): string | undefined {
  const fromBinding = env?.[name];
  if (typeof fromBinding === 'string' && fromBinding.trim().length > 0) {
    return fromBinding.trim();
  }
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  const fromProcess = proc?.env?.[name];
  if (typeof fromProcess === 'string' && fromProcess.trim().length > 0) {
    return fromProcess.trim();
  }
  return undefined;
}

export function hasConfiguredGeminiKey(env?: AiRuntimeEnv): boolean {
  const apiKey = readEnvValue('GEMINI_API_KEY', env);
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

export function isWebSearchEnabled(env?: AiRuntimeEnv): boolean {
  return readEnvValue('ENABLE_WEB_SEARCH', env) === 'true';
}

export function getGeminiClient(env?: AiRuntimeEnv): GoogleGenAI {
  const apiKey = readEnvValue('GEMINI_API_KEY', env);
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new AiServiceError(
      'AI service is not configured yet. Set GEMINI_API_KEY as a server secret (Cloudflare Worker secret or Settings > Secrets).',
      503,
      'AI_NOT_CONFIGURED'
    );
  }
  let client = clientCache.get(apiKey);
  if (!client) {
    if (clientCache.size > 4) {
      clientCache.clear();
    }
    client = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: 30_000,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    clientCache.set(apiKey, client);
  }
  return client;
}

export class AiServiceError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = 'AI_ERROR') {
    super(message);
    this.name = 'AiServiceError';
    this.status = status;
    this.code = code;
  }
}

export function normalizeAiError(err: unknown): AiServiceError {
  if (err instanceof AiServiceError) return err;

  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (lower.includes('aborted') || lower.includes('aborterror')) {
    return new AiServiceError('Request cancelled.', 499, 'ABORTED');
  }
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return new AiServiceError(
      'The AI API key could not be verified. Please check your GEMINI_API_KEY secret.',
      403,
      'API_KEY_INVALID'
    );
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return new AiServiceError(
      'AI usage quota was temporarily reached. Please wait a moment and try again.',
      429,
      'QUOTA_EXCEEDED'
    );
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return new AiServiceError(
      'The requested AI model could not be reached. Please verify model configuration.',
      404,
      'MODEL_NOT_FOUND'
    );
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
    return new AiServiceError(
      'The AI service is currently busy. Please try again in a moment.',
      503,
      'AI_BUSY'
    );
  }
  if (lower.includes('504') || lower.includes('deadline') || lower.includes('timeout')) {
    return new AiServiceError(
      'The AI request took too long to respond. Please try again.',
      504,
      'AI_TIMEOUT'
    );
  }
  return new AiServiceError(
    raw || 'An unexpected error occurred while contacting the AI service.',
    500,
    'AI_REQUEST_FAILED'
  );
}

function isTransientOrSlow(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('deadline') ||
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('fetch failed')
  );
}

function isQuotaOrTimeout(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('timeout') ||
    msg.includes('deadline') ||
    msg.includes('504')
  );
}

function extractGroundingSources(response: GenerateContentResponse): GroundingSource[] {
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (typeof uri === 'string' && /^https?:\/\//i.test(uri) && !seen.has(uri)) {
      seen.add(uri);
      sources.push({ title: typeof title === 'string' && title.trim() ? title.trim() : uri, url: uri });
      if (sources.length >= 5) break;
    }
  }
  return sources;
}

const delay = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Request aborted'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Request aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

export interface GenerationOptions {
  thinkingLevel?: ThinkingLevel;
  useWebSearch?: boolean;
  signal?: AbortSignal;
}

interface AttemptSpec {
  model: string;
  thinkingLevel: ThinkingLevel;
  pauseMs: number;
  withSearch: boolean;
}

function buildAttempts(options: GenerationOptions): AttemptSpec[] {
  const primaryLevel = options.thinkingLevel ?? ThinkingLevel.MINIMAL;
  const attempts: AttemptSpec[] = [];

  if (options.useWebSearch) {
    attempts.push({
      model: FAST_MODEL,
      thinkingLevel: primaryLevel,
      pauseMs: 0,
      withSearch: true,
    });
  }

  // Fast primary attempt (skip delay if first attempt)
  attempts.push({
    model: FAST_MODEL,
    thinkingLevel: primaryLevel,
    pauseMs: 0,
    withSearch: false,
  });

  // Reliable fallback model using LOW thinking (benchmarked fast & avoids flash+MINIMAL stalls)
  attempts.push({
    model: FALLBACK_MODEL,
    thinkingLevel: ThinkingLevel.LOW,
    pauseMs: 0,
    withSearch: false,
  });

  return attempts;
}

export async function generateFast(
  params: Omit<GenerateContentParameters, 'model'>,
  env?: AiRuntimeEnv,
  options: GenerationOptions = {}
): Promise<{ response: GenerateContentResponse; sources: GroundingSource[] }> {
  const ai = getGeminiClient(env);
  const attempts = buildAttempts(options);

  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i += 1) {
    const attempt = attempts[i];
    if (options.signal?.aborted) {
      throw new AiServiceError('Request cancelled.', 499, 'ABORTED');
    }
    if (attempt.pauseMs > 0) {
      await delay(attempt.pauseMs, options.signal);
    }

    const mergedConfig = {
      ...params.config,
      thinkingConfig: { thinkingLevel: attempt.thinkingLevel },
      abortSignal: options.signal,
      ...(attempt.withSearch ? { tools: [{ googleSearch: {} }] } : {}),
    };

    try {
      const response = await ai.models.generateContent({
        ...params,
        model: attempt.model,
        config: mergedConfig,
      });
      return {
        response,
        sources: attempt.withSearch ? extractGroundingSources(response) : [],
      };
    } catch (err) {
      lastErr = err;
      if (options.signal?.aborted) {
        throw new AiServiceError('Request cancelled.', 499, 'ABORTED');
      }
      // If a web-search call failed, immediately fall through to non-search attempt
      if (attempt.withSearch) {
        continue;
      }
      if (!isTransientOrSlow(err)) {
        throw normalizeAiError(err);
      }
      // On quota or timeout, jump directly to fallback model without pausing
      if (isQuotaOrTimeout(err) && i + 1 < attempts.length && attempts[i + 1].model === attempt.model) {
        continue;
      }
    }
  }
  throw normalizeAiError(lastErr);
}

export async function generateFastStream(
  params: Omit<GenerateContentParameters, 'model'>,
  onChunk: (text: string) => void,
  env?: AiRuntimeEnv,
  options: GenerationOptions = {}
): Promise<{ text: string; sources: GroundingSource[] }> {
  const ai = getGeminiClient(env);
  const attempts = buildAttempts(options);

  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i += 1) {
    const attempt = attempts[i];
    if (options.signal?.aborted) {
      throw new AiServiceError('Request cancelled.', 499, 'ABORTED');
    }
    if (attempt.pauseMs > 0) {
      await delay(attempt.pauseMs, options.signal);
    }

    const mergedConfig = {
      ...params.config,
      thinkingConfig: { thinkingLevel: attempt.thinkingLevel },
      abortSignal: options.signal,
      ...(attempt.withSearch ? { tools: [{ googleSearch: {} }] } : {}),
    };

    let fullText = '';
    const sources: GroundingSource[] = [];
    const seenUrls = new Set<string>();

    try {
      const stream = await ai.models.generateContentStream({
        ...params,
        model: attempt.model,
        config: mergedConfig,
      });

      for await (const chunk of stream) {
        if (options.signal?.aborted) {
          throw new AiServiceError('Request cancelled.', 499, 'ABORTED');
        }

        // Skip internal thought parts so only clean answer text is streamed
        const parts = chunk.candidates?.[0]?.content?.parts;
        let textDelta = '';
        if (Array.isArray(parts)) {
          for (const part of parts) {
            if (!part.thought && typeof part.text === 'string') {
              textDelta += part.text;
            }
          }
        } else if (chunk.text) {
          textDelta = chunk.text;
        }

        if (textDelta) {
          fullText += textDelta;
          onChunk(textDelta);
        }

        if (attempt.withSearch) {
          const found = extractGroundingSources(chunk);
          for (const s of found) {
            if (!seenUrls.has(s.url)) {
              seenUrls.add(s.url);
              sources.push(s);
            }
          }
        }
      }

      return { text: fullText, sources };
    } catch (err) {
      lastErr = err;
      if (options.signal?.aborted) {
        throw new AiServiceError('Request cancelled.', 499, 'ABORTED');
      }
      // Never retry after already streaming text to prevent duplicated/corrupted responses
      if (fullText.length > 0) {
        throw normalizeAiError(err);
      }
      if (attempt.withSearch) {
        continue;
      }
      if (!isTransientOrSlow(err)) {
        throw normalizeAiError(err);
      }
      if (isQuotaOrTimeout(err) && i + 1 < attempts.length && attempts[i + 1].model === attempt.model) {
        continue;
      }
    }
  }
  throw normalizeAiError(lastErr);
}
