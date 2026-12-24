# File: macro_map/views_alerts.py
#
# Purpose: alert data for the map. AlertsViewMixin (part of macroMapView) reads from the IDMEFv2 data provider the
# alerts of the entities, the independent targets and the alert areas for a date range, applies the filter chosen
# in the Prewikka bar (_get_active_filter_criteria), and handles the navigation to the alerts table and to the
# Micro Map. Routes used by htdocs/js/macro_map_api.js.
#
# Comments in this file: "conf:" marks a value that is changed only in the code.
#
# Functions and routes, grouped by area (inside a group, in the order of the file):
#
#   --- Value helpers ---
#   _as_text_list                                 - Flatten a scalar or nested list into a list of non-empty strings.
#   _as_value_list                                - Parse a list-valued field (text of a Python list) with literal_eval and return its non-empty strings.
#   AlertsViewMixin.get_all_alerts_bulk._to_text  - Convert a value to stripped text, taking the first item of lists.
#
#   --- Filters ---
#   AlertsViewMixin._get_active_filter_criteria   - Return the criteria of the Prewikka filter selected for the Macro Map listing, None if none.
#
#   --- Alert queries ---
#   AlertsViewMixin.get_all_alerts_bulk           - POST /macro_map/get_macro_alerts_bulk: alerts per requested entity in a date range, grouped by entity name.
#   AlertsViewMixin.get_independent_targets_bulk  - POST /macro_map/get_independent_targets_bulk: deduplicated alert rows for each target category with a bound icon.
#   AlertsViewMixin.get_alert_areas_bulk          - POST /macro_map/get_alert_areas_bulk: alerts with polygon or circle targets as shape dicts.
#
#   --- Navigation ---
#   AlertsViewMixin.navigate_to_table             - POST /macro_map/navigate_to_table: redirect to the alerts listing filtered by entity name and priority.
#   AlertsViewMixin.navigate_to_micro_map         - POST /macro_map/navigate_to_micro_map: store the navigation context for the user, return status ok and svg_name.
#
#   --- Time ---
#   AlertsViewMixin.get_time                      - GET /macro_map/get_macro_time: return the start and end of the Prewikka time menu.


import ast
import json

from prewikka import hookmanager, view, response
from prewikka.dataprovider import Criterion

from .views_areas import parse_circle, parse_polygon


def _as_text_list(value):
    """Flatten a dataprovider value (scalar or nested list) into a list of non-empty strings."""
    if value is None:
        return []
    if isinstance(value, (list, tuple, set)):
        return [text for item in value for text in _as_text_list(item)]
    if isinstance(value, bytes):
        value = value.decode("utf-8", errors="ignore")
    text = str(value).strip()
    return [text] if text else []


def _as_value_list(value):
    """Values of a list field: the dataprovider hands them over as the text of a Python list."""
    if isinstance(value, str):
        try:
            value = ast.literal_eval(value)
        except (ValueError, SyntaxError, MemoryError, RecursionError):
            pass
    return _as_text_list(value)


