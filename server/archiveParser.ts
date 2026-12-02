import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import zlib from 'node:zlib';
import tarStream from 'tar-stream';
import JSZip from 'jszip';
import type { FileEntryMeta } from '../src/types/audit.ts';

export interface ParsedSourceFile extends FileEntryMeta {
  content: string;
}

export interface ParsedArchiveResult {
  archiveName: string;
  archiveSize: number;
  totalFiles: number;
  totalSourceFiles: number;
  totalLines: number;
  skippedEntries: number;
  files: ParsedSourceFile[];
}

export const MAX_ARCHIVE_BYTES = 50 * 1024 * 1024; // 50 MB compressed upload
const MAX_DECOMPRESSED_STREAM_BYTES = 80 * 1024 * 1024; // 80 MB stream limit
const MAX_TEXT_TOTAL_BYTES = 20 * 1024 * 1024; // 20 MB retained text
const MAX_SINGLE_FILE_BYTES = 512 * 1024; // 512 KB per file
const MAX_RETAINED_FILES = 1500;
const MAX_ARCHIVE_ENTRIES = 8000;

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.hg',
  '.svn',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.output',
  'coverage',
  '__pycache__',
  '.pytest_cache',
  '.mypy_cache',
  '.venv',
  'venv',
  'env',
  'target',
  '.idea',
  '.vscode',
  '__macosx',
  'vendor',
  '.gradle',
  'Pods',
]);

const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.tiff', '.avif',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.pdf', '.zip', '.tar', '.gz', '.tgz', '.bz2', '.xz', '.7z', '.rar',
  '.mp3', '.wav', '.ogg', '.mp4', '.webm', '.mov', '.avi',
  '.exe', '.dll', '.so', '.dylib', '.bin', '.o', '.a', '.pyc', '.class', '.jar',
  '.sqlite', '.db', '.wasm',
]);

export function sanitizeArchivePath(rawPath: string): string | null {
  if (!rawPath || rawPath.includes('\0')) return null;

  const unixified = rawPath.replace(/\\/g, '/').trim();
  if (!unixified || unixified.startsWith('/') || /^[a-zA-Z]:/.test(unixified)) {
    return null;
  }

  if (unixified.split('/').includes('..')) {
    return null;
  }

  const normalized = path.posix.normalize(unixified).replace(/^\.\//, '');
  if (
    !normalized ||
    normalized === '.' ||
    normalized === '..' ||
    normalized.startsWith('../') ||
    normalized.includes('/../')
  ) {
    return null;
  }

  const segments = normalized.split('/');
  for (const segment of segments) {
    if (!segment || segment === '..') return null;
    if (IGNORED_DIRS.has(segment.toLowerCase())) {
      return null;
    }
  }

  const baseName = segments[segments.length - 1];
  if (baseName === '.DS_Store' || baseName === 'Thumbs.db') {
    return null;
  }

  return normalized;
}

function isBinaryBuffer(buf: Buffer, filePath: string): boolean {
  const ext = path.posix.extname(filePath).toLowerCase();
  if (BINARY_EXTENSIONS.has(ext)) return true;

  const sampleLen = Math.min(buf.length, 4096);
  let suspiciousCount = 0;
  for (let i = 0; i < sampleLen; i++) {
    const byte = buf[i];
    if (byte === 0) return true;
    if (byte < 7 || (byte > 14 && byte < 32)) {
      suspiciousCount++;
    }
  }
  return sampleLen > 0 && suspiciousCount / sampleLen > 0.1;
}

export function detectLanguage(filePath: string): string {
  const base = path.posix.basename(filePath).toLowerCase();
  if (base === 'dockerfile' || base.startsWith('dockerfile.')) return 'Dockerfile';
  if (base === 'makefile') return 'Makefile';

  const ext = path.posix.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.ts': 'TypeScript',
    '.tsx': 'TypeScript JSX',
    '.js': 'JavaScript',
    '.jsx': 'JavaScript JSX',
    '.mjs': 'JavaScript',
    '.cjs': 'JavaScript',
    '.py': 'Python',
    '.go': 'Go',
    '.rs': 'Rust',
    '.java': 'Java',
    '.kt': 'Kotlin',
    '.kts': 'Kotlin',
    '.swift': 'Swift',
    '.rb': 'Ruby',
    '.php': 'PHP',
    '.cs': 'C#',
    '.cpp': 'C++',
    '.cc': 'C++',
    '.c': 'C',
    '.h': 'C/C++ Header',
    '.hpp': 'C++ Header',
    '.sql': 'SQL',
    '.html': 'HTML',
    '.css': 'CSS',
    '.scss': 'SCSS',
    '.json': 'JSON',
    '.yaml': 'YAML',
    '.yml': 'YAML',
    '.toml': 'TOML',
    '.xml': 'XML',
    '.md': 'Markdown',
    '.sh': 'Shell',
    '.bash': 'Shell',
    '.vue': 'Vue',
    '.svelte': 'Svelte',
    '.graphql': 'GraphQL',
    '.prisma': 'Prisma',
  };
  return map[ext] ?? 'Text';
}

