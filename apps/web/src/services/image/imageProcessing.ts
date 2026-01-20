import type { ImageHostConfig } from "./ImageUploader";

export const MAX_WECHAT_IMAGE_BYTES = 1 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/gif",
]);

export const formatBytes = (bytes: number) => {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / 1024 / 1024).toFixed(2)}MB`;
  }
  return `${(bytes / 1024).toFixed(1)}KB`;
};

export const getImageHostConfig = (): ImageHostConfig => {
  const configStr = localStorage.getItem("imageHostConfig");
  if (configStr) {
    try {
      return JSON.parse(configStr) as ImageHostConfig;
    } catch {
      return { type: "official" };
    }
  }
  return { type: "official" };
};

const loadImage = (file: File) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });

const canvasToBlob = (
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
) =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("图片压缩失败"));
          return;
        }
        resolve(blob);
      },
      type,
      quality,
    );
  });

const compressRasterImage = async (
  file: File,
  maxBytes: number,
): Promise<{ file: File; note?: string }> => {
  const img = await loadImage(file);
  let width = img.width;
  let height = img.height;
  let quality = 0.92;
  let mimeType = file.type === "image/jpg" ? "image/jpeg" : file.type;
  let usedFallback = false;

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("无法创建画布上下文");
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const blob = await canvasToBlob(canvas, mimeType, quality);
    if (blob.size <= maxBytes) {
      const filename = file.name.replace(/\.[^/.]+$/, "");
      const ext = mimeType === "image/png" ? "png" : "jpg";
      return {
        file: new File([blob], `${filename}.${ext}`, { type: mimeType }),
        note: usedFallback ? "已压缩（转为 JPEG）" : "已压缩",
      };
    }

    if (mimeType === "image/png" && attempt >= 2 && !usedFallback) {
      mimeType = "image/jpeg";
      quality = 0.9;
      usedFallback = true;
      continue;
    }

    if (quality > 0.65) {
      quality -= 0.08;
    } else {
      width *= 0.85;
      height *= 0.85;
      quality = 0.85;
    }
  }

  const fallback = new File([file], file.name, { type: file.type });
  return { file: fallback, note: "压缩后仍超过限制" };
};

let ffmpegInstance: import("@ffmpeg/ffmpeg").FFmpeg | null = null;
let ffmpegLoading: Promise<void> | null = null;

const toBlobURL = async (url: string, mimeType: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("GIF 转码组件加载失败，请检查网络后重试");
  }
  const data = await response.arrayBuffer();
  return URL.createObjectURL(new Blob([data], { type: mimeType }));
};

const ensureFfmpegLoaded = async () => {
  const { FFmpeg } = await import("@ffmpeg/ffmpeg");
  if (!ffmpegInstance) {
    ffmpegInstance = new FFmpeg();
  }

  if (!ffmpegLoading) {
    ffmpegLoading = (async () => {
      const coreVersion = "0.12.6";
      const baseURL = `https://unpkg.com/@ffmpeg/core@${coreVersion}/dist/esm`;
      await ffmpegInstance!.load({
        coreURL: await toBlobURL(
          `${baseURL}/ffmpeg-core.js`,
          "text/javascript",
        ),
        wasmURL: await toBlobURL(
          `${baseURL}/ffmpeg-core.wasm`,
          "application/wasm",
        ),
      });
    })().finally(() => {
      ffmpegLoading = null;
    });
  }

  await ffmpegLoading;
  return ffmpegInstance;
};

const loadGifToMp4 = async (file: File): Promise<File> => {
  const ffmpeg = await ensureFfmpegLoaded();
  await ffmpeg.writeFile("input.gif", new Uint8Array(await file.arrayBuffer()));
  await ffmpeg.exec([
    "-i",
    "input.gif",
    "-movflags",
    "faststart",
    "-pix_fmt",
    "yuv420p",
    "output.mp4",
  ]);
  const data = await ffmpeg.readFile("output.mp4");
  const blob = new Blob([data], { type: "video/mp4" });
  const filename = file.name.replace(/\.gif$/i, "");
  return new File([blob], `${filename}.mp4`, { type: "video/mp4" });
};

export const prepareImageForUpload = async (
  file: File,
  config: ImageHostConfig,
  maxBytes = MAX_WECHAT_IMAGE_BYTES,
) => {
  if (!file.type.startsWith("image/")) {
    throw new Error("请选择图片文件");
  }
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error(
      `仅支持 JPG/PNG/GIF 格式 (当前: ${file.type || "unknown"})`,
    );
  }

  if (file.size <= maxBytes) {
    return {
      file,
      note: "",
      insertAsVideo: false,
    };
  }

  if (file.type === "image/gif") {
    if (config.type === "wechat") {
      throw new Error(
        "GIF 超过 1MB，公众号图床不支持转码上传，请切换图床或使用静态图",
      );
    }
    const mp4File = await loadGifToMp4(file);
    return {
      file: mp4File,
      note: "GIF 已转为 MP4",
      insertAsVideo: true,
    };
  }

  const { file: compressedFile, note } = await compressRasterImage(
    file,
    maxBytes,
  );
  if (compressedFile.size > maxBytes) {
    const sizeInfo = formatBytes(compressedFile.size);
    throw new Error(`压缩后仍超过限制 (${sizeInfo})`);
  }
  return {
    file: compressedFile,
    note: note || "已压缩",
    insertAsVideo: false,
  };
};
