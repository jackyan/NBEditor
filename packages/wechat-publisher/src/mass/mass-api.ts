import axios from 'axios'
import type { TokenManager } from '../auth/token-manager'
import { WeChatError } from '../types/error'

/**
 * 群发消息结果
 */
export interface MassSendResult {
    errcode?: number
    errmsg?: string
    msg_id: number
    msg_data_id?: number
}

/**
 * 群发消息状态
 */
export interface MassGetResult {
    errcode?: number
    errmsg?: string
    msg_id: number
    msg_status: string // 'SEND_SUCCESS' | 'SENDING' | 'SEND_FAIL' | 'DELETE'
}

/**
 * 图文消息内容
 */
export interface NewsArticle {
    title: string
    thumb_media_id: string
    author?: string
    digest?: string
    show_cover_pic?: 0 | 1
    content: string
    content_source_url?: string
}

/**
 * 群发消息 API
 * 用于向所有关注者推送消息
 */
export class MassAPI {
    constructor(private readonly tokenManager: TokenManager) { }

    /**
     * 上传图文消息素材（用于群发）
     * 这与永久素材不同，是专门用于群发的临时图文
     */
    async uploadNews(articles: NewsArticle[]): Promise<{ type: string; media_id: string; created_at: number }> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/media/uploadnews?access_token=${token}`

        const response = await axios.post(url, {
            articles,
        })

        const data = response.data
        if (data.errcode && data.errcode !== 0) {
            throw new WeChatError(data.errcode, data.errmsg)
        }

        return data
    }

    /**
     * 群发消息给所有用户
     * @param mediaId 通过 uploadNews 获取的 media_id
     * @param sendIgnoreReprint 是否忽略内容被判定为转载时发送失败 (0: 停止, 1: 继续)
     */
    async sendAll(mediaId: string, sendIgnoreReprint: 0 | 1 = 0): Promise<MassSendResult> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/message/mass/sendall?access_token=${token}`

        const response = await axios.post(url, {
            filter: {
                is_to_all: true,
            },
            mpnews: {
                media_id: mediaId,
            },
            msgtype: 'mpnews',
            send_ignore_reprint: sendIgnoreReprint,
        })

        const data = response.data
        if (data.errcode && data.errcode !== 0) {
            throw new WeChatError(data.errcode, data.errmsg)
        }

        return data
    }

    /**
     * 查询群发消息状态
     */
    async getStatus(msgId: number): Promise<MassGetResult> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/message/mass/get?access_token=${token}`

        const response = await axios.post(url, {
            msg_id: msgId,
        })

        const data = response.data
        if (data.errcode && data.errcode !== 0) {
            throw new WeChatError(data.errcode, data.errmsg)
        }

        return data
    }

    /**
     * 删除群发消息
     * 注意：只能删除发送成功的消息，删除后用户将无法再看到该消息
     */
    async delete(msgId: number, articleIdx?: number): Promise<void> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/message/mass/delete?access_token=${token}`

        const body: { msg_id: number; article_idx?: number } = { msg_id: msgId }
        if (articleIdx !== undefined) {
            body.article_idx = articleIdx
        }

        const response = await axios.post(url, body)

        const data = response.data
        if (data.errcode && data.errcode !== 0) {
            throw new WeChatError(data.errcode, data.errmsg)
        }
    }

    /**
     * 预览群发消息（发送给指定微信用户）
     * @param mediaId 图文消息的 media_id
     * @param toUserOpenId 接收预览的用户 openid
     */
    async preview(mediaId: string, toUserOpenId: string): Promise<{ errcode: number; errmsg: string; msg_id: number }> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/message/mass/preview?access_token=${token}`

        const response = await axios.post(url, {
            touser: toUserOpenId,
            mpnews: {
                media_id: mediaId,
            },
            msgtype: 'mpnews',
        })

        const data = response.data
        if (data.errcode && data.errcode !== 0) {
            throw new WeChatError(data.errcode, data.errmsg)
        }

        return data
    }
}
