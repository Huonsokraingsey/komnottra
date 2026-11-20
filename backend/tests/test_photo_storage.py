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


# ---------------------------------------------------------------------------
# A receipt's photos: uploaded to the tray, never changed, deleted with the receipt
# ---------------------------------------------------------------------------

from app.models.entities import Receipt, ReceiptPhoto  # noqa: E402
from tests.conftest import read, upload  # noqa: E402
from tests.test_drafts import _scan  # noqa: E402


def _keys(s3) -> list:
    return sorted(o["Key"] for o in s3.list_objects_v2(Bucket="komnottra-photos").get("Contents", []))


def _name(url: str) -> str:
    return url.rsplit("/", 1)[1]


def _submit(client, user, draft_id):
    assert client.post("/api/receipts/drafts/submit", headers=auth_headers(user), json={"ids": [draft_id]}).status_code == 200


def _two_page_draft(client, user) -> dict:
    a = upload(client, user).json()["stack"]["id"]
    b = upload(client, user).json()["stack"]["id"]
    client.post("/api/tray/combine", headers=auth_headers(user), json={"stackIds": [a, b]})
    res = read(client, user, a)
    assert res.status_code == 200, res.text
    return res.json()["draft"]


@pytest.fixture
def shop(make_user, make_workspace):
    owner = make_user("owner@co.test")
    return owner, make_workspace("Angkor", owner)


def test_discarding_drafts_deletes_all_their_photos(client, r2, shop):
    owner, ws = shop
    keep = _scan(client, owner)
    drop = _two_page_draft(client, owner)
    assert len(_keys(r2)) == 3
    res = client.post("/api/receipts/drafts/discard", headers=auth_headers(owner), json={"ids": [drop["id"]]})
    assert res.json()["count"] == 1
    assert _keys(r2) == [f"{ws.id}/{_name(keep['photos'][0]['url'])}"]


def test_deleting_a_receipt_deletes_every_page(client, db, r2, shop):
    owner, _ = shop
    draft = _two_page_draft(client, owner)
    _submit(client, owner, draft["id"])
    urls = [p["url"] for p in draft["photos"]]
    assert all(client.get(u, headers=auth_headers(owner)).status_code == 200 for u in urls)
    assert client.delete(f"/api/receipts?id={draft['id']}", headers=auth_headers(owner)).status_code == 200
    assert _keys(r2) == [] and db.query(ReceiptPhoto).count() == 0
    assert all(client.get(u, headers=auth_headers(owner)).status_code == 404 for u in urls)


def test_a_photo_another_row_still_uses_is_kept(client, db, r2, shop):
    owner, ws = shop
    draft = _scan(client, owner)
    _submit(client, owner, draft["id"])
    # Another receipt pointing at the same file (can't be made through the app).
    copy = Receipt(workspace_id=ws.id, claimant_id=owner.id, date="18/11/2026", payee="Copy", status="PENDING")
    db.add(copy)
    db.flush()
    db.add(ReceiptPhoto(workspace_id=ws.id, uploaded_by_id=owner.id, image_url=draft["photos"][0]["url"],
                        stack_id="x", position=1, receipt_id=copy.id))
    db.commit()
    client.delete(f"/api/receipts?id={copy.id}", headers=auth_headers(owner))
    assert len(_keys(r2)) == 1  # still used by the read receipt
    client.delete(f"/api/receipts?id={draft['id']}", headers=auth_headers(owner))
    assert _keys(r2) == []


def test_editing_a_receipt_never_changes_its_photos(client, db, r2, shop):
    owner, _ = shop
    a, b = _scan(client, owner), _scan(client, owner)
    _submit(client, owner, a["id"])
    _submit(client, owner, b["id"])
    for body in ({"imageUrl": a["photos"][0]["url"]}, {"photos": [{"id": a["photos"][0]["id"], "url": "/x.jpg"}]}):
        res = client.patch("/api/receipts", headers=auth_headers(owner), json={"id": b["id"], "payee": "Edited", **body})
        assert res.status_code == 200
        db.expire_all()
        rec = db.get(Receipt, b["id"])
        assert rec.payee == "Edited" and [p.image_url for p in rec.photos] == [b["photos"][0]["url"]]
    assert [p.image_url for p in db.get(Receipt, a["id"]).photos] == [a["photos"][0]["url"]]


def test_receipts_can_only_be_made_by_reading_photos(client, shop):
    owner, _ = shop
    res = client.post("/api/receipts", headers=auth_headers(owner),
                      json={"payee": "Made up", "total": 10, "imageUrl": "/uploads/receipt-" + "0" * 32 + ".jpg"})
    assert res.status_code == 405  # there's no "create a receipt" endpoint
    assert client.post("/api/scan", headers=auth_headers(owner)).status_code == 404  # nor the old one-step scan


def test_only_real_receipt_photo_links_are_ever_deleted(r2, shop):
    _, ws = shop
    url = uploads.save_receipt_image(ws.id, _png(), "r.png")
    for odd in (None, "", "/uploads/../" + url[9:], "https://elsewhere.example/" + url[9:], "/uploads/sample_receipt.svg",
                url.replace("/uploads/", "/uploads/x/")):
        uploads.delete_receipt_image(ws.id, odd)
    uploads.delete_receipt_image("not-a-workspace", url)
    assert len(_keys(r2)) == 1
    uploads.delete_receipt_image(ws.id, url)
    assert _keys(r2) == []


def test_a_storage_error_doesnt_stop_the_delete(client, db, r2, shop, monkeypatch):
    owner, _ = shop
    draft = _scan(client, owner)
    _submit(client, owner, draft["id"])

    def broken(self, workspace_id, filename):
        raise RuntimeError("R2 is down")

    monkeypatch.setattr(uploads.R2Photos, "delete", broken)
    assert client.delete(f"/api/receipts?id={draft['id']}", headers=auth_headers(owner)).status_code == 200
    db.expire_all()
    assert db.get(Receipt, draft["id"]) is None  # the receipt is gone; at worst its photo is left behind


def test_discarding_deletes_the_photo_on_disk_too(client, shop):
    owner, ws = shop
    draft = _scan(client, owner)
    path = uploads.os.path.join(settings.UPLOAD_DIR, ws.id, _name(draft["photos"][0]["url"]))
    assert uploads.os.path.exists(path)
    client.post("/api/receipts/drafts/discard", headers=auth_headers(owner), json={"ids": [draft["id"]]})
    assert not uploads.os.path.exists(path)
