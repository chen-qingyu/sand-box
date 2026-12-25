# SandBox v2 设计说明

> 从 2023 年的 Qt 九屏原型，到 2026 年的「一颗地球讲完一次长征二号丁飞行」。

## 1. 目标与不做什么

**首要用途**：个人作品集 + 录屏，离线稳定，同时保留专业感与实用性。

**成功标准**

- 90 秒内能看懂：太原 → 起飞 → 分离 → 入轨 → 一条有证据的风险 → 综合评估。
- 让人「哇」的是镜头、地球、火箭与联动；让人信服的是数字有单位、有模型、有来源。
- 断网可跑，无后端、无运行时 API key、无 AI 聊天框。
- 旧九项能力除卫星推演外全部以可操作的形式保留。

**不做**：卫星 TLE / 空间态势 / SGP4；游戏引擎客户端；真实内网数据接入；账号权限；手机版；运行期大模型。

## 2. 信息架构：九个旧页面 → 三个工作区

| 旧页面 | 2023 年的用途（推断） | v2 去处 |
|---|---|---|
| 任务选择 | 从任务库选当前任务，成为后续所有页面的上下文 | 顶栏常驻「任务切换器」+ 总览 |
| 参数查询 | 装订参数（基本信息 / 特征点 / 任务段）与同型号任务并排比对、差异标红 | 分析评估 › 参数比对 |
| 数据查询 | 按站点 / 设备查询 T / A / E / AGC / SNR 曲线与表格 | 分析评估 › 遥测数据 |
| 风险分析 | 从时序 / 弧段 / 角度 / 信号里找风险时段并给结论 | 分析评估 › 风险分析 + 推演时间轴标记 |
| 电平预测 | 预测接收电平 / AGC / SNR 与链路余量 | 分析评估 › 链路电平 |
| 测控站点 | 站点坐标、设备、任务段、可见性 | 3D 图层 + 顶栏抽屉 |
| 任务推演 | 电子沙盘：按时间重放飞行、事件、任务段、站点 | **任务推演**（主舞台） |
| 预测评估 | 汇集参数、链路、覆盖、风险给结论 / 评分 | 分析评估 › 综合评估 |
| 卫星推演 | TLE + Skyfield 的星下点与测站方位 / 俯仰 / 距离 | **按要求删除** |

其中「风险分析 / 电平预测 / 预测评估」在旧仓库里只剩 UI；以上语义是从字段（A/E/AGC/SNR、任务段）、旧 UI 与提交历史推断的。如果 2023 实际项目中的定义不同，应以实际业务定义为准再调模型。

## 3. 体验与视觉

