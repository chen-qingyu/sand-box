# 任务推演评估系统 0.3.0

面向指挥中心内网的飞行任务数字孪生推演、分析与汇报系统。内置三次长征二号丁发射任务、四个发射场与七个测控站；领域坐标、Cesium 场景与离线地形 / 影像统一使用 WGS84 椭球。

**进入系统后首先选择发射任务。** 每个任务对应一次火箭发射，以运载火箭与发射批次（遥号）标识；载荷只是任务的一部分，不限于卫星。内置任务：长征二号丁 遥九十（`CZ2D-Y90`）、遥七十一（`CZ2D-Y71`）、遥八十八（`CZ2D-Y88`）。

![选择发射任务](docs/screenshots/mission-select-0.3.png)

![态势总览](docs/screenshots/overview-0.3.png)

## 功能

| 工作区 | 内容 |
|---|---|
| 选择发射任务 | 登录后的入口：按发射时间倒序的发射任务目录，每页 10 条，支持关键词搜索与年份 / 发射场筛选；展示运载火箭 / 遥号、发射时间、发射场、载荷 / 用途，逐页翻阅或筛选后进入任务。顶栏「当前发射任务」或 `M` 可随时返回 |
| 态势总览 | 可交互的 Cesium WGS84 地球：离线地形、影像与夜半球灯光，四个发射场、七个测控站、整条任务弹道；点击站点或场址打开抽屉，进入任务推演或汇报导播 |
| 任务推演 | 单一自适应跟随镜头：1:1 箭体与 LC-9 基地 → 位置标记 → 地球轨道连续过渡；可缩放、拖拽、回到近景，弹道 / 轨道 / 链路 / 风险 / 标签图层可开关 |
| 分析评估 | 参数比对、遥测数据、链路电平、风险分析、综合评估；与主场景共用任务时钟，小地球同样由 Cesium 渲染 |
| 系统管理 | 仅管理员可见：任务数据修订、用户与角色、审计日志、系统状态 |

快捷键：`Space` 播放 / 暂停，`←` / `→` 时间轴 ±2 s（`Shift` ±30 s），`D` 汇报导播，`M` 选择发射任务，`1` / `2` / `3` 切换工作区，`Esc` 关闭抽屉 / 退出导播 / 关闭关于面板。

## 快速开始

环境：Node.js ≥ 22.13、npm。生产数据库为 PostgreSQL 16+；本地开发与测试默认使用 PGlite，无需安装数据库。

```powershell
npm ci
npm run dev          # API :8787，Vite :5173
```

打开 <http://127.0.0.1:5173>。登录后先进入「选择发射任务」，选定一次发射后进入态势总览；带 `?mission=<id>&workspace=<workspace>` 的链接可直接打开指定任务。`npm run dev` 以 `dev-anonymous` + 内存 PGlite 启动 API，并写入三次内置发射任务；`dev-anonymous` 仅允许绑定回环地址，界面显示「开发环境 · 未鉴权」。`predev` / `prebuild:web` 会把 Cesium 运行时资源同步到被 gitignore 的 `public/cesium/`，运行时全部同源。

### 本地账号模式（PGlite 持久目录）

`PGLITE_DIR` 为空时数据库只在进程内存中，创建账号的 CLI 进程退出后数据即丢失。使用本地账号时，让管理命令与 API 指向同一个目录：

```powershell
$env:DB_DRIVER = 'pglite'
$env:PGLITE_DIR = '.data/pglite-local'
$env:AUTH_MODE = 'local'
$env:SEED_BUILTIN = 'true'
$env:ADMIN_PASSWORD = 'ChangeMe-2026'
npx tsx server/admin-cli.ts admin user add admin --display 管理员 --roles sys_admin,data_admin,operator
Remove-Item Env:ADMIN_PASSWORD
npm run dev:api      # API :8787，读取上述环境变量
npm run dev:web      # 另一个终端：仅 Vite :5173，代理 /api 到 :8787
```

密码至少 10 位且同时包含字母和数字。带 `--display` / `--roles` / `--password` 等选项的创建命令直接调用 tsx：当前 npm（11.x）的 `npm run admin -- ...` 会把 `--` 开头的选项吞掉；`npm run admin -- user list`、`audit-verify` 等无选项子命令仍可照常使用。

