# File: macro_map/views_areas.py
#
# Purpose: alert areas. AreasViewMixin (part of macroMapView) reads and saves the area colours per category (packaged
# defaults and custom ones per user, validated), and parse_polygon / parse_circle turn the IDMEFv2 Target.Polygon and
# Target.Circle values into shapes. Routes used by htdocs/js/macro_map_api.js.
#
# Comments in this file: "conf:" marks a value that is changed only in the code.
#
# Functions and routes, grouped by area (inside a group, in the order of the file):
#
#   --- Validation helpers ---
#   _in_range_integer                         - Returns the value if it is a non-bool int within [minimum, maximum], else None.
#   _style_from_entry                         - Builds the style dict (transparency, border, fill pattern, border style) from an entry, falling back to defaults.
#
#   --- Geometry parsing ---
#   _parse_coordinate_pair                    - Parses 'lat,lon' into [lat, lon]; None if malformed, non-finite or outside WGS 84 range.
#   parse_polygon                             - Parses an IDMEFv2 Polygon string (whitespace-separated pairs, >=4, closed) into a list of points or None.
#   parse_circle                              - Parses 'lat,lon radius_km' into {center, radius_m}; None if malformed or radius <= 0.
#
#   --- Area colour storage ---
#   AreasViewMixin._load_area_default_data    - Reads the packaged area_color_defaults.json; None if unreadable or not a dict.
#   AreasViewMixin._read_custom_area_colors   - Reads the user's area_colors.json list; empty list if user unknown, file missing or invalid.
#   AreasViewMixin._get_merged_area_colors    - Merges default and custom entries per category, ignoring categories not in the vocabulary.
#   AreasViewMixin._write_custom_area_colors  - Writes the custom colours JSON atomically (temp file + replace) in the user folder; raises OSError if no user.
#   AreasViewMixin._validate_area_color_rows  - Validates posted rows (category, #RRGGBB colour, style ranges) and returns {category: style} or an error message.
#   AreasViewMixin._build_custom_area_colors  - Computes only the differences from defaults: changed rows, new categories and hidden defaults (empty colour).
#
#   --- Routes ---
#   AreasViewMixin.save_area_colors           - POST /macro_map/save_area_colors: validates 'rows' JSON and saves the user's custom colours; returns status success/error.
#   AreasViewMixin.get_area_colors            - GET /macro_map/get_area_colors: returns alert categories, unassigned colour, merged colours and defaults.


import json
import math
import os
import re
import tempfile

import pkg_resources

from prewikka import view

from .idmef_schema import get_category_vocabulary
from .views_state import UNRECOGNISED_USER_ERROR

# conf: per-user file name of the custom area colours: area_colors.json
AREA_COLORS_FILE = "area_colors.json"
# conf: accepted area colour format: #RRGGBB hex
AREA_COLOR_PATTERN = re.compile(r"^#[0-9A-Fa-f]{6}$")
# Only technical bounds: transparency is a percentage; the border maximum just keeps absurd values out.
# conf: allowed transparency range: 0-100 percent
MIN_AREA_TRANSPARENCY_PERCENT, MAX_AREA_TRANSPARENCY_PERCENT = 0, 100
# conf: allowed border thickness range: 0-50
MIN_AREA_BORDER_WEIGHT, MAX_AREA_BORDER_WEIGHT = 0, 50
# conf: allowed fill patterns: solid, diagonal, diagonal-opposite, cross, dots, horizontal, vertical, grid
AREA_FILL_PATTERNS = ("solid", "diagonal", "diagonal-opposite", "cross", "dots", "horizontal", "vertical", "grid")
# conf: allowed border styles: solid, dashed, dotted
AREA_BORDER_STYLES = ("solid", "dashed", "dotted")
# conf: error response returned when the IDMEFv2 schema categories cannot be read
CATEGORIES_NOT_READABLE_ERROR = {"status": "error", "message": "IDMEFv2 schema not readable."}


def _in_range_integer(value, minimum, maximum):
    """The value when it is a whole number inside the range, None otherwise."""
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    return value if minimum <= value <= maximum else None


