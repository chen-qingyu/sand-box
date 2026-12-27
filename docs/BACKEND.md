# 后端与接口

> 产品版本 0.4.0（单一来源 `package.json`） · 接口前缀 `/api/v1`（协议版本） · `API_CONTRACT = 2026.12-v1`

## 1. 运行形态

```text
浏览器（React SPA）
   │ 同源 HTTPS，Cookie 会话 / CSRF
Nginx / 中心网关（TLS，可选统一认证注入身份头）
   ├─ 静态文件 → dist/
   └─ /api → Fastify 5（Node ≥ 22.13）
               ├─ auth-core / users：本地账号、角色权限、会话
               ├─ audit：只追加哈希链
               ├─ missions：数据包校验、状态机、模型构建与缓存
               ├─ reports：不可变汇报摘要
               └─ Zod 校验 / 统一错误 / 安全头 / 请求 ID
PostgreSQL 16+（生产唯一持久状态）
```

- 源码：`server/app.ts`（组合根与路由）、`server/*.ts` 领域服务、`server/db/client.ts`（`pg` / `@electric-sql/pglite` 两个驱动）、`server/db/migrations.ts`。
- 构建：`npm run build:server` 用 esbuild 打包 `server/index.ts → dist-server/index.js`，第三方包保持 external；运行需要 `node_modules` 中的生产依赖。`npm run build:web` 输出 `dist/`。
- 运行期不访问外网：没有远程字体 / CDN / 分析上报 / 更新检查。

## 2. 配置

优先级：命令行 `--host/--port` > 环境变量 > `APP_CONFIG` 指向的 JSON > 默认值。启动时由 Zod 校验，配置错误立即退出。

| 环境变量 | 默认 | 说明 |
|---|---|---|
| `APP_CONFIG` | — | 可选 JSON 配置（示例 `config/sandbox.example.json`、`config/proxy.example.json`；字段用 camelCase，如 `databaseUrl` / `auth`） |
| `HOST` / `PORT` | `127.0.0.1` / `8787` | 监听地址 / 端口 |
| `DATABASE_URL` | — | PostgreSQL 连接串；提供后默认使用 `pg` |
| `DB_DRIVER` | 有 URL 则 `pg`，否则 `pglite` | `pg` / `pglite`；`pg` 必须提供 URL |
| `PGLITE_DIR` | 空（内存库） | PGlite 持久化目录；仅开发 / 测试。空目录意味着进程退出即丢数据 |
| `AUTH_MODE` | `local` | `local` / `proxy` / `dev-anonymous`；`dev-anonymous` 强制回环地址，否则启动失败 |
| `SESSION_IDLE_MINUTES` / `SESSION_HOURS` | 30 / 8 | 会话空闲 / 绝对有效期 |
| `SECURE_COOKIES` | `false` | 会话 Cookie 的 `Secure` 标志；HTTPS 反代下设 `true` |
| `TRUSTED_PROXIES` | `127.0.0.1,::1` | proxy 模式信任的代理 IP / IPv4 CIDR |
| `SEED_BUILTIN` | `dev-anonymous` 时 `true` | 启动时写入三条内置任务（幂等，不覆盖已发布或已下架修订） |
| `STATIC_ROOT` | 仓库 / 发布目录下 `dist` | SPA 静态目录 |
| `LOG_LEVEL` | `info` | pino 日志级别 |

JSON 的 `auth` 段还提供 `proxyUserHeader` / `proxyNameHeader` / `proxyGroupsHeader`（默认 `x-remote-user` / `x-remote-name` / `x-remote-groups`）以及 `groupRoles` 组到角色的映射；这几个字段只能写在 JSON 配置中。

`server/index.ts` 启动顺序：加载配置 → 连接数据库 → 执行未应用迁移（幂等）→ 可选 seed → 监听。也可显式运行 `node dist-server/index.js migrate`。CLI 子命令 `migrate` / `seed` / `admin ...` 会先补齐未应用迁移。

## 3. 鉴权与权限

