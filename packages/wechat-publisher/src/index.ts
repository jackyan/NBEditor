import { WeChatConfig } from './types/config'
import { TokenManager } from './auth/token-manager'
import { MaterialAPI } from './material/material-api'
import { DraftAPI } from './draft/draft-api'
import { PublishAPI } from './publish/publish-api'
import { MassAPI } from './mass/mass-api'

/**
 * WeChat 客户端
 * 提供微信公众号 API 的统一访问入口
 */
export class WeChatClient {
    public readonly tokenManager: TokenManager
    public readonly material: MaterialAPI
    public readonly draft: DraftAPI
    public readonly publish: PublishAPI
    public readonly mass: MassAPI

    constructor(config: WeChatConfig)
    constructor(appId: string, appSecret: string)
    constructor(configOrAppId: WeChatConfig | string, appSecret?: string) {
        // 支持两种构造方式
        const appId =
            typeof configOrAppId === 'string' ? configOrAppId : configOrAppId.appId
        const secret =
            typeof configOrAppId === 'string' ? appSecret! : configOrAppId.appSecret

        // 初始化 TokenManager
        this.tokenManager = new TokenManager(appId, secret)

        // 初始化各个 API
        this.material = new MaterialAPI(this.tokenManager)
        this.draft = new DraftAPI(this.tokenManager)
        this.publish = new PublishAPI(this.tokenManager)
        this.mass = new MassAPI(this.tokenManager)
    }

    /**
     * 销毁客户端，清理资源
     */
    destroy(): void {
        this.tokenManager.destroy()
    }

    /**
     * 检查配置是否有效
     */
    async verify(): Promise<boolean> {
        try {
            await this.tokenManager.getAccessToken()
            return true
        } catch {
            return false
        }
    }
}

// 导出所有类型
export * from './types/config'
export * from './types/error'
export * from './types/material'
export * from './types/draft'
export * from './types/publish'

// 导出核心类
export { TokenManager } from './auth/token-manager'
export { MaterialAPI } from './material/material-api'
export { DraftAPI } from './draft/draft-api'
export { PublishAPI } from './publish/publish-api'
export { MassAPI, type NewsArticle, type MassSendResult } from './mass/mass-api'
