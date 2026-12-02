export interface FileEntryMeta {
  path: string;
  size: number;
  lines: number;
  language: string;
}

export interface ArchitectureLayer {
  name: string;
  responsibility: string;
  keyPaths: string[];
}

export type IssueSeverity = 'critical' | 'warning' | 'suggestion';

export type IssueCategory =
  | 'architecture'
  | 'security'
  | 'reliability'
  | 'performance'
  | 'maintainability';

export interface AuditIssue {
  id: string;
  severity: IssueSeverity;
  category: IssueCategory;
  title: string;
  filePath: string;
  description: string;
  recommendation: string;
}

export interface AuditReport {
  summary: string;
  detectedStack: string[];
  entryPoints: string[];
  architectureLayers: ArchitectureLayer[];
  dataFlow: string;
  strengths: string[];
  issues: AuditIssue[];
}

export interface AnalyzeResponse {
  sessionId: string;
  archiveName: string;
  archiveSize: number;
  totalFiles: number;
  totalSourceFiles: number;
  totalLines: number;
  skippedEntries: number;
  files: FileEntryMeta[];
  report: AuditReport;
}

export interface FileContentResponse {
  path: string;
  size: number;
  lines: number;
  language: string;
  content: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  referencedFiles?: string[];
}
