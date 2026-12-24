/*
 * File: macro_map_areas.js
 *
 * Purpose: alert areas of the Macro Map: the polygons and circles of the IDMEFv2 Target.Polygon and Target.Circle
 * fields, drawn in their own pane below markers and links. It builds the style of each area (fill colour per
 * category, pattern, transparency, border thickness, style and colour, also by alert priority), keeps the layers in
 * sync with the alerts, fills the Alert Areas fields of Global Settings and runs the Areas Configuration window.
 *
 * Loaded by templates/macro_map.mak fifth, after macro_map_related_icons.js and before macro_map_draw.js and
 * macro_map.js, which call its functions. It uses at call time: Leaflet, the global map, PRIORITY_ICON_COLORS
 * (macro_map_utils.js) and the backend routes of views_areas.py.
 *
 * Comments in this file: "conf:" marks a value that is changed only in the code, "ui:" a variable that the user
 * changes from the interface (the comment says where).
 *
 * Functions, grouped by area (inside a group, in the order of the file):
 *
 *   --- Pane and visibility ---
 *   createAlertAreasPane              - Creates the areas pane at z-index 450 and the layer group, then applies the visibility setting.
 *   applyAlertAreasVisibility         - Adds or removes the areas group from the map according to the show-areas setting.
 *
 *   --- Style building ---
 *   clampAreaNumber                   - Parses an integer and clamps it to the given bounds, or returns the fallback if not a number.
 *   getAreaBorderWeight               - Returns the category's own border thickness, or the general one when it is empty.
 *   buildAreaFillStyle                - Builds the Leaflet style of the fill shape: invisible stroke, category colour, opacity from transparency.
 *   buildAreaBorderStyle              - Builds the style of the coloured border: colour, weight, no fill, dash and cap from the border style.
 *   getAreaBorderColor                - Returns the priority colour when the option is on and the priority is known, else the category colour.
 *   buildAreaOutlineStyle             - Builds the black outline style, wider than the border; drawn only with the priority option on.
 *   getLineStyleOptions               - Returns dashArray and lineCap for a line style; shared by area borders and links.
 *   getAreaDashArray                  - Returns the dash pattern for dashed or dotted lines scaled on thickness, null for solid.
 *   applyAlertAreasStyle              - Restyles fill, outline and border layers of every drawn area from the current settings.
 *
 *   --- Fill patterns ---
 *   createAreaPatternElement          - Builds an SVG pattern element (lines or dots) for a fill pattern name and colour.
 *   ensureAreaFillPattern             - Adds to the SVG defs the pattern for a name and colour if missing, and returns its id.
 *   applyAreaFillPattern              - Sets the pattern as inline fill on the area path, or removes it for solid fills.
 *
 *   --- Settings (Global Settings) ---
 *   normalizeAreaTransparencyPercent  - Normalizes a transparency value to 0-100, using the default when invalid.
 *   normalizeAreaBorderWeight         - Normalizes a border thickness to 0-50, using the default when invalid.
 *   loadAreaSettings                  - Loads the area settings from the saved global settings and applies style and visibility.
 *   getAreaSettingsToSave             - Returns the area settings object to include in the global settings payload.
 *   fillAreaSettingsForm              - Fills the Global Settings form fields with the current area settings.
 *   applyAreaSettingsFromForm         - Reads and normalizes the form, applies style/visibility changes, returns whether anything changed.
 *
 *   --- Data and sync ---
 *   loadAreaColors                    - Fetches categories, defaults and configured colours from the server and builds the style map.
 *   areaEntryToStyle                  - Converts a server colour entry into a style object with defaults for pattern and border style.
 *   pickAreaStyle                     - Picks the style of the first alert category with a colour, else the unassigned colour style, else null.
 *   buildAreaTooltip                  - Builds the area tooltip (categories, priority, description) with DOM nodes and textContent.
 *   buildAreaKey                      - Builds a JSON key from alert id, shape, geometry, style and priority to detect changed areas.
 *   createAreaShape                   - Creates a Leaflet polygon or circle for an area with the given path options.
 *   createAreaLayer                   - Creates the group of fill, outline and border layers with tooltip and pattern handler.
 *   syncAlertAreas                    - Removes areas no longer returned and adds new ones, comparing by area key.
 *   refreshAlertAreas                 - Fetches the alert areas for the given dates and synchronizes the map; logs errors.
 *
 *   --- Areas Configuration modal ---
 *   areaEntryToRow                    - Converts a server colour entry into a modal row with the isNew flag off.
 *   buildAreaRowsFromEntries          - Builds modal rows from the entries that have a colour.
 *   getAreaRowOrigin                  - Labels a row New, Default (same as packaged values) or Custom.
 *   buildAreaOptionSelect             - Builds a select element from value-label pairs with the selected value and a title.
 *   buildAreaNumberInput              - Builds a number input whose placeholder is the general value used when empty.
 *   parseAreaStyleNumber              - Parses a per-category number, clamped to bounds, or null when empty or invalid.
 *   renderAreaSwatch                  - Draws the row preview as an SVG with fill, pattern and border, replacing the previous one.
 *   updateAreaOriginChip              - Updates the origin chip text and CSS classes (Custom, New) of a row.
 *   buildAreaColorRow                 - Builds the DOM row of a category: select, colour, numbers, selects, origin chip, remove button.
 *   updateAreaColorsSummary           - Updates the row count, the note and the Save button state of the modal.
 *   renderAreaColorRows               - Rebuilds the list of rows keeping the scroll position, and makes selects searchable.
 *   openAreaColorsModal               - Reloads the colours, renders the rows and shows the Areas Configuration modal.
 *   closeAreaColorsModal              - Hides the Areas Configuration modal and the modal mask.
 *   addAreaColorRow                   - Adds an empty new row with the default new colour and scrolls the list to the bottom.
 *   restoreDefaultAreaColors          - Replaces the rows with the packaged default colours; applied only after Save.
 *   saveAreaColorRows                 - Posts the rows to the server, reloads colours, closes the modal and refreshes the areas.
 *   getAreaRowFromElement             - Returns the row object matching the DOM element via its data-index.
 */
