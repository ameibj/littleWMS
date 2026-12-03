<template>
  <div class="scan-work">
    <ScanBar @scan-success="handleScanSuccess" />
    <van-form @submit="onSubmit">
      <van-field
        v-model="form.code"
        label="条码编码"
        placeholder="扫码自动填充，也可手动输入"
        @blur="handleCodeBlur"
      />
      <div class="photo-block">
        <div class="photo-block__label">物料图片</div>
        <van-uploader
          v-model="fileList"
          :max-count="1"
          accept="image/*"
          :preview-image="true"
          @after-read="onAfterRead"
          @delete="onDeleteImage"
        >
          <div class="photo-uploader">
            <van-icon name="photograph" size="22" />
            <span>拍照/上传</span>
          </div>
        </van-uploader>
      </div>
      <van-field
        v-model="form.model"
        label="物料型号"
        placeholder="请输入物料型号"
        required
        :rules="[{ required: true, message: '请输入物料型号' }]"
      />
      <van-field
        v-model="form.brand"
        label="厂商"
        placeholder="三星/TI/国巨"
        required
        :rules="[{ required: true, message: '请输入厂商' }]"
      />
      <van-field
        v-model="form.package_type"
        label="封装"
        placeholder="1206 SOT23"
        required
        :rules="[{ required: true, message: '请输入封装' }]"
      />
      <van-field
        v-model="form.spec"
        label="规格"
        placeholder="请输入规格信息"
      />
      <van-field
        v-model="form.batch"
        label="批次/盘号"
      />
      <van-field
        v-model="form.location"
        label="库位"
        placeholder="选择或输入库位"
        required
        :rules="[{ required: true, message: '请选择或输入库位' }]"
      >
        <template #button>
          <van-button size="small" type="primary" plain @click="openLocationPicker">选择</van-button>
        </template>
      </van-field>
      <van-cell
        v-if="currentRow"
        title="当前库存"
        :value="`${currentRow.stock} ${currentRow.unit || 'pcs'}`"
      />
      <van-button
        v-if="loadedRows.length > 1"
        block
        size="small"
        type="primary"
        plain
        style="margin:8px 0;"
        @click="showPicker = true"
      >该条码有 {{ loadedRows.length }} 个批次/库位，点击选择</van-button>
      <van-field
        v-model="form.unit"
        label="单位"
        placeholder="pcs / 盘 / 卷"
      />
      <van-field
        v-model="form.num"
        type="digit"
        label="数量"
      />
      <van-field
        v-model="form.operator"
        label="操作人"
      />
      <div class="op-type">
        <span class="op-type__label van-field__label">操作类型</span>
        <div class="op-type__switch">
          <button
            type="button"
            class="op-type__btn"
            :class="{ active: opType === 'in' }"
            @click="opType = 'in'"
          >入库</button>
          <button
            type="button"
            class="op-type__btn out"
            :class="{ active: opType === 'out' }"
            @click="opType = 'out'"
          >出库</button>
        </div>
      </div>
      <van-field
        v-model="form.remark"
        label="备注"
      />
      <van-button block type="success" native-type="submit" :loading="submitting">提交</van-button>
      <van-button
        v-if="isEditing"
        block
        type="primary"
        style="margin-top:10px;"
        :loading="saving"
        @click="onSaveInfo"
      >保存资料（不改库存）</van-button>
      <van-button block style="margin-top:10px;" @click="resetForm">重置清空</van-button>
    </van-form>

    <van-popup v-model:show="showLocationPicker" position="bottom" round>
      <van-picker
        v-model="locationPickerValue"
        title="选择库位"
        :columns="locationColumns"
        @change="onLocationPickerChange"
        @confirm="onLocationConfirm"
        @cancel="showLocationPicker = false"
      />
    </van-popup>

    <van-action-sheet
      v-model:show="showPicker"
      :actions="pickerActions"
      cancel-text="取消"
      close-on-click-action
      @select="onPick"
    />
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch } from 'vue'
import { showToast } from 'vant'
import ScanBar from '@/components/ScanBar.vue'
import { getStockRowsByCode, getMaterialImage, putMaterialImage, deleteMaterialImage } from '@/service/db'
import { submitStock, saveMaterialInfo } from '@/service/materialService'
import { compressImage } from '@/utils/common'

const props = defineProps({
  editData: {
    type: Object,
    default: null
  }
})

const emit = defineEmits(['reload'])

const opType = ref('in')
const submitting = ref(false)
const saving = ref(false)
const showPicker = ref(false)
const fileList = ref([])
// 当前条码下已存在的所有批次/库位记录
const loadedRows = ref([])

