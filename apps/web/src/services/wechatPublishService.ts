import mermaid from "mermaid";
import { createMarkdownParser, processHtml } from "@wemd/core";
import katexCss from "katex/dist/katex.min.css?raw";
import { loadMathJax, typesetElement } from "../utils/mathJaxLoader";
import { hasMathFormula } from "../utils/katexRenderer";
import { convertLinksToFootnotes } from "../utils/linkFootnote";
import { getLinkToFootnoteEnabled } from "../components/Editor/ToolbarState";
import { useThemeStore } from "../store/themeStore";
import {
  getMermaidConfig,
  getThemedMermaidDiagram,
} from "../utils/mermaidConfig";
import { perfFlags } from "../config/perfFlags";
import {
  WORKER_PROTOCOL_VERSION,
  type PublishImageRequest,
  type WorkerResponse,
} from "../workers/protocol";

export interface PublishImageUpload {
  id: string;
  filename: string;
  dataUrl: string;
}

export interface PublishHtmlResult {
  html: string;
  images: PublishImageUpload[];
  warnings: string[];
}

const IMAGE_FETCH_CONCURRENCY = 4;

type ImageSourceItem = { id: string; src: string };

type PublishWorkerResult = {
  uploads: PublishImageUpload[];
  warnings: string[];
};

type PublishWorkerState = {
  worker: Worker | null;
  status: "idle" | "ready" | "error";
};

const publishWorkerState: PublishWorkerState = {
  worker: null,
  status: "idle",
};

const publishWorkerRequests = new Map<
  number,
  {
    resolve: (result: PublishWorkerResult) => void;
    reject: (error: Error) => void;
  }
>();

let publishWorkerRequestId = 0;

const buildCopyCss = (themeCss: string) => {
  if (!themeCss) return katexCss;
  return `${themeCss}\n${katexCss}`;
};

const convertCheckboxesToEmoji = (html: string): string => {
  let result = html.replace(/<input[^>]*checked[^>]*>/gi, "✅&nbsp;");
  result = result.replace(
    /<input[^>]*type=["']checkbox["'][^>]*>/gi,
    "⬜&nbsp;",
  );
  return result;
};

let mermaidInitialized = false;

const ensureMermaidInitialized = () => {
  if (mermaidInitialized) return;
  try {
    mermaid.initialize({ startOnLoad: false });
    mermaidInitialized = true;
  } catch (e) {
    console.error("Mermaid initialization failed in publish service:", e);
  }
};

const getThemeInfo = () => {
  const state = useThemeStore.getState();
  const themeId = state.themeId;
  const currentTheme =
    state.customThemes.find((t) => t.id === themeId) ||
    state.getAllThemes().find((t) => t.id === themeId);
  return currentTheme?.designerVariables;
};

const getSvgDimensions = (svgElement: SVGElement) => {
  const parseSize = (value: string | null): number | null => {
    if (!value) return null;
    const trimmed = value.trim();
    if (trimmed.endsWith("%")) return null;
    const parsed = Number.parseFloat(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  };

  const width = parseSize(svgElement.getAttribute("width"));
  const height = parseSize(svgElement.getAttribute("height"));

  if (width && height) {
    return { width, height };
  }

  const viewBox = svgElement.getAttribute("viewBox");
  if (viewBox) {
    const parts = viewBox
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite)) {
      return { width: parts[2], height: parts[3] };
    }
  }

  return { width: 400, height: 300 };
};

