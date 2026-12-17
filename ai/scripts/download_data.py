"""
Download the full DaniilOr/CoDET-M4 dataset (~500,552 rows) from Hugging Face Hub
and save it locally as a Parquet file inside ai/data/raw/codet_m4.parquet.
"""
import os
import shutil
from pathlib import Path
from huggingface_hub import hf_hub_download
import pyarrow.parquet as pq

REPO_ID = "DaniilOr/CoDET-M4"
FILENAME = "dataset_without_comments.parquet"

AI_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = AI_DIR / "data" / "raw"
TARGET_FILE = RAW_DIR / "codet_m4.parquet"


def main():
    RAW_DIR.mkdir(parents=True, exist_ok=True)

    if TARGET_FILE.exists() and TARGET_FILE.stat().st_size > 1_000_000:
        print(f"[INFO] Dataset already exists at: {TARGET_FILE}")
    else:
        print(f"[INFO] Downloading {REPO_ID}/{FILENAME} from Hugging Face Hub...")
        cached_path = hf_hub_download(
            repo_id=REPO_ID,
            filename=FILENAME,
            repo_type="dataset",
        )
        print(f"[INFO] Copying to {TARGET_FILE} ...")
        shutil.copy2(cached_path, TARGET_FILE)
        print("[INFO] Download complete.")

    size_mb = TARGET_FILE.stat().st_size / (1024 * 1024)
    pf = pq.ParquetFile(TARGET_FILE)
    print("\n=== Dataset Summary ===")
    print(f"Path      : {TARGET_FILE}")
    print(f"File Size : {size_mb:.2f} MB")
    print(f"Rows      : {pf.metadata.num_rows:,}")
    print(f"Columns   : {pf.schema.names}")


if __name__ == "__main__":
    main()
