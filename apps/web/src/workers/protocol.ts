export const WORKER_PROTOCOL_VERSION = 1;

export type PreviewParseRequest = {
  v: number;
  kind: "preview:parse";
  requestId: number;
  markdown: string;
  css: string;
  linkToFootnoteEnabled: boolean;
};

export type PreviewParseResponse = {
  v: number;
  kind: "preview:parsed";
  requestId: number;
  html?: string;
  error?: string;
};

export type PublishImageRequest = {
  v: number;
  kind: "publish:process-images";
  requestId: number;
  items: Array<{ id: string; src: string }>;
};

export type PublishImageResponse = {
  v: number;
  kind: "publish:processed-images";
  requestId: number;
  uploads: Array<{ id: string; filename: string; dataUrl: string }>;
  warnings: string[];
  error?: string;
};

export type WorkerRequest = PreviewParseRequest | PublishImageRequest;
export type WorkerResponse = PreviewParseResponse | PublishImageResponse;
