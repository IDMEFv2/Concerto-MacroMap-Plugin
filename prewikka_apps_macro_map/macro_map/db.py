# File: macro_map/db.py
#
# Purpose: reads and checks the CSV of the entities (use cases). MacroMapDatabase.parse_assets_csv validates every
# row (required and optional columns, GeoLocation, positions, zoom, links) and returns the list of entities for the
# map or the error message. Nothing is stored in a database here.
#
# Comments in this file: "conf:" marks a value that is changed only in the code.
#
# Functions and routes, grouped by area (inside a group, in the order of the file):
#
#   --- Public API ---
#   MacroMapDatabase.save_assets_on_db           - Validate the CSV and return the normalized assets; nothing is persisted yet (despite the name).
#   MacroMapDatabase.validate_assets             - Parse and validate the CSV, return normalized assets and ignored columns or raise a user error.
#
#   --- CSV parsing ---
#   MacroMapDatabase._parse_csv                  - Parse ';'-separated CSV text into a stripped header and non-empty row dicts.
#   MacroMapDatabase._normalize_row              - Convert a validated CSV row into the asset dict used by the map, applying defaults.
#
#   --- Row validation ---
#   MacroMapDatabase._validate_row               - Return the list of error messages of one row, checking every column.
#   MacroMapDatabase._get_optional_value         - Return a row value or its default from OPTIONAL_DEFAULTS when missing or blank.
#   MacroMapDatabase._validate_free_text         - Return an error if the value is empty.
#   MacroMapDatabase._validate_coordinates       - Check GeoLocation format and latitude/longitude ranges.
#   MacroMapDatabase._validate_int_range         - Return an error if the value is not an integer within min and max.
#   MacroMapDatabase._validate_directions        - Return an error if the value is not in the allowed directions.
#   MacroMapDatabase._validate_positive_int      - Return an error if the value is not an integer >= 1.
#   MacroMapDatabase._validate_non_negative_int  - Return an error if the value is not an integer >= 0.
#
#   --- Value parsing ---
#   MacroMapDatabase._parse_geolocation          - Parse 'lat, lon[, alt]' into floats, or (None, None, None) if invalid.
#   MacroMapDatabase._as_int                     - Convert a value to int (accepts integer-valued floats), None if not possible.


import csv
import io
import math
import re

from typing import Dict, List, Any, Optional
from prewikka import database, error


# conf: allowed directions for AlertPos: Up, Down, Left, Right
DIRECTIONS_ALLOWED = {"Up", "Down", "Left", "Right"}
# conf: allowed NamePos values: the directions plus Center
NAME_POSITIONS_ALLOWED = DIRECTIONS_ALLOWED | {"Center"}


