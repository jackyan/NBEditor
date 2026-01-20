import {
  WORKER_PROTOCOL_VERSION,
  type PublishImageRequest,
  type PublishImageResponse,
  type WorkerRequest,
} from "./protocol";

const IMAGE_FETCH_CONCURRENCY = 4;

const mapWithConcurrency = async <T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> => {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const run = async () => {
    while (cursor < items.length) {
      const currentIndex = cursor++;
      results[currentIndex] = await worker(items[currentIndex], currentIndex);
    }
  };
  const runners = Array.from({ length: Math.min(limit, items.length) }, run);
  await Promise.all(runners);
  return results;
};

const blobToDataUrl = async (blob: Blob): Promise<string> => {
  const arrayBuffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  const mime = blob.type || "application/octet-stream";
  return `data:${mime};base64,${base64}`;
};

const getExtensionFromMime = (mime: string): string => {
  const map: Record<string, string> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/gif": "gif",
    "image/webp": "webp",
    "image/svg+xml": "svg",
  };
  return map[mime] || "png";
};

const guessFilename = (src: string, fallbackIndex: number, mime?: string) => {
  try {
    const url = new URL(src);
    const pathname = url.pathname;
    const name = pathname.split("/").pop();
    if (name && name.includes(".")) return name;
  } catch {
    // ignore URL parse failures
  }
  const ext = mime ? getExtensionFromMime(mime) : "png";
  return `wemd-image-${fallbackIndex}.${ext}`;
};

const handleProcessImages = async (
  message: PublishImageRequest,
): Promise<PublishImageResponse> => {
  try {
    type WorkerResult = {
      upload?: PublishImageResponse["uploads"][0];
      warning?: string;
    };

    const results = await mapWithConcurrency(
      message.items,
      IMAGE_FETCH_CONCURRENCY,
      async (item, index): Promise<WorkerResult> => {
        const src = item.src?.trim();
        if (!src) {
          return { warning: "图片地址为空，已跳过" };
        }
        try {
          let dataUrl = src;
          let mime: string | undefined;
          if (!src.startsWith("data:")) {
            const response = await fetch(src);
            if (!response.ok) {
              throw new Error(`Failed to fetch image: ${response.status}`);
            }
            const blob = await response.blob();
            mime = blob.type;
            dataUrl = await blobToDataUrl(blob);
          } else {
            const match = src.match(/^data:(.*?);/);
            mime = match?.[1];
          }
          const filename = guessFilename(src, index, mime);
          return { upload: { id: item.id, filename, dataUrl } };
        } catch (error) {
          return {
            warning: `图片处理失败：${src} (${error instanceof Error ? error.message : String(error)})`,
          };
        }
      },
    );

    const uploads: PublishImageResponse["uploads"] = [];
    const warnings: string[] = [];
    results.forEach((result) => {
      if (result.upload) uploads.push(result.upload);
      if (result.warning) warnings.push(result.warning);
    });

    return {
      v: WORKER_PROTOCOL_VERSION,
      kind: "publish:processed-images",
      requestId: message.requestId,
      uploads,
      warnings,
    };
  } catch (error) {
    return {
      v: WORKER_PROTOCOL_VERSION,
      kind: "publish:processed-images",
      requestId: message.requestId,
      uploads: [],
      warnings: [],
      error: error instanceof Error ? error.message : String(error),
    };
  }
};

self.addEventListener("message", (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  if (!message || message.v !== WORKER_PROTOCOL_VERSION) return;
  if (message.kind !== "publish:process-images") return;

  void handleProcessImages(message).then((response) => {
    self.postMessage(response);
  });
});
