/*
 * File: macro_map_related_icons.js
 *
 * Purpose: Source and Target markers of the Macro Map. It reads their positions from the alert rows, creates and
 * updates the markers linked to an entity (Sources) and the independent Targets, draws the position history, and
 * applies visibility by zoom and the Global Settings (show sources, show targets, history, past positions) and
 * the tooltips with time, location and distance.
 *
 * Loaded by templates/macro_map.mak fourth, after macro_map_api.js and before macro_map_areas.js. The state
 * variables it reads (sourceMinZoom, targetMinZoom, allDronesVisible, allTargetsVisible, showHistory,
 * showTargetHistory, past_positions_limit) are declared and described in macro_map.js.
 *
 * Comments in this file: "conf:" marks a value that is changed only in the code.
 * In the code "drone" and "vid" are old names of Source markers; the Target tooltips use the same CSS class.
 *
 * Functions, grouped by area (inside a group, in the order of the file):
 *
 *   --- Configuration ---
 *   getRelatedIconConfig               - Builds color, size, history opacity and minimum zoom for a Source or Target marker; null for unknown types.
 *
 *   --- Alert data extraction ---
 *   getAlertElements                   - Splits an alert's id, category and GeoLocation lists into one Source/Target entry each, dropping incomplete or misaligned ones.
 *   extractLatestDronesFromAlerts      - Groups alert Source positions by id, sorts by time, keeps the last N+1 and flags the latest.
 *   extractLatestTargetsFromAlerts     - Groups alert Target positions by id, sorts by time, keeps the last N+1 and flags the latest.
 *
 *   --- Marker lifecycle (entity-linked Sources) ---
 *   syncRelatedIconsFromAlerts         - Rebuilds an entity's Source markers and dashed history lines from alert rows, removing stale ones.
 *   removeAllRelatedIcons              - Removes all Source markers and history lines of an entity from the map and empties its lists.
 *   assignIconFixedColor               - Creates a Leaflet div icon from the stored icon HTML, filled with a fixed color, or a placeholder if missing.
 *   refreshRelatedMarkersUsingIcons    - Redraws Source/Target markers using icons that were overwritten or deleted, keeping their color and opacity.
 *   findRelatedByKey                   - Finds an entity's related marker by type and key (id plus timestamp), case-insensitively.
 *   upsertRelatedMarkerForEntity       - Creates a marker with distance-from-entity tooltip, or restyles the existing one if latest status, icon or priority changed.
 *
 *   --- Independent Targets ---
 *   findIndependentTargetByKey         - Finds an independent Target marker by its id_timestamp key.
 *   upsertIndependentTargetMarker      - Creates or restyles a Target marker not tied to an entity (tooltip without distance).
 *   syncIndependentTargets             - Rebuilds independent Target markers and history lines from alert rows, removing those no longer present.
 *   removeAllIndependentTargets        - Removes all independent Target markers and history lines from the map and resets the lists.
 *
 *   --- Visibility and tooltips ---
 *   updateRelatedIconsVisibility       - On zoom/setting changes, re-applies visibility to every entity's Source markers and to the independent Targets.
 *   applyRelatedVisibilityForEntity    - Shows/hides an entity's Source markers and history lines by zoom, Show sources and history tracking settings.
 *   applyIndependentTargetsVisibility  - Shows/hides independent Target markers and lines by zoom, Show targets and target history settings.
 *   getElementNumberLine               - Returns the 'Position in alert: n of m' tooltip line only for alerts with several Sources/Targets.
 *   getDroneTooltipContent             - Builds the Source marker tooltip HTML: id, position in alert, time, coordinates and distance from the entity.
 *   getTargetTooltipContent            - Builds the Target marker tooltip HTML: id, position in alert, time, coordinates and optional distance.
 */
"use strict";

// Drone/target related-marker module: extraction from alerts, marker lifecycle, visibility, tooltips.

const RELATED_ICON_DEFAULTS = {
  // conf: default look of the Source markers (colour, history colour, size, history opacity, history line)
  drone: {
    color: "#000000",
    historyColor: "#888888",
    size: 24,
    historyOpacity: 0.6,
    lineOptions: {
      color: "#444444",
      weight: 3,
      opacity: 0.8,
      dashArray: "6, 6"
    }
  },
  target: {
    // conf: default look of the Target markers (colour, history colour, size, history opacity, history line)
    color: "#000000",
    historyColor: "#888888",
    size: 24,
    historyOpacity: 0.6,
    lineOptions: {
      color: "#444444",
      weight: 3,
      opacity: 0.8,
      dashArray: "6, 6"
    }
  }
};


