"use strict";

// Polygon drawing tool: points clicked on the map, copied as an IDMEFv2 Target.Polygon text.

const POLYGON_CLOSE_DISTANCE_PX = 12;
const MIN_POLYGON_POINTS = 3;
const POLYGON_MESSAGE_DURATION_MS = 3500;
const POLYGON_DRAW_PANE_Z_INDEX = 450;
const POLYGON_POINT_RADIUS = 5;
const POLYGON_FIRST_POINT_READY_RADIUS = 9;
const POLYGON_POINT_STYLE = { pane: "polygonDrawPane", radius: POLYGON_POINT_RADIUS, color: "#000", weight: 2, fillColor: "#fff", fillOpacity: 1, interactive: false };
const POLYGON_FIRST_POINT_READY_COLOR = "#ffd966";
const POLYGON_LINE_STYLE = { pane: "polygonDrawPane", color: "#d35400", weight: 3, interactive: false };
const POLYGON_GUIDE_STYLE = { pane: "polygonDrawPane", color: "#d35400", weight: 2, dashArray: "6, 6", interactive: false };
const POLYGON_CLOSED_STYLE = { pane: "polygonDrawPane", color: "#d35400", weight: 3, fillColor: "#d35400", fillOpacity: 0.15, interactive: false };

const polygonDrawing = {
  active: false,
  layers: null,
  points: [],
  pointMarkers: [],
  outline: null,
  guide: null,
  closedPolygon: null,
  messageElement: null,
  messageTimer: null,
  escapeListenerAdded: false
};


// Called every time the map is created: the pane, the layers and the handlers belong to the current map.
function initPolygonDrawing() {
  polygonDrawing.active = false;
  clearPolygonDrawing();

  map.createPane("polygonDrawPane").style.zIndex = POLYGON_DRAW_PANE_Z_INDEX;
  polygonDrawing.layers = L.layerGroup().addTo(map);
  polygonDrawing.messageElement = L.DomUtil.create("div", "polygon-message", map.getContainer());

  map.on("click", handlePolygonMapClick);
  map.on("mousemove", handlePolygonMouseMove);

  if (!polygonDrawing.escapeListenerAdded) {
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && polygonDrawing.active) stopPolygonDrawing();
    });
    polygonDrawing.escapeListenerAdded = true;
  }
}


function togglePolygonDrawing() {
  if (polygonDrawing.active) stopPolygonDrawing(); else startPolygonDrawing();
}


function startPolygonDrawing() {
  clearPolygonDrawing();
  setPolygonDrawingMode(true);
}


// Leaving the mode removes everything drawn, the closed polygon included.
function stopPolygonDrawing() {
  if (!polygonDrawing.active) return;
  clearPolygonDrawing();
  setPolygonDrawingMode(false);
}


function setPolygonDrawingMode(active) {
  polygonDrawing.active = active;
  $("#draw-polygon").toggleClass("active", active);
  const container = map.getContainer();
  container.classList.toggle("leaflet-crosshair", active);
  container.classList.toggle("polygon-drawing", active);
  if (active) map.doubleClickZoom.disable(); else map.doubleClickZoom.enable();
}


function clearPolygonDrawing() {
  if (polygonDrawing.layers) polygonDrawing.layers.clearLayers();
  polygonDrawing.points = [];
  polygonDrawing.pointMarkers = [];
  polygonDrawing.outline = null;
  polygonDrawing.guide = null;
  polygonDrawing.closedPolygon = null;
}


// The closed polygon stays visible until a new one is started.
function removeClosedPolygon() {
  if (!polygonDrawing.closedPolygon) return;
  polygonDrawing.layers.removeLayer(polygonDrawing.closedPolygon);
  polygonDrawing.closedPolygon = null;
}


function isNearFirstPolygonPoint(latlng) {
  if (polygonDrawing.points.length < MIN_POLYGON_POINTS) return false;
  const firstPoint = map.latLngToContainerPoint(polygonDrawing.points[0]);
  return distanceInPixels(map.latLngToContainerPoint(latlng), firstPoint) <= POLYGON_CLOSE_DISTANCE_PX;
}


function addPolygonPoint(latlng) {
  polygonDrawing.points.push(latlng);
  polygonDrawing.pointMarkers.push(L.circleMarker(latlng, POLYGON_POINT_STYLE).addTo(polygonDrawing.layers));
  if (polygonDrawing.outline) {
    polygonDrawing.outline.setLatLngs(polygonDrawing.points);
  } else if (polygonDrawing.points.length > 1) {
    polygonDrawing.outline = L.polyline(polygonDrawing.points, POLYGON_LINE_STYLE).addTo(polygonDrawing.layers);
  }
}


function handlePolygonMapClick(event) {
  if (!polygonDrawing.active) return;
  const latlng = event.latlng.wrap();
  if (isNearFirstPolygonPoint(latlng)) {
    closePolygonAndCopy();
    return;
  }
  if (polygonDrawing.points.length === 0) removeClosedPolygon();
  addPolygonPoint(latlng);
}


// Guide line from the last point to the cursor; the first point grows when a click would close the polygon.
function handlePolygonMouseMove(event) {
  if (!polygonDrawing.active || polygonDrawing.points.length === 0) return;
  const latlng = event.latlng.wrap();
  const lastPoint = polygonDrawing.points[polygonDrawing.points.length - 1];
  if (polygonDrawing.guide) {
    polygonDrawing.guide.setLatLngs([lastPoint, latlng]);
  } else {
    polygonDrawing.guide = L.polyline([lastPoint, latlng], POLYGON_GUIDE_STYLE).addTo(polygonDrawing.layers);
  }
  const readyToClose = isNearFirstPolygonPoint(latlng);
  polygonDrawing.pointMarkers[0].setRadius(readyToClose ? POLYGON_FIRST_POINT_READY_RADIUS : POLYGON_POINT_RADIUS);
  polygonDrawing.pointMarkers[0].setStyle({ fillColor: readyToClose ? POLYGON_FIRST_POINT_READY_COLOR : POLYGON_POINT_STYLE.fillColor });
}


async function closePolygonAndCopy() {
  const points = polygonDrawing.points.slice();
  clearPolygonDrawing();
  polygonDrawing.closedPolygon = L.polygon(points, POLYGON_CLOSED_STYLE).addTo(polygonDrawing.layers);

  try {
    await copyTextToClipboard(formatPolygon(points));
    showPolygonMessage("Polygon copied: " + points.length + " points");
  } catch (error) {
    console.error("Polygon copy failed", error);
    showPolygonMessage("The polygon could not be copied");
  }
}


// The Clipboard API needs a secure context (HTTPS or localhost); execCommand covers plain HTTP.
async function copyTextToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch (error) {
      console.warn("navigator.clipboard failed, using execCommand", error);
    }
  }
  const helperField = document.createElement("textarea");
  helperField.value = text;
  helperField.setAttribute("readonly", "");
  helperField.style.cssText = "position: fixed; top: 0; left: 0; opacity: 0;";
  document.body.appendChild(helperField);
  helperField.select();
  const copied = document.execCommand("copy");
  helperField.remove();
  if (!copied) throw new Error("The browser refused the copy");
}


function showPolygonMessage(text) {
  const messageElement = polygonDrawing.messageElement;
  messageElement.textContent = text;
  messageElement.style.display = "block";
  clearTimeout(polygonDrawing.messageTimer);
  polygonDrawing.messageTimer = setTimeout(() => { messageElement.style.display = "none"; }, POLYGON_MESSAGE_DURATION_MS);
}
