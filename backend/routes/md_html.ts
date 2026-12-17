import { verifyToken } from '../middleware/auth';
import { createDataLimiter } from '../utils/rate_limit';
import { Router } from 'express';
import { renderMarkdown } from '../utils/md_html';

const router = Router();

/**
 * @openapi
 * /api/md/render:
 *   post:
 *     tags: [Tools]
 *     summary: Markdown 渲染接口
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               markdown:
 *                 type: string
 *     responses:
 *       200:
 *         description: 成功返回渲染后的 HTML
 */
router.post('/render', verifyToken, createDataLimiter(), async (req, res) => {
    const { markdown } = req.body ?? {};
    if (typeof markdown !== 'string' || !markdown) return res.status(400).json({ error: '请输入Markdown内容' });

    try {
        const html = await renderMarkdown(markdown);
        res.json({ html });
    } catch (e) {
        res.status(500).json({ error: '渲染失败' });
    }
});

export default router;
