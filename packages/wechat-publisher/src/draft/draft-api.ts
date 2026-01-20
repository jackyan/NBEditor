import axios from 'axios'
import { TokenManager } from '../auth/token-manager'
import {
    DraftArticle,
    CreateDraftResult,
    GetDraftResult,
    GetDraftListResult,
} from '../types/draft'
import { WeChatError } from '../types/error'

/**
 * 草稿箱管理 API
 * 负责创建、获取、更新、删除草稿
 */
export class DraftAPI {
    constructor(private readonly tokenManager: TokenManager) { }

    /**
     * 新建草稿
     * @param articles 文章列表（一个或多个）
     * @returns 创建结果，包含草稿 media_id
     */
    async create(articles: DraftArticle[]): Promise<CreateDraftResult> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/draft/add?access_token=${token}`

        try {
            const response = await axios.post<CreateDraftResult>(url, { articles })

            if (response.data.errcode && response.data.errcode !== 0) {
                throw new WeChatError(response.data.errcode, response.data.errmsg || 'Unknown error')
            }

            return {
                media_id: response.data.media_id,
            }
        } catch (error) {
            if (error instanceof WeChatError) {
                throw error
            }
            if (axios.isAxiosError(error)) {
                throw new Error(`Failed to create draft: ${error.message}`)
            }
            throw error
        }
    }

    /**
     * 获取草稿
     * @param mediaId 草稿的 media_id
     * @returns 草稿内容
     */
    async get(mediaId: string): Promise<DraftArticle[]> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/draft/get?access_token=${token}`

        try {
            const response = await axios.post<GetDraftResult>(url, { media_id: mediaId })

            if (response.data.errcode && response.data.errcode !== 0) {
                throw new WeChatError(response.data.errcode, response.data.errmsg || 'Unknown error')
            }

            return response.data.news_item
        } catch (error) {
            if (error instanceof WeChatError) {
                throw error
            }
            if (axios.isAxiosError(error)) {
                throw new Error(`Failed to get draft: ${error.message}`)
            }
            throw error
        }
    }

    /**
     * 删除草稿
     * @param mediaId 要删除的草稿 media_id
     */
    async delete(mediaId: string): Promise<void> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/draft/delete?access_token=${token}`

        try {
            const response = await axios.post<{ errcode?: number; errmsg?: string }>(
                url,
                { media_id: mediaId },
            )

            if (response.data.errcode && response.data.errcode !== 0) {
                throw new WeChatError(response.data.errcode, response.data.errmsg || 'Unknown error')
            }
        } catch (error) {
            if (error instanceof WeChatError) {
                throw error
            }
            if (axios.isAxiosError(error)) {
                throw new Error(`Failed to delete draft: ${error.message}`)
            }
            throw error
        }
    }

    /**
     * 更新草稿
     * @param mediaId 要修改的草稿 media_id
     * @param index 要更新的文章在图文消息中的位置（多图文时），第一篇为0
     * @param article 更新后的文章内容
     */
    async update(
        mediaId: string,
        index: number,
        article: DraftArticle,
    ): Promise<void> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/draft/update?access_token=${token}`

        try {
            const response = await axios.post<{ errcode?: number; errmsg?: string }>(url, {
                media_id: mediaId,
                index,
                articles: article,
            })

            if (response.data.errcode && response.data.errcode !== 0) {
                throw new WeChatError(response.data.errcode, response.data.errmsg || 'Unknown error')
            }
        } catch (error) {
            if (error instanceof WeChatError) {
                throw error
            }
            if (axios.isAxiosError(error)) {
                throw new Error(`Failed to update draft: ${error.message}`)
            }
            throw error
        }
    }

    /**
     * 获取草稿列表
     * @param offset 从哪个位置开始获取，0表示从第一个
     * @param count 获取的数量，取值在1到20之间
     * @param noContent 是否不返回 content 字段，默认 false
     * @returns 草稿列表
     */
    async list(
        offset = 0,
        count = 20,
        noContent = false,
    ): Promise<GetDraftListResult> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/draft/batchget?access_token=${token}`

        try {
            const response = await axios.post<GetDraftListResult>(url, {
                offset,
                count,
                no_content: noContent ? 1 : 0,
            })

            if (response.data.errcode && response.data.errcode !== 0) {
                throw new WeChatError(response.data.errcode, response.data.errmsg || 'Unknown error')
            }

            return response.data
        } catch (error) {
            if (error instanceof WeChatError) {
                throw error
            }
            if (axios.isAxiosError(error)) {
                throw new Error(`Failed to list drafts: ${error.message}`)
            }
            throw error
        }
    }

    /**
     * 获取草稿总数
     * @returns 草稿总数
     */
    async count(): Promise<number> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/draft/count?access_token=${token}`

        try {
            const response = await axios.get<{
                errcode?: number
                errmsg?: string
                total_count: number
            }>(url)

            if (response.data.errcode && response.data.errcode !== 0) {
                throw new WeChatError(response.data.errcode, response.data.errmsg || 'Unknown error')
            }

            return response.data.total_count
        } catch (error) {
            if (error instanceof WeChatError) {
                throw error
            }
            if (axios.isAxiosError(error)) {
                throw new Error(`Failed to get draft count: ${error.message}`)
            }
            throw error
        }
    }
}
