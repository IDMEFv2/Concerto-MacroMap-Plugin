/*
 * File: macro_map_api.js
 *
 * Purpose: calls from the Macro Map page to the backend: bulk alerts, independent targets, alert areas, area
 * colours, the time range, the navigation to the alerts table, and icon management (catalog,
 * validate, save, delete, reset, bindings). Each function wraps one route and returns the parsed response.
 *
 * Loaded by templates/macro_map.mak third, after macro_map_utils.js. It uses at call time: jQuery, the global
 * mapEntities and the helpers normalizeMacroEntityKey and convertMacroToISO (macro_map_utils.js). The routes are
 * defined in views_alerts.py, views_areas.py, views_icons.py and views_state.py (and micro_map.py for the plans list).
 *
 * Comments in this file: "conf:" marks a value that is changed only in the code.
 *
 * Functions, grouped by area (inside a group, in the order of the file):
 *
 *   --- Data fetching ---
 *   fetchAllSvgPlansBulk         - Loads the micro plan lists for all entities in one POST into _svgPlansCache; clears it on failure. Route: /micro_map/get_micro_plans_list_bulk
 *   fetchAllAlertsBulk           - POSTs normalized entity names and date range to get alerts for all entities. Route: /macro_map/get_macro_alerts_bulk
 *   fetchIndependentTargetsBulk  - POSTs the date range to get targets not tied to an entity. Route: /macro_map/get_independent_targets_bulk
 *   fetchAlertAreasBulk          - POSTs the date range to get alert counts per area. Route: /macro_map/get_alert_areas_bulk
 *   fetchAreaColors              - GETs the saved area colour rules. Route: /macro_map/get_area_colors
 *   postAreaColorRows            - POSTs the area colour rows as JSON to be saved. Route: /macro_map/save_area_colors
 *
 *   --- Time range ---
 *   getMacroDates                - Returns start/end dates converted to ISO from the server time range, or null if either is missing. Uses getMacroTime
 *   getMacroTime                 - GETs the raw time range currently selected in Prewikka. Route: /macro_map/get_macro_time
 *
 *   --- Navigation ---
 *   navigate_to_table            - Stores entity/alert type as table-view context on the server; does nothing if both are empty. Route: /macro_map/navigate_to_table
 *
 *   --- Icon management ---
 *   fetchIconsFromFiles          - GETs the icon catalog read from the default and custom icon folders. Route: /macro_map/get_icons
 *   requestIconValidation        - POSTs icon name and SVG text for server-side validation. Route: /macro_map/validate_icon
 *   requestIconSave              - POSTs icon name, SVG, overwrite flag and optional category binding to save an icon. Route: /macro_map/save_icon
 *   requestIconDelete            - POSTs an icon name to delete a custom icon. Route: /macro_map/delete_icon
 *   requestIconsReset            - POSTs a scope to reset icons to their defaults. Route: /macro_map/reset_icons
 *   fetchIconBindings            - GETs the category-to-icon bindings and vocabularies. Route: /macro_map/get_icon_bindings
 */
"use strict";

// Thin AJAX wrappers for the macro_map/micro_map server endpoints.

async function fetchAllSvgPlansBulk() {
  const assetRefs = [...new Set(mapEntities
    .map(e => e.entity_name ? String(e.entity_name).trim() : "")
    .filter(Boolean))];
  if (!assetRefs.length) {
    _svgPlansCache = {};
    return;
  }
  try {
    const result = await $.ajax({
      // conf: route for the bulk micro plans list
      url: "/micro_map/get_micro_plans_list_bulk",
      type: "POST",
      data: { asset_refs: JSON.stringify(assetRefs) },
      dataType: "json"
    });
    if (result && typeof result === "object") {
      _svgPlansCache = result;
    } else {
      console.warn("[fetchAllSvgPlansBulk] backend returned non-object result, clearing cache");
      _svgPlansCache = {};
    }
  } catch (e) {
    console.error("[fetchAllSvgPlansBulk] bulk fetch failed:", e);
    _svgPlansCache = {};
  }
}


