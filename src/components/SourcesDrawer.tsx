import { ArrowUpRight, CircleCheck } from 'lucide-react'
import { ACCESSED_AT, SOURCES, SOURCE_KIND_LABEL } from '../data/sources'
import { VEHICLE } from '../data/catalog'
import { LINK_MODEL } from '../domain/link'
import { useSimulationStore } from '../store/simulation'
import { APP_NAME, APP_VERSION, APP_VERSION_LABEL } from '../appMeta'
import { DrawerShell } from './DrawerShell'
import './SourcesDrawer.css'

const ORIGIN_LEGEND = [
  {
    key: 'public',
    label: '公开事实',
    text: '来自官方发布、权威媒体或公开数据库的任务日期、型号、载荷与轨道。逐条附来源。',
  },
  {
    key: 'derived',
    label: '模型推导',
    text: '由任务输入与弹道模型推演得到的量，例如可见性、任务段、Max-Q 时刻。',
  },
  {
    key: 'simulated',
    label: '模型计算',
    text: '时序、遥测、AGC/SNR、风险与评分由模型按确定性规则计算。',
  },
  {
    key: 'assumed',
    label: '模型假设',
    text: '由模型显式设定的参数：质量分配、比冲、阻力面积等。',
  },
]

export function SourcesDrawer() {
  const setShowSources = useSimulationStore((s) => s.setShowSources)
  return (
    <DrawerShell
      eyebrow="PROVENANCE · METHOD · ASSETS"
      title="数据来源与方法"
      onClose={() => setShowSources(false)}
      wide
    >
      <div className="sources">
        <section className="sources-callout">
          <div className="sources-callout-title">
            <CircleCheck size={16} /> 先说清楚：这是什么数据
          </div>
          <p>
            这是 {APP_VERSION} 开发预览中以<strong>公开资料为骨架</strong>的 WGS84 数字孪生推演。任务日期、型号、载荷与轨道来自
            公开来源；飞行剖面在公开 LM-2D 时序节点的约束下由 WGS84 椭球上的 3-DOF 模型计算；DEM、影像、站址与
            场址坐标为公开近似数据；遥测、链路与评估由模型按确定性规则计算。模型假设与适用范围见下方说明。
          </p>
        </section>

        <section>
          <div className="sources-section-head">
            <span className="eyebrow">DATA LAYERS</span>
            <span className="sources-rule" />
          </div>
          <div className="origin-grid">
            {ORIGIN_LEGEND.map((item) => (
              <div key={item.key} className={`origin-card origin-card--${item.key}`}>
                <span className="origin-name">{item.label}</span>
                <span className="origin-key mono">{item.key}</span>
                <p>{item.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section>
          <div className="sources-section-head">
            <span className="eyebrow">SOURCES · {SOURCES.length}</span>
            <span className="sources-rule" />
            <span className="sources-accessed mono">accessed {ACCESSED_AT}</span>
          </div>
          <ol className="source-list">
            {SOURCES.map((source, index) => (
              <li key={source.id} className="source-item">
                <div className="source-item-head">
                  <span className="source-index mono">{String(index + 1).padStart(2, '0')}</span>
                  <span className="tag">{SOURCE_KIND_LABEL[source.kind]}</span>
                  <span className="source-publisher">
                    {source.publisher}
                    {source.date ? ` · ${source.date}` : ''}
                  </span>
                </div>
                <a className="source-title" href={source.url} target="_blank" rel="noreferrer">
                  {source.title} <ArrowUpRight size={13} />
                </a>
                {source.note && <p className="source-note">{source.note}</p>}
              </li>
            ))}
          </ol>
        </section>

        <section>
          <div className="sources-section-head">
            <span className="eyebrow">THE MODEL · 已知与假设</span>
            <span className="sources-rule" />
          </div>
          <div className="method-block">
            <h3>尺度与镜头</h3>
            <p>
              渲染层是自托管的 CesiumJS：椭球为 WGS84，坐标为 ECEF 米，椭球高以米计。系统只有一个由
              <strong>相机到火箭的距离</strong>驱动的自适应跟随视角：近景是真实 41.056 m 长二丁的米制圆筒装配，
              与 Blender 导出的 LC-9 1:1 模型共处同一椭球坐标；拉远时同一套几何连续缩成屏幕标记并进入全球视图。
              滚轮可连续往返，右侧按钮一键回到火箭近景，镜头全程跟随火箭。
            </p>
            <p>
              太原 LC-9 的坐标为 38.863128°N / 111.589567°E（SpaceLive 公开工位资料，仅用于几何定位），
              椭球高 1461 m 取自离线 DEM 采样。酒泉、西昌、文昌及 7 个测控站也以 WGS84 经纬高入册，可点击拾取。
              这些是公开近似场址，不是实测控制点；DEM 是约 0.001°–0.25° 的多级公开高度栅格，高度尚未做
              似大地水准面改正到 WGS84 椭球高。起飞后的箭底 ECEF 位置直接来自弹道采样，地形、站点与轨迹共享
              同一个 WGS84 椭球。
            </p>
            <h3>地理底座</h3>
            <p>
              地球是 WGS84 旋转椭球（a = 6378.137 km，1/f = 298.257223563），纬度是大地纬度，局部东北天由
              椭球法线构造；地面距离采用 WGS84 测地线（Vincenty）。站点、轨迹与相机全部以 ECEF 为唯一世界坐标。
              地形使用离线 Heightmap 高度栅格实时采样；影像为自托管 NASA GIBS Blue Marble 与亚洲细节 XYZ
              瓦片；夜间灯光仅在真实夜半球显示。总览使用任务时刻太阳照明的 Cesium 场景；回放近景为可读性使用
              跟随相机的头灯，不改变任何数据。
            </p>
            <h3>飞行时序</h3>
            <p>
              CGWIC 的 LM-2D 任务页给出 6 个公开飞行事件：起飞 <span className="mono">0 s</span>、一二级分离{' '}
              <span className="mono">156.659 s</span>、抛整流罩 <span className="mono">195.659 s</span>、
              二级主机关机 <span className="mono">322.590 s</span>、游机关机 <span className="mono">747.700 s</span>
              、星箭分离 <span className="mono">779.700 s</span>。该时序来自 VRSS-2 任务页，是同型号公开典型基线。
            </p>
            <h3>3-DOF 质心弹道</h3>
            <p>
              RK4（0.05 s）积分；在 WGS84 椭球上使用地固旋转参考系，计入中心引力与 J2 带谐项、离心力、
              科里奥利项，指数大气阻力按 ECEF 相对速度计算，分段推力/质量流；发射方位由椭球当地东北天与目标
              倾角数值求解（太原 → 97.44° SSO 约 189.55°）。椭球高为相对 WGS84 椭球的高度，地面射程为椭球
              测地线。仍忽略风、升力、高阶重力场、发动机瞬态、闭环制导与分离干扰；模型假设与标定参数见
              flight.ts，不能替代独立验证的弹道模型。
            </p>
            <ul className="method-assumptions">
              {VEHICLE.assumptionNotes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
            <h3>测控与电平模型</h3>
            <p>
              WGS84 椭球上的站址与飞行器 ECEF 位置，使用站址大地法线构造的东北天计算真实方位/俯仰/斜距；
              仰角高于站址门限（测控站 7°）且处于可见弧段内才计为任务段。预测 SNR 采用透明的简化链路模型：
            </p>
            <pre className="method-formula">{`SNR_pred = ${LINK_MODEL.referenceSnrDb} dB − 20·log10(max(R, ${LINK_MODEL.minimumRangeKm}) / ${LINK_MODEL.referenceRangeKm})
           − max(0, (${LINK_MODEL.lowElevationStartDeg}° − El) / ${LINK_MODEL.lowElevationStartDeg}°) × ${LINK_MODEL.lowElevationPenaltyDb} dB
margin   = SNR_pred − ${LINK_MODEL.requiredSnrDb} dB      告警 < ${LINK_MODEL.warningMarginDb} dB   严重 < ${LINK_MODEL.criticalMarginDb} dB`}</pre>
            <p>
              站址与设备配置来自任务数据；测控覆盖、AGC/SNR、风险发现与综合评分由模型计算。
              主任务取 530 km / 97.44° 为目标初值，落在 eoPortal 公开的约 520–540 km、97.44°–97.5° 范围内。
            </p>
            <p>
              光照：按任务 UTC 时刻计算太阳几何，遥九十任务发射时太原太阳高度约 −1.2°（日落后暮光）。总览的
              晨昏线、夜半球灯光与真实太阳几何一致；回放近景的头灯只是相机补光。
            </p>
          </div>
        </section>

        <section>
          <div className="sources-section-head">
            <span className="eyebrow">ASSETS · 许可与出处</span>
            <span className="sources-rule" />
          </div>
          <ul className="assets-list">
            <li>
              <span>地球影像</span> NASA GIBS Blue Marble Shaded Relief &amp; Bathymetry（公有领域）：8K 全球底图与亚洲细节图，
              重投影为 1308 张同源 XYZ 瓦片；Solar System Scope 8K 夜景（CC BY 4.0）仅用于真实夜半球。
            </li>
            <li>
              <span>真实地形</span> AWS Open Data Terrain Tiles（Mapzen/Terrarium，公开 DEM）：世界 0.25°、东亚 0.05°、
              四个发射场 0.001° 的多级高度栅格，离线采样为 Cesium Heightmap 地形；为近似正常高，非测绘成果。
            </li>
            <li>
              <span>字体</span> Noto Sans SC / Noto Serif SC（SIL OFL）· IBM Plex Mono（SIL OFL），全部本地打包。
            </li>
            <li>
              <span>图标</span> Lucide（ISC）。
            </li>
            <li>
              <span>三维与图表</span> CesiumJS 1.148.1（Apache-2.0）自托管渲染，WGS84 椭球；其余分析图表为自制 SVG。
              运行时资源、DEM、影像、模型与 API 全部同源，不访问 Cesium ion、CDN 或外部网络。
            </li>
            <li>
              <span>发射场与车辆</span> LC-9 基地为 Blender 自建的<strong>可视化</strong> GLB（3.29 MB，1:1 米制），
              经 ENU 矩阵锚定到 WGS84 椭球；箭体近景为真实尺寸的程序化 Cesium 圆筒装配。基地模型仅用于视觉叙事，
              不是测绘成果，也不是倾斜摄影重建；尚不能替代后期接入的 3D Tiles / 倾斜摄影数据。
            </li>
          </ul>
        </section>

        <p className="sources-footnote">
          {APP_NAME} {APP_VERSION_LABEL} · 模型假设与数据来源见上。
        </p>
      </div>
    </DrawerShell>
  )
}
