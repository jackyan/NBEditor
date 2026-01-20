import { WeChatApiResponse } from './config'

/**
 * 发布结果
 */
export interface PublishResult extends WeChatApiResponse {
    /** 发布任务的 id */
    publish_id: string
    /** 消息的数据 ID，该字段只有在群发图文消息时才会出现 */
    msg_data_id: string
}

/**
 * 发布状态
 * 0: 成功
 * 1: 发布中
 * 2: 原创失败
 * 3: 常规失败
 * 4: 平台审核不通过
 * 5: 成功后用户删除
 * 6: 成功后系统封禁
 */
export type PublishStatus = 0 | 1 | 2 | 3 | 4 | 5 | 6

/**
 * 文章详情
 */
export interface ArticleDetail {
    /** 文章数量 */
    count: number
    /** 文章列表 */
    item: Array<{
        /** 文章索引 */
        idx: number
        /** 文章链接 */
        article_url: string
    }>
}

/**
 * 获取发布状态结果
 */
export interface GetPublishStatusResult extends WeChatApiResponse {
    /** 发布任务的 id */
    publish_id: string
    /** 发布状态 */
    publish_status: PublishStatus
    /** 文章的 id */
    article_id?: string
    /** 文章详情 */
    article_detail?: ArticleDetail
    /** 当发布状态为0时（即成功）时，返回图文的 article_id，可用于"客服消息"场景 */
    fail_idx?: number[]
}

/**
 * 已发布文章列表项
 */
export interface PublishedArticleItem {
    /** 文章 ID */
    article_id: string
    /** 文章内容 */
    content: {
        news_item: Array<{
            title: string
            author: string
            digest: string
            content: string
            content_source_url: string
            thumb_media_id: string
            show_cover_pic: 0 | 1
            need_open_comment: 0 | 1
            only_fans_can_comment: 0 | 1
            url: string
        }>
    }
    /** 更新时间 */
    update_time: number
}

/**
 * 获取已发布文章列表结果
 */
export interface GetPublishedListResult extends WeChatApiResponse {
    /** 已发布文章总数 */
    total_count: number
    /** 本次调用获取的素材的数量 */
    item_count: number
    /** 已发布文章列表 */
    item: PublishedArticleItem[]
}
