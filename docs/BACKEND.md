# 任务推演评估系统 0.3 · 后端与接口

> 0.3 后端是重写后的新契约，不兼容旧版 `/api/v1/catalog` / `/api/v1/health` 等响应。产品版本 0.3.0；接口路径前缀 `/api/v1` 是协议主版本，二者无关。

## 1. 运行形态

```text
浏览器（React SPA）
   │ HTTPS 同源，Cookie 会话 / CSRF
Nginx / 中心网关（TLS，可选统一认证注入身份头）
   ├─ /assets 等静态 dist/（也可由 Node 直接托管）
   └─ /api → Fastify 5（Node 22）
                ├─ auth-core / users：本地账号、角色权限、会话
                ├─ audit：只追加哈希链
                ├─ missions：数据包校验、状态机、模型构建与缓存
                ├─ reports：不可变汇报摘要
                └─ Zod 校验 / 统一错误 / 安全头 / 请求 ID
PostgreSQL 16+（生产唯一持久状态）
```

- 服务端源码：`server/app.ts`（Fastify 组合根）+ `server/*.ts` 领域服务 + `server/db/`（连接与迁移）。
- 两个数据库驱动：`pg`（生产，连接池）与 `@electric-sql/pglite`（Node 内嵌 PostgreSQL，仅本地开发 / 测试；`npm run dev` 默认内存库）。
- 构建：`npm run build:server` 用 esbuild 打包 `server/index.ts → dist-server/index.js`，第三方包保持 external；运行需要 `node_modules` 中的生产依赖（发布包会带上）。`npm run build:web` 输出 `dist/`。
- 运行期不访问外网：没有远程字体 / CDN / 分析上报 / 更新检查。

## 2. 配置

优先级：命令行 `--host/--port` > 环境变量 > `APP_CONFIG` 指向的 JSON > 默认值。启动时由 Zod 校验，配置错误 fail fast。

| 环境变量 | 默认 | 说明 |
|---|---|---|
| `APP_CONFIG` | — | 可选 JSON 配置文件（示例 `config/sandbox.example.json`、`config/proxy.example.json`） |
| `HOST` / `PORT` | `127.0.0.1` / `8787` | 监听地址 / 端口 |
| `DATABASE_URL` | — | PostgreSQL 连接串；提供后默认用 pg 驱动 |
| `DB_DRIVER` | `pg`（有 URL）否则 `pglite` | `pg` / `pglite`；`pg` 必须有 URL |
| `PGLITE_DIR` | 空（内存） | PGlite 持久化目录，仅开发 |
| `AUTH_MODE` | `local` | `local` / `proxy` / `dev-anonymous`；dev 模式强制回环，否则拒绝启动 |
| `SESSION_IDLE_MINUTES` / `SESSION_HOURS` | 30 / 8 | 会话空闲 / 绝对有效期 |
| `SECURE_COOKIES` | false（HTTPS 反代下设 true） | 会话 Cookie Secure 标志 |
| `TRUSTED_PROXIES` | `127.0.0.1,::1` | proxy 模式信任的代理 IP / IPv4 CIDR |
| `AUTH_*` 相关 header 与组映射 | `x-remote-user` / `x-remote-name` / `x-remote-groups` | 可在 JSON 配置 `auth` 段改头名与 `groupRoles` 组到角色映射 |
| `SEED_BUILTIN` | dev-anonymous 时 true | 启动时写入三条内置任务数据（幂等） |
| `STATIC_ROOT` | `<repo>/dist` | SPA 静态目录 |
| `LOG_LEVEL` | `info` | pino 日志级别 |

`server/index.ts` 启动顺序：加载配置 → 连接数据库 → 执行未应用 SQL 迁移（幂等）→ 可选 seed → 监听。也建议生产部署前显式 `npm run db:migrate`。

## 3. 鉴权与权限

### 模式

