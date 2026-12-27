# 任务推演评估系统 0.3 设计说明

> 版本 0.3.0 · 开发预览 · 面向指挥中心内网的 WGS84 数字孪生推演、分析与汇报系统。本文是 0.3 地理底座重做后的设计基线。

## 1. 定位与边界

**是什么**：带真实地理底座的任务推演、分析与汇报系统。讲解员在 1920×1080 或 4K 大屏上完整讲一条任务线，分析结论可追溯到来源、模型版本与数据修订，会后生成不可变的汇报摘要；地球不是贴图背景，而是一个可拖拽、缩放、点击拾取的 WGS84 椭球，承载真实地形、场址、测控站、弹道与后续真实基地模型。

**0.3 的核心变化**：0.2 的球形舞台与 Three.js 渲染整体退役，不保留兼容；渲染层改为 CesiumJS，领域层改为 WGS84 椭球，数据层加入离线 DEM、影像瓦片、多发射场 / 多测控站。0.2 的业务能力（登录、角色、数据修订、审批发布、审计、汇报摘要、系统管理）全部保留。

**模型说明**：0.3 的内置任务来自公开资料；弹道为 WGS84 椭球、地固旋转参考系中的 3-DOF 质心模型，计入中心引力、J2、离心力、科里奥利项；遥测、链路、风险与评分按确定性规则计算。公开近似数据与模型假设必须在界面和汇报摘要中披露，不把未验证模型用于正式任务结论。

**0.3 的验收基线**

1. 版本 0.3.0、模型版本 `lm2d-wgs84-3dof-2026.12` 在界面 / 构建 / 文档一致。
2. 渲染层与领域层均为 WGS84 椭球与 ECEF，不存在球面或 Three.js 回退路径。
3. 离线内网可完成「登录 → 选任务 → 浏览 WGS84 地球 / 点击站点 → 汇报导播 → 打印摘要」。
4. 地形、影像、场址模型、Cesium Worker 全部同源；无 Cesium ion、CDN 或外部请求。
5. 四个发射场与七个测控站为数据驱动，站点 / 发射场可点击拾取；太原 LC-9 以 1:1 GLB 锚定。
6. `npm run verify` 与 13 条 Playwright E2E 全绿。

**当前不做**：经独立验证的弹道模型、真实遥测 / 实时数据接入、倾斜摄影 / 点云 / 3D Tiles 的入库调度、自动对接中心业务系统、多节点 HA、移动端、等保定级本身。

## 2. 技术选型

| 方案 | 判断 |
|---|---|
| **React + TypeScript + Vite + CesiumJS 1.148.1（选用）** | WGS84 椭球、ECEF、椭球相机、地形 / 影像瓦片、3D Tiles、glTF 与拾取都是 Cesium 原生能力；业务图表、管理后台、打印报告仍是同一 React Web 栈。 |
| Three.js / React Three Fiber（0.2 旧路径） | 已移除。椭圆地球的真实地形、多站点、瓦片调度、坐标互通都需要自研；旧的自定义球面坐标不能继续作为领域坐标。 |
| Qt + OSG + OSGEarth / UE | 仅在强制原生、WebGL2 不可用或需要电影级展陈且配专职游戏美术时重评；当前产品核心是数据、解释、报告与管理。 |
| 后端 | Fastify 5 + Zod + `pg` / PGlite + 版本化 SQL 迁移；PostgreSQL 是唯一持久状态。 |

**运行期唯一硬约束**：内网不访问外网、不用 CDN。字体、Cesium Workers / Assets / Widgets、DEM 高度栅格、影像瓦片、GLB、脚本全部同源随发布包交付；Cesium ion 的在线底图 / 地形服务不使用。

## 3. 信息架构与体验

