<template>
  <van-nav-bar title="元器件简易WMS【离线工程版】" />
  <van-tabs v-model:active="activeTab" @change="refresh">
    <van-tab title="扫码作业">
      <ScanWork @reload="onReload" :editData="editData" />
    </van-tab>
    <van-tab title="库存列表">
      <StockList :reload-key="reloadKey" @reload="onReload" />
    </van-tab>
    <van-tab title="操作日志">
      <LogList :reload-key="reloadKey" />
    </van-tab>
    <van-tab title="系统工具">
      <SystemTool @reload="onReload" />
    </van-tab>
  </van-tabs>
</template>
<script setup>
import { ref } from 'vue'
import ScanWork from './views/ScanWork.vue'
import StockList from './views/StockList.vue'
import LogList from './views/LogList.vue'
import SystemTool from './views/SystemTool.vue'

const activeTab = ref(0)
// 每次自增，库存列表 / 日志列表监听它重新加载
const reloadKey = ref(0)
const editData = ref(null)

const refresh = () => {
  reloadKey.value++
}

const onReload = (payload) => {
  refresh()
  if (payload?.type === 'edit') {
    // 克隆一份，保证连续点同一个物料也能触发子组件 watch
    editData.value = { ...payload.data }
    activeTab.value = 0
  }
}
</script>
