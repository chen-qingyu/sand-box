import {
  Credit,
  CustomHeightmapTerrainProvider,
  GeographicTilingScheme,
  type TerrainProvider,
} from 'cesium'

/**
 * Offline real-DEM terrain for CesiumJS.
 *
 * The data is produced by scripts/build_terrain_grids.py from the AWS Open Data
 * Terrain Tiles (Terrarium PNG, public DEM) and stored as compact int16 grids
 * in public/terrain. At runtime terrain tiles are sampled from those grids with
 * a Cesium `CustomHeightmapTerrainProvider`; no network request leaves the
 * origin. A coarse global grid gives world relief, an East-Asia grid adds
 * regional detail and four launch-site grids add ~100 m detail around the
 * launch centres. Heights remain approximate public DEM heights (the source is
 * approximately orthometric / EGM96, not a geoid-corrected WGS84 height).
 */
interface TerrainGridMeta {
  id: string
  file: string
  west: number
  east: number
  south: number
  north: number
  stepDeg: number
  width: number
  height: number
  maxLevel: number
}

interface TerrainIndex {
  schema: string
  source: string
  verticalDatum: string
  encoding: string
  grids: TerrainGridMeta[]
}

export const TERRAIN_TILE_SAMPLES = 65

let indexPromise: Promise<TerrainIndex> | null = null
const gridCache = new Map<string, Promise<Int16Array>>()

function terrainBaseUrl(): string {
  return new URL('terrain/', document.baseURI).href
}

async function loadIndex(): Promise<TerrainIndex> {
  if (!indexPromise) {
    indexPromise = fetch(new URL('index.json', terrainBaseUrl()))
      .then((response) => {
        if (!response.ok) throw new Error(`terrain index ${response.status}`)
        return response.json() as Promise<TerrainIndex>
      })
      .catch((error) => {
        indexPromise = null
        throw error
      })
  }
  return indexPromise
}

function loadGrid(grid: TerrainGridMeta): Promise<Int16Array> {
  const key = grid.file
  let pending = gridCache.get(key)
  if (!pending) {
    pending = fetch(new URL(grid.file, terrainBaseUrl()))
      .then((response) => {
        if (!response.ok) throw new Error(`terrain grid ${grid.file}: ${response.status}`)
        return response.arrayBuffer()
      })
      .then((buffer) => {
        const data = new Int16Array(buffer)
        if (data.length !== grid.width * grid.height) {
          throw new Error(`terrain grid ${grid.file}: expected ${grid.width * grid.height}, got ${data.length}`)
        }
        return data
      })
      .catch((error) => {
        gridCache.delete(key)
        throw error
      })
    gridCache.set(key, pending)
  }
  return pending
}

interface TileRect {
  west: number
  east: number
  south: number
  north: number
}

function geographicTileRect(x: number, y: number, level: number): TileRect {
  // Cesium's default GeographicTilingScheme: level 0 has 2×1 tiles, each 180°.
  const xTiles = 2 ** (level + 1)
  const yTiles = 2 ** level
  return {
    west: -180 + (x * 360) / xTiles,
    east: -180 + ((x + 1) * 360) / xTiles,
    north: 90 - (y * 180) / yTiles,
    south: 90 - ((y + 1) * 180) / yTiles,
  }
}

function containsTile(grid: TerrainGridMeta, rect: TileRect): boolean {
  const eps = 1e-9
  return (
    rect.west >= grid.west - eps &&
    rect.east <= grid.east + eps &&
    rect.south >= grid.south - eps &&
    rect.north <= grid.north + eps
  )
}

function pickGrid(index: TerrainIndex, rect: TileRect): { grid: TerrainGridMeta; fallback: boolean } {
  // Prefer the finest grid fully covering the requested tile.
  const local = index.grids
    .filter((grid) => grid.id.startsWith('site-') && containsTile(grid, rect))
    .sort((a, b) => a.stepDeg - b.stepDeg)[0]
  if (local) return { grid: local, fallback: false }
  const regional = index.grids.find((grid) => grid.id === 'east-asia' && containsTile(grid, rect))
  if (regional) return { grid: regional, fallback: false }
  const world = index.grids.find((grid) => grid.id === 'world')
  if (!world) throw new Error('terrain index has no world grid')
  return { grid: world, fallback: true }
}

