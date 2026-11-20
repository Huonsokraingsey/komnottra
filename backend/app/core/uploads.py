"""
Receipt photo storage. Each workspace has its own folder, and a photo is only
served to people signed in to that workspace.

Links stay short (/uploads/receipt-<random>.jpg) and don't reveal the workspace:
the folder is chosen from the signed-in user's workspace when the photo is served.

Where photos live is set by PHOTO_STORAGE:
  local  files under UPLOAD_DIR/<workspace id>/ (development, or one server with its own backups)
  r2     the Cloudflare R2 bucket R2_PHOTOS_BUCKET, keys <workspace id>/<file name>. The server
         keeps no photos, so it can be replaced without losing any.
Either way, photos are only ever handed out by GET /uploads/<name> after the workspace check.
A photo is made only when it's uploaded to someone's tray, and never changes. Removing it from
the tray, deleting its receipt (or discarding the draft), or its uploader leaving the workspace
while it's still in their tray deletes it; deleting a workspace deletes all of its photos.
"""
import logging
import mimetypes
import os
import re
import shutil
from dataclasses import dataclass
from functools import lru_cache
from typing import Optional

from app.config import settings
from app.core.sanitize import sanitize_filename

logger = logging.getLogger(__name__)

# Only receipt images (and PDFs) are ever served. Anything else, such as old
# .json scan files, is never sent to a browser.
SERVABLE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".pdf"}
_FILENAME_RE = re.compile(r"^receipt-[0-9a-f]{32}\.(jpg|jpeg|png|webp|pdf)$")
_WORKSPACE_ID_RE = re.compile(r"^[0-9a-fA-F-]{8,64}$")


@dataclass
class Photo:
    data: bytes
    content_type: str


def _check_workspace(workspace_id: str) -> str:
    if not workspace_id or not _WORKSPACE_ID_RE.match(workspace_id):
        raise ValueError("Invalid workspace id")
    return workspace_id


def _content_type(filename: str) -> str:
    return mimetypes.guess_type(filename)[0] or "application/octet-stream"


# ---------------------------------------------------------------------------
# Where the bytes go
# ---------------------------------------------------------------------------

class LocalPhotos:
    def __init__(self, root: str) -> None:
        self.root = root

    def put(self, workspace_id: str, filename: str, data: bytes) -> None:
        folder = os.path.join(self.root, workspace_id)
        os.makedirs(folder, exist_ok=True)
        with open(os.path.join(folder, filename), "wb") as f:
            f.write(data)

    def get(self, workspace_id: str, filename: str) -> Optional[bytes]:
        path = os.path.join(self.root, workspace_id, filename)
        if not os.path.isfile(path):
            return None
        with open(path, "rb") as f:
            return f.read()

    def delete(self, workspace_id: str, filename: str) -> None:
        try:
            os.remove(os.path.join(self.root, workspace_id, filename))
        except FileNotFoundError:
            pass

    def delete_workspace(self, workspace_id: str) -> None:
        shutil.rmtree(os.path.join(self.root, workspace_id), ignore_errors=True)


class R2Photos:
    """Cloudflare R2 through its S3-compatible API."""

    def __init__(self) -> None:
        missing = [name for name in ("R2_ENDPOINT", "R2_PHOTOS_BUCKET", "R2_PHOTOS_ACCESS_KEY_ID",
                                     "R2_PHOTOS_SECRET_ACCESS_KEY") if not getattr(settings, name)]
        if missing:
            # Refuse to start rather than quietly keep photos on a server that may be thrown away.
            raise RuntimeError(f"PHOTO_STORAGE=r2 needs {', '.join(missing)} in .env")
        import boto3
        from botocore.config import Config

        self.bucket = settings.R2_PHOTOS_BUCKET
        self.client = boto3.client(
            "s3",
            endpoint_url=settings.R2_ENDPOINT,
            aws_access_key_id=settings.R2_PHOTOS_ACCESS_KEY_ID,
            aws_secret_access_key=settings.R2_PHOTOS_SECRET_ACCESS_KEY,
            region_name="auto",
            config=Config(signature_version="s3v4", retries={"max_attempts": 3, "mode": "standard"},
                          connect_timeout=5, read_timeout=20),
        )

    def put(self, workspace_id: str, filename: str, data: bytes) -> None:
        self.client.put_object(Bucket=self.bucket, Key=f"{workspace_id}/{filename}", Body=data,
                               ContentType=_content_type(filename))

    def get(self, workspace_id: str, filename: str) -> Optional[bytes]:
        try:
            obj = self.client.get_object(Bucket=self.bucket, Key=f"{workspace_id}/{filename}")
        except self.client.exceptions.NoSuchKey:
            return None
        return obj["Body"].read()

    def delete(self, workspace_id: str, filename: str) -> None:
        self.client.delete_object(Bucket=self.bucket, Key=f"{workspace_id}/{filename}")  # no error if it's gone

    def delete_workspace(self, workspace_id: str) -> None:
        paginator = self.client.get_paginator("list_objects_v2")
        for page in paginator.paginate(Bucket=self.bucket, Prefix=f"{workspace_id}/"):
            keys = [{"Key": o["Key"]} for o in page.get("Contents", [])]
            if keys:
                self.client.delete_objects(Bucket=self.bucket, Delete={"Objects": keys, "Quiet": True})


