import type { Request, Response } from 'express';

// 私有、错误、限流响应沿用默认的 no-store。Express 自动处理 ETag 和条件请求。
export function publicJson(req: Request, res: Response, value: unknown) {
  if (!req.headers.authorization) {
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.removeHeader('RateLimit-Remaining');
    res.removeHeader('RateLimit-Reset');
  }
  return res.json(value);
}
