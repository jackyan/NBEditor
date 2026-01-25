import { useEffect, useCallback, useRef } from "react";
import { useFileStore } from "../store/fileStore";
import { useEditorStore } from "../store/editorStore";
import { useThemeStore } from "../store/themeStore";
import { useStorageContext } from "../storage/StorageContext";
import type { FileItem, TreeItem } from "../store/fileTypes";
import toast from "react-hot-toast";

// 本地定义 Electron API 类型以确保类型安全
interface ElectronFileItem {
  name: string;
  path: string;
  createdAt: string;
  updatedAt: string;
  size?: number;
  themeName?: string;
  isDirectory?: boolean;
  isMarkdown?: boolean;
  children?: ElectronFileItem[];
}

interface ElectronAPI {
  fs: {
    selectWorkspace: () => Promise<{
      success: boolean;
      path?: string;
      canceled?: boolean;
    }>;
    setWorkspace: (dir: string) => Promise<{ success: boolean; path?: string }>;
    listFiles: (
      dir?: string,
    ) => Promise<{ success: boolean; files?: ElectronFileItem[] }>;
    readFile: (
      path: string,
    ) => Promise<{ success: boolean; content?: string; error?: string }>;
    createFile: (payload: {
      filename?: string;
      content?: string;
    }) => Promise<{ success: boolean; filePath?: string; filename?: string }>;
    saveFile: (payload: {
      filePath: string;
      content: string;
    }) => Promise<{ success: boolean; error?: string }>;
    renameFile: (payload: {
      oldPath: string;
      newName: string;
    }) => Promise<{ success: boolean; filePath?: string; error?: string }>;
    deleteFile: (path: string) => Promise<{ success: boolean; error?: string }>;
    revealInFinder: (path: string) => Promise<void>;
    // 文件夹管理
    createFolder: (folderName: string) => Promise<{
      success: boolean;
      path?: string;
      name?: string;
      error?: string;
    }>;
    moveFile: (payload: {
      filePath: string;
      targetFolder: string;
    }) => Promise<{ success: boolean; newPath?: string; error?: string }>;
    inspectFolder: (
      folderPath: string,
    ) => Promise<{ success: boolean; entries?: string[]; error?: string }>;
    deleteFolder: (
      payload: string | { folderPath: string; recursive?: boolean },
    ) => Promise<{ success: boolean; error?: string }>;
    renameFolder: (payload: {
      folderPath: string;
      newName: string;
    }) => Promise<{ success: boolean; newPath?: string; error?: string }>;
    moveFolder: (payload: {
      folderPath: string;
      targetFolder: string;
    }) => Promise<{ success: boolean; newPath?: string; error?: string }>;
    onRefresh: (cb: () => void) => () => void;
    removeRefreshListener: (handler: () => void) => void;
    onMenuNewFile: (cb: () => void) => () => void;
    onMenuSave: (cb: () => void) => () => void;
    onMenuSwitchWorkspace: (cb: () => void) => () => void;
    removeAllListeners: () => void;
  };
}

// 将 Electron 返回的树形数据转换为 TreeItem[]
function convertToTreeItems(items: ElectronFileItem[]): TreeItem[] {
  return items.map((f) => {
    if (f.isDirectory && f.children) {
      return {
        name: f.name,
        path: f.path,
        createdAt: new Date(f.createdAt),
        updatedAt: new Date(f.updatedAt),
        isDirectory: true as const,
        children: convertToTreeItems(f.children),
      };
    }
    return {
      name: f.name,
      path: f.path,
      createdAt: new Date(f.createdAt),
      updatedAt: new Date(f.updatedAt),
      size: f.size ?? 0,
      themeName: f.themeName,
      isDirectory: false as const,
    };
  });
}

// storage adapter 返回的 FileItem 类型
interface AdapterFileItem {
  name: string;
  path: string;
  size?: number;
  updatedAt?: string;
  meta?: Record<string, unknown>;
}

