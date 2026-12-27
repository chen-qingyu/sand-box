# 设计说明

> 任务推演评估系统 0.4.0 · 开发预览 · 模型版本 `lm2d-wgs84-3dof-2026.12`

## 1. 定位与边界

**是什么**：面向指挥中心内网的任务推演、分析与汇报系统。讲解员可在 1920×1080 或 4K 大屏上完整讲一条任务线，分析结论可追溯到来源、模型版本与数据修订，会后生成不可变的汇报摘要。地球是可拖拽、缩放、点击拾取的 WGS84 椭球，承载真实地形、场址、测控站与弹道。

**任务模型**：一个任务就是一次运载火箭发射，以火箭型号与发射批次（遥号）标识，例如 `CZ2D-Y90` / 长征二号丁 遥九十。载荷只是任务的属性，不限于卫星。进入系统后首先显示发射任务选择界面；选定后进入该任务的态势总览，顶栏「当前发射任务」或 `M` 可返回选择。带 `?mission=<id>&workspace=<workspace>` 的链接直接进入指定任务。

**验收基线**

1. 产品版本 0.4.0 取自 `package.json`（单一来源），与模型版本 `lm2d-wgs84-3dof-2026.12` 在界面、构建与文档中一致。
2. 渲染层与领域层均使用 WGS84 椭球与 ECEF，没有球面坐标回退路径。
3. 离线内网可完成「登录 → 选任务 → 浏览地球 / 点击站点 → 汇报导播 → 打印摘要」。
4. 地形、影像、场址模型、Cesium Worker 全部同源；无 Cesium ion、CDN 或外部请求。
5. 四个发射场与七个测控站数据驱动、可点击拾取；太原 LC-9 以 1:1 GLB 锚定。
6. `npm run verify` 与 13 条 Playwright E2E 全部通过。

**不在范围**：经独立验证的弹道模型、真实遥测 / 实时数据接入、倾斜摄影 / 点云 / 3D Tiles 的入库调度、自动对接中心业务系统、多节点 HA、移动端、等保定级本身。

## 2. 技术选型

| 层 | 选型 |
|---|---|
| 前端 | React 19 + TypeScript + Vite；CesiumJS 1.148.1 负责 WGS84 椭球、相机、地形 / 影像瓦片、glTF、拾取与渲染；图表自绘 SVG |
| 领域 | 纯 TypeScript：`src/domain`，不依赖 Cesium，服务端与测试共用同一份实现 |
| 后端 | Fastify 5 + Zod + `pg` / PGlite + 版本化 SQL 迁移；PostgreSQL 16+ 是生产唯一持久状态 |
| 离线 | 运行期不访问外网、不用 CDN；字体、Cesium 运行时、DEM、影像、GLB 全部同源随发布包交付 |

## 3. 信息架构与体验

| 工作区 | 内容 |
|---|---|
| 选择发射任务 | 登录后的入口（`MissionSelect`）：按发射时间倒序的紧凑列表，每页 10 条，支持关键词搜索与年份 / 发射场筛选；展示运载火箭 / 遥号、发射时间、发射场、载荷 / 用途；选定后按需加载该任务模型并进入态势总览 |
| 态势总览 | Cesium 地球：地形、影像、夜半球灯光、四个发射场、七个测控站与整条弹道；拖拽 / 滚轮；点击站点打开测控抽屉，点击场址打开场址卡片并可进入推演；「开始推演」「汇报导播」 |
| 任务推演 | 单一自适应跟随镜头：1:1 箭体 + LC-9 GLB → 位置标记 → 地球轨道连续过渡；滚轮缩放、拖拽环绕、回到近景；弹道 / 目标轨道 / 测控链路 / 风险 / 标签图层可开关 |
| 分析评估 | 参数比对 / 遥测数据 / 链路电平 / 风险分析 / 综合评估；共用任务时钟；小地球由 Cesium 渲染 |
| 系统管理 | 仅管理员可见：任务数据修订、用户与角色、审计日志、系统状态 |

