import { load, JSON_SCHEMA } from 'js-yaml';

// 只解析 YAML 数据，不允许文档头选择可执行的解析器。
export function parsePost(markdown: string) {
  if (!/^\uFEFF?---/.test(markdown)) return { data: {}, content: markdown };
  const match = /^\uFEFF?---[ \t]*(?:ya?ml|json)?[ \t]*\r?\n([\s\S]*?)^---[ \t]*\r?$/m.exec(markdown);
  if (!match || match.index !== 0) return { data: {}, content: markdown };
  const data = load(match[1], { schema: JSON_SCHEMA });
  return {
    data: data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : {},
    content: markdown.slice(match[0].length),
  };
}
