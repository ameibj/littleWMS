import { createApp } from 'vue'
import App from './App.vue'
// 函数式组件（Toast / Dialog）的样式不会被模板解析器自动引入，需要手动引入
import 'vant/es/toast/style'
import 'vant/es/dialog/style'

// 离线应用：申请持久化存储，降低浏览器清理 IndexedDB 的风险
if (navigator.storage?.persist) {
  navigator.storage.persist().catch(() => {})
}

const app = createApp(App)
app.mount('#app')