// 必填项：物料型号、厂商、封装、库位
const REQUIRED_FIELDS = [
  ['model', '物料型号'],
  ['brand', '厂商'],
  ['package_type', '封装'],
  ['location', '库位']
]
const checkRequired = () => {
  for (const [key, label] of REQUIRED_FIELDS) {
    if (!String(form[key] ?? '').trim()) {
      showToast(`请输入${label}`)
      return false
    }
  }
  return true
}

const initForm = {
  code: '',
  model: '',
  brand: '',
  package_type: '',
  spec: '',
  batch: '',
  location: '',
  unit: '',
  num: 0,
  operator: '',
  remark: '',
  image: ''
}
const form = reactive({ ...initForm })

// 库位字典（轻量方案：库区类型 → 具体库位，库位编码格式如 A-01）
// 每个区域生成的库位数量，可按实际货架数调整
const SLOTS_PER_ZONE = 5
const LOCATION_GROUPS = [
  { text: '公共库区', value: 'public', zones: ['A', 'B', 'C'] },
  { text: '临时库区', value: 'temp', zones: ['E', 'F', 'G', 'H'] },
  { text: '闲置区', value: 'idle', zones: ['I', 'J', 'K'] }
]
const locationGroupOptions = LOCATION_GROUPS.map(({ text, value }) => ({ text, value }))

const buildLocationOptions = (group) => group.zones.flatMap((zone) =>
  Array.from({ length: SLOTS_PER_ZONE }, (_, index) => {
    const code = `${zone}-${String(index + 1).padStart(2, '0')}`
    return { text: code, value: code }
  })
)

const showLocationPicker = ref(false)
const locationColumns = ref([locationGroupOptions, buildLocationOptions(LOCATION_GROUPS[0])])
const locationPickerValue = ref([])

const openLocationPicker = () => {
  const current = (form.location || '').trim()
  let groupIndex = LOCATION_GROUPS.findIndex((group) =>
    buildLocationOptions(group).some((option) => option.value === current)
  )
  if (groupIndex < 0) groupIndex = 0
  const group = LOCATION_GROUPS[groupIndex]
  const options = buildLocationOptions(group)
  const slotIndex = Math.max(0, options.findIndex((option) => option.value === current))
  locationColumns.value = [locationGroupOptions, options]
  locationPickerValue.value = [group.value, options[slotIndex].value]
  showLocationPicker.value = true
}

// 切换一级库区时，联动刷新二级库位
const onLocationPickerChange = ({ selectedOptions, columnIndex }) => {
  if (columnIndex !== 0) return
  const group = LOCATION_GROUPS.find((item) => item.value === selectedOptions[0]?.value)
  locationColumns.value = [locationGroupOptions, buildLocationOptions(group || LOCATION_GROUPS[0])]
}

const onLocationConfirm = ({ selectedOptions }) => {
  const leaf = selectedOptions?.[selectedOptions.length - 1]
  if (leaf) form.location = leaf.value
  showLocationPicker.value = false
}

// 当前表单的批次/库位对应的库存记录
const currentRow = computed(() => {
  const batch = (form.batch || '').trim()
  const location = (form.location || '').trim()
  return loadedRows.value.find(
    (row) => row.batch === batch && row.location === location
  ) || null
})

const pickerActions = computed(() => loadedRows.value.map((row, index) => ({
  name: `${row.batch || '无批次'} / ${row.location || '无库位'}`,
  subname: `库存 ${row.stock} ${row.unit || 'pcs'}`,
  rowIndex: index
})))

// 只有当前条码和要编辑的物料一致时才显示“保存资料”按钮
const isEditing = computed(() => !!props.editData && form.code === props.editData.code)

const fillRow = (row, { onlyEmpty = false } = {}) => {
  const keys = ['code', 'model', 'brand', 'package_type', 'spec', 'batch', 'location', 'unit', 'remark']
  for (const key of keys) {
    if (onlyEmpty && String(form[key] ?? '').trim() !== '') continue
    form[key] = row[key] ?? ''
  }
  form.num = 0
}

const clearInfoFields = () => {
  Object.assign(form, {
    model: '',
    brand: '',
    package_type: '',
    spec: '',
    batch: '',
    location: '',
    unit: '',
    remark: '',
    num: 0,
    image: ''
  })
  fileList.value = []
}

// 加载条码对应的物料图片
const loadImage = async (code) => {
  try {
    const dataUrl = await getMaterialImage(code)
    form.image = dataUrl
    fileList.value = dataUrl ? [{ content: dataUrl }] : []
  } catch (err) {
    form.image = ''
    fileList.value = []
  }
}

