from PIL import Image
from pathlib import Path
from datetime import datetime
import hashlib
import json

from dolphin_adapter.own_hp_recognition import (
    extract_digits,
    read_own_hp,
    load_templates
)

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "data/dolphin/hp_collection"


def collect_hp(image):
    if image.size != (1000, 800):
        raise ValueError("Invalid image size")

    region = image.crop((175, 114, 320, 147))
    region = region.resize((580, 132), Image.Resampling.NEAREST)

    digits = extract_digits(region)
    result = read_own_hp(image)

    OUTPUT.mkdir(parents=True, exist_ok=True)

    sample_id = hashlib.sha256(
        region.tobytes()
    ).hexdigest()[:16]

    directory = OUTPUT / sample_id

    if directory.exists():
        return {
            "sample_id": sample_id,
            "duplicate": True,
            "recognition": result
        }

    directory.mkdir()

    region.save(directory / "hp.png")

    for index, digit in enumerate(digits):
        digit.save(directory / f"digit_{index}.png")

    templates = load_templates()

    metadata = {
        "sample_id": sample_id,
        "captured_at": datetime.now().isoformat(),
        "recognition": result,
        "digit_count": len(digits),
        "missing_digits": [
            str(n) for n in range(10)
            if str(n) not in templates
        ],
        "verified_label": None,
        "approved_for_training": False
    }

    (directory / "metadata.json").write_text(
        json.dumps(metadata, indent=2),
        encoding="utf-8"
    )

    return metadata