### PostgreSQL 与构建产物

```powershell
$env:DATABASE_URL = 'postgresql://mission_replay:***@127.0.0.1:5432/mission_replay'
$env:AUTH_MODE = 'local'
npm run db:migrate
npm run db:seed                    # 可选：写入三次内置发射任务
$env:ADMIN_PASSWORD = '***'
npx tsx server/admin-cli.ts admin user add admin --display 管理员 --roles sys_admin,data_admin,operator
Remove-Item Env:ADMIN_PASSWORD
npm run build
npm start                          # 默认 127.0.0.1:8787，同进程托管 dist/ 与 /api/v1
```

内网部署、反向代理、统一认证、升级回滚与备份见 [部署手册](docs/DEPLOYMENT.md) 与 [运维手册](docs/OPERATIONS.md)。

## 地理底座与模型

- **坐标**：WGS84 椭球，a = 6378.137 km，1/f = 298.257223563；领域层使用大地纬度与椭球高，ECEF 以 km 计。`src/domain` 为纯 TypeScript，不依赖 Cesium；渲染层 `src/scene` 仅做适配。
- **地形**：离线 int16 高度栅格由公开 Terrarium DEM 生成：世界 0.25°、东亚 0.05°、四个发射场 0.001°；Cesium `CustomHeightmapTerrainProvider`（65×65）双线性采样，同源加载。
- **影像**：1308 张自托管 XYZ JPEG 瓦片：NASA GIBS Blue Marble 全球底图 z0–4、亚洲细节 z4–7、Solar System Scope 夜景 z0–3（CC BY 4.0，仅真实夜半球显示）。
- **场址**：发射场 `taiyuan-lc`（太原 LC-9，唯一挂载 1:1 GLB 的场址）、`jiuquan`、`xichang`、`wenchang`；测控站 7 个。任务的 `siteId` 必填，`stationIds` 可选（缺省使用全部测控站）。
- **发射任务**：`Mission` 描述一次火箭发射；`vehicleId` 指向运载火箭，`name` / `code` / `designation` 标识任务与遥号，`payloadSummary` 概述载荷 / 用途，`payloadCount` / `payloadHighlights` 保存载荷细节。载荷可以是卫星，也可以是其他类型。
- **按需加载**：任务选择页只加载 `/api/v1/missions` 的任务摘要；进入某次任务时才请求 `/api/v1/missions/:id/model`，对比时再加载对比任务模型，返回选择页会释放已加载模型。任务目录在客户端完成搜索、筛选和分页，面向数十到数百次发射任务。
- **模型**：地固旋转系中的 3-DOF 质心运动，计入 WGS84 中心引力、J2、离心力、科里奥利项、指数大气阻力与分段推力 / 质量流；推力方向由当地东北天与俯仰程序确定。RK4 积分步长 0.05 s，轨迹按 1 Hz 采样，时间范围 T−10 → T+790 s。模型版本 `lm2d-wgs84-3dof-2026.12`。
- **光照**：`src/domain/solar.ts` 按任务时刻计算太阳方向；总览使用真实太阳光照与夜光，回放近景头灯仅作相机补光。目标轨道环是入轨点的瞬时圆轨道示意，不是星历传播。
- **离线约束**：运行期不访问外网或 CDN；Cesium Workers / Assets / Widgets、DEM、影像、GLB 全部同源随发布包交付，不使用 Cesium ion。

## 账号、数据修订与汇报

| 角色 | 能力 |
|---|---|
| viewer | 查看已发布任务、分析、回放与汇报 |
| operator | viewer + 生成汇报摘要 |
| data_admin | viewer + 汇报 + 导入 / 审批 / 发布 / 下架任务数据 |
| sys_admin | viewer + 汇报 + 用户、角色、审计、系统状态 |