- **local（无 SSO 的正式基线）**：账号在 PostgreSQL；密码 `crypto.scrypt` 随机盐哈希；会话表存 token 的 SHA-256，Cookie `mr_session` 为 `HttpOnly + SameSite=Strict + Path=/`，HTTPS 下加 `Secure`。`POST /api/v1/auth/login` 成功后返回 principal（含 CSRF token）。空闲 30 分钟或绝对 8 小时过期；改密、改角色、禁用会删除该用户所有会话。同 IP+用户名 15 分钟内 5 次失败返回 429。
- **proxy（中心统一认证首选）**：只在 `request.socket.remoteAddress` 命中 `trustedProxies`（IP 或 IPv4 CIDR）时才看身份头：`x-remote-user`（必需）、`x-remote-name`、`x-remote-groups`（逗号分隔）。组名直接是角色名，或经配置的 `groupRoles` 映射；没有匹配角色时降级只读 viewer。没有身份头 → 401；伪造来源的身份头被忽略。`/auth/login` 与 `/auth/logout` 在 proxy 模式返回 404。
- **dev-anonymous**：仅 `npm run dev` / 离线预览显式启用，绑定 127.0.0.1；principal 拥有全部角色，`authMode: dev-anonymous`，界面显示「开发环境 · 未鉴权」。生产禁止。

### 角色与权限

| 角色 | 权限 |
|---|---|
| viewer | `missions:read`, `reports:read` |
| operator | viewer + `reports:create` |
| data_admin | viewer + reports + `missions:draft`, `missions:approve`, `missions:publish`, `missions:retire` |
| sys_admin | viewer + reports + `users:manage`, `system:manage`, `audit:read` |

用户可多角色，权限取并集。`server/app.ts` 的 `requirePermission / requireAnyPermission` 统一检查；`/auth/me` 仅要求已登录。所有非 GET 请求在 local 模式校验 `x-csrf-token` 与 session 的 csrf token 相等，否则 403 `CSRF_INVALID`。

### 审计

`audit_log` 只追加（无更新 / 删除 API）。字段：`id, ts(ISO text), actor_id(text, 可为 proxy / dev 身份), actor_name, action, target_type, target_id, outcome, request_id, details jsonb, prev_hash, hash`。`hash = sha256(prev_hash + "\n" + stableStringify(record))`，key 递归排序；事务内 `pg_advisory_xact_lock(91726354)` 串行，和业务写入同事务，写失败业务失败。动作：`auth.login`（成功 / 失败）、`auth.logout`、`report.create`、`mission.import/approve/publish/retire/seed`、`user.create/update`。`GET /api/v1/admin/audit` 返回分页条目与 `verifyAuditChain` 结果。

## 4. 数据库（PostgreSQL）

迁移在 `server/db/migrations.ts`（`MIGRATIONS` 数组，当前 `0001_init`），`schema_migrations` 记录已应用版本；`npm run db:migrate` 或 `node dist-server/index.js migrate` 应用。`pendingMigrations()` 供就绪探针使用。

| 表 | 用途 / 关键约束 |
|---|---|
| `users` | 本地账号：username 唯一、display_name、password_hash、status(active/disabled)、must_change_password、last_login_at |
| `user_roles` | user_id + role 多对多（viewer/operator/data_admin/sys_admin） |
| `sessions` | token_hash 主键、user_id FK、csrf_token、时间、ip、user_agent；过期清理 |
| `mission_revisions` | 任务数据修订：mission_id + revision 唯一；payload jsonb；checksum；status 五态；created_by(_name)、approved_by(_name)、approval_ref/scope、valid_until、published/retired 字段；CHECK 审批人 ≠ 作者；部分唯一索引 `(mission_id) where status='published'` 保证同任务单发布 |
| `model_artifacts` | `(revision_id, model_version)` 主键，payload jsonb 模型结果、checksum、computed_at、compute_ms；首次请求计算并缓存 |
| `reports` | 不可变汇报快照：id、mission_id、revision_id FK、model_version、snapshot jsonb、sha256、created_by(_name)、created_at；无 UPDATE/DELETE 接口 |
| `audit_log` | 只追加哈希链（见上） |

