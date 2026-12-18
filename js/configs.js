export const STYLE_CONFIG = Object.freeze({
  tooltip: Object.freeze({
    viewportInset: 8,
    cursorOffset: 12
  }),
  map: Object.freeze({
    width: 640,
    height: 580,
    frameInset: 15,
    labelFontSize: 12,
    labelOffsets: Object.freeze([
      [0, 0], [0, -18], [0, 18], [-24, 0], [24, 0], [0, -36], [0, 36],
      [-42, -18], [42, -18], [-42, 18], [42, 18], [-48, 0], [48, 0],
      [0, -54], [0, 54], [-60, -30], [60, -30], [-60, 30], [60, 30]
    ]),
    zoomPadding: 48,
    maximumZoom: 12,
    cellStroke: Object.freeze({ normal: 0.65, selected: 2.7, hovered: 3 }),
    hotspotSymbol: Object.freeze({ maximumArea: 100, cellAreaScale: 0.19 }),
    quantitativeColor: "interpolateYlOrRd"
  }),
  pca: Object.freeze({
    width: 640,
    height: 580,
    margin: Object.freeze({ left: 64, right: 24, top: 24, bottom: 58 }),
    pointSize: Object.freeze([22, 230])
  }),
  heatmap: Object.freeze({
    width: 640,
    height: 205,
    plot: Object.freeze({ left: 54, right: 8, top: 27, bottom: 4 }),
    xPadding: 0.08,
    yPadding: 0.12,
    cellRadius: 3,
    quantitativeColor: "interpolateYlOrRd"
  }),
  monthTimeline: Object.freeze({
    width: 640,
    height: 55,
    chartTopInset: 2,
    barGap: 1,
    barRadius: 1
  }),
  timelineResize: Object.freeze({
    minimumWidth: 320,
    toolbarRows: 2,
    keyboardStep: 40,
    toolbarFitGap: 4,
    probeStyle: Object.freeze({
      position: "absolute",
      visibility: "hidden",
      pointerEvents: "none",
      left: "0",
      top: "0",
      width: "max-content"
    })
  }),
  clusterLegend: Object.freeze({
    symbolSize: 70,
    colors: Object.freeze(["#0072b2", "#d55e00", "#008762", "#a34d8c", "#87612e", "#56606a"])
  })
});
