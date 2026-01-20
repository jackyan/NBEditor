import type { ImageUploader } from "../ImageUploader";
import { cacheWeChatImage } from "../wechatImageCache";

/**
 * 公众号图床（使用公众号 uploadimg 接口）
 */
export class WeChatUploader implements ImageUploader {
  name = "公众号图床";
  constructor(_config?: unknown) {
    // 公众号图床不需要额外配置，保留参数以兼容统一构造签名
    void _config;
  }

  async upload(file: File): Promise<string> {
    if (!window.electron?.wechat?.uploadArticleImages) {
      throw new Error("公众号图床仅支持桌面端，请先配置公众号信息");
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = (e) => reject(e);
      reader.readAsDataURL(file);
    });

    const result = await window.electron.wechat.uploadArticleImages([
      {
        id: "editor-upload",
        filename: file.name,
        dataUrl,
      },
    ]);

    if (!result?.success || !result.data?.items?.[0]?.url) {
      const baseMessage = result?.message || "公众号图床上传失败";
      const hasCode = typeof result?.code === "number";
      const message =
        hasCode && !String(baseMessage).includes("errcode")
          ? `${baseMessage} (errcode: ${result.code})`
          : baseMessage;
      throw new Error(message);
    }

    cacheWeChatImage(result.data.items[0].url, dataUrl);
    return result.data.items[0].url;
  }

  async validate(): Promise<boolean> {
    if (!window.electron?.wechat?.verifyConfig) {
      return false;
    }
    const result = await window.electron.wechat.verifyConfig();
    return !!result?.success;
  }
}
