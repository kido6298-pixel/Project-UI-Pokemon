import time

from dolphin_adapter.viewport import normalize_game
from dolphin_adapter.battle_recognition import recognize_battle_screen
from dolphin_adapter.command_recognition import recognize_command
from dolphin_adapter.switch_recognition import recognize_switch_selection
from dolphin_adapter.switch_confirmation import recognize_confirmation


class SwitchExecutor:

    def __init__(self, capture, controller):
        self.capture = capture
        self.controller = controller
        self.operations = []

    def image(self):
        return normalize_game(self.capture.capture())

    def press(self, button):
        self.controller.press(button)
        self.operations.append(button)
        time.sleep(0.8)

    def command(self):
        return recognize_command(self.image())["selected"]

    def slot(self):
        return recognize_switch_selection(
            self.image()
        )["selected_slot"]

    def open_party(self):
        current = self.command()

        if current == "fight":
            self.press("DOWN")

        elif current == "surrender":
            self.press("LEFT")

        elif current != "pokemon":
            raise RuntimeError("Unknown command selection")

        if self.command() != "pokemon":
            raise RuntimeError("Pokemon command not verified")

        # Never confirm surrender.
        self.press("A")

        deadline = time.monotonic() + 10

        while time.monotonic() < deadline:
            if self.slot() in (1, 2, 3):
                return

            time.sleep(0.3)

        raise TimeoutError("Party screen not recognized")

    def select(self, target):
        if target not in (1, 2, 3):
            raise ValueError("Invalid party slot")

        routes = {
            (1, 2): ("RIGHT", 2),
            (1, 3): ("DOWN", 3),
            (2, 1): ("LEFT", 1),
            (2, 3): ("LEFT", 1),
            (3, 1): ("UP", 1),
            (3, 2): ("UP", 1),
        }

        for _ in range(4):
            current = self.slot()

            if current not in (1, 2, 3):
                raise RuntimeError("Unknown party selection")

            if current == target:
                return

            button, expected = routes[(current, target)]

            self.press(button)

            if self.slot() != expected:
                raise RuntimeError("Unexpected party selection")

        raise RuntimeError("Party navigation failed")

    def prepare(self, target):
        if target not in (1, 2, 3):
            raise ValueError("Invalid party slot")

        screen = recognize_battle_screen(
            self.image()
        )["screen"]

        if screen != "battle_command":
            raise RuntimeError("Expected battle command screen")

        self.open_party()
        self.select(target)

        if self.slot() != target:
            raise RuntimeError("Target slot verification failed")

        self.press("A")

        deadline = time.monotonic() + 10
        consecutive = 0

        while time.monotonic() < deadline:
            result = recognize_confirmation(self.image())

            if result["screen"] == "switch_confirm":
                consecutive += 1

                if consecutive >= 3:
                    return {
                        "target_slot": target,
                        "confirmation": result,
                        "operations": list(self.operations),
                        "target_identity_verified": False,
                        "execution_authorized": False,
                        "switch_committed": False
                    }
            else:
                consecutive = 0

            time.sleep(0.3)

        raise TimeoutError("Confirmation screen not detected")
