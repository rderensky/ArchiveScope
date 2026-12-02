import type { AnalyzeResponse } from '../types/audit';

export function downloadAuditMarkdown(data: AnalyzeResponse): void {
  const { archiveName, totalSourceFiles, totalLines, report } = data;
  const lines: string[] = [
    `# Архитектурный аудит: ${archiveName}`,
    '',
    `- Исходных файлов: ${totalSourceFiles}`,
    `- Строк кода: ${totalLines.toLocaleString('ru-RU')}`,
    `- Стек: ${report.detectedStack.join(', ') || 'Не определен'}`,
    '',
    '## Резюме',
    report.summary,
    '',
    '## Точки входа',
    ...report.entryPoints.map((ep) => `- \`${ep}\``),
    '',
    '## Поток данных',
    report.dataFlow,
    '',
    '## Слои архитектуры',
    ...report.architectureLayers.flatMap((layer) => [
      `### ${layer.name}`,
      layer.responsibility,
      `Файлы: ${layer.keyPaths.map((p) => `\`${p}\``).join(', ')}`,
      '',
    ]),
    '## Сильные стороны',
    ...report.strengths.map((s) => `- ${s}`),
    '',
    '## Найденные проблемы и риски',
    ...report.issues.flatMap((issue, index) => [
      `### ${index + 1}. [${issue.severity.toUpperCase()} / ${issue.category}] ${issue.title}`,
      `**Файл:** \`${issue.filePath}\``,
      '',
      issue.description,
      '',
      `**Рекомендация:** ${issue.recommendation}`,
      '',
    ]),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeBase = archiveName.replace(/[^a-zA-Z0-9._-]+/g, '_');
  link.href = url;
  link.download = `audit-${safeBase}.md`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
