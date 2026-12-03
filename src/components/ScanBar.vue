<template>
  <div class="scan-wrap">
    <van-button block type="primary" @click="openScan">📷 摄像头扫码</van-button>
    <van-button block style="margin-top:10px" @click="selectImage">🖼️ 相册选图识别</van-button>

    <div v-if="showVideo" class="camera-box">
      <video ref="videoRef" autoplay playsinline></video>
      <div class="scan-frame"></div>
      <van-button type="danger" @click="closeScan">关闭扫码</van-button>
    </div>

    <input ref="fileInput" type="file" accept="image/*" hidden @change="onFileChange" />
  </div>
</template>

<script setup>
import { ref, nextTick } from 'vue'
import {
  BrowserMultiFormatReader,
  NotFoundException
} from '@zxing/library'
import { showToast } from 'vant'

const emit = defineEmits(['scan-success'])

const videoRef = ref(null)
const fileInput = ref(null)
const showVideo = ref(false)
let codeReader = null
let scanStop = null

// 打开摄像头扫码
const openScan = async () => {
  if (scanStop) closeScan()
  showVideo.value = true
  // showVideo 是 v-if，必须等 DOM 更新后 videoRef 才有值，
  // 否则 ZXing 会自己创建一个隐藏 video，页面看不到画面
  await nextTick()

  if (!codeReader) codeReader = new BrowserMultiFormatReader()

  try {
    const res = await codeReader.decodeFromVideoDevice(null, videoRef.value, (result, err) => {
      if (result) {
        try {
          emit('scan-success', result.text.trim())
        } catch (e) {
          console.error('扫码回调异常：', e)
        }
        closeScan()
      }
      if (err && !(err instanceof NotFoundException)) {
        console.error('摄像头识别异常：', err)
      }
    })
    scanStop = res
  } catch (err) {
    showToast('摄像头打开失败，请授权')
    console.error(err)
    closeScan()
  }
}

const closeScan = () => {
  if (scanStop) {
    try {
      scanStop()
    } catch (e) {
      console.error(e)
    }
    scanStop = null
  }
  if (codeReader) codeReader.reset()
  showVideo.value = false
}

const selectImage = () => {
  fileInput.value.click()
}

// 图片识别：直接用 decodeFromImage，不再手动 drawImage
const onFileChange = async (e) => {
  const file = e.target.files[0]
  if (!file) return
  if (!codeReader) codeReader = new BrowserMultiFormatReader()

  let img = null
  try {
    img = new Image()
    // 先赋值onload，再给src，标准顺序
    await new Promise((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = (err) => reject(err)
      img.src = URL.createObjectURL(file)
    })

    // 直接调用 decodeFromImage，zxing内置方法，不用canvas绘制
    const result = await codeReader.decodeFromImage(img)
    try {
      emit('scan-success', result.text.trim())
    } catch (err) {
      console.error('父组件扫码回调出错：', err)
    }
  } catch (err) {
    console.error('图片解码异常：', err)
    if (err instanceof NotFoundException) {
      showToast('图片未识别到条码/二维码')
    } else {
      showToast('图片解析失败')
    }
  } finally {
    if (img?.src) URL.revokeObjectURL(img.src)
    e.target.value = ''
  }
}
</script>

<style scoped>
.camera-box {
  margin-top:12px;
  position:relative;
}
video {
  width:100%;
  border-radius:8px;
}
.scan-frame {
  position:absolute;
  left:20%;
  top:25%;
  width:60%;
  height:40%;
  border:2px solid #fff;
  border-radius:6px;
}
</style>
