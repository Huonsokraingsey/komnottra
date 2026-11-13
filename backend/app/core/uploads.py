"""
Receipt photo storage. Each workspace has its own folder, and a photo is only
served to people signed in to that workspace.

Links stay short (/uploads/receipt-<random>.jpg) and don't reveal the workspace:
the folder is chosen from the signed-in user's workspace when the photo is served.
"""
import os
import re
import shutil
from typing import Optional

from app.config import settings
from app.core.sanitize import sanitize_filename

# Only receipt images (and PDFs) are ever served. Anything else, such as old
# .json scan files, is never sent to a browser.
SERVABLE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".pdf"}
_FILENAME_RE = re.compile(r"^receipt-[0-9a-f]{32}\.(jpg|jpeg|png|webp|pdf)$")
_WORKSPACE_ID_RE = re.compile(r"^[0-9a-fA-F-]{8,64}$")


def _workspace_dir(workspace_id: str) -> str:
    if not workspace_id or not _WORKSPACE_ID_RE.match(workspace_id):
        raise ValueError("Invalid workspace id")
    return os.path.join(settings.UPLOAD_DIR, workspace_id)


def save_receipt_image(workspace_id: str, image_bytes: bytes, original_name: str = "receipt.jpg") -> str:
    """Saves an already-sanitized image in the workspace's folder and returns its link."""
    folder = _workspace_dir(workspace_id)
    os.makedirs(folder, exist_ok=True)
    filename = sanitize_filename(original_name)
    with open(os.path.join(folder, filename), "wb") as f:
        f.write(image_bytes)
    return f"/uploads/{filename}"


def find_receipt_image(workspace_id: Optional[str], filename: str) -> Optional[str]:
    """
    Path to a photo in this workspace's folder, or None. Only exact receipt-<random>.<ext>
    names are accepted, so paths like ../ or other folders can't be reached.
    """
    if not workspace_id or not filename or not _FILENAME_RE.match(filename):
        return None
    try:
        folder = _workspace_dir(workspace_id)
    except ValueError:
        return None
    path = os.path.join(folder, filename)
    if os.path.splitext(path)[1].lower() not in SERVABLE_EXTENSIONS or not os.path.isfile(path):
        return None
    return path


def delete_workspace_images(workspace_id: str) -> None:
    """Removes a deleted workspace's photo folder. A missing folder is fine."""
    try:
        shutil.rmtree(_workspace_dir(workspace_id), ignore_errors=True)
    except ValueError:
        pass
