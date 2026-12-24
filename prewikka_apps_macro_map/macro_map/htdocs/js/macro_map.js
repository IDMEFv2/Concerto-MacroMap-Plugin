/*
 * File: macro_map.js
 *
 * Purpose: main script of the Macro Map page. It builds the Leaflet map and the entity markers (icon, alert badge,
 * name label, tooltip and menu), reads the alerts and refreshes them, draws the infrastructure links, and handles
 * the modals: Upload Entities and use cases, Color Rules, Global Settings and Icons Management (single and bulk
 * upload). It also keeps the entity focus mode and saves and restores the map state, per user.
 *
 * Loaded by templates/macro_map.mak after macro_map_icons.js, macro_map_utils.js, macro_map_api.js,
 * macro_map_related_icons.js, macro_map_areas.js and macro_map_draw.js, whose functions and constants it uses
 * (alert areas, drawing, source and target icons, backend calls, helpers). The template calls initializeMap() once
 * every script is loaded. Libraries: Leaflet, jQuery, jQuery UI (draggable, resizable), Select2, moment, FileSaver.
 * Backend routes: see the views_*.py files of the plugin.
 *
 * Comments in this file: "conf:" marks a value that is changed only in the code, "ui:" a variable that the user
 * changes from the interface (the comment says where).
 *
 * Functions, grouped by area (inside a group, in the order of the file):
 *
 *   --- User data and startup ---
 *   loadCurrentUserId              - Reads the logged-in user id from /macro_map/get_current_user; empty on error.
 *   userLocalKey                   - Builds the per-user localStorage key, or null when no user is recognised.
 *   readUserLocal                  - Reads a localStorage value of the current user; null when there is no user.
 *   writeUserLocal                 - Writes a localStorage value for the current user; does nothing without a user.
 *   removeUserLocal                - Removes a localStorage value of the current user.
 *   initializeMap                  - Startup: builds the Leaflet map, loads icons and saved state, binds all buttons and map events.
 *
 *   --- Entity markers and menu ---
 *   buildMicroMapMenuForEntity     - Builds the Micro Map menu items (one per SVG plan) for an entity from the plans cache.
 *   updateEntityDataAndGraphics    - Recomputes alert counts and related icons, then creates or updates the entity marker, badge, name and tooltip.
 *   openEntityMenu                 - Fills the Micro Map submenu and opens the entity popover next to the clicked icon or banner.
 *   getEntityAlertsFromBulkData    - Picks an entity's alerts from the bulk alerts result by normalised entity name.
 *   setRefreshButtonState          - Enables or disables the refresh button and sets its tooltip while data loads.
 *   refreshMacroData               - Refresh button: fetches alerts, independent targets and areas in bulk and redraws only what changed.
 *   clearAllMarkersFromMap         - Removes all entity markers, badges, names, related icons and links from the map.
 *   deleteMarkerFromMap            - Removes one entity from the map and from mapEntities, redraws links and saves the state.
 *   show_popover                   - Positions and shows the entity popover menu next to a node, choosing the side with most space.
 *
 *   --- Entity icons and tooltips ---
 *   createEntityTooltipHtml        - Builds the tooltip HTML of an entity: name, flag, location, coordinates and alert counts.
 *   assignIcon                     - Builds the Leaflet icon of an entity: SVG coloured by rules, with optional flag badge.
 *   buildBadgeIcon                 - Wraps the alert badge HTML in a Leaflet divIcon.
 *   buildNameBadge                 - Wraps the name label HTML in a Leaflet divIcon.
 *   createBadgeHtml                - Builds the High/Medium/Low/Info counters HTML; clickable (opens the alerts table) only above the visibility zoom.
 *   createNameBadgeHtml            - Builds the HTML of the entity name label placed next to the icon.
 *   getMacroAlertsHtmlForTooltip   - Builds the coloured High/Medium/Low/Info counters HTML used in the entity tooltip.
 *
 *   --- Badges and names visibility ---
 *   updateBadgesVisibility         - Re-applies badge and name visibility to every entity for the current zoom (zoomend handler).
 *   setLayerVisibility             - Adds or removes a Leaflet layer from the map only if its state differs.
 *   applyBadgeVisibility           - Shows or hides an entity's badge by zoom, global switch and focus mode; rebuilds it when clickability changes.
 *   applyNameVisibility            - Shows or hides an entity's name label by zoom, global switch and focus mode.
 *
 *   --- Upload and use cases ---
 *   openUploadModal                - Opens the Upload Entities modal, refreshes the use case list and saves the modal state.
 *   showUsecaseMessage             - Shows a message in the Use cases section of the upload modal.
 *   showUploadMessage              - Shows a message in the file upload section of the upload modal.
 *   getSelectedUsecase             - Returns the use case entry selected in the list, or null.
 *   updateUsecaseButtons           - Enables or disables Add, Replace, Download and Delete according to the selection (Delete only for user files).
 *   fetchNameList                  - GET of a name list from the backend; returns the given field as an array, empty on error.
 *   refreshUsecasesList            - Reloads presets and user use cases from the backend and refills the list, keeping the selection.
 *   fetchUsecaseCsv                - POSTs to load_preset or load_usecase and returns the CSV text; shows a message on failure.
 *   downloadSelectedUsecase        - Download button: saves the selected use case as a CSV file with BOM.
 *   replaceMapWithSelectedUsecase  - Replace button: loads the selected use case on the map instead of the current entities.
 *   addSelectedUsecaseToMap        - Add button: sends the use case CSV to upload_csv and merges its entities into the map.
 *   deleteSelectedUsecase          - Delete button: asks confirmation, calls delete_usecase for a user file and refreshes the list.
 *   uploadCsvToMyUseCases          - Submit button: validates and saves the chosen CSV in the user's use cases via upload_csv (overwrite after confirm).
 *   submitCsvContentToMap          - Replace flow: validates the CSV with upload_csv, renders its assets on the map and closes the modal.
 *   renderUploadedAssetsOnMap      - Clears the map and rebuilds entities, alerts, plans, targets, areas and links from uploaded assets.
 *   createMapEntityFromAsset       - Builds a map entity object from an asset of the CSV, applying the global size if enabled.
 *   updateEntitiesWithBulkAlerts   - Fetches bulk alerts and applies them to the given entities; on error draws them with no alerts.
 *   fitMapToEntitiesAndSave        - Zooms the map to contain all entities, stores that view as default and saves the state.
 *   addAssetsToMap                 - Merges CSV assets into the map (replace same name+coordinates, add the rest) and shows the result message.
 *
 *   --- Colour rules ---
 *   openRulesModal                 - Opens the Color Rules modal for an entity and renders its rules.
 *   renderRulesGrid                - Renders the list of colour rules of an entity into the modal container.
 *   renderRuleContentCell          - Builds the HTML of one rule (percentage or regex type) with its editable fields.
 *   bindRulesEditor                - Binds change and delete events of the rules grid: edits a rule, redraws the icon and saves the state.
 *   refreshEntityIcon              - Rebuilds the main icon of an entity so the colour rules are re-evaluated.
 *   addRuleToMarker                - Insert Rule button: adds a percentage or regex rule at the chosen position, redraws and saves.
 *
 *   --- Map view and layers ---
 *   setDefaultPosition             - Toolbar button: stores the current centre and zoom as the default view and saves the state.
 *   resetMapPosition               - Toolbar button: moves the map back to the saved default view.
 *   centerMapOnEntity              - Menu action: centres the map on the entity keeping the current zoom.
 *   centerAndZoomMapOnEntity       - Menu action: centres and zooms on the entity to the focus zoom and marks it as focus candidate.
 *   restoreDefaultMapPosition      - Restore Position button: sets the view to the system default, saves and closes Settings.
 *   createMapLayer                 - Builds the Leaflet tile layer for a layer key.
 *   setMapLayer                    - Replaces the tile layer with the chosen one; returns false when unchanged.
 *
 *   --- Entity focus mode ---
 *   canFocusEntity                 - Tells whether an entity can be in focus mode: zoom from the focus zoom up, in view and alone on screen.
 *   findLoneEntityInView           - Returns the only entity inside the visible area when the zoom allows the focus; null otherwise.
 *   refreshEntityFocus             - On moveend, after loading and after settings: ends the focus when no longer valid, starts it for the Center and zoom candidate or for a lone entity.
 *   startEntityFocus               - Enters focus: hides icon, badge, name and links of the entity and shows the top banner.
 *   dismissEntityFocus             - Esc or close button: leaves the focus and keeps that entity out of focus until it stops qualifying.
 *   endEntityFocus                 - Leaves focus: brings back icon, badge, name and links and clears the focus state.
 *   clearEntityFocusState          - Resets focus ids and hides the banner without restoring the layers.
 *   getFocusedEntity               - Returns the entity currently in focus mode, or null.
 *   buildEntityFocusBanner         - Creates the banner element with name, tooltip, menu and close button, once, inside the map container.
 *   showEntityFocusBanner          - Shows the focus banner with the name of the focused entity.
 *
 *   --- Map state save/load ---
 *   loadSavedMapState              - Loads settings, default view and entities from load_macro_state, then alerts, targets, areas and links.
 *   saveCurrentMapState            - POSTs entities, rules, default view and global settings to save_state.
 *
 *   --- Modals and session state ---
 *   normalizeModalPositionForDrag  - Converts a centred modal to absolute left/top pixels so jQuery UI can drag or resize it.
 *   initializeDraggableModals      - Makes the modals draggable by their header, once each.
 *   initializeResizableModals      - Makes the modals with data-resizable resizable from all sides, once each.
 *   centerModal                    - Centres a modal in the window and makes it visible.
 *   openEmergencyModal             - Opens the Emergency Service Request modal (static proof of concept) for the chosen service.
 *   closeEmergencyModal            - Closes the emergency modal.
 *   saveModalSessionState          - Saves in localStorage which modal is open and its form values (visible Settings, Upload and Rules modals only).
 *   clearModalSessionState         - Removes the saved modal state from localStorage.
 *   collectModalFormState          - Reads values of inputs, selects and textareas of a modal into an object.
 *   applyModalFormState            - Writes saved values back into the fields and realigns the dependent disabled states.
 *   bindModalSessionAutoSave       - Saves the modal state on change and blur of its fields.
 *   restoreModalState              - After a reload reopens the Settings, Upload or Rules modal that was open and restores its fields.
 *
 *   --- Global Settings ---
 *   openSettingsModal              - Opens Global Settings, fills the fields from the current values and saves the modal state.
 *   closeSettingsModal             - Closes Global Settings and clears the saved modal state.
 *   applyGlobalSettings            - Apply Settings button: reads and normalises the form, updates globals, redraws the map and saves the state.
 *   resetMap                       - Reset Map button: after confirmation calls reset_state, empties the map and saves an empty state.
 *   normalizeLinkColor             - Accepts a #RRGGBB colour, otherwise returns the default link colour.
 *   normalizeRelatedIconMinZoom    - Clamps the Source and Target minimum zoom to its range.
 *   normalizeEntityFocusZoom       - Clamps the entity focus zoom to its range.
 *   normalizeFocusIconReturnZoom   - Clamps the icon return zoom to its range.
 *   normalizeZoomScaleStep         - Clamps the zoom step percentage to its range.
 *   getZoomScaleSteps              - Returns the number of scale steps for a zoom level from the breakpoints.
 *   getIconZoomScale               - Computes the icon scale factor for a zoom level (1 when the zoom scale is off).
 *   applyIconZoomScale             - Writes the scale into the --icon-scale CSS variable of the map (zoomend handler).
 *
 *   --- Icons management ---
 *   applyIconsFilter               - Applies the origin and type filter chips to the icon tiles of the library.
 *   renderRejectedIconsBanner      - Shows the banner listing the SVG files that failed to load.
 *   buildRejectedIconTile          - Builds the red tile of a custom icon that failed validation.
 *   renderIconsGrid                - Rebuilds the icon library grid with origin and type badges and applies the filters.
 *   openIconsModal                 - Opens Icons Management on the library view.
 *   closeIconsModal                - Closes Icons Management, resets its views and clears the saved modal state.
 *   showIconsView                  - Switches the icons modal between library, bulk, upload and edit views and sets the title.
 *   updateIconActionButton         - Sets the main button label (Validate, Save, Overwrite, Save anyway) from the validation state.
 *   resetIconValidation            - Clears the validation result and preview of the icon form.
 *   renderIconValidation           - Shows the validation verdict and the SVG previews in black and red at three sizes.
 *   validateIconForm               - Validate button: asks the server to validate name and SVG and shows the result.
 *   describeIconRequestError       - Builds the error text for a failed icon request, with a hint when the connection was cut.
 *   reloadIconCatalog              - Reloads the icon list from the server and redraws the library grid.
 *   refreshMarkersUsingIcons       - Rebuilds the markers whose icon was overwritten or deleted.
 *   forceRelatedResync             - Clears the alert signatures and runs a refresh so source and target icons are rebuilt.
 *   openIconUploadForm             - Button: opens the single icon upload form.
 *   openIconBulkView               - Button: opens the multiple upload view.
 *   openIconEditForm               - Opens the edit form for an icon (or a rejected one, with the reason).
 *   loadIconFile                   - Reads an SVG file into the form textarea and proposes a name; rejects files over the limit.
 *   getCustomIconCounts            - Counts custom icons: total, overrides of defaults and new ones.
 *   updateIconResetButtons         - Shows or hides the Restore defaults and Delete all custom buttons from the custom icon counts.
 *   reloadAfterIconRemoval         - Reloads bindings and catalog after icons are removed and rebuilds the dependent markers.
 *   resetIcons                     - Restore defaults or Delete all custom button: asks confirmation, calls the reset route and reloads.
 *   deleteIconForm                 - Delete button of the edit form: asks confirmation, deletes the custom icon on the server and reloads.
 *   updateIconClassField           - Fills the Category select from the chosen type and shows it for Source and Target only.
 *   updateAssociationWarning       - Shows a notice when saving would replace the icon already tied to the category.
 *   clearIconForm                  - Empties the icon form and resets its validation.
 *   saveIconForm                   - Saves the validated icon with its association on the server, then reloads bindings and markers.
 *
 *   --- Icons bulk upload ---
 *   deriveIconNameFromFile         - Builds a valid icon name (max 40 chars) from an SVG file name.
 *   createBulkRow                  - Creates a bulk row from a file, reading its text; sets an error if too large or unreadable.
 *   getBulkRowConflicts            - Lists conflicts of a row with the other rows (same name, same type and category).
 *   getReplacedAssociationIcon     - Returns the icon that currently owns the category chosen by the row, if different.
 *   getBulkRowStatus               - Computes the level (ok, warning, error, failed, pending, saved) and messages of a bulk row.
 *   renderBulkRowStatus            - Redraws the status messages and overwrite checkbox of a bulk row.
 *   isBulkRowSkipped               - True when the name already exists and Overwrite is not ticked.
 *   isBulkRowSendable              - True when the row can be sent: status ok, warning or failed, and not skipped.
 *   refreshBulkStatuses            - Recomputes the status of every row and the summary.
 *   validateBulkRow                - Asks the server to validate a row; ignores the answer if the row changed meanwhile.
 *   addBulkFiles                   - Adds selected files up to the limit, shows the list and validates each new row.
 *   makeSelectSearchable           - Turns a select into a Select2 with search inside the modal, or refreshes it.
 *   fillBulkCategorySelect         - Fills the Category select of a row from the vocabulary of its type.
 *   buildBulkRow                   - Builds the DOM of a bulk row: number, name, type, category, remove button and status.
 *   updateBulkSummary              - Updates summary chips, footer note and Confirm and Cancel buttons from the row statuses.
 *   renderBulkList                 - Redraws all bulk rows keeping the scroll position and updates the summary.
 *   clearBulkList                  - Empties the bulk list and resets its state.
 *   getBulkRowIndex                - Returns the index of the bulk row that contains a DOM element.
 *   resetBulkRowFailure            - Clears the previous save error of a row after an edit.
 *   describeSavedBulkRow           - Builds the success text of a saved row (association created or replaced, previous ones removed).
 *   confirmBulkUpload              - Confirm button: saves the rows one by one via the server, then reloads bindings, catalog and markers.
 *
 *   --- Links ---
 *   normalizeLinkStyle             - Accepts solid, dashed or dotted, otherwise solid.
 *   normalizeLinkWeight            - Accepts an integer in the allowed range, otherwise the default thickness.
 *   getLinkEndpoints               - Computes the two ends of a link on the facing sides of the icons; null when they touch.
 *   drawInfrastructureLinks        - Redraws all links of the links_to column as polylines, skipping the focused entity.
 */
"use strict";

