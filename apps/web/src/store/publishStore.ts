import { create } from "zustand";

interface PublishState {
  // 显示状态
  showPublishPanel: boolean;
  setShowPublishPanel: (show: boolean) => void;
  showConfigDialog: boolean;
  setShowConfigDialog: (show: boolean) => void;

  // 微信配置
  hasWeChatConfig: boolean;
  setHasWeChatConfig: (has: boolean) => void;

  // 作者信息（缓存）
  author: string;
  setAuthor: (author: string) => void;
  loadAuthorFromCache: () => void;

  // 草稿数据
  digest: string;
  contentSourceUrl: string;
  thumbMediaId: string;
  thumbUrl: string;
  setDigest: (digest: string) => void;
  setContentSourceUrl: (url: string) => void;
  setThumbMediaId: (id: string, url: string) => void;

  // 发布状态
  isPublishing: boolean;
  setIsPublishing: (publishing: boolean) => void;

  lastPublishInfo: {
    draftMediaId?: string;
    publishId?: string;
    msgDataId?: string;
    createdAt?: number;
  } | null;
  setLastPublishInfo: (
    info: {
      draftMediaId?: string;
      publishId?: string;
      msgDataId?: string;
    } | null,
  ) => void;

  lastPublishWarnings: string[];
  setLastPublishWarnings: (warnings: string[]) => void;

  // 重置
  reset: () => void;
}

export const usePublishStore = create<PublishState>((set) => ({
  showPublishPanel: false,
  setShowPublishPanel: (show) => set({ showPublishPanel: show }),
  showConfigDialog: false,
  setShowConfigDialog: (show) => set({ showConfigDialog: show }),

  hasWeChatConfig: false,
  setHasWeChatConfig: (has) => set({ hasWeChatConfig: has }),

  author: "",
  setAuthor: (author) => {
    set({ author });
    try {
      localStorage.setItem("wemd-wechat-author", author);
    } catch (e) {
      console.error("Failed to cache author:", e);
    }
  },
  loadAuthorFromCache: () => {
    try {
      const cached = localStorage.getItem("wemd-wechat-author");
      if (cached) {
        set({ author: cached });
      }
    } catch (e) {
      console.error("Failed to load cached author:", e);
    }
  },

  digest: "",
  contentSourceUrl: "",
  thumbMediaId: "",
  thumbUrl: "",
  setDigest: (digest) => set({ digest }),
  setContentSourceUrl: (url) => set({ contentSourceUrl: url }),
  setThumbMediaId: (id, url) => set({ thumbMediaId: id, thumbUrl: url }),

  isPublishing: false,
  setIsPublishing: (publishing) => set({ isPublishing: publishing }),

  lastPublishInfo: null,
  setLastPublishInfo: (info) =>
    set({
      lastPublishInfo: info ? { ...info, createdAt: Date.now() } : null,
    }),

  lastPublishWarnings: [],
  setLastPublishWarnings: (warnings) => set({ lastPublishWarnings: warnings }),

  reset: () =>
    set({
      digest: "",
      contentSourceUrl: "",
      thumbMediaId: "",
      thumbUrl: "",
      isPublishing: false,
      lastPublishInfo: null,
      lastPublishWarnings: [],
    }),
}));
