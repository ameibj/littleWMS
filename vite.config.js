import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { VantResolver } from 'unplugin-vue-components/resolvers'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  // 相对路径：既适配 github pages 子路径，也适配 file:// 直接打开
  base: './',
  plugins: [
    vue(),
    // Vant 组件按需引入，减小单文件体积
    Components({
      resolvers: [VantResolver()],
      dts: false
    }),
    // 把 JS/CSS 全部内联进 index.html，生成单文件，双击即可运行
    viteSingleFile()
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  server: {
    host: '0.0.0.0', // 局域网其他设备可以访问（演示用）
    port: 8080
  },
  build: {
    outDir: 'dist'
  }
})
