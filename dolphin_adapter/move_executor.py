import time

from dolphin_adapter.viewport import normalize_game
from dolphin_adapter.move_recognition import recognize_move_selection
from dolphin_adapter.battle_move_identity import verify_move


class MoveExecutor:

    def __init__(
        self,
        capture,
        controller,
        stable_frames=3,
        timeout=5.0,
        screen_check=None
    ):
        if stable_frames < 3:
            raise ValueError("At least three stable frames required")

        self.capture = capture
        self.controller = controller
        self.stable_frames = stable_frames
        self.timeout = timeout
        self.screen_check = screen_check

    def capture_checked(self):
        raw = self.capture.capture()

        if raw.size != (1920, 1009):
            raise RuntimeError(
                f"Uncalibrated capture size: {raw.size}"
            )

        image = normalize_game(raw)

        if image.size != (1000, 800):
            raise RuntimeError(
                f"Invalid normalized size: {image.size}"
            )

        if self.screen_check is not None:
            if self.screen_check(image) is not True:
                raise RuntimeError("Unexpected battle screen")

        return image

    def observe(self):
        image = self.capture_checked()
        return recognize_move_selection(image)["selected_slot"]

    def wait_stable(self, expected=None, timeout=None):
        duration = self.timeout if timeout is None else timeout
        deadline = time.monotonic() + duration

        previous = None
        count = 0

        while time.monotonic() < deadline:
            current = self.observe()

            if (
                current not in (1, 2, 3, 4)
                or (expected is not None and current != expected)
            ):
                previous = None
                count = 0

            elif current == previous:
                count += 1

            else:
                previous = current
                count = 1

            if count >= self.stable_frames:
                return current

            time.sleep(0.15)

        raise RuntimeError("Selection stabilization timeout")

    def select(self, target):
        if target not in (1, 2, 3, 4):
            raise ValueError("Invalid move slot")

        for _ in range(8):
            current = self.wait_stable()

            if current == target:
                return True

            row, col = divmod(current - 1, 2)
            target_row, target_col = divmod(target - 1, 2)

            if row != target_row:
                button = "DOWN" if target_row > row else "UP"
            else:
                button = "RIGHT" if target_col > col else "LEFT"

            if not self.controller.foreground_ok():
                raise RuntimeError("Dolphin lost foreground")

            self.controller.press(button)
            actual = self.wait_stable()

            print(f"Move cursor: {current} -> {actual}", flush=True)

        raise RuntimeError("Selection failed")

    def verify_action(self, target, move_name, battle_check=None):
        if target not in (1, 2, 3, 4):
            raise ValueError("Invalid move slot")

        if not move_name:
            raise ValueError("Move name required")

        deadline = time.monotonic() + self.timeout
        count = 0

        while time.monotonic() < deadline:
            image = self.capture_checked()
            selection = recognize_move_selection(image)["selected_slot"]

            identity = verify_move(image, target, move_name)

            battle_ok = (
                battle_check is None
                or battle_check(image, target, move_name) is True
            )

            if (
                selection == target
                and identity["verified"] is True
                and battle_ok
            ):
                count += 1
            else:
                count = 0

            if count >= self.stable_frames:
                if not self.controller.foreground_ok():
                    raise RuntimeError("Dolphin lost foreground")

                return {
                    "approved": True,
                    "slot": target,
                    "move": move_name,
                    "identity_score": identity["score"],
                    "stable_frames": count,
                    "execution_authorized": False
                }

            time.sleep(0.15)

        return {
            "approved": False,
            "slot": target,
            "move": move_name,
            "reason": "Identity, cursor or battle verification failed",
            "execution_authorized": False
        }

    def execute(
        self,
        target,
        move_name=None,
        *,
        execution_authorized=False,
        battle_check=None
    ):
        try:
            if execution_authorized is not True:
                raise PermissionError("Execution not authorized")

            if target not in (1, 2, 3, 4):
                raise ValueError("Invalid move slot")

            if not move_name:
                raise ValueError("Move name required")

            if not callable(self.screen_check):
                raise RuntimeError("Screen check required")

            if not callable(battle_check):
                raise RuntimeError("Battle check required")

            initial = self.capture_checked()

            if battle_check(initial, target, move_name) is not True:
                raise RuntimeError("Initial battle verification failed")

            self.select(target)

            self.wait_stable(expected=target)

            result = self.verify_action(
                target,
                move_name,
                battle_check=battle_check
            )

            if result["approved"] is not True:
                raise RuntimeError("Action verification failed")

            # Capture again immediately before confirmation.

            image = self.capture_checked()

            if recognize_move_selection(image)["selected_slot"] != target:
                raise RuntimeError("Final cursor verification failed")

            identity = verify_move(image, target, move_name)

            if identity["verified"] is not True:
                raise RuntimeError("Final move identity failed")

            if battle_check(image, target, move_name) is not True:
                raise RuntimeError("Final battle verification failed")

            if not self.controller.foreground_ok():
                raise RuntimeError("Dolphin lost foreground")

            self.controller.press("A")
            return True

        finally:
            try:
                self.controller.release_all()
            finally:
                self.controller.disable()
