import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { AuditReport, ChatMessage } from '../src/types/audit.ts';
import { buildAuditContext } from './archiveParser.ts';
import type { ParsedArchiveResult, ParsedSourceFile } from './archiveParser.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY не настроен на сервере. Добавьте ключ в Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

class GeminiUpstreamError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

function getRawErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isTransientError(error: unknown): boolean {
  const raw = getRawErrorMessage(error);
  return (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('500') ||
    raw.includes('INTERNAL') ||
    raw.includes('ETIMEDOUT') ||
    raw.includes('ECONNRESET') ||
    raw.includes('fetch failed')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: {
    contents: string;
    systemInstruction: string;
    responseSchema: Record<string, unknown>;
  },
) {
  const attempts: Array<{ model: string; useThinking: boolean; delayMs: number }> = [
    { model: 'gemini-4-hydrogen', useThinking: true, delayMs: 0 },
    { model: 'gemini-4-hydrogen', useThinking: true, delayMs: 1200 },
    { model: 'gemini-3.1-flash-lite', useThinking: false, delayMs: 2200 },
  ];

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    if (attempt.delayMs > 0) {
      const jitter = Math.floor(Math.random() * 400);
      await sleep(attempt.delayMs + jitter);
    }

    try {
      return await ai.models.generateContent({
        model: attempt.model,
        contents: params.contents,
        config: {
          systemInstruction: params.systemInstruction,
          ...(attempt.useThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM } }
            : {}),
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
        },
      });
    } catch (err) {
      lastError = err;
      if (!isTransientError(err) || i === attempts.length - 1) {
        throw err;
      }
    }
  }

  throw lastError;
}

function normalizeGeminiError(error: unknown): Error {
  const raw = getRawErrorMessage(error);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return new GeminiUpstreamError(
      'Ошибка доступа к Gemini API (неверный или неактивный ключ). Проверьте GEMINI_API_KEY в Settings > Secrets.',
      403,
    );
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return new GeminiUpstreamError(
      'Превышена квота Gemini API (429). Повторите попытку чуть позже или проверьте лимиты ключа в Settings > Secrets.',
      429,
    );
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return new GeminiUpstreamError(
      'Серверы Gemini сейчас временно перегружены (503). Подождите несколько секунд и нажмите «Повторить анализ».',
      503,
    );
  }
  return new GeminiUpstreamError(`Ошибка при обращении к Gemini API: ${raw}`, 502);
}

export async function runArchitectureAudit(
  parsed: ParsedArchiveResult,
): Promise<AuditReport> {
  const ai = getGeminiClient();
  const { treeText, codeBundle, includedCount } = buildAuditContext(parsed.files);

  const prompt = `Проведи глубокий инженерный аудит архитектуры и поиск проблем для проекта из архива "${parsed.archiveName}".
Всего исходных текстовых файлов: ${parsed.totalSourceFiles}, всего строк кода: ${parsed.totalLines}, в детальный контекст включено ${includedCount} ключевых файлов.

СТРУКТУРА ФАЙЛОВ ПРОЕКТА:
${treeText}

СОДЕРЖИМОЕ КЛЮЧЕВЫХ ФАЙЛОВ:
${codeBundle}

ТРЕБОВАНИЯ К АУДИТУ:
1. Пиши весь отчет строго на русском языке, технически точно и без воды.
2. Ссылайся ТОЛЬКО на реальные пути файлов из дерева проекта выше. Не выдумывай несуществующие файлы.
3. Разбери архитектурные слои, точки входа, поток данных и ключевые технологии (detectedStack).
4. Найди реальные проблемы и риски по категориям: architecture, security, reliability, performance, maintainability.
5. Для каждой проблемы укажи точный filePath (или "project-wide", если проблема носит системный характер), понятное описание причины и конкретную рекомендацию по исправлению.`;

  try {
    const response = await generateContentWithRetry(ai, {
      contents: prompt,
      systemInstruction:
        'Ты — ведущий software architect и специалист по аудиту кода и безопасности. Проводи строгий, доказательный архитектурный разбор кодовой базы, опираясь исключительно на предоставленные файлы. Возвращай валидный JSON по заданной схеме.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: {
            type: Type.STRING,
            description: 'Краткое, емкое резюме проекта и его текущего архитектурного состояния (3–5 предложений).',
          },
          detectedStack: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Список обнаруженных языков, фреймворков, БД и ключевых библиотек.',
          },
          entryPoints: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Точные пути к основным точкам входа приложения (сервер, клиент, CLI, конфиги сборки).',
          },
          architectureLayers: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                responsibility: { type: Type.STRING },
                keyPaths: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['name', 'responsibility', 'keyPaths'],
            },
            description: 'Основные логические слои и модули архитектуры проекта.',
          },
          dataFlow: {
            type: Type.STRING,
            description: 'Подробное описание того, как данные и запросы проходят через систему от входа до хранения/ответа.',
          },
          strengths: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Сильные инженерные стороны архитектуры и кодовой базы.',
          },
          issues: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                severity: {
                  type: Type.STRING,
                  description: 'Строго одно из значений: critical, warning, suggestion',
                },
                category: {
                  type: Type.STRING,
                  description: 'Строго одно из значений: architecture, security, reliability, performance, maintainability',
                },
                title: { type: Type.STRING },
                filePath: { type: Type.STRING },
                description: { type: Type.STRING },
                recommendation: { type: Type.STRING },
              },
              required: ['id', 'severity', 'category', 'title', 'filePath', 'description', 'recommendation'],
            },
            description: 'Список обнаруженных проблем, архитектурных узких мест, багов и рисков безопасности.',
          },
        },
        required: [
          'summary',
          'detectedStack',
          'entryPoints',
          'architectureLayers',
          'dataFlow',
          'strengths',
          'issues',
        ],
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      throw new Error('Модель вернула пустой ответ.');
    }

    const parsedJson = JSON.parse(rawText) as AuditReport;
    const validSeverities = new Set(['critical', 'warning', 'suggestion']);
    const validCategories = new Set([
      'architecture',
      'security',
      'reliability',
      'performance',
      'maintainability',
    ]);

    parsedJson.issues = (parsedJson.issues ?? []).map((issue, idx) => ({
      id: issue.id || `issue-${idx + 1}`,
      severity: validSeverities.has(issue.severity) ? issue.severity : 'warning',
      category: validCategories.has(issue.category) ? issue.category : 'architecture',
      title: issue.title || 'Архитектурное замечание',
      filePath: issue.filePath || 'project-wide',
      description: issue.description || '',
      recommendation: issue.recommendation || '',
    }));

    return parsedJson;
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

