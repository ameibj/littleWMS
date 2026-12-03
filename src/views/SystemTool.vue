<template>
  <div class="system-tool">
    <van-cell-group>
      <van-button block type="primary" @click="handleExport">💾 导出备份JSON</van-button>
      <van-button block type="warning" @click="triggerImport">📂 导入恢复JSON</van-button>
      <input
        ref="importFileRef"
        type="file"
        accept=".json"
        style="display:none"
        @change="handleImportFile"
      />
      <van-button block type="danger" @click="handleClearAll">⚠️ 清空全部数据</van-button>
    </van-cell-group>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { showToast, showConfirmDialog } from 'vant'
import { exportBackup, importBackup } from '@/service/backupService'

const emit = defineEmits(['reload'])
const importFileRef = ref(null)

const handleExport = async () => {
  try {
    await exportBackup()
    showToast('导出成功')
  } catch (err) {
    showToast('导出失败：' + err.message)
  }
}

const triggerImport = () => {
  importFileRef.value.click()
}

const handleImportFile = (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return

  const reader = new FileReader()
  reader.onload = async (ev) => {
    let jsonObj
    try {
      jsonObj = JSON.parse(ev.target.result)
    } catch {
      showToast('JSON 解析失败，请检查文件')
      return
    }

    try {
      await showConfirmDialog({
        title: '确认导入',
        message: '导入会覆盖当前所有库存和日志，确定继续？'
      })
    } catch {
      return
    }

    try {
      await importBackup(jsonObj)
      showToast('导入成功')
      emit('reload')
    } catch (err) {
      showToast('导入失败：' + err.message)
    }
  }
  reader.onerror = () => showToast('读取文件失败')
  reader.readAsText(file)
}

const handleClearAll = async () => {
  try {
    await showConfirmDialog({
      title: '警告',
      message: '确定清空所有库存和日志？不可恢复！'
    })
  } catch {
    return
  }
  try {
    await importBackup({ stock: [], stockLog: [], images: [] })
    showToast('数据已清空')
    emit('reload')
  } catch (err) {
    showToast('清空失败：' + err.message)
  }
}
</script>

<style scoped>
.system-tool {
  padding:12px;
}
</style>
