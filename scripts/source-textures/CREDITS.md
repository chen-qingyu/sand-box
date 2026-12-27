# Source imagery for the offline tile pyramid

| File | Source | License |
|---|---|---|
| `8k_earth_daymap.jpg` | [NASA EOSDIS GIBS — Blue Marble: Shaded Relief and Bathymetry](https://gibs.earthdata.nasa.gov/) (WMS, EPSG:4326, 8192×4096) | Public domain (NASA) |
| `asia-detail-8k.jpg` | Same NASA GIBS layer, WMS export for 0–56°N / 78–142°E (8192×7168) | Public domain (NASA) |
| `8k_earth_nightmap.jpg` | [Solar System Scope — Earth textures](https://www.solarsystemscope.com/textures/) | CC BY 4.0 |

These three source mosaics are kept out of `public/` so they are not shipped
twice. `python scripts/build_imagery_tiles.py` reprojects them into the
self-hosted `public/imagery/{base,asia,night}` tile pyramids that the app
actually loads. No external texture requests are made at runtime.
