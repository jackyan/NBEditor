import { ipcMain } from 'electron'
import { WeChatClient, DraftArticle, WeChatError } from '@wemd/wechat-publisher'
import { loadConfig, saveConfig, deleteConfig, hasConfig, WeChatConfig } from './config-manager'

/**
 * WeChat 客户端单例
 */
let wechatClient: WeChatClient | null = null

/**
 * 初始化 WeChat 客户端
 */
async function initializeClient(): Promise<WeChatClient | null> {
    const config = await loadConfig()
    if (!config) {
        return null
    }

    if (!wechatClient) {
        wechatClient = new WeChatClient(config.appId, config.appSecret)
    }

    return wechatClient
}

/**
 * 重置客户端
 */
function resetClient(): void {
    if (wechatClient) {
        wechatClient.destroy()
        wechatClient = null
    }
}

/**
 * 注册所有微信相关的 IPC 处理器
 */
export function registerWeChatHandlers(): void {
    const formatWeChatError = (error: unknown) => {
        if (error instanceof WeChatError) {
            return {
                message: `${error.errmsg} (errcode: ${error.errcode})`,
                code: error.errcode,
            }
        }
        if (error && typeof error === 'object' && 'message' in error) {
            return { message: String((error as { message?: string }).message) }
        }
        return { message: '操作失败' }
    }

    const mapWithConcurrency = async <T, R>(
        items: T[],
        limit: number,
        worker: (item: T, index: number) => Promise<R>,
    ): Promise<R[]> => {
        const results = new Array<R>(items.length)
        let cursor = 0
        const run = async () => {
            while (cursor < items.length) {
                const current = cursor++
                results[current] = await worker(items[current], current)
            }
        }
        const runners = Array.from({ length: Math.min(limit, items.length) }, run)
        await Promise.all(runners)
        return results
    }

    ipcMain.handle('wechat:fetchImageAsDataUrl', async (_event, url: string) => {
        try {
            const parsed = new URL(url)
            if (!/\.?mmbiz\.qpic\.cn$/i.test(parsed.hostname)) {
                return { success: false, message: 'Unsupported image host' }
            }

            const response = await fetch(url, {
                headers: {
                    Referer: 'https://mp.weixin.qq.com/',
                    'User-Agent':
                        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                },
            })
            if (!response.ok) {
                return { success: false, message: `请求失败: ${response.status}` }
            }

            const contentType =
                response.headers.get('content-type') || 'image/jpeg'
            const arrayBuffer = await response.arrayBuffer()
            const base64 = Buffer.from(arrayBuffer).toString('base64')
            return {
                success: true,
                data: { dataUrl: `data:${contentType};base64,${base64}` },
            }
        } catch (error: any) {
            const message =
                error instanceof Error ? error.message : '获取图片失败'
            return { success: false, message }
        }
    })

    // 检查配置是否存在
    ipcMain.handle('wechat:hasConfig', async () => {
        return await hasConfig()
    })

    // 保存配置
    ipcMain.handle('wechat:saveConfig', async (_event, config: WeChatConfig) => {
        await saveConfig(config)
        resetClient() // 重置客户端，下次使用时重新初始化
        return { success: true }
    })

    // 获取配置（用于回填）
    ipcMain.handle('wechat:getConfig', async () => {
        const config = await loadConfig()
        if (!config) {
            return { success: false }
        }
        return { success: true, data: config }
    })

    // 删除配置
    ipcMain.handle('wechat:deleteConfig', async () => {
        await deleteConfig()
        resetClient()
        return { success: true }
    })

    // 验证配置
    ipcMain.handle('wechat:verifyConfig', async () => {
        const client = await initializeClient()
        if (!client) {
            return { success: false, message: '请先配置微信公众号信息' }
        }

        try {
            await client.tokenManager.getAccessToken()
            return { success: true, message: '配置验证成功' }
        } catch (error: any) {
            const formatted = formatWeChatError(error)
            return {
                success: false,
                message: formatted.message,
                code: formatted.code,
            }
        }
    })

    // 上传封面图片
    ipcMain.handle(
        'wechat:uploadCover',
        async (_event, data: Uint8Array | Buffer, filename: string) => {
        const client = await initializeClient()
        if (!client) {
            throw new Error('请先配置微信公众号信息')
        }

        try {
            // 确保转换为 Buffer
            const buffer = Buffer.from(data)
            const result = await client.material.uploadImage(buffer, filename)
            return {
                success: true,
                data: {
                    mediaId: result.media_id,
                    url: result.url,
                },
            }
        } catch (error: any) {
            const formatted = formatWeChatError(error)
            return {
                success: false,
                message: formatted.message || '上传失败',
                code: formatted.code,
            }
        }
    })

    // 上传正文图片（批量）
    ipcMain.handle(
        'wechat:uploadArticleImages',
        async (
            _event,
            images: Array<{ id: string; filename: string; dataUrl: string }>,
        ) => {
            const client = await initializeClient()
            if (!client) {
                throw new Error('请先配置微信公众号信息')
            }

            const parseDataUrl = (dataUrl: string) => {
                const match = dataUrl.match(/^data:(.+?);base64,(.+)$/)
                if (!match) {
                    const commaIndex = dataUrl.indexOf(',')
                    if (commaIndex === -1) {
                        throw new Error('Invalid data URL')
                    }
                    return Buffer.from(dataUrl.slice(commaIndex + 1), 'base64')
                }
                return Buffer.from(match[2], 'base64')
            }

            try {
                const items = await mapWithConcurrency(
                    images,
                    3,
                    async (image) => {
                        const buffer = parseDataUrl(image.dataUrl)
                        const url = await client.material.uploadArticleImage(
                            buffer,
                            image.filename,
                        )
                        return { id: image.id, url }
                    },
                )
                return { success: true, data: { items } }
            } catch (error: any) {
                const formatted = formatWeChatError(error)
                return {
                    success: false,
                    message: formatted.message || '正文图片上传失败',
                    code: formatted.code,
                }
            }
        },
    )

    // 创建草稿
    ipcMain.handle(
        'wechat:createDraft',
        async (
            _event,
            data: {
                title: string
                author: string
                digest: string
                content: string
                contentSourceUrl?: string
                thumbMediaId: string
            },
        ) => {
            const client = await initializeClient()
            if (!client) {
                throw new Error('请先配置微信公众号信息')
            }

            try {
                const article: DraftArticle = {
                    title: data.title,
                    author: data.author,
                    digest: data.digest,
                    content: data.content,
                    content_source_url: data.contentSourceUrl,
                    thumb_media_id: data.thumbMediaId,
                    need_open_comment: 1,
                    only_fans_can_comment: 0,
                }

            const result = await client.draft.create([article])
            return {
                success: true,
                data: {
                    mediaId: result.media_id,
                },
            }
        } catch (error: any) {
            const formatted = formatWeChatError(error)
            return {
                success: false,
                message: formatted.message || '创建草稿失败',
                code: formatted.code,
            }
        }
    },
    )

    // 发布草稿
    ipcMain.handle('wechat:publishDraft', async (_event, mediaId: string) => {
        const client = await initializeClient()
        if (!client) {
            throw new Error('请先配置微信公众号信息')
        }

        try {
            const result = await client.publish.submit(mediaId)
            return {
                success: true,
                data: {
                    publishId: result.publish_id,
                    msgDataId: result.msg_data_id,
                },
            }
        } catch (error: any) {
            const formatted = formatWeChatError(error)
            return {
                success: false,
                message: formatted.message || '发布失败',
                code: formatted.code,
            }
        }
    })

    // 查询发布状态
    ipcMain.handle('wechat:getPublishStatus', async (_event, publishId: string) => {
        const client = await initializeClient()
        if (!client) {
            throw new Error('请先配置微信公众号信息')
        }

        try {
            const result = await client.publish.getStatus(publishId)
            return {
                success: true,
                data: {
                    publishStatus: result.publish_status,
                    articleId: result.article_id,
                    articleDetail: result.article_detail,
                },
            }
        } catch (error: any) {
            const formatted = formatWeChatError(error)
            return {
                success: false,
                message: formatted.message || '查询状态失败',
                code: formatted.code,
            }
        }
    })

    ipcMain.handle('wechat:getDraft', async (_event, mediaId: string) => {
        const client = await initializeClient()
        if (!client) {
            throw new Error('请先配置微信公众号信息')
        }

        try {
            const result = await client.draft.get(mediaId)
            return { success: true, data: { items: result } }
        } catch (error: any) {
            const formatted = formatWeChatError(error)
            return {
                success: false,
                message: formatted.message || '获取草稿失败',
                code: formatted.code,
            }
        }
    })

    ipcMain.handle(
        'wechat:updateDraft',
        async (
            _event,
            data: { mediaId: string; index: number; article: DraftArticle },
        ) => {
            const client = await initializeClient()
            if (!client) {
                throw new Error('请先配置微信公众号信息')
            }

            try {
                await client.draft.update(data.mediaId, data.index, data.article)
                return { success: true }
            } catch (error: any) {
                const formatted = formatWeChatError(error)
                return {
                    success: false,
                    message: formatted.message || '更新草稿失败',
                    code: formatted.code,
                }
            }
        },
    )

    ipcMain.handle('wechat:deleteDraft', async (_event, mediaId: string) => {
        const client = await initializeClient()
        if (!client) {
            throw new Error('请先配置微信公众号信息')
        }

        try {
            await client.draft.delete(mediaId)
            return { success: true }
        } catch (error: any) {
            const formatted = formatWeChatError(error)
            return {
                success: false,
                message: formatted.message || '删除草稿失败',
                code: formatted.code,
            }
        }
    })

    // 获取草稿列表
    ipcMain.handle('wechat:getDraftList', async (_event, offset = 0, count = 20) => {
        const client = await initializeClient()
        if (!client) {
            throw new Error('请先配置微信公众号信息')
        }

        try {
            const result = await client.draft.list(offset, count)
            return {
                success: true,
                data: {
                    totalCount: result.total_count,
                    itemCount: result.item_count,
                    items: result.item,
                },
            }
        } catch (error: any) {
            const formatted = formatWeChatError(error)
            return {
                success: false,
                message: formatted.message || '获取列表失败',
                code: formatted.code,
            }
        }
    })

    ipcMain.handle(
        'wechat:getPublishedList',
        async (_event, offset = 0, count = 20) => {
            const client = await initializeClient()
            if (!client) {
                throw new Error('请先配置微信公众号信息')
            }

            try {
                const result = await client.publish.list(offset, count)
                return {
                    success: true,
                    data: {
                        totalCount: result.total_count,
                        itemCount: result.item_count,
                        items: result.item,
                    },
                }
            } catch (error: any) {
                const formatted = formatWeChatError(error)
                return {
                    success: false,
                    message: formatted.message || '获取已发布列表失败',
                    code: formatted.code,
                }
            }
        },
    )

    ipcMain.handle(
        'wechat:deletePublished',
        async (_event, data: { articleId: string; index?: number }) => {
            const client = await initializeClient()
            if (!client) {
                throw new Error('请先配置微信公众号信息')
            }

            try {
                await client.publish.delete(data.articleId, data.index ?? 1)
                return { success: true }
            } catch (error: any) {
                const formatted = formatWeChatError(error)
                return {
                    success: false,
                    message: formatted.message || '删除已发布文章失败',
                    code: formatted.code,
                }
            }
        },
    )

    // 群发图文消息给所有关注者
    ipcMain.handle(
        'wechat:massSend',
        async (
            _event,
            data: {
                title: string
                author: string
                digest: string
                content: string
                contentSourceUrl?: string
                thumbMediaId: string
            },
        ) => {
            const client = await initializeClient()
            if (!client) {
                throw new Error('请先配置微信公众号信息')
            }

            try {
                // 1. 上传图文消息素材（用于群发）
                const newsResult = await client.mass.uploadNews([
                    {
                        title: data.title,
                        author: data.author,
                        digest: data.digest,
                        content: data.content,
                        content_source_url: data.contentSourceUrl,
                        thumb_media_id: data.thumbMediaId,
                        show_cover_pic: 1,
                    },
                ])

                // 2. 群发给所有关注者
            const sendResult = await client.mass.sendAll(newsResult.media_id, 1)

            return {
                success: true,
                data: {
                    msgId: sendResult.msg_id,
                    msgDataId: sendResult.msg_data_id,
                },
            }
        } catch (error: any) {
            const formatted = formatWeChatError(error)
            return {
                success: false,
                message: formatted.message || '群发失败',
                code: formatted.code,
            }
        }
    },
    )
}
