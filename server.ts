import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { attachLiveWebSocketServer } from './server/ai/liveBridge.ts';
import {
  clearSessionCookie,
  extractAuthUser,
  hashPassword,
  requireAuth,
  setSessionCookie,
  signSessionToken,
  toPublicUser,
  verifyCsrfOnCookieMutation,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  createUser,
  deleteConversationForUser,
  findUserByEmail,
  listUserConversations,
  updateConversationForUser,
  updateUser,
  upsertConversationForUser,
} from './server/storage.ts';
import {
  getGeminiClient,
  hasConfiguredGeminiKey,
  isWebSearchEnabled,
  normalizeAiError,
} from './server/ai/client.ts';
import {
  assemblePreviewHtml,
  converseStream,
  converseWithAssistant,
  sanitizeTurns,
} from './server/ai/providers/textProvider.ts';
import { imageProvider } from './server/ai/providers/imageProvider.ts';
import {
  MAX_PDF_BYTES,
  detectExtensionKind,
  validateAttachmentUpload,
} from './server/ai/fileValidation.ts';
import type { ChatMessage } from './src/types/ai.ts';

const PORT = Number(process.env.PORT) || 3000;

const VALID_ASPECT_RATIOS = new Set(['1:1', '16:9', '4:3', '3:4']);

const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    const detected = detectExtensionKind(file.originalname, file.mimetype);
    if (detected) {
      cb(null, true);
    } else {
      cb(
        new Error(
          'Unsupported file type. Upload a PDF (.pdf) or an image (.jpg, .jpeg, .png, .webp).'
        )
      );
    }
  },
});

