import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';

contextBridge.exposeInMainWorld('electron', {
    isElectron: true,
    platform: process.platform,

    fs: {
        selectWorkspace: () => ipcRenderer.invoke('workspace:select'),
        setWorkspace: (dir: string) => ipcRenderer.invoke('workspace:set', dir),
        listFiles: (dir?: string) => ipcRenderer.invoke('file:list', dir),
        readFile: (filePath: string) => ipcRenderer.invoke('file:read', filePath),
        createFile: (payload: { filename?: string; content?: string }) => ipcRenderer.invoke('file:create', payload),
        saveFile: (payload: { filePath: string; content: string }) => ipcRenderer.invoke('file:save', payload),
        renameFile: (payload: { oldPath: string; newName: string }) => ipcRenderer.invoke('file:rename', payload),
        deleteFile: (filePath: string) => ipcRenderer.invoke('file:delete', filePath),
        revealInFinder: (filePath: string) => ipcRenderer.invoke('file:reveal', filePath),

        // 文件夹管理
        createFolder: (folderName: string) => ipcRenderer.invoke('folder:create', folderName),
        moveFile: (payload: { filePath: string; targetFolder: string }) => ipcRenderer.invoke('folder:move', payload),
        inspectFolder: (folderPath: string) => ipcRenderer.invoke('folder:inspect', folderPath),
        deleteFolder: (payload: string | { folderPath: string; recursive?: boolean }) =>
            ipcRenderer.invoke('folder:delete', payload),
        renameFolder: (payload: { folderPath: string; newName: string }) => ipcRenderer.invoke('folder:rename', payload),
        moveFolder: (payload: { folderPath: string; targetFolder: string }) => ipcRenderer.invoke('folder:move-folder', payload),

        onRefresh: (callback: () => void) => {
            const handler = (_event: IpcRendererEvent) => callback();
            ipcRenderer.on('file:refresh', handler);
            return handler;
        },
        removeRefreshListener: (handler: (event: IpcRendererEvent, ...args: any[]) => void) => {
            ipcRenderer.removeListener('file:refresh', handler);
        },

        onMenuNewFile: (callback: () => void) => {
            const handler = (_event: IpcRendererEvent) => callback();
            ipcRenderer.on('menu:new-file', handler);
            return handler;
        },
        onMenuSave: (callback: () => void) => {
            const handler = (_event: IpcRendererEvent) => callback();
            ipcRenderer.on('menu:save', handler);
            return handler;
        },
        onMenuSwitchWorkspace: (callback: () => void) => {
            const handler = (_event: IpcRendererEvent) => callback();
            ipcRenderer.on('menu:switch-workspace', handler);
            return handler;
        },

        removeAllListeners: () => {
            ipcRenderer.removeAllListeners('file:refresh');
            ipcRenderer.removeAllListeners('menu:new-file');
            ipcRenderer.removeAllListeners('menu:save');
            ipcRenderer.removeAllListeners('menu:switch-workspace');
        }
    },

    // 微信公众号相关
    wechat: {
        hasConfig: () => ipcRenderer.invoke('wechat:hasConfig'),
        saveConfig: (config: { appId: string; appSecret: string }) =>
            ipcRenderer.invoke('wechat:saveConfig', config),
        getConfig: () => ipcRenderer.invoke('wechat:getConfig'),
        deleteConfig: () => ipcRenderer.invoke('wechat:deleteConfig'),
        verifyConfig: () => ipcRenderer.invoke('wechat:verifyConfig'),
        uploadCover: (buffer: Buffer, filename: string) =>
            ipcRenderer.invoke('wechat:uploadCover', buffer, filename),
        uploadArticleImages: (images: Array<{ id: string; filename: string; dataUrl: string }>) =>
            ipcRenderer.invoke('wechat:uploadArticleImages', images),
        fetchImageAsDataUrl: (url: string) =>
            ipcRenderer.invoke('wechat:fetchImageAsDataUrl', url),
        createDraft: (data: {
            title: string;
            author: string;
            digest: string;
            content: string;
            contentSourceUrl?: string;
            thumbMediaId: string;
        }) => ipcRenderer.invoke('wechat:createDraft', data),
        getDraft: (mediaId: string) => ipcRenderer.invoke('wechat:getDraft', mediaId),
        updateDraft: (data: { mediaId: string; index: number; article: any }) =>
            ipcRenderer.invoke('wechat:updateDraft', data),
        deleteDraft: (mediaId: string) => ipcRenderer.invoke('wechat:deleteDraft', mediaId),
        publishDraft: (mediaId: string) =>
            ipcRenderer.invoke('wechat:publishDraft', mediaId),
        getPublishStatus: (publishId: string) =>
            ipcRenderer.invoke('wechat:getPublishStatus', publishId),
        getPublishedList: (offset?: number, count?: number) =>
            ipcRenderer.invoke('wechat:getPublishedList', offset, count),
        deletePublished: (data: { articleId: string; index?: number }) =>
            ipcRenderer.invoke('wechat:deletePublished', data),
        getDraftList: (offset?: number, count?: number) =>
            ipcRenderer.invoke('wechat:getDraftList', offset, count),
        // 群发消息给所有关注者
        massSend: (data: {
            title: string;
            author: string;
            digest: string;
            content: string;
            contentSourceUrl?: string;
            thumbMediaId: string;
        }) => ipcRenderer.invoke('wechat:massSend', data),
    },

    // 窗口控制 (用于 Windows 自定义标题栏)
    window: {
        minimize: () => ipcRenderer.invoke('window:minimize'),
        maximize: () => ipcRenderer.invoke('window:maximize'),
        close: () => ipcRenderer.invoke('window:close'),
        isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    },

    // 更新相关
    update: {


        onUpdateAvailable: (callback: (data: {
            latestVersion: string;
            currentVersion: string;
            releaseUrl: string;
            releaseNotes: string;
            force: boolean;
        }) => void) => {
            const handler = (_event: IpcRendererEvent, data: any) => callback(data);
            ipcRenderer.on('update:available', handler);
            return handler;
        },
        onUpToDate: (callback: (data: { currentVersion: string }) => void) => {
            const handler = (_event: IpcRendererEvent, data: any) => callback(data);
            ipcRenderer.on('update:upToDate', handler);
            return handler;
        },
        onUpdateError: (callback: () => void) => {
            const handler = (_event: IpcRendererEvent) => callback();
            ipcRenderer.on('update:error', handler);
            return handler;
        },
        removeUpdateListener: (handler: any) => {
            ipcRenderer.removeListener('update:available', handler);
            ipcRenderer.removeListener('update:upToDate', handler);
            ipcRenderer.removeListener('update:error', handler);
        },
        openReleases: () => ipcRenderer.invoke('update:openReleases'),
    },

    shell: {
        openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
    }
});
