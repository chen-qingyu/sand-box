# 运维手册 · 任务推演评估系统 0.2.0

## 1. 日常检查

| 检查项 | 方式 | 期望 |
|---|---|---|
| 存活 | `GET /api/v1/health/live` | 200；`app.version=0.2.0` |
| 就绪 | `GET /api/v1/health/ready` | 200 `status=ready`；否则看 `checks.database / checks.migrations` |
| 服务状态 | sys_admin 登录 → 系统管理 → 系统状态 | 迁移计数一致、审计链完整、计数合理 |
| 审计链 | CLI `node dist-server/index.js admin audit-verify` 或管理页审计 | `chain.ok = true` |
| 日志 | systemd journal / 中心日志平台 | pino JSON 访问日志正常；无持续 5xx / 401 异常升高 |
| 磁盘 / 数据库 | 中心监控 | PG 连接、备份空间、磁盘充足 |

pino 访问日志输出到 stdout：生产由 journald / 中心日志代理统一采集与轮转；日志不写 Cookie、密码或 token。默认建议保留 ≥ 30 天（按中心要求）。应用本身不写本地业务数据文件；报告、账号、审计、任务包都在 PostgreSQL。

## 2. 账号与权限

- 初始 sys_admin 由部署人员用 `admin user add` 创建；首次登录后应改强密码（管理页「重置密码」或 CLI 重建）。
- 角色：viewer 只读；operator 可生成汇报摘要；data_admin 可管理任务数据包；sys_admin 管理用户、审计、系统状态。按最小权限分配，不共享个人账号。
- 值班公用大屏：讲解员按人登录，离开时在「关于」面板点「退出登录」；本地会话空闲 30 分钟自动失效（可配）。
- 禁用账号 / 改角色 / 重置密码会立刻清掉该用户会话。
- 不能禁用最后一个可用 sys_admin（服务端 409 `LAST_ADMIN`）。

## 3. 任务数据包操作

1. data_admin A 备好 `packageSchema:1` 的 JSON（`payload` 为 Mission 结构），在「系统管理 › 任务数据」粘贴 → 校验并导入。通过 Zod 与完整模型构建后状态为**已校验**。
2. data_admin B（不得是导入作者）点「审批」，填审批文号、批准用途、有效期（必须晚于当前时间）。状态 → **已审批**。
3. data_admin 点「发布」。若该任务已有其他发布中修订会 409；需先下架旧修订。状态 → **已发布**，普通用户目录可见。
4. 下架：填写原因并确认。已过期修订自动从普通目录隐藏，过期后不能发布、不能再生成报告。
5. 每次导入 / 审批 / 发布 / 下架与 `report.create`、登录、用户变更都在审计日志中。

**0.2 模型限制**：任务数据由当前 3-DOF 模型计算，界面与报告展示模型版本、数据修订与校验和。模型假设与适用范围见 `docs/DESIGN.md`；用作正式任务结论前须完成模型独立验证。

## 4. 备份与恢复

PostgreSQL 是唯一业务状态：`users / user_roles / sessions / mission_revisions / model_artifacts / reports / audit_log / schema_migrations`。

```bash
# 逻辑备份（建议每日 + 重大变更前；按中心 PG 规范保留）
pg_dump --format=custom --no-owner --file=/backup/mission-replay-$(date +%Y%m%d-%H%M).dump "$DATABASE_URL"
sha256sum /backup/mission-replay-*.dump > /backup/mission-replay.sha256

# 恢复演练（在隔离库进行）
createdb mission_replay_restore
pg_restore --no-owner --dbname=mission_replay_restore /backup/mission-replay-YYYYMMDD-HHMM.dump
# 用 DATABASE_URL 指向恢复库启动只读验证实例，核对版本 / 登录 / 报告 / 审计链
node dist-server/index.js admin audit-verify
```

