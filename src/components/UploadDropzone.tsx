import { useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { Check, Copy, FileArchive, ShieldCheck, Upload } from 'lucide-react';

interface UploadDropzoneProps {
  onFileSelected: (file: File) => void;
  errorMessage: string | null;
  lastFileName?: string | null;
  onRetryLastFile?: () => void;
}

const PACK_COMMAND =
  'tar -czf project.tar.gz --exclude=node_modules --exclude=.git --exclude=dist .';

export function UploadDropzone({
  onFileSelected,
  errorMessage,
  lastFileName,
  onRetryLastFile,
}: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelected(file);
    }
    e.target.value = '';
  };

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(PACK_COMMAND);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-6 py-12">
      <div className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-900 [text-wrap:balance]">
          Загрузите архив проекта для аудита архитектуры
        </h1>
        <p className="mt-3 text-base text-slate-600 max-w-2xl leading-relaxed">
          Перетащите файл <span className="font-mono text-slate-800">.tar</span>,{' '}
          <span className="font-mono text-slate-800">.tar.gz</span>,{' '}
          <span className="font-mono text-slate-800">.tgz</span> или{' '}
          <span className="font-mono text-slate-800">.zip</span>. Сервер безопасно
          распакует исходный код в памяти, построит дерево файлов и выполнит
          глубокий разбор архитектуры и рисков.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mb-6 border border-red-200 bg-red-50 px-4 py-3.5 rounded-lg text-sm text-red-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div>
            <span className="font-semibold">Ошибка анализа: </span>
            <span>{errorMessage}</span>
          </div>
          {onRetryLastFile && lastFileName && (
            <button
              type="button"
              onClick={onRetryLastFile}
              className="px-3.5 py-1.5 rounded-md bg-red-700 hover:bg-red-800 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              Повторить анализ ({lastFileName})
            </button>
          )}
        </div>
      )}

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        className={`cursor-pointer rounded-xl border-2 border-dashed transition-colors duration-150 p-12 text-center bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
          isDragging
            ? 'border-blue-600 bg-blue-50/40'
            : 'border-slate-300 hover:border-slate-400'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".tar,.tar.gz,.tgz,.gz,.zip"
          onChange={handleInputChange}
          className="hidden"
          aria-label="Выберите архив проекта"
        />
        <div className="mx-auto w-12 h-12 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 mb-4">
          <Upload className="w-5 h-5" />
        </div>
        <p className="text-base font-semibold text-slate-900">
          Перетащите архив сюда или нажмите для выбора файла
        </p>
        <p className="mt-2 text-sm text-slate-500">
          Поддерживаются .tar, .tar.gz, .tgz, .zip · до 50 МБ · node_modules и .git
          пропускаются автоматически
        </p>
        <div className="mt-6">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              inputRef.current?.click();
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <FileArchive className="w-4 h-4" />
            Выбрать архив на диске
          </button>
        </div>
      </div>

      <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-sm font-semibold text-slate-900 mb-2">
            Как быстро собрать чистый tar-архив локально
          </h2>
          <p className="text-sm text-slate-600 mb-4 leading-relaxed">
            Исключите тяжелые зависимости и кэш сборки, чтобы ускорить загрузку и
            отправить на аудит только исходный код:
          </p>
          <div className="flex items-center justify-between gap-2 bg-slate-900 text-slate-100 rounded-lg px-3.5 py-2.5 font-mono text-xs overflow-x-auto">
            <code className="whitespace-nowrap">{PACK_COMMAND}</code>
            <button
              type="button"
              onClick={handleCopyCommand}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors whitespace-nowrap shrink-0"
              aria-label="Скопировать команду tar"
            >
              {copiedCmd ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Скопировано</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Копировать</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-2">
            <ShieldCheck className="w-4 h-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Что проверяется при аудите
            </h2>
          </div>
          <ul className="space-y-2 text-sm text-slate-600">
            <li>Архитектурные слои, точки входа и поток данных</li>
            <li>Ошибки безопасности, утечки секретов и проблемы валидации</li>
            <li>Узкие места производительности, хрупкие зависимости и риски сбоев</li>
            <li>Интерактивный просмотр файлов и вопросы AI по кодовой базе</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