- **三幕结构**：身份（总览）→ 飞行（推演）→ 证据（分析）。任务时钟 `T±` 与「公开资料 + 合成推演」徽标常驻。
- **三个尺度域**：轨道图（1 单位 = 6371.0088 km，物理比例，箭体只显示屏幕恒定的位置标记）；发射场（1 单位 = 1 m，41.056 m 的完整程序化长二丁与 LC-9 示意基地、车辆同处真实米制）；箭体检视（米制、无地理背景，只做分离 / 抛罩 / 星箭分离与羽流特写）。三种画面永不在同一帧混用，也不再把放大后的火箭网格贴在地球上；顶部 SCALE 标签和视图面板脚注标明当前尺度。
- **轨道图**：全幅 3D 地球、昼夜与晨昏线、按太阳方向着色的双层大气辉光、云影与星空；尾迹、目标轨道、站点标签与测控波束、风险标记。飞行器位置用地图标记（真实尺度下小于一个像素），数值高度与速度仍来自同一 3-DOF 模型。
- **地表细节**：远景用 NASA GIBS Blue Marble Shaded Relief & Bathymetry 8K 全球图；近景按相机高度淡入独立导出的 8192×7168 亚洲细节影像（0–56°N、78–142°E，与全球图同源同色）。机位远离地球时关闭细节，避免接缝与额外亮度变化。本地发射场另用米制地面、程序化远山和独立天空着色器，不在 100 m 机位复用全球 8K 贴图。
- **发射场**：依公开 LC-9 发射照片特征用 Blender 5.3 自建的示意基地（`tools/blender/build_launch_complex.py` → `public/models/lc9/launch_complex.glb`）。蓝色格构勤务塔、可回收摆杆、塔顶红色吊装设备、独立避雷塔、储罐、水塔、库房、道路、泛光灯位；停车区有 9 辆自制车辆（2 辆测控厢车、勤务车、2 辆消防车、2 辆槽车、吊车、客车）。程序化地形和着色器天空；发射前摆杆回收、点火后槽口烟尘是艺术化动效，不写入任务事件表。基地与车辆**不是实测复原，也不是倾斜摄影 / 3DGS 成果**。
- **镜头导演**：自动镜头按时间选域：T−10 到 T+10 s 为发射场镜头（约 2× 放慢），过切点后硬切到轨道图；点「发射场」若不在本地窗口则暂停并定位到 T−6；「箭体」切到无地理背景的检视舞台。「跟随」不再是一个镜头模式。拖拽进入自由视角，点「自动」恢复。`prefers-reduced-motion` 下机位直接落位。
- **导播模式**：90 秒脚本驱动同一 store 与时钟，带编号的字幕；从推演自动切到链路证据与评估页。
- **设计 token**：`src/styles/global.css` 定义色板、字体、动效与通用控件；深空蓝黑底、暖白正文、遥测青数据色、发动机橙唯一强调色；数字一律等宽 `tabular-nums`。
- **图表**：自绘 SVG（`LineChart.tsx`）而不是图表库：多序列 / 缺测断线 / 阈值线 / 风险带 / 当前时钟游标 / 悬停提示 / 指针拖拽 seek / ResizeObserver 自适应。遥测视图与链路视图共用。
- **桌面取景**：主设计画幅 1920×1080；1440×900 已适配（右上面板收起为精简版，查看选项仍在）。4K 显示器建议使用 Windows 缩放（有效 CSS 视口约 1920 宽）或后续再补一套断点。

### 截图

| | |
|---|---|
| ![总览](screenshots/overview.webp) | ![推演 · LC-9 发射场](screenshots/replay-launchpad.webp) |
| 态势总览：太原、公开任务档案与演示弹道 | 任务推演：LC-9 发射场，1:1 米制，真实比例火箭、塔架与地勤车辆 |
| ![推演 · 上升](screenshots/replay-ascent.webp) | ![箭体检视 · 级间分离](screenshots/replay-staging.webp) |
| 上升：真实离地高度、尾焰与塔架尺度关系 | 检验视：一级分离后翻滚退场，二级主机接力（无地理背景） |
| ![箭体检视 · 抛整流罩](screenshots/replay-fairing.webp) | ![推演 · 轨道图](screenshots/replay-orbit.webp) |
| 检验视：抛整流罩、两瓣分离、载荷暴露 | 轨道图：真实比例，飞行器只作位置标记；站点标签、测控波束与风险标记 |
| ![参数比对](screenshots/analysis-compare.webp) | ![遥测数据](screenshots/analysis-telemetry.webp) |
| 同型号公开档案并排比对（差异 9 / 11 项） | 弹道遥测与地面设备遥测，同一时钟的曲线游标 |
| ![链路电平](screenshots/analysis-link.webp) | ![风险分析](screenshots/analysis-risk.webp) |
| 预测 / 实测 SNR、需求门限与告警证据 | 风险清单、测控覆盖时间带与定位操作 |
| ![综合评估](screenshots/analysis-evaluation.webp) | ![任务切换器](screenshots/mission-switcher.webp) |
| 四个透明维度的综合评分与档案横比 | 三份公开任务档案的卡片式切换 |

更多截图：`docs/screenshots/analysis-*.webp`、`sources-drawer.webp`、`stations-drawer.webp`。

## 4. 数据与可信度

### 4.1 三条公开任务档案

| id | 任务 | 时刻 | 载荷 | 公开轨道 | 推演目标 |
|---|---|---|---|---|---|
| `hongtu-1` | 宏图一号 01 组，长二丁遥 90，太原 | 2023-03-30 18:50 | 4 颗 SAR（中原一号、鹤壁一/二/三号） | SSO 约 520–540 km，97.44°–97.5° | 530 km / 97.44° |
| `yijian-14` | 一箭十四星，长二丁，太原 | 2023-01-15 11:14 | 14 星（齐鲁二号/三号、珞珈三号 01 星、吉林一号高分 03D34 星等） | 参考载荷约 491–496 km / 97.4° | 495 km / 97.44° |
| `yijian-41` | 一箭 41 星，长二丁遥 88，太原 | 2023-06-15 13:30 | 41 星（吉林一号高分 06A 星等） | 公开稿未给出高度 / 倾角 | 500 km / 97.44°（模型假设） |

