"""
The tray: photos uploaded on the Scan page but not read yet.

Each photo is a ReceiptPhoto row with no receipt_id. The tray is private to the person who
uploaded the photos (per workspace), and has no timer: photos stay until they're read or
removed, or until their uploader leaves (or is removed from) the workspace.

Photos with the same stack_id are the pages of one receipt (at most MAX_PAGES), in
`position` order. Reading a stack sends every page to Gemini together, counts one receipt
per page against the plan, and turns the stack into a draft receipt (app/services/drafts.py)
by filling in receipt_id on its photos. A read that fails counts nothing and leaves the
photos in the tray.
"""
import json
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core.dependencies import WorkspaceContext
from app.core.uploads import delete_receipt_image, read_receipt_image, save_receipt_image
from app.models.entities import Receipt, ReceiptPhoto
from app.services.drafts import new_draft
from app.services.gemini_ocr import extract_receipt_with_gemini
from app.services.supplier_check import check_and_save_async
from app.services.usage import refund_scan, reserve_scan

MAX_PAGES = 3    # pages in one receipt
MAX_TRAY = 50    # photos waiting in one person's tray (per workspace)


def _not_found() -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="That photo isn't in your tray anymore.")


def _bad(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)


def _tray_query(db: Session, ctx: WorkspaceContext):
    """Only the signed-in person's unread photos in this workspace."""
    return db.query(ReceiptPhoto).filter(
        ReceiptPhoto.workspace_id == ctx.workspace.id,
        ReceiptPhoto.uploaded_by_id == ctx.user.id,
        ReceiptPhoto.receipt_id.is_(None),
    )


def _stack(db: Session, ctx: WorkspaceContext, stack_id: str) -> List[ReceiptPhoto]:
    pages = _tray_query(db, ctx).filter(ReceiptPhoto.stack_id == stack_id).order_by(
        ReceiptPhoto.position, ReceiptPhoto.created_at).all()
    if not pages:
        raise _not_found()
    return pages


def _photo(db: Session, ctx: WorkspaceContext, photo_id: str) -> ReceiptPhoto:
    photo = _tray_query(db, ctx).filter(ReceiptPhoto.id == photo_id).first()
    if not photo:
        raise _not_found()
    return photo


def _renumber(pages: List[ReceiptPhoto]) -> None:
    for i, p in enumerate(pages, start=1):
        p.position = i


def _new_stack_id() -> str:
    return str(uuid.uuid4())


# ---------------------------------------------------------------------------
# Looking at the tray
# ---------------------------------------------------------------------------

def my_tray(db: Session, ctx: WorkspaceContext) -> List[Dict[str, Any]]:
    """The tray as stacks, oldest first; each stack's photos page 1 first."""
    stacks: Dict[str, List[ReceiptPhoto]] = {}
    for p in _tray_query(db, ctx).order_by(ReceiptPhoto.created_at, ReceiptPhoto.id).all():
        stacks.setdefault(p.stack_id, []).append(p)
    return [stack_view(stack_id, pages) for stack_id, pages in stacks.items()]


def stack_view(stack_id: str, pages: List[ReceiptPhoto]) -> Dict[str, Any]:
    pages = sorted(pages, key=lambda p: p.position)
    return {"id": stack_id, "photos": [{"id": p.id, "url": p.image_url} for p in pages]}


# ---------------------------------------------------------------------------
# Changing the tray
# ---------------------------------------------------------------------------

def add_photo(db: Session, ctx: WorkspaceContext, image_bytes: bytes, original_name: str) -> Dict[str, Any]:
    """Saves an already-checked photo into the tray as a stack of its own."""
    if _tray_query(db, ctx).count() >= MAX_TRAY:
        raise _bad(f"Your tray is full ({MAX_TRAY} photos). Read or remove some photos first.")
    url = save_receipt_image(ctx.workspace.id, image_bytes, original_name)
    photo = ReceiptPhoto(
        workspace_id=ctx.workspace.id, uploaded_by_id=ctx.user.id, image_url=url,
        stack_id=_new_stack_id(), position=1, created_at=datetime.utcnow(),
    )
    db.add(photo)
    try:
        db.commit()
    except Exception:
        db.rollback()
        delete_receipt_image(ctx.workspace.id, url)
        raise
    return stack_view(photo.stack_id, [photo])


def combine(db: Session, ctx: WorkspaceContext, stack_ids: List[str]) -> Dict[str, Any]:
    """
    Puts stacks together as one receipt: the first one keeps its place, and the pages of
    the others go after its pages, in the order given.
    """
    ids = list(dict.fromkeys(i for i in stack_ids if i))
    if len(ids) < 2:
        raise _bad("Choose at least two photos to put together.")
    stacks = [_stack(db, ctx, i) for i in ids]
    pages = [p for stack in stacks for p in stack]
    if len(pages) > MAX_PAGES:
        raise _bad(f"A receipt can have at most {MAX_PAGES} pages.")
    for p in pages:
        p.stack_id = ids[0]
    _renumber(pages)
    db.commit()
    return stack_view(ids[0], pages)


