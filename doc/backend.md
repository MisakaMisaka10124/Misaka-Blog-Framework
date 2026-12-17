# 后端开发文档

## 技术架构

- **运行时**: Node.js + TypeScript (tsx)
- **框架**: Express 5
- **认证**: JWT (JSON Web Token)
- **存储**: 文件系统 (JSON + Markdown)

## 目录结构

```
backend/
├── index.ts                # 服务入口
├── routes/                 # API 路由
│   ├── index.ts            # 路由聚合器
│   ├── posts.ts            # 文章 CRUD + 搜索 + 图片上传
│   ├── tags.ts             # 标签查询
│   ├── admin.ts            # 后台管理 API
│   ├── login.ts            # 登录认证
│   ├── visitor.ts          # 访客统计
│   ├── md_html.ts          # Markdown 渲染
│   └── ai_chat.ts          # AI 聊天（预留）
├── services/               # 业务逻辑层
│   ├── post_index.ts       # 文章索引管理
│   ├── tag.ts              # 标签索引管理
│   └── visitor.ts          # 访客统计服务
├── middleware/              # 中间件
│   └── auth.ts             # JWT 认证中间件
├── utils/                  # 工具函数
│   ├── slug.ts             # 哈希 slug 生成器
│   ├── image_compression.ts # 上传图片服务端压缩
│   ├── md_html.ts          # Markdown 渲染器
│   ├── rate_limit.ts       # 通用限流中间件
│   └── verify.ts           # 验证码生成
├── types/                  # TypeScript 类型定义
└── data/                   # 数据目录（所有可编辑内容）
    ├── config/             # 配置文件
    │   ├── core_server_config.json
    ├── langrage/           # 多语言站点配置
    ├── images/             # 可修改图片
    │   ├── avatars/        # 头像
    │   ├── backgrounds/    # 背景图
    │   ├── friends/        # 友链头像
    │   ├── social/         # 社交图标 SVG
    │   └── uploads/        # 通用上传
    └── posts/              # 文章存储
        ├── post_index.json # 文章索引（自动生成）
        ├── YYYY-MM/*.md    # 按月份存放的 Markdown 文件
        ├── tags/            # 标签索引（自动生成）
        └── images/         # 文章图片（按 slug 分目录）
```

## 启动流程

1. 读取 `core_server_config.json` 获取端口和路径配置
2. 初始化 Express 应用，设置 trust proxy，加载中间件
3. 仅在非生产环境且设置 `ENABLE_SWAGGER=true` 时启用 `/api-docs`
4. 挂载静态文件服务（`/images/backgrounds`、`/images/avatars`、`/images/friends`、`/images/social`、`/images/posts`、`/images/uploads`）
5. 挂载 API 路由 (`/api`)
6. 检测 `dist/` 目录，存在则挂载前端静态文件 + SPA 回退
7. 启动 HTTP 服务器
8. 构建文章索引 (`buildIndex`)
9. 同步标签索引 (`syncAllTags`)

## 核心模块

### 1. Slug 生成器 (slug.ts)

基于文件名 + 时间戳的 SHA-256 哈希，取前 8 位十六进制字符。

```typescript
export function generateSlug(filename: string): string {
  const timestamp = Date.now().toString();
  const raw = `${filename}-${timestamp}`;
  return crypto.createHash('sha256').update(raw).digest('hex').substring(0, 8);
}
```

### 2. 文章索引 (post_index.ts)

**PostMeta 结构**:
```typescript
interface PostMeta {
  slug: string;        // 哈希 slug
  title: string;       // 标题（frontmatter > H1 > slug）
  summary: string;     // 简介（frontmatter > 正文前 200 字）
  cover: string;       // 封面图 URL
  thumbnail?: string;  // 新上传的封面缩略图
  tags: string[];      // 标签数组
  date: string;        // 日期
  wordCount: number;   // 字数
  readTime: string;    // 阅读时间
}
```

**核心函数**:
- `scanPosts()`: 扫描所有 .md 文件，提取元数据，按日期降序 + 文件修改时间降序排列
- `buildIndex()`: 构建全局索引并写入 JSON
- `readIndex()`: 从内存缓存读取索引；文件变化时重新加载，不存在则构建
- `addOrUpdatePost(slug)`: 增量更新单篇文章（同日期按 mtime 排序）
- `removePost(slug)`: 从索引中移除文章

### 3. 标签系统 (tag.ts)

每个标签一个 JSON 文件，存储在 `data/posts/tags/` 目录。

**核心函数**:
- `syncTagsForPost(slug, newTags, oldTags)`: 增量同步标签
- `syncAllTags(posts)`: 启动时从索引重建全部标签
- `getAllTags()`: 获取所有标签及文章数量

### 4. 限流中间件 (rate_limit.ts)

通用数据接口限流，基于 `express-rate-limit`，配置来自 `core_server_config.json` 的 `rate_limit.data_api`。

```typescript
export function createDataLimiter() {
  const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  const { window_ms, max_requests, message } = config.rate_limit.data_api;
  return rateLimit({ windowMs: window_ms, max: max_requests, message: { error: message } });
}
```

应用于所有 GET 数据读取接口（posts/tags 的查询类 API），写入类接口和已有独立限流的接口除外。

