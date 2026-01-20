/**
 * WeChat API 错误类
 */
export class WeChatError extends Error {
    constructor(
        public readonly errcode: number,
        public readonly errmsg: string,
    ) {
        super(`WeChat API Error [${errcode}]: ${errmsg}`)
        this.name = 'WeChatError'
    }

    /**
     * 是否为 Token 过期错误
     */
    isTokenExpired(): boolean {
        return this.errcode === 40014 || this.errcode === 42001
    }

    /**
     * 是否为频率限制错误
     */
    isRateLimitError(): boolean {
        return this.errcode === 45009
    }

    /**
     * 是否为系统繁忙错误
     */
    isSystemBusy(): boolean {
        return this.errcode === -1
    }
}