- 深空蓝黑 + 遥测青 + 发动机橙；中文衬线标题 + 等宽数字；单一 `ClockDriver` 驱动任务时钟；约 90 秒的汇报导播脚本驱动同一 store；支持 `prefers-reduced-motion`；WebGL2 不可用时显示文字回退，其余面板仍可使用。
- **一个视口只有一套渲染器**：`SceneCanvas` 以 `overview / replay / mini` 三种形态挂载一个 `CesiumWidget`，卸载时 `destroy()`。回放禁用 Cesium 自带相机控制器，由 `followCameraPose()` 输出 ECEF 位姿，按 store 中的距离 / yaw / pitch 取景。
- **视口拾取**：`scene.drillPick` 穿透轨迹线等覆盖物，命中 `station:*` / `launch:*` / `risk:*` / `vehicle` 等实体后写入同一 store，不建立第二份选中状态。
- **相机尺度**：跟随距离 70 m → 3.7 个地球半径连续可变；近景是真实尺寸的 Cesium 圆柱装配，远距离切换为同一位置上的 billboard 标记；近景用相机方向头灯照明，远距离使用任务时刻太阳光照与夜光层。
- **大量任务**：任务目录不是卡片墙。数据源是已发布的 `MissionSummary`（含 `siteId / vehicleId / payloadSummary / payloadHighlights`），`missionBrowser.ts` 用纯函数完成关键词搜索、年份 / 发射场筛选、按发射时刻倒序和 10 条分页（137 条边界有单测）；页面只渲染当前页。首页只请求 `/api/v1/missions` 摘要，进入某次任务时才请求 `/api/v1/missions/:id/model`；对比任务模型按需加载；返回选择页清空已加载模型。深链先加载该任务模型再进入。

## 4. 数据与模型

### 4.1 坐标与椭球

- WGS84：`a = 6378.137 km`，`f = 1 / 298.257223563`，`e² = f(2−f)`，`b ≈ 6356.752314 km`，平均半径 `6371.008772 km`。
- `src/domain/geodesy.ts`：`geodeticToEcef(latDeg, lonDeg, heightM)` / `ecefToGeodetic`（固定点迭代）互转；经纬度为大地经纬度，高度为 WGS84 椭球高（米）；ECEF 单位 km，渲染边界 ×1000 转 Cesium 米。ENU 由椭球法线构造（`up` 是大地法线，不是地心径向）。
- 椭球面距离用 Vincenty inverse；发射方位由当地水平面与轨道倾角数值求解（太原 97.44° SSO 约 189.55°）。
- Cesium 默认 `Ellipsoid.WGS84` 与领域 ECEF 同轴同向：+X 过 0°N/0°E，+Y 过 0°N/90°E，+Z 过北极。
- 场址椭球高取离线 DEM 双线性采样并圆整到米；DEM 源为近似 EGM96 正常高，未做大地水准面改正。最终精度须由实测控制点 / 似大地水准面模型校核。

### 4.2 站点、地形与影像

