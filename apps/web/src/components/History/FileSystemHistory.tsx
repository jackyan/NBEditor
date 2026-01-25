import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useRef,
  forwardRef,
} from "react";
import { FixedSizeList, type ListChildComponentProps } from "react-window";
import { createPortal } from "react-dom";
import toast from "react-hot-toast";
import { Plus, Trash2, Edit2, Save } from "lucide-react";
import { useEditorStore } from "../../store/editorStore";
import { useThemeStore } from "../../store/themeStore";
import { SidebarFooter } from "../Sidebar/SidebarFooter";
import { useElementSize } from "../../hooks/useElementSize";
import { perfFlags } from "../../config/perfFlags";
import type { StorageAdapter } from "../../storage/StorageAdapter";
import type { FileItem as StorageFileItem } from "../../storage/types";

const defaultFsContent = `---
theme: default
themeName: 默认主题
---

# 新文章

`;

const HISTORY_ROW_HEIGHT = 84;
const HISTORY_ROW_GAP = 12;

const HistoryListOuter = forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} {...props} className={`history-list ${className || ""}`} />
));
HistoryListOuter.displayName = "HistoryListOuter";

const HistoryListInner = forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, style, ...props }, ref) => (
  <div
    ref={ref}
    {...props}
    style={{ ...style, padding: "12px 20px 20px" }}
    className={`history-list-inner ${className || ""}`}
  />
));
HistoryListInner.displayName = "HistoryListInner";

