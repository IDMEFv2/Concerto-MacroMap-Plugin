# Prewikka Macro Map Plugin

This plugin provides a geospatial visualization layer for IDMEFv2 alerts within the Concerto SIEM (Prewikka) interface. It places monitored entities on an interactive map and visualizes their alert status in real-time.

## Features

### 1. Interactive Map Visualization
- **Entities**: Displays critical infrastructure assets (Airports, Banks, Hospitals, Nuclear Plants, Ports, and more) on a Leaflet-based map.
- **Status Badges**: Each entity displays a badge summarising the count of active alerts by severity (High, Medium, Low, Info). Badges can be independently positioned (Up, Down, Left, Right) relative to the marker.
- **Name Labels**: Each entity can display a name label, independently positioned relative to the marker. Label placement adapts to icon size to keep alignment consistent.
- **Tooltips**: Hovering over entities displays a rich tooltip showing the entity **Name**, **Location**, its **coordinates** (and altitude, when the CSV gives it), and a summary of active alert counts by severity, including nationality information through the related flag indicator when available.
- **Flag Badges**: Entities with a `Nationality` code display a country/organisation flag badge overlaid on the marker icon.
- **Scale**: a scale bar at the bottom left of the map shows the real distance in metres/kilometres and in feet/miles; it follows the zoom.
- **Searchable category menus**: the category menus of Areas Configuration and Icons Management (single icon and multiple upload) have a search box (Select2, already bundled with Prewikka): typing part of a name filters the list.
- **Point and polygon drawing**: the **Draw polygon** button (last but one of the map controls) turns the drawing mode on and off. In the mode, each click puts a point (with a line between the points and a dashed guide line to the cursor). A click near the first point closes the figure when there is one point or at least three: with one point the position is copied as `lat,lon`; with three or more the polygon is copied in the IDMEFv2 `Target.Polygon` format (`lat,lon` pairs separated by spaces, first point repeated at the end); 6 decimals in both cases, ready to be pasted in the Validator. With two points the click on the first one is refused with a message. When the figure is closed the drawing disappears and the mode ends (press the button again to draw another one); **Esc** or the button leave the mode earlier and remove the drawing. The clipboard keeps the coordinates. The copy uses the browser Clipboard API, and a fallback on plain HTTP.
- **Infrastructure Links**: Entities can be connected by visual lines on the map using the `LinksTo` field (the `Number` of the linked entities), representing infrastructure dependencies. The colour and thickness of the links can be changed from Global Settings (see section 14).

