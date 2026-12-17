import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const profiles = {
  avatar: { width: 256, maxBytes: 30_000 },
  background: { width: 1600, maxBytes: 150_000 },
  thumbnail: { width: 800, maxBytes: 90_000 },
  general: { width: 1920, maxBytes: 1024 * 1024 - 1 },
};

type Profile = keyof typeof profiles;

export async function encodeWebp(source: string, profile: Profile) {
  const { width, maxBytes } = profiles[profile];
  for (const [scale, quality] of [[1, 75], [1, 62], [0.85, 55], [0.65, 50], [0.45, 45]]) {
    const buffer = await sharp(source, { limitInputPixels: 64_000_000 })
      .rotate()
      .resize({ width: Math.round(width * scale), height: Math.round(width * scale * 2),
        fit: 'inside', withoutEnlargement: true })
      .webp({ quality })
      .toBuffer();
    if (buffer.length <= maxBytes) return buffer;
  }
  throw new Error('图片过大，请降低分辨率');
}

export async function compressUploadedImage(file: Express.Multer.File, profile: Profile = 'general') {
  if (profile === 'general' && /\.(gif|svg)$/i.test(file.filename) && file.size < profiles.general.maxBytes) return;
  const buffer = await encodeWebp(file.path, profile);
  const filename = path.parse(file.filename).name + '.webp';
  const destination = path.join(file.destination, filename);
  await fs.writeFile(destination, buffer);
  if (file.path !== destination) await fs.rm(file.path, { force: true });
  Object.assign(file, { filename, path: destination, mimetype: 'image/webp', size: buffer.length });
}

// 旧配置继续使用原路径，仅为前台按需生成衍生图，并合并并发请求。
const variants = new Map<string, { mtime: number; result: Promise<Buffer> }>();
export async function legacyWebp(file: string, profile: 'avatar' | 'background') {
  const { mtimeMs } = await fs.stat(file);
  const cached = variants.get(file);
  if (cached?.mtime === mtimeMs) return cached.result;
  if (variants.size >= 32) variants.delete(variants.keys().next().value!);
  const result = encodeWebp(file, profile);
  variants.set(file, { mtime: mtimeMs, result });
  try {
    return await result;
  } catch (error) {
    variants.delete(file);
    throw error;
  }
}