- **local**：账号在 PostgreSQL；密码用 `crypto.scrypt` 随机盐哈希（至少 10 位，同时含字母与数字）。会话表存 token 的 SHA-256；Cookie `mr_session` 为 `HttpOnly + SameSite=Strict + Path=/`，按 `secureCookies` 加 `Secure`。`POST /api/v1/auth/login` 成功后返回 principal（含 `csrfToken`）。空闲 30 分钟或绝对 8 小时过期；改角色、禁用或重置密码会删除该用户全部会话。同一 IP + 用户名 15 分钟内失败 5 次后返回 429（进程内计数，重启清零）。
- **proxy**：只有 `request.socket.remoteAddress` 命中 `trustedProxies` 才读取身份头：`x-remote-user`（必需）、`x-remote-name`（可选）、`x-remote-groups`（逗号分隔，可空）。组名直接是角色名或经 `groupRoles` 映射；没有匹配角色时视为 `viewer`。无身份头 → 401；非可信来源的身份头被忽略。`POST /api/v1/auth/login` 在此模式返回 404；logout 仅清 Cookie。
- **dev-anonymous**：仅 `npm run dev` / 离线预览显式启用并绑定回环地址；principal 拥有全部角色，界面显示「开发环境 · 未鉴权」。生产禁止。
- 用户可多角色，权限取并集。local 模式下所有需要登录的非 GET 请求都要校验 `X-CSRF-Token` 与 session 中的 `csrf_token` 相等，否则 403 `CSRF_INVALID`（login 本身不校验）。

| 角色 | 权限 |
|---|---|
| viewer | `missions:read`, `reports:read` |
| operator | viewer + `reports:create` |
| data_admin | viewer + `reports:create` + `missions:draft`, `missions:approve`, `missions:publish`, `missions:retire` |
| sys_admin | viewer + `reports:create` + `users:manage`, `system:manage`, `audit:read` |

**审计**：`audit_log` 只追加（无更新 / 删除 API）。字段 `id, ts, actor_id, actor_name, action, target_type, target_id, outcome, request_id, details, prev_hash, hash`，其中 `hash = sha256(prev_hash + "\n" + stableStringify(record))`（key 递归排序）。写入在业务事务内并先取 `pg_advisory_xact_lock(91726354)` 串行；审计失败则业务失败。动作包括 `auth.login`（成功 / 失败）、`auth.logout`、`report.create`、`mission.import/approve/publish/retire/seed`、`user.create/update`。`GET /api/v1/admin/audit` 返回条目与 `verifyAuditChain` 结果。

## 4. 数据库

迁移在 `server/db/migrations.ts`（`MIGRATIONS`，当前 `0001_init`），`schema_migrations` 记录已应用版本；`pendingMigrations()` 供就绪探针使用。

| 表 | 用途 / 关键约束 |
|---|---|
| `users` | 本地账号：username 唯一、display_name、password_hash、status(active/disabled)、must_change_password、时间戳 |
| `user_roles` | user_id + role 多对多（viewer / operator / data_admin / sys_admin） |
| `sessions` | token_hash 主键、user_id、csrf_token、last_seen_at、expires_at、ip、user_agent |
| `mission_revisions` | 不可变任务修订：`(mission_id, revision)` 唯一、payload jsonb、checksum、五态 status、作者 / 审批人 / 审批文号 / 范围 / 有效期；CHECK 审批人 ≠ 作者；部分唯一索引保证同任务仅一个 `published` |
| `model_artifacts` | `(revision_id, model_version)` 主键；payload jsonb 模型结果、checksum、computed_at、compute_ms；首次请求计算并缓存 |
| `reports` | 不可变汇报快照：id、mission_id、revision_id、model_version、snapshot jsonb、sha256、创建人、created_at |
| `audit_log` | 只追加哈希链（见上） |

多步写操作（导入、审批、发布、下架、创建报告 + 审计、用户操作 + 审计）均在单个事务中完成。

## 5. API 契约

成功响应为 `{ data, meta?, requestId }`（`GET /health/live` 仅 `{ data }`）；错误为 `{ error: { code, message, requestId } }`。请求可带 `X-Request-Id`（最长 64 字符），否则服务端生成 8 位短 id 并回写。常见状态码：400 参数 / 业务输入无效，401 未登录，403 权限不足或 CSRF，404 不存在，409 状态冲突，429 登录限速，500 服务端错误（不泄露堆栈），503 仅用于就绪探针失败。请求体上限 5 MB。