export async function answerProjectQuestion(
  archiveName: string,
  files: ParsedSourceFile[],
  report: AuditReport,
  question: string,
  history: ChatMessage[],
): Promise<{ answer: string; referencedFiles: string[] }> {
  const ai = getGeminiClient();

  // Include any files explicitly mentioned in the user's question first
  const loweredQ = question.toLowerCase();
  const mentionedFiles = files.filter(
    (f) =>
      loweredQ.includes(f.path.toLowerCase()) ||
      loweredQ.includes(f.path.split('/').pop()?.toLowerCase() ?? '___'),
  );

  const { treeText, codeBundle } = buildAuditContext(files, 95000);
  const extraMentioned = mentionedFiles
    .slice(0, 5)
    .map((f) => `=== MENTIONED FILE: ${f.path} ===\n${f.content.slice(0, 14000)}`)
    .join('\n\n');

  const recentHistory = history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Пользователь' : 'Аудитор'}: ${m.text}`)
    .join('\n\n');

  const prompt = `Проект из архива: "${archiveName}"
Краткое резюме аудита: ${report.summary}

ДЕРЕВО ФАЙЛОВ:
${treeText}

${extraMentioned ? `УПОМЯНУТЫЕ ФАЙЛЫ:\n${extraMentioned}\n\n` : ''}КЛЮЧЕВЫЕ ФАЙЛЫ ПРОЕКТА:
${codeBundle}

${recentHistory ? `ПРЕДЫДУЩИЙ ДИАЛОГ:\n${recentHistory}\n\n` : ''}ВОПРОС ПОЛЬЗОВАТЕЛЯ:
${question}`;

  try {
    const response = await generateContentWithRetry(ai, {
      contents: prompt,
      systemInstruction:
        'Ты — архитектор ПО, отвечающий на вопросы по загруженному архиву проекта на русском языке. Отвечай конкретно, опирайся только на реальные файлы и символы из контекста, приводи точные пути к файлам и практические рекомендации.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          answer: {
            type: Type.STRING,
            description: 'Подробный, структурированный ответ на русском языке с опорой на реальный код.',
          },
          referencedFiles: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Точные пути файлов из проекта, на которые опирается ответ.',
          },
        },
        required: ['answer', 'referencedFiles'],
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      throw new Error('Модель вернула пустой ответ.');
    }
    const parsed = JSON.parse(rawText) as { answer: string; referencedFiles: string[] };
    const existingSet = new Set(files.map((f) => f.path));
    return {
      answer: parsed.answer,
      referencedFiles: (parsed.referencedFiles ?? []).filter((p) => existingSet.has(p)),
    };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}
