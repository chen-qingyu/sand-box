# Changelog

## 0.2.0 · 开发预览 — 2026-12-26

首个面向指挥中心内网的 0.2 基线；不兼容此前的演示版 / v2 接口与身份。

### 身份与版本
- 产品统一为通用名「任务推演评估系统」，版本单一来源 `package.json` = 0.2.0；包名 `mission-replay`。
- 移除 SandBox v2 / 个人作品集 / 录屏 / 装饰性版本号文案；界面、文档统一为 0.2.0 开发预览。
- 「一键导播」统一为「汇报导播」。

### 前端
- 新增登录页、auth store、按登录态加载任务数据的新 API 流程；401/403 分流与登录后恢复深链。
- 顶栏数据性质徽标（从 API meta 读取 dataClass / modelClass）、关于系统抽屉（版本、模型、服务状态、许可）。
- 综合评估页新增「生成汇报摘要」与 A4 打印视图 `/?report=<id>`。
- 新增「系统管理」工作区：任务数据修订（导入 / 审批 / 发布 / 下架）、用户与角色、审计日志 / 哈希链、系统状态。
- 保留原有态势总览 / 任务推演 / 分析评估、单一自适应镜头、90 秒导播、自绘图表与三维资产。
- 生产构建不再暴露 `window.__sandbox` 调试全局（仅 dev）。

### 后端（重写）
- 用 Fastify 5 + Zod + PostgreSQL 16+（`pg` 连接池 + 版本化 SQL 迁移）替换 Node 原生 http 与内存 MissionService；开发 / 测试用 PGlite。
- 新 API `/api/v1`：health live/ready、auth login/logout/me、missions、model、reports、admin 数据包 / 用户 / 审计 / 系统状态；旧 `/health`、`/catalog`、`/me` 等废弃。
- 本地账号（scrypt 哈希、会话入库、HttpOnly + SameSite=Strict Cookie、空闲 / 绝对过期、失败限速、CSRF）与 proxy 可信身份头模式；多角色 RBAC；生产无匿名，dev-anonymous 仅回环。
- 审计日志只追加哈希链，与业务同事务；审计失败业务失败。
- 任务数据包：声明式 JSON、Zod + 模型构建双重校验、不可变修订哈希、状态机、非作者审批、审批文号 / 用途 / 有效期、同任务单发布、过期 / 下架隐藏、模型产物缓存。
- 不可变汇报快照（含来源、评估、风险、事件、免责声明、SHA-256）。
- 安全头（CSP）、请求 ID、统一错误结构、5 MB 请求体上限、健康 / 就绪探针、崩溃前优雅退出。

### 运维与文档
- 新增 `config/` 示例、`deploy/` systemd / Windows / Nginx 模板、`scripts/package-release.mjs` 发布打包。
- 重写 README / DESIGN / BACKEND；新增 DEPLOYMENT / OPERATIONS 手册。
- 测试：33 单元 + 17 服务端集成（PGlite）+ 12 Playwright E2E。

### 仍为演示
- 内置三条任务仍为公开资料 + 演示级 3-DOF 弹道 + 合成遥测；标签固定「演示数据 · 演示模型 · 不用于任务决策」。
- 0.2 只实现 `DemoModelBuilder`；真实 `ValidatedModelBuilder` 与遥测 / 链路适配器留待 0.3。
