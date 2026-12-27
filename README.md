# 任务推演评估系统 0.3 · 开发预览

> 面向指挥中心内网的数字孪生飞行任务推演、分析与汇报系统。0.3.0 以 **CesiumJS + WGS84 椭球 + 离线 DEM / 影像** 重做地理底座：内置三条长征二号丁任务、四个真实发射场与七个测控站，飞机、场址和相机全部共享同一个 WGS84 / ECEF 世界坐标。模型假设与数据边界见 [docs/DESIGN.md](docs/DESIGN.md)。

![态势总览 0.3.0](docs/screenshots/overview-0.3.png)

## 0.3.0 是什么

- **真实椭球地理底座**：渲染层换成 CesiumJS 1.148.1，椭球 WGS84；领域层不再是球面近似——`src/domain/geodesy.ts` 使用 WGS84 定义常数、大地纬度、椭球高、ECEF 互转、当地东北天（大地法线）、Vincenty 椭球测地线与椭球面发射方位求解。没有旧的球面兼容路径。
- **真实地形与离线影像**：自托管 Heightmap 地形（世界 0.25°、东亚 0.05°、四个发射场 0.001° 多级 DEM）与 1308 张 XYZ 影像瓦片（NASA GIBS Blue Marble 全球底图 + 亚洲细节 + 真实夜半球灯光）。不访问 Cesium ion、CDN 或外部网络。
- **多站点与交互**：四个发射场（太原 LC-9、酒泉、西昌、文昌）与七个测控站（太原、成都、三亚、喀什、佳木斯、青岛、昆明）以 WGS84 经纬高入册；地球可拖拽、缩放、点击，站点拾取打开测控抽屉，发射场拾取打开场址卡片。
- **真实比例发射场与箭体**：Blender 导出的 LC-9 GLB 以 1:1 米制经 ENU 矩阵锚定到 WGS84 椭球；回放近景为真实 41.056 m 箭体的动态 Cesium 圆筒装配，拉远连续过渡到地球跟随，不再有近景 / 球面两套场景。
- **3-DOF 模型更新**：仍为透明、确定性的 3-DOF 质心模型，但改在 WGS84 椭球、地固旋转参考系中积分，计入 J2 带谐项、离心力与科里奥利项；指数大气、分段推力 / 质量流不变，并重新标定到目标轨道。
- **原有业务保留并升级**：登录 / 角色 / 审计 / 数据修订状态机 / 不可变汇报摘要 / 系统管理继续可用；版本 0.3.0，模型版本 `lm2d-wgs84-3dof-2026.12`。

0.3 仍不包含：经独立验证的弹道模型、真实遥测 / 实时数据接入、倾斜摄影 / 点云 / 3D Tiles 的入库与调度（现阶段的基地模型为 Blender GLB，数据契约已预留 `tilesetUrl` 扩展位）、与指挥中心业务系统自动对接、多节点 HA、移动端、等保定级本身。

## 快速开始

环境：Node.js ≥ 22.13、npm。生产数据库要求 PostgreSQL 16+；本地开发 / 测试默认用 PGlite（内存 PostgreSQL），不需要安装数据库。

```powershell
npm ci
npm run dev          # 先同步 Cesium 运行时资源；dev-anonymous + 内存 PGlite + 三条内置任务数据；API :8787，Vite :5173
```

打开 <http://127.0.0.1:5173>。`npm run dev` 只用于本机开发：匿名模式强制绑定 127.0.0.1，界面显示「开发环境 · 未鉴权」。`predev` / `prebuild:web` 会把 `node_modules/cesium/Build/Cesium` 的 `Assets / ThirdParty / Workers / Widgets` 同步到被 `.gitignore` 忽略的 `public/cesium/`；运行时所有请求同源。

### 本地账号模式（接近生产）

```powershell
$env:DB_DRIVER = 'pglite'
$env:AUTH_MODE = 'local'
$env:SEED_BUILTIN = 'true'
npm run admin -- user add admin --display 管理员 --roles sys_admin,data_admin,operator --password 'ChangeMe-2026'
npm run dev:api      # 读取上述环境变量；默认仍是 dev-anonymous 的 dev 入口请改用 dev:api
npm run dev:web
```

