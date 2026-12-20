import { ThinkingLevel, Type } from '@google/genai';
import {
  AiServiceError,
  generateFast,
  generateFastStream,
  isWebSearchEnabled,
  type AiRuntimeEnv,
  type GroundingSource,
} from '../client.ts';
import { imageProvider } from './imageProvider.ts';
import type {
  AiToolId,
  ConverseResponse,
  ThumbnailArtifact,
  WebsiteArtifact,
} from '../../../src/types/ai.ts';

const MAX_CONTEXT_TURNS = 16;
const MAX_CONTEXT_CHARS = 24_000;

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export interface ChatTurnInput {
  role: 'user' | 'assistant';
  content: string;
}

export function sanitizeTurns(raw: unknown): ChatTurnInput[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (m: unknown): m is ChatTurnInput =>
        typeof m === 'object' &&
        m !== null &&
        ((m as { role?: string }).role === 'user' || (m as { role?: string }).role === 'assistant') &&
        typeof (m as { content?: unknown }).content === 'string'
    )
    .map((m) => ({
      role: m.role,
      content: m.content.trim(),
    }))
    .filter((m) => m.content.length > 0)
    .slice(-24);
}

/**
 * Keeps the most recent turns verbatim while staying within a fast character budget.
 * Older bulky messages (e.g. long code blocks) are shortened so follow-ups keep
 * important user facts and stay fast to send.
 */
function trimConversationHistory(messages: ChatTurnInput[]): ChatTurnInput[] {
  const recent = messages.slice(-MAX_CONTEXT_TURNS);
  const totalChars = recent.reduce((sum, m) => sum + m.content.length, 0);
  if (totalChars <= MAX_CONTEXT_CHARS) return recent;

  const trimmed: ChatTurnInput[] = [];
  let runningChars = 0;

  for (let i = recent.length - 1; i >= 0; i -= 1) {
    const turn = recent[i];
    const isLatestTwo = i >= recent.length - 2;
    const perTurnLimit = isLatestTwo ? 10_000 : 1_800;
    const content =
      turn.content.length > perTurnLimit
        ? `${turn.content.slice(0, perTurnLimit)}\n...[trimmed for speed]`
        : turn.content;

    if (runningChars + content.length > MAX_CONTEXT_CHARS && trimmed.length >= 2) {
      break;
    }
    trimmed.unshift({ role: turn.role, content });
    runningChars += content.length;
  }

  return trimmed;
}

/**
 * Detects requests that benefit from deeper reasoning (ThinkingLevel.LOW on flash-lite
 * adds only ~200ms while improving accuracy on math, code, debugging, and analysis).
 */
export function needsDeepReasoning(latestMessage: string, historyLength = 0): boolean {
  const text = latestMessage.trim();
  if (text.length > 380) return true;
  if (historyLength >= 6) {
    return /\b(compare|why|debug|fix|prove|calculate|solve|error|bug|optimize|refactor|analyze|explain\s+why|difference\s+between)\b/i.test(
      text
    );
  }
  return /\b(debug|fix\s+(this|my|the)|refactor|algorithm|big[\s-]*o|complexity|proof|prove|derive|equation|calculate|solve|math|probability|statistics|architecture|trade[\s-]*offs?|security\s+review|sql\s+query|regex|typescript\s+error|stack\s*trace|step[\s-]*by[\s-]*step\s+plan|compare\s+.+\s+vs|analyze|diagnose)\b/i.test(
    text
  );
}

/**
 * Detects questions that benefit from live web grounding when ENABLE_WEB_SEARCH=true.
 */
function needsFreshWebInfo(latestMessage: string): boolean {
  return /\b(today|yesterday|tonight|this\s+week|this\s+month|right\s+now|latest|current|recent|news|price|stock|weather|score|standings|release\s+date|2025|2026|who\s+is\s+the\s+current|update\s+on)\b/i.test(
    latestMessage
  );
}

function formatSourcesBlock(sources: GroundingSource[]): string {
  if (!sources.length) return '';
  const links = sources.map((s) => `- [${s.title}](${s.url})`).join('\n');
  return `\n\n---\n**Sources**\n${links}`;
}

