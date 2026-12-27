# 部署手册 · 任务推演评估系统 0.3.0

> 面向指挥中心内网的单机 / 虚拟机部署。运行期不能访问外部互联网、不能使用 CDN；所有应用依赖与静态资源随发布包交付。数据库、Node、Nginx 等内网软件按中心规范选用。

## 1. 前置条件

| 组件 | 要求 |
|---|---|
| 操作系统 | Linux x64（第一优先，systemd）或 Windows Server x64 |
| Node.js | 22 LTS（≥ 22.13） |
| 数据库 | PostgreSQL 16+（生产必须），应用账号最小权限；本地开发 / 测试可用 PGlite，不可用于生产 |
| 反向代理 | Nginx 或中心现有网关，负责 TLS 与可选统一认证 |
| 浏览器 | 系统 Edge / Chromium，支持 WebGL2；主屏 1920×1080，4K 需实测 |
| 时间 | 目标机与浏览器主机 NTP 对时 |

DNS / 证书、PG 实例与账号、VLAN / 防火墙放行按中心流程申请。应用默认只监听 `127.0.0.1:8787`，由同机 Nginx 对外提供 443。

## 2. 部署拓扑

```text
用户浏览器 ──HTTPS 443──▶ Nginx / 中心网关（TLS；可选统一认证 / 身份头）
                             ├─ /assets、/  → /opt/mission-replay/current/dist（同源静态资源）
                             └─ /api/       → http://127.0.0.1:8787（Fastify）
                                                  └─▶ PostgreSQL 16+（内网，独立实例 / 库）
```

`dist/` 现已包含自托管 Cesium 运行时（`cesium/Workers`、`Assets`、`Widgets`、`ThirdParty`，由 `prebuild:web` 从 npm 包同步）、离线 DEM 高度栅格（`terrain/*.bin` + `index.json`）、影像瓦片（`imagery/base|asia|night`）与 LC-9 GLB。Nginx 需按常规静态目录托管整个 `dist/`（`GET /terrain/*.bin` 返回 `application/octet-stream` 即可，浏览器用 `fetch` 读 ArrayBuffer）；不要把 `/cesium/`、`/terrain/`、`/imagery/` 回退到 SPA 的 `index.html`。运行期不需要访问 Cesium ion 或任何外网域名。

## 3. 准备数据库

```sql
-- 以 DBA 账号执行一次
CREATE ROLE mission_replay LOGIN PASSWORD '******';
CREATE DATABASE mission_replay OWNER mission_replay ENCODING 'UTF8';
```

后续迁移由应用迁移账号（同一 owner 即可）执行：`npm run db:migrate` 或打包后的 `node dist-server/index.js migrate`。迁移是幂等的，`/health/ready` 会在有未应用迁移时返回 503。

## 4. 发布包与安装

### 4.1 构建机

```powershell
npm ci
npm run build
npm run release:pack
```

生成 `release/mission-replay-0.3.0-<platform>-<arch>.tar.gz` 与包内 `SHA256SUMS`（发布脚本会复制 dist、dist-server、config、deploy、docs、README、CHANGELOG，并从构建机 `node_modules` 按 `npm ls --omit=dev` 的生产依赖闭包复制运行期依赖；前端构建依赖不打入包）。构建机可访问内网 npm 镜像 / 外网；目标机不要求。也可用手工方式复制 `dist/ dist-server/ node_modules/ package.json config/ deploy/ docs/`。

校验：`sha256sum -c SHA256SUMS`（Windows: `Get-FileHash` 对照）。

### 4.2 Linux 目录布局

```text
/opt/mission-replay/
  current -> releases/0.3.0        # 应用与 dist（只读）
  releases/0.3.0/
/etc/mission-replay/
  config.json                      # 由 config/sandbox.example.json 复制修改，权限 0640
  mission-replay.env               # APP_CONFIG=/etc/mission-replay/config.json
/var/log/mission-replay/           # 可选：若由日志代理采集
```

1. 解压发布包到 `/opt/mission-replay/releases/0.3.0`，创建 `current` 链接。
2. 复制 `config/sandbox.example.json` → `/etc/mission-replay/config.json`，改 `databaseUrl`、`staticRoot`、`secureCookies: true`。环境变量可覆盖配置。
3. 创建系统用户：`useradd --system --home /opt/mission-replay --shell /usr/sbin/nologin mission-replay`，应用目录只读授权。
4. 初始化数据库与管理员：

