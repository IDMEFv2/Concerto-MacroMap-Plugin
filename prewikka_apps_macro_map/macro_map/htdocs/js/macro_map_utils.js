/*
 * File: macro_map_utils.js
 *
 * Purpose: small helpers of the Macro Map: alert counters and signatures, colour rules, badge and name positions,
 * value parsing, the Add of a use case, drawing text formats and HTML escaping. Most are pure; the ones that read
 * globals of other files say so below.
 *
 * Loaded by templates/macro_map.mak second, after macro_map_icons.js and before macro_map_api.js. It uses at
 * call time: moment, mapEntities, dbIcons, iconBindingIndex, alertDisplaySize, nameDisplaySize and
 * MAP_LAYER_CONFIGS (macro_map.js).
 *
 * Comments in this file: "conf:" marks a value that is changed only in the code.
 *
 * Functions, grouped by area (inside a group, in the order of the file):
 *
 *   --- Priority colours and ids ---
 *   resolveRelatedMarkerColor   - Colour of a Source or Target marker: alert priority for the latest position, grey for history.
 *   generateId                  - Generates a random UUID v4 string used as rule id.
 *   normalizeMacroEntityKey     - Trims an entity name to the key used to match alerts.
 *
 *   --- Alerts: counts, signatures and text ---
 *   countAlerts                 - Counts the alert rows of a given severity (index 1 of each row).
 *   buildAlertsSignature        - Builds a stable text signature of the alert rows, to detect whether they changed.
 *   buildAlertDescriptionCache  - Collects the non-empty descriptions (index 3 of each row) into a list and one text for the regex rules.
 *   buildMainIconSignature      - Signature of what the main icon shows (type, id, size, nationality, rule colour).
 *   buildBadgeIconSignature     - Signature of what the alert badge shows (position, counters, font size; reads alertDisplaySize).
 *   buildNameIconSignature      - Signature of what the name label shows (name, position, visibility; reads nameDisplaySize).
 *   buildTooltipSignature       - Signature of what the tooltip shows (name, location, nationality, counters, alert text).
 *   convertMacroToISO           - Converts a UTC date string to "YYYY-MM-DD HH:mm:ss.SSSSSS+00:00" with moment.
 *
 *   --- Colour rules ---
 *   escapeRegexLiteral          - Escapes the regex special characters of a text.
 *   compileContainsRegex        - Builds a case-insensitive "contains" regex from a text, optionally whole word; null if empty.
 *   computePerc                 - Computes the High, Medium and Low percentages of an entity from its counters.
 *   createDefaultRules          - Returns a copy of DEFAULT_ICON_RULES with a new id for each rule.
 *   evaluateRule                - Evaluates one rule of an entity and returns { matched, color }; dispatches by rule type.
 *   evaluatePercentageRule      - Checks a percentage rule (metric, operator, value) against the entity counters.
 *   evaluateRegexRule           - Checks a regex rule against the text of the entity alert descriptions.
 *   resolveColorByRules         - Returns the colour of the first rule that matches the entity, or null.
 *   getColor                    - Returns the rule colour of the entity with the given id on the map, black if none.
 *
 *   --- Badge and name positions, map layer ---
 *   getBadgePosClass            - Returns the CSS class of the alert badge position (Up, Down, Left, Right).
 *   getNameBadgePosClass        - Returns the CSS class of the name label position; moves it if it would overlap the badge.
 *   normalizeMapLayerKey        - Returns a valid map layer key (reads MAP_LAYER_CONFIGS), "osm" if unknown.
 *
 *   --- Parsing of values from alerts and CSV ---
 *   parseArrayish               - Parses a list given as an array, JSON text or text with single quotes; null if impossible.
 *   parseGeoPoint               - Reads a { lat, lng } point from a geolocation value (list or "lat,lng" text).
 *   parseLatLngString           - Reads a { lat, lng } point from a "lat,lng" text; null if invalid.
 *   parseTimeMs                 - Converts a number or date text to milliseconds; null if invalid.
 *   findBoundIconName           - Returns the first icon bound to one of the alert categories for a role (reads iconBindingIndex and dbIcons).
 *   formatEntityCoordinates     - Formats "lat, lng" and the altitude in metres, if present, for the tooltip.
 *
 *   --- Add of a use case ---
 *   isSameMapEntity             - Tells whether an incoming asset is the same entity as one on the map (EntityName and coordinates).
 *   planAddAssets               - Splits incoming assets into replacements and additions, renumbering taken Numbers and LinksTo.
 *   joinLimitedItems            - Joins up to ADD_MESSAGE_MAX_ITEMS names, then "and N more".
 *   describeAssetForMessage     - Writes an asset as "name (#number)" for the result message.
 *   buildAddResultMessage       - Builds the multi-line result message of Add (added, replaced, renumbered, ignored columns).
 *
 *   --- Polygon drawing and focus mode ---
 *   formatPolygon               - Writes points as the IDMEFv2 Target.Polygon text: "lat,lon" pairs, first point repeated at the end.
 *   formatPoint                 - Writes one point as the IDMEFv2 position "lat,lon".
 *   formatDrawing               - One point gives a position, three or more a polygon.
 *   distanceInPixels            - Distance in pixels between two screen points.
 *   countOtherEntitiesInBounds  - Counts the entities, other than the focused one, inside the visible map area.
 *
 *   --- Security of HTML text ---
 *   escapeHtml                  - Escapes text coming from the CSV or the alerts before it is put into an HTML string.
 *   getFlagFileCode             - Flag file name for a nationality (letters, digits, "-", "_"), or null.
 */
