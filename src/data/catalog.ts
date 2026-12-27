import type { PitchNode } from '../domain/flight'
import { DEFAULT_PITCH_SCHEDULE } from '../domain/flight'
import type {
  ChannelMeta,
  GroundStation,
  LaunchSite,
  Mission,
  VehicleSpec,
} from '../domain/types'

const PITCH_495: PitchNode[] = [
  { t: 0, deg: 90 },
  { t: 10, deg: 89 },
  { t: 30, deg: 100.5 },
  { t: 60, deg: 91 },
  { t: 100, deg: 70.5 },
  { t: 140, deg: 40 },
  { t: 156.659, deg: 30 },
  { t: 200, deg: 20 },
  { t: 250, deg: 20 },
  { t: 300, deg: 20 },
  { t: 322.59, deg: 16 },
  { t: 430, deg: 0 },
  { t: 600, deg: 0 },
  { t: 747.7, deg: 0 },
  { t: 790, deg: 0 },
]

const PITCH_500: PitchNode[] = [
  { t: 0, deg: 90 },
  { t: 10, deg: 89 },
  { t: 30, deg: 98.5 },
  { t: 60, deg: 91 },
  { t: 100, deg: 71.5 },
  { t: 140, deg: 40 },
  { t: 156.659, deg: 30 },
  { t: 200, deg: 20 },
  { t: 250, deg: 20 },
  { t: 300, deg: 20 },
  { t: 322.59, deg: 16 },
  { t: 430, deg: 0 },
  { t: 600, deg: 0 },
  { t: 747.7, deg: 0 },
  { t: 790, deg: 0 },
]

export const VEHICLE: VehicleSpec = {
  id: 'cz-2d',
  name: '长征二号丁',
  code: 'LM-2D / CZ-2D',
  family: '长征系列',
  manufacturer: '上海航天技术研究院（SAST）',
  stages: 2,
  propellant: '四氧化二氮 / 偏二甲肼',
  heightM: 41.056,
  diameterM: 3.35,
  liftoffMassKg: 249600,
  liftoffThrustKN: 2961.6,
  sso700Kg: 1300,
  sso700AltKm: 700,
  facts: [
    { label: '构型', value: '两级常温液体运载火箭', sourceId: 'cgwic-lm2d' },
    { label: '推进剂', value: '四氧化二氮 / 偏二甲肼', sourceId: 'cgwic-lm2d' },
    {
      label: '700 km SSO 运力',
      value: '约 1.3 t（2023 年官方稿）',
      sourceId: 'sast-yijian41',
      note: 'CGWIC 2017 年任务页记 1.2 t；此处优先采用 2023 年官方稿的 1.3 t。',
    },
    {
      label: '全长 / 直径',
      value: '41.056 m / 3.35 m',
      sourceId: 'wiki-cz2d',
      note: '第三方汇总，仅作量级参考。',
    },
    {
      label: '起飞质量 / 起飞推力',
      value: '约 249.6 t / 2,961.6 kN',
      sourceId: 'wiki-cz2d',
      note: '第三方汇总，仅作量级参考。',
    },
  ],
  sourceIds: ['cgwic-lm2d', 'sast-yijian41', 'wiki-cz2d', 'huijiwiki-cz2d'],
  assumptionNotes: [
    '公开资料只有少量事件时刻与型号级参数，不足以反演完整弹道。这里的弹道是 3 自由度质心模型，用于任务推演。',
    '质量分配、比冲、阻力面积、俯仰程序、游机参数等未公开，集中在 flight.ts 中假设并标定到公开节点与目标轨道。',
    '模型采用 WGS84 椭球、地固旋转参考系（含离心力与科里奥利项）与 J2 带谐项；仍忽略风、升力、高阶重力场、发动机瞬态、闭环制导与分离干扰。',
  ],
}

/**
 * WGS84 launch-site registry. Positions are public, approximate geodetic
 * coordinates for the named sites. They are good enough to anchor a
 * geospatial twin, but they are NOT survey control points. Height is metres
 * above the WGS84 ellipsoid and is an approximate ellipsoidal height until a
 * geoid model / site survey replaces it. Models can be attached per site.
 */
