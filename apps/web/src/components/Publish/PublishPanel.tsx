import { useState, useEffect, useRef } from "react";
import { X, Sparkles, Settings, Send, RotateCcw } from "lucide-react";
import { usePublishStore } from "../../store/publishStore";
import { useEditorStore } from "../../store/editorStore";
import { useWindowControls } from "../../hooks/useWindowControls";
import { WeChatConfigDialog } from "./WeChatConfigDialog";
import { CoverUpload } from "./CoverUpload";
import toast from "react-hot-toast";
import {
  applyImageUploadResults,
  buildPublishHtml,
} from "../../services/wechatPublishService";
import { getWeChatErrorSuggestion } from "../../utils/wechatError";
import "./PublishPanel.css";

export function PublishPanel() {
  const {
    showPublishPanel,
    setShowPublishPanel,
    showConfigDialog,
    setShowConfigDialog,
    hasWeChatConfig,
    setHasWeChatConfig,
    author,
    setAuthor,
    loadAuthorFromCache,
    digest,
    setDigest,
    contentSourceUrl,
    setContentSourceUrl,
    thumbMediaId,
    lastPublishInfo,
    setLastPublishInfo,
    lastPublishWarnings,
    setLastPublishWarnings,
    reset,
  } = usePublishStore();

  const { markdown, previewPlatform, copyToWechat, copyToToutiao } =
    useEditorStore();
  const { isElectron } = useWindowControls();

  const [isPublishing, setIsPublishing] = useState(false);
  const [showPublishDetails, setShowPublishDetails] = useState(false);
  const digestInputRef = useRef<HTMLTextAreaElement>(null);

  // 检查是否有配置
  useEffect(() => {
    const checkConfig = async () => {
      if (window.electron?.wechat) {
        const has = await window.electron.wechat.hasConfig();
        setHasWeChatConfig(has);
      }
    };
    checkConfig();
    loadAuthorFromCache();
  }, [setHasWeChatConfig, loadAuthorFromCache]);

  // 生成摘要
  const cleanMarkdownText = (content: string) => {
    const text = content
      .replace(/^---[\s\S]*?---/, "")
      .replace(/```[\s\S]*?```/g, "")
      .replace(/`[^`]*`/g, "")
      .replace(/!\[[^\]]*]\([^)]+\)/g, "")
      .replace(/\[[^\]]*]\([^)]+\)/g, "$1")
      .replace(/<[^>]+>/g, "")
      .replace(/[>#*_~`-]+/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return text;
  };

  const truncateToLength = (text: string, maxLen: number) => {
    const chars = Array.from(text);
    if (chars.length <= maxLen) return { text, truncated: false };
    return { text: chars.slice(0, maxLen).join("") + "…", truncated: true };
  };

  const getDigestCount = (value: string) => Array.from(value).length;

  const handleGenerateDigest = () => {
    if (!markdown) {
      toast.error("请先编写文章内容");
      return;
    }
    const plainText = cleanMarkdownText(markdown);
    if (!plainText) {
      toast.error("文章内容过短，无法生成摘要");
      return;
    }
    const { text, truncated } = truncateToLength(plainText, 120);
    setDigest(text);
    toast.success(truncated ? "摘要已生成（已截断）" : "摘要已生成");
  };

  // 保存草稿到微信公众号
  const extractTitle = (content: string) => {
    const lines = content.split("\n");
    for (const line of lines) {
      const match = line.match(/^#{1,6}\s+(.+)/);
      if (match) {
        return match[1].trim();
      }
    }
    return "未命名文章";
  };

  const handlePublish = async () => {
    // 验证必填项
    if (!author.trim()) {
      toast.error("请输入作者");
      return;
    }
    if (!thumbMediaId) {
      toast.error("请上传封面图片");
      return;
    }
    if (!markdown) {
      toast.error("文章内容不能为空");
      return;
    }
    if (getDigestCount(digest) > 120) {
      toast.error("摘要超过 120 字，请先缩短");
      digestInputRef.current?.focus();
      return;
    }
    if (contentSourceUrl.trim()) {
      try {
        const parsed = new URL(contentSourceUrl);
        if (!["http:", "https:"].includes(parsed.protocol)) {
          throw new Error("invalid protocol");
        }
      } catch {
        toast.error("阅读原文链接无效，请填写完整 URL");
        return;
      }
    }

    setIsPublishing(true);
    const loadingToast = toast.loading("正在保存草稿...");

    try {
      const { html, images, warnings } = await buildPublishHtml(markdown);
      if (warnings.length > 0) {
        console.warn("[WeMD] Publish warnings:", warnings);
        setLastPublishWarnings(warnings);
        toast.error(`部分图片处理失败，已跳过上传（${warnings.length} 个）`);
      } else {
        setLastPublishWarnings([]);
      }

      let finalHtml = html;
      if (images.length > 0) {
        if (!window.electron?.wechat?.uploadArticleImages) {
          throw {
            message: "正文图片上传接口未加载，请重启应用",
          };
        }
        const uploadResult =
          await window.electron.wechat.uploadArticleImages(images);
        if (!uploadResult?.success || !uploadResult.data?.items) {
          throw {
            message: uploadResult?.message || "正文图片上传失败",
            code: uploadResult?.code,
          };
        }
        finalHtml = applyImageUploadResults(finalHtml, uploadResult.data.items);
      }

      const title = extractTitle(markdown);
      const draftResult = await window.electron?.wechat?.createDraft({
        title,
        author: author.trim(),
        digest: digest || markdown.substring(0, 120),
        content: finalHtml,
        contentSourceUrl: contentSourceUrl || undefined,
        thumbMediaId,
      });

      if (!draftResult?.success || !draftResult.data?.mediaId) {
        const error = new Error(
          draftResult?.message || "创建草稿失败",
        ) as Error & { code?: number };
        error.code = draftResult?.code;
        throw error;
      }

      setLastPublishInfo({
        draftMediaId: draftResult.data.mediaId,
      });
      toast.success("草稿保存成功，可在公众号后台「内容与互动 → 草稿箱」查看", {
        id: loadingToast,
      });
    } catch (error: unknown) {
      const err = error as { message?: string; code?: number };
      const suggestion = getWeChatErrorSuggestion(err?.code);
      const message = err?.message || "保存草稿失败";
      const codeText =
        err?.code && !String(message).includes("errcode")
          ? ` (errcode: ${err.code})`
          : "";
      const fullMessage = suggestion
        ? `${message}${codeText}，${suggestion}`
        : `${message}${codeText}`;
      toast.error(fullMessage, { id: loadingToast });
    } finally {
      setIsPublishing(false);
    }
  };

  if (!showPublishPanel) return null;

  const platformLabel = previewPlatform === "wechat" ? "微信公众号" : "头条号";

  return (
    <>
      <div className="publish-panel">
        <div className="publish-panel-header">
          <div className="publish-panel-title">
            <Send size={20} />
            <span>发布平台-{platformLabel}</span>
          </div>
          <div className="publish-panel-header-actions">
            {isElectron && (
              <button
                className="btn-icon-only"
                onClick={() => setShowConfigDialog(true)}
                title="平台配置"
              >
                <Settings size={18} />
              </button>
            )}
            <button
              className="btn-icon-only"
              onClick={() => setShowPublishPanel(false)}
              aria-label="关闭"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="publish-panel-content">
          <div className="publish-warning publish-info">
            {previewPlatform === "wechat" ? (
              <p>当前预览平台：微信公众号（支持保存草稿）</p>
            ) : (
              <p>当前预览平台：头条号（暂不支持一键发布，仅提供排版预览）</p>
            )}
          </div>
          {previewPlatform === "wechat" && (
            <button
              className="btn-secondary publish-copy-action publish-compact-btn"
              onClick={copyToWechat}
            >
              <Send size={14} />
              <span>复制到公众号</span>
            </button>
          )}
          {previewPlatform === "wechat" ? (
            <>
              {!isElectron && (
                <div className="publish-warning publish-info">
                  <p>Web 版仅支持复制内容，发布功能需使用桌面端。</p>
                </div>
              )}
              {isElectron && (
                <>
                  {!hasWeChatConfig && (
                    <div className="publish-warning">
                      <p>请先配置微信公众号信息</p>
                      <button
                        className="btn-primary btn-small"
                        onClick={() => setShowConfigDialog(true)}
                      >
                        <Settings size={16} />
                        <span>立即配置</span>
                      </button>
                    </div>
                  )}

                  {lastPublishWarnings.length > 0 && (
                    <div className="publish-warning">
                      <p>部分图片处理失败（已跳过上传）</p>
                      <span className="publish-warning-hint">
                        请检查图片是否可公开访问或为合法图片格式
                      </span>
                    </div>
                  )}

                  {lastPublishInfo && (
                    <section className="publish-section">
                      <h3 className="publish-section-title">草稿结果</h3>
                      <div className="publish-result-summary">
                        <div className="publish-result-status">
                          ✅ 草稿已创建
                        </div>
                        <div className="publish-result-hint">
                          可在公众号后台「内容与互动 → 草稿箱」查看
                        </div>
                        <button
                          className="publish-details-toggle"
                          onClick={() =>
                            setShowPublishDetails(!showPublishDetails)
                          }
                        >
                          {showPublishDetails ? "收起详情" : "查看详情"}
                          <span
                            className={`publish-details-caret ${
                              showPublishDetails ? "is-open" : ""
                            }`}
                          >
                            ▾
                          </span>
                        </button>
                      </div>
                      {showPublishDetails && (
                        <div className="publish-result-details">
                          <div className="publish-field">
                            <label>草稿 Media ID</label>
                            <div className="publish-result">
                              {lastPublishInfo.draftMediaId || "-"}
                            </div>
                            <button
                              className="btn-secondary btn-small"
                              onClick={() =>
                                navigator.clipboard.writeText(
                                  lastPublishInfo.draftMediaId || "",
                                )
                              }
                              disabled={!lastPublishInfo.draftMediaId}
                            >
                              复制
                            </button>
                          </div>
                          {lastPublishInfo.publishId && (
                            <div className="publish-field">
                              <label>发布 ID</label>
                              <div className="publish-result">
                                {lastPublishInfo.publishId}
                              </div>
                              <button
                                className="btn-secondary btn-small"
                                onClick={() =>
                                  navigator.clipboard.writeText(
                                    lastPublishInfo.publishId || "",
                                  )
                                }
                              >
                                复制
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </section>
                  )}

                  <section className="publish-section">
                    <h3 className="publish-section-title">基本信息</h3>

                    <div className="publish-field">
                      <label>作者</label>
                      <input
                        type="text"
                        value={author}
                        onChange={(e) => setAuthor(e.target.value)}
                        placeholder="请输入作者名称"
                        className="publish-input"
                        disabled={!hasWeChatConfig}
                      />
                    </div>

                    <div className="publish-field">
                      <label>阅读原文链接（选填）</label>
                      <input
                        type="url"
                        value={contentSourceUrl}
                        onChange={(e) => setContentSourceUrl(e.target.value)}
                        placeholder="请输入原文链接（选填）"
                        className="publish-input"
                        disabled={!hasWeChatConfig}
                      />
                    </div>
                  </section>

                  <section className="publish-section">
                    <h3 className="publish-section-title">文章封面</h3>
                    <CoverUpload disabled={!hasWeChatConfig} />
                  </section>

                  <section className="publish-section">
                    <h3 className="publish-section-title">文章摘要</h3>
                    <div className="publish-field">
                      <textarea
                        ref={digestInputRef}
                        value={digest}
                        onChange={(e) => setDigest(e.target.value)}
                        placeholder="请输入文章摘要"
                        className="publish-textarea"
                        rows={4}
                        disabled={!hasWeChatConfig}
                      />
                      <div
                        className={`publish-digest-count ${
                          getDigestCount(digest) > 120 ? "is-over" : ""
                        }`}
                      >
                        {getDigestCount(digest)}/120
                      </div>
                      <div className="publish-actions-inline">
                        <button
                          className="btn-secondary publish-compact-btn"
                          onClick={handleGenerateDigest}
                          disabled={!hasWeChatConfig}
                        >
                          <Sparkles size={14} />
                          <span>生成摘要</span>
                        </button>
                      </div>
                    </div>
                  </section>

                  <section className="publish-section publish-actions">
                    <button
                      className="btn-primary btn-publish publish-compact-btn"
                      onClick={handlePublish}
                      disabled={isPublishing || !hasWeChatConfig}
                    >
                      {isPublishing ? (
                        <>
                          <div className="spinner"></div>
                          <span>发布中...</span>
                        </>
                      ) : (
                        <>
                          <Send size={14} />
                          <span>发布草稿</span>
                        </>
                      )}
                    </button>
                    <button
                      className="btn-secondary publish-compact-btn"
                      onClick={() => {
                        reset();
                        setShowPublishDetails(false);
                      }}
                      disabled={isPublishing || !hasWeChatConfig}
                    >
                      <RotateCcw size={14} />
                      <span>重置</span>
                    </button>
                  </section>
                </>
              )}
            </>
          ) : (
            <section className="publish-section publish-actions">
              <button
                className="btn-secondary publish-copy-action publish-compact-btn"
                onClick={copyToToutiao}
              >
                <Send size={14} />
                <span>复制到头条号</span>
              </button>
            </section>
          )}
        </div>
      </div>

      {isElectron && (
        <WeChatConfigDialog
          open={showConfigDialog}
          onClose={() => setShowConfigDialog(false)}
          onConfigured={() => setHasWeChatConfig(true)}
          onDeleted={() => setHasWeChatConfig(false)}
        />
      )}
    </>
  );
}
