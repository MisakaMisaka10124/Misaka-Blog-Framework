import { legacyWebp } from './utils/image_compression';
import { getConfig, getSiteConfig } from './services/config';
import { publicJson } from './utils/cache';
import express from 'express';
import fs from 'fs';
import path from 'path';
import swaggerUi from 'swagger-ui-express';
import swaggerJsdoc from 'swagger-jsdoc';
import apiRouter from './routes/index';
import { buildIndex } from './services/post_index';
import { syncAllTags } from './services/tag';
import { initSiteStats } from './services/site_stats';

const app = express();
app.set('trust proxy', 1);
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
app.use(express.json({ limit: '5mb' }));

const serverConfig = getConfig();
const docsEnabled = process.env.NODE_ENV !== 'production' && process.env.ENABLE_SWAGGER === 'true';

// Swagger
const swaggerOptions: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Misaka API Documentation',
      version: JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8')).version,
      description: '个人网站后端 API 文档',
    },
    servers: [
      {
        url: `http://localhost:${serverConfig.server.port}`,
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
  },
  apis: [path.join(__dirname, './routes/*.ts'), path.join(__dirname, './index.ts')],
};

if (docsEnabled) {
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerJsdoc(swaggerOptions)));
} else {
  app.use('/api-docs', (_req, res) => res.sendStatus(404));
}

/**
 * @openapi
 * /api/config:
 *   get:
 *     tags: [System]
 *     summary: 获取网站完整配置
 *     description: 从语言配置文件加载站点标题、导航、社交链接、英雄区、友链等全部前端可配置字段
 *     responses:
 *       200:
 *         description: 成功获取配置
 */
app.get('/api/config', (req, res) => {
  publicJson(req, res, getSiteConfig(req.query.lang));
});

/**
 * @openapi
 * /api/server-config:
 *   get:
 *     tags: [System]
 *     summary: 获取服务器配置
 *     description: 返回前端需要的服务器配置参数（不含敏感信息）
 *     responses:
 *       200:
 *         description: 成功获取服务器配置
 */
app.get('/api/server-config', (req, res) => {
  try {
    const config = getConfig();
    // 只返回前端需要的非敏感配置
    const publicConfig: Record<string, any> = {};

    if (config.display) publicConfig.display = config.display;
    if (config.imageCompression) publicConfig.imageCompression = config.imageCompression;
    if (config.hero) publicConfig.hero = config.hero;
    if (config.defaults) publicConfig.defaults = config.defaults;
    if (config.fallbackImages) publicConfig.fallbackImages = config.fallbackImages;

    publicJson(req, res, publicConfig);
  } catch (e) {
    res.status(500).json({ error: '服务器配置读取失败' });
  }
});

/**
 * @openapi
 * /api/friendlinks:
 *   get:
 *     tags: [System]
 *     summary: 获取友情链接列表
 *     description: 从语言配置文件中提取友链数据
 *     responses:
 *       200:
 *         description: 成功获取友链列表
 */
app.get('/api/friendlinks', (req, res) => {
  publicJson(req, res, { friendLinks: getSiteConfig(req.query.lang).friendLinks || [] });
});

