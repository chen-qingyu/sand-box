"""
Build the offline elevation grids used by Cesium's CustomHeightmapTerrainProvider.

Source : AWS Open Data Terrain Tiles (Mapzen/Tilezen, Terrarium PNG encoding)
         https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png
         Terrarium height (m) = R*256 + G + B/256 - 32768.
Output : public/terrain/*.bin  (little-endian int16 metres, row-major, north at row 0)
         public/terrain/index.json (grid metadata)

Run manually when refreshing the source data. Requires numpy + Pillow and
network access for the download at preparation time only. The generated files
are what the offline app actually loads. Heights are derived from public DEM
data and are not survey-grade; vertical datum is approximately orthometric.
"""
from __future__ import annotations

import json
import math
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "terrain"
CACHE = ROOT / ".cache" / "terrarium"
BASE = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium"
TILE = 256

LAUNCH_SITES = {
    "taiyuan-lc": (111.589567, 38.863128),
    "jiuquan": (100.2986, 40.9606),
    "xichang": (102.027, 28.246),
    "wenchang": (110.951, 19.614),
}

# Cesium GeographicTilingScheme: level L has 2^(L+1) x-tiles and 2^L y-tiles.
# Local grids must contain at least one complete level-8 tile so the quadtree
# can refine from the East-Asia grid into the local high-resolution grid.
LOCAL_TILE_LEVEL = 8


def mercator_y(lat_deg: float) -> float:
    lat = math.radians(lat_deg)
    return (1 - math.log(math.tan(lat) + 1 / math.cos(lat)) / math.pi) / 2


def lat_from_mercator_y(y_norm: float) -> float:
    return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y_norm))))


def tile_ranges(west: float, south: float, east: float, north: float, z: int):
    n = 2**z
    x0 = max(0, min(n - 1, int(math.floor((west + 180) / 360 * n))))
    x1 = max(0, min(n - 1, int(math.floor((east + 180) / 360 * n))))
    y0 = max(0, min(n - 1, int(math.floor(mercator_y(north) * n))))
    y1 = max(0, min(n - 1, int(math.floor(mercator_y(south) * n))))
    return range(x0, x1 + 1), range(y0, y1 + 1)


def fetch_tile(z: int, x: int, y: int) -> None:
    path = CACHE / str(z) / str(x) / f"{y}.png"
    if path.exists() and path.stat().st_size > 0:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    url = f"{BASE}/{z}/{x}/{y}.png"
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url, timeout=40) as response:
                path.write_bytes(response.read())
            return
        except Exception as exc:  # network at preparation time
            if attempt == 3:
                raise RuntimeError(f"Failed to download {url}: {exc}") from exc


def elevation(tile_path: Path) -> np.ndarray:
    rgb = np.asarray(Image.open(tile_path).convert("RGB"), dtype=np.float32)
    return rgb[:, :, 0] * 256.0 + rgb[:, :, 1] + rgb[:, :, 2] / 256.0 - 32768.0


def build_grid(name: str, west: float, south: float, east: float, north: float,
               step: float, zoom: int, max_level: int) -> dict:
    width = int(round((east - west) / step))
    height = int(round((north - south) / step))
    xs, ys = tile_ranges(west, south, east, north, zoom)
    jobs = [(zoom, x, y) for x in xs for y in ys]
    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(lambda job: fetch_tile(*job), jobs))

    # Assemble a float mosaic for the covered tile range.
    mosaic = np.zeros((len(ys) * TILE, len(xs) * TILE), dtype=np.float32)
    for j, y in enumerate(ys):
        for i, x in enumerate(xs):
            mosaic[j * TILE:(j + 1) * TILE, i * TILE:(i + 1) * TILE] = elevation(CACHE / str(zoom) / str(x) / f"{y}.png")
    mosaic_h, mosaic_w = mosaic.shape
    px0 = xs.start
    py0 = ys.start

    lons = west + (np.arange(width) + 0.5) * step
    lats = north - (np.arange(height) + 0.5) * step
    # Web-Mercator pixel coordinates in the assembled mosaic.
    fx = (lons + 180) / 360 * (2**zoom) * TILE - px0 * TILE - 0.5
    fy = np.array([mercator_y(float(l)) for l in lats]) * (2**zoom) * TILE - py0 * TILE - 0.5
    fx = np.clip(fx, 0, mosaic_w - 1.001)
    fy = np.clip(fy, 0, mosaic_h - 1.001)
    ix = fx.astype(np.int32)
    iy = fy.astype(np.int32)
    tx = (fx - ix)[None, :]
    ty = (fy - iy)[:, None]
    a = mosaic[iy][:, ix]
    b = mosaic[iy][:, ix + 1]
    c = mosaic[iy + 1][:, ix]
    d = mosaic[iy + 1][:, ix + 1]
    heights = a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty
    # Cesium terrain is solid earth; clamp ocean / below-sea-level values to 0.
    heights = np.clip(np.rint(heights), 0, 9000).astype("<i2")
    OUT.mkdir(parents=True, exist_ok=True)
    filename = f"{name}.bin"
    heights.tofile(OUT / filename)
    coverage = 1.0 - float(np.count_nonzero(heights)) / heights.size
    print(f"{name:20s} {width}x{height}  step {step} deg  z{zoom}  {heights.nbytes / 1e6:.2f} MB  nonzero {coverage * 100:.1f}%")
    return {
        "id": name,
        "file": filename,
        "west": west,
        "east": east,
        "south": south,
        "north": north,
        "stepDeg": step,
        "width": width,
        "height": height,
        "maxLevel": max_level,
    }


def main() -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    grids = []
    grids.append(build_grid("world", -180, -85, 180, 85, 0.25, 3, 3))
    grids.append(build_grid("east-asia", 70, -5, 145, 58, 0.05, 6, 7))
    for site_id, (lon, lat) in LAUNCH_SITES.items():
        x_tiles = 2 ** (LOCAL_TILE_LEVEL + 1)
        y_tiles = 2 ** LOCAL_TILE_LEVEL
        tx = math.floor((lon + 180) / 360 * x_tiles)
        ty = math.floor((90 - lat) / 180 * y_tiles)
        tile_w = 360 / x_tiles
        tile_h = 180 / y_tiles
        west = -180 + tx * tile_w - 0.005
        east = -180 + (tx + 1) * tile_w + 0.005
        north = 90 - ty * tile_h + 0.005
        south = 90 - (ty + 1) * tile_h - 0.005
        grids.append(build_grid(f"site-{site_id}", west, south, east, north, 0.001, 11, 12))
    index = {
        "schema": "mission-terrain-grids@1",
        "source": "AWS Open Data Terrain Tiles (Mapzen/Terrarium), public DEM",
        "verticalDatum": "approx. EGM96 orthometric height (not converted to WGS84 ellipsoidal height)",
        "encoding": "int16 little-endian metres, row-major, north at row 0",
        "grids": grids,
    }
    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8")
    total = sum((OUT / g["file"]).stat().st_size for g in grids)
    print(f"terrain grids total: {total / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