export function assemblePreviewHtml(indexHtml: string, stylesCss: string, scriptJs: string): string {
  let html = indexHtml;
  html = html.replace(/<link[^>]*href=["'](?:\.?\/)?styles\.css["'][^>]*>/gi, '');
  html = html.replace(/<script[^>]*src=["'](?:\.?\/)?script\.js["'][^>]*>\s*<\/script>/gi, '');

  const styleTag = `<style>\n${stylesCss}\n</style>`;
  const scriptTag = `<script>\n${scriptJs}\n</script>`;

  if (/<\/head>/i.test(html)) {
    html = html.replace(/<\/head>/i, `${styleTag}\n</head>`);
  } else {
    html = `${styleTag}\n${html}`;
  }

  if (/<\/body>/i.test(html)) {
    html = html.replace(/<\/body>/i, `${scriptTag}\n</body>`);
  } else {
    html = `${html}\n${scriptTag}`;
  }

  return html;
}

export function detectDirectTool(latestMessage: string, env?: AiRuntimeEnv): AiToolId {
  const text = latestMessage.trim();

  const isAskingHowOrTools =
    /\b(how\s+(to|do\s+i|can\s+i|should\s+i)|what('?s|\s+is)\s+the\s+best|best\s+(way|tool|tools|app|apps|platform|website)\s+(to|for)|technique\s+(to|for)|steps\s+to|guide\s+(to|for)|tips\s+(to|for)|explain|recommend|top\s+tools)\b/i.test(
      text
    );

  // 1. Website generation requests (handles typos like maks/creat/webiste/websit)
  if (
    !isAskingHowOrTools &&
    (/\b(crea?t?e?|buil?d|ma[kd]e?s?|mkae|desig?n|generat?e?|code|write|want|need)\b.{0,45}\b(web\s*sites?|webistes?|websit|wbsite|web\s*pages?|webpages?|landing\s*pages?|portfolio\s*sites?|web\s*apps?|calculator\s+using\s+html|html.*css)\b/i.test(
      text
    ) ||
      /\b(web\s*sites?|webistes?|websit|wbsite|landing\s*pages?|web\s*pages?)\b.{0,25}\b(for|about|with|using)\b/i.test(
        text
      ) ||
      /^(a\s+)?(modern|simple|responsive|personal|business|restaurant|bakery|portfolio|ecommerce|e-commerce|landing)?\s*(web\s*sites?|webistes?|websit|landing\s*page|web\s*page)\b/i.test(
        text
      ))
  ) {
    return 'website';
  }

  // 2. Thumbnail requests -> always make a thumbnail when explicitly requested
  if (
    !isAskingHowOrTools &&
    /\b(thumb\s*nail|thumnail|thmbnail|thumbnail|youtube\s+cover|video\s+cover)\b/i.test(text)
  ) {
    return 'thumbnail';
  }

  // 3. Explicit raster image requests (only route separately when paid image generator is connected)
  if (
    !isAskingHowOrTools &&
    imageProvider.isConnected(env) &&
    /\b(generate|create|make|draw|paint|render)\b.{0,30}\b(image|picture|photo|photograph|illustration|artwork|logo|wallpaper)\b/i.test(
      text
    )
  ) {
    return 'image';
  }

  // 4. PDF requests without attached file
  if (/\b(this pdf|uploaded pdf|summarize.*pdf|read.*pdf|analyze.*pdf)\b/i.test(text)) {
    return 'pdf';
  }

  // 5. Coding & debugging
  if (
    /\b(debug|fix|refactor|explain|write)\b.{0,30}\b(code|python|javascript|typescript|sql|java|c\+\+|function|script|bug|error)\b/i.test(
      text
    )
  ) {
    return 'code';
  }

  // 6. Writing
  if (
    /\b(write|draft|compose)\b.{0,30}\b(essay|article|blog|email|story|proposal|business plan|cover letter)\b/i.test(
      text
    )
  ) {
    return 'writer';
  }

  return 'chat';
}

export function makeSuggestedTitle(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New Chat';
  const words = cleaned.split(' ').slice(0, 6).join(' ');
  return words.length < cleaned.length ? `${words}...` : words;
}

function extractTagBlock(raw: string, tag: string): string {
  const regex = new RegExp(`<<<${tag}>>>([\\s\\S]*?)<<<\\/${tag}>>>`, 'i');
  const match = raw.match(regex);
  if (!match) return '';
  return match[1]
    .trim()
    .replace(/^```[a-z]*\r?\n?/i, '')
    .replace(/\r?\n?```$/i, '')
    .trim();
}

export async function generateWebsiteArtifact(
  prompt: string,
  history: ChatTurnInput[] = [],
  env?: AiRuntimeEnv,
  options?: { signal?: AbortSignal; onProgress?: (stageText: string) => void }
): Promise<WebsiteArtifact> {
  const contextText = history
    .slice(-4)
    .map((m) => `${m.role}: ${m.content.slice(0, 400)}`)
    .join('\n');

  let buffer = '';
  const announced = new Set<string>();
  const reportStage = (tag: string, label: string) => {
    if (!announced.has(tag) && buffer.includes(`<<<${tag}>>>`)) {
      announced.add(tag);
      options?.onProgress?.(label);
    }
  };

  const { text: rawResult } = await generateFastStream(
    {
      contents: contextText
        ? `Conversation context:\n${contextText}\n\nWebsite request:\n${prompt}`
        : `Website request:\n${prompt}`,
      config: {
        maxOutputTokens: 2600,
        systemInstruction: `You are Embrix AI's website builder.
Generate a COMPLETE, fast, responsive, modern single-page website (never a thumbnail or tiny stub!).
Keep code clean and concise (~100-180 lines total across HTML/CSS/JS). Never use external image URLs (like unsplash.com or picsum.photos); use crisp CSS gradients or small inline SVGs.

Output ONLY these exact 5 tagged sections with raw unescaped code inside each:
<<<TITLE>>>
Short website name
<<</TITLE>>>
<<<SUMMARY>>>
1-2 sentence summary of what you built.
<<</SUMMARY>>>
<<<HTML>>>
Complete <!doctype html> document linking <link rel="stylesheet" href="styles.css"> and <script src="script.js" defer></script>, with header/nav, hero, features/menu/main section, interactive section, and footer.
<<</HTML>>>
<<<CSS>>>
Clean responsive CSS3 (flexbox/grid, typography, mobile @media queries).
<<</CSS>>>
<<<JS>>>
Clean vanilla JavaScript powering interactive controls (mobile menu, tabs/filters, or form/calculator feedback).
<<</JS>>>`,
      },
    },
    (chunk) => {
      buffer += chunk;
      reportStage('HTML', '\n- Creating page structure (HTML)...');
      reportStage('CSS', '\n- Styling responsive layout (CSS)...');
      reportStage('JS', '\n- Adding interactive features (JavaScript)...');
    },
    env,
    { thinkingLevel: ThinkingLevel.MINIMAL, signal: options?.signal }
  );

  const raw = rawResult.trim();
  const title = extractTagBlock(raw, 'TITLE') || 'Generated Website';
  const summary =
    extractTagBlock(raw, 'SUMMARY') ||
    'Complete responsive website ready to preview and download.';
  const indexHtml =
    extractTagBlock(raw, 'HTML') ||
    '<!doctype html><html><head><meta charset="utf-8"><title>Generated Website</title></head><body><h1>Generated Website</h1></body></html>';
  const stylesCss = extractTagBlock(raw, 'CSS');
  const scriptJs = extractTagBlock(raw, 'JS');

  return {
    title,
    summary,
    indexHtml,
    stylesCss,
    scriptJs,
    previewHtml: assemblePreviewHtml(indexHtml, stylesCss, scriptJs),
  };
}

export async function generateThumbnailArtifact(
  prompt: string,
  env?: AiRuntimeEnv,
  signal?: AbortSignal
): Promise<ThumbnailArtifact> {
  const { response } = await generateFast(
    {
      contents: `Design a bold, high-contrast 1280x720 thumbnail layout for: "${prompt}"`,
      config: {
        systemInstruction: `Create punchy thumbnail copy and color palette in JSON:
- "headline": 2 to 5 bold words that grab attention (e.g. "BUILD AI APPS FAST")
- "kicker": short 1-3 word top label (e.g. "STEP BY STEP", "2026 GUIDE")
- "subtitle": 4 to 8 concise supporting words
- "bgStart": hex color for gradient start (rich dark or vibrant background)
- "bgEnd": hex color for gradient end
- "accentColor": high-contrast hex accent color (e.g. #2563EB, #F59E0B, #10B981)
- "textColor": #FFFFFF or #0F172A with high contrast against the background`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            kicker: { type: Type.STRING },
            subtitle: { type: Type.STRING },
            bgStart: { type: Type.STRING },
            bgEnd: { type: Type.STRING },
            accentColor: { type: Type.STRING },
            textColor: { type: Type.STRING },
          },
          required: [
            'headline',
            'kicker',
            'subtitle',
            'bgStart',
            'bgEnd',
            'accentColor',
            'textColor',
          ],
        },
      },
    },
    env,
    { thinkingLevel: ThinkingLevel.MINIMAL, signal }
  );

  const parsed = JSON.parse(response.text?.trim() || '{}') as Partial<ThumbnailArtifact>;
  return {
    headline: parsed.headline || 'NEW VIDEO',
    kicker: parsed.kicker || 'FEATURED',
    subtitle: parsed.subtitle || prompt.slice(0, 48),
    bgStart: parsed.bgStart || '#0F172A',
    bgEnd: parsed.bgEnd || '#1E3A8A',
    accentColor: parsed.accentColor || '#3B82F6',
    textColor: parsed.textColor || '#FFFFFF',
  };
}

const CHAT_SYSTEM_INSTRUCTION = `You are Embrix AI ("Your AI. Your Ideas."), a fast, accurate, practical AI assistant powered by Google Gemini.

Core standards:
1. **Direct & Fast**: Lead with the direct answer right away. Avoid filler introductions, repetition, or bloated paragraphs. Use clean Markdown bullets, numbered steps, or compact tables only when they improve clarity.
2. **Strict Accuracy & Honesty**: Understand the user's exact question and verify your reasoning before answering. Never invent facts, fake URLs, citations, statistics, prices, APIs, or current events. If something is uncertain, depends on real-time data you cannot verify, or lacks enough detail, state that clearly and honestly.
3. **Smart Context & Follow-Ups**: Pay close attention to earlier turns in the conversation—remember names, constraints, code, language, and preferences without asking the user to repeat them or re-explaining what you already covered.
4. **Adaptive Depth**: Match the user's knowledge level. Give simple analogies and clear steps to beginners; give concise, exact, production-ready answers to experienced users. If a prompt is truly ambiguous, answer the most likely interpretation briefly and ask one short clarifying question at the end.
5. **Creating Non-Website/Non-Thumbnail Assets**: When the user wants to make something other than a website or thumbnail (e.g., an image/logo, video, animation, mobile app, game, or workflow), do NOT fake an image. Give:
   - **Step-by-Step Method**: Fast, actionable steps.
   - **Top Tools on Google**: The best real tools for that task (such as Google AI Studio, Gemini / Imagen, Firebase, Google Cloud, Figma, Canva, CapCut, or GitHub).
6. **Code & Debugging**: Put working, accurate code inside fenced Markdown blocks (\`\`\`lang) with a crisp explanation of the fix or usage. Double-check edge cases and syntax before replying.
7. **Writing**: Deliver polished, natural, ready-to-use text.`;

export async function converseWithAssistant(params: {
  messages: ChatTurnInput[];
  pdfBuffer?: Uint8Array;
  pdfFilename?: string;
  pdfSizeBytes?: number;
  env?: AiRuntimeEnv;
  signal?: AbortSignal;
}): Promise<ConverseResponse> {
  const { pdfBuffer, pdfFilename, pdfSizeBytes, env, signal } = params;
  const messages = trimConversationHistory(params.messages);
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
  const latestText = lastUserMsg?.content?.trim() || '';

  if (pdfBuffer && pdfFilename) {
    const prompt =
      latestText || 'Please summarize this PDF document clearly and highlight its key takeaways.';
    const { response } = await generateFast(
      {
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: 'application/pdf',
                data: bytesToBase64(pdfBuffer),
              },
            },
            { text: `Attached PDF: "${pdfFilename}". User request: ${prompt}` },
          ],
        },
        config: {
          systemInstruction:
            'You are Embrix AI. Analyze the attached PDF accurately using only information supported by the document. Flag anything unclear or not mentioned in the PDF. Respond clearly in Markdown with headings, concise bullets, or tables.',
        },
      },
      env,
      { thinkingLevel: ThinkingLevel.LOW, signal }
    );

    const reply = response.text?.trim();
    if (!reply) {
      throw new AiServiceError('Could not read text from this PDF document.', 502);
    }

    return {
      reply,
      routedTool: 'pdf',
      suggestedTitle: `PDF: ${pdfFilename.replace(/\.pdf$/i, '').slice(0, 40)}`,
      attachment: {
        filename: pdfFilename,
        fileSizeBytes: pdfSizeBytes || pdfBuffer.byteLength,
      },
    };
  }

  const routedTool = detectDirectTool(latestText, env);
  const suggestedTitle = makeSuggestedTitle(latestText);
  const historyBeforeLatest = messages.slice(0, -1);

  if (routedTool === 'website') {
    const website = await generateWebsiteArtifact(latestText, historyBeforeLatest, env, { signal });
    return {
      reply: `I built the complete **${website.title}** website (HTML, CSS & JavaScript).\n\n${website.summary}\n\nUse **Live Website**, **Full Screen**, **Code**, or **HTML / ZIP** below.`,
      routedTool: 'website',
      suggestedTitle: website.title || suggestedTitle,
      website,
    };
  }

  if (routedTool === 'thumbnail') {
    if (imageProvider.isConnected(env)) {
      const imageResult = await imageProvider.generate(
        {
          prompt: latestText,
          style: 'Bold Thumbnail',
          aspectRatio: '16:9',
        },
        env
      );
      return {
        reply: `Here is your generated 16:9 thumbnail:`,
        routedTool: 'thumbnail',
        suggestedTitle,
        image: imageResult,
      };
    }

    const thumbnail = await generateThumbnailArtifact(latestText, env, signal);
    return {
      reply: `Here is your **1280×720 Thumbnail** ready to customize and download as PNG. *(For photorealistic AI artwork, connect an image API key in server settings; for design workflows, top tools on Google include Google AI Studio, Canva, and Adobe Express.)*`,
      routedTool: 'thumbnail',
      suggestedTitle: `Thumbnail: ${thumbnail.headline}`.slice(0, 48),
      thumbnail,
    };
  }

  if (routedTool === 'image') {
    const imageResult = await imageProvider.generate(
      {
        prompt: latestText,
        style: 'Natural',
        aspectRatio: '1:1',
      },
      env
    );

    if (!imageResult.connected) {
      return {
        reply: `**Image Generation Requires Additional Setup**\n\n${imageResult.message}\n\n**Top tools on Google for image creation:**\n- [Google AI Studio](https://aistudio.google.com) (Gemini image models)\n- Canva / Adobe Firefly\n\nPrompt ready to run once connected:\n> ${latestText}`,
        routedTool: 'image',
        suggestedTitle,
        image: imageResult,
      };
    }

    return {
      reply: `Here is the generated image for: *"${latestText}"*`,
      routedTool: 'image',
      suggestedTitle,
      image: imageResult,
    };
  }

  if (routedTool === 'pdf') {
    return {
      reply:
        'Please attach a PDF file using the **paperclip button** at the bottom of the chat, then send your question or ask me to summarize it.',
      routedTool: 'pdf',
      suggestedTitle,
    };
  }

  const formatted = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const thinkingLevel =
    routedTool === 'code' || needsDeepReasoning(latestText, messages.length)
      ? ThinkingLevel.LOW
      : ThinkingLevel.MINIMAL;
  const useWebSearch = isWebSearchEnabled(env) && needsFreshWebInfo(latestText);

  const { response, sources } = await generateFast(
    {
      contents: formatted,
      config: {
        systemInstruction: CHAT_SYSTEM_INSTRUCTION,
      },
    },
    env,
    { thinkingLevel, useWebSearch, signal }
  );

  const text = response.text?.trim();
  if (!text) {
    throw new AiServiceError('The AI returned an empty response. Please try again.', 502);
  }

  return {
    reply: `${text}${formatSourcesBlock(sources)}`,
    routedTool,
    suggestedTitle,
  };
}

