import {
  useState,
  useMemo,
  useRef,
  useEffect,
  useCallback,
  useLayoutEffect,
  forwardRef,
  type CSSProperties,
} from "react";
import { FixedSizeList, type ListChildComponentProps } from "react-window";
import { useFileSystem } from "../../hooks/useFileSystem";
import { useUITheme } from "../../hooks/useUITheme";
import {
  buildExportHtml,
  downloadHtmlFile,
  downloadPdfFile,
  extractThemeIdFromMarkdown,
} from "../../services/exportService";
import {
  Search,
  Plus,
  Trash2,
  FolderOpen,
  Folder,
  ChevronRight,
  ChevronDown,
  Edit2,
  MoreHorizontal,
  Copy,
  Download,
  FileText,
  FileJson,
  FileImage,
  FileCode,
  ArrowUpDown,
  Check,
} from "lucide-react";
import { createPortal } from "react-dom";
import toast from "react-hot-toast";
import { SidebarFooter } from "./SidebarFooter";
import { useElementSize } from "../../hooks/useElementSize";
import { perfFlags } from "../../config/perfFlags";
import "./FileSidebar.css";

import type { FileItem } from "../../store/fileTypes";

interface FileWithPath extends FileItem {
  relativePath: string;
  parentPath: string;
}

interface FolderWithPath {
  name: string;
  path: string;
  relativePath: string;
  updatedAt: Date;
}

interface FileTreeNode {
  name: string;
  path: string;
  children: FileTreeNode[];
  files: FileWithPath[];
  updatedAt?: Date;
}

interface TooltipState {
  anchorX: number;
  anchorY: number;
  x: number;
  y: number;
  date?: string;
  path: string;
}

const normalizePath = (value: string) => value.replace(/\\/g, "/");

const getRelativePath = (filePath: string, workspacePath?: string) => {
  const normalized = normalizePath(filePath);
  if (!workspacePath) return normalized;
  const base = normalizePath(workspacePath).replace(/\/$/, "");
  if (normalized.startsWith(`${base}/`)) {
    return normalized.slice(base.length + 1);
  }
  return normalized;
};

const compactHomePath = (value: string) => {
  const normalized = normalizePath(value);
  const patterns = [
    /^\/Users\/[^/]+/i,
    /^\/home\/[^/]+/i,
    /^[A-Za-z]:\/Users\/[^/]+/i,
  ];
  for (const pattern of patterns) {
    if (pattern.test(normalized)) {
      return normalized.replace(pattern, "~");
    }
  }
  return normalized;
};

const FileListOuter = forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} {...props} className={`fs-list ${className || ""}`} />
));
FileListOuter.displayName = "FileListOuter";

const FileListInner = forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, style, ...props }, ref) => (
  <div
    ref={ref}
    {...props}
    style={{ ...style, padding: "2px 14px 6px" }}
    className={`fs-list-inner ${className || ""}`}
  />
));
FileListInner.displayName = "FileListInner";