// conf: initial map centre and zoom when no view is saved (also used by Restore Position and Reset Map)
const SYSTEM_DEFAULT = { center: [47, 10], zoom: 5 };
// Zoom of "Center and zoom map on entity": 16 is about 1-2 km of terrain across the map.
const DEFAULT_ENTITY_FOCUS_ZOOM = 16;
const MIN_ENTITY_FOCUS_ZOOM = 3;
const MAX_ENTITY_FOCUS_ZOOM = 19;
// Zoom level below which the entity icon comes back after Center and zoom.
const DEFAULT_FOCUS_ICON_RETURN_ZOOM = 15;
const MIN_FOCUS_ICON_RETURN_ZOOM = 3;
const MAX_FOCUS_ICON_RETURN_ZOOM = 19;
const DEFAULT_LINK_COLOR = "#34495e";
const DEFAULT_LINK_WEIGHT = 5;
const MIN_LINK_WEIGHT = 1;
const MAX_LINK_WEIGHT = 10;
// conf: below this angle from the horizontal a link leaves from the left/right side of the icon, otherwise from the top/bottom
const LINK_SIDE_ANGLE_DEGREES = 45;
// ui: Global Settings > Links > Link color, Link thickness, Link style
let linkColor = DEFAULT_LINK_COLOR;
let linkWeight = DEFAULT_LINK_WEIGHT;
let linkStyle = "solid";
const DEFAULT_ZOOM_SCALE_STEP_PERCENT = 20;
const MIN_ZOOM_SCALE_STEP_PERCENT = 0;
const MAX_ZOOM_SCALE_STEP_PERCENT = 40;
// conf: lowest icon scale factor, reached at low zoom
const MIN_ICON_ZOOM_SCALE = 0.2;
// conf: icon size by zoom: steps of the zoom step percentage, negative below each breakpoint, positive from the last one up
const ZOOM_SCALE_BREAKPOINTS = [{ below: 4, steps: -3 }, { below: 5, steps: -2 }, { below: 6, steps: -1 }, { below: 12, steps: 0 }];
const ZOOM_SCALE_STEPS_ABOVE = 1;
const DEFAULT_RELATED_ICON_MIN_ZOOM = 9;
const MIN_RELATED_ICON_MIN_ZOOM = 3;
const MAX_RELATED_ICON_MIN_ZOOM = 18;
// ui: Global Settings > Visibility > Target minimum zoom, Source minimum zoom
let targetMinZoom = DEFAULT_RELATED_ICON_MIN_ZOOM;
let sourceMinZoom = DEFAULT_RELATED_ICON_MIN_ZOOM;
// ui: Global Settings > Icons and Labels > Scale icons with zoom, Zoom step, Entity focus zoom, Hide a lone entity icon from zoom
let zoomScaleEnabled = true;
let zoomScaleStepPercent = DEFAULT_ZOOM_SCALE_STEP_PERCENT;
let entityFocusZoom = DEFAULT_ENTITY_FOCUS_ZOOM;
let focusIconReturnZoom = DEFAULT_FOCUS_ICON_RETURN_ZOOM;
// ui: Set Default Position button (toolbar) and Global Settings > Restore Position
let defaultView = { ...SYSTEM_DEFAULT };
let sessionView = null;
let currentUserId = "";
var map;
var bounds;
var dbIcons;
var mapEntities = [];
let selectedEntityId = null;
let focusedEntityId = null;
let focusCandidateEntityId = null;
let dismissedFocusEntityId = null;
// ui: Global Settings > History Tracking > Max past positions to display
let past_positions_limit = 10;
// ui: Global Settings > Visibility > Show alert badges
let allBadgesVisible = true;
// ui: Global Settings > Visibility > Show entity names
let allNamesVisible = true;
// ui: Global Settings > History Tracking > Enable history tracking
let showHistory = true;
// ui: Global Settings > Visibility > Show sources
let allDronesVisible = true;
// ui: Global Settings > Visibility > Show targets
let allTargetsVisible = true;
// ui: Global Settings > History Tracking > Enable target history tracking
let showTargetHistory = true;
// ui: Global Settings > Icons and Labels > Use global icon size, Global size
let globalSizeEnabled = false;
let globalEntitySize = 32;
// ui: Upload Entities window > Select / Clear file
let selectedCsvFile = null;
let selectedCsvText = null;
let mapLayer = null;
// ui: Global Settings > Icons and Labels > Alert badge font size, Name label font size
let alertDisplaySize = 11;
let nameDisplaySize = 11;
// ui: Global Settings > Map > Map layer
let currentMapLayerKey = "osm";
let isRefreshInProgress = false;
let _svgPlansCache = {};
let isRestoringModalState = false;
let independentTargets = [];
let independentTargetLines = {};


// conf: folder of the flag SVGs and look (border, background, shadow) of the flag badge
const FLAG_PATH = "macro_map/assets/flags/";
const FLAG_STYLE = {
  border: "0.5px solid #333",
  background: "white",
  boxShadow: "1px 1px 3px rgba(0,0,0,0.3)"
};


// conf: available map layers (tile URL, attribution, maximum zoom); a layer added here also needs an option in the template
const MAP_LAYER_CONFIGS = {
  osm: {
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    options: {
      attribution: "© OpenStreetMap contributors",
      maxZoom: 19,
      noWrap: true,
    }
  },
  // Disabled: CARTO now requires an API key for these tiles (watermarks "API KEY REQUIRED" without one).
  // Pending decision with the coordinator on a replacement (candidate: Esri World Light Gray Canvas, no key required).
  // voyager: {
  //   url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
  //   options: {
  //     attribution: "© OpenStreetMap contributors © CARTO",
  //     subdomains: "abcd",
  //     maxZoom: 19,
  //     noWrap: true,
  //   }
  // }
};


async function loadCurrentUserId() {
  try {
    const response = await $.ajax({ url: "/macro_map/get_current_user", method: "GET", dataType: "json" });
    currentUserId = String((response && response.user_id) || "").trim();
  } catch (e) {
    console.error("Error loading current user", e);
    currentUserId = "";
  }
}


// Browser data is kept per user; with no recognised user nothing is read or written.
function userLocalKey(baseKey) {
  return currentUserId ? `${baseKey}:${currentUserId}` : null;
}

function readUserLocal(baseKey) {
  const key = userLocalKey(baseKey);
  return key ? localStorage.getItem(key) : null;
}

function writeUserLocal(baseKey, value) {
  const key = userLocalKey(baseKey);
  if (key) localStorage.setItem(key, value);
}

function removeUserLocal(baseKey) {
  const key = userLocalKey(baseKey);
  if (key) localStorage.removeItem(key);
}


async function initializeMap() {
  await loadCurrentUserId();
  dbIcons = await loadIcons();
  await loadIconBindings();

  const localData = readUserLocal('map_last_view');
  if (localData) {
    try {
      const parsed = JSON.parse(localData);
      sessionView = { center: [parsed.lat, parsed.lng], zoom: parsed.zoom };
    } catch (e) { console.error("Error parsing LocalStorage", e); }
  }

  const startView = sessionView || SYSTEM_DEFAULT;

  // conf: limits of the map: the whole world, minimum zoom and stiffness of the limits (L.map options below)
  const corner1 = L.latLng(-90, -180);
  const corner2 = L.latLng(90, 180);
  bounds = L.latLngBounds(corner1, corner2);

  map = L.map("map", {
    center: startView.center,
    zoom: startView.zoom,
    minZoom: 2.9,
    maxBounds: bounds,
    maxBoundsViscosity: 1.0,
    worldCopyJump: false
  });

  // The independent targets of a previous map keep their icon in its pane: they are rebuilt on the new map
  removeAllIndependentTargets();

  mapLayer = createMapLayer(currentMapLayerKey).addTo(map);
  // conf: scale bar of the map: position and units
  L.control.scale({ position: "bottomleft", metric: true, imperial: true }).addTo(map);
  applyIconZoomScale();
  createAlertAreasPane();
  initPolygonDrawing();
  await loadAreaColors();

  map.on("zoomend", applyIconZoomScale);
  map.on("zoomend", updateBadgesVisibility);
  map.on("zoomend", drawInfrastructureLinks);
  map.on("zoomend", updateRelatedIconsVisibility);
  map.on("moveend", refreshEntityFocus);
  // Capture phase: runs before the drawing handler, so Esc ends the drawing first and the focus only when no drawing is active.
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && focusedEntityId !== null && !polygonDrawing.active) dismissEntityFocus();
  }, true);

  map.on('moveend', function () {
    const state = {
      lat: map.getCenter().lat,
      lng: map.getCenter().lng,
      zoom: map.getZoom()
    };
    writeUserLocal('map_last_view', JSON.stringify(state));
  });

  await loadSavedMapState();
  await restoreModalState();
  
  initializeDraggableModals();
  initializeResizableModals();

  $("#view-config-edit-mode").off("change").on("change", function () {
    $(".map-controls .controls-button").toggle($(this).prop("checked"));
    if (!$(this).prop("checked")) stopPolygonDrawing();
  }).change();

  // The cross in the header does the same as the Close (or Cancel) button of the modal.
  $(document).on("click", ".modal-x-button", function () {
    document.getElementById($(this).data("closeButton"))?.click();
  });

  $("#close-upload-button").on("click", function () {
    $('#upload-modal').css('display', 'none');
    $('#modal-mask').css('display', 'none');
    clearModalSessionState('close-upload');
  })

  $("#close-rules-button").on("click", function () {
    $('#rules-modal').css('display', 'none');
    $('#modal-mask').css('display', 'none');
    clearModalSessionState('close-rules');
  })

  $("#add-rule-button").on("click", function () {
    $('#add-rule-button').css('display', 'none');
    $('#insert-rules-div').css('display', 'flex');
  })

  $("#cancel-rules-button").on("click", function () {
    $('#add-rule-button').css('display', 'flex');
    $('#insert-rules-div').css('display', 'none');
  })

  $("#insert-rules-button").on("click", function () {
    addRuleToMarker();
    $('#add-rule-button').css('display', 'flex');
    $('#insert-rules-div').css('display', 'none');
  })

  $("#center_map_on_entity").on("click", function () {
    if (selectedEntityId !== null) {
      const entity = mapEntities.find(e => e.id === selectedEntityId);
      if (entity) {
        centerMapOnEntity(entity);
      }
    }
  });

  $("#center_and_zoom_map_on_entity").on("click", function () {
    if (selectedEntityId !== null) {
      const entity = mapEntities.find(e => e.id === selectedEntityId);
      if (entity) {
        centerAndZoomMapOnEntity(entity);
      }
    }
  });

  $("#select-csv-button").off("click").on("click", function () {
    $("#csv-file-input").val("");
    $("#csv-file-input").click();
  });

  $("#clear-csv-button").off("click").on("click", function () {
    selectedCsvFile = null;
    selectedCsvText = null;
    $("#csv-filename").val("");
    $("#submit-csv-button").prop("disabled", true);
  });

  $("#submit-csv-button").prop("disabled", true);
  $("#submit-csv-button").off("click").on("click", async function () {
    await uploadCsvToMyUseCases(selectedCsvText, selectedCsvFile ? selectedCsvFile.name : "");
  });

  $("#usecases-list").off("change dblclick").on("change", updateUsecaseButtons).on("dblclick", addSelectedUsecaseToMap);
  $("#add-usecase-button").off("click").on("click", addSelectedUsecaseToMap);
  $("#replace-usecase-button").off("click").on("click", replaceMapWithSelectedUsecase);
  $("#delete-usecase-button").off("click").on("click", deleteSelectedUsecase);
  $("#download-usecase-button").off("click").on("click", downloadSelectedUsecase);

  $("#csv-file-input").off("change").on("change", function (event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const isCsv = (file.type && file.type.includes("csv")) || (file.name || "").toLowerCase().endsWith(".csv");
    if (!isCsv) {
      console.error("Please select a CSV file");
      $(this).val("");
      return;
    }

    selectedCsvFile = file;
    $("#csv-filename").val(file.name);

    const reader = new FileReader();
    reader.onload = function (e) {
      selectedCsvText = (e.target.result || "");
      $("#submit-csv-button").prop("disabled", false);
    };
    reader.onerror = function () {
      console.error("Failed to read file");
      selectedCsvFile = null;
      selectedCsvText = null;
      $("#csv-filename").val("");
      $("#submit-csv-button").prop("disabled", true);
    };

    reader.readAsText(file);
  });

  map.on("movestart", function () {
    $("#MacroPopoverOption").hide();
  });

  map.on('click', function () {
    $("#MacroPopoverOption").hide();
  });

  $("#edit_rules").off("click").on("click", function (e) {
    e.preventDefault();
    e.stopPropagation();

    const id = selectedEntityId ?? Number($("#MacroPopoverOption").attr("data-selected-entity-id"));
    if (id == null) {
      console.warn("No selected entity");
      return;
    }

    const entity = mapEntities.find(x => x.id == id);
    if (!entity) {
      console.warn("Entity not found:", id);
      return;
    }

    openRulesModal(entity);
    $("#MacroPopoverOption").hide();
  });

  $("#delete_marker").off("click").on("click", function (e) {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm("Are you sure you want to permanently delete this entity? This action cannot be undone.")) {
      return;
    }

    const id = selectedEntityId ?? Number($("#MacroPopoverOption").attr("data-selected-entity-id"));
    if (id == null) {
      console.warn("No selected entity");
      return;
    }

    const entity = mapEntities.find(x => x.id == id);
    if (!entity) {
      console.warn("Entity not found:", id);
      return;
    }

    deleteMarkerFromMap(entity);
    $("#MacroPopoverOption").hide();
  });

  $("#alerts_table").on("click", function () {
    const id = selectedEntityId ?? Number($("#MacroPopoverOption").attr("data-selected-entity-id"));
    if (id == null) {
      console.warn("No selected entity");
      return;
    }

    const entity = mapEntities.find(x => x.id == id);
    if (!entity) {
      console.warn("Entity not found:", id);
      return;
    }

    navigate_to_table(entity.entity_name, undefined);
  })

  $("#call_guard").on("click", function () {
    openEmergencyModal("Guard");
    $("#MacroPopoverOption").hide();
  });

  $("#call_police").on("click", function () {
    openEmergencyModal("Police");
    $("#MacroPopoverOption").hide();
  });

  $("#call_firefighters").on("click", function () {
    openEmergencyModal("Firefighters");
    $("#MacroPopoverOption").hide();
  });

  $("#emergency-submit-button").off("click").on("click", function () {
    $("#emergency-form-fields").hide();
    $("#emergency-confirmation").show();
  });

  $("#emergency-delete-button").off("click").on("click", function () {
    closeEmergencyModal();
  });

  $("#emergency-close-confirmation-button").off("click").on("click", function () {
    closeEmergencyModal();
  });

  $(document).on("change", "#enable-history-tracking", function () {
    $("#past-positions-input").prop("disabled", !$(this).is(":checked"));
  });

  $(document).on("change", "#enable-global-size", function () {
    $("#global-entity-size-input").prop("disabled", !$(this).is(":checked"));
  });

  $(document).on("change", "#enable-zoom-scale", function () {
    $("#zoom-scale-step-input").prop("disabled", !$(this).is(":checked"));
  });

  
  // Update navigation function to accept planName
  window.navigate_to_micro_map = function(assetRef, refType, planName) {
      const safeAssetRef = String(assetRef || "").trim();
      const safeRefType = String(refType || "entity_name").trim() || "entity_name";
      const safePlanName = String(planName || "").trim();

      // Set navigation context and redirect
      $.ajax({
        url: "/macro_map/navigate_to_micro_map",
        type: "POST",
        data: {
          asset_ref: safeAssetRef,
          ref_type: safeRefType,
          source: "macro_map",
          svg_name: safePlanName
        },
        complete: function(xhr, status) {
          window.location.href = "/micro_map";
        }
      });
    };

  bindRulesEditor("#rules-grid-container");
  bindModalSessionAutoSave();
}


function openUploadModal(shouldPersistState = true) {
  initializeDraggableModals();
  $("#upload-modal").css('display', 'flex');
  showUsecaseMessage("");
  showUploadMessage("");
  refreshUsecasesList();
  centerModal($("#upload-modal"));
  $('#modal-mask').css('display', 'flex');
  if (shouldPersistState) {
    saveModalSessionState('upload-modal', null, 'open');
  }
}


function buildMicroMapMenuForEntity(entity) {
  const assetRef = entity && entity.entity_name ? String(entity.entity_name).trim() : "";
  if (!assetRef) {
    return [{ label: "Open Micro Map", planName: "", action: () => window.navigate_to_micro_map("", "entity_name", "") }];
  }
  const plans = (Array.isArray(_svgPlansCache[assetRef]) ? _svgPlansCache[assetRef] : [])
    .map((name) => String(name || "").trim())
    .filter(Boolean);
  if (plans.length > 0) {
    return plans.map(planName => ({
      label: planName,
      planName: planName,
      action: () => window.navigate_to_micro_map(assetRef, "entity_name", planName)
    }));
  } else {
    return [{ label: "Open Micro Map", planName: "", action: () => window.navigate_to_micro_map(assetRef, "entity_name", "") }];
  }
}


function updateEntityDataAndGraphics(obj, alerts, addToMapNow = true) {
  if (Array.isArray(alerts)) {
    obj._lastAlertsSignature = buildAlertsSignature(alerts);
    obj.a_high = 0; obj.a_medium = 0; obj.a_low = 0; obj.a_info = 0;

    if (alerts.length > 0) {
      obj.a_high = countAlerts(alerts, "High");
      obj.a_medium = countAlerts(alerts, "Medium");
      obj.a_low = countAlerts(alerts, "Low");
      obj.a_info = countAlerts(alerts, "Info");

      const cache = buildAlertDescriptionCache(alerts);
      obj.alert_text = cache.alert_text;
      obj._alertDescLoaded = true;
    } else {
      obj.alert_text = "";
      obj._alertDescLoaded = true;
    }

    syncRelatedIconsFromAlerts(obj, alerts, addToMapNow);
  }

  const newIcon = assignIcon(obj.iconType, obj.id, obj.marker_size, obj.nationality);
  const mainIconSignature = buildMainIconSignature(obj);
  const badgeIconSignature = buildBadgeIconSignature(obj);
  const nameIconSignature = buildNameIconSignature(obj);
  const tooltipSignature = buildTooltipSignature(obj);

  if (obj.marker) {
    if (obj._mainIconSignature !== mainIconSignature) {
      obj.marker.setIcon(newIcon);
      obj._mainIconSignature = mainIconSignature;
    }

    if (obj.badge_marker && obj._badgeIconSignature !== badgeIconSignature) {
      obj.badge_marker.setIcon(buildBadgeIcon(obj));
      obj._badgeIconSignature = badgeIconSignature;
    }

    if (obj.name_marker && obj._nameIconSignature !== nameIconSignature) {
      obj.name_marker.setIcon(buildNameBadge(obj));
      obj._nameIconSignature = nameIconSignature;
    }

    if (obj._tooltipSignature !== tooltipSignature) {
      const updatedContent = createEntityTooltipHtml(obj);
      obj.marker.setTooltipContent(updatedContent);
      obj._tooltipSignature = tooltipSignature;
    }
  } else {
    obj.marker = L.marker([obj.lat, obj.lng], { icon: newIcon });
    obj.badge_marker = L.marker([obj.lat, obj.lng], { icon: buildBadgeIcon(obj), interactive: true });
    obj.name_marker = L.marker([obj.lat, obj.lng], { icon: buildNameBadge(obj), interactive: false });
    obj._mainIconSignature = mainIconSignature;
    obj._badgeIconSignature = badgeIconSignature;
    obj._nameIconSignature = nameIconSignature;

    if (addToMapNow) {
      obj.marker.addTo(map);
      // Secondary markers are mounted only when actually visible.
      applyBadgeVisibility(obj);
      applyNameVisibility(obj);
    }

    const tooltipHtml = createEntityTooltipHtml(obj);
    // conf: entity tooltip: direction, offset and CSS class
    obj.marker.bindTooltip(tooltipHtml, {
      permanent: false,
      direction: 'top',
      offset: [0, -10],
      className: 'entity-rich-tooltip'
    });
    obj._tooltipSignature = tooltipSignature;

    obj.marker.on('click', function () {
      openEntityMenu(obj, $(this._icon));
    });
  }
}


