# 任务推演评估系统 0.2 · 开发预览

> 面向指挥中心内网的任务推演、分析与汇报系统。0.2.0 内置三条长征二号丁公开任务示例；弹道、遥测、链路与评分仍是**演示级模型 + 合成数据**，不是真实遥测，不用于任务决策。

![态势总览 0.2.0](docs/screenshots/overview-0.2.png)

## 0.2.0 是什么

- **产品定位**：从个人演示重做为可汇报、可试用、可演进的内网系统。品牌与版本统一为「任务推演评估系统 · 0.2.0 · 开发预览」，采用通用产品名，不绑定型号或个人项目身份。
- **前端**：保留 React 19 + TypeScript + Vite 8 + Three.js / React Three Fiber 的三维舞台、图表与交互；新增登录、数据性质标签、汇报摘要、系统管理。
- **后端**：重写为 Fastify 5 + Zod + PostgreSQL 16+（本地开发 / 测试可用内嵌 PGlite）；不再兼容旧 `/api/v1/catalog` 等接口。
- **真实可用的是系统能力**：本地账号与角色权限、审计哈希链、任务数据包导入 → 校验 → 审批 → 发布 → 下架、不可变汇报摘要快照、健康与就绪探针、结构化日志、部署与运维手册。
- **仍是演示的是数据与模型**：内置任务来自公开资料 + 演示级 3-DOF 质心弹道 + 合成遥测；界面、导播与报告始终显示「演示数据 · 演示模型 · 不用于任务决策」。

0.2 不包含：真实遥测 / 实时数据接入、经认证的弹道模型、与指挥中心业务系统自动对接、多节点 HA、移动端、等保定级本身。这些进入 0.3 / 1.0。

## 快速开始

环境：Node.js ≥ 22.13、npm。生产数据库要求 PostgreSQL 16+；本地开发/测试默认用 PGlite（内存 PostgreSQL），不需要安装数据库。

```powershell
npm ci
npm run dev          # dev-anonymous + 内存 PGlite + 三条 demo 任务；API :8787，Vite :5173
```

打开 <http://127.0.0.1:5173>。`npm run dev` 只用于本机开发：匿名模式强制绑定 127.0.0.1，界面显示「开发环境 · 未鉴权」。

### 本地账号模式（接近生产）

```powershell
$env:DB_DRIVER = 'pglite'
$env:AUTH_MODE = 'local'
$env:SEED_DEMO = 'true'
npm run admin -- user add admin --display 管理员 --roles sys_admin,data_admin,operator --password 'ChangeMe-2026'
npm run dev:api      # 读取上述环境变量；默认仍是 dev-anonymous 的 dev 入口请改用 dev:api
npm run dev:web
```

`dev:api` 会在你已设置 `AUTH_MODE` 等变量时沿用它们；未设置时回落到 dev-anonymous。密码至少 10 位且同时包含字母和数字，从环境变量 `ADMIN_PASSWORD` 或 `--password` 读取；不要写入脚本或 shell 历史。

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
| 态势总览 | 地球、晨昏线、太原 LC-9 工位、整条演示弹道；「开始推演」「汇报导播」 |
| 任务推演 | 单一自适应跟随镜头：1:1 火箭近景与发射场 → 光点标记 → 地球轨道图连续过渡 |
| 分析评估 | 参数比对 / 遥测数据 / 链路电平 / 风险分析 / 综合评估；共用同一任务时钟；operator+ 可生成汇报摘要 |
| 系统管理 | 仅管理员可见：任务数据包修订管理、用户与角色、审计日志、系统状态 |

快捷键：`Space` 播放 / 暂停，`←` / `→` 时间轴 ±2 s（Shift ±30 s），`D` 汇报导播，`M` 任务切换器，`1` / `2` / `3` 三个业务工作区，`Esc` 关闭抽屉 / 退出导播 / 关闭关于面板。

## 角色与权限

| 能力 | viewer | operator | data_admin | sys_admin |
|---|---|---|---|---|
| 查看已发布任务、分析、播放/镜头/汇报导播 | ✓ | ✓ | ✓ | ✓ |
| 生成汇报摘要 | — | ✓ | ✓ | ✓ |
| 导入 / 审批 / 发布 / 下架任务数据包 | — | — | ✓ | — |
| 用户、角色管理；查看审计；系统状态 | — | — | — | ✓ |

- 用户可拥有多个角色。审批必须由**非作者**的 data_admin 完成，填写审批文号、批准用途与有效期。
- 内置账号使用 `crypto.scrypt` 加盐哈希；会话保存在数据库，Cookie `HttpOnly + SameSite=Strict`（HTTPS 下 `Secure`），空闲 30 分钟 / 绝对 8 小时可配；登录失败限速；写请求要求 CSRF token。
- 也支持 `AUTH_MODE=proxy`：只信任配置的可信代理 IP / CIDR 注入的身份头，绝不接受客户端直传身份头，详见 [docs/BACKEND.md](docs/BACKEND.md)。

## 数据性质与任务数据包

两条独立维度：`dataClass`（demo / approved）与 `modelClass`（demo / validated）。

| dataClass | modelClass | 界面 / 报告标签 |
|---|---|---|
| demo | demo | 演示数据 · 演示模型 · 不用于任务决策（0.2 内置任务） |
| approved | demo | 已审批数据（文号）· 演示模型 · 结果不作结论 |
| demo | validated | 公开数据 · 已验证模型 |
| approved | validated | 业务可用 · 审批范围 / 有效期 |