export const LAUNCH_SITES: LaunchSite[] = [
  {
    kind: 'launch-site',
    id: 'taiyuan-lc',
    code: 'TSLC',
    name: '太原卫星发射中心 LC-9',
    shortName: '太原',
    latDeg: 38.863128,
    lonDeg: 111.589567,
    heightM: 1461,
    note: 'LC-9 工位公开坐标（SpaceLive）；椭球高 1461 m 取自离线 DEM 采样，属近似值。',
    sourceId: 'spacelive-lc9',
    modelUrl: 'models/lc9/launch_complex.glb',
  },
  {
    kind: 'launch-site',
    id: 'jiuquan',
    code: 'JSLC',
    name: '酒泉卫星发射中心',
    shortName: '酒泉',
    latDeg: 40.9606,
    lonDeg: 100.2986,
    heightM: 1075,
    note: '公开近似场址（东风着陆场以西发射区）；椭球高与工位级坐标待实测校正。',
    sourceId: 'public-launch-sites',
  },
  {
    kind: 'launch-site',
    id: 'xichang',
    code: 'XSLC',
    name: '西昌卫星发射中心',
    shortName: '西昌',
    latDeg: 28.246,
    lonDeg: 102.027,
    heightM: 1863,
    note: '公开近似场址（四川省冕宁县）；椭球高与工位级坐标待实测校正。',
    sourceId: 'public-launch-sites',
  },
  {
    kind: 'launch-site',
    id: 'wenchang',
    code: 'WSLC',
    name: '文昌航天发射场',
    shortName: '文昌',
    latDeg: 19.614,
    lonDeg: 110.951,
    heightM: 10,
    note: '公开近似场址（海南省文昌市龙楼镇）；椭球高与工位级坐标待实测校正。',
    sourceId: 'public-launch-sites',
  },
]

export function getLaunchSite(siteId: string): LaunchSite {
  const site = LAUNCH_SITES.find((item) => item.id === siteId)
  if (!site) throw new Error(`Unknown launch site: ${siteId}`)
  return site
}