多步写操作（导入、审批、发布、下架、创建报告 + 审计、用户操作 + 审计）均在单个事务中完成。应用账号只需业务表 DML；迁移账号可做 DDL。

## 5. API 契约

统一响应：成功 `{ data, meta?, requestId }`；错误 `{ error: { code, message, requestId } }`。所有请求带 `X-Request-Id`（可传入，服务端生成 8 位短 id）。校验失败 400，未登录 401，无权限 / CSRF 403，不存在 404，冲突 / 状态非法 409，限速 429，DB / 模型不可用 503（就绪探针）或 500（带 requestId 的通用错误，不泄露堆栈）。

### 公共与认证

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/api/v1/health/live` | 公开 | `{status:'ok', app:{name,version,modelVersion,apiContract,commit,buildTime}, uptimeSec}` |
| GET | `/api/v1/health/ready` | 公开 | DB 可连 + 迁移已到位 → 200；否则 503 `{status:'not_ready', checks}` |
| POST | `/api/v1/auth/login` | 公开 | local；`{username,password}`；设置 Cookie；返回 principal + csrfToken；失败审计；限速 |
| POST | `/api/v1/auth/logout` | 已登录 + CSRF | local；删 session、清 Cookie、审计 |
| GET | `/api/v1/auth/me` | 已登录 | 身份、角色、权限、authMode、csrfToken（仅 local） |

### 任务读取与报告

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/api/v1/missions` | `missions:read` | 普通目录：只返回 `published` 且未过期的任务摘要（含 revision/revisionId/approval/appVersion） |
| GET | `/api/v1/missions/:id/model` | `missions:read` | `{data: MissionModel, meta}`；meta 含 modelVersion、appVersion、revision、revisionId、checksum（模型 checksum）、inputChecksum、computedAt、computeMs、approval |
| POST | `/api/v1/missions/:id/reports` | `reports:create` + CSRF | 生成不可变快照并审计；201 `{id, sha256, createdAt, printUrl, snapshot}` |
| GET | `/api/v1/reports` | `reports:read` | 最近 50 份摘要元数据 |
| GET | `/api/v1/reports/:id` | `reports:read` | 完整快照（登录可读）；404 `REPORT_NOT_FOUND` |

### 管理

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/api/v1/admin/missions` | data_admin 任一权限或 `system:manage` | 全部修订含状态、作者、审批信息、isExpired |
| POST | `/api/v1/admin/missions/import` | `missions:draft` | body `{packageSchema:1, missionId?, payload: Mission}`；校验通过即 `validated`；重复修订 409 |
| POST | `/api/v1/admin/missions/:revisionId/approve` | `missions:approve` | `{approvalRef, approvalScope, validUntil}`；作者不能审批自己；仅 validated |
| POST | `/api/v1/admin/missions/:revisionId/publish` | `missions:publish` | 仅 approved、未过期；已有其他 published 时 409 `ANOTHER_REVISION_PUBLISHED` |
| POST | `/api/v1/admin/missions/:revisionId/retire` | `missions:retire` | `{reason?}`；validated / approved / published → retired |
| GET | `/api/v1/admin/users` | `users:manage` | 用户与角色列表 |
| POST | `/api/v1/admin/users` | `users:manage` | `{username, displayName, password, roles}`；密码策略；审计 `user.create` |
| PATCH | `/api/v1/admin/users/:id` | `users:manage` | `{displayName?, roles?, status?, password?}`；至少保留一个角色；不能禁用最后一个可用 sys_admin；改动角色 / 状态 / 重置密码会清会话并写审计 |
| GET | `/api/v1/admin/audit?limit=&outcome=&action=` | `audit:read` | 倒序条目 + `chain:{ok,checked,brokenAt?}` |
| GET | `/api/v1/admin/system` | `system:manage` | appInfo、apiContract、迁移计数、dbDriver、uptime、counts（修订 / 用户 / 报告 / 审计）、auditChain、build |

`Mission` 的 WGS84 站点约定：`siteId` 必须指向内置发射场注册表（`taiyuan-lc` / `jiuquan` / `xichang` / `wenchang`）；可选 `stationIds` 选择测控站子集（缺省全部七个）。服务端 `buildMissionModel` 返回的 `MissionModel` 含 `launchSite` 与 `stations`（latDeg / lonDeg / heightM 等），前端不再读取全局场址常量。模型版本为 `lm2d-wgs84-3dof-2026.12`。

旧的 `/api/v1/health`、`/catalog`、`/me` 不再存在，返回 404。

## 6. 任务数据包状态机

```text
POST import (Zod + buildMissionModel 校验)
        │  checksum = sha256(canonicalJson(payload)); revision = checksum[0..16]
        ▼
   validated ──approve(非作者, 文号/范围/有效期)──▶ approved ──publish(未过期, 无其他 published)──▶ published
        │                                             │                                             │
        └──────────────── retire ─────────────────────┴──────────────── retire ─────────────────────┘
                                                                                                  ▼
                                                                                               retired
