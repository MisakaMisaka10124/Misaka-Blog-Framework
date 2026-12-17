import { getConfig } from '../services/config';
import jwt from 'jsonwebtoken';

/**
 * JWT 认证中间件
 * - 检查 Authorization: Bearer <token>
 * - 验证签名和过期时间
 * - 通过后将 payload 写入 req.user
 */
export function verifyToken(req: any, res: any, next: any) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: '未提供认证令牌' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const secret = getConfig().jwt.secret;
    if (!secret || secret === 'YOUR_JWT_SECRET_HERE') return res.status(503).json({ error: '请配置 JWT 密钥' });
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
    req.user = payload;
    next();
  } catch (e: any) {
    if (e.name === 'TokenExpiredError') {
      return res.status(401).json({ error: '令牌已过期，请重新登录' });
    }
    return res.status(401).json({ error: '令牌无效' });
  }
}
