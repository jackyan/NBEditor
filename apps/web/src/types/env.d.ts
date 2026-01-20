/// <reference types="vite/client" />

declare const __APP_VERSION__: string;

interface IdleRequestOptions {
  timeout?: number;
}

interface IdleDeadline {
  didTimeout: boolean;
  timeRemaining: () => number;
}

interface Window {
  requestIdleCallback?: (
    callback: (deadline: IdleDeadline) => void,
    options?: IdleRequestOptions,
  ) => number;
  cancelIdleCallback?: (handle: number) => void;
}

interface ImportMetaEnv {
  readonly VITE_PREVIEW_WORKER?: string;
  readonly VITE_PUBLISH_IMAGE_WORKER?: string;
  readonly VITE_VIRTUALIZE_FILE_TREE?: string;
  readonly VITE_VIRTUALIZE_HISTORY?: string;
}