来源元数据集中在 [`src/data/sources.ts`](../src/data/sources.ts)，应用内「来源与方法」抽屉渲染同样的数据（15 条：官方发布、权威媒体、公开数据集、第三方参考）。SG 数据不含真实遥测；公开来源冲突时在 `VehicleSpec.facts.note` 中说明（例如 700 km SSO 运力 1.2 t / 1.3 t 两版官方页）。

### 4.2 起源标签

`Origin = public | derived | simulated | assumed`。事件表上公开基线、模型推导和合成事件分开标注；数据来源抽屉按层解释。旧的三体星舰 / 高达设备名 / 「原点 0,0」等占位内容不进入 v2 主数据（数据校验脚本显式禁止）。

### 4.3 公开时序基线

CGWIC 的 VRSS-2 任务页给出的六个 LM-2D 事件（0 / 156.659 / 195.659 / 322.590 / 747.700 / 779.700 s）作为同型号典型基线；不是宏图任务实测。程序转弯 17 s 参考爱好者整理的典型时序；Max-Q 由演示弹道的动压峰值反推。主任务再补终端倒计时 / 点火两个叙事性合成事件。

## 5. 模型

### 5.1 3-DOF 质心弹道（`src/domain/flight.ts`）

- 状态：球形地球固定参考系下的位置与速度；`RK4`，步长 0.05 s，输出 1 Hz、801 个采样（T−10 → T+790）。
- 力模型：平方反比引力、指数大气密度（120 km 以上为 0）、分段推力 / 质量流、`0.5 ρ v² CdA / m` 阻力。
- 推力方向：当地“上 / 北 / 东”基上的俯仰程序 `pitch(t)`；发射方位由目标倾角和场址纬度解析推导。
- 质量计划：起飞 249.6 t；一级干重 12.4 t，二级干重 4.5 t，整流罩 2.1 t，载荷 1.5 t；一 / 二级推进剂等由公开节点与推定的比冲反推；二级主机关机后按游机推进剂和 747.7 s 关机时刻反推游机流量 / 推力。
- 公开参数：LM-2D 两级、四氧化二氮 / 偏二甲肼、起飞推力约 2,961.6 kN、全长约 41.056 m、直径 3.35 m、起飞质量约 249.6 t、700 km SSO 约 1.3 t（来源与可信度见 `VehicleSpec`）。
- 发射工位：太原卫星发射中心 LC-9，38.863128°N / 111.589567°E（第三方公开任务页；高度 1.4 km 为演示假设）。三发 2023 任务均在该工位；发射点只由 `MISSION_SITE` 提供，`buildDemoAscent` 不再自带坐标副本。改到 LC-9 后重算的覆盖率为 88.5%；风险时段未变，成都末段最低预测余量由 1.8 更新为 1.9 dB。
- 标定结果（主任务）：入轨 530.3 km / 7.557 km/s / 路径角 0.95°；目标圆轨道速度 7.600 km/s；偏差 0.3 km / −0.043 km/s。Max-Q 16.6 kPa @ 77.1 s；峰值过载 5.73 g @ 322.6 s。
- 明确限制：无 J2、风、升力、闭环制导、发动机瞬态、分离扰动；不用于工程分析。脚本 `scripts/validate-data.ts` 对三条档案检验标定容差。

### 5.2 测控几何与可见性（`src/domain/access.ts`）

- 三个示意站（公开城市坐标）：太原 37.94036°N / 112.48699°E、成都 30.65984°N / 104.10194°E、三亚 18.2528°N / 109.5119°E；仰角门限 7°；设备 TY-01 / CD-01 / SY-01 虚构。
- 对每 1 s 弹道采样做 WGS84 球面近似，求方位角 A、俯仰角 E、斜距 R；E ≥ 7° 的连续段成为任务段（derived）。
- 主任务窗口：太原 90–586 s、成都 261–729 s、三亚 402–790 s → 0–90 s 空窗（示意布站的结果，不是实际测控方案）。

