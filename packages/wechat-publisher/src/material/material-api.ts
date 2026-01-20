import axios from 'axios'
import FormData from 'form-data'
import { TokenManager } from '../auth/token-manager'
import { UploadImageResult, UploadArticleImageResult } from '../types/material'
import { WeChatError } from '../types/error'

/**
 * 素材管理 API
 * 负责上传图片、视频等素材到微信公众号
 */
export class MaterialAPI {
    constructor(private readonly tokenManager: TokenManager) { }

    /**
     * 上传永久图片素材（用于封面）
     * @param file 图片文件 Buffer 或 File 对象
     * @param filename 文件名
     * @returns 上传结果，包含 media_id 和 url
     */
    async uploadImage(
        file: Buffer | File,
        filename: string,
    ): Promise<UploadImageResult> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/material/add_material?access_token=${token}&type=image`

        const formData = new FormData()
        formData.append('media', file, filename)

        try {
            const response = await axios.post<UploadImageResult>(url, formData, {
            })

            if (response.data.errcode && response.data.errcode !== 0) {
                throw new WeChatError(response.data.errcode, response.data.errmsg || 'Unknown error')
            }

            return {
                media_id: response.data.media_id,
                url: response.data.url,
            }
        } catch (error) {
            if (error instanceof WeChatError) {
                throw error
            }
            if (axios.isAxiosError(error)) {
                throw new Error(`Failed to upload image: ${error.message}`)
            }
            throw error
        }
    }

    /**
     * 上传图文消息内的图片（获取 URL）
     * 用于图文消息正文中的图片
     * @param file 图片文件 Buffer
     * @param filename 文件名
     * @returns 图片 URL
     */
    async uploadArticleImage(
        file: Buffer,
        filename: string,
    ): Promise<string> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/media/uploadimg?access_token=${token}`

        const formData = new FormData()
        formData.append('media', file, filename)

        try {
            const response = await axios.post<UploadArticleImageResult>(url, formData, {
                headers: formData.getHeaders(),
            })

            if (response.data.errcode && response.data.errcode !== 0) {
                throw new WeChatError(response.data.errcode, response.data.errmsg || 'Unknown error')
            }

            return response.data.url
        } catch (error) {
            if (error instanceof WeChatError) {
                throw error
            }
            if (axios.isAxiosError(error)) {
                throw new Error(`Failed to upload article image: ${error.message}`)
            }
            throw error
        }
    }

    /**
     * 删除永久素材
     * @param mediaId 要删除的素材 media_id
     */
    async deleteMaterial(mediaId: string): Promise<void> {
        const token = await this.tokenManager.getAccessToken()
        const url = `https://api.weixin.qq.com/cgi-bin/material/del_material?access_token=${token}`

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
                throw new Error(`Failed to delete material: ${error.message}`)
            }
            throw error
        }
    }
}
