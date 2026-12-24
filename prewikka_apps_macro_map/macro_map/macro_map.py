# File: macro_map/macro_map.py
#
# Purpose: entry point of the Macro Map view. macroMapView combines the mixins (alerts, presets, state, icons, areas),
# serves the page template, the static files and the main route /macro_map.
#
# Comments in this file: "conf:" marks a value that is changed only in the code.
#
# Functions and routes, grouped by area (inside a group, in the order of the file):
#
#   --- Plugin view ---
#   Macro_Map.__init__     - Stores id, name, category, description and criteria of a macro map entry.
#   macroMapView.__init__  - Initialises the base View and creates the MacroMapDatabase.
#   macroMapView.listing   - GET/POST /macro_map: renders templates/macro_map.mak inside the main menu; requires IDMEF_VIEW permission.


import pkg_resources

from prewikka import template, view, mainmenu

from .db import MacroMapDatabase
from .views_presets import PresetsViewMixin
from .views_alerts import AlertsViewMixin
from .views_state import StateViewMixin
from .views_icons import IconsViewMixin
from .views_areas import AreasViewMixin


class Macro_Map(object):
    def __init__(self, id_, name, category, description, criteria):
        self.id_ = id_
        self.name = name
        self.category = category
        self.description = description
        self.criteria = criteria



class macroMapView(AlertsViewMixin, PresetsViewMixin, StateViewMixin, IconsViewMixin, AreasViewMixin, view.View):
    # conf: static assets are served under 'macro_map' from the plugin htdocs folder
    plugin_htdocs = (("macro_map", pkg_resources.resource_filename(__name__, 'htdocs')),)


    def __init__(self):
        view.View.__init__(self)
        self._db = MacroMapDatabase()


    # conf: route /macro_map, methods GET and POST, permission IDMEF_VIEW, menu Alerts > Macro Map
    @view.route("/macro_map", methods=["GET", "POST"], permissions=[N_("IDMEF_VIEW")], menu=(N_("Alerts"), N_("Macro Map")))
    def listing(self):
        # conf: template: templates/macro_map.mak
        return view.ViewResponse(template.PrewikkaTemplate(__name__, "templates/macro_map.mak").render(), menu=mainmenu.HTMLMainMenu())