const svgMarkupToPng = async (svgMarkup: string): Promise<string> => {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgMarkup, "image/svg+xml");
  const svgElement = doc.documentElement as unknown as SVGElement;
  const { width, height } = getSvgDimensions(svgElement);

  svgElement.setAttribute("width", String(width));
  svgElement.setAttribute("height", String(height));
  if (!svgElement.getAttribute("xmlns")) {
    svgElement.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  }

  const svgData = new XMLSerializer().serializeToString(svgElement);
  const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgData)}`;

  const img = new Image();
  img.src = svgDataUrl;

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = (e) => reject(e);
  });

  const scale = 3;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0);

  return canvas.toDataURL("image/png");
};

const renderMermaidBlocks = async (container: HTMLElement): Promise<void> => {
  const mermaidBlocks = Array.from(container.querySelectorAll("pre.mermaid"));
  if (mermaidBlocks.length === 0) return;

  ensureMermaidInitialized();
  const designerVariables = getThemeInfo();
  const mermaidTheme = (designerVariables?.mermaidTheme as string) || "base";
  const renderIdBase = `wemd-mermaid-${Date.now()}`;

  const initConfig = getMermaidConfig(designerVariables);

  for (const [index, block] of mermaidBlocks.entries()) {
    const diagram = block.textContent ?? "";
    if (!diagram.trim()) continue;

    try {
      const themedDiagram = getThemedMermaidDiagram(diagram, initConfig);
      const { svg } = await mermaid.render(
        `${renderIdBase}-${index}`,
        themedDiagram,
      );
      const pngDataUrl = await svgMarkupToPng(svg);
      const figure = document.createElement("div");
      figure.style.margin = "1em 0";
      figure.style.textAlign = "center";

      const img = document.createElement("img");
      img.src = pngDataUrl;
      img.style.width = "100%";
      img.style.display = "block";
      img.style.margin = "0 auto";
      img.style.maxWidth = "100%";
      img.style.height = "auto";

      figure.appendChild(img);
      block.parentNode?.replaceChild(figure, block);
    } catch (error) {
      console.error("[WeMD] Mermaid render failed:", error);
    }
  }
};

const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = (e) => reject(e);
    reader.readAsDataURL(blob);
  });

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

const isPublishWorkerEnabled =
  perfFlags.publishImageWorker && typeof Worker !== "undefined";

const resetPublishWorker = (error?: Error) => {
  if (publishWorkerState.worker) {
    publishWorkerState.worker.terminate();
  }
  publishWorkerState.worker = null;
  publishWorkerState.status = "error";
  if (error) {
    publishWorkerRequests.forEach(({ reject }) => reject(error));
  } else {
    publishWorkerRequests.forEach(({ reject }) =>
      reject(new Error("Publish worker unavailable")),
    );
  }
  publishWorkerRequests.clear();
};

const ensurePublishWorker = () => {
  if (!isPublishWorkerEnabled) return null;
  if (publishWorkerState.status === "error") return null;
  if (publishWorkerState.worker) return publishWorkerState.worker;

  const worker = new Worker(
    new URL("../workers/publishImage.worker.ts", import.meta.url),
    { type: "module" },
  );
  publishWorkerState.worker = worker;
  publishWorkerState.status = "ready";

  worker.addEventListener("message", (event: MessageEvent<WorkerResponse>) => {
    const message = event.data;
    if (!message || message.v !== WORKER_PROTOCOL_VERSION) return;
    if (message.kind !== "publish:processed-images") return;

    const pending = publishWorkerRequests.get(message.requestId);
    if (!pending) return;
    publishWorkerRequests.delete(message.requestId);

    if (message.error) {
      pending.reject(new Error(message.error));
      return;
    }

    pending.resolve({
      uploads: message.uploads,
      warnings: message.warnings,
    });
  });

  worker.addEventListener("error", (event) => {
    const message =
      event instanceof ErrorEvent
        ? event.message
        : "Publish worker failed to start";
    resetPublishWorker(new Error(message));
  });

  return worker;
};

const processImagesWithWorker = async (
  items: ImageSourceItem[],
): Promise<PublishWorkerResult | null> => {
  const worker = ensurePublishWorker();
  if (!worker) return null;

  const requestId = ++publishWorkerRequestId;
  const payload: PublishImageRequest = {
    v: WORKER_PROTOCOL_VERSION,
    kind: "publish:process-images",
    requestId,
    items,
  };

  return new Promise<PublishWorkerResult>((resolve, reject) => {
    publishWorkerRequests.set(requestId, { resolve, reject });
    worker.postMessage(payload);
  }).catch((error) => {
    resetPublishWorker(
      error instanceof Error ? error : new Error(String(error)),
    );
    return null;
  });
};

const processImagesInMainThread = async (
  items: ImageSourceItem[],
): Promise<PublishWorkerResult> => {
  const results = await mapWithConcurrency(
    items,
    IMAGE_FETCH_CONCURRENCY,
    async (item, index) => {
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

  const uploads: PublishImageUpload[] = [];
  const warnings: string[] = [];

  results.forEach((result) => {
    if (result.upload) uploads.push(result.upload);
    if (result.warning) warnings.push(result.warning);
  });

  return { uploads, warnings };
};

const collectImagesForUpload = async (
  container: HTMLElement,
): Promise<{ uploads: PublishImageUpload[]; warnings: string[] }> => {
  const images = Array.from(container.querySelectorAll("img"));
  const warnings: string[] = [];
  const items: ImageSourceItem[] = images
    .map((img, index) => {
      const src = img.getAttribute("src")?.trim() ?? "";
      const id = `img-${Date.now()}-${index}`;
      if (src) {
        img.setAttribute("data-wemd-upload-id", id);
      } else {
        warnings.push("图片地址为空，已跳过");
      }
      return { id, src };
    })
    .filter((item) => item.src);

  const workerResult = await processImagesWithWorker(items);
  const result = workerResult ?? (await processImagesInMainThread(items));

  return {
    uploads: result.uploads,
    warnings: warnings.concat(result.warnings),
  };
};

export function applyImageUploadResults(
  html: string,
  uploads: Array<{ id: string; url: string }>,
): string {
  const doc = document.implementation.createHTMLDocument("wemd");
  doc.body.innerHTML = html;
  const byId = new Map(uploads.map((item) => [item.id, item.url]));
  const images = Array.from(
    doc.body.querySelectorAll<HTMLImageElement>("img[data-wemd-upload-id]"),
  );

  for (const img of images) {
    const id = img.getAttribute("data-wemd-upload-id");
    if (!id) continue;
    const url = byId.get(id);
    if (!url) continue;
    img.setAttribute("src", url);
    img.removeAttribute("data-wemd-upload-id");
  }

  return doc.body.innerHTML;
}

export async function buildPublishHtml(
  markdown: string,
): Promise<PublishHtmlResult> {
  const container = document.createElement("div");
  container.style.position = "absolute";
  container.style.top = "-9999px";
  container.style.left = "-9999px";
  document.body.appendChild(container);

  try {
    if (hasMathFormula(markdown)) {
      await loadMathJax();
    }

    const themeStore = useThemeStore.getState();
    const css = themeStore.getThemeCSS(themeStore.themeId);
    const parser = createMarkdownParser();
    const rawHtml = parser.render(markdown);
    const themedCss = buildCopyCss(css);
    const sourceHtml = getLinkToFootnoteEnabled()
      ? convertLinksToFootnotes(rawHtml)
      : rawHtml;
    const styledHtml = processHtml(sourceHtml, themedCss, true, true);
    const finalHtml = convertCheckboxesToEmoji(styledHtml);

    container.innerHTML = finalHtml;

    await renderMermaidBlocks(container);
    if (hasMathFormula(markdown)) {
      await typesetElement(container);
    }

    const { uploads, warnings } = await collectImagesForUpload(container);

    return { html: container.innerHTML, images: uploads, warnings };
  } finally {
    document.body.removeChild(container);
  }
}