- 鉴权支持 `local`（本地账号，scrypt 哈希 + 数据库会话 + CSRF）、`proxy`（可信代理注入身份头，组映射角色）与仅开发用的 `dev-anonymous`。用户可多角色，权限取并集。
- 任务数据包为声明式 JSON（`packageSchema: 1`），导入时经 Zod 与完整模型构建校验后进入 `validated`；审批由**非作者**的 data_admin 完成并填写审批文号、批准用途、有效期；随后可 `publish`，`retire` 下架。修订内容不可变，新内容即新修订；同一任务同时只能有一个 `published`。审批过期或下架后自动从普通目录隐藏。
- 每次修订有内容哈希 `revision`、输入校验和与模型版本；模型结果按 `(revisionId, modelVersion)` 缓存在数据库，首次请求时计算。
- operator 及以上可在「分析评估 › 综合评估」生成不可变汇报摘要：后端固化当时的结果快照并写入 `reports` 表，包含产品 / 模型版本、修订与校验和、审批信息、评分、风险、事件、模型限制等，记录 SHA-256。`/?report=<id>` 为 A4 打印视图。

完整接口、表结构与安全细节见 [后端与接口](docs/BACKEND.md) 与 [设计说明](docs/DESIGN.md)。

## 验证

```powershell
npm run verify       # typecheck + lint + validate:data + vitest（53 条）+ build
npm run test:e2e     # Playwright / Edge，13 条 E2E
npm run release:pack # 生成 release/ 离线发布包（先 npm run build）
```

vitest 包含 33 条领域 / 场景单测（WGS84 大地测量、3-DOF 标定、链路与风险、评估、轨道环、跟随相机）、3 条任务目录单测（搜索、筛选、排序与 137 条分页边界）与 17 条服务端集成测试（内存 PGlite：登录 / CSRF / 限速、数据包生命周期、汇报快照、审计、用户管理）。E2E 覆盖发射任务选择入口（搜索 / 重置、不预加载模型）、总览加载、站点 / 场址拾取、返回任务选择并重置上下文、回放时钟、连续 Cesium 舞台与缩放、分析图表、风险定位、导播、抽屉、关于、报告打印与系统管理。单个脚本可用 `npm run typecheck`、`npm run lint`、`npm run validate:data`、`npm run test`、`npm run build`。

## 目录

```text
src/domain/      纯 TypeScript：WGS84 大地测量、3-DOF、可见性 / 链路 / 风险 / 评估
src/data/        内置发射任务、发射场、测控站与来源
src/scene/       Cesium 适配：场景、离线地形 / 影像、跟随镜头
src/workspaces/  态势总览 / 任务推演 / 分析评估 / 系统管理
src/components/  发射任务选择、顶栏、播放条、图表、抽屉、登录、报告导出
src/store/       Zustand 状态；src/api/ 类型化客户端；src/report/ 打印视图
server/          Fastify 应用、鉴权、任务、报告、审计、用户、迁移
scripts/         开发启动、数据校验、Cesium 同步、DEM / 影像生成、发布打包
public/          terrain / imagery / models / cesium（后者为生成目录）
docs/            设计、后端、部署、运维；deploy/ 与 config/ 为部署模板和示例
```

## 已知边界

- 弹道是公开资料约束下的 3-DOF 质心模型：不含风、升力、高阶重力场、发动机瞬态、闭环制导与分离扰动，未经独立验证，不能用于正式任务结论。遥测、链路、风险与评分按当前模型版本的确定性规则计算。
- 发射场 / 测控站为公开近似坐标，设备名与任务段为任务配置或模型推导；DEM 是近似正常高，尚未做大地水准面改正为 WGS84 椭球高。真实交付前须以实测控制点、坐标与高程基准转换及米级正射影像 / DEM 校核。
- 8K 亚洲影像约 0.9 km 级地面细节；DEM 超过各栅格 `maxLevel` 后由父瓦片上采样。倾斜摄影 / OSGB / 点云 / 3D Tiles 的入库与调度尚未实现（`tilesetUrl` 仅预留字段）；目前只有太原 LC-9 挂有 1:1 模型。
- PGlite 仅用于本地开发 / 测试；生产使用 PostgreSQL 16+。不含多节点 HA、移动端、实时遥测接入或与中心业务系统的自动对接。
