import { commitStockChange, getStockRowsByCode, putStockRowsWithLog } from './db'

const trim = (value) => String(value ?? '').trim()

/**
 * 入库/出库提交（库存变更与流水在同一事务内完成）
 * @param {Object} form 表单
 * @param {string} opType in / out
 * @returns {Promise<Object>} 保存后的库存记录
 */
export async function submitStock(form, opType) {
    const code = trim(form.code)
    if (!code) throw new Error('缺少条码')

    const num = Number(form.num)
    if (!Number.isInteger(num) || num <= 0) {
        throw new Error('数量必须是大于 0 的整数')
    }

    const batch = trim(form.batch)
    const location = trim(form.location)

    const pick = (key, old) => {
        const value = form[key]
        return value !== undefined && trim(value) !== '' ? trim(value) : (old?.[key] ?? '')
    }

    return commitStockChange({
        key: [code, batch, location],
        buildSavedRow: (old) => {
            const oldStock = old ? Number(old.stock) || 0 : 0
            if (!old && opType === 'out') {
                throw new Error('该批次/库位无库存，不能出库')
            }
            if (opType === 'out' && oldStock < num) {
                throw new Error('库存不足！当前库存 ' + oldStock)
            }
            const stock = opType === 'out' ? oldStock - num : oldStock + num
            return {
                ...(old ? { id: old.id } : {}),
                code,
                model: pick('model', old),
                brand: pick('brand', old),
                package_type: pick('package_type', old),
                spec: pick('spec', old),
                batch,
                location,
                unit: pick('unit', old) || old?.unit || 'pcs',
                stock,
                remark: pick('remark', old),
                updateTime: Date.now()
            }
        },
        buildLog: (saved) => ({
            materialCode: code,
            model: saved.model,
            type: opType,
            num,
            batch,
            location,
            operator: trim(form.operator),
            remark: trim(form.remark),
            ts: Date.now()
        })
    })
}

/**
 * 只保存物料资料，不改库存（同一物料的所有批次/库位一起更新）
 * @param {Object} form
 */
export async function saveMaterialInfo(form) {
    const code = trim(form.code)
    if (!code) {
        throw new Error('缺少条码')
    }

    const rows = await getStockRowsByCode(code)
    if (!rows.length) {
        throw new Error('物料不存在，请先入库')
    }

    const keep = (key, old) => (form[key] !== undefined ? trim(form[key]) : old[key])
    const now = Date.now()
    const updated = rows.map((old) => ({
        ...old,
        model: keep('model', old),
        brand: keep('brand', old),
        package_type: keep('package_type', old),
        spec: keep('spec', old),
        unit: keep('unit', old) || old.unit || 'pcs',
        remark: keep('remark', old),
        updateTime: now
    }))

    await putStockRowsWithLog(updated, {
        materialCode: code,
        model: updated[0].model,
        type: 'edit',
        num: 0,
        batch: '',
        location: '',
        operator: trim(form.operator),
        remark: trim(form.remark),
        ts: now
    })

    return updated[0]
}
