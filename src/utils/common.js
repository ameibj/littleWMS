/**
 * 统一时间格式化：支持毫秒时间戳、ISO 字符串、旧的本地化字符串
 * @param {number|string} value
 * @returns {string}
 */
export function formatTime(value) {
    if (value === undefined || value === null || value === '') return ''
    const ts = typeof value === 'number' ? value : Date.parse(value)
    if (!Number.isFinite(ts)) return String(value)
    const d = new Date(ts)
    const pad = (n) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} `
        + `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/**
 * 把图片压缩成 base64 dataURL（限制最长边 + JPEG 质量），避免占满 IndexedDB
 * @param {File|Blob} file
 * @param {number} maxSize 最长边像素
 * @param {number} quality 0~1
 * @returns {Promise<string>}
 */
export function compressImage(file, maxSize = 1024, quality = 0.72) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(new Error('读取图片失败'))
        reader.onload = () => {
            const img = new Image()
            img.onerror = () => reject(new Error('图片格式不支持'))
            img.onload = () => {
                const scale = Math.min(1, maxSize / Math.max(img.width, img.height))
                const width = Math.max(1, Math.round(img.width * scale))
                const height = Math.max(1, Math.round(img.height * scale))
                const canvas = document.createElement('canvas')
                canvas.width = width
                canvas.height = height
                const ctx = canvas.getContext('2d')
                if (!ctx) {
                    reject(new Error('当前浏览器不支持图片处理'))
                    return
                }
                // JPEG 不支持透明，先铺白底
                ctx.fillStyle = '#fff'
                ctx.fillRect(0, 0, width, height)
                ctx.drawImage(img, 0, 0, width, height)
                resolve(canvas.toDataURL('image/jpeg', quality))
            }
            img.src = reader.result
        }
        reader.readAsDataURL(file)
    })
}