@lru_cache(maxsize=1)
def photo_store():
    """The configured storage (one per process)."""
    kind = (settings.PHOTO_STORAGE or "local").strip().lower()
    if kind == "r2":
        return R2Photos()
    if kind != "local":
        raise RuntimeError(f"Unknown PHOTO_STORAGE {settings.PHOTO_STORAGE!r}: use local or r2")
    return LocalPhotos(settings.UPLOAD_DIR)


# ---------------------------------------------------------------------------
# What the app calls
# ---------------------------------------------------------------------------

def save_receipt_image(workspace_id: str, image_bytes: bytes, original_name: str = "receipt.jpg") -> str:
    """Saves an already-sanitized image in the workspace's folder and returns its link."""
    _check_workspace(workspace_id)
    filename = sanitize_filename(original_name)
    photo_store().put(workspace_id, filename, image_bytes)
    return f"/uploads/{filename}"


def find_receipt_image(workspace_id: Optional[str], filename: str) -> Optional[Photo]:
    """
    A photo from this workspace's folder, or None. Only exact receipt-<random>.<ext>
    names are accepted, so paths like ../ or other folders can't be reached.
    """
    if not workspace_id or not filename or not _FILENAME_RE.match(filename):
        return None
    try:
        _check_workspace(workspace_id)
    except ValueError:
        return None
    if os.path.splitext(filename)[1].lower() not in SERVABLE_EXTENSIONS:
        return None
    data = photo_store().get(workspace_id, filename)
    return Photo(data=data, content_type=_content_type(filename)) if data is not None else None


def read_receipt_image(workspace_id: str, image_url: Optional[str]) -> Optional[Photo]:
    """The bytes of a photo by its link (/uploads/receipt-<random>.jpg), for reading it with Gemini."""
    filename = photo_filename(image_url)
    return find_receipt_image(workspace_id, filename) if filename else None


def photo_filename(image_url: Optional[str]) -> Optional[str]:
    """The file name in a receipt's photo link (/uploads/receipt-<random>.jpg), or None for anything else."""
    if not image_url or not image_url.startswith("/uploads/"):
        return None
    name = image_url[len("/uploads/"):]
    return name if _FILENAME_RE.match(name) else None


def delete_receipt_image(workspace_id: str, image_url: Optional[str]) -> None:
    """
    Removes a photo whose row was deleted (removed from the tray, or its receipt deleted).
    Only a real receipt photo link is accepted, so nothing else can be reached. Called
    after the row is already deleted, so a storage error is logged rather than raised:
    at worst one photo is left behind.
    """
    filename = photo_filename(image_url)
    if not filename:
        return
    try:
        photo_store().delete(_check_workspace(workspace_id), filename)
    except ValueError:
        pass
    except Exception:
        logger.exception("Couldn't delete photo %s of workspace %s", filename, workspace_id)


def delete_workspace_images(workspace_id: str) -> None:
    """
    Removes a deleted workspace's photos. None there is fine. Called after the workspace is
    already deleted, so a storage error is logged rather than failing the request.
    """
    try:
        photo_store().delete_workspace(_check_workspace(workspace_id))
    except ValueError:
        pass
    except Exception:
        logger.exception("Couldn't delete the photos of deleted workspace %s", workspace_id)