function getRelatedIconConfig(relType, overrides = {}) {
  const t = (relType || "").toLowerCase();

  switch (t) {
    case "drone": {
      const base = RELATED_ICON_DEFAULTS.drone;
      return {
        color: base.color,
        historyColor: base.historyColor,
        size: base.size,
        minZoomVisible: sourceMinZoom,
        historyOpacity: base.historyOpacity,
        ...overrides
      };
    }
    case "target": {
      const base = RELATED_ICON_DEFAULTS.target;
      return {
        color: base.color,
        historyColor: base.historyColor,
        size: base.size,
        minZoomVisible: targetMinZoom,
        historyOpacity: base.historyOpacity,
        ...overrides
      };
    }
    default:
      console.warn("Unknown related icon type:", relType);
      return null;
  }
}


function updateRelatedIconsVisibility() {
  if (!map) return;
  const z = map.getZoom();
  mapEntities.forEach(entity => {
    applyRelatedVisibilityForEntity(entity, z);
  });
  applyIndependentTargetsVisibility(z);
}


function applyRelatedVisibilityForEntity(entity, z = null) {
  if (!entity || !map) return;
  const zoom = z == null ? map.getZoom() : z;
  const rels = entity.related_icons || [];

  rels.forEach(rel => {
    if (!rel?.marker) return;

    const cfg = getRelatedIconConfig(rel.relType);
    let isVisible = cfg && zoom >= cfg.minZoomVisible;

    if (rel.relType === "drone") {
      if (!allDronesVisible) {
        isVisible = false;
      } else if (!showHistory && !rel.isLatest) {
        isVisible = false;
      }
    }

    setLayerVisibility(rel.marker, isVisible);

    if (isVisible) {
      const baseOpacity = rel.baseOpacity ?? 1;
      if (rel._lastOpacity !== baseOpacity) {
        rel.marker.setOpacity(baseOpacity);
        rel._lastOpacity = baseOpacity;
      }
    }

    if (isVisible && rel.marker._icon) {
      const pointerEvents = isVisible ? "auto" : "none";
      if (rel.marker._icon.style.pointerEvents !== pointerEvents) {
        rel.marker._icon.style.pointerEvents = pointerEvents;
      }
    }
  });

  if (entity._droneLines) {
    Object.values(entity._droneLines).forEach(line => {
      const lineVisible = allDronesVisible && showHistory && zoom >= sourceMinZoom;
      setLayerVisibility(line, lineVisible);

      if (lineVisible) {
        const nextOpacity = RELATED_ICON_DEFAULTS.drone.lineOptions.opacity;
        if (line._lastOpacity !== nextOpacity) {
          line.setStyle({ opacity: nextOpacity });
          line._lastOpacity = nextOpacity;
        }
      }
    });
  }
}


function syncRelatedIconsFromAlerts(entity, alertRows) {
  if (!entity) return;
  if (!entity._droneLines) entity._droneLines = {};

  const allDronesData = extractLatestDronesFromAlerts(alertRows);

  const currentDroneKeys = new Set(allDronesData.map(d => `${d.sourceId}_${d.timeMs}`));

  entity.related_icons = entity.related_icons.filter(rel => {
    if (rel.relType === "drone") {
      if (!currentDroneKeys.has(rel.relKey)) {
        if (rel.marker) map.removeLayer(rel.marker);
        return false;
      }
    }
    return true;
  });

  const dronePathsById = {};

  allDronesData.forEach(d => {
    upsertRelatedMarkerForEntity(entity, "drone", d.sourceId, d.lat, d.lng, d);

    if (!dronePathsById[d.sourceId]) dronePathsById[d.sourceId] = [];
    dronePathsById[d.sourceId].push([d.lat, d.lng]);
  });

  Object.keys(dronePathsById).forEach(sourceId => {
    const coordinates = dronePathsById[sourceId];
    if (coordinates.length >= 2) {
      const lineStyle = RELATED_ICON_DEFAULTS.drone.lineOptions;
      if (!entity._droneLines[sourceId]) {
        entity._droneLines[sourceId] = L.polyline(coordinates, lineStyle).addTo(map);
      } else {
        entity._droneLines[sourceId].setLatLngs(coordinates);
        entity._droneLines[sourceId].setStyle(lineStyle);
      }
    } else if (entity._droneLines[sourceId]) {
      map.removeLayer(entity._droneLines[sourceId]);
      delete entity._droneLines[sourceId];
    }
  });

  Object.keys(entity._droneLines).forEach(sourceId => {
    if (!dronePathsById[sourceId]) {
      map.removeLayer(entity._droneLines[sourceId]);
      delete entity._droneLines[sourceId];
    }
  });

  applyRelatedVisibilityForEntity(entity);
}


