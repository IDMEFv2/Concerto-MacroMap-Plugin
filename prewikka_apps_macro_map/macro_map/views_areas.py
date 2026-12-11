import json
import math
import os
import re
import tempfile

import pkg_resources

from prewikka import view

from .views_state import UNRECOGNISED_USER_ERROR

AREA_COLORS_FILE = "area_colors.json"
AREA_COLOR_PATTERN = re.compile(r"^#[0-9A-Fa-f]{6}$")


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

    def _get_merged_area_colors(self, default_colors):
        """Default and custom colours in one list; a custom one replaces the default of the same category."""
        merged_colors = {}
        for origin, area_colors in (("default", default_colors), ("custom", self._read_custom_area_colors())):
            for area_color in area_colors:
                if not isinstance(area_color, dict) or not all(key in area_color for key in ("category", "color")):
                    continue
                merged_colors[area_color["category"]] = {
                    "category": area_color["category"], "color": area_color["color"], "origin": origin,
                }
        return list(merged_colors.values())

    def _write_custom_area_colors(self, custom_colors):
        user_dir = self._get_user_storage_dir(create=True)
        if user_dir is None:
            raise OSError("User not recognised")

        file_descriptor, temporary_path = tempfile.mkstemp(dir=user_dir, suffix=".tmp")
        with os.fdopen(file_descriptor, "w", encoding="utf-8") as temporary_file:
            json.dump(custom_colors, temporary_file, ensure_ascii=False)
        os.chmod(temporary_path, 0o666)
        os.replace(temporary_path, os.path.join(user_dir, AREA_COLORS_FILE))

    def _validate_area_color_rows(self, rows, valid_categories):
        """Rows as {category: colour} with uppercase colours, or an error message."""
        if not isinstance(rows, list):
            return None, "Invalid rows."

        colour_by_category = {}
        for row in rows:
            if not isinstance(row, dict):
                return None, "Invalid rows."
            category, color = row.get("category"), row.get("color")
            if category not in valid_categories:
                return None, "Unknown category: %s" % category
            if category in colour_by_category:
                return None, "Category repeated: %s" % category
            if not isinstance(color, str) or not AREA_COLOR_PATTERN.match(color):
                return None, "Invalid colour for %s: it must be like #RRGGBB." % category
            colour_by_category[category] = color.upper()
        return colour_by_category, None

    def _build_custom_area_colors(self, colour_by_category, default_colors):
        """Only the differences from the defaults: changed colours, new categories and hidden defaults."""
        default_by_category = {entry["category"]: str(entry["color"]).upper() for entry in default_colors}
        custom_colors = [
            {"category": category, "color": color}
            for category, color in colour_by_category.items() if default_by_category.get(category) != color
        ]
        custom_colors += [
            {"category": category, "color": ""} for category in default_by_category if category not in colour_by_category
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

        vocabularies, _ = self._load_binding_data()
        colour_by_category, error_message = self._validate_area_color_rows(rows, set(vocabularies.get("source", [])))
        if error_message:
            return {"status": "error", "message": error_message}

        custom_colors = self._build_custom_area_colors(colour_by_category, default_data.get("default_colors", []))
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

        vocabularies, _ = self._load_binding_data()
        return {
            "status": "success",
            "categories": vocabularies.get("source", []),
            "unassigned_color": default_data.get("unassigned_color"),
            "colors": self._get_merged_area_colors(default_data.get("default_colors", [])),
            "defaults": default_data.get("default_colors", []),
        }