```

- 数据包不携带数据或模型等级字段；通过校验与审批发布即作为普通任务数据。模型版本只由 `MODEL_VERSION` 标记，用于追溯计算结果。
- 修订内容插入后只读；任何修改都是新 revision。过期判定以数据库 `now()` 比较 `valid_until`；过期数据不进入普通目录，发布时 409 `APPROVAL_EXPIRED`。
- 发布与审批写审计；审批自审 403 `SELF_APPROVAL_FORBIDDEN`；重复导入 409 `DUPLICATE_REVISION`。

## 7. 汇报快照

`reports.snapshot`（`ReportSnapshot`，`server/reports.ts`）包含：schema、reportId、generatedAt、generatedBy、app{name,version,commit}、modelVersion、modelChecksum、inputChecksum、modelComputedAt、mission{id,name,shortName,code,designation,tagline,liftoffLocal/Utc,payloadCount,publicOrbit,revision,revisionId,approval}、ascentStats、evaluation、risks、events、coverage、linkStats、launchAzimuthDeg、insertionTimeSec、sources、disclaimer、limitations。`sha256 = sha256(canonicalJson(snapshot))`（按报告 id 与生成时间生成，不随再次读取变化）。打印视图前端按快照渲染，不再取实时模型。

## 8. 管理 CLI

```powershell
npm run db:migrate                 # tsx server/admin-cli.ts migrate
npm run db:seed                    # 写入 / 确认三条内置任务数据
npm run admin -- user list
npm run admin -- user add admin --display 管理员 --roles sys_admin,data_admin --password '***'
npm run admin -- audit-verify
# 打包产物等价：node dist-server/index.js migrate | seed | admin ...
```

`npm run admin` 使用与运行服务相同的环境变量（`DATABASE_URL` / `DB_DRIVER` / `APP_CONFIG`）。首次启动 `AUTH_MODE=local` 前必须先创建 sys_admin，否则无人能登录管理界面。

## 9. 测试

- `npm run test`：`src/domain/*.test.ts`、`src/scene/launchFrame.test.ts`（33）+ `server/app.test.ts`（17，使用内存 PGlite，无需外部数据库）。
- `npm run test:e2e`：Playwright Edge；`playwright.config.ts` 启动 `npm run dev`（dev-anonymous + PGlite + seed）。生产构建移除 `window.__sandbox`，仅开发 / E2E 可用。
- 修改模型或序列化结构时递增 `MODEL_VERSION`；修改 API 形状时同步本文件与 `API_CONTRACT`。