def reorder(db: Session, ctx: WorkspaceContext, stack_id: str, photo_ids: List[str]) -> Dict[str, Any]:
    """Sets the page order of a stack. Every page must be listed exactly once."""
    pages = _stack(db, ctx, stack_id)
    by_id = {p.id: p for p in pages}
    if len(photo_ids) != len(pages) or set(photo_ids) != set(by_id):
        raise _bad("The pages changed. Please refresh and try again.")
    ordered = [by_id[i] for i in photo_ids]
    _renumber(ordered)
    db.commit()
    return stack_view(stack_id, ordered)


def split(db: Session, ctx: WorkspaceContext, photo_id: str) -> List[Dict[str, Any]]:
    """Takes one page out of its stack, back into the tray on its own. Nothing is deleted."""
    photo = _photo(db, ctx, photo_id)
    old_stack = photo.stack_id
    rest = [p for p in _stack(db, ctx, old_stack) if p.id != photo.id]
    if rest:
        photo.stack_id = _new_stack_id()
        photo.position = 1
        _renumber(rest)
        db.commit()
    return my_tray(db, ctx)


def remove(db: Session, ctx: WorkspaceContext, photo_id: str) -> None:
    """Deletes a photo from the tray, and its file straight away."""
    photo = _photo(db, ctx, photo_id)
    url, stack_id = photo.image_url, photo.stack_id
    db.delete(photo)
    db.flush()
    _renumber(_tray_query(db, ctx).filter(ReceiptPhoto.stack_id == stack_id).order_by(ReceiptPhoto.position).all())
    db.commit()
    delete_photo_files(db, ctx.workspace.id, [url])


# ---------------------------------------------------------------------------
# Reading a stack
# ---------------------------------------------------------------------------

def _workspace_list(raw: Optional[str]) -> List[str]:
    try:
        data = json.loads(raw) if raw else []
    except (ValueError, TypeError):
        return []
    return [str(x) for x in data] if isinstance(data, list) else []


async def read_stack(db: Session, ctx: WorkspaceContext, stack_id: str) -> Receipt:
    """
    Reads every page of a stack as one receipt and saves it as the reader's draft.
    Counts one receipt per page, only if there's room for all of them. If Gemini fails,
    nothing is counted and the photos stay in the tray. If it can't make sense of the
    photos, the draft is empty for filling in by hand, and isn't counted either.
    """
    workspace = ctx.workspace
    pages = _stack(db, ctx, stack_id)
    page_ids = [p.id for p in pages]
    urls = [p.image_url for p in pages]

    images = []
    for url in urls:
        photo = await run_in_threadpool(read_receipt_image, workspace.id, url)
        if photo is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A photo of this receipt couldn't be found. Remove it and upload it again.",
            )
        images.append((photo.data, photo.content_type))

    period = reserve_scan(db, workspace, len(pages))
    counted = len(pages)
    try:
        result = await extract_receipt_with_gemini(
            images,
            categories=_workspace_list(workspace.expense_codes),
            departments=_workspace_list(workspace.departments),
        )
    except Exception:
        refund_scan(db, workspace, period, counted)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="We couldn't read this receipt right now. Your photos are still in the tray; please try again.",
        )

    if not result:
        refund_scan(db, workspace, period, counted)
        counted = 0
        result = {"warning": "We couldn't read this receipt. Please fill in the details."}

    rec = new_draft(ctx, result)
    db.add(rec)
    db.flush()
    # Only photos still in the tray are linked: if one was removed or read meanwhile
    # (another tab), nothing is saved and nothing is counted.
    linked = (
        db.query(ReceiptPhoto)
        .filter(ReceiptPhoto.id.in_(page_ids), ReceiptPhoto.receipt_id.is_(None),
                ReceiptPhoto.uploaded_by_id == ctx.user.id, ReceiptPhoto.workspace_id == workspace.id)
        .update({ReceiptPhoto.receipt_id: rec.id}, synchronize_session=False)
    )
    if linked != len(page_ids):
        db.rollback()
        if counted:
            refund_scan(db, workspace, period, counted)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This receipt's photos changed while it was being read. Please try again.",
        )
    db.commit()
    db.refresh(rec)
    # The draft is saved first: a slow or failed CamDX check never loses a read.
    await check_and_save_async(db, rec)
    return rec


# ---------------------------------------------------------------------------
# Clean-up
# ---------------------------------------------------------------------------

def clear_tray(db: Session, workspace_id: str, user_id: str) -> List[str]:
    """
    Deletes someone's unread photos in a workspace (they're leaving it, so nobody could
    ever read or remove them). Returns their links: the caller commits, then calls
    delete_photo_files.
    """
    photos = db.query(ReceiptPhoto).filter(
        ReceiptPhoto.workspace_id == workspace_id,
        ReceiptPhoto.uploaded_by_id == user_id,
        ReceiptPhoto.receipt_id.is_(None),
    ).all()
    urls = [p.image_url for p in photos]
    for p in photos:
        db.delete(p)
    return urls


def delete_photo_files(db: Session, workspace_id: str, urls: List[str]) -> None:
    """
    Deletes the files of photo rows that were just deleted. Called after the commit, so a
    row never points at a missing file. A file another row still uses is kept (it can't
    happen today, but nothing should ever lose its evidence).
    """
    for url in set(u for u in urls if u):
        still_used = db.query(ReceiptPhoto.id).filter(
            ReceiptPhoto.workspace_id == workspace_id, ReceiptPhoto.image_url == url).first()
        if not still_used:
            delete_receipt_image(workspace_id, url)
