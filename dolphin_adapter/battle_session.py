import json
from pathlib import Path
from datetime import datetime


class BattleSession:

    def __init__(self, party, active):
        if len(party) != 3:
            raise ValueError("Expected three Pokemon")

        self.party = {
            species: {
                "max_hp": hp,
                "current_hp": hp,
                "hp_source": "assumed_initial",
                "status": None
            }
            for species, hp in party.items()
        }

        if active not in self.party:
            raise ValueError("Unknown active Pokemon")

        self.active = active
        self.enemy = None
        self.history = []
        self.observation_count = 0

    def update(self, observation):
        if observation["screen"] != "battle_command":
            raise ValueError("Unexpected screen")

        own = observation["own"]
        species = own["species"]

        if species not in self.party:
            raise ValueError("Unknown Pokemon")

        if not own["hp_valid"]:
            raise ValueError("HP recognition failed")

        member = self.party[species]

        if own["max_hp"] != member["max_hp"]:
            raise ValueError("Maximum HP mismatch")

        hp = own["current_hp"]

        if not isinstance(hp, int) or not 0 <= hp <= member["max_hp"]:
            raise ValueError("Invalid HP")

        previous = self.active

        member["current_hp"] = hp
        member["hp_source"] = "observed"

        self.active = species
        self.enemy = dict(observation["enemy"])
        self.observation_count += 1

        self.history.append({
            "type": "observation",
            "previous_active": previous,
            "active": species,
            "current_hp": hp,
            "enemy": dict(self.enemy)
        })

    def record_action(self, action):
        self.history.append({
            "type": "action",
            "action": action,
            "active": self.active
        })

    def snapshot(self):
        return {
            "schema_version": 1,
            "active": self.active,
            "party": self.party,
            "enemy": self.enemy,
            "observation_count": self.observation_count,
            "history": self.history,
            "execution_authorized": False
        }

    def save(self, path):
        path = Path(path)
        temporary = path.with_suffix(".tmp")

        temporary.write_text(
            json.dumps(
                self.snapshot(),
                indent=2,
                ensure_ascii=False
            ),
            encoding="utf-8"
        )

        temporary.replace(path)