| 工作区 | 内容 |
|---|---|
| 态势总览 | 可交互 Cesium WGS84 地球：真实地形、影像、真实夜半球灯光、四个发射场、七个测控站、整条任务弹道；拖拽 / 滚轮由 Cesium 原生相机控制；点击站点打开测控抽屉，点击场址打开 WGS84 场址卡片与「进入任务推演」；「开始推演」「汇报导播」 |
| 任务推演 | 单一自适应跟随镜头：1:1 箭体 + LC-9 GLB → 位置标记 → 地球轨道图连续过渡；滚轮缩放、拖拽环绕、回到火箭近景；弹道 / 目标轨道 / 测控链路 / 风险 / 标签图层可开关 |
| 分析评估 | 参数比对 / 遥测数据 / 链路电平 / 风险分析 / 综合评估；共用同一任务时钟；右侧小地球同样由 Cesium 渲染并自动跟随飞行器 |
| 系统管理 | 仅管理员可见：任务数据包修订管理、用户与角色、审计日志、系统状态 |

设计要点：

- 深空蓝黑 + 遥测青 + 发动机橙；中文衬线标题 + 等宽数字；单一 `ClockDriver` 驱动任务时钟；90 秒汇报导播脚本驱动同一 store；自绘 SVG 图表；`prefers-reduced-motion`；WebGL2 检测与 `GlobeErrorBoundary` 等价的 Cesium 错误回退。
- **一个视口只有一套渲染器**：Overview / Replay / Analysis 各自挂载一个 CesiumWidget，卸载时 `destroy()`；回放禁用 Cesium 自带相机控制器，由 `followCameraPose()` 统一输出 ECEF 位姿并写入 store 的 zoom / yaw / pitch。
- **视口拾取**：`scene.drillPick` 穿透轨迹线等覆盖物，命中 `station:*` / `launch:*` / `risk:*` / `vehicle` 后写入同一 store，不建立第二份选中状态。
- **相机尺度**：近景 70–132 m 到最远 3.7 个地球半径连续可变；近景为真实尺寸 Cesium 圆柱装配，远距离是同一位置上的 billboard 标记；近景用相机方向头灯照明，远距离恢复任务时刻太阳光照与夜光层。

## 4. 数据与模型

### 4.1 坐标与椭球

- 椭球：WGS84，`a = 6378.137 km`，`f = 1 / 298.257223563`，`e² = f(2−f)`；`b ≈ 6356.752314 km`，平均半径 `(2a+b)/3 ≈ 6371.008772 km`。
- 领域层 `src/domain/geodesy.ts`：`geodeticToEcef(latDeg, lonDeg, heightM)` / `ecefToGeodetic` 固定点迭代互转；经纬度为大地经纬度，高度为 WGS84 椭球高（米）；ECEF 单位 km（渲染边界 ×1000 转 Cesium 米）。局部东北天由椭球法线构造（`up` 为大地法线，不再是地心径向）。
- 椭球面距离用 Vincenty inverse；发射方位由椭球当地水平方向与轨道倾角数值求解（太原 → 97.44° SSO 约 189.55°）。
- 渲染层 Cesium 默认 `Ellipsoid.WGS84` 与领域 ECEF 同轴同向：+X 过 0°N/0°E，+Y 过 0°N/90°E，+Z 过北极。
- 数据中的高度是近似值：场址椭球高取离线 DEM 双线性采样并圆整到米；DEM 源为约 EGM96 正常高，尚未加大地水准面改正；坐标系与高程基准的最终精度须由实测控制点 / 似大地水准面模型校核。

### 4.2 站点、地形与影像

