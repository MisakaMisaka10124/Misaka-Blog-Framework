<template>
  <div class="app-layout" :style="{ '--site-cursor': cursorUrl }">
    <!-- 背景系统 -->
    <div class="bg-system">
      <Transition name="bg-fade">
      <img
        v-if="ready && backgrounds[activeBgIndex]"
        :key="backgrounds[activeBgIndex]"
        :src="optimizedImage(backgrounds[activeBgIndex])"
        @error="fallbackImage" decoding="async"
        class="bg-system__image active"
        fetchpriority="high"
        alt=""
      />
      </Transition>
    </div>
    <div class="glass-overlay"></div>

    <!-- 导航栏 -->
    <Navbar :nav-links="siteConfig.navLinks" :site-title="siteConfig.siteTitle" />

    <!-- 主内容 -->
    <main class="main-content">
      <LoadError v-if="configUnavailable" @retry="reload">配置加载失败，正在使用默认设置</LoadError>
      <router-view />
    </main>

    <!-- 页脚 -->
    <Footer :copyright="siteConfig.footer?.copyright" :icp="siteConfig.footer?.icp" />
  </div>
</template>

<script setup lang="ts">
import LoadError from '../components/LoadError.vue'
import { getSiteConfig, getServerConfig, configUnavailable, optimizedImage, fallbackImage } from '../composables/siteConfig'
import { ref, onMounted, onUnmounted } from 'vue'
import Navbar from './Navbar.vue'
import Footer from './Footer.vue'

interface NavLink {
  label: string
  path: string
}

interface HeroConfig {
  backgroundMode?: 'static' | 'timeOfDay' | 'rotation'
  staticBackground?: string
  backgroundImages?: string[]
  backgroundTimeRanges?: {
    morning: number[]
    noon: number[]
    evening: number[]
    night: number[]
  }
  backgroundRotationInterval?: number
}

interface SiteConfig {
  siteTitle: string
  welcomeMessage: string
  navLinks: NavLink[]
  footer?: { copyright?: string; icp?: string }
  hero?: HeroConfig
  [key: string]: any
}

interface ServerConfig {
  hero?: {
    backgroundMode?: string
    staticBackground?: string
    backgroundTimeRanges?: {
      morning: number[]
      noon: number[]
      evening: number[]
      night: number[]
    }
    backgroundRotationInterval?: number
    backgroundCheckInterval?: number
  }
  fallbackImages?: {
    heroBackgrounds?: {
      default: string[]
      custom: string[]
    }
  }
}

const siteConfig = ref<SiteConfig>({
  siteTitle: 'Misaka',
  welcomeMessage: '',
  navLinks: [],
})

const backgrounds = ref<string[]>([
  '/images/backgrounds/morning.jpg',
  '/images/backgrounds/noon.jpg',
  '/images/backgrounds/evening.jpg',
  '/images/backgrounds/night.jpg',
])

const activeBgIndex = ref(0)
const cursorUrl = __CURSOR_URL__
const ready = ref(false)
const reload = () => window.location.reload()
const backgroundMode = ref<'static' | 'timeOfDay' | 'rotation'>('timeOfDay')
const backgroundRotationInterval = ref(300000)
const backgroundCheckInterval = ref(60000)
const backgroundTimeRanges = ref({
  morning: [5, 11],
  noon: [11, 16],
  evening: [16, 22],
  night: [22, 5]
})

// 根据时间选择背景（时间段模式）
function updateBackgroundByTime() {
  if (!backgrounds.value.length) return
  const hour = new Date().getHours()
  const ranges = backgroundTimeRanges.value
  let index = 3

  if (hour >= ranges.morning[0] && hour < ranges.morning[1]) {
    index = 0
  } else if (hour >= ranges.noon[0] && hour < ranges.noon[1]) {
    index = 1
  } else if (hour >= ranges.evening[0] && hour < ranges.evening[1]) {
    index = 2
  }
  activeBgIndex.value = Math.min(index, backgrounds.value.length - 1)
}

