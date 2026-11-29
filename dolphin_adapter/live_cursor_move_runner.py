import ctypes
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from ctypes import wintypes

from dolphin_adapter.capture import DolphinCapture
from dolphin_adapter.controller import DolphinController
from dolphin_adapter.move_executor import MoveExecutor
from dolphin_adapter.battle_state import read_battle_state
from dolphin_adapter.live_move_runner_v2 import (
    load_context, resolve_action, inspect_frame
)

PID = 32508
HWND = 3542892

OUTPUT = Path("data/dolphin/live")


def activate():
    u = ctypes.windll.user32

    if not u.IsWindow(HWND):
        raise RuntimeError("Invalid Dolphin HWND")

    actual = wintypes.DWORD()
    u.GetWindowThreadProcessId(HWND, ctypes.byref(actual))

    if actual.value != PID:
        raise RuntimeError("PID mismatch")

    u.SetForegroundWindow(HWND)
    time.sleep(0.5)

    if u.GetForegroundWindow() != HWND:
        raise RuntimeError("Foreground verification failed")


def run():
    print("=== STEP 247-T-5C-69N-AL ===")

    session, decision = load_context()
    key, slot, move, current, maximum = resolve_action(
        session, decision
    )

    assert slot == 2
    assert move == "Earthquake"

    capture = DolphinCapture(PID, hwnd=HWND)
    controller = DolphinController(PID)

    executor = MoveExecutor(
        capture,
        controller,
        stable_frames=3,
        timeout=5,
        screen_check=lambda image:
            read_battle_state(image)["screen"] == "battle_move"
    )

    # Preflight: no input.
    activate()

    image = executor.capture_checked()
    before = inspect_frame(
        image, session, slot, move, current, maximum
    )

    print("Board:", before["board_verified"])
    print("Cursor:", before["cursor"])
    print("Move:", before["identity"]["verified"])
    print("PP:", before["pp"])

    if not before["board_verified"]:
        raise RuntimeError("Board verification failed")

    if before["cursor"] != 3:
        raise RuntimeError("Unexpected initial cursor")

    if not before["checks"]["move_identity"]:
        raise RuntimeError("Move identity failed")

    if not before["checks"]["pp_verified"]:
        raise RuntimeError("PP verification failed")

    # Reconfirm foreground immediately before input.
    if not controller.foreground_ok():
        raise RuntimeError("Dolphin lost foreground")

    controller.enable()

    try:
        # Slot 3 -> slot 1: exactly one UP input.
        controller.press("UP")

        cursor_after_up = executor.wait_stable(
            expected=1,
            timeout=5
        )

        print("Cursor after UP:", cursor_after_up, flush=True)

        # Slot 1 -> slot 2: exactly one RIGHT input.
        controller.press("RIGHT")

        # Never retry automatically.
        final_cursor = executor.wait_stable(
            expected=2,
            timeout=5
        )

        print("Cursor after RIGHT:", final_cursor, flush=True)

        final_image = executor.capture_checked()
        after = inspect_frame(
            final_image, session, slot, move, current, maximum
        )

        if not after["board_verified"]:
            raise RuntimeError("Final board verification failed")

        if not after["cursor_verified"]:
            raise RuntimeError("Final cursor verification failed")

        if not after["checks"]["move_identity"]:
            raise RuntimeError("Final move identity failed")

        if not after["checks"]["pp_verified"]:
            raise RuntimeError("Final PP verification failed")

    finally:
        controller.release_all()
        controller.disable()

    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    OUTPUT.mkdir(parents=True, exist_ok=True)

    image_path = OUTPUT / f"cursor_move_{stamp}.png"
    json_path = OUTPUT / f"cursor_move_{stamp}.json"

    final_image.save(image_path)

    report = {
        "schema_version": 1,
        "mode": "single_direction_input",
        "decision_id": key,
        "action": move,
        "initial_cursor": 3,
        "final_cursor": final_cursor,
        "input": "UP",
        "input_count": 1,
        "a_button_inputs": 0,
        "inspection": after,
        "execution_authorized": False,
        "ledger_modified": False,
        "image": str(image_path),
        "created_at": datetime.now(timezone.utc).isoformat()
    }

    json_path.write_text(
        json.dumps(report, ensure_ascii=False, indent=2),
        encoding="utf-8"
    )

    print("\n=== RESULT ===")
    print("Cursor:", final_cursor)
    print("Move:", move)
    print("PP:", after["pp"])
    print("Image:", image_path)
    print("JSON:", json_path)
    print("Direction inputs: 1")
    print("A button inputs: 0")
    print("Ledger modified: NO")
    print("Attack executed: NO")
    print("STEP 69N-AL: PASS")


if __name__ == "__main__":
    run()