### 2. Dynamic Alert Visualization
- **Color Coding**: Entity icons change color (e.g., Green, Yellow, Red) dynamically based on configurable rules.
- **Source and Target Icons**: Alert sources and targets are drawn on the map at the position given by their `GeoLocation`, with the icon associated with their category (see [Icon Library and Management](#13-icon-library-and-management)). By default, `Object.Vehicles.Aircraft` sources appear as drones and `Logistics.Vehicles` targets as taxis. The current position of each source and target is coloured by the priority of the alert it comes from (High red, Medium orange, Low green, Info light blue, black when unknown) and has a black outline; the history positions stay grey.
- **Independent Targets**: Targets are retrieved by category and do not need to belong to a monitored entity (no `EntityName` is required).
- **Alert Areas**: Alerts with a `Target.Polygon` or `Target.Circle` are drawn as coloured areas, independently of the monitored entities (see section 18).
- **Several Elements per Alert**: An alert may list several sources or targets. Each element is drawn at its own position with the icon of its own category; elements without `GeoLocation` or without an associated icon are not drawn. Their tooltip shows "Position in alert: N of M". If the lists of an alert are not aligned (different lengths), the alert is ignored and a warning is written in the browser console.

### 3. Custom Rule Engine
Users can define rules directly from the UI to control entity appearance:
- **Percentage Rules**: Change color if High/Medium/Low alerts exceed a certain percentage of total alerts (e.g., "Turn Red if High Priority alerts >= 50%").
- **Regex Rules**: Change color if an alert description matches a specific keyword or regular expression (e.g., "Turn Red if description contains 'Drone'"). The match is case-insensitive; if the text is not a valid regular expression it is searched as plain text.
- **Rule Priority**: Rules are evaluated from top to bottom; the first matching rule determines the icon color.
- **Dynamic Editing**: Rules can be added, modified, or deleted in real-time with immediate visual feedback.

### 4. Source and Target Tracking
- **Path History**: Visualizes the movement history of sources (e.g. drones) and targets with a configurable trail length. History can be enabled separately for sources and for targets.
- **Position Trail**: Historical positions are shown with reduced opacity and connect to the entity via dashed lines.
- **Real-time Updates**: Source and target positions update automatically based on incoming alert data within the selected time range.
- **Configurable History**: Set the maximum number of past positions to display (default: 10).
- **Independent Visibility**: Sources and targets can be shown or hidden independently from Global Settings.

### 5. Data Management & Import
- **CSV Upload**: Bulk import entity definitions using a CSV file (semicolon-delimited). A valid CSV uploaded with the **Upload** button is saved in the **Use cases** list and is then shown on the map by selecting it and pressing **Add** or **Replace** (see [Use Cases](#19-use-cases)).
- **Use Cases**: One list in the upload modal with the built-in presets and the CSV files the user has uploaded; each can be added to the map or can replace it, and the files of the user can be deleted (see section 19).
- **Templates**: any use case of the list (the built-in presets too) can be downloaded as a CSV file with the **Download** button and used as a template; the **Help** button of the upload modal opens the usage guide (`template_guide.md`) on GitHub in a new tab.
- **Guide**: Built-in Markdown guide available for download, describing all fields and validation rules.
- **Server-side Validation**: Comprehensive CSV validation with detailed error messages for each row and field.
- **Mandatory Header Columns** (must always be present):

   ```
   Number;EntityName;Nationality;Location;GeoLocation
   ```

- **Optional Header Columns** (can be omitted):

   ```
   Name;Icon;IconSize;NamePos;NameZoom;AlertPos;AlertZoom;LinksTo
   ```

- **Complete header order** (used by the templates and the guide; the parser reads the columns by name):

   ```
   Number;Name;EntityName;Nationality;Location;GeoLocation;Icon;IconSize;NamePos;NameZoom;AlertPos;AlertZoom;LinksTo
   ```

- **Default Values for Optional Columns** (used when the column is missing or the row value is empty):

   ```
   Airport;32;Up;7;Right;7;
   ```

- **Supported Fields**:

  | Field | Description |
  |---|---|
  | `Number` | Positive integer, unique in the file: identifier of the asset, used by `LinksTo`. A duplicate rejects the CSV with a message per row |
  | `Name` | Optional. Name shown on the map (label and tooltip); when empty or missing the `EntityName` is shown. Not unique |
  | `EntityName` | Logical identifier used to associate alerts and rules; several assets can share the same `EntityName` and receive the same alerts |
  | `Nationality` | Country/region code for the flag badge (ISO 3166-1 alpha-2 or exceptions such as `eu`, `un`) |
  | `Location` | Free text, not empty: place where the asset is located (shown in the tooltip) |
  | `GeoLocation` | IDMEFv2 format `latitude, longitude[, altitude]` in decimal degrees with a dot (latitude -90 to 90, longitude -180 to 180; spaces after the comma and after the sign are tolerated). The altitude, in metres, is optional, is shown in the tooltip and does not affect the position |
  | `Icon` | Name of an icon in the library (case-sensitive, see [Icon Library and Management](#13-icon-library-and-management)); it is not validated at import time and a missing icon is shown as a circle with a question mark |
  | `IconSize` | Marker size in pixels (≥ 0) |
  | `NamePos` | Name label position: `Up`, `Down`, `Left`, `Right`, `Center` (over the icon) |
  | `NameZoom` | Minimum zoom level to show the name (3–12) |
  | `AlertPos` | Alert badge position: `Up`, `Down`, `Left`, `Right` |
  | `AlertZoom` | Minimum zoom level to show the badge (3–12) |
  | `LinksTo` | Comma-separated `Number` values of the entities to draw infrastructure links to; a number with no matching asset is ignored |

- **Unknown columns**: the upload succeeds and a notice lists the ignored column names when the file is loaded on the map.
- **Rejected CSV**: the message lists the rows with errors; when the error is the `GeoLocation` format, one example of a valid value is shown once at the end.
- **Previous formats**: a CSV written for versions before 3.3.0 (with `Latitude` and `Longitude`, or older) is rejected because the mandatory column `GeoLocation` (or `Number` and `Location`) is missing; there are no aliases for the old column names. Saved "My use cases" in the old format are rejected when loaded.

### 6. Persistent State Management
- **Per-user configuration**: everything the plugin saves belongs to the logged-in user (its Prewikka user ID) and is stored in `/tmp/prewikka_macro_map/users/<id>/`. A user never reads or changes the data of another user, and "Reset Map" and the other reset actions only affect the data of the user who runs them. The default icons shipped with the plugin remain shared.
- **User not recognised**: the page opens with an empty map and the default icons; saving, uploading to the list and deleting are refused.
- **Auto-save**: The plugin automatically saves the current map state (entities, rules, global settings, and map position) after every change.
- **Server-side Recovery**: Map position, zoom level, entities, and rules are fully restored from `users/<id>/map_state.json` when revisiting the page.
- **Browser-side Last View**: The last visited map position (center + zoom) is also stored in the browser's `localStorage` (keys `map_last_view:<id>` and `map_modal_state:<id>`, one set per user) and used to restore the viewport immediately on load, before the server state is fetched.
- **Modal Session Restore**: If a modal is open during a refresh, it is automatically reopened.
- **Modal Content Restore**: Current values inside modal controls are persisted and restored.
- **Incremental Modal Autosave**: Modal state is saved on slider/select/checkbox changes and on input blur events.
- **Manual Reset**: Clear all data and start fresh using the "Reset Map" option in Global Settings.
- **Files of each user** (`/tmp/prewikka_macro_map/users/<id>/`): `map_state.json` (map state), `custom_icons/` (uploaded icons), `custom_bindings.json` (icon associations), `area_colors.json` (colours of the alert areas, only the differences from the defaults) and `csv/` (My use cases). "Reset Map" does not delete the icons, associations, area colours or use cases.
- **Previous global files**: the former shared files (`/tmp/prewikka_macro_map/map_state.json`, `custom_icons/`, `custom_bindings.json`) are no longer read and are not migrated.
- **Storage lifetime**: like before, `/tmp` survives `docker compose restart gui` but is lost if the container is recreated.

### 7. Map Position Controls
- **Reset Position**: Instantly return to the default map view (Europe-centered).
- **Set Default Position**: Save the current map view (center and zoom) as the new default position.
- **Boundary Constraints**: Map panning is limited to prevent excessive navigation outside the monitored region.

### 8. Zoom-based Visibility
- **Smart Label Display**: Entity names appear only when zooming in beyond a configurable threshold (3-12).
- **Badge Visibility Control**: Alert count badges can be configured to show/hide at specific zoom levels.
- **Related Icon Visibility**: Source and target icons have independent zoom thresholds for optimal visibility.

### 9. Context Actions
Clicking a marker opens a context menu with the following options:
- **Search > Go to alerts table**: Navigate to the standard alert listing pre-filtered for that specific entity and alert type.
- **Micro Map > Per-plan entries**: When Micro plans exist for the selected entity, the submenu shows one entry per plan name and navigates directly to that specific Micro floor plan.
- **Micro Map > Open Micro Map**: Fallback entry shown when no plan is available, opening Micro Map on the selected asset without forcing a plan.
- **Marker settings > Edit color rules**: Open the rule editor for that entity.
- **Actions > Center map on entity**: Pan the map to centre on the selected entity.
- **Actions > Center and zoom map on entity**: Pan to the selected entity and zoom to the **Entity focus zoom** set in Global Settings (default 16), the same for every map.
  - **Entity focus mode**: it starts by itself, with or without this action, whenever the map is at the **Hide a lone entity icon from zoom** level or closer and only one entity of the use case is on the screen (Sources, Targets and areas do not count). Its icon, its name label, its badge and its links are hidden and a banner with its name appears at the top centre of the map. Hover the name to see the same tooltip as the icon, click it to open the same menu; the **×** or **Esc** show the icon again. The icon also comes back when another entity enters the screen, when the entity leaves the screen, when the map is zoomed out below **Hide a lone entity icon from zoom**, or when you choose Center and zoom on another entity that is not alone (if it is alone it takes over). After **×** or **Esc** the same entity does not go back to the focus mode until it stops qualifying (zoom out below the level, another entity in view or the entity out of the screen); Center and zoom brings it back. The mode is not saved: it is worked out again when the page is loaded.
- **Actions > Delete marker**: Remove the marker from the map.
- **Report > Guard / Police / Fire Department**: Open the Emergency Service Request form (proof of concept, static: "Submit" only shows a local confirmation and nothing is sent to a backend).

### 10. Macro/Micro Route Separation And Navigation Contract
- **Separated route namespaces**: Macro and Micro features now use explicit, non-overlapping route families:
   - Macro routes: `/macro_map/*`
   - Micro routes: `/micro_map/*`
- **Dedicated navigation endpoint**: Macro-to-Micro handoff uses `/macro_map/navigate_to_micro_map` and stores per-user navigation context in `/tmp/prewikka_plugin_navigation/context.json`.
- **Context payload**: The navigation context includes:
   - `asset_ref`
   - `ref_type`
   - `source`
   - `svg_name` (when a specific floor plan is selected from the Macro context submenu)
- **Consumption model**: Micro reads the context via `/micro_map/get_micro_navigation_context`; context is consumed once per user navigation flow.
- **Plan discovery for context menu**: Macro resolves Micro plan names in bulk through `/micro_map/get_micro_plans_list_bulk` to build the dynamic submenu efficiently.

### 11. Global Settings
Access advanced configuration through the settings modal, divided in sections:

**Map**
- **Map layer**: Select the base tiles. Only `OpenStreetMap` is currently offered: `Voyager` is disabled because CARTO now requires an API key (tiles are watermarked without one).

**Visibility**
- **Show entity names**: Globally toggle visibility of all entity name labels.
- **Show alert badges**: Globally toggle visibility of all alert count badges.
- **Show sources**: Globally toggle visibility of all source icons.
- **Source minimum zoom (3 far – 18 close)** (default 9): the map zoom level from which the source icons (and their history line) appear; below it they are hidden. With 3 they are visible also when the map is zoomed out, with 18 only when it is zoomed in close.
- **Show targets**: Globally toggle visibility of all target icons.
- **Target minimum zoom (3 far – 18 close)** (default 9): the map zoom level from which the target icons (and their history line) appear; below it they are hidden. With 3 they are visible also when the map is zoomed out, with 18 only when it is zoomed in close.
- **Show alert areas**: Show or hide all the alert areas (on by default).

**Icons and Labels**
- **Use global icon size**: Force a shared icon size for all entities.
- **Global size**: Set the icon size value (in pixels) when global size is enabled.
- **Scale icons with zoom** (on by default) and **Zoom step (0–40 %)** (default 20): the entity icons change size with the zoom level, in steps of the zoom step percentage of their size: 3 steps smaller below zoom 4, 2 steps at zoom 4, 1 step at zoom 5, the size of the entity from 6 to 12, 1 step larger from 12 up (with 20 %, a 32 px icon becomes about 13, 19, 26, 32 and 38 px). The change is only graphic (one CSS variable on the map, no recalculation and no request) and the size saved for each entity does not change; names, badges and link attachment points follow the scaled size. The breakpoints are constants in the code (`ZOOM_SCALE_BREAKPOINTS` in `macro_map.js`); the icons of sources and targets are not scaled.
- **Entity focus zoom (3 far – 19 close)** (default 16): the zoom reached by **Center and zoom map on entity**.
- **Hide a lone entity icon from zoom (3 far – 19 close)** (default 15): from this zoom level up, an entity alone on the screen loses its icon and its name appears at the top of the map (entity focus mode); below it the icon comes back. A value above the Entity focus zoom means that Center and zoom does not start the mode by itself: only zooming in further does.
- **Alert badge font size**: Set the global font size used for alert badges.
- **Name label font size**: Set the global font size used for name labels.

**History Tracking**
- **Enable history tracking**: Toggle the position trail of sources on or off.
- **Enable target history tracking**: Toggle the position trail of targets on or off.
- **Max past positions**: Configure the maximum number of past positions to display (default: 10).

**Links**
- **Link color**, **Link thickness** and **Link style**: Colour (default `#34495e`), thickness (1–10, default 5) and line style (solid by default, dashed or dotted, the same styles as the area borders) of all the infrastructure links.

**Alert Areas**
- **Area transparency (%)**: General transparency of the area fill, from 0 (solid, default) to 100 (invisible). It is used by the categories that have no value of their own in the Alert areas window, and by the grey areas.
- **Area border colour by alert priority** (on by default): the border of every area takes the colour of the `Priority` of the alert that generates it (High `#FE0000`, Medium `#f0ad4e`, Low `#5cb85c`, Info `#5bc0de`, the same as the icons; the colour of the category when the priority is unknown) and gets a black outline of 1 px on both sides (inside and outside), drawn over the fill, so that it stands out from the fill and from the map. The fill keeps the colour of the category and the thickness and style of the border stay those of the Areas Configuration window. Off: the border has the colour of the category, as before.
- **Area border thickness**: General thickness of the area border, from 0 to 50 (default 2), used in the same way. The defaults are only a starting point: a value outside the range is brought to the nearest limit (for example 120 becomes 100), and a transparency of 100 draws the area with its border only.

An invalid value (for example a thickness of 15) is replaced by the default, and the field shows the applied value.

**Data Management**
- **Restore initial map position**: Reset the map view to the original system default (Europe-centred, zoom 5), discarding any saved custom default.
- **Reset Map**: Permanently delete all markers, rules, and state — cannot be undone.

**Window Behaviour**
- **Draggable modals**: Main modals can be moved by dragging their header.
- **Resizable modals**: Main modals support resizing to improve usability on smaller screens.
- **Close button**: every window has a Close button at the bottom right; the cross in the title bar does the same as the Close button of that window (as Cancel in the secondary views of Icons Management, where it closes the whole window). In Areas Configuration the button that used to be Cancel is now Close; in Upload Entities the Upload button is next to the file field and the corner holds only Close; the secondary views of Icons Management (upload multiple, new and edit icon) keep their Cancel and go back to the icon library, where the Close button is.
- **Action bar always visible**: in Global Settings and Areas Configuration the action buttons (Apply Settings; Cancel and Save changes) stay at the bottom edge of the window while the content scrolls.

### 12. Time-based Filtering
- **Automatic Synchronization**: Alert queries respect the Prewikka global time range selector.
- **Prewikka filter**: the filter chosen in the Prewikka bar (alert criteria, `idmefv2`) is applied to everything the map reads from the alerts: entity alerts (counters, badges, Source and Target icons), independent targets and alert areas. The entities come from the CSV and stay on the map with zero counters when no alert matches. With no filter chosen nothing changes. The filter is read when the data is loaded: after changing it, apply it in the bar (or use Refresh Data).
- **Dynamic Updates**: Changing the time range automatically refreshes entity alert counts and source/target positions.
- **Manual Refresh**: The "Refresh data" button of the map controls re-fetches the alert data on demand. Manual and automatic refreshes only redraw the entities whose alerts changed.

### 13. Icon Library and Management
Icons are SVG files, so the set can be extended from the UI without changing the source code. The **Icons Management** button of the map controls opens the icon library.

**Default icons** (read-only, shipped with the plugin in `htdocs/assets/default_icons/`):
`Administration`, `Airport`, `Bank`, `Chemical`, `Church`, `Cultural`, `Defense`, `Digital`, `Drone`, `Education`, `Emergency`, `Energy`, `Finance`, `Grave`, `Health`, `Hospital`, `Industry`, `Mining`, `Nuclear`, `Port`, `Radar`, `Road`, `Taxi`, `Telecom`, `Television`, `Waste`, `Water`.

**Custom icons** are uploaded from the UI and stored outside the package, so plugin updates and "Reset Map" do not remove them. A custom icon with the same name as a default one replaces it; deleting the custom icon restores the default.

#### Library
- **Grid**: one tile per icon, with a `Default` or `Custom` badge and one badge per association (Source/Target). Chips filter the grid by All, Default or Custom (one at a time) and, after the separator, by type: **Entity**, **Target** and **Source** (independent, all on by default). An icon is shown when at least one of its types is on (an icon with both a Source and a Target association has two); an icon that failed to load (red border) is always shown; with all three off the grid shows "No type selected". Entity means an icon with no association. The type filter stays as set until the page is reloaded.
- **Restore defaults**: deletes the custom icons that replace a default one (and their associations).
- **Delete all custom**: deletes every custom icon and every custom association.

#### Uploading an icon
- **Form**: Name, Type, Category, optional starting file (the SVG can also be pasted), preview and an editable SVG text. What is saved is the text, after **Validate**.
- **Validation**: performed by the server. Results are *ok*, *note*, *warning* or *error*. Elements that are not allowed are rejected (`script`, `foreignObject`, `style`, `image`, `iframe`, `use`, animations, `on*` attributes, external references, `DOCTYPE`/`ENTITY`). The `viewBox` is derived from `width`/`height` when missing, and a single fixed colour is converted to `currentColor`. An icon with several fixed colours is accepted with a warning because it will not follow the colour rules.
- **Limits**: 50 KB per file; names use `A-Z a-z 0-9 _ -` (1–40 characters).
- **Colour**: the colour of an icon comes from `currentColor` (or from shapes without `fill`), so entity icons follow the colour rules.
- **Editing and deleting**: clicking a tile opens the same form with the name locked; custom icons can be deleted from it.

#### Uploading several icons
- **Upload multiple** opens a review table with one row per selected file (up to 50). Name, Type and Category are pre-filled and editable, and each row is validated by the server before anything is saved.
- Blocking errors: duplicate names in the batch, the same Type + Category in two rows, invalid name or SVG error. A name that already exists is saved only if **Overwrite** is ticked.
- Non-blocking warning: the chosen category is already associated with another icon.
- **Confirm upload** saves the rows one by one; failed rows stay in the table and can be fixed and retried (**Retry failed**).

#### Associating an icon with an alert category
- **Type**: `Entity` (no association, default), `Source` or `Target`. For Source and Target, **Category** lists the IDMEFv2 `Source.Category` (157 values) or `Target.Category` (38 values) read from the schema packaged with the plugin (`htdocs/assets/schema_v09.json`, IDMEFv2 2.D.V09). The placeholders `Undetermined` and `ext-value` are included.
- Saving with a category creates or replaces the association; the form warns when the category is already associated with another icon. Saving with Type `Entity` removes all associations of the icon.
- An association matches the exact category; if an element has several categories, the first one with an associated icon is used.
- Default associations (`Drone`, `Taxi`) are listed in `htdocs/assets/idmef_icon_bindings.json` and can be replaced or hidden from the UI. Custom associations are stored in `custom_bindings.json`.
- Deleting a custom icon, or restoring defaults, also removes its associations.

#### Files that cannot be loaded
- Files placed by hand in the icon folders are validated when the library is read; a file with an error is not loaded and the result is cached until the file changes.
- A custom file that is not loaded appears in the grid as a red tile ("Not loaded", the reason is in the tooltip); clicking it opens the edit form with the file text so it can be fixed or deleted. Default files that are not loaded are listed in a banner at the top of the library.
- If a marker uses an icon name that does not exist, it is drawn as a circle with a question mark, coloured like the other icons.

### 14. Infrastructure Links
- **Visual connections**: Entities can be linked on the map with lines representing infrastructure dependencies, configured via the `LinksTo` CSV field.
- **Attachment points**: a link does not start from the centre of the icon but from one of 4 invisible points on its edge: the middle of the top, bottom, left or right side. The side is chosen automatically from the angle between the two icons (horizontal sides when the movement is mostly horizontal, vertical sides otherwise; at exactly 45° the top/bottom sides are used), and the two ends are always on opposite sides.
- **Zoom and size**: the ends are recalculated when the zoom or the icon size changes. If two icons touch along the chosen axis, the link is hidden and it appears again when they separate (for example when zooming in).
- **Layers**: names and alert badges stay above the links.
- **Colour, thickness and style**: the colour (default `#34495e`), thickness (1–10, default 5) and style (solid by default, dashed or dotted) are set in Global Settings and apply to all the links.
- **Automatic rendering**: Links are redrawn automatically after every state change.
- **Multi-target**: A single entity can link to multiple entities using a comma-separated list of `Number` values.

### 15. Nationality & Flag Badges
- **Flag overlay**: Each marker can display a small flag badge (bottom-left corner) using the `Nationality` field.
- **Standard codes**: Supports ISO 3166-1 alpha-2 country codes (e.g. `fr`, `us`, `de`).
- **Extended codes**: Also supports organisation and subnational codes present in the flag assets (e.g. `eu`, `un`, `asean`, `arab`, `gb-eng`, `es-ct`).
- **Graceful fallback**: If the code has no matching flag image, the badge is silently hidden.

### 16. Test material
- **Test alerts for the alert areas**: IDMEFv2 V09 alerts with `Polygon` and `Circle` (all default families, colours, overlaps, invalid data, out-of-range date) are in the playbook `tests/Shapes_Test/Shapes_Playbook.json` (13 alerts, to load from the UI); its `README.md` lists the expected result of each one.

### 17. Code Organisation
- **JavaScript**: split into classic global scripts in `htdocs/js/`, loaded in this order by the template: `macro_map_icons.js` (icon catalogue), `macro_map_utils.js` (pure helpers), `macro_map_api.js` (AJAX wrappers), `macro_map_related_icons.js` (source and target icons), `macro_map_areas.js` (alert areas and their modal), `macro_map_draw.js` (polygon drawing tool) and `macro_map.js` (main, `initializeMap()`).
- **Python**: the view is composed of mixins (`db.py`, `views_presets.py`, `views_alerts.py`, `views_state.py`, `views_icons.py`, `views_areas.py`) used by the `macroMapView` class in `macro_map.py`.
- **Icon routes**: `/macro_map/get_icons`, `/macro_map/get_icon_bindings`, `/macro_map/validate_icon`, `/macro_map/save_icon`, `/macro_map/delete_icon`, `/macro_map/reset_icons`.
- **Targets route**: `/macro_map/get_independent_targets_bulk`.
- **Use case routes**: `/macro_map/list_usecases`, `/macro_map/load_usecase`, `/macro_map/delete_usecase`.
- **Alert area routes**: `/macro_map/get_alert_areas_bulk`, `/macro_map/get_area_colors`, `/macro_map/save_area_colors`.
- **User route**: `/macro_map/get_current_user`.
- **IDMEFv2 schema**: the category lists of the menus are read from a single file, `htdocs/assets/schema_v09.json` (the official schema, unmodified), through `idmef_schema.py`. To move to another schema version, replace that file.
- **Packaging**: new files are covered by `package_data` in `setup.py` (including `htdocs/assets/default_icons/*.svg` and `htdocs/assets/*.json`).
- **Comments in the code**: every source file starts with a header with its name, its purpose, how it is loaded and what it depends on, and a list of **every function** (or route) with one line each, grouped by area. In the code, a comment starting with `conf:` marks a value that is changed only in the code (what it configures); a comment starting with `ui:` marks a variable that the user changes from the interface (where: for example `Global Settings > Visibility > Show targets`).
- **File map**:
  - `macro_map.py`: the view `macroMapView`, route `/macro_map` and static files; the other Python files are its mixins: `views_alerts.py` (alerts, targets and areas data, active filter, navigation), `views_presets.py` (presets and use cases), `views_state.py` (per-user state and navigation context), `views_icons.py` (icons and bindings), `views_areas.py` (area colours, polygon and circle parsing), `db.py` (CSV of the entities), `idmef_schema.py` (IDMEFv2 categories).
  - `__init__.py` and `setup.py`: plugin registration and packaging. `sql/install.py` has no code: the plugin does not use the Prewikka database, the package and the `prewikka.updatedb` entry point are kept in case it is needed again.
  - `templates/macro_map.mak`: the page, its windows and the script loader. `htdocs/css/macro_map.css`: all the styles.
  - `htdocs/js/`: the scripts listed above, in load order. `htdocs/assets/`: flags, default icons, IDMEFv2 schema and JSON defaults. `htdocs/samples/`: CSV presets and the template guide.

### 18. Alert Areas
Alerts that describe an affected area (mainly natural disasters) are drawn on the map as coloured areas. They follow the same logic as the independent targets: they do not depend on the monitored entities and respect the time range shared by all the alerts read by the map. An area disappears at the next refresh when its alert leaves the time range.

**Data (IDMEFv2 V09)**
- `Target.Polygon`: `latitude,longitude` pairs separated by spaces, at least 4, the first equal to the last.
- `Target.Circle`: centre `latitude,longitude`, a space and the radius in **kilometres**.
- If an alert has both, the polygon is drawn. The `GeoLocation` point of an alert is drawn as before and coexists with the area.
- Invalid data is discarded silently: fewer than 4 pairs, polygon not closed, coordinates out of range, unreadable numbers, radius zero or negative.

**Colour**
- The colour depends on the `Category` of the alert (the incident category of the alert, the same one shown in the alert table, not the `Source.Category`); when an alert has several categories, the first one that has a colour wins. An area whose categories have no colour is grey (`#95A5A6`).
- Default colours: earthquake (`Geophysical.Earthquake`) `#8B5A2B`; flood (`Hydro.Flood`) `#1F618D`; fire (`Safety.Fire`, `Climate.Wildfire`) `#E74C3C`; explosion (`Safety.Explosion`) `#F39C12`; snow (`Meteo.Snow`) `#FFFFFF` (white); fog (`Meteo.Fog`) `#9E9E9E` (grey); pollution, smoke and dust (`Safety.Pollution`) `#6C5B7B`. They are listed in `htdocs/assets/area_color_defaults.json`; every other category is grey until the user gives it a colour.
- **Areas Configuration modal** (button of the map controls): one row per alert category (the menu lists the `Category` values of the IDMEFv2 schema; a category already in the list cannot be chosen again), with:
  - the colour: a preview of the area (colour, transparency, pattern, border and line style) that opens the colour picker when clicked, and is updated while the colour is dragged;
  - **Transparency** and **Border**: transparency (0 = solid, 100 = invisible) and thickness (0–50) of that category, brought to the nearest limit when outside the range; when empty, the general value of Global Settings is used (shown as the placeholder);
  - **Fill**: pattern of the fill, `Solid` (default), `Ascendant diagonal`, `Descendant diagonal`, `Horizontal lines`, `Vertical lines`, `Grid`, `Cross-hatch` or `Dots`, drawn in the colour of the category;
  - **Line**: style of the border, `Solid` (default), `Dashed` or `Dotted`;
  - the origin (`Default`, `Custom` or `New`) and a remove button.

  **+ Add category** adds a row, **Restore defaults** puts the default rows back in the list and **Save changes** saves the list; **Cancel** discards the changes. There is no limit on the colours or on the categories sharing a colour. A category without a row is drawn in grey with the general transparency and border. The areas on the map change as soon as the list is saved. With a pattern the transparency applies to the lines or dots.
- The settings are saved per user (`area_colors.json`), only as differences from the defaults. Entries saved by earlier test versions on `Source.Category` values are ignored and disappear at the next save.

**Appearance and interaction**
- Solid fill by default, with a border coloured by the alert priority and outlined in black (Global Settings option; off: border of the same colour as the fill); transparency and border thickness can be set for each category in the Areas Configuration window (general values and visibility in Global Settings).
- The areas are drawn below the links and the entity icons, so hovering an icon shows the tooltip of the entity and not that of the area.
- Hovering an area shows a tooltip with the categories, the priority and the description of the alert (the text is never interpreted as HTML).
- When areas overlap, the last one arrived is above. Identical areas of different alerts are not merged. There is no action on click.

**Limits of this version**
- If the map has no entities loaded, the areas appear after the manual "Refresh data" (as for the independent targets).
- Choosing among overlapping areas, a centre icon, a colour legend, and special handling of the antimeridian and the poles are not available.

### 19. Use Cases
- In the upload modal the **Use cases** list shows the built-in presets (file names, first) and the CSV files uploaded by the user (most recent first). The actions are **Delete** (only for the user's files, with browser confirmation; the presets cannot be deleted), **Download** (the selected use case as a CSV file), **Add** (also by double click) and **Replace**.
- The **Upload** button validates the CSV and saves it with the name of the file; it does not show it on the map. The new file appears in the list, selected; to see it on the map, press **Add** or **Replace**. If the name is already used by a file of the user (case ignored), the browser asks for confirmation (Yes/Cancel) and, if confirmed, replaces that file; a name used by a built-in preset is not accepted and a message under the upload field asks to rename the file. A CSV that is not valid is not saved. Only the presets and the use cases of the list are loaded on the map.
- **Replace** shows only the selected use case: the map is replaced, colour rules included.
- **Add** puts the entities of the use case on the map together with the ones already there. An entity with the same `EntityName` and the same latitude and longitude (altitude ignored) is replaced by the one of the file, and its colour rules are reset; the others are added. A replaced entity keeps the `Number` it has on the map. A new entity whose `Number` is already used gets the first free Numbers after the highest one, and the `LinksTo` of the file are rewritten to follow the change. The result (added, replaced, renumbered, ignored columns) is written under the list, and the window stays open so several files can be added one after the other.
- The files are stored in `users/<id>/csv/` (only `.csv` names, without paths); each user sees only their own. There is no limit on the number or the size of the files.
- User not recognised: the list is empty and saving, uploading and deleting are refused; the **Upload** shows a message and the file is neither saved nor loaded.

---

## Installation

To install the plugin, you need to execute the installation command inside the Prewikka container and then restart the service.

### Prerequisites
- The SIEM stack must be running.
- Access to the `gui` container (via docker/podman).

### Environment Setup

Before installing, you must ensure the plugin source code is accessible inside the `gui` container. The recommended way is to mount the plugin directory as a volume in your `docker-compose.yml`.

1. **Locate your `docker-compose.yml` file**.
2. **Find the `gui` service definition**.
3. **Add a volume mapping** linking your local plugin folder to the container's plugin directory:

   ```yaml
   services:
     gui:
       # ... other configurations
       volumes:
         - ./prewikka_apps_macro_map:/prewikka/prewikka_apps_macro_map:Z
         # ... other volumes
   ```

   *Note: Adjust the local path (`./prewikka_apps_macro_map`) if your repository structure is different.*

4. **Recreate the container** to apply the volume change:
   ```bash
   docker-compose up -d gui
   ```

### Manual Installation Steps

1. **Install the plugin inside the container**:
   Execute the `setup.py install` command within the running `gui` container.
   
   Using Docker Compose (v1):
   ```bash
   docker-compose exec gui sh -lc "cd /prewikka/prewikka_apps_macro_map && python3 setup.py install"
   ```
   
   Using Docker Compose (v2):
   ```bash
   docker compose exec gui sh -lc "cd /prewikka/prewikka_apps_macro_map && python3 setup.py install"
   ```

2. **Restart the GUI service**:
   Reload the service to apply the changes.

   Using Docker Compose (v1):
   ```bash
   docker-compose restart gui
   ```

   Using Docker Compose (v2):
   ```bash
   docker compose restart gui
   ```

3. **Verify Installation**:
   Check the logs to ensure the service started correctly.
   ```bash
   docker-compose logs --tail=30 gui
   ```

4. **Access the Plugin**:
   - Open your web browser and log in to the Prewikka interface.
   - Navigate to **Alerts** > **Macro Map** in the menu.