function countLines(text: string): number {
  if (!text) return 0;
  let count = 1;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) count++;
  }
  return count;
}

function isGzipBuffer(buf: Buffer): boolean {
  return buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
}

function isZipBuffer(buf: Buffer): boolean {
  return (
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07)
  );
}

async function parseTarEntries(
  buffer: Buffer,
  isGzipped: boolean,
): Promise<{
  files: ParsedSourceFile[];
  totalFiles: number;
  skippedEntries: number;
}> {
  return new Promise((resolve, reject) => {
    const extract = tarStream.extract();
    const files: ParsedSourceFile[] = [];
    let totalFiles = 0;
    let skippedEntries = 0;
    let retainedTextBytes = 0;
    let seenEntries = 0;
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    extract.on('entry', (header, stream, next) => {
      seenEntries++;
      if (seenEntries > MAX_ARCHIVE_ENTRIES) {
        stream.resume();
        fail(new Error(`В архиве слишком много записей (лимит: ${MAX_ARCHIVE_ENTRIES}).`));
        return;
      }

      const cleanPath = sanitizeArchivePath(header.name);
      const isRegularFile = header.type === 'file';

      if (!isRegularFile || !cleanPath) {
        if (header.type === 'file') {
          skippedEntries++;
        }
        stream.resume();
        stream.on('end', next);
        return;
      }

      totalFiles++;

      if (
        files.length >= MAX_RETAINED_FILES ||
        (header.size ?? 0) > MAX_SINGLE_FILE_BYTES ||
        retainedTextBytes >= MAX_TEXT_TOTAL_BYTES
      ) {
        skippedEntries++;
        stream.resume();
        stream.on('end', next);
        return;
      }

      const chunks: Buffer[] = [];
      let fileBytes = 0;
      let abortedFile = false;

      stream.on('data', (rawChunk: unknown) => {
        if (abortedFile) return;
        const chunk = Buffer.isBuffer(rawChunk)
          ? rawChunk
          : Buffer.from(rawChunk as Uint8Array);
        fileBytes += chunk.length;
        if (fileBytes > MAX_SINGLE_FILE_BYTES) {
          abortedFile = true;
          skippedEntries++;
          return;
        }
        chunks.push(chunk);
      });

      stream.on('end', () => {
        if (!abortedFile) {
          const contentBuf = Buffer.concat(chunks);
          if (isBinaryBuffer(contentBuf, cleanPath)) {
            skippedEntries++;
          } else {
            retainedTextBytes += contentBuf.length;
            const content = contentBuf.toString('utf8');
            files.push({
              path: cleanPath,
              size: contentBuf.length,
              lines: countLines(content),
              language: detectLanguage(cleanPath),
              content,
            });
          }
        }
        next();
      });

      stream.on('error', (err) => fail(err));
    });

    extract.on('finish', () => {
      if (settled) return;
      settled = true;
      resolve({ files, totalFiles, skippedEntries });
    });

    extract.on('error', (err) => fail(err));

    const source = Readable.from(buffer);
    if (isGzipped) {
      let decompressedBytes = 0;
      const gunzip = zlib.createGunzip();
      const limiter = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          decompressedBytes += chunk.length;
          if (decompressedBytes > MAX_DECOMPRESSED_STREAM_BYTES) {
            callback(
              new Error('Распакованный размер архива превышает допустимый лимит 80 МБ.'),
            );
            return;
          }
          callback(null, chunk);
        },
      });

      source.on('error', fail);
      gunzip.on('error', () =>
        fail(new Error('Не удалось распаковать gzip-поток. Проверьте целостность .tar.gz архива.')),
      );
      limiter.on('error', fail);

      source.pipe(gunzip).pipe(limiter).pipe(extract);
    } else {
      source.on('error', fail);
      source.pipe(extract);
    }
  });
}

