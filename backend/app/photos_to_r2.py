"""
Copies receipt photos from the server's disk (UPLOAD_DIR) to the R2 photos bucket, once,
when switching PHOTO_STORAGE from local to r2. Photos already in R2 are skipped, so it's
safe to run again. Nothing is deleted from disk unless --delete-local is given.

  docker compose exec backend python -m app.photos_to_r2              # copy, report
  docker compose exec backend python -m app.photos_to_r2 --delete-local  # copy, then remove the local copies
"""
import os
import sys

from app.config import settings
from app.core.uploads import R2Photos, _FILENAME_RE, _WORKSPACE_ID_RE


def main(argv) -> None:
    delete_local = "--delete-local" in argv[1:]
    r2 = R2Photos()
    root = settings.UPLOAD_DIR
    copied = skipped = 0
    for workspace_id in sorted(os.listdir(root)) if os.path.isdir(root) else []:
        folder = os.path.join(root, workspace_id)
        if not os.path.isdir(folder) or not _WORKSPACE_ID_RE.match(workspace_id):
            continue
        for filename in sorted(os.listdir(folder)):
            if not _FILENAME_RE.match(filename):
                continue
            path = os.path.join(folder, filename)
            if r2.get(workspace_id, filename) is not None:
                skipped += 1
            else:
                with open(path, "rb") as f:
                    r2.put(workspace_id, filename, f.read())
                copied += 1
            if delete_local:
                os.remove(path)
    print(f"Copied {copied} photo(s) to R2 bucket {r2.bucket}; {skipped} were already there."
          + (" Local copies removed." if delete_local else " Local copies kept."))


if __name__ == "__main__":
    main(sys.argv)
