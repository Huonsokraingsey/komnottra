"""
Receipt photos on disk or in Cloudflare R2 (an S3 look-alike: moto stands in for it).
The app behaves the same either way: save, serve to the right workspace only, delete.
"""
import io

import boto3
import pytest
from moto import mock_aws
from PIL import Image

from app.config import settings
from app.core import uploads
from tests.conftest import auth_headers


def _png() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (8, 8), "white").save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def r2(monkeypatch):
    with mock_aws():
        monkeypatch.setattr(settings, "PHOTO_STORAGE", "r2")
        monkeypatch.setattr(settings, "R2_ENDPOINT", None)  # moto answers the default AWS endpoint
        monkeypatch.setattr(settings, "R2_PHOTOS_BUCKET", "komnottra-photos")
        monkeypatch.setattr(settings, "R2_PHOTOS_ACCESS_KEY_ID", "test")
        monkeypatch.setattr(settings, "R2_PHOTOS_SECRET_ACCESS_KEY", "test")
        # R2Photos refuses to start without an endpoint; moto needs none.
        monkeypatch.setattr(uploads.R2Photos, "__init__", _init_without_endpoint)
        uploads.photo_store.cache_clear()
        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="komnottra-photos")
        yield s3
        uploads.photo_store.cache_clear()


def _init_without_endpoint(self):
    self.bucket = settings.R2_PHOTOS_BUCKET
    self.client = boto3.client("s3", region_name="us-east-1")


@pytest.fixture(autouse=True)
def fresh_store():
    uploads.photo_store.cache_clear()
    yield
    uploads.photo_store.cache_clear()


def test_photos_go_to_r2_and_are_served_only_to_their_workspace(client, r2, make_user, make_workspace):
    owner = make_user("owner@co.test")
    ws = make_workspace("Angkor", owner)
    url = uploads.save_receipt_image(ws.id, _png(), "r.png")
    name = url.rsplit("/", 1)[1]

    keys = [o["Key"] for o in r2.list_objects_v2(Bucket="komnottra-photos")["Contents"]]
    assert keys == [f"{ws.id}/{name}"]
    assert not uploads.os.path.exists(uploads.os.path.join(settings.UPLOAD_DIR, ws.id, name))  # nothing on disk

    res = client.get(url, headers=auth_headers(owner))
    assert res.status_code == 200 and res.headers["content-type"] == "image/png" and res.content == _png()

    stranger = make_user("x@other.test")
    make_workspace("Other", stranger)
    assert client.get(url, headers=auth_headers(stranger)).status_code == 404


def test_deleting_a_workspace_deletes_its_photos_in_r2(r2, make_user, make_workspace):
    owner = make_user("owner@co.test")
    keep = make_workspace("Keep", owner)
    gone = make_workspace("Gone", owner)
    uploads.save_receipt_image(keep.id, _png(), "a.png")
    for _ in range(3):
        uploads.save_receipt_image(gone.id, _png(), "b.png")
    uploads.delete_workspace_images(gone.id)
    keys = [o["Key"] for o in r2.list_objects_v2(Bucket="komnottra-photos")["Contents"]]
    assert len(keys) == 1 and keys[0].startswith(f"{keep.id}/")


def test_bad_names_never_reach_storage(r2, make_user, make_workspace):
    owner = make_user("owner@co.test")
    ws = make_workspace("Angkor", owner)
    for bad in ("../secret.png", "receipt-abc.png", "receipt-" + "0" * 32 + ".json"):
        assert uploads.find_receipt_image(ws.id, bad) is None


def test_r2_without_its_settings_refuses_to_start(monkeypatch):
    monkeypatch.setattr(settings, "PHOTO_STORAGE", "r2")
    monkeypatch.setattr(settings, "R2_PHOTOS_BUCKET", None)
    with pytest.raises(RuntimeError, match="R2_PHOTOS_BUCKET"):
        uploads.photo_store()


def test_local_storage_still_works(client, make_user, make_workspace):
    owner = make_user("owner@co.test")
    ws = make_workspace("Angkor", owner)
    url = uploads.save_receipt_image(ws.id, _png(), "r.png")
    assert client.get(url, headers=auth_headers(owner)).content == _png()
    uploads.delete_workspace_images(ws.id)
    assert client.get(url, headers=auth_headers(owner)).status_code == 404
