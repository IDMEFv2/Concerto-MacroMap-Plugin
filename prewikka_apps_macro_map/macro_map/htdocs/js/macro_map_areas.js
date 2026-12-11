"use strict";

// Alert areas (IDMEFv2 Target.Polygon / Target.Circle) drawn below markers and links.

// Between overlayPane (400) and shadowPane (500, links), so entity tooltips win over areas.
const ALERT_AREAS_PANE = "alertAreasPane";
const ALERT_AREAS_PANE_Z_INDEX = 450;
const DEFAULT_AREA_OPACITY_PERCENT = 25;
const MIN_AREA_OPACITY_PERCENT = 5;
const MAX_AREA_OPACITY_PERCENT = 60;
const DEFAULT_AREA_BORDER_WEIGHT = 2;
const MIN_AREA_BORDER_WEIGHT = 1;
const MAX_AREA_BORDER_WEIGHT = 10;

let areaFillOpacityPercent = DEFAULT_AREA_OPACITY_PERCENT;
let areaBorderWeight = DEFAULT_AREA_BORDER_WEIGHT;
let showAlertAreas = true;
let alertAreasGroup = null;
let alertAreaLayers = new Map();
let areaColorByCategory = new Map();
let areaUnassignedColor = null;
let areaCategories = [];
let areaDefaultColors = [];
let areaColorEntries = [];
let areaColorRows = [];
let areaColorsSaving = false;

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


function normalizeAreaOpacityPercent(value) {
  const opacityPercent = parseInt(value, 10);
  const isValid = Number.isInteger(opacityPercent) && opacityPercent >= MIN_AREA_OPACITY_PERCENT && opacityPercent <= MAX_AREA_OPACITY_PERCENT;
  return isValid ? opacityPercent : DEFAULT_AREA_OPACITY_PERCENT;
}


function normalizeAreaBorderWeight(value) {
  const borderWeight = parseInt(value, 10);
  const isValid = Number.isInteger(borderWeight) && borderWeight >= MIN_AREA_BORDER_WEIGHT && borderWeight <= MAX_AREA_BORDER_WEIGHT;
  return isValid ? borderWeight : DEFAULT_AREA_BORDER_WEIGHT;
}


function applyAlertAreasStyle() {
  alertAreaLayers.forEach(layer => layer.setStyle({
    weight: areaBorderWeight,
    fillOpacity: areaFillOpacityPercent / 100
  }));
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
  areaFillOpacityPercent = normalizeAreaOpacityPercent(globalSettings.area_fill_opacity);
  areaBorderWeight = normalizeAreaBorderWeight(globalSettings.area_border_weight);
  showAlertAreas = globalSettings.show_alert_areas ?? true;
  applyAlertAreasStyle();
  applyAlertAreasVisibility();
}


function getAreaSettingsToSave() {
  return {
    area_fill_opacity: areaFillOpacityPercent,
    area_border_weight: areaBorderWeight,
    show_alert_areas: showAlertAreas
  };
}


function fillAreaSettingsForm() {
  $("#show-alert-areas").prop("checked", showAlertAreas);
  $("#area-opacity-input").val(areaFillOpacityPercent);
  $("#area-border-input").val(areaBorderWeight);
}


// Reads the settings form and applies the changes; an invalid value is replaced by the default in the form too.
function applyAreaSettingsFromForm() {
  const newOpacityPercent = normalizeAreaOpacityPercent($("#area-opacity-input").val());
  const newBorderWeight = normalizeAreaBorderWeight($("#area-border-input").val());
  const newShowAreas = $("#show-alert-areas").is(":checked");
  $("#area-opacity-input").val(newOpacityPercent);
  $("#area-border-input").val(newBorderWeight);

  const styleChanged = newOpacityPercent !== areaFillOpacityPercent || newBorderWeight !== areaBorderWeight;
  const visibilityChanged = newShowAreas !== showAlertAreas;
  areaFillOpacityPercent = newOpacityPercent;
  areaBorderWeight = newBorderWeight;
  showAlertAreas = newShowAreas;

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
    areaColorByCategory = new Map(areaColorEntries.filter(entry => entry.color).map(entry => [entry.category, entry.color]));
  } catch (error) {
    console.error("Area colours fetch failed", error);
  }
}


// The first category of the alert that has a colour wins; none means the unassigned colour.
function pickAreaColor(categories) {
  const matchingCategory = (categories || []).find(category => areaColorByCategory.has(category));
  return matchingCategory ? areaColorByCategory.get(matchingCategory) : areaUnassignedColor;
}


