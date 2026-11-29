import time

from dolphin_adapter.viewport import normalize_game
from dolphin_adapter.switch_confirmation import recognize_confirmation
from dolphin_adapter.switch_identity import verify_identity


class SwitchCommitter:

    def __init__(self, capture, controller):
        self.capture = capture
        self.controller = controller

    def observe(self, species):
        image = normalize_game(self.capture.capture())

        identity = verify_identity(image, species)
        confirmation = recognize_confirmation(image)

        if not identity["verified"]:
            raise RuntimeError("Target identity mismatch")

        if confirmation["screen"] != "switch_confirm":
            raise RuntimeError("Unexpected screen")

        selected = confirmation["selected"]

        if selected is None:
            raise RuntimeError("Unknown cursor position")

        print("Cursor:", selected, flush=True)

        return selected

    def correct_cursor(self, species):
        for _ in range(5):
            current = self.observe(species)

            if current == "switch":
                return

            if current in ("previous", "next"):
                button = "UP"
            elif current in ("stats", "moves"):
                button = "LEFT"
            else:
                raise RuntimeError("Unsupported selection")

            self.controller.press(button)
            time.sleep(0.8)

        raise RuntimeError("Cursor correction failed")

    def commit(self, species, *, authorized=False):
        if authorized is not True:
            raise RuntimeError("Execution not authorized")

        self.correct_cursor(species)

        for _ in range(3):
            if self.observe(species) != "switch":
                raise RuntimeError("Cursor changed")

            time.sleep(0.3)

        if self.observe(species) != "switch":
            raise RuntimeError("Final verification failed")

        self.controller.press("A")

        return {
            "species": species,
            "input_sent": True,
            "switch_verified": False
        }
