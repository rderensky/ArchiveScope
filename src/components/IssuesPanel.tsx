import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Info,
  OctagonAlert,
  Search,
} from 'lucide-react';
import type { AuditIssue, IssueCategory, IssueSeverity } from '../types/audit';

interface IssuesPanelProps {
  issues: AuditIssue[];
  existingPaths: Set<string>;
  onOpenFile: (path: string) => void;
}

const SEVERITY_LABEL: Record<IssueSeverity, string> = {
  critical: 'Критично',
  warning: 'Предупреждение',
  suggestion: 'Рекомендация',
};

const CATEGORY_LABEL: Record<IssueCategory, string> = {
  architecture: 'Архитектура',
  security: 'Безопасность',
  reliability: 'Надежность',
  performance: 'Производительность',
  maintainability: 'Поддерживаемость',
};

export function IssuesPanel({
  issues,
  existingPaths,
  onOpenFile,
}: IssuesPanelProps) {
  const [severityFilter, setSeverityFilter] = useState<'all' | IssueSeverity>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | IssueCategory>('all');
  const [search, setSearch] = useState('');

  const counts = useMemo(() => {
    let critical = 0;
    let warning = 0;
    let suggestion = 0;
    for (const issue of issues) {
      if (issue.severity === 'critical') critical++;
      else if (issue.severity === 'warning') warning++;
      else suggestion++;
    }
    return { critical, warning, suggestion };
  }, [issues]);

  const filteredIssues = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issues.filter((issue) => {
      if (severityFilter !== 'all' && issue.severity !== severityFilter) return false;
      if (categoryFilter !== 'all' && issue.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        issue.title.toLowerCase().includes(q) ||
        issue.filePath.toLowerCase().includes(q) ||
        issue.description.toLowerCase().includes(q)
      );
    });
  }, [issues, severityFilter, categoryFilter, search]);

  const renderSeverityIcon = (severity: IssueSeverity) => {
    if (severity === 'critical') {
      return <OctagonAlert className="w-4 h-4 text-red-600 shrink-0" />;
    }
    if (severity === 'warning') {
      return <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />;
    }
    return <Info className="w-4 h-4 text-blue-600 shrink-0" />;
  };

  const getSeverityTextColor = (severity: IssueSeverity) => {
    if (severity === 'critical') return 'text-red-700';
    if (severity === 'warning') return 'text-amber-700';
    return 'text-blue-700';
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              { id: 'all', label: `Все (${issues.length})` },
              { id: 'critical', label: `Критично (${counts.critical})` },
              { id: 'warning', label: `Предупреждения (${counts.warning})` },
              { id: 'suggestion', label: `Рекомендации (${counts.suggestion})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSeverityFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                severityFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as 'all' | IssueCategory)
            }
            aria-label="Фильтр по категории"
            className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">Все категории</option>
            <option value="architecture">Архитектура</option>
            <option value="security">Безопасность</option>
            <option value="reliability">Надежность</option>
            <option value="performance">Производительность</option>
            <option value="maintainability">Поддерживаемость</option>
          </select>

          <div className="relative min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Фильтр по тексту или файлу..."
              aria-label="Поиск по проблемам"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
        {filteredIssues.length > 0 ? (
          filteredIssues.map((issue) => {
            const canOpen = existingPaths.has(issue.filePath);
            return (
              <article key={issue.id} className="p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    {renderSeverityIcon(issue.severity)}
                    <span className={`font-semibold ${getSeverityTextColor(issue.severity)}`}>
                      {SEVERITY_LABEL[issue.severity]}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-600 font-medium">
                      {CATEGORY_LABEL[issue.category]}
                    </span>
                  </div>

                  {canOpen ? (
                    <button
                      type="button"
                      onClick={() => onOpenFile(issue.filePath)}
                      className="inline-flex items-center gap-1 font-mono text-xs text-blue-700 hover:underline"
                    >
                      <span>{issue.filePath}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <span className="font-mono text-xs text-slate-500">
                      {issue.filePath}
                    </span>
                  )}
                </div>

                <h3 className="text-sm font-semibold text-slate-900">
                  {issue.title}
                </h3>

                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {issue.description}
                </p>

                <div className="pt-2 border-t border-slate-100 text-sm text-slate-700 leading-relaxed">
                  <span className="font-semibold text-slate-900">Рекомендация: </span>
                  <span>{issue.recommendation}</span>
                </div>
              </article>
            );
          })
        ) : (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            По выбранным фильтрам проблем не найдено.
          </div>
        )}
      </div>
    </div>
  );
}