// Opens the entity menu (centre, zoom, colour rules, Micro Map plans) next to the given element.
function openEntityMenu(obj, anchorElement) {
  selectedEntityId = obj.id;
  $("#MacroPopoverOption").attr("data-selected-entity-id", obj.id);
  const microMapUl = $("#MacroPopoverOption .popover li").filter(function() {
    return $(this).children("a").text().trim() === "Micro Map";
  }).first().children("ul.dropdown-menu").first();
  if (microMapUl.length) {
    microMapUl.empty();
    const items = buildMicroMapMenuForEntity(obj);
    items.forEach(item => {
      const li = $("<li><a href='#'></a></li>");
      li.children("a").text(item.label);
      li.on("click", function(e) {
        e.preventDefault();
        e.stopPropagation();
        $("#MacroPopoverOption").hide();
        const clickedPlanName = String(item.planName || item.label || "").trim();
        window.navigate_to_micro_map(obj.entity_name, "entity_name", clickedPlanName);
      });
      microMapUl.append(li);
    });
  } else {
    console.warn("[marker.click] Micro Map submenu container not found in popover");
  }
  show_popover(anchorElement);
}


function getEntityAlertsFromBulkData(bulkData, entity) {
  if (!entity) return [];
  const normalizedKey = normalizeMacroEntityKey(entity.entity_name);
  return (bulkData && (bulkData[normalizedKey] || bulkData[entity.entity_name])) || [];
}


function setRefreshButtonState(isLoading) {
  const $button = $("#refresh-data");
  if (!$button.length) return;

  $button.prop("disabled", isLoading);
  $button.attr("title", isLoading ? "Refreshing Data..." : "Refresh Data");
}


async function refreshMacroData() {
  if (isRefreshInProgress) {
    return;
  }

  isRefreshInProgress = true;
  setRefreshButtonState(true);

  try {
    const dates = await getMacroDates();
    if (!dates) {
      return;
    }

    const response = await fetchAllAlertsBulk(dates);
    if (!response || response.status !== "success") {
      return;
    }

    const bulkData = response.data || {};
    let changedEntities = 0;

    mapEntities.forEach(entity => {
      const entityAlerts = getEntityAlertsFromBulkData(bulkData, entity);
      const nextSignature = buildAlertsSignature(entityAlerts);
      const currentSignature = entity._lastAlertsSignature || "";

      if (nextSignature === currentSignature) {
        return;
      }

      updateEntityDataAndGraphics(entity, entityAlerts, true);
      changedEntities += 1;
    });

    if (changedEntities > 0) {
      updateBadgesVisibility();
      updateRelatedIconsVisibility();
    }

    const independentTargetsResponse = await fetchIndependentTargetsBulk(dates);
    if (independentTargetsResponse && independentTargetsResponse.status === "success") {
      syncIndependentTargets(independentTargetsResponse.data || []);
    }

    await refreshAlertAreas(dates);
  } catch (err) {
    console.error("Manual refresh failed", err);
  } finally {
    setRefreshButtonState(false);
    isRefreshInProgress = false;
  }
}


function createEntityTooltipHtml(obj) {
  const safeName = escapeHtml(obj.name);
  let nameDiv = `<div style="font-weight: bold; font-size: 13px;">
        ${safeName}
      </div>`;

  // Flag
  const sanitizedFlag = getFlagFileCode(obj.nationality);
  
  if(sanitizedFlag) {
    nameDiv = `<div style="font-weight: bold; font-size: 13px; display: flex; justify-content: center; align-items: center; gap: 4px;">
        ${safeName}
        <img src="${FLAG_PATH}${sanitizedFlag}.svg" 
               style="width: 16px; height: 14px; object-fit: cover; display: block;"
               onerror="this.parentElement.style.display='none';">
      </div>`;
  }
  
  return `
    <div style="text-align: center; min-width: 120px; padding: 2px;">
      ${nameDiv}
      ${obj.location ? `<div style="font-style: italic; color: #666; font-size: 11px;">${escapeHtml(obj.location)}</div>` : ''}
      ${formatEntityCoordinates(obj) ? `<div style="color: #666; font-size: 1rem;">${formatEntityCoordinates(obj)}</div>` : ''}
      ${getMacroAlertsHtmlForTooltip(obj)}
    </div>
  `;
}


function assignIcon(iconType, id, size, flagCode = null) {
  // conf: icon size used when the entity has none (the flag badge is half of it)
  const finalSize = Number(size) || 32;
  const badgeSize = Math.round(finalSize / 2);

  const fillColor = getColor(id);
  const found_icon = dbIcons.find(x => x.class_name === iconType);

  // Main icon (Asset)
  let mainIconHtml = found_icon ?
    `<div class="icon-colour icon-outlined" style="color:${fillColor}; fill:${fillColor};">${found_icon.html}</div>` :
    `<div class="icon-colour icon-outlined" style="color:${fillColor}; fill:${fillColor};">${MISSING_ICON_HTML}</div>`;

  // Sanitize flag code
  const sanitizedFlag = getFlagFileCode(flagCode);

  const combinedHtml = `
    <div style="position: relative; width: ${finalSize}px; height: ${finalSize}px; transform: scale(var(--icon-scale, 1)); transform-origin: center;">
      <div style="width: 100%; height: 100%; position: relative; z-index: 1;">
        ${mainIconHtml}
      </div>

      ${sanitizedFlag ? `
        <div class="flag-badge" style="
            position: absolute; 
            bottom: -3px; 
            left: -3px; 
            width: ${badgeSize}px; 
            height: ${badgeSize}px; 
            border: ${FLAG_STYLE.border}; 
            background: ${FLAG_STYLE.background}; 
            box-shadow: ${FLAG_STYLE.boxShadow};
            overflow: hidden;
            border-radius: 2px;
            z-index: 100;"> <img src="${FLAG_PATH}${sanitizedFlag}.svg" 
               style="width: 100%; height: 100%; object-fit: cover; display: block;"
               onerror="this.parentElement.style.display='none';">
        </div>
      ` : ''}
    </div>
  `;

  return L.divIcon({
    className: "map-icon-combined",
    html: combinedHtml,
    iconSize: [finalSize, finalSize],
    iconAnchor: [finalSize / 2, finalSize / 2],
  });
}


function buildBadgeIcon(obj) {
  return L.divIcon({
    className: "badge-icon",
    html: createBadgeHtml(obj),
    iconSize: null
  });
}


function buildNameBadge(obj) {
  return L.divIcon({
    className: "name-icon",
    html: createNameBadgeHtml(obj),
    iconSize: null
  });
}


function createBadgeHtml(obj) {
  const posClass = getBadgePosClass(obj.display_position, obj.name_position);
  const sizePx = Number(obj.marker_size) || 32;
  const radiusPx = sizePx / 2;

  const currentZoom = map ? map.getZoom() : 0;
  const isClickable = currentZoom >= obj.display_visible;

  const getOnClick = (type) => {
    return isClickable ? `onclick="navigate_to_table(${escapeHtml(JSON.stringify(obj.entity_name))}, '${type}')"` : "";
  };

  return `
    <div class="badge-box ${posClass}" style="--icon-radius:${radiusPx}px; cursor: ${isClickable ? 'pointer' : 'default'}; font-size:${alertDisplaySize}px;">
      <span class="h" ${getOnClick('High')}>${obj.a_high || 0}</span>
      <span class="m" ${getOnClick('Medium')}>${obj.a_medium || 0}</span>
      <span class="l" ${getOnClick('Low')}>${obj.a_low || 0}</span>
      <span class="i" ${getOnClick('Info')}>${obj.a_info || 0}</span>
    </div>
  `;
}


function createNameBadgeHtml(obj) {
  const posClass = getNameBadgePosClass(obj.display_position, obj.name_position);

  const sizePx = Number(obj.marker_size) || 32;
  const radiusPx = sizePx / 2;

  return `
    <div class="badge-box ${posClass}" style="--icon-radius:${radiusPx}px; font-size:${nameDisplaySize}px;">
      <span class="name-display">${escapeHtml(obj.name)}</span>
    </div>
  `;
}


function updateBadgesVisibility() {
  if (!map) return;
  const zoom = map.getZoom();

  mapEntities.forEach(obj => {
    applyBadgeVisibility(obj, zoom);
    applyNameVisibility(obj, zoom);
  });
}


function setLayerVisibility(layer, shouldShow) {
  if (!map || !layer) return;

  const isOnMap = map.hasLayer(layer);
  if (shouldShow && !isOnMap) {
    layer.addTo(map);
  } else if (!shouldShow && isOnMap) {
    map.removeLayer(layer);
  }
}


function applyBadgeVisibility(obj, currentZoom = null) {
  if (!obj || !obj.badge_marker || !map) return false;

  const zoom = currentZoom == null ? map.getZoom() : currentZoom;
  const visibleByZoom = zoom >= obj.display_visible;
  const shouldShow = visibleByZoom && allBadgesVisible && obj.id !== focusedEntityId;
  const shouldBeClickable = visibleByZoom;

  if (obj._badgeVisibleState !== shouldShow) {
    setLayerVisibility(obj.badge_marker, shouldShow);
    obj._badgeVisibleState = shouldShow;
  }

  // Rebuild badge HTML only when clickability threshold changes.
  if (obj._badgeClickableState !== shouldBeClickable) {
    obj.badge_marker.setIcon(buildBadgeIcon(obj));
    obj._badgeClickableState = shouldBeClickable;
  }

  if (shouldShow && obj.badge_marker._icon) {
    const pointerEvents = shouldShow ? "auto" : "none";
    if (obj.badge_marker._icon.style.pointerEvents !== pointerEvents) {
      obj.badge_marker._icon.style.pointerEvents = pointerEvents;
    }
  }

  return visibleByZoom;
}


function applyNameVisibility(obj, currentZoom = null) {
  if (!obj || !obj.name_marker || !map) return false;

  const zoom = currentZoom == null ? map.getZoom() : currentZoom;
  const visibleByZoom = zoom >= obj.name_visible;
  const shouldShow = visibleByZoom && allNamesVisible && obj.id !== focusedEntityId;

  if (obj._nameVisibleState !== shouldShow) {
    setLayerVisibility(obj.name_marker, shouldShow);
    obj._nameVisibleState = shouldShow;
  }

  if (shouldShow && obj.name_marker._icon) {
    if (obj.name_marker._icon.style.pointerEvents !== "none") {
      obj.name_marker._icon.style.pointerEvents = "none";
    }
  }

  return visibleByZoom;
}


// Presets (files of the plugin, never deleted) and the use cases of the user share one list.
var usecaseEntries = [];

function showUsecaseMessage(text) {
  $("#usecase-message").text(text || "");
}


function showUploadMessage(text) {
  $("#upload-message").text(text || "");
}


function getSelectedUsecase() {
  const selectedKey = $("#usecases-list").val();
  return usecaseEntries.find(entry => entry.key === selectedKey) || null;
}


function updateUsecaseButtons() {
  const selectedUsecase = getSelectedUsecase();
  $("#add-usecase-button").prop("disabled", !selectedUsecase);
  $("#replace-usecase-button").prop("disabled", !selectedUsecase);
  $("#delete-usecase-button").prop("disabled", !selectedUsecase || selectedUsecase.origin !== "user");
  $("#download-usecase-button").prop("disabled", !selectedUsecase);
}


async function fetchNameList(url, listField) {
  try {
    const res = await $.ajax({ url: url, method: "GET", dataType: "json" });
    return Array.isArray(res?.[listField]) ? res[listField] : [];
  } catch (xhr) {
    console.error(xhr?.status, xhr?.responseText);
    console.error("Failed to load " + listField);
    return [];
  }
}


async function refreshUsecasesList(keyToSelect) {
  const list = $("#usecases-list");
  if (!list.length) return;

  const previousKey = keyToSelect || list.val();
  const [presets, usecases] = await Promise.all([
    fetchNameList("/macro_map/list_presets", "presets"),
    fetchNameList("/macro_map/list_usecases", "usecases")
  ]);

  usecaseEntries = [
    ...presets.map(preset => ({ origin: "preset", filename: (preset?.filename || "").toString() })),
    ...usecases.map(usecase => ({ origin: "user", filename: (usecase?.filename || "").toString() }))
  ].filter(entry => entry.filename).map(entry => ({ ...entry, key: entry.origin + ":" + entry.filename }));

  list.empty();
  usecaseEntries.forEach(entry => {
    list.append($("<option>", { value: entry.key, text: entry.filename, title: entry.origin === "preset" ? "Preset of the plugin: it cannot be deleted" : "" }));
  });

  list.prop("disabled", usecaseEntries.length === 0);
  $("#usecases-empty").toggle(usecaseEntries.length === 0);
  if (previousKey && usecaseEntries.some(entry => entry.key === previousKey)) list.val(previousKey);
  updateUsecaseButtons();
}


async function fetchUsecaseCsv(entry) {
  const url = entry.origin === "preset" ? "/macro_map/load_preset" : "/macro_map/load_usecase";
  try {
    const res = await $.ajax({ url: url, method: "POST", dataType: "json", data: { filename: entry.filename } });
    if (res && res.status === "success") return (res.csv_content || "").toString();
  } catch (xhr) {
    console.error(xhr?.status, xhr?.responseText);
  }
  showUsecaseMessage('The use case "' + entry.filename + '" could not be read.');
  return "";
}


// Download: saves the selected use case (preset or file of the user) as a CSV file; the BOM lets Excel read the accents.
async function downloadSelectedUsecase() {
  const selectedUsecase = getSelectedUsecase();
  if (!selectedUsecase) return;

  showUsecaseMessage("");
  const csvText = await fetchUsecaseCsv(selectedUsecase);
  if (csvText) saveAs(new Blob(["\uFEFF", csvText], { type: "text/csv;charset=utf-8" }), selectedUsecase.filename);
}


// Replace: only the selected use case stays on the map.
async function replaceMapWithSelectedUsecase() {
  const selectedUsecase = getSelectedUsecase();
  if (!selectedUsecase) return;

  showUsecaseMessage("");
  const csvText = await fetchUsecaseCsv(selectedUsecase);
  if (csvText) await submitCsvContentToMap(csvText);
}


// Add: the entities of the use case join the ones on the map; the modal stays open to show what happened.
async function addSelectedUsecaseToMap() {
  const selectedUsecase = getSelectedUsecase();
  if (!selectedUsecase) return;

  showUsecaseMessage("");
  const csvText = await fetchUsecaseCsv(selectedUsecase);
  if (!csvText) return;

  try {
    const res = await $.ajax({ url: "/macro_map/upload_csv", method: "POST", dataType: "json", data: { csv_content: csvText } });
    if (!res || res.status !== "success") {
      showUsecaseMessage('The use case "' + selectedUsecase.filename + '" could not be added.');
      return;
    }
    await addAssetsToMap(res.assets || [], res.ignored_columns || []);
  } catch (xhr) {
    console.error(xhr?.status, xhr?.responseText);
    showUsecaseMessage('The use case "' + selectedUsecase.filename + '" could not be added: the CSV was rejected or the server did not answer (details in the browser console).');
  }
}


async function deleteSelectedUsecase() {
  const selectedUsecase = getSelectedUsecase();
  if (!selectedUsecase || selectedUsecase.origin !== "user") return;
  if (!window.confirm('Delete the saved use case "' + selectedUsecase.filename + '"?')) return;

  showUsecaseMessage("");
  try {
    const res = await $.ajax({
      url: "/macro_map/delete_usecase",
      method: "POST",
      dataType: "json",
      data: { filename: selectedUsecase.filename }
    });

    if (!res || res.status !== "success") {
      showUsecaseMessage((res && res.message) || "The use case could not be deleted.");
    }
  } catch (xhr) {
    console.error(xhr?.status, xhr?.responseText);
    console.error("Failed to delete use case");
  }

  await refreshUsecasesList();
}


