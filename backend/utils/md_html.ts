import { Marked } from 'marked';
import { markedHighlight } from 'marked-highlight';
import sanitizeHtml from 'sanitize-html';
import { parsePost } from './frontmatter';
import hljs from 'highlight.js/lib/common';

const marked = new Marked(
    markedHighlight({
        langPrefix: 'hljs language-',
        highlight(code: string, lang: string) {
            if (lang && hljs.getLanguage(lang)) {
                return hljs.highlight(code, { language: lang }).value;
            }
            return hljs.highlightAuto(code).value;
        },
    }),
    { gfm: true, breaks: true },
);

/**
 * @param markdown 原始文本（含 frontmatter）
 */
export const renderMarkdown = async (markdown: string) => {
    if (!markdown) return '';

    // 剥离 frontmatter
    const { content } = parsePost(markdown);

    // 异步解析
    return sanitizeHtml(await marked.parse(content), {
        allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'del', 'details', 'summary', 'input'],
        allowedAttributes: {
            a: ['href', 'title'],
            img: ['src', 'alt', 'title', 'width', 'height', 'loading', 'decoding'],
            code: ['class'], span: ['class'], ol: ['start'],
            th: ['align'], td: ['align'], input: ['type', 'disabled', 'checked'],
        },
        transformTags: {
            img: sanitizeHtml.simpleTransform('img', { loading: 'lazy', decoding: 'async' }),
            input: sanitizeHtml.simpleTransform('input', { type: 'checkbox', disabled: '' }),
        },
    });
};