export const MISSIONS: Mission[] = [
  {
    id: 'cz2d-y90',
    name: '长征二号丁 遥九十',
    shortName: '长征二号丁',
    code: 'CZ2D-Y90',
    designation: '遥九十',
    tagline: '一箭四星 · InSAR 星座首发',
    summary:
      '2023 年 3 月 30 日 18 时 50 分，长征二号丁遥九十运载火箭在太原卫星发射中心点火升空，将宏图一号 01 组 4 颗 SAR 卫星送入太阳同步轨道。',
    liftoffUtc: '2023-03-30T10:50:00.000Z',
    liftoffLocal: '2023.03.30 18:50',
    vehicleId: 'cz-2d',
    siteId: 'taiyuan-lc',
    payloadCount: 4,
    payloadSummary: '宏图一号 01 组 · 4 颗 SAR 卫星',
    payloadHighlights: ['中原一号', '鹤壁一号', '鹤壁二号', '鹤壁三号'],
    facts: [
      { label: '发射时间', value: '2023-03-30 18:50（北京时间）', sourceId: 'sasac-hongtu' },
      { label: '发射场', value: '太原卫星发射中心', sourceId: 'sasac-hongtu' },
      { label: '运载火箭', value: '长征二号丁遥九十', sourceId: 'eoportal-piesat' },
      {
        label: '载荷',
        value: '宏图一号 01 组 · 4 颗 SAR 卫星',
        sourceId: 'sasac-hongtu',
      },
      {
        label: '目标轨道',
        value: '太阳同步轨道 · 约 520–540 km · 倾角约 97.44°–97.5°',
        sourceId: 'eoportal-piesat',
      },
    ],
    publicOrbit: {
      typeLabel: '太阳同步轨道',
      altitudeLabel: '约 520–540 km',
      inclinationLabel: '约 97.44°–97.5°',
      sourceId: 'eoportal-piesat',
      note: '推演初值取 530 km / 97.44°，落在公开报道区间内。',
    },
    simulation: {
      altitudeKm: 530,
      inclinationDeg: 97.44,
      pitchSchedule: DEFAULT_PITCH_SCHEDULE,
      sourceRef: 'eoportal-piesat',
      note: '目标轨道取自公开范围的中值。',
    },
    sourceIds: ['sasac-hongtu', 'eoportal-piesat', 'cgwic-lm2d', 'wiki-cz2d'],
    seed: 20230330,
    primary: true,
  },
  {
    id: 'cz2d-y71',
    name: '长征二号丁 遥七十一',
    shortName: '长征二号丁',
    code: 'CZ2D-Y71',
    designation: '遥七十一',
    tagline: '一箭十四星 · 商业拼车发射',
    summary:
      '2023 年 1 月 15 日 11 时 14 分，长征二号丁遥七十一运载火箭在太原卫星发射中心点火升空，以商业“拼车”方式将齐鲁二号 / 三号等 14 颗卫星送入预定轨道。',
    liftoffUtc: '2023-01-15T03:14:00.000Z',
    liftoffLocal: '2023.01.15 11:14',
    vehicleId: 'cz-2d',
    siteId: 'taiyuan-lc',
    payloadCount: 14,
    payloadSummary: '齐鲁二号 / 三号等 14 颗卫星',
    payloadHighlights: ['齐鲁二号', '齐鲁三号', '珞珈三号 01 星', '吉林一号高分 03D34 星 等 14 星'],
    facts: [
      { label: '发射时间', value: '2023-01-15 11:14（北京时间）', sourceId: 'xinhua-yijian14' },
      { label: '发射场', value: '太原卫星发射中心', sourceId: 'xinhua-yijian14' },
      { label: '运载火箭', value: '长征二号丁遥七十一', sourceId: 'huanqiu-yijian14' },
      {
        label: '载荷',
        value: '齐鲁二号/三号、珞珈三号 01 星、吉林一号高分 03D34 星 等 14 颗',
        sourceId: 'xinhua-yijian14',
      },
      {
        label: '目标轨道',
        value: '公开稿仅记“预定轨道”；参考载荷约 491–496 km / 97.4°',
        sourceId: 'ucs-satdb',
      },
    ],
    publicOrbit: {
      typeLabel: '太阳同步轨道（参考载荷）',
      altitudeLabel: '约 491–496 km',
      inclinationLabel: '约 97.4°',
      sourceId: 'ucs-satdb',
      note: 'UCS 数据库中吉林一号高分 03D34 的轨道，不代表 14 颗卫星的全部轨道。',
    },
    simulation: {
      altitudeKm: 495,
      inclinationDeg: 97.44,
      pitchSchedule: PITCH_495,
      sourceRef: 'ucs-satdb',
      note: '以参考载荷轨道为模型目标；不代表整组任务的实际入轨参数。',
    },
    sourceIds: ['xinhua-yijian14', 'sast-yijian14', 'ucs-satdb', 'huanqiu-yijian14', 'cgwic-lm2d'],
    seed: 20230115,
  },
  {
    id: 'cz2d-y88',
    name: '长征二号丁 遥八十八',
    shortName: '长征二号丁',
    code: 'CZ2D-Y88',
    designation: '遥八十八',
    tagline: '一箭 41 星 · 长二丁新纪录',
    summary:
      '2023 年 6 月 15 日 13 时 30 分，长征二号丁遥八十八运载火箭在太原卫星发射中心点火升空，将吉林一号高分 06A 星等 41 颗卫星送入预定轨道，刷新中国一箭多星纪录。',
    liftoffUtc: '2023-06-15T05:30:00.000Z',
    liftoffLocal: '2023.06.15 13:30',
    vehicleId: 'cz-2d',
    siteId: 'taiyuan-lc',
    payloadCount: 41,
    payloadSummary: '吉林一号高分 06A 星等 41 颗卫星',
    payloadHighlights: ['吉林一号高分 06A 星 等 41 颗卫星'],
    facts: [
      { label: '发射时间', value: '2023-06-15 13:30（北京时间）', sourceId: 'xinhua-yijian41' },
      { label: '发射场', value: '太原卫星发射中心', sourceId: 'sast-yijian41' },
      { label: '运载火箭', value: '长征二号丁遥八十八', sourceId: 'sast-yijian41' },
      {
        label: '载荷',
        value: '吉林一号高分 06A 星等 41 颗卫星',
        sourceId: 'xinhua-yijian41',
      },
      {
        label: '目标轨道',
        value: '公开稿未给出轨道高度；型号 700 km SSO 运力 1.3 t',
        sourceId: 'sast-yijian41',
      },
    ],
    publicOrbit: {
      typeLabel: '太阳同步轨道',
      altitudeLabel: '未公开',
      inclinationLabel: '未公开',
      sourceId: 'sast-yijian41',
      note: '公开稿未载明该次任务轨道根数；推演按长二丁典型太阳同步圆轨道 500 km 设定。',
    },
    simulation: {
      altitudeKm: 500,
      inclinationDeg: 97.44,
      pitchSchedule: PITCH_500,
      note: '目标高度为本模型的设定，不是公开任务参数。',
    },
    sourceIds: ['xinhua-yijian41', 'sast-yijian41', 'cgwic-lm2d'],
    seed: 20230615,
  },
]

export const PRIMARY_MISSION = MISSIONS[0]

export function getMission(id: string): Mission {
  return MISSIONS.find((mission) => mission.id === id) ?? PRIMARY_MISSION
}

/**
 * Ground-segment site registry, WGS84 geodetic coordinates. Positions are
 * publicly referenced approximate station sites (city or known observatory
 * coordinates), not survey control points. Equipment names are illustrative
 * mission configuration. Use `stationIds` on a Mission to select a subset.
 */