async function uploadCsvToMyUseCases(csvText, filename) {
  if (!csvText || !filename) {
    console.error("No CSV loaded");
    return;
  }

  showUploadMessage("");
  const sameNameEntry = usecaseEntries.find(entry => entry.filename.toLowerCase() === filename.toLowerCase());
  if (sameNameEntry && sameNameEntry.origin === "preset") {
    showUploadMessage('"' + sameNameEntry.filename + '" is a built-in preset and cannot be replaced: rename the file.');
    return;
  }
  if (sameNameEntry && !confirm('Are you sure you want to replace the existing "' + sameNameEntry.filename + '" file?')) {
    return;
  }

  try {
    const res = await $.ajax({
      url: "/macro_map/upload_csv",
      method: "POST",
      dataType: "json",
      data: { csv_content: csvText, filename: filename, overwrite: Boolean(sameNameEntry) }
    });

    if (!res || res.status !== "success") {
      console.error("Upload failed");
      return;
    }

    if (!res.usecase_saved_as) {
      showUploadMessage('The file "' + filename + '" was not uploaded: ' + (res.usecase_not_saved_reason || "it could not be saved in Use cases") + ".");
      return;
    }

    selectedCsvFile = null;
    selectedCsvText = null;
    $("#csv-filename").val("");
    $("#submit-csv-button").prop("disabled", true);

    await refreshUsecasesList("user:" + res.usecase_saved_as);
  } catch (xhr) {
    console.error(xhr?.status, xhr?.responseText);
    showUploadMessage('The file "' + filename + '" was not uploaded: the CSV was rejected or the server did not answer (details in the browser console).');
  }
}


// Replace: loads a CSV (preset or file of Use cases) on the map instead of the entities already there; it never saves it in the list.
async function submitCsvContentToMap(csvText) {
  if (!csvText) {
    console.error("No CSV loaded");
    return;
  }

  try {
    const res = await $.ajax({
      url: "/macro_map/upload_csv",
      method: "POST",
      dataType: "json",
      data: { csv_content: csvText }
    });

    if (!res || res.status !== "success") {
      console.error("Upload failed");
      return;
    }

    await renderUploadedAssetsOnMap(res.assets || []);

    $('#upload-modal').css('display', 'none');
    $('#modal-mask').css('display', 'none');
    clearModalSessionState('after-upload');

    const notices = [];
    if (Array.isArray(res.ignored_columns) && res.ignored_columns.length) {
      notices.push("These columns are not recognised and were ignored: " + res.ignored_columns.join(", "));
    }
    if (notices.length) {
      alert("The CSV was loaded.\n" + notices.join("\n"));
    }
  } catch (xhr) {
    console.error(xhr?.status, xhr?.responseText);
    console.error("Upload failed (server error)");
  }
}


async function renderUploadedAssetsOnMap(assets) {
  clearAllMarkersFromMap(map);
  mapEntities = [];

  const dates = await getMacroDates();
  if (!dates) return;

  (assets || []).forEach(a => mapEntities.push(createMapEntityFromAsset(a)));

  if (mapEntities.length > 0) {
    await updateEntitiesWithBulkAlerts(mapEntities, dates);
    await fetchAllSvgPlansBulk();
  }

  try {
    const independentTargetsResponse = await fetchIndependentTargetsBulk(dates);
    if (independentTargetsResponse && independentTargetsResponse.status === "success") {
      syncIndependentTargets(independentTargetsResponse.data || []);
    }
  } catch (e) {
    console.error("Independent targets fetch failed", e);
  }

  await refreshAlertAreas(dates);

  drawInfrastructureLinks();
  updateBadgesVisibility();
  updateRelatedIconsVisibility();

  fitMapToEntitiesAndSave();
}


function createMapEntityFromAsset(a) {
  return {
    id: generateId(),
    number: a.number,
    iconType: a.iconType,
    lat: a.lat,
    lng: a.lng,
    altitude: a.altitude,
    marker_size: globalSizeEnabled ? globalEntitySize : (a.marker_size || 32),
    name: a.name,
    location: a.location,
    name_position: a.name_position,
    name_visible: a.name_visible,
    display_position: a.display_position,
    display_visible: a.display_visible,
    entity_name: a.entity_name,
    links_to: a.links_to || "",
    nationality: a.nationality || "",
    marker: undefined,
    name_marker: undefined,
    badge_marker: undefined,
    a_high: 0, a_medium: 0, a_low: 0, a_info: 0,
    rules: createDefaultRules(),
    related_icons: []
  };
}


async function updateEntitiesWithBulkAlerts(entities, dates) {
  try {
    const response = await fetchAllAlertsBulk(dates);
    if (response && response.status === "success") {
      const allAlerts = response.data;

      entities.forEach(obj => {
        const entityKey = normalizeMacroEntityKey(obj.entity_name);
        const entityAlerts = allAlerts[entityKey] || allAlerts[obj.entity_name] || [];
        updateEntityDataAndGraphics(obj, entityAlerts, true);
      });
    }
  } catch (e) {
    console.error("Bulk load during upload failed", e);
    entities.forEach(obj => updateEntityDataAndGraphics(obj, [], true));
  }
}


function fitMapToEntitiesAndSave() {
  if (mapEntities.length === 0) return;

  const points = mapEntities.map(e => [e.lat, e.lng]);
  const bounds = L.latLngBounds(points);
  // conf: margin around the entities when the map is fitted to them, in pixels
  map.fitBounds(bounds, { padding: [50, 50] });

  defaultView = {
    center: [map.getCenter().lat, map.getCenter().lng],
    zoom: map.getZoom()
  };
  saveCurrentMapState();
}


// Add: entities with the same EntityName and coordinates are replaced, the others are added (renumbered when their Number is taken).
async function addAssetsToMap(assets, ignoredColumns) {
  const plan = planAddAssets(mapEntities, assets);
  const dates = await getMacroDates();
  if (!dates) {
    showUsecaseMessage("Nothing was added: the time range of the alerts could not be read.");
    return;
  }

  plan.replacements.forEach(({ existing }) => deleteMarkerFromMap(existing));

  const newEntities = [...plan.replacements.map(({ incoming }) => incoming), ...plan.additions].map(createMapEntityFromAsset);
  mapEntities.push(...newEntities);

  await updateEntitiesWithBulkAlerts(newEntities, dates);
  await fetchAllSvgPlansBulk();

  drawInfrastructureLinks();
  updateBadgesVisibility();
  updateRelatedIconsVisibility();
  refreshEntityFocus();
  fitMapToEntitiesAndSave();

  showUsecaseMessage(buildAddResultMessage(plan, ignoredColumns));
}


function clearAllMarkersFromMap(map) {
  if (!map) return;

  clearEntityFocusState();

  mapEntities.forEach(entity => {
    if (entity.marker && map.hasLayer(entity.marker)) map.removeLayer(entity.marker);
    if (entity.badge_marker && map.hasLayer(entity.badge_marker)) map.removeLayer(entity.badge_marker);
    if (entity.name_marker && map.hasLayer(entity.name_marker)) map.removeLayer(entity.name_marker);
    removeAllRelatedIcons(entity);
  });

  if (window.infrastructureLayerGroup) {
    window.infrastructureLayerGroup.clearLayers();
  }
}


function deleteMarkerFromMap(entity) {
  if (!entity) return;
  if (entity.id === focusedEntityId) clearEntityFocusState();
  if (entity.marker) map.removeLayer(entity.marker);
  if (entity.badge_marker) map.removeLayer(entity.badge_marker);
  if (entity.name_marker) map.removeLayer(entity.name_marker);
  removeAllRelatedIcons(entity);
  mapEntities = mapEntities.filter(e => e.id !== entity.id);
  drawInfrastructureLinks();
  saveCurrentMapState();
  $("#MacroPopoverOption").hide();
}

// Functions to render the rules grid


function openRulesModal(entity, shouldPersistState = true) {
  initializeDraggableModals();
  $("#rules-modal").css("display", "flex");
  $("#modal-mask").css("display", "flex");
  
  $("#rules-modal-title").text(`Color Rules: ${entity.name || entity.entity_name || entity.id}`);
  
  const container = document.querySelector("#rules-grid-container");
  renderRulesGrid(container, entity);
  centerModal($("#rules-modal"));
  if (shouldPersistState) {
    saveModalSessionState('rules-modal', entity.id, 'open');
  }
}


function renderRulesGrid(containerEl, entity) {
  const rules = entity.rules || [];
  containerEl.innerHTML = "";

  rules.forEach((rule, idx) => {
    containerEl.insertAdjacentHTML("beforeend", `
      <div class="rules-grid">
        <div class="rule-index">#${idx + 1}</div>
        ${renderRuleContentCell(rule)}
        <div class="rule-delete" data-rule-id="${rule.ruleId}">✕</div>
      </div>
    `);
  });

  containerEl.dataset.entityId = entity.id;
}


function renderRuleContentCell(rule) {
  const ruleId = rule.ruleId;
  const type = rule.ruleType;

  // conf: colours that can be chosen in a colour rule
  const colorOptions = `
    <option value="#FE0000" ${rule.color === "#FE0000" ? "selected" : ""}>Red</option>
    <option value="#f0ad4e" ${rule.color === "#f0ad4e" ? "selected" : ""}>Yellow</option>
    <option value="#5cb85c" ${rule.color === "#5cb85c" ? "selected" : ""}>Green</option>
  `;

  if (type === "percentage") {
    return `
      <div class="rule-content" data-rule-id="${ruleId}">
        <span>When</span>

        <select name="alert" id="alert-select-${ruleId}" class="rule-input" data-field="metric">
          <option value="high" ${rule.metric === "high" ? "selected" : ""}>High</option>
          <option value="medium" ${rule.metric === "medium" ? "selected" : ""}>Medium</option>
          <option value="low" ${rule.metric === "low" ? "selected" : ""}>Low</option>
        </select>

        <span>priority alerts are</span>

        <select name="operator" id="operator-select-${ruleId}" class="rule-input" data-field="operator">
          <option value=">" ${rule.operator === ">" ? "selected" : ""}>&gt;</option>
          <option value="<" ${rule.operator === "<" ? "selected" : ""}>&lt;</option>
          <option value=">=" ${rule.operator === ">=" ? "selected" : ""}>&gt;=</option>
          <option value="<=" ${rule.operator === "<=" ? "selected" : ""}>&lt;=</option>
          <option value="==" ${rule.operator === "==" ? "selected" : ""}>=</option>
        </select>

        <input
          type="number"
          id="percentage-${ruleId}"
          name="percentage"
          required
          minlength="1"
          maxlength="3"
          min="0"
          max="100"
          step="1"
          inputmode="numeric"
          placeholder="50"
          class="rule-input"
          data-field="value"
          value="${Number.isFinite(Number(rule.value)) ? Number(rule.value) : ""}"
        />

        <span>% turn</span>

        <select name="alert" id="color-select-${ruleId}" class="rule-input" data-field="color">
          ${colorOptions}
        </select>
      </div>
    `;
  }

  if (type === "regex") {
    return `
      <div class="rule-content" data-rule-id="${ruleId}">
        <span>Turn</span>

        <select name="alert" id="color-select-${ruleId}" class="rule-input" data-field="color">
          ${colorOptions}
        </select>

        <span>when the word</span>

        <input
          type="text"
          id="keyword-${ruleId}"
          name="keyword"
          required
          minlength="1"
          maxlength="50"
          class="rule-input"
          data-field="pattern"
          value="${(rule.pattern ?? "")}"
        />

        <span>is found in an alert's description</span>
      </div>
    `;
  }

  return `
    <div class="rule-content" data-rule-id="${ruleId}">
      <span>Unsupported ruleType: ${type}</span>
    </div>
  `;
}


function bindRulesEditor(containerSelector) {
  const containerEl = document.querySelector(containerSelector);
  if (!containerEl) return;

  containerEl.addEventListener("change", (e) => {
    const el = e.target;
    if (!el.classList.contains("rule-input")) return;

    const entityId = containerEl.dataset.entityId;
    const entity = mapEntities.find(x => x.id == entityId);
    if (!entity) return;

    const ruleId = el.closest(".rule-content")?.dataset.ruleId;
    if (!ruleId) return;

    const rule = entity.rules.find(r => r.ruleId === ruleId);
    if (!rule) return;

    const field = el.dataset.field;
    let value = el.value;

    if (field === "value") value = Number(value);

    rule[field] = value;

    refreshEntityIcon(entity);

    saveCurrentMapState();
  });

  containerEl.addEventListener("click", (e) => {
    const del = e.target.closest(".rule-delete");
    if (!del) return;

    const entityId = containerEl.dataset.entityId;
    const entity = mapEntities.find(x => x.id == entityId);
    if (!entity) return;

    const ruleId = del.dataset.ruleId;
    const idx = entity.rules.findIndex(r => r.ruleId === ruleId);
    if (idx < 0) return;

    entity.rules.splice(idx, 1);

    renderRulesGrid(containerEl, entity);

    refreshEntityIcon(entity);

    saveCurrentMapState();
  });
}


function refreshEntityIcon(entity) {
  if (!entity?.marker) return;

  const newIcon = assignIcon(
    entity.iconType,
    entity.id,
    entity.marker_size,
    entity.nationality
  );

  entity.marker.setIcon(newIcon);
  entity._mainIconSignature = buildMainIconSignature(entity);
}


function addRuleToMarker() {
  const id = selectedEntityId ?? Number($("#MacroPopoverOption").attr("data-selected-entity-id"));
  if (id == null) {
    console.warn("No entity selected");
    return;
  }

  const entity = mapEntities.find(x => x.id == id);
  if (!entity) {
    console.warn("Entity not found:", id);
    return;
  }

  const ruleType = $("#type-dropdown").val();
  const position = parseInt($("#position-input").val()) || 1;

  // conf: values of a new colour rule (metric, operator, value, colour, pattern)
  let newRule = {
    ruleId: generateId(),
    ruleType: ruleType
  };

  if (ruleType === "percentage") {
    newRule = {
      ...newRule,
      metric: "high",
      operator: ">=",
      value: 50,
      color: "#FE0000"
    };
  } else if (ruleType === "regex") {
    newRule = {
      ...newRule,
      pattern: "",
      color: "#FE0000"
    };
  }

  const insertPos = Math.max(0, Math.min(position - 1, entity.rules.length));
  entity.rules.splice(insertPos, 0, newRule);

  const containerEl = document.querySelector("#rules-grid-container");
  renderRulesGrid(containerEl, entity);
  refreshEntityIcon(entity);

  saveCurrentMapState();
}

// Entity popover menu


function show_popover(node) {
  var popover = $("#MacroPopoverOption .popover");

  $("#MacroPopoverOption").css({ "visibility": "hidden", "display": "block" });

  var offset = node.offset();
  var top, left = offset.left - popover.width() / 2 + node.width() / 2;

  popover.find(".dropdown-submenu").removeClass("pull-left");
  popover.removeClass("bottom top left right menu-left");

  if (left < 0) {
    /* Handle the case of a narrow column near the left side of the grid */
    popover.addClass("right");
    top = offset.top - popover.height() / 2 + node.height() / 2;
    left = offset.left + node.width();
  }
  else if (left + popover.width() > window.innerWidth) {
    /* Handle the case of a narrow column near the right side of the grid */
    popover.addClass("left");
    top = offset.top - popover.height() / 2 + node.height() / 2;
    left = offset.left - popover.width();
  }
  /* Otherwise, expand the menu upwards or downwards, and the submenu
  * leftwards or rightwards, according to where the most space is available */
  else if (window.innerHeight - (offset.top + node.height()) > offset.top) {
    popover.addClass("bottom");
    top = offset.top + node.height();
  }
  else {
    popover.addClass("top");
    top = offset.top - (node.height() / 2 + popover.height());
  }
  if (window.innerWidth - (offset.left + node.width()) < offset.left) {
    popover.addClass("menu-left");
    popover.find(".dropdown-submenu").addClass("pull-left");
  }

  $("#MacroPopoverOption").css({ "top": top, "left": left, "visibility": "visible" });
}

// Default map position and centring on an entity


function setDefaultPosition() {
  if (map) {
    const center = map.getCenter();
    defaultView = {
      center: [center.lat, center.lng],
      zoom: map.getZoom()
    };
    saveCurrentMapState();
  }
}


function resetMapPosition() {
  if (map) {
    map.setView(defaultView.center, defaultView.zoom);
  }
}


function centerMapOnEntity(entity) {
  if (map && entity) {
    map.setView([entity.lat, entity.lng], map.getZoom());
  }
}


function centerAndZoomMapOnEntity(entity) {
  if (!map || !entity) return;
  focusCandidateEntityId = entity.id;
  map.setView([entity.lat, entity.lng], entityFocusZoom);
}


// Entity focus mode: an entity alone on the screen from the focus zoom up loses its icon, name, badge and links, and a banner with its name appears at the top of the map.
function canFocusEntity(obj) {
  const visibleArea = map.getBounds();
  return map.getZoom() >= focusIconReturnZoom
    && visibleArea.contains([obj.lat, obj.lng])
    && countOtherEntitiesInBounds(mapEntities, obj.id, visibleArea) === 0;
}


// The only entity inside the visible area at a zoom that allows the focus; null if there are none or several.
function findLoneEntityInView() {
  if (map.getZoom() < focusIconReturnZoom) return null;

  const visibleArea = map.getBounds();
  const entitiesInView = mapEntities.filter(entity => visibleArea.contains([entity.lat, entity.lng]));
  return entitiesInView.length === 1 ? entitiesInView[0] : null;
}


// A focus closed with Esc or the close button is not started again by the same entity until it stops qualifying.
function refreshEntityFocus() {
  if (!map) return;

  const candidateId = focusCandidateEntityId;
  focusCandidateEntityId = null;

  if (focusedEntityId !== null) {
    const focusedEntity = getFocusedEntity();
    if (!focusedEntity || !canFocusEntity(focusedEntity)) endEntityFocus();
  }

  const candidate = mapEntities.find(entity => entity.id === candidateId);
  if (candidate && candidate.id === dismissedFocusEntityId) dismissedFocusEntityId = null;
  if (candidate && canFocusEntity(candidate)) startEntityFocus(candidate);

  if (dismissedFocusEntityId !== null) {
    const dismissedEntity = mapEntities.find(entity => entity.id === dismissedFocusEntityId);
    if (!dismissedEntity || !canFocusEntity(dismissedEntity)) dismissedFocusEntityId = null;
  }

  if (focusedEntityId === null) {
    const loneEntity = findLoneEntityInView();
    if (loneEntity && loneEntity.id !== dismissedFocusEntityId) startEntityFocus(loneEntity);
  }
}


