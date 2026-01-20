/**
 * WeChat 客户端配置
 */
export interface WeChatConfig {
    /** 公众号 AppID */
    appId: string
    /** 公众号 AppSecret */
    appSecret: string
}

/**
 * Access Token 信息
 */
export interface TokenInfo {
    /** Access Token */
    accessToken: string
    /** 过期时间戳 (毫秒) */
    expiresAt: number
}

/**
 * 微信 API 响应基础接口
 */
export interface WeChatApiResponse {
    errcode?: number
    errmsg?: string
}