### 5.3 链路模型（`src/domain/link.ts`）

```text
SNR_pred = 22 dB − 20·log10(max(R_km, 150) / 500) − max(0, (12° − E) / 12°) × 5.5 dB
SNR_meas = SNR_pred + noise(seed, station, t)       noise ∈ [−0.9, +0.9] dB
AGC      = −98 dBm + (SNR_meas − 6) × 0.55
margin   = SNR_pred − 6 dB
```

需求 SNR 6 dB；余量 < 3 dB 为 warning、< 0 dB 为 critical。任意样例的 AGC / SNR 都是演示数据；不在任务段内时字段为 `null`，绝不补 0。

### 5.4 风险与评估

- **覆盖空窗**：全程任一秒无 active 任务段，持续 ≥ 60 s → warning。主任务：0–89 s，90 s。
- **链路余量**：每站 active 点中 margin < 3 dB 的连续段 → warning；< 0 → critical。主任务：太原 573–586 s（最低 2.2 dB）、成都 712–729 s（最低 1.9 dB）。
- **综合评估**（`src/domain/evaluation.ts`）：四维等权 25%：轨道与时序符合度、测控覆盖、链路余量、数据完整性；每个维度的公式假设、证据数值、权重与贡献分都在 UI 可展开。主任务 90 / A；一箭十四星 93 / A；一箭 41 星 92 / A。

> 这是对「演示弹道与合成遥测自洽性」的评分，不是任务可行性 / 安全性结论。

### 5.5 光照

`src/domain/solar.ts` 的 `sunDirectionAt` 用年积日近似太阳赤纬与日下点经度；`sunDirectionForDisplay` 在太阳高度低于 11° 时把日下点向东偏移（每步 2°，上限 40°）以让地面可读。主任务实际约 −1.2° → 显示约 11.3°（偏移 16°）；一箭十四星 / 一箭 41 星不偏移。城市夜景贴图的亮度也已调低一档。方法抽屉与 README 都写明此艺术化处理。

## 6. 架构与数据流

```text
catalog.ts + sources.ts + timeline.ts
        │  validate:data (scripts/validate-data.ts)
        ▼
buildMissionModel(mission)  ── 纯函数，按 mission.id 缓存
  integrateAscent() → trajectory[801]
  buildAccess()     → links[station][801], taskSegments[]
  buildRisks()      → risks[]
  evaluateMission() → evaluation
  buildOrbitRing(), event list, sun geometry
        │
        ▼
Zustand useSimulationStore {missionId, workspace, analysisTab, t, playing, rate,
                           cameraPreset, selectedEventId, selectedRiskId, layers, ...}
        │  ClockDriver：单一 rAF 循环，playing 时 t += dt × rate（至 790 自动暂停）
        ├─ 3D Canvas：useFrame 读取 store 的 t 更新火箭姿态 / 羽流 / 粒子 / 镜头
        ├─ HUD / PhasePanel / PlaybackBar：订阅 t
        ├─ LineChart：10 Hz 节流订阅 + 本地指针悬停 / 拖拽 seek
        └─ DirectorDriver：脚本化状态机，驱动同一个 store（不绕过模型）

DOM / CSS（字体、面板、抽屉、SVG）  +  Three.js / R3F（地球 shader、火箭、站点、Bloom、Vignette）
```

