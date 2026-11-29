import ctypes
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from ctypes import wintypes

from dolphin_adapter.capture import DolphinCapture
from dolphin_adapter.controller import DolphinController
from dolphin_adapter.viewport import normalize_game
from dolphin_adapter.live_move_runner_v2 import (
    load_context,
    resolve_action,
    inspect_frame
)

PID = 32508
HWND = 3542892

OUTPUT = Path("data/dolphin/live")
EXPECTED_RAW = (1920, 1009)
EXPECTED_NORMALIZED = (1000, 800)


def activate_dolphin():
    user32 = ctypes.windll.user32

    if not user32.IsWindow(HWND):
        raise RuntimeError("Dolphin HWND unavailable")

    actual_pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(
        HWND, ctypes.byref(actual_pid)
    )

    if actual_pid.value != PID:
        raise RuntimeError("Dolphin PID mismatch")

    user32.SetForegroundWindow(HWND)
    time.sleep(0.5)

    foreground = user32.GetForegroundWindow()

    if foreground != HWND:
        raise RuntimeError("Dolphin foreground verification failed")

    return True


def run():
    print("=== STEP 247-T-5C-69N-AJ ===")

    session, decision = load_context()
    key, slot, move, current, maximum = resolve_action(
        session, decision
    )

    print("Active:", session["active"])
    print("Action:", move)
    print("Slot:", slot)
    print("Expected PP:", f"{current}/{maximum}")

    activate_dolphin()

    capture = DolphinCapture(PID, hwnd=HWND)
    controller = DolphinController(PID)

    raw = capture.capture()

    if raw.size != EXPECTED_RAW:
        raise RuntimeError(
            f"Unexpected raw size: {raw.size}"
        )

    image = normalize_game(raw)

    if image.size != EXPECTED_NORMALIZED:
        raise RuntimeError(
            f"Unexpected normalized size: {image.size}"
        )

    result = inspect_frame(
        image, session, slot, move, current, maximum
    )

    OUTPUT.mkdir(parents=True, exist_ok=True)

    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    image_path = OUTPUT / f"cursor_observation_{stamp}.png"
    json_path = OUTPUT / f"cursor_observation_{stamp}.json"

    image.save(image_path)

    report = {
        "schema_version": 1,
        "mode": "read_only_observation",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "decision_id": key,
        "active": session["active"],
        "action": move,
        "slot": slot,
        "expected_pp": current,
        "max_pp": maximum,
        "raw_size": list(raw.size),
        "normalized_size": list(image.size),
        "inspection": result,
        "foreground_verified": True,
        "execution_authorized": False,
        "keyboard_inputs": 0,
        "ledger_modified": False,
        "image": str(image_path)
    }

    json_path.write_text(
        json.dumps(report, ensure_ascii=False, indent=2),
        encoding="utf-8"
    )

    print("\n=== OBSERVATION ===")
    print("Board:", result["board_verified"])
    print("Cursor:", result["cursor"])
    print("Cursor verified:", result["cursor_verified"])
    print("Move identity:", result["identity"]["verified"])
    print("PP:", result["pp"])
    print("Foreground:", controller.foreground_ok())

    print("\n=== OUTPUT ===")
    print("Image:", image_path)
    print("JSON:", json_path)

    print("\nKeyboard inputs: 0")
    print("A button inputs: 0")
    print("Ledger modifications: 0")
    print("Execution authorized: NO")

    print("STEP 69N-AJ: OBSERVATION COMPLETE")


if __name__ == "__main__":
    run()