function startEntityFocus(obj) {
  if (focusedEntityId === obj.id) return;
  if (focusedEntityId !== null) endEntityFocus();

  focusedEntityId = obj.id;
  setLayerVisibility(obj.marker, false);
  applyBadgeVisibility(obj);
  applyNameVisibility(obj);
  drawInfrastructureLinks();
  showEntityFocusBanner();
}


function dismissEntityFocus() {
  const dismissedId = focusedEntityId;
  endEntityFocus();
  dismissedFocusEntityId = dismissedId;
}


function endEntityFocus() {
  const focusedEntity = mapEntities.find(entity => entity.id === focusedEntityId);
  clearEntityFocusState();
  if (focusedEntity) {
    setLayerVisibility(focusedEntity.marker, true);
    applyBadgeVisibility(focusedEntity);
    applyNameVisibility(focusedEntity);
  }
  drawInfrastructureLinks();
}


// Forgets the focus without restoring the layers, for when the markers are removed anyway.
function clearEntityFocusState() {
  focusedEntityId = null;
  focusCandidateEntityId = null;
  dismissedFocusEntityId = null;
  $("#entity-focus-banner").hide();
}


function getFocusedEntity() {
  return mapEntities.find(entity => entity.id === focusedEntityId) || null;
}


function buildEntityFocusBanner() {
  const banner = $(
    '<div id="entity-focus-banner">' +
      '<span class="entity-focus-name"></span>' +
      '<button type="button" class="entity-focus-close" title="Show the icon again (Esc)">&times;</button>' +
      '<div class="entity-focus-tooltip leaflet-tooltip entity-rich-tooltip"></div>' +
    '</div>'
  );
  const nameElement = banner.find(".entity-focus-name");
  const tooltipElement = banner.find(".entity-focus-tooltip");

  nameElement.on("mouseenter", function () {
    const focusedEntity = getFocusedEntity();
    if (focusedEntity) tooltipElement.html(createEntityTooltipHtml(focusedEntity)).show();
  });
  nameElement.on("mouseleave", function () { tooltipElement.hide(); });
  nameElement.on("click", function () {
    const focusedEntity = getFocusedEntity();
    tooltipElement.hide();
    if (focusedEntity) openEntityMenu(focusedEntity, nameElement);
  });
  banner.find(".entity-focus-close").on("click", dismissEntityFocus);

  $(map.getContainer()).append(banner);
  L.DomEvent.disableClickPropagation(banner[0]);
  L.DomEvent.disableScrollPropagation(banner[0]);
  return banner;
}


function showEntityFocusBanner() {
  const focusedEntity = getFocusedEntity();
  if (!focusedEntity) return;

  const banner = $("#entity-focus-banner").length ? $("#entity-focus-banner") : buildEntityFocusBanner();
  banner.find(".entity-focus-name").text(focusedEntity.name || focusedEntity.entity_name);
  banner.find(".entity-focus-tooltip").hide();
  banner.show();
}


async function loadSavedMapState() {
  try {
    const res = await $.ajax({
      url: "/macro_map/load_macro_state",
      method: "GET",
      dataType: "json"
    });

    if (!res || res.status === "error" || res.status === "no_data") return;

    if (res.global_settings) {
      allNamesVisible = res.global_settings.names_visible ?? true;
      allBadgesVisible = res.global_settings.badges_visible ?? true;
      allDronesVisible = res.global_settings.drones_visible ?? true;
      allTargetsVisible = res.global_settings.targets_visible ?? true;
      showHistory = res.global_settings.show_history ?? true;
      showTargetHistory = res.global_settings.show_target_history ?? true;
      globalSizeEnabled = res.global_settings.global_size_enabled ?? res.global_settings.global_size ?? false;
      const savedGlobalSize = Number(res.global_settings.global_size_value ?? globalEntitySize);
      globalEntitySize = Number.isFinite(savedGlobalSize) && savedGlobalSize >= 1 ? savedGlobalSize : 32;
      past_positions_limit = res.global_settings.history_limit ?? 10;
      alertDisplaySize = Number(res.global_settings.alert_display_size ?? alertDisplaySize) || 11;
      nameDisplaySize = Number(res.global_settings.name_display_size ?? nameDisplaySize) || 11;
      linkColor = normalizeLinkColor(res.global_settings.link_color);
      linkWeight = normalizeLinkWeight(res.global_settings.link_weight);
      linkStyle = normalizeLinkStyle(res.global_settings.link_style);
      zoomScaleEnabled = res.global_settings.zoom_scale_enabled ?? true;
      zoomScaleStepPercent = normalizeZoomScaleStep(res.global_settings.zoom_scale_step);
      entityFocusZoom = normalizeEntityFocusZoom(res.global_settings.entity_focus_zoom);
      focusIconReturnZoom = normalizeFocusIconReturnZoom(res.global_settings.focus_icon_return_zoom);
      targetMinZoom = normalizeRelatedIconMinZoom(res.global_settings.target_min_zoom);
      sourceMinZoom = normalizeRelatedIconMinZoom(res.global_settings.source_min_zoom);
      applyIconZoomScale();
      loadAreaSettings(res.global_settings);
      const savedMapLayerKey = normalizeMapLayerKey(res.global_settings.map_layer);
      if (savedMapLayerKey !== currentMapLayerKey) {
        setMapLayer(savedMapLayerKey);
      }
    }

    if (res.map_config) {
      defaultView = {
        center: res.map_config.center,
        zoom: res.map_config.zoom
      };

      if (!readUserLocal('map_last_view')) {
        map.setView(defaultView.center, defaultView.zoom);
      }
    }

    let rawAssets = [];
    if (res.assets && Array.isArray(res.assets)) {
      rawAssets = res.assets;
    } else if (res.assets && res.assets.assets) {
      rawAssets = res.assets.assets;
    }

    const dates = await getMacroDates();
    clearAllMarkersFromMap(map);
    mapEntities = [];

    rawAssets.forEach(a => {
      const obj = {
        ...a,
        marker: undefined,
        name_marker: undefined,
        badge_marker: undefined,
        related_icons: [],
        links_to: a.links_to || "",
        nationality: a.nationality || ""
      };

      if (globalSizeEnabled) {
        obj.marker_size = globalEntitySize;
      }

      mapEntities.push(obj);
    });

    if (mapEntities.length > 0 && dates) {
      try {
        const bulkRes = await fetchAllAlertsBulk(dates);

        if (bulkRes && bulkRes.status === "success") {
          const allAlerts = bulkRes.data;

          mapEntities.forEach(obj => {
            const entityKey = normalizeMacroEntityKey(obj.entity_name);
            const entityAlerts = allAlerts[entityKey] || allAlerts[obj.entity_name] || [];
            updateEntityDataAndGraphics(obj, entityAlerts, true);
          });
        }
      } catch (bulkErr) {
        console.error("Bulk alerts load failed:", bulkErr);
        mapEntities.forEach(obj => updateEntityDataAndGraphics(obj, [], true));
      }
      await fetchAllSvgPlansBulk();
    }

    if (dates) {
      try {
        const independentTargetsResponse = await fetchIndependentTargetsBulk(dates);
        if (independentTargetsResponse && independentTargetsResponse.status === "success") {
          syncIndependentTargets(independentTargetsResponse.data || []);
        }
      } catch (e) {
        console.error("Independent targets fetch failed", e);
      }

      await refreshAlertAreas(dates);
    }

    drawInfrastructureLinks();
    updateBadgesVisibility();
    updateRelatedIconsVisibility();
    refreshEntityFocus();
  } catch (err) {
    console.error("Error loading state:", err);
  }
}


function saveCurrentMapState() {
  const assetsToSave = mapEntities.map(e => ({
    id: e.id,
    number: e.number,
    iconType: e.iconType,
    lat: e.lat, lng: e.lng,
    altitude: e.altitude,
    marker_size: e.marker_size,
    name: e.name, location: e.location,
    name_position: e.name_position,
    name_visible: e.name_visible,
    display_position: e.display_position,
    display_visible: e.display_visible,
    entity_name: e.entity_name,
    links_to: e.links_to || "",
    nationality: e.nationality || "",
    rules: e.rules || [],
  }));

  const stateToSave = {
    map_config: defaultView,
    global_settings: {
      names_visible: allNamesVisible,
      badges_visible: allBadgesVisible,
      drones_visible: allDronesVisible,
      targets_visible: allTargetsVisible,
      show_history: showHistory,
      show_target_history: showTargetHistory,
      global_size_enabled: globalSizeEnabled,
      global_size_value: globalEntitySize,
      history_limit: past_positions_limit,
      map_layer: currentMapLayerKey,
      alert_display_size: alertDisplaySize,
      name_display_size: nameDisplaySize,
      link_color: linkColor,
      link_weight: linkWeight,
      link_style: linkStyle,
      zoom_scale_enabled: zoomScaleEnabled,
      zoom_scale_step: zoomScaleStepPercent,
      entity_focus_zoom: entityFocusZoom,
      focus_icon_return_zoom: focusIconReturnZoom,
      target_min_zoom: targetMinZoom,
      source_min_zoom: sourceMinZoom,
      ...getAreaSettingsToSave()
    },
    assets: assetsToSave
  };

  $.ajax({
    url: "/macro_map/save_state",
    method: "POST",
    data: { state_data: JSON.stringify(stateToSave) }
  });
}


function normalizeModalPositionForDrag(modalElement, ui) {
  const rect = modalElement.getBoundingClientRect();

  $(modalElement).css({
    transform: "none",
    left: `${rect.left}px`,
    top: `${rect.top}px`
  });

  ui.position.left = rect.left;
  ui.position.top = rect.top;
}


function initializeDraggableModals() {
  if (typeof $.fn.draggable !== "function") return;

  $("[data-draggable]").each(function () {
    const $handle = $(this);
    const $modal = $handle.closest(".crud-modal");

    if (!$modal.length) return;
    if ($modal.data("drag-initialized")) return;

    $modal.draggable({
      handle: this,
      scroll: false,
      start: function (_event, ui) {
        normalizeModalPositionForDrag(this, ui);
      }
    });

    $modal.data("drag-initialized", true);
  });
}


function initializeResizableModals() {
  if (typeof $.fn.resizable !== "function") return;

  $("[data-resizable='true']").each(function () {
    const $modal = $(this);

    if (!$modal.length) return;
    if ($modal.data("resize-initialized")) return;

    // conf: resize handles and minimum size of the resizable modals
    $modal.resizable({
      handles: "n,e,s,w,se,sw,ne,nw",
      minWidth: 420,
      minHeight: 240,
      containment: "document",
      start: function (_event, ui) {
        normalizeModalPositionForDrag(this, ui);
      }
    });

    $modal.data("resize-initialized", true);
  });
}


function centerModal($modal) {
  if (!$modal.length) return;

  $modal.css({ display: 'flex', visibility: 'hidden' });

  const modalWidth = $modal.outerWidth();
  const modalHeight = $modal.outerHeight();

  if (!modalWidth || !modalHeight) {
    $modal.css('visibility', 'visible');
    return;
  }

  const left = Math.max((window.innerWidth - modalWidth) / 2, 0);
  const top = Math.max((window.innerHeight - modalHeight) / 2, 0);

  $modal.css({
    transform: "none",
    left: `${left}px`,
    top: `${top}px`,
    visibility: 'visible',
  });
}


function openSettingsModal(shouldPersistState = true) {
  initializeDraggableModals();
  $("#settings-modal").css('display', 'flex');
  centerModal($("#settings-modal"));
  $('#modal-mask').css('display', 'flex');
  $("#past-positions-input").val(past_positions_limit);
  $("#display-entity-names").prop("checked", allNamesVisible);
  $("#display-alerts").prop("checked", allBadgesVisible);
  $("#display-drones").prop("checked", allDronesVisible);
  $("#display-targets").prop("checked", allTargetsVisible);
  $("#enable-history-tracking").prop("checked", showHistory);
  $("#enable-target-history-tracking").prop("checked", showTargetHistory);
  $("#past-positions-input").prop("disabled", !showHistory);
  $("#enable-global-size").prop("checked", globalSizeEnabled);
  $("#global-entity-size-input").val(globalEntitySize);
  $("#global-entity-size-input").prop("disabled", !globalSizeEnabled);
  $("#map-layer-select").val(currentMapLayerKey);
  $("#alert-display-size-input").val(alertDisplaySize);
  $("#name-display-size-input").val(nameDisplaySize);
  $("#link-color-input").val(linkColor);
  $("#link-weight-input").val(linkWeight);
  $("#link-style-select").val(linkStyle);
  $("#enable-zoom-scale").prop("checked", zoomScaleEnabled);
  $("#zoom-scale-step-input").val(zoomScaleStepPercent);
  $("#zoom-scale-step-input").prop("disabled", !zoomScaleEnabled);
  $("#entity-focus-zoom-input").val(entityFocusZoom);
  $("#focus-icon-return-zoom-input").val(focusIconReturnZoom);
  $("#target-min-zoom-input").val(targetMinZoom);
  $("#source-min-zoom-input").val(sourceMinZoom);
  fillAreaSettingsForm();
  if (shouldPersistState) {
    saveModalSessionState('settings-modal', null, 'open');
  }
}

function closeSettingsModal() {
  $('#settings-modal').css('display', 'none');
  $('#modal-mask').css('display', 'none');
  clearModalSessionState('close-settings');
}

// ui: Icons Management > filter chips All / Default / Custom
var iconsOriginFilter = 'all';
// Type chips are not exclusive: a type switched off hides the icons that only have that type.
// ui: Icons Management > filter chips Entity / Target / Source
var iconsTypeFilter = { entity: true, target: true, source: true };

function applyIconsFilter() {
  $('.icon-chip[data-filter]').each(function () {
    $(this).toggleClass('icon-chip-active', $(this).data('filter') === iconsOriginFilter);
  });
  $('.icon-chip[data-type-filter]').each(function () {
    $(this).toggleClass('icon-chip-active', iconsTypeFilter[$(this).data('type-filter')]);
  });

  const noTypeSelected = !Object.values(iconsTypeFilter).some(Boolean);
  $('#icons-no-type').toggle(noTypeSelected);

  $('#icons-grid .icon-tile').each(function () {
    const matchesOrigin = iconsOriginFilter === 'all' || $(this).data('origin') === iconsOriginFilter;
    // Icons that failed to load have no type: they stay visible so they can be fixed.
    const matchesType = $(this).data('broken') === true || String($(this).attr('data-types') || '').split(' ').some(type => iconsTypeFilter[type]);
    $(this).toggle(matchesOrigin && matchesType);
  });
}

// Custom files that failed validation get a tile in the grid (click to fix or delete); default ones are only listed here.
function renderRejectedIconsBanner() {
  const banner = $('#icons-rejected-banner').empty();
  banner.toggle(rejectedIcons.length > 0);
  if (!rejectedIcons.length) return;

  const defaultRejected = rejectedIcons.filter(icon => icon.origin !== 'custom');
  banner.append($('<div class="icon-rejected-title"></div>').text(rejectedIcons.length + (rejectedIcons.length === 1 ? ' icon not loaded' : ' icons not loaded')));
  if (rejectedIcons.length > defaultRejected.length) {
    banner.append($('<div></div>').text('Custom ones are shown below with a red border: click one to fix or delete it.'));
  }
  if (defaultRejected.length) {
    const list = $('<ul class="icon-rejected-list"></ul>');
    defaultRejected.forEach(icon => list.append($('<li></li>').text(icon.name + ' (default, part of the plugin): ' + icon.reason)));
    banner.append(list);
  }
}

var REJECTED_ICON_HTML = '<svg clip-rule="evenodd" fill-rule="evenodd" stroke-linejoin="round" stroke-miterlimit="2" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="m2.095 19.886 9.248-16.5c.133-.237.384-.384.657-.384.272 0 .524.147.656.384l9.248 16.5c.064.115.096.241.096.367 0 .385-.309.749-.752.749h-18.496c-.44 0-.752-.36-.752-.749 0-.126.031-.252.095-.367zm1.935-.384h15.939l-7.97-14.219zm7.972-6.497c-.414 0-.75.336-.75.75v3.5c0 .414.336.75.75.75s.75-.336.75-.75v-3.5c0-.414-.336-.75-.75-.75zm-.002-3c.552 0 1 .448 1 1s-.448 1-1 1-1-.448-1-1 .448-1 1-1z" fill-rule="nonzero"/></svg>';

function buildRejectedIconTile(icon) {
  const badges = $('<div class="icon-tile-badges"></div>').append(
    $('<span class="icon-badge icon-badge-custom"></span>').text('Custom'),
    $('<span class="icon-badge icon-badge-broken"></span>').text('Not loaded')
  );
  return $('<div class="icon-tile icon-tile-broken"></div>')
    .attr({ 'data-origin': 'custom', 'data-name': icon.name, 'data-broken': 'true', title: icon.reason })
    .append($('<div class="icon-tile-image icon-colour icon-tile-broken-image"></div>').html(REJECTED_ICON_HTML), $('<div class="icon-tile-name"></div>').text(icon.name), badges);
}