- `LAUNCH_SITES`：`taiyuan-lc`（太原 LC-9，38.863128°N / 111.589567°E，h 1461 m，`modelUrl: models/lc9/launch_complex.glb`）、`jiuquan`、`xichang`、`wenchang`。每个站点含 `latDeg / lonDeg / heightM / note / sourceId / modelUrl? / tilesetUrl?`。
- `STATIONS`：`taiyuan / chengdu / sanya / kashgar / jiamusi / qingdao / kunming` 七个测控站，WGS84 经纬高、仰角门限、设备标识。`Mission.stationIds?` 可选选择站网子集；缺省全部七个。
- `MissionModel.launchSite` / `MissionModel.stations` 随任务解析并向 UI 提供；不再有全局 `MISSION_SITE` 常量或硬编码 LC-9 坐标。
- 地形：`scripts/build_terrain_grids.py` 从 AWS Open Data Terrain Tiles（Terrarium）取公开 DEM，生成 int16 LE 高度栅格 + `index.json`：世界 0.25°（z3）、东亚 0.05°（z6）、四个发射场 0.001°（z11，覆盖各自完整 Cesium level-8 瓦片以便四叉树从区域层细化进本地层）。运行时 `createOfflineTerrainProvider()` 用 Cesium `CustomHeightmapTerrainProvider`（65×65）双线性采样，覆写 `getTileDataAvailable` 按栅格 `maxLevel` 限制细化；不访问网络。
- 影像：`scripts/build_imagery_tiles.py` 将 NASA GIBS Blue Marble 8K 日图与亚洲细节重投影为自托管 XYZ JPEG（base z0–4，asia z4–7，night z0–3）；`UrlTemplateImageryProvider` 读取，夜景层 `dayAlpha=0 / nightAlpha=1` 只在真实夜半球显示。
- 影像 / DEM 下载与转换只在数据准备阶段执行；构建与运行不联网。生成结果随源码提交（`public/terrain`、`public/imagery`）；`public/cesium` 由 `scripts/sync-cesium-assets.mjs` 从 npm 包同步且被 gitignore。

### 4.3 3-DOF 模型（0.3）

- 状态：ECEF 位置 / 速度，地固旋转参考系（角速度 `Ω = 7.292115×10⁻⁵ rad/s`）。
- 加速度：WGS84 中心引力 + J2 带谐项（`J2 = 1.08262668×10⁻³`）、离心加速度 `Ω²(x,y,0)`、科里奥利项 `−2Ω×v`、按 ECEF 相对速度的指数大气阻力、分段推力 / 质量流；推力方向由当前点的 WGS84 当地东北天与俯仰程序确定。
- 积分：RK4，0.05 s；时间采样 1 Hz，T−10 → T+790 s；主任务姿态 / 质量 / 推力等未公开参数仍为透明假设。
- 0.2 → 0.3 标定：为补偿旋转椭球（J2 / 离心 / 科里奥利）影响，将两个未公开模型假设 `dragCdA` 4.2 → 3.05、游机排气速度 3300 → 3335 m/s；主任务标定结果约 Max-Q 16.83 kPa @ 76.7 s、最大过载 5.73 g @ 322.6 s、入轨 530.4 km / 7.600 km/s / FPA 0.85°、评估 92 A（4 条 warning：初段覆盖空窗 + 3 条链路余量）。
- 仍忽略：风、升力、高阶重力场、发动机瞬态、闭环制导、分离扰动；不是经过独立验证的弹道模型。
- 太阳几何：`solar.ts` 用低精度太阳赤纬 / 日下点计算任务时刻太阳方向与站点高度；宏图一号发射时太原太阳高度约 −1.2°。0.2 的“日下点东移 16°”艺术化照明已删除；总览光照与夜半球从此真实，回放近景头灯仅是相机补光。
- 目标轨道环为入轨点处的瞬时圆轨道（用于显示，不是星历传播）。

### 4.4 数据治理

- 0.2 已建立的数据包状态机、审批、修订哈希、模型版本与报告快照机制不变；`packageSchema: 1`，`payload` 增加可选 `stationIds`。
- 公开来源仍集中在 `src/data/sources.ts`；新增 `public-launch-sites`、`public-ttc-network`、`aws-terrain-tiles`，站址 / 场址的来源由 `sourceId` 指向。
- 模型版本升级为 `lm2d-wgs84-3dof-2026.12`，旧模型产物缓存自然失效；历史报告快照仍按其固化的模型版本与校验和可核对。

