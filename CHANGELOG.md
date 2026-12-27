# 更新日志

## 0.3.0 · 开发预览 — 2026-12-27

### 地理底座与模型
- 渲染层使用 CesiumJS 1.148.1；领域层 `geodesy.ts` 使用 WGS84 椭球：大地纬度 / 椭球高、ECEF 互转、椭球法线 ENU、Vincenty 测地线、椭球面发射方位求解。
- 3-DOF 模型在地固旋转 WGS84 椭球中积分：中心引力 + J2、离心力、科里奥利项、指数大气阻力与分段推力；模型版本 `lm2d-wgs84-3dof-2026.12`。主任务标定为约 530.4 km / 7.600 km/s，评估 92 A，4 条 warning。
- 太阳光照按任务时刻真实太阳方向计算：总览使用真实昼夜半球，回放近景头灯仅作相机补光。

### 离线数据与多站点
- AWS Open Data Terrain Tiles（Mapzen / Terrarium）公开 DEM 离线栅格：世界 0.25°、东亚 0.05°、四个发射场 0.001°，`CustomHeightmapTerrainProvider` 采样，无运行时联网。
- 自托管影像瓦片共 1308 张：NASA GIBS Blue Marble 全球底图与亚洲细节，Solar System Scope 夜景（CC BY 4.0）；所有瓦片同源。
- 四个发射场（太原 LC-9、酒泉、西昌、文昌）与七个测控站；`MissionModel` 按 `Mission.siteId` / `stationIds` 解析站点；LC-9 GLB 经 ENU 锚定到椭球。
- 总览站点、发射场、风险标记可拾取（`scene.drillPick`）；点击站点打开测控抽屉，点击场址打开场址卡片并可进入推演。

### 交互、测试与文档
- 单一自适应跟随镜头在 Cesium 中连续保持 1:1 箭体（动态圆柱装配）、位置标记与地球跟随；分析小地球同样使用 Cesium；滚轮缩放、拖拽环绕与复位沿用同一 store。
- 测试：领域 / 场景单测 33、服务端集成 17（PGlite）、Playwright E2E 13；覆盖 WGS84 站点 / 场址拾取、Cesium 连续缩放与回放时钟。
- 文档按 0.3.0 当前实现重写为 README、DESIGN、BACKEND、DEPLOYMENT、OPERATIONS。
