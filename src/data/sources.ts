import type { Source } from '../domain/types'

export const ACCESSED_AT = '2026-12-25'

export const SOURCES: Source[] = [
  {
    id: 'sasac-hongtu',
    title: '一箭四星！长二丁火箭发射圆满成功',
    publisher: '国务院国资委 / 中国航天科技集团',
    url: 'http://219.143.227.187/n2588025/n2588124/c27579125/content.html',
    date: '2023-04-03',
    kind: 'official',
    note: '宏图一号 01 组 4 颗 SAR 卫星、2023-03-30 18:50、太原与长二丁的公开报道。',
  },
  {
    id: 'eoportal-piesat',
    title: 'PIESAT (Hongtu) — mission overview',
    publisher: 'eoPortal (ESA)',
    url: 'https://www.eoportal.org/satellite-missions/piesat',
    date: '2026-10-27',
    kind: 'reference',
    note: '列出 2023-03-30、长二丁遥 90、太原、太阳同步轨道约 520–540 km、97.44° 倾角。',
  },
  {
    id: 'cgwic-lm2d',
    title: '长征二号丁运载火箭 — 火箭飞行时序（VRSS-2 任务页）',
    publisher: '中国长城工业集团 CGWIC',
    url: 'https://cn.cgwic.com/vrss/vehicle.html',
    date: '2017',
    kind: 'official',
    note: '长二丁两级、四氧化二氮/偏二甲肼、700 km SSO 1.2 t；同页给出 6 个飞行事件时刻。该时序属于 VRSS-2 任务，用作同型号典型基线。',
  },
  {
    id: 'cgwic-record',
    title: '长征火箭发射记录',
    publisher: '中国长城工业集团 CGWIC',
    url: 'https://cn.cgwic.com/Launchservice/LaunchRecord.html',
    kind: 'official',
    note: '历次长征火箭发射日期、型号与发射地点。',
  },
  {
    id: 'xinhua-yijian41',
    title: '长二丁“一箭41星”发射成功',
    publisher: '新华网',
    url: 'http://www.xinhuanet.com/tech/20230616/09297d9d92ab4f0eb7edd87dbef495a1/c.html',
    date: '2023-06-16',
    kind: 'media',
    note: '2023-06-15 13:30、长征二号丁遥八十八、太原、吉林一号高分06A星等 41 颗卫星。',
  },
  {
    id: 'sast-yijian41',
    title: '中国新纪录！长二丁一箭41星发射圆满成功',
    publisher: '上海航天技术研究院',
    url: 'http://www.sast.cn/n1323881/n1323961/c3831545/content.html',
    date: '2023-06-15',
    kind: 'official',
    note: '确认发射时间、遥八十八、任务结果与 700 km SSO 1.3 t 能力。',
  },
  {
    id: 'xinhua-yijian14',
    title: '长征二号丁运载火箭成功送“一箭十四星”升空，都有哪些看点？',
    publisher: '新华社',
    url: 'http://www.news.cn/2023-01/15/c_1129286888.htm',
    date: '2023-01-15',
    kind: 'media',
    note: '2023-01-15 11:14、太原、14 星与公开载荷名称。',
  },
  {
    id: 'sast-yijian14',
    title: '长征二号丁运载火箭“拼车”一箭14星发射成功',
    publisher: '上海航天技术研究院',
    url: 'http://www.sast.spacechina.com/n1323881/n1323961/c3721534/content.html',
    date: '2023-01-17',
    kind: 'official',
    note: '任务结果与 700 km SSO 1.3 t 能力。',
  },
  {
    id: 'huanqiu-yijian14',
    title: '一箭14星发射成功',
    publisher: '环球时报-环球网',
    url: 'https://www.163.com/dy/article/HR4FTQNF0514R9OJ.html',
    date: '2023-01-15',
    kind: 'media',
    note: '长征二号丁遥七十一运载火箭、2023-01-15 11:14、太原、14 颗卫星。',
  },
  {
    id: 'ucs-satdb',
    title: 'UCS Satellite Database (2023-05-01 text release)',
    publisher: 'Union of Concerned Scientists',
    url: 'https://www.ucs.org/sites/default/files/2024-01/UCS-Satellite-Database%205-1-2023%20%28text%29.txt',
    date: '2023-05-01',
    kind: 'dataset',
    note: '用于参考载荷吉林一号高分03D34 的公开轨道（约 491–496 km / 97.4°）。',
  },
  {
    id: 'wiki-cz2d',
    title: '长征二号丁运载火箭 — 技术参数',
    publisher: '维基百科',
    url: 'https://zh.wikipedia.org/wiki/%E9%95%BF%E5%BE%81%E4%BA%8C%E5%8F%B7%E4%B8%81%E8%BF%90%E8%BD%BD%E7%81%AB%E7%AE%AD',
    kind: 'reference',
    note: '第三方汇总：全长 41.056 m、直径 3.35 m、起飞质量 249,600 kg、起飞推力 2,961.6 kN 等，仅作量级参考，不作为官方数据。',
  },
  {
    id: 'huijiwiki-cz2d',
    title: '长征二号丁 — 典型飞行时序',
    publisher: '卫星百科（爱好者资料）',
    url: 'https://sat.huijiwiki.com/wiki/CZ-2D',
    kind: 'reference',
    note: '第三方整理的典型飞行时序，仅作为程序转弯等派生事件的参考。',
  },
  {
    id: 'sss-textures',
    title: 'Earth textures — 8K night map',
    publisher: 'Solar System Scope',
    url: 'https://www.solarsystemscope.com/textures/',
    kind: 'reference',
    note: 'CC BY 4.0。8K 夜景图重投影为本地夜景瓦片，仅在真实夜半球显示；项目内已本地打包。',
  },
  {
    id: 'nasa-gibs-blue-marble',
    title: 'Blue Marble — Shaded Relief and Bathymetry (WMS, EPSG:4326)',
    publisher: 'NASA EOSDIS GIBS',
    url: 'https://gibs.earthdata.nasa.gov/',
    kind: 'dataset',
    note: '公有领域。由 GIBS WMS 导出全球 8192×4096 底图与亚洲细节 8192×7168（0–56°N / 78–142°E）两幅影像，本地打包，用于远景与近景细节。',
  },
  {
    id: 'spacelive-lc9',
    title: '太原卫星发射中心 · LC-9 工位资料',
    publisher: 'SpaceLive',
    url: 'https://spacelive.cn/launch/64f098a3-73c2-40ab-b80b-372275149980?timezone=Asia%2fShanghai',
    kind: 'reference',
    note: '第三方发射任务页：LC-9 工位经纬度为 38.863128°N / 111.589567°E。工位坐标用于三维场景的几何定位，不是官方测绘数据。',
  },
  {
    id: 'flightatlas-yijian14',
    title: '6 x Jilin-1, Qilu-2/3 & others — Long March 2D launch',
    publisher: 'Flight Atlas',
    url: 'https://www.flightatlas.org/launches/2145-6-x-jilin-1-qilu-2-3-and-others',
    date: '2023-01-15',
    kind: 'reference',
    note: '公开任务记录将 2023-01-15 长二丁任务列在太原卫星发射中心 Launch Complex 9；同型号 2023 年另两发亦见公开发射页的 LC-9 记录。',
  },
  {
    id: 'public-launch-sites',
    title: '中国航天发射场公开地理位置资料',
    publisher: '公开航天与地理资料汇编',
    url: 'https://en.wikipedia.org/wiki/Chinese_space_program',
    kind: 'reference',
    note: '酒泉、西昌、文昌等场址的公开近似坐标（WGS84 经纬度）与量级高程；仅作场址级地理定位，不是工位控制点或测绘成果，椭球高待实测校正。',
  },
  {
    id: 'public-ttc-network',
    title: '中国深空测控网与地面站公开站址资料',
    publisher: '公开航天与地理资料汇编',
    url: 'https://en.wikipedia.org/wiki/Chinese_Deep_Space_Network',
    kind: 'reference',
    note: '太原、成都、三亚、喀什、佳木斯、青岛、昆明站的公开近似站址坐标与量级高程；WGS84 椭球上的近似值，不是站区控制点。设备名与任务段为任务配置。',
  },
  {
    id: 'aws-terrain-tiles',
    title: 'Terrain Tiles — AWS Open Data (Terrarium PNG)',
    publisher: 'Mapzen / Tilezen · AWS Open Data',
    url: 'https://registry.opendata.aws/terrain-tiles/',
    kind: 'dataset',
    note: '公开 DEM 地形瓦片。离线构建时采样为世界 0.25°、东亚 0.05°、四个发射场 0.001° 高度栅格；为近似正常高，未做似大地水准面改正。',
  },
]

export const sourceById = new Map(SOURCES.map((source) => [source.id, source]))

export function getSource(id: string): Source {
  const source = sourceById.get(id)
  if (!source) throw new Error(`Unknown source: ${id}`)
  return source
}

export const SOURCE_KIND_LABEL: Record<Source['kind'], string> = {
  official: '官方公开',
  media: '权威媒体',
  reference: '第三方参考',
  dataset: '公开数据集',
}