// 将 adapter 返回的数据转换为 TreeItem[]
function convertAdapterFilesToTreeItems(items: AdapterFileItem[]): TreeItem[] {
  return items.map((f) => {
    if (f.meta?.isDirectory && Array.isArray(f.meta?.children)) {
      return {
        name: f.name,
        path: f.path,
        createdAt: f.updatedAt ? new Date(f.updatedAt) : new Date(),
        updatedAt: f.updatedAt ? new Date(f.updatedAt) : new Date(),
        isDirectory: true as const,
        children: convertAdapterFilesToTreeItems(
          f.meta.children as AdapterFileItem[],
        ),
      };
    }
    return {
      name: f.name,
      path: f.path,
      createdAt: f.updatedAt ? new Date(f.updatedAt) : new Date(),
      updatedAt: f.updatedAt ? new Date(f.updatedAt) : new Date(),
      size: f.size ?? 0,
      themeName: (f.meta?.themeName as string) || undefined,
      isDirectory: false as const,
    };
  });
}

const getElectron = (): ElectronAPI | null => {
  return window.electron as unknown as ElectronAPI | null;
};

// 从树形结构中提取所有文件（不包括文件夹）
function flattenFiles(items: TreeItem[]): FileItem[] {
  const result: FileItem[] = [];
  for (const item of items) {
    if (item.isDirectory) {
      result.push(...flattenFiles(item.children));
    } else {
      result.push(item as FileItem);
    }
  }
  return result;
}

function splitPath(filePath: string): { dir: string; sep: string } {
  const lastSlash = Math.max(
    filePath.lastIndexOf("/"),
    filePath.lastIndexOf("\\"),
  );
  if (lastSlash === -1) {
    return { dir: "", sep: "/" };
  }
  return { dir: filePath.slice(0, lastSlash), sep: filePath[lastSlash] };
}

function joinPath(base: string | undefined, name: string): string {
  if (!base) return name;
  const sep = base.includes("\\") ? "\\" : "/";
  const trimmed = base.replace(/[\\/]+$/, "");
  return `${trimmed}${sep}${name}`;
}

function normalizePath(input: string): string {
  return input.replace(/\\/g, "/");
}