def _style_from_entry(entry):
    """Style of a stored or default entry; missing or invalid values fall back to "use the general setting" / solid."""
    fill_pattern, border_style = entry.get("fill_pattern"), entry.get("border_style")
    return {
        "transparency": _in_range_integer(entry.get("transparency"), MIN_AREA_TRANSPARENCY_PERCENT, MAX_AREA_TRANSPARENCY_PERCENT),
        "border": _in_range_integer(entry.get("border"), MIN_AREA_BORDER_WEIGHT, MAX_AREA_BORDER_WEIGHT),
        "fill_pattern": fill_pattern if fill_pattern in AREA_FILL_PATTERNS else "solid",
        "border_style": border_style if border_style in AREA_BORDER_STYLES else "solid",
    }


def _parse_coordinate_pair(pair_text):
    """'lat,lon' as [lat, lon]; None if malformed or outside WGS 84 range."""
    parts = pair_text.split(",")
    if len(parts) != 2:
        return None
    try:
        latitude, longitude = float(parts[0]), float(parts[1])
    except ValueError:
        return None
    if not (math.isfinite(latitude) and math.isfinite(longitude)):
        return None
    if abs(latitude) > 90 or abs(longitude) > 180:
        return None
    return [latitude, longitude]


def parse_polygon(polygon_text):
    """IDMEFv2 Target.Polygon: 'lat,lon' pairs separated by whitespace, at least 4, first equal to last."""
    pairs = [_parse_coordinate_pair(token) for token in str(polygon_text).split()]
    if len(pairs) < 4 or any(pair is None for pair in pairs) or pairs[0] != pairs[-1]:
        return None
    return pairs


def parse_circle(circle_text):
    """IDMEFv2 Target.Circle: 'lat,lon radius_km'; returns the centre and the radius in metres."""
    tokens = str(circle_text).split()
    if len(tokens) != 2:
        return None
    center = _parse_coordinate_pair(tokens[0])
    try:
        radius_km = float(tokens[1])
    except ValueError:
        return None
    if center is None or not math.isfinite(radius_km) or radius_km <= 0:
        return None
    return {"center": center, "radius_m": radius_km * 1000}