async function parseZipEntries(buffer: Buffer): Promise<{
  files: ParsedSourceFile[];
  totalFiles: number;
  skippedEntries: number;
}> {
  const zip = await JSZip.loadAsync(buffer);
  const files: ParsedSourceFile[] = [];
  let totalFiles = 0;
  let skippedEntries = 0;
  let retainedTextBytes = 0;
  let seenEntries = 0;
  let totalDecompressed = 0;

  for (const [rawName, entry] of Object.entries(zip.files)) {
    seenEntries++;
    if (seenEntries > MAX_ARCHIVE_ENTRIES) {
      throw new Error(`В архиве слишком много записей (лимит: ${MAX_ARCHIVE_ENTRIES}).`);
    }

    if (entry.dir) continue;

    // Skip symlinks stored via Unix external file attributes (mode 0120000)
    const rawPerms =
      typeof entry.unixPermissions === 'number' ? entry.unixPermissions : 0;
    const unixMode = rawPerms & 0o170000;
    if (unixMode === 0o120000) {
      skippedEntries++;
      continue;
    }

    const cleanPath = sanitizeArchivePath(rawName);
    if (!cleanPath) {
      skippedEntries++;
      continue;
    }

    totalFiles++;

    if (
      files.length >= MAX_RETAINED_FILES ||
      retainedTextBytes >= MAX_TEXT_TOTAL_BYTES
    ) {
      skippedEntries++;
      continue;
    }

    const ext = path.posix.extname(cleanPath).toLowerCase();
    if (BINARY_EXTENSIONS.has(ext)) {
      skippedEntries++;
      continue;
    }

    const contentBuf = await entry.async('nodebuffer');
    totalDecompressed += contentBuf.length;
    if (totalDecompressed > MAX_DECOMPRESSED_STREAM_BYTES) {
      throw new Error('Распакованный размер ZIP-архива превышает допустимый лимит 80 МБ.');
    }

    if (contentBuf.length > MAX_SINGLE_FILE_BYTES || isBinaryBuffer(contentBuf, cleanPath)) {
      skippedEntries++;
      continue;
    }

    retainedTextBytes += contentBuf.length;
    const content = contentBuf.toString('utf8');
    files.push({
      path: cleanPath,
      size: contentBuf.length,
      lines: countLines(content),
      language: detectLanguage(cleanPath),
      content,
    });
  }

  return { files, totalFiles, skippedEntries };
}

export async function parseProjectArchive(
  buffer: Buffer,
  originalName: string,
): Promise<ParsedArchiveResult> {
  const lower = originalName.toLowerCase();
  const looksZip = lower.endsWith('.zip') || isZipBuffer(buffer);
  const looksGzip =
    lower.endsWith('.tar.gz') ||
    lower.endsWith('.tgz') ||
    lower.endsWith('.gz') ||
    isGzipBuffer(buffer);
  const looksTar = lower.endsWith('.tar');

  if (!looksZip && !looksGzip && !looksTar) {
    throw new Error('Неподдерживаемый формат файла. Загрузите архив .tar, .tar.gz, .tgz или .zip.');
  }

  const parsed = looksZip
    ? await parseZipEntries(buffer)
    : await parseTarEntries(buffer, looksGzip);

  if (parsed.files.length === 0) {
    throw new Error(
      'В архиве не найдено текстовых исходных файлов для анализа (возможно, в нем только бинарные файлы или каталог node_modules).',
    );
  }

  // Strip a redundant single outer directory prefix if all files share it (e.g. "my-repo-main/src/...")
  const firstSlash = parsed.files[0].path.indexOf('/');
  if (firstSlash > 0) {
    const candidatePrefix = parsed.files[0].path.slice(0, firstSlash + 1);
    const allSharePrefix = parsed.files.every((f) => f.path.startsWith(candidatePrefix));
    if (allSharePrefix) {
      for (const f of parsed.files) {
        f.path = f.path.slice(candidatePrefix.length);
      }
    }
  }

  parsed.files.sort((a, b) => a.path.localeCompare(b.path));
  const totalLines = parsed.files.reduce((sum, f) => sum + f.lines, 0);

  return {
    archiveName: originalName,
    archiveSize: buffer.length,
    totalFiles: parsed.totalFiles,
    totalSourceFiles: parsed.files.length,
    totalLines,
    skippedEntries: parsed.skippedEntries,
    files: parsed.files,
  };
}