function renderIconsGrid() {
  renderRejectedIconsBanner();
  const grid = $("#icons-grid").empty();
  rejectedIcons.filter(icon => icon.origin === 'custom').forEach(icon => grid.append(buildRejectedIconTile(icon)));
  (fileIconsCache || []).forEach(icon => {
    const isCustom = icon.origin === 'custom';
    const iconBindings = iconBindingsData.bindings.filter(binding => binding.icon === icon.class_name);
    const bindingTypes = [...new Set(iconBindings.map(binding => binding.type))];

    const preview = $('<div class="icon-tile-image icon-colour"></div>').html(icon.html);
    const name = $('<div class="icon-tile-name"></div>').text(icon.class_name);
    const badges = $('<div class="icon-tile-badges"></div>');
    badges.append($('<span class="icon-badge"></span>').text(isCustom ? 'Custom' : 'Default').toggleClass('icon-badge-custom', isCustom));
    const tileTypes = bindingTypes.length ? bindingTypes : [ENTITY_TYPE];
    tileTypes.forEach(bindingType => {
      badges.append($('<span class="icon-badge"></span>').text(bindingType.charAt(0).toUpperCase() + bindingType.slice(1)));
    });

    const tile = $('<div class="icon-tile"></div>').attr({ 'data-origin': isCustom ? 'custom' : 'default', 'data-name': icon.class_name, 'data-types': tileTypes.join(' ') }).append(preview, name, badges);
    if (iconBindings.length) tile.attr('title', iconBindings.map(binding => binding.type + ': ' + binding.value).join('\n'));
    grid.append(tile);
  });
  applyIconsFilter();
  updateIconResetButtons();
}

$(document).off('click.iconFilter').on('click.iconFilter', '.icon-chip[data-filter]', function () {
  iconsOriginFilter = $(this).data('filter');
  applyIconsFilter();
});

$(document).off('click.iconTypeFilter').on('click.iconTypeFilter', '.icon-chip[data-type-filter]', function () {
  const iconType = $(this).data('type-filter');
  iconsTypeFilter[iconType] = !iconsTypeFilter[iconType];
  applyIconsFilter();
});

function openIconsModal() {
  initializeDraggableModals();
  $("#icons-modal").css('display', 'flex');
  showIconsView('library');
  renderIconsGrid();
  centerModal($("#icons-modal"));
  $('#modal-mask').css('display', 'flex');
}

function closeIconsModal() {
  showIconsView('library');
  $('#icons-modal').css('display', 'none');
  $('#modal-mask').css('display', 'none');
  clearModalSessionState('close-icons');
}

function showIconsView(view, mode = 'upload') {
  const titles = { library: 'Icons Management', bulk: 'Upload Multiple Icons', upload: 'Upload Icon', edit: 'Edit Icon' };
  $('#icons-modal').attr({ 'data-view': view, 'data-mode': mode });
  $('#icons-modal-title').text(titles[view === 'form' ? mode : view]);
  $('#icon-name-input').prop('readonly', view === 'form' && mode === 'edit');
  if (mode !== 'edit') $('#icons-modal').removeAttr('data-icon-origin');
  if (view === 'library') {
    clearIconForm();
    clearBulkList();
  }
}

var ICON_PREVIEW_EMPTY_HTML = '<div class="icon-preview-empty">The preview will appear after validation.</div>';
var ICON_RESULT_EMPTY_HTML = 'Not validated yet. Press <span class="bold">Validate</span> to check the SVG and the name and to see the preview.';
var ICON_RESULT_TEXTS = {
  ok: { symbol: '\u2714', title: 'Valid SVG.', summary: 'The icon follows the severity colour.', hint: '' },
  note: { symbol: '\u2714', title: 'Valid SVG, adjusted.', summary: 'The preview shows the adjusted version, which is the one that will be saved.', hint: '' },
  warning: { symbol: '\u26A0', title: 'Valid SVG, with warnings.', summary: '', hint: 'Edit the text and press Validate again, or use "Save anyway".' },
  error: { symbol: '\u2716', title: 'Validation failed.', summary: '', hint: 'Fix the text or the name and press Validate again.' }
};
var ICON_RESULT_CLASSES = { ok: 'icon-result-ok', note: 'icon-result-ok', warning: 'icon-result-warning', error: 'icon-result-error' };
// conf: colours and sizes (px) of the icon previews
var ICON_PREVIEW_SAMPLES = [{ label: 'Black', color: '#000' }, { label: 'Red', color: '#d32f2f' }];
var ICON_PREVIEW_SIZES = [96, 32, 24];

var validatedIcon = null;

function updateIconActionButton() {
  let label = 'Validate';
  if (validatedIcon) {
    if (validatedIcon.level === 'warning') label = 'Save anyway';
    else label = validatedIcon.exists === 'custom' ? 'Overwrite' : 'Save';
  }
  $('#validate-icon-button').text(label);
}

function resetIconValidation() {
  validatedIcon = null;
  updateIconActionButton();
  $('#icon-preview').html(ICON_PREVIEW_EMPTY_HTML);
  $('#icon-validation-result').attr('class', 'icon-result icon-result-neutral').html(ICON_RESULT_EMPTY_HTML);
}

function renderIconValidation(validation) {
  const resultBox = $('#icon-validation-result').attr('class', 'icon-result ' + ICON_RESULT_CLASSES[validation.level]).empty();
  const resultTexts = ICON_RESULT_TEXTS[validation.level];
  const nameIsAvailable = validation.level !== 'error' && !validation.exists;
  const headline = [resultTexts.summary, nameIsAvailable ? 'Name available.' : ''].filter(Boolean).join(' ');
  resultBox.append($('<strong></strong>').text(resultTexts.symbol + ' ' + resultTexts.title), document.createTextNode(headline ? ' ' + headline : ''));

  if (validation.messages.length) {
    const messageList = $('<ul class="icon-result-list"></ul>');
    validation.messages.forEach(message => messageList.append($('<li></li>').text(message)));
    resultBox.append(messageList);
  }
  if (resultTexts.hint) {
    resultBox.append($('<span class="icon-result-hint"></span>').text(resultTexts.hint));
  }

  const preview = $('#icon-preview').empty();
  if (!validation.svg) {
    preview.html(ICON_PREVIEW_EMPTY_HTML);
    return;
  }
  ICON_PREVIEW_SAMPLES.forEach(sample => {
    const sizes = $('<div class="icon-preview-sizes"></div>');
    ICON_PREVIEW_SIZES.forEach(size => {
      const sampleIcon = $('<div class="icon-colour icon-outlined icon-preview-sample"></div>')
        .attr('style', '--icon-size:' + size + 'px; color:' + sample.color + '; fill:' + sample.color + ';')
        .html(validation.svg);
      sizes.append(sampleIcon);
    });
    preview.append($('<div class="icon-preview-card"></div>').append(sizes, $('<div class="icon-preview-caption"></div>').text(sample.label)));
  });
}

async function validateIconForm() {
  try {
    const validation = await requestIconValidation($('#icon-name-input').val().trim(), $('#icon-svg-textarea').val());
    renderIconValidation(validation);
    validatedIcon = validation.level === 'error' ? null : validation;
    updateIconActionButton();
  } catch (error) {
    console.error('Icon validation failed', error);
    renderIconValidation({ level: 'error', messages: [describeIconRequestError(error, 'validate')], svg: null });
  }
}

// conf: maximum size of an SVG file for single and bulk icon upload
var ICON_MAX_FILE_BYTES = 50 * 1024;

// Status 0 means no answer arrived; some network devices reset requests whose body contains <script> or similar.
function describeIconRequestError(requestError, action) {
  if (requestError && requestError.status === 0) {
    return 'The connection was interrupted before the server answered. A network device may be blocking the SVG ' +
      '(for example if it contains <script> or similar elements): remove them and try again.';
  }
  return 'The server could not ' + action + ' the icon.';
}

async function reloadIconCatalog() {
  fileIconsCache = null;
  dbIcons = await loadIcons();
  renderIconsGrid();
}

// Only needed when an icon already in use changes (overwrite or delete).
function refreshMarkersUsingIcons(iconNames) {
  mapEntities.filter(entity => iconNames.includes(entity.iconType)).forEach(refreshEntityIcon);
  refreshRelatedMarkersUsingIcons(iconNames);
}

// Rebuilds the drone/target markers after the associations change; the alerts signature is cleared so no entity is skipped.
function forceRelatedResync() {
  mapEntities.forEach(entity => { entity._lastAlertsSignature = ""; });
  refreshMacroData();
}

function openIconUploadForm() {
  showIconsView('form', 'upload');
}

function openIconBulkView() {
  showIconsView('bulk');
}

// conf: bulk icon upload: files per batch and delay in milliseconds before a row is validated after typing
var ICON_BULK_MAX_FILES = 50;
var ICON_BULK_VALIDATION_DELAY_MS = 400;
var ICON_BULK_NOTE_DEFAULT = 'Category is only active for Source and Target.';
var ICON_BULK_NOTE_BLOCKED = 'Fix or remove the rows marked in red to enable Confirm.';
var ICON_BULK_NOTE_DONE = 'The library is reloaded once the upload is finished.';
var ICON_BULK_TYPES = [['entity', 'Entity'], ['target', 'Target'], ['source', 'Source']];
var bulkRows = [];
var bulkLimitNote = '';
var bulkIsSending = false;
var bulkUploadAttempted = false;