export const STATIONS: GroundStation[] = [
  {
    kind: 'ttc-station',
    id: 'taiyuan',
    name: '太原站',
    shortName: '太原',
    code: 'TY',
    latDeg: 37.94036,
    lonDeg: 112.48699,
    heightM: 800,
    maskDeg: 7,
    equipmentId: 'TY-01',
    equipmentName: 'TY-01 测控信道',
    note: '公开城市坐标近似站址 · 设备为任务配置',
    sourceId: 'public-ttc-network',
  },
  {
    kind: 'ttc-station',
    id: 'chengdu',
    name: '成都站',
    shortName: '成都',
    code: 'CD',
    latDeg: 30.65984,
    lonDeg: 104.10194,
    heightM: 500,
    maskDeg: 7,
    equipmentId: 'CD-01',
    equipmentName: 'CD-01 测控信道',
    note: '公开城市坐标近似站址 · 设备为任务配置',
    sourceId: 'public-ttc-network',
  },
  {
    kind: 'ttc-station',
    id: 'sanya',
    name: '三亚站',
    shortName: '三亚',
    code: 'SY',
    latDeg: 18.2528,
    lonDeg: 109.5119,
    heightM: 200,
    maskDeg: 7,
    equipmentId: 'SY-01',
    equipmentName: 'SY-01 测控信道',
    note: '公开城市坐标近似站址 · 设备为任务配置',
    sourceId: 'public-ttc-network',
  },
  {
    kind: 'ttc-station',
    id: 'kashgar',
    name: '喀什站',
    shortName: '喀什',
    code: 'KS',
    latDeg: 39.5033,
    lonDeg: 75.9266,
    heightM: 1280,
    maskDeg: 7,
    equipmentId: 'KS-01',
    equipmentName: 'KS-01 测控信道',
    note: '公开资料近似站址（喀什）· 设备为任务配置',
    sourceId: 'public-ttc-network',
  },
  {
    kind: 'ttc-station',
    id: 'jiamusi',
    name: '佳木斯站',
    shortName: '佳木斯',
    code: 'JM',
    latDeg: 46.4936,
    lonDeg: 130.77,
    heightM: 350,
    maskDeg: 7,
    equipmentId: 'JM-01',
    equipmentName: 'JM-01 测控信道',
    note: '公开资料近似站址（佳木斯）· 设备为任务配置',
    sourceId: 'public-ttc-network',
  },
  {
    kind: 'ttc-station',
    id: 'qingdao',
    name: '青岛站',
    shortName: '青岛',
    code: 'QD',
    latDeg: 36.07,
    lonDeg: 120.33,
    heightM: 80,
    maskDeg: 7,
    equipmentId: 'QD-01',
    equipmentName: 'QD-01 测控信道',
    note: '公开城市坐标近似站址 · 设备为任务配置',
    sourceId: 'public-ttc-network',
  },
  {
    kind: 'ttc-station',
    id: 'kunming',
    name: '昆明站',
    shortName: '昆明',
    code: 'KM',
    latDeg: 25.0274,
    lonDeg: 102.7961,
    heightM: 1900,
    maskDeg: 7,
    equipmentId: 'KM-01',
    equipmentName: 'KM-01 测控信道',
    note: '公开深空站近似站址（昆明凤凰山）· 设备为任务配置',
    sourceId: 'public-ttc-network',
  },
]

export function getStation(stationId: string): GroundStation {
  const station = STATIONS.find((item) => item.id === stationId)
  if (!station) throw new Error(`Unknown ground station: ${stationId}`)
  return station
}

/** Resolve the ground network selected by a mission (defaults to the full registry). */
export function getMissionStations(mission: Pick<Mission, 'stationIds'>): GroundStation[] {
  if (!mission.stationIds?.length) return STATIONS
  return mission.stationIds.map(getStation)
}

export const CHANNEL_META: Record<string, ChannelMeta> = {
  alt: { key: 'alt', label: '高度', short: 'ALT', unit: 'km', color: '#67d7ff', digits: 1 },
  speed: { key: 'speed', label: '速度', short: 'VEL', unit: 'km/s', color: '#f5efe4', digits: 3 },
  downrange: { key: 'downrange', label: '射程', short: 'RNG', unit: 'km', color: '#7ce2b6', digits: 0 },
  vz: { key: 'vz', label: '垂直速度', short: 'V/S', unit: 'km/s', color: '#b8a1ff', digits: 3 },
  fpa: { key: 'fpa', label: '飞行路径角', short: 'FPA', unit: '°', color: '#ffca7a', digits: 1 },
  gLoad: { key: 'gLoad', label: '过载', short: 'G', unit: 'g', color: '#ff8a3d', digits: 2 },
  q: { key: 'q', label: '动压', short: 'Q', unit: 'kPa', color: '#ff6e9a', digits: 1 },
  mass: { key: 'mass', label: '质量', short: 'MASS', unit: 'kg', color: '#9fb3c8', digits: 0 },
}

export const FLIGHT_PHASE_LABEL: Record<string, string> = {
  terminal: '终端倒计时',
  ascent: '主动段飞行',
  staging: '级间分离',
  upper: '二级飞行',
  insertion: '入轨',
  orbit: '在轨',
}