### 健康检查与认证

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/api/v1/health/live` | 公开 | `data: { status: 'ok', app, uptimeSec }`；`app = {name, version, modelVersion, apiContract, commit, buildTime}` |
| GET | `/api/v1/health/ready` | 公开 | DB 可连且无待应用迁移 → 200 `data.status='ready'`；否则 503 `data.status='not_ready'` 与 `data.checks{database, migrations}` |
| POST | `/api/v1/auth/login` | 公开，仅 local | `{ username, password }`；设置 Cookie，返回 `data` 为 principal + `csrfToken`；失败写审计并计数 |
| POST | `/api/v1/auth/logout` | 已登录（local 还需 CSRF） | local 删除 session、清 Cookie、写审计 |
| GET | `/api/v1/auth/me` | 已登录 | `data = { id, username, displayName, roles, permissions, authMode, csrfToken? }` |

### 任务读取与报告

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/api/v1/missions` | `missions:read` | 普通目录：仅 `published` 且未过期的摘要，不含模型文档。摘要含 id、name、shortName、code、designation、tagline、liftoffUtc/Local、payloadCount、payloadSummary?、payloadHighlights、siteId、vehicleId、primary、publicOrbit、revision、revisionId、approval、modelVersion、appVersion；`meta: { app, modelVersion }` |
| GET | `/api/v1/missions/:id/model` | `missions:read` | `data: MissionModel`；`meta` 含 `schemaVersion, appVersion, modelVersion, modelId, revisionId, revision, checksum, inputChecksum, computedAt, computeMs, approval`。首次请求触发计算并写入 `model_artifacts` |
| POST | `/api/v1/missions/:id/reports` | `reports:create` + CSRF | 生成不可变快照并写审计；201 `data: { id, sha256, createdAt, printUrl, snapshot }`；过期 / 未发布任务 404 |
| GET | `/api/v1/reports` | `reports:read` | 最近 50 份摘要的元数据 |
| GET | `/api/v1/reports/:id` | `reports:read` | 完整记录（含 snapshot）；404 `REPORT_NOT_FOUND` |

任务选择页只请求 `/api/v1/missions` 摘要；选中一次发射任务后才请求 `/api/v1/missions/:id/model`，对比任务模型也按需加载。返回任务选择页时前端释放已加载的模型。目录的搜索、年份 / 发射场筛选与分页在客户端完成，面向数十到数百条摘要。

### 管理

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/api/v1/admin/missions` | data_admin 任一权限或 `system:manage` | 全部修订（含 status、作者、审批信息、isExpired） |
| POST | `/api/v1/admin/missions/import` | `missions:draft` | `{ packageSchema: 1, missionId?, payload: Mission }`；Zod + 完整模型构建校验，201；重复修订 409 `DUPLICATE_REVISION` |
| POST | `/api/v1/admin/missions/:revisionId/approve` | `missions:approve` | `{ approvalRef, approvalScope, validUntil }`；仅 validated、非作者、有效期晚于当前时间；作者自审 403 `SELF_APPROVAL_FORBIDDEN` |
| POST | `/api/v1/admin/missions/:revisionId/publish` | `missions:publish` | 仅 approved 且未过期；已有其他 published 时 409 `ANOTHER_REVISION_PUBLISHED`，过期 409 `APPROVAL_EXPIRED` |
| POST | `/api/v1/admin/missions/:revisionId/retire` | `missions:retire` | `{ reason? }`；validated / approved / published → retired |
| GET | `/api/v1/admin/users` | `users:manage` | 用户与角色列表 |
| POST | `/api/v1/admin/users` | `users:manage` | `{ username, displayName, password, roles }`；用户名 3–32 位小写字母 / 数字 / `._-`；至少一个角色；201 |
| PATCH | `/api/v1/admin/users/:id` | `users:manage` | `{ displayName?, roles?, status?, password? }`；至少保留一个角色；不能禁用最后一个可用 sys_admin（409 `LAST_ADMIN`）；改角色 / 禁用 / 改密会清会话并写审计 |
| GET | `/api/v1/admin/audit?limit=&outcome=&action=` | `audit:read` | `limit` 1–200（默认 50）、`outcome=success` 或 `failure`、`action` 精确匹配；返回 `data: { items, chain: {ok, checked, brokenAt?}, count }` |
| GET | `/api/v1/admin/system` | `system:manage` | appInfo、apiContract、migrations{applied, expected}、dbDriver、uptimeSec、counts（修订 / 用户 / 报告 / 审计）、auditChain、build{commit, time} |

`Mission` 描述一次运载火箭发射：`id` / `name` / `code` / `designation` 标识发射任务与遥号，`vehicleId` 指向运载火箭，`payloadSummary`（可选）概述载荷 / 用途，载荷不限于卫星。`siteId` 必须指向内置发射场注册表（`taiyuan-lc` / `jiuquan` / `xichang` / `wenchang`）；`stationIds` 可选，缺省用全部七个测控站。模型版本为 `lm2d-wgs84-3dof-2026.12`。内置任务 id：`cz2d-y90`、`cz2d-y71`、`cz2d-y88`。

## 6. 任务数据包状态机

```text
POST import（Zod + buildMissionModel 校验）
        │  checksum = sha256(canonicalJson(payload)); revision = checksum[0..16]
        ▼
   validated ──approve（非作者；文号 / 范围 / 有效期）──▶ approved ──publish（未过期；同任务无其它 published）──▶ published
        │                                                  │                                                    │
        └──────────────────── retire ──────────────────────┴──────────────────── retire ─────────────────────┘
                                                                                                           ▼
                                                                                                        retired