function deriveIconNameFromFile(fileName) {
  return fileName.replace(/\.svg$/i, '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40);
}

// Files that cannot be used get an error row that can only be removed.
async function createBulkRow(file) {
  const row = {
    name: deriveIconNameFromFile(file.name), type: ENTITY_TYPE, category: '', svgText: '', error: '',
    validation: null, validationId: 0, validationTimer: null, overwrite: false,
    saved: false, savedMessage: '', saveError: ''
  };
  if (file.size > ICON_MAX_FILE_BYTES) {
    row.error = 'The file is larger than ' + (ICON_MAX_FILE_BYTES / 1024) + ' KB.';
    return row;
  }
  try {
    row.svgText = await file.text();
  } catch (readError) {
    row.error = 'The file could not be read.';
  }
  return row;
}

// Checks between rows: the same name or the same Type + Category would make one row overwrite the other.
function getBulkRowConflicts(row) {
  const describeRows = otherRows => (otherRows.length === 1 ? 'row ' : 'rows ') + otherRows.map(otherRow => bulkRows.indexOf(otherRow) + 1).join(', ');
  const otherRows = bulkRows.filter(otherRow => otherRow !== row && !otherRow.error);
  const conflicts = [];

  const normalizedName = row.name.trim().toLowerCase();
  const rowsWithSameName = normalizedName ? otherRows.filter(otherRow => otherRow.name.trim().toLowerCase() === normalizedName) : [];
  if (rowsWithSameName.length) conflicts.push('Same name as ' + describeRows(rowsWithSameName) + '. Rename one of them.');

  if (row.type !== ENTITY_TYPE && row.category) {
    const rowsWithSameCategory = otherRows.filter(otherRow => otherRow.type === row.type && otherRow.category === row.category);
    if (rowsWithSameCategory.length) conflicts.push('Same Type and Category as ' + describeRows(rowsWithSameCategory) + '.');
  }
  return conflicts;
}

// Icon that currently owns the category chosen by the row, if it is not the row's own icon.
function getReplacedAssociationIcon(row) {
  if (row.type === ENTITY_TYPE || !row.category) return '';
  const boundIcon = iconBindingIndex[row.type + '|' + row.category.toLowerCase()];
  return boundIcon && boundIcon !== row.name.trim() ? boundIcon : '';
}

// Level is the most severe message; a null server verdict means the row is waiting for the answer.
function getBulkRowStatus(row) {
  if (row.saved) return { level: 'saved', messages: [{ kind: 'ok', text: '\u2714 ' + row.savedMessage }] };
  if (row.error) return { level: 'error', messages: [{ kind: 'error', text: '\u2716 ' + row.error }] };
  if (!row.validation) return { level: 'pending', messages: [{ kind: 'note', text: 'Validating\u2026' }] };

  const verdict = row.validation;
  const verdictText = verdict.messages.join(' ');
  const messages = [];
  if (row.saveError) messages.push({ kind: 'error', text: '\u2716 Failed: ' + row.saveError + ' You can retry.' });
  if (verdict.level === 'error') messages.push({ kind: 'error', text: '\u2716 ' + verdictText });
  const conflicts = getBulkRowConflicts(row);
  conflicts.forEach(conflict => messages.push({ kind: 'error', text: '\u2716 ' + conflict }));

  if (verdict.level !== 'error') {
    if (verdict.level === 'warning' || verdict.exists) {
      messages.push({ kind: 'warning', text: '\u26A0 ' + verdictText, canOverwrite: Boolean(verdict.exists) });
    } else if (verdict.level === 'note') {
      messages.push({ kind: 'note', text: verdictText });
    }
    const replacedIcon = getReplacedAssociationIcon(row);
    if (replacedIcon) {
      messages.push({ kind: 'warning', text: '\u26A0 This category is already associated with ' + replacedIcon + ': saving replaces that association.' });
    }
  }

  let level = 'ok';
  if (verdict.level === 'error' || conflicts.length) level = 'error';
  else if (row.saveError) level = 'failed';
  else if (messages.some(message => message.kind === 'warning')) level = 'warning';
  return { level, messages };
}

function renderBulkRowStatus(rowElement, row) {
  const status = getBulkRowStatus(row);
  rowElement
    .toggleClass('icon-bulk-row-error', status.level === 'error' || status.level === 'failed')
    .toggleClass('icon-bulk-row-warning', status.level === 'warning')
    .toggleClass('icon-bulk-row-done', status.level === 'saved');
  rowElement.find('.icon-bulk-message').remove();

  status.messages.forEach(item => {
    const message = $('<div class="icon-bulk-message"></div>').addClass('icon-bulk-message-' + item.kind).text(item.text);
    if (item.canOverwrite) {
      const overwriteBox = $('<input type="checkbox" class="icon-bulk-overwrite-input">').prop('checked', row.overwrite);
      message.append($('<label class="icon-bulk-overwrite"></label>').append(overwriteBox, document.createTextNode('Overwrite')));
    }
    rowElement.append(message);
  });
}

// Rows whose name already exists are skipped unless Overwrite is ticked.
function isBulkRowSkipped(row) {
  return Boolean(!row.saved && row.validation && row.validation.exists && !row.overwrite);
}

function isBulkRowSendable(row) {
  return ['ok', 'warning', 'failed'].includes(getBulkRowStatus(row).level) && !isBulkRowSkipped(row);
}

// Any change can create or remove a conflict in other rows, so all the statuses are recomputed.
function refreshBulkStatuses() {
  bulkRows.forEach((row, index) => renderBulkRowStatus($('#icon-bulk-list .icon-bulk-row[data-index="' + index + '"]'), row));
  updateBulkSummary();
}

// Answers that arrive after the row was edited or removed are ignored.
async function validateBulkRow(row) {
  if (row.error || !bulkRows.includes(row)) return;
  const validationId = ++row.validationId;
  row.validation = null;
  refreshBulkStatuses();
  let validation;
  try {
    validation = await requestIconValidation(row.name.trim(), row.svgText);
  } catch (requestError) {
    console.error('Bulk icon validation failed', requestError);
    validation = { level: 'error', messages: [describeIconRequestError(requestError, 'validate')], svg: null, exists: null };
  }
  if (validationId !== row.validationId) return;
  row.validation = validation;
  if (!validation.exists) row.overwrite = false;
  refreshBulkStatuses();
}

async function addBulkFiles(files) {
  const freeSlots = Math.max(ICON_BULK_MAX_FILES - bulkRows.length, 0);
  const acceptedFiles = files.slice(0, freeSlots);
  const newRows = [];
  for (const file of acceptedFiles) newRows.push(await createBulkRow(file));
  bulkRows.push(...newRows);
  const skippedCount = files.length - acceptedFiles.length;
  bulkLimitNote = skippedCount ? 'Only ' + ICON_BULK_MAX_FILES + ' files are allowed: ' + skippedCount + ' file(s) were left out.' : '';
  renderBulkList();
  for (const row of newRows) await validateBulkRow(row);
}

// Select2 (bundled with Prewikka) adds the search box; the menu opens inside the modal, above its mask.
// Called again after the options change, it only refreshes what the menu shows.
function makeSelectSearchable(selectElement, modalSelector) {
  if (!$.fn.select2) return;
  if (selectElement.hasClass('select2-hidden-accessible')) {
    selectElement.trigger('change.select2');
    return;
  }
  selectElement.select2({ dropdownParent: $(modalSelector), width: '100%', containerCssClass: 'searchable-select-container' });
}

function fillBulkCategorySelect(rowElement, row) {
  const categories = iconBindingsData.vocabularies[row.type] || [];
  const categorySelect = rowElement.find('.icon-bulk-category').empty();
  if (!categories.length) {
    categorySelect.append($('<option></option>').html('&mdash;')).prop('disabled', true);
  } else {
    categories.forEach(category => categorySelect.append($('<option></option>').val(category).text(category)));
    categorySelect.val(row.category).prop('disabled', Boolean(row.error || row.saved));
  }
  makeSelectSearchable(categorySelect, '#icons-modal');
}

function buildBulkRow(row, index) {
  const isLocked = Boolean(row.error || row.saved);
  const rowElement = $('<div class="icon-bulk-row"></div>').attr('data-index', index);
  const typeSelect = $('<select class="modal-input icon-bulk-type"></select>').prop('disabled', isLocked);
  ICON_BULK_TYPES.forEach(([value, label]) => typeSelect.append($('<option></option>').val(value).text(label)));
  typeSelect.val(row.type);

  rowElement.append($('<div class="icon-bulk-row-main"></div>').append(
    $('<span class="icon-bulk-number"></span>').text(index + 1),
    $('<input type="text" class="modal-input icon-bulk-name" maxlength="40" autocomplete="off">').val(row.name).prop('disabled', isLocked),
    typeSelect,
    $('<select class="modal-input icon-bulk-category"></select>'),
    $('<button type="button" class="btn btn-danger icon-bulk-remove" title="Remove row">X</button>').prop('disabled', row.saved)
  ));
  fillBulkCategorySelect(rowElement, row);
  renderBulkRowStatus(rowElement, row);
  return rowElement;
}

// Summary chips, footer note and buttons all follow the row statuses.
function updateBulkSummary() {
  const summary = $('#icon-bulk-summary').empty();
  const confirmButton = $('#confirm-icon-bulk-button');
  $('#select-bulk-files-button, #cancel-icon-bulk-button').prop('disabled', bulkIsSending);
  $('#cancel-icon-bulk-button').text(bulkUploadAttempted ? 'Close' : 'Cancel');
  if (!bulkRows.length) {
    summary.text('No files selected');
    confirmButton.prop('disabled', true).text('Confirm upload');
    $('#icon-bulk-note').text(bulkLimitNote || ICON_BULK_NOTE_DEFAULT);
    return;
  }

  const levelCounts = { saved: 0, ok: 0, warning: 0, failed: 0, error: 0, pending: 0 };
  bulkRows.forEach(row => { levelCounts[getBulkRowStatus(row).level] += 1; });
  summary.append(document.createTextNode(bulkRows.length + (bulkRows.length === 1 ? ' file ' : ' files ')));
  [['saved', 'saved', 'icon-chip-ok'], ['ok', 'ready', 'icon-chip-ok'], ['warning', 'warning', 'icon-chip-warning'],
    ['failed', 'failed', 'icon-chip-error'], ['error', 'to fix', 'icon-chip-error']].forEach(([level, label, chipClass]) => {
    if (levelCounts[level]) summary.append($('<span class="icon-chip"></span>').addClass(chipClass).text(levelCounts[level] + ' ' + label), ' ');
  });
  if (levelCounts.pending) summary.append(document.createTextNode('validating\u2026'));

  const skippedCount = bulkRows.filter(isBulkRowSkipped).length;
  const sendCount = bulkRows.filter(isBulkRowSendable).length;
  const isBlocked = bulkIsSending || levelCounts.error > 0 || levelCounts.pending > 0 || sendCount === 0;
  let confirmLabel = 'Confirm upload';
  if (!isBlocked) confirmLabel = (levelCounts.failed ? 'Retry failed (' : 'Confirm upload (') + sendCount + ')';
  confirmButton.prop('disabled', isBlocked).text(confirmLabel);

  let noteText = bulkLimitNote || ICON_BULK_NOTE_DEFAULT;
  if (levelCounts.error > 0) noteText = ICON_BULK_NOTE_BLOCKED;
  else if (skippedCount > 0) noteText = skippedCount + ' row(s) with an existing name will be skipped unless Overwrite is ticked.';
  else if (bulkUploadAttempted) noteText = ICON_BULK_NOTE_DONE;
  $('#icon-bulk-note').text(noteText);
}

function renderBulkList() {
  const body = $('#icon-bulk-body');
  const scrollPosition = body.scrollTop();
  const list = $('#icon-bulk-list').empty();
  bulkRows.forEach((row, index) => list.append(buildBulkRow(row, index)));
  body.attr('data-empty', bulkRows.length ? 'false' : 'true').scrollTop(scrollPosition);
  updateBulkSummary();
}

function clearBulkList() {
  bulkRows.forEach(row => clearTimeout(row.validationTimer));
  bulkRows = [];
  bulkLimitNote = '';
  bulkUploadAttempted = false;
  renderBulkList();
}

function getBulkRowIndex(element) {
  return Number($(element).closest('.icon-bulk-row').attr('data-index'));
}

// Any edit makes a previous failure obsolete.
function resetBulkRowFailure(row) {
  row.saveError = '';
}

function describeSavedBulkRow(row, hadBindings, replacedIcon) {
  if (row.type !== ENTITY_TYPE) {
    return 'Saved and associated with ' + row.category + '.' + (replacedIcon ? ' The association of ' + replacedIcon + ' was replaced.' : '');
  }
  return hadBindings ? 'Saved. Its previous associations were removed.' : 'Saved.';
}

// Rows are sent one at a time; a failed row stays in the list so it can be corrected and retried.
async function confirmBulkUpload() {
  const rowsToSend = bulkRows.filter(isBulkRowSendable);
  if (bulkIsSending || !rowsToSend.length) return;
  bulkIsSending = true;
  bulkUploadAttempted = true;
  $('#icon-bulk-body').attr('data-sending', 'true');

  let bindingsChanged = false;
  const overwrittenNames = [];
  let savedCount = 0;
  try {
    for (const [position, row] of rowsToSend.entries()) {
      if (!bulkRows.includes(row)) break;
      $('#confirm-icon-bulk-button').text('Uploading ' + (position + 1) + '/' + rowsToSend.length + '\u2026');
      const iconName = row.name.trim();
      const hadBindings = iconBindingsData.bindings.some(binding => binding.icon === iconName);
      const replacedIcon = getReplacedAssociationIcon(row);
      try {
        const response = await requestIconSave(iconName, row.svgText, row.overwrite, row.type, row.type === ENTITY_TYPE ? '' : row.category);
        if (response.status === 'success') {
          row.saved = true;
          row.saveError = '';
          row.savedMessage = describeSavedBulkRow(row, hadBindings, replacedIcon);
          savedCount += 1;
          if (row.validation.exists) overwrittenNames.push(iconName);
          if (row.type !== ENTITY_TYPE || hadBindings) bindingsChanged = true;
        } else {
          row.saveError = response.message || 'The server could not save the icon.';
        }
      } catch (requestError) {
        console.error('Bulk icon save failed', requestError);
        row.saveError = describeIconRequestError(requestError, 'save');
      }
      renderBulkList();
    }

    if (savedCount) {
      if (bindingsChanged) await loadIconBindings();
      await reloadIconCatalog();
      if (overwrittenNames.length) refreshMarkersUsingIcons(overwrittenNames);
      if (bindingsChanged) forceRelatedResync();
    }
  } finally {
    bulkIsSending = false;
    $('#icon-bulk-body').removeAttr('data-sending');
    renderBulkList();
  }
}

$(document).off('.iconBulk')
  .on('click.iconBulk', '#select-bulk-files-button', () => $('#icon-bulk-file-input').trigger('click'))
  .on('click.iconBulk', '#confirm-icon-bulk-button', confirmBulkUpload)
  .on('change.iconBulk', '#icon-bulk-file-input', async function () {
    const selectedFiles = Array.from(this.files);
    this.value = '';
    if (selectedFiles.length) await addBulkFiles(selectedFiles);
  })
  .on('input.iconBulk', '.icon-bulk-name', function () {
    const row = bulkRows[getBulkRowIndex(this)];
    row.name = $(this).val();
    resetBulkRowFailure(row);
    clearTimeout(row.validationTimer);
    row.validationId += 1;
    row.validation = null;
    refreshBulkStatuses();
    row.validationTimer = setTimeout(() => validateBulkRow(row), ICON_BULK_VALIDATION_DELAY_MS);
  })
  .on('change.iconBulk', '.icon-bulk-type', function () {
    const row = bulkRows[getBulkRowIndex(this)];
    row.type = $(this).val();
    row.category = (iconBindingsData.vocabularies[row.type] || [])[0] || '';
    resetBulkRowFailure(row);
    fillBulkCategorySelect($(this).closest('.icon-bulk-row'), row);
    refreshBulkStatuses();
  })
  .on('change.iconBulk', '.icon-bulk-category', function () {
    const row = bulkRows[getBulkRowIndex(this)];
    row.category = $(this).val();
    resetBulkRowFailure(row);
    refreshBulkStatuses();
  })
  .on('change.iconBulk', '.icon-bulk-overwrite-input', function () {
    bulkRows[getBulkRowIndex(this)].overwrite = $(this).prop('checked');
    refreshBulkStatuses();
  })
  .on('click.iconBulk', '.icon-bulk-remove', function () {
    const [removedRow] = bulkRows.splice(getBulkRowIndex(this), 1);
    clearTimeout(removedRow.validationTimer);
    renderBulkList();
  });

function openIconEditForm(icon, rejectionReason = '') {
  clearIconForm();
  $('#icon-name-input').val(icon.class_name);
  $('#icon-svg-textarea').val(icon.html);
  const iconBinding = iconBindingsData.bindings.find(binding => binding.icon === icon.class_name);
  $('#icon-type-select').val(iconBinding ? iconBinding.type : ENTITY_TYPE);
  updateIconClassField(iconBinding ? iconBinding.value : '');
  showIconsView('form', 'edit');
  $('#icons-modal').attr('data-icon-origin', icon.origin);
  $('#icons-modal-title').text('Edit Icon: ' + icon.class_name);
  if (rejectionReason) renderIconValidation({ level: 'error', messages: ['This file is not loaded: ' + rejectionReason], svg: null });
}

async function loadIconFile(file) {
  if (file.size > ICON_MAX_FILE_BYTES) {
    renderIconValidation({ level: 'error', messages: ['The file is larger than ' + (ICON_MAX_FILE_BYTES / 1024) + ' KB.'], svg: null });
    return;
  }
  const svgText = await file.text();
  resetIconValidation();
  $('#icon-svg-textarea').val(svgText);
  $('#icon-file-name').text(file.name);
  if (!$('#icon-name-input').val().trim()) {
    $('#icon-name-input').val(file.name.replace(/\.svg$/i, '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40));
  }
}

function getCustomIconCounts() {
  const customIcons = (fileIconsCache || []).filter(icon => icon.origin === 'custom');
  const overrideCount = customIcons.filter(icon => icon.overridesDefault).length;
  return { total: customIcons.length, overrides: overrideCount, fresh: customIcons.length - overrideCount };
}

function updateIconResetButtons() {
  const counts = getCustomIconCounts();
  $('#restore-default-icons-button').toggle(counts.overrides > 0);
  $('#delete-custom-icons-button').toggle(counts.total > 0);
}

// After icons are removed their associations change too: reload both and rebuild the markers that depended on them.
async function reloadAfterIconRemoval(removedNames) {
  const previousBindings = JSON.stringify(iconBindingsData.bindings);
  await loadIconBindings();
  await reloadIconCatalog();
  refreshMarkersUsingIcons(removedNames);
  if (JSON.stringify(iconBindingsData.bindings) !== previousBindings) forceRelatedResync();
}

async function resetIcons(scope) {
  const counts = getCustomIconCounts();
  const confirmMessage = scope === 'overrides'
    ? 'Restore ' + counts.overrides + ' default icon(s) to their original version? The custom versions will be deleted and their associations will go back to the default ones.'
    : 'Delete all ' + counts.total + ' custom icon(s)? ' + counts.overrides + ' will go back to the default version and ' + counts.fresh + ' new icon(s) will be lost permanently. All custom associations will be deleted.';
  if (!confirm(confirmMessage)) return;

  try {
    const response = await requestIconsReset(scope);
    if (response.status !== 'success') {
      alert(response.message);
    }
    await reloadAfterIconRemoval(response.removed || []);
  } catch (error) {
    console.error('Icon reset failed', error);
    alert('The server could not reset the icons.');
  }
}

$(document).off('.iconReset')
  .on('click.iconReset', '#restore-default-icons-button', () => resetIcons('overrides'))
  .on('click.iconReset', '#delete-custom-icons-button', () => resetIcons('all'));

async function deleteIconForm() {
  const iconName = $('#icon-name-input').val().trim();
  if (!confirm('Delete the custom icon "' + iconName + '"? Its associations will be removed. If a default icon has the same name, it will be used again with its default associations.')) return;

  try {
    const response = await requestIconDelete(iconName);
    if (response.status !== 'success') {
      renderIconValidation({ level: 'error', messages: [response.message], svg: null });
      return;
    }
    await reloadAfterIconRemoval([iconName]);
    showIconsView('library');
  } catch (error) {
    console.error('Icon delete failed', error);
    renderIconValidation({ level: 'error', messages: ['The server could not delete the icon.'], svg: null });
  }
}

$(document).off('.iconActions')
  .on('click.iconActions', '#select-icon-file-button', () => $('#icon-file-input').trigger('click'))
  .on('change.iconActions', '#icon-file-input', async function () {
    const selectedFile = this.files[0];
    this.value = '';
    if (selectedFile) await loadIconFile(selectedFile);
  })
  .on('click.iconActions', '#delete-icon-button', deleteIconForm)
  .on('change.iconActions', '#icon-type-select', () => updateIconClassField())
  .on('change.iconActions', '#icon-class-select', updateAssociationWarning)
  .on('click.iconActions', '.icon-tile', function () {
    const clickedName = $(this).attr('data-name');
    if ($(this).attr('data-broken')) {
      const brokenIcon = rejectedIcons.find(icon => icon.origin === 'custom' && icon.name === clickedName);
      if (brokenIcon) openIconEditForm({ class_name: brokenIcon.name, html: brokenIcon.svg, origin: 'custom' }, brokenIcon.reason);
      return;
    }
    const clickedIcon = (fileIconsCache || []).find(icon => icon.class_name === clickedName);
    if (clickedIcon) openIconEditForm(clickedIcon);
  });

var ENTITY_TYPE = 'entity';

// The Entity type has no category: saving with it removes the icon's associations.
function updateIconClassField(selectedValue = '') {
  const iconType = $('#icon-type-select').val();
  const classSelect = $('#icon-class-select').empty();
  (iconBindingsData.vocabularies[iconType] || []).forEach(category => classSelect.append($('<option></option>').val(category).text(category)));
  if (selectedValue) classSelect.val(selectedValue);
  makeSelectSearchable(classSelect, '#icons-modal');
  $('#icon-class-field').toggle(iconType !== ENTITY_TYPE);
  updateAssociationWarning();
}

// Non-blocking notice: a category has a single icon, so saving replaces the one it has now.
function updateAssociationWarning() {
  const replacedIcon = getReplacedAssociationIcon({ name: $('#icon-name-input').val(), type: $('#icon-type-select').val(), category: $('#icon-class-select').val() || '' });
  $('#icon-association-warning')
    .text(replacedIcon ? '\u26A0 This category is already associated with ' + replacedIcon + ': saving replaces that association.' : '')
    .toggle(Boolean(replacedIcon));
}

function clearIconForm() {
  $('#icon-name-input, #icon-svg-textarea').val('');
  $('#icon-file-name').text('');
  $('#icon-type-select').val(ENTITY_TYPE);
  updateIconClassField();
  resetIconValidation();
}

async function saveIconForm() {
  try {
    const iconName = $('#icon-name-input').val().trim();
    const bindingType = $('#icon-type-select').val();
    const bindingValue = bindingType === ENTITY_TYPE ? '' : $('#icon-class-select').val();
    const hadBindings = iconBindingsData.bindings.some(binding => binding.icon === iconName);
    const response = await requestIconSave(iconName, $('#icon-svg-textarea').val(), validatedIcon.exists === 'custom', bindingType, bindingValue);
    if (response.status !== 'success') {
      validatedIcon = null;
      updateIconActionButton();
      renderIconValidation({ level: 'error', messages: [response.message], svg: null });
      return;
    }
    const bindingsChanged = bindingType !== ENTITY_TYPE || hadBindings;
    if (bindingsChanged) await loadIconBindings();
    await reloadIconCatalog();
    if (validatedIcon.exists) refreshMarkersUsingIcons([iconName]);
    if (bindingsChanged) forceRelatedResync();
    showIconsView('library');
  } catch (error) {
    console.error('Icon save failed', error);
    renderIconValidation({ level: 'error', messages: [describeIconRequestError(error, 'save')], svg: null });
  }
}

$(document).off('.iconForm')
  .on('click.iconForm', '#validate-icon-button', () => (validatedIcon ? saveIconForm() : validateIconForm()))
  .on('input.iconForm', '#icon-name-input, #icon-svg-textarea', () => {
    resetIconValidation();
    updateAssociationWarning();
  });

async function applyGlobalSettings() {
  const newLimit = parseInt($("#past-positions-input").val(), 10);
  const newNamesVisible = $("#display-entity-names").is(":checked");
  const newAlertsVisible = $("#display-alerts").is(":checked");
  const newDronesVisible = $("#display-drones").is(":checked");
  const newTargetsVisible = $("#display-targets").is(":checked");
  const newShowHistory = $("#enable-history-tracking").is(":checked");
  const newShowTargetHistory = $("#enable-target-history-tracking").is(":checked");
  const newSizeEnabled = $("#enable-global-size").is(":checked");
  const newSizeValue = parseInt($("#global-entity-size-input").val(), 10);
  const selectedMapLayerKey = normalizeMapLayerKey($("#map-layer-select").val());
  const newAlertDisplaySize = parseInt($("#alert-display-size-input").val(), 10);
  const newNameDisplaySize = parseInt($("#name-display-size-input").val(), 10);
  const newLinkColor = normalizeLinkColor($("#link-color-input").val());
  const newLinkWeight = normalizeLinkWeight($("#link-weight-input").val());
  const newLinkStyle = normalizeLinkStyle($("#link-style-select").val());
  const newZoomScaleEnabled = $("#enable-zoom-scale").is(":checked");
  const newZoomScaleStep = normalizeZoomScaleStep($("#zoom-scale-step-input").val());
  const newEntityFocusZoom = normalizeEntityFocusZoom($("#entity-focus-zoom-input").val());
  const newFocusIconReturnZoom = normalizeFocusIconReturnZoom($("#focus-icon-return-zoom-input").val());
  const newTargetMinZoom = normalizeRelatedIconMinZoom($("#target-min-zoom-input").val());
  const newSourceMinZoom = normalizeRelatedIconMinZoom($("#source-min-zoom-input").val());
  const areaSettingsChanged = applyAreaSettingsFromForm();

  // An invalid value is replaced by the default in the form too, so the fields show what is applied.
  $("#link-color-input").val(newLinkColor);
  $("#link-weight-input").val(newLinkWeight);
  $("#link-style-select").val(newLinkStyle);
  $("#zoom-scale-step-input").val(newZoomScaleStep);
  $("#entity-focus-zoom-input").val(newEntityFocusZoom);
  $("#focus-icon-return-zoom-input").val(newFocusIconReturnZoom);
  $("#target-min-zoom-input").val(newTargetMinZoom);
  $("#source-min-zoom-input").val(newSourceMinZoom);
  saveModalSessionState('settings-modal', null, 'apply-settings');

  const limitChanged = newLimit !== past_positions_limit;
  const visibilityChanged = (newNamesVisible !== allNamesVisible) ||
    (newAlertsVisible !== allBadgesVisible) ||
    (newDronesVisible !== allDronesVisible) ||
    (newTargetsVisible !== allTargetsVisible) ||
    (newShowHistory !== showHistory) ||
    (newShowTargetHistory !== showTargetHistory);
  const sizeChanged = (newSizeEnabled !== globalSizeEnabled) ||
    (newSizeEnabled && newSizeValue !== globalEntitySize);
  const mapLayerChanged = selectedMapLayerKey !== currentMapLayerKey;
  const displaySizeChanged = (newAlertDisplaySize !== alertDisplaySize) ||
    (newNameDisplaySize !== nameDisplaySize);
  const linkStyleChanged = (newLinkColor !== linkColor) || (newLinkWeight !== linkWeight) || (newLinkStyle !== linkStyle);
  const zoomScaleChanged = (newZoomScaleEnabled !== zoomScaleEnabled) || (newZoomScaleStep !== zoomScaleStepPercent);
  const relatedMinZoomChanged = (newTargetMinZoom !== targetMinZoom) || (newSourceMinZoom !== sourceMinZoom);
  const focusZoomChanged = (newEntityFocusZoom !== entityFocusZoom) || (newFocusIconReturnZoom !== focusIconReturnZoom);

  if (!limitChanged && !visibilityChanged && !sizeChanged && !mapLayerChanged && !displaySizeChanged && !linkStyleChanged && !zoomScaleChanged && !relatedMinZoomChanged && !focusZoomChanged && !areaSettingsChanged) {
    return;
  }

  linkColor = newLinkColor;
  linkWeight = newLinkWeight;
  linkStyle = newLinkStyle;
  zoomScaleEnabled = newZoomScaleEnabled;
  zoomScaleStepPercent = newZoomScaleStep;
  entityFocusZoom = newEntityFocusZoom;
  focusIconReturnZoom = newFocusIconReturnZoom;
  targetMinZoom = newTargetMinZoom;
  sourceMinZoom = newSourceMinZoom;
  applyIconZoomScale();

  past_positions_limit = newLimit;
  allNamesVisible = newNamesVisible;
  allBadgesVisible = newAlertsVisible;
  allDronesVisible = newDronesVisible;
  allTargetsVisible = newTargetsVisible;
  showHistory = newShowHistory;
  showTargetHistory = newShowTargetHistory;
  globalSizeEnabled = newSizeEnabled;
  globalEntitySize = newSizeValue;

  if (mapLayerChanged) {
    setMapLayer(selectedMapLayerKey);
  }

  if (displaySizeChanged) {
    alertDisplaySize = newAlertDisplaySize;
    nameDisplaySize = newNameDisplaySize;
  }

  if (limitChanged) {
    const dates = await getMacroDates();
    if (dates) {
      try {
        const response = await fetchAllAlertsBulk(dates);
        if (response && response.status === "success") {
          mapEntities.forEach(entity => {
            const entityAlerts = getEntityAlertsFromBulkData(response.data, entity);
            updateEntityDataAndGraphics(entity, entityAlerts, true);
          });
        }
      } catch (e) {
        console.error("Bulk fetch failed", e);
      }

      try {
        const independentTargetsResponse = await fetchIndependentTargetsBulk(dates);
        if (independentTargetsResponse && independentTargetsResponse.status === "success") {
          syncIndependentTargets(independentTargetsResponse.data || []);
        }
      } catch (e) {
        console.error("Independent targets fetch failed", e);
      }

      await refreshAlertAreas(dates);
    }
  } else if (sizeChanged || visibilityChanged || displaySizeChanged) {
    mapEntities.forEach(e => {
      if (globalSizeEnabled) e.marker_size = globalEntitySize;

      updateEntityDataAndGraphics(e, null, true);
    });
  }

  // Marker sizes and link style both change where and how the links are drawn.
  drawInfrastructureLinks();
  updateBadgesVisibility();
  updateRelatedIconsVisibility();
  refreshEntityFocus();

  saveCurrentMapState();
}

// Emergency services request - proof of concept, static only


function openEmergencyModal(serviceLabel) {
  initializeDraggableModals();

  $("#emergency-modal-title").text("Emergency Service Request: " + serviceLabel);
  $("#emergency-date").val(moment().format("MMMM D, YYYY"));
  $("#emergency-cause").val("intrusion");
  $("#emergency-message").val("");

  $("#emergency-form-fields").show();
  $("#emergency-confirmation").hide();

  $("#emergency-modal").css('display', 'flex');
  centerModal($("#emergency-modal"));
  $('#modal-mask').css('display', 'flex');
}


function closeEmergencyModal() {
  $('#emergency-modal').css('display', 'none');
  $('#modal-mask').css('display', 'none');
}

// ------------


function resetMap() {
  if (!confirm("Are you sure you want to permanently delete all markers and rules? This action cannot be undone.")) {
    return;
  }

  $.ajax({
    url: "/macro_map/reset_state",
    method: "POST",
    dataType: "json"
  }).done(function (res) {
    if (res.status === "success") {
      clearAllMarkersFromMap(map);
      mapEntities = [];
      removeAllIndependentTargets();

      // Immediate cleanup of lines
      drawInfrastructureLinks();

      // Save an empty but correctly structured state
      const emptyState = {
        map_config: {
          center: SYSTEM_DEFAULT.center,
          zoom: SYSTEM_DEFAULT.zoom
        },
        assets: []
      };

      $.ajax({
        url: "/macro_map/save_state",
        method: "POST",
        data: {
          state_data: JSON.stringify(emptyState)
        }
      });

      closeSettingsModal();
    } else {
      alert("Error resetting map: " + res.message);
    }
  });
}


function normalizeLinkColor(value) {
  return /^#[0-9a-fA-F]{6}$/.test(String(value || "")) ? String(value) : DEFAULT_LINK_COLOR;
}


function normalizeRelatedIconMinZoom(value) {
  return clampAreaNumber(value, MIN_RELATED_ICON_MIN_ZOOM, MAX_RELATED_ICON_MIN_ZOOM, DEFAULT_RELATED_ICON_MIN_ZOOM);
}


function normalizeEntityFocusZoom(value) {
  return clampAreaNumber(value, MIN_ENTITY_FOCUS_ZOOM, MAX_ENTITY_FOCUS_ZOOM, DEFAULT_ENTITY_FOCUS_ZOOM);
}


function normalizeFocusIconReturnZoom(value) {
  return clampAreaNumber(value, MIN_FOCUS_ICON_RETURN_ZOOM, MAX_FOCUS_ICON_RETURN_ZOOM, DEFAULT_FOCUS_ICON_RETURN_ZOOM);
}


function normalizeZoomScaleStep(value) {
  return clampAreaNumber(value, MIN_ZOOM_SCALE_STEP_PERCENT, MAX_ZOOM_SCALE_STEP_PERCENT, DEFAULT_ZOOM_SCALE_STEP_PERCENT);
}


function getZoomScaleSteps(zoom) {
  const breakpoint = ZOOM_SCALE_BREAKPOINTS.find(candidate => zoom < candidate.below);
  return breakpoint ? breakpoint.steps : ZOOM_SCALE_STEPS_ABOVE;
}


// Icon scale for a zoom level (1 = the size of the entity); the size saved in marker_size never changes.
function getIconZoomScale(zoom = map ? map.getZoom() : 0) {
  if (!zoomScaleEnabled) return 1;
  return Math.max(MIN_ICON_ZOOM_SCALE, 1 + getZoomScaleSteps(zoom) * zoomScaleStepPercent / 100);
}


// Purely graphic: one CSS variable on the map container, read by the icons and by the badge offsets.
function applyIconZoomScale() {
  if (!map) return;
  map.getContainer().style.setProperty("--icon-scale", String(getIconZoomScale()));
}


function normalizeLinkStyle(value) {
  return AREA_BORDER_STYLES.some(([styleValue]) => styleValue === value) ? value : "solid";
}


function normalizeLinkWeight(value) {
  const weight = parseInt(value, 10);
  return Number.isInteger(weight) && weight >= MIN_LINK_WEIGHT && weight <= MAX_LINK_WEIGHT ? weight : DEFAULT_LINK_WEIGHT;
}


// Ends of a link on the facing sides of the two icons, or null when the icons touch along that axis.
// The side comes from the angle between the centres in projected coordinates, which does not change with the zoom.
function getLinkEndpoints(sourceEntity, targetEntity) {
  const sourcePoint = map.project([sourceEntity.lat, sourceEntity.lng]);
  const targetPoint = map.project([targetEntity.lat, targetEntity.lng]);
  const deltaX = targetPoint.x - sourcePoint.x;
  const deltaY = targetPoint.y - sourcePoint.y;
  const sourceRadius = (Number(sourceEntity.marker_size) || 32) * getIconZoomScale() / 2;
  const targetRadius = (Number(targetEntity.marker_size) || 32) * getIconZoomScale() / 2;

  const angleFromHorizontal = Math.atan2(Math.abs(deltaY), Math.abs(deltaX)) * 180 / Math.PI;
  const usesHorizontalSides = angleFromHorizontal < LINK_SIDE_ANGLE_DEGREES;

  const distanceAlongAxis = Math.abs(usesHorizontalSides ? deltaX : deltaY);
  if (distanceAlongAxis <= sourceRadius + targetRadius) return null;

  const directionX = usesHorizontalSides ? Math.sign(deltaX) : 0;
  const directionY = usesHorizontalSides ? 0 : Math.sign(deltaY);

  const sourceEnd = L.point(sourcePoint.x + directionX * sourceRadius, sourcePoint.y + directionY * sourceRadius);
  const targetEnd = L.point(targetPoint.x - directionX * targetRadius, targetPoint.y - directionY * targetRadius);
  return [map.unproject(sourceEnd), map.unproject(targetEnd)];
}


function drawInfrastructureLinks() {
  if (!map) return;

  if (!window.infrastructureLayerGroup) {
    window.infrastructureLayerGroup = L.layerGroup().addTo(map);
  }
  window.infrastructureLayerGroup.clearLayers();

  const entityByNumber = new Map();
  mapEntities.forEach(entity => {
    if (Number.isInteger(entity.number)) entityByNumber.set(entity.number, entity);
  });

  mapEntities.forEach(sourceEntity => {
    // Clean the links_to string (remove leading/trailing spaces and leftover quotes)
    let rawLinks = String(sourceEntity.links_to || "").replace(/['"\[\]]+/g, '').trim();
    if (!rawLinks || sourceEntity.id === focusedEntityId) return;

    const targets = rawLinks.split(',').map(token => token.trim()).filter(token => /^\d+$/.test(token));

    targets.forEach(targetToken => {
      const targetNumber = parseInt(targetToken, 10);
      const targetEntity = entityByNumber.get(targetNumber);

      if (targetEntity && targetEntity.id === focusedEntityId) return;

      if (targetEntity) {
        const linkEndpoints = getLinkEndpoints(sourceEntity, targetEntity);
        if (!linkEndpoints) return;

        // conf: links: opacity, drawn in shadowPane, not interactive
        const line = L.polyline(linkEndpoints, {
          color: linkColor,
          weight: linkWeight,
          opacity: 0.7,
          ...getLineStyleOptions(linkStyle, linkWeight),
          interactive: false,
          pane: 'shadowPane'
        });
        line.addTo(window.infrastructureLayerGroup);
      } else {
        console.warn(`Target link "${targetNumber}" not found for ${sourceEntity.entity_name}`);
      }
    });
  });
}


function restoreDefaultMapPosition() {
  defaultView = { ...SYSTEM_DEFAULT };
  map.setView(defaultView.center, defaultView.zoom);
  saveCurrentMapState();
  closeSettingsModal();
}


function createMapLayer(layerKey) {
  const normalizedKey = normalizeMapLayerKey(layerKey);
  const layerConfig = MAP_LAYER_CONFIGS[normalizedKey];

  return L.tileLayer(layerConfig.url, {
    ...layerConfig.options,
    bounds: bounds,
  });
}


function setMapLayer(layerKey) {
  const normalizedKey = normalizeMapLayerKey(layerKey);
  if (normalizedKey === currentMapLayerKey && mapLayer) {
    return false;
  }

  const nextLayer = createMapLayer(normalizedKey);

  if (mapLayer && map.hasLayer(mapLayer)) {
    map.removeLayer(mapLayer);
  }

  mapLayer = nextLayer.addTo(map);
  currentMapLayerKey = normalizedKey;
  return true;
}


function getMacroAlertsHtmlForTooltip(entity) {
  // conf: colours of the High, Medium, Low and Info counters in the entity tooltip
  const colors = {
    high: "#FE0000",
    medium: "#f0ad4e",
    low: "#5cb85c",
    info: "#5bc0de"
  };

  return `
    <div style="margin-top: 10px; border-top: 1px solid #ccc; padding-top: 8px; display: flex; gap: 4px; justify-content: center;">
        <div style="background:${colors.high}; color:white; padding:2px 6px; border-radius:3px; font-weight:bold;" title="High">${entity.a_high || 0}</div>
        <div style="background:${colors.medium}; color:white; padding:2px 6px; border-radius:3px; font-weight:bold;" title="Medium">${entity.a_medium || 0}</div>
        <div style="background:${colors.low}; color:white; padding:2px 6px; border-radius:3px; font-weight:bold;" title="Low">${entity.a_low || 0}</div>
        <div style="background:${colors.info}; color:white; padding:2px 6px; border-radius:3px; font-weight:bold;" title="Info">${entity.a_info || 0}</div>
    </div>`;
}


// conf: modals that restoreModalState can reopen after a reload (Icons Management cannot: its files and views are not kept)
const RESTORABLE_MODAL_IDS = ["settings-modal", "upload-modal", "rules-modal"];


function saveModalSessionState(modalId, entityId = null, source = "unknown") {
  if (!RESTORABLE_MODAL_IDS.includes(modalId)) return;
  const modalElement = document.getElementById(modalId);
  const isVisible = !!modalElement && $(modalElement).css('display') !== 'none';
  // A late blur or change after the modal was closed must not bring its state back.
  if (!isVisible) return;

  const modalData = collectModalFormState(modalId);
  const state = {
    openModal: modalId,
    selectedEntityId: entityId,
    modalData: modalData
  };
  writeUserLocal('map_modal_state', JSON.stringify(state));
}


function clearModalSessionState(source = "unknown") {
  removeUserLocal('map_modal_state');
}


function collectModalFormState(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return {};

  const state = {};
  const controls = modal.querySelectorAll("input, select, textarea");

  controls.forEach(control => {
    const key = control.id || control.name;
    if (!key) return;

    const type = (control.type || "").toLowerCase();
    if (type === "button" || type === "submit" || type === "reset" || type === "file") {
      return;
    }

    if (type === "checkbox" || type === "radio") {
      state[key] = !!control.checked;
      return;
    }

    state[key] = control.value;
  });

  return state;
}


function applyModalFormState(modalId, savedState) {
  if (!savedState || typeof savedState !== "object") return;

  Object.entries(savedState).forEach(([key, value]) => {
    const byId = document.getElementById(key);
    const controls = byId ? [byId] : Array.from(document.querySelectorAll(`[name="${key}"]`));
    if (!controls.length) return;

    controls.forEach(control => {
      const type = (control.type || "").toLowerCase();

      if (type === "checkbox" || type === "radio") {
        control.checked = !!value;
      } else {
        control.value = value;
      }
    });
  });

  // Keep dependent controls coherent after restore.
  $("#past-positions-input").prop("disabled", !$("#enable-history-tracking").is(":checked"));
  $("#global-entity-size-input").prop("disabled", !$("#enable-global-size").is(":checked"));
}


function bindModalSessionAutoSave() {
  $(document).on("change", ".crud-modal input[type='checkbox'], .crud-modal input[type='radio'], .crud-modal select", function () {
    if (isRestoringModalState) return;

    const modalId = $(this).closest(".crud-modal").attr("id");
    if (!modalId) return;

    const persistedEntityId = modalId === "rules-modal" ? (selectedEntityId ?? null) : null;
    saveModalSessionState(modalId, persistedEntityId, 'change');
  });

  $(document).on("blur", ".crud-modal input:not([type='checkbox']):not([type='radio']):not([type='file']), .crud-modal textarea", function () {
    if (isRestoringModalState) return;

    const modalId = $(this).closest(".crud-modal").attr("id");
    if (!modalId) return;

    const persistedEntityId = modalId === "rules-modal" ? (selectedEntityId ?? null) : null;
    saveModalSessionState(modalId, persistedEntityId, 'blur');
  });
}


async function restoreModalState() {
  const saved = readUserLocal('map_modal_state');
  if (!saved) return;

  try {
    const state = JSON.parse(saved);
    const mId = state.openModal;
    isRestoringModalState = true;

    if (mId === 'settings-modal') {
      openSettingsModal(false);
      applyModalFormState('settings-modal', state.modalData);
    } 
    else if (mId === 'upload-modal') {
      openUploadModal(false);
      applyModalFormState('upload-modal', state.modalData);
    } 
    else if (mId === 'rules-modal' && state.selectedEntityId) {
      const entity = mapEntities.find(e => e.id === state.selectedEntityId);
      if (entity) {
        openRulesModal(entity, false);
        applyModalFormState('rules-modal', state.modalData);
      }
    }
  } catch (e) {
    console.error("Error while restoring modal session state", e);
    clearModalSessionState("restore-error");
  } finally {
    isRestoringModalState = false;
  }
}