"use strict";

// Helpers without DOM access, AJAX calls or state changes; some read globals of macro_map.js (listed in the header).

// conf: colour rules given to every new entity: High >= 20% red, Medium >= 30% yellow, Low >= 0% green
const DEFAULT_ICON_RULES = [
  {
    ruleType: "percentage",
    metric: "high",
    operator: ">=",
    value: 20,
    color: "#FE0000"
  },
  {
    ruleType: "percentage",
    metric: "medium",
    operator: ">=",
    value: 30,
    color: "#f0ad4e"
  },
  {
    ruleType: "percentage",
    metric: "low",
    operator: ">=",
    value: 0,
    color: "#5cb85c"
  }
];


// conf: colour of each alert priority (icons, borders, Source and Target markers)
const PRIORITY_ICON_COLORS = {
  high: "#FE0000",
  medium: "#f0ad4e",
  low: "#5cb85c",
  info: "#5bc0de"
};


// Latest position: colour of the alert priority (default colour if missing); history: grey.
// conf: grey of the history markers when the config has no historyColor.
function resolveRelatedMarkerColor(config, isLatest, priority) {
  if (!isLatest) return config.historyColor || "#888888";
  return PRIORITY_ICON_COLORS[(priority ?? "").toString().trim().toLowerCase()] || config.color;
}


function generateId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}


function normalizeMacroEntityKey(value) {
  return (value ?? "").toString().trim();
}


function countAlerts(array, severity) {
  let count = 0;

  array.forEach(alert => {
    if (alert[1] == severity) {
      count++;
    }
  })
  return count;
}


function buildAlertsSignature(alertRows) {
  if (!Array.isArray(alertRows) || alertRows.length === 0) return "";

  const normalizedRows = alertRows.map(row => {
    if (Array.isArray(row)) {
      return row.map(value => value == null ? "" : String(value)).join("||");
    }

    if (row && typeof row === "object") {
      return Object.keys(row)
        .sort()
        .map(key => `${key}:${row[key] == null ? "" : String(row[key])}`)
        .join("||");
    }

    return String(row);
  });

  normalizedRows.sort();
  return normalizedRows.join("##");
}


function buildAlertDescriptionCache(rows) {
  const descriptions = [];

  (rows || []).forEach(r => {
    const desc = (r && r.length >= 4) ? r[3] : null;
    if (desc != null) {
      const s = desc.toString().trim();
      if (s) descriptions.push(s);
    }
  });

  return {
    alert_descriptions: descriptions,
    alert_text: descriptions.join(" \n ")
  };
}

// Functions to manage related icons


function buildMainIconSignature(obj) {
  const fillColor = resolveColorByRules(obj) || "black";

  return [
    obj.iconType,
    obj.id,
    obj.marker_size,
    obj.nationality,
    fillColor
  ].join("|");
}


function buildBadgeIconSignature(obj) {
  return [
    obj.marker_size,
    obj.display_position,
    obj.name_position,
    obj.display_visible,
    obj.a_high || 0,
    obj.a_medium || 0,
    obj.a_low || 0,
    obj.a_info || 0,
    alertDisplaySize
  ].join("|");
}


function buildNameIconSignature(obj) {
  return [
    obj.marker_size,
    obj.name,
    obj.display_position,
    obj.name_position,
    obj.name_visible,
    nameDisplaySize
  ].join("|");
}