const buildFileTree = (
  files: FileWithPath[],
  folders: FolderWithPath[],
  compareFiles: (a: FileWithPath, b: FileWithPath) => number,
  compareFolders: (a: FileTreeNode, b: FileTreeNode) => number,
) => {
  const root: FileTreeNode = {
    name: "",
    path: "",
    children: [],
    files: [],
  };
  const nodeMap = new Map<string, FileTreeNode>();
  nodeMap.set("", root);
  const folderPaths = new Set<string>();
  const folderMeta = new Map(
    folders.map((folder) => [folder.relativePath, folder]),
  );

  const getOrCreateNode = (path: string, name: string) => {
    const existing = nodeMap.get(path);
    if (existing) return existing;
    const node: FileTreeNode = {
      name,
      path,
      children: [],
      files: [],
      updatedAt: folderMeta.get(path)?.updatedAt,
    };
    nodeMap.set(path, node);
    return node;
  };

  const appendChild = (parent: FileTreeNode, child: FileTreeNode) => {
    if (!parent.children.includes(child)) {
      parent.children.push(child);
    }
  };

  files.forEach((file) => {
    const segments = file.relativePath.split("/").filter(Boolean);
    if (segments.length === 1) {
      root.files.push(file);
      return;
    }
    let currentNode = root;
    let currentPath = "";
    segments.slice(0, -1).forEach((segment) => {
      const nextPath = currentPath ? `${currentPath}/${segment}` : segment;
      folderPaths.add(nextPath);
      const childNode = getOrCreateNode(nextPath, segment);
      const folderInfo = folderMeta.get(nextPath);
      if (folderInfo && !childNode.updatedAt) {
        childNode.updatedAt = folderInfo.updatedAt;
      }
      appendChild(currentNode, childNode);
      currentNode = childNode;
      currentPath = nextPath;
    });
    currentNode.files.push(file);
  });

  folders.forEach((folder) => {
    const segments = folder.relativePath.split("/").filter(Boolean);
    if (segments.length === 0) return;
    let currentNode = root;
    let currentPath = "";
    segments.forEach((segment) => {
      const nextPath = currentPath ? `${currentPath}/${segment}` : segment;
      folderPaths.add(nextPath);
      const childNode = getOrCreateNode(nextPath, segment);
      const folderInfo = folderMeta.get(nextPath);
      if (folderInfo && !childNode.updatedAt) {
        childNode.updatedAt = folderInfo.updatedAt;
      }
      appendChild(currentNode, childNode);
      currentNode = childNode;
      currentPath = nextPath;
    });
  });

  const sortTree = (node: FileTreeNode) => {
    node.children.sort(compareFolders);
    node.files.sort(compareFiles);
    node.children.forEach(sortTree);
  };
  sortTree(root);

  return { root, folderPaths };
};

