import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.join(__dirname, '../data');
const corePath = path.join(dataDir, 'config/core_server_config.json');
const languages = ['zh_cn', 'zh_hk', 'en_us'];
const langPath = (lang: string) => path.join(dataDir, 'langrage', `site_config_${lang}.json`);
const cache = new Map<string, Record<string, any>>();

function reload(file: string) {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('配置格式错误');
    cache.set(file, value);
  } catch (error: any) {
    if (error.code === 'ENOENT') cache.delete(file);
    else if (!cache.has(file)) throw error;
    else console.warn('配置解析失败，保留上一版本', path.basename(file));
  }
}

for (const file of [corePath, ...languages.map(langPath)]) {
  reload(file);
  // 兼容编辑器通过重命名替换文件，以及启动后才出现的语言配置。
  fs.watchFile(file, { interval: 1000, persistent: false }, () => reload(file));
}

export function getConfig() {
  const config = cache.get(corePath);
  if (!config) throw new Error('缺少 core_server_config.json');
  return config;
}

export function getSiteConfig(input: unknown) {
  const lang = typeof input === 'string' && languages.includes(input) ? input : 'zh_cn';
  return cache.get(langPath(lang)) ?? cache.get(langPath('zh_cn')) ??
    { siteTitle: 'Misaka Personal Web', welcomeMessage: 'Welcome!', navLinks: [] };
}

function save(file: string, value: Record<string, any>) {
  fs.writeFileSync(file, JSON.stringify(value, null, 2), { mode: 0o600 });
  cache.set(file, value);
}

export function saveConfig(config: Record<string, any>) {
  save(corePath, config);
}

export function updateSiteConfigs(updates: Record<string, any>) {
  for (const lang of languages) {
    const file = langPath(lang);
    if (lang === 'zh_cn' || cache.has(file)) save(file, { ...getSiteConfig(lang), ...updates });
  }
}
