# @wemd/wechat-publisher

微信公众号 API 客户端库，提供完整的 TypeScript 类型支持。

## 功能特性

- ✅ **完整的 TypeScript 支持** - 所有 API 都有完整的类型定义
- ✅ **自动 Token 管理** - 自动获取、缓存和刷新 access_token
- ✅ **素材管理** - 上传图片、视频等素材
- ✅ **草稿管理** - 创建、更新、删除草稿
- ✅ **发布功能** - 发布草稿并跟踪状态
- ✅ **错误处理** - 统一的错误处理机制

## 安装

```bash
pnpm add @wemd/wechat-publisher
```

## 快速开始

```typescript
import { WeChatClient } from "@wemd/wechat-publisher";

// 创建客户端
const client = new WeChatClient({
  appId: "your_app_id",
  appSecret: "your_app_secret",
});

// 或者
const client = new WeChatClient("your_app_id", "your_app_secret");

// 1. 上传封面图片
const coverResult = await client.material.uploadImage(imageBuffer, "cover.jpg");

// 2. 创建草稿
const draftResult = await client.draft.create([
  {
    title: "文章标题",
    author: "作者",
    digest: "文章摘要",
    content: "<p>文章HTML内容</p>",
    thumb_media_id: coverResult.media_id,
  },
]);

// 3. 发布草稿
const publishResult = await client.publish.submit(draftResult.media_id);

// 4. 查询发布状态
const status = await client.publish.getStatus(publishResult.publish_id);
console.log("发布状态:", status.publish_status);
```

## API 文档

### WeChatClient

主客户端，提供所有 API 的访问入口。

```typescript
const client = new WeChatClient(appId, appSecret);

// 访问各个 API
client.material; // 素材管理
client.draft; // 草稿管理
client.publish; // 发布管理
client.tokenManager; // Token 管理
```

### MaterialAPI

素材管理 API。

```typescript
// 上传永久图片素材（用于封面）
const result = await client.material.uploadImage(buffer, "image.jpg");
// 返回: { media_id: string, url: string }

// 上传图文消息内的图片
const url = await client.material.uploadArticleImage(buffer, "image.jpg");

// 删除素材
await client.material.deleteMaterial(mediaId);
```

### DraftAPI

草稿管理 API。

```typescript
// 创建草稿
const draft = await client.draft.create([
  {
    title: "标题",
    author: "作者",
    digest: "摘要",
    content: "HTML内容",
    thumb_media_id: "media_id",
  },
]);

// 获取草稿
const articles = await client.draft.get(mediaId);

// 更新草稿
await client.draft.update(mediaId, 0, updatedArticle);

// 删除草稿
await client.draft.delete(mediaId);

// 获取草稿列表
const list = await client.draft.list(0, 20);

// 获取草稿总数
const count = await client.draft.count();
```

### PublishAPI

发布管理 API。

```typescript
// 发布草稿
const result = await client.publish.submit(mediaId);
// 返回: { publish_id: string, msg_data_id: string }

// 查询发布状态
const status = await client.publish.getStatus(publishId);
// publish_status: 0=成功, 1=发布中, 2=原创失败, 3=常规失败...

// 删除已发布文章
await client.publish.delete(articleId, 1);

// 获取已发布文章列表
const published = await client.publish.list(0, 20);
```

## 错误处理

```typescript
import { WeChatError } from '@wemd/wechat-publisher'

try {
  await client.draft.create([...])
} catch (error) {
  if (error instanceof WeChatError) {
    console.error(`微信错误 [${error.errcode}]: ${error.errmsg}`)

    // 检查特定错误
    if (error.isTokenExpired()) {
      // Token 过期，会自动刷新
    }
    if (error.isRateLimitError()) {
      // 调用频率超限
    }
  }
}
```

## 开发

```bash
# 安装依赖
pnpm install

# 构建
pnpm build

# 开发模式（监听文件变化）
pnpm dev
```

## License

MIT
