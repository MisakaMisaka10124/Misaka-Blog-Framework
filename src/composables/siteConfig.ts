import axios from 'axios'
import { ref } from 'vue'

const requests = new Map<string, Promise<{ data: any }>>()
export const configUnavailable = ref(false)

function shared(url: string) {
  let request = requests.get(url)
  if (!request) {
    request = axios.get(url, { timeout: 10000 }).catch(error => {
      requests.delete(url)
      configUnavailable.value = true
      throw error
    })
    requests.set(url, request)
  }
  return request
}

export function getSiteConfig() {
  const lang = localStorage.getItem('site_lang') || 'zh_cn'
  return shared('/api/config?lang=' + encodeURIComponent(lang))
}

export function getServerConfig() {
  return shared('/api/server-config')
}

export function clearConfigCache() {
  requests.clear()
  configUnavailable.value = false
}

// 本地旧配置保留 JPEG/PNG 地址，衍生图失败时仍可加载原图。
export function optimizedImage(url: string) {
  return /^\/images\/(avatars|backgrounds)\/[\w-]+\.(jpe?g|png)$/i.test(url) ? url + '.webp' : url
}

export function fallbackImage(event: Event) {
  const image = event.target as HTMLImageElement
  if (/\.(jpe?g|png)\.webp$/i.test(image.src)) image.src = image.src.slice(0, -5)
}

export function publicLink(url: string) {
  try {
    const link = new URL(url, location.origin)
    if (['http:', 'https:', 'mailto:'].includes(link.protocol)) return link.href
  } catch {}
  return undefined
}
