import {
  GoogleGenAI,
  ThinkingLevel,
  type GenerateContentParameters,
  type GenerateContentResponse,
} from '@google/genai';

export const FAST_MODEL = 'gemini-3.5-flash-lite';
export const FALLBACK_MODEL = 'gemini-3.5-flash';

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new AiServiceError(
      'AI service is not configured yet. Please add a valid GEMINI_API_KEY in Settings > Secrets.',
      503,
      'AI_NOT_CONFIGURED'
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: 45_000,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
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

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return new AiServiceError(
      'The AI API key could not be verified. Please check your GEMINI_API_KEY in Settings > Secrets.',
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
    msg.includes('abort') ||
    msg.includes('econnreset')
  );
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function generateFast(
  params: Omit<GenerateContentParameters, 'model'>
): Promise<GenerateContentResponse> {
  const ai = getGeminiClient();
  const attempts = [
    { model: FAST_MODEL, pauseMs: 0 },
    { model: FAST_MODEL, pauseMs: 500 },
    { model: FALLBACK_MODEL, pauseMs: 0 },
  ];

  let lastErr: unknown;
  for (const attempt of attempts) {
    if (attempt.pauseMs > 0) await delay(attempt.pauseMs);
    try {
      return await ai.models.generateContent({
        ...params,
        model: attempt.model,
        config: {
          ...params.config,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });
    } catch (err) {
      lastErr = err;
      if (!isTransientOrSlow(err)) {
        throw normalizeAiError(err);
      }
    }
  }
  throw normalizeAiError(lastErr);
}

export async function generateFastStream(
  params: Omit<GenerateContentParameters, 'model'>,
  onChunk: (text: string) => void
): Promise<string> {
  const ai = getGeminiClient();
  const attempts = [
    { model: FAST_MODEL, pauseMs: 0 },
    { model: FAST_MODEL, pauseMs: 500 },
    { model: FALLBACK_MODEL, pauseMs: 0 },
  ];

  let lastErr: unknown;
  for (const attempt of attempts) {
    if (attempt.pauseMs > 0) await delay(attempt.pauseMs);
    try {
      const stream = await ai.models.generateContentStream({
        ...params,
        model: attempt.model,
        config: {
          ...params.config,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });

      let fullText = '';
      for await (const chunk of stream) {
        const text = chunk.text || '';
        if (text) {
          fullText += text;
          onChunk(text);
        }
      }
      return fullText;
    } catch (err) {
      lastErr = err;
      if (!isTransientOrSlow(err)) {
        throw normalizeAiError(err);
      }
    }
  }
  throw normalizeAiError(lastErr);
}