function sampleGrid(data: Int16Array, grid: TerrainGridMeta, lon: number, lat: number): number {
  if (
    lat > grid.north ||
    lat < grid.south ||
    lon < grid.west ||
    lon > grid.east
  ) {
    return 0
  }
  // Source samples are stored at pixel centres.
  const fx = (lon - grid.west) / grid.stepDeg - 0.5
  const fy = (grid.north - lat) / grid.stepDeg - 0.5
  if (fx < 0 || fy < 0 || fx > grid.width - 1 || fy > grid.height - 1) {
    // Boundary samples: nearest is fine; clamping keeps the edge height.
    const ix = Math.max(0, Math.min(grid.width - 1, Math.round(fx)))
    const iy = Math.max(0, Math.min(grid.height - 1, Math.round(fy)))
    return data[iy * grid.width + ix]
  }
  const ix = Math.min(grid.width - 2, Math.floor(fx))
  const iy = Math.min(grid.height - 2, Math.floor(fy))
  const tx = fx - ix
  const ty = fy - iy
  const a = data[iy * grid.width + ix]
  const b = data[iy * grid.width + ix + 1]
  const c = data[(iy + 1) * grid.width + ix]
  const d = data[(iy + 1) * grid.width + ix + 1]
  return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty
}

function buildHeightmap(data: Int16Array, grid: TerrainGridMeta, rect: TileRect): Float32Array {
  const n = TERRAIN_TILE_SAMPLES
  const out = new Float32Array(n * n)
  for (let j = 0; j < n; j++) {
    const lat = rect.north - ((rect.north - rect.south) * j) / (n - 1)
    for (let i = 0; i < n; i++) {
      const lon = rect.west + ((rect.east - rect.west) * i) / (n - 1)
      out[j * n + i] = sampleGrid(data, grid, lon, lat)
    }
  }
  return out
}

/**
 * Create Cesium's heightmap terrain provider over the offline grids. The
 * provider is immediately usable; individual grid files are fetched lazily and
 * cached for the lifetime of the page. Tile availability is capped by each
 * grid's resolution so Cesium upsamples instead of inventing detail forever.
 */
export async function createOfflineTerrainProvider(): Promise<TerrainProvider> {
  const index = await loadIndex()
  const world = index.grids.find((grid) => grid.id === 'world')!
  const provider = new CustomHeightmapTerrainProvider({
    width: TERRAIN_TILE_SAMPLES,
    height: TERRAIN_TILE_SAMPLES,
    tilingScheme: new GeographicTilingScheme(),
    credit: new Credit('DEM: AWS Terrain Tiles (Mapzen/Terrarium) · 公开数据近似正常高', false),
    callback: async (x: number, y: number, level: number) => {
      const rect = geographicTileRect(x, y, level)
      const { grid } = pickGrid(index, rect)
      const data = await loadGrid(grid)
      return buildHeightmap(data, grid, rect)
    },
  })

  // CustomHeightmapTerrainProvider has no built-in availability. Tell Cesium
  // when not to refine further; beyond the cap it upsamples the parent tile.
  provider.getTileDataAvailable = (x: number, y: number, level: number): boolean => {
    const rect = geographicTileRect(x, y, level)
    const { grid } = pickGrid(index, rect)
    return level <= grid.maxLevel
  }

  // Warm the world grid so the first frame already has relief when possible.
  void loadGrid(world).catch(() => undefined)
  return provider
}

/** Attribution and datum notes shown in the About / Sources UI and metadata. */
export function terrainMetadata(): { source: string; verticalDatum: string } {
  return {
    source: 'AWS Open Data Terrain Tiles (Mapzen/Terrarium) 公开 DEM',
    verticalDatum: '近似正常高 / EGM96，尚未做大地水准面改正为 WGS84 椭球高',
  }
}