// 选择图片后：压缩并直接存入 IndexedDB（按条码保存）
const onAfterRead = async (item) => {
  const target = Array.isArray(item) ? item[0] : item
  const code = (form.code || '').trim()
  if (!code) {
    fileList.value = form.image ? [{ content: form.image }] : []
    showToast('请先扫码或输入条码')
    return
  }
  try {
    const dataUrl = await compressImage(target.file, 1024, 0.72)
    await putMaterialImage(code, dataUrl)
    form.image = dataUrl
    fileList.value = [{ content: dataUrl }]
    showToast('图片已保存')
  } catch (err) {
    fileList.value = form.image ? [{ content: form.image }] : []
    showToast(err.message || '图片保存失败')
  }
}

// 删除图片
const onDeleteImage = async () => {
  const code = (form.code || '').trim()
  form.image = ''
  fileList.value = []
  if (!code) return
  try {
    await deleteMaterialImage(code)
  } catch (err) {
    showToast('删除图片失败')
  }
}

const loadByCode = async (code, { fromScan = false, onlyEmpty = false } = {}) => {
  const rows = await getStockRowsByCode(code)
  loadedRows.value = rows
  if (!rows.length) {
    if (fromScan) {
      clearInfoFields()
      showToast('未找到该物料，请填写信息新建')
    }
    return
  }
  if (rows.length === 1) {
    fillRow(rows[0], { onlyEmpty })
    return
  }
  if (fromScan) {
    showPicker.value = true
    showToast('该条码有多个批次/库位，请选择')
  } else {
    showToast('该条码有多个批次/库位，请点击上方按钮选择')
  }
}

const onPick = (action) => {
  const row = loadedRows.value[action.rowIndex]
  if (row) fillRow(row)
}

// 只保存资料，不改库存
const onSaveInfo = async () => {
  if (saving.value) return
  if (!form.code) return showToast('请先扫码或输入条码')
  if (!checkRequired()) return
  saving.value = true
  try {
    await saveMaterialInfo(form)
    showToast('资料已保存')
    emit('reload')
  } catch (err) {
    showToast(err.message)
  } finally {
    saving.value = false
  }
}

// 监听编辑回填
watch(() => props.editData, (val) => {
  if (val) {
    loadedRows.value = [val]
    fillRow(val)
    loadImage(val.code)
  } else {
    loadedRows.value = []
    fileList.value = []
    Object.assign(form, initForm)
  }
}, { immediate: true })

// 扫码成功回调
const handleScanSuccess = async (code) => {
  const trimmed = String(code || '').trim()
  if (!trimmed) return
  form.code = trimmed
  await loadByCode(trimmed, { fromScan: true })
  await loadImage(trimmed)
}

// 手动输入条码后，失焦时自动带出已有物料资料（只补空字段，避免覆盖手工输入）
const handleCodeBlur = async () => {
  const code = (form.code || '').trim()
  if (!code) return
  await loadByCode(code, { onlyEmpty: true })
  await loadImage(code)
}

// 提交
const onSubmit = async () => {
  if (submitting.value) return
  if (!form.code) return showToast('请先扫码或输入条码')
  if (!checkRequired()) return
  const num = Number(form.num)
  if (!Number.isInteger(num) || num <= 0) return showToast('数量必须是大于 0 的整数')
  submitting.value = true
  try {
    const saved = await submitStock(form, opType.value)
    showToast(`操作成功，当前库存 ${saved.stock} ${saved.unit || 'pcs'}`)
    emit('reload')
    resetForm()
  } catch (err) {
    showToast(err.message)
  } finally {
    submitting.value = false
  }
}

// 重置函数：恢复表单初始值 + 重置单选框
const resetForm = () => {
  Object.assign(form, initForm)
  opType.value = 'in'
  loadedRows.value = []
  fileList.value = []
  showPicker.value = false
  showLocationPicker.value = false
}
</script>

<style scoped>
.scan-work {
  padding: 12px;
}
.op-type {
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 10px 16px;
  background: #fff;
}
.op-type__label {
  display: block;
  font-size: 14px;
}
.op-type__switch {
  flex: 1;
  display: flex;
  gap: 6px;
  padding: 4px;
  background: #f2f3f5;
  border-radius: 10px;
}
.op-type__btn {
  flex: 1;
  height: 38px;
  border: none;
  border-radius: 8px;
  background: transparent;
  font-size: 15px;
  color: #646566;
  cursor: pointer;
  transition: background-color .2s, color .2s, box-shadow .2s;
}
.op-type__btn.active {
  background: #07c160;
  color: #fff;
  box-shadow: 0 2px 8px rgba(7, 193, 96, .3);
}
.op-type__btn.out.active {
  background: #ee0a24;
  box-shadow: 0 2px 8px rgba(238, 10, 36, .28);
}
.photo-block {
  padding: 10px 16px;
  background: #fff;
}
.photo-block__label {
  margin-bottom: 8px;
  font-size: 14px;
  color: #646566;
}
.photo-uploader {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 80px;
  height: 80px;
  border-radius: 8px;
  background: #f7f8fa;
  color: #969799;
  font-size: 12px;
}
</style>
