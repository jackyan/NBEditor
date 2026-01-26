import { useState, useRef } from "react";
import { Upload, X } from "lucide-react";
import { usePublishStore } from "../../store/publishStore";
import toast from "react-hot-toast";

interface CoverUploadProps {
  disabled?: boolean;
}

export function CoverUpload({ disabled }: CoverUploadProps) {
  const { thumbUrl, setThumbMediaId } = usePublishStore();
  const [uploading, setUploading] = useState(false);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // 验证文件类型
    if (!file.type.startsWith("image/")) {
      toast.error("请选择图片文件");
      return;
    }

    // 验证文件大小 (最大 10MB)
    if (file.size > 10 * 1024 * 1024) {
      toast.error("图片大小不能超过 10MB");
      return;
    }

    // 创建本地预览URL
    const previewUrl = URL.createObjectURL(file);
    setLocalPreviewUrl(previewUrl);

    setUploading(true);
    const loadingToast = toast.loading("正在上传封面...");

    try {
      // 读取文件为 ArrayBuffer 然后转换为 Uint8Array
      const arrayBuffer = await file.arrayBuffer();
      const uint8Array = new Uint8Array(arrayBuffer);

      // 上传到微信
      const result = await window.electron?.wechat?.uploadCover(
        uint8Array as unknown as Buffer,
        file.name,
      );

      if (!result?.success || !result.data) {
        // 上传失败时清除本地预览
        URL.revokeObjectURL(previewUrl);
        setLocalPreviewUrl("");
        throw new Error(result?.message || "上传失败");
      }

      setThumbMediaId(result.data.mediaId, previewUrl); // 使用本地预览URL
      toast.success("封面上传成功，可在公众号后台素材库查看", {
        id: loadingToast,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "上传失败";
      toast.error(message, { id: loadingToast });
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = () => {
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
      setLocalPreviewUrl("");
    }
    setThumbMediaId("", "");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <div className="cover-upload">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelect}
        style={{ display: "none" }}
        disabled={disabled}
      />

      {thumbUrl ? (
        <div className="cover-preview">
          <img src={thumbUrl} alt="封面预览" />
          <button
            className="cover-remove"
            onClick={handleRemove}
            disabled={disabled}
          >
            <X size={16} />
          </button>
        </div>
      ) : (
        <button
          className="cover-upload-btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading || disabled}
        >
          {uploading ? (
            <>
              <div className="spinner" />
              <span>上传中...</span>
            </>
          ) : (
            <>
              <Upload size={24} />
              <span>点击上传封面</span>
              <span className="cover-upload-tip">
                建议尺寸 2.35:1，大小不超过 10MB
              </span>
            </>
          )}
        </button>
      )}
      {thumbUrl && (
        <div className="cover-upload-hint">
          封面已上传，可在公众号后台素材库查看
        </div>
      )}
    </div>
  );
}
