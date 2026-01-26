import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { Modal } from "../common";
import toast from "react-hot-toast";
import { getWeChatErrorSuggestion } from "../../utils/wechatError";
import "./WeChatConfigDialog.css";

interface WeChatConfigDialogProps {
  open: boolean;
  onClose: () => void;
  onConfigured: () => void;
  onDeleted?: () => void;
}

export function WeChatConfigDialog({
  open,
  onClose,
  onConfigured,
  onDeleted,
}: WeChatConfigDialogProps) {
  const [appId, setAppId] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [activeTab, setActiveTab] = useState<"wechat" | "toutiao">("wechat");

  useEffect(() => {
    if (!open) return;
    setActiveTab("wechat");
    const loadConfig = async () => {
      try {
        if (!window.electron?.wechat?.getConfig) {
          toast.error("配置接口未加载，请重启应用");
          return;
        }
        const result = await window.electron.wechat.getConfig();
        if (result?.success && result.data) {
          setAppId(result.data.appId);
          setAppSecret(result.data.appSecret);
        }
      } catch (error) {
        console.error("Failed to load wechat config:", error);
      }
    };
    loadConfig();
  }, [open]);

  const handleSave = async () => {
    if (!appId.trim() || !appSecret.trim()) {
      toast.error("请填写完整的配置信息");
      return;
    }

    setIsVerifying(true);
    try {
      // 保存配置
      await window.electron?.wechat?.saveConfig({
        appId: appId.trim(),
        appSecret: appSecret.trim(),
      });

      // 验证配置
      const result = await window.electron?.wechat?.verifyConfig();
      if (result?.success) {
        toast.success("配置成功！");
        onConfigured();
        onClose();
      } else {
        const suggestion = getWeChatErrorSuggestion(result?.code);
        const message = result?.message || "配置验证失败";
        const codeText =
          result?.code && !String(message).includes("errcode")
            ? ` (errcode: ${result.code})`
            : "";
        const finalMessage = suggestion
          ? `${message}${codeText}，${suggestion}`
          : `${message}${codeText}`;
        toast.error(finalMessage);
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "保存配置失败";
      toast.error(message);
    } finally {
      setIsVerifying(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm("确定要删除微信配置吗？")) {
      return;
    }

    try {
      await window.electron?.wechat?.deleteConfig();
      toast.success("配置已删除");
      setAppId("");
      setAppSecret("");
      onDeleted?.();
      onClose();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "删除配置失败";
      toast.error(message);
    }
  };

  if (!open) return null;

  return (
    <Modal open={open} onClose={onClose} title="发布平台配置">
      <div className="wechat-config-dialog">
        <div className="config-tabs">
          <button
            className={`config-tab ${
              activeTab === "wechat" ? "is-active" : ""
            }`}
            onClick={() => setActiveTab("wechat")}
          >
            微信公众号
          </button>
          <button
            className={`config-tab ${
              activeTab === "toutiao" ? "is-active" : ""
            }`}
            onClick={() => setActiveTab("toutiao")}
          >
            头条号
          </button>
        </div>

        {activeTab === "wechat" ? (
          <>
            <div className="config-info">
              <AlertCircle size={16} />
              <p>
                请在{" "}
                <a
                  href="https://mp.weixin.qq.com/debug/cgi-bin/sandbox?t=sandbox/login"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  微信测试号平台
                </a>{" "}
                获取 AppID 和 AppSecret
              </p>
            </div>

            <div className="config-field">
              <label>AppID</label>
              <input
                type="text"
                value={appId}
                onChange={(e) => setAppId(e.target.value)}
                placeholder="请输入微信公众号 AppID"
                className="config-input"
                disabled={isVerifying}
              />
            </div>

            <div className="config-field">
              <label>AppSecret</label>
              <input
                type="password"
                value={appSecret}
                onChange={(e) => setAppSecret(e.target.value)}
                placeholder="请输入微信公众号 AppSecret"
                className="config-input"
                disabled={isVerifying}
              />
            </div>

            <div className="config-actions">
              <button
                className="btn-secondary btn-delete"
                onClick={handleDelete}
                disabled={isVerifying}
              >
                删除配置
              </button>
              <div className="config-actions-right">
                <button
                  className="btn-secondary"
                  onClick={onClose}
                  disabled={isVerifying}
                >
                  取消
                </button>
                <button
                  className="btn-primary"
                  onClick={handleSave}
                  disabled={isVerifying}
                >
                  {isVerifying ? (
                    <>
                      <div className="spinner"></div>
                      <span>验证中...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={18} />
                      <span>保存并验证</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="config-empty">
            <AlertCircle size={16} />
            <p>头条号暂不需要配置，接口开放后将支持一键发布。</p>
          </div>
        )}
      </div>
    </Modal>
  );
}