class AlertsViewMixin(object):
    def _get_active_filter_criteria(self):
        """Criteria (alerts) of the filter chosen in the Prewikka bar for the Macro Map page, None when there is none."""
        listing_endpoint = env.request.view.view_endpoint.rsplit(".", 1)[0] + ".listing"
        filter_name = env.request.user.get_property("filter", view=listing_endpoint)
        if not filter_name:
            return None

        return next(iter(filter(None, hookmanager.trigger("HOOK_FILTER_GET_CRITERIA", filter_name, "idmefv2"))), None)

    @view.route("/macro_map/get_macro_alerts_bulk", methods=["POST"])
    def get_all_alerts_bulk(self):
        def _to_text(v):
            if v is None:
                return ""
            if isinstance(v, (list, tuple)):
                if not v:
                    return ""
                return _to_text(v[0])
            return str(v).strip()

        payload = {}
        raw_body = getattr(env.request, "body", None)

        if raw_body:
            try:
                if isinstance(raw_body, bytes):
                    raw_body = raw_body.decode("utf-8", errors="ignore")
                parsed = json.loads(raw_body)
                if isinstance(parsed, dict):
                    payload = parsed
            except Exception:
                payload = {}

        params = env.request.parameters or {}

        entity_names = payload.get("entities")
        if entity_names is None:
            entity_names = params.get("entities", params.get("entities[]", []))

        if isinstance(entity_names, str):
            s = entity_names.strip()
            if not s:
                entity_names = []
            else:
                try:
                    parsed_entities = json.loads(s)
                    entity_names = parsed_entities if isinstance(parsed_entities, list) else [parsed_entities]
                except Exception:
                    entity_names = [x.strip() for x in s.split(",") if x.strip()]

        if not isinstance(entity_names, list):
            entity_names = [entity_names] if entity_names is not None else []

        entity_names = [
            _to_text(x)
            for x in entity_names
            if _to_text(x)
        ]

        start_date = payload.get("start_date") or params.get("start_date")
        end_date = payload.get("end_date") or params.get("end_date")

        if not entity_names:
            return {"status": "success", "data": {}}

        requested = set(entity_names)

        # conf: IDMEFv2 fields queried for entity alerts (entityname, priority, analyzer hostname, target ip, description, start_time, source/target id, category, geolocation)
        query_fields = [
            "idmefv2.entityname",
            "idmefv2.priority",
            "idmefv2.analyzer.hostname",
            "idmefv2.target.ip",
            "idmefv2.description",
            "idmefv2.start_time",
            "idmefv2.source.id",
            "idmefv2.source.category",
            "idmefv2.source.geolocation",
            "idmefv2.target.id",
            "idmefv2.target.category",
            "idmefv2.target.geolocation",
        ]

        criteria = Criterion()
        # Disabled pending discussion: may exclude non-obsolete drone/target position history if those alerts chain via PredID.
        # criteria += Criterion('idmefv2.status', '!=', 'Obsolete')
        # conf: time field used for the date range: idmefv2.create_time
        criteria += Criterion('idmefv2.create_time', '>=', start_date)
        criteria += Criterion('idmefv2.create_time', '<=', end_date)
        filter_criteria = self._get_active_filter_criteria()
        if filter_criteria:
            criteria += filter_criteria

        ret = []
        try:
            criteria_with_entities = criteria + Criterion('idmefv2.entityname', 'IN', entity_names)
            ret = env.dataprovider.query(query_fields, criteria_with_entities)
        except Exception:
            ret = env.dataprovider.query(query_fields, criteria)

        grouped_data = {}
        for row in ret:
            ename = _to_text(row[0] if len(row) > 0 else None)
            if not ename or ename not in requested:
                continue

            if ename not in grouped_data:
                grouped_data[ename] = []

            alert_data = [
                row[2] if len(row) > 2 else None,
                row[1] if len(row) > 1 else None,
                row[3] if len(row) > 3 else None,
                row[4] if len(row) > 4 else None,
                row[5] if len(row) > 5 else None,
                row[6] if len(row) > 6 else None,
                row[7] if len(row) > 7 else None,
                row[8] if len(row) > 8 else None,
                row[9] if len(row) > 9 else None,
                row[10] if len(row) > 10 else None,
                row[11] if len(row) > 11 else None,
            ]
            grouped_data[ename].append(alert_data)

        return {"status": "success", "data": grouped_data}


    @view.route("/macro_map/get_independent_targets_bulk", methods=["POST"])
    def get_independent_targets_bulk(self):
        payload = {}
        raw_body = getattr(env.request, "body", None)

        if raw_body:
            try:
                if isinstance(raw_body, bytes):
                    raw_body = raw_body.decode("utf-8", errors="ignore")
                parsed = json.loads(raw_body)
                if isinstance(parsed, dict):
                    payload = parsed
            except Exception:
                payload = {}

        params = env.request.parameters or {}
        start_date = payload.get("start_date") or params.get("start_date")
        end_date = payload.get("end_date") or params.get("end_date")

        # Same field order as get_all_alerts_bulk's alert_data, so extractLatestTargetsFromAlerts
        # can be reused unchanged on the frontend. Not scoped to any loaded map entity.
        # conf: IDMEFv2 fields queried for independent targets (same list as the entity alerts query)
        query_fields = [
            "idmefv2.entityname",
            "idmefv2.priority",
            "idmefv2.analyzer.hostname",
            "idmefv2.target.ip",
            "idmefv2.description",
            "idmefv2.start_time",
            "idmefv2.source.id",
            "idmefv2.source.category",
            "idmefv2.source.geolocation",
            "idmefv2.target.id",
            "idmefv2.target.category",
            "idmefv2.target.geolocation",
        ]

        # One query per target category that has an icon associated; rows are merged without duplicates.
        filter_criteria = self._get_active_filter_criteria()
        ret = []
        seen_rows = set()
        for category_value in self._get_bound_values("target"):
            criteria = Criterion()
            criteria += Criterion('idmefv2.target.category', '=', category_value)
            criteria += Criterion('idmefv2.create_time', '>=', start_date)
            criteria += Criterion('idmefv2.create_time', '<=', end_date)
            if filter_criteria:
                criteria += filter_criteria

            for row in env.dataprovider.query(query_fields, criteria):
                row_key = tuple(str(field) for field in row)
                if row_key not in seen_rows:
                    seen_rows.add(row_key)
                    ret.append(row)

        data = []
        for row in ret:
            alert_data = [
                row[2] if len(row) > 2 else None,
                row[1] if len(row) > 1 else None,
                row[3] if len(row) > 3 else None,
                row[4] if len(row) > 4 else None,
                row[5] if len(row) > 5 else None,
                row[6] if len(row) > 6 else None,
                row[7] if len(row) > 7 else None,
                row[8] if len(row) > 8 else None,
                row[9] if len(row) > 9 else None,
                row[10] if len(row) > 10 else None,
                row[11] if len(row) > 11 else None,
            ]
            data.append(alert_data)

        return {"status": "success", "data": data}


    @view.route("/macro_map/get_alert_areas_bulk", methods=["POST"])
    def get_alert_areas_bulk(self):
        params = env.request.parameters or {}
        start_date = params.get("start_date")
        end_date = params.get("end_date")
        if not start_date or not end_date:
            return {"status": "error", "message": "Missing start_date or end_date"}

        # conf: IDMEFv2 fields queried for alert areas (id, description, category, target polygon and circle, priority)
        query_fields = [
            "idmefv2.id",
            "idmefv2.description",
            "idmefv2.category",
            "idmefv2.target.polygon",
            "idmefv2.target.circle",
            "idmefv2.priority",
        ]

        # Not tied to map entities: only the alerts with a polygon or a circle inside the shared interval.
        criteria = Criterion()
        criteria += Criterion('idmefv2.create_time', '>=', start_date)
        criteria += Criterion('idmefv2.create_time', '<=', end_date)
        criteria += Criterion('idmefv2.target.polygon', '!=', None) | Criterion('idmefv2.target.circle', '!=', None)
        filter_criteria = self._get_active_filter_criteria()
        if filter_criteria:
            criteria += filter_criteria

        areas = []
        for row in env.dataprovider.query(query_fields, criteria):
            descriptions = _as_text_list(row[1])
            alert_info = {
                "alert_id": (_as_text_list(row[0]) or [""])[0],
                "description": descriptions[0] if descriptions else "",
                "categories": _as_value_list(row[2]),
                "priority": (_as_text_list(row[5]) or [""])[0],
            }

            polygons = [points for points in map(parse_polygon, _as_value_list(row[3])) if points]
            if polygons:
                areas.extend(dict(alert_info, shape="polygon", points=points) for points in polygons)
                continue

            for circle in filter(None, map(parse_circle, _as_value_list(row[4]))):
                areas.append(dict(alert_info, shape="circle", center=circle["center"], radius_m=circle["radius_m"]))

        return {"status": "success", "data": areas}

    @view.route("/macro_map/navigate_to_table", methods=["POST"])
    def navigate_to_table(self):
        entity_name = env.request.parameters.get("entity_name")
        alert_type = env.request.parameters.get("alert_type")
        criteria = Criterion()
        link = None
        if entity_name is not None:  
            criteria += Criterion('idmefv2.entityname', '=', entity_name)
            if alert_type is not None:
                criteria += Criterion('idmefv2.priority', '=', alert_type)
            linkview = env.viewmanager.get(datatype="idmefv2", keywords=["listing"])
            if linkview:
                link = linkview[-1].make_url(criteria=criteria, **env.request.menu.get_parameters())
            return response.PrewikkaRedirectResponse(link)

        return {"status": "no_match", "data": []}


    @view.route("/macro_map/navigate_to_micro_map", methods=["POST"])
    def navigate_to_micro_map(self):
        asset_ref = (env.request.parameters.get("asset_ref") or "").strip()
        # conf: default ref_type 'entity_name' and default source 'macro_map' for micro map navigation
        ref_type = (env.request.parameters.get("ref_type") or "entity_name").strip()
        source = (env.request.parameters.get("source") or "macro_map").strip()
        svg_name = (env.request.parameters.get("svg_name") or "").strip()

        context = {
            "asset_ref": asset_ref,
            "ref_type": ref_type,
            "source": source,
        }
        if svg_name:
            context["svg_name"] = svg_name

        self._set_navigation_context_for_current_user(context)

        return {"status": "ok", "svg_name": svg_name}


    @view.route("/macro_map/get_macro_time", methods=["GET"])
    def get_time(self):
        return {
            "start_date": env.request.menu.start, 
            "end_date": env.request.menu.end
        }