```

- 状态枚举还包含 `draft`（数据库 CHECK 允许），当前导入流程不产生；导入校验通过直接为 `validated`。
- 修订内容插入后只读，任何修改都是新 revision（新校验和）；重复导入 409。过期以数据库 `now()` 比较 `valid_until`：过期修订不出现在普通目录，也不能发布或生成新报告。
- 发布、审批、导入、下架均写审计；`mission.seed` 记录内置种子任务。

## 7. 汇报快照

`reports.snapshot`（`ReportSnapshot`）包含：`schema`、`reportId`、`generatedAt`、`generatedBy`、`app{name,version,commit}`、`modelVersion`、`modelChecksum`、`inputChecksum`、`modelComputedAt`、`mission`（id、name、shortName、code、designation、tagline、liftoffLocal/Utc、payloadCount、payloadSummary?、publicOrbit、revision、revisionId、approval）、`ascentStats`、`evaluation`、`risks`、`events`、`coverage`、`linkStats`、`launchAzimuthDeg`、`insertionTimeSec`、`sources`、`disclaimer`、`limitations`。`sha256 = sha256(canonicalJson(snapshot))`，落库后不再变化；打印视图按快照渲染，不读取实时模型。

## 8. 管理 CLI

```powershell
npm run db:migrate                 # tsx server/admin-cli.ts migrate
npm run db:seed                    # 写入 / 确认三条内置任务数据（幂等）
npm run admin -- user list
npm run admin -- audit-verify
# 带选项的创建用户直接调用 tsx（npm 11 的 npm run 会把 --display 等选项当作自己的参数吞掉）
npx tsx server/admin-cli.ts admin user add admin --display 管理员 --roles sys_admin,data_admin --password '***'
# 打包产物等价：node dist-server/index.js admin user add admin --display 管理员 --roles sys_admin,data_admin --password '***'
```

`npm run admin` / `npx tsx server/admin-cli.ts` / 打包产物的 `node dist-server/index.js admin` 共用环境变量（`DATABASE_URL` / `DB_DRIVER` / `PGLITE_DIR` / `APP_CONFIG`）。使用 PGlite 时若未设 `PGLITE_DIR`，CLI 建的用户不会留在下一个进程。首次以 `AUTH_MODE=local` 启动前必须先创建 sys_admin（`ADMIN_PASSWORD` 或 `--password` 提供初始密码，也可省略 `--display` / `--roles` 取默认值），否则无人能登录管理界面。

## 9. 测试

- `npm run test`：7 个文件、53 条：`src/domain/{geodesy,flight,link,model}.test.ts` 与 `src/scene/adaptiveCamera.test.ts` 共 33 条；`src/components/missionBrowser.test.ts` 3 条（搜索、筛选、分页）；`server/app.test.ts` 17 条（内存 PGlite，无需外部数据库）。
- `npm run test:e2e`：Playwright / Edge 13 条；`playwright.config.ts` 启动 `npm run dev`（dev-anonymous + PGlite + seed），端口 5173。
- 修改模型或序列化结构时递增 `MODEL_VERSION`；修改 API 形状时同步本文件与 `API_CONTRACT`。
