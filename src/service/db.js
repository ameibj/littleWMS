// db.js
// IndexedDB 封装：库存按「条码 + 批次 + 库位」分行存储，库存与流水在同一事务内提交。

let db = null
let dbReadyPromise = null

const DB_NAME = 'SimpleWMS'
// v4 -> v5：material(code 主键) 迁移到 stock(id 主键 + code/batch/location 唯一索引)
// v5 -> v6：新增 image 表，按条码存一张物料图片
const DB_VERSION = 6
const STOCK_STORE = 'stock'
const LEGACY_STORE = 'material'
const LOG_STORE = 'log'
const IMAGE_STORE = 'image'
const CODE_INDEX = 'code'
const KEY_INDEX = 'codeBatchLocation'
const LOG_CODE_INDEX = 'materialCode'

const normalizeText = (value) => String(value ?? '').trim()
const toTimestamp = (value) => {
    if (typeof value === 'number' && Number.isFinite(value)) return value
    if (!value) return Date.now()
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : Date.now()
}

/**
 * 打开数据库，并在版本升级时把旧 material 数据迁移到 stock
 */
function openDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION)

        request.onupgradeneeded = (event) => {
            const database = event.target.result
            const transaction = event.target.transaction
            let stockStore

            if (!database.objectStoreNames.contains(STOCK_STORE)) {
                stockStore = database.createObjectStore(STOCK_STORE, {
                    keyPath: 'id',
                    autoIncrement: true
                })
                stockStore.createIndex(CODE_INDEX, 'code', { unique: false })
                stockStore.createIndex(KEY_INDEX, ['code', 'batch', 'location'], { unique: true })
            } else {
                stockStore = transaction.objectStore(STOCK_STORE)
            }

            let logStore
            if (!database.objectStoreNames.contains(LOG_STORE)) {
                logStore = database.createObjectStore(LOG_STORE, {
                    keyPath: 'id',
                    autoIncrement: true
                })
            } else {
                logStore = transaction.objectStore(LOG_STORE)
            }
            if (!logStore.indexNames.contains(LOG_CODE_INDEX)) {
                logStore.createIndex(LOG_CODE_INDEX, 'materialCode', { unique: false })
            }

            if (!database.objectStoreNames.contains(IMAGE_STORE)) {
                database.createObjectStore(IMAGE_STORE, { keyPath: 'code' })
            }

            if (!database.objectStoreNames.contains(LEGACY_STORE)) return

            // 迁移旧数据：每条 code 记录转成一条 stock 记录
            const legacyStore = transaction.objectStore(LEGACY_STORE)
            const cursorReq = legacyStore.openCursor()
            cursorReq.onsuccess = (e) => {
                const cursor = e.target.result
                if (cursor) {
                    const old = cursor.value || {}
                    const code = normalizeText(old.code)
                    if (code) {
                        stockStore.add({
                            code,
                            model: normalizeText(old.model),
                            brand: normalizeText(old.brand),
                            package_type: normalizeText(old.package_type),
                            spec: normalizeText(old.spec),
                            batch: normalizeText(old.batch),
                            location: normalizeText(old.location),
                            unit: normalizeText(old.unit) || 'pcs',
                            stock: Number(old.stock) || 0,
                            remark: normalizeText(old.remark),
                            updateTime: toTimestamp(old.updateTime)
                        })
                    }
                    cursor.continue()
                } else {
                    database.deleteObjectStore(LEGACY_STORE)
                }
            }
        }

        request.onsuccess = () => {
            resolve(request.result)
        }

        request.onerror = () => {
            reject(new Error('数据库打开失败：' + (request.error?.message || '浏览器可能禁用了本地存储')))
        }

        request.onblocked = () => {
            console.warn('数据库升级被其他标签页占用，请关闭其他页面后重试')
        }
    })
}

/**
 * 获取数据库连接，失败后允许重试
 */