function removeAllRelatedIcons(entity) {
  if (!entity) return;

  if (Array.isArray(entity.related_icons)) {
    entity.related_icons.forEach(rel => {
      if (rel?.marker) map.removeLayer(rel.marker);
    });
    entity.related_icons = [];
  }

  if (entity._droneLines) {
    Object.values(entity._droneLines).forEach(line => {
      map.removeLayer(line);
    });
    entity._droneLines = {};
  }
}


function assignIconFixedColor(iconType, size, fillColor) {
  const found = dbIcons.find(x => x.class_name === iconType);
  // conf: fallback icon size (22 px) when no valid size is given
  const finalSize = Number(size) || 22;

  if (found) {
    return L.divIcon({
      className: `map-icon ${iconType}-fixed`,
      html: `<div class="icon-colour icon-outlined" style="color:${fillColor}; fill:${fillColor};">${found.html}</div>`,
      iconSize: [finalSize, finalSize],
      iconAnchor: [finalSize / 2, finalSize / 2],
    });
  }

  return L.divIcon({
    className: "map-icon fallback",
    html: `<div class="icon-colour icon-outlined" style="color:${fillColor}; fill:${fillColor};">${MISSING_ICON_HTML}</div>`,
    iconSize: [finalSize, finalSize],
    iconAnchor: [finalSize / 2, finalSize / 2],
  });
}


// Redraws the drone/target markers that use one of the given icons (overwritten or deleted).
function refreshRelatedMarkersUsingIcons(iconNames) {
  const relatedMarkers = mapEntities.flatMap(entity => entity.related_icons || []).concat(independentTargets);

  relatedMarkers.filter(rel => iconNames.includes(rel.iconType)).forEach(rel => {
    const cfg = getRelatedIconConfig(rel.relType);
    const color = resolveRelatedMarkerColor(cfg, rel.isLatest, rel.priority);
    rel.marker.setIcon(assignIconFixedColor(rel.iconType, cfg.size, color));
    rel.marker.setOpacity(rel.baseOpacity ?? 1);
    if (rel.marker.getElement()) rel.marker.getElement().style.opacity = rel.baseOpacity ?? 1;
  });
}


// Splits an alert's lists into one entry per Source/Target. With several elements the lists must be aligned
// by position (a missing GeoLocation is a null placeholder); elements without icon or position are dropped.
function getAlertElements(role, idsRaw, categoryRaw, geoRaw) {
  const ids = parseArrayish(idsRaw);
  const geoText = geoRaw == null ? geoRaw : String(geoRaw).replace(/\bNone\b/g, "null");

  if (!Array.isArray(ids) || ids.length <= 1) {
    const iconType = findBoundIconName(role, categoryRaw);
    const point = parseGeoPoint(geoText);
    const singleId = Array.isArray(ids) ? ids[0] : idsRaw;
    return iconType && point && singleId ? [{ id: String(singleId), iconType, point }] : [];
  }

  const categories = parseArrayish(categoryRaw);
  const geoPoints = parseArrayish(geoText);
  if (!Array.isArray(categories) || !Array.isArray(geoPoints) || categories.length !== ids.length || geoPoints.length !== ids.length) {
    console.warn("Alert with " + ids.length + " " + role + " elements ignored: ids, categories and positions are not aligned.");
    return [];
  }

  const elements = [];
  ids.forEach((elementId, index) => {
    const iconType = findBoundIconName(role, categories[index]);
    const point = geoPoints[index] == null ? null : parseLatLngString(geoPoints[index]);
    if (elementId && iconType && point) elements.push({ id: String(elementId), iconType, point, number: index + 1, count: ids.length });
  });
  return elements;
}