- **场景层**：`Earth.tsx`（8K 全球 / 8K 亚洲细节 / 夜 / 云 / 高光 + 相机距离驱动的细节淡入 + 太阳角度加权的大气壳 + 星空；自定义 tonemapping 接入 ACES 管线）、`Rocket.tsx`（按公开比例程序化建模的载具 + 车削喷管/整流罩 + 画布纹理与贴花 + 可分离一级 + 分层羽流 + 火花粒子）、`LaunchSiteScene.tsx`（米制发射场：程序化天空 / 地形、泛光灯、烟尘粒子）、`LaunchComplex.tsx`（GLB 基地、摆杆回收）、`RocketBeacon.tsx`（轨道图上的屏幕恒定标记）、`Stations.tsx`、`Trajectory.tsx`、`CameraRig.tsx`（Global / Pad / Inspect 三套机位与 OrbitControls）、`SceneCanvas.tsx`（Canvas、ErrorBoundary、Suspense 纹理、EffectComposer、按域切换）。
- **尺度契约**：`scales.ts` 定义 41.056 m 箭高与 T+10 s 切点；`launchFrame.ts` 把地球中心 km 坐标换算为发射场米制东/天/南坐标；`Rocket` 只做一次模型单位→米换算（41.056 / 0.028），没有 `ROCKET_SCALE`。`SceneCanvas` 的 `resolveViewDomain` 在同一 Canvas 内切换本地舞台或轨道镜头，本地 GLB 懒加载。`store` 在播放越过切点时从发射场镜头回到「自动」，点击「发射场」若不在窗口会暂停并定位到 T−6。
- **本地资产**：`public/models/lc9/launch_complex.glb` 3.3 MB / 31 个对象 / 约 46.5k 三角 / 26.3k 顶点；用 `tools/blender/build_launch_complex.py`（Blender 5.3，经官方 Blender MCP 在运行实例中执行与视口审查）生成，`.blend` 源文件保留在 `tools/blender/`。静态网格按材质合并，3 个摆杆、9 辆车独立，泛光灯与塔架灯为发光材质；本地阴影仅用于基地。
- **状态与时钟**：`ClockDriver` 是唯一时间源；分析页的曲线游标、右侧 Live Stage、中轴时间轴共享它，不存在第二套时钟。切换 mission 时重置 t = −10、暂停、清除选中。
- **渲染性能**：3D 内火箭 / 站点等逐帧变换走 `useFrame`，只有面板 / 图表订阅节流后的 t；地球为 128 段球体、8K 全球 + 8K 亚洲细节纹理；Bloom + Vignette 在 mini 3D 中关闭。Headless Edge / Intel UHD / 1920×1080 的 3 秒 rAF 复测：发射场 T−6 约 81 fps、T+6 约 89 fps、轨道图 T+30 约 101 fps；数值用于同环境前后对比，不是功耗设备的原生 60 fps 基准。本机 RTX 4060 目测流畅。
- **鲁棒性**：`GlobeErrorBoundary`、WebGL2 检测、`globe-fallback`；纹理 / 字体全部 local；任务切换不重建 Canvas（避免 R3F root 卸载竞态）；prefers-reduced-motion 关闭运镜；Tab 隐藏后 rAF 暂停，delta 被 clamp（≤ 0.1 s）避免跳变。
- **离线**：`vite.config.ts` 中 `base: './'`；`scripts/serve-dist.mjs` 零依赖静态服务器；所有 HTTP 请求同源。外部来源链接只作为 `<a target=_blank>` 展示，点击前不会加载。

## 7. 验证

- 单元（Vitest）：31 个测试，覆盖坐标 / 法向 / 视线角 / 方位推导、3-DOF 能量与事件不变量、标定容差、插值、测控任务段、链路模型、风险 finding、评估权重、档案一致性与轨道环；新增尺度契约测试（真实 41.056 m、本地米制换算、三个尺度域与 T+10 s 切点）。
- 数据校验：`scripts/validate-data.ts` 检查源、ID、引用、事件单调、公开基线存在、三条模型标定、风险与覆盖、旧占位数据清除。
- E2E（Playwright / Edge）：8 个测试，覆盖总览加载 / 同源请求 / 无 console error、任务切换器、推演时间轴 / 事件跳转 / 播放暂停、尺度感知的发射场 → 轨道图切换、五个分析视图与曲线 seek 联动、风险定位、导播脚本（先快速推进时钟，再验证链路 → 评估的自动切页）、两个抽屉。
- 构建：`npm run build` 通过（Vite 8，相对资源 base）；`dist/` 可用 `npm run offline` 本地服务。
- 视觉：1920×1080 主方案截图与 1440×900 抽检在 `test-results`（本地）与 `docs/screenshots`（提交）。

## 8. 后续可能

- 选做的「参数实验」：调整载荷质量 / 目标高度后重跑积分，看入轨余量；本轮未纳入正式 UI，以免让演示模型看起来像真实运力表。
- 给 4K 物理显示器的额外响应式与 dpr 自适应。
- 以真实公开弹道 / 型号数据替换假设参数；将 `Mission.simulation` 与模型假设替换为可审批的数据包。
- UI 可导出一段导播录屏（当前提供导播模式供录屏）。