密码至少 10 位且同时包含字母和数字，从环境变量 `ADMIN_PASSWORD` 或 `--password` 读取；不要写入脚本或 shell 历史。

### PostgreSQL 与构建产物

```powershell
$env:DATABASE_URL = 'postgresql://mission_replay:***@127.0.0.1:5432/mission_replay'
$env:AUTH_MODE = 'local'
npm run db:migrate
npm run db:seed
npm run admin -- user add admin --display 管理员 --roles sys_admin --password '***'
npm run build
npm start            # 默认监听 127.0.0.1:8787，同进程托管 dist/ + /api/v1
```

内网部署、反向代理与统一认证、systemd / Windows、备份恢复与回滚见 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) 与 [docs/OPERATIONS.md](docs/OPERATIONS.md)。

## 工作区

| 工作区 | 内容 |
|---|---|
| 态势总览 | Cesium WGS84 地球、真实地形 / 影像 / 夜光、四个发射场与七个测控站、整条任务弹道；可拖拽缩放，点击站点 / 场址；「开始推演」「汇报导播」 |
| 任务推演 | 单一自适应跟随镜头：1:1 箭体与 LC-9 基地 → 位置标记 → 地球轨道图连续过渡；滚轮缩放、拖拽环绕、回到近景；图层可开关 |
| 分析评估 | 参数比对 / 遥测数据 / 链路电平 / 风险分析 / 综合评估；共用同一任务时钟和 WGS84 小地球；operator+ 可生成汇报摘要 |
| 系统管理 | 仅管理员可见：任务数据包修订、用户与角色、审计日志、系统状态 |

快捷键：`Space` 播放 / 暂停，`←` / `→` 时间轴 ±2 s（Shift ±30 s），`D` 汇报导播，`M` 任务切换器，`1` / `2` / `3` 三个业务工作区，`Esc` 关闭抽屉 / 退出导播 / 关闭关于面板。

## 地理底座（0.3）

| 层 | 现状 |
|---|---|
| 椭球 | WGS84：a = 6378.137 km，1/f = 298.257223563；纬度是大地纬度；高度以米相对椭球面 |
| 世界坐标 | 领域层 ECEF km → Cesium Cartesian3 米；领域层不依赖 Cesium 类型，适配只在 `src/scene/` |
| 地形 | `CustomHeightmapTerrainProvider` 采样自托管 int16 高度栅格：世界 0.25°、东亚 0.05°、四个发射场 0.001°；DEM 来自 AWS Open Data Terrain Tiles（Mapzen/Terrarium），约 9.8 MB |
| 影像 | 自托管 XYZ 瓦片 1308 张（约 10.6 MB）：全球 8K 底图 z0–4、亚洲细节 z4–7、夜景 z0–3；夜景只在真实夜半球显示 |
| 发射场 | 4 个：`taiyuan-lc`（LC-9）、`jiuquan`、`xichang`、`wenchang`，带 `modelUrl` / `tilesetUrl` 预留字段；太原 LC-9 挂载 3.29 MB 的 1:1 GLB |
| 测控站 | 7 个：`taiyuan` / `chengdu` / `sanya` / `kashgar` / `jiamusi` / `qingdao` / `kunming`；设备名、门限、任务段为任务配置与模型推导 |
| 光照 | 总览用任务 UTC 的真实太阳几何与 Cesium 晨昏线、夜光；回放近景用相机头灯补光以便看清箭体；数据中保留真实太阳高度 |
| 离线 | CesiumJS 运行时同源加载；Vite `base: './'`、`public/cesium-base.js` 设置 `CESIUM_BASE_URL`；不使用 ion 默认底图或在线地形 |

**数据边界**：发射场与测控站坐标为公开近似场址，不是控制点或测绘成果；DEM 是公开数据、近似正常高，尚未做大地水准面改正到 WGS84 椭球高。用于真实数字孪生交付前必须用实测控制点、坐标转换与高程基准校核。`npm run validate:data` 会校验站点经纬高范围、来源与模型标定。

## 角色与权限

| 能力 | viewer | operator | data_admin | sys_admin |
|---|---|---|---|---|
| 查看已发布任务、分析、播放/镜头/汇报导播 | ✓ | ✓ | ✓ | ✓ |
| 生成汇报摘要 | — | ✓ | ✓ | ✓ |
| 导入 / 审批 / 发布 / 下架任务数据包 | — | — | ✓ | — |
| 用户、角色管理；查看审计；系统状态 | — | — | — | ✓ |

