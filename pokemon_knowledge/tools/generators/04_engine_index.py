from pathlib import Path
from collections import Counter, defaultdict
import hashlib
import json
import os
import re
import shutil

base = Path("data/pokemon_knowledge")
inventory = base / "gen4_inventory"
active = base / "gen4_active_effects"

output = base / "gen4_engine_index"
temporary = output.with_name(output.name + ".tmp")

if output.exists() or temporary.exists():
    raise RuntimeError("Output already exists")

def digest(data):
    return hashlib.sha256(data).hexdigest()

def load(root, name):
    return json.loads(
        (root / name).read_text(encoding="utf-8")
    )

for root in (inventory, active):
    manifest = load(root, "manifest.json")

    for name, info in manifest["files"].items():
        if digest((root / name).read_bytes()) != info["sha256"]:
            raise RuntimeError("Source hash mismatch: " + name)

import subprocess

def discover_generation_chain():
    script = r'''
const { Dex } = require("pokemon-showdown");

let dex = Dex.mod("gen4");
const chain = [];
const seen = new Set();

while (dex) {
    dex.includeData();

    if (seen.has(dex.currentMod)) {
        throw new Error("Generation inheritance cycle");
    }

    seen.add(dex.currentMod);

    chain.push({
        mod: dex.currentMod,
        gen: dex.gen,
        parent: dex.parentMod || null
    });

    if (!dex.parentMod ||
        dex.parentMod === dex.currentMod) {
        break;
    }

    dex = Dex.mod(dex.parentMod);
}

console.log(JSON.stringify(chain));
'''

    result = subprocess.run(
        ["node", "-"],
        input=script,
        text=True,
        encoding="utf-8",
        capture_output=True,
        check=True,
        timeout=120
    )

    chain = json.loads(result.stdout)

    if not chain or chain[0]["mod"] != "gen4":
        raise RuntimeError("Invalid generation chain")

    if chain[0]["gen"] != 4:
        raise RuntimeError("Unexpected generation")

    if len({x["mod"] for x in chain}) != len(chain):
        raise RuntimeError("Duplicate generation mod")

    return chain

chain = discover_generation_chain()
mods = {entry["mod"] for entry in chain}

print("Source inventory verification: PASS")

print("\n=== GENERATION INHERITANCE ===")
print(json.dumps(chain, indent=2))

showdown = Path("node_modules/pokemon-showdown")
calc = Path("node_modules/@smogon/calc")

sources = {}

def register(path, category):
    if path.is_file() and path.suffix in (".ts", ".js"):
        if not path.name.endswith(".d.ts"):
            sources[path.as_posix()] = category

def scan(root, category):
    if root.is_dir():
        for path in root.rglob("*"):
            register(path, category)

# Include shared simulator implementation.
for root in (
    showdown / "sim",
    showdown / "dist/sim"
):
    scan(root, "showdown_simulator")

# Include base definitions and all inherited generation mods.
for root in (
    showdown / "data",
    showdown / "dist/data"
):
    if not root.exists():
        continue

    for path in root.iterdir():
        register(path, "showdown_base_data")

    for mod in sorted(mods):
        scan(
            root / "mods" / mod,
            "showdown_mod:" + mod
        )

# Include calculator source and compiled implementation.
for root in (
    calc / "src",
    calc / "dist"
):
    scan(root, "smogon_calc")

if not sources:
    raise RuntimeError("No engine sources discovered")

if not any(
    x == "showdown_simulator"
    for x in sources.values()
):
    raise RuntimeError("Simulator sources not found")

if not any(
    x == "showdown_mod:gen4"
    for x in sources.values()
):
    raise RuntimeError("Gen4 sources not found")

if not any(
    x == "smogon_calc"
    for x in sources.values()
):
    raise RuntimeError("Calculator sources not found")

records = load(active, "records.json")

ids = defaultdict(set)

for record in records:
    if record["category"] in (
        "moves", "abilities", "items", "conditions_raw"
    ):
        ids[record["original_entry_id"]].add(record["id"])

# Match literal identifiers, not arbitrary substrings.
literal_pattern = re.compile(
    r"""['"]([a-zA-Z0-9]+)['"]"""
)

# Also detect unquoted object definition keys.
key_pattern = re.compile(
    r"^\s*([a-zA-Z0-9]+)\s*:"
)

event_pattern = re.compile(
    r"""\b(runEvent|singleEvent|priorityEvent|eachEvent|residualEvent)\s*\(\s*['"]([^'"]+)['"]"""
)

