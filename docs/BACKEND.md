# SandBox v2 · 内网前后端架构

## 运行形态

```text
浏览器（React SPA）
    │ 同源 GET /api/v1/*
    ▼
Node.js 22 进程（server/index.ts）
    ├─ AuthProvider ── 当前匿名内网 principal，后续替换为 SSO / Session / 网关身份
    ├─ /api/v1 路由 ── 权限检查、ETag、gzip、结构化错误
    ├─ MissionService ── 服务端 3-DOF 计算 + 内存结果缓存
    └─ 静态托管 dist/（SPA 回退、缓存头、路径穿越保护）
```

- 运行期不需要公网、CDN、外部字体、数据库或 `node_modules`。前端只请求同源 `/api/v1`，不再在浏览器内执行 `buildMissionModel()`。
- `npm run build` 生成两份产物：`dist/`（前端）与 `dist-server/index.js`（esbuild 打成一个 ESM 文件，包含所需领域逻辑）。
- 模型计算完全由服务端负责；前端只拿到序列化后的 `MissionModel` 做渲染与交互。

## 本地开发

```powershell
npm run dev
```

`scripts/dev.mjs` 先启动 API（`127.0.0.1:8787`），健康检查通过后启动 Vite（`127.0.0.1:5173`）。Vite 将 `/api` 代理到 API，因此浏览器看到的仍是同源请求。也可以分两个终端运行 `npm run dev:api`（tsx watch）和 `npm run dev:web`。

## 内网部署

在有 Node.js 22+ 的构建机上：

```powershell
npm ci
npm run build
```

只需要把 `dist/`、`dist-server/` 拷到内网服务器（甚至不需要带上 `node_modules`）：

```powershell
node dist-server/index.js --host 0.0.0.0 --port 8787
```

也可以通过环境变量配置：

```powershell
$env:HOST = '0.0.0.0'
$env:PORT = '8787'
npm start
```

默认监听 `0.0.0.0:8787`，启动时预热 3 份任务模型缓存。内网本机打开 `http://127.0.0.1:8787/`，其他机器用服务器内网 IP。`npm run offline` 与 `start-demo.cmd` 监听 `127.0.0.1:4173`，用于离线单机演示。页面字体、Earth 贴图、LC-9 GLB 全部在 `dist/` 内，运行期只访问本机服务。

## API（v1）

所有响应为 JSON；错误统一为：

```json
{ "error": { "code": "MISSION_NOT_FOUND", "message": "未找到任务：x", "requestId": "1a2b3c4d" } }
```

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/api/v1/health` | 公开 | 服务状态、schema/model 版本、缓存命中数、uptime |
| GET | `/api/v1/me` | 登录 | 当前 principal 与权限列表 |
| GET | `/api/v1/catalog` | `missions:read` | 任务摘要、站点、来源、模型版本、主任务 id |
| GET | `/api/v1/missions` | `missions:read` | 任务摘要列表 |
| GET | `/api/v1/missions/:id/model` | `missions:read` | 完整任务模型，返回 `{ data, meta }` |

模型响应的 `meta` 包含 `schemaVersion`、`modelVersion`、`modelId`、`checksum`、`computedAt`、`computeMs`。`ETag` 由任务、模型版本与内容 checksum 组成，支持 `If-None-Match` → `304`。响应大于 1 KB 时按 `Accept-Encoding: gzip` 压缩。修改计算模型或返回结构时请提升 `server/mission-service.ts` 中的 `MODEL_VERSION` / `API_SCHEMA_VERSION`。

## 接权限鉴权

边界在 `server/auth.ts`：

```ts
export interface Principal {
  id: string
  displayName: string
  permissions: readonly string[]
}
export interface AuthProvider {
  authenticate(request: IncomingMessage): Promise<Principal | null> | Principal | null
}
```

1. 在 `server/index.ts` 把 `intranetAnonymousAuth` 替换为真实 provider。内网 SSO 会话、反向代理注入的身份头、OIDC 回调或自有登录都可以；`authenticate` 返回 `null` 为 401，返回不含所需权限的 principal 为 403，provider 故障为 503 `AUTH_UNAVAILABLE`。
2. 路由在 `server/app.ts` 的 `requirePrincipal(scope, PERMISSIONS.missionsRead)` 声明权限，后续可增加 `missions:write`、`admin` 等；`/health` 保持公开。
3. 前端 `apiGet()` 已使用 `credentials: 'same-origin'`，401/403 会在启动页显示明确错误，不会把鉴权失败误报为模型计算失败。后续接 Cookie 会话时需在网关/服务端加 CSRF 防护（SameSite、CSRF token），并补充 `401` 登录跳转；接 Bearer token 时在 `apiGet` 注入请求头即可。
4. 默认匿名 principal 只读。不要让受保护接口接受客户端自报的 `x-user` / `x-role`，必须由受信 provider 验证身份。
5. API 响应 `Vary` 包含 `Authorization, Cookie`；模型缓存 `Cache-Control: private`，不要放到共享缓存里。

## 可拓展点

- **计算**：`MissionService` 是唯一计算入口。后续重计算可顺序升级为 worker_threads、独立计算进程、持久任务队列（返回 job id + 状态接口），前端继续消费同一模型契约。
- **持久化**：当前是进程内缓存；需要任务运行记录/多实例共享时给 `MissionService` 加 SQLite/PostgreSQL repository，不动路由与 DTO。
- **领域代码**：`src/domain` 与 `src/data` 是纯 TS，服务端直接 import：`buildMissionModel` 只在 server 与测试里运行。前端可以保留类型导入、纯展示格式化函数和数据检索，但不要在前端重新 import `buildMissionModel`。
- **静态托管**：生产入口同进程托管 `dist/`，也可换 Nginx/CDN 托管 dist，只把 `/api` 反代到本进程；API 同源约定不变。

## 回归测试

```powershell
npm run verify       # typecheck + lint + data validation + 38 unit/server tests + build
npm run test:e2e     # 9 Playwright E2E（自动启动全栈 dev servers）
```

`server/app.test.ts` 覆盖健康检查、catalog、模型缓存单次计算、ETag/304、404/405、401/403/503 鉴权边界与静态托管/穿越保护。E2E 覆盖服务端数据加载、全程火箭近景、滚轮缩放、标记点接管、地球层次淡入、拖拽环绕与「回到火箭近景」复位。