### 5. 访客统计 (services/visitor.ts)

JSON 文件存储（`config/visitor_stats.json`），同一 IP 同一天只计一次。

- `recordVisit(ip)`: 记录访问，返回今日/总访客数
- `getCountryCode(ip)`: 调用 ip-api.com 获取国家代码（用于国旗显示）
- 自动清理 30 天前的 IP 记录

### 6. JWT 认证中间件 (middleware/auth.ts)

共享的 `verifyToken` 中间件，校验 Authorization 头中的 Bearer Token。

```typescript
export function verifyToken(req, res, next) {
  // 校验 JWT，解析 payload 到 req.user
  // 过期返回 401 + 令牌已过期
  // 无效返回 401 + 令牌无效
}
```

### 7. 图片管理

**核心函数**:
- `compressUploadedImage(file)`: 使用 Sharp 生成 WebP。头像最大宽度 256px、30KB，背景最大宽度 1600px、150KB，新封面附带最大宽度 800px 的列表缩略图
- `moveImageToSlugDir(tempPath, slug, filename)`: 移动图片到 slug 目录
- `removeImageDir(slug)`: 删除 slug 对应的图片目录
- `writeFrontmatterField(slug, field, value)`: 写入 frontmatter 字段

单张上传上限为 50 MB，超限返回 413。普通图片压缩至 1 MB 以内。一般用途的小型 GIF 和 SVG 可保留原格式，头像和背景统一输出静态 WebP。旧版 JPEG、PNG 头像和背景可在原路径后追加 `.webp` 按需请求衍生图。

## API 路由

### POST /api/posts/upload

上传 Markdown 文章 + 可选封面图。

- 自动生成哈希 slug
- 封面图移动到 `images/{slug}/` 并写入 frontmatter
- `_temp` 目录图片移动到 slug 目录，md 中的 `_temp` URL 自动替换为真实 URL
- 更新索引，同步标签

### POST /api/posts/upload-image

上传文章内图片到指定 slug 目录。

- 参数: `image`（文件）、`slug`（文章 slug）
- 服务器生成带时间戳和 UUID 的新文件名
- 返回: `{ url, filename }`

### PUT /api/posts/:slug

更新文章内容和可选封面。

- 支持 multipart/form-data（有封面时）和 JSON（无封面时）
- 条件性 multer 中间件
- 更新索引，增量同步标签

### DELETE /api/posts/:slug

删除文章、图片目录并清理索引。

### GET /api/posts/search

搜索文章，支持 `q`（关键字）和 `tag`（标签）参数。

### GET /api/posts/index

返回所有文章元数据列表。

### GET /api/posts/:slug

返回指定文章的 Markdown 原文和元数据。添加 `?render=1` 时只返回渲染后的 HTML 和元数据，减少文章详情页的请求往返与响应体积。

### GET /api/tags

返回所有标签及文章数量。

### GET /api/tags/:tag

返回标签下的文章列表。

### 后台管理 API（/api/admin/）

所有 admin 路由需要 JWT 认证。

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/admin/config` | 获取站点配置 |
| PUT | `/api/admin/config` | 更新单个字段 |
| PUT | `/api/admin/config/batch` | 批量更新字段 |
| GET | `/api/admin/friends` | 获取友链列表 |
| PUT | `/api/admin/friends` | 更新友链列表 |
| GET | `/api/admin/social` | 获取社交媒体列表 |
| PUT | `/api/admin/social` | 更新社交媒体列表 |
| GET | `/api/admin/social/icons` | 获取可用社交图标 |
| PUT | `/api/admin/server-config` | 更新服务器配置 |
| POST | `/api/admin/upload/:type` | 上传图片（avatar/friends/social） |

配置更新会同步写入所有语言文件。图片上传到 `data/images/` 对应子目录，返回 `/images/{type}/url`。

### GET /api/captcha

生成 SVG 验证码，返回 `{ id, data }`。

### POST /api/login

验证用户名、密码和验证码，返回 JWT。

### POST /api/md/render

仅供带 JWT 的编辑器预览使用，受数据接口限流。文章详情和预览均只解析数据型 frontmatter，在高亮后过滤 HTML。

### GET /api/visitor/record

记录访问并返回访客信息和站点统计。

- 优先从 `cf-connecting-ip` 头获取真实客户端 IP（兼容 Cloudflare CDN），回退至 `req.ip`
- 记录当前 IP（同一天同一 IP 只计一次）
- 调用 ip-api.com 获取国家代码
- 统计今日更新文章数（从索引 date 字段）
- 返回: `{ ip, countryCode, todayVisitors, totalVisitors, todayPosts }`
- 限流: 受 `rate_limit.data_api` 配置约束

### GET /api/visitor/stats

只读返回今日和累计访客数，不记录新的访问。

### GET /api/visitor/site-stats

返回后台仪表盘使用的完整预计算统计数据。

## 认证机制

- JWT 令牌，过期时间 24 小时
- `verifyToken` 中间件校验
- svg-captcha 一次性验证码

## 错误处理

- 400: 请求参数错误
- 401: 未认证
- 404: 资源不存在
- 500: 服务器内部错误
