import { WeChatApiResponse } from './config'

/**
 * 上传永久图片素材结果
 */
export interface UploadImageResult extends WeChatApiResponse {
    /** 素材 media_id */
    media_id: string
    /** 素材 URL */
    url: string
}

/**
 * 上传图文消息内图片结果
 */
export interface UploadArticleImageResult extends WeChatApiResponse {
    /** 图片 URL */
    url: string
}

/**
 * 上传临时素材结果
 */
export interface UploadTempMediaResult extends WeChatApiResponse {
    /** 媒体文件类型 */
    type: string
    /** 媒体文件 ID */
    media_id: string
    /** 媒体文件上传时间戳 */
    created_at: number
}
