# File: setup.py
#
# Purpose: packaging of the Macro Map plugin (prewikka-apps-macro_map). It declares the entry points for the
# Prewikka view (Macro_Map) and for the database update scripts (macro_map.sql, currently without scripts), and
# the data files shipped with the package (templates, CSS, JS, sample CSV presets, flags and default icons).
# conf: the plugin version is set here (version=) and is shown in the page by templates/macro_map.mak.
#
# Functions: none (only the setup() call).

from setuptools import setup, find_packages

setup(name="prewikka-apps-macro_map",
      version="3.3.0",
      author="Marco Compagno",
      author_email="marco_compagno@elmisoftware.com",
      url="https://www.prelude-siem.org",
      packages=find_packages(),
      install_requires=["prewikka >= 5.0.0"],
      entry_points={
          "prewikka.views": [
              "Macro_Map = macro_map:Macro_Map",
          ],
          'prewikka.updatedb': [
            'macro_map = macro_map.sql'
        ]
      },
      package_data={
          "macro_map": [
              "*.py",
              "templates/*.mak",
              "sql/*.py",
              "htdocs/css/*.css",
              "htdocs/js/*.js",
              "htdocs/samples/*.md",
              "htdocs/samples/presets/*.csv",
              "htdocs/assets/flags/*.svg",
              "htdocs/assets/default_icons/*.svg",
              "htdocs/assets/*.json",
          ],
      },
      
)