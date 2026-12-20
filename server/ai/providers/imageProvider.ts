import { GoogleGenAI } from '@google/genai';
import { readEnvValue, type AiRuntimeEnv } from '../client.ts';
import type { ImageArtifact } from '../../../src/types/ai.ts';

export interface ImageGenerationRequest {
  prompt: string;
  style?: string;
  aspectRatio?: '1:1' | '16:9' | '4:3' | '3:4';
}

export interface AiImageProvider {
  readonly id: string;
  isConnected(env?: AiRuntimeEnv): boolean;
  generate(request: ImageGenerationRequest, env?: AiRuntimeEnv): Promise<ImageArtifact>;
}

class GeminiImageProvider implements AiImageProvider {
  readonly id = 'gemini-image';

  isConnected(env?: AiRuntimeEnv): boolean {
    const paidKey = readEnvValue('PAID_GEMINI_API_KEY', env);
    const explicitEnabled = readEnvValue('IMAGE_GEN_ENABLED', env) === 'true';
    const baseKey = readEnvValue('GEMINI_API_KEY', env);
    const hasBaseKey = Boolean(baseKey && baseKey !== 'MY_GEMINI_API_KEY');
    return Boolean(paidKey || (explicitEnabled && hasBaseKey));
  }

  async generate(request: ImageGenerationRequest, env?: AiRuntimeEnv): Promise<ImageArtifact> {
    const style = request.style || 'Natural';
    const aspectRatio = request.aspectRatio || '1:1';

    if (!this.isConnected(env)) {
      return {
        connected: false,
        prompt: request.prompt,
        style,
        aspectRatio,
        message:
          'Image generation requires connecting a billing-enabled image model API key on the server (PAID_GEMINI_API_KEY or IMAGE_GEN_ENABLED=true). Embrix AI does not generate simulated images.',
      };
    }

    const apiKey = (
      readEnvValue('PAID_GEMINI_API_KEY', env) ||
      readEnvValue('GEMINI_API_KEY', env) ||
      ''
    ).trim();
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite-image',
      contents: { parts: [{ text: request.prompt }] },
      config: {
        imageConfig: { aspectRatio },
      },
    });

    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.thought) continue;
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType ?? 'image/png';
        return {
          connected: true,
          imageDataUrl: `data:${mime};base64,${part.inlineData.data}`,
          prompt: request.prompt,
          style,
          aspectRatio,
        };
      }
    }

    throw new Error('The image model returned a response without image data.');
  }
}

export const imageProvider: AiImageProvider = new GeminiImageProvider();
