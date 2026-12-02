import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Download,
  FileCode2,
  Layers,
  Loader2,
  MessageSquare,
  RotateCcw,
} from 'lucide-react';
import { ArchitectureOverview } from './components/ArchitectureOverview';
import { CodeViewer } from './components/CodeViewer';
import { FileTreeSidebar } from './components/FileTreeSidebar';
import { IssuesPanel } from './components/IssuesPanel';
import { ProjectChatPanel } from './components/ProjectChatPanel';
import { UploadDropzone } from './components/UploadDropzone';
import type { AnalyzeResponse, FileContentResponse } from './types/audit';
import { downloadAuditMarkdown } from './utils/exportMarkdown';

type WorkspaceTab = 'overview' | 'issues' | 'code' | 'chat';

export default function App() {
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzingName, setAnalyzingName] = useState<string>('');
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<FileContentResponse | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const existingPaths = useMemo(
    () => new Set((analysis?.files ?? []).map((f) => f.path)),
    [analysis],
  );

  const issueCounts = useMemo(() => {
    const issues = analysis?.report.issues ?? [];
    let critical = 0;
    let warning = 0;
    for (const issue of issues) {
      if (issue.severity === 'critical') critical++;
      else if (issue.severity === 'warning') warning++;
    }
    return { critical, warning, total: issues.length };
  }, [analysis]);

  const handleFileSelected = async (file: File) => {
    setLastFile(file);
    setUploadError(null);
    setAnalyzing(true);
    setAnalyzingName(file.name);

    try {
      const formData = new FormData();
      formData.append('archive', file);

      const response = await fetch('/api/archive/analyze', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Не удалось выполнить анализ архива.');
      }

      setAnalysis(data as AnalyzeResponse);
      setActiveTab('overview');
      setSelectedPath(null);
      setFileContent(null);
      setFileError(null);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Произошла ошибка при загрузке архива.',
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleOpenFile = async (filePath: string) => {
    if (!analysis) return;
    setSelectedPath(filePath);
    setActiveTab('code');
    setFileLoading(true);
    setFileError(null);

    try {
      const res = await fetch(
        `/api/archive/${encodeURIComponent(analysis.sessionId)}/file?path=${encodeURIComponent(filePath)}`,
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Не удалось загрузить файл.');
      }
      setFileContent(data as FileContentResponse);
    } catch (err) {
      setFileError(
        err instanceof Error ? err.message : 'Ошибка чтения файла из архива.',
      );
      setFileContent(null);
    } finally {
      setFileLoading(false);
    }
  };

  const handleReset = () => {
    setAnalysis(null);
    setUploadError(null);
    setSelectedPath(null);
    setFileContent(null);
    setFileError(null);
    setActiveTab('overview');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="h-[57px] px-6 border-b border-slate-200 bg-white sticky top-0 z-20 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleReset}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-slate-700 transition-colors"
          >
            ArchiveScope
          </button>
          {analysis && (
            <>
              <span className="text-slate-300 shrink-0" aria-hidden="true">
                /
              </span>
              <span
                className="font-mono text-xs text-slate-600 truncate max-w-[260px] sm:max-w-[420px]"
                title={analysis.archiveName}
              >
                {analysis.archiveName}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {analysis ? (
            <>
              <button
                type="button"
                onClick={() => downloadAuditMarkdown(analysis)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Экспорт Markdown</span>
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Новый архив</span>
              </button>
            </>
          ) : (
            <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap">
              Аудит .tar · .tar.gz · .zip
            </span>
          )}
        </div>
      </header>

      <main className="flex-1 flex flex-col">
        {analyzing ? (
          <div className="max-w-3xl w-full mx-auto px-6 py-16">
            <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
              <div className="flex items-center gap-3">
                <Loader2 className="w-5 h-5 text-blue-600 animate-spin shrink-0" />
                <div>
                  <h1 className="text-base font-semibold text-slate-900">
                    Выполняется распаковка и глубокий аудит проекта
                  </h1>
                  <p className="text-xs font-mono text-slate-500 mt-0.5">
                    {analyzingName}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 text-sm text-slate-600 border-t border-slate-200 pt-5">
                <p>1. Безопасная распаковка архива в памяти и очистка от node_modules / .git</p>
                <p>2. Построение карты исходного кода и отбор ключевых модулей</p>
                <p>3. Анализ архитектуры, зависимостей и рисков безопасности через Gemini</p>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-2">
                <div className="h-16 bg-slate-100 rounded-lg animate-pulse" />
                <div className="h-16 bg-slate-100 rounded-lg animate-pulse" />
                <div className="h-16 bg-slate-100 rounded-lg animate-pulse" />
              </div>
            </div>
          </div>
        ) : !analysis ? (
          <UploadDropzone
            onFileSelected={(file) => void handleFileSelected(file)}
            errorMessage={uploadError}
            lastFileName={lastFile?.name ?? null}
            onRetryLastFile={
              lastFile ? () => void handleFileSelected(lastFile) : undefined
            }
          />
        ) : (
          <div className="flex-1 flex flex-col lg:flex-row">
            <FileTreeSidebar
              files={analysis.files}
              selectedPath={selectedPath}
              onSelectFile={(p) => void handleOpenFile(p)}
            />

            <div className="flex-1 min-w-0 p-6 space-y-6 max-w-6xl">
              <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                <div className="px-5 py-4">
                  <div className="text-xs text-slate-500">Исходных файлов</div>
                  <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                    {analysis.totalSourceFiles.toLocaleString('ru-RU')}
                  </div>
                </div>
                <div className="px-5 py-4">
                  <div className="text-xs text-slate-500">Строк кода</div>
                  <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                    {analysis.totalLines.toLocaleString('ru-RU')}
                  </div>
                </div>
                <div className="px-5 py-4">
                  <div className="text-xs text-slate-500">Критичных проблем</div>
                  <div className="mt-1 text-2xl font-semibold text-red-700 font-mono tabular-nums">
                    {issueCounts.critical}
                  </div>
                </div>
                <div className="px-5 py-4">
                  <div className="text-xs text-slate-500">Предупреждений</div>
                  <div className="mt-1 text-2xl font-semibold text-amber-700 font-mono tabular-nums">
                    {issueCounts.warning}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => setActiveTab('overview')}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    activeTab === 'overview'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Обзор архитектуры</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('issues')}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    activeTab === 'issues'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    Проблемы и риски ({issueCounts.total})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('code')}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    activeTab === 'code'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  <span>Просмотр кода</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('chat')}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    activeTab === 'chat'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Вопросы по проекту</span>
                </button>
              </div>

              {activeTab === 'overview' && (
                <ArchitectureOverview
                  report={analysis.report}
                  existingPaths={existingPaths}
                  onOpenFile={(p) => void handleOpenFile(p)}
                />
              )}

              {activeTab === 'issues' && (
                <IssuesPanel
                  issues={analysis.report.issues}
                  existingPaths={existingPaths}
                  onOpenFile={(p) => void handleOpenFile(p)}
                />
              )}

              {activeTab === 'code' && (
                <CodeViewer
                  file={fileContent}
                  loading={fileLoading}
                  error={fileError}
                />
              )}

              {activeTab === 'chat' && (
                <ProjectChatPanel
                  sessionId={analysis.sessionId}
                  existingPaths={existingPaths}
                  onOpenFile={(p) => void handleOpenFile(p)}
                />
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
