# 运维手册 · 任务推演评估系统 0.4.0

## 1. 日常检查

| 检查项 | 方式 | 期望 |
|---|---|---|
| 存活 | `GET /api/v1/health/live` | 200；`data.status=ok`、`data.app.version` 等于 `package.json` 的 `version`（当前 0.4.0） |
| 就绪 | `GET /api/v1/health/ready` | 200 `data.status=ready`；否则看 `data.checks.database` / `data.checks.migrations` |
| 服务状态 | sys_admin 登录 → 系统管理 → 系统状态 | 迁移计数 `applied = expected`、审计链完整、计数合理 |
| 审计链 | `node dist-server/index.js admin audit-verify` 或管理页审计 | 退出码 0，`chain.ok = true` |
| 日志 | journald / 中心日志平台 | pino JSON 访问日志正常；无持续 5xx / 401 异常升高 |
| 磁盘 / 数据库 | 中心监控 | PG 连接、备份空间、磁盘充足 |

pino 访问日志写 stdout，由 journald 或日志代理采集轮转；不记录 Cookie、密码或 token。应用本身不写本地业务数据文件，报告、账号、审计、任务数据都在 PostgreSQL。

## 2. 账号与权限

- 初始 sys_admin 由部署人员用 `admin user add` 创建，首次登录后应改强密码。
- 角色：viewer 只读；operator 可生成汇报摘要；data_admin 管理任务数据包；sys_admin 管理用户、审计、系统状态。按最小权限分配，不共享个人账号。
- 本地会话空闲 30 分钟或绝对 8 小时后失效（可配）；停用账号、改角色、重置密码会立即清掉该用户全部会话。
- 不能禁用最后一个可用 sys_admin（409 `LAST_ADMIN`）。公共大屏使用完毕后应主动退出登录。

## 3. 任务数据包与模型

1. data_admin A 在「系统管理 › 任务数据」粘贴 `packageSchema: 1` 的 JSON（`payload` 为 Mission 结构）→ 校验并导入，状态为 **validated**。
2. data_admin B（不得是导入作者）审批，填写审批文号、批准用途、有效期（必须晚于当前时间）→ **approved**。
3. data_admin 发布 → **published**，进入普通用户目录。若该任务已有其他发布中修订会 409，需先下架旧修订。
4. 下架填写原因 → **retired**。审批过期或已下架的修订自动从普通目录隐藏，不能发布或生成新报告。
5. 导入 / 审批 / 发布 / 下架、登录与用户变更、`report.create` 均写入审计日志。

当前模型为 WGS84 椭球、地固旋转系中的 3-DOF 质心模型（`lm2d-wgs84-3dof-2026.12`）。界面与报告展示模型版本、数据修订与校验和；模型假设与适用范围见 [设计说明](DESIGN.md)，不得在未完成独立验证前用于正式任务结论。

## 4. 备份与恢复

PostgreSQL 是唯一业务状态：`users / user_roles / sessions / mission_revisions / model_artifacts / reports / audit_log / schema_migrations`。

```bash
# 逻辑备份（每日 + 重大变更前；保留策略按中心 PG 规范）
pg_dump --format=custom --no-owner --file=/backup/mission-replay-$(date +%Y%m%d-%H%M).dump "$DATABASE_URL"
sha256sum /backup/mission-replay-*.dump > /backup/mission-replay.sha256

# 恢复演练（在隔离库进行）
createdb mission_replay_restore
pg_restore --no-owner --dbname=mission_replay_restore /backup/mission-replay-YYYYMMDD-HHMM.dump
node dist-server/index.js admin audit-verify
```

- 备份包含账号哈希与审计，按数据分级保管介质；恢复演练至少每季度一次并记录。
- 恢复生产：停服务 → 新库还原 → 校验 → 切 `DATABASE_URL` → 启动 → 健康探针 + 登录 + 打开旧报告 + 审计链验证。
- 配置 / 证书 / 发布包也要版本化单独备份。

## 5. 回滚与故障排查

发布版本回滚：`current` 链接切回上一 `releases/<version>` → 重启服务。数据库 schema 只向前迁移，回滚前确认旧版本能读当前 schema。

| 症状 | 排查 |
|---|---|
| 启动退出，提示 DATABASE_URL | 设置 `DATABASE_URL`，或仅开发时 `DB_DRIVER=pglite` |
| `/health/ready` 返回 503 `database` | PG 是否可达、账号密码 / 网络 / 连接数；看 pino 日志 |
| `/health/ready` 返回 503 `migrations` | 运行 `node dist-server/index.js migrate` |
| 登录 401 | 用户名 / 密码；账号是否 disabled；是否连续失败被短时限速（等待窗口） |
| 登录 403 / 管理页空白 | 角色权限不足；用 sys_admin 在用户管理调整角色 |
| 发布 409 `ANOTHER_REVISION_PUBLISHED` | 该任务已有发布中修订，先下架旧修订 |
| 发布 / 报告 409 `APPROVAL_EXPIRED` 或 404 | 审批过期，需重新修订并审批 / 发布 |
| 导入 400 `INVALID_MISSION_PACKAGE` / `MODEL_VALIDATION_FAILED` | 检查 JSON 结构、Mission 必填字段与模型可构建性 |
| 页面「任务数据暂时不可用」 | 查 API 进程、反代 `/api`、`/api/v1/health/live`；看浏览器控制台与 pino 请求日志 |
| WebGL 黑屏 / 降级 | 需要 Edge / Chromium + WebGL2；更新显卡驱动；收集 `test-results` 截图 |
| 页面样式 / 脚本被 CSP 拦截 | 生产与 Nginx 静态响应都使用严格 CSP，且 `script-src` 含 `'wasm-unsafe-eval'`；改为外链脚本 |
| 无法打印 / 另存 PDF | 浏览器打印对话框；关闭页眉页脚；A4 纵向 |
| 磁盘满 | 清理旧备份 / 日志轮转；检查 PG WAL；报告快照会随使用增长，按保留策略归档 |

**认证故障**：系统运行期完全离线；网关 / 统一认证故障时 `proxy` 模式返回 401 / 503，**不会降级匿名**。按中心应急预案切换备用网关，或临时启用 `AUTH_MODE=local`（需预置 sys_admin）并记录变更。不得把 `dev-anonymous` 对非回环地址开放（启动会拒绝）。

## 6. 验收清单

- [ ] 干净目标机：解压 → 配置 → `migrate` → 建 sys_admin → 启动 → 重启后自动恢复
- [ ] `live` / `ready` 返回 200；停 PG 时 ready 503、恢复后 200
- [ ] sys_admin / operator / viewer / data_admin 各登录一次，入口按权限显示
- [ ] operator 生成汇报摘要 → 打印 / 另存 PDF，含版本、数据性质、校验和、免责声明
- [ ] data_admin A 导入 → B 审批（A 自审被拒）→ 发布 → viewer 可见 → 下架 → viewer 不可见
- [ ] 系统管理 › 审计日志：操作可查，哈希链完整
- [ ] 1920×1080 实机完成 3 轮汇报导播无异常；4K 记录字体与帧率
- [ ] 备份 → 隔离库恢复 → 审计链与旧报告可读；完成一次版本回滚演练
- [ ] 数据修订、模型版本与校验和在页面 / 报告可见，模型限制已向使用人说明
- [ ] 签署：部署人 / 验收人 / 日期 / 版本号 0.4.0