// Built with DOM nodes: category and description come from the alert and are never parsed as HTML.
function buildAreaTooltip(area) {
  const tooltipElement = document.createElement("div");
  tooltipElement.className = "area-tooltip";

  const categoriesLine = document.createElement("div");
  categoriesLine.className = "area-tooltip-categories";
  categoriesLine.textContent = (area.categories || []).join(", ") || "Unknown category";
  tooltipElement.appendChild(categoriesLine);

  if (area.description) {
    const descriptionLine = document.createElement("div");
    descriptionLine.textContent = area.description;
    tooltipElement.appendChild(descriptionLine);
  }
  return tooltipElement;
}


function buildAreaKey(area, color) {
  const geometry = area.shape === "polygon" ? area.points : [area.center, area.radius_m];
  return JSON.stringify([area.alert_id, area.shape, geometry, color]);
}


function createAreaLayer(area, color) {
  const style = {
    pane: ALERT_AREAS_PANE,
    color: color,
    weight: areaBorderWeight,
    fillColor: color,
    fillOpacity: areaFillOpacityPercent / 100
  };

  const layer = area.shape === "polygon"
    ? L.polygon(area.points, style)
    : L.circle(area.center, { ...style, radius: area.radius_m });

  layer.bindTooltip(buildAreaTooltip(area), { sticky: true });
  return layer;
}


// Same approach as the drones: areas no longer returned are removed, new ones are added on top.
function syncAlertAreas(areas) {
  const currentKeys = new Set();
  const areasToAdd = [];

  (areas || []).forEach(area => {
    const color = pickAreaColor(area.categories);
    if (!color) return;

    const areaKey = buildAreaKey(area, color);
    currentKeys.add(areaKey);
    if (!alertAreaLayers.has(areaKey)) areasToAdd.push({ areaKey, area, color });
  });

  alertAreaLayers.forEach((layer, areaKey) => {
    if (!currentKeys.has(areaKey)) {
      alertAreasGroup.removeLayer(layer);
      alertAreaLayers.delete(areaKey);
    }
  });

  areasToAdd.forEach(({ areaKey, area, color }) => {
    if (alertAreaLayers.has(areaKey)) return;
    const layer = createAreaLayer(area, color);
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


// ---- "Alert areas" modal: one row per category with its colour ----

function buildAreaRowsFromEntries(entries) {
  return entries
    .filter(entry => entry.color)
    .map(entry => ({ category: entry.category, color: entry.color.toUpperCase(), isNew: false }));
}


// New = added in this session; Default = same colour as the packaged one; Custom = anything else.
function getAreaRowOrigin(row) {
  if (row.isNew) return "New";
  const defaultEntry = areaDefaultColors.find(entry => entry.category === row.category);
  return defaultEntry && defaultEntry.color.toUpperCase() === row.color ? "Default" : "Custom";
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

  const colorCell = $('<span class="area-colour-cell"></span>').append(
    $('<input type="color" class="modal-input area-color-input">').val(row.color.toLowerCase()),
    $('<span class="area-hex"></span>').text(row.color)
  );
  const originChip = $("<span></span>");
  updateAreaOriginChip(originChip, row);

  return $('<div class="icon-bulk-row"></div>').attr("data-index", index).append(
    $('<div class="icon-bulk-row-main area-grid"></div>').append(
      $('<span class="icon-bulk-number"></span>').text(index + 1),
      categorySelect,
      colorCell,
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
    : "Categories without a row are drawn in grey. The first category of an alert that has a colour wins.");
}


function renderAreaColorRows() {
  const body = $("#area-colors-body");
  const scrollPosition = body.scrollTop();
  const usedCategories = new Set(areaColorRows.map(row => row.category).filter(Boolean));
  const list = $("#area-colors-list").empty();
  areaColorRows.forEach((row, index) => list.append(buildAreaColorRow(row, index, usedCategories)));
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
  areaColorRows.push({ category: "", color: NEW_AREA_ROW_COLOR, isNew: true });
  renderAreaColorRows();
  $("#area-colors-body").scrollTop($("#area-colors-body")[0].scrollHeight);
}


function restoreDefaultAreaColors() {
  areaColorRows = buildAreaRowsFromEntries(areaDefaultColors);
  renderAreaColorRows();
}


async function saveAreaColorRows() {
  const rowsToSave = areaColorRows.map(row => ({ category: row.category, color: row.color }));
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
