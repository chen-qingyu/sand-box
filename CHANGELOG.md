# 更新日志

## 0.4.0 · 开发预览 — 2026-12-27

### 发射任务模型
- 任务模型改为以运载火箭发射为中心：一个任务 = 一次火箭发射，以火箭型号与遥号标识。内置任务改为 `cz2d-y90` 长征二号丁 遥九十、`cz2d-y71` 长征二号丁 遥七十一、`cz2d-y88` 长征二号丁 遥八十八；载荷 / 用途作为附加信息（新增可选 `payloadSummary`）。
- 登录后首先进入「选择发射任务」界面，不再自动进入某个任务；选定任务后进入态势总览。顶栏「当前发射任务」或 `M` 可返回选择界面，带 `?mission=<id>&workspace=<workspace>` 的链接可直接打开指定任务。

### 大规模任务目录与按需加载
- 任务选择页改为面向数百次发射的紧凑目录：关键词搜索、年份 / 发射场筛选、按发射时间倒序、每页 10 条分页。
- 模型按需加载：入口只请求 `/api/v1/missions` 摘要，选中任务时才请求该任务的模型；对比任务另行按需加载，返回选择页释放模型。摘要新增 `siteId / vehicleId / payloadSummary / payloadHighlights`。
- 跨任务评分横条移除；参数比对改为下拉选择对比任务并按需加载比较模型。

### 版本与验证
- 产品版本以 `package.json` 的 `version` 为单一来源：`server/meta.ts`、`src/appMeta.ts`、发布打包、界面、健康 / 系统接口与报告快照均读取该值；测试改为读取同一版本，不再硬编码产品版本。
- 测试：领域 / 场景单测 33、任务目录单测 3（含 137 条分页边界）、服务端集成 17（PGlite）、Playwright E2E 13；覆盖发射任务搜索与选择入口、WGS84 站点 / 场址拾取、Cesium 连续缩放与回放时钟。
- README、DESIGN、BACKEND、DEPLOYMENT、OPERATIONS 与截图同步到 0.4.0。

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