function scoreFilePriority(file: ParsedSourceFile): number {
  const p = file.path.toLowerCase();
  const base = path.posix.basename(p);

  if (
    base === 'package.json' ||
    base === 'tsconfig.json' ||
    base === 'pyproject.toml' ||
    base === 'requirements.txt' ||
    base === 'go.mod' ||
    base === 'cargo.toml' ||
    base === 'pom.xml' ||
    base === 'build.gradle' ||
    base === 'composer.json' ||
    base === 'dockerfile' ||
    base === 'docker-compose.yml' ||
    base === 'docker-compose.yaml' ||
    base === 'readme.md'
  ) {
    return 100;
  }

  if (
    base.startsWith('vite.config.') ||
    base.startsWith('next.config.') ||
    base === 'drizzle.config.ts' ||
    base === 'schema.prisma' ||
    base === '.env.example'
  ) {
    return 90;
  }

  if (
    base === 'server.ts' ||
    base === 'server.js' ||
    base === 'app.ts' ||
    base === 'app.tsx' ||
    base === 'main.ts' ||
    base === 'main.tsx' ||
    base === 'main.py' ||
    base === 'main.go' ||
    base === 'index.ts' ||
    base === 'index.tsx' ||
    base === 'index.js' ||
    p.includes('/routes/') ||
    p.includes('/api/') ||
    p.includes('/controllers/') ||
    p.includes('/services/') ||
    p.includes('/schema') ||
    p.includes('/auth')
  ) {
    return 75;
  }

  if (
    base === 'package-lock.json' ||
    base === 'yarn.lock' ||
    base === 'pnpm-lock.yaml' ||
    p.endsWith('.min.js') ||
    p.endsWith('.min.css') ||
    p.endsWith('.map')
  ) {
    return 5;
  }

  if (p.includes('.test.') || p.includes('.spec.') || p.includes('/__tests__/')) {
    return 35;
  }

  return 55;
}

export function buildAuditContext(
  files: ParsedSourceFile[],
  charBudget = 135000,
): { treeText: string; codeBundle: string; includedCount: number } {
  const treeLines = files.slice(0, 450).map((f) => `${f.path} (${f.lines} lines, ${f.language})`);
  if (files.length > 450) {
    treeLines.push(`... и еще ${files.length - 450} файлов`);
  }
  const treeText = treeLines.join('\n');

  const ranked = [...files].sort((a, b) => {
    const scoreDiff = scoreFilePriority(b) - scoreFilePriority(a);
    if (scoreDiff !== 0) return scoreDiff;
    return a.size - b.size;
  });

  const blocks: string[] = [];
  let usedChars = 0;
  let includedCount = 0;

  for (const file of ranked) {
    if (scoreFilePriority(file) <= 5) continue;
    const maxExcerpt = 14000;
    const snippet =
      file.content.length > maxExcerpt
        ? `${file.content.slice(0, maxExcerpt)}\n... [файл обрезан на ${maxExcerpt} символах из ${file.content.length}]`
        : file.content;

    const block = `=== FILE: ${file.path} (${file.language}, ${file.lines} lines) ===\n${snippet}\n`;
    if (usedChars + block.length > charBudget) {
      continue;
    }
    blocks.push(block);
    usedChars += block.length;
    includedCount++;
  }

  return {
    treeText,
    codeBundle: blocks.join('\n'),
    includedCount,
  };
}
