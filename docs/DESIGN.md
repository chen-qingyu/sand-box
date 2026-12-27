# 任务推演评估系统 0.2 设计说明

> 版本 0.2.0 · 开发预览 · 面向指挥中心内网汇报与试用。本文是 0.2 重做后的设计基线，取代此前 v2 / 个人作品集时期的说明。

## 1. 定位与边界

**是什么**：带三维舞台的任务推演、分析与汇报系统。讲解员在 1920×1080 或 4K 大屏上完整讲一条任务线，分析结论可以追溯到来源、模型版本与数据修订，会后生成不可变的汇报摘要。

**不是什么**：不是真实任务系统，不是飞行级仿真，也不是游戏。0.2 内置三条长征二号丁公开资料 + 合成推演的示例任务；所有页面的数据性质标签不可隐藏，报告固定带免责声明。

**0.2 的成功标准**

1. 通用产品名、版本 0.2.0 在界面 / 构建 / 文档一致。
2. 离线内网可完成「登录 → 选任务 → 汇报导播 → 生成并打印摘要」。
3. 生产模式无匿名；viewer / operator / data_admin / sys_admin 权限生效；登录、导出、数据流转、用户变更进审计哈希链。
4. 数据管理员可在系统内完成导入 → 校验 → 审批 → 发布 → 下架全流程；非作者审批。
5. 离线发布包可在目标机迁移数据库、启动、重启自恢复；有健康 / 就绪探针、备份恢复与回滚手册。
6. `npm run verify` + Playwright E2E 全绿。

**0.2 不做**：真实遥测 / 实时数据接入、经认证的弹道模型、自动对接中心业务系统、多节点 HA、移动端、等保定级本身。真实业务可用属于 0.3 → 1.0，须通过数据与模型闸门。

## 2. 技术选型

| 方案 | 判断 |
|---|---|
| **React + TypeScript + Three.js / R3F（选用）** | 现有地球、LC-9 发射场、程序化长二丁、自适应镜头与测试全部保留；业务图表、管理后台、打印报告同一 Web 栈；浏览器零安装、服务端更新全员生效。 |
| Qt + OSG + OSGEarth | 原生性能与大规模地形 / 点云强，但现有 UI 与三维资产基本重写，C++ 编译链、客户端逐台安装、报告与后台仍需另做 Web。仅在强制原生 / WebGL2 不可用等硬约束出现时重评。 |
| UE / Unity 等游戏引擎 | 画面上限最高，但本产品核心是数据、解释、报告与管理；引擎过重、许可与人才成本高、GIS 坐标系与瓦片要自建。不推荐。 |
| 后端 | 由 Node 原生 http 重写为 Fastify 5 + Zod + PostgreSQL 16+（`pg` 连接池 + 版本化 SQL 迁移，开发 / 测试用 PGlite）。不保留旧接口与旧数据兼容。 |

**重新评估渲染层的条件**：① 强制国产化终端且 WebGL2 不可用；② 必须接入海量地形 / 倾斜摄影 / 点云 / LiDAR 或 GIS 级精度——优先在 Web 栈内评估 CesiumJS；③ 定位改为纯电影级三维展陈并配专职游戏美术团队，才考虑 UE。

**运行期唯一硬约束**：内网不访问外网、不用 CDN。字体、贴图、GLB、脚本全部同源代码交付；页面中的公开来源只是文字链接，不产生请求。

## 3. 信息架构与体验

| 工作区 | 内容 |
|---|---|
| 态势总览 | 地球、晨昏线、LC-9 工位、演示弹道、任务事实与指标；「开始推演」「汇报导播」 |
| 任务推演 | 单一自适应跟随镜头：1:1 箭体与发射场 → 光点标记 → 地球轨道图连续过渡；不允许镜头切点 |
| 分析评估 | 参数比对 / 遥测数据 / 链路电平 / 风险分析 / 综合评估；共享同一任务时钟；operator+ 可生成汇报摘要 |
| 系统管理 | 仅管理员可见：任务数据修订、用户与角色、审计日志、系统状态 |

设计要点：深空蓝黑 + 遥测青 + 发动机橙；中文衬线标题 + 等宽数字；单一 rAF 时钟（`ClockDriver`）；90 秒汇报导播脚本驱动同一 store；自绘 SVG 图表；`prefers-reduced-motion`；WebGL2 检测与 `GlobeErrorBoundary`。界面文案统一使用「汇报导播」。

**0.2 新增**：

- 登录页（本地账号）与统一认证代理模式；顶栏系统管理入口（按权限出现）；关于系统抽屉（版本、构建、模型版本、数据修订、服务状态、资产许可）。
- 数据性质徽标（`MissionDataClassBadge`）：从 API 返回的 `meta` 读取 `dataClass / modelClass`，不写死；演示数据标签在所有工作区与导播中始终存在。
- 汇报摘要：operator+ 生成 → 服务端不可变快照 → `/?report=<id>` A4 打印视图。
- 顶栏版本号以版本胶囊显示；内部 API `/api/v1` 是新的协议基线，与旧契约无兼容关系。

## 4. 数据与可信边界

### 4.1 两条独立维度

