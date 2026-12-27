# 部署手册 · 任务推演评估系统 0.4.0

面向指挥中心内网的单机 / 虚拟机部署。运行期不能访问互联网、不能使用 CDN；应用依赖与静态资源随发布包交付。数据库、Node、Nginx 等内网软件按中心规范选用。

## 1. 前置条件

| 组件 | 要求 |
|---|---|
| 操作系统 | Linux x64（优先，systemd）或 Windows Server x64 |
| Node.js | 22 LTS（≥ 22.13） |
| 数据库 | PostgreSQL 16+（生产必须），应用账号最小权限；PGlite 只用于本地开发 / 测试 |
| 反向代理 | Nginx 或中心现有网关，负责 TLS 与可选统一认证 |
| 浏览器 | 系统 Edge / Chromium，支持 WebGL2；主屏 1920×1080，4K 需实测 |
| 时间 | 目标机与浏览器主机 NTP 对时 |

应用默认只监听 `127.0.0.1:8787`，由同机 Nginx 对外提供 443。DNS / 证书、PG 实例与账号、VLAN / 防火墙放行按中心流程申请。

## 2. 部署拓扑

```text
用户浏览器 ──HTTPS 443──▶ Nginx / 网关（TLS；可选统一认证 / 身份头）
                             ├─ 静态文件 → /opt/mission-replay/current/dist
                             └─ /api/     → http://127.0.0.1:8787（Fastify）
                                                  └─▶ PostgreSQL 16+
```

`dist/` 已包含自托管 Cesium 运行时（`cesium/`，由 `prebuild:web` 从 npm 包同步）、离线 DEM 栅格（`terrain/*.bin` + `index.json`）、影像瓦片（`imagery/base|asia|night`）与 LC-9 GLB。Nginx 直接托管整个 `dist/`；不要把这些目录回退到 SPA 的 `index.html`。运行期不访问 Cesium ion 或任何外网域名。

## 3. 准备数据库

```sql
-- 以 DBA 账号执行一次
CREATE ROLE mission_replay LOGIN PASSWORD '******';
CREATE DATABASE mission_replay OWNER mission_replay ENCODING 'UTF8';
```

迁移由应用账号执行：源码工作区用 `npm run db:migrate`，发布包内用 `node dist-server/index.js migrate`。迁移幂等；有未应用迁移时 `/api/v1/health/ready` 返回 503。

## 4. 发布包与安装

### 4.1 构建机

```powershell
npm ci
npm run build
npm run release:pack
```

生成 `release/mission-replay-<version>-<platform>-<arch>.tar.gz`（`<version>` 取 `package.json` 的 `version`，当前为 0.4.0），包内 `SHA256SUMS` 覆盖除自身外的全部文件。发布脚本复制 `dist / dist-server / config / deploy / docs / package.json / package-lock.json / README.md / CHANGELOG.md`，并按 `npm ls --omit=dev` 的生产依赖闭包复制 `node_modules`；前端构建依赖不打入包。构建机可访问内网 npm 镜像，目标机不要求。

校验：`sha256sum -c SHA256SUMS`（Windows 用 `Get-FileHash` 对照）。也可手工复制 `dist/ dist-server/ node_modules/ package.json config/ deploy/ docs/`。

### 4.2 Linux 目录布局

```text
/opt/mission-replay/
  current -> releases/0.4.0        # 应用与 dist（只读）
  releases/0.4.0/
/etc/mission-replay/
  config.json                      # 由 config/sandbox.example.json 复制修改，权限 0640
  mission-replay.env               # 内容：APP_CONFIG=/etc/mission-replay/config.json
/var/log/mission-replay/           # 可选：由日志代理采集
```

1. 解压发布包到 `/opt/mission-replay/releases/0.4.0`，创建 `current` 链接。
2. 复制 `config/sandbox.example.json` → `/etc/mission-replay/config.json`，修改 `databaseUrl`、`staticRoot`、`secureCookies: true`。环境变量可覆盖配置。
3. 创建系统用户：`useradd --system --home /opt/mission-replay --shell /usr/sbin/nologin mission-replay`，应用目录只读授权。
4. 初始化数据库与管理员：

```bash
cd /opt/mission-replay/current
export APP_CONFIG=/etc/mission-replay/config.json
node dist-server/index.js migrate
node dist-server/index.js seed            # 可选，写入三条内置任务，幂等
node dist-server/index.js admin user add admin --display 管理员 --roles sys_admin,data_admin --password '<强密码>'
```

   `seed` 不会覆盖已有发布中修订或已下架的同修订；只用中心数据时可不 seed。
