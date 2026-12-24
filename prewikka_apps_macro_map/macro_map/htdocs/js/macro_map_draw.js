/*
 * File: macro_map_draw.js
 *
 * Purpose: "Draw polygon" tool of the map controls. The user clicks one point or three or more points on the map;
 * closing the figure copies it to the clipboard as IDMEFv2 text (a single "lat,lon" or a Target.Polygon) and ends
 * the drawing mode. Nothing is saved.
 *
 * Loaded by templates/macro_map.mak after macro_map_utils.js (formatDrawing, distanceInPixels) and before
 * macro_map.js, which calls initPolygonDrawing() when the map is created and stopPolygonDrawing() when the map
 * controls are hidden (edit mode off). The button #draw-polygon (template) calls togglePolygonDrawing(). Styles:
 * macro_map.css (.polygon-message, .polygon-drawing). Needs the global map object, Leaflet (L) and jQuery ($).
 *
 * Functions:
 *   initPolygonDrawing        - creates the drawing pane, layers and handlers for the current map (once per map)
 *   togglePolygonDrawing      - button handler: starts the drawing mode, or stops it if already active
 *   startPolygonDrawing       - clears any previous figure and turns the drawing mode on
 *   stopPolygonDrawing        - turns the drawing mode off and removes everything drawn
 *   setPolygonDrawingMode     - switches the mode flag, the button state, the cursor and the double-click zoom
 *   clearPolygonDrawing       - removes the layers and forgets the points of the current figure
 *   canCloseDrawing           - true when the figure has a valid number of points (1, or 3 or more)
 *   isNearFirstPolygonPoint   - true when a position is within the closing distance of the first point
 *   addPolygonPoint           - adds a clicked point with its marker and extends the outline
 *   handlePolygonMapClick     - map click: closes the figure near the first point, otherwise adds a point
 *   handlePolygonMouseMove    - map mouse move: guide line to the cursor and highlight of the first point
 *   closeDrawingAndCopy       - ends the drawing and copies the figure to the clipboard, with a message
 *   copyTextToClipboard       - copies text with the Clipboard API, or execCommand on plain HTTP
 *   showPolygonMessage        - shows a short message on the map for a few seconds
 */
"use strict";

// conf: distance in pixels from the first point at which a click closes the figure
const POLYGON_CLOSE_DISTANCE_PX = 12;
// conf: points of a valid figure: a polygon needs at least MIN_POLYGON_POINTS, a single position exactly SINGLE_POINT_COUNT
const MIN_POLYGON_POINTS = 3;
const SINGLE_POINT_COUNT = 1;
// conf: how long the "copied" / error message stays on the map, in milliseconds
const POLYGON_MESSAGE_DURATION_MS = 3500;
// conf: stacking order of the drawing (same level as the alert areas, above the map tiles and below the icons)
const POLYGON_DRAW_PANE_Z_INDEX = 450;
// conf: look of the drawing: size and style of the points, of the first point when a click would close the figure,
// of the outline and of the guide line to the cursor
const POLYGON_POINT_RADIUS = 5;
const POLYGON_FIRST_POINT_READY_RADIUS = 9;
const POLYGON_POINT_STYLE = { pane: "polygonDrawPane", radius: POLYGON_POINT_RADIUS, color: "#000", weight: 2, fillColor: "#fff", fillOpacity: 1, interactive: false };
const POLYGON_FIRST_POINT_READY_COLOR = "#ffd966";
const POLYGON_LINE_STYLE = { pane: "polygonDrawPane", color: "#d35400", weight: 3, interactive: false };
const POLYGON_GUIDE_STYLE = { pane: "polygonDrawPane", color: "#d35400", weight: 2, dashArray: "6, 6", interactive: false };

// ui: "active" is switched by the Draw polygon button of the map controls and by the Esc key.
// State of the drawing.
const polygonDrawing = {
  active: false,
  layers: null,
  points: [],
  pointMarkers: [],
  outline: null,
  guide: null,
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


// Leaving the mode removes everything drawn.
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
}


// A figure can be closed with one point or with at least three.
function canCloseDrawing() {
  const pointCount = polygonDrawing.points.length;
  return pointCount === SINGLE_POINT_COUNT || pointCount >= MIN_POLYGON_POINTS;
}


function isNearFirstPolygonPoint(latlng) {
  if (polygonDrawing.points.length === 0) return false;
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
    if (canCloseDrawing()) closeDrawingAndCopy();
    else showPolygonMessage("Add a third point to close the polygon");
    return;
  }
  addPolygonPoint(latlng);
}


// Guide line from the last point to the cursor; the first point grows when a click would close the figure.
function handlePolygonMouseMove(event) {
  if (!polygonDrawing.active || polygonDrawing.points.length === 0) return;
  const latlng = event.latlng.wrap();
  const lastPoint = polygonDrawing.points[polygonDrawing.points.length - 1];
  if (polygonDrawing.guide) {
    polygonDrawing.guide.setLatLngs([lastPoint, latlng]);
  } else {
    polygonDrawing.guide = L.polyline([lastPoint, latlng], POLYGON_GUIDE_STYLE).addTo(polygonDrawing.layers);
  }
  const readyToClose = canCloseDrawing() && isNearFirstPolygonPoint(latlng);
  polygonDrawing.pointMarkers[0].setRadius(readyToClose ? POLYGON_FIRST_POINT_READY_RADIUS : POLYGON_POINT_RADIUS);
  polygonDrawing.pointMarkers[0].setStyle({ fillColor: readyToClose ? POLYGON_FIRST_POINT_READY_COLOR : POLYGON_POINT_STYLE.fillColor });
}


// The drawing disappears and the mode ends as soon as the figure is closed.
async function closeDrawingAndCopy() {
  const points = polygonDrawing.points.slice();
  const figureName = points.length === SINGLE_POINT_COUNT ? "Point" : "Polygon";
  stopPolygonDrawing();

  try {
    await copyTextToClipboard(formatDrawing(points));
    showPolygonMessage(figureName + " copied" + (points.length === SINGLE_POINT_COUNT ? "" : ": " + points.length + " points"));
  } catch (error) {
    console.error("Copy of the drawing failed", error);
    showPolygonMessage("The " + figureName.toLowerCase() + " could not be copied");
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
