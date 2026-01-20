import axios from 'axios'
import { TokenManager } from '../auth/token-manager'
import {
    PublishResult,
    GetPublishStatusResult,
    GetPublishedListResult,
} from '../types/publish'
import { WeChatError } from '../types/error'

/**
 * 发布能力 API
 * 负责发布草稿和查询发布状态
 */
export class PublishAPI {
    constructor(private readonly tokenManager: TokenManager) { }

    /**
     * 发布草稿
     * @param mediaId 要发布的草稿 media_id
     * @returns 发布结果，包含 publish_id
     */
    async submit(mediaId: string): Promise<PublishResult> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/freepublish/submit?access_token=${token}`

        try {
            const response = await axios.post<PublishResult>(url, { media_id: mediaId })

            if (response.data.errcode && response.data.errcode !== 0) {
                throw new WeChatError(response.data.errcode, response.data.errmsg || 'Unknown error')
            }

            return {
                publish_id: response.data.publish_id,
                msg_data_id: response.data.msg_data_id,
            }
        } catch (error) {
            if (error instanceof WeChatError) {
                throw error
            }
            if (axios.isAxiosError(error)) {
                throw new Error(`Failed to submit for publish: ${error.message}`)
            }
            throw error
        }
    }

    /**
     * 查询发布状态
     * @param publishId 发布任务的 publish_id
     * @returns 发布状态信息
     */
    async getStatus(publishId: string): Promise<GetPublishStatusResult> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/freepublish/get?access_token=${token}`

        try {
            const response = await axios.post<GetPublishStatusResult>(url, {
                publish_id: publishId,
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
                throw new Error(`Failed to get publish status: ${error.message}`)
            }
            throw error
        }
    }

    /**
     * 删除已发布文章
     * @param articleId 文章的 article_id
     * @param index 要删除的文章在图文消息中的位置，第一篇编号为1
     */
    async delete(articleId: string, index = 1): Promise<void> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/freepublish/delete?access_token=${token}`

        try {
            const response = await axios.post<{ errcode?: number; errmsg?: string }>(url, {
                article_id: articleId,
                index,
            })

            if (response.data.errcode && response.data.errcode !== 0) {
                throw new WeChatError(response.data.errcode, response.data.errmsg || 'Unknown error')
            }
        } catch (error) {
            if (error instanceof WeChatError) {
                throw error
            }
            if (axios.isAxiosError(error)) {
                throw new Error(`Failed to delete published article: ${error.message}`)
            }
            throw error
        }
    }

    /**
     * 获取已发布文章列表
     * @param offset 从哪个位置开始获取，0表示从第一个
     * @param count 获取的数量，取值在1到20之间
     * @param noContent 是否不返回 content 字段，默认 false
     * @returns 已发布文章列表
     */
    async list(
        offset = 0,
        count = 20,
        noContent = false,
    ): Promise<GetPublishedListResult> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/freepublish/batchget?access_token=${token}`

        try {
            const response = await axios.post<GetPublishedListResult>(url, {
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
                throw new Error(`Failed to list published articles: ${error.message}`)
            }
            throw error
        }
    }
}
