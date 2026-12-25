import type { Server as HttpServer, IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import { readEnvValue } from './client.ts';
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
} from './liveConfig.ts';

// Dedicated module-scope client for Live API (BidiGenerateContent requires v1beta; SDK 3.x defaults to v1).
let cachedLiveKey: string | null = null;
let cachedLiveClient: GoogleGenAI | null = null;

function getLiveClient(): GoogleGenAI | null {
  const apiKey = readEnvValue('GEMINI_API_KEY');
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  if (!cachedLiveClient || cachedLiveKey !== apiKey) {
    cachedLiveKey = apiKey;
    cachedLiveClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedLiveClient;
}

function safeSendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore write failure on closing socket
  }
}

function rejectUpgrade(socket: Duplex, statusCode: number, reason: string) {
  try {
    socket.write(
      `HTTP/1.1 ${statusCode} ${reason}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${reason}`
    );
  } catch {
    // ignore
  }
  socket.destroy();
}

export function attachLiveWebSocketServer(server: HttpServer, allowedOrigins: string[]) {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: LIVE_MAX_CLIENT_MESSAGE_BYTES,
  });

  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    let pathname = '';
    let searchParams: URLSearchParams | null = null;
    try {
      const parsed = new URL(req.url || '/', 'http://localhost');
      pathname = parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, '') : parsed.pathname;
      searchParams = parsed.searchParams;
    } catch {
      rejectUpgrade(socket, 400, 'Bad Request');
      return;
    }

    if (pathname !== '/api/live') {
      // Do not intercept upgrades meant for other paths (e.g. Vite)
      return;
    }

    const origin = req.headers.origin;
    const rawForwarded = req.headers['x-forwarded-host'];
    const hostHeader =
      (Array.isArray(rawForwarded) ? rawForwarded[0] : rawForwarded) || req.headers.host;

    if (!isAllowedLiveOrigin(origin, hostHeader, allowedOrigins)) {
      rejectUpgrade(socket, 403, 'Forbidden');
      return;
    }

    wss.handleUpgrade(req, socket, head, (clientWs) => {
      wss.emit('connection', clientWs, req, searchParams);
    });
  });

  wss.on(
    'connection',
    async (clientWs: WebSocket, _req: IncomingMessage, searchParams: URLSearchParams | null) => {
      const liveAi = getLiveClient();
      if (!liveAi) {
        safeSendJson(clientWs, {
          type: 'error',
          code: 'AI_NOT_CONFIGURED',
          message: 'Live Voice is not configured yet. Please set GEMINI_API_KEY in Settings > Secrets.',
          fatal: true,
        });
        clientWs.close(1011, 'Not configured');
        return;
      }

      const voiceName = resolveLiveVoice(searchParams?.get('voice'));
      let closed = false;
      let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
      let maxDurationTimer: ReturnType<typeof setTimeout> | null = null;
      let setupTimer: ReturnType<typeof setTimeout> | null = null;
      let keepaliveTimer: ReturnType<typeof setInterval> | null = null;
      let awaitingPong = false;

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (setupTimer) {
          clearTimeout(setupTimer);
          setupTimer = null;
        }
        if (maxDurationTimer) {
          clearTimeout(maxDurationTimer);
          maxDurationTimer = null;
        }
        if (keepaliveTimer) {
          clearInterval(keepaliveTimer);
          keepaliveTimer = null;
        }
        if (session) {
          const active = session;
          session = null;
          try {
            active.close();
          } catch {
            // ignore close error
          }
        }
        if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
          try {
            clientWs.close(1000, 'Session ended');
          } catch {
            // ignore
          }
        }
      };

      clientWs.on('close', cleanup);
      clientWs.on('error', cleanup);
      clientWs.on('pong', () => {
        awaitingPong = false;
      });

      setupTimer = setTimeout(() => {
        setupTimer = null;
        safeSendJson(clientWs, {
          type: 'error',
          code: 'LIVE_SETUP_TIMEOUT',
          message: 'Live Voice took too long to connect. Please try again.',
          fatal: false,
        });
        cleanup();
      }, 15_000);

      keepaliveTimer = setInterval(() => {
        if (clientWs.readyState !== WebSocket.OPEN) {
          cleanup();
          return;
        }
        if (awaitingPong) {
          cleanup();
          return;
        }
        awaitingPong = true;
        try {
          clientWs.ping();
        } catch {
          cleanup();
        }
      }, 25_000);

      maxDurationTimer = setTimeout(() => {
        safeSendJson(clientWs, {
          type: 'error',
          code: 'SESSION_LIMIT',
          message: 'Live Voice session reached the 30-minute limit. Tap Live Voice to start again.',
          fatal: true,
        });
        cleanup();
      }, LIVE_SESSION_MAX_DURATION_MS);

      const sessionPromise = liveAi.live
        .connect({
          model: LIVE_MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: LIVE_SYSTEM_INSTRUCTION,
          },
          callbacks: {
            onopen: () => {
              if (setupTimer) {
                clearTimeout(setupTimer);
                setupTimer = null;
              }
              if (!closed) {
                safeSendJson(clientWs, { type: 'ready', voice: voiceName, model: LIVE_MODEL });
              }
            },
            onmessage: (message: LiveServerMessage) => {
              if (closed) return;
              const content = message.serverContent;
              if (!content) return;

              if (content.inputTranscription?.text) {
                safeSendJson(clientWs, {
                  type: 'inputTranscript',
                  text: content.inputTranscription.text,
                });
              }

              if (content.outputTranscription?.text) {
                safeSendJson(clientWs, {
                  type: 'outputTranscript',
                  text: content.outputTranscription.text,
                });
              }

              const parts = content.modelTurn?.parts;
              if (Array.isArray(parts)) {
                for (const part of parts) {
                  if (part.inlineData?.data) {
                    safeSendJson(clientWs, {
                      type: 'audio',
                      data: part.inlineData.data,
                      mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
                    });
                  }
                }
              }

              if (content.interrupted) {
                safeSendJson(clientWs, { type: 'interrupted' });
              }

              if (content.interactionStatus) {
                safeSendJson(clientWs, {
                  type: 'status',
                  interactionStatus: content.interactionStatus,
                });
              }

              if (content.turnComplete) {
                safeSendJson(clientWs, { type: 'turnComplete' });
              }
            },
            onerror: (errEvent) => {
              if (closed) return;
              const rawMsg =
                errEvent && typeof errEvent === 'object' && 'message' in errEvent
                  ? String((errEvent as { message?: unknown }).message || '')
                  : 'Gemini Live connection error.';
              const normalized = classifyLiveError(rawMsg);
              console.error('PakMind AI Live error:', rawMsg);
              safeSendJson(clientWs, {
                type: 'error',
                code: normalized.code,
                message: normalized.message,
                fatal: normalized.fatal,
              });
              if (normalized.fatal) {
                cleanup();
              }
            },
            onclose: (closeEvent) => {
              if (closed) return;
              const reason =
                closeEvent && typeof closeEvent === 'object' && 'reason' in closeEvent
                  ? String((closeEvent as { reason?: unknown }).reason || '')
                  : '';
              const code =
                closeEvent && typeof closeEvent === 'object' && 'code' in closeEvent
                  ? Number((closeEvent as { code?: unknown }).code || 0)
                  : 0;
              if (code && code !== 1000 && code !== 1001) {
                const normalized = classifyLiveError(reason, code);
                safeSendJson(clientWs, {
                  type: 'error',
                  code: normalized.code,
                  message: normalized.message,
                  fatal: normalized.fatal,
                });
              }
              cleanup();
            },
          },
        })
        .catch((err) => {
          const rawMsg = err instanceof Error ? err.message : String(err);
          const normalized = classifyLiveError(rawMsg);
          console.error('PakMind AI Live connect failed:', rawMsg);
          safeSendJson(clientWs, {
            type: 'error',
            code: normalized.code,
            message: normalized.message,
            fatal: normalized.fatal,
          });
          cleanup();
          return null;
        });

      clientWs.on('message', (rawData) => {
        if (closed) return;
        let parsed: { type?: unknown; data?: unknown; text?: unknown };
        try {
          parsed = JSON.parse(rawData.toString()) as {
            type?: unknown;
            data?: unknown;
            text?: unknown;
          };
        } catch {
          return;
        }

        if (parsed.type === 'ping') {
          safeSendJson(clientWs, { type: 'pong' });
          return;
        }

        if (parsed.type === 'end') {
          cleanup();
          return;
        }

        if (parsed.type === 'audio' && isValidPcmBase64(parsed.data)) {
          const audioData = parsed.data;
          void sessionPromise.then((activeSession) => {
            if (closed || !activeSession) return;
            try {
              activeSession.sendRealtimeInput({
                audio: {
                  data: audioData,
                  mimeType: LIVE_INPUT_MIME,
                },
              });
            } catch {
              cleanup();
            }
          });
          return;
        }

        if (parsed.type === 'text' && typeof parsed.text === 'string') {
          const text = parsed.text.trim().slice(0, 1000);
          if (text) {
            void sessionPromise.then((activeSession) => {
              if (closed || !activeSession) return;
              try {
                activeSession.sendRealtimeInput({ text });
              } catch {
                cleanup();
              }
            });
          }
        }
      });

      session = await sessionPromise;
      if (!session || closed) return;
    }
  );

  return wss;
}