- 备份包含账号哈希与审计；按中心数据分级保管备份介质，恢复演练至少每季度一次并记录。
- 恢复生产：停服务 → 新库还原 → 校验 → 切 `DATABASE_URL` → 启动 → 健康探针 + 登录 + 打开一份旧报告 + 审计链验证。
- 配置 / 证书 / 发布包也需单独备份版本化存档。

## 5. 回滚与故障排查

### 发布版本回滚

`current` 链接切回上一个 `releases/<version>` → 重启服务。数据库 schema 向前迁移，回滚前确认旧版本可读当前 schema；有破坏性变更须按迁移方案专门处理。

### 常见故障

| 症状 | 排查 |
|---|---|
| 启动退出，提示 DATABASE_URL | 设 `DATABASE_URL` 或 `DB_DRIVER=pglite`（仅 dev） |
| `/health/ready` 503 `database` | PG 是否可达、账号密码 / 网络 / 连接数；看 pino 日志 |
| `/health/ready` 503 `migrations` | 运行 `node dist-server/index.js migrate` |
| 登录 401 | 用户名 / 密码；账号是否 disabled；是否因连续失败被短时限速（等窗口） |
| 登录 403 / 管理页空白 | 角色权限不足；用 sys_admin 在用户管理调整角色 |
| 发布 409 `ANOTHER_REVISION_PUBLISHED` | 该任务已有发布中修订，先下架旧修订 |
| 发布 / 报告 409 `APPROVAL_EXPIRED` | 审批过期，新修订需重新审批 / 发布 |
| 上传导入 400 `INVALID_MISSION_PACKAGE` / `MODEL_VALIDATION_FAILED` | 检查 JSON 结构、Mission 必填字段与模型可构建性 |
| 页面「任务数据暂时不可用」 | API 进程、反代 `/api`、`/api/v1/health/live`；浏览器控制台与 pino 请求日志 |
| WebGL 黑屏 / 降级 | 浏览器需 Edge / Chromium + WebGL2；更新显卡驱动；临时用备用终端；收集 `test-results` 截图 |
| 页面样式 / 脚本被 CSP 拦截 | 生产构建使用 `script-src 'self'`；如新增内联脚本应改外链；开发模式才允许 inline |
| 无法打印 / 另存 PDF | 浏览器打印对话框；关闭页眉页脚；A4 纵向 |
| 磁盘满 | 清理旧备份 / 日志轮转；PG WAL 空间；报告快照在 DB 中会随使用增长，按保留策略归档 |

### 应急离线模式

本系统运行期本身完全离线；若统一认证 / 网关故障，`proxy` 模式返回 503 / 401，**不会降级匿名**。按中心应急预案切换到备用认证 / 网关，或由运维临时启用本地账号（`AUTH_MODE=local`，需预置 sys_admin）并记录变更。不得为图省事改为 `dev-anonymous` 对非回环地址开放（启动会拒绝）。

## 6. 0.2 验收清单

- [ ] 干净目标机：解压 → 配置 → `migrate` → 创建 sys_admin → 服务启动 → 重启后自动恢复
- [ ] `/health/live` 与 `/health/ready` 200；停 PG 时 ready 503、恢复后 200
- [ ] 浏览器登录 sys_admin / operator / viewer / data_admin 各一次，按权限显示入口
- [ ] operator 生成汇报摘要 → 打印 / 另存 PDF，含版本、数据性质、校验和、免责声明
- [ ] data_admin A 导入 → B 审批（A 自审被拒）→ 发布 → viewer 可见 → 下架 → viewer 不可见
- [ ] 系统管理 › 审计日志：操作可查，哈希链完整
- [ ] 1920×1080 实机完成 3 轮汇报导播无异常；目标机 4K 查看字体与帧率记录
- [ ] 一次备份 → 隔离库恢复 → 审计链与旧报告可读
- [ ] 一次版本回滚演练
- [ ] 确认页面 / 报告中数据修订、模型版本与校验和可见，模型限制已向使用人说明
- [ ] 签署：部署人 / 验收人 / 日期 / 版本号 0.2.0