function extractLatestDronesFromAlerts(rows) {
  const dronesGrouped = {};

  (rows || []).forEach(r => {
    if (!r || r.length < 8) return;

    const startTime = r[4];
    const timeMs = parseTimeMs(startTime);
    if (timeMs == null) return;

    getAlertElements("source", r[5], r[6], r[7]).forEach(element => {
      if (!dronesGrouped[element.id]) dronesGrouped[element.id] = [];
      dronesGrouped[element.id].push({
        sourceId: element.id,
        lat: element.point.lat,
        lng: element.point.lng,
        timeMs,
        start_time: startTime,
        priority: r[1],
        iconType: element.iconType,
        elementNumber: element.number,
        elementCount: element.count
      });
    });
  });

  const allDrones = [];
  Object.keys(dronesGrouped).forEach(vid => {
    let history = dronesGrouped[vid].sort((a, b) => a.timeMs - b.timeMs);

    const totalToKeep = past_positions_limit + 1;

    if (history.length > totalToKeep) {
      history = history.slice(-totalToKeep);
    }

    history.forEach((data, index) => {
      data.isLatest = (index === history.length - 1);
      allDrones.push(data);
    });
  });

  return allDrones;
}


function extractLatestTargetsFromAlerts(rows) {
  const targetsGrouped = {};

  (rows || []).forEach(r => {
    if (!r || r.length < 11) return;

    const startTime = r[4];
    const timeMs = parseTimeMs(startTime);
    if (timeMs == null) return;

    getAlertElements("target", r[8], r[9], r[10]).forEach(element => {
      if (!targetsGrouped[element.id]) targetsGrouped[element.id] = [];
      targetsGrouped[element.id].push({
        sourceId: element.id,
        lat: element.point.lat,
        lng: element.point.lng,
        timeMs,
        start_time: startTime,
        priority: r[1],
        iconType: element.iconType,
        elementNumber: element.number,
        elementCount: element.count
      });
    });
  });

  const allTargets = [];
  Object.keys(targetsGrouped).forEach(vid => {
    let history = targetsGrouped[vid].sort((a, b) => a.timeMs - b.timeMs);

    const totalToKeep = past_positions_limit + 1;

    if (history.length > totalToKeep) {
      history = history.slice(-totalToKeep);
    }

    history.forEach((data, index) => {
      data.isLatest = (index === history.length - 1);
      allTargets.push(data);
    });
  });

  return allTargets;
}


function findRelatedByKey(entity, relType, relKey) {
  const rels = entity?.related_icons || [];
  const t = (relType || "").toLowerCase();
  const k = (relKey || "").toString();

  return rels.find(r =>
    (r?.relType || "").toLowerCase() === t &&
    (r?.relKey || "").toString() === k
  ) || null;
}


function upsertRelatedMarkerForEntity(entity, relType, sourceId, lat, lng, data, options = {}) {
  if (!entity) return null;

  const relKey = `${sourceId}_${data.timeMs}`;
  const cfg = getRelatedIconConfig(relType, options);
  if (!cfg) return null;

  const existing = findRelatedByKey(entity, relType, relKey);
  const markerIconType = data.iconType;

  if (!existing) {
    const isLatest = data.isLatest;

    // conf: opacity of the latest marker (1.0) and fallback history opacity (0.2)
    const finalOpacity = isLatest ? 1.0 : (cfg.historyOpacity || 0.2);
    const finalColor = resolveRelatedMarkerColor(cfg, isLatest, data.priority);

    const icon = assignIconFixedColor(markerIconType, cfg.size, finalColor);

    const marker = L.marker([lat, lng], {
      icon: icon,
      interactive: true,
      opacity: finalOpacity
    }).addTo(map);

    if (marker.getElement()) {
      marker.getElement().style.opacity = finalOpacity;
    } else {
      marker.on('add', function () {
        if (marker.getElement()) marker.getElement().style.opacity = finalOpacity;
      });
    }

    let distStr = "N/A";
    if (map) {
      const dMeters = map.distance([lat, lng], [entity.lat, entity.lng]);
      // conf: distance shown in km from 1000 m up, otherwise in meters; km with 2 decimals
      distStr = dMeters >= 1000 ? (dMeters / 1000).toFixed(2) + " km" : Math.round(dMeters) + " m";
    }

    const tooltipData = {
      ...data,
      distance: distStr,
      lat: lat,
      lng: lng
    };

    const tooltipContent = relType === "target"
      ? getTargetTooltipContent(tooltipData)
      : getDroneTooltipContent(tooltipData);
    // conf: Source and Target tooltip placement (above the marker, 10 px offset) and CSS class
    marker.bindTooltip(tooltipContent, {
      direction: 'top',
      offset: [0, -10],
      className: 'drone-tooltip'
    });

    const rel = {
      relId: generateId(),
      relType,
      relKey: relKey,
      lat, lng,
      timeMs: data.timeMs,
      baseOpacity: finalOpacity,
      isLatest: isLatest,
      iconType: markerIconType,
      priority: data.priority,
      marker
    };

    entity.related_icons.push(rel);
    return rel;
  } else {
    const wasLatest = existing.isLatest;
    existing.isLatest = data.isLatest;

    // If the "latest" status changed, update the visual appearance of the marker.
    const iconChanged = existing.iconType !== markerIconType || existing.priority !== data.priority;
    existing.iconType = markerIconType;
    existing.priority = data.priority;

    if (wasLatest !== data.isLatest || iconChanged) {
      const finalOpacity = data.isLatest ? 1.0 : (cfg.historyOpacity || 0.2);
      const finalColor = resolveRelatedMarkerColor(cfg, data.isLatest, data.priority);

      existing.baseOpacity = finalOpacity;

      const newIcon = assignIconFixedColor(markerIconType, cfg.size, finalColor);
      existing.marker.setIcon(newIcon);
      existing.marker.setOpacity(finalOpacity);

      if (existing.marker.getElement()) {
        existing.marker.getElement().style.opacity = finalOpacity;
      }
    }
  }

  return existing;
}