"use strict";

// Alert areas (IDMEFv2 Target.Polygon / Target.Circle) drawn below markers and links.

// Between overlayPane (400) and shadowPane (500, links), so entity tooltips win over areas.
const ALERT_AREAS_PANE = "alertAreasPane";
// conf: pane z-index 450: between overlayPane (400) and links pane (500)
const ALERT_AREAS_PANE_Z_INDEX = 450;
// conf: default, minimum and maximum of the area transparency percent and of the border thickness
const DEFAULT_AREA_TRANSPARENCY_PERCENT = 0;
// Only technical bounds: the user chooses the value, the defaults are just a good starting point.
const MIN_AREA_TRANSPARENCY_PERCENT = 0;
const MAX_AREA_TRANSPARENCY_PERCENT = 100;
const DEFAULT_AREA_BORDER_WEIGHT = 2;
const MIN_AREA_BORDER_WEIGHT = 0;
const MAX_AREA_BORDER_WEIGHT = 50;
// With the priority option the border has the colour of the alert priority and a black outline on both sides.
// conf: colour of the black outline around the border
const AREA_OUTLINE_COLOR = "#000000";
const AREA_OUTLINE_WIDTH = 1;
// conf: fill pattern choices offered in the modal
const AREA_FILL_PATTERNS = [
  ["solid", "Solid"], ["diagonal", "Ascendant diagonal"], ["cross", "Cross-hatch"], ["dots", "Dots"],
  ["diagonal-opposite", "Descendant diagonal"], ["horizontal", "Horizontal lines"], ["vertical", "Vertical lines"], ["grid", "Grid"]
];
// conf: border style choices offered in the modal
const AREA_BORDER_STYLES = [["solid", "Solid"], ["dashed", "Dashed"], ["dotted", "Dotted"]];
const AREA_SVG_NAMESPACE = "http://www.w3.org/2000/svg";
// conf: pattern tile size in pixels (8)
const AREA_PATTERN_TILE_SIZE = 8;
const AREA_SWATCH_WIDTH = 48;
const AREA_SWATCH_HEIGHT = 34;
const AREA_SWATCH_MAX_BORDER = 6;
let areaSwatchPatternCounter = 0;

// ui: Global Settings > Alert Areas > Area transparency
let areaTransparencyPercent = DEFAULT_AREA_TRANSPARENCY_PERCENT;
// ui: Global Settings > Alert Areas > Area border thickness
let areaBorderWeight = DEFAULT_AREA_BORDER_WEIGHT;
// ui: Global Settings > Show alert areas
let showAlertAreas = true;
// ui: Global Settings > Alert Areas > Area border colour by alert priority
let areaBorderByPriority = true;
let alertAreasGroup = null;
let alertAreaLayers = new Map();
let areaStyleByCategory = new Map();
let areaUnassignedColor = null;
let areaCategories = [];
let areaDefaultColors = [];
let areaColorEntries = [];
let areaColorRows = [];
let areaColorsSaving = false;

// conf: colour given to a newly added category row
const NEW_AREA_ROW_COLOR = "#3498DB";


