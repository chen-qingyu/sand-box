"""
Rebuild the self-hosted Web-Mercator imagery pyramid used by the Cesium scene.

Input  : the public-domain NASA GIBS Blue Marble sources previously used by the
         Three.js stage (8k_earth_daymap.jpg / 8k_earth_nightmap.jpg) and the
         8K Asia detail mosaic.
Output : public/imagery/{base,night,asia}/{z}/{x}/{y}.jpg

This is an offline data-preparation script. It is NOT needed to run/build the
app; the generated tiles are checked into public/imagery. Requires Pillow,
numpy and scipy.
"""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

ROOT = Path(__file__).resolve().parent.parent
TEXTURES = ROOT / "scripts" / "source-textures"
OUT = ROOT / "public" / "imagery"
TILE = 256

# The Asia mosaic covers lon 78..142 E, lat 0..56 N (equirectangular).
ASIA = {"west": 78.0, "east": 142.0, "south": 0.0, "north": 56.0}


def mercator_lat(y: float) -> float:
    """Latitude (deg) at normalised Web-Mercator y (0 = north)."""
    return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y))))


def tile_lat_range(y: int, z: int) -> tuple[float, float]:
    n = 2**z
    return mercator_lat((y + 1) / n), mercator_lat(y / n)


def save_jpeg(img: Image.Image, path: Path, quality: int = 82) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, "JPEG", quality=quality, optimize=True, progressive=True)


def build_global_mosaic(src_path: Path, size: int) -> Image.Image:
    """Reproject a 2:1 equirectangular map to a square Web-Mercator mosaic."""
    src = Image.open(src_path).convert("RGB")
    src = src.resize((size, src.height), Image.Resampling.LANCZOS)
    arr = np.asarray(src, dtype=np.float32)
    h = arr.shape[0]
    out = np.empty((size, size, 3), dtype=np.float32)
    for y in range(size):
        lat = mercator_lat((y + 0.5) / size)
        sy = (90.0 - lat) / 180.0 * h - 0.5
        y0 = int(max(0, min(h - 1, math.floor(sy))))
        y1 = min(h - 1, y0 + 1)
        t = float(sy - y0)
        out[y] = arr[y0] * (1 - t) + arr[y1] * t
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def slice_mosaic(mosaic: Image.Image, out_dir: Path, max_zoom: int) -> int:
    count = 0
    for z in range(max_zoom + 1):
        n = 2**z
        size = n * TILE
        layer = mosaic.resize((size, size), Image.Resampling.LANCZOS) if size != mosaic.width else mosaic
        for x in range(n):
            for y in range(n):
                tile = layer.crop((x * TILE, y * TILE, (x + 1) * TILE, (y + 1) * TILE))
                save_jpeg(tile, out_dir / str(z) / str(x) / f"{y}.jpg")
                count += 1
    return count


def build_asia_tiles(max_zoom: int) -> int:
    src = np.asarray(Image.open(TEXTURES / "asia-detail-8k.jpg").convert("RGB"), dtype=np.float32)
    h, w, _ = src.shape
    count = 0
    for z in range(4, max_zoom + 1):
        n = 2**z
        # tile x range intersecting the source rectangle
        x0 = int(math.floor((ASIA["west"] + 180.0) / 360.0 * n)) - 1
        x1 = int(math.floor((ASIA["east"] + 180.0) / 360.0 * n)) + 1
        y_top = int(math.floor((1 - math.log(math.tan(math.radians(ASIA["north"])) + 1 / math.cos(math.radians(ASIA["north"]))) / math.pi) / 2 * n)) - 1
        y_bottom = int(math.floor((1 - math.log(math.tan(math.radians(ASIA["south"])) + 1 / math.cos(math.radians(ASIA["south"]))) / math.pi) / 2 * n)) + 1
        for x in range(max(0, x0), min(n - 1, x1) + 1):
            for y in range(max(0, y_top), min(n - 1, y_bottom) + 1):
                lat_top = mercator_lat(y / n)
                lat_bottom = mercator_lat((y + 1) / n)
                lon_left = x / n * 360.0 - 180.0
                lon_right = (x + 1) / n * 360.0 - 180.0
                # Skip tiles that do not overlap the source at all.
                if lon_right < ASIA["west"] or lon_left > ASIA["east"] or lat_bottom > ASIA["north"] or lat_top < ASIA["south"]:
                    continue
                px = np.linspace(lon_left, lon_right, TILE, endpoint=False) + (lon_right - lon_left) / (2 * TILE)
                # Mercator rows: latitude at pixel centres.
                py = np.array([mercator_lat((y + (j + 0.5) / TILE) / n) for j in range(TILE)])
                sx = np.clip((px - ASIA["west"]) / (ASIA["east"] - ASIA["west"]) * (w - 1), 0, w - 1)
                sy = np.clip((ASIA["north"] - py) / (ASIA["north"] - ASIA["south"]) * (h - 1), 0, h - 1)
                mx, my = np.meshgrid(sx, sy)
                tile = np.empty((TILE, TILE, 3), dtype=np.float32)
                for c in range(3):
                    tile[:, :, c] = map_coordinates(src[:, :, c], [my, mx], order=1, mode="nearest")
                save_jpeg(Image.fromarray(np.clip(tile, 0, 255).astype(np.uint8)), OUT / "asia" / str(z) / str(x) / f"{y}.jpg", 84)
                count += 1
    return count


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    day = build_global_mosaic(TEXTURES / "8k_earth_daymap.jpg", 4096)
    print("base tiles:", slice_mosaic(day, OUT / "base", 4))
    night = build_global_mosaic(TEXTURES / "8k_earth_nightmap.jpg", 2048)
    print("night tiles:", slice_mosaic(night, OUT / "night", 3))
    print("asia detail tiles:", build_asia_tiles(7))
    total = sum(1 for _ in OUT.rglob("*.jpg"))
    size = sum(p.stat().st_size for p in OUT.rglob("*.jpg"))
    print(f"imagery total: {total} tiles, {size / 1024 / 1024:.1f} MB")


if __name__ == "__main__":
    main()