function parseFsFrontmatter(content: string) {
  const match = content.match(/^---\n([\s\S]*?)\n---/);
  if (!match) {
    return {
      body: content,
      theme: "default",
      themeName: "默认主题",
    };
  }
  const raw = match[1];
  const body = content.slice(match[0].length).trimStart();
  const theme = raw.match(/theme:\s*(.+)/)?.[1]?.trim() ?? "default";
  const themeName =
    raw
      .match(/themeName:\s*(.+)/)?.[1]
      ?.trim()
      ?.replace(/^['"]|['"]$/g, "") ?? "默认主题";
  return { body, theme, themeName };
}

function formatDate(value?: string | number | Date) {
  if (!value) return "";
  return new Date(value).toLocaleString();
}

function flattenFileItems(items: StorageFileItem[]): StorageFileItem[] {
  const result: StorageFileItem[] = [];
  for (const item of items) {
    const meta = item.meta as
      | { isDirectory?: boolean; children?: StorageFileItem[] }
      | undefined;
    if (meta?.isDirectory) {
      if (Array.isArray(meta.children)) {
        result.push(...flattenFileItems(meta.children));
      }
      continue;
    }
    if (item.name.endsWith(".md")) {
      result.push(item);
    }
  }
  return result;
}

interface FileSystemHistoryProps {
  adapter: StorageAdapter;
}

export function FileSystemHistory({ adapter }: FileSystemHistoryProps) {
  const setMarkdown = useEditorStore((state) => state.setMarkdown);
  const setFilePath = useEditorStore((state) => state.setFilePath);

  const selectTheme = useThemeStore((state) => state.selectTheme);
  const setCustomCSS = useThemeStore((state) => state.setCustomCSS);

  const [files, setFiles] = useState<StorageFileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StorageFileItem | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);
  const listViewportRef = useRef<HTMLDivElement>(null);

  const refreshFiles = useCallback(async () => {
    setLoading(true);
    try {
      const list = await adapter.listFiles();
      const flatFiles = flattenFileItems(list);
      const sorted = [...flatFiles].sort((a, b) => {
        const timeA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const timeB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        return timeB - timeA;
      });
      setFiles(sorted);
      if (activePath && !sorted.find((item) => item.path === activePath)) {
        setActivePath(null);
      }
    } catch (error) {
      console.error(error);
      toast.error("无法加载文件列表");
    } finally {
      setLoading(false);
    }
  }, [adapter, activePath]);

  useEffect(() => {
    void refreshFiles();
  }, [refreshFiles]);

  const handleOpen = async (file: StorageFileItem) => {
    try {
      const content = await adapter.readFile(file.path);
      const parsed = parseFsFrontmatter(content);
      setMarkdown(parsed.body);
      selectTheme(parsed.theme);
      setCustomCSS("");
      setFilePath(file.path);
      setActivePath(file.path);
      toast.success(`已打开: ${file.name}`);
    } catch (error) {
      console.error(error);
      toast.error("打开文件失败");
    }
  };

  const handleCreate = async () => {
    try {
      const fileName = `文稿-${Date.now()}.md`;
      await adapter.writeFile(fileName, defaultFsContent);
      await refreshFiles();
      await handleOpen({ path: fileName, name: fileName } as StorageFileItem);
    } catch (error) {
      console.error(error);
      toast.error("创建文件失败");
    }
  };

  const handleSave = async () => {
    if (!activePath) {
      toast("请先打开文件", { icon: "ℹ️" });
      return;
    }
    try {
      setSaving(true);
      const editorState = useEditorStore.getState();
      const themeState = useThemeStore.getState();
      const frontmatter = `---
theme: ${themeState.themeId}
themeName: ${themeState.themeName}
---
`;
      await adapter.writeFile(
        activePath,
        `${frontmatter}\n${editorState.markdown}`,
      );
      toast.success("已保存当前文件");
      await refreshFiles();
    } catch (error) {
      console.error(error);
      toast.error("保存失败");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (file: StorageFileItem) => {
    setDeleteTarget(file);
  };

  const submitRename = async () => {
    if (!renamingPath || !renameValue.trim()) return;
    const nextName = renameValue.trim().endsWith(".md")
      ? renameValue.trim()
      : `${renameValue.trim()}.md`;
    try {
      await adapter.renameFile(renamingPath, nextName);
      toast.success("重命名成功");
      if (activePath === renamingPath) {
        setActivePath(nextName);
        setFilePath(nextName);
      }
      setRenamingPath(null);
      setRenameValue("");
      await refreshFiles();
    } catch (error) {
      console.error(error);
      toast.error("重命名失败");
    }
  };

  const listSize = useElementSize(listViewportRef);
  const listHeight = listSize.height;
  const listWidth = listSize.width || "100%";
  const itemSize = HISTORY_ROW_HEIGHT + HISTORY_ROW_GAP;
  const shouldVirtualize =
    perfFlags.virtualizedHistory && listHeight > 0 && files.length > 0;
  const itemData = useMemo(() => ({ items: files }), [files]);

  const renderHistoryItem = (file: StorageFileItem) => (
    <div
      className={`history-item ${activePath === file.path ? "active" : ""}`}
      onClick={() => handleOpen(file)}
    >
      <div className="history-item-main">
        <div className="history-title-block">
          <span className="history-time">{formatDate(file.updatedAt)}</span>
          {renamingPath === file.path ? (
            <div
              className="history-rename"
              onClick={(e) => e.stopPropagation()}
            >
              <input
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") submitRename();
                  if (e.key === "Escape") setRenamingPath(null);
                }}
                autoFocus
              />
              <button onClick={submitRename}>确认</button>
              <button onClick={() => setRenamingPath(null)}>取消</button>
            </div>
          ) : (
            <span className="history-title">{file.name}</span>
          )}
          <span className="history-theme">本地文件</span>
        </div>
        <div className="history-actions-menu-wrapper">
          {renamingPath !== file.path && (
            <>
              <button
                className="history-action-trigger"
                onClick={(e) => {
                  e.stopPropagation();
                  setRenamingPath(file.path);
                  setRenameValue(file.name.replace(/\\.md$/, ""));
                }}
                aria-label="重命名"
              >
                <Edit2 size={16} />
              </button>
              <button
                className="history-action-trigger"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDelete(file);
                }}
                aria-label="删除"
              >
                <Trash2 size={16} />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );

  const renderRow = ({
    index,
    style,
    data,
  }: ListChildComponentProps<{ items: StorageFileItem[] }>) => {
    const file = data.items[index];
    if (!file) return null;
    return (
      <div
        style={{
          ...style,
          paddingBottom: HISTORY_ROW_GAP,
          boxSizing: "border-box",
        }}
      >
        <div style={{ height: HISTORY_ROW_HEIGHT }}>
          {renderHistoryItem(file)}
        </div>
      </div>
    );
  };

  return (
    <aside className="history-sidebar">
      <div className="history-header">
        <h3>文件列表</h3>
        <div className="history-actions">
          <button
            className="btn-secondary btn-icon-only"
            onClick={handleCreate}
            data-tooltip="新建文章"
          >
            <Plus size={16} />
          </button>
          <button
            className="btn-secondary btn-icon-only"
            onClick={handleSave}
            disabled={!activePath || saving}
            data-tooltip="保存当前"
          >
            <Save size={16} />
          </button>
        </div>
      </div>
      <div className="history-body">
        {loading ? (
          <div className="history-empty">正在加载...</div>
        ) : files.length === 0 ? (
          <div className="history-empty">暂无文件</div>
        ) : (
          <div className="history-list-viewport" ref={listViewportRef}>
            {shouldVirtualize ? (
              <FixedSizeList
                height={listHeight}
                width={listWidth}
                itemCount={files.length}
                itemSize={itemSize}
                itemData={itemData}
                itemKey={(index: number, data: { items: StorageFileItem[] }) =>
                  data.items[index]?.path ?? index
                }
                outerElementType={HistoryListOuter}
                innerElementType={HistoryListInner}
              >
                {renderRow}
              </FixedSizeList>
            ) : (
              <div className="history-list history-list--static">
                {files.map((file) => (
                  <div key={file.path}>{renderHistoryItem(file)}</div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      <SidebarFooter />
      {deleteTarget &&
        createPortal(
          <div
            className="history-confirm-backdrop"
            onClick={() => !deleting && setDeleteTarget(null)}
          >
            <div
              className="history-confirm-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <h4>删除文件</h4>
              <p>确定要删除"{deleteTarget.name}"吗？此操作不可撤销。</p>
              <div className="history-confirm-actions">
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
                      await adapter.deleteFile(deleteTarget.path);
                      toast.success("已删除文件");
                      if (activePath === deleteTarget.path) {
                        setActivePath(null);
                        setMarkdown("");
                        setFilePath("");
                      }
                      await refreshFiles();
                    } catch (error) {
                      console.error(error);
                      toast.error("删除失败");
                    } finally {
                      setDeleting(false);
                      setDeleteTarget(null);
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
    </aside>
  );
}
