import katexCss from "katex/dist/katex.min.css?raw";
import { createMarkdownParser, processHtml } from "@wemd/core";
import { useThemeStore } from "../store/themeStore";
import { useUITheme } from "../hooks/useUITheme";
import { convertLinksToFootnotes } from "../utils/linkFootnote";
import { getLinkToFootnoteEnabled } from "../components/Editor/ToolbarState";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

const parser = createMarkdownParser();

export const extractThemeIdFromMarkdown = (markdown: string) => {
  const match = markdown.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return "default";
  const frontmatterRaw = match[1];
  const themeMatch = frontmatterRaw.match(/theme:\s*(.+)/);
  return themeMatch ? themeMatch[1].trim() : "default";
};

const stripFrontmatter = (markdown: string) => {
  const match = markdown.match(/^---\n[\s\S]*?\n---/);
  if (!match) return markdown;
  return markdown.slice(match[0].length).trimStart();
};

export const buildExportHtml = (
  markdown: string,
  themeId: string,
  isDark: boolean,
) => {
  const themeStore = useThemeStore.getState();
  const themeCss = themeStore.getThemeCSS(themeId, isDark);
  const css = `${themeCss}\n${katexCss}`;
  const rawHtml = parser.render(stripFrontmatter(markdown));
  const sourceHtml = getLinkToFootnoteEnabled()
    ? convertLinksToFootnotes(rawHtml)
    : rawHtml;
  const styledHtml = processHtml(sourceHtml, css, false);

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>WeMD Export</title>
  <style>${css}</style>
</head>
<body>${styledHtml}</body>
</html>`;
};

export const downloadHtmlFile = (filename: string, html: string) => {
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 300);
};

const blobToDataUrl = async (blob: Blob) => {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("读取图片数据失败"));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
};

const waitForImages = async (doc: Document) => {
  const images = Array.from(doc.images);
  if (images.length === 0) return;
  await Promise.all(
    images.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve();
            return;
          }
          img.onload = () => resolve();
          img.onerror = () => resolve();
        }),
    ),
  );
};

const inlineRemoteImages = async (doc: Document) => {
  const images = Array.from(doc.images);
  if (images.length === 0) return;

  let cursor = 0;
  const concurrency = 4;

  const workers = Array.from({ length: concurrency }, async () => {
    while (cursor < images.length) {
      const index = cursor;
      cursor += 1;
      const img = images[index];
      if (!img) continue;

      img.referrerPolicy = "no-referrer";
      img.crossOrigin = "anonymous";

      const src = img.getAttribute("src") || "";
      if (!src || src.startsWith("data:") || src.startsWith("blob:")) continue;

      try {
        const response = await fetch(src, {
          mode: "cors",
          credentials: "omit",
          referrerPolicy: "no-referrer",
        });
        if (!response.ok) continue;
        const blob = await response.blob();
        const dataUrl = await blobToDataUrl(blob);
        img.src = dataUrl;
      } catch {
        // ignore: 部分图床可能不允许跨域读取，PDF 中会缺失这些图片
      }
    }
  });

  await Promise.all(workers);
  await waitForImages(doc);
};

export const downloadPdfFile = async (filename: string, html: string) => {
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.left = "-10000px";
  iframe.style.top = "0";
  iframe.style.width = "794px"; // A4 @ 96dpi 近似宽度
  iframe.style.height = "1123px";
  iframe.style.border = "0";
  iframe.style.visibility = "hidden";
  iframe.setAttribute("aria-hidden", "true");
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument;
    if (!doc) throw new Error("创建导出容器失败");

    doc.open();
    doc.write(html);
    doc.close();

    await new Promise<void>((resolve) => {
      if (doc.readyState === "complete") {
        resolve();
      } else {
        iframe.onload = () => resolve();
      }
    });

    await waitForImages(doc);
    await doc.fonts?.ready?.catch(() => undefined);
    await inlineRemoteImages(doc);

    const target = doc.body;
    const bodyStyle = iframe.contentWindow?.getComputedStyle(target);
    const backgroundColor = bodyStyle?.backgroundColor || "#fff";

    const canvas = await html2canvas(target, {
      backgroundColor,
      scale: Math.min(2, window.devicePixelRatio || 1),
      useCORS: true,
      allowTaint: false,
      logging: false,
      windowWidth: 794,
    });

    const pdf = new jsPDF({ unit: "pt", format: "a4" });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();

    const ratio = pageWidth / canvas.width;
    const pageHeightPx = Math.floor(pageHeight / ratio);

    let offsetY = 0;
    while (offsetY < canvas.height) {
      const sliceHeight = Math.min(pageHeightPx, canvas.height - offsetY);
      const sliceCanvas = document.createElement("canvas");
      sliceCanvas.width = canvas.width;
      sliceCanvas.height = sliceHeight;

      const ctx = sliceCanvas.getContext("2d");
      if (!ctx) throw new Error("生成 PDF 失败");
      ctx.drawImage(
        canvas,
        0,
        offsetY,
        canvas.width,
        sliceHeight,
        0,
        0,
        canvas.width,
        sliceHeight,
      );

      const imgData = sliceCanvas.toDataURL("image/png");
      const sliceHeightPt = sliceHeight * ratio;
      pdf.addImage(imgData, "PNG", 0, 0, pageWidth, sliceHeightPt);

      offsetY += sliceHeight;
      if (offsetY < canvas.height) {
        pdf.addPage();
      }
    }

    pdf.save(filename);
  } finally {
    iframe.remove();
  }
};

export const printHtmlToPdf = (html: string, title: string) => {
  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    throw new Error("请允许弹窗后重试");
  }
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.title = title;
  printWindow.document.close();

  const waitForImages = () => {
    const images = Array.from(printWindow.document.images);
    if (images.length === 0) return Promise.resolve();
    return Promise.all(
      images.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete) {
              resolve();
            } else {
              img.onload = () => resolve();
              img.onerror = () => resolve();
            }
          }),
      ),
    );
  };

  const triggerPrint = () => {
    waitForImages().finally(() => {
      printWindow.focus();
      printWindow.print();
    });
  };

  printWindow.onafterprint = () => {
    printWindow.close();
  };

  if (printWindow.document.readyState === "complete") {
    triggerPrint();
  } else {
    printWindow.onload = () => triggerPrint();
  }
};

export const useExportTheme = () => {
  const uiTheme = useUITheme((state) => state.theme);
  return uiTheme === "dark";
};
