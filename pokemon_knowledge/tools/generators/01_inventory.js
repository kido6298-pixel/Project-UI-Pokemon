const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const { Dex } = require("pokemon-showdown");
const { Generations } = require("@smogon/calc");

const dex = Dex.mod("gen4");
dex.includeData();

const calcGen = Generations.get(4);

const output = path.resolve(
    "data/pokemon_knowledge/gen4_inventory"
);

const temporary = output + ".tmp";

if (fs.existsSync(output) || fs.existsSync(temporary)) {
    throw new Error("Output already exists");
}

function hash(value) {
    return crypto.createHash("sha256")
        .update(value)
        .digest("hex");
}

function normalize(value, ancestors = new Set()) {
    if (typeof value === "function") {
        const source = Function.prototype.toString.call(value);

        return {
            $kind: "function",
            source,
            sha256: hash(source)
        };
    }

    if (value === undefined) {
        return { $kind: "undefined" };
    }

    if (typeof value === "number" &&
        !Number.isFinite(value)) {
        return {
            $kind: "nonfinite",
            value: String(value)
        };
    }

    if (value === null || typeof value !== "object") {
        return value;
    }

    if (ancestors.has(value)) {
        return { $kind: "circular_reference" };
    }

    const next = new Set(ancestors);
    next.add(value);

    if (Array.isArray(value)) {
        return value.map(x => normalize(x, next));
    }

    const result = Object.create(null);

    for (const key of Object.keys(value).sort()) {
        result[key] = normalize(value[key], next);
    }

    return result;
}

function candidate(entry) {
    return entry.exists &&
        entry.gen > 0 &&
        entry.gen <= 4 &&
        !entry.isNonstandard;
}

function entryId(entry) {
    return String(
        entry.id || entry.name || ""
    ).toLowerCase().replace(/[^a-z0-9]/g, "");
}

function sortEntries(entries) {
    return [...entries].sort(
        (a, b) => entryId(a).localeCompare(entryId(b))
    );
}

const files = {};
const summary = {};

for (const name of [
    "species", "moves", "abilities", "items"
]) {
    const all = sortEntries(dex[name].all());
    const selected = all.filter(candidate);
    const excluded = all.filter(x => !candidate(x));

    const calcEntries = sortEntries(
        Array.from(calcGen[name])
    );

    files[`showdown_${name}.json`] = selected;
    files[`calc_${name}.json`] = calcEntries;

    files[`excluded_${name}.json`] = excluded.map(x => ({
        id: x.id,
        name: x.name,
        num: x.num,
        gen: x.gen,
        exists: x.exists,
        isNonstandard: x.isNonstandard
    }));

    const showdownIds = new Set(selected.map(entryId));
    const calcIds = new Set(calcEntries.map(entryId));

    const showdownOnly = [...showdownIds]
        .filter(id => !calcIds.has(id)).sort();

    const calcOnly = [...calcIds]
        .filter(id => !showdownIds.has(id)).sort();

    files[`difference_${name}.json`] = {
        showdownOnly,
        calcOnly,
        note: "Identifier differences require manual validation."
    };

    summary[name] = {
        showdownTotal: all.length,
        showdownCandidates: selected.length,
        excluded: excluded.length,
        calc: calcEntries.length,
        showdownOnly: showdownOnly.length,
        calcOnly: calcOnly.length
    };
}

files["showdown_conditions_raw.json"] =
    dex.data.Conditions;

files["showdown_typechart_raw.json"] =
    dex.data.TypeChart;

files["showdown_natures.json"] =
    dex.data.Natures;

files["showdown_scripts.json"] =
    dex.data.Scripts;

files["showdown_rulesets_raw.json"] =
    dex.data.Rulesets;

files["calc_types.json"] =
    Array.from(calcGen.types);

files["calc_natures.json"] =
    Array.from(calcGen.natures);

files["showdown_embedded_conditions.json"] = [];

for (const name of ["moves", "abilities", "items"]) {
    const entries = dex[name].all().filter(candidate);

    for (const entry of entries) {
        if (entry.condition) {
            files["showdown_embedded_conditions.json"].push({
                category: name,
                id: entry.id,
                name: entry.name,
                condition: entry.condition
            });
        }
    }
}

summary.rawConditions = Object.keys(
    dex.data.Conditions
).length;

summary.embeddedConditions =
    files["showdown_embedded_conditions.json"].length;

summary.uniqueSpeciesNumbers = new Set(
    dex.species.all()
        .filter(candidate)
        .map(x => x.num)
).size;

const manifest = {
    schemaVersion: 1,
    generation: 4,
    currentMod: dex.currentMod,
    parentMod: dex.parentMod,
    packageLockSha256: hash(
        fs.readFileSync("package-lock.json")
    ),
    classificationStatus: "UNCLASSIFIED",
    validationStatus: "UNVERIFIED",
    summary,
    files: {}
};

try {
    fs.mkdirSync(temporary, { recursive: true });

    for (const [name, value] of Object.entries(files)) {
        const text = JSON.stringify(
            normalize(value), null, 2
        ) + "\n";

        const destination = path.join(temporary, name);

        fs.writeFileSync(destination, text, {
            encoding: "utf8",
            flag: "wx"
        });

        const stored = fs.readFileSync(destination);

        JSON.parse(stored.toString("utf8"));

        if (hash(stored) !== hash(text)) {
            throw new Error("Hash mismatch: " + name);
        }

        manifest.files[name] = {
            bytes: stored.length,
            sha256: hash(stored)
        };
    }

    fs.writeFileSync(
        path.join(temporary, "manifest.json"),
        JSON.stringify(manifest, null, 2) + "\n",
        { encoding: "utf8", flag: "wx" }
    );

    fs.renameSync(temporary, output);

} catch (error) {
    fs.rmSync(temporary, {
        recursive: true,
        force: true
    });

    throw error;
}

console.log("\n=== EXTRACTION SUMMARY ===");
console.log(JSON.stringify(summary, null, 2));

console.log("\n=== SOURCE DIFFERENCES ===");

for (const name of [
    "species", "moves", "abilities", "items"
]) {
    console.log(name, JSON.stringify(
        files[`difference_${name}.json`]
    ));
}

console.log("\n=== SAVED INVENTORY ===");
console.log("Files:", Object.keys(files).length + 1);
console.log("Output:", output);
console.log("JSON validation: PASS");
console.log("SHA256 verification: PASS");
console.log("GEN4 EXTRACTION: PASS");
