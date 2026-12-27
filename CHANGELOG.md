# Changelog

## 0.3.0 · 开发预览 — 2026-12-27

WGS84 数字孪生地理底座；不保留 0.2 的球形领域坐标或 Three.js 渲染兼容路径。

### 地理底座
- 渲染层整体切换到 CesiumJS 1.148.1；Three.js / React Three Fiber / postprocessing 及旧 `src/scene` 球面舞台全部移除。
- 领域层 `geodesy.ts` 改为 WGS84 椭球：大地纬度 / 椭球高、ECEF 互转、椭球法线 ENU、Vincenty 测地线、椭球面发射方位数值求解。
- 3-DOF 模型改在地固旋转 WGS84 椭球中积分：J2、离心力、科里奥利项；重新标定后主任务约 530.4 km / 7.600 km/s、评估 92 A。模型版本 `lm2d-wgs84-3dof-2026.12`。
- 发布包 / 构建版本升至 0.3.0。

### 离线真实数据与多站点
- 新增 AWS Open Data Terrain Tiles（Mapzen/Terrarium）公开 DEM 离线栅格：世界 0.25°、东亚 0.05°、四个发射场 0.001°；Cesium `CustomHeightmapTerrainProvider` 采样，无运行时联网。
- 新增 NASA GIBS Blue Marble 自托管 XYZ 影像 1308 张（全球 / 亚洲细节 / 夜间灯光），所有瓦片同源。
- 站点注册表：四个发射场（太原 LC-9、酒泉、西昌、文昌）与七个测控站（太原、成都、三亚、喀什、佳木斯、青岛、昆明），WGS84 经纬高；`MissionModel` 按 `Mission.siteId` / `stationIds` 解析；LC-9 BLEND→GLB 模型经 ENU 锚定到椭球。
- 移除“日下点东移”艺术化太阳照明；总览使用任务 UTC 真实光照与夜光，回放近景头灯仅作相机补光。

### 交互与镜头
- 总览地球可拖拽 / 缩放；站点、发射场、风险标记可拾取（`scene.drillPick`），点击站点打开测控抽屉，点击场址打开 WGS84 场址卡片并可进入推演。
- 单一自适应跟随镜头在 Cesium 中保持近景 1:1 箭体 → 位置标记 → 地球跟随；滚轮、拖拽、回到近景沿用同一 store 契约。真实尺寸箭体为动态 CallbackPositionProperty 圆柱装配。
- 分析评估小地球同样使用 Cesium；mini 模式隐藏冗余标签。

### 测试与文档
- 领域 / 场景单测 33、服务端集成 17、Playwright E2E 13；新增 WGS84 站点 / 场址拾取与 Cesium 连续缩放 / 混合光照 E2E。
- 重写 README / DESIGN 的地理底座、数据边界与验证说明；SourcesDrawer 披露 DEM / 影像 / 椭球 / 模型边界。

## 0.2.0 · 开发预览 — 2026-12-26

首个面向指挥中心内网的 0.2 基线；不兼容此前的旧接口与身份。

### 身份与版本
- 产品统一为通用名「任务推演评估系统」，版本单一来源 `package.json` = 0.2.0；包名 `mission-replay`。
- 移除旧品牌、个人项目定位与装饰性版本号文案；界面、文档统一为 0.2.0 开发预览。
- 「一键导播」统一为「汇报导播」。

### 前端
- 新增登录页、auth store、按登录态加载任务数据的新 API 流程；401/403 分流与登录后恢复深链。
- 顶栏数据修订徽标（显示当前 revision）、关于系统抽屉（版本、模型、数据修订、校验和、服务状态、许可）。
- 综合评估页新增「生成汇报摘要」与 A4 打印视图 `/?report=<id>`。
- 新增「系统管理」工作区：任务数据修订（导入 / 审批 / 发布 / 下架）、用户与角色、审计日志 / 哈希链、系统状态。
- 保留原有态势总览 / 任务推演 / 分析评估、单一自适应镜头、90 秒导播、自绘图表与三维资产。
- 生产构建不再暴露 `window.__sandbox` 调试全局（仅 dev）。

### 后端（重写）
- 用 Fastify 5 + Zod + PostgreSQL 16+（`pg` 连接池 + 版本化 SQL 迁移）替换 Node 原生 http 与内存 MissionService；开发 / 测试用 PGlite。
- 新 API `/api/v1`：health live/ready、auth login/logout/me、missions、model、reports、admin 数据包 / 用户 / 审计 / 系统状态；旧 `/health`、`/catalog`、`/me` 等废弃。
- 本地账号（scrypt 哈希、会话入库、HttpOnly + SameSite=Strict Cookie、空闲 / 绝对过期、失败限速、CSRF）与 proxy 可信身份头模式；多角色 RBAC；生产无匿名，dev-anonymous 仅回环。
- 审计日志只追加哈希链，与业务同事务；审计失败业务失败。
- 任务数据包：声明式 JSON、Zod + 模型构建双重校验、不可变修订哈希、状态机、非作者审批、审批文号 / 用途 / 有效期、同任务单发布、过期 / 下架隐藏、模型产物缓存。
- 数据包与结果不区分数据或模型等级：导入什么数据就是什么数据，通过审批发布即为当前任务数据。
- 不可变汇报快照（含来源、评估、风险、事件、模型限制、SHA-256）。
- 安全头（CSP）、请求 ID、统一错误结构、5 MB 请求体上限、健康 / 就绪探针、崩溃前优雅退出。

### 运维与文档
- 新增 `config/` 示例、`deploy/` systemd / Windows / Nginx 模板、`scripts/package-release.mjs` 发布打包。
- 重写 README / DESIGN / BACKEND；新增 DEPLOYMENT / OPERATIONS 手册。
- 测试：33 单元 + 17 服务端集成（PGlite）+ 12 Playwright E2E。

### 模型边界
- 0.2 使用 3-DOF 质心弹道与简化链路模型；弹道、遥测、AGC / SNR、风险与评分由当前模型版本计算，模型假设与适用范围见 `docs/DESIGN.md`。
- 经独立验证的模型与遥测 / 链路适配器留待 0.3。