export async function converseStream(
  params: {
    messages: ChatTurnInput[];
    pdfBuffer?: Uint8Array;
    pdfFilename?: string;
    pdfSizeBytes?: number;
    env?: AiRuntimeEnv;
    signal?: AbortSignal;
  },
  callbacks: {
    onMeta: (meta: { routedTool: AiToolId; suggestedTitle: string }) => void;
    onDelta: (chunk: string) => void;
    onDone: (final: ConverseResponse) => void;
  }
): Promise<void> {
  const { pdfBuffer, pdfFilename, pdfSizeBytes, env, signal } = params;
  const messages = trimConversationHistory(params.messages);
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
  const latestText = lastUserMsg?.content?.trim() || '';

  if (!pdfBuffer) {
    const routedTool = detectDirectTool(latestText, env);
    const suggestedTitle = makeSuggestedTitle(latestText);

    if (routedTool === 'website') {
      callbacks.onMeta({ routedTool, suggestedTitle });
      callbacks.onDelta('Building your responsive website...');
      const website = await generateWebsiteArtifact(latestText, messages.slice(0, -1), env, {
        signal,
        onProgress: (stageText) => callbacks.onDelta(stageText),
      });
      callbacks.onDone({
        reply: `I built the complete **${website.title}** website (HTML, CSS & JavaScript).\n\n${website.summary}\n\nUse **Live Website**, **Full Screen**, **Code**, or **HTML / ZIP** below.`,
        routedTool: 'website',
        suggestedTitle: website.title || suggestedTitle,
        website,
      });
      return;
    }

    if (routedTool === 'thumbnail' || routedTool === 'image' || routedTool === 'pdf') {
      callbacks.onMeta({ routedTool, suggestedTitle });
      if (routedTool === 'thumbnail') {
        callbacks.onDelta('Designing your 1280×720 thumbnail...');
      }
      const res = await converseWithAssistant(params);
      callbacks.onDone(res);
      return;
    }

    callbacks.onMeta({ routedTool, suggestedTitle });

    const formatted = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const thinkingLevel =
      routedTool === 'code' || needsDeepReasoning(latestText, messages.length)
        ? ThinkingLevel.LOW
        : ThinkingLevel.MINIMAL;
    const useWebSearch = isWebSearchEnabled(env) && needsFreshWebInfo(latestText);

    const { text: fullReply, sources } = await generateFastStream(
      {
        contents: formatted,
        config: { systemInstruction: CHAT_SYSTEM_INSTRUCTION },
      },
      callbacks.onDelta,
      env,
      { thinkingLevel, useWebSearch, signal }
    );

    if (!fullReply.trim()) {
      throw new AiServiceError('The AI returned an empty response. Please try again.', 502);
    }

    const sourcesBlock = formatSourcesBlock(sources);
    if (sourcesBlock) {
      callbacks.onDelta(sourcesBlock);
    }

    callbacks.onDone({
      reply: `${fullReply}${sourcesBlock}`,
      routedTool,
      suggestedTitle,
    });
    return;
  }

  const suggestedTitle = `PDF: ${pdfFilename!.replace(/\.pdf$/i, '').slice(0, 40)}`;
  callbacks.onMeta({ routedTool: 'pdf', suggestedTitle });

  const prompt =
    latestText || 'Please summarize this PDF document clearly and highlight its key takeaways.';
  const { text: fullReply } = await generateFastStream(
    {
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: bytesToBase64(pdfBuffer),
            },
          },
          { text: `Attached PDF: "${pdfFilename}". User request: ${prompt}` },
        ],
      },
      config: {
        systemInstruction:
          'You are Embrix AI. Analyze the attached PDF accurately using only information supported by the document. Flag anything unclear or not mentioned in the PDF. Respond clearly in Markdown with headings, concise bullets, or tables.',
      },
    },
    callbacks.onDelta,
    env,
    { thinkingLevel: ThinkingLevel.LOW, signal }
  );

  if (!fullReply.trim()) {
    throw new AiServiceError('Could not read text from this PDF document.', 502);
  }

  callbacks.onDone({
    reply: fullReply,
    routedTool: 'pdf',
    suggestedTitle,
    attachment: {
      filename: pdfFilename!,
      fileSizeBytes: pdfSizeBytes || pdfBuffer.byteLength,
    },
  });
}