function buildTooltipSignature(obj) {
  return [
    obj.name,
    obj.location,
    obj.nationality,
    obj.a_high || 0,
    obj.a_medium || 0,
    obj.a_low || 0,
    obj.a_info || 0,
    obj.alert_text || ""
  ].join("|");
}


function convertMacroToISO(dateStr) {
  var dt = moment.utc(dateStr, "YYYY-MM-DD HH:mm:ssZ");
  return dt.format("YYYY-MM-DD HH:mm:ss.SSSSSS+00:00");
}
// -------


function escapeRegexLiteral(text) {
  return (text ?? "").toString().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}


function compileContainsRegex(userText, matchWholeWord = false) {
  const raw = (userText ?? "").toString().trim();
  if (!raw) return null;

  const safe = escapeRegexLiteral(raw);

  const pattern = matchWholeWord ? `\\b${safe}\\b` : safe;
  return new RegExp(pattern, "i");
}


function computePerc(entity) {
  const a_high = Number(entity.a_high || 0);
  const a_medium = Number(entity.a_medium || 0);
  const a_low = Number(entity.a_low || 0);

  const sum = a_high + a_medium + a_low;

  if (sum <= 0) {
    return { sum: 0, high: 0, medium: 0, low: 0 };
  }

  return {
    sum,
    high: (a_high / sum) * 100,
    medium: (a_medium / sum) * 100,
    low: (a_low / sum) * 100
  };
}


function createDefaultRules() {
  return structuredClone(DEFAULT_ICON_RULES).map(r => ({
    ...r,
    ruleId: generateId()
  }));
}


function getBadgePosClass(badge_position) {
  switch (badge_position) {
    case "Up": return "badge-pos-up";
    case "Down": return "badge-pos-down";
    case "Left": return "badge-pos-left";
    case "Right":
    default: return "badge-pos-right";
  }
}


function getNameBadgePosClass(badge_position, name_position) {
  let result = "";

  switch (name_position) {
    case "Up": result = "badge-pos-up"; break;
    case "Down": result = "badge-pos-down"; break;
    case "Left": result = "badge-pos-left"; break;
    case "Center": result = "badge-pos-center"; break;
    case "Right":
    default: result = "badge-pos-right"; break;
  }

  if (name_position == badge_position) {
    if (badge_position == "Right") {
      result = "badge-pos-up";
    } else {
      result = "badge-pos-right";
    }
  }

  return result;
}


function normalizeMapLayerKey(value) {
  const normalized = (value || "").toString().trim().toLowerCase();
  // conf: layer used when the saved one does not exist
  return MAP_LAYER_CONFIGS[normalized] ? normalized : "osm";
}


function getColor(id) {
  const entity = mapEntities.find(e => e.id == id);
  if (!entity) return "black";

  const color = resolveColorByRules(entity);
  return color || "black";
}


