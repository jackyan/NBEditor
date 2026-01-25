interface ElectronAPI {
  isElectron: boolean;
  platform: string;
  fs: {
    selectWorkspace: () => Promise<{
      success: boolean;
      path?: string;
      canceled?: boolean;
    }>;
    setWorkspace: (
      dir: string,
    ) => Promise<{ success: boolean; path?: string; error?: string }>;
    listFiles: (
      dir?: string,
    ) => Promise<{ success: boolean; files?: unknown[]; error?: string }>;
    readFile: (
      filePath: string,
    ) => Promise<{ success: boolean; content?: string; error?: string }>;
    createFile: (payload: { filename?: string; content?: string }) => Promise<{
      success: boolean;
      filePath?: string;
      filename?: string;
      error?: string;
    }>;
    saveFile: (payload: {
      filePath: string;
      content: string;
    }) => Promise<{ success: boolean; error?: string }>;
    renameFile: (payload: {
      oldPath: string;
      newName: string;
    }) => Promise<{ success: boolean; filePath?: string; error?: string }>;
    deleteFile: (
      filePath: string,
    ) => Promise<{ success: boolean; error?: string }>;
    revealInFinder: (filePath: string) => Promise<void>;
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
    onRefresh: (callback: () => void) => unknown;
    removeRefreshListener: (handler: unknown) => void;
    onMenuNewFile: (callback: () => void) => unknown;
    onMenuSave: (callback: () => void) => unknown;
    onMenuSwitchWorkspace: (callback: () => void) => unknown;
    removeAllListeners: () => void;
  };
  window?: {
    minimize: () => Promise<void>;
    maximize: () => Promise<void>;
    close: () => Promise<void>;
    isMaximized: () => Promise<boolean>;
  };
  wechat?: {
    hasConfig: () => Promise<boolean>;
    saveConfig: (config: {
      appId: string;
      appSecret: string;
    }) => Promise<{ success: boolean }>;
    getConfig: () => Promise<{
      success: boolean;
      data?: { appId: string; appSecret: string };
    }>;
    deleteConfig: () => Promise<{ success: boolean }>;
    verifyConfig: () => Promise<{
      success: boolean;
      message?: string;
      code?: number;
    }>;
    uploadCover: (
      buffer: Buffer,
      filename: string,
    ) => Promise<{
      success: boolean;
      data?: { mediaId: string; url: string };
      message?: string;
      code?: number;
    }>;
    uploadArticleImages: (
      images: Array<{ id: string; filename: string; dataUrl: string }>,
    ) => Promise<{
      success: boolean;
      data?: { items: Array<{ id: string; url: string }> };
      message?: string;
      code?: number;
    }>;
    fetchImageAsDataUrl: (url: string) => Promise<{
      success: boolean;
      data?: { dataUrl?: string };
      message?: string;
    }>;
    createDraft: (data: {
      title: string;
      author: string;
      digest: string;
      content: string;
      contentSourceUrl?: string;
      thumbMediaId: string;
    }) => Promise<{
      success: boolean;
      data?: { mediaId: string };
      message?: string;
      code?: number;
    }>;
    getDraft: (mediaId: string) => Promise<{
      success: boolean;
      data?: { items: unknown[] };
      message?: string;
      code?: number;
    }>;
    updateDraft: (data: {
      mediaId: string;
      index: number;
      article: unknown;
    }) => Promise<{
      success: boolean;
      message?: string;
      code?: number;
    }>;
    deleteDraft: (mediaId: string) => Promise<{
      success: boolean;
      message?: string;
      code?: number;
    }>;
    publishDraft: (mediaId: string) => Promise<{
      success: boolean;
      data?: { publishId: string; msgDataId: string };
      message?: string;
      code?: number;
    }>;
    getPublishStatus: (publishId: string) => Promise<{
      success: boolean;
      data?: {
        publishStatus: number;
        articleId?: string;
        articleDetail?: unknown;
      };
      message?: string;
      code?: number;
    }>;
    getDraftList: (
      offset?: number,
      count?: number,
    ) => Promise<{
      success: boolean;
      data?: {
        totalCount: number;
        itemCount: number;
        items: unknown[];
      };
      message?: string;
      code?: number;
    }>;
    getPublishedList: (
      offset?: number,
      count?: number,
    ) => Promise<{
      success: boolean;
      data?: {
        totalCount: number;
        itemCount: number;
        items: unknown[];
      };
      message?: string;
      code?: number;
    }>;
    deletePublished: (data: { articleId: string; index?: number }) => Promise<{
      success: boolean;
      message?: string;
      code?: number;
    }>;
    // 群发消息给所有关注者
    massSend: (data: {
      title: string;
      author: string;
      digest: string;
      content: string;
      contentSourceUrl?: string;
      thumbMediaId: string;
    }) => Promise<{
      success: boolean;
      data?: { msgId: number; msgDataId?: number };
      message?: string;
      code?: number;
    }>;
  };
  update?: {
    openReleases: () => Promise<void>;
    onUpdateAvailable: (
      callback: (data: {
        latestVersion: string;
        currentVersion: string;
        releaseUrl: string;
        releaseNotes: string;
        force: boolean;
      }) => void,
    ) => unknown;
    onUpToDate: (
      callback: (data: { currentVersion: string }) => void,
    ) => unknown;
    onUpdateError: (callback: () => void) => unknown;
    removeUpdateListener: (handler: unknown) => void;
  };
  shell?: {
    openExternal: (url: string) => Promise<void>;
  };
}

declare global {
  interface Window {
    electron?: ElectronAPI;
  }
}

export {};
