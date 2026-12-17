import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import sharp from 'sharp'

export default defineConfig(async () => {
  // 使用原始光标生成浏览器原生支持的尺寸，内联后无需等待额外图片请求。
  const cursor = await sharp('public/images/cursor.png').resize(32, 32).png().toBuffer()
  return {
    define: {
      __CURSOR_URL__: JSON.stringify('url("data:image/png;base64,' + cursor.toString('base64') + '")'),
    },
    plugins: [vue()],
    build: {
      cssMinify: true,
    },
    server: {
      proxy: {
        '/api': {
          target: 'http://localhost:3000',
          changeOrigin: true
        },
        '^/images/(posts|backgrounds|avatars|friends|social|uploads)/': {
          target: 'http://localhost:3000',
          changeOrigin: true
        }
      }
    }
  }
})