export function FileSidebar() {
  const {
    files: treeFiles,
    currentFile,
    openFile,
    createFile,
    renameFile,
    deleteFile,
    readFileContent,
    flattenFiles,
    selectWorkspace,
    workspacePath,
  } = useFileSystem();
  const files = useMemo(
    () => flattenFiles(treeFiles),
    [treeFiles, flattenFiles],
  );
  const uiTheme = useUITheme((state) => state.theme);
  const [filter, setFilter] = useState("");
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
    () => new Set(),
  );
  const [sortMode, setSortMode] = useState<
    "time-desc" | "time-asc" | "name-asc" | "name-desc"
  >("time-desc");
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const listViewportRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const sortMenuRef = useRef<HTMLDivElement>(null);
  const sortButtonRef = useRef<HTMLButtonElement>(null);
  const tooltipActiveRef = useRef(false);

  // 右键菜单状态
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState({ x: 0, y: 0 });
  const [menuTarget, setMenuTarget] = useState<FileItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FileItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const hideTooltipTimeoutRef = useRef<number | null>(null);

  const filesWithPath = useMemo<FileWithPath[]>(() => {
    return files
      .filter((file) => !file.isDirectory)
      .map((file) => {
        const relativePath = getRelativePath(file.path, workspacePath || "");
        const parentPath = relativePath.includes("/")
          ? relativePath.split("/").slice(0, -1).join("/")
          : "";
        return { ...file, relativePath, parentPath };
      });
  }, [files, workspacePath]);

  const foldersWithPath = useMemo<FolderWithPath[]>(() => {
    return files
      .filter((file) => file.isDirectory)
      .map((file) => ({
        name: file.name,
        path: file.path,
        relativePath: getRelativePath(file.path, workspacePath || ""),
        updatedAt: file.updatedAt,
      }));
  }, [files, workspacePath]);

  const compareFiles = useCallback(
    (a: FileWithPath, b: FileWithPath) => {
      const nameCompare = a.name.localeCompare(b.name, "zh-Hans-CN", {
        sensitivity: "base",
      });
      const timeA = a.updatedAt?.getTime?.() ?? 0;
      const timeB = b.updatedAt?.getTime?.() ?? 0;
      const timeCompare = timeA - timeB;
      switch (sortMode) {
        case "name-asc":
          return nameCompare || timeCompare;
        case "name-desc":
          return -nameCompare || -timeCompare;
        case "time-asc":
          return timeCompare || nameCompare;
        case "time-desc":
        default:
          return -timeCompare || nameCompare;
      }
    },
    [sortMode],
  );

  const compareFolders = useCallback(
    (a: FileTreeNode, b: FileTreeNode) => {
      const nameCompare = a.name.localeCompare(b.name, "zh-Hans-CN", {
        sensitivity: "base",
      });
      const timeA = a.updatedAt?.getTime?.() ?? 0;
      const timeB = b.updatedAt?.getTime?.() ?? 0;
      const timeCompare = timeA - timeB;
      switch (sortMode) {
        case "name-asc":
          return nameCompare || timeCompare;
        case "name-desc":
          return -nameCompare || -timeCompare;
        case "time-asc":
          return timeCompare || nameCompare;
        case "time-desc":
        default:
          return -timeCompare || nameCompare;
      }
    },
    [sortMode],
  );

  const sortedFilesWithPath = useMemo(() => {
    return [...filesWithPath].sort(compareFiles);
  }, [filesWithPath, compareFiles]);

  const filteredFiles = useMemo(() => {
    if (!filter) return sortedFilesWithPath;
    const keyword = filter.trim().toLowerCase();
    return sortedFilesWithPath.filter((f) => {
      return (
        f.name.toLowerCase().includes(keyword) ||
        f.relativePath.toLowerCase().includes(keyword)
      );
    });
  }, [sortedFilesWithPath, filter]);

  const { root: fileTree } = useMemo(
    () =>
      buildFileTree(
        sortedFilesWithPath,
        foldersWithPath,
        compareFiles,
        compareFolders,
      ),
    [sortedFilesWithPath, foldersWithPath, compareFiles, compareFolders],
  );

  const listSize = useElementSize(listViewportRef);
  const listHeight = listSize.height;
  const listWidth = listSize.width || "100%";
  const rowHeight = 26;

  type ListItem =
    | {
        type: "folder";
        node: FileTreeNode;
        depth: number;
        key: string;
      }
    | {
        type: "file";
        file: FileWithPath;
        depth: number;
        displayMode: "name" | "path";
        key: string;
      };

  const flattenTree = useCallback(
    (node: FileTreeNode, depth: number, acc: ListItem[]) => {
      node.children.forEach((child) => {
        acc.push({
          type: "folder",
          node: child,
          depth,
          key: `folder:${child.path}`,
        });
        if (expandedFolders.has(child.path)) {
          flattenTree(child, depth + 1, acc);
        }
      });
      node.files.forEach((file) => {
        acc.push({
          type: "file",
          file,
          depth,
          displayMode: "name",
          key: `file:${file.path}`,
        });
      });
    },
    [expandedFolders],
  );

  const listItems = useMemo<ListItem[]>(() => {
    if (filter) {
      return filteredFiles.map((file) => ({
        type: "file",
        file,
        depth: 0,
        displayMode: "path",
        key: `file:${file.path}`,
      }));
    }
    const items: ListItem[] = [];
    flattenTree(fileTree, 0, items);
    return items;
  }, [filter, filteredFiles, fileTree, flattenTree]);

  useEffect(() => {
    setExpandedFolders(new Set());
  }, [workspacePath]);

  const toggleFolder = (path: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const renderFolderItem = (
    node: FileTreeNode,
    depth: number,
    style?: CSSProperties,
  ) => {
    const isExpanded = expandedFolders.has(node.path);
    const folderFullPath = workspacePath
      ? normalizePath(`${workspacePath}/${node.path}`)
      : normalizePath(node.path);
    const formattedFolderDate = node.updatedAt
      ? node.updatedAt.toLocaleDateString()
      : "";
    const folderTooltipPath = compactHomePath(folderFullPath);
    return (
      <div
        className="fs-folder"
        style={{ ...style, paddingLeft: 12 + depth * 12 }}
        onClick={() => toggleFolder(node.path)}
        onMouseEnter={(event) => {
          if (hideTooltipTimeoutRef.current) {
            window.clearTimeout(hideTooltipTimeoutRef.current);
            hideTooltipTimeoutRef.current = null;
          }
          const rect = event.currentTarget.getBoundingClientRect();
          const anchorX = rect.right + 12;
          const anchorY = rect.top + rect.height / 2;
          setTooltip({
            anchorX,
            anchorY,
            x: anchorX,
            y: anchorY,
            date: formattedFolderDate || undefined,
            path: folderTooltipPath,
          });
        }}
        onMouseLeave={() => {
          if (hideTooltipTimeoutRef.current) {
            window.clearTimeout(hideTooltipTimeoutRef.current);
          }
          hideTooltipTimeoutRef.current = window.setTimeout(() => {
            setTooltip(null);
          }, 120);
        }}
      >
        <span className="fs-folder-toggle">
          {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </span>
        <Folder className="fs-folder-icon" size={16} />
        <span className="fs-folder-name">{node.name}</span>
      </div>
    );
  };
  const renderFileItem = (
    file: FileWithPath,
    depth: number,
    displayMode: "name" | "path",
    style?: CSSProperties,
  ) => {
    const fullRelativePath = file.relativePath || file.name;
    const displayPath = displayMode === "path" ? fullRelativePath : file.name;
    const fullPathForTitle = workspacePath
      ? normalizePath(`${workspacePath}/${fullRelativePath}`)
      : normalizePath(fullRelativePath);
    const tooltipPath = compactHomePath(fullPathForTitle);
    const formattedDate = file.updatedAt.toLocaleDateString();
    const isMarkdown = file.isMarkdown !== false && file.name.endsWith(".md");
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const isMarkdownFile = ext === "md" || ext === "markdown";
    const isText = ext === "txt";
    const isJson = ext === "json";
    const isImage = ["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(ext);
    const FileIcon = isMarkdownFile
      ? FileCode
      : isText
        ? FileText
        : isJson
          ? FileJson
          : isImage
            ? FileImage
            : FileText;
    const fileTypeClass = isMarkdownFile
      ? "fs-file-icon--md"
      : isText
        ? "fs-file-icon--txt"
        : isJson
          ? "fs-file-icon--json"
          : isImage
            ? "fs-file-icon--img"
            : "fs-file-icon--other";
    return (
      <div
        key={file.path}
        className={`fs-item ${
          currentFile?.path === file.path ? "active" : ""
        } ${isMarkdown ? "" : "fs-item--disabled"}`}
        style={{ ...style, paddingLeft: 12 + depth * 12 }}
        onClick={() => {
          setTooltip(null);
          if (!isMarkdown) {
            toast("仅支持打开 Markdown 文件", { icon: "ℹ️" });
            return;
          }
          openFile(file);
        }}
        onMouseEnter={(event) => {
          if (hideTooltipTimeoutRef.current) {
            window.clearTimeout(hideTooltipTimeoutRef.current);
            hideTooltipTimeoutRef.current = null;
          }
          const rect = event.currentTarget.getBoundingClientRect();
          const anchorX = rect.right + 12;
          const anchorY = rect.top + rect.height / 2;
          setTooltip({
            anchorX,
            anchorY,
            x: anchorX,
            y: anchorY,
            date: formattedDate,
            path: tooltipPath,
          });
        }}
        onMouseLeave={() => {
          if (hideTooltipTimeoutRef.current) {
            window.clearTimeout(hideTooltipTimeoutRef.current);
          }
          hideTooltipTimeoutRef.current = window.setTimeout(() => {
            setTooltip(null);
          }, 120);
        }}
        onContextMenu={(e) => handleContextMenu(e, file)}
      >
        <div className="fs-item-main">
          <span className="fs-file-spacer" />
          <FileIcon className={`fs-file-icon ${fileTypeClass}`} size={16} />
          <div className="fs-title-block">
            {renamingPath === file.path ? (
              <div className="fs-rename" onClick={(e) => e.stopPropagation()}>
                <input
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") submitRename();
                    if (e.key === "Escape") setRenamingPath(null);
                  }}
                  autoFocus
                />
                <button onClick={() => submitRename()}>确认</button>
                <button onClick={() => setRenamingPath(null)}>取消</button>
              </div>
            ) : (
              <span className="fs-title">{displayPath}</span>
            )}
          </div>
          <button
            className="fs-action-trigger"
            onClick={(e) => {
              e.stopPropagation();
              handleContextMenu(e, file);
            }}
          >
            <MoreHorizontal size={16} />
          </button>
        </div>
      </div>
    );
  };

  const renderTree = (node: FileTreeNode, depth: number) => (
    <>
      {node.children.map((child) => {
        return (
          <div key={child.path}>
            {renderFolderItem(child, depth)}
            {expandedFolders.has(child.path) && renderTree(child, depth + 1)}
          </div>
        );
      })}
      {node.files.map((file) => renderFileItem(file, depth, "name"))}
    </>
  );

  const handleContextMenu = (e: React.MouseEvent, file: FileItem) => {
    e.preventDefault();
    e.stopPropagation();
    setMenuTarget(file);
    setMenuPos({ x: e.clientX, y: e.clientY });
    setMenuOpen(true);
  };

  const closeMenu = () => {
    setMenuOpen(false);
    setMenuTarget(null);
  };

  const sortOptions = [
    { value: "time-desc", label: "时间（新 → 旧）" },
    { value: "time-asc", label: "时间（旧 → 新）" },
    { value: "name-asc", label: "名称（A → Z）" },
    { value: "name-desc", label: "名称（Z → A）" },
  ] as const;

  const startRename = (file: FileItem) => {
    setRenamingPath(file.path);
    setRenameValue(file.name.replace(".md", ""));
    closeMenu();
  };

  const copyTitle = async (file: FileItem) => {
    try {
      const title = file.name.replace(".md", "");
      await navigator.clipboard.writeText(title);
      toast.success("标题已复制");
    } catch {
      toast.error("复制失败");
    }
    closeMenu();
  };

  const handleExport = async (file: FileItem, type: "html" | "pdf") => {
    try {
      if (!file.name.endsWith(".md")) {
        toast.error("仅支持导出 Markdown 文件");
        return;
      }
      const content = await readFileContent(file);
      if (!content) {
        toast.error("无法读取文件内容");
        return;
      }
      const themeId = extractThemeIdFromMarkdown(content);
      const html = buildExportHtml(content, themeId, uiTheme === "dark");
      const baseName = file.name.replace(/\.md$/i, "");
      if (type === "html") {
        downloadHtmlFile(`${baseName}.html`, html);
        toast.success("HTML 已导出");
      } else {
        await downloadPdfFile(`${baseName}.pdf`, html);
        toast.success("PDF 已导出");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "导出失败";
      toast.error(message);
    } finally {
      closeMenu();
    }
  };

  const submitRename = async () => {
    if (renamingPath && renameValue) {
      const file = files.find((f) => f.path === renamingPath);
      if (file) {
        await renameFile(file, renameValue);
      }
    }
    setRenamingPath(null);
  };

  useLayoutEffect(() => {
    if (!tooltip || !tooltipRef.current) return;
    const tooltipWidth = tooltipRef.current.offsetWidth;
    const tooltipHeight = tooltipRef.current.offsetHeight;
    const padding = 12;
    let nextX = tooltip.anchorX;
    let nextY = tooltip.anchorY - tooltipHeight / 2;
    if (nextX < padding) {
      nextX = padding;
    }
    if (nextX + tooltipWidth + padding > window.innerWidth) {
      nextX = Math.max(padding, window.innerWidth - tooltipWidth - padding);
    }
    if (nextY + tooltipHeight + padding > window.innerHeight) {
      nextY = Math.max(padding, window.innerHeight - tooltipHeight - padding);
    }
    if (nextY < padding) {
      nextY = padding;
    }
    if (nextX !== tooltip.x || nextY !== tooltip.y) {
      setTooltip((prev) => (prev ? { ...prev, x: nextX, y: nextY } : prev));
    }
  }, [tooltip]);

  useEffect(() => {
    tooltipActiveRef.current = !!tooltip;
  }, [tooltip]);

  useEffect(() => {
    const handleResize = () => setTooltip(null);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (sortMenuOpen) {
        if (
          sortMenuRef.current?.contains(target) ||
          sortButtonRef.current?.contains(target)
        ) {
          return;
        }
        setSortMenuOpen(false);
      }
      if (sidebarRef.current && sidebarRef.current.contains(target)) {
        return;
      }
      setTooltip(null);
    };
    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, [sortMenuOpen]);

  useEffect(() => {
    let rafId: number | null = null;
    const handlePointerMove = (event: PointerEvent) => {
      if (!tooltipActiveRef.current) return;
      if (!sidebarRef.current) return;
      const target = event.target as Node;
      if (sidebarRef.current.contains(target)) return;
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        setTooltip(null);
      });
    };
    window.addEventListener("pointermove", handlePointerMove);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (hideTooltipTimeoutRef.current) {
        window.clearTimeout(hideTooltipTimeoutRef.current);
      }
    };
  }, []);

  const shouldVirtualize =
    perfFlags.virtualizedFileTree && listHeight > 0 && listItems.length > 0;

  const itemData = useMemo(() => ({ items: listItems }), [listItems]);

  const renderRow = useCallback(
    ({
      index,
      style,
      data,
    }: ListChildComponentProps<{ items: ListItem[] }>) => {
      const item = data.items[index];
      if (!item) return null;
      if (item.type === "folder") {
        return renderFolderItem(item.node, item.depth, style);
      }
      return renderFileItem(item.file, item.depth, item.displayMode, style);
    },
    [renderFileItem, renderFolderItem],
  );

  return (
    <aside
      className="file-sidebar"
      ref={sidebarRef}
      onMouseLeave={() => {
        if (hideTooltipTimeoutRef.current) {
          window.clearTimeout(hideTooltipTimeoutRef.current);
          hideTooltipTimeoutRef.current = null;
        }
        setTooltip(null);
        setSortMenuOpen(false);
      }}
    >
      <div className="fs-header">
        <div
          className="fs-workspace-info"
          onClick={selectWorkspace}
          title={workspacePath || "选择工作区"}
        >
          <FolderOpen size={14} />
          <span>
            {workspacePath ? workspacePath.split("/").pop() : "选择工作区"}
          </span>
        </div>
        <div className="fs-actions">
          <button
            className="fs-btn-secondary fs-btn-icon-only"
            onClick={() => createFile()}
            title="新建文章"
          >
            <Plus size={16} />
          </button>
        </div>
      </div>

      <div className="fs-search">
        <div className="fs-search-wrapper">
          <Search size={14} className="fs-search-icon" />
          <input
            type="text"
            placeholder="搜索文件..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <button
            className="fs-sort-button"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSortMenuOpen((prev) => !prev);
            }}
            title="排序"
            ref={sortButtonRef}
          >
            <ArrowUpDown size={14} />
          </button>
          {sortMenuOpen && (
            <div
              className="fs-sort-menu"
              ref={sortMenuRef}
              onClick={(e) => e.stopPropagation()}
            >
              {sortOptions.map((option) => (
                <button
                  key={option.value}
                  className={sortMode === option.value ? "active" : undefined}
                  onClick={() => {
                    setSortMode(option.value);
                    setSortMenuOpen(false);
                  }}
                >
                  <span>{option.label}</span>
                  {sortMode === option.value && <Check size={14} />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="fs-body">
        <div className="fs-list-viewport" ref={listViewportRef}>
          {shouldVirtualize ? (
            <FixedSizeList
              height={listHeight}
              width={listWidth}
              itemCount={listItems.length}
              itemSize={rowHeight}
              itemData={itemData}
              itemKey={(index: number, data: { items: ListItem[] }) =>
                data.items[index]?.key ?? index
              }
              outerRef={listRef}
              outerElementType={FileListOuter}
              innerElementType={FileListInner}
              onScroll={() => {
                if (hideTooltipTimeoutRef.current) {
                  window.clearTimeout(hideTooltipTimeoutRef.current);
                  hideTooltipTimeoutRef.current = null;
                }
                setTooltip(null);
              }}
            >
              {renderRow}
            </FixedSizeList>
          ) : (
            <div
              className="fs-list fs-list--static"
              ref={listRef}
              onScroll={() => {
                if (hideTooltipTimeoutRef.current) {
                  window.clearTimeout(hideTooltipTimeoutRef.current);
                  hideTooltipTimeoutRef.current = null;
                }
                setTooltip(null);
              }}
            >
              {filter
                ? filteredFiles.map((file) => renderFileItem(file, 0, "path"))
                : renderTree(fileTree, 0)}
              {filteredFiles.length === 0 && (
                <div className="fs-empty">暂无文件</div>
              )}
            </div>
          )}
        </div>
      </div>

      <SidebarFooter />

      {/* Context Menu Portal */}
      {menuOpen &&
        createPortal(
          <div className="fs-context-menu-overlay" onClick={closeMenu}>
            <div
              className="fs-context-menu"
              style={{ top: menuPos.y, left: menuPos.x }}
            >
              <button onClick={() => menuTarget && copyTitle(menuTarget)}>
                <Copy size={14} /> 复制标题
              </button>
              <button
                onClick={() => menuTarget && handleExport(menuTarget, "html")}
              >
                <Download size={14} /> 导出 HTML
              </button>
              <button
                onClick={() => menuTarget && handleExport(menuTarget, "pdf")}
              >
                <Download size={14} /> 导出 PDF
              </button>
              <button onClick={() => menuTarget && startRename(menuTarget)}>
                <Edit2 size={14} /> 重命名
              </button>
              <button
                className="danger"
                onClick={() => {
                  setDeleteTarget(menuTarget);
                  closeMenu();
                }}
              >
                <Trash2 size={14} /> 删除
              </button>
            </div>
          </div>,
          document.body,
        )}
      {deleteTarget &&
        createPortal(
          <div
            className="fs-confirm-backdrop"
            onClick={() => !deleting && setDeleteTarget(null)}
          >
            <div
              className="fs-confirm-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <h4>删除文件</h4>
              <p>确定要删除“{deleteTarget.name}”吗？此操作不可撤销。</p>
              <div className="fs-confirm-actions">
                <button
                  className="btn-secondary"
                  onClick={() => setDeleteTarget(null)}
                  disabled={deleting}
                >
                  取消
                </button>
                <button
                  className="btn-danger"
                  onClick={async () => {
                    setDeleting(true);
                    try {
                      await deleteFile(deleteTarget);
                    } finally {
                      setDeleting(false);
                      setDeleteTarget(null);
                      closeMenu();
                    }
                  }}
                  disabled={deleting}
                >
                  {deleting ? "删除中..." : "确认删除"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
      {tooltip &&
        createPortal(
          <div
            ref={tooltipRef}
            className="fs-tooltip"
            style={{ top: tooltip.y, left: tooltip.x }}
          >
            <div className="fs-tooltip-line">
              {tooltip.date && (
                <span className="fs-tooltip-date">{tooltip.date}</span>
              )}
              <span className="fs-tooltip-path">{tooltip.path}</span>
            </div>
          </div>,
          document.body,
        )}
    </aside>
  );
}