function setHtmlCache(res: express.Response) {
  res.set('Cache-Control', 'public, max-age=0, s-maxage=60');
  res.set('Cloudflare-CDN-Cache-Control', 'public, max-age=60, stale-while-revalidate=600');
}
const imageStaticOptions = {
  index: false as const,
  redirect: false,
  setHeaders(res: express.Response, file: string) {
    const versioned = /^\d{12,}-/.test(path.basename(file));
    res.set('Cache-Control', versioned ? 'public, max-age=2592000' : 'public, max-age=86400, stale-while-revalidate=604800');
    res.set('X-Content-Type-Options', 'nosniff');
    if (/\.svg$/i.test(file)) res.set('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'");
  },
};
app.use('/images', (req, res, next) => {
  try {
    if (!/\.(?:jpe?g|png|gif|webp|svg|avif|tiff?|bmp|ico)$/i.test(decodeURIComponent(req.path))) {
      return res.sendStatus(404);
    }
    next();
  } catch {
    res.sendStatus(400);
  }
});
app.use('/images/posts', express.static(path.join(__dirname, './data/posts'), imageStaticOptions));

app.get('/images/:kind/:name.webp', async (req, res, next) => {
  const { kind, name } = req.params;
  if (!['avatars', 'backgrounds'].includes(kind) || !/^[\w-]+\.(?:jpe?g|png)$/i.test(name)) return next();
  try {
    const source = path.join(__dirname, 'data/images', kind, name);
    const buffer = await legacyWebp(source, kind === 'avatars' ? 'avatar' : 'background');
    imageStaticOptions.setHeaders(res, source);
    res.type('webp').send(buffer);
  } catch {
    res.sendStatus(404);
  }
});

// 静态文件：所有可修改图片统一存放在 data/images/
app.use('/images/backgrounds', express.static(path.join(__dirname, './data/images/backgrounds'), imageStaticOptions));
app.use('/images/avatars', express.static(path.join(__dirname, './data/images/avatars'), imageStaticOptions));
app.use('/images/friends', express.static(path.join(__dirname, './data/images/friends'), imageStaticOptions));
app.use('/images/social', express.static(path.join(__dirname, './data/images/social'), imageStaticOptions));
app.use('/images/uploads', express.static(path.join(__dirname, './data/images/uploads'), imageStaticOptions));

// 静态文件：兜底（favicon、cursor 等框架级静态资源）
app.use('/images', express.static(path.join(__dirname, '../dist/images'), imageStaticOptions));

// API 路由
app.use('/api', apiRouter);
const apiError: express.ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.code === 'LIMIT_FILE_SIZE' ? 413 :
    error.name === 'MulterError' ? 400 : error.status || 500;
  res.status(status).json({ error: status === 413 ? '上传数据过大' : status === 400 ? '请求格式错误' : '请求处理失败' });
};
app.use('/api', apiError);
app.use(['/api', '/images'], (_req, res) => res.sendStatus(404));

// 前端静态文件（生产模式）
const distPath = path.join(__dirname, '../dist');
if (fs.existsSync(distPath)) {
  const assetsPath = `${path.join(distPath, 'assets')}${path.sep}`;
  app.use(express.static(distPath, {
    setHeaders(res, filePath) {
      if (filePath.startsWith(assetsPath)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (path.basename(filePath) === 'index.html') {
        setHtmlCache(res);
      } else if (/\.(?:ico|svg|png|jpe?g|gif|webp|avif|woff2?)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
      }
    },
  }));
  app.use('/assets', (_req, res) => res.sendStatus(404));
  // SPA 回退：非 API、非图片、非文档的路由都返回 index.html
  app.get('/{*path}', (req, res) => {
    setHtmlCache(res);
    res.sendFile(path.join(distPath, 'index.html'));
  });
  console.log(`Frontend served from: ${distPath}`);
}

const port = serverConfig.server.port;
export const server = app.listen(port, serverConfig.server.host, () => {
  const address = server.address();
  const boundPort = typeof address === 'object' && address ? address.port : port;
  console.log(`Server running on http://localhost:${boundPort}`);
  if (docsEnabled) console.log(`Swagger Docs: http://localhost:${port}/api-docs`);

  // 启动时构建文章索引并同步标签
  try {
    const index = buildIndex();
    syncAllTags(index.posts);
    console.log(`Post index built: ${index.posts.length} posts found`);
  } catch (e) {
    console.log('Post index build skipped (no posts directory or empty)');
  }

  // 初始化站点统计
  try {
    const stats = initSiteStats();
    console.log(`Site stats initialized: ${stats.totalPosts} posts, ${stats.totalTags} tags`);
  } catch (e) {
    console.log('Site stats initialization skipped');
  }

});