async function fetchAllAlertsBulk(dates) {
  const entityNames = [...new Set(mapEntities
    .map(e => normalizeMacroEntityKey(e.entity_name))
    .filter(Boolean))];

  if (!entityNames.length) {
    return { status: "success", data: {} };
  }

  return $.ajax({
    // conf: route for the bulk macro alerts
    url: "/macro_map/get_macro_alerts_bulk",
    type: "POST",
    dataType: "json",
    data: {
      entities: JSON.stringify(entityNames),
      start_date: dates.start_date,
      end_date: dates.end_date
    }
  });
}


async function fetchIndependentTargetsBulk(dates) {
  // conf: route for the independent targets
  return $.ajax({
    url: "/macro_map/get_independent_targets_bulk",
    type: "POST",
    dataType: "json",
    data: {
      start_date: dates.start_date,
      end_date: dates.end_date
    }
  });
}


async function fetchAlertAreasBulk(dates) {
  // conf: route for the alert areas
  return $.ajax({
    url: "/macro_map/get_alert_areas_bulk",
    type: "POST",
    dataType: "json",
    data: {
      start_date: dates.start_date,
      end_date: dates.end_date
    }
  });
}


async function fetchAreaColors() {
  // conf: route for the area colours (read)
  return $.ajax({
    url: "/macro_map/get_area_colors",
    type: "GET",
    dataType: "json"
  });
}


async function postAreaColorRows(rows) {
  return $.ajax({
    // conf: route for saving area colours
    url: "/macro_map/save_area_colors",
    type: "POST",
    dataType: "json",
    data: { rows: JSON.stringify(rows) }
  });
}


async function getMacroDates() {
  var dates = await getMacroTime();

  if (!dates.start_date || !dates.end_date) {
    return null;
  }

  const startDate = convertMacroToISO(dates.start_date);
  const endDate = convertMacroToISO(dates.end_date);

  return {
    start_date: startDate,
    end_date: endDate
  };
}


async function getMacroTime() {
  var time = await $.ajax({
    // conf: route for the macro time range
    url: "/macro_map/get_macro_time",
    type: "GET"
  });

  return time;
}


async function navigate_to_table(entityName, alertType) {
  if (entityName || alertType) {
    const body = {
      entity_name: entityName,
      alert_type: alertType
    };

    await $.ajax({
      // conf: route for table navigation context
      url: "/macro_map/navigate_to_table",
      type: "POST",
      data: body,
      contentType: "application/json"
    });
  }
}


async function fetchIconsFromFiles() {
  return $.ajax({
    // conf: route for the icon catalog
    url: "/macro_map/get_icons",
    method: "GET",
    dataType: "json"
  });
}


async function requestIconValidation(iconName, svgText) {
  return $.ajax({
    // conf: route for icon validation
    url: "/macro_map/validate_icon",
    method: "POST",
    data: { name: iconName, svg: svgText },
    dataType: "json"
  });
}


async function requestIconSave(iconName, svgText, overwrite, bindingType, bindingValue) {
  return $.ajax({
    // conf: route for icon save
    url: "/macro_map/save_icon",
    method: "POST",
    data: { name: iconName, svg: svgText, overwrite: overwrite, binding_type: bindingType, binding_value: bindingValue },
    dataType: "json"
  });
}


async function requestIconDelete(iconName) {
  return $.ajax({
    // conf: route for icon delete
    url: "/macro_map/delete_icon",
    method: "POST",
    data: { name: iconName },
    dataType: "json"
  });
}


async function requestIconsReset(scope) {
  return $.ajax({
    // conf: route for icon reset
    url: "/macro_map/reset_icons",
    method: "POST",
    data: { scope: scope },
    dataType: "json"
  });
}


async function fetchIconBindings() {
  // conf: route for icon bindings
  return $.ajax({ url: "/macro_map/get_icon_bindings", method: "GET", dataType: "json" });
}
