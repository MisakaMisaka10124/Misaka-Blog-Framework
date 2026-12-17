import { getConfig } from '../services/config';
import rateLimit from 'express-rate-limit';

/**
 * 创建通用数据接口限流中间件
 * 用于保护 GET 类数据读取接口，防止爬虫和 DDoS
 * 配置项来自 core_server_config.json 的 rate_limit.data_api
 */
export function createDataLimiter() {
  const config = getConfig();
  const { window_ms, max_requests, message } = config.rate_limit.data_api;

  return rateLimit({
    windowMs: window_ms,
    max: max_requests,
    message: { error: message },
    standardHeaders: true,
    legacyHeaders: false,
  });
}
