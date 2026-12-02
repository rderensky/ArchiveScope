import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowUpRight, Send } from 'lucide-react';
import type { ChatMessage } from '../types/audit';

interface ProjectChatPanelProps {
  sessionId: string;
  existingPaths: Set<string>;
  onOpenFile: (path: string) => void;
}

const STARTER_QUESTIONS = [
  'Какие 3 архитектурные проблемы стоит исправить в первую очередь?',
  'Где в проекте обрабатывается ввод пользователя и есть ли риски безопасности?',
  'Как упростить структуру модулей и уменьшить связность кода?',
];

export function ProjectChatPanel({
  sessionId,
  existingPaths,
  onOpenFile,
}: ProjectChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || sending) return;

    const nextMessages: ChatMessage[] = [
      ...messages,
      { role: 'user', text: trimmed },
    ];
    setMessages(nextMessages);
    setInput('');
    setError(null);
    setSending(true);

    try {
      const res = await fetch(`/api/archive/${encodeURIComponent(sessionId)}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          history: messages,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Не удалось получить ответ от сервера.');
      }

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: data.answer,
          referencedFiles: data.referencedFiles ?? [],
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Ошибка при отправке вопроса.',
      );
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl flex flex-col h-[640px]">
      <div className="px-6 py-4 border-b border-slate-200">
        <h2 className="text-base font-semibold text-slate-900">
          Вопросы по проекту
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Задайте уточняющий вопрос по архитектуре, зависимостям или конкретным файлам архива.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        {messages.length === 0 ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Примеры вопросов, с которых можно начать разбор:
            </p>
            <div className="flex flex-col items-start gap-2">
              {STARTER_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendQuestion(q)}
                  className="text-left text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg px-3.5 py-2 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-3xl rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                  msg.role === 'user'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-50 border border-slate-200 text-slate-800'
                }`}
              >
                {msg.text}
                {msg.role === 'assistant' &&
                  msg.referencedFiles &&
                  msg.referencedFiles.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-slate-200 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span className="font-semibold text-slate-700">Файлы:</span>
                      {msg.referencedFiles.map((filePath) =>
                        existingPaths.has(filePath) ? (
                          <button
                            key={filePath}
                            type="button"
                            onClick={() => onOpenFile(filePath)}
                            className="inline-flex items-center gap-0.5 font-mono text-blue-700 hover:underline"
                          >
                            <span>{filePath}</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        ) : (
                          <span key={filePath} className="font-mono text-slate-500">
                            {filePath}
                          </span>
                        ),
                      )}
                    </div>
                  )}
              </div>
            </div>
          ))
        )}

        {sending && (
          <div className="text-xs text-slate-500">
            Анализирую файлы проекта...
          </div>
        )}

        {error && (
          <div className="border border-red-200 bg-red-50 rounded-lg px-4 py-2.5 text-xs text-red-700">
            {error}
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-4 border-t border-slate-200 flex items-center gap-3 bg-slate-50 rounded-b-xl"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Спросите о модуле, маршруте или способе исправления..."
          disabled={sending}
          className="flex-1 px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Отправить</span>
        </button>
      </form>
    </div>
  );
}
