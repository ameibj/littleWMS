<template>
  <div class="stock-list">
    <van-field
      v-model="searchKey"
      placeholder="搜索编码/型号/厂商/批次/库位"
      clearable
      style="margin-bottom:10px"
    />
    <van-collapse v-model="activeNames" class="stock-collapse">
      <van-collapse-item
        v-for="item in filterList"
        :key="item.id"
        :name="item.id"
        :title="item.model || '未填写型号'"
      >
        <van-cell-group :border="false">
          <van-cell title="编码" :value="item.code" />
          <van-cell title="厂商" :value="item.brand" />
          <van-cell title="批次" :value="item.batch || '无'" />
          <van-cell title="库位" :value="item.location || '无'" />
          <van-cell title="当前库存" :value="`${item.stock} ${item.unit || 'pcs'}`" />
          <van-cell title="更新时间" :value="formatTime(item.updateTime)" />
        </van-cell-group>
        <div class="stock-actions">
          <van-button size="small" type="primary" @click="quickEdit(item)">编辑</van-button>
        </div>
      </van-collapse-item>
    </van-collapse>
    <van-empty v-if="!filterList.length" description="暂无库存记录" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { showToast } from 'vant'
import { getAllStock } from '@/service/db'
import { formatTime } from '@/utils/common'

const props = defineProps({
  reloadKey: {
    type: Number,
    default: 0
  }
})
const emit = defineEmits(['reload'])
const searchKey = ref('')
const materialList = ref([])
// 展开的折叠面板（多选）
const activeNames = ref([])

const load = async () => {
  materialList.value = await getAllStock()
}

onMounted(() => load())
watch(() => props.reloadKey, () => load())

const filterList = computed(() => {
  if (!searchKey.value) return materialList.value
  const kw = searchKey.value.trim().toLowerCase()
  if (!kw) return materialList.value
  return materialList.value.filter(item => {
    return (item.code || '').toLowerCase().includes(kw)
      || (item.model || '').toLowerCase().includes(kw)
      || (item.brand || '').toLowerCase().includes(kw)
      || (item.batch || '').toLowerCase().includes(kw)
      || (item.location || '').toLowerCase().includes(kw)
  })
})

const quickEdit = (item) => {
  // 把数据回填到扫码表单，切到扫码tab
  showToast('请到【扫码作业】tab修改信息')
  emit('reload', { type: 'edit', data: item })
}
</script>

<style scoped>
.stock-list {
  padding: 12px;
}
.stock-collapse {
  border: 1px solid #ebedf0;
  border-radius: 8px;
  overflow: hidden;
}
.stock-collapse :deep(.van-collapse-item__content) {
  padding: 0;
}
.stock-actions {
  display: flex;
  justify-content: flex-end;
  padding: 12px 16px;
}
</style>