- 用户可拥有多个角色。审批必须由**非作者**的 data_admin 完成，填写审批文号、批准用途与有效期。
- 内置账号使用 `crypto.scrypt` 加盐哈希；会话保存在数据库，Cookie `HttpOnly + SameSite=Strict`（HTTPS 下 `Secure`），空闲 30 分钟 / 绝对 8 小时可配；登录失败限速；写请求要求 CSRF token。
- 也支持 `AUTH_MODE=proxy`：只信任配置的可信代理 IP / CIDR 注入的身份头，详见 [docs/BACKEND.md](docs/BACKEND.md)。

## 任务数据包与模型版本

- 数据包为声明式 JSON（`packageSchema: 1`），结构为 `{ packageSchema: 1, payload: Mission }`；导入时经过 Zod 结构与语义校验，并通过一次完整模型构建校验；不执行上传代码。`Mission.stationIds` 可选，用于选择本站任务使用的测控站子集（缺省为整个站网）。
- 状态机：`draft → validated → approved → published → retired`。校验后自动进入 validated；修订不可变，新内容 = 新 revision；同一任务同时只能有一个 published。
- 审批过期或撤回后自动从普通用户目录隐藏；过期修订不能发布，也不能生成新的汇报摘要。
- 每条修订带内容哈希 `revision`、模型版本 `modelVersion`（`lm2d-wgs84-3dof-2026.12`）与校验和 `checksum`，可在顶栏徽标、关于系统与汇报摘要中核对。
- 内置三条任务数据由 `npm run db:seed` 写入（幂等）。`npm run dev` 启动时自动迁移并 seed。

## 汇报摘要

operator+ 在「分析评估 › 综合评估」点击「生成汇报摘要」→ `POST /api/v1/missions/:id/reports`。服务端把当时的结果固化为不可变快照写入 `reports` 表（含产品 / 模型版本、修订与校验和、审批信息、评分与维度、风险、关键指标、事件、来源、模型限制与快照 SHA-256），并记录审计。前端 `/?report=<id>` 提供 A4 打印视图，可用浏览器「打印 → 另存为 PDF」，不依赖 PDF 库或外网。

## 配置速查

| 环境变量 | 说明 |
|---|---|
| `APP_CONFIG` | 可选 JSON 配置文件路径 |
| `HOST` / `PORT` | 监听地址 / 端口（默认 127.0.0.1:8787） |
| `DATABASE_URL` | PostgreSQL 连接串；提供后默认 `DB_DRIVER=pg` |
| `DB_DRIVER` | `pg` 或 `pglite`（仅本地开发 / 测试） |
| `PGLITE_DIR` | PGlite 数据目录；留空 = 内存 |
| `AUTH_MODE` | `local`（默认）/ `proxy` / `dev-anonymous`（仅回环） |
| `TRUSTED_PROXIES` | proxy 模式可信代理，逗号分隔 IP / CIDR |
| `SESSION_IDLE_MINUTES` / `SESSION_HOURS` | 会话空闲 / 绝对有效期（默认 30 / 8） |
| `SEED_BUILTIN` | 启动时是否写入内置任务数据（dev 默认 true） |
| `STATIC_ROOT` / `LOG_LEVEL` | 静态目录 / 日志级别 |

完整示例见 `config/` 与 [docs/BACKEND.md](docs/BACKEND.md)。

## 验证

```powershell
npm run verify       # typecheck + lint + 数据校验 + vitest（33 领域 / 场景单测 + 17 服务端集成）+ build
npm run test:e2e     # Playwright / Edge：13 条 E2E，覆盖 WGS84 站点拾取、连续 Cesium 镜头、缩放 / 拖拽等
npm run release:pack # 生成 release/ 离线发布包（先 npm run build）
```

- 领域 / 场景单测：WGS84 椭球互转 / 大地纬度 / Vincenty 测地线 / 椭球面方位、旋转椭球 J2 3-DOF 标定、链路与站点可见性、评分、模型与轨道环、WGS84 跟随相机位姿。
- 服务端集成（PGlite）：本地登录 / 角色 / CSRF / 限速、代理身份头、数据包状态机、汇报快照、审计哈希链、用户管理。
- E2E：三大业务工作区、WGS84 站点拾取、Cesium 连续镜头与缩放、导播、图表联动、关于、汇报打印、系统管理。