- `LAUNCH_SITES`：`taiyuan-lc`（太原 LC-9，38.863128°N / 111.589567°E，h 1461 m，`modelUrl: models/lc9/launch_complex.glb`）、`jiuquan`、`xichang`、`wenchang`；字段含 `latDeg / lonDeg / heightM / note / sourceId / modelUrl? / tilesetUrl?`。
- `STATIONS`：`taiyuan / chengdu / sanya / kashgar / jiamusi / qingdao / kunming`，含 WGS84 经纬高、仰角门限、设备标识。`Mission.stationIds?` 可选站网子集，缺省用全部七个；`MissionModel.launchSite` / `.stations` 随任务解析提供。
- `MISSIONS`（内置）：`cz2d-y90` 长征二号丁 遥九十、`cz2d-y71` 长征二号丁 遥七十一、`cz2d-y88` 长征二号丁 遥八十八。`name / code / designation` 标识发射任务与遥号，`payloadSummary` 概述载荷 / 用途，载荷详情在 `payloadCount / payloadHighlights`。
- **地形**：`scripts/build_terrain_grids.py` 从 AWS Open Data Terrain Tiles（Mapzen / Terrarium）采样为 int16 LE 高度栅格 + `index.json`。分辨率与 `maxLevel`：世界 0.25° / 3，东亚 0.05° / 7，四个发射场 0.001° / 12。运行时 `createOfflineTerrainProvider()` 使用 Cesium `CustomHeightmapTerrainProvider`（65×65）双线性采样，并用 `getTileDataAvailable` 按各栅格 `maxLevel` 限制细化；不访问网络。
- **影像**：`scripts/build_imagery_tiles.py` 生成自托管 XYZ JPEG 共 1308 张：NASA GIBS Blue Marble 全球底图 z0–4（341 张）、亚洲细节 z4–7（882 张，裁剪 78–142°E / 0–56°N）；夜景 z0–3（85 张）来自 Solar System Scope（CC BY 4.0）。`UrlTemplateImageryProvider` 读取，夜景层 `dayAlpha=0 / nightAlpha=1`，只在真实夜半球显示。
- 影像 / DEM 下载与转换只在数据准备阶段执行，结果随源码提交在 `public/terrain`、`public/imagery`；`public/cesium` 由 `scripts/sync-cesium-assets.mjs` 在 `predev` / `prebuild:web` 时从 npm 包同步，被 gitignore。

### 4.3 3-DOF 模型

- 状态：ECEF 位置 / 速度，地固旋转参考系，`Ω = 7.292115×10⁻⁵ rad/s`。
- 加速度：WGS84 中心引力 + J2 带谐项（`J2 = 1.08262668×10⁻³`）、离心加速度 `Ω²(x,y,0)`、科里奥利项 `−2Ω×v`、按 ECEF 相对速度的指数大气阻力、分段推力 / 质量流；推力方向由当前点的 WGS84 当地东北天与俯仰程序确定。
- 积分：RK4，步长 0.05 s；轨迹按 1 Hz 采样，范围 T−10 → T+790 s。质量分配、比冲、阻力面积、俯仰程序、游机参数等未公开量为透明假设，集中在 `flight.ts` 并标定到公开节点与目标轨道。
- 主任务 `cz2d-y90`（长征二号丁 遥九十）当前标定：Max-Q 约 16.7 kPa @ 76.7 s，最大过载 5.73 g @ 322.6 s，入轨约 530.4 km / 7.600 km/s / FPA 0.85°；综合评估 92 分 A 级，4 条 warning（起飞初段覆盖空窗 + 3 条链路余量不足）。
- 不包含：风、升力、高阶重力场、发动机瞬态、闭环制导、分离扰动；不是经过独立验证的弹道模型。
- 太阳几何：`solar.ts` 按低精度太阳赤纬 / 日下点计算任务时刻太阳方向与站点高度；`cz2d-y90` 发射时太原太阳高度约 −1.2°。总览光照与夜半球由此确定，回放近景头灯仅是相机补光。
- 目标轨道环为入轨点处的瞬时圆轨道，用于显示，不是星历传播。

### 4.4 数据治理

- 声明式任务数据包 `{ packageSchema: 1, payload: Mission }`，`payload` 可带 `stationIds` 与载荷说明 `payloadSummary`。导入经 Zod 校验和一次完整 `buildMissionModel` 校验后进入 `validated`；审批 / 发布 / 下架的状态机与审计见 `docs/BACKEND.md`。
- 修订内容不可变；`revision = sha256(canonicalJson(payload))[0..16]`；模型结果按 `(revisionId, modelVersion)` 缓存在 `model_artifacts`，模型版本升级后旧缓存自然失效，历史报告仍按固化的版本与校验和核对。
- 公开来源集中在 `src/data/sources.ts`；场址 / 测控站 / DEM 的来源由 `sourceId` 指向。