function formatUploadError(uploadErr: unknown): { status: number; message: string } {
  if (uploadErr && typeof uploadErr === 'object' && 'code' in uploadErr) {
    const code = (uploadErr as { code?: string }).code;
    if (code === 'LIMIT_FILE_SIZE') {
      return {
        status: 413,
        message: 'File is too large. Maximum supported size is 25 MB for PDFs and 10 MB for images.',
      };
    }
  }
  return {
    status: 400,
    message: uploadErr instanceof Error ? uploadErr.message : 'Invalid file upload.',
  };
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

function asyncHandler(
  handler: (
    req: AuthenticatedRequest,
    res: express.Response,
    next: express.NextFunction
  ) => Promise<void>
): express.RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req as AuthenticatedRequest, res, next)).catch(next);
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  // --- API Normalization & CORS Preflight (must run before body parsing so 400/413 errors keep CORS headers) ---
  const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);

  app.use('/api', (req, res, next) => {
    const qIdx = req.url.indexOf('?');
    const rawPath = qIdx >= 0 ? req.url.slice(0, qIdx) : req.url;
    const query = qIdx >= 0 ? req.url.slice(qIdx) : '';
    if (rawPath.length > 1 && rawPath.endsWith('/')) {
      req.url = `${rawPath.replace(/\/+$/, '')}${query}`;
    }

    const origin = req.get('Origin');
    if (origin) {
      const normalizedOrigin = origin.replace(/\/+$/, '').toLowerCase();
      const rawForwardedHost = req.get('X-Forwarded-Host') || '';
      const rawHost = rawForwardedHost.split(',')[0].trim() || req.get('Host') || '';
      const normalizedHost = rawHost.toLowerCase();
      let sameOrigin = false;
      try {
        sameOrigin = Boolean(normalizedHost && new URL(normalizedOrigin).host.toLowerCase() === normalizedHost);
      } catch {
        sameOrigin = false;
      }
      if (sameOrigin || allowedOrigins.includes(normalizedOrigin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Vary', 'Origin');
      }
    }

    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    res.setHeader('Access-Control-Expose-Headers', 'Allow, Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400');

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '6mb' }));

  // --- Health & Capabilities ---
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const hasGeminiKey = hasConfiguredGeminiKey();
      res.json({
        ok: true,
        runtime: 'node-express',
        capabilities: {
          chat: hasGeminiKey,
          router: hasGeminiKey,
          website: hasGeminiKey,
          code: hasGeminiKey,
          writer: hasGeminiKey,
          pdf: hasGeminiKey,
          image: imageProvider.isConnected(),
          imageModel: imageProvider.model,
          webSearch: isWebSearchEnabled(),
          liveVoice: hasGeminiKey,
        },
      });
    } catch (err) {
      console.error('PakMind.Ai health check warning:', err instanceof Error ? err.message : err);
      res.json({
        ok: true,
        runtime: 'node-express',
        capabilities: {
          chat: false,
          router: false,
          website: false,
          code: false,
          writer: false,
          pdf: false,
          image: false,
          imageModel: imageProvider.model,
          webSearch: false,
          liveVoice: false,
        },
      });
    }
  });

  // --- Authentication & Profile ---
  app.post('/api/auth/signup', async (req, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (name.length < 2 || name.length > 60) {
        res.status(400).json({ error: 'Name must be between 2 and 60 characters.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }

      if (findUserByEmail(email)) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const { hash, salt } = hashPassword(password);
      const now = new Date().toISOString();
      const user = await createUser({
        id: crypto.randomUUID(),
        name,
        email,
        bio: '',
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: now,
        updatedAt: now,
      });

      const token = signSessionToken(user.id);
      setSessionCookie(res, token);
      res.status(201).json({ user: toPublicUser(user), token });
    } catch (err) {
      const message =
        err instanceof Error && err.message === 'EMAIL_EXISTS'
          ? 'An account with this email already exists.'
          : 'Unable to create account right now.';
      res.status(400).json({ error: message });
    }
  });

  app.post(
    '/api/auth/signin',
    asyncHandler(async (req, res) => {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const user = findUserByEmail(email);
      if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const token = signSessionToken(user.id);
      setSessionCookie(res, token);
      res.json({ user: toPublicUser(user), token });
    })
  );

  app.post('/api/auth/signout', (req, res) => {
    if (!verifyCsrfOnCookieMutation(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const user = extractAuthUser(req);
    if (!user) {
      res.json({ user: null });
      return;
    }
    res.json({ user: toPublicUser(user) });
  });

  app.patch(
    '/api/auth/profile',
    requireAuth,
    asyncHandler(async (req, res) => {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const bio = typeof req.body?.bio === 'string' ? req.body.bio.trim().slice(0, 240) : '';

      if (name.length < 2 || name.length > 60) {
        res.status(400).json({ error: 'Name must be between 2 and 60 characters.' });
        return;
      }

      const updated = await updateUser(req.user!.id, {
        name,
        bio,
        updatedAt: new Date().toISOString(),
      });
      if (!updated) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }
      res.json({ user: toPublicUser(updated) });
    })
  );

  app.post(
    '/api/auth/password',
    requireAuth,
    asyncHandler(async (req, res) => {
      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (!verifyPassword(currentPassword, req.user!.passwordHash, req.user!.passwordSalt)) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
      if (newPassword.length < 6 || newPassword.length > 128) {
        res.status(400).json({ error: 'New password must be at least 6 characters.' });
        return;
      }

      const { hash, salt } = hashPassword(newPassword);
      await updateUser(req.user!.id, {
        passwordHash: hash,
        passwordSalt: salt,
        updatedAt: new Date().toISOString(),
      });
      res.json({ ok: true });
    })
  );

  // --- Persistent Conversations ---
  app.get('/api/conversations', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const conversations = listUserConversations(req.user!.id);
      res.json({ conversations });
    } catch (err) {
      console.error('PakMind.Ai conversations read error:', err instanceof Error ? err.message : err);
      res.status(500).json({ error: 'Could not load conversations right now.' });
    }
  });

  app.post(
    '/api/conversations',
    requireAuth,
    asyncHandler(async (req, res) => {
      const id =
        typeof req.body?.id === 'string' && req.body.id.trim()
          ? req.body.id.trim()
          : crypto.randomUUID();
      const title =
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 120)
          : 'New Chat';
      const saved = Boolean(req.body?.saved);
      const messages = Array.isArray(req.body?.messages) ? (req.body.messages as ChatMessage[]) : [];
      const createdAt =
        typeof req.body?.createdAt === 'string' ? req.body.createdAt : new Date().toISOString();
      const updatedAt = new Date().toISOString();

      const conversation = await upsertConversationForUser({
        id,
        userId: req.user!.id,
        title,
        saved,
        messages,
        createdAt,
        updatedAt,
      });
      res.status(201).json({ conversation });
    })
  );

  app.patch(
    '/api/conversations/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const updates: {
        title?: string;
        saved?: boolean;
        messages?: ChatMessage[];
        updatedAt: string;
      } = {
        updatedAt: new Date().toISOString(),
      };

      if (typeof req.body?.title === 'string' && req.body.title.trim()) {
        updates.title = req.body.title.trim().slice(0, 120);
      }
      if (typeof req.body?.saved === 'boolean') {
        updates.saved = req.body.saved;
      }
      if (Array.isArray(req.body?.messages)) {
        updates.messages = req.body.messages as ChatMessage[];
      }

      const updated = await updateConversationForUser(req.params.id, req.user!.id, updates);
      if (!updated) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      res.json({ conversation: updated });
    })
  );

  app.delete(
    '/api/conversations/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const deleted = await deleteConversationForUser(req.params.id, req.user!.id);
      if (!deleted) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      res.json({ ok: true });
    })
  );

  // --- Unified Conversational AI Endpoint (JSON or multipart PDF/Image) ---
  app.post('/api/ai/converse', (req, res) => {
    const contentType = req.headers['content-type'] || '';
    const handleConverse = async (rawMessages: unknown, file?: Express.Multer.File) => {
      try {
        const parsedMessages = typeof rawMessages === 'string' ? JSON.parse(rawMessages) : rawMessages;
        const messages = sanitizeTurns(parsedMessages);

        let attachment:
          | {
              bytes: Uint8Array;
              filename: string;
              sizeBytes: number;
              kind: 'pdf' | 'image';
              mimeType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
            }
          | undefined;

        if (file) {
          const validation = validateAttachmentUpload({
            filename: file.originalname,
            mimeType: file.mimetype,
            bytes: new Uint8Array(file.buffer),
          });
          if (!validation.ok) {
            res.status(validation.status).json({ error: validation.error });
            return;
          }
          attachment = {
            bytes: new Uint8Array(file.buffer),
            filename: validation.filename,
            sizeBytes: file.buffer.byteLength,
            kind: validation.kind,
            mimeType: validation.mimeType,
          };
        }

        const hasUserContent = messages.some((m) => m.role === 'user' && m.content.trim().length > 0);
        if (!hasUserContent && !attachment) {
          res.status(400).json({ error: 'Please enter a message or attach a PDF or image file.' });
          return;
        }

        const abortController = new AbortController();
        res.on('close', () => {
          if (!res.writableEnded) {
            abortController.abort();
          }
        });

        const result = await converseWithAssistant({
          messages,
          attachment,
          signal: abortController.signal,
        });

        if (!res.writableEnded) {
          res.json(result);
        }
      } catch (err) {
        const normalized = normalizeAiError(err);
        if (normalized.code === 'ABORTED' || res.writableEnded) return;
        res.status(normalized.status).json({ error: normalized.message, code: normalized.code });
      }
    };

    if (contentType.includes('multipart/form-data')) {
      attachmentUpload.single('file')(req, res, (uploadErr) => {
        if (uploadErr) {
          const formatted = formatUploadError(uploadErr);
          res.status(formatted.status).json({ error: formatted.message });
          return;
        }
        void handleConverse(req.body?.messages, req.file);
      });
    } else {
      void handleConverse(req.body?.messages);
    }
  });

  app.post('/api/ai/converse/stream', (req, res) => {
    const contentType = req.headers['content-type'] || '';
    const handleStream = async (rawMessages: unknown, file?: Express.Multer.File) => {
      try {
        const parsedMessages = typeof rawMessages === 'string' ? JSON.parse(rawMessages) : rawMessages;
        const messages = sanitizeTurns(parsedMessages);

        let attachment:
          | {
              bytes: Uint8Array;
              filename: string;
              sizeBytes: number;
              kind: 'pdf' | 'image';
              mimeType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
            }
          | undefined;

        if (file) {
          const validation = validateAttachmentUpload({
            filename: file.originalname,
            mimeType: file.mimetype,
            bytes: new Uint8Array(file.buffer),
          });
          if (!validation.ok) {
            res.status(validation.status).json({ error: validation.error });
            return;
          }
          attachment = {
            bytes: new Uint8Array(file.buffer),
            filename: validation.filename,
            sizeBytes: file.buffer.byteLength,
            kind: validation.kind,
            mimeType: validation.mimeType,
          };
        }

        const hasUserContent = messages.some((m) => m.role === 'user' && m.content.trim().length > 0);
        if (!hasUserContent && !attachment) {
          res.status(400).json({ error: 'Please enter a message or attach a PDF or image file.' });
          return;
        }

        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        req.socket?.setNoDelay?.(true);
        res.flushHeaders?.();
        res.write(': connected\n\n');

        const abortController = new AbortController();
        const onClose = () => {
          if (!res.writableEnded) {
            abortController.abort();
          }
        };
        res.on('close', onClose);

        const heartbeat = setInterval(() => {
          if (res.writableEnded || res.destroyed || abortController.signal.aborted) return;
          try {
            res.write(': keepalive\n\n');
          } catch {
            abortController.abort();
          }
        }, 12_000);

        const sendEvent = (event: string, data: unknown) => {
          if (res.writableEnded || res.destroyed || abortController.signal.aborted) return;
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        };

        try {
          await converseStream(
            {
              messages,
              attachment,
              signal: abortController.signal,
            },
            {
              onMeta: (meta) => sendEvent('meta', meta),
              onDelta: (text) => sendEvent('delta', { text }),
              onDone: (final) => {
                sendEvent('done', final);
                if (!res.writableEnded) res.end();
              },
            }
          );
        } finally {
          clearInterval(heartbeat);
          res.off('close', onClose);
        }
      } catch (err) {
        const normalized = normalizeAiError(err);
        if (normalized.code === 'ABORTED' || res.writableEnded || res.destroyed) return;
        if (!res.headersSent) {
          res.status(normalized.status).json({ error: normalized.message, code: normalized.code });
        } else {
          res.write(
            `event: error\ndata: ${JSON.stringify({
              error: normalized.message,
              code: normalized.code,
              status: normalized.status,
            })}\n\n`
          );
          res.end();
        }
      }
    };

    if (contentType.includes('multipart/form-data')) {
      attachmentUpload.single('file')(req, res, (uploadErr) => {
        if (uploadErr) {
          const formatted = formatUploadError(uploadErr);
          res.status(formatted.status).json({ error: formatted.message });
          return;
        }
        void handleStream(req.body?.messages, req.file);
      });
    } else {
      void handleStream(req.body?.messages);
    }
  });

  // --- Dedicated Real AI Image Generation Endpoint ---
  app.post(
    '/api/ai/image',
    asyncHandler(async (req, res) => {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      const style =
        typeof req.body?.style === 'string' ? req.body.style.trim().slice(0, 60) : 'Natural';
      const rawRatio =
        typeof req.body?.aspectRatio === 'string' ? req.body.aspectRatio.trim() : '1:1';
      const aspectRatio = (VALID_ASPECT_RATIOS.has(rawRatio) ? rawRatio : '1:1') as
        | '1:1'
        | '16:9'
        | '4:3'
        | '3:4';

      if (!prompt) {
        res
          .status(400)
          .json({ error: 'Please enter a prompt describing the image you want to create.' });
        return;
      }
      if (prompt.length > 1000) {
        res.status(400).json({ error: 'Image prompt must be 1000 characters or fewer.' });
        return;
      }

      const image = await imageProvider.generate({ prompt, style, aspectRatio });
      if (image.connected && image.imageDataUrl) {
        res.json({ image });
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.status(mapImageErrorStatus(image.errorCode)).json({
        error: image.message || 'Could not generate image.',
        code: image.errorCode || 'IMAGE_GENERATION_FAILED',
        image,
      });
    })
  );

  app.post('/api/ai/website/preview', (req, res) => {
    const indexHtml = typeof req.body?.indexHtml === 'string' ? req.body.indexHtml : '';
    const stylesCss = typeof req.body?.stylesCss === 'string' ? req.body.stylesCss : '';
    const scriptJs = typeof req.body?.scriptJs === 'string' ? req.body.scriptJs : '';
    res.json({ previewHtml: assemblePreviewHtml(indexHtml, stylesCss, scriptJs) });
  });

  // --- Explicit 405 & 404 responses for /api/* ---
  const postOnlyRoutes = [
    '/api/ai/converse',
    '/api/ai/converse/stream',
    '/api/ai/image',
    '/api/ai/website/preview',
    '/api/auth/signup',
    '/api/auth/signin',
    '/api/auth/signout',
    '/api/auth/password',
  ];
  for (const route of postOnlyRoutes) {
    app.all(route, (_req, res) => {
      res.setHeader('Allow', 'POST, OPTIONS');
      res.status(405).json({ error: 'Method Not Allowed. Use POST.' });
    });
  }
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // Always return JSON (never Express HTML pages) for /api middleware errors
  app.use(
    '/api',
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (res.headersSent) {
        res.end();
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      const errObj = (err && typeof err === 'object' ? err : {}) as {
        type?: string;
        status?: number;
        statusCode?: number;
        code?: string;
      };
      if (errObj.type === 'entity.too.large' || errObj.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({
          error: 'Request payload is too large. Maximum supported size is 25 MB for PDFs and 10 MB for images.',
          code: 'PAYLOAD_TOO_LARGE',
        });
        return;
      }
      if (errObj.type === 'entity.parse.failed' || err instanceof SyntaxError) {
        res.status(400).json({
          error: 'Invalid JSON request body.',
          code: 'INVALID_JSON',
        });
        return;
      }
      const status =
        typeof errObj.status === 'number' && errObj.status >= 400 && errObj.status < 600
          ? errObj.status
          : typeof errObj.statusCode === 'number' && errObj.statusCode >= 400 && errObj.statusCode < 600
            ? errObj.statusCode
            : 500;
      console.error('PakMind.Ai API middleware error:', err instanceof Error ? err.message : err);
      res.status(status).json({
        error:
          status >= 500
            ? 'The server ran into a temporary error. Please try again in a moment.'
            : 'Invalid API request.',
        code: status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST',
      });
    }
  );

  // --- Frontend Serving ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexPath = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (!fs.existsSync(indexPath)) {
        res.status(503).type('text/plain').send('PakMind.Ai is starting up. Please refresh in a moment.');
        return;
      }
      res.sendFile(indexPath, (err) => {
        if (err && !res.headersSent) {
          res.status(503).type('text/plain').send('PakMind.Ai is temporarily busy. Please refresh.');
        }
      });
    });
  }

  // Pre-warm cached Gemini client object without making any external API call
  if (hasConfiguredGeminiKey()) {
    try {
      getGeminiClient();
    } catch {
      // Non-fatal; health endpoint reports configuration accurately
    }
  }

  const httpServer = http.createServer(app);
  attachLiveWebSocketServer(httpServer, allowedOrigins);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`PakMind.Ai server running on http://0.0.0.0:${PORT}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('PakMind.Ai unhandled promise rejection:', reason instanceof Error ? reason.message : reason);
});

process.on('uncaughtException', (err) => {
  console.error('PakMind.Ai uncaught exception:', err.message);
});

startServer().catch((err) => {
  console.error('PakMind.Ai server failed to start:', err instanceof Error ? err.message : err);
  process.exit(1);
});
