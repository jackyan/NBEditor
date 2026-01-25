import { useEffect, useState, useRef, useMemo, useCallback } from "react";
import mermaid from "mermaid";
import { createMarkdownParser, processHtml } from "@wemd/core";
import { useEditorStore } from "../../store/editorStore";
import { useThemeStore } from "../../store/themeStore";
import { useUITheme } from "../../hooks/useUITheme";
import { hasMathFormula, renderMathInElement } from "../../utils/katexRenderer";
import { convertLinksToFootnotes } from "../../utils/linkFootnote";
import {
  getLinkToFootnoteEnabled,
  LINK_TO_FOOTNOTE_EVENT,
} from "../Editor/ToolbarState";
import {
  getMermaidConfig,
  getThemedMermaidDiagram,
} from "../../utils/mermaidConfig";
import {
  getCachedWeChatImage,
  isWeChatImageUrl,
  fetchWeChatImageOnce,
} from "../../services/image/wechatImageCache";
import { TOUTIAO_BASE_CSS } from "../../styles/toutiaoStyles";
import { perfFlags } from "../../config/perfFlags";
import {
  WORKER_PROTOCOL_VERSION,
  type PreviewParseRequest,
  type WorkerResponse,
} from "../../workers/protocol";
import "./MarkdownPreview.css";

const SYNC_SCROLL_EVENT = "wemd-sync-scroll";

interface SyncScrollDetail {
  source: "editor" | "preview";
  ratio: number;
}