## 目录结构

```text
src/
  domain/        纯 TS：WGS84 椭球大地测量、旋转椭球 3-DOF、可见性 / 链路 / 风险 / 评估
  data/          0.3 内置任务、四个发射场、七个测控站、来源（种子数据）
  scene/         CesiumJS 适配：SceneCanvas、cesiumStage（站点/轨迹/模型/拾取）、terrain（离线 DEM）、imagery（离线瓦片）、adaptiveCamera（WGS84 跟随镜头）、scales
  workspaces/    Overview / Replay / Analysis / AdminWorkspace
  components/    顶栏、任务切换、抽屉、播放条、图表、登录、关于、数据修订徽标、报告导出
  report/        汇报摘要打印视图
  store/         Zustand：simulation / missionData / auth
  api/           同源 JSON 客户端与类型契约
server/          Fastify / 鉴权 / 数据包 / 报告 / 审计 / 用户 / 迁移
public/
  cesium/        （生成，gitignore）Cesium Workers / Assets / ThirdParty / Widgets
  terrain/       int16 DEM 高度栅格 + index.json
  imagery/       base / asia / night XYZ 瓦片
  models/lc9/    launch_complex.glb（Blender 1:1 米制）
  cesium-base.js 设置自托管 CESIUM_BASE_URL
scripts/         dev、validate-data、Cesium 资源同步、影像瓦片与 DEM 栅格生成、发布打包
tests/           e2e.spec.ts
docs/            DESIGN / BACKEND / DEPLOYMENT / OPERATIONS / 截图
```

## 技术选型（详见 docs/DESIGN.md）

- **渲染：React + TypeScript + Vite + CesiumJS 1.148.1**。WGS84 椭球、ECEF、相机、拾取、3D Tiles / 地形 / 瓦片调度交给 CesiumJS；业务图表、管理后台、打印报告仍同一 Web 栈。Three.js / React Three Fiber 已从依赖和源码中移除，不保留球形兼容层。
- **领域：纯 TypeScript WGS84**。与渲染库解耦，服务端和浏览器使用同一套模型与坐标；`src/domain` 不 import Cesium。
- **数据：离线可复现**。DEM、影像由 `scripts/build_terrain_grids.py`、`scripts/build_imagery_tiles.py` 从公开数据生成并随包交付；Cesium 运行时资产由 `scripts/sync-cesium-assets.mjs` 从 npm 包同步。
- **运行期唯一硬约束**：内网不访问外网 / CDN。字体、Cesium Workers、DEM、影像瓦片、GLB、脚本全部同源随发布包交付，无在线字体、无 Cesium ion、无外部统计或下载。

## 已知边界

- 弹道为公开资料约束下的 3-DOF 质心模型：WGS84 椭球 + J2，地固旋转系含离心 / 科里奥利；不含风、升力、高阶重力场、闭环制导与分离扰动，不能承接真实任务结论；经独立验证的模型在后续接入。
- 站址 / 场址为公开近似值，椭球高为近似值；DEM 未做似大地水准面改正；8K 亚洲影像约 0.9 km 级细节，无法替代米级正射影像。真实数字孪生交付前须用控制点、实测 DEM / 倾斜摄影与合规影像校准。
- 当前基地模型为 Blender 导出的 GLB；倾斜摄影 / OSGB / 点云需离线转 3D Tiles 后再接入（`tilesetUrl` 已预留，生产级转换与调度尚未实现）。
- 任务页内的站点网络默认使用全部七个测控站；任务数据包可用 `stationIds` 选择子集；发射场几何按 `siteId` 解析，目前只有太原 LC-9 挂载了 1:1 GLB。
- PGlite 仅用于本地 / 测试；生产请用 PostgreSQL 16+ 并配置备份。
- 旧版 `/api/v1/catalog`、匿名默认与 `window.__sandbox`（生产已移除）不再兼容；旧文档 / 旧路线不再维护。

— 任务推演评估系统 0.3.0 · 开发预览 · 公开资料 + WGS84 椭球模型推演