// 轮换模式：切换到下一张背景
function rotateBackground() {
  if (backgrounds.value.length > 0) {
    activeBgIndex.value = (activeBgIndex.value + 1) % backgrounds.value.length
  }
}

// 更新背景（根据模式）
function updateBackground() {
  switch (backgroundMode.value) {
    case 'static':
      // 静态模式：只显示第一张
      activeBgIndex.value = 0
      break
    case 'timeOfDay':
      // 时间段模式：根据时间切换
      updateBackgroundByTime()
      break
    case 'rotation':
      // 轮换模式：自动切换
      rotateBackground()
      break
  }
}

// 加载配置
async function loadConfig() {
  try {
    const [configRes, serverConfigRes] = await Promise.all([
      getSiteConfig().catch(() => ({ data: siteConfig.value })),
      getServerConfig().catch(() => ({ data: {} }))
    ])

    siteConfig.value = { ...siteConfig.value, ...configRes.data }

    // 加载语言配置中的背景图片
    if (configRes.data.hero?.backgroundImages?.length) {
      backgrounds.value = configRes.data.hero.backgroundImages
    }

    // 加载服务器配置
    const serverConfig: ServerConfig = serverConfigRes.data

    if (serverConfig.hero) {
      if (serverConfig.hero.backgroundMode) {
        backgroundMode.value = serverConfig.hero.backgroundMode as any
      }
      if (serverConfig.hero.backgroundTimeRanges) {
        backgroundTimeRanges.value = serverConfig.hero.backgroundTimeRanges
      }
      if (serverConfig.hero.backgroundRotationInterval) {
        backgroundRotationInterval.value = serverConfig.hero.backgroundRotationInterval
      }
      if (serverConfig.hero.backgroundCheckInterval) {
        backgroundCheckInterval.value = serverConfig.hero.backgroundCheckInterval
      }

      // 静态模式：使用配置的静态背景
      if (backgroundMode.value === 'static' && serverConfig.hero.staticBackground) {
        backgrounds.value = [serverConfig.hero.staticBackground]
      }
    }

    // 加载自定义背景图片
    if (serverConfig.fallbackImages?.heroBackgrounds?.custom?.length) {
      backgrounds.value = [
        ...backgrounds.value,
        ...serverConfig.fallbackImages.heroBackgrounds.custom
      ]
    }
  } catch (e) {
    console.warn('Failed to load site config:', e)
  }
}

let bgInterval: ReturnType<typeof setInterval>
let disposed = false
let preload: HTMLLinkElement | undefined

onMounted(async () => {
  await loadConfig()
  if (disposed) return
  if (backgroundMode.value === 'timeOfDay') updateBackgroundByTime()
  const current = backgrounds.value[activeBgIndex.value]
  if (current) {
    preload = document.createElement('link')
    preload.rel = 'preload'
    preload.as = 'image'
    preload.href = optimizedImage(current)
    document.head.appendChild(preload)
  }
  ready.value = true
  if (backgroundMode.value === 'rotation') {
    bgInterval = setInterval(updateBackground, backgroundRotationInterval.value)
  } else if (backgroundMode.value === 'timeOfDay') {
    bgInterval = setInterval(updateBackground, backgroundCheckInterval.value)
  }
})

onUnmounted(() => {
  disposed = true
  clearInterval(bgInterval)
  preload?.remove()
})
</script>

<style>
.app-layout {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  /* 图片不可用时由浏览器自动恢复系统光标。 */
  cursor: var(--site-cursor) 0 0, auto;
}

.bg-fade-enter-active,
.bg-fade-leave-active {
  transition: opacity 1.5s ease-in-out;
}

.bg-fade-enter-from,
.bg-fade-leave-to {
  opacity: 0;
}

.app-layout :is(a, button, [role="button"], label, select, .navbar__lang):not(:disabled) {
  cursor: var(--site-cursor) 0 0, pointer;
}

.app-layout :is(textarea, input[type="text"], [contenteditable="true"]) {
  cursor: text;
}
</style>