function findIndependentTargetByKey(relKey) {
  const k = (relKey || "").toString();
  return independentTargets.find(r => (r?.relKey || "").toString() === k) || null;
}


function upsertIndependentTargetMarker(sourceId, lat, lng, data) {
  const relKey = `${sourceId}_${data.timeMs}`;
  const cfg = getRelatedIconConfig("target");
  if (!cfg) return null;

  const existing = findIndependentTargetByKey(relKey);
  const markerIconType = data.iconType;

  if (!existing) {
    const isLatest = data.isLatest;

    // conf: opacity of the latest Target marker (1.0) and fallback history opacity (0.2)
    const finalOpacity = isLatest ? 1.0 : (cfg.historyOpacity || 0.2);
    const finalColor = resolveRelatedMarkerColor(cfg, isLatest, data.priority);

    const icon = assignIconFixedColor(markerIconType, cfg.size, finalColor);

    const marker = L.marker([lat, lng], {
      icon: icon,
      interactive: true,
      opacity: finalOpacity
    }).addTo(map);

    if (marker.getElement()) {
      marker.getElement().style.opacity = finalOpacity;
    } else {
      marker.on('add', function () {
        if (marker.getElement()) marker.getElement().style.opacity = finalOpacity;
      });
    }

    const tooltipContent = getTargetTooltipContent({ ...data, lat, lng });
    // conf: independent Target tooltip placement (above the marker, 10 px offset) and CSS class
    marker.bindTooltip(tooltipContent, {
      direction: 'top',
      offset: [0, -10],
      className: 'drone-tooltip'
    });

    const rel = {
      relId: generateId(),
      relType: "target",
      relKey: relKey,
      lat, lng,
      timeMs: data.timeMs,
      baseOpacity: finalOpacity,
      isLatest: isLatest,
      iconType: markerIconType,
      priority: data.priority,
      marker
    };

    independentTargets.push(rel);
    return rel;
  } else {
    const wasLatest = existing.isLatest;
    existing.isLatest = data.isLatest;

    const iconChanged = existing.iconType !== markerIconType || existing.priority !== data.priority;
    existing.iconType = markerIconType;
    existing.priority = data.priority;

    if (wasLatest !== data.isLatest || iconChanged) {
      const finalOpacity = data.isLatest ? 1.0 : (cfg.historyOpacity || 0.2);
      const finalColor = resolveRelatedMarkerColor(cfg, data.isLatest, data.priority);

      existing.baseOpacity = finalOpacity;

      const newIcon = assignIconFixedColor(markerIconType, cfg.size, finalColor);
      existing.marker.setIcon(newIcon);
      existing.marker.setOpacity(finalOpacity);

      if (existing.marker.getElement()) {
        existing.marker.getElement().style.opacity = finalOpacity;
      }
    }
  }

  return existing;
}


