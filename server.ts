import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import {
  MAX_ARCHIVE_BYTES,
  parseProjectArchive,
} from './server/archiveParser.ts';
import type { ParsedSourceFile } from './server/archiveParser.ts';
import {
  answerProjectQuestion,
  runArchitectureAudit,
} from './server/geminiAuditor.ts';
import type { AnalyzeResponse, AuditReport, ChatMessage } from './src/types/audit.ts';

interface StoredSession {
  id: string;
  createdAt: number;
  archiveName: string;
  archiveSize: number;
  totalFiles: number;
  totalSourceFiles: number;
  totalLines: number;
  skippedEntries: number;
  files: ParsedSourceFile[];
  fileMap: Map<string, ParsedSourceFile>;
  report: AuditReport;
}

const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_SESSIONS = 20;
const sessions = new Map<string, StoredSession>();

function pruneSessions() {
  const now = Date.now();
  for (const [id, session] of sessions.entries()) {
    if (now - session.createdAt > SESSION_TTL_MS) {
      sessions.delete(id);
    }
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_ARCHIVE_BYTES,
    files: 1,
  },
});

async function startServer() {
  const app = express();
  const port = 3000;

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  app.post(
    '/api/archive/analyze',
    upload.single('archive'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'Файл архива не передан.' });
          return;
        }

        const parsed = await parseProjectArchive(
          req.file.buffer,
          req.file.originalname || 'project.tar',
        );

        const report = await runArchitectureAudit(parsed);

        pruneSessions();
        const sessionId = crypto.randomUUID();
        const fileMap = new Map<string, ParsedSourceFile>();
        for (const f of parsed.files) {
          fileMap.set(f.path, f);
        }

        sessions.set(sessionId, {
          id: sessionId,
          createdAt: Date.now(),
          archiveName: parsed.archiveName,
          archiveSize: parsed.archiveSize,
          totalFiles: parsed.totalFiles,
          totalSourceFiles: parsed.totalSourceFiles,
          totalLines: parsed.totalLines,
          skippedEntries: parsed.skippedEntries,
          files: parsed.files,
          fileMap,
          report,
        });

        const payload: AnalyzeResponse = {
          sessionId,
          archiveName: parsed.archiveName,
          archiveSize: parsed.archiveSize,
          totalFiles: parsed.totalFiles,
          totalSourceFiles: parsed.totalSourceFiles,
          totalLines: parsed.totalLines,
          skippedEntries: parsed.skippedEntries,
          files: parsed.files.map(({ path: p, size, lines, language }) => ({
            path: p,
            size,
            lines,
            language,
          })),
          report,
        };

        res.json(payload);
      } catch (err) {
        next(err);
      }
    },
  );

  app.get('/api/archive/:sessionId/file', (req: Request, res: Response) => {
    const sessionId = String(req.params.sessionId ?? '');
    const filePath = typeof req.query.path === 'string' ? req.query.path : '';
    const session = sessions.get(sessionId);

    if (!session) {
      res.status(404).json({
        error: 'Сессия анализа не найдена или истекла. Загрузите архив повторно.',
      });
      return;
    }

    const file = session.fileMap.get(filePath);
    if (!file) {
      res.status(404).json({ error: 'Файл не найден в загруженном архиве.' });
      return;
    }

    res.json({
      path: file.path,
      size: file.size,
      lines: file.lines,
      language: file.language,
      content: file.content,
    });
  });

  app.post(
    '/api/archive/:sessionId/chat',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const sessionId = String(req.params.sessionId ?? '');
        const session = sessions.get(sessionId);

        if (!session) {
          res.status(404).json({
            error: 'Сессия анализа не найдена или истекла. Загрузите архив повторно.',
          });
          return;
        }

        const question =
          typeof req.body?.question === 'string' ? req.body.question.trim() : '';
        if (!question || question.length > 2000) {
          res.status(400).json({
            error: 'Введите вопрос по проекту (от 1 до 2000 символов).',
          });
          return;
        }

        const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
        const history: ChatMessage[] = rawHistory
          .filter(
            (m: unknown): m is ChatMessage =>
              typeof m === 'object' &&
              m !== null &&
              ((m as ChatMessage).role === 'user' || (m as ChatMessage).role === 'assistant') &&
              typeof (m as ChatMessage).text === 'string',
          )
          .slice(-10);

        const result = await answerProjectQuestion(
          session.archiveName,
          session.files,
          session.report,
          question,
          history,
        );

        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  // API error handler
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api/')) {
      next(err);
      return;
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({
          error: 'Архив превышает максимальный размер 50 МБ.',
        });
        return;
      }
      res.status(400).json({ error: `Ошибка загрузки файла: ${err.message}` });
      return;
    }

    const statusCode =
      typeof (err as { statusCode?: unknown })?.statusCode === 'number'
        ? (err as { statusCode: number }).statusCode
        : 400;
    const message =
      err instanceof Error ? err.message : 'Внутренняя ошибка сервера при анализе архива.';
    res.status(statusCode).json({ error: message });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
