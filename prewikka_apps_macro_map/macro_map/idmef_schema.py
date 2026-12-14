import json
import os

import pkg_resources

from prewikka import log

logger = log.get_logger(__name__)

SCHEMA_RESOURCE = "htdocs/assets/schema_v09.json"

# Category lists of the IDMEFv2 schema, by the name the plugin uses for them.
CATEGORY_ENUMS = {
    "source": "sourceCategoryEnum",
    "target": "targetCategoryEnum",
    "alert": "categoryEnum",
}

# Parsed definitions, valid while the file's modification time and size stay the same.
_schema_cache = {"signature": None, "definitions": {}}


def _read_schema_definitions():
    schema_path = pkg_resources.resource_filename(__name__, SCHEMA_RESOURCE)
    try:
        file_stat = os.stat(schema_path)
        signature = (file_stat.st_mtime_ns, file_stat.st_size)
        if _schema_cache["signature"] == signature:
            return _schema_cache["definitions"]

        with open(schema_path, "r", encoding="utf-8") as schema_file:
            definitions = json.load(schema_file)["definitions"]
        if not isinstance(definitions, dict):
            raise TypeError("definitions is not an object")
    except (OSError, ValueError, KeyError, TypeError) as exc:
        logger.error("IDMEFv2 schema %s is not readable: %s", SCHEMA_RESOURCE, exc)
        return {}

    _schema_cache.update(signature=signature, definitions=definitions)
    return definitions


def get_category_vocabulary(kind):
    """Values of the schema list for kind ("source", "target" or "alert"), in schema order; empty if unreadable."""
    enum_values = _read_schema_definitions().get(CATEGORY_ENUMS[kind], {}).get("enum", [])
    return [value for value in enum_values if isinstance(value, str)]