function parseArrayish(value) {
  if (value == null) return null;
  if (Array.isArray(value)) return value;

  const s = String(value).trim();
  if (!s) return null;

  try { return JSON.parse(s); } catch (_) { }

  try {
    const jsonish = s.replace(/'/g, '"');
    return JSON.parse(jsonish);
  } catch (_) { }

  return null;
}


function parseGeoPoint(geoValue) {
  const arr = parseArrayish(geoValue);

  if (Array.isArray(arr) && arr.length > 0) {
    if (typeof arr[0] === "string" && arr[0].includes(",")) {
      return parseLatLngString(arr[0]);
    }

    if (arr.length >= 2) {
      const lat = Number(String(arr[0]).replace("+", "").trim());
      const lng = Number(String(arr[1]).replace("+", "").trim());
      if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
    }
  }

  if (typeof geoValue === "string" && geoValue.includes(",")) {
    return parseLatLngString(geoValue);
  }

  return null;
}


function parseLatLngString(s) {
  const parts = String(s).split(",");
  if (parts.length < 2) return null;

  const lat = Number(parts[0].replace("+", "").trim());
  const lng = Number(parts[1].replace("+", "").trim());
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  return { lat, lng };
}


function parseTimeMs(value) {
  if (value == null) return null;

  if (typeof value === "number" && Number.isFinite(value)) return value;

  const s = String(value).trim();
  if (!s) return null;

  const ms = Date.parse(s);
  if (Number.isFinite(ms)) return ms;

  return null;
}


// First category of the alert (in list order) whose association points to an existing icon.
function findBoundIconName(role, categoryValue) {
  const categories = parseArrayish(categoryValue);
  if (!Array.isArray(categories)) return null;

  for (const category of categories.flat(Infinity)) {
    const iconName = iconBindingIndex[role + "|" + String(category).toLowerCase()];
    if (iconName && dbIcons.some(icon => icon.class_name === iconName)) {
      return iconName;
    }
  }
  return null;
}


function evaluateRule(rule, entity, ctx) {
  if (!rule || !rule.ruleType) {
    return { matched: false };
  }

  switch (rule.ruleType) {
    case "percentage":
      return evaluatePercentageRule(rule, entity, ctx);

    case "regex":
      return evaluateRegexRule(rule, entity, ctx);

    default:
      console.warn("Unknown ruleType:", rule.ruleType, rule);
      return { matched: false };
  }
}


function evaluatePercentageRule(rule, entity, ctx) {
  if (!ctx.perc) {
    ctx.perc = computePerc(entity);
  }

  const metric = (rule.metric || "").toLowerCase();
  const p = ctx.perc[metric];

  if (typeof p !== "number") {
    return { matched: false };
  }

  const op = rule.operator;
  const threshold = Number(rule.value);

  if (!Number.isFinite(threshold)) {
    console.warn("Invalid percentage rule value:", rule);
    return { matched: false };
  }

  let ok = false;
  switch (op) {
    case ">=": ok = p >= threshold; break;
    case ">": ok = p > threshold; break;
    case "<=": ok = p <= threshold; break;
    case "<": ok = p < threshold; break;
    case "==": ok = p === threshold; break;
    default:
      console.warn("Invalid operator in percentage rule:", rule);
      ok = false;
      break;
  }

  if (!ok) return { matched: false };

  return { matched: true, color: rule.color };
}


function evaluateRegexRule(rule, entity, ctx) {
  const patternRaw = (rule.pattern ?? "").toString().trim();
  if (!patternRaw) return { matched: false };

  const haystack = (entity.alert_text ?? "").toString();
  if (!haystack) return { matched: false };

  let re = null;
  try {
    re = new RegExp(patternRaw, "i");
  } catch (e) {
    re = compileContainsRegex(patternRaw);
  }

  if (!re) return { matched: false };
  if (!re.test(haystack)) return { matched: false };

  return { matched: true, color: rule.color };
}


// "lat, lng" and, when the CSV gave it, the altitude in metres (it does not affect the position).
function formatEntityCoordinates(entity) {
  const latitude = Number(entity?.lat);
  const longitude = Number(entity?.lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return "";

  const coordinates = `${Number(latitude.toFixed(6))}, ${Number(longitude.toFixed(6))}`;
  const altitude = entity.altitude;
  if (altitude === null || altitude === undefined || altitude === "" || !Number.isFinite(Number(altitude))) {
    return coordinates;
  }
  return `${coordinates}, ${Number(Number(altitude).toFixed(2))} m`;
}


function resolveColorByRules(entity) {
  const rules = entity?.rules || [];
  const ctx = {};

  for (const rule of rules) {
    const res = evaluateRule(rule, entity, ctx);
    if (res && res.matched) {
      return res.color || null;
    }
  }

  return null;
}


// "Add" of a use case. Same entity: same EntityName and same latitude and longitude (altitude ignored).
// conf: tolerance in degrees to treat two coordinates as equal, and names listed in the result message of Add
const SAME_COORDINATE_TOLERANCE = 1e-9;
const ADD_MESSAGE_MAX_ITEMS = 10;

function isSameMapEntity(entity, asset) {
  return entity.entity_name === asset.entity_name
    && Math.abs(Number(entity.lat) - Number(asset.lat)) < SAME_COORDINATE_TOLERANCE
    && Math.abs(Number(entity.lng) - Number(asset.lng)) < SAME_COORDINATE_TOLERANCE;
}


// Which assets replace an entity already on the map and which are new. A replaced entity keeps the Number it has on the map;
// a new one whose Number is taken gets the first free ones after the highest, and the LinksTo of the file follow the change.
function planAddAssets(existingEntities, incomingAssets) {
  const matchedEntities = new Set();
  const matches = incomingAssets.map(asset => {
    const sameEntity = existingEntities.find(entity => !matchedEntities.has(entity) && isSameMapEntity(entity, asset));
    if (sameEntity) matchedEntities.add(sameEntity);
    return sameEntity || null;
  });

  const usedNumbers = new Set(existingEntities.map(entity => Number(entity.number)));
  let nextFreeNumber = Math.max(0, ...usedNumbers) + 1;
  const newNumberByOldNumber = new Map();

  incomingAssets.forEach((asset, index) => {
    const oldNumber = Number(asset.number);
    if (matches[index]) {
      newNumberByOldNumber.set(oldNumber, Number(matches[index].number));
    } else if (usedNumbers.has(oldNumber)) {
      newNumberByOldNumber.set(oldNumber, nextFreeNumber);
      usedNumbers.add(nextFreeNumber);
      nextFreeNumber += 1;
    } else {
      newNumberByOldNumber.set(oldNumber, oldNumber);
      usedNumbers.add(oldNumber);
    }
  });

  const remapLinks = links => String(links || "").replace(/\d+/g, token => String(newNumberByOldNumber.get(Number(token)) ?? token));
  const rewritten = incomingAssets.map(asset => ({
    ...asset,
    number: newNumberByOldNumber.get(Number(asset.number)),
    links_to: remapLinks(asset.links_to)
  }));

  const replacements = [];
  const additions = [];
  const renumbered = [];
  rewritten.forEach((asset, index) => {
    if (matches[index]) replacements.push({ existing: matches[index], incoming: asset, originalNumber: incomingAssets[index].number });
    else additions.push(asset);
    if (Number(incomingAssets[index].number) !== asset.number) renumbered.push({ from: incomingAssets[index].number, to: asset.number, isReplacement: !!matches[index] });
  });

  return { replacements, additions, renumbered };
}


function joinLimitedItems(items) {
  const shown = items.slice(0, ADD_MESSAGE_MAX_ITEMS).join(", ");
  const hidden = items.length - ADD_MESSAGE_MAX_ITEMS;
  return hidden > 0 ? `${shown} and ${hidden} more` : shown;
}


function describeAssetForMessage(asset) {
  return `${asset.name || asset.entity_name} (#${asset.number})`;
}


function buildAddResultMessage(plan, ignoredColumns) {
  const lines = [`Added: ${plan.additions.length}.`];
  if (plan.replacements.length) {
    lines.push(`Replaced (same EntityName and coordinates): ${plan.replacements.length}: `
      + joinLimitedItems(plan.replacements.map(({ incoming }) => describeAssetForMessage(incoming))) + ".");
    lines.push("Their colour rules were reset.");
  }
  const newlyNumbered = plan.renumbered.filter(item => !item.isReplacement);
  if (newlyNumbered.length) {
    lines.push(`Renumbered, because the Number was already in use: ${newlyNumbered.length} (`
      + joinLimitedItems(newlyNumbered.map(item => `#${item.from} to #${item.to}`)) + ").");
  }
  if (ignoredColumns && ignoredColumns.length) {
    lines.push("Columns not recognised and ignored: " + ignoredColumns.join(", ") + ".");
  }
  return lines.join("\n");
}


// conf: decimals of the coordinates written in the Polygon and Position fields
const POLYGON_COORDINATE_DECIMALS = 6;

// IDMEFv2 Target.Polygon: 'lat,lon' pairs separated by spaces, the first point repeated at the end.
function formatPolygon(points) {
  const pairs = points.map(point => point.lat.toFixed(POLYGON_COORDINATE_DECIMALS) + "," + point.lng.toFixed(POLYGON_COORDINATE_DECIMALS));
  return pairs.concat(pairs[0]).join(" ");
}


// IDMEFv2 single position: 'lat,lon', no closing point.
function formatPoint(point) {
  return point.lat.toFixed(POLYGON_COORDINATE_DECIMALS) + "," + point.lng.toFixed(POLYGON_COORDINATE_DECIMALS);
}


// One point gives a position, three or more a polygon; two points are not a valid drawing.
function formatDrawing(points) {
  return points.length === 1 ? formatPoint(points[0]) : formatPolygon(points);
}


function distanceInPixels(pointA, pointB) {
  return Math.hypot(pointA.x - pointB.x, pointA.y - pointB.y);
}


// Entities other than the focused one whose position is inside the visible map area.
function countOtherEntitiesInBounds(entities, focusedEntityId, visibleBounds) {
  return entities.filter(entity => entity.id !== focusedEntityId && visibleBounds.contains([entity.lat, entity.lng])).length;
}


const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

// Text that comes from the CSV or the alerts (names, location) and is put into an HTML string.
function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, character => HTML_ESCAPES[character]);
}


// Flag file name of a nationality: lower case letters, digits, "-" and "_" only; anything else means no flag.
function getFlagFileCode(nationality) {
  const flagCode = String(nationality ?? "").trim().toLowerCase();
  return /^[a-z0-9_-]+$/.test(flagCode) ? flagCode : null;
}
