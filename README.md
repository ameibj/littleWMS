# 元器件简易 WMS（离线工程版）

纯前端、离线优先的元器件库存管理工具。数据全部保存在浏览器 IndexedDB 中，构建产物是单个 `index.html`，可直接双击运行，也可部署到 GitHub Pages。

## 技术栈

- Vue 3 + Vant 4（组件按需引入）
- Vite + `vite-plugin-singlefile`（单文件产物）
- IndexedDB（本地数据库）
- `@zxing/library`（摄像头 / 图片条码识别）

## 功能

- **扫码作业**：摄像头扫码、相册识别、手动输入条码；入库 / 出库；同一物料支持多批次、多库位分别记账；可为物料拍照/上传图片；物料型号、厂商、封装、库位为必填项。
- **库存列表**：按编码 / 型号 / 厂商 / 批次 / 库位搜索，支持回填编辑物料资料。
- **操作日志**：入库、出库、资料修改流水，最新在前，支持按条码筛选与分页加载。
- **系统工具**：导出 / 导入 JSON 备份、清空全部数据。

## 目录结构

```
wms-ele-offline/
├── index.html                # Vite 入口
├── vite.config.js            # 单文件构建、Vant 按需引入、@ 别名
├── .github/workflows/        # GitHub Pages 自动部署
├── public/
│   └── favicon.svg
└── src/
    ├── main.js               # 入口：申请持久化存储、挂载应用
    ├── App.vue               # 根页面（Tab 容器）
    ├── components/
    │   └── ScanBar.vue       # 扫码组件（摄像头 + 相册）
    ├── views/
    │   ├── ScanWork.vue      # 扫码作业
    │   ├── StockList.vue     # 库存列表
    │   ├── LogList.vue       # 操作日志
    │   └── SystemTool.vue    # 系统工具
    ├── service/
    │   ├── db.js             # IndexedDB 封装、数据迁移、原子事务
    │   ├── materialService.js# 出入库、物料资料业务
    │   └── backupService.js  # JSON 导出 / 导入（兼容 v1 备份）
    └── utils/
        └── common.js         # 时间格式化等工具
```

## 数据模型（IndexedDB v6）

数据库名 `SimpleWMS`，包含三个 object store：

| Store | 主键 | 说明 |
| --- | --- | --- |
| `stock` | `id`（自增） | 库存记录，唯一索引 `[code, batch, location]`，索引 `code` |
| `log` | `id`（自增） | 出入库 / 资料修改流水，索引 `materialCode` |
| `image` | `code` | 物料图片（压缩后的 base64 dataURL），每个条码一张 |

`stock` 记录字段：`code`、`model`、`brand`、`package_type`、`spec`、`batch`、`location`、`unit`、`stock`、`remark`、`updateTime`（毫秒时间戳）。

> 从旧版本（v4，`material` 以 `code` 为主键）升级时会自动迁移到 `stock`，一个旧条码对应一条「批次/库位为空」的库存记录。

## 开发与构建

```bash
npm install
npm run dev      # 本地开发，http://localhost:8080
npm run build    # 输出 dist/index.html（单文件）
npm run preview  # 预览构建产物
```

## 备份格式

导出文件为 JSON，v3 格式：

```json
{
  "version": 3,
  "exportTime": 1730000000000,
  "stock": [{ "code": "...", "batch": "...", "location": "...", "stock": 100 }],
  "stockLog": [{ "materialCode": "...", "type": "in", "num": 100, "ts": 1730000000000 }],
  "images": [{ "code": "...", "dataUrl": "data:image/jpeg;base64,..." }]
}
```

导入时兼容旧版 `{ "material": [...], "stockLog": [...] }` 格式（无图片字段时按无图片处理）；导入会整体覆盖现有数据，且先校验后写入。

## 注意事项

- **摄像头需要安全上下文**：通过局域网 `http://192.168.x.x:8080` 在手机上访问时，浏览器会拒绝摄像头权限。请使用 HTTPS，或改用「相册选图识别」。
- **数据只存在当前浏览器**：清理浏览器数据、卸载浏览器或换设备都会丢失数据，请定期使用「导出备份」。
- 已通过 `navigator.storage.persist()` 申请持久化存储，但浏览器仍可能因用户手动清理而删除数据。