5. 安装 systemd：复制 `deploy/linux/mission-replay.service` → `/etc/systemd/system/`，`systemctl daemon-reload && systemctl enable --now mission-replay`。
6. 配置 Nginx：以 `deploy/nginx/mission-replay.conf.example` 为基础，替换 `server_name` 与证书路径。若用统一认证，网关必须先清除客户端自带的 `X-Remote-*` 头并注入已验证身份头，再配置 `AUTH_MODE=proxy`、`trustedProxies` 与 `groupRoles`。**Nginx 直接托管的静态响应也要带与后端一致的 CSP**：`script-src 'self' 'wasm-unsafe-eval'`（Cesium 的 WASM 需要），并保留 `worker-src 'self' blob:` 等指令；示例已按此设置。

### 4.3 Windows Server

1. 解压到例如 `D:\mission-replay\current`，复制 `config\sandbox.example.json` → `D:\mission-replay\config.json`，修改 `databaseUrl` / `staticRoot`（绝对路径）/ `secureCookies: true`。
2. 以提升权限的 PowerShell 注册开机任务（脚本会设置机器级 `APP_CONFIG` 与 `NODE_ENV=production`），先设 `$env:APP_CONFIG` 再运行 `node dist-server\index.js migrate` 与创建管理员：

```powershell
.\deploy\windows\install-task.ps1 -InstallDir D:\mission-replay\current -ConfigPath D:\mission-replay\config.json -NodeExe (Get-Command node).Source
```

中心若有 Windows 服务管理器 / 容器平台，可按规范替代计划任务。TLS 反代推荐指向 `http://127.0.0.1:8787`。

### 4.4 OCI 容器（可选）

Node 22 基础镜像（内网镜像库）+ `dist/ dist-server/ node_modules/`，启动命令 `node dist-server/index.js`，挂载只读配置 `APP_CONFIG`；数据库用中心 PostgreSQL。只把应用暴露给反代，不直接暴露 8787。

## 5. 验证安装

```powershell
Invoke-RestMethod http://127.0.0.1:8787/api/v1/health/live
Invoke-RestMethod http://127.0.0.1:8787/api/v1/health/ready
```

- `live` → HTTP 200，`data.status = ok`，`data.app.version = 0.4.0`。
- `ready` → HTTP 200，`data.status = ready`，`data.checks = { database: ok, migrations: ok }`；DB 不通或迁移未应用 → 503，`data.status = not_ready`。
- 浏览器打开对外 HTTPS 地址 → 登录页；sys_admin 登录后在「系统管理」建 data_admin / operator / viewer 账号。
- 用 operator 走一次「分析评估 › 综合评估 › 生成汇报摘要」并检查打印预览。
- 其余检查与验收清单见 [运维手册](OPERATIONS.md)。

## 6. 升级与回滚

1. 新版本解压到新的 `releases/<version>`，不覆盖旧目录；先执行 `node dist-server/index.js migrate`（破坏性迁移须另附备份与回滚方案）。
2. 将 `current` 链接原子切到新版本，`systemctl restart mission-replay`；执行健康探针 + 登录 + 报告冒烟。
3. 回滚：`current` 切回上一版本并重启；旧版本与旧依赖保留。数据库迁移只向前，回滚前确认旧版本兼容当前 schema。

## 7. 配置示例

- `config/sandbox.example.json`：本地账号 + PostgreSQL + `secureCookies`。
- `config/proxy.example.json`：统一认证代理模式，示例组映射 `Replay-SysAdmins` / `Replay-DataAdmins` / `Replay-Operators` / `Replay-Viewers`；按中心目录服务改组名，只允许可信代理 IP。
- JSON 可省略任何字段，由环境变量 / 默认值补齐；`auth.mode = dev-anonymous` 绑定非回环地址会启动失败。

## 8. 安全提示

- 本手册不代替等保定级、商密 / 涉密测评；按中心制度做基线加固、漏洞扫描、账号复核与日志留存。
- 不要把 `dev-anonymous`、示例密码、数据库口令或私钥写入仓库 / 工单；`config/*.example.json` 只含占位符。
- 保持所有运行期请求同源，不在生产 `index.html` 引入任何外部 CDN 资源。
