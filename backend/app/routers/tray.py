"""
The Scan page's tray (app/services/tray.py): upload photos, put pages of one receipt
together, then read them. Everything here only ever touches the signed-in person's own
unread photos in their current workspace.

Adding photos and reading them need an unlocked workspace; tidying the tray (combine,
reorder, split, remove) works in a locked one too, since it's only your own photos.
"""
from typing import List

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.dependencies import WorkspaceContext, get_workspace_context, require_unlocked
from app.core.rate_limit import SCAN_LIMIT, UPLOAD_LIMIT, limiter
from app.core.sanitize import validate_and_sanitize_image
from app.database import get_db
from app.services import tray
from app.services.drafts import draft_view

router = APIRouter(prefix="/api/tray", tags=["Scan tray"])


class StackIds(BaseModel):
    stackIds: List[str]


class PhotoOrder(BaseModel):
    photoIds: List[str]


@router.get("")
def get_tray(ctx: WorkspaceContext = Depends(get_workspace_context), db: Session = Depends(get_db)):
    """Your unread photos in this workspace, as stacks."""
    return {"success": True, "stacks": tray.my_tray(db, ctx), "maxPages": tray.MAX_PAGES}


@router.post("")
@limiter.limit(UPLOAD_LIMIT)
def upload_photo(
    request: Request,
    file: UploadFile = File(...),
    ctx: WorkspaceContext = Depends(require_unlocked),
    db: Session = Depends(get_db),
):
    """Adds one photo to your tray. Nothing is read or counted yet."""
    raw = file.file.read()
    if not raw:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="That file is empty.")
    # Checks it's really an image (magic bytes), and strips its location and other metadata.
    image_bytes, _ = validate_and_sanitize_image(raw, file.content_type or "image/jpeg")
    return {"success": True, "stack": tray.add_photo(db, ctx, image_bytes, file.filename or "receipt.jpg")}


@router.post("/combine")
def combine_stacks(
    payload: StackIds,
    ctx: WorkspaceContext = Depends(get_workspace_context),
    db: Session = Depends(get_db),
):
    """Makes the pages of several stacks one receipt (the first stack keeps its place)."""
    return {"success": True, "stack": tray.combine(db, ctx, payload.stackIds)}


@router.post("/stacks/{stack_id}/order")
def reorder_stack(
    stack_id: str,
    payload: PhotoOrder,
    ctx: WorkspaceContext = Depends(get_workspace_context),
    db: Session = Depends(get_db),
):
    """Sets the page order of a stack."""
    return {"success": True, "stack": tray.reorder(db, ctx, stack_id, payload.photoIds)}


@router.post("/photos/{photo_id}/split")
def split_photo(
    photo_id: str,
    ctx: WorkspaceContext = Depends(get_workspace_context),
    db: Session = Depends(get_db),
):
    """Takes a page out of its stack, back into the tray on its own."""
    return {"success": True, "stacks": tray.split(db, ctx, photo_id)}


@router.delete("/photos/{photo_id}")
def remove_photo(
    photo_id: str,
    ctx: WorkspaceContext = Depends(get_workspace_context),
    db: Session = Depends(get_db),
):
    """Removes a photo from your tray and deletes it."""
    tray.remove(db, ctx, photo_id)
    return {"success": True}


@router.post("/stacks/{stack_id}/read")
@limiter.limit(SCAN_LIMIT)  # every read is a paid Gemini call, failed ones included
async def read_stack(
    request: Request,
    stack_id: str,
    ctx: WorkspaceContext = Depends(require_unlocked),
    db: Session = Depends(get_db),
):
    """
    Reads a stack as one receipt and saves it as your draft. Each page counts as one
    receipt toward the plan.
    """
    rec = await tray.read_stack(db, ctx, stack_id)
    return {"success": True, "draft": draft_view(rec)}