function getDB() {
    if (db) return Promise.resolve(db)
    if (!dbReadyPromise) {
        dbReadyPromise = openDB()
            .then((database) => {
                db = database
                database.onversionchange = () => {
                    database.close()
                    db = null
                }
                return database
            })
            .catch((err) => {
                dbReadyPromise = null
                throw err
            })
    }
    return dbReadyPromise
}

function openStore(database, storeName, mode = 'readonly') {
    return database.transaction(storeName, mode).objectStore(storeName)
}

function requestToPromise(request) {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
    })
}

/**
 * 按条码查询该条码下的所有批次/库位记录
 * @param {string} code
 * @returns {Promise<Array>}
 */
async function getStockRowsByCode(code) {
    const database = await getDB()
    const store = openStore(database, STOCK_STORE)
    const rows = await requestToPromise(store.index(CODE_INDEX).getAll(normalizeText(code)))
    return rows.sort((a, b) => {
        return normalizeText(a.batch).localeCompare(normalizeText(b.batch))
            || normalizeText(a.location).localeCompare(normalizeText(b.location))
    })
}

/**
 * 获取全部库存记录
 */
async function getAllStock() {
    const database = await getDB()
    return requestToPromise(openStore(database, STOCK_STORE).getAll())
}

/**
 * 获取全部流水（导出备份用，按写入顺序升序）
 */
async function getAllLog() {
    const database = await getDB()
    return requestToPromise(openStore(database, LOG_STORE).getAll())
}

/**
 * 分页获取流水，最新的在前
 * @param {Object} options
 * @param {number} [options.beforeId] 只取 id 小于该值的记录
 * @param {number} [options.limit]
 * @param {string} [options.code] 按条码模糊筛选（不区分大小写）
 */
async function getLogsPage({ beforeId, limit = 50, code } = {}) {
    const database = await getDB()
    const keyword = normalizeText(code).toLowerCase()
    return new Promise((resolve, reject) => {
        const store = openStore(database, LOG_STORE)
        const range = beforeId === undefined ? null : IDBKeyRange.upperBound(beforeId, true)
        const list = []

        // 统一按主键倒序扫描，再在内存里做模糊匹配，
        // 避免依赖索引的精确匹配（部分条码 / 大小写不同时也能命中）
        const req = store.openCursor(range, 'prev')
        req.onsuccess = () => {
            const cursor = req.result
            if (!cursor) return resolve(list)
            const row = cursor.value
            if (keyword && !normalizeText(row.materialCode).toLowerCase().includes(keyword)) {
                cursor.continue()
                return
            }
            list.push(row)
            if (list.length >= limit) return resolve(list)
            cursor.continue()
        }
        req.onerror = () => reject(req.error)
    })
}

/**
 * 获取物料图片（base64 dataURL），没有则返回空字符串
 */
async function getMaterialImage(code) {
    const database = await getDB()
    const row = await requestToPromise(openStore(database, IMAGE_STORE).get(normalizeText(code)))
    return row?.dataUrl || ''
}

/**
 * 保存/覆盖物料图片
 */
async function putMaterialImage(code, dataUrl) {
    const database = await getDB()
    return new Promise((resolve, reject) => {
        const transaction = database.transaction(IMAGE_STORE, 'readwrite')
        transaction.objectStore(IMAGE_STORE).put({
            code: normalizeText(code),
            dataUrl,
            updateTime: Date.now()
        })
        transaction.oncomplete = () => resolve()
        transaction.onerror = () => reject(transaction.error)
        transaction.onabort = () => reject(transaction.error)
    })
}

/**
 * 删除物料图片
 */
async function deleteMaterialImage(code) {
    const database = await getDB()
    return new Promise((resolve, reject) => {
        const transaction = database.transaction(IMAGE_STORE, 'readwrite')
        transaction.objectStore(IMAGE_STORE).delete(normalizeText(code))
        transaction.oncomplete = () => resolve()
        transaction.onerror = () => reject(transaction.error)
        transaction.onabort = () => reject(transaction.error)
    })
}

/**
 * 获取全部物料图片（导出备份用）
 */
async function getAllImages() {
    const database = await getDB()
    return requestToPromise(openStore(database, IMAGE_STORE).getAll())
}