method_pattern = re.compile(
    r"\b("
    r"damage|directDamage|heal|boost|"
    r"addVolatile|removeVolatile|"
    r"setStatus|trySetStatus|cureStatus|"
    r"getDamage|calculateDamage|"
    r"getStat|calculateStat|"
    r"getActionSpeed|speedSort|"
    r"setWeather|clearWeather|"
    r"setAbility|setItem|takeItem|"
    r"useItem|eatItem|"
    r"runEvent|singleEvent|"
    r"randomChance|chainModify"
    r")\s*\("
)

file_index = {}
references = defaultdict(list)
events = defaultdict(list)
methods = defaultdict(list)

for filename, category in sorted(sources.items()):
    path = Path(filename)
    data = path.read_bytes()
    source = data.decode("utf-8", errors="replace")
    lines = source.splitlines()

    file_index[filename] = {
        "category": category,
        "bytes": len(data),
        "lines": len(lines),
        "sha256": digest(data)
    }

    for line_number, line in enumerate(lines, 1):
        matches = set(literal_pattern.findall(line))

        key = key_pattern.match(line)

        if key:
            matches.add(key.group(1))

        for identifier in matches:
            if identifier not in ids:
                continue

            for record_id in sorted(ids[identifier]):
                references[record_id].append({
                    "file": filename,
                    "line": line_number,
                    "text": line.strip()[:500],
                    "category": category
                })

        for method, event in event_pattern.findall(line):
            events[event].append({
                "file": filename,
                "line": line_number,
                "dispatcher": method
            })

        for method in set(method_pattern.findall(line)):
            methods[method].append({
                "file": filename,
                "line": line_number
            })

targets = [
    "abilities:levitate",
    "abilities:battlearmor",
    "abilities:shellarmor",
    "abilities:earlybird",
    "abilities:multitype",
    "moves:leechseed",
    "moves:whirlpool",
    "conditions_raw:par",
    "conditions_raw:sandstorm",
    "conditions_raw:partiallytrapped"
]

summary = {
    "generation_chain": chain,
    "source_files": len(file_index),
    "source_lines": sum(
        x["lines"] for x in file_index.values()
    ),
    "source_categories": dict(Counter(
        file_index[x]["category"] for x in file_index
    )),
    "records_with_literal_references": len(references),
    "reference_occurrences": sum(
        len(x) for x in references.values()
    ),
    "event_names": len(events),
    "method_names": len(methods),
    "target_reference_counts": {
        target: len(references.get(target, []))
        for target in targets
    },
    "semantic_verified": 0,
    "notes": [
        "References are lexical candidates, not verified behavior.",
        "TypeScript and compiled JavaScript may duplicate code.",
        "Inherited source can contain later-generation mechanics.",
        "Dynamic references require separate analysis."
    ]
}

files = {
    "source_files.json": file_index,
    "identifier_references.json": dict(references),
    "event_dispatch_index.json": dict(events),
    "method_reference_index.json": dict(methods),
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
                sort_keys=True,
                indent=2
            ) + chr(10)
        ).encode("utf-8")

        destination = temporary / name

        with destination.open("xb") as f:
            f.write(data)

        stored = destination.read_bytes()
        json.loads(stored)

        if stored != data:
            raise RuntimeError("File verification failed")

        hashes[name] = {
            "bytes": len(stored),
            "sha256": digest(stored)
        }

    (temporary / "manifest.json").write_text(
        json.dumps({
            "schema_version": 1,
            "generation": 4,
            "source_inventory_manifest": digest(
                (inventory / "manifest.json").read_bytes()
            ),
            "source_active_manifest": digest(
                (active / "manifest.json").read_bytes()
            ),
            "files": hashes
        }, indent=2) + chr(10),
        encoding="utf-8"
    )

    temporary.rename(output)

except Exception:
    shutil.rmtree(temporary)
    raise

print("\n=== ENGINE INDEX SUMMARY ===")
print(json.dumps(summary, indent=2))

print("\n=== REPRESENTATIVE ENGINE REFERENCES ===")

for target in targets:
    print("\n---", target, "---")

    entries = references.get(target, [])

    simulator = [
        entry for entry in entries
        if entry["category"] == "showdown_simulator"
        or entry["category"].startswith("showdown_mod:")
    ]

    for entry in simulator[:8]:
        print(
            entry["file"],
            entry["line"],
            entry["text"]
        )

print("\n=== SAVED ENGINE INDEX ===")
print("Files:", len(files) + 1)
print("Output:", output)
print("ENGINE SOURCE INDEX: PASS")