export function MarkdownPreview() {
  const { markdown, previewPlatform, setPreviewPlatform } = useEditorStore();
  const { themeId: theme, customCSS, getThemeCSS } = useThemeStore();
  const uiTheme = useUITheme((state) => state.theme);
  const [html, setHtml] = useState("");
  const [linkToFootnoteEnabled, setLinkToFootnoteEnabledState] = useState(() =>
    getLinkToFootnoteEnabled(),
  );
  const previewRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isSyncingRef = useRef(false);
  const mermaidRenderIdRef = useRef(0);
  const [debouncedMarkdown, setDebouncedMarkdown] = useState(markdown);
  const workerRef = useRef<Worker | null>(null);
  const workerStatusRef = useRef<"ready" | "error" | "disabled">("disabled");
  const latestRequestIdRef = useRef(0);
  const latestInputRef = useRef({
    markdown: "",
    css: "",
    linkToFootnoteEnabled: false,
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedMarkdown(markdown);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [markdown]);

  // 缓存 parser 实例，避免每次渲染都创建新实例
  const parser = useMemo(() => createMarkdownParser(), []);
  const previewWorkerEnabled =
    perfFlags.previewWorker && typeof Worker !== "undefined";

  const fallbackParse = useCallback(
    (input: {
      markdown: string;
      css: string;
      linkToFootnoteEnabled: boolean;
    }) => {
      const rawHtml = parser.render(input.markdown);
      const previewHtml = input.linkToFootnoteEnabled
        ? convertLinksToFootnotes(rawHtml)
        : rawHtml;
      const styledHtml = processHtml(previewHtml, input.css, false);
      setHtml(styledHtml);
    },
    [parser],
  );

  useEffect(() => {
    if (!previewWorkerEnabled) {
      workerStatusRef.current = "disabled";
      return;
    }

    const worker = new Worker(
      new URL("../../workers/previewParser.worker.ts", import.meta.url),
      { type: "module" },
    );
    workerRef.current = worker;
    workerStatusRef.current = "ready";

    const handleMessage = (event: MessageEvent<WorkerResponse>) => {
      const message = event.data;
      if (!message || message.v !== WORKER_PROTOCOL_VERSION) return;
      if (message.kind !== "preview:parsed") return;
      if (message.requestId !== latestRequestIdRef.current) return;

      if (message.error) {
        workerStatusRef.current = "error";
        worker.terminate();
        workerRef.current = null;
        fallbackParse(latestInputRef.current);
        return;
      }

      setHtml(message.html ?? "");
    };

    const handleError = () => {
      workerStatusRef.current = "error";
      worker.terminate();
      workerRef.current = null;
      fallbackParse(latestInputRef.current);
    };

    worker.addEventListener("message", handleMessage);
    worker.addEventListener("error", handleError);

    return () => {
      worker.removeEventListener("message", handleMessage);
      worker.removeEventListener("error", handleError);
      worker.terminate();
      workerRef.current = null;
    };
  }, [previewWorkerEnabled, fallbackParse]);

  useEffect(() => {
    let cancelled = false;
    const baseCss = getThemeCSS(theme, uiTheme === "dark");
    const platformCss = previewPlatform === "toutiao" ? TOUTIAO_BASE_CSS : "";
    const css = platformCss ? `${platformCss}\n${baseCss}` : baseCss;
    const input = {
      markdown: debouncedMarkdown,
      css,
      linkToFootnoteEnabled,
    };
    latestInputRef.current = input;
    const requestId = ++latestRequestIdRef.current;

    const runFallback = () => {
      if (cancelled) return;
      fallbackParse(input);
    };

    if (
      previewWorkerEnabled &&
      workerStatusRef.current === "ready" &&
      workerRef.current
    ) {
      const payload: PreviewParseRequest = {
        v: WORKER_PROTOCOL_VERSION,
        kind: "preview:parse",
        requestId,
        markdown: input.markdown,
        css: input.css,
        linkToFootnoteEnabled: input.linkToFootnoteEnabled,
      };
      workerRef.current.postMessage(payload);
      return () => {
        cancelled = true;
      };
    }

    let idleId: number | null = null;
    if ("requestIdleCallback" in window) {
      idleId = window.requestIdleCallback(runFallback, { timeout: 300 });
    } else {
      idleId = window.setTimeout(runFallback, 0);
    }

    return () => {
      cancelled = true;
      if (idleId !== null) {
        if ("cancelIdleCallback" in window) {
          window.cancelIdleCallback(idleId);
        } else {
          window.clearTimeout(idleId);
        }
      }
    };
  }, [
    debouncedMarkdown,
    theme,
    customCSS,
    getThemeCSS,
    uiTheme,
    linkToFootnoteEnabled,
    previewWorkerEnabled,
    fallbackParse,
    previewPlatform,
  ]);

  const containsMath = useMemo(
    () => hasMathFormula(debouncedMarkdown),
    [debouncedMarkdown],
  );
  const containsMermaid = useMemo(
    () => /```\\s*mermaid/i.test(debouncedMarkdown),
    [debouncedMarkdown],
  );
  const containsWeChatImages = useMemo(
    () => /mmbiz\\.qpic\\.cn/i.test(debouncedMarkdown),
    [debouncedMarkdown],
  );

  // KaTeX 渲染：轻量级、快速，解决内存问题
  // MathJax 仅在复制到微信时使用
  useEffect(() => {
    if (!previewRef.current || !html) {
      return;
    }

    // 检测是否包含数学公式
    if (!containsMath) {
      return; // 无公式，跳过渲染
    }

    // 延迟渲染，避免频繁触发
    const timer = setTimeout(() => {
      if (previewRef.current) {
        renderMathInElement(previewRef.current);
      }
    }, 100);

    return () => clearTimeout(timer);
  }, [html, containsMath]);

  // 获取当前主题对象（注意与 line 25 的 themeId 区分）
  const currentTheme = useThemeStore(
    (state) =>
      state.customThemes.find((t) => t.id === state.themeId) ||
      state.getAllThemes().find((t) => t.id === state.themeId),
  );

  const designerVars = currentTheme?.designerVariables;
  const mermaidTheme = designerVars?.mermaidTheme || "base";
  const mermaidConfigKey = useMemo(() => mermaidTheme, [mermaidTheme]);

  useEffect(() => {
    try {
      mermaid.initialize({ startOnLoad: false });
    } catch (e) {
      console.error("Mermaid initialization failed:", e);
    }
  }, []);

  useEffect(() => {
    if (!previewRef.current || !html) return;

    if (containsWeChatImages) {
      const images = Array.from(
        previewRef.current.querySelectorAll<HTMLImageElement>("img"),
      );
      if (images.length > 0) {
        images.forEach((img) => {
          if (!img.referrerPolicy) {
            img.referrerPolicy = "no-referrer";
          }
          const src = img.getAttribute("src");
          if (!src) return;
          const cached = getCachedWeChatImage(src);
          if (cached) {
            if (img.dataset.wemdOriginalSrc !== src) {
              img.dataset.wemdOriginalSrc = src;
            }
            img.src = cached;
            return;
          }
          if (isWeChatImageUrl(src)) {
            img.dataset.wemdWechatBlocked = "true";
            if (!window.electron?.wechat?.fetchImageAsDataUrl) {
              return;
            }
            if (img.dataset.wemdWechatFetching) {
              return;
            }
            img.dataset.wemdWechatFetching = "true";
            void fetchWeChatImageOnce(src, async (url) => {
              const result =
                await window.electron!.wechat!.fetchImageAsDataUrl(url);
              if (!result?.success || !result.data?.dataUrl) {
                throw new Error(result?.message || "获取微信图片失败");
              }
              return result.data.dataUrl;
            })
              .then((dataUrl) => {
                if (img.dataset.wemdOriginalSrc !== src) {
                  img.dataset.wemdOriginalSrc = src;
                }
                img.src = dataUrl;
              })
              .catch(() => {
                img.dataset.wemdWechatFetchFailed = "true";
              })
              .finally(() => {
                delete img.dataset.wemdWechatFetching;
              });
          }
        });
      }
    }

    const previewImages =
      previewRef.current.querySelectorAll<HTMLImageElement>("img");
    previewImages.forEach((img) => {
      if (!img.referrerPolicy) {
        img.referrerPolicy = "no-referrer";
      }
    });

    if (!containsMermaid) return;
    const mermaidBlocks = Array.from(
      previewRef.current.querySelectorAll<HTMLElement>(".mermaid"),
    );
    if (mermaidBlocks.length === 0) return;
    const renderToken = ++mermaidRenderIdRef.current;

    // 延迟渲染以确保 DOM 更新完成
    const timer = setTimeout(() => {
      const initConfig = getMermaidConfig(designerVars);

      mermaidBlocks.forEach((block, index) => {
        if (!block.dataset.mermaidRaw) {
          block.dataset.mermaidRaw = block.textContent ?? "";
        }
        const diagram = block.dataset.mermaidRaw ?? "";
        if (!diagram.trim()) return;

        const themedDiagram = getThemedMermaidDiagram(diagram, initConfig);

        mermaid
          .render(`preview-${renderToken}-${index}`, themedDiagram)
          .then(({ svg }) => {
            if (mermaidRenderIdRef.current !== renderToken) return;
            block.innerHTML = svg;
          })
          .catch((e) => {
            console.error("Mermaid render error:", e);
          });
      });
    }, 100);

    return () => clearTimeout(timer);
  }, [
    html,
    mermaidConfigKey,
    designerVars,
    containsMermaid,
    containsWeChatImages,
  ]);

  // 处理预览栏滚动事件
  const handlePreviewScroll = useCallback(() => {
    if (isSyncingRef.current || !scrollContainerRef.current) return;

    const container = scrollContainerRef.current;
    const scrollTop = container.scrollTop;
    const scrollHeight = container.scrollHeight - container.clientHeight;

    if (scrollHeight <= 0) return;

    const ratio = scrollTop / scrollHeight;

    // 发送同步事件给编辑器
    const event = new CustomEvent<SyncScrollDetail>(SYNC_SCROLL_EVENT, {
      detail: { source: "preview", ratio },
    });
    window.dispatchEvent(event);
  }, []);

  // 接收编辑器的同步事件
  const handleSync = useCallback((event: Event) => {
    const customEvent = event as CustomEvent<SyncScrollDetail>;
    const { source, ratio } = customEvent.detail;

    if (source === "preview" || !scrollContainerRef.current) return;

    const container = scrollContainerRef.current;
    const scrollHeight = container.scrollHeight - container.clientHeight;

    if (scrollHeight <= 0) return;

    isSyncingRef.current = true;
    container.scrollTop = scrollHeight * ratio;

    setTimeout(() => {
      isSyncingRef.current = false;
    }, 100);
  }, []);

  // 添加滚动事件监听
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    // 监听预览栏滚动
    container.addEventListener("scroll", handlePreviewScroll);

    // 监听编辑器的同步事件
    window.addEventListener(SYNC_SCROLL_EVENT, handleSync as EventListener);

    return () => {
      container.removeEventListener("scroll", handlePreviewScroll);
      window.removeEventListener(
        SYNC_SCROLL_EVENT,
        handleSync as EventListener,
      );
    };
  }, [handlePreviewScroll, handleSync]);

  useEffect(() => {
    const handleLinkToFootnoteChange = (event: Event) => {
      const customEvent = event as CustomEvent<boolean>;
      setLinkToFootnoteEnabledState(customEvent.detail);
    };

    window.addEventListener(
      LINK_TO_FOOTNOTE_EVENT,
      handleLinkToFootnoteChange as EventListener,
    );
    return () => {
      window.removeEventListener(
        LINK_TO_FOOTNOTE_EVENT,
        handleLinkToFootnoteChange as EventListener,
      );
    };
  }, []);

  return (
    <div className="markdown-preview">
      <div className="preview-header">
        <span className="preview-title">平台预览</span>
        <span className="preview-subtitle">
          {previewPlatform === "wechat" ? "微信排版效果" : "头条号排版效果"}
        </span>
        <div className="preview-platform-toggle">
          <button
            className={`preview-platform-btn ${
              previewPlatform === "wechat" ? "is-active" : ""
            }`}
            onClick={() => setPreviewPlatform("wechat")}
          >
            微信公众号
          </button>
          <button
            className={`preview-platform-btn ${
              previewPlatform === "toutiao" ? "is-active" : ""
            }`}
            onClick={() => setPreviewPlatform("toutiao")}
          >
            头条号
          </button>
        </div>
      </div>
      <div
        className="preview-container"
        ref={scrollContainerRef}
        onClick={(e) => {
          const target = e.target as HTMLElement;
          const link = target.closest("a");
          if (link && link.href && window.electron?.shell?.openExternal) {
            e.preventDefault();
            window.electron.shell.openExternal(link.href);
          }
        }}
      >
        <div className="preview-content">
          <style
            dangerouslySetInnerHTML={{
              __html:
                previewPlatform === "toutiao"
                  ? `${TOUTIAO_BASE_CSS}\n${getThemeCSS(
                      theme,
                      uiTheme === "dark",
                    )}`
                  : getThemeCSS(theme, uiTheme === "dark"),
            }}
          />
          <div ref={previewRef} dangerouslySetInnerHTML={{ __html: html }} />
        </div>
      </div>
    </div>
  );
}
// MathJax 类型已在 mathJaxLoader.ts 中声明
