import { ArrowUpRight, CircleCheck } from 'lucide-react'
import { ACCESSED_AT, SOURCES, SOURCE_KIND_LABEL } from '../data/sources'
import { VEHICLE } from '../data/catalog'
import { LINK_MODEL } from '../domain/link'
import { useSimulationStore } from '../store/simulation'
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
    text: '由公开事实和演示弹道推演出来的量，例如可见性、任务段、Max-Q 时刻。',
  },
  {
    key: 'simulated',
    label: '合成推演',
    text: '时序、遥测、AGC/SNR、风险与评分都是演示模型生成的合成数据，不是任务实测。',
  },
  {
    key: 'assumed',
    label: '模型假设',
    text: '公开资料未给出、由演示模型显式设定的参数：质量分配、比冲、阻力面积等。',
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
            这是一个<strong>以公开资料为骨架</strong>的火箭飞行推演演示。任务日期、型号、载荷与轨道来自
            公开来源；飞行剖面在公开 LM-2D 时序节点的约束下由演示级 3-DOF 模型生成；遥测、链路与评估为
            合成数据。<strong>它不是真实遥测，也不是飞行级分析。</strong>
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
              演示只有一个<strong>自适应跟随视角</strong>，由相机到火箭的距离驱动。近景层以
              1 场景单位 = 1 m 建档，火箭为 41.056 m，与塔架、车辆处在同一米制尺度；
              拉远时箭体自然缩成屏幕恒定大小的位置标记，再继续拉远进入以地球半径
              6371.0088 km 为 1 个单位的真实比例地球层。滚轮可连续往返，右侧按钮一键回到
              火箭近景；不再按时间切换镜头，也没有把放大后的火箭模型叠在地球上。
            </p>
            <p>
              发射工位使用太原卫星发射中心 LC-9 的公开坐标 38.863128°N / 111.589567°E
              （第三方公开任务页，仅用于几何定位）；长度与层级来自公开型号参数。起飞后的箭底位置由演示
              3-DOF 弹道换算到本地米制坐标；相机全程跟随火箭，近景低空时保留发射场环境，
              约 30 km 以上切到浮点原点的星空箭体近景。发射场在 T+0 之前处于待发状态。
            </p>
            <h3>飞行时序</h3>
            <p>
              CGWIC 的 LM-2D 任务页给出 6 个公开飞行事件：起飞 <span className="mono">0 s</span>、一二级分离{' '}
              <span className="mono">156.659 s</span>、抛整流罩 <span className="mono">195.659 s</span>、
              二级主机关机 <span className="mono">322.590 s</span>、游机关机 <span className="mono">747.700 s</span>
              、星箭分离 <span className="mono">779.700 s</span>。该时序来自 VRSS-2 任务页，是同型号典型基线，
              <strong>不是宏图任务的实测</strong>。
            </p>
            <h3>3-DOF 质心弹道</h3>
            <p>
              RK4 积分；球形地球平方反比引力、指数大气阻力、分段推力/质量流；发射方位由场址纬度与目标倾角推导
              （太原 → 97.44° SSO 约 189.57°）。忽略 J2、风、升力、发动机瞬态、分离干扰。
            </p>
            <ul className="method-assumptions">
              {VEHICLE.assumptionNotes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
            <h3>测控与电平模型</h3>
            <p>
              WGS84 球面近似站址到飞行器的方位/俯仰/斜距；仰角高于站址门限（示意站 7°）且处于可见弧段内才计为
              任务段。预测 SNR 采用透明的简化链路模型：
            </p>
            <pre className="method-formula">{`SNR_pred = ${LINK_MODEL.referenceSnrDb} dB − 20·log10(max(R, ${LINK_MODEL.minimumRangeKm}) / ${LINK_MODEL.referenceRangeKm})
           − max(0, (${LINK_MODEL.lowElevationStartDeg}° − El) / ${LINK_MODEL.lowElevationStartDeg}°) × ${LINK_MODEL.lowElevationPenaltyDb} dB
margin   = SNR_pred − ${LINK_MODEL.requiredSnrDb} dB      告警 < ${LINK_MODEL.warningMarginDb} dB   严重 < ${LINK_MODEL.criticalMarginDb} dB`}</pre>
            <p>
              站址为公开城市坐标的示意布站，设备名虚构。测控覆盖、AGC/SNR、风险发现与综合评分均由演示模型生成。
              主任务演示取 530 km / 97.44° 为目标初值，落在 eoPortal 公开的约 520–540 km、97.44°–97.5° 范围内。
            </p>
            <p>
              日光可读性：按低精度太阳几何估算，宏图一号发射时太原站太阳高度约 −1.2°。为了让地面与晨昏线在屏幕上可读，
              可视化把日下点东移 16°，使太原站约 11°；这只是艺术化照明，不是天文星历。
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
              <span>地球纹理</span> NASA GIBS Blue Marble Shaded Relief &amp; Bathymetry（公有领域）：8K 全球底图 + 8K 亚洲细节图；
              Solar System Scope 8K 夜景与云层（CC BY 4.0）；高光贴图来自 NASA / three.js 示例仓库（公有领域）。
            </li>
            <li>
              <span>字体</span> Noto Sans SC / Noto Serif SC（SIL OFL）· IBM Plex Mono（SIL OFL），全部本地打包。
            </li>
            <li>
              <span>图标</span> Lucide（ISC）。
            </li>
            <li>
              <span>三维与图表</span> Three.js / React Three Fiber 渲染；所有图表为自制 SVG，无第三方网络请求。
            </li>
            <li>
              <span>发射场与车辆</span> 依据公开的太原 LC-9 发射照片特征，用 Blender 自建的<strong>示意性</strong>基地、
              车辆与程序化地形；仅用于视觉叙事，不是测绘成果，也不是倾斜摄影或 3D Gaussian Splatting
              重建。摆杆回收、烟尘与探照灯为艺术化动效，不代表实际任务时序。
            </li>
          </ul>
        </section>

        <p className="sources-footnote">
          SandBox v2 · 个人作品集重制。原 Qt/OSGEarth 原型保留在 git 标签 <span className="mono">v1-qt-prototype</span>。
        </p>
      </div>
    </DrawerShell>
  )
}