class AreasViewMixin(object):
    def _load_area_default_data(self):
        """Packaged default colours as a dict, None if the file is unreadable."""
        # conf: packaged defaults file: htdocs/assets/area_color_defaults.json
        defaults_path = pkg_resources.resource_filename(__name__, "htdocs/assets/area_color_defaults.json")
        try:
            with open(defaults_path, "r", encoding="utf-8") as defaults_file:
                default_data = json.load(defaults_file)
        except (OSError, ValueError):
            return None
        return default_data if isinstance(default_data, dict) else None

    def _read_custom_area_colors(self):
        user_dir = self._get_user_storage_dir()
        if user_dir is None:
            return []

        try:
            with open(os.path.join(user_dir, AREA_COLORS_FILE), "r", encoding="utf-8") as colors_file:
                custom_colors = json.load(colors_file)
        except (OSError, ValueError):
            return []
        return custom_colors if isinstance(custom_colors, list) else []

    def _get_merged_area_colors(self, default_colors, valid_categories):
        """Default and custom entries in one list; a custom one replaces the default of the same category.
        Entries of categories outside the vocabulary (for example saved before the move to alert categories) are ignored."""
        merged_colors = {}
        for origin, area_colors in (("default", default_colors), ("custom", self._read_custom_area_colors())):
            for area_color in area_colors:
                if not isinstance(area_color, dict) or not all(key in area_color for key in ("category", "color")):
                    continue
                if area_color["category"] not in valid_categories:
                    continue
                merged_colors[area_color["category"]] = dict(
                    {"category": area_color["category"], "color": area_color["color"], "origin": origin},
                    **_style_from_entry(area_color)
                )
        return list(merged_colors.values())

    def _write_custom_area_colors(self, custom_colors):
        user_dir = self._get_user_storage_dir(create=True)
        if user_dir is None:
            raise OSError("User not recognised")

        file_descriptor, temporary_path = tempfile.mkstemp(dir=user_dir, suffix=".tmp")
        with os.fdopen(file_descriptor, "w", encoding="utf-8") as temporary_file:
            json.dump(custom_colors, temporary_file, ensure_ascii=False)
        # conf: permissions of the saved colours file: 0o666 (world-writable)
        os.chmod(temporary_path, 0o666)
        os.replace(temporary_path, os.path.join(user_dir, AREA_COLORS_FILE))

    def _validate_area_color_rows(self, rows, valid_categories):
        """Rows as {category: style} (style: uppercase colour, transparency, border, fill pattern, border style), or an error message."""
        if not isinstance(rows, list):
            return None, "Invalid rows."

        style_by_category = {}
        for row in rows:
            if not isinstance(row, dict):
                return None, "Invalid rows."
            category, color = row.get("category"), row.get("color")
            if category not in valid_categories:
                return None, "Unknown category: %s" % category
            if category in style_by_category:
                return None, "Category repeated: %s" % category
            if not isinstance(color, str) or not AREA_COLOR_PATTERN.match(color):
                return None, "Invalid colour for %s: it must be like #RRGGBB." % category

            transparency, border = row.get("transparency"), row.get("border")
            if transparency is not None and _in_range_integer(transparency, MIN_AREA_TRANSPARENCY_PERCENT, MAX_AREA_TRANSPARENCY_PERCENT) is None:
                return None, "Invalid transparency for %s: it must be a whole number from %d to %d." % (
                    category, MIN_AREA_TRANSPARENCY_PERCENT, MAX_AREA_TRANSPARENCY_PERCENT)
            if border is not None and _in_range_integer(border, MIN_AREA_BORDER_WEIGHT, MAX_AREA_BORDER_WEIGHT) is None:
                return None, "Invalid border thickness for %s: it must be a whole number from %d to %d." % (
                    category, MIN_AREA_BORDER_WEIGHT, MAX_AREA_BORDER_WEIGHT)

            fill_pattern, border_style = row.get("fill_pattern", "solid"), row.get("border_style", "solid")
            if fill_pattern not in AREA_FILL_PATTERNS:
                return None, "Invalid fill pattern for %s." % category
            if border_style not in AREA_BORDER_STYLES:
                return None, "Invalid border style for %s." % category

            style_by_category[category] = {
                "color": color.upper(), "transparency": transparency, "border": border,
                "fill_pattern": fill_pattern, "border_style": border_style,
            }
        return style_by_category, None

    def _build_custom_area_colors(self, style_by_category, default_colors):
        """Only the differences from the defaults: changed rows, new categories and hidden defaults."""
        default_style_by_category = {
            entry["category"]: dict({"color": str(entry["color"]).upper()}, **_style_from_entry(entry))
            for entry in default_colors
        }
        custom_colors = [
            dict({"category": category}, **style)
            for category, style in style_by_category.items() if default_style_by_category.get(category) != style
        ]
        custom_colors += [
            {"category": category, "color": ""} for category in default_style_by_category if category not in style_by_category
        ]
        return custom_colors

    @view.route("/macro_map/save_area_colors", methods=["POST"])
    def save_area_colors(self):
        if self._get_user_storage_dir() is None:
            return dict(UNRECOGNISED_USER_ERROR)

        default_data = self._load_area_default_data()
        if default_data is None:
            return {"status": "error", "message": "Area colours file not readable."}

        try:
            rows = json.loads(env.request.parameters.get("rows") or "")
        except ValueError:
            return {"status": "error", "message": "Invalid rows."}

        # conf: valid area categories come from the schema 'alert' vocabulary
        categories = get_category_vocabulary("alert")
        if not categories:
            return dict(CATEGORIES_NOT_READABLE_ERROR)

        style_by_category, error_message = self._validate_area_color_rows(rows, set(categories))
        if error_message:
            return {"status": "error", "message": error_message}

        custom_colors = self._build_custom_area_colors(style_by_category, default_data.get("default_colors", []))
        try:
            self._write_custom_area_colors(custom_colors)
        except OSError as write_error:
            return {"status": "error", "message": "FileSystem Error: %s" % write_error}
        return {"status": "success"}

    @view.route("/macro_map/get_area_colors", methods=["GET"])
    def get_area_colors(self):
        default_data = self._load_area_default_data()
        if default_data is None:
            return {"status": "error", "message": "Area colours file not readable."}

        categories = get_category_vocabulary("alert")
        if not categories:
            return dict(CATEGORIES_NOT_READABLE_ERROR)

        default_colors = [
            dict({"category": entry["category"], "color": entry["color"]}, **_style_from_entry(entry))
            for entry in default_data.get("default_colors", []) if entry.get("category") in categories
        ]
        return {
            "status": "success",
            "categories": categories,
            "unassigned_color": default_data.get("unassigned_color"),
            "colors": self._get_merged_area_colors(default_colors, set(categories)),
            "defaults": default_colors,
        }