function createAlertAreasPane() {
  if (!map.getPane(ALERT_AREAS_PANE)) {
    map.createPane(ALERT_AREAS_PANE).style.zIndex = ALERT_AREAS_PANE_Z_INDEX;
  }
  if (!alertAreasGroup) {
    alertAreasGroup = L.layerGroup();
    applyAlertAreasVisibility();
  }
}


// A whole number brought inside the bounds; fallback when the text is not a number.
function clampAreaNumber(rawValue, minimum, maximum, fallback) {
  const parsedValue = parseInt(rawValue, 10);
  if (!Number.isInteger(parsedValue)) return fallback;
  return Math.min(maximum, Math.max(minimum, parsedValue));
}


function normalizeAreaTransparencyPercent(value) {
  return clampAreaNumber(value, MIN_AREA_TRANSPARENCY_PERCENT, MAX_AREA_TRANSPARENCY_PERCENT, DEFAULT_AREA_TRANSPARENCY_PERCENT);
}


function normalizeAreaBorderWeight(value) {
  return clampAreaNumber(value, MIN_AREA_BORDER_WEIGHT, MAX_AREA_BORDER_WEIGHT, DEFAULT_AREA_BORDER_WEIGHT);
}


// An area is three shapes, from bottom to top: fill, black outline, coloured border.
// Own values of the category win; an empty value uses the general one of Global Settings.
function getAreaBorderWeight(style) {
  return style.border ?? areaBorderWeight;
}


// The invisible stroke is as wide as the outline, so that the tooltip also shows on the border.
function buildAreaFillStyle(style) {
  return {
    opacity: 0,
    weight: getAreaBorderWeight(style) + 2 * AREA_OUTLINE_WIDTH,
    fillColor: style.color,
    fillOpacity: (100 - (style.transparency ?? areaTransparencyPercent)) / 100
  };
}


function buildAreaBorderStyle(style, borderColor) {
  const borderWeight = getAreaBorderWeight(style);
  return {
    color: borderColor,
    weight: borderWeight,
    stroke: borderWeight > 0,
    fill: false,
    ...getLineStyleOptions(style.borderStyle, borderWeight)
  };
}


// Border colour: the alert priority when the option is on (the category colour when the priority is unknown).
function getAreaBorderColor(style, priority) {
  if (!areaBorderByPriority) return style.color;
  // conf: priority border colours come from PRIORITY_ICON_COLORS
  return PRIORITY_ICON_COLORS[(priority ?? "").toString().trim().toLowerCase()] || style.color;
}


// Black line over the fill and under the border, wider by AREA_OUTLINE_WIDTH on each side; same dash pattern as the border.
function buildAreaOutlineStyle(style) {
  const borderWeight = getAreaBorderWeight(style);
  return {
    color: AREA_OUTLINE_COLOR,
    weight: borderWeight + 2 * AREA_OUTLINE_WIDTH,
    stroke: areaBorderByPriority && borderWeight > 0,
    fill: false,
    ...getLineStyleOptions(style.borderStyle, borderWeight)
  };
}


// With round line caps a dash of length 1 is drawn as a dot as wide as the border.
// Dash pattern and line cap of a line style; shared by the area borders and the links.
function getLineStyleOptions(lineStyle, lineWeight) {
  return {
    dashArray: getAreaDashArray(lineStyle, lineWeight),
    // conf: dashed lines use butt caps, others round
    lineCap: lineStyle === "dashed" ? "butt" : "round"
  };
}


function getAreaDashArray(borderStyle, borderWeight) {
  // conf: dash lengths scale with thickness: minimum 8 dash, 6 gap
  if (borderStyle === "dashed") return `${Math.max(borderWeight * 4, 8)} ${Math.max(borderWeight * 3, 6)}`;
  // conf: dotted lines: dot of length 1, gap at least 4
  if (borderStyle === "dotted") return `1 ${Math.max(borderWeight * 2, 4)}`;
  return null;
}