```bash
cd /opt/mission-replay/current
export APP_CONFIG=/etc/mission-replay/config.json
node dist-server/index.js migrate
node dist-server/index.js seed            # 写入三条内置任务数据，可重复执行
ADMIN_PASSWORD='<强密码>' node dist-server/index.js admin user add admin --display 管理员 --roles sys_admin --password '<强密码>'
```

   `seed` 是幂等的：已有发布中修订或已下架的同修订不会被改写。正式只使用中心数据时可不 seed。

5. 安装 systemd：复制 `deploy/linux/mission-replay.service` → `/etc/systemd/system/`，`systemctl daemon-reload && systemctl enable --now mission-replay`。
6. 配置 Nginx：以 `deploy/nginx/mission-replay.conf.example` 为基础，替换 `server_name` 与证书路径。若用统一认证，让网关在转发到应用前**清除客户端自带的** `X-Remote-*` 头并注入已验证身份头，配置 `AUTH_MODE=proxy`、`trustedProxies` 与 `groupRoles`。

### 4.3 Windows Server

1. 解压到例如 `D:\mission-replay\current`，复制 `config\sandbox.example.json` → `D:\mission-replay\config.json`，改 `databaseUrl` / `staticRoot` / `secureCookies: true`。
2. 在提升权限的 PowerShell 中设置机器级环境变量 `APP_CONFIG=D:\mission-replay\config.json`（脚本 `deploy\windows\install-task.ps1` 会设置）。
3. 初始化（同 Linux，设好 `APP_CONFIG` 后运行 `node dist-server\index.js migrate` / `admin user add`）。
4. 运行 `deploy\windows\install-task.ps1 -InstallDir D:\mission-replay\current -ConfigPath D:\mission-replay\config.json -NodeExe (Get-Command node).Source`，注册开机启动任务（以专用服务账号 / SYSTEM）。中心若有标准 Windows 服务管理器 / 容器平台，按中心规范替代计划任务。
5. 同样用 Nginx / IIS ARR / 中心网关做 TLS 反代；推荐反代到 `http://127.0.0.1:8787`。

### 4.4 OCI 容器（可选）

发布包为应用容器提供等价输入：Node 22 基础镜像（内网镜像库）+ `dist/ dist-server/ node_modules/`，启动命令 `node dist-server/index.js`，挂载只读配置 `APP_CONFIG`；数据库使用中心 PG。容器 / 宿主机只暴露应用给反代，不直接对用户暴露 8787。

## 5. 验证安装

```powershell
Invoke-RestMethod http://127.0.0.1:8787/api/v1/health/live
Invoke-RestMethod http://127.0.0.1:8787/api/v1/health/ready
```

- `live` → 200 且 `app.version = 0.3.0`。
- `ready` → `status=ready`、`checks={database:'ok',migrations:'ok'}`；DB 不通或迁移未应用 → 503。
- 浏览器打开对外 HTTPS 地址 → 登录页 / 开发预览（仅 dev）。用 sys_admin 登录 → 顶栏「系统管理」→ 用户管理建 data_admin / operator / viewer 账号。
- 用 operator 走一次「分析评估 › 综合评估 › 生成汇报摘要」并打印预览。
- 验收清单另见 `docs/OPERATIONS.md`。

## 6. 升级与回滚

1. 新版本解压到新的 `releases/<version>`，不覆盖旧目录；先执行 `node dist-server/index.js migrate`（破坏性迁移须提供备份与回滚脚本）。
2. 将 `current` 链接原子切到新版本，`systemctl restart mission-replay`；跑健康探针 + 登录 + 报告冒烟。
3. 回滚：`current` 切回上一个版本并重启；旧版本与旧依赖保留。数据库迁移只向前，回滚前确认旧版本兼容当前 schema。
4. 记录版本号、迁移结果、验收人。

## 7. 配置示例说明

- `config/sandbox.example.json`：本地账号 + PostgreSQL + secureCookies。`staticRoot` 用绝对路径。
- `config/proxy.example.json`：统一认证代理模式，示例组映射 `Replay-SysAdmins` / `Replay-DataAdmins` / `Replay-Operators` / `Replay-Viewers`；按中心目录服务实际组名改。只允许可信代理 IP。
- 配置 JSON 中可省略任何字段由环境变量 / 默认值补齐；`auth.mode=dev-anonymous` 绑定非回环地址会启动失败。

## 8. 安全与合规提示

- 部署手册不代替等保定级、商密 / 涉密测评；请按中心安全制度做基线加固、漏洞扫描、账号复核与日志留存。
- 不要把 `dev-anonymous`、示例密码、数据库口令或私钥提交到仓库 / 工单；`config/*.example.json` 只含占位符。
- 所有运行期请求保持同源；不要在生产 `index.html` 引入任何外部 CDN 资源。
