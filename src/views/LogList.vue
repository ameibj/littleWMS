<template>
  <div class="log-list">
    <van-field
      v-model="keyword"
      placeholder="按条码筛选（支持模糊）"
      clearable
      style="margin-bottom:10px"
      @update:model-value="onKeywordChange"
    />
    <div v-for="item in logs" :key="item.id" class="log-item">
      <div style="font-weight:bold;">
        【{{ typeText(item.type) }}】{{ item.materialCode }}
        <span v-if="item.num" class="num"> {{ item.type === 'out' ? '-' : '+' }}{{ item.num }}</span>
      </div>
      <div>{{ item.model }}<span v-if="item.batch || item.location"> · {{ item.batch || '无批次' }} / {{ item.location || '无库位' }}</span></div>
      <div style="font-size:12px;color:#666;">
        {{ formatTime(item.ts || item.logTime) }} 操作人：{{ item.operator || '未填写' }} {{ item.remark }}
      </div>
    </div>
    <van-empty v-if="!logs.length && finished" description="暂无日志" />
    <van-button
      v-if="!finished"
      block
      size="small"
      :loading="loading"
      @click="loadMore()"
    >加载更多</van-button>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { showToast } from 'vant'
import { getLogsPage } from '@/service/db'
import { formatTime } from '@/utils/common'

const PAGE_SIZE = 50

const props = defineProps({
  reloadKey: {
    type: Number,
    default: 0
  }
})

const logs = ref([])
const keyword = ref('')
const loading = ref(false)
const finished = ref(false)
const beforeId = ref(undefined)
let requestToken = 0

const typeText = (type) => {
  if (type === 'in') return '入库'
  if (type === 'out') return '出库'
  if (type === 'edit') return '资料修改'
  return '操作'
}

const loadMore = async () => {
  if (loading.value || finished.value) return
  const token = requestToken
  loading.value = true
  try {
    const page = await getLogsPage({
      beforeId: beforeId.value,
      limit: PAGE_SIZE,
      code: keyword.value.trim() || undefined
    })
    if (token !== requestToken) return
    logs.value.push(...page)
    if (page.length < PAGE_SIZE) {
      finished.value = true
    } else {
      beforeId.value = page[page.length - 1].id
    }
  } catch (err) {
    if (token === requestToken) showToast('日志加载失败：' + (err.message || '未知错误'))
  } finally {
    if (token === requestToken) loading.value = false
  }
}

const reload = async () => {
  requestToken++
  logs.value = []
  beforeId.value = undefined
  finished.value = false
  loading.value = false
  await loadMore()
}

// 输入时做 200ms 防抖，避免每按一个键都重新扫描日志
let searchTimer = null
const onKeywordChange = () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => reload(), 200)
}

onBeforeUnmount(() => clearTimeout(searchTimer))

onMounted(() => loadMore())
watch(() => props.reloadKey, () => reload())
</script>

<style scoped>
.log-list {
  padding:12px;
}
.log-item {
  padding:10px;
  border-bottom:1px solid #eee;
}
.num {
  font-weight: normal;
  color: #1989fa;
}
</style>