function createAreaPatternElement(patternName, color, patternId) {
  const pattern = document.createElementNS(AREA_SVG_NAMESPACE, "pattern");
  pattern.setAttribute("id", patternId);
  pattern.setAttribute("patternUnits", "userSpaceOnUse");
  pattern.setAttribute("width", AREA_PATTERN_TILE_SIZE);
  pattern.setAttribute("height", AREA_PATTERN_TILE_SIZE);

  const middle = AREA_PATTERN_TILE_SIZE / 2;
  const addLine = (x1, y1, x2, y2, strokeWidth) => {
    const line = document.createElementNS(AREA_SVG_NAMESPACE, "line");
    Object.entries({ x1, y1, x2, y2, stroke: color, "stroke-width": strokeWidth }).forEach(([name, value]) => line.setAttribute(name, value));
    pattern.appendChild(line);
  };

  switch (patternName) {
    case "diagonal":
      pattern.setAttribute("patternTransform", "rotate(45)");
      // conf: pattern line widths (2 or 3 px) are fixed in code
      addLine(middle, 0, middle, AREA_PATTERN_TILE_SIZE, 3);
      break;
    case "diagonal-opposite":
      pattern.setAttribute("patternTransform", "rotate(-45)");
      addLine(middle, 0, middle, AREA_PATTERN_TILE_SIZE, 3);
      break;
    case "cross":
      pattern.setAttribute("patternTransform", "rotate(45)");
      addLine(middle, 0, middle, AREA_PATTERN_TILE_SIZE, 2);
      addLine(0, middle, AREA_PATTERN_TILE_SIZE, middle, 2);
      break;
    case "horizontal":
      addLine(0, middle, AREA_PATTERN_TILE_SIZE, middle, 3);
      break;
    case "vertical":
      addLine(middle, 0, middle, AREA_PATTERN_TILE_SIZE, 3);
      break;
    case "grid":
      addLine(middle, 0, middle, AREA_PATTERN_TILE_SIZE, 2);
      addLine(0, middle, AREA_PATTERN_TILE_SIZE, middle, 2);
      break;
    default: {
      const dot = document.createElementNS(AREA_SVG_NAMESPACE, "circle");
      // conf: pattern dot radius (2 px)
      Object.entries({ cx: middle, cy: middle, r: 2, fill: color }).forEach(([name, value]) => dot.setAttribute(name, value));
      pattern.appendChild(dot);
    }
  }
  return pattern;
}


// One pattern per name and colour, defined once in the SVG of the areas pane and shared by the areas.
function ensureAreaFillPattern(svgRoot, patternName, color) {
  const patternId = `area-pattern-${patternName}-${color.replace("#", "").toLowerCase()}`;
  if (svgRoot.querySelector(`#${patternId}`)) return patternId;

  let definitions = svgRoot.querySelector("defs.area-patterns");
  if (!definitions) {
    definitions = document.createElementNS(AREA_SVG_NAMESPACE, "defs");
    definitions.setAttribute("class", "area-patterns");
    svgRoot.insertBefore(definitions, svgRoot.firstChild);
  }
  definitions.appendChild(createAreaPatternElement(patternName, color, patternId));
  return patternId;
}


// The fill is set as an inline style so that Leaflet restyling does not remove it; the path is new at every add.
function applyAreaFillPattern(layer) {
  const pathElement = layer.getElement && layer.getElement();
  if (!pathElement || !pathElement.ownerSVGElement) return;

  const style = layer.areaStyle;
  if (style.fillPattern === "solid") {
    pathElement.style.removeProperty("fill");
    return;
  }
  const patternId = ensureAreaFillPattern(pathElement.ownerSVGElement, style.fillPattern, style.color);
  pathElement.style.fill = `url(#${patternId})`;
}


function applyAlertAreasStyle() {
  alertAreaLayers.forEach(entry => {
    entry.mainLayer.setStyle(buildAreaFillStyle(entry.areaStyle));
    entry.outlineLayer.setStyle(buildAreaOutlineStyle(entry.areaStyle));
    entry.borderLayer.setStyle(buildAreaBorderStyle(entry.areaStyle, getAreaBorderColor(entry.areaStyle, entry.priority)));
  });
}


function applyAlertAreasVisibility() {
  if (!alertAreasGroup) return;
  if (showAlertAreas && !map.hasLayer(alertAreasGroup)) {
    alertAreasGroup.addTo(map);
  } else if (!showAlertAreas && map.hasLayer(alertAreasGroup)) {
    map.removeLayer(alertAreasGroup);
  }
}


function loadAreaSettings(globalSettings) {
  areaTransparencyPercent = normalizeAreaTransparencyPercent(globalSettings.area_transparency);
  areaBorderWeight = normalizeAreaBorderWeight(globalSettings.area_border_weight);
  showAlertAreas = globalSettings.show_alert_areas ?? true;
  areaBorderByPriority = globalSettings.area_border_by_priority ?? true;
  applyAlertAreasStyle();
  applyAlertAreasVisibility();
}


function getAreaSettingsToSave() {
  return {
    area_transparency: areaTransparencyPercent,
    area_border_weight: areaBorderWeight,
    show_alert_areas: showAlertAreas,
    area_border_by_priority: areaBorderByPriority
  };
}


function fillAreaSettingsForm() {
  $("#show-alert-areas").prop("checked", showAlertAreas);
  $("#area-border-by-priority").prop("checked", areaBorderByPriority);
  $("#area-transparency-input").val(areaTransparencyPercent);
  $("#area-border-input").val(areaBorderWeight);
}