function syncIndependentTargets(alertRows) {
  const allTargetsData = extractLatestTargetsFromAlerts(alertRows);

  const currentKeys = new Set(allTargetsData.map(d => `${d.sourceId}_${d.timeMs}`));

  independentTargets = independentTargets.filter(rel => {
    if (!currentKeys.has(rel.relKey)) {
      if (rel.marker) map.removeLayer(rel.marker);
      return false;
    }
    return true;
  });

  const targetPathsById = {};

  allTargetsData.forEach(d => {
    upsertIndependentTargetMarker(d.sourceId, d.lat, d.lng, d);

    if (!targetPathsById[d.sourceId]) targetPathsById[d.sourceId] = [];
    targetPathsById[d.sourceId].push([d.lat, d.lng]);
  });

  Object.keys(targetPathsById).forEach(sourceId => {
    const coordinates = targetPathsById[sourceId];
    if (coordinates.length >= 2) {
      const lineStyle = RELATED_ICON_DEFAULTS.target.lineOptions;
      if (!independentTargetLines[sourceId]) {
        independentTargetLines[sourceId] = L.polyline(coordinates, lineStyle).addTo(map);
      } else {
        independentTargetLines[sourceId].setLatLngs(coordinates);
        independentTargetLines[sourceId].setStyle(lineStyle);
      }
    } else if (independentTargetLines[sourceId]) {
      map.removeLayer(independentTargetLines[sourceId]);
      delete independentTargetLines[sourceId];
    }
  });

  Object.keys(independentTargetLines).forEach(sourceId => {
    if (!targetPathsById[sourceId]) {
      map.removeLayer(independentTargetLines[sourceId]);
      delete independentTargetLines[sourceId];
    }
  });

  applyIndependentTargetsVisibility();
}


function applyIndependentTargetsVisibility(z = null) {
  if (!map) return;
  const zoom = z == null ? map.getZoom() : z;
  const cfg = RELATED_ICON_DEFAULTS.target;

  independentTargets.forEach(rel => {
    if (!rel?.marker) return;

    let isVisible = zoom >= targetMinZoom;

    if (!allTargetsVisible) {
      isVisible = false;
    } else if (!showTargetHistory && !rel.isLatest) {
      isVisible = false;
    }

    setLayerVisibility(rel.marker, isVisible);

    if (isVisible) {
      const baseOpacity = rel.baseOpacity ?? 1;
      if (rel._lastOpacity !== baseOpacity) {
        rel.marker.setOpacity(baseOpacity);
        rel._lastOpacity = baseOpacity;
      }
    }

    if (isVisible && rel.marker._icon) {
      const pointerEvents = isVisible ? "auto" : "none";
      if (rel.marker._icon.style.pointerEvents !== pointerEvents) {
        rel.marker._icon.style.pointerEvents = pointerEvents;
      }
    }
  });

  Object.values(independentTargetLines).forEach(line => {
    const lineVisible = allTargetsVisible && showTargetHistory && zoom >= targetMinZoom;
    setLayerVisibility(line, lineVisible);

    if (lineVisible) {
      const nextOpacity = cfg.lineOptions.opacity;
      if (line._lastOpacity !== nextOpacity) {
        line.setStyle({ opacity: nextOpacity });
        line._lastOpacity = nextOpacity;
      }
    }
  });
}


function removeAllIndependentTargets() {
  independentTargets.forEach(rel => {
    if (rel?.marker) map.removeLayer(rel.marker);
  });
  independentTargets = [];

  Object.values(independentTargetLines).forEach(line => {
    map.removeLayer(line);
  });
  independentTargetLines = {};
}


// Only alerts with several Sources/Targets show which one of them the marker is.
function getElementNumberLine(data) {
  return data.elementCount > 1 ? `<b>Position in alert:</b> ${data.elementNumber} of ${data.elementCount}<br/>` : "";
}


function getDroneTooltipContent(data) {
  if (!data) return "";

  return `
        <div class="drone-tooltip" style="text-align:left;">
            <b>Source ID:</b> ${escapeHtml(data.sourceId || "Unknown")}<br/>
            ${getElementNumberLine(data)}
            <b>Time:</b> ${escapeHtml(data.start_time || "N/A")}<br/>
            <b>Location:</b> ${data.lat?.toFixed(5)}, ${data.lng?.toFixed(5)}<br/>
            <b>Distance:</b> ${escapeHtml(data.distance || "N/A")}<br/>
        </div>
    `;
}


function getTargetTooltipContent(data) {
  if (!data) return "";

  const distanceLine = data.distance ? `<b>Distance:</b> ${escapeHtml(data.distance)}<br/>` : "";

  return `
        <div class="drone-tooltip" style="text-align:left;">
            <b>Target ID:</b> ${escapeHtml(data.sourceId || "Unknown")}<br/>
            ${getElementNumberLine(data)}
            <b>Time:</b> ${escapeHtml(data.start_time || "N/A")}<br/>
            <b>Location:</b> ${data.lat?.toFixed(5)}, ${data.lng?.toFixed(5)}<br/>
            ${distanceLine}
        </div>
    `;
}