## 5. 数据流与安全

```text
React SPA (auth → missionData → simulation store)
   │ 同源 fetch，Cookie 会话 / CSRF
Fastify（鉴权 / RBAC / Zod / CSRF / 统一错误）
   ├─ missions.ts   数据包状态机 + buildMissionModel + model_artifacts 缓存
   ├─ reports.ts    汇报快照 + SHA-256
   ├─ audit.ts      只追加哈希链
   └─ users.ts      本地账号 / 角色
PostgreSQL 16+（生产） / PGlite（dev / test）

浏览器 CesiumJS
   ├─ public/terrain  int16 DEM → CustomHeightmapTerrainProvider
   ├─ public/imagery  XYZ 瓦片 → UrlTemplateImageryProvider
   ├─ public/cesium   Workers / Assets / ThirdParty / Widgets（自托管）
   └─ public/models   GLB → Entity model → WGS84 / ENU 锚定
```

- 会话 Cookie 为 `HttpOnly + SameSite=Strict`；local 模式的非 GET 请求要求 `X-CSRF-Token`；角色权限与审计细节见 `docs/BACKEND.md`。
- 生产 CSP：`script-src 'self' 'wasm-unsafe-eval'`（Cesium 需要 WASM）、`worker-src 'self' blob:`、`object-src 'none'`、`frame-ancestors 'none'`；`public/cesium-base.js` 为同源本地脚本。
- 开发构建才会挂载 `window.__sandbox` 测试桥（含只读 Cesium 状态），生产构建由 `import.meta.env.DEV` 移除。

## 6. 验证

- 领域 / 场景单测 33：`geodesy.test.ts`（9）、`flight.test.ts`（9）、`link.test.ts`（4）、`model.test.ts`（8）、`scene/adaptiveCamera.test.ts`（3）。覆盖 WGS84 定义与互转、ENU / Vincenty / 方位、旋转椭球 3-DOF 标定、链路与风险、评估与轨道环、跟随相机位姿与尺度。
- 任务目录单测 3：`components/missionBrowser.test.ts`，覆盖排序、多关键词搜索、年份 / 发射场筛选与 137 条任务的分页边界。
- 服务端集成 17（内存 PGlite）：`server/app.test.ts`，覆盖鉴权与账号、CSRF、登录限速、代理身份头、数据包生命周期、报告快照、审计哈希链、用户管理。
- E2E 13（Playwright / Edge，`npm run dev` 的 dev-anonymous + PGlite + seed）：发射任务选择入口、总览离线加载、站点 / 场址拾取、返回任务选择并重置上下文、回放时钟与跨场段连续性、滚轮 / 拖拽 / 复位、连续 Cesium 舞台、分析标签与图表联动、风险定位、汇报导播、抽屉、关于、报告打印、系统管理。
- `npm run verify` = typecheck + lint + validate:data + vitest（53）+ build；`npm run test:e2e` 另跑 E2E。

## 7. 已知边界与后续

- 公开近似场址 / 高程与公开 DEM 只支撑原型级真实感；真实交付需实测控制点、WGS84 / CGCS2000 与高程基准转换、米级正射影像 / DEM、站址审批。
- 倾斜摄影 / OSGB / 点云 / BIM 的 3D Tiles 管线尚未接入，`SitePosition.tilesetUrl` 仅保留字段；当前只有 LC-9 的 Blender GLB，其它发射场没有 1:1 模型。
- 测控站设备、任务段与链路为任务配置或模型推导，不代表真实测控网排班；可通过 `stationIds` 选择参与站。
- 8K 亚洲影像约 0.9 km 级细节，不能替代米级正射 / 倾斜摄影；地形超过 `maxLevel` 后由父瓦片上采样。
- 后续方向：3D Tiles 资产接入与 LOD 预算、更多工位模型、真实遥测 / 链路适配器、独立验证的模型、中心业务系统与统一身份、安全与部署验收。