// Reads the settings form and applies the changes; an invalid value is replaced by the default in the form too.
function applyAreaSettingsFromForm() {
  const newTransparencyPercent = normalizeAreaTransparencyPercent($("#area-transparency-input").val());
  const newBorderWeight = normalizeAreaBorderWeight($("#area-border-input").val());
  const newShowAreas = $("#show-alert-areas").is(":checked");
  const newBorderByPriority = $("#area-border-by-priority").is(":checked");
  $("#area-transparency-input").val(newTransparencyPercent);
  $("#area-border-input").val(newBorderWeight);

  const styleChanged = newTransparencyPercent !== areaTransparencyPercent || newBorderWeight !== areaBorderWeight
    || newBorderByPriority !== areaBorderByPriority;
  const visibilityChanged = newShowAreas !== showAlertAreas;
  areaTransparencyPercent = newTransparencyPercent;
  areaBorderWeight = newBorderWeight;
  showAlertAreas = newShowAreas;
  areaBorderByPriority = newBorderByPriority;

  if (styleChanged) applyAlertAreasStyle();
  if (visibilityChanged) applyAlertAreasVisibility();
  return styleChanged || visibilityChanged;
}


async function loadAreaColors() {
  try {
    const response = await fetchAreaColors();
    if (!response || response.status !== "success") return;

    areaUnassignedColor = response.unassigned_color || null;
    areaCategories = response.categories || [];
    areaDefaultColors = response.defaults || [];
    areaColorEntries = response.colors || [];
    areaStyleByCategory = new Map(areaColorEntries.filter(entry => entry.color).map(entry => [entry.category, areaEntryToStyle(entry)]));
  } catch (error) {
    console.error("Area colours fetch failed", error);
  }
}


function areaEntryToStyle(entry) {
  return {
    color: String(entry.color).toUpperCase(),
    transparency: entry.transparency ?? null,
    border: entry.border ?? null,
    fillPattern: entry.fill_pattern || "solid",
    borderStyle: entry.border_style || "solid"
  };
}


// The first category of the alert that has a colour wins; none means the unassigned colour, with the general style.
function pickAreaStyle(categories) {
  const matchingCategory = (categories || []).find(category => areaStyleByCategory.has(category));
  if (matchingCategory) return areaStyleByCategory.get(matchingCategory);
  return areaUnassignedColor ? areaEntryToStyle({ color: areaUnassignedColor }) : null;
}


// Built with DOM nodes: category and description come from the alert and are never parsed as HTML.
function buildAreaTooltip(area) {
  const tooltipElement = document.createElement("div");
  tooltipElement.className = "area-tooltip";

  const categoriesLine = document.createElement("div");
  categoriesLine.className = "area-tooltip-categories";
  categoriesLine.textContent = (area.categories || []).join(", ") || "Unknown category";
  tooltipElement.appendChild(categoriesLine);

  if (area.priority) {
    const priorityLine = document.createElement("div");
    priorityLine.textContent = "Priority: " + area.priority;
    tooltipElement.appendChild(priorityLine);
  }

  if (area.description) {
    const descriptionLine = document.createElement("div");
    descriptionLine.textContent = area.description;
    tooltipElement.appendChild(descriptionLine);
  }
  return tooltipElement;
}


function buildAreaKey(area, style) {
  const geometry = area.shape === "polygon" ? area.points : [area.center, area.radius_m];
  return JSON.stringify([area.alert_id, area.shape, geometry, style, area.priority]);
}


function createAreaShape(area, pathOptions) {
  return area.shape === "polygon"
    ? L.polygon(area.points, pathOptions)
    : L.circle(area.center, { ...pathOptions, radius: area.radius_m });
}


// Only the fill shape is interactive (tooltip); the outline and the border let the mouse through.
function createAreaLayer(area, style) {
  const mainLayer = createAreaShape(area, { pane: ALERT_AREAS_PANE, ...buildAreaFillStyle(style) });
  const outlineLayer = createAreaShape(area, { pane: ALERT_AREAS_PANE, interactive: false, ...buildAreaOutlineStyle(style) });
  const borderLayer = createAreaShape(area, { pane: ALERT_AREAS_PANE, interactive: false, ...buildAreaBorderStyle(style, getAreaBorderColor(style, area.priority)) });

  mainLayer.areaStyle = style;
  // conf: area tooltip is sticky (follows the mouse)
  mainLayer.bindTooltip(buildAreaTooltip(area), { sticky: true });
  mainLayer.on("add", () => applyAreaFillPattern(mainLayer));

  const areaGroup = L.layerGroup([mainLayer, outlineLayer, borderLayer]);
  Object.assign(areaGroup, { mainLayer, outlineLayer, borderLayer, areaStyle: style, priority: area.priority });
  return areaGroup;
}