## 5. 数据流与安全

```text
React SPA (auth → missionData → simulation store)
   │ 同源 fetch，cookie + CSRF
Fastify（鉴权 / RBAC / Zod / CSRF / 统一错误）
   ├─ missions.ts   数据包状态机 + buildMissionModel + model_artifacts 缓存
   ├─ reports.ts    报告快照 + SHA-256
   ├─ audit.ts      只追加哈希链
   └─ users.ts      本地账号 / 角色
PostgreSQL 16+（生产） / PGlite（dev / test）

浏览器 CesiumJS
   ├─ public/terrain  int16 DEM 栅格 → CustomHeightmapTerrainProvider
   ├─ public/imagery  XYZ 瓦片 → UrlTemplateImageryProvider
   ├─ public/cesium   Workers / Assets / ThirdParty / Widgets（自托管）
   └─ public/models   Blender GLB → Entity model → ENU 锚定
```

- 鉴权、权限、审计、CSRF、安全头与 0.2 一致；CSP 已允许 `worker-src 'self' blob:`；`public/cesium-base.js` 为同源本地脚本（CSP `script-src 'self'` 允许）。若后续启用 Draco / KTX2 压缩瓦片，需要为 WASM 解码补 `wasm-unsafe-eval`。
- Cesium 运行时资源不来自 CDN；`window.__sandbox` 仅 dev 存在并额外暴露只读 `cesium` 测试桥（生产构建由 `import.meta.env.DEV` 移除）。

## 6. 验证

- 领域 / 场景单测 33：`geodesy.test.ts`（WGS84 定义 / 互转 / 大地纬度 vs 地心纬度 / ENU / Vincenty / 方位）、`flight.test.ts`（旋转椭球 J2 标定与地质坐标一致性）、`model.test.ts`（站点 / 风险 / 评估 / 轨道环）、`link.test.ts`、`scene/adaptiveCamera.test.ts`（WGS84 跟随相机位姿、尺度和正交性）。
- 服务端集成 17（PGlite）：鉴权、CSRF、限速、代理、数据包生命周期、报告快照、审计、用户管理。
- E2E 13（Playwright / Edge，dev-anonymous + PGlite）：总览离线加载、WGS84 站点 / 场址点击拾取、任务切换、回放时钟、单一 Cesium 舞台跨旧切点、滚轮缩放 / 拖拽 / 复位、分析标签页与图表联动、风险定位、汇报导播、抽屉、关于、报告打印、系统管理。
- `npm run verify` = typecheck + lint + validate:data + vitest + build；`npm run test:e2e` 另跑 E2E。

## 7. 已知边界与后续

- 公开近似场址 / 高程与公开 DEM 只能支撑原型级真实感；真实交付需实测控制点、WGS84 / CGCS2000 与高程基准转换、米级正射影像 / DEM、站址审批。
- 倾斜摄影 / OSGB / 点云 / BIM 的 3D Tiles 管线（生产、LOD、纹理压缩、离线托管）尚未接入；`SitePosition.tilesetUrl` 只保留数据位。当前基地为 Blender 导出的 LC-9 GLB；其它发射场暂无 1:1 模型。
- 测控站设备、任务段与链路仍为任务配置 / 模型推导，不代表真实测控网排班；所有站默认参与，可通过 `stationIds` 选择。
- 公开 8K 亚洲影像约 0.9 km 级地面细节，不能替代米级正射 / 倾斜摄影；`maxLevel` 以上地形由父瓦片上采样。
- 后续路线：3D Tiles 资产接入与 LOD 预算、更多工位模型、真实遥测 / 链路适配器、经独立验证的模型、中心业务系统与统一身份、安全与部署验收。
