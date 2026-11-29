import sys
import time
from pathlib import Path
from datetime import datetime

from dolphin_adapter.capture import DolphinCapture
from dolphin_adapter.viewport import normalize_game


def main():
    pid = int(sys.argv[1])
    hwnd = int(sys.argv[2]) if len(sys.argv) > 2 else None

    capture = DolphinCapture(pid, hwnd=hwnd)

    directory = Path("data/dolphin/screens")
    directory.mkdir(parents=True, exist_ok=True)

    if hwnd is None:
        print("Select Dolphin within 5 seconds", flush=True)
        time.sleep(5)

    image = normalize_game(capture.capture())

    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    path = directory / f"{stamp}.png"

    image.save(path)

    print("Saved:", path.resolve())
    print("Capture size:", image.size)
    print("STEP 69V: CAPTURE COMPLETE")


if __name__ == "__main__":
    main()
