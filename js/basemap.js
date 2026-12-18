// Faint raster basemap (CARTO Voyager) drawn under the hexagon map.
// Tiles are placed in the same coordinate space as the d3.geoMercator
// projection used by the map, so they zoom and pan together with it.

// CARTO basemap key (tile keys are sent with every tile request, so they are
// visible to anyone who opens the page; restrict it to your domain in CARTO).
const CARTO_KEY = "cb1_5s2q_1_554b997c6ddd130a7d341976";
// Light theme uses Voyager, dark theme uses Dark Matter; both without place labels.
const STYLES = { light: "voyager_nolabels", dark: "dark_matter_nolabels" };
const currentTheme = () => document.documentElement.dataset.theme === "dark" ? "dark" : "light";
export const basemapUrl = (theme = currentTheme()) =>
  "https://basemaps.cartocdn.com/rastertiles/" + STYLES[theme] + "/{z}/{x}/{y}{r}.png?key=" + CARTO_KEY;

// Every live basemap redraws itself when the theme changes.
const liveBasemaps = new Set();
window.addEventListener("themechange", () => {
  for (const redraw of liveBasemaps) redraw();
});
export const BASEMAP_ATTRIBUTION = "© OpenStreetMap contributors © CARTO";

const TILE_PIXELS = 256;
const MAX_ZOOM = 19;

/**
 * @param svg        d3 selection of the root <svg>
 * @param layer      d3 selection of the <g> to draw tiles into (inside the zoomed map layer)
 * @param projection the d3.geoMercator projection the map uses
 * @param fixedUrl   optional tile URL template; by default the URL follows the page theme
 * @returns update(zoomTransform) — call after every zoom/pan and on resize
 */
export function createBasemap(svg, layer, projection, fixedUrl = null) {
  const tiles = layer.attr("class", "basemap-tiles").attr("aria-hidden", "true")
    .attr("pointer-events", "none");
  const retina = (window.devicePixelRatio || 1) > 1.25;

  // In d3.geoMercator the whole world is a square of side 2π·scale whose
  // centre is where [0, 0] projects. Shift by the rotation if one is set.
  const scale = projection.scale();
  const [originX, originY] = projection([-180 - projection.rotate()[0], 85.0511287798]);
  const worldSize = 2 * Math.PI * scale;

  let lastTransform = null;
  const redraw = () => {
    if (!layer.node().isConnected) { liveBasemaps.delete(redraw); return; }
    if (lastTransform) update(lastTransform);
  };
  liveBasemaps.add(redraw);

  return update;

  function update(zoomTransform) {
    lastTransform = zoomTransform;
    const url = fixedUrl ?? basemapUrl();
    const theme = fixedUrl ? "fixed" : currentTheme();
    const svgNode = svg.node();
    const ctm = svgNode.getScreenCTM();
    if (!ctm) return;
    const screenScale = ctm.a || 1;
    const k = zoomTransform.k;

    // Pick the tile zoom whose 256px tiles appear about 256 screen pixels wide.
    const z = Math.max(0, Math.min(MAX_ZOOM,
      Math.round(Math.log2(worldSize * k * screenScale / TILE_PIXELS))));
    const n = 2 ** z;
    const size = worldSize / n; // tile size in map (pre-zoom) units

    // Visible part of the <svg> element, converted to map coordinates.
    const box = svgNode.getBoundingClientRect();
    const inverse = ctm.inverse();
    const toUser = (x, y) => {
      const p = new DOMPoint(x, y).matrixTransform(inverse);
      return zoomTransform.invert([p.x, p.y]);
    };
    const [x0, y0] = toUser(box.left, box.top);
    const [x1, y1] = toUser(box.right, box.bottom);

    const tx0 = Math.floor((x0 - originX) / size) - 1;
    const tx1 = Math.floor((x1 - originX) / size) + 1;
    const ty0 = Math.max(0, Math.floor((y0 - originY) / size) - 1);
    const ty1 = Math.min(n - 1, Math.floor((y1 - originY) / size) + 1);

    const data = [];
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const wrappedX = ((tx % n) + n) % n;
        data.push({ key: z + "/" + tx + "/" + ty, z, x: wrappedX, y: ty, left: originX + tx * size, top: originY + ty * size });
      }
    }

    // A hair of overlap hides seams between neighbouring tiles.
    const overlap = 0.5 / (k * screenScale);

    // One <g> per tile zoom. The previous zoom level stays underneath until
    // the new level has loaded, so zooming never flashes an empty background.
    const levelKey = theme + "-" + z;
    let level = tiles.select(`g[data-level="${levelKey}"]`);
    if (level.empty()) level = tiles.append("g").attr("data-level", levelKey);
    level.raise();
    tiles.selectAll("g").filter(function () { return this !== level.node(); })
      .each(function () { this.__stale = true; });

    const finishIfLoaded = () => {
      const pending = level.selectAll("image").filter(function () { return !this.__loaded; }).size();
      if (pending === 0) tiles.selectAll("g").filter(function () { return this.__stale; }).remove();
    };
    level.node().__stale = false;

    level.selectAll("image").data(data, d => d.key).join(
      enter => enter.append("image")
        .attr("preserveAspectRatio", "none")
        .attr("href", d => url
          .replace("{z}", d.z).replace("{x}", d.x).replace("{y}", d.y)
          .replace("{r}", retina ? "@2x" : ""))
        .on("load", function () { this.__loaded = true; finishIfLoaded(); })
        .on("error", function () { this.__loaded = true; this.remove(); finishIfLoaded(); })
    )
      .attr("x", d => d.left)
      .attr("y", d => d.top)
      .attr("width", size + overlap)
      .attr("height", size + overlap);
    finishIfLoaded();
  }
}
