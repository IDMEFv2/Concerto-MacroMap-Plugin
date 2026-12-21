import os
import base64
import mimetypes
import pkg_resources

from typing import Any
from prewikka import view, error

from .views_state import UNRECOGNISED_USER_ERROR

USECASE_MAX_NAME_LENGTH = 120


class PresetsViewMixin(object):
    def _get_presets_dir(self):
        return pkg_resources.resource_filename(__name__, "htdocs/samples/presets")


    def _sanitize_preset_filename(self, raw_filename: Any) -> str:
        if raw_filename is None:
            raise error.PrewikkaUserError(_("Operation refused"), message=_("Missing preset filename"))

        filename = str(raw_filename).strip()
        if not filename:
            raise error.PrewikkaUserError(_("Operation refused"), message=_("Missing preset filename"))

        safe_name = os.path.basename(filename)
        if safe_name != filename:
            raise error.PrewikkaUserError(_("Operation refused"), message=_("Invalid preset filename"))

        if not safe_name.lower().endswith(".csv"):
            raise error.PrewikkaUserError(_("Operation refused"), message=_("Preset must be a CSV file"))

        return safe_name


    @view.route("/macro_map/list_presets", methods=["GET"])
    def list_presets(self):
        presets_dir = self._get_presets_dir()

        if not os.path.isdir(presets_dir):
            return {"status": "success", "presets": []}

        filenames = [
            name for name in os.listdir(presets_dir)
            if name.lower().endswith(".csv") and os.path.isfile(os.path.join(presets_dir, name))
        ]

        filenames.sort()

        presets = [
            {
                "filename": name,
                "display_name": os.path.splitext(name)[0].replace("_", " ")
            }
            for name in filenames
        ]

        return {"status": "success", "presets": presets}


    @view.route("/macro_map/load_preset", methods=["POST"])
    def load_preset(self):
        safe_name = self._sanitize_preset_filename(env.request.parameters.get("filename"))

        presets_dir = self._get_presets_dir()
        file_path = os.path.join(presets_dir, safe_name)

        if not os.path.isfile(file_path):
            raise error.PrewikkaUserError(_("Operation refused"), message=_("Preset file not found"))

        with open(file_path, "r", encoding="utf-8-sig") as f:
            csv_content = f.read()

        return {
            "status": "success",
            "filename": safe_name,
            "csv_content": csv_content
        }


    def _get_usecases_dir(self, create=False):
        user_dir = self._get_user_storage_dir(create)
        if user_dir is None:
            return None
        usecases_dir = os.path.join(user_dir, "csv")
        if create:
            os.makedirs(usecases_dir, exist_ok=True)
        return usecases_dir


    def _clean_usecase_filename(self, raw_filename: Any):
        """Valid name of a saved use case, None if the name cannot be used as a file name."""
        filename = str(raw_filename or "").strip()
        if not filename or len(filename) > USECASE_MAX_NAME_LENGTH:
            return None
        if filename != os.path.basename(filename) or "\\" in filename or filename.startswith("."):
            return None
        if any(ord(char) < 32 for char in filename):
            return None
        if not filename.lower().endswith(".csv") or len(filename) == len(".csv"):
            return None
        return filename


    def _usecase_name_exists(self, safe_name):
        """True when a preset or a saved use case of the user already has this name (case ignored)."""
        wanted_name = safe_name.lower()
        for folder in (self._get_usecases_dir(), self._get_presets_dir()):
            if folder and os.path.isdir(folder) and any(name.lower() == wanted_name for name in os.listdir(folder)):
                return True
        return False


    def _save_usecase(self, filename, csv_content):
        """Saves the use case in the user folder, never over an existing name. Returns (saved_name, skip_reason)."""
        if self._get_user_storage_dir() is None:
            return None, "User not recognised"

        safe_name = self._clean_usecase_filename(filename)
        if safe_name is None:
            return None, "Invalid file name"

        if self._usecase_name_exists(safe_name):
            return None, "A use case with this name already exists"

        target_path = os.path.join(self._get_usecases_dir(create=True), safe_name)
        temp_path = target_path + ".tmp"
        with open(temp_path, "w", encoding="utf-8", newline="") as usecase_file:
            usecase_file.write(csv_content)
        os.replace(temp_path, target_path)
        return safe_name, None


    def _resolve_usecase_path(self, raw_filename):
        usecases_dir = self._get_usecases_dir()
        safe_name = self._clean_usecase_filename(raw_filename)
        if usecases_dir is None or safe_name is None:
            raise error.PrewikkaUserError(_("Operation refused"), message=_("Use case not found"))
        return safe_name, os.path.join(usecases_dir, safe_name)


    @view.route("/macro_map/list_usecases", methods=["GET"])
    def list_usecases(self):
        usecases_dir = self._get_usecases_dir()
        if usecases_dir is None or not os.path.isdir(usecases_dir):
            return {"status": "success", "usecases": []}

        usecases = []
        for name in os.listdir(usecases_dir):
            path = os.path.join(usecases_dir, name)
            if name.lower().endswith(".csv") and os.path.isfile(path):
                usecases.append({"filename": name, "modified": os.path.getmtime(path)})

        usecases.sort(key=lambda item: item["modified"], reverse=True)
        return {"status": "success", "usecases": usecases}


    @view.route("/macro_map/load_usecase", methods=["POST"])
    def load_usecase(self):
        safe_name, file_path = self._resolve_usecase_path(env.request.parameters.get("filename"))
        if not os.path.isfile(file_path):
            raise error.PrewikkaUserError(_("Operation refused"), message=_("Use case not found"))

        with open(file_path, "r", encoding="utf-8-sig") as usecase_file:
            csv_content = usecase_file.read()

        return {"status": "success", "filename": safe_name, "csv_content": csv_content}


    @view.route("/macro_map/delete_usecase", methods=["POST"])
    def delete_usecase(self):
        if self._get_user_storage_dir() is None:
            return dict(UNRECOGNISED_USER_ERROR)

        safe_name, file_path = self._resolve_usecase_path(env.request.parameters.get("filename"))
        if not os.path.isfile(file_path):
            raise error.PrewikkaUserError(_("Operation refused"), message=_("Use case not found"))

        os.remove(file_path)
        return {"status": "success", "filename": safe_name}


    @view.route("/macro_map/download_sample", methods=["POST"])
    def download_sample(self):
        fmt = env.request.parameters.get("format")
        if fmt not in ("csv", "xlsx"):
            raise error.PrewikkaUserError(_("Operation refused"), message=_("Invalid format"))

        filename = f"sample.{fmt}"
        samples_dir = pkg_resources.resource_filename(__name__, "htdocs/samples")
        file_path = os.path.join(samples_dir, filename)

        if not os.path.isfile(file_path):
            raise error.PrewikkaUserError(_("Operation refused"), message=_("File not found"))

        ctype, _ = mimetypes.guess_type(file_path)
        if not ctype:
            ctype = "application/octet-stream"

        with open(file_path, "rb") as f:
            b64 = base64.b64encode(f.read()).decode("ascii")

        return {
            "status": "success",
            "filename": filename,
            "content_type": ctype,
            "data_base64": b64
        }


    @view.route("/macro_map/download_guide", methods=["POST"])
    def download_guide(self):
        filename = "template_guide.md"
        samples_dir = pkg_resources.resource_filename(__name__, "htdocs/samples")
        file_path = os.path.join(samples_dir, filename)

        if not os.path.isfile(file_path):
            raise error.PrewikkaUserError(_("Operation refused"), message=_("File not found"))

        with open(file_path, "rb") as f:
            b64 = base64.b64encode(f.read()).decode("ascii")

        return {
            "status": "success",
            "filename": filename,
            "content_type": "application/octet-stream",
            "data_base64": b64
        }


    @view.route("/macro_map/upload_csv", methods=["POST"])
    def upload_csv(self):
        csv_content = env.request.parameters.get("csv_content")

        user_id = ""
        user_obj = env.request.__dict__.get("user")
        if user_obj:
            user_id = user_obj.id

        result = self._db.save_assets_on_db(user_id, csv_content)

        # The use case is saved only after the CSV passed the validation.
        filename = env.request.parameters.get("filename")
        saved_name, skip_reason = (None, None)
        if filename:
            saved_name, skip_reason = self._save_usecase(filename, csv_content)
        result["usecase_saved_as"] = saved_name
        result["usecase_not_saved_reason"] = skip_reason
        return result