// Same approach as the drones: areas no longer returned are removed, new ones are added on top.
function syncAlertAreas(areas) {
  const currentKeys = new Set();
  const areasToAdd = [];

  (areas || []).forEach(area => {
    const style = pickAreaStyle(area.categories);
    if (!style) return;

    const areaKey = buildAreaKey(area, style);
    currentKeys.add(areaKey);
    if (!alertAreaLayers.has(areaKey)) areasToAdd.push({ areaKey, area, style });
  });

  alertAreaLayers.forEach((layer, areaKey) => {
    if (!currentKeys.has(areaKey)) {
      alertAreasGroup.removeLayer(layer);
      alertAreaLayers.delete(areaKey);
    }
  });

  areasToAdd.forEach(({ areaKey, area, style }) => {
    if (alertAreaLayers.has(areaKey)) return;
    const layer = createAreaLayer(area, style);
    alertAreasGroup.addLayer(layer);
    alertAreaLayers.set(areaKey, layer);
  });
}


async function refreshAlertAreas(dates) {
  try {
    const response = await fetchAlertAreasBulk(dates);
    if (response && response.status === "success") {
      syncAlertAreas(response.data || []);
    }
  } catch (error) {
    console.error("Alert areas fetch failed", error);
  }
}


// ---- "Alert areas" modal: one row per category with its colour and style ----

function areaEntryToRow(entry) {
  const style = areaEntryToStyle(entry);
  return { category: entry.category, ...style, isNew: false };
}


function buildAreaRowsFromEntries(entries) {
  return entries.filter(entry => entry.color).map(areaEntryToRow);
}


// New = added in this session; Default = same values as the packaged ones; Custom = anything else.
function getAreaRowOrigin(row) {
  if (row.isNew) return "New";
  const defaultEntry = areaDefaultColors.find(entry => entry.category === row.category);
  if (!defaultEntry) return "Custom";

  const defaultRow = areaEntryToRow(defaultEntry);
  const isSameAsDefault = ["color", "transparency", "border", "fillPattern", "borderStyle"].every(field => defaultRow[field] === row[field]);
  return isSameAsDefault ? "Default" : "Custom";
}


function buildAreaOptionSelect(cssClass, options, selectedValue, title) {
  const select = $("<select></select>").addClass("modal-input " + cssClass).attr("title", title);
  options.forEach(([value, label]) => select.append($("<option></option>").val(value).text(label)));
  return select.val(selectedValue);
}


// Empty means "use the general value of Global Settings", shown as the placeholder.
function buildAreaNumberInput(cssClass, value, minimum, maximum, generalValue, title) {
  return $('<input type="number" step="1">').addClass("modal-input " + cssClass)
    .attr({ min: minimum, max: maximum, placeholder: generalValue, title: title })
    .val(value ?? "");
}


// Empty or not a number means "use the general value"; a number outside the bounds is brought inside them.
function parseAreaStyleNumber(rawValue, minimum, maximum) {
  return clampAreaNumber(rawValue, minimum, maximum, null);
}


// Draws the row preview like the map does: fill with transparency and pattern, then the border at full opacity.
// Empty transparency or border use the general values; the border is capped so it fits in the small square.
function renderAreaSwatch(swatchElement, row) {
  const transparency = row.transparency ?? areaTransparencyPercent;
  const borderWeight = Math.min(row.border ?? areaBorderWeight, AREA_SWATCH_MAX_BORDER);

  const svg = document.createElementNS(AREA_SVG_NAMESPACE, "svg");
  svg.setAttribute("width", AREA_SWATCH_WIDTH);
  svg.setAttribute("height", AREA_SWATCH_HEIGHT);

  let fill = row.color;
  if (row.fillPattern !== "solid") {
    const patternId = "area-swatch-pattern-" + (++areaSwatchPatternCounter);
    const definitions = document.createElementNS(AREA_SVG_NAMESPACE, "defs");
    definitions.appendChild(createAreaPatternElement(row.fillPattern, row.color, patternId));
    svg.appendChild(definitions);
    fill = `url(#${patternId})`;
  }

  const fillRectangle = document.createElementNS(AREA_SVG_NAMESPACE, "rect");
  Object.entries({ x: 0, y: 0, width: AREA_SWATCH_WIDTH, height: AREA_SWATCH_HEIGHT, fill, "fill-opacity": (100 - transparency) / 100 })
    .forEach(([name, value]) => fillRectangle.setAttribute(name, value));
  svg.appendChild(fillRectangle);

  if (borderWeight > 0) {
    const lineStyle = getLineStyleOptions(row.borderStyle, borderWeight);
    const borderRectangle = document.createElementNS(AREA_SVG_NAMESPACE, "rect");
    Object.entries({
      x: borderWeight / 2, y: borderWeight / 2, width: AREA_SWATCH_WIDTH - borderWeight, height: AREA_SWATCH_HEIGHT - borderWeight,
      fill: "none", stroke: row.color, "stroke-width": borderWeight, "stroke-linecap": lineStyle.lineCap
    }).forEach(([name, value]) => borderRectangle.setAttribute(name, value));
    if (lineStyle.dashArray) borderRectangle.setAttribute("stroke-dasharray", lineStyle.dashArray);
    svg.appendChild(borderRectangle);
  }

  swatchElement.querySelector("svg")?.remove();
  swatchElement.insertBefore(svg, swatchElement.firstChild);
}


