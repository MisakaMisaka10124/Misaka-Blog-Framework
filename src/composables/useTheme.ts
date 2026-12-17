import { ref } from 'vue'

const isDark = ref(true)

// highlight.js 主题样式元素
let hljsStyleEl: HTMLLinkElement | null = null

export async function loadHljsTheme(): Promise<void> {
  const dark = isDark.value
  const theme = dark ? await import('highlight.js/styles/github-dark.css?url') : await import('highlight.js/styles/github.css?url')
  if (dark !== isDark.value) return loadHljsTheme()
  if (!hljsStyleEl) {
    hljsStyleEl = document.createElement('link')
    hljsStyleEl.rel = 'stylesheet'
    hljsStyleEl.id = 'hljs-theme'
    document.head.appendChild(hljsStyleEl)
  }
  hljsStyleEl.href = theme.default
}

export function useTheme() {
  function toggle() {
    isDark.value = !isDark.value
    document.documentElement.setAttribute('data-theme', isDark.value ? 'dark' : 'light')
    localStorage.setItem('theme', isDark.value ? 'dark' : 'light')
    if (hljsStyleEl) loadHljsTheme()
  }

  function initTheme() {
    const saved = localStorage.getItem('theme')
    if (saved) {
      isDark.value = saved === 'dark'
    } else {
      isDark.value = window.matchMedia('(prefers-color-scheme: dark)').matches
    }
    document.documentElement.setAttribute('data-theme', isDark.value ? 'dark' : 'light')
    if (hljsStyleEl) loadHljsTheme()
  }

  return {
    isDark,
    toggle,
    initTheme
  }
}
