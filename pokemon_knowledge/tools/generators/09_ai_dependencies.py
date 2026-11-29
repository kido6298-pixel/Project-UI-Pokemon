from pathlib import Path
from collections import defaultdict, deque
import hashlib
import json
import re

root = Path.cwd().resolve()

base = root / "data/pokemon_knowledge"
audit = base / "gen4_ai_audit"
output = base / "gen4_ai_dependencies"

if output.exists():
    raise RuntimeError("Output already exists")

def digest(data):
    return hashlib.sha256(data).hexdigest()

def load(path):
    return json.loads(path.read_text(encoding="utf-8"))

manifest = load(audit / "manifest.json")

for name, info in manifest["files"].items():
    assert digest(
        (audit / name).read_bytes()
    ) == info["sha256"], name

sources = load(audit / "source_files.json")

for entry in sources:
    assert digest(
        (root / entry["path"]).read_bytes()
    ) == entry["sha256"], entry["path"]

print("Source verification: PASS")

entries = [
    "dolphin_adapter/next_turn_decision.js",
    "src/agents/strategic_agent_dolphin.js"
]

for entry in entries:
    assert (root / entry).is_file(), entry

pattern = re.compile(
    r"""(?:require\s*\(\s*|from\s+|import\s*\(\s*|import\s+)
    ['"]([^'"]+)['"]""",
    re.VERBOSE
)

def relative(path):
    return path.relative_to(root).as_posix()

def resolve(parent, specifier):
    target = parent.parent / specifier

    candidates = [
        target,
        Path(str(target) + ".js"),
        Path(str(target) + ".json"),
        target / "index.js"
    ]

    for candidate in candidates:
        if candidate.is_file():
            resolved = candidate.resolve()

            if resolved.is_relative_to(root):
                return resolved

    return None

graph = {}
external = defaultdict(set)
unresolved = []
dynamic_candidates = []
visited = set()

queue = deque(
    (root / entry).resolve()
    for entry in entries
)

while queue:
    path = queue.popleft()

    if path in visited:
        continue

    visited.add(path)
    name = relative(path)

    graph[name] = []

    if path.suffix != ".js":
        continue

    source = path.read_text(encoding="utf-8-sig")

    for match in pattern.finditer(source):
        specifier = match.group(1)

        if not specifier.startswith("."):
            external[specifier].add(name)
            continue

        target = resolve(path, specifier)

        if target is None:
            unresolved.append({
                "file": name,
                "specifier": specifier
            })
            continue

        graph[name].append(relative(target))
        queue.append(target)

    for number, line in enumerate(
        source.splitlines(), 1
    ):
        if re.search(
            r"""\b(?:require|import)\s*\(\s*[^'"\s)]""",
            line
        ):
            dynamic_candidates.append({
                "file": name,
                "line": number,
                "text": line.strip()
            })

    graph[name] = sorted(set(graph[name]))

active = set(graph)

all_src = {
    entry["path"]
    for entry in sources
    if entry["path"].startswith("src/")
    and entry["path"].endswith(".js")
}

active_src = active & all_src
outside_graph = all_src - active_src

keywords = re.compile(
    r"turn_prediction|end_turn|speed|damage|"
    r"status|hazard|entry_|restriction|"
    r"ability|recovery|heal|posterior|"
    r"belief|inference|battle_state|"
    r"battle_evidence|attack_prediction|"
    r"attack_turn|strategic_agent|party_state",
    re.IGNORECASE
)

active_mechanics = sorted(
    name for name in active
    if keywords.search(name)
)

outside_mechanics = sorted(
    name for name in outside_graph
    if keywords.search(name)
)

group_refs = load(
    audit / "group_references.json"
)

active_groups = {}

for group, hits in group_refs.items():
    selected = [
        hit for hit in hits
        if hit["file"] in active
    ]

    active_groups[group] = {
        "references": len(selected),
        "files": sorted({
            hit["file"] for hit in selected
        })
    }

summary = {
    "entry_points": entries,
    "reachable_local_modules": len(active),
    "src_js_files": len(all_src),
    "reachable_src_js_files": len(active_src),
    "src_js_outside_graph": len(outside_graph),
    "external_dependencies": len(external),
    "unresolved_local_imports": len(unresolved),
    "dynamic_import_candidates": len(dynamic_candidates),
    "active_mechanics_files": len(active_mechanics),
    "mechanics_files_outside_graph": len(outside_mechanics),
    "notes": [
        "Static lexical dependency graph only.",
        "Reachability does not prove runtime execution.",
        "Outside graph does not mean obsolete.",
        "Python and subprocess entry points are not resolved.",
        "No source code was executed."
    ]
}

payloads = {
    "dependency_graph.json": graph,
    "reachable_modules.json": sorted(active),
    "outside_graph.json": sorted(outside_graph),
    "active_mechanics.json": active_mechanics,
    "outside_mechanics.json": outside_mechanics,
    "active_group_references.json": active_groups,
    "external_dependencies.json": {
        key: sorted(value)
        for key, value in external.items()
    },
    "unresolved_imports.json": unresolved,
    "dynamic_import_candidates.json": dynamic_candidates,
    "summary.json": summary
}

output.mkdir(parents=True)
hashes = {}

for name, value in payloads.items():
    data = (
        json.dumps(
            value,
            ensure_ascii=False,
            indent=2,
            sort_keys=True
        ) + chr(10)
    ).encode("utf-8")

    (output / name).write_bytes(data)

    assert json.loads(data) == value

    hashes[name] = {
        "bytes": len(data),
        "sha256": digest(data)
    }

(output / "manifest.json").write_text(
    json.dumps({
        "schema_version": 1,
        "generation": 4,
        "source_manifest_sha256": digest(
            (audit / "manifest.json").read_bytes()
        ),
        "files": hashes
    }, indent=2) + chr(10),
    encoding="utf-8"
)

print("\n=== DEPENDENCY SUMMARY ===")
print(json.dumps(summary, indent=2))

print("\n=== ACTIVE MECHANICS MODULES ===")

for name in active_mechanics:
    print(name)

print("\n=== MECHANICS OUTSIDE ACTIVE GRAPH ===")

for name in outside_mechanics:
    print(name)

print("\n=== EXTERNAL DEPENDENCIES ===")

for name in sorted(external):
    print(name)

print("\n=== UNRESOLVED IMPORTS ===")

for entry in unresolved:
    print(entry)

print("\n=== ACTIVE CAPABILITY GROUPS ===")

for group, info in active_groups.items():
    print(
        group,
        "references:", info["references"],
        "files:", len(info["files"])
    )

for entry in sources:
    assert digest(
        (root / entry["path"]).read_bytes()
    ) == entry["sha256"], entry["path"]

print("\nSource hashes: UNCHANGED")
print("Output:", relative(output))
print("DEPENDENCY AUDIT: PASS")