function replacePathPrefix(
  filePath: string,
  oldPrefix: string,
  newPrefix: string,
): string | null {
  const normalizedPath = normalizePath(filePath);
  const normalizedOld = normalizePath(oldPrefix);
  const normalizedNew = normalizePath(newPrefix);

  if (normalizedPath === normalizedOld) {
    const output = normalizedNew;
    return newPrefix.includes("\\") ? output.replace(/\//g, "\\") : output;
  }

  if (!normalizedPath.startsWith(`${normalizedOld}/`)) return null;
  const suffix = normalizedPath.slice(normalizedOld.length);
  const output = normalizedNew + suffix;
  return newPrefix.includes("\\") ? output.replace(/\//g, "\\") : output;
}

function isPathWithinFolder(filePath: string, folderPath: string): boolean {
  const normalizedFile = normalizePath(filePath);
  const normalizedFolder = normalizePath(folderPath);
  return (
    normalizedFile === normalizedFolder ||
    normalizedFile.startsWith(`${normalizedFolder}/`)
  );
}

const WORKSPACE_KEY = "wemd-workspace-path";
const LAST_FILE_KEY = "wemd-last-file-path";

export function useFileSystem() {
  const {
    adapter,
    ready: storageReady,
    type: storageType,
  } = useStorageContext();
  const electron = getElectron();

  const {
    workspacePath,
    files,
    currentFile,
    isLoading,
    isSaving,
    lastSavedContent,
    isDirty,
    isRestoring, // 从 Store 获取状态
    setWorkspacePath,
    setFiles,
    setCurrentFile,
    setLoading,
    setSaving,
    setLastSavedContent,
    setLastSavedAt,
    setIsDirty,
    setIsRestoring, // 获取 setter
  } = useFileStore();

  const { setMarkdown, markdown } = useEditorStore();
  const { themeId: theme, themeName } = useThemeStore();

  // 移除 useRef，直接使用 Store 中的全局状态

  const updateFileEntry = useCallback(
    (path: string, updates: Partial<FileItem>) => {
      const applyUpdate = (items: TreeItem[]): TreeItem[] =>
        items.map((item) => {
          if (item.isDirectory) {
            return {
              ...item,
              children: applyUpdate(item.children),
            };
          }
          if (item.path === path) {
            return {
              ...item,
              ...updates,
              isDirectory: false,
            };
          }
          return item;
        });
      const currentFiles = useFileStore.getState().files;
      setFiles(applyUpdate(currentFiles));
    },
    [setFiles],
  );

  const removeFileEntry = useCallback(
    (path: string) => {
      const removeFromTree = (items: TreeItem[]): TreeItem[] =>
        items
          .map((item) => {
            if (item.isDirectory) {
              return {
                ...item,
                children: removeFromTree(item.children),
              };
            }
            return item;
          })
          .filter(
            (item) => !(item.isDirectory === false && item.path === path),
          );
      const currentFiles = useFileStore.getState().files;
      setFiles(removeFromTree(currentFiles));
    },
    [setFiles],
  );
  const refreshTimerRef = useRef<number | null>(null);
  const suppressRefreshUntilRef = useRef(0);

  // 仅保留 isCreating 作为本地防抖，防止UI快速点击，无需全局同步
  const isCreating = useRef<boolean>(false);

  // 1. 加载工作区
  const loadWorkspace = useCallback(
    async (path: string) => {
      if (electron) {
        setLoading(true);
        try {
          const res = await electron.fs.setWorkspace(path);
          if (res.success) {
            setWorkspacePath(path);
            localStorage.setItem(WORKSPACE_KEY, path);
            await refreshFiles(path);
          } else {
            setWorkspacePath(null);
            localStorage.removeItem(WORKSPACE_KEY);
          }
        } catch (e) {
          console.error(e);
        } finally {
          setLoading(false);
        }
      } else {
        // Web 模式：工作区由适配器初始化管理
        setWorkspacePath(path); // 对于 Web，path 只是一个标识符
        await refreshFiles();
      }
    },
    // refreshFiles, setLoading, setWorkspacePath 是稳定引用，无需加入依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [electron],
  );

  // 2. 刷新文件列表
  const refreshFiles = useCallback(
    async (dir?: string) => {
      if (electron) {
        const target = dir || workspacePath;
        if (!target) return;

        const res = await electron.fs.listFiles(target);
        if (res.success && res.files) {
          const treeItems = convertToTreeItems(res.files);
          setFiles(treeItems);
        }
      } else if (adapter && storageReady) {
        try {
          const rawFiles = await adapter.listFiles();
          const treeItems = convertAdapterFilesToTreeItems(rawFiles);
          setFiles(treeItems);
        } catch (error) {
          console.error("加载文件列表失败:", error);
          toast.error("无法加载文件列表");
        }
      }
    },
    // setFiles 是稳定引用，无需加入依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workspacePath, electron, adapter, storageReady],
  );

  const scheduleRefresh = useCallback(
    (dir?: string) => {
      if (refreshTimerRef.current) {
        window.clearTimeout(refreshTimerRef.current);
      }
      refreshTimerRef.current = window.setTimeout(() => {
        refreshTimerRef.current = null;
        refreshFiles(dir);
      }, 250);
    },
    [refreshFiles],
  );

  // 3. 选择工作区（对话框）
  const selectWorkspace = useCallback(async () => {
    if (electron) {
      const res = await electron.fs.selectWorkspace();
      if (res.success && res.path) {
        await loadWorkspace(res.path);
      }
    } else {
      // Web 模式：通过 StorageContext 触发适配器选择（通常由 UI 处理）
      // 如果执行到这里，说明用户点击了文件夹图标
      // 对于 FileSystem 适配器，可能需要重新初始化
      toast('请在右上角"存储模式"中切换文件夹', { icon: "ℹ️" });
    }
  }, [loadWorkspace, electron]);

  // 4. 打开文件
  const openFile = useCallback(
    async (file: FileItem) => {
      // 防止重复打开正在打开的文件

      // 关键修复：在开始切换前立即设置全局 isRestoring，这会暂停所有组件(App/Sidebar)中的自动保存逻辑
      setIsRestoring(true);

      // 切换文件前保存当前文件的更改（包括主题）
      // 不依赖 isDirty，直接比较 lastSavedContent，避免误判导致的频繁保存/卡顿
      const {
        currentFile: currentCurrentFile,
        lastSavedContent: currentLastSavedContent,
      } = useFileStore.getState();

      if (currentCurrentFile) {
        const { markdown: currentMarkdown } = useEditorStore.getState();
        const { themeId: currentTheme, themeName: currentThemeName } =
          useThemeStore.getState();
        const frontmatter = `---\ntheme: ${currentTheme}\nthemeName: ${currentThemeName}\n---\n`;
        const fullContent = frontmatter + "\n" + currentMarkdown;

        if (fullContent === currentLastSavedContent) {
          setIsDirty(false);
        } else {
          if (electron) {
            try {
              const res = await electron.fs.saveFile({
                filePath: currentCurrentFile.path,
                content: fullContent,
              });
              if (res.success) {
                setIsDirty(false);
                setLastSavedContent(fullContent);
                setLastSavedAt(new Date());
                updateFileEntry(currentCurrentFile.path, {
                  updatedAt: new Date(),
                  themeName: currentThemeName,
                });
                suppressRefreshUntilRef.current = Date.now() + 800;
              } else {
                console.error("切换前保存失败:", res.error);
              }
            } catch (e) {
              console.error("切换前保存失败:", e);
            }
          } else if (adapter && storageReady) {
            try {
              await adapter.writeFile(currentCurrentFile.path, fullContent);
              setIsDirty(false); // 保存成功后重置脏状态
              setLastSavedContent(fullContent);
              setLastSavedAt(new Date());
              // 局部更新文件元数据，避免全量扫描
              updateFileEntry(currentCurrentFile.path, {
                updatedAt: new Date(),
                themeName: currentThemeName,
              });
              suppressRefreshUntilRef.current = Date.now() + 800;
            } catch (e) {
              console.error("切换前保存失败:", e);
            }
          }
        }
      }

      try {
        let content = "";
        let success = false;

        if (electron) {
          try {
            const res = await electron.fs.readFile(file.path);
            if (res.success && typeof res.content === "string") {
              content = res.content;
              success = true;
            }
          } catch (error) {
            console.error("读取文件错误:", error);
          }
        } else if (adapter && storageReady) {
          try {
            content = await adapter.readFile(file.path);
            success = true;
          } catch (error) {
            console.error("读取文件错误:", error);
          }
        }

        if (success) {
          setCurrentFile(file);

          // 解析 Frontmatter
          const match = content.match(/^---\n([\s\S]*?)\n---/);

          if (match) {
            const frontmatterRaw = match[1];
            const body = content.slice(match[0].length).trimStart();

            // 简单的 YAML 解析器
            const themeMatch = frontmatterRaw.match(/theme:\s*(.+)/);
            const theme = themeMatch ? themeMatch[1].trim() : "default";

            setMarkdown(body);
            useThemeStore.getState().selectTheme(theme);

            const { themeId: activeThemeId, themeName: activeThemeName } =
              useThemeStore.getState();
            const normalizedFrontmatter = `---\ntheme: ${activeThemeId}\nthemeName: ${activeThemeName}\n---\n`;
            const normalizedContent = normalizedFrontmatter + "\n" + body;

            // 更新全局 lastSavedContent，确保与自动保存逻辑一致
            setLastSavedContent(normalizedContent);
            setIsDirty(false); // 重置修改标记
          } else {
            setMarkdown(content);
            // 没有 frontmatter 时重置为默认值
            useThemeStore.getState().selectTheme("default");
            const { themeId: activeThemeId, themeName: activeThemeName } =
              useThemeStore.getState();
            const normalizedFrontmatter = `---\ntheme: ${activeThemeId}\nthemeName: ${activeThemeName}\n---\n`;
            const normalizedContent = normalizedFrontmatter + "\n" + content;
            setLastSavedContent(normalizedContent); // 使用规范内容，避免误触发自动保存
            setIsDirty(false); // 重置修改标记
          }
        } else {
          toast.error("无法读取文件");
        }

        // 保存最后打开的文件路径到 localStorage
        localStorage.setItem(LAST_FILE_KEY, file.path);
      } finally {
        // 延迟重置 isRestoring，等待状态稳定
        setTimeout(() => {
          setIsRestoring(false);
        }, 100);
      }
    },
    // zustand setters 都是稳定引用无需加入依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setMarkdown, electron, adapter, storageReady, refreshFiles],
  );

  // 5. 创建文件
  const createFile = useCallback(
    async (folderPath?: string) => {
      // 防止快速重复点击创建多个文件
      if (isCreating.current) return;
      isCreating.current = true;

      const initialContent =
        "---\ntheme: default\nthemeName: 默认主题\n---\n\n# 新文章\n\n";

      try {
        if (electron) {
          if (!workspacePath) return;
          // 如果指定了文件夹，构建完整路径
          const filename = `未命名文章-${Date.now()}.md`;
          const targetPath = joinPath(folderPath, filename);
          const res = await electron.fs.createFile({
            filename: targetPath,
            content: initialContent,
          });
          if (res.success && res.filePath) {
            await refreshFiles();
            const newFile: FileItem = {
              name: res.filename!,
              path: res.filePath!,
              createdAt: new Date(),
              updatedAt: new Date(),
              size: 0,
              themeName: "默认主题",
            };
            await openFile(newFile);
            toast.success("已创建新文章");
          }
        } else if (adapter && storageReady) {
          const filename = `未命名文章-${Date.now()}.md`;
          const targetPath = joinPath(folderPath, filename);
          await adapter.writeFile(targetPath, initialContent);
          await refreshFiles();
          const newFile: FileItem = {
            name: filename,
            path: targetPath,
            createdAt: new Date(),
            updatedAt: new Date(),
            size: initialContent.length,
            themeName: "默认主题",
            isDirectory: false,
            isMarkdown: true,
          };
          await openFile(newFile);
          toast.success("已创建新文章");
        }
      } catch {
        toast.error("创建失败");
      } finally {
        isCreating.current = false;
      }
    },
    [workspacePath, refreshFiles, openFile, electron, adapter, storageReady],
  );

  // 6. 保存文件
  const saveFile = useCallback(
    async (showToast = false) => {
      if (!currentFile) return;
      setSaving(true);

      const { markdown } = useEditorStore.getState();
      const { themeId: theme, themeName } = useThemeStore.getState();

      // 构建 Frontmatter
      const frontmatter = `---
theme: ${theme}
themeName: ${themeName}
---
`;
      const fullContent = frontmatter + "\n" + markdown;

      // 检查内容是否有变化 (使用全局状态)
      if (fullContent === useFileStore.getState().lastSavedContent) {
        setSaving(false);
        if (showToast) toast.success("内容无变化");
        return; // 无变化则跳过保存
      }

      let success = false;
      let errorMsg = "";

      if (electron) {
        const res = await electron.fs.saveFile({
          filePath: currentFile.path,
          content: fullContent,
        });
        if (res.success) success = true;
        else errorMsg = res.error || "Unknown error";
      } else if (adapter && storageReady) {
        try {
          await adapter.writeFile(currentFile.path, fullContent);
          success = true;
        } catch (e: unknown) {
          errorMsg = e instanceof Error ? e.message : String(e);
        }
      }

      setSaving(false);

      if (success) {
        setLastSavedContent(fullContent); // 更新全局已保存内容
        setLastSavedAt(new Date()); // 记录保存时间
        setIsDirty(false); // 重置全局脏状态
        updateFileEntry(currentFile.path, {
          updatedAt: new Date(),
          themeName,
        });
        suppressRefreshUntilRef.current = Date.now() + 800;
        if (showToast) toast.success("已保存");
      } else {
        toast.error("保存失败: " + errorMsg);
      }
    },
    // zustand setters 都是稳定引用无需加入依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentFile, electron, adapter, storageReady],
  );

  // 7. 重命名文件保持不变...
  const renameFile = useCallback(
    async (file: FileItem, newName: string) => {
      const safeName = newName.endsWith(".md") ? newName : `${newName}.md`;

      if (electron) {
        const res = await electron.fs.renameFile({
          oldPath: file.path,
          newName,
        });
        if (res.success) {
          toast.success("重命名成功");
          await refreshFiles();
          if (currentFile && currentFile.path === file.path) {
            setCurrentFile({
              ...currentFile,
              path: res.filePath!,
              name: safeName,
            });
          }
        } else {
          toast.error(res.error || "重命名失败");
        }
      } else if (adapter && storageReady) {
        try {
          const { dir, sep } = splitPath(file.path);
          const newPath = dir ? `${dir}${sep}${safeName}` : safeName;
          await adapter.renameFile(file.path, newPath);
          toast.success("重命名成功");
          await refreshFiles();
          if (currentFile && currentFile.path === file.path) {
            setCurrentFile({ ...currentFile, path: newPath, name: safeName });
          }
        } catch {
          toast.error("重命名失败");
        }
      }
    },
    // zustand setters 都是稳定引用无需加入依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [refreshFiles, currentFile, electron, adapter, storageReady],
  );

  // 8. 删除文件
  const deleteFile = useCallback(
    async (file: FileItem) => {
      let success = false;

      if (electron) {
        const res = await electron.fs.deleteFile(file.path);
        success = res.success;
      } else if (adapter && storageReady) {
        try {
          await adapter.deleteFile(file.path);
          success = true;
        } catch (error) {
          console.error(error);
        }
      }

      if (success) {
        toast.success("已删除");
        removeFileEntry(file.path);
        if (currentFile && currentFile.path === file.path) {
          setCurrentFile(null);
          setMarkdown(""); // 清空编辑器
          setIsDirty(false);
          setLastSavedContent("");
        }
        suppressRefreshUntilRef.current = Date.now() + 1200;
      } else {
        toast.error("删除失败");
      }
    },
    // zustand setters 都是稳定引用无需加入依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      currentFile,
      setMarkdown,
      electron,
      adapter,
      storageReady,
      removeFileEntry,
    ],
  );

  const readFileContent = useCallback(
    async (file: FileItem) => {
      if (!file) return null;
      if (electron) {
        const res = await electron.fs.readFile(file.path);
        return res.success && typeof res.content === "string"
          ? res.content
          : null;
      }
      if (adapter && storageReady) {
        try {
          return await adapter.readFile(file.path);
        } catch (error) {
          console.error("读取文件错误:", error);
        }
      }
      return null;
    },
    [electron, adapter, storageReady],
  );

  // --- 副作用 Effects ---

  // 初始化：加载保存的工作区（仅 Electron）
  useEffect(() => {
    if (electron) {
      const saved = localStorage.getItem(WORKSPACE_KEY);
      if (saved) {
        loadWorkspace(saved);
      }
    } else {
      // Web：存储类型变化时重置状态
      setCurrentFile(null);
      setMarkdown("");
      useThemeStore.getState().selectTheme("default");
      setIsDirty(false);
      setLastSavedContent("");

      if (storageReady && storageType === "filesystem") {
        // Web：存储就绪后刷新文件（仅限 filesystem 模式）
        setLoading(true);
        (async () => {
          try {
            await refreshFiles();
            // 自动打开上次打开的文件或第一个文件
            const lastPath = localStorage.getItem(LAST_FILE_KEY);
            const { files: currentFiles } = useFileStore.getState();
            const flatFiles = flattenFiles(currentFiles);
            if (flatFiles.length > 0) {
              const targetFile = lastPath
                ? flatFiles.find((f) => f.path === lastPath) || flatFiles[0]
                : flatFiles[0];
              if (targetFile) {
                await openFile(targetFile);
              }
            }
          } finally {
            setLoading(false);
          }
        })();
        // 设置工作区路径用于 UI 显示
        const folderName =
          storageType === "filesystem" &&
          (adapter as unknown as { directoryName?: string }).directoryName
            ? (adapter as unknown as { directoryName: string }).directoryName
            : storageType === "filesystem"
              ? "本地文件夹"
              : "浏览器存储";
        setWorkspacePath(folderName);
      } else if (storageReady && storageType === "indexeddb") {
        // IndexedDB 模式：设置工作区标识
        setWorkspacePath("浏览器存储");
      }
    }
    // 初始化 effect 仅在指定条件变化时触发， setters 都是稳定引用
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [electron, storageReady, storageType]);

  // 文件监听事件（Electron）
  useEffect(() => {
    if (!electron) return;
    const handler = electron.fs.onRefresh(() => {
      const now = Date.now();
      if (now < suppressRefreshUntilRef.current) {
        return;
      }
      scheduleRefresh();
    });
    return () => electron.fs.removeRefreshListener(handler);
  }, [scheduleRefresh, electron]);

  // 菜单事件（Electron）
  useEffect(() => {
    if (!electron) return;
    electron.fs.onMenuNewFile(() => createFile());
    electron.fs.onMenuSave(() => saveFile());
    electron.fs.onMenuSwitchWorkspace(() => selectWorkspace());

    return () => {
      // 清理
    };
  }, [createFile, saveFile, selectWorkspace, electron]);

  // 自动保存
  // 注意：所有使用 useFileSystem 的组件都会挂载此 effect，但由于依赖全局状态，逻辑是一致的
  // 不过最好只在 App 层级执行一次，防止多重 timer。
  // 但鉴于 logic 依赖 currentFile (全局) 和 markdown (全局)，多重执行也无大碍，只要 isDirty/lastSavedContent 同步即可
  useEffect(() => {
    if (!currentFile || !markdown) return;
    if (isRestoring) return; // 正在恢复中，跳过

    const { themeId: theme, themeName } = useThemeStore.getState();
    const frontmatter = `---
theme: ${theme}
themeName: ${themeName}
---
`;
    const fullContent = frontmatter + "\n" + markdown;

    if (fullContent !== lastSavedContent) {
      setIsDirty(true);
    }

    if (!isDirty) return;

    const timer = setTimeout(() => {
      // 再次检查全局状态
      const currentIsRestoring = useFileStore.getState().isRestoring;
      const currentIsDirty = useFileStore.getState().isDirty;

      if (currentIsDirty && !currentIsRestoring) {
        saveFile();
      }
    }, 3000);

    return () => clearTimeout(timer);
    // setIsDirty 是稳定引用无需加入依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    markdown,
    theme,
    themeName,
    currentFile,
    saveFile,
    isRestoring,
    isDirty,
    lastSavedContent,
  ]);

  // 移除了此处重复的 Cmd+S 监听器
  // 应由 App.tsx 或其他顶层组件统一处理

  const updateCurrentFilePathForFolder = useCallback(
    (oldPath: string, newPath: string) => {
      const activeFile = useFileStore.getState().currentFile;
      if (!activeFile) return;
      const updatedPath = replacePathPrefix(activeFile.path, oldPath, newPath);
      if (updatedPath && updatedPath !== activeFile.path) {
        setCurrentFile({ ...activeFile, path: updatedPath });
        localStorage.setItem(LAST_FILE_KEY, updatedPath);
      }
    },
    [setCurrentFile],
  );

  // 10. 创建文件夹
  const createFolder = useCallback(
    async (folderName: string, parentFolder?: string) => {
      // 构建完整路径
      const fullPath = joinPath(parentFolder, folderName);

      if (electron) {
        const res = await electron.fs.createFolder(fullPath);
        if (res.success) {
          toast.success("文件夹已创建");
          await refreshFiles();
          return res.path;
        } else {
          toast.error(res.error || "创建失败");
          return null;
        }
      } else if (adapter?.createFolder) {
        const res = await adapter.createFolder(fullPath);
        if (res.success) {
          toast.success("文件夹已创建");
          await refreshFiles();
          return res.path;
        } else {
          toast.error(res.error || "创建失败");
          return null;
        }
      } else {
        toast.error("当前存储模式不支持文件夹操作");
        return null;
      }
    },
    [electron, adapter, refreshFiles],
  );

  // 11. 移动文件到文件夹
  const moveToFolder = useCallback(
    async (file: FileItem, targetFolder: string) => {
      if (electron) {
        const res = await electron.fs.moveFile({
          filePath: file.path,
          targetFolder,
        });
        if (res.success) {
          toast.success("文件已移动");
          await refreshFiles();
          if (currentFile && currentFile.path === file.path && res.newPath) {
            setCurrentFile({ ...currentFile, path: res.newPath });
            localStorage.setItem(LAST_FILE_KEY, res.newPath);
          }
          return true;
        } else {
          toast.error(res.error || "移动失败");
          return false;
        }
      } else if (adapter?.moveFile) {
        const res = await adapter.moveFile(file.path, targetFolder);
        if (res.success) {
          toast.success("文件已移动");
          await refreshFiles();
          if (currentFile && currentFile.path === file.path && res.newPath) {
            setCurrentFile({ ...currentFile, path: res.newPath });
            localStorage.setItem(LAST_FILE_KEY, res.newPath);
          }
          return true;
        } else {
          toast.error(res.error || "移动失败");
          return false;
        }
      } else {
        toast.error("当前存储模式不支持文件夹操作");
        return false;
      }
    },
    [electron, adapter, refreshFiles, currentFile, setCurrentFile],
  );

  // 12. 重命名文件夹
  const renameFolder = useCallback(
    async (folder: { path: string }, newName: string) => {
      const safeName = newName.trim();
      const safeBaseName = safeName.split(/[/\\]/).pop() || "";
      if (!safeBaseName) {
        toast.error("文件夹名称不能为空");
        return { success: false as const };
      }

      const { dir, sep } = splitPath(folder.path);
      const targetPath = dir ? `${dir}${sep}${safeBaseName}` : safeBaseName;

      if (electron) {
        const res = await electron.fs.renameFolder({
          folderPath: folder.path,
          newName: safeBaseName,
        });
        if (res.success && res.newPath) {
          toast.success("文件夹已重命名");
          await refreshFiles();
          updateCurrentFilePathForFolder(folder.path, res.newPath);
          return { success: true as const, newPath: res.newPath };
        }
        toast.error(res.error || "重命名失败");
        return { success: false as const };
      }

      if (adapter?.renameFolder) {
        const res = await adapter.renameFolder(folder.path, targetPath);
        if (res.success && res.newPath) {
          toast.success("文件夹已重命名");
          await refreshFiles();
          updateCurrentFilePathForFolder(folder.path, res.newPath);
          return { success: true as const, newPath: res.newPath };
        }
        toast.error(res.error || "重命名失败");
        return { success: false as const };
      }

      toast.error("当前存储模式不支持文件夹操作");
      return { success: false as const };
    },
    [electron, adapter, refreshFiles, updateCurrentFilePathForFolder],
  );

  // 13. 移动文件夹
  const moveFolder = useCallback(
    async (folder: { path: string }, targetFolder: string) => {
      if (electron) {
        const res = await electron.fs.moveFolder({
          folderPath: folder.path,
          targetFolder,
        });
        if (res.success && res.newPath) {
          toast.success("文件夹已移动");
          await refreshFiles();
          updateCurrentFilePathForFolder(folder.path, res.newPath);
          return { success: true as const, newPath: res.newPath };
        }
        toast.error(res.error || "移动失败");
        return { success: false as const };
      }

      if (adapter?.moveFolder) {
        const res = await adapter.moveFolder(folder.path, targetFolder);
        if (res.success && res.newPath) {
          toast.success("文件夹已移动");
          await refreshFiles();
          updateCurrentFilePathForFolder(folder.path, res.newPath);
          return { success: true as const, newPath: res.newPath };
        }
        toast.error(res.error || "移动失败");
        return { success: false as const };
      }

      toast.error("当前存储模式不支持文件夹操作");
      return { success: false as const };
    },
    [electron, adapter, refreshFiles, updateCurrentFilePathForFolder],
  );

  // 14. 删除文件夹
  const deleteFolderFn = useCallback(
    async (folderPath: string, options?: { recursive?: boolean }) => {
      if (electron) {
        const res = await electron.fs.deleteFolder({
          folderPath,
          recursive: options?.recursive,
        });
        if (res.success) {
          toast.success("文件夹已删除");
          await refreshFiles();
          if (currentFile && isPathWithinFolder(currentFile.path, folderPath)) {
            setCurrentFile(null);
            setMarkdown("");
            setIsDirty(false);
            setLastSavedContent("");
          }
          return true;
        } else {
          toast.error(res.error || "删除失败");
          return false;
        }
      } else if (adapter?.deleteFolder) {
        const res = await adapter.deleteFolder(folderPath, options);
        if (res.success) {
          toast.success("文件夹已删除");
          await refreshFiles();
          if (currentFile && isPathWithinFolder(currentFile.path, folderPath)) {
            setCurrentFile(null);
            setMarkdown("");
            setIsDirty(false);
            setLastSavedContent("");
          }
          return true;
        } else {
          toast.error(res.error || "删除失败");
          return false;
        }
      } else {
        toast.error("当前存储模式不支持文件夹操作");
        return false;
      }
    },
    [
      electron,
      adapter,
      refreshFiles,
      currentFile,
      setMarkdown,
      setCurrentFile,
      setIsDirty,
      setLastSavedContent,
    ],
  );

  const inspectFolder = useCallback(
    async (folderPath: string) => {
      if (electron) {
        const res = await electron.fs.inspectFolder(folderPath);
        if (res.success && res.entries) return res.entries;
        return [];
      }
      if (adapter?.inspectFolder) {
        const res = await adapter.inspectFolder(folderPath);
        if (res.success && res.entries) return res.entries;
        return [];
      }
      return [];
    },
    [electron, adapter],
  );

  return {
    workspacePath,
    files,
    currentFile,
    isLoading,
    isSaving,
    selectWorkspace,
    openFile,
    createFile,
    saveFile,
    renameFile,
    deleteFile,
    readFileContent,
    // 文件夹操作
    createFolder,
    moveToFolder,
    renameFolder,
    moveFolder,
    deleteFolder: deleteFolderFn,
    inspectFolder,
    flattenFiles,
  };
}
