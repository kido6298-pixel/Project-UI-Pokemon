from pathlib import Path
from collections import Counter, defaultdict
import hashlib
import json
import re
import shutil

base = Path("data/pokemon_knowledge")
inventory = base / "gen4_inventory"
output = base / "gen4_event_order"
temporary = output.with_name(output.name + ".tmp")

if output.exists() or temporary.exists():
    raise RuntimeError("Output already exists")

def digest(data):
    return hashlib.sha256(data).hexdigest()

def load(name):
    return json.loads(
        (inventory / name).read_text(encoding="utf-8")
    )

manifest = load("manifest.json")

for name, info in manifest["files"].items():
    if digest((inventory / name).read_bytes()) != info["sha256"]:
        raise RuntimeError("Source hash mismatch: " + name)

print("Source verification: PASS")

entries = {}

for category in ("moves", "abilities", "items"):
    for entry in load(f"showdown_{category}.json"):
        identity = entry["id"]

        if category == "moves" and identity == "hiddenpower":
            if entry["name"] != "Hidden Power":
                identity += entry["type"].lower()

        entries[f"{category}:{identity}"] = entry

for identity, entry in load(
    "showdown_conditions_raw.json"
).items():
    entries[f"conditions_raw:{identity}"] = entry

for entry in load("showdown_embedded_conditions.json"):
    identity = (
        "embedded_conditions:"
        + entry["category"] + ":" + entry["id"]
    )
    entries[identity] = entry["condition"]

assert len(entries) == 930

pattern = re.compile(
    r"^(on[A-Z][A-Za-z0-9]*?)"
    r"(Order|SubOrder|Priority)$"
)

callbacks = []
ordering = []
event_index = defaultdict(list)

def walk(identity, obj, path=""):
    if isinstance(obj, dict):
        if "$kind" in obj:
            return

        for key, value in obj.items():
            current = f"{path}.{key}" if path else key

            if isinstance(value, dict):
                if value.get("$kind") == "function":
                    if key.startswith("on"):
                        record = {
                            "record": identity,
                            "path": current,
                            "event": key,
                            "sha256": value["sha256"]
                        }

                        callbacks.append(record)
                        event_index[key].append(record)

            match = pattern.match(key)

            if match and type(value) in (int, float):
                event, attribute = match.groups()

                callback = obj.get(event)
                has_callback = (
                    isinstance(callback, dict)
                    and callback.get("$kind") == "function"
                )

                ordering.append({
                    "record": identity,
                    "path": current,
                    "event": event,
                    "attribute": attribute,
                    "value": value,
                    "has_local_callback": has_callback,
                    "validation": "UNVERIFIED"
                })

            walk(identity, value, current)

    elif isinstance(obj, list):
        for index, value in enumerate(obj):
            walk(identity, value, f"{path}[{index}]")

for identity, entry in entries.items():
    walk(identity, entry)

groups = defaultdict(list)

for record in ordering:
    groups[record["event"]].append(record)

residual_events = {
    "onResidual",
    "onFieldResidual",
    "onSideResidual",
    "onAnyResidual"
}

residual = [
    record for record in ordering
    if record["event"] in residual_events
]

residual.sort(
    key=lambda r: (
        r["event"],
        r["attribute"],
        r["value"],
        r["record"]
    )
)

summary = {
    "source_records": len(entries),
    "event_callbacks": len(callbacks),
    "unique_event_names": len(event_index),
    "explicit_order_attributes": len(ordering),
    "order_attribute_types": dict(Counter(
        r["attribute"] for r in ordering
    )),
    "events_with_order_attributes": len(groups),
    "residual_order_attributes": len(residual),
    "attributes_without_local_callback": sum(
        not r["has_local_callback"] for r in ordering
    ),
    "verified_event_sequences": 0,
    "notes": [
        "Explicit metadata only.",
        "Missing priority does not mean no priority.",
        "Embedded conditions may duplicate definitions.",
        "Different event families cannot be sorted together blindly.",
        "Actual dispatch and tie-breaking require runtime validation."
    ]
}

files = {
    "event_callbacks.json": callbacks,
    "event_index.json": dict(event_index),
    "ordering_attributes.json": ordering,
    "ordering_by_event.json": dict(groups),
    "residual_order_candidates.json": residual,
    "summary.json": summary
}

temporary.mkdir(parents=True, exist_ok=False)

try:
    hashes = {}

    for name, value in files.items():
        data = (
            json.dumps(
                value,
                ensure_ascii=False,
                indent=2,
                sort_keys=True
            ) + chr(10)
        ).encode("utf-8")

        path = temporary / name
        path.write_bytes(data)

        assert json.loads(path.read_bytes()) == value

        hashes[name] = {
            "bytes": len(data),
            "sha256": digest(data)
        }

    (temporary / "manifest.json").write_text(
        json.dumps({
            "schema_version": 1,
            "generation": 4,
            "source_manifest_sha256": digest(
                (inventory / "manifest.json").read_bytes()
            ),
            "files": hashes
        }, indent=2) + chr(10),
        encoding="utf-8"
    )

    temporary.rename(output)

except Exception:
    shutil.rmtree(temporary)
    raise

print("\n=== EVENT ORDER SUMMARY ===")
print(json.dumps(summary, indent=2))

print("\n=== RESIDUAL ORDER CANDIDATES ===")

for record in residual:
    print(
        record["record"],
        record["path"],
        record["value"]
    )

print("\n=== SAVED EVENT ORDER INVENTORY ===")
print("Files:", len(files) + 1)
print("Output:", output)
print("EVENT ORDER INVENTORY: PASS")
