import { getAllImages, getAllLog, getAllStock, replaceAll } from './db'

const trim = (value) => String(value ?? '').trim()

const toTimestamp = (value) => {
    if (typeof value === 'number' && Number.isFinite(value)) return value
    if (value === undefined || value === null || value === '') return Date.now()
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : Date.now()
}

function normalizeStockRow(item) {
    return {
        code: trim(item.code),
        model: trim(item.model),
        brand: trim(item.brand),
        package_type: trim(item.package_type),
        spec: trim(item.spec),
        batch: trim(item.batch),
        location: trim(item.location),
        unit: trim(item.unit) || 'pcs',
        stock: Number(item.stock),
        remark: trim(item.remark),
        updateTime: toTimestamp(item.updateTime)
    }
}

function normalizeLog(item) {
    return {
        materialCode: trim(item.materialCode),
        model: trim(item.model),
        type: item.type,
        num: Number(item.num) || 0,
        batch: trim(item.batch),
        location: trim(item.location),
        operator: trim(item.operator),
        remark: trim(item.remark),
        ts: toTimestamp(item.ts || item.logTime)
    }
}

export async function exportBackup() {
    const stock = await getAllStock()
    const stockLog = await getAllLog()
    const images = await getAllImages()
    const data = {
        version: 3,
        exportTime: Date.now(),
        stock,
        stockLog,
        images
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `wms_backup_${Date.now()}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    // 立即 revoke 在部分浏览器会导致下载被取消，延迟释放
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/**
 * 兼容 v1（material）与 v2（stock）备份格式
 */
function parseBackup(jsonObj) {
    if (!jsonObj || typeof jsonObj !== 'object') {
        throw new Error('备份文件格式错误')
    }
    const rawStock = jsonObj.stock ?? jsonObj.material
    const rawLog = jsonObj.stockLog
    const rawImages = jsonObj.images ?? []
    if (!Array.isArray(rawStock) || !Array.isArray(rawLog) || !Array.isArray(rawImages)) {
        throw new Error('备份文件格式错误：库存 / 流水 / 图片必须是数组')
    }

    const seen = new Set()
    const stock = rawStock.map((item, index) => {
        if (!item || typeof item !== 'object') {
            throw new Error(`第 ${index + 1} 条库存记录格式错误`)
        }
        const row = normalizeStockRow(item)
        if (!row.code) {
            throw new Error(`第 ${index + 1} 条库存缺少有效的 code`)
        }
        if (!Number.isFinite(row.stock)) {
            throw new Error(`物料 ${row.code} 的库存不是有效数字`)
        }
        const key = [row.code, row.batch, row.location].join('\u0001')
        if (seen.has(key)) {
            throw new Error(`存在重复的物料记录：${row.code} / ${row.batch || '无批次'} / ${row.location || '无库位'}`)
        }
        seen.add(key)
        return row
    })

    const stockLog = rawLog.map((item, index) => {
        if (!item || typeof item !== 'object') {
            throw new Error(`第 ${index + 1} 条日志格式错误`)
        }
        return normalizeLog(item)
    })

    const images = rawImages.map((item, index) => {
        if (!item || typeof item !== 'object' || !trim(item.code) || typeof item.dataUrl !== 'string' || !item.dataUrl) {
            throw new Error(`第 ${index + 1} 条图片数据格式错误`)
        }
        return {
            code: trim(item.code),
            dataUrl: item.dataUrl,
            updateTime: toTimestamp(item.updateTime)
        }
    })

    return { stock, stockLog, images }
}

export async function importBackup(jsonObj) {
    // 先完整校验，校验通过后才清空写入，避免导入失败把原数据清空
    const { stock, stockLog, images } = parseBackup(jsonObj)
    await replaceAll(stock, stockLog, images)
}
