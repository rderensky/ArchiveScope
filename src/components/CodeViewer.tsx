import { useState } from 'react';
import { Check, Copy, FileCode2 } from 'lucide-react';
import type { FileContentResponse } from '../types/audit';

interface CodeViewerProps {
  file: FileContentResponse | null;
  loading: boolean;
  error: string | null;
}

export function CodeViewer({ file, loading, error }: CodeViewerProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!file) return;
    try {
      await navigator.clipboard.writeText(file.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="h-4 w-56 bg-slate-200 rounded animate-pulse" />
        <div className="h-64 w-full bg-slate-100 rounded animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-red-700">
        {error}
      </div>
    );
  }

  if (!file) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
        <FileCode2 className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <p className="text-sm font-medium text-slate-900">
          Выберите файл в левом дереве или нажмите на путь в отчете
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Содержимое исходного кода откроется с нумерацией строк.
        </p>
      </div>
    );
  }

  const lines = file.content.split('\n');
  const sizeKb = (file.size / 1024).toFixed(1);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 min-w-0">
          <span className="font-mono font-semibold text-slate-900 truncate">
            {file.path}
          </span>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span>{file.language}</span>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums">{file.lines} строк</span>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums">{sizeKb} КБ</span>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap shrink-0"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600" />
              <span>Скопировано</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Копировать код</span>
            </>
          )}
        </button>
      </div>

      <div className="overflow-x-auto max-h-[68vh] overflow-y-auto bg-slate-950 text-slate-100 font-mono text-xs leading-6">
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr key={idx} className="hover:bg-slate-900/70">
                <td className="select-none text-right pr-4 pl-4 py-0 text-slate-500 tabular-nums w-12 align-top border-r border-slate-800/80">
                  {idx + 1}
                </td>
                <td className="pl-4 pr-6 py-0 whitespace-pre">{line || ' '}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
