import { ArrowUpRight, CheckCircle2 } from 'lucide-react';
import type { AuditReport } from '../types/audit';

interface ArchitectureOverviewProps {
  report: AuditReport;
  existingPaths: Set<string>;
  onOpenFile: (path: string) => void;
}

export function ArchitectureOverview({
  report,
  existingPaths,
  onOpenFile,
}: ArchitectureOverviewProps) {
  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-3">
          Резюме архитектуры
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
          {report.summary}
        </p>

        <div className="mt-5 pt-4 border-t border-slate-200 flex flex-col gap-2 text-xs text-slate-600">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="font-semibold text-slate-900">Технологический стек:</span>
            <span>
              {report.detectedStack.length > 0
                ? report.detectedStack.join(' · ')
                : 'Не определен'}
            </span>
          </div>

          {report.entryPoints.length > 0 && (
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="font-semibold text-slate-900">Точки входа:</span>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono">
                {report.entryPoints.map((ep, idx) => {
                  const clickable = existingPaths.has(ep);
                  return (
                    <span key={ep} className="inline-flex items-center gap-2">
                      {idx > 0 && <span className="text-slate-300">/</span>}
                      {clickable ? (
                        <button
                          type="button"
                          onClick={() => onOpenFile(ep)}
                          className="text-blue-700 hover:underline inline-flex items-center gap-0.5"
                        >
                          <span>{ep}</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      ) : (
                        <span className="text-slate-700">{ep}</span>
                      )}
                    </span>
                  );
                })}
              </span>
            </div>
          )}
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Слои и модули системы
          </h2>
        </div>
        {report.architectureLayers.length > 0 ? (
          <div className="divide-y divide-slate-200">
            {report.architectureLayers.map((layer) => (
              <div
                key={layer.name}
                className="px-6 py-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-start"
              >
                <div className="md:col-span-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {layer.name}
                  </h3>
                </div>
                <div className="md:col-span-8 space-y-2">
                  <p className="text-sm text-slate-700 leading-relaxed">
                    {layer.responsibility}
                  </p>
                  {layer.keyPaths.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-slate-500">
                      {layer.keyPaths.map((p, idx) => {
                        const clickable = existingPaths.has(p);
                        return (
                          <span key={p} className="inline-flex items-center gap-2">
                            {idx > 0 && <span className="text-slate-300">·</span>}
                            {clickable ? (
                              <button
                                type="button"
                                onClick={() => onOpenFile(p)}
                                className="text-blue-700 hover:underline"
                              >
                                {p}
                              </button>
                            ) : (
                              <span>{p}</span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="px-6 py-8 text-sm text-slate-500">
            Слои не выделены.
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 mb-3">
            Поток данных и запросов
          </h2>
          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
            {report.dataFlow}
          </p>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 mb-3">
            Сильные стороны проекта
          </h2>
          {report.strengths.length > 0 ? (
            <ul className="space-y-2.5">
              {report.strengths.map((item, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 text-sm text-slate-700 leading-relaxed"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">Данные не указаны.</p>
          )}
        </section>
      </div>
    </div>
  );
}
