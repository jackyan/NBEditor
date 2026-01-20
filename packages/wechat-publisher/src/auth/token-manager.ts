import axios from 'axios'
import { TokenInfo } from '../types/config'
import { WeChatError } from '../types/error'

/**
 * Access Token 管理器
 * 负责获取、缓存和自动刷新微信 access_token
 */
export class TokenManager {
    private token?: TokenInfo
    private refreshTimer?: NodeJS.Timeout
    private refreshPromise?: Promise<string>

    constructor(
        private readonly appId: string,
        private readonly appSecret: string,
    ) {
        if (!appId || !appSecret) {
            throw new Error('AppID and AppSecret are required')
        }
    }

    /**
     * 获取有效的 access_token
     * 如果 token 有效则直接返回，否则刷新
     */
    async getAccessToken(): Promise<string> {
        // 如果有刷新中的Promise，等待它完成
        if (this.refreshPromise) {
            return this.refreshPromise
        }

        // 如果 token 有效，直接返回
        if (this.isTokenValid()) {
            return this.token!.accessToken
        }

        // 刷新 token
        return this.refreshToken()
    }

    /**
     * 刷新 access_token
     */
    private async refreshToken(): Promise<string> {
        // 防止并发刷新
        if (this.refreshPromise) {
            return this.refreshPromise
        }

        this.refreshPromise = this._doRefreshToken()

        try {
            const token = await this.refreshPromise
            return token
        } finally {
            this.refreshPromise = undefined
        }
    }

    /**
     * 执行实际的 token 刷新
     */
    private async _doRefreshToken(): Promise<string> {
        const url = 'https://api.weixin.qq.com/cgi-bin/token'
        const params = {
            grant_type: 'client_credential',
            appid: this.appId,
            secret: this.appSecret,
        }

        try {
            const response = await axios.get<{
                access_token?: string
                expires_in?: number
                errcode?: number
                errmsg?: string
            }>(url, { params })

            // 检查错误
            if (response.data.errcode) {
                throw new WeChatError(response.data.errcode, response.data.errmsg || 'Unknown error')
            }

            if (!response.data.access_token) {
                throw new Error('Failed to get access_token from WeChat API')
            }

            const expiresIn = response.data.expires_in || 7200
            const accessToken = response.data.access_token

            // 更新 token 信息
            this.token = {
                accessToken,
                // 提前 5 分钟过期 (300秒)
                expiresAt: Date.now() + (expiresIn - 300) * 1000,
            }

            // 安排下次刷新
            this.scheduleRefresh(expiresIn - 300)

            return accessToken
        } catch (error) {
            if (axios.isAxiosError(error)) {
                throw new Error(`Failed to fetch access_token: ${error.message}`)
            }
            throw error
        }
    }

    /**
     * 检查 token 是否有效
     */
    private isTokenValid(): boolean {
        return !!this.token && Date.now() < this.token.expiresAt
    }

    /**
     * 安排自动刷新
     */
    private scheduleRefresh(seconds: number): void {
        // 清除现有定时器
        if (this.refreshTimer) {
            clearTimeout(this.refreshTimer)
        }

        // 设置新定时器
        this.refreshTimer = setTimeout(() => {
            this.refreshToken().catch((error) => {
                console.error('Failed to auto-refresh access_token:', error)
            })
        }, seconds * 1000)
    }

    /**
     * 强制刷新 token
     * 用于当 API 返回 token 过期错误时手动触发
     */
    async forceRefresh(): Promise<string> {
        this.token = undefined
        return this.refreshToken()
    }

    /**
     * 销毁管理器，清除定时器
     */
    destroy(): void {
        if (this.refreshTimer) {
            clearTimeout(this.refreshTimer)
            this.refreshTimer = undefined
        }
        this.token = undefined
        this.refreshPromise = undefined
    }

    /**
     * 获取当前 token 信息（用于调试）
     */
    getTokenInfo(): TokenInfo | null {
        return this.token ? { ...this.token } : null
    }
}