function updateAreaOriginChip(chipElement, row) {
  const origin = getAreaRowOrigin(row);
  chipElement.text(origin).attr("class", "icon-chip area-origin-chip")
    .toggleClass("icon-chip-active", origin === "Custom")
    .toggleClass("icon-chip-new", origin === "New");
}


function buildAreaColorRow(row, index, usedCategories) {
  const categorySelect = $('<select class="modal-input area-category-select"></select>');
  if (!row.category) categorySelect.append($("<option></option>").val("").text("\u2014 choose a category \u2014"));
  areaCategories.forEach(category => {
    const option = $("<option></option>").val(category).text(category);
    if (usedCategories.has(category) && category !== row.category) {
      option.prop("disabled", true).text(category + " (already in the list)");
    }
    categorySelect.append(option);
  });
  categorySelect.val(row.category);

  const swatch = $('<span class="area-swatch" title="Click to change the colour"></span>').append(
    $('<input type="color" class="area-color-input" aria-label="Colour">').val(row.color.toLowerCase())
  );
  renderAreaSwatch(swatch[0], row);
  const colorCell = $('<span class="area-colour-cell"></span>').append(
    swatch,
    $('<span class="area-hex"></span>').text(row.color)
  );
  const originChip = $("<span></span>");
  updateAreaOriginChip(originChip, row);

  return $('<div class="icon-bulk-row"></div>').attr("data-index", index).append(
    $('<div class="icon-bulk-row-main area-grid"></div>').append(
      $('<span class="icon-bulk-number"></span>').text(index + 1),
      categorySelect,
      colorCell,
      buildAreaNumberInput("area-transparency-cell", row.transparency, MIN_AREA_TRANSPARENCY_PERCENT, MAX_AREA_TRANSPARENCY_PERCENT, areaTransparencyPercent,
        `Transparency (%), from ${MIN_AREA_TRANSPARENCY_PERCENT} (solid) to ${MAX_AREA_TRANSPARENCY_PERCENT} (invisible). Empty: the general value of Global Settings`),
      buildAreaNumberInput("area-border-cell", row.border, MIN_AREA_BORDER_WEIGHT, MAX_AREA_BORDER_WEIGHT, areaBorderWeight,
        `Border thickness, from ${MIN_AREA_BORDER_WEIGHT} to ${MAX_AREA_BORDER_WEIGHT}. Empty: the general value of Global Settings`),
      buildAreaOptionSelect("area-fill-pattern-select", AREA_FILL_PATTERNS, row.fillPattern, "Fill pattern"),
      buildAreaOptionSelect("area-border-style-select", AREA_BORDER_STYLES, row.borderStyle, "Border style"),
      $("<span></span>").append(originChip),
      $('<button type="button" class="btn btn-danger area-row-remove" title="Remove row">X</button>')
    )
  );
}


function updateAreaColorsSummary() {
  const newCount = areaColorRows.filter(row => row.isNew).length;
  const rowCount = areaColorRows.length;
  const summaryText = rowCount + (rowCount === 1 ? " category" : " categories") + (newCount ? " (" + newCount + " new)" : "");
  $("#area-colors-summary").text(summaryText);

  const hasIncompleteRow = areaColorRows.some(row => !row.category);
  $("#save-area-colors-button").prop("disabled", areaColorsSaving || hasIncompleteRow);
  $("#area-colors-note").text(hasIncompleteRow
    ? "Choose a category for every new row, or remove it."
    : "Categories without a row are drawn in grey. The first category of an alert that has a colour wins. An empty Transparency or Border uses the general value.");
}


function renderAreaColorRows() {
  const body = $("#area-colors-body");
  const scrollPosition = body.scrollTop();
  const usedCategories = new Set(areaColorRows.map(row => row.category).filter(Boolean));
  const list = $("#area-colors-list").empty();
  areaColorRows.forEach((row, index) => list.append(buildAreaColorRow(row, index, usedCategories)));
  list.find(".area-category-select").toArray().forEach(selectElement => makeSelectSearchable($(selectElement), "#area-colors-modal"));
  body.attr("data-empty", areaColorRows.length ? "false" : "true").scrollTop(scrollPosition);
  updateAreaColorsSummary();
}


