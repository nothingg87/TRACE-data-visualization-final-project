// Lets the user drag the left edge of the month timeline to make it wider
// (easier to brush months) or narrower (more room for the toolbar).
// The chosen width is remembered in this browser; double-click resets it.

const STORAGE_KEY = "trace.monthPanelWidth";
const MIN_WIDTH = 320;          // px: the timeline stays readable
const TOOLBAR_ROWS = 2;          // the toolbar controls may wrap onto at most two lines
const KEY_STEP = 40;            // px per arrow key press

const main = document.querySelector("main");
const panel = document.querySelector(".month-panel");
const handle = document.querySelector(".month-resizer");

// Smallest toolbar width that still fits its controls on TOOLBAR_ROWS lines,
// measured from the real controls so it follows the user's fonts and zoom.
function minToolbarWidth() {
  const toolbar = document.querySelector(".toolbar");
  const controls = document.querySelector(".map-controls");
  if (!toolbar || !controls) return 360;
  const toolbarStyle = getComputedStyle(toolbar);
  const chrome = parseFloat(toolbarStyle.paddingLeft) + parseFloat(toolbarStyle.paddingRight) +
    parseFloat(toolbarStyle.borderLeftWidth) + parseFloat(toolbarStyle.borderRightWidth);
  const controlsStyle = getComputedStyle(controls);

  if (controlsStyle.display === "grid") {
    // Grid toolbar: lay a hidden copy out with content-sized columns and measure it.
    const columns = controlsStyle.gridTemplateColumns.split(" ").filter(Boolean).length || 1;
    const probe = controls.cloneNode(true);
    probe.removeAttribute("id");
    probe.querySelectorAll("[id]").forEach(el => el.removeAttribute("id"));
    Object.assign(probe.style, {
      position: "absolute", visibility: "hidden", pointerEvents: "none",
      left: "0", top: "0", width: "max-content",
      gridTemplateColumns: `repeat(${columns}, max-content)`
    });
    probe.setAttribute("aria-hidden", "true");
    toolbar.appendChild(probe);
    const width = probe.getBoundingClientRect().width;
    probe.remove();
    return Math.ceil(width + chrome + 4);
  }

  // Wrapping (flex) toolbar: try every way to split the controls into TOOLBAR_ROWS lines.
  const widths = Array.from(controls.children, el => el.getBoundingClientRect().width);
  const gap = parseFloat(controlsStyle.columnGap) || 0;
  const rowWidth = (from, to) => widths.slice(from, to).reduce((sum, w) => sum + w, 0) +
    gap * Math.max(0, to - from - 1);
  function best(from, rows) {
    if (rows === 1 || from >= widths.length) return rowWidth(from, widths.length);
    let result = Infinity;
    for (let to = from + 1; to <= widths.length; to++) {
      result = Math.min(result, Math.max(rowWidth(from, to), best(to, rows - 1)));
    }
    return result;
  }
  return Math.ceil(best(0, TOOLBAR_ROWS) + chrome + 4);
}

function clampWidth(width) {
  const max = Math.max(MIN_WIDTH, main.clientWidth - minToolbarWidth());
  return Math.round(Math.max(MIN_WIDTH, Math.min(max, width)));
}

function setWidth(width, save = true) {
  const value = clampWidth(width);
  main.style.setProperty("--month-panel-width", value + "px");
  handle.setAttribute("aria-valuenow", String(value));
  if (save) {
    try { localStorage.setItem(STORAGE_KEY, String(value)); } catch { /* storage unavailable */ }
  }
}

function resetWidth() {
  main.style.removeProperty("--month-panel-width");
  handle.removeAttribute("aria-valuenow");
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* storage unavailable */ }
}

if (main && panel && handle) {
  handle.setAttribute("aria-valuemin", String(MIN_WIDTH));
  handle.setAttribute("aria-valuemax", String(Math.round(clampWidth(Infinity))));

  try {
    const saved = Number(localStorage.getItem(STORAGE_KEY));
    if (saved > 0) setWidth(saved, false);
  } catch { /* storage unavailable */ }

  let startX = 0;
  let startWidth = 0;
  let frame = null;
  let pendingWidth = null;

  handle.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    event.preventDefault();
    startX = event.clientX;
    startWidth = panel.getBoundingClientRect().width;
    handle.setPointerCapture(event.pointerId);
    handle.classList.add("is-dragging");
    document.body.classList.add("is-resizing-timeline");
  });

  handle.addEventListener("pointermove", event => {
    if (!handle.hasPointerCapture(event.pointerId)) return;
    // The handle is on the panel's left edge: moving left widens the panel.
    pendingWidth = startWidth + (startX - event.clientX);
    if (frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if (pendingWidth !== null) setWidth(pendingWidth, false);
    });
  });

  const finish = event => {
    if (!handle.hasPointerCapture(event.pointerId)) return;
    handle.releasePointerCapture(event.pointerId);
    handle.classList.remove("is-dragging");
    document.body.classList.remove("is-resizing-timeline");
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    if (pendingWidth !== null) setWidth(pendingWidth);
    pendingWidth = null;
  };
  handle.addEventListener("pointerup", finish);
  handle.addEventListener("pointercancel", finish);

  handle.addEventListener("dblclick", resetWidth);

  handle.addEventListener("keydown", event => {
    const width = panel.getBoundingClientRect().width;
    if (event.key === "ArrowLeft") setWidth(width + KEY_STEP);
    else if (event.key === "ArrowRight") setWidth(width - KEY_STEP);
    else if (event.key === "Home" || event.key === "Escape") resetWidth();
    else return;
    event.preventDefault();
  });

  // Keep a saved width valid when the window gets smaller.
  window.addEventListener("resize", () => {
    const current = main.style.getPropertyValue("--month-panel-width");
    if (!current) return;
    const value = parseFloat(current);
    const clamped = clampWidth(value);
    if (clamped !== value) main.style.setProperty("--month-panel-width", clamped + "px");
  });
}