class MacroMapDatabase(database.DatabaseHelper):
    # conf: required CSV columns: Number, EntityName, Location, Nationality, GeoLocation
    REQUIRED_COLUMNS = ["Number", "EntityName", "Location", "Nationality", "GeoLocation"]

    # Name is the displayed name; when empty the EntityName is shown.
    # conf: optional CSV columns with defaults (Name, Icon=Airport, IconSize=32, NamePos=Up, NameZoom=7, AlertPos=Right, AlertZoom=7, LinksTo)
    OPTIONAL_DEFAULTS = {
        "Name": "",
        "Icon": "Airport",
        "IconSize": "32",
        "NamePos": "Up",
        "NameZoom": "7",
        "AlertPos": "Right",
        "AlertZoom": "7",
        "LinksTo": "",
    }

    KNOWN_COLUMNS = frozenset(REQUIRED_COLUMNS) | frozenset(OPTIONAL_DEFAULTS)

    GEOLOCATION_FORMAT_ERROR = ("- GeoLocation: must be \"latitude, longitude\" or "
                                "\"latitude, longitude, altitude\" (decimal degrees with a dot, altitude optional)")
    GEOLOCATION_EXAMPLE = 'Example of a valid GeoLocation: "44.820797, -0.709970" or "44.820797, -0.709970, 120"'
    # IDMEFv2 geolocType: "latitude, longitude[, altitude]", the space after the comma is optional.
    # conf: regex of a valid GeoLocation: latitude, longitude[, altitude]
    GEOLOCATION_PATTERN = re.compile(
        r"^[-+]?\d+(?:\.\d*)?\s*,\s*[-+]?\d+(?:\.\d*)?(?:\s*,\s*[-+]?\d+(?:\.\d*)?)?$"
    )

    def save_assets_on_db(self, user_id: str, csv_content: str):
        validation = self.validate_assets(csv_content)

        # future development: persist assets to DB
        # self._persist_assets(user_id, validation["rows"])

        return {
            "status": "success",
            "message": "CSV validated (not saved yet)",
            "assets": validation.get("assets", []),
            "ignored_columns": validation.get("ignored_columns", [])
        }

    def validate_assets(self, csv_content: str):
        header, rows = self._parse_csv(csv_content)

        missing_cols = [c for c in self.REQUIRED_COLUMNS if c not in (header or [])]
        if missing_cols:
            raise error.PrewikkaUserError(
                _("Operation refused"),
                message=_("The CSV was rejected for the following reasons:") +
                        "\n" + _("Missing required columns: ") + ", ".join(missing_cols)
            )

        # Unknown columns are not an error, but the user is told they were ignored.
        ignored_columns = [c for c in header if c and c not in self.KNOWN_COLUMNS]

        message = ""
        normalized_assets = []
        first_row_by_number = {}

        for idx, row in enumerate(rows, start=2):
            row_errors = self._validate_row(row)

            number = self._as_int(row.get("Number"))
            if number is not None and number >= 1:
                if number in first_row_by_number:
                    row_errors.append(f"- Number: {number} is already used in row {first_row_by_number[number]}")
                else:
                    first_row_by_number[number] = idx

            if row_errors:
                message += f"\nRow {idx}:"
                for e in row_errors:
                    message += f"\n{e}"
                continue

            normalized_assets.append(self._normalize_row(row))

        if message:
            # The example is shown once at the end, not repeated for every row
            if self.GEOLOCATION_FORMAT_ERROR in message:
                message += "\n\n" + self.GEOLOCATION_EXAMPLE
            raise error.PrewikkaUserError(
                _("Operation refused"),
                message=_("The CSV was rejected for the following reasons:") + message
            )

        return {
            "status": "success",
            "header": header,
            "rows_count": len(rows),
            "assets": normalized_assets,
            "ignored_columns": ignored_columns
        }

    def _parse_csv(self, csv_content: str):
        if csv_content is None:
            raise error.PrewikkaUserError(_("Operation refused"), message=_("No CSV content provided"))

        text = csv_content.lstrip("\ufeff").strip()
        if not text:
            raise error.PrewikkaUserError(_("Operation refused"), message=_("CSV is empty"))

        buf = io.StringIO(text)
        # conf: CSV delimiter: ';'
        reader = csv.DictReader(buf, delimiter=';')

        header = reader.fieldnames or []
        header = [h.strip() for h in header if h is not None]

        rows: List[Dict[str, Any]] = []
        for _, row in enumerate(reader, start=2):
            normalized = {}
            for k, v in (row or {}).items():
                if k is None:
                    continue
                key = k.strip()
                val = v.strip() if isinstance(v, str) else v
                normalized[key] = val

            if any((v not in (None, "", " ") for v in normalized.values())):
                rows.append(normalized)

        return header, rows

    def _normalize_row(self, row: Dict[str, Any]) -> Dict[str, Any]:
        entity_name = (row.get("EntityName") or "").strip()
        display_name = str(self._get_optional_value(row, "Name")).strip() or entity_name
        latitude, longitude, altitude = self._parse_geolocation(row.get("GeoLocation"))
        icon_value = self._get_optional_value(row, "Icon")
        icon_size_value = self._get_optional_value(row, "IconSize")
        name_position_value = self._get_optional_value(row, "NamePos")
        name_visible_zoom_value = self._get_optional_value(row, "NameZoom")
        alert_position_value = self._get_optional_value(row, "AlertPos")
        alert_visible_zoom_value = self._get_optional_value(row, "AlertZoom")
        links_to_value = self._get_optional_value(row, "LinksTo")

        return {
            "number": self._as_int(row.get("Number")),
            "name": display_name,
            "location": (row.get("Location") or "").strip(),
            "lat": latitude,
            "lng": longitude,
            "altitude": altitude,
            "iconType": str(icon_value).strip(),  # no validation yet
            "marker_size": self._as_int(icon_size_value) or 0,
            "name_position": str(name_position_value).strip(),
            "name_visible": self._as_int(name_visible_zoom_value) or 0,
            "display_position": str(alert_position_value).strip(),
            "display_visible": self._as_int(alert_visible_zoom_value) or 0,
            "entity_name": entity_name,
            "links_to": str(links_to_value).strip(),
            "nationality": (row.get("Nationality") or "").strip(),
        }

    def _validate_row(self, row: Dict[str, Any]) -> List[str]:
        errors: List[str] = []

        errors.extend(self._validate_positive_int("Number", row.get("Number")))
        errors.extend(self._validate_free_text("EntityName", row.get("EntityName")))
        errors.extend(self._validate_free_text("Location", row.get("Location")))

        errors.extend(self._validate_coordinates(row))

        errors.extend(self._validate_directions("NamePos", self._get_optional_value(row, "NamePos"), NAME_POSITIONS_ALLOWED))
        errors.extend(self._validate_directions("AlertPos", self._get_optional_value(row, "AlertPos")))

        errors.extend(self._validate_non_negative_int("IconSize", self._get_optional_value(row, "IconSize")))

        # conf: allowed zoom range for NameZoom and AlertZoom: 3..12
        errors.extend(self._validate_int_range("NameZoom", self._get_optional_value(row, "NameZoom"), 3, 12))
        errors.extend(self._validate_int_range("AlertZoom", self._get_optional_value(row, "AlertZoom"), 3, 12))

        return errors

    def _get_optional_value(self, row: Dict[str, Any], field: str) -> Any:
        value = row.get(field)
        if value is None:
            return self.OPTIONAL_DEFAULTS[field]

        if isinstance(value, str) and value.strip() == "":
            return self.OPTIONAL_DEFAULTS[field]

        return value

    def _validate_free_text(self, field: str, value: Any) -> List[str]:
        s = "" if value is None else str(value).strip()
        if s == "":
            return [f"- {field}: must be a non-empty string"]
        return []

    def _parse_geolocation(self, value: Any):
        """Return (latitude, longitude, altitude) or (None, None, None) when the value is not valid."""
        text = "" if value is None else str(value).strip()
        # A space between the sign and the number is tolerated; float() would reject it
        text = re.sub(r"([-+])\s+", r"\1", text)
        if not self.GEOLOCATION_PATTERN.match(text):
            return None, None, None

        parts = [float(part) for part in text.split(",")]
        if not all(math.isfinite(part) for part in parts):
            return None, None, None

        altitude = parts[2] if len(parts) == 3 else None
        return parts[0], parts[1], altitude

    def _validate_coordinates(self, row: Dict[str, Any]) -> List[str]:
        latitude, longitude, _altitude = self._parse_geolocation(row.get("GeoLocation"))

        if latitude is None:
            return [self.GEOLOCATION_FORMAT_ERROR]

        errors: List[str] = []
        if not (-90.0 <= latitude <= 90.0):
            errors.append("- GeoLocation: latitude out of range (-90..90)")
        if not (-180.0 <= longitude <= 180.0):
            errors.append("- GeoLocation: longitude out of range (-180..180)")
        return errors

    def _validate_int_range(self, field: str, value: Any, min_v: int, max_v: int) -> List[str]:
        n = self._as_int(value)
        if n is None:
            return [f"- {field}: must be an integer"]
        if n < min_v or n > max_v:
            return [f"- {field}: out of range ({min_v}..{max_v})"]
        return []

    def _validate_directions(self, field: str, value: Any, allowed_values=DIRECTIONS_ALLOWED) -> List[str]:
        s = "" if value is None else str(value).strip()
        if s not in allowed_values:
            allowed = ", ".join(sorted(allowed_values))
            return [f"- {field}: must be one of [{allowed}]"]
        return []

    def _validate_positive_int(self, field: str, value: Any) -> List[str]:
        n = self._as_int(value)
        if n is None:
            return [f"- {field}: must be an integer"]
        if n < 1:
            return [f"- {field}: must be 1 or greater"]
        return []

    def _validate_non_negative_int(self, field: str, value: Any) -> List[str]:
        n = self._as_int(value)
        if n is None:
            return [f"- {field}: must be an integer"]
        if n < 0:
            return [f"- {field}: must be non-negative"]
        return []

    def _as_int(self, value: Any) -> Optional[int]:
        if value is None:
            return None
        if isinstance(value, bool):
            return None
        if isinstance(value, int):
            return value
        s = str(value).strip()
        if s == "":
            return None
        try:
            if "." in s:
                f = float(s)
                if not f.is_integer():
                    return None
                return int(f)
            return int(s)
        except ValueError:
            return None

