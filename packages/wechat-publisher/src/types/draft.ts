import { WeChatApiResponse } from './config'

/**
 * 草稿文章
 */
export interface DraftArticle {
    /** 标题 */
    title: string
    /** 作者 */
    author?: string
    /** 图文消息的摘要 */
    digest?: string
    /** 图文消息的具体内容，支持HTML标签，必须少于2万字符，小于1M */
    content: string
    /** 图文消息的原文地址，即点击"阅读原文"后的URL */
    content_source_url?: string
    /** 图文消息的封面图片素材id（必须是永久mediaID） */
    thumb_media_id: string
    /** 是否打开评论，0不打开，1打开 */
    need_open_comment?: 0 | 1
    /** 是否粉丝才可评论，0所有人可评论，1粉丝才可评论 */
    only_fans_can_comment?: 0 | 1
    /** 是否显示封面，0为不显示，1为显示 */
    show_cover_pic?: 0 | 1
}

/**
 * 创建草稿结果
 */
export interface CreateDraftResult extends WeChatApiResponse {
    /** 草稿的 media_id */
    media_id: string
}

/**
 * 获取草稿结果
 */
export interface GetDraftResult extends WeChatApiResponse {
    /** 图文消息列表 */
    news_item: DraftArticle[]
}

/**
 * 草稿列表项
 */
export interface DraftListItem {
    /** 草稿的 media_id */
    media_id: string
    /** 草稿内容 */
    content: {
        news_item: DraftArticle[]
    }
    /** 更新时间 */
    update_time: number
}

/**
 * 获取草稿列表结果
 */
export interface GetDraftListResult extends WeChatApiResponse {
    /** 草稿总数量 */
    total_count: number
    /** 本次调用获取的素材的数量 */
    item_count: number
    /** 草稿列表 */
    item: DraftListItem[]
}
