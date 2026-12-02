import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, FileCode2, Folder, Search } from 'lucide-react';
import type { FileEntryMeta } from '../types/audit';

interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  file?: FileEntryMeta;
  children: TreeNode[];
}

interface FileTreeSidebarProps {
  files: FileEntryMeta[];
  selectedPath: string | null;
  onSelectFile: (path: string) => void;
}

function buildTree(files: FileEntryMeta[]): TreeNode[] {
  const root: TreeNode = {
    name: '',
    path: '',
    isDir: true,
    children: [],
  };

  for (const file of files) {
    const parts = file.path.split('/');
    let current = root;
    let accum = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      accum = accum ? `${accum}/${part}` : part;
      const isLast = i === parts.length - 1;

      let existing = current.children.find(
        (child) => child.name === part && child.isDir === !isLast,
      );

      if (!existing) {
        existing = {
          name: part,
          path: accum,
          isDir: !isLast,
          file: isLast ? file : undefined,
          children: [],
        };
        current.children.push(existing);
      }

      current = existing;
    }
  }

  const sortNodes = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.isDir) sortNodes(node.children);
    }
  };

  sortNodes(root.children);
  return root.children;
}

export function FileTreeSidebar({
  files,
  selectedPath,
  onSelectFile,
}: FileTreeSidebarProps) {
  const [query, setQuery] = useState('');
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({});

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.path.toLowerCase().includes(q));
  }, [files, query]);

  const tree = useMemo(() => buildTree(filteredFiles), [filteredFiles]);

  const isDirExpanded = (dirPath: string, depth: number) => {
    if (query.trim().length > 0) return true;
    if (dirPath in expandedDirs) return expandedDirs[dirPath];
    return depth < 1;
  };

  const toggleDir = (dirPath: string, depth: number) => {
    const current = isDirExpanded(dirPath, depth);
    setExpandedDirs((prev) => ({ ...prev, [dirPath]: !current }));
  };

  const renderNode = (node: TreeNode, depth: number) => {
    if (node.isDir) {
      const open = isDirExpanded(node.path, depth);
      return (
        <div key={`dir:${node.path}`}>
          <button
            type="button"
            onClick={() => toggleDir(node.path, depth)}
            style={{ paddingLeft: `${depth * 14 + 12}px` }}
            className="w-full flex items-center gap-1.5 pr-3 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
          >
            {open ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
            <Folder className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="truncate">{node.name}</span>
          </button>
          {open && node.children.map((child) => renderNode(child, depth + 1))}
        </div>
      );
    }

    const isSelected = selectedPath === node.path;
    return (
      <button
        key={`file:${node.path}`}
        type="button"
        onClick={() => onSelectFile(node.path)}
        style={{ paddingLeft: `${depth * 14 + 26}px` }}
        title={node.path}
        className={`w-full flex items-center justify-between gap-2 pr-3 py-1.5 text-left text-xs transition-colors ${
          isSelected
            ? 'bg-blue-50 text-blue-700 font-medium'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <FileCode2
            className={`w-3.5 h-3.5 shrink-0 ${
              isSelected ? 'text-blue-600' : 'text-slate-400'
            }`}
          />
          <span className="truncate font-mono">{node.name}</span>
        </span>
        {node.file && (
          <span className="text-[11px] text-slate-400 font-mono tabular-nums shrink-0">
            {node.file.lines}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside className="w-full lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white flex flex-col max-h-[340px] lg:max-h-none lg:h-[calc(100vh-57px)] lg:sticky lg:top-[57px]">
      <div className="p-3 border-b border-slate-200">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-900">Файлы проекта</span>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {filteredFiles.length} / {files.length}
          </span>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск по пути..."
            aria-label="Поиск файла по пути"
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto py-1.5">
        {tree.length > 0 ? (
          tree.map((node) => renderNode(node, 0))
        ) : (
          <div className="px-4 py-8 text-center text-xs text-slate-500">
            Файлы по запросу не найдены
          </div>
        )}
      </div>
    </aside>
  );
}
