import { clearConfigCache } from './composables/siteConfig'
import { createApp } from 'vue'
import axios from 'axios'
import App from './App.vue'
import router from './router'
import { useTheme, loadHljsTheme } from './composables/useTheme'
import './assets/styles/base.css'

// 请求拦截器：自动添加 token
axios.interceptors.request.use((config) => {
  const token = localStorage.getItem('upload_token')
  if (token && config.url?.startsWith('/api/')) {
    // 后台需读取写入后的最新数据，绕过浏览器的公共 GET 缓存。
    if (config.method === 'get' && location.pathname.startsWith('/admin')) {
      config.params = { ...config.params, admin: 1 }
    }
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// 响应拦截器：401 时自动跳转登录
axios.interceptors.response.use(
  (res) => {
    if (res.config.method === 'put' && res.config.url?.startsWith('/api/admin/')) clearConfigCache()
    return res
  },
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('upload_token')
      router.push('/login')
    }
    return Promise.reject(err)
  }
)

// 全局初始化主题
useTheme().initTheme()
router.afterEach(to => {
  if (['post', 'admin-post-new', 'admin-post-edit'].includes(String(to.name))) loadHljsTheme()
})

const app = createApp(App)
app.use(router)
router.isReady().then(() => app.mount('#app'))
