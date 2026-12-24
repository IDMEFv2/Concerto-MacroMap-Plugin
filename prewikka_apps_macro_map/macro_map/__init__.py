# File: macro_map/__init__.py
#
# Purpose: registers the Macro Map plugin in Prewikka. The Macro_Map class below is the plugin entry point
# (setup.py, entry point "prewikka.views") and exposes the view macroMapView from macro_map.py. The commented
# plugin_database_* lines are kept for a future database version (see sql/install.py).
#
# Classes:
#   Macro_Map  - Prewikka plugin descriptor: name, author, version (from prewikka.version), description and views.

from prewikka import pluginmanager, version

from .macro_map import macroMapView

class Macro_Map(pluginmanager.PluginPreload): 
    plugin_name = "Macro_Map"
    plugin_author = version.__author__
    plugin_license = version.__license__
    plugin_version = version.__version__
    plugin_copyright = version.__copyright__
    plugin_description = N_("Map page")
    # plugin_database_branch = version.__branch__
    # plugin_database_version = "0"
    plugin_classes = [macroMapView]