/**
 * 库存变更 + 写流水：同一个 readwrite 事务内完成，失败自动回滚
 * @param {Object} options
 * @param {Array} options.key [code, batch, location]
 * @param {Function} options.buildSavedRow (oldRow|null) => 要保存的记录，抛错则回滚
 * @param {Function} options.buildLog (savedRow) => 流水记录
 */
async function commitStockChange({ key, buildSavedRow, buildLog }) {
    const database = await getDB()
    return new Promise((resolve, reject) => {
        let transaction
        try {
            transaction = database.transaction([STOCK_STORE, LOG_STORE], 'readwrite')
        } catch (err) {
            reject(err)
            return
        }
        const stockStore = transaction.objectStore(STOCK_STORE)
        const logStore = transaction.objectStore(LOG_STORE)
        let bizError = null
        let savedRow = null

        const getReq = stockStore.index(KEY_INDEX).get(key)
        getReq.onsuccess = () => {
            try {
                savedRow = buildSavedRow(getReq.result || null)
                stockStore.put(savedRow)
                logStore.add(buildLog(savedRow))
            } catch (err) {
                bizError = err
                try {
                    transaction.abort()
                } catch (abortErr) {
                    reject(err)
                }
            }
        }
        getReq.onerror = () => {
            bizError = getReq.error || new Error('读取库存失败')
            try {
                transaction.abort()
            } catch (abortErr) {
                reject(bizError)
            }
        }

        transaction.oncomplete = () => resolve(savedRow)
        transaction.onerror = () => reject(bizError || transaction.error || new Error('保存失败'))
        transaction.onabort = () => reject(bizError || transaction.error || new Error('保存失败，事务已回滚'))
    })
}

/**
 * 批量更新物料资料并写一条流水（同一事务）
 */
async function putStockRowsWithLog(rows, log) {
    const database = await getDB()
    return new Promise((resolve, reject) => {
        const transaction = database.transaction([STOCK_STORE, LOG_STORE], 'readwrite')
        const stockStore = transaction.objectStore(STOCK_STORE)
        const logStore = transaction.objectStore(LOG_STORE)
        for (const row of rows) stockStore.put(row)
        logStore.add(log)
        transaction.oncomplete = () => resolve()
        transaction.onerror = () => reject(transaction.error)
        transaction.onabort = () => reject(transaction.error)
    })
}

/**
 * 用给定数据整体替换库存、流水和图片（单事务，任意一步失败自动回滚）
 * 导入时不保留原 id，由自增重新分配，避免 id 冲突
 * @param {Array} stockRows
 * @param {Array} stockLogs
 * @param {Array} images
 */
async function replaceAll(stockRows, stockLogs, images = []) {
    const database = await getDB()
    return new Promise((resolve, reject) => {
        const transaction = database.transaction([STOCK_STORE, LOG_STORE, IMAGE_STORE], 'readwrite')
        const stockStore = transaction.objectStore(STOCK_STORE)
        const logStore = transaction.objectStore(LOG_STORE)
        const imageStore = transaction.objectStore(IMAGE_STORE)

        stockStore.clear()
        logStore.clear()
        imageStore.clear()
        for (const item of stockRows) {
            const row = { ...item }
            delete row.id
            stockStore.add(row)
        }
        for (const log of stockLogs) {
            const row = { ...log }
            delete row.id
            logStore.add(row)
        }
        for (const image of images) {
            imageStore.add({
                code: normalizeText(image.code),
                dataUrl: image.dataUrl,
                updateTime: toTimestamp(image.updateTime)
            })
        }

        transaction.oncomplete = () => resolve()
        transaction.onerror = () => reject(transaction.error)
        transaction.onabort = () => reject(transaction.error)
    })
}

export {
    getStockRowsByCode,
    getAllStock,
    getAllLog,
    getLogsPage,
    getMaterialImage,
    putMaterialImage,
    deleteMaterialImage,
    getAllImages,
    commitStockChange,
    putStockRowsWithLog,
    replaceAll
}