async function openAreaColorsModal() {
  await loadAreaColors();
  areaColorRows = buildAreaRowsFromEntries(areaColorEntries);
  renderAreaColorRows();
  initializeDraggableModals();
  $("#area-colors-modal").css("display", "flex");
  centerModal($("#area-colors-modal"));
  $("#modal-mask").css("display", "flex");
}


function closeAreaColorsModal() {
  $("#area-colors-modal").css("display", "none");
  $("#modal-mask").css("display", "none");
}


function addAreaColorRow() {
  areaColorRows.push({ category: "", color: NEW_AREA_ROW_COLOR, transparency: null, border: null, fillPattern: "solid", borderStyle: "solid", isNew: true });
  renderAreaColorRows();
  $("#area-colors-body").scrollTop($("#area-colors-body")[0].scrollHeight);
}


function restoreDefaultAreaColors() {
  areaColorRows = buildAreaRowsFromEntries(areaDefaultColors);
  renderAreaColorRows();
}


async function saveAreaColorRows() {
  const rowsToSave = areaColorRows.map(row => ({
    category: row.category,
    color: row.color,
    transparency: row.transparency,
    border: row.border,
    fill_pattern: row.fillPattern,
    border_style: row.borderStyle
  }));
  areaColorsSaving = true;
  updateAreaColorsSummary();

  try {
    const response = await postAreaColorRows(rowsToSave);
    if (!response || response.status !== "success") {
      alert("Could not save the area colours: " + ((response && response.message) || "unknown error"));
      return;
    }

    await loadAreaColors();
    closeAreaColorsModal();
    const dates = await getMacroDates();
    if (dates) await refreshAlertAreas(dates);
  } catch (error) {
    console.error("Area colours save failed", error);
    alert("Could not save the area colours.");
  } finally {
    areaColorsSaving = false;
    updateAreaColorsSummary();
  }
}


function getAreaRowFromElement(element) {
  return areaColorRows[Number($(element).closest(".icon-bulk-row").attr("data-index"))];
}


$(document).off(".areaColors")
  .on("change.areaColors", ".area-category-select", function () {
    const row = getAreaRowFromElement(this);
    if (!row) return;
    row.category = $(this).val();
    renderAreaColorRows();
  })
  .on("input.areaColors", ".area-color-input", function () {
    const row = getAreaRowFromElement(this);
    if (!row) return;
    row.color = String($(this).val()).toUpperCase();
    const rowElement = $(this).closest(".icon-bulk-row");
    rowElement.find(".area-hex").text(row.color);
    renderAreaSwatch(rowElement.find(".area-swatch")[0], row);
    updateAreaOriginChip(rowElement.find(".area-origin-chip"), row);
  })
  .on("change.areaColors", ".area-transparency-cell, .area-border-cell, .area-fill-pattern-select, .area-border-style-select", function () {
    const row = getAreaRowFromElement(this);
    if (!row) return;
    const cell = $(this);
    if (cell.hasClass("area-transparency-cell")) {
      row.transparency = parseAreaStyleNumber(cell.val(), MIN_AREA_TRANSPARENCY_PERCENT, MAX_AREA_TRANSPARENCY_PERCENT);
      cell.val(row.transparency ?? "");
    } else if (cell.hasClass("area-border-cell")) {
      row.border = parseAreaStyleNumber(cell.val(), MIN_AREA_BORDER_WEIGHT, MAX_AREA_BORDER_WEIGHT);
      cell.val(row.border ?? "");
    } else if (cell.hasClass("area-fill-pattern-select")) {
      row.fillPattern = cell.val();
    } else {
      row.borderStyle = cell.val();
    }
    const rowElement = $(this).closest(".icon-bulk-row");
    renderAreaSwatch(rowElement.find(".area-swatch")[0], row);
    updateAreaOriginChip(rowElement.find(".area-origin-chip"), row);
  })
  .on("click.areaColors", ".area-row-remove", function () {
    const row = getAreaRowFromElement(this);
    if (!row) return;
    areaColorRows.splice(areaColorRows.indexOf(row), 1);
    renderAreaColorRows();
  })
  .on("click.areaColors", "#add-area-row-button", addAreaColorRow)
  .on("click.areaColors", "#restore-area-defaults-button", restoreDefaultAreaColors)
  .on("click.areaColors", "#cancel-area-colors-button", closeAreaColorsModal)
  .on("click.areaColors", "#save-area-colors-button", saveAreaColorRows);