- 数据包为声明式 JSON（`packageSchema: 1`），导入时经过 Zod 结构与语义校验，并通过一次完整模型构建校验；不执行上传代码。0.2 只支持演示模型，`modelClass` 固定为 demo。
- 状态机：`draft → validated → approved → published → retired`。校验后自动进入 validated；修订不可变，新内容 = 新 revision；同一任务同时只能有一个 published。
- 审批过期或撤回后自动从普通用户目录隐藏；过期修订不能发布，也不能生成新的汇报摘要。
- 内置三条 demo 任务由 `npm run db:seed` 写入（幂等）。`npm run dev` 启动时自动迁移并 seed。

## 汇报摘要

operator+ 在「分析评估 › 综合评估」点击「生成汇报摘要」→ `POST /api/v1/missions/:id/reports`。服务端把当时的结果固化为不可变快照写入 `reports` 表（含产品 / 模型版本、修订与校验和、数据性质、审批信息、评分与维度、风险、关键指标、事件、来源、免责声明与快照 SHA-256），并记录审计。前端 `/?report=<id>` 提供 A4 打印视图，可用浏览器「打印 → 另存为 PDF」，不依赖 PDF 库或外网。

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
| `SEED_DEMO` | 启动时是否写入 demo 任务（dev 默认 true） |
| `STATIC_ROOT` / `LOG_LEVEL` | 静态目录 / 日志级别 |

完整示例见 `config/` 与 [docs/BACKEND.md](docs/BACKEND.md)。

## 验证

```powershell
npm run verify       # typecheck + lint + 数据校验 + vitest（单元 + 服务端集成）+ build
npm run test:e2e     # Playwright / Edge：dev server 自动启动
npm run release:pack # 生成 release/ 离线发布包（先 npm run build）
```

- 单元：大地测量、3-DOF 弹道标定、可见性 / 链路 / 风险 / 评估、场景尺度与镜头。
- 服务端集成（PGlite，真实 PostgreSQL 语法）：本地登录 / 角色 / CSRF / 限速、代理身份头与伪造、数据包状态机与职责分离、汇报快照、审计哈希链、用户管理。
- E2E：三大业务工作区、导播、镜头、图表联动、关于面板、汇报摘要打印视图、系统管理列表与审计链。

## 目录结构

```text
src/
  domain/        纯 TS：弹道、可见性、链路、风险、评估
  data/          0.2 内置 demo 任务、来源、站点（种子数据）
  scene/         地球、自适应跟随镜头、LC-9 发射场、程序化长二丁、尾焰、Bloom
  workspaces/    Overview / Replay / Analysis / AdminWorkspace
  components/    顶栏、任务切换、抽屉、播放条、图表、登录、关于、数据标签、报告导出
  report/        汇报摘要打印视图
  store/         Zustand：simulation / missionData / auth
  api/           同源 JSON 客户端与类型契约
server/
  app.ts         Fastify 组合根：路由、鉴权、CSRF、错误格式、安全头
  auth-core.ts   角色 / 权限 / scrypt / 会话 token 工具
  audit.ts       审计追加与哈希链校验
  missions.ts    任务数据包校验、状态机、模型构建与缓存
  reports.ts     不可变汇报快照
  users.ts       本地用户与角色
  config.ts      配置解析与校验
  db/            连接（pg / PGlite）与 SQL 迁移
  index.ts       HTTP 入口 + 生命周期
  admin-cli.ts   管理命令（迁移 / seed / 建用户 / 审计校验）
  app.test.ts    服务端集成测试
config/          配置示例
deploy/          systemd / Windows / Nginx 模板与说明
scripts/         dev 启动器、数据校验、发布包
docs/            DESIGN / BACKEND / DEPLOYMENT / OPERATIONS / 截图
```

## 技术选型（详见 docs/DESIGN.md）

- **保持 React + Three.js / R3F 前端**：现有地球着色器、发射场、程序化长二丁与自适应镜头已证明可支撑汇报大屏；不换 Qt + OSG + OSGEarth，也不换 UE / Unity。业务图表、管理后台、报告打印同一 Web 栈交付最省。若后续出现 WebGL2 不可用的强制国产化终端，或必须接入海量地形 / 点云 / LiDAR，再评估 CesiumJS 或原生方案。
- **后端整体重写**：Fastify 5 + Zod + `pg` / PGlite + 版本化 SQL 迁移；PostgreSQL 是唯一持久状态。
- **运行期约束只有一条**：内网不能访问外网 / CDN，所以字体、贴图、GLB、脚本全部同源随发布包交付，无在线字体、无外部统计或下载。

## 已知边界

- 0.2 内置数据与模型都是演示级，任何页面 / 导出都带可见标签；不得当作真实任务结论。
- 模型仍是 `buildDemoAscent`（3-DOF、球形地球、指数大气、无 J2 / 风 / 升力 / 闭环制导），不能承接真实弹道输入；`ValidatedModelBuilder` 在 0.3 接入。
- 任务页内的静态站点、工位 / 场景常量仍取自内置 demo 数据；导入新任务时发射场几何目前仍示意性复用 LC-9 演示环境。真正多型号 / 多工位需要 0.3 把场景元数据也包化。
- PGlite 仅用于本地 / 测试；生产请用 PostgreSQL 16+ 并配置备份。
- 旧版 `/api/v1/catalog`、匿名默认与 `window.__sandbox`（生产已移除）不再兼容；旧文档 / 旧路线不再维护。

— 任务推演评估系统 0.2.0 · 开发预览 · 公开资料 + 合成推演
