import { GoogleGenAI } from '@google/genai';
import { hasConfiguredGeminiKey, readEnvValue, type AiRuntimeEnv } from '../client.ts';
import type { ImageArtifact } from '../../../src/types/ai.ts';

export const IMAGE_MODEL = 'gemini-3.1-flash-lite-image';

export interface ImageGenerationRequest {
  prompt: string;
  style?: string;
  aspectRatio?: '1:1' | '16:9' | '4:3' | '3:4';
}

export interface AiImageProvider {
  readonly id: string;
  readonly model: string;
  isConnected(env?: AiRuntimeEnv): boolean;
  generate(request: ImageGenerationRequest, env?: AiRuntimeEnv): Promise<ImageArtifact>;
}

function resolveImageApiKey(env?: AiRuntimeEnv): string | undefined {
  const paidKey = readEnvValue('PAID_GEMINI_API_KEY', env);
  if (paidKey && paidKey !== 'MY_GEMINI_API_KEY') return paidKey;
  const baseKey = readEnvValue('GEMINI_API_KEY', env);
  if (baseKey && baseKey !== 'MY_GEMINI_API_KEY') return baseKey;
  return undefined;
}

class GeminiImageProvider implements AiImageProvider {
  readonly id = 'gemini-image';
  readonly model = IMAGE_MODEL;

  isConnected(env?: AiRuntimeEnv): boolean {
    const paidKey = readEnvValue('PAID_GEMINI_API_KEY', env);
    const explicitEnabled = readEnvValue('IMAGE_GEN_ENABLED', env) === 'true';
    return Boolean((paidKey && paidKey !== 'MY_GEMINI_API_KEY') || (explicitEnabled && hasConfiguredGeminiKey(env)));
  }

  async generate(request: ImageGenerationRequest, env?: AiRuntimeEnv): Promise<ImageArtifact> {
    const style = request.style || 'Natural';
    const aspectRatio = request.aspectRatio || '1:1';
    const apiKey = resolveImageApiKey(env);

    if (!apiKey) {
      return {
        connected: false,
        prompt: request.prompt,
        style,
        aspectRatio,
        model: IMAGE_MODEL,
        errorCode: 'AI_NOT_CONFIGURED',
        message:
          'No Gemini API key is configured on the server. Set GEMINI_API_KEY (or PAID_GEMINI_API_KEY) as a server secret.',
      };
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: 45_000,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    try {
      const styledPrompt =
        style && style !== 'Natural' ? `${request.prompt}. Style: ${style}.` : request.prompt;

      // Official Interactions API path for @google/genai >= 3.0.0 (uses response_format instead of deprecated response_modalities)
      const interaction = await ai.interactions.create({
        model: IMAGE_MODEL,
        input: styledPrompt,
        response_format: {
          type: 'image',
          aspect_ratio: aspectRatio,
        },
        store: false,
      });

      const directImg = interaction.output_image;
      if (directImg?.data) {
        const mime = directImg.mime_type || 'image/png';
        return {
          connected: true,
          imageDataUrl: `data:${mime};base64,${directImg.data}`,
          prompt: request.prompt,
          style,
          aspectRatio,
          model: IMAGE_MODEL,
        };
      }

      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'image' && block.data) {
              const mime = block.mime_type || 'image/png';
              return {
                connected: true,
                imageDataUrl: `data:${mime};base64,${block.data}`,
                prompt: request.prompt,
                style,
                aspectRatio,
                model: IMAGE_MODEL,
              };
            }
          }
        }
      }

      return {
        connected: false,
        prompt: request.prompt,
        style,
        aspectRatio,
        model: IMAGE_MODEL,
        errorCode: 'EMPTY_IMAGE_OUTPUT',
        message: 'Gemini did not return an image for this prompt. Try describing the scene more clearly.',
      };
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      const lower = raw.toLowerCase();

      if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
        return {
          connected: false,
          prompt: request.prompt,
          style,
          aspectRatio,
          model: IMAGE_MODEL,
          errorCode: 'BILLING_REQUIRED',
          message:
            `Real AI image generation (${IMAGE_MODEL}) requires a billing-enabled Gemini API key or available image quota. Your current API key returned HTTP 429 (quota exceeded). Attach a paid Gemini API key as GEMINI_API_KEY or PAID_GEMINI_API_KEY on your server/Cloudflare Worker to generate images.`,
        };
      }
      if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
        return {
          connected: false,
          prompt: request.prompt,
          style,
          aspectRatio,
          model: IMAGE_MODEL,
          errorCode: 'API_KEY_INVALID',
          message:
            'The server Gemini API key could not be verified for image generation. Check your GEMINI_API_KEY or PAID_GEMINI_API_KEY secret.',
        };
      }
      if (lower.includes('404') || lower.includes('not_found')) {
        return {
          connected: false,
          prompt: request.prompt,
          style,
          aspectRatio,
          model: IMAGE_MODEL,
          errorCode: 'MODEL_NOT_FOUND',
          message: `The image model (${IMAGE_MODEL}) was not available for this API key.`,
        };
      }
      if (lower.includes('safety') || lower.includes('blocked') || lower.includes('policy')) {
        return {
          connected: false,
          prompt: request.prompt,
          style,
          aspectRatio,
          model: IMAGE_MODEL,
          errorCode: 'SAFETY_BLOCKED',
          message: 'That image prompt could not be generated. Please try a different description.',
        };
      }

      return {
        connected: false,
        prompt: request.prompt,
        style,
        aspectRatio,
        model: IMAGE_MODEL,
        errorCode: 'IMAGE_GENERATION_FAILED',
        message: 'Could not generate an image right now. Please try again in a moment.',
      };
    }
  }
}

export const imageProvider: AiImageProvider = new GeminiImageProvider();