| dataClass | modelClass | 标签 | 用途 |
|---|---|---|---|
| demo | demo | 演示数据 · 演示模型 · 不用于任务决策 | 汇报、培训（0.2 内置） |
| approved | demo | 已审批数据（文号）· 演示模型 · 结果不作结论 | 数据已审批，但模型结果仅试用 |
| demo | validated | 公开数据 · 已验证模型 | 研究、演示 |
| approved | validated | 业务可用 · 审批范围 / 有效期 | 1.0 按审批范围使用 |

### 4.2 任务数据包

`packageSchema: 1` 的声明式 JSON：`{ packageSchema, dataClass: 'demo'|'approved', payload: Mission }`。Zod 做结构校验，领域层复跑一次 `buildMissionModel` 做语义校验；不执行上传代码。

- 状态机 `validated → approved → published → retired`（导入即 validated；`draft` 预留）。审批人必须不同于作者，且 `approvalRef / approvalScope / validUntil` 必填且有效期晚于当前时间。
- 修订 `revision` = 内容 canonical JSON 的 SHA-256 前 16 位，插入后 payload / checksum 不可变；新内容 = 新修订。
- 同一任务同一时刻仅允许一个 `published`（部分唯一索引）。审批过期或下架自动从普通用户目录隐藏，过期修订不能发布 / 生成摘要。
- 0.2 只实现 `DemoModelBuilder`（即现有 `buildMissionModel`）；`modelClass` 对导入包固定 `demo`。0.3 提供 `ValidatedModelBuilder` 返回同一 `MissionModel` 契约。

### 4.3 模型与数据（演示级）

- 3-DOF 质心弹道：RK4 0.05 s，球形地球平方反比引力、指数大气、分段推力 / 质量流；忽略 J2、风、升力、闭环制导、分离扰动。
- 主任务标定：入轨 530.3 km / 7.557 km/s / 路径角 0.95°；Max-Q 16.6 kPa @ 77.1 s；最大过载 5.73 g @ 322.6 s。
- 三个示意测控站（公开城市坐标）与简化链路模型；AGC / SNR 遥测由确定性演示模型合成。
- 光照 `sunDirectionForDisplay` 为可读性对主任务做日下点东移 16° 的艺术化处理，已在来源与方法抽屉说明。
- 公开来源与假设集中在 `src/data/sources.ts` / `src/data/catalog.ts`；界面显示 15 条来源。

## 5. 数据流与安全

```text
React SPA (auth store → missionData store → simulation store)
   │ 同源 fetch，cookie + CSRF
Fastify（鉴权 / RBAC / Zod / CSRF / 错误队列）
   ├─ missions.ts   数据包状态机 + buildMissionModel + model_artifacts 缓存
   ├─ reports.ts    报告快照 + SHA-256
   ├─ audit.ts      只追加哈希链
   └─ users.ts      本地账号 / 角色
PostgreSQL 16+（生产） / PGlite（dev / test）
```

- 鉴权：`local`（scrypt 哈希、随机 session token 只存哈希、空闲 30 分钟 / 绝对 8 小时、失败限速、写请求 CSRF + 同源）；`proxy`（只信任配置 CIDR 内的代理头，网关不可用 503，不降级匿名）；`dev-anonymous`（仅回环且显式启用）。
- 权限：`missions:read`、`reports:create`、`reports:read`、`missions:draft/approve/publish/retire`、`users:manage`、`system:manage`、`audit:read`。
- 审计：登录成功 / 失败 / 登出、报告生成、任务包导入 / 审批 / 发布 / 下架、用户变更，与业务写入同一事务；哈希链在事务内 advisory lock 串行化；写审计失败则业务失败。
- Web 加固：CSP、X-Frame-Options DENY、nosniff、Referrer-Policy、Permissions-Policy；错误不回显堆栈；请求体限 5 MB；生产构建不暴露 `window.__sandbox`（仅 `import.meta.env.DEV`）。
- 静态托管：Fastify 未命中路由调用现有零依赖 `serveStatic`（路径穿越保护、ETag、gzip），生产推荐 Nginx 直出 `dist/`。

## 6. 验证与已知边界

- 单元：`src/domain/*.test.ts`、`src/scene/launchFrame.test.ts` 原 33 个继续有效。
- 服务端集成：`server/app.test.ts` 17 个（PGlite 内存库）：版本 / 配置 / scrypt / 代理 CIDR、401、登录 Cookie、CSRF、锁定、角色、数据包全生命周期、自审批禁止、过期、汇报快照、审计链、用户管理、proxy 模式。
- E2E：`tests/e2e.spec.ts` 12 个（Playwright / Edge，dev-anonymous + PGlite）：原三维 / 导播 / 图表 / 抽屉回归 + 关于面板 + 汇报摘要打印视图 + 系统管理。
- 已知边界：见 README；场景静态工位 / 站点仍来自内置 demo 数据，多型号 / 多工位场景元数据包化留到 0.3；PGlite 仅 dev / test。

## 7. 路线

- **0.3 业务试点**：`ValidatedModelBuilder` + 真实轨迹 / 遥测 / 链路适配器（依赖中心提供数据与接口），审批范围 / 有效期由中心审定；场景元数据随包；对接中心业务系统。
- **1.0 指挥中心验收**：approved + validated + 权限审计 + 目标机部署演练 + 值守培训签字。
- **四道业务闸门**：G1 数据有主人、出处、审批文号与有效期；G2 模型有独立验证报告与适用范围；G3 身份审计满足中心安全要求；G4 部署备份回滚演练通过。闸门未过，界面与报告永远标注演示级。
